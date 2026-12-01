import log4js from "log4js";

import type { McpServerConfig } from "../config.ts";
import type { Tool, ToolExtension } from "../tools.ts";
import type { Exposure } from "./exposure.ts";
import { genericTools } from "./genericModule.ts";
import { createMcpConnection } from "./mcpClient.ts";
import type { McpToolInfo } from "./mcpClient.ts";
import type { McpServer } from "./mcpTools.ts";
import { composePrompt, readModuleText } from "./modulePrompt.ts";
import type { ModuleText } from "./modulePrompt.ts";

const logger = log4js.getLogger("service.ai.mcp");

/**
 * What the chat knows about one MCP server beyond its settings. A server
 * without a module of its own gets the generic one, see genericModule.ts.
 */
export interface McpModule {
  /** The `<NAME>` of its `AI_<NAME>_MCP_*` settings, in lower case. */
  name: string;
  /**
   * The folder with its `prompt.md` and `unavailable.md`, as
   * `new URL(".", import.meta.url)`.
   */
  dir?: string | URL;
  /** Used where `dir` has no such file. */
  defaultText?: Partial<ModuleText>;
  /** The exposures it works with. `["model"]` if not given. */
  exposures?: Exposure[];
  /**
   * The chat's tools for the server, from its tool list. Without it, its
   * read-only tools are bridged as they are, see genericTools.
   */
  buildTools?(server: McpServer, available: McpToolInfo[]): Tool[];
}

const settingOf = (name: string) => `AI_${name.toUpperCase()}_MCP_EXPOSURE`;

/**
 * @summary The registry extension of one configured MCP server: it connects,
 * lists the tools, and builds the prompt from the module's text and the
 * server's own instructions.
 * @throws {Error} If the server's exposure isn't one the module works with
 */
export function createExtension(
  module: McpModule,
  config: McpServerConfig
): ToolExtension {
  const exposures = module.exposures ?? ["model"];
  if (!exposures.includes(config.exposure)) {
    throw new Error(
      `The ${config.name} MCP server is off: it needs ${settingOf(config.name)}=${exposures.join(" or ")}, as the model answers from its results.`
    );
  }
  const read =
    module.dir === undefined
      ? { prompt: null, unavailable: null }
      : readModuleText(module.dir);
  const text: ModuleText = {
    prompt: read.prompt ?? module.defaultText?.prompt ?? null,
    unavailable: read.unavailable ?? module.defaultText?.unavailable ?? null,
  };
  const server: McpServer = {
    name: config.name,
    exposure: config.exposure,
    connection: createMcpConnection(config),
  };
  const build = (available: McpToolInfo[]): Tool[] =>
    module.buildTools
      ? module.buildTools(server, available)
      : genericTools(server, available, config.tools);

  return {
    name: config.name,
    ...(text.unavailable === null
      ? {}
      : { unavailablePrompt: text.unavailable }),
    async load() {
      const tools = build(await server.connection.listTools());
      if (tools.length === 0) {
        throw new Error("The server has none of the tools the chat can use.");
      }
      // From the handshake that listTools already waited for, so no request
      let instructions: string | null = null;
      try {
        instructions = await server.connection.getInstructions();
      } catch (error) {
        logger.warn(
          `Couldn't read the ${config.name} server's instructions: ${(error as Error).message}`
        );
      }
      return {
        tools,
        prompt: composePrompt({
          name: config.name,
          modulePrompt: text.prompt,
          serverInstructions: instructions,
        }),
      };
    },
  };
}
