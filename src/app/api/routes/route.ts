import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-guard";
import { buildWeeklyRoutes, RouteBuildError } from "@/lib/build-routes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  const denied = await guardApi(
    "routes",
    8,
    10 * 60_000,
    "Too many route builds. Wait a few minutes before trying again.",
  );
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Route details are missing." }, { status: 400 });
  }

  if (!isRouteRequest(body)) {
    return NextResponse.json(
      { error: "Select at least one driver and one stop." },
      { status: 400 },
    );
  }
  if (body.stopKeys.length > 500 || body.driverIds.length > 50) {
    return NextResponse.json(
      { error: "That selection is too large to route." },
      { status: 400 },
    );
  }

  try {
    const routes = await buildWeeklyRoutes(body);
    return NextResponse.json(routes);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Could not build routes.";
    const status = caught instanceof RouteBuildError ? caught.status : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

function isRouteRequest(
  value: unknown,
): value is { stopKeys: string[]; driverIds: string[] } {
  if (typeof value !== "object" || value === null) return false;
  const body = value as Record<string, unknown>;
  return (
    isStringList(body.stopKeys) &&
    isStringList(body.driverIds) &&
    body.stopKeys.length > 0 &&
    body.driverIds.length > 0
  );
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}
