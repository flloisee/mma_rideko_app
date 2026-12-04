export type Role = 'rider' | 'driver';
export type PaletteName = 'night' | 'day';

/** Live connection to the host laptop that relays bookings between phones. */
export type LanStatus = 'off' | 'connecting' | 'online';

/** Driver states the screenplay actually shows, in order. */
export type DriverPhase =
  | 'offline'
  | 'waiting'
  | 'request'
  | 'toPickup'
  | 'atPickup'
  | 'inTrip'
  | 'complete'
  | 'expired';

export type RiderPhase =
  | 'home'
  | 'search'
  | 'options'
  | 'matching'
  | 'arriving'
  | 'inTrip'
  | 'receipt'
  | 'rate';

export interface Place {
  id: string;
  name: string;
  area: string;
  lat: number;
  lon: number;
  kind: string;
}

export interface Booking {
  passenger: string;
  pickup: Place;
  dropoff: Place;
  fare: number;
  /** What the meter reads at the end; the script has 250 offered, 94 on arrival. */
  tripFare: number;
  pin: string;
  km: number;
  etaMin: number;
  note: string;
}

export interface DriverProfile {
  name: string;
  vehicle: string;
  plate: string;
  rating: number;
  trips: number;
}

export interface RiderProfile {
  name: string;
  rating: number;
}

export interface RouteInfo {
  /** Polyline as [lon, lat] pairs, ready for the map bridge. */
  coords: [number, number][];
  km: number;
  minutes: number;
  steps: RouteStep[];
}

export interface RouteStep {
  /** Cumulative distance along the route, in metres, where this step happens. */
  at: number;
  instruction: string;
  road: string;
  direction: 'left' | 'right' | 'straight' | 'arrive';
}
