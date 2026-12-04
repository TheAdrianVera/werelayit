"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { DriverRouteSheet } from "@/components/driver-route-sheet";
import { HQ_ADDRESS } from "@/lib/geo";
import { routeCsvFilename, routesToCsv } from "@/lib/route-csv";
import type { DriverRoute, WeeklyRoutes } from "@/lib/route-types";

export function RouteResults({
  routes,
  routingLabel,
  stopsStale,
  routeError,
}: {
  routes: WeeklyRoutes | null;
  routingLabel: string | null;
  stopsStale: boolean;
  routeError: string | null;
}) {
  const [open, setOpen] = useState(true);
  const [openDriverId, setOpenDriverId] = useState<string | null>(null);
  const savedAt = routes?.savedAt ?? null;
  const openRoute =
    routes?.routes.find((route) => route.driverId === openDriverId) ?? null;
  const closeRoute = useCallback(() => setOpenDriverId(null), []);

  useEffect(() => {
    if (savedAt || routeError) setOpen(true);
  }, [savedAt, routeError]);

  useEffect(() => {
    if (openDriverId && !openRoute) setOpenDriverId(null);
  }, [openDriverId, openRoute]);

  if (!routes && !routingLabel && !routeError) return null;

  const driverCount = routes?.routes.length ?? 0;
  const stopCount =
    routes?.routes.reduce((total, route) => total + route.stops.length, 0) ?? 0;

  return (
    <section
      aria-label="Routes"
      className="shrink-0 border-b border-zinc-200 bg-white"
    >
      <div className="flex items-center gap-3 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
        >
          <ChevronIcon open={open} />
          <span className="text-sm font-semibold tracking-tight">Routes</span>
          <span className="truncate text-sm text-zinc-500">
            {routes ? (
              <>
                <span className="font-medium text-emerald-800">
                  {driverCount} {driverCount === 1 ? "driver" : "drivers"}
                </span>
                <span aria-hidden="true"> · </span>
                <span>
                  {stopCount} {stopCount === 1 ? "stop" : "stops"}
                </span>
                {routingLabel ? (
                  <span className="text-zinc-700"> · {routingLabel}</span>
                ) : stopsStale ? (
                  <span className="font-medium text-amber-800">
                    {" · Next build replaces these"}
                  </span>
                ) : null}
              </>
            ) : (
              (routingLabel ?? "Couldn't build")
            )}
          </span>
        </button>
        {routes && stopCount > 0 ? (
          <button
            type="button"
            onClick={() => downloadRouteCsv(routes)}
            className="inline-flex h-9 shrink-0 items-center rounded-lg border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
          >
            Export CSV
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="max-h-[min(24rem,50dvh)] space-y-3 overflow-y-auto border-t border-zinc-100 px-4 py-3">
          {routingLabel === "Building routes…" ? (
            <p className="text-sm leading-6 text-zinc-600">
              Looking up new addresses and drive times. The first build for a
              group can take a minute. The same stops next week are reused.
            </p>
          ) : null}

          {routeError ? (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm leading-6 text-red-800">
              {routeError}
            </p>
          ) : null}

          {routes ? (
            <>
              {stopsStale ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-950">
                  Building routes replaces the routes above.
                </p>
              ) : routingLabel === "Building routes…" ? null : (
                <p className="text-sm leading-6 text-zinc-600">
                  These routes stay up until you build again. The next build
                  replaces them.
                </p>
              )}

              {routes.routes.length === 0 ? (
                <p className="text-sm text-zinc-600">No routes to assign.</p>
              ) : (
                <div className="grid grid-cols-2 items-start gap-2">
                  {routes.routes.map((route) => (
                    <DriverRouteCard
                      key={route.driverId}
                      route={route}
                      onOpen={() => setOpenDriverId(route.driverId)}
                    />
                  ))}
                </div>
              )}

              <p className="text-sm leading-6 text-zinc-500">
                {stopsStale ? "Previous split. " : `${summary(routes)} `}
                Starts at {HQ_ADDRESS}.
              </p>

              {routes.warnings.length > 0 ? (
                <WarningList warnings={routes.warnings} />
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {openRoute ? <RouteWindow route={openRoute} onClose={closeRoute} /> : null}
    </section>
  );
}

function downloadRouteCsv(routes: WeeklyRoutes) {
  const csv = `\uFEFF${routesToCsv(routes)}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = routeCsvFilename(routes.savedAt);
  link.click();
  URL.revokeObjectURL(url);
}

function summary(routes: WeeklyRoutes): string {
  const when = formatWhen(routes.savedAt);
  if (routes.geocodeRequests === 0 && routes.drivePairs === 0 && routes.reusedClusters) {
    return `Saved clusters from ${when}. No new Google calls.`;
  }
  if (routes.geocodeRequests === 0 && routes.drivePairs === 0) {
    return `Rebuilt clusters from saved drive times at ${when}. No new Google calls.`;
  }
  const parts: string[] = [];
  if (routes.geocodeRequests > 0) {
    parts.push(
      `${routes.geocodeRequests} ${routes.geocodeRequests === 1 ? "address" : "addresses"}`,
    );
  }
  if (routes.drivePairs > 0) {
    parts.push(
      `${routes.drivePairs} ${routes.drivePairs === 1 ? "drive time" : "drive times"}`,
    );
  }
  const reused = routes.reusedClusters ? "Saved clusters. " : "";
  return `${reused}Looked up ${parts.join(" and ")}. Saved ${when}.`;
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "the last build";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function DriverRouteCard({
  route,
  onOpen,
}: {
  route: DriverRoute;
  onOpen: () => void;
}) {
  const stopCount = route.stops.length;
  const summary =
    stopCount === 0
      ? "No stops assigned"
      : `${route.endLabel}${route.endAddress ? ` · ${route.endAddress}` : ""}`;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-left hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-3">
          <span className="truncate text-base font-semibold tracking-tight">
            {route.driverName}
          </span>
          <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 ring-1 ring-zinc-200">
            {stopCount} {stopCount === 1 ? "stop" : "stops"}
          </span>
        </span>
        {route.slug ? (
          <span className="mt-0.5 block truncate text-sm font-medium text-zinc-500">
            /{route.slug}
          </span>
        ) : null}
        <span className="mt-0.5 block truncate text-sm font-normal text-zinc-600">
          {summary}
        </span>
      </span>
    </button>
  );
}

function RouteWindow({
  route,
  onClose,
}: {
  route: DriverRoute;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        aria-label="Close route"
        onClick={onClose}
        className="absolute inset-0 bg-zinc-900/40"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl"
      >
        <DriverRouteSheet
          route={route}
          heading="h2"
          headingId={titleId}
          showPath
          headerAction={
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <CloseIcon />
            </button>
          }
        />
      </div>
    </div>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-5 w-5">
      <path
        d="M6 6l12 12M18 6L6 18"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function WarningList({
  warnings,
}: {
  warnings: WeeklyRoutes["warnings"];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700"
      >
        <ChevronIcon open={open} />
        Needs a look · {warnings.length}
      </button>
      {open ? (
        <ul className="space-y-1 px-3 pb-2">
          {warnings.map((warning) => (
            <li
              key={`${warning.name}-${warning.address}-${warning.reason}`}
              className="text-sm leading-6 text-amber-950"
            >
              <span className="font-medium">{warning.name}</span>
              {warning.address ? ` · ${warning.address}` : null}
              {". "}
              {warning.reason}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-90" : ""}`}
    >
      <path
        d="M7.5 4.5 13 10l-5.5 5.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
