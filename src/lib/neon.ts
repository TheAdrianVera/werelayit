import "server-only";

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let query: NeonQueryFunction<false, false> | null = null;

// The Vercel Neon integration prefixes every variable with the store name.
// This project injects STORAGE_DATABASE_URL, and local dev uses DATABASE_URL.
const DATABASE_URL_KEYS = [
  "DATABASE_URL",
  "STORAGE_DATABASE_URL",
  "POSTGRES_URL",
  "STORAGE_POSTGRES_URL",
  "DATABASE_URL_UNPOOLED",
  "STORAGE_DATABASE_URL_UNPOOLED",
  "POSTGRES_URL_NON_POOLING",
  "STORAGE_POSTGRES_URL_NON_POOLING",
] as const;

export function databaseUrl(): string | null {
  for (const key of DATABASE_URL_KEYS) {
    const url = process.env[key]?.trim();
    if (url) return url;
  }
  return null;
}

export function getSql(): NeonQueryFunction<false, false> {
  const url = databaseUrl();
  if (!url) {
    throw new Error("The database connection is missing.");
  }
  if (!query) query = neon(url);
  return query;
}
