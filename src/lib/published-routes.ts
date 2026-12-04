import "server-only";

import { readDocument, writeDocument } from "@/lib/documents";
import { isWeeklyRoutes, type DriverRoute, type WeeklyRoutes } from "@/lib/route-types";

export async function savePublishedRoutes(routes: WeeklyRoutes) {
  await writeDocument("published-routes", routes);
}

export async function readPublishedRoutes(): Promise<WeeklyRoutes | null> {
  const parsed = await readDocument("published-routes");
  if (parsed === null) return null;
  if (!isWeeklyRoutes(parsed) || !parsed.routes.every(isDriverRoute)) {
    throw new Error("Published routes are unreadable.");
  }
  return parsed;
}

export async function readPublishedRoute(slug: string): Promise<DriverRoute | null> {
  const published = await readPublishedRoutes();
  if (!published) return null;
  const key = slug.trim().toLowerCase();
  return published.routes.find((route) => route.slug.toLowerCase() === key) ?? null;
}

function isDriverRoute(value: unknown): value is DriverRoute {
  if (typeof value !== "object" || value === null) return false;
  const route = value as Record<string, unknown>;
  return (
    typeof route.slug === "string" &&
    route.slug.length > 0 &&
    typeof route.driverId === "string" &&
    typeof route.driverName === "string" &&
    typeof route.endLabel === "string" &&
    typeof route.endAddress === "string" &&
    Array.isArray(route.stops) &&
    Array.isArray(route.legs)
  );
}
