import "server-only";

import path from "node:path";
import {
  addressKey,
  geocodeQuery,
  inDeliveryArea,
  type LatLng,
} from "@/lib/geo";
import { mutateJson, readJsonFile } from "@/lib/json-file";
import { mapsApiKey } from "@/lib/maps-key";
import { mapPool } from "@/lib/pool";

const filePath = path.join(process.cwd(), "data", "geocodes.json");
const GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";
const BOUNDS = "41.60,-87.95|42.05,-87.52";

export type GeocodeStatus = "ok" | "needs_review" | "failed";

export type GeocodeEntry = {
  raw: string;
  query: string;
  formatted: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  lat: number | null;
  lng: number | null;
  status: GeocodeStatus;
  reason: string;
  updatedAt: string;
};

type GeocodeComponent = {
  long_name: string;
  short_name: string;
  types: string[];
};

type GeocodeResult = {
  formatted_address?: string;
  partial_match?: boolean;
  address_components?: GeocodeComponent[];
  geometry?: {
    location?: { lat?: number; lng?: number };
    location_type?: string;
  };
};

type GeocodeResponse = {
  status?: string;
  error_message?: string;
  results?: GeocodeResult[];
};

export async function ensureGeocodes(rawAddresses: string[]): Promise<{
  entries: Map<string, GeocodeEntry>;
  requests: number;
}> {
  const keys = [
    ...new Set(rawAddresses.map((raw) => addressKey(raw)).filter((key) => key.length > 0)),
  ];
  const cache = readGeocodeCache();
  const missing = keys.filter((key) => !cache.has(key));
  const counter = { count: 0 };

  await mapPool(missing, 5, async (key) => {
    const entry = await fetchGeocode(key, counter);
    cache.set(key, entry);
    await mutateJson(filePath, {}, (current) => {
      const record = asRecord(current);
      record[key] = entry;
      return record;
    });
  });

  const entries = new Map<string, GeocodeEntry>();
  const fresh = readGeocodeCache();
  for (const key of keys) {
    const entry = fresh.get(key) ?? cache.get(key);
    if (entry) entries.set(key, entry);
  }
  return { entries, requests: counter.count };
}

export function pointOf(entry: GeocodeEntry | undefined): LatLng | null {
  if (!entry || entry.lat === null || entry.lng === null) return null;
  if (entry.status === "failed") return null;
  return { lat: entry.lat, lng: entry.lng };
}

function readGeocodeCache(): Map<string, GeocodeEntry> {
  const parsed = readJsonFile(filePath);
  if (parsed === null) return new Map();
  if (typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Geocode cache is unreadable. Check data/geocodes.json.");
  }
  const cache = new Map<string, GeocodeEntry>();
  for (const [key, value] of Object.entries(parsed)) {
    const entry = toEntry(value);
    if (entry) cache.set(key, entry);
  }
  return cache;
}

async function fetchGeocode(
  raw: string,
  counter: { count: number },
): Promise<GeocodeEntry> {
  const query = geocodeQuery(raw);
  counter.count += 1;
  let response = await requestGeocode(query, true);
  if (response.status === "ZERO_RESULTS") {
    counter.count += 1;
    response = await requestGeocode(query, false);
  }
  return entryFromResponse(raw, query, response);
}

async function requestGeocode(
  query: string,
  biased: boolean,
): Promise<GeocodeResponse> {
  const url = new URL(GEOCODE_URL);
  url.searchParams.set("address", query);
  url.searchParams.set("region", "us");
  if (biased) {
    url.searchParams.set("components", "country:US");
    url.searchParams.set("bounds", BOUNDS);
  }
  url.searchParams.set("key", mapsApiKey());

  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error("Google Geocoding did not respond. Try the build again.");
  }

  let body: GeocodeResponse;
  try {
    body = (await response.json()) as GeocodeResponse;
  } catch {
    throw new Error("Google Geocoding returned an unreadable response.");
  }

  if (!response.ok && !body.status) {
    throw new Error("Google Geocoding rejected the request.");
  }

  const status = body.status ?? "";
  if (
    status === "REQUEST_DENIED" ||
    status === "OVER_QUERY_LIMIT" ||
    status === "UNKNOWN_ERROR" ||
    status === "INVALID_REQUEST"
  ) {
    throw new Error(
      body.error_message?.trim() ||
        "Google Geocoding rejected the request. Check that the API is enabled and billing is on.",
    );
  }
  return body;
}

function entryFromResponse(
  raw: string,
  query: string,
  response: GeocodeResponse,
): GeocodeEntry {
  const now = new Date().toISOString();
  const result = response.results?.[0];
  const lat = result?.geometry?.location?.lat;
  const lng = result?.geometry?.location?.lng;
  if (response.status !== "OK" || !result || typeof lat !== "number" || typeof lng !== "number") {
    return {
      raw,
      query,
      formatted: "",
      street: "",
      city: "",
      state: "",
      zip: "",
      lat: null,
      lng: null,
      status: "failed",
      reason: "Google found no match for this address.",
      updatedAt: now,
    };
  }

  const components = result.address_components ?? [];
  const streetNumber = component(components, "street_number", "long");
  const route = component(components, "route", "long");
  const reasons: string[] = [];
  if (result.partial_match) reasons.push("Google only partially matched this address.");
  if (result.geometry?.location_type === "APPROXIMATE") {
    reasons.push("Google could only place this approximately.");
  }
  if (!inDeliveryArea({ lat, lng })) {
    reasons.push("This point is outside the Chicago delivery area.");
  }

  return {
    raw,
    query,
    formatted: result.formatted_address?.trim() ?? "",
    street: [streetNumber, route].filter((part) => part.length > 0).join(" "),
    city:
      component(components, "locality", "long") ||
      component(components, "sublocality", "long") ||
      component(components, "neighborhood", "long"),
    state: component(components, "administrative_area_level_1", "short"),
    zip: component(components, "postal_code", "long"),
    lat,
    lng,
    status: reasons.length > 0 ? "needs_review" : "ok",
    reason: reasons.join(" "),
    updatedAt: now,
  };
}

function component(
  components: GeocodeComponent[],
  type: string,
  name: "long" | "short",
): string {
  const match = components.find((item) => item.types.includes(type));
  if (!match) return "";
  return (name === "long" ? match.long_name : match.short_name).trim();
}

function toEntry(value: unknown): GeocodeEntry | null {
  if (typeof value !== "object" || value === null) return null;
  const entry = value as Record<string, unknown>;
  const status = entry.status;
  if (status !== "ok" && status !== "needs_review" && status !== "failed") return null;
  if (typeof entry.raw !== "string" || typeof entry.query !== "string") return null;
  const lat = entry.lat;
  const lng = entry.lng;
  if (lat !== null && typeof lat !== "number") return null;
  if (lng !== null && typeof lng !== "number") return null;
  return {
    raw: entry.raw,
    query: entry.query,
    formatted: typeof entry.formatted === "string" ? entry.formatted : "",
    street: typeof entry.street === "string" ? entry.street : "",
    city: typeof entry.city === "string" ? entry.city : "",
    state: typeof entry.state === "string" ? entry.state : "",
    zip: typeof entry.zip === "string" ? entry.zip : "",
    lat: typeof lat === "number" ? lat : null,
    lng: typeof lng === "number" ? lng : null,
    status,
    reason: typeof entry.reason === "string" ? entry.reason : "",
    updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : "",
  };
}

function asRecord(value: unknown): Record<string, GeocodeEntry> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, GeocodeEntry>;
  }
  return {};
}
