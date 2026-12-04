import "server-only";

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Driver, DriverInput } from "@/lib/driver";
import seedDrivers from "@/lib/drivers.seed.json";
import { databaseUrl, getSql } from "@/lib/neon";

type StoredDriver = Driver & {
  createdAt: string;
  updatedAt: string;
};

const filePath = path.join(process.cwd(), "data", "drivers.json");

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

function toStoredDriver(value: unknown): StoredDriver | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.id !== "string" ||
    row.id.length === 0 ||
    typeof row.name !== "string" ||
    typeof row.phone !== "string" ||
    typeof row.homeAddress !== "string" ||
    typeof row.createdAt !== "string" ||
    typeof row.updatedAt !== "string"
  ) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: typeof row.email === "string" ? row.email : "",
    homeAddress: row.homeAddress,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function driversFromUnknown(parsed: unknown): StoredDriver[] {
  if (!Array.isArray(parsed)) {
    throw new Error(
      "Driver file is unreadable. Check data/drivers.json and try again.",
    );
  }

  const drivers = parsed.map(toStoredDriver);
  if (drivers.some((driver) => driver === null)) {
    throw new Error(
      "Driver file is unreadable. Check data/drivers.json and try again.",
    );
  }
  return drivers as StoredDriver[];
}

function readDrivers(): StoredDriver[] {
  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return driversFromUnknown(seedDrivers);
    }
    throw error;
  }

  return driversFromUnknown(JSON.parse(raw) as unknown);
}

function writeDrivers(drivers: StoredDriver[]) {
  if (process.env.VERCEL) {
    throw new Error("The database connection is missing, so this driver cannot be saved.");
  }
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(drivers, null, 2)}\n`, "utf8");
  renameSync(tempPath, filePath);
}

function byName(a: Driver, b: Driver): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

function toPublicDriver(driver: StoredDriver): Driver {
  return {
    id: driver.id,
    name: driver.name,
    phone: driver.phone,
    email: driver.email,
    homeAddress: driver.homeAddress,
  };
}

type DriverRow = {
  id: string;
  name: string;
  phone: string;
  email: string;
  homeAddress: string;
};

function isDriverRow(value: unknown): value is DriverRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    typeof row.name === "string" &&
    typeof row.phone === "string" &&
    typeof row.email === "string" &&
    typeof row.homeAddress === "string"
  );
}

async function listDriversFromDb(): Promise<Driver[]> {
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, phone, email, home_address AS "homeAddress"
    FROM drivers
    ORDER BY name
  `;
  return rows.filter(isDriverRow);
}

async function createDriverInDb(input: DriverInput): Promise<Driver> {
  const sql = getSql();
  const now = new Date().toISOString();
  const rows = await sql`
    INSERT INTO drivers (id, name, phone, email, home_address, created_at, updated_at)
    VALUES (
      ${crypto.randomUUID()},
      ${input.name},
      ${input.phone},
      ${input.email},
      ${input.homeAddress},
      ${now},
      ${now}
    )
    RETURNING id, name, phone, email, home_address AS "homeAddress"
  `;
  const driver = rows.find(isDriverRow);
  if (!driver) throw new Error("Could not save the driver.");
  return driver;
}

async function updateDriverInDb(
  id: string,
  input: DriverInput,
): Promise<Driver | null> {
  const sql = getSql();
  const rows = await sql`
    UPDATE drivers
    SET
      name = ${input.name},
      phone = ${input.phone},
      email = ${input.email},
      home_address = ${input.homeAddress},
      updated_at = ${new Date().toISOString()}
    WHERE id = ${id}::uuid
    RETURNING id, name, phone, email, home_address AS "homeAddress"
  `;
  return rows.find(isDriverRow) ?? null;
}

async function deleteDriverInDb(id: string): Promise<boolean> {
  const sql = getSql();
  const rows = await sql`DELETE FROM drivers WHERE id = ${id}::uuid RETURNING id`;
  return rows.length > 0;
}

export async function listDrivers(): Promise<Driver[]> {
  if (databaseUrl()) return listDriversFromDb();
  return readDrivers().map(toPublicDriver).sort(byName);
}

export async function createDriver(input: DriverInput): Promise<Driver> {
  if (databaseUrl()) return createDriverInDb(input);

  const now = new Date().toISOString();
  const driver: StoredDriver = {
    id: crypto.randomUUID(),
    name: input.name,
    phone: input.phone,
    email: input.email,
    homeAddress: input.homeAddress,
    createdAt: now,
    updatedAt: now,
  };
  const drivers = readDrivers();
  drivers.push(driver);
  writeDrivers(drivers);
  return toPublicDriver(driver);
}

export async function updateDriver(
  id: string,
  input: DriverInput,
): Promise<Driver | null> {
  if (databaseUrl()) return updateDriverInDb(id, input);

  const drivers = readDrivers();
  const index = drivers.findIndex((driver) => driver.id === id);
  if (index === -1) return null;

  const current = drivers[index];
  const next: StoredDriver = {
    ...current,
    name: input.name,
    phone: input.phone,
    email: input.email,
    homeAddress: input.homeAddress,
    updatedAt: new Date().toISOString(),
  };
  drivers[index] = next;
  writeDrivers(drivers);
  return toPublicDriver(next);
}

export async function deleteDriver(id: string): Promise<boolean> {
  if (databaseUrl()) return deleteDriverInDb(id);

  const drivers = readDrivers();
  const next = drivers.filter((driver) => driver.id !== id);
  if (next.length === drivers.length) return false;
  writeDrivers(next);
  return true;
}
