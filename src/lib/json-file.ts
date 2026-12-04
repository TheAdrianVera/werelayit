import "server-only";

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const tails = new Map<string, Promise<void>>();

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

export function readJsonFile(filePath: string): unknown {
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as unknown;
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return null;
    if (error instanceof SyntaxError) {
      throw new Error(`Could not read ${path.basename(filePath)}.`);
    }
    throw error;
  }
}

export function writeJsonFile(filePath: string, value: unknown) {
  if (process.env.VERCEL) {
    throw new Error("The database connection is missing, so this cannot be saved.");
  }
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  renameSync(tempPath, filePath);
}

export function mutateJson(
  filePath: string,
  fallback: unknown,
  mutate: (current: unknown) => unknown,
): Promise<void> {
  const previous = tails.get(filePath) ?? Promise.resolve();
  const next = previous.then(() => {
    const current = readJsonFile(filePath);
    const updated = mutate(current ?? fallback);
    writeJsonFile(filePath, updated);
  });
  tails.set(
    filePath,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}
