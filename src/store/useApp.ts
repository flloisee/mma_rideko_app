import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type {
  Booking,
  DriverPhase,
  DriverProfile,
  LanStatus,
  PaletteName,
  Place,
  RiderPhase,
  RiderProfile,
  Role,
} from '../lib/types';

const KATIPUNAN = {
  id: 'prop:katipunan-coffee',
  name: 'Katipunan Coffee Shop',
  area: 'Loyola Heights, Quezon City',
  lat: 14.6396,
  lon: 121.0736,
  kind: 'cafe',
};

/** A short hop from the coffee shop, so the ₱94 meter reading sits right. */
const TRINOMA = {
  id: 'prop:trinoma',
  name: 'TriNoma',
  area: 'North Avenue, Quezon City',
  lat: 14.6524,
  lon: 121.0568,
  kind: 'mall',
};

export const defaultBooking: Booking = {
  passenger: 'Migs L.',
  pickup: KATIPUNAN,
  dropoff: TRINOMA,
  fare: 250,
  tripFare: 94,
  pin: '4821',
  km: 2.4,
  etaMin: 6,
  note: 'Text when you arrive. Salamat!',
};

const defaultDriver: DriverProfile = {
  name: 'Jomar',
  vehicle: 'Honda Click 125',
  plate: 'NB 41827',
  rating: 4.9,
  trips: 1842,
};

/** Scripted start when GPS is denied, outside the map, or spoofed in Crew. */
export const defaultDriverStart: Place = {
  id: 'driver:home',
  name: 'Your location',
  area: 'Novaliches, Quezon City',
  lat: 14.7252,
  lon: 121.0346,
  kind: 'start',
};

interface AppState {
  hydrated: boolean;
  role: Role;
  palette: PaletteName;
  driverPhase: DriverPhase;
  riderPhase: RiderPhase;
  driver: DriverProfile;
  rider: RiderProfile;
  driverStart: Place;
  /** Where the linked driver accepted from, so both phones plan one approach. */
  driverHere: Place | null;
  booking: Booking;
  /** Take-safe mode: the request card never times out while frozen. */
  frozen: boolean;
  voice: boolean;
  muted: boolean;
  /** 1 = real time. 2/4/8 compress the simulated drive for coverage shots. */
  speed: number;
  /** Rider-side ride progress 0..1, driven by the nav simulator. */
  progress: number;
  /** Use the phone's real GPS. Off falls back to the Crew pickup / driver start. */
  gps: boolean;
  /** Empty = infer the host laptop from the Metro dev server. */
  lanServer: string;
  lanStatus: LanStatus;

  setRole: (role: Role) => void;
  setPalette: (palette: PaletteName) => void;
  patchBooking: (patch: Partial<Booking>) => void;
  patchDriver: (patch: Partial<DriverProfile>) => void;
  patchRider: (patch: Partial<RiderProfile>) => void;
  patchDriverStart: (patch: Partial<Place>) => void;
  setDriverHere: (place: Place | null) => void;
  setDriverPhase: (phase: DriverPhase) => void;
  setRiderPhase: (phase: RiderPhase) => void;
  setProgress: (progress: number) => void;
  setFrozen: (frozen: boolean) => void;
  setVoice: (voice: boolean) => void;
  setMuted: (muted: boolean) => void;
  setSpeed: (speed: number) => void;
  setGps: (gps: boolean) => void;
  setLanServer: (lanServer: string) => void;
  resetTake: () => void;
  importSession: (json: string) => string | null;
  exportSession: () => string;
}

const initial = {
  role: 'driver' as Role,
  palette: 'night' as PaletteName,
  driverPhase: 'waiting' as DriverPhase,
  riderPhase: 'home' as RiderPhase,
  driver: defaultDriver,
  rider: { name: 'Migs', rating: 4.8 } as RiderProfile,
  driverStart: defaultDriverStart,
  driverHere: null,
  booking: defaultBooking,
  frozen: false,
  voice: true,
  muted: false,
  speed: 1,
  progress: 0,
  gps: true,
  lanServer: '',
  lanStatus: 'off' as LanStatus,
};

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      ...initial,
      hydrated: false,

      setRole: (role) => set({ role }),
      setPalette: (palette) => set({ palette }),
      patchBooking: (patch) => set({ booking: { ...get().booking, ...patch } }),
      patchDriver: (patch) => set({ driver: { ...get().driver, ...patch } }),
      patchRider: (patch) => set({ rider: { ...get().rider, ...patch } }),
      patchDriverStart: (patch) =>
        set({ driverStart: { ...get().driverStart, ...patch } }),
      setDriverHere: (driverHere) => set({ driverHere }),
      setDriverPhase: (driverPhase) => set({ driverPhase }),
      setRiderPhase: (riderPhase) => set({ riderPhase }),
      setProgress: (progress) => set({ progress }),
      setFrozen: (frozen) => set({ frozen }),
      setVoice: (voice) => set({ voice }),
      setMuted: (muted) => set({ muted }),
      setSpeed: (speed) => set({ speed }),
      setGps: (gps) => set({ gps }),
      setLanServer: (lanServer) => set({ lanServer }),

      resetTake: () =>
        set({
          driverPhase: 'waiting',
          riderPhase: 'home',
          progress: 0,
          frozen: false,
          driverHere: null,
        }),

      exportSession: () => {
        const { role, palette, driver, rider, driverStart, booking, driverPhase, riderPhase, gps } =
          get();
        return JSON.stringify(
          { v: 1, role, palette, driver, rider, driverStart, booking, driverPhase, riderPhase, gps },
          null,
          2,
        );
      },

      importSession: (json) => {
        try {
          const data = JSON.parse(json);
          if (!data || data.v !== 1 || !data.booking?.pickup) return 'Not a RideKo setup';
          set({
            role: data.role ?? get().role,
            palette: data.palette ?? get().palette,
            driver: { ...get().driver, ...data.driver },
            rider: { ...get().rider, ...data.rider },
            driverStart: data.driverStart ?? get().driverStart,
            booking: { ...get().booking, ...data.booking },
            driverPhase: data.driverPhase ?? get().driverPhase,
            riderPhase: data.riderPhase ?? get().riderPhase,
            gps: data.gps ?? get().gps,
          });
          return null;
        } catch {
          return 'Could not read that text';
        }
      },
    }),
    {
      name: 'rideko.session.v1',
      storage: createJSONStorage(() => AsyncStorage),
      // Phases persist too, so a force-quit mid-take resumes on the same
      // screen instead of costing a reset.
      partialize: (s) => ({
        role: s.role,
        palette: s.palette,
        driverPhase: s.driverPhase,
        riderPhase: s.riderPhase,
        driver: s.driver,
        rider: s.rider,
        driverStart: s.driverStart,
        booking: s.booking,
        frozen: s.frozen,
        voice: s.voice,
        muted: s.muted,
        speed: s.speed,
        gps: s.gps,
        lanServer: s.lanServer,
      }),
    },
  ),
);

// Hydration flag lives outside the persisted slice.
useApp.persist.onFinishHydration(() => useApp.setState({ hydrated: true }));
if (useApp.persist.hasHydrated()) useApp.setState({ hydrated: true });
