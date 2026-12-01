import log4js from "log4js";

import {
  NOT_FOUND,
  ToolError,
  UnsupportedSchemaError,
  bridgeTool,
  callMcp,
} from "../../moduleApi.ts";
import type {
  McpServer,
  McpToolInfo,
  Rejection,
  Tool,
  ToolContext,
} from "../../moduleApi.ts";
import { AVOID_SCHEMA } from "./avoid.ts";
import { LOCATION_SCHEMA, sridOf } from "./location.ts";
import { prepareArgs } from "./prepare.ts";
import type { ShownRoute } from "./types.ts";

const logger = log4js.getLogger("service.ai.routing");

/** The tools the chat uses, in a fixed order. `data_status` isn't one. */
const KEPT = [
  "route",
  "multi_stop_route",
  "travel_time_matrix",
  "reachable_within",
  "find_street",
  "road_info",
  "line_info",
  "nearest_stops",
];

/**
 * The tools with `client` exposure, with Hajk's own descriptions, as nothing
 * the server writes may reach the model. Only those whose result the user can
 * see in a card: the model never sees a result, so a tool that only helps it,
 * such as find_street or travel_time_matrix, is no use.
 */
const CLIENT_TOOLS: Record<string, string> = {
  route:
    "The fastest route between two points by car, bike, walking or public transport (mode transit). The result is shown to the user with show_route, never to you.",
  multi_stop_route:
    "A route through several stops, the first being the start and the last the end. With optimize the stops in between are reordered for the shortest time. The result is shown to the user with show_route, never to you.",
  reachable_within:
    "The areas reachable from a point within one or more travel times, such as minutes [10, 20, 30]. The result is shown to the user with show_route, never to you.",
  line_info:
    "A public transport line by its number or part of its name: its stops in order and how often it runs. The result is shown to the user with show_route, never to you.",
  nearest_stops:
    "The nearest public transport stops by walking, for each of the points given. The result is shown to the user with show_route, never to you.",
};

const URL_KEY = "geometry_url";
// The links expire after an hour, and the browser needs a moment to fetch one
const FRESH_MS = 50 * 60_000;
const FAR_SNAP_M = 100;
const MAIN_ROADS = 3;
const UNNAMED = "(unnamed road)";
const MAX_SHOWN = 30;

interface Street {
  name: string;
  km: number;
}

/** The longest named streets of a route, by their total length. */
function mainRoads(streets: unknown): string[] {
  if (!Array.isArray(streets)) {
    return [];
  }
  const km = new Map<string, number>();
  for (const { name, km: length } of streets as Street[]) {
    if (typeof name === "string" && name !== UNNAMED) {
      km.set(name, (km.get(name) ?? 0) + (Number(length) || 0));
    }
  }
  return [...km]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAIN_ROADS)
    .map(([name]) => name);
}

const omit = (object: Record<string, unknown>, ...keys: string[]) =>
  Object.fromEntries(
    Object.entries(object).filter(([key]) => !keys.includes(key))
  );

/** The streets along the walks of a transit route, which only the user gets. */
function withoutStreets(steps: unknown): unknown {
  return Array.isArray(steps)
    ? steps.map((step) =>
        step !== null && typeof step === "object"
          ? omit(step as Record<string, unknown>, "via")
          : step
      )
    : steps;
}

/**
 * @summary What the model sees of a result. Never the link, and for a route
 * not every street, as the user gets those from show_route. A transit route
 * keeps its steps, which say where to get on and off.
 */
export function modelView(
  tool: string,
  result: Record<string, unknown>
): Record<string, unknown> {
  if (tool !== "route") {
    return omit(result, URL_KEY);
  }
  const snap = result.snap_m;
  const far =
    Array.isArray(snap) &&
    snap.some((m) => typeof m === "number" && m > FAR_SNAP_M);
  const view = omit(result, URL_KEY, "streets", "streets_truncated", "snap_m");
  if (result.steps !== undefined) {
    view.steps = withoutStreets(result.steps);
  }
  const roads = mainRoads(result.streets);
  return {
    ...view,
    ...(roads.length > 0 ? { main_roads: roads } : {}),
    ...(far ? { snap_m: snap } : {}),
  };
}

const hasLink = (result: Record<string, unknown>) =>
  typeof result[URL_KEY] === "string";

/** @summary The link for the browser, in the map projection. */
function browserUrl(link: string, srid: number): string {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new ToolError("The route can't be shown.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ToolError("The route can't be shown.");
  }
  url.searchParams.set("srid", String(srid));
  return url.toString();
}

/** What the browser draws for a tool, which is a route unless listed */
const KINDS: Record<string, ShownRoute["kind"]> = {
  reachable_within: "reach",
  line_info: "line",
  nearest_stops: "stops",
};

const kindOf = (tool: string): ShownRoute["kind"] => KINDS[tool] ?? "route";

/** A route for the browser: a link in the map projection and all its details. */
async function routeFor(
  id: string,
  srid: number,
  server: McpServer,
  context: ToolContext,
  now: () => number
): Promise<ShownRoute> {
  let stored = context.mcpResults.get(id);
  if (stored?.server !== server.name || !hasLink(stored.result)) {
    throw new ToolError(NOT_FOUND);
  }
  if (now() - stored.createdAt > FRESH_MS) {
    const result = await callMcp(
      server,
      stored.tool,
      stored.args,
      context.signal,
      { now }
    );
    if (!hasLink(result)) {
      throw new ToolError("The route can't be shown any more.");
    }
    stored = { ...stored, result, createdAt: now() };
    context.mcpResults.replace(id, stored);
  }
  const { [URL_KEY]: link, ...summary } = stored.result;
  return {
    url: browserUrl(link as string, srid),
    kind: kindOf(stored.tool),
    summary: { tool: stored.tool, ...summary },
  };
}

function showRoute(server: McpServer, now: () => number): Tool {
  return {
    name: "show_route",
    kind: "action",
    description: `Show routes, reachable areas, public transport lines or nearest stops from earlier routing results on the map, together, which also zooms to them. Replaces what was shown before, so give every route the answer is about in one call, at most ${MAX_SHOWN}.`,
    inputSchema: {
      type: "object",
      properties: {
        result_ids: {
          type: "array",
          items: { type: "string" },
          description: "The `resultId` of the routing results, in order.",
        },
      },
      required: ["result_ids"],
      additionalProperties: false,
    },
    async run(input, context: ToolContext) {
      const ids = [...new Set((input as { result_ids: string[] }).result_ids)];
      const srid = sridOf(context.userCatalog.mapInfo.projection);
      if (srid === null) {
        throw new ToolError("This map can't show routes.");
      }
      const rejected: Rejection[] = ids.slice(MAX_SHOWN).map((id) => ({
        id,
        reason: `At most ${MAX_SHOWN} can be shown.`,
      }));
      const outcomes = await Promise.all(
        ids.slice(0, MAX_SHOWN).map(async (id) => {
          try {
            return await routeFor(id, srid, server, context, now);
          } catch (error) {
            if (!(error instanceof ToolError)) {
              throw error;
            }
            rejected.push({ id, reason: error.message });
            return null;
          }
        })
      );
      const routes = outcomes.filter((route) => route !== null);
      return {
        result: { shown: routes.length, rejected },
        events:
          routes.length === 0
            ? []
            : [
                {
                  type: "action",
                  action: "show_result",
                  module: server.name,
                  items: routes,
                },
              ],
      };
    },
  };
}

/**
 * @summary The chat's tools for the routing server, from its tool list.
 * A tool that is missing or can't be converted is left out with a warning.
 * With `client` exposure only those in {@link CLIENT_TOOLS} are kept.
 */
export function buildRoutingTools(
  server: McpServer,
  available: McpToolInfo[],
  now: () => number = Date.now
): Tool[] {
  const hidden = server.exposure !== "model";
  const kept = hidden ? KEPT.filter((name) => name in CLIENT_TOOLS) : KEPT;
  const tools = kept.flatMap((name) => {
    const tool = available.find((t) => t.name === name);
    if (tool === undefined) {
      logger.warn(`The routing server has no tool "${name}".`);
      return [];
    }
    try {
      return [
        bridgeTool({
          server,
          tool,
          ...(hidden ? { description: CLIENT_TOOLS[name] } : {}),
          replacements: { Point: LOCATION_SCHEMA, AvoidArea: AVOID_SCHEMA },
          prepare: async (input, schema, context) =>
            (await prepareArgs(input, schema, context)) as Record<
              string,
              unknown
            >,
          view: (result) => modelView(name, result),
          keep: hasLink,
          now,
        }),
      ];
    } catch (error) {
      if (!(error instanceof UnsupportedSchemaError)) {
        throw error;
      }
      logger.warn(`Left out the routing tool "${name}": ${error.message}`);
      return [];
    }
  });
  return tools.length === 0 ? [] : [...tools, showRoute(server, now)];
}
