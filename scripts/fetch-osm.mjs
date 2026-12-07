// One-off: bake the Greater Manila / Mega Manila OSM extract into assets/region/osm.json.
// Run with: node scripts/fetch-osm.mjs
//
// Tiered detail:
//   - CORE_BOX (Metro Manila / NCR): full street-level detail (including
//     residential roads, parks, water, places and POIs).
//   - BOX (Greater Manila Area: NCR + bordering Bulacan, Rizal, Cavite, Laguna):
//     arterial/connector roads (motorway..unclassified), major water/green areas,
//     places, and key landmarks/transit POIs.
//
// Public Overpass is rate-limited, so we tile each pass, cache completed tiles
// in assets/region/tiles/ (resume-safe), retry with backoff and rotate mirrors.
import { writeFile, mkdir, readFile } from 'node:fs/promises';

const OUT = 'assets/region/osm.json';
const CACHE_DIR = 'assets/region/tiles';

// Greater Manila Area (~82 x 54 km): Malolos/SJDM (N) -> Calamba/Silang (S),
// Cavite coast/Malolos (W) -> Antipolo/Binangonan/Rodriguez (E).
const BOX = [14.18, 120.78, 14.92, 121.28]; // S,W,N,E

// Metro Manila (NCR) core: full street-level detail including residential roads.
const CORE_BOX = [14.38, 120.93, 14.78, 121.13]; // S,W,N,E

const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const CORE_ROADS =
  '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$';

const OUTER_ROADS =
  '^(motorway|trunk|primary|secondary|tertiary|unclassified|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$';

const coreQuery = (b) => `[out:json][timeout:180];
(
  way["highway"~"${CORE_ROADS}"](${b});
  way["natural"="water"](${b});
  way["waterway"~"^(river|canal|stream)$"](${b});
  way["leisure"~"^(park|garden|pitch|playground|sports_centre)$"](${b});
  way["landuse"~"^(grass|forest|recreation_ground|cemetery|school|university)$"](${b});
  relation["natural"="water"](${b});
  node["place"](${b});
  node["amenity"~"^(cafe|restaurant|fast_food|fuel|bank|pharmacy|hospital|school|university|marketplace|bar|hotel|bus_station)$"](${b});
  node["highway"="bus_stop"](${b});
);
out tags geom;`;

const outerQuery = (b) => `[out:json][timeout:180];
(
  way["highway"~"${OUTER_ROADS}"](${b});
  way["natural"="water"](${b});
  way["waterway"~"^(river|canal)$"](${b});
  way["leisure"~"^(park|sports_centre)$"](${b});
  way["landuse"~"^(forest|recreation_ground|cemetery|university)$"](${b});
  node["place"](${b});
  node["amenity"~"^(hospital|university|marketplace|bus_station|fuel)$"](${b});
  node["shop"="mall"](${b});
);
out tags geom;`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeTiles(box, rows, cols, prefix, queryFn) {
  const [S, W, N, E] = box;
  const dLat = (N - S) / rows;
  const dLon = (E - W) / cols;
  const tiles = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const q = [S + r * dLat, W + c * dLon, S + (r + 1) * dLat, W + (c + 1) * dLon];
      const boxStr = q.map((n) => n.toFixed(4)).join(',');
      tiles.push({
        label: `${prefix}_r${r}c${c}`,
        boxStr,
        query: queryFn(boxStr),
      });
    }
  }
  return tiles;
}

async function fetchTile(tile) {
  const cachePath = `${CACHE_DIR}/${tile.label}_${tile.boxStr.replace(/,/g, '_')}.json`;
  try {
    const cached = JSON.parse(await readFile(cachePath, 'utf8'));
    if (Array.isArray(cached)) {
      process.stdout.write(`  ${tile.label} cached ${cached.length} elements\n`);
      return cached;
    }
  } catch {
    // not cached yet
  }

  let attempt = 0;
  for (;;) {
    const mirror = MIRRORS[attempt % MIRRORS.length];
    const wait = Math.min(60000, 3000 * 2 ** Math.min(attempt, 5));
    try {
      process.stdout.write(`  ${tile.label} try ${attempt + 1} ${new URL(mirror).host}\n`);
      const res = await fetch(mirror, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'RideKoProp/1.0 (film prop build; one-off extract)',
        },
        body: new URLSearchParams({ data: tile.query }),
        signal: AbortSignal.timeout(200000),
      });
      const text = await res.text();
      if (!res.ok || text.trimStart().startsWith('#') || text.trimStart().startsWith('<')) {
        throw new Error(`${res.status} ${text.slice(0, 120).replace(/\s+/g, ' ')}`);
      }
      const json = JSON.parse(text);
      if (!Array.isArray(json.elements)) throw new Error('no elements');
      process.stdout.write(`  ${tile.label} ok ${json.elements.length} elements\n`);
      await mkdir(CACHE_DIR, { recursive: true });
      await writeFile(cachePath, JSON.stringify(json.elements));
      return json.elements;
    } catch (e) {
      attempt++;
      if (attempt >= 16) throw new Error(`${tile.label} gave up: ${e.message}`);
      process.stdout.write(`  ${tile.label} ${e.message} — retry in ${wait}ms\n`);
      await sleep(wait);
    }
  }
}

// 4x2 = 8 tiles for Metro Manila core (each ~0.10 x 0.10 deg, ~11x11 km)
// 3x2 = 6 tiles for Greater Manila outer arterials + places
const tiles = [
  ...makeTiles(CORE_BOX, 4, 2, 'core', coreQuery),
  ...makeTiles(BOX, 3, 2, 'outer', outerQuery),
];

const seen = new Set();
const elements = [];
for (const tile of tiles) {
  const part = await fetchTile(tile);
  for (const el of part) {
    const key = `${el.type}/${el.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      elements.push(el);
    }
  }
  await sleep(1500);
}

await mkdir('assets/region', { recursive: true });
const payload = {
  // ODbL requires attribution and share-alike on derived databases.
  source: '© OpenStreetMap contributors',
  licence: 'ODbL-1.0',
  box: BOX,
  coreBox: CORE_BOX,
  fetched: new Date().toISOString(),
  elements,
};
const json = JSON.stringify(payload);
await writeFile(OUT, json);
process.stdout.write(`wrote ${OUT} ${(json.length / 1e6).toFixed(2)} MB, ${elements.length} elements\n`);
