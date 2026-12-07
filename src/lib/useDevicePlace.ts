import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import type { Place } from './types';

/** The baked Greater Manila map box; a fix outside it would route in a straight line. */
const BOX = { minLat: 14.18, minLon: 120.78, maxLat: 14.92, maxLon: 121.28 };

const inBox = (lat: number, lon: number) =>
  lat >= BOX.minLat && lat <= BOX.maxLat && lon >= BOX.minLon && lon <= BOX.maxLon;

/**
 * Real device position, when it is inside the mapped Greater Manila area.
 * Anything outside falls back to the scripted location, so shooting in a
 * studio outside Mega Manila still produces a sane route. `live` off returns
 * the fallback immediately, which is how Crew spoofs a location.
 */
export function useDevicePlace(fallback: Place, live = true): Place {
  const [place, setPlace] = useState<Place | null>(null);

  useEffect(() => {
    if (!live) return;
    let alive = true;

    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;

        // A current fix first: the last known one can be from another city if
        // the phone travelled since it was last used here.
        const pos =
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(
            () => null,
          )) ?? (await Location.getLastKnownPositionAsync());
        if (!pos) return;

        const { latitude, longitude } = pos.coords;
        if (!inBox(latitude, longitude)) return;

        if (alive)
          setPlace({
            // Coordinates in the id keep two phones' fixes from colliding in
            // route cache keys when both report "Your location".
            id: `device:${latitude.toFixed(5)},${longitude.toFixed(5)}`,
            name: 'Your location',
            area: 'Current location',
            lat: latitude,
            lon: longitude,
            kind: 'start',
          });
      } catch {
        // Denied, unavailable indoors, or no fix yet — the scripted start is
        // the intended fallback, not an error.
      }
    })();

    return () => {
      alive = false;
    };
  }, [live]);

  return live ? (place ?? fallback) : fallback;
}

/**
 * A plausible origin a short drive away from `from`, clamped to the map box.
 * Used for the rider screen's simulated approaching driver.
 */
export function nearbyPlace(from: Place, metres: number, degrees: number): Place {
  const dLat = (metres * Math.cos((degrees * Math.PI) / 180)) / 111_320;
  const dLon =
    (metres * Math.sin((degrees * Math.PI) / 180)) /
    (111_320 * Math.cos((from.lat * Math.PI) / 180));
  return {
    ...from,
    id: `${from.id}:nearby`,
    name: 'Driver',
    lat: Math.max(BOX.minLat, Math.min(BOX.maxLat, from.lat + dLat)),
    lon: Math.max(BOX.minLon, Math.min(BOX.maxLon, from.lon + dLon)),
  };
}
