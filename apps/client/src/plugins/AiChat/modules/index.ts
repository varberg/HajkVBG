import type OlMap from "ol/Map";

import { TOOL_STATUS as CORE_STATUS } from "../constants";
import type { AiChatApp } from "../types";
import { routingModule } from "./routing";
import type { ChatModule, ModuleInstance } from "./types";

/** The chat modules, by the name of their MCP server. One line per module. */
const MODULES: ChatModule[] = [routingModule];

/** The status line's texts, the modules' included */
export const TOOL_STATUS: Record<string, string> = Object.assign(
  {},
  CORE_STATUS,
  ...MODULES.map((module) => module.toolStatus ?? {})
);

/** @summary One instance of each module, for one chat window. */
export const createModules = (
  map: OlMap,
  app: AiChatApp
): ReadonlyMap<string, ModuleInstance> =>
  new Map(MODULES.map((module) => [module.id, module.create({ map, app })]));
