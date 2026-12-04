import "server-only";

import path from "node:path";
import { readJsonFile, writeJsonFile } from "@/lib/json-file";
import { isWeeklyRoutes, type DriverRoute, type WeeklyRoutes } from "@/lib/route-types";

const filePath = path.join(process.cwd(), "data", "published-routes.json");

export function savePublishedRoutes(routes: WeeklyRoutes) {
  writeJsonFile(filePath, routes);
}

export function readPublishedRoutes(): WeeklyRoutes | null {
  const parsed = readJsonFile(filePath);
  if (parsed === null) return null;
  if (!isWeeklyRoutes(parsed) || !parsed.routes.every(isDriverRoute)) {
    throw new Error("Published routes file is unreadable. Check data/published-routes.json.");
  }
  return parsed;
}

export function readPublishedRoute(slug: string): DriverRoute | null {
  const published = readPublishedRoutes();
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
