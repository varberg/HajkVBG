import type { ModuleInstance } from "../types";
import type { RoutingInstance } from "./index";
import RouteCard from "./RouteCard";
import { routeColor } from "./routeStyles";
import type { RoutingCards } from "./types";

/** The cards of the routes an answer showed, in the order of their colors */
function RouteCards({
  data,
  instance,
}: {
  data: unknown;
  instance: ModuleInstance;
}) {
  const { routes, shownId } = data as RoutingCards;
  const { layer } = instance as RoutingInstance;
  return routes.map((summary, index) => (
    <RouteCard
      // The order is fixed once shown, and the color follows it
      // eslint-disable-next-line @eslint-react/no-array-index-key
      key={index}
      summary={summary}
      color={routeColor(index)}
      routeLayer={layer}
      shownId={shownId}
      index={index}
    />
  ));
}

export default RouteCards;
