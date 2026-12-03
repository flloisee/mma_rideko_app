import { useApp } from '../store/useApp';
import { day, night, type Palette } from './tokens';

export function usePalette(): Palette {
  return useApp((s) => s.palette) === 'day' ? day : night;
}

export * from './tokens';
