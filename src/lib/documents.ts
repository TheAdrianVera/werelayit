import "server-only";

import path from "node:path";
import { mutateJson, readJsonFile, writeJsonFile } from "@/lib/json-file";
import { databaseUrl, getSql } from "@/lib/neon";

const CREATE_TABLE = `
  CREATE TABLE IF NOT EXISTS app_documents (
    key text PRIMARY KEY,
    value jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )
`;

const files = {
  geocodes: "geocodes.json",
  "drive-times": "drive-times.json",
  "published-routes": "published-routes.json",
  "route-plans": "route-plans.json",
} as const;

export type DocumentKey = keyof typeof files;

const tails = new Map<string, Promise<void>>();
let tableReady: Promise<void> | null = null;

function filePath(key: DocumentKey): string {
  return path.join(process.cwd(), "data", files[key]);
}

function ensureTable(): Promise<void> {
  if (!tableReady) {
    tableReady = getSql()
      .query(CREATE_TABLE)
      .then(() => undefined)
      .catch((error: unknown) => {
        tableReady = null;
        throw error;
      });
  }
  return tableReady;
}

function storedValue(rows: unknown): unknown {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const row = rows[0];
  if (typeof row !== "object" || row === null || !("value" in row)) return null;
  const value = (row as { value: unknown }).value;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  return value;
}

export async function readDocument(key: DocumentKey): Promise<unknown> {
  if (!databaseUrl()) return readJsonFile(filePath(key));

  await ensureTable();
  const rows = await getSql()`SELECT value FROM app_documents WHERE key = ${key}`;
  const stored = storedValue(rows);
  if (stored !== null) return stored;

  const fromFile = readJsonFile(filePath(key));
  if (fromFile !== null) {
    await writeDocument(key, fromFile);
    return fromFile;
  }
  return null;
}

export async function writeDocument(
  key: DocumentKey,
  value: unknown,
  merge = false,
): Promise<void> {
  if (!databaseUrl()) {
    writeJsonFile(filePath(key), value);
    return;
  }

  await ensureTable();
  const payload = JSON.stringify(value);
  if (merge) {
    await getSql()`
      INSERT INTO app_documents (key, value, updated_at)
      VALUES (${key}, ${payload}::jsonb, now())
      ON CONFLICT (key) DO UPDATE
      SET value = app_documents.value || EXCLUDED.value,
          updated_at = now()
    `;
    return;
  }

  await getSql()`
    INSERT INTO app_documents (key, value, updated_at)
    VALUES (${key}, ${payload}::jsonb, now())
    ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value,
        updated_at = now()
  `;
}

export function mutateDocument(
  key: DocumentKey,
  fallback: unknown,
  mutate: (current: unknown) => unknown,
  merge = false,
): Promise<void> {
  if (!databaseUrl()) return mutateJson(filePath(key), fallback, mutate);

  const previous = tails.get(key) ?? Promise.resolve();
  const next = previous.then(async () => {
    const current = await readDocument(key);
    await writeDocument(key, mutate(current ?? fallback), merge);
  });
  tails.set(
    key,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}
