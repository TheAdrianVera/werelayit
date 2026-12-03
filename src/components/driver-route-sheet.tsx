"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DriverRoute, RouteStop } from "@/lib/route-types";

export function DriverRouteSheet({
  route,
  heading = "h1",
  headingId,
  headerAction,
  showPath = false,
}: {
  route: DriverRoute;
  heading?: "h1" | "h2";
  headingId?: string;
  headerAction?: ReactNode;
  showPath?: boolean;
}) {
  const stopCount = route.stops.length;
  const HeadingTag = heading;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start justify-between gap-3 border-b border-zinc-200 px-4 py-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-500">
            {stopCount} {stopCount === 1 ? "stop" : "stops"}
          </p>
          <HeadingTag
            id={headingId}
            className="mt-1 truncate text-2xl font-semibold tracking-tight"
          >
            {route.driverName}
          </HeadingTag>
          <p className="mt-1 text-sm leading-6 text-zinc-600">
            {stopCount === 0
              ? "No stops assigned"
              : `${route.endLabel}${route.endAddress ? ` · ${route.endAddress}` : ""}`}
          </p>
          {showPath && route.slug ? <DriverPath slug={route.slug} /> : null}
        </div>
        {headerAction}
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
  );
}

function DriverPath({ slug }: { slug: string }) {
  const [url, setUrl] = useState(`/${slug}`);

  useEffect(() => {
    setUrl(`${window.location.origin}/${slug}`);
  }, [slug]);

  return (
    <div className="mt-2 flex items-center gap-2">
      <a
        href={`/${slug}`}
        target="_blank"
        rel="noreferrer"
        className="truncate text-sm font-medium text-zinc-800 underline underline-offset-2"
      >
        /{slug}
      </a>
      <CopyLinkButton url={url} label="Copy driver page link" compact />
    </div>
  );
}

function CopyLinkButton({
  url,
  label,
  compact = false,
}: {
  url: string;
  label: string;
  compact?: boolean;
}) {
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
      className={
        compact
          ? "flex h-8 shrink-0 items-center justify-center rounded-lg border border-zinc-300 bg-white px-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
          : "flex min-h-12 shrink-0 items-center justify-center rounded-xl border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
      }
    >
      {text}
    </button>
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
