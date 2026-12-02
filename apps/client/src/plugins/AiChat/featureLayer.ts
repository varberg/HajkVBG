import type Feature from "ol/Feature";
import { createEmpty, extend, getCenter, isEmpty } from "ol/extent";
import type { Extent } from "ol/extent";
import GeoJSON from "ol/format/GeoJSON";
import {
  LineString,
  MultiLineString,
  MultiPoint,
  MultiPolygon,
  Point,
  Polygon,
} from "ol/geom";
import type { Coordinate } from "ol/coordinate";
import VectorLayer from "ol/layer/Vector";
import type OlMap from "ol/Map";
import MapBrowserEvent from "ol/MapBrowserEvent";
import VectorSource from "ol/source/Vector";
import type { Style } from "ol/style";

import FeatureStyle from "../../components/Search/utils/FeatureStyle";

import type { FeatureSet, ShownFeatures, ShownSource } from "./types";

const LAYER_PREFIX = "pluginAiChatFeatures:";
// Under the routes (5000/4999) and Search's layers (5000)
const Z_INDEX = 4990;
const FIT_PADDING = [20, 20, 20, 20];
const DEFAULT_MAX_ZOOM = 16;
const FIT_DURATION = 500;

/** Set on the features as Search did, not as properties, which would show in the infobox */
export type ShownFeature = Feature & {
  featureTitle?: string;
  useMarkerIcon?: boolean;
  /** From Backend, the same in every result, see FeatureSet.keys */
  shownKey?: string;
};

/** The display field values joined with " | ", as in Search.jsx, where "x" is the text x */
function titleOf(feature: Feature, displayFields: string[]): string {
  return displayFields
    .map((field) =>
      /^".*"$/.test(field) ? field.replaceAll('"', "") : feature.get(field)
    )
    .map((value) => (Array.isArray(value) ? value.join(", ") : value))
    .filter((value) => value !== undefined && value !== null && value !== "")
    .join(" | ");
}

/**
 * @summary The features of a set from Backend, ready for the layer, the list
 * under the answer and the downloads.
 */
export function readFeatures({
  source,
  featureCollection,
  keys,
}: FeatureSet): ShownFeature[] {
  const features = new GeoJSON().readFeatures(
    featureCollection
  ) as ShownFeature[];
  return features.map((feature, i) => {
    feature.shownKey = keys?.[i];
    // Infoclick splits the id as a string, and a number throws. Other ids are
    // kept, as they end up in the downloads.
    const id = feature.getId();
    if (typeof id === "number") {
      feature.setId(String(id));
    }
    feature.featureTitle = titleOf(feature, source.displayFields);
    // FeatureStyle draws the points with the marker
    feature.useMarkerIcon = true;
    return feature;
  });
}

/** Where a click on the feature hits it */
function clickPointOf(feature: Feature): Coordinate | null {
  const geometry = feature.getGeometry();
  if (geometry instanceof Point) {
    return geometry.getCoordinates();
  }
  if (geometry instanceof MultiPoint) {
    return geometry.getPoint(0)?.getCoordinates() ?? null;
  }
  if (geometry instanceof Polygon) {
    return geometry.getInteriorPoint().getCoordinates();
  }
  if (geometry instanceof MultiPolygon) {
    return geometry.getInteriorPoints().getPoint(0)?.getCoordinates() ?? null;
  }
  if (geometry instanceof LineString) {
    return geometry.getCoordinateAt(0.5);
  }
  if (geometry instanceof MultiLineString) {
    return geometry.getLineString(0)?.getCoordinateAt(0.5) ?? null;
  }
  return geometry ? getCenter(geometry.getExtent()) : null;
}

/**
 * @summary The features that the chat shows, one system layer per source, so
 * that clicking one opens infoclick with the source's caption and infobox.
 * The layers are added to the map on first use, and what is shown replaces
 * what was shown before.
 */
export class FeatureLayer {
  #map: OlMap;
  #style: FeatureStyle;
  #maxZoom: number;
  /** By source id */
  #layers = new Map<string, VectorLayer<VectorSource>>();
  #canClick: () => boolean;

  /**
   * @param searchOptions Search's options, for the style and the zoom cap
   * @param canClick Whether no open tool would act on a click, see `focus`
   */
  constructor(
    map: OlMap,
    searchOptions: Record<string, unknown>,
    canClick: () => boolean
  ) {
    this.#map = map;
    this.#canClick = canClick;
    this.#style = new FeatureStyle(searchOptions);
    const maxZoom = searchOptions.fitToResultMaxZoom;
    this.#maxZoom =
      typeof maxZoom === "number" && maxZoom !== -1
        ? maxZoom
        : DEFAULT_MAX_ZOOM;
  }

  /**
   * @summary Show these features instead of what was shown before.
   * @param fit Whether to zoom to all of them
   */
  show(sets: ShownFeatures[], { fit = true } = {}): void {
    this.clear();
    sets.forEach(({ source, features }) => {
      features.forEach((feature) =>
        feature.setStyle(
          this.#style.getDefaultSearchResultStyle(feature) as Style
        )
      );
      this.#layerFor(source).getSource()?.addFeatures(features);
    });
    if (fit) {
      const extent = createEmpty();
      this.#layers.forEach((layer) => {
        const sourceExtent = layer.getSource()?.getExtent();
        if (sourceExtent) {
          extend(extent, sourceExtent);
        }
      });
      this.#fit(extent);
    }
  }

  clear(): void {
    this.#layers.forEach((layer) => layer.getSource()?.clear());
  }

  /** Whether the feature is on the map now */
  contains(feature: Feature): boolean {
    return [...this.#layers.values()].some(
      (layer) => layer.getSource()?.hasFeature(feature) ?? false
    );
  }

  /**
   * @summary Zoom to a feature on the map, and click it, so that infoclick
   * shows it, as if the user had clicked it.
   * @description The click goes to every `singleclick` listener, and tools act
   * on it, such as Sketch deleting what is under it. Infoclick skips a click
   * while a tool holds `clickLock`, so then the feature is only zoomed to.
   * Some tools act without the lock, so it's also only zoomed to while
   * `canClick` says no.
   */
  focus(feature: Feature): void {
    const geometry = feature.getGeometry();
    if (geometry === undefined) {
      return;
    }
    this.#fit(geometry.getExtent(), (done) => {
      if (!done) {
        // The user moved the map meanwhile
        return;
      }
      // Waiting for `rendercomplete` would wait for every WMS tile, and it
      // never fires if the view didn't change
      this.#map.renderSync();
      this.#click(feature);
    });
  }

  #fit(extent: Extent, callback?: (done: boolean) => void): void {
    if (isEmpty(extent)) {
      return;
    }
    this.#map.getView().fit(extent, {
      padding: FIT_PADDING,
      maxZoom: this.#maxZoom,
      duration: FIT_DURATION,
      callback,
    });
  }

  #click(feature: Feature): void {
    const clickLock = (this.#map as OlMap & { clickLock?: Set<unknown> })
      .clickLock;
    const coordinate = clickPointOf(feature);
    if (
      (clickLock?.size ?? 0) > 0 ||
      !this.#canClick() ||
      coordinate === null
    ) {
      return;
    }
    const pixel = this.#map.getPixelFromCoordinate(coordinate);
    if (pixel === null) {
      return;
    }
    // For listeners that read the position from the browser's event
    const viewport = this.#map.getViewport()?.getBoundingClientRect();
    const originalEvent = new PointerEvent("click", {
      clientX: (viewport?.left ?? 0) + pixel[0],
      clientY: (viewport?.top ?? 0) + pixel[1],
    });
    const event = new MapBrowserEvent("singleclick", this.#map, originalEvent);
    event.pixel = pixel;
    event.coordinate = coordinate;
    this.#map.dispatchEvent(event);
  }

  #layerFor(source: ShownSource): VectorLayer<VectorSource> {
    let layer = this.#layers.get(source.id);
    if (layer === undefined) {
      layer = new VectorLayer({
        source: new VectorSource({ wrapX: false }),
        zIndex: Z_INDEX,
      });
      this.#map.addLayer(layer);
      this.#layers.set(source.id, layer);
    }
    const information = source.infobox ?? "";
    // Set each time, in case the source has changed in Backend since
    layer.setProperties({
      layerType: "system",
      name: LAYER_PREFIX + source.id,
      caption: source.caption,
      information,
      queryable: true,
      // The legacy infoclick reads the caption and template from here only
      layerInfo: {
        caption: source.caption,
        information,
        displayFields: source.displayFields.join(","),
      },
    });
    return layer;
  }
}
