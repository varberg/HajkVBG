// The routing module's texts, in Swedish like the rest of the chat

export const STRINGS = {
  showRoute: "Visa rutten på kartan",
  routeUnavailable: "En eller flera rutter kunde inte visas på kartan.",
  route: "Rutt",
  reach: "Nåbart område",
  line: "Linje",
  streets: "Gator längs vägen",
  legs: "Delsträckor",
  steps: "Resans delar",
  stops: "Hållplatser",
  nearestStops: "Närmaste hållplatser",
  places: (count: number) => (count === 1 ? "1 plats" : `${count} platser`),
  departuresPerHour: (departures: string) => `${departures} avg./h`,
  meters: "m",
  walk: "Gå",
  walkTime: "gång",
  waitTime: "väntan",
  rideTime: "åktid",
  waitAt: (line: string | undefined, at: string | undefined) =>
    ["Vänta", line && `på linje ${line}`, at && `vid ${at}`]
      .filter(Boolean)
      .join(" "),
  towards: "mot",
  changes: (count: number) =>
    count === 0 ? "inga byten" : count === 1 ? "1 byte" : `${count} byten`,
  tripsPerHour: (trips: string) => `${trips} turer/h`,
  transitNote:
    "Typisk restid med genomsnittlig väntan, inte en tidtabell. Se trafikbolaget för avgångar.",
  moreStreets: (count: number) => `och ${count} till`,
  seconds: "s",
  minutes: "min",
  hours: "h",
  km: "km",
  squareKm: "km²",
  avoided: (count: number) =>
    count === 1 ? "Undviker 1 område" : `Undviker ${count} områden`,
  detour: (time: string) => `${time} längre än utan`,
  noDetour: "ingen omväg",
  closedRoads: "Avstängda vägar",
};

export const MODE_NAMES: Record<string, string> = {
  car: "Bil",
  bike: "Cykel",
  walk: "Gång",
  transit: "Kollektivtrafik",
  bus: "Buss",
  rail: "Tåg",
  tram: "Spårvagn",
  ferry: "Färja",
};

/** Merged into the chat's TOOL_STATUS, see modules/index.ts */
export const TOOL_STATUS: Record<string, string> = {
  route: "Beräknar rutten…",
  multi_stop_route: "Beräknar rutten…",
  travel_time_matrix: "Jämför restider…",
  reachable_within: "Beräknar nåbart område…",
  find_street: "Letar efter gatan…",
  road_info: "Läser om vägen…",
  line_info: "Läser om linjen…",
  nearest_stops: "Letar efter närmaste hållplatser…",
  show_route: "Visar rutten på kartan…",
};
