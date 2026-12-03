// Temp harness: renders the map page in headless Chrome so the canvas output
// can be eyeballed without a phone. Not part of the app.
import { readFile, writeFile } from 'node:fs/promises';

const ts = await readFile('src/map/html.ts', 'utf8');
const start = ts.indexOf('String.raw`') + 'String.raw`'.length;
const end = ts.lastIndexOf('`;');
let html = ts.slice(start, end);

const map = JSON.parse(await readFile('src/data/generated/map.json', 'utf8'));
const labels = JSON.parse(await readFile('src/data/generated/labels.json', 'utf8'));

const scenario = process.argv[2] ?? 'night';

const nav =
  scenario === 'nav' ? JSON.parse(await readFile('/tmp/rk-route.json', 'utf8')) : null;
const boot = `
<script>
window.addEventListener('load', function () {
  var map = ${map};
  var labels = ${labels};
  if ('${scenario}' === 'chunk') {
    function send(kind, value) {
      var text = JSON.stringify(value);
      for (var i = 0; i < text.length; i += 200000) {
        window.dispatchEvent(new MessageEvent('message', { data: 'RK|' + kind + '|' + text.slice(i, i + 200000) }));
      }
      window.dispatchEvent(new MessageEvent('message', { data: 'RK|' + kind + '|' }));
    }
    send('data', map);
    send('labels', labels);
  } else {
    window.__rk({ t: 'data', roads: map.roads, areas: map.areas });
    window.__rk({ t: 'labels', labels: labels });
  }
  window.__rk({ t: 'style', night: ${scenario !== 'day'} });
  if (${!!nav}) {
    window.__rk({ t: 'route', line: ${JSON.stringify(nav?.line ?? [])}, progress: ${nav?.progress ?? 1} });
    window.__rk({ t: 'pins', pins: ${JSON.stringify(nav ? [nav.pickup, nav.dropoff] : [])} });
    window.__rk({ t: 'car', lat: ${nav?.car.lat ?? 0}, lon: ${nav?.car.lon ?? 0}, bearing: ${nav?.car.bearing ?? 0} });
    window.__rk({ t: 'cam', snap: true, lat: ${nav?.car.lat ?? 0}, lon: ${nav?.car.lon ?? 0}, zoom: 16.3, bearing: ${nav?.car.bearing ?? 0}, pitch: 44 });
  } else {
    window.__rk({ t: 'cam', snap: true, lat: ${scenario === 'day' ? 14.6773 : 14.6591}, lon: ${scenario === 'day' ? 121.0781 : 121.0704}, zoom: ${scenario === 'day' ? 14.2 : 15.2}, bearing: ${scenario === 'day' ? 0 : 28}, pitch: ${scenario === 'day' ? 0 : 44} });
    window.__rk({ t: 'pins', pins: [{ lat: 14.6396, lon: 121.0736, kind: 'pickup' }, { lat: 14.6524, lon: 121.0568, kind: 'dropoff' }] });
    window.__rk({ t: 'car', lat: 14.659, lon: 121.0706, bearing: 232 });
  }
});
</script>
`;

html = html.replace('</body>', boot + '</body>');

await writeFile(`/tmp/rideko-map-${scenario}.html`, html);
console.log(`/tmp/rideko-map-${scenario}.html ${(html.length / 1e6).toFixed(1)} MB`);
