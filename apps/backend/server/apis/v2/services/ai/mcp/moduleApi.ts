/**
 * Everything an MCP module in servers/<name>/ may use of the chat. A lint rule
 * keeps modules from importing anything else, so that the core can change
 * without them, see the README.
 */
export type { Exposure } from "./exposure.ts";
export type { McpToolInfo } from "./mcpClient.ts";
export { UnsupportedSchemaError } from "./mcpSchema.ts";
export { bridgeTool, callMcp } from "./mcpTools.ts";
export type { BridgeOptions, CallOptions, McpServer } from "./mcpTools.ts";
export type { McpModule } from "./module.ts";
export { MAX_LABEL, NOT_FOUND, ToolError } from "../toolSupport.ts";
export type { Rejection } from "../toolSupport.ts";
export type {
  JsonSchema,
  ShownRoute,
  Tool,
  ToolContext,
  ToolEvent,
  ToolOutput,
} from "../tools.ts";
export type { Geometry } from "../features/geojson.ts";
export {
  featureGeometry,
  featurePoint,
  resultGeometries,
} from "../features/featureFetch.ts";
