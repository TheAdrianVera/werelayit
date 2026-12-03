export const HQ_ADDRESS = "2311 N Keystone Ave., Chicago, IL 60639";
export const HQ_ID = "hq";

export type LatLng = {
  lat: number;
  lng: number;
};

/** South and west Chicago, nearby suburbs, and HQ on the northwest side. */
const DELIVERY_BOUNDS = {
  south: 41.6,
  north: 42.05,
  west: -87.95,
  east: -87.52,
};

export function addressKey(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function coordKey(point: LatLng): string {
  return `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`;
}

export function drivePairKey(from: LatLng, to: LatLng): string {
  return `${coordKey(from)}|${coordKey(to)}`;
}

export function inDeliveryArea(point: LatLng): boolean {
  return (
    point.lat >= DELIVERY_BOUNDS.south &&
    point.lat <= DELIVERY_BOUNDS.north &&
    point.lng >= DELIVERY_BOUNDS.west &&
    point.lng <= DELIVERY_BOUNDS.east
  );
}

export function geocodeQuery(raw: string): string {
  const text = addressKey(raw);
  if (/chicago/i.test(text)) return text;
  if (/,\s*[A-Za-z]/.test(text)) return text;
  return `${text}, Chicago, IL`;
}

export function straightLineMeters(from: LatLng, to: LatLng): number {
  const earthRadius = 6_371_000;
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLat = ((to.lat - from.lat) * Math.PI) / 180;
  const dLng = ((to.lng - from.lng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** About 20 mph, used only when Google has no road between two points. */
export function straightLineSeconds(meters: number): number {
  return Math.max(0, Math.round(meters / 8.94));
}

export function pointToken(point: LatLng): string {
  return `${point.lat},${point.lng}`;
}
