import "server-only";

import path from "node:path";
import {
  coordKey,
  drivePairKey,
  straightLineMeters,
  straightLineSeconds,
  type LatLng,
} from "@/lib/geo";
import { mutateJson, readJsonFile } from "@/lib/json-file";
import { mapsApiKey } from "@/lib/maps-key";
import { packMatrixBatches } from "@/lib/matrix-batches";
import {
  ElementPacer,
  isRetryableMatrixFailure,
  matrixErrorMessage,
} from "@/lib/matrix-pace";
import { mapPool } from "@/lib/pool";

const filePath = path.join(process.cwd(), "data", "drive-times.json");
const MATRIX_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";
const MATRIX_ATTEMPTS = 4;
const pacer = new ElementPacer();

type DriveEntry = {
  durationSeconds: number;
  distanceMeters: number;
  source: "google" | "straight-line";
};

type MatrixElement = {
  originIndex?: number;
  destinationIndex?: number;
  distanceMeters?: number;
  duration?: unknown;
  condition?: string;
};

export async function ensureDriveTimes(points: LatLng[]): Promise<number> {
  const uniquePoints = new Map<string, LatLng>();
  for (const point of points) uniquePoints.set(coordKey(point), point);
  const ids = [...uniquePoints.keys()];
  if (ids.length < 2) return 0;

  const cache = readDriveCache();
  const batches = packMatrixBatches(ids, (origin, destination) =>
    cache.has(`${origin}|${destination}`),
  );
  let fetched = 0;

  await mapPool(batches, 4, async (batch) => {
    const elements = await requestMatrix(
      batch.origins.map((id) => {
        const point = uniquePoints.get(id);
        if (!point) throw new Error("Drive-time batch lost a point.");
        return point;
      }),
      batch.destinations.map((id) => {
        const point = uniquePoints.get(id);
        if (!point) throw new Error("Drive-time batch lost a point.");
        return point;
      }),
    );

    const writes: Record<string, DriveEntry> = {};
    for (let originIndex = 0; originIndex < batch.origins.length; originIndex += 1) {
      for (
        let destinationIndex = 0;
        destinationIndex < batch.destinations.length;
        destinationIndex += 1
      ) {
        const originId = batch.origins[originIndex];
        const destinationId = batch.destinations[destinationIndex];
        if (!originId || !destinationId || originId === destinationId) continue;
        const key = `${originId}|${destinationId}`;
        const element = elements.find(
          (item) =>
            item.originIndex === originIndex &&
            item.destinationIndex === destinationIndex,
        );
        const origin = uniquePoints.get(originId);
        const destination = uniquePoints.get(destinationId);
        if (!origin || !destination) continue;
        writes[key] = entryFor(origin, destination, element);
        fetched += 1;
      }
    }

    await mutateJson(filePath, {}, (current) => {
      const record = asRecord(current);
      Object.assign(record, writes);
      return record;
    });
  });

  return fetched;
}

export function loadDriveSeconds(): Map<string, number> {
  const seconds = new Map<string, number>();
  for (const [key, entry] of readDriveCache()) {
    seconds.set(key, entry.durationSeconds);
  }
  return seconds;
}

export function driveSeconds(
  cache: Map<string, number>,
  from: LatLng,
  to: LatLng,
): number {
  if (coordKey(from) === coordKey(to)) return 0;
  const forward = cache.get(drivePairKey(from, to));
  if (forward !== undefined) return forward;
  const back = cache.get(drivePairKey(to, from));
  if (back !== undefined) return back;
  return straightLineSeconds(straightLineMeters(from, to));
}

async function requestMatrix(
  origins: LatLng[],
  destinations: LatLng[],
): Promise<MatrixElement[]> {
  const elements = origins.length * destinations.length;
  let lastMessage: string | null = null;

  for (let attempt = 1; attempt <= MATRIX_ATTEMPTS; attempt += 1) {
    await pacer.reserve(elements);
    let response: Response;
    try {
      response = await fetch(MATRIX_URL, {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": mapsApiKey(),
          "X-Goog-FieldMask":
            "originIndex,destinationIndex,duration,distanceMeters,condition",
        },
        body: JSON.stringify({
          origins: origins.map(waypoint),
          destinations: destinations.map(waypoint),
          travelMode: "DRIVE",
          // Traffic-aware routing is a higher price. Drivers still see live traffic in the maps app.
          routingPreference: "TRAFFIC_UNAWARE",
        }),
      });
    } catch {
      if (attempt === MATRIX_ATTEMPTS) {
        throw new Error("Google Routes did not respond. Try the build again.");
      }
      continue;
    }

    const parsed = parseMatrixBody(await response.text());
    const message = matrixErrorMessage(parsed);
    if (!response.ok || message) {
      lastMessage = message;
      if (isRetryableMatrixFailure(response.status, message) && attempt < MATRIX_ATTEMPTS) {
        continue;
      }
      throw new Error(
        message ?? `Google Routes rejected the drive-time request (HTTP ${response.status}).`,
      );
    }
    if (!Array.isArray(parsed)) {
      throw new Error("Google Routes returned an unreadable drive-time response.");
    }
    return parsed;
  }

  throw new Error(lastMessage ?? "Google Routes rejected the drive-time request.");
}

function waypoint(point: LatLng) {
  return {
    waypoint: {
      location: {
        latLng: { latitude: point.lat, longitude: point.lng },
      },
    },
  };
}

function entryFor(
  origin: LatLng,
  destination: LatLng,
  element: MatrixElement | undefined,
): DriveEntry {
  const duration = durationSeconds(element?.duration);
  const distance = element?.distanceMeters;
  if (
    element?.condition === "ROUTE_EXISTS" &&
    duration !== null &&
    typeof distance === "number"
  ) {
    return {
      durationSeconds: duration,
      distanceMeters: Math.max(0, Math.round(distance)),
      source: "google",
    };
  }
  const meters = straightLineMeters(origin, destination);
  return {
    durationSeconds: straightLineSeconds(meters),
    distanceMeters: Math.round(meters),
    source: "straight-line",
  };
}

function durationSeconds(value: unknown): number | null {
  if (typeof value === "string") {
    const match = /^(-?\d+(?:\.\d+)?)s$/.exec(value);
    if (!match?.[1]) return null;
    return Math.max(0, Math.round(Number(match[1])));
  }
  if (typeof value === "object" && value !== null && "seconds" in value) {
    const seconds = Number((value as { seconds: unknown }).seconds);
    if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds));
  }
  return null;
}

function parseMatrixBody(text: string): MatrixElement[] | { error?: { message?: string } } {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const value: unknown = JSON.parse(trimmed);
      if (Array.isArray(value)) return value as MatrixElement[];
      if (typeof value === "object" && value !== null) {
        if ("originIndex" in value) return [value as MatrixElement];
        return value as { error?: { message?: string } };
      }
    } catch {
      // Some responses are newline-delimited JSON objects.
    }
  }
  const elements: MatrixElement[] = [];
  for (const line of trimmed.split("\n")) {
    const item = line.trim();
    if (!item) continue;
    elements.push(JSON.parse(item) as MatrixElement);
  }
  return elements;
}

function readDriveCache(): Map<string, DriveEntry> {
  const parsed = readJsonFile(filePath);
  if (parsed === null) return new Map();
  if (typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Drive-time cache is unreadable. Check data/drive-times.json.");
  }
  const cache = new Map<string, DriveEntry>();
  for (const [key, value] of Object.entries(parsed)) {
    const entry = toEntry(value);
    if (entry) cache.set(key, entry);
  }
  return cache;
}

function toEntry(value: unknown): DriveEntry | null {
  if (typeof value !== "object" || value === null) return null;
  const entry = value as Record<string, unknown>;
  if (entry.source !== "google" && entry.source !== "straight-line") return null;
  if (typeof entry.durationSeconds !== "number") return null;
  if (typeof entry.distanceMeters !== "number") return null;
  return {
    durationSeconds: entry.durationSeconds,
    distanceMeters: entry.distanceMeters,
    source: entry.source,
  };
}

function asRecord(value: unknown): Record<string, DriveEntry> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, DriveEntry>;
  }
  return {};
}
