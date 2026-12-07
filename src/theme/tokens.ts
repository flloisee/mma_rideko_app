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
  glass: string;
  glassStrong: string;
  glassEdge: string;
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
  glass: 'rgba(14,19,22,0.88)',
  glassStrong: 'rgba(14,19,22,0.94)',
  glassEdge: 'rgba(238,242,241,0.10)',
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
  glass: 'rgba(255,255,255,0.88)',
  glassStrong: 'rgba(255,255,255,0.94)',
  glassEdge: 'rgba(255,255,255,0.75)',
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
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

/** System faces only: SF Pro on iOS, Roboto on Android. Both are free and
 *  already hinted at small sizes, which a bundled webfont is not. */
export const font = {
  regular: Platform.select({ ios: 'System', default: 'sans-serif' }) as string,
  medium: Platform.select({ ios: 'System', default: 'sans-serif-medium' }) as string,
} as const;

export const type = {
  hero: { fontSize: 44, lineHeight: 46, letterSpacing: -1.0, fontWeight: '600' },
  display: { fontSize: 32, lineHeight: 36, letterSpacing: -0.6, fontWeight: '600' },
  title: { fontSize: 26, lineHeight: 32, letterSpacing: -0.4, fontWeight: '600' },
  head: { fontSize: 20, lineHeight: 26, letterSpacing: 0, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 22, letterSpacing: 0, fontWeight: '400' },
  label: { fontSize: 13, lineHeight: 18, letterSpacing: 0.15, fontWeight: '500' },
  micro: { fontSize: 11, lineHeight: 16, letterSpacing: 0.2, fontWeight: '500' },
} as const;

/** Fares and ETAs never reflow while the camera rolls. */
export const numeric = { fontVariant: ['tabular-nums' as const] };

/** Critically damped spring for UI transitions; never bounces on menus/sheets. */
export const spring = {
  snappy: { damping: 28, stiffness: 360, mass: 0.85 },
  sheet: { damping: 30, stiffness: 280, mass: 1 },
  tactile: { damping: 22, stiffness: 320, mass: 0.85 },
} as const;

export const motion = {
  fast: 140,
  base: 200,
  slow: 320,
} as const;
