# RideKo Codebase Map & User Flows

Offline-first motorcycle ride-hailing **film prop** built with Expo SDK 58, React Native, `expo-router`, Zustand, and a hand-rolled HTML5 `<canvas>` map.

## 1. User Flow Diagrams

### App Entry, Navigation & Crew Override

```mermaid
flowchart TD
  Launch["App Launch (_layout.tsx): keep-awake, silent-mode audio, LAN link"] --> Hydrate{"Store hydrated?"}
  Hydrate -->|Yes| Index["/ Role Picker (index.tsx)"]
  Index -->|Driver| Driver["/driver (DriverScreen)"]
  Index -->|Passenger| Rider["/rider (RiderScreen)"]

  Index -.->|"Hold Wordmark 800ms"| Crew["/crew (CrewScreen)"]
  Driver -.->|"Hold Wordmark 800ms"| Crew
  Rider -.->|"Hold Wordmark 800ms"| Crew

  Crew -->|"Switch role"| IndexSwitch{"Selected role"}
  IndexSwitch -->|Driver| Driver
  IndexSwitch -->|Rider| Rider
  Crew -->|"Jump to state"| Driver
  Crew -->|"Close (X)"| Back["Previous screen"]
```

### Driver & Rider Flows

```mermaid
flowchart TD
  subgraph DriverFlow["Driver (/driver) - DriverPhase"]
    D_off["offline"] -->|"Go online"| D_wait["waiting: Naghahanap ng booking..."]
    D_wait -->|"LAN book / Crew jump"| D_req["request: pickup, fare, passenger"]
    D_req -->|"Decline (lan.decline)"| D_wait
    D_req -->|"240s timeout (if not frozen & LAN off)"| D_exp["expired: desaturated screen"]
    D_exp -->|"Go back online"| D_wait
    D_req -->|"Accept (lan.accept)"| D_to["toPickup: A* nav + TTS"]
    D_to -->|"I'm here / sim done"| D_at["atPickup: Wait + PIN"]
    D_at -->|"Start trip (lan.ride inTrip)"| D_trip["inTrip: A* nav + TTS"]
    D_trip -->|"Complete trip / sim done"| D_comp["complete: tripFare + star display"]
    D_comp -->|"Done (lan.end)"| D_wait
  end

  subgraph RiderFlow["Passenger (/rider) - RiderPhase"]
    R_home["home: current drop-off + pickup"] -->|"Where to?"| R_search["search: place search"]
    R_search -->|"Pick on map"| R_pick["MapPicker modal (placeAt)"]
    R_pick -->|"Use this spot"| R_opt["options: Bike vs Car (1.35x)"]
    R_search -->|"Select result"| R_opt
    R_search -->|Back| R_home
    R_opt -->|Back| R_home
    R_opt -->|"Confirm (lan.book)"| R_match["matching: Searching"]
    R_match -->|"Cancel (lan.cancel)"| R_home
    R_match -->|"LAN accept OR 2.6s solo timer"| R_arr["arriving: driver card + PIN"]
    R_arr -->|"I'm in the vehicle / LAN inTrip"| R_trip["inTrip: A* nav + TTS"]
    R_trip -->|"End trip / sim done / LAN complete"| R_rec["receipt: tripFare + Cash"]
    R_rec -->|"Rate your driver"| R_rate["rate: 1-5 stars"]
    R_rate -->|Submit| R_home
  end
```

### Two-Phone LAN Relay (`scripts/rideko-server.mjs`)

```mermaid
sequenceDiagram
  participant Rider as "Rider Phone (src/net/lan.ts)"
  participant Server as "Host Laptop (:8787)"
  participant Driver as "Driver Phone (src/net/lan.ts)"

  Rider->>Server: "hello (role: rider)"
  Driver->>Server: "hello (role: driver)"
  Rider->>Server: "book (booking)"
  Server-->>Driver: "state (status: pending, booking)"
  alt Driver declines or Rider cancels
    Driver->>Server: "decline (or Rider: cancel)"
    Server-->>Rider: "state (status: idle, booking: null)"
    Server-->>Driver: "state (status: idle, booking: null)"
  else Driver accepts
    Driver->>Server: "accept (driver, from)"
    Server-->>Rider: "state (status: accepted, ride: toPickup, driver, from)"
    Driver->>Server: "ride (atPickup -> inTrip -> complete)"
    Server-->>Rider: "state (ride phase sync, monotonic)"
    Driver->>Server: "end"
    Server-->>Rider: "state (status: idle)"
    Server-->>Driver: "state (status: idle)"
  end
```

---

## 2. Codebase Map

### Architecture Overview

```mermaid
flowchart LR
  App["src/app/ (Routes)"] --> Store["src/store/useApp.ts (Zustand + AsyncStorage)"]
  App --> UI["src/components/ (UI + MapPicker)"]
  App --> Sim["src/sim/useNavSim.ts (useRoute + sim loop)"]
  App --> Net["src/net/lan.ts (WebSocket client)"]
  Sim --> Nav["src/nav/ (A* graph + geo)"]
  Nav --> Data["src/data/ (region.ts + generated/*.json)"]
  UI --> Map["src/map/ (MapSurface + Bridge + Canvas HTML)"]
  Map --> Data
  Net <-->|"ws://host:8787"| Relay["scripts/rideko-server.mjs"]
```

### Directory & File Inventory

| Area | Path | Responsibility |
|---|---|---|
| **Routes** | [src/app/_layout.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/app/_layout.tsx) | Root `Stack`, `useKeepAwake`, silent-mode audio setup, global `useLanLink()` |
| | [src/app/index.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/app/index.tsx) | Role picker (`Driver` -> `/driver`, `Passenger` -> `/rider`) after hydration |
| | [src/app/driver.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/app/driver.tsx) | 8-phase driver prop screen, nav simulation, audio/TTS cues, 240s request expiry |
| | [src/app/rider.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/app/rider.tsx) | 8-phase rider prop screen, offline search, `MapPicker`, ride options, 2.6s solo match |
| | [src/app/crew.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/app/crew.tsx) | Hidden operator panel: role, night/day, route/fare/PIN, GPS spoof, LAN IP, state jump, freeze/speed, clipboard continuity |
| **Components** | [src/components/ui.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/components/ui.tsx) | Base primitives (`Screen`, `Sheet`, `Button`, `PressableScale`, `Pill`, `Label`, `Divider`) |
| | [src/components/ride.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/components/ride.tsx) | Domain widgets (`Wordmark` long-press trigger, `TurnBanner`, `PinRow`, `Avatar`, `Rating`, `Attribution`) |
| | [src/components/MapPicker.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/components/MapPicker.tsx) | Modal drag-map pin picker resolving coordinates via `placeAt()` |
| **Map** | [src/map/MapSurface.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/map/MapSurface.tsx) | React bridge controller: chunks region JSON (`200 KB` frames), tracks `freeCam`/recenter, dispatches camera/route/pin/car commands |
| | [src/map/MapBridge.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/map/MapBridge.tsx) | Native `react-native-webview` host injecting `window.__rk(...)` |
| | [src/map/MapBridge.web.tsx](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/map/MapBridge.web.tsx) | Web `<iframe>` host communicating via `window.postMessage` |
| | [src/map/html.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/map/html.ts) | Self-contained `<canvas>` renderer with affine pitch/bearing camera clamped to Greater Manila |
| **Nav & Sim** | [src/nav/graph.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/nav/graph.ts) | CSR typed-array road graph, spatial grid node snap, A\* pathfinder, turn-step generator, straight-line fallback |
| | [src/nav/geo.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/nav/geo.ts) | `haversine`, `bearing`, `bearingDelta`, `moveTowards`, `formatPeso`, `formatKm`, `formatEta` |
| | [src/sim/useNavSim.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/sim/useNavSim.ts) | `useNavSim` (120ms polyline ticker scaled by `speed`) and `useRoute` (deferred `planRoute`) |
| **State & Net** | [src/store/useApp.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/store/useApp.ts) | Zustand store (`rideko.session.v1` in `AsyncStorage`), scripted defaults, `resetTake`, JSON import/export |
| | [src/net/lan.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/net/lan.ts) | Auto-reconnecting LAN WebSocket client (`useLanLink`, `lanUrl`, `lan.*` commands, monotonic phase sync) |
| **Lib & Theme** | [src/lib/types.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/lib/types.ts) | Shared TypeScript types (`DriverPhase`, `RiderPhase`, `Booking`, `Place`, `RouteInfo`, `RouteStep`) |
| | [src/lib/feedback.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/lib/feedback.ts) | Cached `expo-audio` WAV cues, haptics, deduped `expo-speech` TTS (12s repeat guard) |
| | [src/lib/useDevicePlace.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/lib/useDevicePlace.ts) | Bounded GPS fix (`14.18,120.78` to `14.92,121.28`) with scripted fallback + `nearbyPlace` |
| | [src/theme/tokens.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/theme/tokens.ts) | `night` / `day` camera-safe palettes, spacing (`4px` grid), typography, `tabular-nums`, Reanimated springs |
| | [src/theme/index.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/theme/index.ts) | `usePalette()` selector + token re-exports |
| **Data & Assets** | [src/data/region.ts](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/data/region.ts) | Parses double-encoded `generated/*.json`; provides `searchPlaces`, `placeById`, `placeAt` |
| | [src/data/prop-places.json](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/src/data/prop-places.json) | Screenplay landmarks ranked first in place search |
| | `src/data/generated/*.json` | Double-encoded JSON strings (`map`, `labels`, `places`, `graph`) optimized for Hermes |
| | `assets/sounds/*.wav` | Synthesised UI audio cues (`tap`, `ping`, `request`, `accept`, `complete`) |
| **Scripts & Config** | [scripts/rideko-server.mjs](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/scripts/rideko-server.mjs) | Dependency-free Node HTTP + RFC 6455 WebSocket relay on `:8787` holding one active booking |
| | [scripts/fetch-osm.mjs](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/scripts/fetch-osm.mjs) | Tiled Overpass API extractor (`CORE_BOX` full streets + outer `BOX` arterials) |
| | [scripts/build-region.mjs](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/scripts/build-region.mjs) | Compiles `assets/region/osm.json` into `src/data/generated/*.json` |
| | [scripts/check-region.mjs](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/scripts/check-region.mjs) | Connectivity check asserting screenplay landmarks route on the baked graph |
| | [scripts/preview-map.mjs](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/scripts/preview-map.mjs) | Extracts `MAP_HTML` into `/tmp/rideko-map-*.html` for headless Chrome inspection |
| | [scripts/make-sounds.mjs](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/scripts/make-sounds.mjs) | Procedural PCM WAV generator for `assets/sounds/` |
| | [metro.config.js](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/metro.config.js) | Blocks `._*` macOS AppleDouble files from Expo Router |
| | [eslint.config.js](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/eslint.config.js) | `eslint-config-expo/flat`, ignores `dist/*`, `**/._*`, `src/data/generated/*` |
| | [app.json](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/app.json) / [eas.json](file:///Volumes/flloiseeSSD/Dev%20Projects/Github/Repos/mma_rideko_app/eas.json) | Expo CNG permissions (Location, iOS Local Network, Android cleartext LAN) & EAS build profiles |
