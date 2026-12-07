// Turns the raw Overpass extract into the four files the app ships:
//   src/data/generated/map.json    roads + areas for the canvas
//   src/data/generated/graph.json  routing graph (CSR adjacency, compacted)
//   src/data/generated/labels.json place + POI labels with city/area tags
//   src/data/generated/places.json prop places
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
const OUTER_ROADS = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified',
]);

const PLACE_RANK = { city: 4, town: 3, suburb: 2, quarter: 2, neighbourhood: 1, village: 1 };
const NCR_CITIES = new Set([
  'manila', 'quezon city', 'caloocan', 'las piñas', 'makati', 'malabon',
  'mandaluyong', 'marikina', 'muntinlupa', 'navotas', 'parañaque', 'pasay',
  'pasig', 'pateros', 'san juan', 'taguig', 'valenzuela',
]);

function metresPerDeg(lat) {
  return [M_PER_DEG_LON * Math.cos((lat * Math.PI) / 180), M_PER_DEG_LAT];
}

function approxMetres(lat1, lon1, lat2, lon2) {
  const [mx, my] = metresPerDeg(lat1);
  return Math.hypot((lon2 - lon1) * mx, (lat2 - lat1) * my);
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

/**
 * Simplifies a drivable polyline while preserving every vertex that is shared
 * with another way (intersections / junctions) so graph connectivity is 100%
 * intact.
 */
function simplifyPreservingJunctions(pts, eps, vkey, useCount) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  let segStart = 0;
  for (let i = 1; i < pts.length; i++) {
    const isLast = i === pts.length - 1;
    const pinned = isLast || (useCount.get(vkey(pts[i][0], pts[i][1])) ?? 0) > 1;
    if (!pinned) continue;
    if (i - segStart >= 2) {
      const sub = simplify(pts.slice(segStart, i + 1), eps, pts[segStart][0]);
      for (let j = 1; j < sub.length; j++) out.push(sub[j]);
    } else {
      out.push(pts[i]);
    }
    segStart = i;
  }
  return out;
}

const r6 = (n) => Math.round(n * 1e5) / 1e5;
const vkey = (lat, lon) => `${Math.round(lat * 1e6)}:${Math.round(lon * 1e6)}`;

function inBox(lat, lon, box) {
  if (!box) return true;
  return lat >= box[0] && lat <= box[2] && lon >= box[1] && lon <= box[3];
}

async function main() {
  const raw = JSON.parse(await readFile(RAW, 'utf8'));
  const elements = raw.elements ?? [];
  const coreBox = raw.coreBox ?? null;

  // --- First pass: collect cities/towns for area tagging and count road vertex
  //     references so junctions are never simplified away.
  const cities = [];
  const drivableWays = [];
  const seenWayIds = new Set();
  const useCount = new Map();

  for (const el of elements) {
    if (el.type === 'node') {
      const tags = el.tags ?? {};
      if (tags.name && (tags.place === 'city' || tags.place === 'town' || tags.place === 'municipality')) {
        cities.push({ name: tags.name, lat: el.lat, lon: el.lon, rank: tags.place === 'city' ? 2 : 1 });
      }
      continue;
    }
    if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;
    if (seenWayIds.has(el.id)) continue;
    seenWayIds.add(el.id);

    const tags = el.tags ?? {};
    if (!tags.highway) continue;
    const cls = norm(tags.highway);
    if (!RENDERED.has(cls)) continue;

    const pts = el.geometry.map((p) => [p.lat, p.lon]);
    const mid = pts[pts.length >> 1];
    const inCore = inBox(mid[0], mid[1], coreBox);

    // Outside the Metro Manila core, drop residential/living_street/service ways
    // that may have bled across a tile border.
    if (!inCore && !OUTER_ROADS.has(cls)) continue;

    drivableWays.push({ el, tags, cls, pts, inCore });
    if (DRIVABLE.has(cls)) {
      for (const p of pts) {
        const k = vkey(p[0], p[1]);
        useCount.set(k, (useCount.get(k) ?? 0) + 1);
      }
    }
  }

  function nearestCity(lat, lon, fallback = 'Mega Manila') {
    let best = fallback;
    let bestD = Infinity;
    for (const c of cities) {
      if (Math.abs(c.lat - lat) > 0.25 || Math.abs(c.lon - lon) > 0.25) continue;
      const d = approxMetres(lat, lon, c.lat, c.lon);
      if (d < bestD) {
        bestD = d;
        best = c.name;
      }
    }
    return bestD <= 18000 ? best : fallback;
  }

  const roads = [];
  const areas = [];
  const labels = [];
  const nodes = [];
  const nodeKey = new Map();
  const rawEdges = [];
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
    const key = vkey(lat, lon);
    let id = nodeKey.get(key);
    if (id === undefined) {
      id = nodes.length / 2;
      nodes.push(r6(lon), r6(lat));
      nodeKey.set(key, id);
    }
    return id;
  };

  // --- Roads + routing graph edges ----------------------------------------
  for (const { tags, cls, pts, inCore } of drivableWays) {
    const name = tags.name || tags.ref || '';
    const isLocal = cls === 'residential' || cls === 'living_street' || cls === 'service';
    const mapEps = !inCore ? 8 : isLocal ? 6 : 4;
    const simpleMap = simplify(pts, mapEps, pts[0][0]);
    const flat = [];
    for (const p of simpleMap) flat.push(r6(p[1]), r6(p[0]));
    if (flat.length >= 4) roads.push({ n: name, c: cls, p: flat });

    if (DRIVABLE.has(cls)) {
      const graphEps = !inCore ? 10 : isLocal ? 7 : 5;
      const gpts = simplifyPreservingJunctions(pts, graphEps, vkey, useCount);
      const id = nameId(name);
      let prev = nodeId(gpts[0][0], gpts[0][1]);
      for (let i = 1; i < gpts.length; i++) {
        const cur = nodeId(gpts[i][0], gpts[i][1]);
        if (cur !== prev) rawEdges.push([prev, cur, id, CLASS_INDEX[cls]]);
        prev = cur;
      }
    }
  }

  // --- Areas & labels -----------------------------------------------------
  const seenAreaWays = new Set();
  const poiCells = new Map(); // dedupe identical POI names within ~400m

  for (const el of elements) {
    if (el.type === 'node') {
      const tags = el.tags ?? {};
      if (!tags.name) continue;
      const inCore = inBox(el.lat, el.lon, coreBox);
      if (tags.place) {
        const isNcr = NCR_CITIES.has(tags.name.toLowerCase());
        const area =
          tags['addr:city'] ||
          tags['addr:municipality'] ||
          (tags.place === 'city' || tags.place === 'town'
            ? (isNcr ? 'Metro Manila' : (tags['addr:province'] || tags['is_in:province'] || 'Greater Manila'))
            : nearestCity(el.lat, el.lon));
        labels.push({
          n: tags.name,
          k: 'place',
          r: PLACE_RANK[tags.place] ?? 1,
          a: area,
          lat: r6(el.lat),
          lon: r6(el.lon),
        });
      } else if (tags.amenity || tags.highway === 'bus_stop' || tags.shop === 'mall') {
        // Dedupe same-name POIs within ~400m grid buckets so chains do not bloat labels.json
        const pk = `${tags.name.toLowerCase()}|${Math.round(el.lat * 250)}:${Math.round(el.lon * 250)}`;
        if (poiCells.has(pk)) continue;
        poiCells.set(pk, 1);
        const area =
          tags['addr:city'] ||
          tags['addr:municipality'] ||
          nearestCity(el.lat, el.lon);
        labels.push({
          n: tags.name,
          k: 'poi',
          r: tags.shop === 'mall' ? 1 : 0,
          a: area,
          lat: r6(el.lat),
          lon: r6(el.lon),
        });
      }
      continue;
    }

    if (el.type !== 'way' || !el.geometry || el.geometry.length < 4) continue;
    if (seenAreaWays.has(el.id)) continue;
    seenAreaWays.add(el.id);

    const tags = el.tags ?? {};
    if (tags.highway) continue;
    const pts = el.geometry.map((p) => [p.lat, p.lon]);
    const closed =
      Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-9 &&
      Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-9;
    if (!closed) continue;

    let kind = null;
    if (tags.natural === 'water') kind = 'water';
    else if (tags.waterway) kind = 'water';
    else if (tags.leisure || tags.landuse) kind = 'green';
    if (!kind) continue;

    const ring = pts.slice(0, -1);
    if (ring.length < 3) continue;
    const inCore = inBox(ring[0][0], ring[0][1], coreBox);
    const simple = simplify(ring, inCore ? 10 : 18, ring[0][0]);
    if (simple.length < 3) continue;
    const flat = [];
    for (const p of simple) flat.push(r6(p[1]), r6(p[0]));
    flat.push(flat[0], flat[1]);
    areas.push({ c: kind, p: flat });
  }

  // --- Degree-2 graph compaction ------------------------------------------
  // Merge consecutive edges along the same road (same name & class) through
  // degree-2 nodes that lie within 6m of the straight line between neighbors.
  // This removes OSM way-split vertices without touching any intersection.
  const origN = nodes.length / 2;
  const adj = Array.from({ length: origN }, () => []);
  const edgePairSeen = new Set();
  for (const [a, b, name, cls] of rawEdges) {
    if (a === b) continue;
    const k = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (edgePairSeen.has(k)) continue;
    edgePairSeen.add(k);
    adj[a].push({ to: b, name, cls });
    adj[b].push({ to: a, name, cls });
  }

  const removed = new Uint8Array(origN);
  for (let u = 0; u < origN; u++) {
    if (adj[u].length !== 2) continue;
    const e0 = adj[u][0];
    const e1 = adj[u][1];
    if (e0.name !== e1.name || e0.cls !== e1.cls) continue;
    const a = e0.to;
    const b = e1.to;
    if (a === b || removed[a] || removed[b]) continue;
    // Skip if a and b are already directly connected.
    if (adj[a].some((e) => e.to === b)) continue;
    // Check perpendicular deviation of u from segment a-b.
    const latA = nodes[a * 2 + 1], lonA = nodes[a * 2];
    const latB = nodes[b * 2 + 1], lonB = nodes[b * 2];
    const latU = nodes[u * 2 + 1], lonU = nodes[u * 2];
    const [mx, my] = metresPerDeg(latU);
    const ax = lonA * mx, ay = latA * my;
    const bx = lonB * mx, by = latB * my;
    const ux = lonU * mx, uy = latU * my;
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-9;
    if (len > 250) continue;
    const perp = Math.abs(dy * (ux - ax) - dx * (uy - ay)) / len;
    if (perp > 6) continue;
    // Contract u: rewire a <-> b directly.
    removed[u] = 1;
    const ia = adj[a].findIndex((e) => e.to === u);
    if (ia >= 0) adj[a][ia] = { to: b, name: e0.name, cls: e0.cls };
    const ib = adj[b].findIndex((e) => e.to === u);
    if (ib >= 0) adj[b][ib] = { to: a, name: e0.name, cls: e0.cls };
    adj[u].length = 0;
  }

  // Remap surviving nodes to dense indices 0..n-1.
  const remap = new Int32Array(origN).fill(-1);
  const compactNodes = [];
  for (let i = 0; i < origN; i++) {
    if (removed[i] || adj[i].length === 0) continue;
    remap[i] = compactNodes.length / 2;
    compactNodes.push(nodes[i * 2], nodes[i * 2 + 1]);
  }
  const n = compactNodes.length / 2;

  // --- CSR -----------------------------------------------------------------
  let totalDirected = 0;
  for (let i = 0; i < origN; i++) {
    if (remap[i] >= 0) totalDirected += adj[i].length;
  }
  const degree = new Int32Array(n + 1);
  const to = new Int32Array(totalDirected);
  const ename = new Int32Array(totalDirected);
  const ecls = new Uint8Array(totalDirected);

  let cursor = 0;
  for (let i = 0; i < origN; i++) {
    const u = remap[i];
    if (u < 0) continue;
    degree[u] = cursor;
    for (const e of adj[i]) {
      const v = remap[e.to];
      if (v < 0) continue;
      to[cursor] = v;
      ename[cursor] = e.name;
      ecls[cursor] = e.cls;
      cursor++;
    }
  }
  degree[n] = cursor;

  // --- prop places --------------------------------------------------------
  // These override OSM so search returns exactly the names the script prints.
  let props = [];
  try {
    props = JSON.parse(await readFile('src/data/prop-places.json', 'utf8'));
  } catch {
    props = [];
  }

  await mkdir(OUT, { recursive: true });

  // Each file is written double-encoded: a JSON string that holds the JSON
  // payload. Metro then emits a single string literal instead of a multi-
  // megabyte object literal, which Hermes would have to compile as an AST.
  // The map payload goes to the WebView untouched and is parsed there.
  const map = { roads, areas };
  const graph = {
    nodes: compactNodes,
    start: Array.from(degree),
    to: Array.from(to.subarray(0, cursor)),
    ename: Array.from(ename.subarray(0, cursor)),
    ecls: Array.from(ecls.subarray(0, cursor)),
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
  const labelsSize = await write('labels.json', named);
  await write('places.json', { props });

  const mb = (bytes) => (bytes / 1e6).toFixed(2) + ' MB';
  console.log(`roads    ${roads.length} (${roads.reduce((s, r) => s + r.p.length / 2, 0)} pts)`);
  console.log(`areas    ${areas.length}`);
  console.log(`labels   ${named.length}`);
  console.log(`nodes    ${n} (compacted from ${origN}), edges ${cursor}`);
  console.log(`map.json ${mb(mapSize)}  graph.json ${mb(graphSize)}  labels.json ${mb(labelsSize)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
