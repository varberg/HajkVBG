import { saveAs } from "file-saver";
import Feature from "ol/Feature";
import { asArray } from "ol/color";
import GeoJSON from "ol/format/GeoJSON";
import GPX from "ol/format/GPX";
import KML from "ol/format/KML";
import { LineString, MultiLineString, MultiPoint } from "ol/geom";
import type { ProjectionLike } from "ol/proj";
import { Style } from "ol/style";

import FeatureStyle from "../../components/Search/utils/FeatureStyle";

import type { ModuleInstance } from "./modules/types";
import type { DownloadFormat, DrawnItems, ShownFeatures } from "./types";

/**
 * @summary Download what an answer drew on the map, as KML, GPX or GeoJSON.
 * @description All three are written in WGS84, as the formats expect. Only KML
 * has styles, so each feature gets a plain copy of its style on the map, and a
 * dashed one its dashes in the form Hajk's Sketch reads. GPX can't hold areas,
 * and leaves them out. What the modules drew comes from their `exportFeatures`.
 */

const FILES: Record<DownloadFormat, { type: string; extension: string }> = {
  kml: {
    type: "application/vnd.google-earth.kml+xml;charset=utf-8",
    extension: "kml",
  },
  gpx: { type: "application/gpx+xml;charset=utf-8", extension: "gpx" },
  geojson: { type: "application/geo+json;charset=utf-8", extension: "geojson" },
};

const isArea = (feature: Feature) =>
  /Polygon$/.test(feature.getGeometry()?.getType() ?? "");

/** Whether a GPX file would have any of the shown features in it */
export const hasGpxContent = (sets: ShownFeatures[]): boolean =>
  sets.some(({ features }) =>
    features.some(
      (feature) => feature.getGeometry() !== undefined && !isArea(feature)
    )
  );

/**
 * @returns Copies of what was drawn, with a name and a plain style each: what
 * each module gives for `format`, then the features the chat showed.
 */
export function collectFeatures(
  drawn: DrawnItems,
  modules: ReadonlyMap<string, ModuleInstance>,
  format: DownloadFormat,
  searchOptions: object
): Feature[] {
  const fromModules = [...modules].flatMap(([id, module]) =>
    drawn.modules[id] === undefined
      ? []
      : (module.exportFeatures?.(drawn.modules[id], format) ?? [])
  );

  // The same style as they have on the map, see featureLayer.ts
  const featureStyle = new FeatureStyle(searchOptions);
  const shown = drawn.features.flatMap(({ features }) => features);
  const features = shown.map((original) => {
    const copy = original.clone();
    const title = (original as Feature & { featureTitle?: string })
      .featureTitle;
    if (title && copy.get("name") === undefined) {
      copy.set("name", title);
    }
    copy.setStyle(featureStyle.getDefaultSearchResultStyle(original) as Style);
    return copy;
  });

  return [...fromModules, ...features];
}

/** GPX has points, routes and tracks. A GPS recalculates a route, so tracks. */
function toGpxFeatures(features: Feature[]): Feature[] {
  const gpx = features.flatMap((feature) => {
    const geometry = feature.getGeometry();
    if (geometry instanceof LineString) {
      feature.setGeometry(new MultiLineString([geometry.getCoordinates()]));
      return [feature];
    }
    if (geometry instanceof MultiPoint) {
      return geometry
        .getPoints()
        .map(
          (point) => new Feature({ name: feature.get("name"), geometry: point })
        );
    }
    return geometry?.getType() === "Point" ||
      geometry instanceof MultiLineString
      ? [feature]
      : [];
  });
  // The points come first in a GPX file
  const isPoint = (f: Feature) => f.getGeometry()?.getType() === "Point";
  return [...gpx.filter(isPoint), ...gpx.filter((f) => !isPoint(f))];
}

const hexAndOpacity = (color: unknown): [string, number] | null => {
  if (typeof color !== "string" && !Array.isArray(color)) {
    return null;
  }
  const [r, g, b, a] = asArray(color as string);
  const hex = [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
  return [`#${hex}`, a];
};

/**
 * The colors as simplestyle properties, which isn't a standard but is read
 * by geojson.io and other viewers
 */
function simpleStyle(feature: Feature): Record<string, unknown> {
  const style = feature.getStyle() as Style;
  const stroke = hexAndOpacity(style.getStroke()?.getColor());
  const fill = hexAndOpacity(style.getFill()?.getColor());
  const type = feature.getGeometry()?.getType() ?? "";
  if (/Point$/.test(type)) {
    const color = (fill ?? stroke)?.[0];
    return color ? { "marker-color": color } : {};
  }
  return {
    ...(stroke && {
      stroke: stroke[0],
      "stroke-opacity": stroke[1],
      "stroke-width": style.getStroke()?.getWidth() ?? 1,
    }),
    ...(fill && isArea(feature) && { fill: fill[0], "fill-opacity": fill[1] }),
  };
}

/**
 * @summary A dashed line or area in the form Sketch saves its style in KML, so
 * that it's dashed again when imported into Hajk. Other viewers ignore it.
 * @param feature With a plain style, as in `collectFeatures`
 * @returns JSON for the `EXTRACTED_STYLE` property, or null if it isn't dashed
 */
export function hajkStyleOf(feature: Feature): string | null {
  const style = feature.getStyle();
  const stroke = style instanceof Style ? style.getStroke() : null;
  const dash = stroke?.getLineDash();
  if (
    !stroke ||
    !dash?.length ||
    /Point$/.test(feature.getGeometry()?.getType() ?? "")
  ) {
    return null;
  }
  const rgba = (color: unknown) => {
    const [r, g, b, a] = asArray(color as string);
    return `rgba(${r},${g},${b},${a})`;
  };
  const fill = (style as Style).getFill()?.getColor();
  return JSON.stringify({
    strokeStyle: {
      color: rgba(stroke.getColor()),
      dash,
      width: stroke.getWidth(),
    },
    fillStyle: fill ? { color: rgba(fill) } : null,
    imageStyle: null,
    zIndex: 0,
  });
}

function write(
  format: DownloadFormat,
  features: Feature[],
  featureProjection: ProjectionLike
): string | null {
  const options = { featureProjection, dataProjection: "EPSG:4326" };
  if (format === "kml") {
    features.forEach((feature) => {
      const hajkStyle = hajkStyleOf(feature);
      if (hajkStyle !== null) {
        feature.set("EXTRACTED_STYLE", hajkStyle);
      }
    });
    return new KML().writeFeatures(features, options);
  }
  if (format === "gpx") {
    const gpx = toGpxFeatures(features);
    return gpx.length > 0 ? new GPX().writeFeatures(gpx, options) : null;
  }
  features.forEach((feature) => {
    feature.setProperties(simpleStyle(feature));
    if (feature.get("title") === undefined && feature.get("name")) {
      feature.set("title", feature.get("name"));
    }
  });
  return new GeoJSON().writeFeatures(features, { ...options, decimals: 7 });
}

/** @returns False if there was nothing to download */
export function downloadFeatures(
  format: DownloadFormat,
  features: Feature[],
  featureProjection: ProjectionLike
): boolean {
  const text =
    features.length > 0 ? write(format, features, featureProjection) : null;
  if (text === null) {
    return false;
  }
  const { type, extension } = FILES[format];
  // Colons aren't allowed in file names on Windows
  const stamp = new Date().toLocaleString("sv-SE").replace(/:/g, ".");
  saveAs(new Blob([text], { type }), `AI-chatt ${stamp}.${extension}`);
  return true;
}
