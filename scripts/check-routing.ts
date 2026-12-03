import { chunkRoutePoints, MAX_LEG_POINTS } from "../src/lib/mapLinks";
import { packMatrixBatches } from "../src/lib/matrix-batches";
import {
  ElementPacer,
  isRetryableMatrixFailure,
  matrixErrorMessage,
} from "../src/lib/matrix-pace";
import { assignDrivers, clusterStops, reusableClusters } from "../src/lib/routing";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const ids = Array.from({ length: 30 }, (_, index) => `p${index}`);
const fresh = packMatrixBatches(ids, () => false);
const seen = new Set<string>();
for (const batch of fresh) {
  assert(batch.origins.length * batch.destinations.length <= 625, "batch too large");
  for (const origin of batch.origins) {
    for (const destination of batch.destinations) {
      if (origin === destination) continue;
      const key = `${origin}|${destination}`;
      assert(!seen.has(key), `duplicate pair ${key}`);
      seen.add(key);
    }
  }
}
assert(seen.size === 30 * 29, `covered ${seen.size} pairs`);

const cached = new Set(["p0|p1"]);
const partial = packMatrixBatches(ids, (origin, destination) =>
  cached.has(`${origin}|${destination}`),
);
for (const batch of partial) {
  for (const origin of batch.origins) {
    for (const destination of batch.destinations) {
      assert(
        !(origin === "p0" && destination === "p1"),
        "cached pair was sent again",
      );
    }
  }
}

const hqId = "hq";
const stops = Array.from({ length: 12 }, (_, index) => `s${index + 1}`);
function seconds(from: string, to: string): number {
  return Math.abs(place(from) - place(to));
}
function place(id: string): number {
  if (id === hqId) return 0;
  return Number(id.slice(1));
}

const clusters = clusterStops({
  stopIds: stops,
  driverCount: 3,
  hqId,
  seconds,
});
assert(clusters.length === 3, "expected 3 clusters");
assert(new Set(clusters.flat()).size === 12, "each stop once");
for (const cluster of clusters) {
  assert(cluster.length >= 3 && cluster.length <= 5, `cluster size ${cluster.length}`);
}

const again = reusableClusters(clusters, stops, 3);
assert(again !== null && again.flat().join() === clusters.flat().join(), "reuse order");
assert(reusableClusters(clusters, stops, 4) === null, "different driver count rebuilds");

const points = new Map(stops.map((id) => [id, { lat: place(id), lng: 0 }]));
const assigned = assignDrivers({
  clusters,
  points,
  drivers: [
    { id: "near", home: { lat: 2, lng: 0 } },
    { id: "far", home: { lat: 12, lng: 0 } },
    { id: "none", home: null },
  ],
});
assert(assigned.size === 3, "every driver is listed");
assert((assigned.get("near") ?? []).length > 0, "nearest home got a cluster");

const longRoute = ["hq", ...Array.from({ length: 20 }, (_, index) => `s${index}`), "end"];
const legs = chunkRoutePoints(longRoute, MAX_LEG_POINTS);
assert(legs.length > 1, "long route splits");
for (const leg of legs) {
  assert(leg.length <= MAX_LEG_POINTS, "leg respects the maps cap");
  assert(leg.length - 2 <= 9, "at most 9 waypoints");
}
assert(legs[0]?.[0] === "hq", "first leg starts at HQ");
assert(legs[1]?.[0] === legs[0]?.[legs[0].length - 1], "next leg continues");
assert(legs[legs.length - 1]?.at(-1) === "end", "last leg reaches the end");

const wrappedRejection = [
  {
    error: {
      code: 429,
      message: "Quota exceeded for quota metric 'Elements' and limit 'Elements per minute'.",
      status: "RESOURCE_EXHAUSTED",
    },
  },
];
assert(
  matrixErrorMessage(wrappedRejection) ===
    "Quota exceeded for quota metric 'Elements' and limit 'Elements per minute'.",
  "array-wrapped Google error keeps its message",
);
assert(matrixErrorMessage([{ originIndex: 0, destinationIndex: 1 }]) === null, "matrix rows are not errors");
assert(isRetryableMatrixFailure(429, null), "rate limit is retried");
assert(!isRetryableMatrixFailure(400, "Request contains an invalid argument."), "bad requests are not retried");

let clock = 0;
const sleeps: number[] = [];
const pacer = new ElementPacer(100, 1_000, () => clock, async (ms) => {
  sleeps.push(ms);
  clock += ms;
});
void pacer.reserve(60).then(() => pacer.reserve(60)).then(() => {
  assert(sleeps.length === 1 && (sleeps[0] ?? 0) >= 1_000, "second batch waits for the minute window");
  return pacer.reserve(40);
}).then(() => {
  assert(sleeps.length === 1, "a batch that fits does not wait");
  console.log("routing checks passed");
}).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
