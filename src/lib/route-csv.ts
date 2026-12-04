import type { RoutePerson, WeeklyRoutes } from "@/lib/route-types";

const COLUMNS = [
  "Driver",
  "Stop",
  "Name",
  "Address",
  "Phone",
  "Bags",
  "Supplementals",
  "Notes",
] as const;

export function routesToCsv(routes: WeeklyRoutes): string {
  const rows = [COLUMNS.join(",")];
  for (const route of routes.routes) {
    for (const stop of route.stops) {
      rows.push(
        [
          route.driverName,
          String(stop.position),
          namesOf(stop.people),
          stop.address,
          phonesOf(stop.people),
          bagsOf(stop.people),
          supplementalsOf(stop.people),
          notesOf(stop.people),
        ]
          .map(cell)
          .join(","),
      );
    }
  }
  return `${rows.join("\r\n")}\r\n`;
}

export function routeCsvFilename(savedAt: string): string {
  const date = new Date(savedAt);
  if (Number.isNaN(date.getTime())) return "routes.csv";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `routes-${year}-${month}-${day}.csv`;
}

function namesOf(people: RoutePerson[]): string {
  return people
    .map((person) => clean(person.name) || "Unnamed")
    .join(", ");
}

function phonesOf(people: RoutePerson[]): string {
  return people
    .map((person) => clean(person.phone))
    .filter((phone) => phone.length > 0)
    .join("; ");
}

function bagsOf(people: RoutePerson[]): string {
  const counts = people
    .map((person) => clean(person.bagCount))
    .filter((count) => count.length > 0);
  if (counts.length === 0) return "";
  if (counts.every((count) => /^\d+$/.test(count))) {
    const total = counts.reduce((sum, count) => sum + Number(count), 0);
    return total === 0 ? "" : String(total);
  }
  return counts.join("; ");
}

function supplementalsOf(people: RoutePerson[]): string {
  return notesMatching(people, (label) => isSupplemental(label), true);
}

function notesOf(people: RoutePerson[]): string {
  return notesMatching(people, (label) => !isSupplemental(label), false);
}

function isSupplemental(label: string): boolean {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .startsWith("extra items");
}

function notesMatching(
  people: RoutePerson[],
  include: (label: string) => boolean,
  valueOnly: boolean,
): string {
  const notes = people.flatMap((person) => {
    const own = person.notes.flatMap((note) => {
      if (!include(note.label)) return [];
      const value = clean(note.value);
      if (!value) return [];
      if (valueOnly) return [value];
      const label = clean(note.label);
      return [label ? `${label}: ${value}` : value];
    });
    if (own.length === 0 || people.length === 1) return own;
    const name = clean(person.name) || "Unnamed";
    return own.map((note) => `${name} — ${note}`);
  });
  return notes.join("; ");
}

function clean(value: string): string {
  return value.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
}

function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) return `"${safe.replaceAll('"', '""')}"`;
  return safe;
}
