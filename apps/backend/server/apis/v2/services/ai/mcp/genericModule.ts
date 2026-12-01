import log4js from "log4js";

import { tools as builtInTools } from "../tools.ts";
import type { Tool } from "../tools.ts";
import type { McpToolInfo } from "./mcpClient.ts";
import { UnsupportedSchemaError } from "./mcpSchema.ts";
import { bridgeTool } from "./mcpTools.ts";
import type { McpServer } from "./mcpTools.ts";
import type { McpModule } from "./module.ts";

const logger = log4js.getLogger("service.ai.mcp");

/** The longest tool name that every provider takes (OpenAI's limit). */
export const MAX_TOOL_NAME = 64;

/** A larger result, as JSON, is an error, so one tool can't use up a turn. */
export const MAX_GENERIC_RESULT = 20_000;

/**
 * @summary The name the model sees: the server's name first, so it can't
 * collide with a built-in tool, and only the characters that the providers
 * take.
 */
export const genericToolName = (server: string, tool: string): string =>
  `${server}_${tool}`.replace(/[^a-zA-Z0-9_-]/g, "_");

const isReadOnly = (tool: McpToolInfo): boolean =>
  tool.annotations?.readOnlyHint === true;

/**
 * @summary The tools to bridge: those listed in `AI_<NAME>_MCP_TOOLS`, or else
 * those the server marks as read-only. A listed tool is kept without the
 * mark, as the admin vouches for it.
 */
function pick(
  server: McpServer,
  available: McpToolInfo[],
  allowlist: string[] | null
): McpToolInfo[] {
  if (allowlist === null) {
    const kept = available.filter(isReadOnly);
    const skipped = available.length - kept.length;
    if (skipped > 0) {
      logger.debug(
        `Left out ${skipped} ${server.name} tools that aren't marked read-only. List them in AI_${server.name.toUpperCase()}_MCP_TOOLS to use them.`
      );
    }
    return kept;
  }
  return allowlist.flatMap((name) => {
    const tool = available.find((t) => t.name === name);
    if (tool === undefined) {
      logger.warn(`The ${server.name} server has no tool "${name}".`);
      return [];
    }
    return [tool];
  });
}

/**
 * @summary Bridge a server's tools as they are, for a server without code of
 * its own. Each is named `<server>_<tool>`. A tool whose name is too long or
 * taken, or whose schema can't be converted, is left out with a warning, as
 * either would make the provider or the registry refuse them all.
 * @param allowlist See McpServerConfig.tools
 */
export function genericTools(
  server: McpServer,
  available: McpToolInfo[],
  allowlist: string[] | null
): Tool[] {
  const taken = new Set(builtInTools.map((tool) => tool.name));
  return pick(server, available, allowlist).flatMap((tool) => {
    const name = genericToolName(server.name, tool.name);
    if (name.length > MAX_TOOL_NAME) {
      logger.warn(
        `Left out the ${server.name} tool "${tool.name}": "${name}" is longer than ${MAX_TOOL_NAME} characters.`
      );
      return [];
    }
    if (taken.has(name)) {
      logger.warn(
        `Left out the ${server.name} tool "${tool.name}": the name "${name}" is already in use.`
      );
      return [];
    }
    try {
      const bridged = bridgeTool({
        server,
        tool,
        name,
        readOnly: isReadOnly(tool),
        textResults: true,
        maxResultLength: MAX_GENERIC_RESULT,
      });
      taken.add(name);
      return [bridged];
    } catch (error) {
      if (!(error instanceof UnsupportedSchemaError)) {
        throw error;
      }
      logger.warn(
        `Left out the ${server.name} tool "${tool.name}": ${error.message}`
      );
      return [];
    }
  });
}

const label = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/**
 * @summary The module of a server that has none of its own: its read-only
 * tools as they are, and a short prompt that points the model at them.
 */
export const genericModule = (name: string): McpModule => ({
  name,
  defaultText: {
    prompt: `${label(name)}:\n- The tools whose names start with \`${name}_\` use the ${name} service. Answer what it covers from them, never from memory.`,
    unavailable: `${label(name)}:\n- The ${name} service can't be reached right now, so questions that need it can't be answered. Say so, and that the user can try again later by starting a new conversation. Never answer them from memory.`,
  },
});
