# Third-party notices

## Map data — OpenStreetMap

`src/data/generated/*` is derived from OpenStreetMap data extracted for the
Novaliches–Commonwealth–Katipunan area of Quezon City.

> © OpenStreetMap contributors

The data is made available under the **Open Database Licence (ODbL) 1.0**,
https://www.openstreetmap.org/copyright. The extract and every file derived
from it (`map.json`, `labels.json`, `places.json`, `graph.json`) are offered
under the same licence. Attribution is displayed in the crew screen and must
remain visible on screen whenever the map is shown.

To regenerate: `npm run region:fetch && npm run region:build`.

## Software

| Package | Licence |
|---|---|
| Expo, expo-router, expo-* modules | MIT |
| React, React Native | MIT |
| react-native-webview | MIT |
| zustand | MIT |
| @react-native-async-storage/async-storage | MIT |
| @expo/vector-icons (Material Icons) | Apache-2.0 (font), MIT (package) |

## Assets

All sound cues in `assets/sounds/` are synthesised by
`scripts/make-sounds.mjs`. No third-party audio is included.

Icons come from Material Icons (Apache-2.0), bundled with
`@expo/vector-icons`.

The app uses the platform system font (SF Pro on iOS, Roboto on Android); no
font files are bundled.
