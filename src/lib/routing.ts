import { straightLineMeters, type LatLng } from "@/lib/geo";

const BALANCE_FRACTION = 0.15;

export function reusableClusters(
  previous: string[][] | null,
  stopIds: string[],
  driverCount: number,
): string[][] | null {
  if (!previous) return null;
  const ids = unique(stopIds);
  const target = Math.min(Math.max(driverCount, 0), ids.length);
  const clusters = previous
    .map((cluster) => cluster.filter((id) => ids.includes(id)))
    .filter((cluster) => cluster.length > 0);
  if (clusters.length !== target) return null;
  if (!isExactPartition(clusters, ids)) return null;
  return clusters.map((cluster) => [...cluster]);
}

export function clusterStops(input: {
  stopIds: string[];
  driverCount: number;
  hqId: string;
  seconds: (from: string, to: string) => number;
  previous?: string[][] | null;
}): string[][] {
  const stopIds = unique(input.stopIds);
  const target = Math.min(Math.max(input.driverCount, 0), stopIds.length);
  if (target === 0) return [];

  const reused = reusableClusters(input.previous ?? null, stopIds, input.driverCount);
  if (reused) return reused;

  const previous = (input.previous ?? [])
    .map((cluster) => cluster.filter((id) => stopIds.includes(id)))
    .filter((cluster) => cluster.length > 0);

  let clusters =
    previous.length > 0 && sharedCount(previous, stopIds) * 2 >= stopIds.length
      ? placeNewStops(previous, stopIds, input.seconds)
      : seedClusters(stopIds, target, input.hqId, input.seconds);

  clusters = fitClusterCount(clusters, target, input.seconds);
  clusters = rebalance(clusters, input.hqId, input.seconds);
  clusters = clusters.map((cluster) =>
    nearestNeighbor(input.hqId, cluster, input.seconds),
  );
  if (!isExactPartition(clusters, stopIds)) {
    throw new Error("Route split did not include each stop once.");
  }
  return clusters;
}

export function assignDrivers(input: {
  clusters: string[][];
  points: Map<string, LatLng>;
  drivers: { id: string; home: LatLng | null }[];
}): Map<string, string[]> {
  const open = new Set(input.clusters.map((_, index) => index));
  const assigned = new Map<string, number>();
  const pairs: { driverId: string; clusterIndex: number; meters: number }[] = [];

  for (const driver of input.drivers) {
    if (!driver.home) continue;
    for (const clusterIndex of open) {
      const center = centroid(input.clusters[clusterIndex] ?? [], input.points);
      if (!center) continue;
      pairs.push({
        driverId: driver.id,
        clusterIndex,
        meters: straightLineMeters(driver.home, center),
      });
    }
  }

  pairs.sort((left, right) => left.meters - right.meters);
  for (const pair of pairs) {
    if (assigned.has(pair.driverId) || !open.has(pair.clusterIndex)) continue;
    assigned.set(pair.driverId, pair.clusterIndex);
    open.delete(pair.clusterIndex);
  }

  for (const driver of input.drivers) {
    if (assigned.has(driver.id)) continue;
    const clusterIndex = open.values().next().value;
    if (clusterIndex === undefined) break;
    assigned.set(driver.id, clusterIndex);
    open.delete(clusterIndex);
  }

  const routes = new Map<string, string[]>();
  for (const driver of input.drivers) {
    const clusterIndex = assigned.get(driver.id);
    routes.set(
      driver.id,
      clusterIndex === undefined ? [] : [...(input.clusters[clusterIndex] ?? [])],
    );
  }
  return routes;
}

function placeNewStops(
  previous: string[][],
  stopIds: string[],
  seconds: (from: string, to: string) => number,
): string[][] {
  const clusters = previous.map((cluster) => [...cluster]);
  const placed = new Set(clusters.flat());
  for (const stopId of stopIds) {
    if (placed.has(stopId)) continue;
    let bestIndex = 0;
    let bestDrive = Number.POSITIVE_INFINITY;
    for (let index = 0; index < clusters.length; index += 1) {
      let nearest = Number.POSITIVE_INFINITY;
      for (const member of clusters[index] ?? []) {
        nearest = Math.min(nearest, seconds(stopId, member));
      }
      if (nearest < bestDrive) {
        bestDrive = nearest;
        bestIndex = index;
      }
    }
    clusters[bestIndex]?.push(stopId);
  }
  return clusters.filter((cluster) => cluster.length > 0);
}

function seedClusters(
  stopIds: string[],
  target: number,
  hqId: string,
  seconds: (from: string, to: string) => number,
): string[][] {
  const seeds: string[] = [];
  const first = farthest(stopIds, (id) => seconds(hqId, id));
  if (first) seeds.push(first);

  while (seeds.length < target) {
    const next = farthest(stopIds, (id) => {
      if (seeds.includes(id)) return Number.NEGATIVE_INFINITY;
      return Math.min(...seeds.map((seed) => seconds(id, seed)));
    });
    if (!next || seeds.includes(next)) break;
    seeds.push(next);
  }

  const clusters = seeds.map((seed) => [seed]);
  for (const stopId of stopIds) {
    if (seeds.includes(stopId)) continue;
    let bestIndex = 0;
    let bestDrive = Number.POSITIVE_INFINITY;
    for (let index = 0; index < seeds.length; index += 1) {
      const drive = seconds(stopId, seeds[index] ?? stopId);
      if (drive < bestDrive) {
        bestDrive = drive;
        bestIndex = index;
      }
    }
    clusters[bestIndex]?.push(stopId);
  }
  return clusters.filter((cluster) => cluster.length > 0);
}

function fitClusterCount(
  clusters: string[][],
  target: number,
  seconds: (from: string, to: string) => number,
): string[][] {
  const next = clusters
    .map((cluster) => [...cluster])
    .filter((cluster) => cluster.length > 0);

  while (next.length > target) {
    let bestPair: [number, number] | null = null;
    let bestDrive = Number.POSITIVE_INFINITY;
    for (let left = 0; left < next.length; left += 1) {
      for (let right = left + 1; right < next.length; right += 1) {
        const drive = closestDrive(next[left] ?? [], next[right] ?? [], seconds);
        if (drive < bestDrive) {
          bestDrive = drive;
          bestPair = [left, right];
        }
      }
    }
    if (!bestPair) break;
    const [left, right] = bestPair;
    const merged = [...(next[left] ?? []), ...(next[right] ?? [])];
    const kept = next.filter((_, index) => index !== left && index !== right);
    kept.push(merged);
    next.splice(0, next.length, ...kept);
  }

  while (next.length < target) {
    let longestIndex = 0;
    for (let index = 1; index < next.length; index += 1) {
      if ((next[index]?.length ?? 0) > (next[longestIndex]?.length ?? 0)) {
        longestIndex = index;
      }
    }
    const longest = next[longestIndex] ?? [];
    if (longest.length < 2) break;
    const [left, right] = splitCluster(longest, seconds);
    next.splice(longestIndex, 1, left, right);
  }

  return next;
}

function rebalance(
  clusters: string[][],
  hqId: string,
  seconds: (from: string, to: string) => number,
): string[][] {
  const next = clusters.map((cluster) => [...cluster]);
  if (next.length < 2) return next;

  for (let pass = 0; pass < 40; pass += 1) {
    const lengths = next.map((cluster) => tourSeconds(cluster, hqId, seconds));
    const maxLength = Math.max(...lengths);
    const minLength = Math.min(...lengths);
    if (maxLength === 0 || (maxLength - minLength) / maxLength <= BALANCE_FRACTION) {
      break;
    }

    let best: { from: number; to: number; stopIndex: number; maxLength: number } | null =
      null;
    for (let from = 0; from < next.length; from += 1) {
      const source = next[from] ?? [];
      if (source.length < 2) continue;
      for (let stopIndex = 0; stopIndex < source.length; stopIndex += 1) {
        const moved = source[stopIndex];
        if (!moved) continue;
        for (let to = 0; to < next.length; to += 1) {
          if (from === to) continue;
          const sourceNext = source.filter((_, index) => index !== stopIndex);
          const targetNext = [...(next[to] ?? []), moved];
          const updated = lengths.map((length, index) => {
            if (index === from) return tourSeconds(sourceNext, hqId, seconds);
            if (index === to) return tourSeconds(targetNext, hqId, seconds);
            return length;
          });
          const candidateMax = Math.max(...updated);
          if (candidateMax >= maxLength) continue;
          if (!best || candidateMax < best.maxLength) {
            best = { from, to, stopIndex, maxLength: candidateMax };
          }
        }
      }
    }

    if (!best) break;
    const [moved] = (next[best.from] ?? []).splice(best.stopIndex, 1);
    if (moved) next[best.to]?.push(moved);
  }

  return next;
}

function splitCluster(
  ids: string[],
  seconds: (from: string, to: string) => number,
): [string[], string[]] {
  let leftSeed = ids[0] ?? "";
  let rightSeed = ids[1] ?? leftSeed;
  let farthestDrive = -1;
  for (let left = 0; left < ids.length; left += 1) {
    for (let right = left + 1; right < ids.length; right += 1) {
      const from = ids[left];
      const to = ids[right];
      if (!from || !to) continue;
      const drive = seconds(from, to);
      if (drive > farthestDrive) {
        farthestDrive = drive;
        leftSeed = from;
        rightSeed = to;
      }
    }
  }

  const left = [leftSeed];
  const right = [rightSeed];
  for (const id of ids) {
    if (id === leftSeed || id === rightSeed) continue;
    if (seconds(id, leftSeed) <= seconds(id, rightSeed)) left.push(id);
    else right.push(id);
  }
  return [left, right];
}

function nearestNeighbor(
  start: string,
  ids: string[],
  seconds: (from: string, to: string) => number,
): string[] {
  const remaining = new Set(ids);
  const ordered: string[] = [];
  let current = start;
  while (remaining.size > 0) {
    let best: string | null = null;
    let bestDrive = Number.POSITIVE_INFINITY;
    for (const id of remaining) {
      const drive = seconds(current, id);
      if (drive < bestDrive) {
        bestDrive = drive;
        best = id;
      }
    }
    if (!best) break;
    ordered.push(best);
    remaining.delete(best);
    current = best;
  }
  return ordered;
}

function tourSeconds(
  ids: string[],
  hqId: string,
  seconds: (from: string, to: string) => number,
): number {
  const ordered = nearestNeighbor(hqId, ids, seconds);
  let total = 0;
  let previous = hqId;
  for (const id of ordered) {
    total += seconds(previous, id);
    previous = id;
  }
  return total;
}

function closestDrive(
  left: string[],
  right: string[],
  seconds: (from: string, to: string) => number,
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const from of left) {
    for (const to of right) best = Math.min(best, seconds(from, to));
  }
  return best;
}

function farthest(ids: string[], score: (id: string) => number): string | null {
  let best: string | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const id of ids) {
    const value = score(id);
    if (value > bestScore) {
      bestScore = value;
      best = id;
    }
  }
  return best;
}

function centroid(ids: string[], points: Map<string, LatLng>): LatLng | null {
  let lat = 0;
  let lng = 0;
  let count = 0;
  for (const id of ids) {
    const point = points.get(id);
    if (!point) continue;
    lat += point.lat;
    lng += point.lng;
    count += 1;
  }
  if (count === 0) return null;
  return { lat: lat / count, lng: lng / count };
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)];
}

function sharedCount(clusters: string[][], stopIds: string[]): number {
  const wanted = new Set(stopIds);
  return clusters.flat().filter((id) => wanted.has(id)).length;
}

function isExactPartition(clusters: string[][], stopIds: string[]): boolean {
  const flat = clusters.flat();
  if (flat.length !== stopIds.length) return false;
  if (new Set(flat).size !== flat.length) return false;
  const wanted = new Set(stopIds);
  return flat.every((id) => wanted.has(id));
}
