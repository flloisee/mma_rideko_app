// Sanity check for the baked region. Not a unit test of A* — it proves the
// *data* supports routing between the places the screenplay names, which is
// the part that can silently break when the extract is refetched.
//
// Run: node scripts/check-region.mjs
import { readFile } from 'node:fs/promises';

const graph = JSON.parse(JSON.parse(await readFile('src/data/generated/graph.json', 'utf8')));
const { nodes, start, to } = graph;

const N = nodes.length / 2;
const nodeCount = start.length - 1;
if (nodeCount !== N) throw new Error(`start table ${nodeCount} != nodes ${N}`);

const lat = (i) => nodes[i * 2 + 1];
const lon = (i) => nodes[i * 2];

function R(th) {
  return (th * Math.PI) / 180;
}
function distance(a, b) {
  const dLat = R(lat(b) - lat(a));
  const dLon = R(lon(b) - lon(a));
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(R(lat(a))) * Math.cos(R(lat(b))) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function nearest(la, lo) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < N; i++) {
    const d = Math.hypot(lat(i) - la, (lon(i) - lo) * 0.966);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

const LANDMARKS = {
  // Original screenplay landmarks (Quezon City)
  'Katipunan Coffee Shop': [14.6396, 121.0736],
  'Novaliches Bayan': [14.7286, 121.033],
  'Commonwealth Avenue': [14.6773, 121.0781],
  'Batasan Hills': [14.6847, 121.0975],
  Fairview: [14.7355, 121.0595],
  // Metro Manila (NCR)
  'Manila (Rizal Park)': [14.5826, 120.9787],
  'Makati CBD (Ayala)': [14.5547, 121.0244],
  'BGC Taguig': [14.5508, 121.0503],
  'NAIA Terminal 3': [14.5194, 121.0155],
  'Alabang Muntinlupa': [14.4195, 121.0419],
  // Greater Manila surrounding provinces (Rizal, Cavite, Laguna, Bulacan)
  'Antipolo (Rizal)': [14.5863, 121.1756],
  'Bacoor (Cavite)': [14.4589, 120.9585],
  'Dasmarinas (Cavite)': [14.3294, 120.9367],
  'Santa Rosa (Laguna)': [14.3122, 121.1114],
  'Calamba (Laguna)': [14.2117, 121.1653],
  'SJDM (Bulacan)': [14.8139, 121.0453],
  'Malolos (Bulacan)': [14.8433, 120.8114],
};

// Undirected BFS: every directed edge has a reverse twin, so this mirrors
// what the driver can actually reach.
function reachable(from) {
  const seen = new Uint8Array(N);
  const queue = [from];
  seen[from] = 1;
  let count = 0;
  let maxHop = 0;
  const dist = new Int32Array(N).fill(-1);
  dist[from] = 0;
  while (queue.length) {
    const cur = queue.pop();
    count++;
    for (let e = start[cur]; e < start[cur + 1]; e++) {
      const next = to[e];
      if (seen[next]) continue;
      seen[next] = 1;
      dist[next] = dist[cur] + 1;
      maxHop = Math.max(maxHop, dist[next]);
      queue.push(next);
    }
  }
  return { seen, count, maxHop };
}

const ids = Object.fromEntries(
  Object.entries(LANDMARKS).map(([name, [la, lo]]) => [name, nearest(la, lo)]),
);

let failed = false;
const from = 'Katipunan Coffee Shop';
const { seen, count, maxHop } = reachable(ids[from]);
console.log(`nodes ${N}, reachable from ${from}: ${count} (${((count / N) * 100).toFixed(1)}%), max hops ${maxHop}`);

function haversineCoords(la1, lo1, la2, lo2) {
  const dLat = R(la2 - la1);
  const dLon = R(lo2 - lo1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(R(la1)) * Math.cos(R(la2)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

for (const [name, [la, lo]] of Object.entries(LANDMARKS)) {
  const id = ids[name];
  const snapM = Math.round(haversineCoords(la, lo, lat(id), lon(id)));
  const ok = seen[id] === 1 && snapM <= 1500;
  const km = (distance(ids[from], id) / 1000).toFixed(1);
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(24)} straight ${km.padStart(5)} km  (snap ${snapM} m)`,
  );
  if (!ok) failed = true;
}

if (count < N * 0.7) {
  console.error(`FAIL: graph is fragmented — only ${((count / N) * 100).toFixed(1)}% reachable`);
  failed = true;
}

if (failed) process.exit(1);
console.log('region ok');
