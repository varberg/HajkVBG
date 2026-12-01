import log4js from "log4js";

import { listMcpServerNames, readMcpServerConfig } from "../../config.ts";
import type { ToolExtension } from "../../tools.ts";
import { genericModule } from "../genericModule.ts";
import { createExtension } from "../module.ts";
import type { McpModule } from "../module.ts";
import { routing } from "./routing/index.ts";

const logger = log4js.getLogger("service.ai.mcp");

/**
 * The MCP servers with code of their own, see the README. Any other server
 * with `AI_<NAME>_MCP_URL` and `_TOKEN` set gets the generic module.
 */
const MODULES: McpModule[] = [routing];

/**
 * @summary The extensions of the MCP servers that are configured: those
 * with a module and those found in the environment, sorted by name, so that
 * the tool order doesn't depend on the order of the settings.
 * @param env Taken for the tests. Defaults to process.env.
 */
export function readMcpExtensions(
  env: Record<string, string | undefined> = process.env,
  modules: McpModule[] = MODULES
): ToolExtension[] {
  const names = [
    ...new Set([...modules.map((m) => m.name), ...listMcpServerNames(env)]),
  ].sort();
  const extensions: ToolExtension[] = [];
  for (const name of names) {
    const setting = `AI_${name.toUpperCase()}_MCP`;
    const config = readMcpServerConfig(name, env);
    if (config === null) {
      logger.debug(
        `The ${name} MCP server is off, as ${setting}_URL or ${setting}_TOKEN isn't set.`
      );
      continue;
    }
    // The model would be told that a result was shown, but the client doesn't
    // show `mcp_result` events yet, see bridgeTool. Kept off until it does.
    if (config.exposure === "client") {
      logger.error(
        `The ${name} MCP server is off: ${setting}_EXPOSURE is "client", and the chat can't show such results yet.`
      );
      continue;
    }
    const module = modules.find((m) => m.name === name) ?? genericModule(name);
    try {
      extensions.push(createExtension(module, config));
    } catch (error) {
      logger.error((error as Error).message);
    }
  }
  return extensions;
}
