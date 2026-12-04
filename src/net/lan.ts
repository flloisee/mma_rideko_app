import Constants from 'expo-constants';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import type { Booking, DriverPhase, DriverProfile, LanStatus, Place, RiderPhase } from '../lib/types';
import { useApp } from '../store/useApp';

/**
 * The host laptop relays bookings between the rider and driver phones over the
 * LAN. It is authoritative: the driver only sees requests the rider sent, and
 * the rider only starts moving once the server reports an acceptance.
 */

type RidePhase = 'toPickup' | 'atPickup' | 'inTrip' | 'complete';

interface Snapshot {
  t: 'state';
  booking: Booking | null;
  status: 'idle' | 'pending' | 'accepted';
  driver: DriverProfile | null;
  /** Where the accepting driver started from. */
  from: Place | null;
  ride: RidePhase | null;
}

const DEFAULT_PORT = '8787';

/** Metro's host is the laptop running the take, so default to it in dev. */
function metroHost() {
  return Constants.expoConfig?.hostUri?.split(':')[0] ?? '';
}

/** Accepts "192.168.1.5", "192.168.1.5:8787" or a full ws:// URL. */
export function lanUrl(raw: string) {
  let input = raw.trim().replace(/^http(s?):\/\//i, 'ws$1://');
  if (!input) input = metroHost();
  if (!input) return '';
  try {
    const url = new URL(/^wss?:\/\//.test(input) ? input : `ws://${input}`);
    if (!url.port) url.port = DEFAULT_PORT;
    return url.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

let ws: WebSocket | null = null;
let target = '';
let retry: ReturnType<typeof setTimeout> | null = null;
let stopped = true;

const setStatus = (lanStatus: LanStatus) => useApp.setState({ lanStatus });

function send(message: object) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(message));
}

function schedule() {
  if (stopped || retry) return;
  retry = setTimeout(() => {
    retry = null;
    connect();
  }, 3000);
}

function connect() {
  if (stopped || !target || ws) return;
  setStatus('connecting');

  let sock: WebSocket;
  try {
    sock = new WebSocket(target);
  } catch {
    setStatus('off');
    schedule();
    return;
  }
  ws = sock;

  // A wrong IP can hang in CONNECTING for a minute; retry on a shorter fuse.
  const fuse = setTimeout(() => {
    if (ws !== sock || sock.readyState !== 0) return;
    try {
      sock.close();
    } catch {
      // Already gone.
    }
    ws = null;
    setStatus('off');
    schedule();
  }, 6000);

  sock.onopen = () => {
    if (ws !== sock) return;
    clearTimeout(fuse);
    setStatus('online');
    send({ t: 'hello', role: useApp.getState().role });
  };
  sock.onmessage = (event) => {
    if (ws !== sock) return;
    try {
      handle(JSON.parse(String(event.data)) as Snapshot);
    } catch {
      // A malformed frame from a stranger on the LAN is not worth crashing for.
    }
  };
  sock.onerror = () => {};
  sock.onclose = () => {
    clearTimeout(fuse);
    if (ws !== sock) return;
    ws = null;
    setStatus('off');
    schedule();
  };
}

function stop() {
  stopped = true;
  if (retry) {
    clearTimeout(retry);
    retry = null;
  }
  if (ws) {
    const sock = ws;
    ws = null;
    sock.onclose = null;
    try {
      sock.close();
    } catch {
      // Already closing.
    }
  }
  target = '';
  setStatus('off');
}

function start(url: string) {
  stop();
  stopped = false;
  target = url;
  if (target) connect();
}

function handle(snap: Snapshot) {
  if (snap?.t !== 'state') return;

  const app = useApp.getState();
  const { role, driverPhase, riderPhase } = app;

  if (!snap.booking) {
    app.setDriverHere(null);
    if (role === 'driver' && driverPhase === 'request') app.setDriverPhase('waiting');
    if (role === 'rider' && riderPhase === 'matching') app.setRiderPhase('options');
    return;
  }

  if (snap.status === 'pending') {
    if (role === 'driver') {
      if (driverPhase === 'waiting' || driverPhase === 'expired') {
        app.patchBooking(snap.booking);
        app.setDriverPhase('request');
      }
    } else if (riderPhase === 'matching') {
      app.patchBooking(snap.booking);
    }
    return;
  }

  if (snap.status !== 'accepted') return;
  app.patchBooking(snap.booking);

  if (role === 'rider') {
    if (snap.driver) app.patchDriver(snap.driver);
    app.setDriverHere(snap.from ?? null);
    const next = RIDER_PHASE[snap.ride ?? 'toPickup'];
    const live = ['matching', 'arriving', 'inTrip', 'receipt'].includes(riderPhase);
    if (next && live && RIDER_ORDER.indexOf(next) > RIDER_ORDER.indexOf(riderPhase)) {
      app.setRiderPhase(next);
    }
    return;
  }

  // Never pull a driver backwards; a restart at waiting/request still catches up.
  const next = DRIVER_PHASE[snap.ride ?? 'toPickup'];
  if (
    driverPhase !== 'offline' &&
    driverPhase !== 'expired' &&
    DRIVER_ORDER.indexOf(next) > DRIVER_ORDER.indexOf(driverPhase)
  ) {
    app.setDriverPhase(next);
  }
}

const RIDER_ORDER: RiderPhase[] = ['home', 'search', 'options', 'matching', 'arriving', 'inTrip', 'receipt', 'rate'];

const RIDER_PHASE: Record<RidePhase, RiderPhase | null> = {
  toPickup: 'arriving',
  atPickup: 'arriving',
  inTrip: 'inTrip',
  complete: 'receipt',
};

const DRIVER_ORDER: DriverPhase[] = ['offline', 'expired', 'waiting', 'request', 'toPickup', 'atPickup', 'inTrip', 'complete'];

const DRIVER_PHASE: Record<RidePhase, DriverPhase> = {
  toPickup: 'toPickup',
  atPickup: 'atPickup',
  inTrip: 'inTrip',
  complete: 'complete',
};

export const lan = {
  hello: () => send({ t: 'hello', role: useApp.getState().role }),
  book: (booking: Booking) => send({ t: 'book', booking }),
  cancel: () => send({ t: 'cancel' }),
  decline: () => send({ t: 'decline' }),
  accept: (driver: DriverProfile, from: Place) => send({ t: 'accept', driver, from }),
  ride: (phase: RidePhase) => send({ t: 'ride', phase }),
  end: () => send({ t: 'end' }),
};

/** Keeps one socket to the host laptop for as long as the app is mounted. */
export function useLanLink() {
  const lanServer = useApp((s) => s.lanServer);
  const role = useApp((s) => s.role);

  useEffect(() => {
    // Debounced so typing a server address does not open a socket per key.
    const id = setTimeout(() => start(lanUrl(lanServer)), 300);
    return () => {
      clearTimeout(id);
      stop();
    };
  }, [lanServer]);

  useEffect(() => {
    send({ t: 'hello', role });
  }, [role]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || ws || !target) return;
      if (retry) {
        clearTimeout(retry);
        retry = null;
      }
      connect();
    });
    return () => sub.remove();
  }, []);
}
