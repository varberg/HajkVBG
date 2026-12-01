import type { ComponentType } from "react";

import type Feature from "ol/Feature";
import type OlMap from "ol/Map";

import type { AiChatApp, DownloadFormat, McpResultEvent } from "../types";

/**
 * What a module may do with the answer it shows something for. The two
 * setters are separate, as a module can have its card at once and what it
 * drew only after a fetch.
 */
export interface AnswerHandle {
  id: number;
  /** Aborts with the answer */
  signal: AbortSignal;
  /** Tell the user something under the answer, such as that a part failed */
  notice(text: string): void;
  /** Kept in ChatMessage.modules[id], and given to `AnswerCards` */
  setCard(data: unknown): void;
  /** Kept in DrawnItems.modules[id], and given to `downloads` and `exportFeatures` */
  setDrawn(data: unknown): void;
}

/** One module of one chat window, created by ChatModule.create */
export interface ModuleInstance {
  /** Show the items of a `show_result` event for this module */
  show(items: Record<string, unknown>[], answer: AnswerHandle): Promise<void>;
  /**
   * A result of its server with `client` exposure, sent as soon as a tool
   * returns it. The model never sees it. Without this, such results are only
   * shown through `show`, as routing does with show_route.
   */
  receive?(event: McpResultEvent, answer: AnswerHandle): void;
  /** Remove what it drew on the map, as for a new conversation */
  clear(): void;
  /** What it shows under an answer, from what it gave `setCard` */
  AnswerCards?: ComponentType<{ data: unknown; instance: ModuleInstance }>;
  /** What the download menu offers for what it drew, from `setDrawn` */
  downloads?(drawn: unknown): { any: boolean; gpx: boolean };
  /** Named and styled copies of what it drew, without what `format` can't hold */
  exportFeatures?(drawn: unknown, format: DownloadFormat): Feature[];
}

/**
 * A part of the chat for one MCP server, which shows its results. Its `id` is
 * the server's name, the same as the `module` of the `show_result` events.
 */
export interface ChatModule {
  id: string;
  /** The status line's texts for its tools, by tool name */
  toolStatus?: Record<string, string>;
  create(context: { map: OlMap; app: AiChatApp }): ModuleInstance;
}
