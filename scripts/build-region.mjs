// Turns the raw Overpass extract into the three files the app ships:
//   src/data/generated/map.json    roads + areas + labels for the canvas
//   src/data/generated/graph.json  routing graph (CSR adjacency)
//   src/data/generated/places.json search + prop places
//
// Run: node scripts/fetch-osm.mjs && node scripts/build-region.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const RAW = 'assets/region/osm.json';
const OUT = 'src/data/generated';
const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LON = 111320;

const norm = (cls) => {
  if (cls.endsWith('_link')) return cls.replace('_link', '');
  return cls;
};

const ROAD_CLASSES = [
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service',
];
const CLASS_INDEX = Object.fromEntries(ROAD_CLASSES.map((c, i) => [c, i]));
const RENDERED = new Set(ROAD_CLASSES);
const DRIVABLE = new Set(ROAD_CLASSES.filter((c) => c !== 'service'));

const PLACE_RANK = { city: 4, town: 3, suburb: 2, quarter: 2, neighbourhood: 1, village: 1 };

function metresPerDeg(lat) {
  return [M_PER_DEG_LON * Math.cos((lat * Math.PI) / 180), M_PER_DEG_LAT];
}

/** Douglas-Peucker in metres, iterative so long ways cannot blow the stack. */
function simplify(points, eps, lat) {
  if (points.length < 3) return points;
  const [mx, my] = metresPerDeg(lat);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const ax = points[a][1] * mx, ay = points[a][0] * my;
    const bx = points[b][1] * mx, by = points[b][0] * my;
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-9;
    let best = -1, bestD = eps;
    for (let i = a + 1; i < b; i++) {
      const px = points[i][1] * mx, py = points[i][0] * my;
      const d = Math.abs(dy * (px - ax) - dx * (py - ay)) / len;
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best > 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

const r6 = (n) => Math.round(n * 1e5) / 1e5;

async function main() {
  const raw = JSON.parse(await readFile(RAW, 'utf8'));
  const elements = raw.elements ?? [];

  const roads = [];
  const areas = [];
  const labels = [];
  const nodes = [];
  const nodeKey = new Map();
  const edges = [];
  const names = [];
  const nameIndex = new Map();

  const nameId = (n) => {
    if (!n) return -1;
    let id = nameIndex.get(n);
    if (id === undefined) {
      id = names.length;
      names.push(n);
      nameIndex.set(n, id);
    }
    return id;
  };

  const nodeId = (lat, lon) => {
    const key = `${Math.round(lat * 1e6)}:${Math.round(lon * 1e6)}`;
    let id = nodeKey.get(key);
    if (id === undefined) {
      id = nodes.length / 2;
      nodes.push(r6(lon), r6(lat));
      nodeKey.set(key, id);
    }
    return id;
  };

  const seenWays = new Set();

  for (const el of elements) {
    if (el.type === 'node') {
      const tags = el.tags ?? {};
      if (!tags.name) continue;
      if (tags.place) {
        labels.push({
          n: tags.name,
          k: 'place',
          r: PLACE_RANK[tags.place] ?? 1,
          lat: el.lat,
          lon: el.lon,
        });
      } else if (tags.amenity || tags.highway === 'bus_stop') {
        labels.push({ n: tags.name, k: 'poi', r: 0, lat: el.lat, lon: el.lon });
      }
      continue;
    }
    if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;
    if (seenWays.has(el.id)) continue;
    seenWays.add(el.id);

    const tags = el.tags ?? {};
    const pts = el.geometry.map((p) => [p.lat, p.lon]);
    const closed =
      pts.length > 3 &&
      Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-9 &&
      Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-9;

    if (tags.highway) {
      const cls = norm(tags.highway);
      if (!RENDERED.has(cls)) continue;
      const name = tags.name || tags.ref || '';
      const simple = simplify(pts, 4, pts[0][0]);
      const flat = [];
      for (const p of simple) flat.push(r6(p[1]), r6(p[0]));
      if (flat.length >= 4) roads.push({ n: name, c: cls, p: flat });

      if (DRIVABLE.has(cls)) {
        const id = nameId(name);
        let prev = nodeId(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) {
          const cur = nodeId(pts[i][0], pts[i][1]);
          if (cur !== prev) edges.push([prev, cur, 0, id, CLASS_INDEX[cls]]);
          prev = cur;
        }
      }
      continue;
    }

    if (!closed) continue;
    let kind = null;
    if (tags.natural === 'water') kind = 'water';
    else if (tags.waterway) kind = 'water';
    else if (tags.leisure || tags.landuse) kind = 'green';
    if (!kind) continue;
    // Douglas-Peucker collapses a ring whose endpoints are the same point,
    // so simplify the open ring and re-close it after.
    const ring = pts.slice(0, -1);
    if (ring.length < 3) continue;
    const simple = simplify(ring, 9, ring[0][0]);
    if (simple.length < 3) continue;
    const flat = [];
    for (const p of simple) flat.push(r6(p[1]), r6(p[0]));
    flat.push(flat[0], flat[1]);
    areas.push({ c: kind, p: flat });
  }

  // --- distances ----------------------------------------------------------
  const n = nodes.length / 2;
  const dist = new Float32Array(edges.length);
  for (let i = 0; i < edges.length; i++) {
    const [a, b] = edges[i];
    const dLat = (nodes[b * 2 + 1] - nodes[a * 2 + 1]) * M_PER_DEG_LAT;
    const dLon =
      (nodes[b * 2] - nodes[a * 2]) *
      M_PER_DEG_LON *
      Math.cos((nodes[a * 2 + 1] * Math.PI) / 180);
    dist[i] = Math.hypot(dLat, dLon);
  }

  // --- CSR -----------------------------------------------------------------
  // Two directed edges per undirected segment so A* never needs to look back.
  const directed = [];
  for (let i = 0; i < edges.length; i++) {
    const [a, b, , name, cls] = edges[i];
    directed.push([a, b, dist[i], name, cls]);
    directed.push([b, a, dist[i], name, cls]);
  }
  const degree = new Int32Array(n + 1);
  for (const [a] of directed) degree[a + 1]++;
  for (let i = 0; i < n; i++) degree[i + 1] += degree[i];
  const cursor = Int32Array.from(degree);
  const to = new Int32Array(directed.length);
  const ename = new Int32Array(directed.length);
  const ecls = new Uint8Array(directed.length);
  for (const [a, b, , name, cls] of directed) {
    const slot = cursor[a]++;
    to[slot] = b;
    ename[slot] = name;
    ecls[slot] = cls;
  }

  // --- prop places --------------------------------------------------------
  // These override OSM so search returns exactly the names the script prints.
  let props = [];
  try {
    props = JSON.parse(await readFile('src/data/prop-places.json', 'utf8'));
  } catch {
    props = [];
  }

  await mkdir(OUT, { recursive: true });

  // Labels live once, in places.json, and the app feeds them to the map too.
  // Each file is written double-encoded: a JSON string that holds the JSON
  // payload. Metro then emits a single string literal instead of a multi-
  // megabyte object literal, which Hermes would have to compile as an AST.
  // The map payload goes to the WebView untouched and is parsed there.
  const map = { roads, areas };
  const graph = {
    nodes,
    start: Array.from(degree),
    to: Array.from(to),
    ename: Array.from(ename),
    ecls: Array.from(ecls),
    names,
  };
  const named = labels.filter((l) => l.n);

  const write = async (name, value) => {
    const text = JSON.stringify(value);
    await writeFile(`${OUT}/${name}`, JSON.stringify(text));
    return text.length;
  };
  const mapSize = await write('map.json', map);
  const graphSize = await write('graph.json', graph);
  await write('labels.json', named);
  await write('places.json', { props });

  const mb = (n) => (n / 1e6).toFixed(2) + ' MB';
  console.log(`roads    ${roads.length} (${roads.reduce((s, r) => s + r.p.length / 2, 0)} pts)`);
  console.log(`areas    ${areas.length}`);
  console.log(`labels   ${labels.length}`);
  console.log(`nodes    ${n}, edges ${directed.length}`);
  console.log(`map.json ${mb(mapSize)}  graph.json ${mb(graphSize)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
