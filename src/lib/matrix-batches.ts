export type MatrixBatch = {
  origins: string[];
  destinations: string[];
};

const CHUNK = 25;
const MAX_ELEMENTS = CHUNK * CHUNK;

/**
 * Groups missing origin-destination pairs into Routes API requests.
 * Each request is a full cartesian product, so a cached pair is never sent again.
 */
export function packMatrixBatches(
  pointIds: string[],
  isCached: (origin: string, destination: string) => boolean,
): MatrixBatch[] {
  const missing = new Set<string>();
  for (const origin of pointIds) {
    for (const destination of pointIds) {
      if (origin === destination) continue;
      if (!isCached(origin, destination)) missing.add(pair(origin, destination));
    }
  }

  const batches: MatrixBatch[] = [];
  for (let originIndex = 0; originIndex < pointIds.length; originIndex += CHUNK) {
    for (
      let destinationIndex = 0;
      destinationIndex < pointIds.length;
      destinationIndex += CHUNK
    ) {
      const origins = pointIds.slice(originIndex, originIndex + CHUNK);
      const destinations = pointIds.slice(
        destinationIndex,
        destinationIndex + CHUNK,
      );
      if (origins.length * destinations.length > MAX_ELEMENTS) continue;

      let cachedOffDiagonal = 0;
      const blockPairs: string[] = [];
      for (const origin of origins) {
        for (const destination of destinations) {
          if (origin === destination) continue;
          const key = pair(origin, destination);
          if (!missing.has(key)) cachedOffDiagonal += 1;
          else blockPairs.push(key);
        }
      }
      if (blockPairs.length === 0 || cachedOffDiagonal > 0) continue;

      batches.push({ origins, destinations });
      for (const key of blockPairs) missing.delete(key);
    }
  }

  const remaining = new Map<string, Set<string>>();
  for (const key of missing) {
    const splitAt = key.indexOf("|");
    const origin = key.slice(0, splitAt);
    const destination = key.slice(splitAt + 1);
    if (!origin || !destination) continue;
    const destinations = remaining.get(origin) ?? new Set<string>();
    destinations.add(destination);
    remaining.set(origin, destinations);
  }

  while (remaining.size > 0) {
    let origin = "";
    let most = -1;
    for (const [id, destinations] of remaining) {
      if (destinations.size > most) {
        most = destinations.size;
        origin = id;
      }
    }

    const originDestinations = remaining.get(origin);
    if (!originDestinations || originDestinations.size === 0) {
      remaining.delete(origin);
      continue;
    }

    const destinations = [...originDestinations].slice(0, MAX_ELEMENTS);
    const origins = [origin];
    for (const other of remaining.keys()) {
      if (origins.includes(other)) continue;
      const otherDestinations = remaining.get(other);
      if (!otherDestinations) continue;
      const sharesAll = destinations.every((destination) =>
        otherDestinations.has(destination),
      );
      if (!sharesAll) continue;
      if ((origins.length + 1) * destinations.length > MAX_ELEMENTS) continue;
      origins.push(other);
    }

    batches.push({ origins, destinations });
    for (const id of origins) {
      const left = remaining.get(id);
      if (!left) continue;
      for (const destination of destinations) left.delete(destination);
      if (left.size === 0) remaining.delete(id);
    }
  }

  return batches;
}

function pair(origin: string, destination: string): string {
  return `${origin}|${destination}`;
}
