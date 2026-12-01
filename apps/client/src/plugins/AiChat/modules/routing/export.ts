import type Feature from "ol/Feature";
import GeoJSON from "ol/format/GeoJSON";

import type { DownloadFormat } from "../../types";
import { duration } from "./routeFormat";
import type { RouteLayer } from "./routeLayer";
import { AVOIDED_KIND, exportStyleOf } from "./routeStyles";
import { STRINGS } from "./strings";
import type { RouteSummary, RoutingDrawn } from "./types";

/** Properties that only tell the map how to draw a route */
const DRAWING_ONLY = ["numbered", "first", "last", "band", "bands"];

/**
 * @summary The features of one route, with what `styleOf` needs to draw them.
 * Also used for the downloads, which must look the same.
 * @param collection GeoJSON in the map projection
 * @param route Its place among the routes, which gives its color
 */
export function readRoute(collection: object, route: number): Feature[] {
  const read = new GeoJSON().readFeatures(collection) as Feature[];
  const stops = read.filter((f) => f.get("kind") === "stop").length;
  // The times of a reachable area, shortest first, which give their colors
  const times = [
    ...new Set(
      read
        .filter((f) => f.get("kind") === "isochrone")
        .map((f) => Number(f.get("minutes")))
    ),
  ].sort((a, b) => a - b);
  read.forEach((f) => {
    f.setProperties({
      route,
      numbered: stops > 2,
      // The server numbers the stops from 1, in the order travelled
      first: f.get("nr") === 1,
      last: stops > 1 && f.get("nr") === stops,
    });
    if (f.get("kind") === "isochrone") {
      f.setProperties({
        band: Math.max(0, times.indexOf(Number(f.get("minutes")))),
        bands: times.length,
      });
    }
  });
  return read;
}

export function routeName(summary: RouteSummary, index: number): string {
  if (summary.tool === "nearest_stops") {
    return STRINGS.nearestStops;
  }
  if (summary.tool === "line_info") {
    return [STRINGS.line, summary.line].filter(Boolean).join(" ");
  }
  if (summary.tool === "reachable_within") {
    return [STRINGS.reach, summary.from].filter(Boolean).join(" ");
  }
  const places =
    summary.from && summary.to ? `: ${summary.from} → ${summary.to}` : "";
  return `${STRINGS.route} ${index + 1}${places}`;
}

/**
 * A place by its label, a public transport stop by its name, closed roads as
 * such, a reachable area by its time, else the route
 */
function featureName(feature: Feature, routeName: string): string {
  switch (feature.get("kind")) {
    case AVOIDED_KIND:
      return `${routeName} – ${STRINGS.closedRoads.toLowerCase()}`;
    case "stop":
    case "point":
      return feature.get("label");
    case "line_stop":
    case "transit_stop":
      return feature.get("stop");
    case "isochrone": {
      const time = duration(feature.get("minutes"));
      return time === null ? routeName : `${routeName} – ${time}`;
    }
    default:
      return routeName;
  }
}

/** What the download menu offers for what an answer drew */
export function routeDownloads(drawn: RoutingDrawn): {
  any: boolean;
  gpx: boolean;
} {
  const any = drawn.collections.some((collection) => collection !== null);
  return { any, gpx: any };
}

/**
 * @returns Copies of the routes an answer drew, with a name and a plain style
 * each. Routes that are unchecked on the map are left out, and so are the
 * closed roads in GPX, which a GPS would follow.
 */
export function exportRoutes(
  drawn: RoutingDrawn,
  layer: RouteLayer,
  format: DownloadFormat
): Feature[] {
  const { collections, shownId, names } = drawn;
  return collections.flatMap((collection, route) => {
    if (collection === null || layer.isVisible(shownId, route) === false) {
      return [];
    }
    return readRoute(collection, route)
      .filter(
        (feature) => format !== "gpx" || feature.get("kind") !== AVOIDED_KIND
      )
      .map((feature) => {
        feature.setStyle(exportStyleOf(feature));
        DRAWING_ONLY.forEach((key) => feature.unset(key));
        feature.setProperties({
          name: featureName(feature, names[route]),
          // Counted from 1, as in the answer
          route: route + 1,
        });
        return feature;
      });
  });
}
