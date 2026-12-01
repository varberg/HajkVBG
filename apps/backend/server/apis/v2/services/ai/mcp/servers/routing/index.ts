import type { McpModule } from "../../moduleApi.ts";
import { buildRoutingTools } from "./routingTools.ts";

/**
 * Routing by car, bike, walking and public transport, through the routing MCP
 * server, which describes its own area and data. Its rules for the model are
 * in prompt.md. Its results must reach the model, which answers from them, so
 * it needs `model` exposure.
 */
export const routing: McpModule = {
  name: "routing",
  dir: new URL(".", import.meta.url),
  exposures: ["model"],
  buildTools: (server, available) => buildRoutingTools(server, available),
};
