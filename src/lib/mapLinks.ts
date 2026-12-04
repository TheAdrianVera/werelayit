/** Origin + up to 9 intermediate waypoints + destination. */
export const MAX_LEG_POINTS = 11;

export function googleMapsDirectionsUrl(address: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
}

export function appleMapsDirectionsUrl(address: string): string {
  return `https://maps.apple.com/directions?destination=${encodeURIComponent(address)}&mode=driving`;
}

export function googleMapsLegUrl(points: readonly string[]): string {
  if (points.length < 2) return googleMapsDirectionsUrl(points[0] ?? "");
  const params = new URLSearchParams({
    api: "1",
    origin: points[0] ?? "",
    destination: points[points.length - 1] ?? "",
    travelmode: "driving",
  });
  const waypoints = points.slice(1, -1);
  if (waypoints.length > 0) params.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function appleMapsLegUrl(addresses: readonly string[]): string {
  const cleaned = addresses.map((address) => address.trim()).filter(Boolean);
  if (cleaned.length < 2) return appleMapsDirectionsUrl(cleaned[0] ?? "");
  const source = cleaned[0];
  const destination = cleaned[cleaned.length - 1];
  const waypoints = cleaned.slice(1, -1);
  const params = [
    `source=${encodeURIComponent(source)}`,
    ...waypoints.map((address) => `waypoint=${encodeURIComponent(address)}`),
    `destination=${encodeURIComponent(destination)}`,
    "mode=driving",
  ];
  return `https://maps.apple.com/directions?${params.join("&")}`;
}

export function chunkRoutePoints(
  points: readonly string[],
  maxPoints = MAX_LEG_POINTS,
): string[][] {
  const legs: string[][] = [];
  if (maxPoints < 2) return legs;
  let index = 0;
  while (index < points.length - 1) {
    const end = Math.min(points.length, index + maxPoints);
    const slice = points.slice(index, end);
    if (slice.length >= 2) legs.push(slice);
    if (end >= points.length) break;
    index = end - 1;
  }
  return legs;
}
