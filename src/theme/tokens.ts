/**
 * RideKo design tokens.
 *
 * Dark-first because every scripted shot is either night or overcast
 * afternoon; the light palette exists only for the morning pickup scene.
 * Nothing pure black or pure white — OLED black reads as "screensaver" on
 * camera and pure white blooms under a fill light.
 */
import { Platform } from 'react-native';

export interface Palette {
  ink: string;
  surface: string;
  raised: string;
  line: string;
  text: string;
  dim: string;
  faint: string;
  lime: string;
  limeInk: string;
  limeSoft: string;
  red: string;
  redSoft: string;
  green: string;
  blue: string;
  map: string;
  mapRoad: string;
  mapRoadCasing: string;
  mapMajor: string;
  mapGreen: string;
  mapWater: string;
}

export const night: Palette = {
  ink: '#06080A',
  surface: '#0E1316',
  raised: '#161C20',
  line: '#232B30',
  text: '#EEF2F1',
  dim: '#8A979D',
  // Kept at 4.5:1 on both ink and surface: hints and crew field labels are
  // small text a person has to read, unlike the credit line.
  faint: '#737F86',
  lime: '#C9F24D',
  limeInk: '#0A0F03',
  limeSoft: 'rgba(201,242,77,0.12)',
  red: '#FF6A4D',
  redSoft: 'rgba(255,106,77,0.14)',
  green: '#3BE08D',
  blue: '#5AA9FF',
  map: '#0B0F12',
  mapRoad: '#242C32',
  mapRoadCasing: '#121A1E',
  mapMajor: '#3C4850',
  mapGreen: '#0F1A13',
  mapWater: '#091420',
};

export const day: Palette = {
  ink: '#F4F1EA',
  surface: '#FFFFFF',
  raised: '#F0EDE6',
  line: '#DCD7CC',
  text: '#14181A',
  dim: '#4E595C',
  faint: '#65706F',
  lime: '#4E7A00',
  limeInk: '#F6FFE6',
  limeSoft: 'rgba(78,122,0,0.10)',
  red: '#C43A1E',
  redSoft: 'rgba(196,58,30,0.10)',
  green: '#1F7A48',
  blue: '#1B62C4',
  map: '#F2EFE8',
  mapRoad: '#FFFFFF',
  mapRoadCasing: '#D6CFC2',
  mapMajor: '#FFFDF7',
  mapGreen: '#DFE9D4',
  mapWater: '#CFE1E8',
};

export const space = (n: number) => n * 4;

export const radius = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 30,
  pill: 999,
} as const;

/** System faces only: SF Pro on iOS, Roboto on Android. Both are free and
 *  already hinted at small sizes, which a bundled webfont is not. */
export const font = {
  regular: Platform.select({ ios: 'System', default: 'sans-serif' }) as string,
  medium: Platform.select({ ios: 'System', default: 'sans-serif-medium' }) as string,
} as const;

export const type = {
  hero: { fontSize: 44, lineHeight: 46, letterSpacing: -1.4, fontWeight: '700' },
  display: { fontSize: 34, lineHeight: 38, letterSpacing: -0.8, fontWeight: '700' },
  title: { fontSize: 28, lineHeight: 32, letterSpacing: -0.6, fontWeight: '700' },
  head: { fontSize: 20, lineHeight: 25, letterSpacing: -0.3, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 22, letterSpacing: -0.1, fontWeight: '400' },
  label: { fontSize: 13, lineHeight: 16, letterSpacing: 0.2, fontWeight: '500' },
  micro: { fontSize: 11, lineHeight: 14, letterSpacing: 0.6, fontWeight: '600' },
} as const;

/** Fares and ETAs never reflow while the camera rolls. */
export const numeric = { fontVariant: ['tabular-nums' as const] };

/** Motion: short, eased out, never bounces. Camera-facing UI should feel
 *  settled within ~200ms so a take is never waiting on an animation. */
export const motion = {
  fast: 140,
  base: 200,
  slow: 320,
} as const;
