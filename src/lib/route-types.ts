export type RouteNote = {
  label: string;
  value: string;
  href?: string;
};

export type RoutePerson = {
  name: string;
  phone: string;
  bagCount: string;
  notes: RouteNote[];
};

export type RouteStop = {
  position: number;
  address: string;
  people: RoutePerson[];
  googleUrl: string;
  appleUrl: string;
};

export type RouteLeg = {
  label: string;
  googleUrl: string;
  appleUrl: string;
};

export type DriverRoute = {
  driverId: string;
  driverName: string;
  slug: string;
  endLabel: string;
  endAddress: string;
  stops: RouteStop[];
  legs: RouteLeg[];
};

export type RouteWarning = {
  name: string;
  address: string;
  reason: string;
};

export type WeeklyRoutes = {
  savedAt: string;
  groupLabel: string | null;
  reusedClusters: boolean;
  geocodeRequests: number;
  drivePairs: number;
  warnings: RouteWarning[];
  routes: DriverRoute[];
};

export function isWeeklyRoutes(value: unknown): value is WeeklyRoutes {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.savedAt === "string" &&
    Array.isArray(record.routes) &&
    Array.isArray(record.warnings) &&
    typeof record.reusedClusters === "boolean" &&
    typeof record.geocodeRequests === "number" &&
    typeof record.drivePairs === "number"
  );
}
