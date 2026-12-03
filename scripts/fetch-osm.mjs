// One-off: bake the shooting-area OSM extract into assets/region/osm.json.
// Run with: node scripts/fetch-osm.mjs
// Public Overpass is rate-limited, so we split the box into quadrants,
// retry with backoff and rotate mirrors.
import { writeFile, mkdir, readFile } from 'node:fs/promises';

const OUT = 'assets/region/osm.json';
// Novaliches (N) -> Commonwealth -> Katipunan (S), plus slack for routing.
const BOX = [14.58, 120.98, 14.78, 121.11]; // S,W,N,E
const MIRRORS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const ROADS =
  '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$';

const query = (b) => `[out:json][timeout:180];
(
  way["highway"~"${ROADS}"](${b});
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchQuad(box, label) {
  let attempt = 0;
  for (;;) {
    const mirror = MIRRORS[attempt % MIRRORS.length];
    const wait = Math.min(60000, 3000 * 2 ** attempt);
    try {
      process.stdout.write(`  ${label} try ${attempt + 1} ${new URL(mirror).host}\n`);
      const res = await fetch(mirror, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'RideKoProp/1.0 (film prop build; one-off extract)',
        },
        body: new URLSearchParams({ data: query(box) }),
        signal: AbortSignal.timeout(200000),
      });
      const text = await res.text();
      if (!res.ok || text.trimStart().startsWith('#')) {
        throw new Error(`${res.status} ${text.slice(0, 120).replace(/\s+/g, ' ')}`);
      }
      const json = JSON.parse(text);
      if (!Array.isArray(json.elements)) throw new Error('no elements');
      process.stdout.write(`  ${label} ok ${json.elements.length} elements\n`);
      return json.elements;
    } catch (e) {
      attempt++;
      if (attempt >= 12) throw new Error(`${label} gave up: ${e.message}`);
      process.stdout.write(`  ${label} ${e.message} — retry in ${wait}ms\n`);
      await sleep(wait);
    }
  }
}

// Four overlapping quads: Overpass costs less per request and a failure
// only costs a quarter of the work.
const [S, W, N, E] = BOX;
const latM = (S + N) / 2;
const lonM = (W + E) / 2;
const quads = [
  [S, W, latM, lonM],
  [S, lonM, latM, E],
  [latM, W, N, lonM],
  [latM, lonM, N, E],
];

const seen = new Set();
const elements = [];
for (const [i, q] of quads.entries()) {
  const box = q.map((n) => n.toFixed(4)).join(',');
  const part = await fetchQuad(box, `q${i + 1}`);
  for (const el of part) {
    const key = `${el.type}/${el.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      elements.push(el);
    }
  }
  await sleep(2000);
}

await mkdir('assets/region', { recursive: true });
const payload = {
  // ODbL requires attribution and share-alike on derived databases.
  source: '© OpenStreetMap contributors',
  licence: 'ODbL-1.0',
  box: BOX,
  fetched: new Date().toISOString(),
  elements,
};
const json = JSON.stringify(payload);
await writeFile(OUT, json);
process.stdout.write(`wrote ${OUT} ${(json.length / 1e6).toFixed(2)} MB, ${elements.length} elements\n`);
