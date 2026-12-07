# RideKo

Expo SDK 58 + TypeScript app built as a **film prop**: it must look real on
camera while running with no internet. No backend, accounts, payments or
analytics. The only runtime network is a plain `ws://` relay on the shoot's LAN
between a rider and driver phone. Treat offline operation as a product
requirement, not a TODO.

`README.md` is the source for prop behaviour, crew panel, scripted defaults and
the shoot checklist — read it before changing flows.

## Expo is newer than your training data

Expo ships breaking changes every SDK release. Before writing code against an
Expo, EAS or React Native API:

1. Check the installed major version in `package.json` (currently `expo@58`).
2. Fetch the matching docs: `https://docs.expo.dev/versions/v58.0.0/`
3. For anything else start at `https://docs.expo.dev/llms.txt` and follow links;
   never answer from memory.

## Commands

Node + **npm** (there is `package-lock.json`, no bun lockfile). Install new
packages with `npx expo install <pkg>` so versions match the SDK.

```bash
npm install
npm start                 # Metro; then open in Expo Go / a dev build
npm run ios               # also: android, web
npm run lint              # expo lint
npm run typecheck         # tsc --noEmit (strict)
npm run server            # LAN relay on :8787 for two-phone takes
npm run region:fetch      # Overpass extract -> assets/region/osm.json (slow)
npm run region:build      # -> src/data/generated/*.json
node scripts/check-region.mjs
node scripts/preview-map.mjs night   # writes /tmp/rideko-map-night.html
```

There is **no test suite**. `npm run lint` and `npm run typecheck` are the
verification gate (both currently pass); run both before declaring work done.
After touching region data, run `node scripts/check-region.mjs` and eyeball the
map with `preview-map.mjs` — it asserts the screenplay landmarks still route.

Builds/submits go through EAS (`npx eas-cli build --profile preview --platform ios|android`,
profiles in `eas.json`). No local Xcode/Android Studio needed.

## Non-obvious constraints

- Do not add runtime `fetch`, telemetry, remote assets or a maps/tiles SDK. Map
  geometry, search, routing and voice are bundled and on-device.
- Root layout intentionally calls `useKeepAwake()` and
  `setAudioModeAsync({ playsInSilentMode: true })`; do not drop them in a
  refactor (phone stays lit, cues survive the ringer switch).
- `ios/` and `android/` are Continuous Native Generation output and gitignored.
  Configure `app.json` / config plugins; never create or edit native dirs.
- This checkout is on an external volume that writes macOS AppleDouble `._*`
  files. The `config.resolver.blockList` in `metro.config.js` and the `**/._*`
  eslint ignore are load-bearing — Expo Router would try to parse those binary
  sidecars as routes.
- Persisted session uses zustand persist key `rideko.session.v1` in
  `src/store/useApp.ts`; only the `partialize`d fields survive reloads. Bump the
  key if that shape changes.

## Map

- The map is one `<canvas>` inside a WebView. The page source is the
  `String.raw` template in `src/map/html.ts`; native `MapBridge.tsx` injects
  `window.__rk(<json>)` while `MapBridge.web.tsx` posts the same commands into
  an iframe. Editing map behaviour means touching the HTML string and both
  bridge files.
- `scripts/preview-map.mjs` slices the HTML out of `src/map/html.ts` between the
  opening `String.raw` backtick and the final backtick-semicolon. Keep that
  delimiter shape or the preview harness breaks.
- Region bounds `14.18,120.78 → 14.92,121.28` (Greater Manila Area, with Metro
  Manila full-detail core `14.38,120.93 → 14.78,121.13`) are duplicated in
  `src/map/html.ts`, `src/lib/useDevicePlace.ts` and `scripts/fetch-osm.mjs`;
  default pickup/dropoff/driver places live in `src/store/useApp.ts`. Moving the
  shoot means updating all of them.

## Generated region data

- `src/data/generated/*.json` are committed, but each file is a JSON **string
  containing JSON** (double-encoded) so Hermes compiles a string literal instead
  of a multi-megabyte object literal. They are consumed with `require()` and
  parsed in `src/data/region.ts` / `src/nav/graph.ts`. Do not pretty-print,
  re-encode or convert them to normal JSON imports.
- Only regenerate via `npm run region:fetch` then `npm run region:build`.
  `assets/region/` (~22 MB) is gitignored and the Overpass fetch is deliberately
  slow/rate-limited. Never hand-edit generated files; eslint ignores them.

## Layout

- `src/app/` is Expo Router routes only (`index`, `driver`, `rider`, `crew`);
  every additional file there becomes a screen. Keep other code outside.
- `src/map/` WebView canvas + markers, `src/nav/` offline A\* / graph / geo,
  `src/sim/` ride animation, `src/net/lan.ts` relay client, `src/store/`
  persisted state, `src/theme/` palette tokens, `scripts/` dependency-free Node
  ESM.
- Two-phone flow: `npm run server` on the laptop; the app derives the laptop IP
  from Metro's `hostUri` and Crew → LAN LINK overrides it. iOS needs Local
  Network permission. The relay has no auth and holds one booking in memory —
  never expose it beyond the shoot LAN.
