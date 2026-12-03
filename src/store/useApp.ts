import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type {
  Booking,
  DriverPhase,
  DriverProfile,
  PaletteName,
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

interface AppState {
  hydrated: boolean;
  role: Role;
  palette: PaletteName;
  driverPhase: DriverPhase;
  riderPhase: RiderPhase;
  driver: DriverProfile;
  rider: RiderProfile;
  booking: Booking;
  /** Take-safe mode: the request card never times out while frozen. */
  frozen: boolean;
  voice: boolean;
  muted: boolean;
  /** 1 = real time. 2/4/8 compress the simulated drive for coverage shots. */
  speed: number;
  /** Rider-side ride progress 0..1, driven by the nav simulator. */
  progress: number;

  setRole: (role: Role) => void;
  setPalette: (palette: PaletteName) => void;
  patchBooking: (patch: Partial<Booking>) => void;
  patchDriver: (patch: Partial<DriverProfile>) => void;
  patchRider: (patch: Partial<RiderProfile>) => void;
  setDriverPhase: (phase: DriverPhase) => void;
  setRiderPhase: (phase: RiderPhase) => void;
  setProgress: (progress: number) => void;
  setFrozen: (frozen: boolean) => void;
  setVoice: (voice: boolean) => void;
  setMuted: (muted: boolean) => void;
  setSpeed: (speed: number) => void;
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
  booking: defaultBooking,
  frozen: false,
  voice: true,
  muted: false,
  speed: 1,
  progress: 0,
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
      setDriverPhase: (driverPhase) => set({ driverPhase }),
      setRiderPhase: (riderPhase) => set({ riderPhase }),
      setProgress: (progress) => set({ progress }),
      setFrozen: (frozen) => set({ frozen }),
      setVoice: (voice) => set({ voice }),
      setMuted: (muted) => set({ muted }),
      setSpeed: (speed) => set({ speed }),

      resetTake: () =>
        set({
          driverPhase: 'waiting',
          riderPhase: 'home',
          progress: 0,
          frozen: false,
        }),

      exportSession: () => {
        const { role, palette, driver, rider, booking, driverPhase, riderPhase } = get();
        return JSON.stringify(
          { v: 1, role, palette, driver, rider, booking, driverPhase, riderPhase },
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
            booking: { ...get().booking, ...data.booking },
            driverPhase: data.driverPhase ?? get().driverPhase,
            riderPhase: data.riderPhase ?? get().riderPhase,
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
        booking: s.booking,
        frozen: s.frozen,
        voice: s.voice,
        muted: s.muted,
        speed: s.speed,
      }),
    },
  ),
);

// Hydration flag lives outside the persisted slice.
useApp.persist.onFinishHydration(() => useApp.setState({ hydrated: true }));
if (useApp.persist.hasHydrated()) useApp.setState({ hydrated: true });
