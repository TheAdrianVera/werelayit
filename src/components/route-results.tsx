"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { HQ_ADDRESS } from "@/lib/geo";
import type { DriverRoute, RouteStop, WeeklyRoutes } from "@/lib/route-types";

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
                  <span className="font-medium text-amber-800"> · Stops changed</span>
                ) : null}
              </>
            ) : (
              (routingLabel ?? "Couldn't build")
            )}
          </span>
        </button>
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
                  The stop list changed. Build routes again to update this split.
                </p>
              ) : null}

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
  const stopCount = route.stops.length;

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
        <header className="flex items-start justify-between gap-3 border-b border-zinc-200 px-4 py-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-500">
              {stopCount} {stopCount === 1 ? "stop" : "stops"}
            </p>
            <h2
              id={titleId}
              className="mt-1 truncate text-2xl font-semibold tracking-tight"
            >
              {route.driverName}
            </h2>
            <p className="mt-1 text-sm leading-6 text-zinc-600">
              {stopCount === 0
                ? "No stops assigned"
                : `${route.endLabel}${route.endAddress ? ` · ${route.endAddress}` : ""}`}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
          >
            <CloseIcon />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {stopCount === 0 ? (
            <p className="px-4 py-4 text-sm text-zinc-600">
              No stops. There are more drivers than placed stops.
            </p>
          ) : (
            <ol>
              {route.stops.map((stop) => (
                <li
                  key={`${route.driverId}-${stop.position}`}
                  className="border-b border-zinc-100 px-4 py-3 last:border-b-0"
                >
                  <StopRow stop={stop} />
                </li>
              ))}
            </ol>
          )}
        </div>

        {route.legs.length > 0 ? (
          <div className="space-y-2 border-t border-zinc-200 p-4">
            {route.legs.map((leg) => {
              const single = route.legs.length === 1;
              return (
                <div key={`${leg.label}-${leg.googleUrl}`} className="space-y-2">
                  <div className="flex gap-2">
                    <a
                      href={leg.googleUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-zinc-900 px-3 text-center text-sm font-semibold text-white"
                    >
                      {single ? "Open in Google Maps" : `${leg.label} in Google Maps`}
                    </a>
                    <CopyLinkButton
                      url={leg.googleUrl}
                      label={single ? "Copy Google Maps link" : `Copy ${leg.label} Google Maps link`}
                    />
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={leg.appleUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-zinc-300 bg-white px-3 text-center text-sm font-semibold text-zinc-900"
                    >
                      {single ? "Open in Apple Maps" : `${leg.label} in Apple Maps`}
                    </a>
                    <CopyLinkButton
                      url={leg.appleUrl}
                      label={single ? "Copy Apple Maps link" : `Copy ${leg.label} Apple Maps link`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function CopyLinkButton({ url, label }: { url: string; label: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  function showStatus(next: "copied" | "failed") {
    setStatus(next);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus("idle"), 2000);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      showStatus("copied");
    } catch {
      showStatus("failed");
    }
  }

  const text = status === "copied" ? "Copied" : status === "failed" ? "Failed" : "Copy";

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={status === "idle" ? label : `${label}, ${text}`}
      className="flex min-h-12 shrink-0 items-center justify-center rounded-xl border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
    >
      {text}
    </button>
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

function StopRow({ stop }: { stop: RouteStop }) {
  const title = stop.people.map((person) => person.name).join(", ");
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 font-medium">
          <span className="mr-2 text-zinc-500">{stop.position}.</span>
          {title}
        </p>
        <p className="flex shrink-0 gap-2 text-sm font-medium">
          <a
            href={stop.googleUrl}
            target="_blank"
            rel="noreferrer"
            className="text-emerald-800 underline underline-offset-2"
          >
            Google
          </a>
          <a
            href={stop.appleUrl}
            target="_blank"
            rel="noreferrer"
            className="text-emerald-800 underline underline-offset-2"
          >
            Apple
          </a>
        </p>
      </div>
      <p className="mt-1 text-sm leading-6 text-zinc-700">{stop.address}</p>
      <div className="mt-2 space-y-2">
        {stop.people.map((person) => (
          <div key={`${person.name}-${person.phone}-${person.bagCount}`}>
            {stop.people.length > 1 ? (
              <p className="text-sm font-medium text-zinc-800">{person.name}</p>
            ) : null}
            {person.bagCount || person.phone ? (
              <p className="text-sm text-zinc-600">
                {person.bagCount
                  ? `${person.bagCount} ${person.bagCount === "1" ? "bag" : "bags"}`
                  : null}
                {person.bagCount && person.phone ? " · " : null}
                {person.phone ? (
                  <a href={`tel:${person.phone}`} className="underline underline-offset-2">
                    {person.phone}
                  </a>
                ) : null}
              </p>
            ) : null}
            {person.notes.map((note) => (
              <Note key={`${note.label}-${note.value}`} label={note.label} value={note.value} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Note({ label, value }: { label: string; value: string }) {
  return (
    <p className="mt-1 text-sm leading-6 text-zinc-600">
      <span className="font-medium text-zinc-700">{label}. </span>
      {value}
    </p>
  );
}
