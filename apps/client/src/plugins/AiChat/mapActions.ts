import type Feature from "ol/Feature";
import type OlMap from "ol/Map";

import type LayerControlModel from "../../models/LayerControlModel";
import type ToolControlModel from "../../models/ToolControlModel";

import type { ChatStore } from "./chatStore";
import { UI_STRINGS } from "./constants";
import {
  collectFeatures,
  downloadFeatures,
  hasGpxContent,
} from "./exportDrawn";
import { FeatureLayer, readFeatures } from "./featureLayer";
import type { ShownFeature } from "./featureLayer";
import type { AnswerHandle, ModuleInstance } from "./modules/types";
import type {
  AiChatApp,
  ChatAction,
  DownloadFormat,
  DrawnItems,
  FeatureSet,
  McpResultEvent,
  Preset,
  ResultAction,
  ShownFeatures,
} from "./types";

interface MapActionsOptions {
  app: AiChatApp;
  map: OlMap;
  /** The chat modules, by id, see modules/index.ts */
  modules: ReadonlyMap<string, ModuleInstance>;
  /** Where each answer's notices, shown features and downloads go */
  store: Pick<ChatStore, "addNotice" | "updateMessage">;
}

/**
 * Tools that act on any map click while their window is open, without taking
 * `map.clickLock`, so a row under an answer must not click for infoclick then
 */
const CLICKING_TOOLS = ["attributeeditor", "routing", "kir", "fir"];

/** The same for a feature in every result, also without a stable id */
const keyOf = (feature: Feature) =>
  (feature as ShownFeature).shownKey ?? feature.getId();

/**
 * @summary The sets with the added ones, by source, without showing a feature
 * twice. New arrays, so that the answer re-renders.
 */
function mergeSets(
  before: ShownFeatures[],
  added: ShownFeatures[]
): ShownFeatures[] {
  const merged = before.map((set) => ({ ...set, features: [...set.features] }));
  added.forEach(({ source, features }) => {
    let set = merged.find((s) => s.source.id === source.id);
    if (set === undefined) {
      set = { source, features: [] };
      merged.push(set);
    }
    const keys = new Set(set.features.map(keyOf));
    set.features.push(
      ...features.filter((feature) => {
        const key = keyOf(feature);
        if (key === undefined) {
          return true;
        }
        // Also a repeat within the added ones
        const repeat = keys.has(key);
        keys.add(key);
        return !repeat;
      })
    );
  });
  return merged;
}

/**
 * @summary What the chat does on the map: the actions from Backend, and what
 * each answer drew there, for the downloads.
 */
export class MapActions {
  #app: AiChatApp;
  #olMap: OlMap;
  #modules: ReadonlyMap<string, ModuleInstance>;
  #store: MapActionsOptions["store"];
  #layerControl: LayerControlModel;
  #toolControl: ToolControlModel;
  #presets: Preset[];
  /** What each answer drew, by its id, for the downloads */
  #drawn = new Map<number, DrawnItems>();
  /** The features from show_features, which never touch Search */
  #featureLayer: FeatureLayer;

  constructor({ app, map, modules, store }: MapActionsOptions) {
    this.#app = app;
    this.#olMap = map;
    this.#modules = modules;
    this.#store = store;
    this.#layerControl = app.layerControl;
    this.#toolControl = app.toolControl;
    this.#featureLayer = new FeatureLayer(
      map,
      app.plugins.search?.options ?? {},
      () => !CLICKING_TOOLS.some((id) => this.#toolControl.isToolVisible(id))
    );
    const { tools } = app.config.mapConfig as {
      tools: Array<{ type: string; options?: { presetList?: Preset[] } }>;
    };
    this.#presets =
      tools.find((tool) => tool.type === "preset")?.options?.presetList ?? [];
  }

  /** Forget what the answers drew, and remove it from the map */
  reset(): void {
    this.#drawn.clear();
    this.clearMap();
  }

  /**
   * @summary Remove what the modules and show_features drew. The user's own
   * searches are left alone.
   */
  clearMap(): void {
    this.#modules.forEach((module) => module.clear());
    this.#featureLayer.clear();
  }

  /**
   * @summary Zoom to a feature that an answer showed, and open its info. If
   * the map no longer shows it, the answer's features are shown again first.
   */
  focusFeature(answerId: number, feature: Feature): void {
    if (!this.#featureLayer.contains(feature)) {
      const drawn = this.#drawn.get(answerId);
      if (drawn === undefined) {
        return;
      }
      this.#featureLayer.show(drawn.features, { fit: false });
    }
    this.#featureLayer.focus(feature);
  }

  /**
   * @summary Download what an answer drew on the map, also after newer answers
   * have replaced it there. A module may leave out what is hidden on the map.
   */
  download(answerId: number, format: DownloadFormat): void {
    const drawn = this.#drawn.get(answerId);
    if (drawn === undefined) {
      return;
    }
    const features = collectFeatures(
      drawn,
      this.#modules,
      format,
      this.#app.plugins.search?.options ?? {}
    );
    const projection = this.#olMap.getView().getProjection();
    if (!downloadFeatures(format, features, projection)) {
      this.#store.addNotice(answerId, UI_STRINGS.nothingToDownload);
    }
  }

  /**
   * @summary Go to a place, the same way as picking it in the Preset control.
   * @returns False if the place isn't in the map config that was loaded, which
   * can happen if the config has changed since then
   */
  goToPlace(name: string): boolean {
    const preset = this.#presets.find((p) => p.name === name);
    if (preset === undefined) {
      return false;
    }
    this.#app.globalObserver.publish("preset.selectPreset", preset);
    return true;
  }

  /**
   * @summary Run an action from Backend, which has already checked that the
   * user may do it.
   * @param signal Aborts with the answer, for what is fetched along the way
   */
  runAction(action: ChatAction, answerId: number, signal: AbortSignal): void {
    switch (action.action) {
      case "open_plugin":
        // A tool in the map config isn't loaded unless it's in `availableTools` too
        if (!this.#toolControl.showTool(action.plugin)) {
          this.#store.addNotice(answerId, UI_STRINGS.pluginUnavailable);
        }
        break;
      case "close_plugin":
        this.#toolControl.hideTool(action.plugin);
        break;
      case "go_to_place":
        if (!this.goToPlace(action.place)) {
          this.#store.addNotice(answerId, UI_STRINGS.placeUnavailable);
        }
        break;
      case "set_background":
        this.#layerControl.showLayer(action.id);
        break;
      case "set_layer_visibility":
        action.ids.forEach((id) =>
          this.#layerControl.setLayerVisibility(id, action.visible)
        );
        break;
      case "show_features":
        this.#showFeatures(action.collections, answerId);
        break;
      case "show_result":
        this.#showResult(action, answerId, signal);
        break;
      case "clear_features":
        this.clearMap();
        // Or a later show_features in this answer would bring them back
        this.#setShown(answerId, []);
        break;
      default: {
        // Fails to compile when an action is added to ChatAction but not here
        const unknown: never = action;
        // A newer Backend can send actions that this client doesn't know
        console.warn("AiChat: unknown action", unknown);
        this.#store.addNotice(answerId, UI_STRINGS.eventFailed);
      }
    }
  }

  #addDrawn(
    answerId: number,
    update: (drawn: DrawnItems) => Partial<DrawnItems>
  ): void {
    const before = this.#drawn.get(answerId) ?? { modules: {}, features: [] };
    const drawn = { ...before, ...update(before) };
    this.#drawn.set(answerId, drawn);
    const offers = [...this.#modules].flatMap(([id, module]) =>
      drawn.modules[id] === undefined || module.downloads === undefined
        ? []
        : [module.downloads(drawn.modules[id])]
    );
    const any = drawn.features.length > 0 || offers.some((offer) => offer.any);
    const gpx =
      hasGpxContent(drawn.features) || offers.some((offer) => offer.gpx);
    this.#store.updateMessage(answerId, () => ({
      download: any ? { gpx } : null,
    }));
  }

  /**
   * @summary Show the features on the map, with those that the answer showed
   * before, and list them under the answer.
   */
  #showFeatures(sets: FeatureSet[], answerId: number): void {
    const added = sets
      .map((set) => ({ source: set.source, features: readFeatures(set) }))
      .filter(({ features }) => features.length > 0);
    if (added.length === 0) {
      return;
    }
    const before = this.#drawn.get(answerId)?.features ?? [];
    const shown = mergeSets(before, added);
    this.#setShown(answerId, shown);
    this.#featureLayer.show(shown);
  }

  /** What the answer lists under it, and offers to download */
  #setShown(answerId: number, shown: ShownFeatures[]): void {
    this.#addDrawn(answerId, () => ({ features: shown }));
    this.#store.updateMessage(answerId, () => ({ features: shown }));
  }

  /**
   * @summary Hand a result of a server with `client` exposure to its module.
   * The model was told it is shown, so a missing module gets a notice.
   */
  receiveMcpResult(
    event: McpResultEvent,
    answerId: number,
    signal: AbortSignal
  ): void {
    const module = this.#moduleFor(event.server, answerId);
    module?.receive?.(
      event,
      this.#answerHandle(event.server, answerId, signal)
    );
  }

  /** The module of that id, or null with a notice under the answer */
  #moduleFor(id: string, answerId: number): ModuleInstance | null {
    const module = this.#modules.get(id);
    if (module === undefined) {
      // A newer Backend can have servers that this client has no module for
      console.warn("AiChat: no module for", id);
      this.#store.addNotice(answerId, UI_STRINGS.eventFailed);
      return null;
    }
    return module;
  }

  #answerHandle(
    id: string,
    answerId: number,
    signal: AbortSignal
  ): AnswerHandle {
    return {
      id: answerId,
      signal,
      notice: (text) => this.#store.addNotice(answerId, text),
      setCard: (data) =>
        this.#store.updateMessage(answerId, ({ modules }) => ({
          modules: { ...modules, [id]: data },
        })),
      setDrawn: (data) =>
        this.#addDrawn(answerId, ({ modules }) => ({
          modules: { ...modules, [id]: data },
        })),
    };
  }

  /**
   * @summary Hand the results to the module named in the action, which shows
   * them under the answer and on the map.
   */
  #showResult(
    { module: id, items }: ResultAction,
    answerId: number,
    signal: AbortSignal
  ): void {
    const module = this.#moduleFor(id, answerId);
    if (module === null) {
      return;
    }
    const answer = this.#answerHandle(id, answerId, signal);
    module.show(items, answer).catch((error: unknown) => {
      if (!signal.aborted) {
        console.error(
          `AiChat: the ${id} module couldn't show its results`,
          error
        );
        this.#store.addNotice(answerId, UI_STRINGS.eventFailed);
      }
    });
  }
}
