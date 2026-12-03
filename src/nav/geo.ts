const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Metres between two WGS84 points. */
export function haversine(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Initial bearing in degrees, 0 = north, clockwise. */
export function bearing(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const y = Math.sin(rad(bLon - aLon)) * Math.cos(rad(bLat));
  const x =
    Math.cos(rad(aLat)) * Math.sin(rad(bLat)) -
    Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(bLon - aLon));
  return (Math.atan2(y, x) * 180) / Math.PI;
}

/** Smallest signed difference between two bearings, -180..180. */
export function bearingDelta(from: number, to: number): number {
  let d = ((to - from + 540) % 360) - 180;
  if (d === -180) d = 180;
  return d;
}

export function moveTowards(
  lat: number,
  lon: number,
  targetLat: number,
  targetLon: number,
  metres: number,
): [number, number] {
  const d = haversine(lat, lon, targetLat, targetLon);
  if (d <= metres || d === 0) return [targetLat, targetLon];
  const f = metres / d;
  return [lat + (targetLat - lat) * f, lon + (targetLon - lon) * f];
}

export const formatPeso = (n: number) =>
  '₱' + (Number.isInteger(n) ? n.toFixed(0) : n.toFixed(2));

export const formatKm = (metres: number) =>
  metres < 950 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;

export const formatEta = (minutes: number) =>
  minutes < 1 ? 'Now' : `${Math.max(1, Math.round(minutes))} min`;
