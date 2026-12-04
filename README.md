# RideKo

A motorcycle ride-hailing app built as a **film prop**. It looks and behaves
like the real thing on camera, but there is no internet backend, no payments
and no real passengers. Everything — map tiles, road graph, routing, voice —
runs from the phone with the network switched off. Two phones can share one
booking over the shoot's LAN through a tiny relay on the host laptop.

- Expo (SDK 58) + TypeScript + expo-router
- OpenStreetMap data baked into the bundle, drawn on a canvas inside a WebView
- Offline A\* routing over a 155k-node road graph
- Turn-by-turn banner, spoken guidance, real device GPS in both roles
- LAN WebSocket session so the driver sees the rider's booking and accepts it
- Crew panel for setting up each take

MIT licensed. Map data © OpenStreetMap contributors, ODbL.

## Run it

```bash
npm install
npx expo start        # then open in Expo Go on the phone
```

No Android Studio or Xcode needed for development. For the shoot, build once
with EAS:

```bash
npx eas-cli build --profile preview --platform ios
npx eas-cli build --profile preview --platform android
```

`expo-router` opens `src/app/` — every file there is a screen.

## Two phones on a LAN

The host laptop relays bookings between the rider and driver phones over
WebSockets. Nothing leaves the LAN.

```bash
npm run server        # host laptop, port 8787
npx expo start        # same laptop
```

Both phones load the app from the laptop as usual. The app infers the laptop
address from Metro; if that is not possible (production build, or Metro on
another machine), type the laptop IP in **Crew → LAN LINK** (for example
`192.168.1.5:8787`). The dot next to it turns lime when connected. iOS asks for
**Local Network** permission on the first connection — allow it before the
take.

1. Rider picks a drop-off and confirms. The booking appears on the driver
   phone as a request.
2. Driver accepts. The rider moves to "driver on the way" with the accepting
   driver's real name, vehicle, plate and rating.
3. The driver's **I'm here / Start trip / Complete trip** update the rider's
   screen. The rider can cancel while matching.

Without the server — or if it drops mid-take — the app falls back to the
original scripted solo flow: the rider's matching auto-advances after ~2.6 s,
the driver's request card expires after 4 minutes unless frozen, and Crew can
jump the driver through every state. It keeps retrying the relay in the
background. A booking confirmed while the relay was down is not replayed when
it comes back; use **Cancel** on the rider and confirm again.

## Screens

| Route | What it is |
|---|---|
| `/` | Opening screen: pick Driver or Passenger for this phone |
| `/driver` | The hero. Waiting → request → to pickup → at pickup → in trip → complete → expired / offline |
| `/rider` | Home → search → ride options → matching → driver on the way → in trip → receipt → rating |
| `/crew` | Not for camera. Everything the crew needs before a take |

**Open the crew panel by holding the "RideKo." wordmark for a second.** The
crew panel can also switch the phone between passenger and driver, so one
build covers both.

## Crew panel

- **This phone** — driver or rider, night or day palette
- **Route** — pickup, drop-off, driver start, offer fare, trip fare, PIN,
  passenger name; search or tap **Pick on map** to choose any point on the
  offline map
- **Location** — use the phone's true GPS, or spoof it with the Crew pickup /
  driver start
- **LAN link** — host laptop address and live connection status
- **Driver** — name, vehicle, plate, rating (4.9 / 4.7 / 4.4 for the arc)
- **Jump to state** — puts the driver app in any state in one tap
- **Take** — freeze the request card, voice on/off, mute all sound, sim speed
- **Continuity** — copy/paste the whole setup as text so a reset or a second
  phone can be brought back to the same state

### Defaults match the script

```
NEW REQUEST
PICKUP   Katipunan Coffee Shop, Loyola Heights
FARE     ₱250
PASSENGER Migs L.
```

Other names the script needs (`Novaliches Bayan`, `Commonwealth Avenue`,
`Fairview`, `Batasan Hills`, …) are in `src/data/prop-places.json` and always
rank first in search.

## Offline behaviour

Nothing fetches at runtime. Aircraft mode is the intended operating mode:

- Map geometry, labels and the routing graph are bundled
- Search indexes bundled places
- Routing is local A\*; ETAs come from per-road-class speeds
- Voice uses the on-device speech synthesiser

The one thing that needs the network is a first `expo start` (Metro). Install a
build on the phone and the network is never needed again. The two-phone LAN
session is a local WebSocket on the same network — no internet, DNS or cloud.

## Rebuilding the map data

The generated files are committed, so this is only needed if the area or the
detail changes.

```bash
npm run region:fetch   # Overpass extract -> assets/region/osm.json (~22 MB, gitignored)
npm run region:build   # -> src/data/generated/*.json
node scripts/check-region.mjs   # asserts landmarks are connected
```

The fetch is deliberately slow: public Overpass mirrors rate-limit and it
splits the box into four quadrants with backoff. Expect a few minutes and some
retries.

Bounding box: `14.58, 120.98 → 14.78, 121.11` (Novaliches to Katipunan, ~22 ×
14 km). To move the shoot, change the box in `scripts/fetch-osm.mjs`,
`src/map/html.ts`, `src/lib/useDevicePlace.ts`, and the default places in
`src/store/useApp.ts`.

### Checking the map without a phone

```bash
node scripts/preview-map.mjs night
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --disable-gpu --hide-scrollbars --window-size=390,844 \
  --virtual-time-budget=8000 --screenshot=/tmp/map.png \
  "file:///tmp/rideko-map-night.html"
```

## Shoot checklist

| Beat | How to get there |
|---|---|
| Driver waiting, "Naghahanap ng booking…" | Driver phone, freeze on, state **Waiting** |
| Incoming request with exact strings | State **Request**; check fare and passenger in Crew |
| Card holds across a cut | Freeze on — the card never auto-expires while frozen |
| Accepted, driving to pickup | **ACCEPT**, then **I'm here** when the shot ends |
| Passenger aboard | State **At pickup**, then **Start trip** |
| Trip complete, fare on screen | State **Complete** |
| Booking taken by another driver | State **Expired** (whole screen desaturates) |
| Off shift | State **Offline** |
| Rating 4.9 → 4.7 → 4.4 | Crew → Driver → tap the rating |
| Phone stays lit | Keep-awake is always on |
| Night / morning | Crew → Night / Day |

Reset between takes with **Reset this take**.

## Notes and limits

- The map camera is affine, not perspective. At the pitch used for navigation
  the difference is invisible on a phone, and it keeps thousands of road
  segments on one canvas transform.
- The map can be dragged and pinched to zoom; double-tap zooms in. A recentre
  button returns to the app's camera and zoom for the current phase.
- GPS is requested in both roles. A fix only counts if it lands inside the
  baked map box; otherwise the scripted start/pickup is used, so shooting in a
  studio with location denied still works. **Crew → Location** turns the real
  fix off entirely so the pickup / driver start chosen in Crew is used.
- Any point inside the box can be chosen as a pickup, drop-off or driver start
  from Crew, or as a drop-off from the rider's search screen; the route snaps
  to the nearest road.
- The LAN relay holds one booking in memory and trusts everyone on the
  network: no accounts, no auth, plain `ws://`. Run it on the shoot's own
  router, not a public network. It needs Node on the host laptop.
- Only the RideKo app is built here. The other phone-screen props in the script
  (wallet, lending, group chat) are out of scope.
