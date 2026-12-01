import type OlMap from "ol/Map";

import type { DownloadFormat } from "../../types";
import type { AnswerHandle, ChatModule, ModuleInstance } from "../types";
import { exportRoutes, routeDownloads, routeName } from "./export";
import RouteCards from "./RouteCards";
import { RouteLayer } from "./routeLayer";
import { STRINGS, TOOL_STATUS } from "./strings";
import type { RoutingCards, RoutingDrawn, ShownRoute } from "./types";

/**
 * @summary Routes, reachable areas, lines and nearest stops from the routing
 * MCP server: cards under the answer, and the geometry on the map.
 */
export class RoutingInstance implements ModuleInstance {
  readonly layer: RouteLayer;
  readonly AnswerCards = RouteCards;
  /** Counts what was shown or cleared, so that a slow fetch can't win. */
  #shown = 0;

  constructor(map: OlMap) {
    this.layer = new RouteLayer(map);
  }

  /**
   * @summary Show the details under the answer, and fetch the geometry straight
   * from the MCP server, so it never passes Backend or the model.
   */
  async show(items: Record<string, unknown>[], answer: AnswerHandle) {
    const routes = items as unknown as ShownRoute[];
    const shown = ++this.#shown;
    answer.setCard({
      routes: routes.map((route) => route.summary),
      shownId: shown,
    } satisfies RoutingCards);
    // Cross-origin calls to another server, so no cookies and not hfetch
    const results = await Promise.allSettled(
      routes.map(async ({ url }) => {
        const response = await fetch(url, {
          credentials: "omit",
          signal: answer.signal,
        });
        if (!response.ok) {
          throw new Error(`Status ${response.status}`);
        }
        return (await response.json()) as object;
      })
    );
    // Routes shown or cleared since then win, however slow these were
    if (shown !== this.#shown || answer.signal.aborted) {
      return;
    }
    const collections = results.map((r) =>
      r.status === "fulfilled" ? r.value : null
    );
    this.layer.show(collections, shown);
    answer.setDrawn({
      collections,
      shownId: shown,
      names: routes.map(({ summary }, i) => routeName(summary, i)),
    } satisfies RoutingDrawn);
    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length > 0) {
      console.error("AiChat: couldn't show routes", failed);
      answer.notice(STRINGS.routeUnavailable);
    }
  }

  clear(): void {
    this.#shown += 1;
    this.layer.clear();
  }

  downloads = (drawn: unknown) => routeDownloads(drawn as RoutingDrawn);

  exportFeatures = (drawn: unknown, format: DownloadFormat) =>
    exportRoutes(drawn as RoutingDrawn, this.layer, format);
}

export const routingModule: ChatModule = {
  id: "routing",
  toolStatus: TOOL_STATUS,
  create: ({ map }) => new RoutingInstance(map),
};
