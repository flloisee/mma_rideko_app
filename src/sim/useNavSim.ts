import { useEffect, useMemo, useRef, useState } from 'react';

import type { Place, RouteInfo } from '../lib/types';
import { bearing, haversine } from '../nav/geo';
import { planRoute } from '../nav/graph';

interface Sampler {
  lon: Float64Array;
  lat: Float64Array;
  cum: Float64Array;
  total: number;
}

function samplerFor(route: RouteInfo): Sampler {
  const n = route.coords.length;
  const lon = new Float64Array(n);
  const lat = new Float64Array(n);
  const cum = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    lon[i] = route.coords[i][0];
    lat[i] = route.coords[i][1];
    if (i > 0) cum[i] = cum[i - 1] + haversine(lat[i - 1], lon[i - 1], lat[i], lon[i]);
  }
  return { lon, lat, cum, total: cum[n - 1] };
}

/** Point and heading at `metres` along a polyline. */
export function sampleAt(s: Sampler, metres: number) {
  const d = Math.max(0, Math.min(s.total, metres));
  let lo = 0;
  let hi = s.cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (s.cum[mid] < d) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(1, lo);
  const span = s.cum[i] - s.cum[i - 1] || 1;
  const t = (d - s.cum[i - 1]) / span;
  return {
    lon: s.lon[i - 1] + (s.lon[i] - s.lon[i - 1]) * t,
    lat: s.lat[i - 1] + (s.lat[i] - s.lat[i - 1]) * t,
    bearing: bearing(s.lat[i - 1], s.lon[i - 1], s.lat[i], s.lon[i]),
  };
}

export interface NavPosition {
  lon: number;
  lat: number;
  bearing: number;
  metres: number;
  remaining: number;
  progress: number;
  done: boolean;
}

interface SimOptions {
  playing: boolean;
  /** Multiplier over the route's own average speed. */
  speed?: number;
  startAt?: number;
}

/**
 * Drives a marker along a planned route at real elapsed time, so an "ETA 6 min"
 * card actually counts down over six minutes.
 */
export function useNavSim(route: RouteInfo | null, { playing, speed = 1, startAt = 0 }: SimOptions) {
  const sampler = useMemo(() => (route ? samplerFor(route) : null), [route]);
  const metres = useRef(startAt);
  const [slot, setSlot] = useState<{ s: Sampler; p: NavPosition } | null>(null);

  const rate = sampler && route ? (sampler.total / Math.max(1, route.minutes * 60)) * speed : 0;

  // Re-entering a phase replays the drive from the top, never from wherever
  // the previous take left it.
  useEffect(() => {
    if (playing) metres.current = startAt;
  }, [playing, startAt, route]);

  useEffect(() => {
    if (!sampler) return;
    const publish = () => {
      const m = metres.current;
      const remaining = Math.max(0, sampler.total - m);
      setSlot({
        s: sampler,
        p: {
          ...sampleAt(sampler, m),
          metres: m,
          remaining,
          progress: sampler.total ? m / sampler.total : 1,
          done: remaining < 2,
        },
      });
    };
    publish();
    if (!playing) return;

    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(1, (now - last) / 1000);
      last = now;
      metres.current = Math.min(sampler.total, metres.current + rate * dt);
      publish();
      if (metres.current >= sampler.total) clearInterval(id);
    }, 120);
    return () => clearInterval(id);
  }, [sampler, playing, rate]);

  // A position only counts for the route it was computed from.
  return slot && slot.s === sampler ? slot.p : null;
}

/** Plans a route off the render path; A* can take a few hundred ms cold. */
export function useRoute(from: Place | null, to: Place | null) {
  const [slot, setSlot] = useState<{ key: string; route: RouteInfo } | null>(null);
  const key = `${from?.id}|${to?.id}`;

  useEffect(() => {
    if (!from || !to) return;
    const id = setTimeout(() => setSlot({ key, route: planRoute(from, to) }), 16);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const route = slot?.key === key ? slot.route : null;
  return { route, loading: !!from && !!to && route === null };
}
