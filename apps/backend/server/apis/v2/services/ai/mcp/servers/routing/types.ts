/**
 * A route, reachable area, line or nearest stops for the map, which the client
 * module of the same name shows. A type and not an interface, so that it fits
 * the `items` of a `show_result` event.
 */
export type ShownRoute = {
  /** Signed and short-lived, fetched by the browser. Never shown to the model. */
  url: string;
  kind: "route" | "reach" | "line" | "stops";
  /** The whole result, which the model only got part of. */
  summary: Record<string, unknown>;
};
