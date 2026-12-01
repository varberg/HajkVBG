import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import log4js from "log4js";

const logger = log4js.getLogger("service.ai.mcp");

/** The most of a server's own instructions that goes in the prompt. */
export const MAX_SERVER_INSTRUCTIONS = 8000;

/** The prompt files of a module, see readModuleText. */
export interface ModuleText {
  /** How the chat uses the server's tools, from `prompt.md` */
  prompt: string | null;
  /**
   * The same with `client` exposure, where the model never sees a result,
   * from `prompt.client.md`. Falls back to `prompt`.
   */
  clientPrompt: string | null;
  /** In the prompt while the server can't be reached, from `unavailable.md` */
  unavailable: string | null;
}

function readOptional(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf-8").trim() || null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      logger.warn(`Could not read "${file}": ${(error as Error).message}`);
    }
    return null;
  }
}

/**
 * @summary Read the `prompt.md`, `prompt.client.md` and `unavailable.md` of a
 * module's folder. All are optional. Read once, at startup, as they ship with the code.
 * @param dir A path, or a file URL such as `new URL(".", import.meta.url)`
 */
export function readModuleText(dir: string | URL): ModuleText {
  const folder = dir instanceof URL ? fileURLToPath(dir) : dir;
  return {
    prompt: readOptional(path.join(folder, "prompt.md")),
    clientPrompt: readOptional(path.join(folder, "prompt.client.md")),
    unavailable: readOptional(path.join(folder, "unavailable.md")),
  };
}

/** Cut at the last full sentence that fits in `max` characters. */
export function capText(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  const head = text.slice(0, max);
  const last = [...head.matchAll(/[.!?](?=\s|$)/g)].at(-1);
  return (last === undefined ? head : head.slice(0, last.index + 1)).trimEnd();
}

export interface ComposeOptions {
  /** The server's name, such as `routing` */
  name: string;
  /** Hajk's rules for the server's tools */
  modulePrompt: string | null;
  /** The server's own `instructions` from the MCP handshake */
  serverInstructions: string | null;
}

/**
 * @summary A server's section of the system prompt: the module's Hajk rules,
 * then the server's own instructions, which say what it covers, capped at
 * {@link MAX_SERVER_INSTRUCTIONS} characters.
 */
export function composePrompt({
  name,
  modulePrompt,
  serverInstructions,
}: ComposeOptions): string {
  const parts = modulePrompt === null ? [] : [modulePrompt];
  const text = serverInstructions?.trim() ?? "";
  if (text !== "") {
    const capped = capText(text, MAX_SERVER_INSTRUCTIONS);
    if (capped.length < text.length) {
      logger.debug(
        `The ${name} server's instructions are ${text.length} characters, cut to ${capped.length}.`
      );
    }
    parts.push(`The ${name} service's own description follows.`, capped);
  }
  return parts.join("\n\n");
}
