"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DriverRoute, RoutePerson, RouteStop } from "@/lib/route-types";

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
      <header className="flex shrink-0 items-start justify-between gap-3 bg-zinc-900 px-4 py-4 text-white">
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-400">
            {stopCount} {stopCount === 1 ? "stop" : "stops"}
          </p>
          <HeadingTag
            id={headingId}
            className="mt-1 truncate text-2xl font-semibold tracking-tight"
          >
            {route.driverName}
          </HeadingTag>
          <p className="mt-1 text-sm leading-6 text-zinc-300">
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
            {route.stops.map((stop, index) => (
              <li
                key={`${route.driverId}-${stop.position}`}
                className={`border-b border-zinc-200 px-4 py-4 last:border-b-0 ${
                  index % 2 === 0 ? "bg-white" : "bg-zinc-50"
                }`}
              >
                <StopRow stop={stop} />
              </li>
            ))}
          </ol>
        )}
      </div>

      {route.legs.length > 0 ? (
        <div className="shrink-0 space-y-2 bg-zinc-900 p-4">
          {route.legs.map((leg) => {
            const single = route.legs.length === 1;
            return (
              <div key={`${leg.label}-${leg.googleUrl}`} className="space-y-2">
                <div className="flex gap-2">
                  <a
                    href={leg.googleUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-white px-3 text-center text-sm font-semibold text-zinc-900"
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
                    className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-white/40 bg-transparent px-3 text-center text-sm font-semibold text-white"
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
        className="truncate text-sm font-medium text-white underline underline-offset-2"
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
  idleLabel = "Copy",
}: {
  url: string;
  label: string;
  compact?: boolean;
  idleLabel?: string;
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

  const text = status === "copied" ? "Copied" : status === "failed" ? "Failed" : idleLabel;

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

function detailKey(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function isVisibleDetail(label: string): boolean {
  const key = detailKey(label);
  return (
    key.startsWith("extra items") ||
    key.startsWith("contactless delivery") ||
    key.startsWith("contact less delivery")
  );
}

function visibleDetailLabel(label: string): string {
  if (detailKey(label).startsWith("extra items")) return "Supplementals";
  return label;
}

function readablePhone(phone: string): string {
  return phone.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
}

function dialPhone(phone: string): string {
  const readable = readablePhone(phone);
  const hasPlus = readable.startsWith("+");
  const digits = readable.replace(/\D/g, "");
  if (!digits) return readable;
  return hasPlus ? `+${digits}` : digits;
}

function PersonStop({ person, showName }: { person: RoutePerson; showName: boolean }) {
  const [open, setOpen] = useState(false);
  const visible = person.notes.filter((note) => isVisibleDetail(note.label));
  const hidden = person.notes.filter((note) => !isVisibleDetail(note.label));
  const phone = person.phone ? readablePhone(person.phone) : "";

  return (
    <div>
      {showName ? <p className="text-sm font-medium text-zinc-800">{person.name}</p> : null}
      {person.bagCount ? (
        <p className="text-sm text-zinc-600">
          {person.bagCount} {person.bagCount === "1" ? "bag" : "bags"}
        </p>
      ) : null}
      {phone ? (
        <div className="mt-2 flex gap-2">
          <a
            href={`tel:${dialPhone(person.phone)}`}
            aria-label={`Call ${phone}`}
            className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-900"
          >
            Call {phone}
          </a>
          <CopyLinkButton url={phone} label={`Copy ${phone}`} />
        </div>
      ) : null}
      {visible.length > 0 ? (
        <div className="mt-1 space-y-1">
          {visible.map((note) => (
            <p
              key={`${note.label}-${note.value}`}
              className="text-sm leading-6 text-zinc-800"
            >
              <span className="font-bold text-zinc-900">{visibleDetailLabel(note.label)}: </span>
              {note.value}
            </p>
          ))}
        </div>
      ) : null}
      {hidden.length > 0 ? (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-1 text-sm font-medium text-zinc-700 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
          >
            <InfoIcon />
            Stop details
          </button>
          {open ? <DetailList notes={hidden} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function DetailList({ notes }: { notes: RoutePerson["notes"] }) {
  return (
    <dl className="mt-2 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
      {notes.map((note) => (
        <div
          key={`${note.label}-${note.value}`}
          className="border-b border-zinc-200 px-3 py-2 last:border-b-0"
        >
          <dt className="text-xs font-medium leading-5 text-zinc-500">{note.label}</dt>
          <dd className="mt-0.5 whitespace-pre-wrap text-sm leading-6 text-zinc-900">
            {note.href ? (
              <a href={note.href} className="underline underline-offset-2">
                {note.value}
              </a>
            ) : (
              note.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-5 w-5">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.75" />
      <path d="M12 10.5v6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="12" cy="7.25" r="1" fill="currentColor" />
    </svg>
  );
}

function StopRow({ stop }: { stop: RouteStop }) {
  const title = stop.people.map((person) => person.name).join(", ");
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1">
        <p className="flex min-w-0 items-baseline gap-2">
          <span className="w-6 shrink-0 text-lg font-bold tabular-nums text-zinc-900">
            {stop.position}
          </span>
          <span className="min-w-0 text-lg font-semibold leading-6 tracking-tight">{title}</span>
        </p>
        <p className="flex shrink-0 justify-end gap-2 pt-1 text-sm font-medium">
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
        <p className="self-center pl-8 text-lg leading-7 text-zinc-900">{stop.address}</p>
        {stop.address ? (
          <div className="flex items-center justify-end self-center">
            <CopyLinkButton url={stop.address} label="Copy Address" idleLabel="Copy Address" compact />
          </div>
        ) : (
          <span />
        )}
      </div>
      <div className="mt-2 space-y-2 pl-8">
        {stop.people.map((person) => (
          <PersonStop
            key={`${person.name}-${person.phone}-${person.bagCount}`}
            person={person}
            showName={stop.people.length > 1}
          />
        ))}
      </div>
    </div>
  );
}
