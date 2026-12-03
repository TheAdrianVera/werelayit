import "server-only";

import { createHash } from "node:crypto";
import path from "node:path";
import { HQ_ADDRESS } from "@/lib/geo";
import { readJsonFile, writeJsonFile } from "@/lib/json-file";

const filePath = path.join(process.cwd(), "data", "route-plans.json");
const MAX_PLANS = 30;

export type StoredPlan = {
  id: string;
  addresses: string[];
  groupLabel: string | null;
  driverCount: number;
  clusters: string[][];
  updatedAt: string;
};

export function planId(addresses: string[]): string {
  return createHash("sha256")
    .update([HQ_ADDRESS, ...[...addresses].sort()].join("\n"))
    .digest("hex");
}

export function findExactPlan(addresses: string[]): StoredPlan | null {
  const id = planId(addresses);
  return readPlans().find((plan) => plan.id === id) ?? null;
}

export function findSimilarPlan(addresses: string[]): StoredPlan | null {
  const current = new Set(addresses);
  if (current.size === 0) return null;
  let best: StoredPlan | null = null;
  let bestShared = 0;
  for (const plan of readPlans()) {
    let shared = 0;
    for (const address of plan.addresses) {
      if (current.has(address)) shared += 1;
    }
    if (shared === 0) continue;
    const overlap = shared / Math.min(plan.addresses.length, current.size);
    const coversNew = shared / current.size;
    if (overlap < 0.5 || coversNew < 0.5) continue;
    if (shared > bestShared) {
      best = plan;
      bestShared = shared;
    }
  }
  return best;
}

export function savePlan(input: {
  addresses: string[];
  groupLabel: string | null;
  driverCount: number;
  clusters: string[][];
}): StoredPlan {
  const addresses = [...input.addresses].sort();
  const plan: StoredPlan = {
    id: planId(addresses),
    addresses,
    groupLabel: input.groupLabel,
    driverCount: input.driverCount,
    clusters: input.clusters.map((cluster) => [...cluster]),
    updatedAt: new Date().toISOString(),
  };
  const plans = readPlans().filter((item) => item.id !== plan.id);
  plans.push(plan);
  plans.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  writeJsonFile(filePath, { plans: plans.slice(0, MAX_PLANS) });
  return plan;
}

function readPlans(): StoredPlan[] {
  const parsed = readJsonFile(filePath);
  if (parsed === null) return [];
  if (typeof parsed !== "object" || parsed === null || !("plans" in parsed)) {
    throw new Error("Route plan file is unreadable. Check data/route-plans.json.");
  }
  const plans = (parsed as { plans?: unknown }).plans;
  if (!Array.isArray(plans)) {
    throw new Error("Route plan file is unreadable. Check data/route-plans.json.");
  }
  return plans.flatMap((plan) => {
    const stored = toPlan(plan);
    return stored ? [stored] : [];
  });
}

function toPlan(value: unknown): StoredPlan | null {
  if (typeof value !== "object" || value === null) return null;
  const plan = value as Record<string, unknown>;
  if (typeof plan.id !== "string" || !Array.isArray(plan.addresses)) return null;
  if (!plan.addresses.every((address) => typeof address === "string")) return null;
  if (typeof plan.driverCount !== "number" || !Array.isArray(plan.clusters)) return null;
  const clusters: string[][] = [];
  for (const cluster of plan.clusters) {
    if (!Array.isArray(cluster) || !cluster.every((id) => typeof id === "string")) {
      return null;
    }
    clusters.push(cluster);
  }
  return {
    id: plan.id,
    addresses: plan.addresses,
    groupLabel: typeof plan.groupLabel === "string" ? plan.groupLabel : null,
    driverCount: plan.driverCount,
    clusters,
    updatedAt: typeof plan.updatedAt === "string" ? plan.updatedAt : "",
  };
}
