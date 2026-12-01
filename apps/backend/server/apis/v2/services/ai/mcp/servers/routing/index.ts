import log4js from "log4js";

import type { McpServerConfig } from "../../../config.ts";
import { createMcpConnection } from "../../mcpClient.ts";
import { composePrompt, readModuleText } from "../../modulePrompt.ts";
import type { ToolExtension } from "../../../tools.ts";
import { buildRoutingTools } from "./routingTools.ts";

const logger = log4js.getLogger("service.ai.routing");

// How the chat uses the routing tools, sent once in the system prompt instead
// of in every tool description. What the routing covers (area, data, modes,
// public transport) comes from the server's own instructions.
const TEXT = readModuleText(new URL(".", import.meta.url));

/**
 * @summary Routing by car, bike, walking and public transport, through the
 * routing MCP server, which describes its own area and data. Its results
 * must reach the model, which answers from them, so it needs `model` exposure.
 * @throws {Error} If the exposure isn't `model`
 */
export function createRoutingExtension(config: McpServerConfig): ToolExtension {
  if (config.exposure !== "model") {
    throw new Error(
      "Routing needs AI_ROUTING_MCP_EXPOSURE=model, as the model answers from its results."
    );
  }
  const server = {
    name: config.name,
    exposure: config.exposure,
    connection: createMcpConnection(config),
  };
  return {
    name: config.name,
    ...(TEXT.unavailable === null
      ? {}
      : { unavailablePrompt: TEXT.unavailable }),
    async load() {
      const tools = buildRoutingTools(
        server,
        await server.connection.listTools()
      );
      if (tools.length === 0) {
        throw new Error("The server has none of the expected tools.");
      }
      // From the handshake that listTools already waited for, so no request
      let instructions: string | null = null;
      try {
        instructions = await server.connection.getInstructions();
      } catch (error) {
        logger.warn(
          `Couldn't read the routing server's instructions: ${(error as Error).message}`
        );
      }
      return {
        tools,
        prompt: composePrompt({
          name: config.name,
          modulePrompt: TEXT.prompt,
          serverInstructions: instructions,
        }),
      };
    },
  };
}
