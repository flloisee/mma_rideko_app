# RideKo

A motorcycle ride-hailing app built as a **film prop**. It looks real on camera
and runs with the network switched off: map, routing, search and voice all live
on the phone. Two phones can share one booking over the shoot's LAN.

Expo SDK 58 + TypeScript + expo-router. MIT licensed. Map data © OpenStreetMap
contributors, ODbL.

## Start here

```bash
npm install
npx expo start        # open in Expo Go on the phone
```

That is the whole setup for development. No Xcode, no Android Studio.

For the shoot, build once with EAS (about 15–30 min per platform, mostly queue):

```bash
npx eas-cli build --profile preview --platform ios
npx eas-cli build --profile preview --platform android
```

`expo-router` opens `src/app/` — every file there is a screen.

## Shoot checklist

Run a take in this order. Reset between takes with **Reset this take**.

| Beat | How to get there |
|---|---|
| Driver waiting, "Naghahanap ng booking…" | Driver phone, freeze on, state **Waiting** |
| Incoming request with exact strings | State **Request**; check fare and passenger in Crew |
| Card holds across a cut | Freeze on — the card never auto-expires while frozen |
| Accepted, driving to pickup | **ACCEPT**, then **I'm here** when the shot ends |
| Passenger aboard | State **At pickup**, then **Start trip** |
| Trip complete, fare on screen | State **Complete** |
| Request times out (10 s) or another driver takes it | Card grays out in **Expired**, whole screen desaturates |
| Off shift | State **Offline** |
| Rating 4.9 → 4.7 → 4.4 | Crew → Driver → tap the rating |
| Phone stays lit | Keep-awake is always on |
| Night / morning | Crew → Night / Day |

**Open the crew panel by holding the "RideKo." wordmark for a second.** It is
not for camera. It also switches the phone between passenger and driver, so one
build covers both roles.

## Two phones on a LAN

Nothing leaves the LAN. Do it in three steps:

1. On the host laptop, start the relay, then Metro:

   ```bash
   npm run server        # port 8787
   npx expo start        # same laptop
   ```

2. Both phones load the app from the laptop. The app infers the laptop address
   from Metro. If that fails (production build, or Metro elsewhere), type the
   laptop IP in **Crew → LAN LINK**, for example `192.168.1.5:8787`. The dot
   turns lime when connected. Allow **Local Network** on iOS before the take.
3. Rider confirms a booking → driver sees the request → driver accepts.

Flow on the phones:

1. Rider picks a drop-off and confirms. The driver phone shows a request.
2. Driver accepts. The rider moves to "driver on the way" with the accepting
   driver's real name, vehicle, plate and rating.
3. **I'm here / Start trip / Complete trip** on the driver update the rider's
   screen. The rider can cancel while matching.

Without the server — or if it drops mid-take — the app falls back to the solo
scripted flow and keeps retrying the relay in the background. A booking
confirmed while the relay was down is not replayed when it returns: hit
**Cancel** on the rider and confirm again.

## Screens

| Route | What it is |
|---|---|
| `/` | Opening screen: pick Driver or Passenger for this phone |
| `/driver` | The hero. Waiting → request → to pickup → at pickup → in trip → complete → expired / offline |
| `/rider` | Home → search → ride options → matching → driver on the way → in trip → receipt → rating |
| `/crew` | Not for camera. Everything the crew needs before a take |

See [docs/codebase-map.md](docs/codebase-map.md) for the full codebase inventory and user flow diagrams.

## Crew panel

Five groups, top to bottom:

1. **This phone** — driver or rider, night or day palette
2. **Route** — pickup, drop-off, driver start, offer fare, trip fare, PIN,
   passenger name; search or tap **Pick on map** for any point on the offline map
3. **Setup** — **Location** (true GPS or spoof with the Crew pickup / driver
   start), **LAN link** (laptop address + live status), **Driver** (name,
   vehicle, plate, rating: 4.9 / 4.7 / 4.4 for the arc)
4. **Jump to state** — puts the driver app in any state in one tap
5. **Take** — freeze the request card, voice on/off, mute all sound, sim speed,
   **Continuity** (copy/paste the whole setup as text to restore a reset or a
   second phone)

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

Aircraft mode is the intended operating mode. Nothing fetches at runtime:

- Map geometry, labels and the routing graph are bundled
- Search indexes bundled places
- Routing is local A\*; ETAs come from per-road-class speeds
- Voice uses the on-device speech synthesiser
- The two-phone session is a local WebSocket — no internet, DNS or cloud

The only network need is the first `expo start` (Metro). Install a build on the
phone and it never needs the network again.

## Rebuilding the map data

Only needed if the area or the detail changes — the generated files are
committed.

1. Fetch the Overpass extract (~5–10 min, rate-limited, retries):

   ```bash
   npm run region:fetch   # -> assets/region/osm.json (~22 MB, gitignored)
   ```

2. Build the bundle files, then check the map still routes:

   ```bash
   npm run region:build   # -> src/data/generated/*.json
   node scripts/check-region.mjs   # asserts landmarks are connected
   ```

3. Eyeball the map without a phone:

   ```bash
   node scripts/preview-map.mjs night
   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
     --headless=new --disable-gpu --hide-scrollbars --window-size=390,844 \
     --virtual-time-budget=8000 --screenshot=/tmp/map.png \
     "file:///tmp/rideko-map-night.html"
   ```

Bounding box: `14.18, 120.78 → 14.92, 121.28` (Greater Manila Area, ~82 × 54 km,
with full street-level detail across Metro Manila `14.38, 120.93 → 14.78, 121.13`
and arterial/connector roads across bordering Cavite, Laguna, Rizal and Bulacan).
To move the shoot, change the box in `scripts/fetch-osm.mjs`, `src/map/html.ts`,
`src/lib/useDevicePlace.ts`, and the default places in `src/store/useApp.ts`.

## Notes and limits

1. **Map camera** — affine, not perspective. At the navigation pitch the
   difference is invisible on a phone, and it keeps thousands of road segments
   on one canvas transform. Drag and pinch to zoom, double-tap to zoom in, and
   the recentre button returns to the phase's camera.
2. **GPS** — requested in both roles, but a fix only counts inside the baked map
   box; otherwise the scripted start / pickup is used, so a studio take with
   location denied still works. **Crew → Location** turns the real fix off
   entirely.
3. **Any point in the box** can be a pickup, drop-off or driver start (Crew), or
   a drop-off (rider search). The route snaps to the nearest road.
4. **The relay is not secure** — one booking in memory, no accounts, no auth,
   plain `ws://`. Run it on the shoot's router only, never a public network. It
   needs Node on the host laptop.
5. **Out of scope** — only the RideKo app is built here. The other phone-screen
   props in the script (wallet, lending, group chat) are not part of this repo.
