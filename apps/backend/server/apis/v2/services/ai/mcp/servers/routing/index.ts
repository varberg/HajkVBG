import type { McpModule } from "../../moduleApi.ts";
import { buildRoutingTools } from "./routingTools.ts";

/**
 * Routing by car, bike, walking and public transport, through the routing MCP
 * server, which describes its own area and data. With `model` exposure the
 * model answers from the results, by the rules in prompt.md. With `client` it
 * never sees them: it only shows them, by the rules in prompt.client.md, and
 * the user reads the times in the cards.
 */
export const routing: McpModule = {
  name: "routing",
  dir: new URL(".", import.meta.url),
  exposures: ["model", "client"],
  buildTools: (server, available) => buildRoutingTools(server, available),
};
