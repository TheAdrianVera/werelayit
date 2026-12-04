import "server-only";

import type { Driver } from "@/lib/driver";
import { listDrivers } from "@/lib/drivers";
import { getDetailRecipients } from "@/lib/detail";
import { driveSeconds, ensureDriveTimes, loadDriveSeconds } from "@/lib/drive-times";
import { ensureGeocodes, pointOf, type GeocodeEntry } from "@/lib/geocode";
import {
  addressKey,
  HQ_ADDRESS,
  HQ_ID,
  pointToken,
  type LatLng,
} from "@/lib/geo";
import {
  appleMapsDirectionsUrl,
  appleMapsLegUrl,
  googleMapsDirectionsUrl,
  googleMapsLegUrl,
  MAX_LEG_POINTS,
} from "@/lib/mapLinks";
import { SUMMARY_FIELD_LABELS, type DetailRecipient } from "@/lib/recipients";
import { assignDriverSlugs } from "@/lib/driver-slug";
import { savePublishedRoutes } from "@/lib/published-routes";
import { findExactPlan, findSimilarPlan, savePlan } from "@/lib/route-plans";
import type {
  DriverRoute,
  RouteLeg,
  RouteNote,
  RouteStop,
  RouteWarning,
  WeeklyRoutes,
} from "@/lib/route-types";
import { assignDrivers, clusterStops, reusableClusters } from "@/lib/routing";
import { withSelectionKeys } from "@/lib/selection";

export class RouteBuildError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "RouteBuildError";
    this.status = status;
  }
}

type BuildInput = {
  stopKeys: string[];
  driverIds: string[];
};

type Bucket = {
  key: string;
  people: DetailRecipient[];
};

let tail: Promise<void> = Promise.resolve();

export function buildWeeklyRoutes(input: BuildInput): Promise<WeeklyRoutes> {
  const run = tail.then(() => buildUnlocked(input));
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function buildUnlocked(input: BuildInput): Promise<WeeklyRoutes> {
  const recipients = await getDetailRecipients();
  const selected = withSelectionKeys(recipients)
    .filter((item) => input.stopKeys.includes(item.key))
    .map((item) => item.person);
  if (selected.length === 0) {
    throw new RouteBuildError(
      "Those stops are no longer on the sheet. Pull stop data and select them again.",
    );
  }

  const roster = await listDrivers();
  const drivers = input.driverIds.flatMap((id) => {
    const driver = roster.find((item) => item.id === id);
    return driver ? [driver] : [];
  });
  if (drivers.length === 0) {
    throw new RouteBuildError("Those drivers are no longer on the roster.");
  }

  const warnings: RouteWarning[] = [];
  const buckets = new Map<string, Bucket>();
  for (const person of selected) {
    const key = addressKey(person.address);
    if (!key) {
      warnings.push({
        name: person.name || "Unnamed",
        address: "",
        reason: "No address on this row.",
      });
      continue;
    }
    const bucket = buckets.get(key) ?? { key, people: [] };
    bucket.people.push(person);
    buckets.set(key, bucket);
  }

  const homeKeys = drivers.map((driver) => addressKey(driver.homeAddress)).filter(Boolean);
  const { entries, requests } = await ensureGeocodes([
    HQ_ADDRESS,
    ...buckets.keys(),
    ...homeKeys,
  ]);

  const hq = placedPoint(entries.get(addressKey(HQ_ADDRESS)));
  if (!hq) {
    throw new RouteBuildError(
      entries.get(addressKey(HQ_ADDRESS))?.reason ||
        "Could not place HQ on the map.",
      500,
    );
  }

  const routable = new Map<string, Bucket>();
  for (const bucket of buckets.values()) {
    const entry = entries.get(bucket.key);
    if (!entry || entry.status !== "ok" || !pointOf(entry)) {
      warnings.push({
        name: namesOf(bucket.people),
        address: bucket.people[0]?.address ?? bucket.key,
        reason: entry?.reason || "Google found no match for this address.",
      });
      continue;
    }
    routable.set(bucket.key, bucket);
  }

  const groupLabel = sharedGroup(selected);
  const addresses = [...routable.keys()].sort();
  const homes = drivers.map((driver) => homePoint(driver, entries, warnings));

  if (addresses.length === 0) {
    return await publish({
      savedAt: new Date().toISOString(),
      groupLabel,
      reusedClusters: false,
      geocodeRequests: requests,
      drivePairs: 0,
      warnings,
      routes: assignDriverSlugs(
        homes.map((home) =>
          driverRoute({
            driver: home.driver,
            home: home.point,
            stopIds: [],
            routable,
            entries,
            hq,
          }),
        ),
      ),
    });
  }

  const exact = await findExactPlan(addresses);
  const reused = reusableClusters(exact?.clusters ?? null, addresses, drivers.length);
  let clusters: string[][];
  let drivePairs = 0;
  let savedAt = new Date().toISOString();
  let reusedClusters = false;

  if (reused && exact) {
    clusters = reused;
    reusedClusters = true;
    savedAt = exact.updatedAt || savedAt;
  } else {
    const points = new Map<string, LatLng>([[HQ_ID, hq]]);
    for (const address of addresses) {
      const point = pointOf(entries.get(address));
      if (point) points.set(address, point);
    }
    drivePairs = await ensureDriveTimes([...points.values()]);
    const secondsCache = await loadDriveSeconds();
    const previous = exact?.clusters ?? (await findSimilarPlan(addresses))?.clusters ?? null;
    clusters = clusterStops({
      stopIds: addresses,
      driverCount: drivers.length,
      hqId: HQ_ID,
      previous,
      seconds: (from, to) => {
        const fromPoint = points.get(from);
        const toPoint = points.get(to);
        if (!fromPoint || !toPoint) return 0;
        return driveSeconds(secondsCache, fromPoint, toPoint);
      },
    });
    savedAt = (
      await savePlan({
        addresses,
        groupLabel,
        driverCount: drivers.length,
        clusters,
      })
    ).updatedAt;
  }

  const points = new Map<string, LatLng>();
  for (const address of addresses) {
    const point = pointOf(entries.get(address));
    if (point) points.set(address, point);
  }
  const assigned = assignDrivers({
    clusters,
    points,
    drivers: homes.map((home) => ({ id: home.driver.id, home: home.point })),
  });

  return await publish({
    savedAt,
    groupLabel,
    reusedClusters,
    geocodeRequests: requests,
    drivePairs,
    warnings,
    routes: assignDriverSlugs(
      homes.map((home) =>
        driverRoute({
          driver: home.driver,
          home: home.point,
          stopIds: assigned.get(home.driver.id) ?? [],
          routable,
          entries,
          hq,
        }),
      ),
    ),
  });
}

async function publish(routes: WeeklyRoutes): Promise<WeeklyRoutes> {
  await savePublishedRoutes(routes);
  return routes;
}

function driverRoute(input: {
  driver: Driver;
  home: LatLng | null;
  stopIds: string[];
  routable: Map<string, Bucket>;
  entries: Map<string, GeocodeEntry>;
  hq: LatLng;
}): Omit<DriverRoute, "slug"> {
  const end = input.home ?? input.hq;
  const endAddressText = input.home ? input.driver.homeAddress : HQ_ADDRESS;
  const tokens: { token: string; address: string; position: number | null }[] = [
    { token: pointToken(input.hq), address: HQ_ADDRESS, position: null },
  ];
  const stops: RouteStop[] = [];

  for (const address of input.stopIds) {
    const bucket = input.routable.get(address);
    const point = pointOf(input.entries.get(address));
    if (!bucket || !point) continue;
    const position = stops.length + 1;
    tokens.push({
      token: pointToken(point),
      address: bucket.people[0]?.address || address,
      position,
    });
    stops.push({
      position,
      address: bucket.people[0]?.address || address,
      people: bucket.people.map((person) => ({
        name: person.name || "Unnamed",
        phone: person.phone,
        bagCount: person.bagCount,
        notes: notesFor(person),
      })),
      googleUrl: googleMapsDirectionsUrl(pointToken(point)),
      appleUrl: appleMapsDirectionsUrl(bucket.people[0]?.address || address),
    });
  }

  if (stops.length > 0) {
    tokens.push({ token: pointToken(end), address: endAddressText, position: null });
  }

  return {
    driverId: input.driver.id,
    driverName: input.driver.name,
    endLabel: input.home ? "Ends at home" : "Ends back at HQ",
    endAddress: input.home ? input.driver.homeAddress : "",
    stops,
    legs: stops.length > 0 ? legsFor(tokens) : [],
  };
}

function legsFor(
  tokens: { token: string; address: string; position: number | null }[],
): RouteLeg[] {
  const legs: RouteLeg[] = [];
  let index = 0;
  while (index < tokens.length - 1) {
    const end = Math.min(tokens.length, index + MAX_LEG_POINTS);
    const slice = tokens.slice(index, end);
    if (slice.length >= 2) {
      const points = slice.map((point) => point.token);
      const addresses = slice.map((point) => point.address);
      legs.push({
        label: legLabel(slice),
        googleUrl: googleMapsLegUrl(points),
        appleUrl: appleMapsLegUrl(addresses),
      });
    }
    if (end >= tokens.length) break;
    index = end - 1;
  }
  return legs;
}

function legLabel(slice: { position: number | null }[]): string {
  const positions = slice
    .slice(1)
    .map((point) => point.position)
    .filter((position): position is number => position !== null);
  if (positions.length === 0) return "To the end";
  const first = Math.min(...positions);
  const last = Math.max(...positions);
  return first === last ? `Stop ${first}` : `Stops ${first}–${last}`;
}

function homePoint(
  driver: Driver,
  entries: Map<string, GeocodeEntry>,
  warnings: RouteWarning[],
): { driver: Driver; point: LatLng | null } {
  const key = addressKey(driver.homeAddress);
  if (!key) return { driver, point: null };
  const entry = entries.get(key);
  const point = entry?.status === "ok" ? pointOf(entry) : null;
  if (point) return { driver, point };
  warnings.push({
    name: driver.name,
    address: driver.homeAddress,
    reason: entry?.reason
      ? `${entry.reason} This route returns to HQ.`
      : "Home address could not be placed, so this route returns to HQ.",
  });
  return { driver, point: null };
}

function placedPoint(entry: GeocodeEntry | undefined): LatLng | null {
  if (!entry || entry.status === "failed") return null;
  return pointOf(entry);
}

function notesFor(person: DetailRecipient): RouteNote[] {
  return person.fields
    .filter((field) => !SUMMARY_FIELD_LABELS.has(field.label) && field.value.trim())
    .map((field) => ({
      label: field.label,
      value: field.value.trim(),
      href: field.href,
    }));
}

function namesOf(people: DetailRecipient[]): string {
  const names = people.map((person) => person.name.trim() || "Unnamed");
  return names.join(", ");
}

function sharedGroup(people: DetailRecipient[]): string | null {
  if (people.length === 0) return null;
  if (people.some((person) => person.group.trim().length === 0)) return null;
  const groups = new Set(people.map((person) => person.group.trim().toUpperCase()));
  if (groups.size !== 1) return null;
  return [...groups][0] ?? null;
}
