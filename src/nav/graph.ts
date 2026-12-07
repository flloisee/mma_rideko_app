import type { Place, RouteInfo, RouteStep } from '../lib/types';
import { bearing, bearingDelta, haversine } from './geo';

/** Road classes are indices into this list in the baked graph. */
const CLASS = [
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
] as const;

/** Metres per second. Deliberately Metro-Manila realistic, not free-flow. */
const SPEED = [15, 13, 11, 9, 8, 6, 5.5, 4, 3.5];

interface Graph {
  lon: Float64Array;
  lat: Float64Array;
  start: Int32Array;
  efrom: Int32Array;
  to: Int32Array;
  dist: Float32Array;
  ename: Int32Array;
  ecls: Uint8Array;
  names: string[];
}

let cached: Graph | null = null;
let index: { cells: Map<number, number[]>; size: number } | null = null;

function loadGraph(): Graph {
  if (cached) return cached;
  const text = require('../data/generated/graph.json') as unknown as string;
  const raw = JSON.parse(text);

  const pts: number[] = raw.nodes;
  const n = pts.length / 2;
  const lon = new Float64Array(n);
  const lat = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    lon[i] = pts[i * 2];
    lat[i] = pts[i * 2 + 1];
  }

  const to = Int32Array.from(raw.to);
  // Edge length is derivable from the two endpoints, so it is not baked.
  const dist = new Float32Array(to.length);
  const efrom = new Int32Array(to.length);
  const start = Int32Array.from(raw.start);
  for (let a = 0; a < n; a++) {
    for (let e = start[a]; e < start[a + 1]; e++) {
      efrom[e] = a;
      dist[e] = haversine(lat[a], lon[a], lat[to[e]], lon[to[e]]);
    }
  }

  cached = {
    lon,
    lat,
    start,
    to,
    dist,
    efrom,
    ename: Int32Array.from(raw.ename),
    ecls: Uint8Array.from(raw.ecls),
    names: raw.names as string[],
  };
  return cached;
}

const CELL = 0.0025; // ~275 m

function cellKey(ix: number, iy: number) {
  return ix * 100000 + iy;
}

function nodeIndex(g: Graph) {
  if (index) return index;
  const cells = new Map<number, number[]>();
  for (let i = 0; i < g.lat.length; i++) {
    const key = cellKey(Math.floor(g.lon[i] / CELL), Math.floor(g.lat[i] / CELL));
    const bucket = cells.get(key);
    if (bucket) bucket.push(i);
    else cells.set(key, [i]);
  }
  index = { cells, size: CELL };
  return index;
}

/**
 * Nearest routable node, searched ring by ring so a mid-block pin or an outer
 * province fix (where only arterials/unclassified roads are baked) still snaps.
 */
export function nearestNode(lat: number, lon: number): number {
  const g = loadGraph();
  const idx = nodeIndex(g);
  const cx = Math.floor(lon / idx.size);
  const cy = Math.floor(lat / idx.size);
  let best = -1;
  let bestD = Infinity;
  let foundAt = -1;
  for (let r = 0; r <= 18; r++) {
    for (let ix = cx - r; ix <= cx + r; ix++) {
      for (let iy = cy - r; iy <= cy + r; iy++) {
        if (r > 0 && Math.abs(ix - cx) !== r && Math.abs(iy - cy) !== r) continue;
        const bucket = idx.cells.get(cellKey(ix, iy));
        if (!bucket) continue;
        for (const node of bucket) {
          const d = haversine(lat, lon, g.lat[node], g.lon[node]);
          if (d < bestD) {
            bestD = d;
            best = node;
          }
        }
      }
    }
    if (best >= 0) {
      if (foundAt < 0) foundAt = r;
      else break;
    }
  }
  return best;
}

class Heap {
  private nodes: number[] = [];
  private scores: number[] = [];

  get size() {
    return this.nodes.length;
  }

  push(node: number, score: number) {
    this.nodes.push(node);
    this.scores.push(score);
    let i = this.nodes.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= this.scores[i]) break;
      this.swap(p, i);
      i = p;
    }
  }

  pop(): number {
    const top = this.nodes[0];
    const lastNode = this.nodes.pop() as number;
    const lastScore = this.scores.pop() as number;
    if (this.nodes.length) {
      this.nodes[0] = lastNode;
      this.scores[0] = lastScore;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.nodes.length && this.scores[l] < this.scores[m]) m = l;
        if (r < this.nodes.length && this.scores[r] < this.scores[m]) m = r;
        if (m === i) break;
        this.swap(m, i);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number) {
    const n = this.nodes[a];
    this.nodes[a] = this.nodes[b];
    this.nodes[b] = n;
    const s = this.scores[a];
    this.scores[a] = this.scores[b];
    this.scores[b] = s;
  }
}

/** A* over the baked graph. Returns node indices, or null if disconnected. */
function search(from: number, to: number): number[] | null {
  const g = loadGraph();
  const N = g.lat.length;
  const gScore = new Float64Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const heap = new Heap();

  gScore[from] = 0;
  heap.push(from, 0);

  while (heap.size) {
    const cur = heap.pop();
    if (cur === to) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    for (let e = g.start[cur]; e < g.start[cur + 1]; e++) {
      const next = g.to[e];
      if (closed[next]) continue;
      const tentative = gScore[cur] + g.dist[e] / SPEED[g.ecls[e]];
      if (tentative >= gScore[next]) continue;
      gScore[next] = tentative;
      came[next] = e;
      heap.push(next, tentative + haversine(g.lat[next], g.lon[next], g.lat[to], g.lon[to]) / 15);
    }
  }

  if (came[to] === -1 && to !== from) return null;
  const path: number[] = [];
  let node = to;
  while (node !== -1) {
    path.push(node);
    if (node === from) break;
    const e = came[node];
    if (e < 0) return null;
    node = g.efrom[e];
  }
  return path.reverse();
}

function instruction(delta: number, road: string) {
  const abs = Math.abs(delta);
  const side = delta > 0 ? 'right' : 'left';
  if (abs > 150) return road ? `Make a U-turn onto ${road}` : 'Make a U-turn';
  if (abs > 100) return road ? `Sharp ${side} onto ${road}` : `Sharp ${side}`;
  if (abs > 60) return road ? `Turn ${side} onto ${road}` : `Turn ${side}`;
  return road ? `Bear ${side} onto ${road}` : `Bear ${side}`;
}

export function planRoute(from: Place, to: Place): RouteInfo {
  const g = loadGraph();
  const a = nearestNode(from.lat, from.lon);
  const b = nearestNode(to.lat, to.lon);
  if (a < 0 || b < 0) return directRoute(from, to);

  const path = a === b ? [a] : search(a, b);
  if (!path) return directRoute(from, to);

  const coords: [number, number][] = [[from.lon, from.lat]];
  const roads: string[] = [];
  let metres = 0;
  let seconds = 0;

  for (let i = 0; i < path.length; i++) {
    coords.push([g.lon[path[i]], g.lat[path[i]]]);
    roads.push('');
    if (i === 0) continue;
    const prev = path[i - 1];
    for (let e = g.start[prev]; e < g.start[prev + 1]; e++) {
      if (g.to[e] !== path[i]) continue;
      metres += g.dist[e];
      seconds += g.dist[e] / SPEED[g.ecls[e]];
      roads[i] = g.names[g.ename[e]] ?? '';
      break;
    }
  }
  coords.push([to.lon, to.lat]);

  // `at` is cumulative distance from the start, which is what the nav banner
  // counts down against.
  const steps: RouteStep[] = [];
  let along = 0;
  for (let i = 1; i < path.length; i++) {
    along += haversine(g.lat[path[i - 1]], g.lon[path[i - 1]], g.lat[path[i]], g.lon[path[i]]);
    if (i >= path.length - 1) break;
    const inB = bearing(g.lat[path[i - 1]], g.lon[path[i - 1]], g.lat[path[i]], g.lon[path[i]]);
    const outB = bearing(g.lat[path[i]], g.lon[path[i]], g.lat[path[i + 1]], g.lon[path[i + 1]]);
    const delta = bearingDelta(inB, outB);
    if (Math.abs(delta) < 30) continue;
    const road = roads[i + 1] || roads[i] || '';
    steps.push({
      at: along,
      instruction: instruction(delta, road),
      road,
      direction: delta > 0 ? 'right' : 'left',
    });
  }
  if (!steps.length) {
    steps.push({ at: 0, instruction: `Head to ${to.name}`, road: '', direction: 'straight' });
  }
  steps.push({ at: metres, instruction: `Arrive at ${to.name}`, road: '', direction: 'arrive' });

  return {
    coords,
    km: metres / 1000,
    minutes: Math.max(1, Math.round(seconds / 60)),
    steps,
  };
}

/** Straight-line fallback so a bad graph never blanks the screen. */
function directRoute(from: Place, to: Place): RouteInfo {
  const metres = haversine(from.lat, from.lon, to.lat, to.lon);
  return {
    coords: [
      [from.lon, from.lat],
      [to.lon, to.lat],
    ],
    km: metres / 1000,
    minutes: Math.max(1, Math.round(metres / 6.5 / 60)),
    steps: [{ at: 0, instruction: `Head to ${to.name}`, road: '', direction: 'straight' }],
  };
}

/** Flattens a route into the array shape the map bridge expects. */
export function routeLine(route: RouteInfo | null): number[] | null {
  if (!route) return null;
  const out: number[] = [];
  for (const [lon, lat] of route.coords) out.push(lon, lat);
  return out;
}

export const ROAD_CLASSES = CLASS;
