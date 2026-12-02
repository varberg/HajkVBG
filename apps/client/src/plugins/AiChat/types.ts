import type Feature from "ol/Feature";
import type OlMap from "ol/Map";
import type { ReactNode } from "react";

import type LayerControlModel from "../../models/LayerControlModel";
import type ToolControlModel from "../../models/ToolControlModel";
import type { HajkApp } from "../../types/hajk";
import type AiChatModel from "./AiChatModel";
import type { ModuleInstance } from "./modules/types";

// ---- Plugin options (from the map config) ----

export interface AiChatOptions {
  visibleAtStart?: boolean;
  title?: string;
  description?: string;
  /** Text shown before the first question */
  introText?: string;
  /** Web page that the intro's warning links to as the municipality's privacy policy */
  privacyPolicyUrl?: string;
  /** Whether users may share what they draw with Sketch. On unless false. */
  drawnFeatures?: boolean;
  /** Read by Backend: whether answers end with follow-up questions. Off unless true. */
  suggestions?: boolean;
  target?: string;
  position?: string;
  width?: number;
  height?: number | string;
}

export type AiChatApp = HajkApp & {
  layerControl: LayerControlModel;
  toolControl: ToolControlModel;
  plugins: {
    search?: {
      options: { renderElsewhere?: boolean; [key: string]: unknown };
    };
  };
};

// ---- Component props ----

export interface AiChatProps {
  app: AiChatApp;
  map: OlMap;
  options: AiChatOptions;
  [key: string]: unknown;
}

export interface AiChatViewProps {
  model: AiChatModel;
  layerControl: LayerControlModel;
  introText: string;
  privacyPolicyUrl?: string;
}

export interface DrawnToggleProps {
  model: AiChatModel;
  checked: boolean;
  count: number;
}

export interface ChatMessageItemProps {
  message: ChatMessage;
  /** The chat modules, see modules/index.ts */
  modules: ReadonlyMap<string, ModuleInstance>;
  layerControl: LayerControlModel;
  onGoToPlace: (name: string) => void;
  onDownload: (answerId: number, format: DownloadFormat) => void;
  /** Zoom to a feature from the answer, and show its info */
  onFocusFeature: (answerId: number, feature: Feature) => void;
}

export interface DownloadMenuProps {
  /** False if all that was drawn are areas, which GPX can't hold */
  gpx: boolean;
  onDownload: (format: DownloadFormat) => void;
}

export interface FeatureResultListProps {
  sets: ShownFeatures[];
  onFocus: (feature: Feature) => void;
  /** At the end of the toggle's row, such as the download menu */
  action?: ReactNode;
}

export interface FeatureGroupProps {
  set: ShownFeatures;
  /** Whether to head the group with the source's caption */
  withCaption: boolean;
  onFocus: (feature: Feature) => void;
}

export interface FeatureRowProps {
  feature: Feature;
  /** Shown if the feature's display fields are all empty */
  caption: string;
  onFocus: (feature: Feature) => void;
}

export interface LayerResultListProps {
  items: PresentedLayer[];
  layerControl: LayerControlModel;
  onGoToPlace: (name: string) => void;
}

// ---- What Backend sends, see services/ai/orchestrator.ts and tools.ts ----

export interface PresentedLayer {
  /** Null for search-only layers, which have nothing to control on the map */
  id: string | null;
  caption: string;
  groupPath: string[];
  control: "toggle" | "background" | "place" | "none";
  /** Places only: the name as in the map config, which the caption may not be */
  place?: string;
}

export type LayerAction =
  | { action: "set_layer_visibility"; ids: string[]; visible: boolean }
  | { action: "set_background"; id: string };

export type PluginAction =
  | { action: "open_plugin"; plugin: string }
  | { action: "close_plugin"; plugin: string };

export type PlaceAction = { action: "go_to_place"; place: string };

/** What the chat's feature layer and infoclick need to show a source */
export interface ShownSource {
  id: string;
  caption: string;
  displayFields: string[];
  /** The infoclick template, in the same format as Search's infobox */
  infobox: string | null;
}

/** GeoJSON in the map's projection, with all the properties of the features */
export interface FeatureSet {
  source: ShownSource;
  featureCollection: object;
  /**
   * One per feature, the same in every result, also for a feature without a
   * stable id, so that a feature shown twice in an answer is listed once
   */
  keys?: string[];
}

export type FeatureAction =
  | { action: "show_features"; collections: FeatureSet[] }
  | { action: "clear_features" };

/**
 * A result of an MCP server with `client` exposure, which the model never
 * sees. It goes to the chat module whose id is `server`, see modules/types.ts.
 */
export interface McpResultEvent {
  type: "mcp_result";
  server: string;
  tool: string;
  /** What the model can refer to it by, such as in show_result */
  resultId: string;
  result: Record<string, unknown>;
}

/** Results for the chat module named `module`, see modules/types.ts */
export type ResultAction = {
  action: "show_result";
  module: string;
  items: Record<string, unknown>[];
};

export type ChatAction =
  LayerAction | PluginAction | PlaceAction | FeatureAction | ResultAction;

export type ChatEvent =
  | { type: "start"; conversationId: string }
  | { type: "text"; delta: string }
  | { type: "tool_status"; tool: string; status: "running" | "done" | "failed" }
  | { type: "layers"; items: PresentedLayer[] }
  | { type: "suggestions"; items: string[] }
  | ({ type: "action" } & ChatAction)
  | McpResultEvent
  | { type: "done"; truncated: boolean }
  | { type: "error"; code: string; message: string };

// ---- From the map config, see controls/PresetLinks.jsx ----

export interface Preset {
  name: string;
  presetUrl: string;
}

// ---- The state of the chat ----

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** A question only: how many drawings were shared with it */
  drawnShared: number;
  /** A question only: whether personal numbers were masked in it */
  personalNumberMasked: boolean;
  layers: PresentedLayer[];
  /** The features the answer showed on the map, by source, see FeatureLayer */
  features: ShownFeatures[];
  /** Follow-up questions, shown under the latest answer only */
  suggestions: string[];
  /** What each module shows under the answer, by module id, see AnswerCards */
  modules: Record<string, unknown>;
  /** Set if the answer drew something on the map, that can be downloaded */
  download: { gpx: boolean } | null;
  notices: string[];
  error: string | null;
  stopped: boolean;
}

export type DownloadFormat = "kml" | "gpx" | "geojson";

/** The answer's own copy of what it drew, kept after newer answers replace it */
export interface DrawnItems {
  /** What each module drew, by module id, for its `downloads` and `exportFeatures` */
  modules: Record<string, unknown>;
  /** The features shown on the map, by source, with their `featureTitle` set */
  features: ShownFeatures[];
}

/** Features from one source, see featureLayer.ts */
export interface ShownFeatures {
  source: ShownSource;
  features: Feature[];
}

export interface ChatState {
  messages: ChatMessage[];
  running: boolean;
  /** The tool that the model is using right now */
  activeTool: string | null;
  /** Whether the next question takes what the user has drawn */
  includeDrawn: boolean;
}

/** A drawing as sent to Backend, see services/ai/features/drawn.ts */
export interface SharedDrawing {
  id: string;
  title: string | null;
  /** GeoJSON in the map projection */
  geometry: object;
}

/**
 * What `LayerControlModel.getLayerStateSnapshot()` returns. `state` is only set
 * for a tree group folder, and `visibleSubLayers` for everything else.
 */
export interface LayerSnapshot {
  visible: boolean;
  visibleSubLayers?: string[];
  state?: "all" | "some" | "none";
}
