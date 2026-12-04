import "server-only";

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let query: NeonQueryFunction<false, false> | null = null;

export function databaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim();
  return url ? url : null;
}

export function getSql(): NeonQueryFunction<false, false> {
  const url = databaseUrl();
  if (!url) {
    throw new Error("DATABASE_URL is not set.");
  }
  if (!query) query = neon(url);
  return query;
}
