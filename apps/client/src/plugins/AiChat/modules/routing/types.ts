import type { RouteLayer } from "./routeLayer";

// ---- What the routing tools of Backend send, see mcp/servers/routing ----

export interface RouteStreet {
  name: string;
  km: number;
  minutes: number;
}

export interface RouteLeg {
  leg: number;
  from: string;
  to: string;
  minutes: number | null;
  km: number | null;
  /** The lines taken, by transit */
  lines?: string[];
}

/** One step of a transit route: a walk, a wait at a stop or a ride */
export interface TransitStep {
  walk_min?: number;
  km?: number;
  /** The streets of a walk */
  via?: string[];
  wait_min?: number;
  /** Where the wait is */
  at?: string;
  ride_min?: number;
  line?: string;
  towards?: string;
  from?: string;
  to?: string;
  trips_per_hour?: number;
}

export interface LineStop {
  stop: string;
  /** From the first stop */
  minutes: number;
}

/** One direction of a public transport line */
export interface LineVariant {
  direction_id: number;
  from: string;
  to: string;
  towards?: string;
  trips_per_hour?: number;
  run_minutes?: number;
  km?: number;
  stops: LineStop[];
}

/** A stop near a place, by walking */
export interface NearStop {
  stop: string;
  walk_min: number;
  walk_m: number;
  lines?: string[];
  departures_per_hour?: number;
}

/** The nearest stops of one place, from nearest_stops */
export interface PlaceStops {
  point: string;
  snap_m?: number;
  stops: NearStop[];
}

/** How far one gets within one of the times of reachable_within */
export interface ReachBand {
  minutes: number;
  area_km2?: number;
  road_km?: number;
  /** As the crow flies, to the farthest point reached */
  max_km?: number;
  km_by_direction?: Record<string, number>;
  farthest_road?: string | null;
  cell_m?: number;
}

/**
 * The whole result of a routing tool, which the model only sees a part of. The
 * fields depend on `tool` and `mode`, see the routing MCP server.
 */
export interface RouteSummary {
  tool: string;
  mode?: string;
  from?: string;
  to?: string;
  minutes?: number | null;
  km?: number | null;
  streets?: RouteStreet[];
  streets_truncated?: number;
  legs?: RouteLeg[];
  total_minutes?: number;
  total_km?: number;
  /** reachable_within, one per time, shortest first */
  bands?: ReachBand[];
  /** Transit */
  walk_min?: number;
  wait_min?: number;
  ride_min?: number;
  changes?: number;
  steps?: TransitStep[];
  /** line_info */
  line?: string;
  name?: string | null;
  variants?: LineVariant[];
  /** nearest_stops */
  results?: PlaceStops[];
  /** With `avoid` */
  avoided?: AvoidedArea[];
  minutes_without_avoid?: number | null;
  km_without_avoid?: number | null;
  [key: string]: unknown;
}

/** An area that a route avoided, see `avoid` in the routing MCP server */
export interface AvoidedArea {
  area: string;
  road_links_closed?: number;
  roads?: string[];
  /** False if it was left out, such as an area closed for cars on a bike route */
  applied?: boolean;
}

/** `url` is a signed link to GeoJSON in the map's projection, on the MCP server */
export interface ShownRoute {
  url: string;
  kind: "route" | "reach" | "line" | "stops";
  summary: RouteSummary;
}

// ---- What the module keeps per answer ----

/** ChatMessage.modules.routing: the cards under the answer */
export interface RoutingCards {
  /** In the order of their colors */
  routes: RouteSummary[];
  /** Which showing on the map they are, see RouteLayer */
  shownId: number;
}

/** DrawnItems.modules.routing: what the answer drew, for the downloads */
export interface RoutingDrawn {
  /** GeoJSON in the map projection, one per route, as for RouteLayer.show */
  collections: Array<object | null>;
  /** The showing on the map, so that routes unchecked there are left out */
  shownId: number;
  names: string[];
}

export interface RouteCardProps {
  summary: RouteSummary;
  /** The color of the route on the map */
  color: string;
  routeLayer: RouteLayer;
  shownId: number | null;
  /** Its place among the routes of the answer */
  index: number;
}
