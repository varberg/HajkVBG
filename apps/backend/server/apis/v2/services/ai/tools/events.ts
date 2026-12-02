// What the tools send to the browser. The client's plugins/AiChat/types.ts
// mirrors these, so change both together.
import type { Feature } from "../features/geojson.ts";

export type LayerControl = "toggle" | "background" | "place" | "none";

export interface PresentedLayer {
  /** Null for search-only layers, which have nothing to control on the map. */
  id: string | null;
  caption: string;
  groupPath: string[];
  control: LayerControl;
  /** Places only: the name to go to, see CatalogRecord.presetName. */
  place?: string;
}

export type PluginAction = "open_plugin" | "close_plugin";

/**
 * What the chat's hit layer and infoclick need to show a source. The client's
 * layer for the source gets the caption, and the infobox as its infoclick
 * template, which has the same format.
 */
export interface ShownSource {
  id: string;
  caption: string;
  displayFields: string[];
  infobox: string | null;
}

/** Features for the chat's hit layer, with all properties for the infobox. */
export interface FeatureSet {
  source: ShownSource;
  featureCollection: { type: "FeatureCollection"; features: Feature[] };
  /**
   * One per feature, the same in every result, also for a feature without a
   * stable id, so that the client lists a feature shown twice in an answer once.
   */
  keys: string[];
}

export type ToolEvent =
  | { type: "layers"; items: PresentedLayer[] }
  /** Follow-up questions the user can send with a click. */
  | { type: "suggestions"; items: string[] }
  | {
      type: "action";
      action: "set_layer_visibility";
      ids: string[];
      visible: boolean;
    }
  | { type: "action"; action: "set_background"; id: string }
  | { type: "action"; action: PluginAction; plugin: string }
  | { type: "action"; action: "go_to_place"; place: string }
  | { type: "action"; action: "show_features"; collections: FeatureSet[] }
  | { type: "action"; action: "clear_features" }
  | {
      /**
       * Results for the client module named `module` to show, which is the
       * name of an MCP server. What the items hold is up to the module.
       */
      type: "action";
      action: "show_result";
      module: string;
      items: Record<string, unknown>[];
    }
  | {
      /** The result of an MCP server with `client` exposure, see exposure.ts. */
      type: "mcp_result";
      server: string;
      tool: string;
      resultId: string;
      result: Record<string, unknown>;
    };
