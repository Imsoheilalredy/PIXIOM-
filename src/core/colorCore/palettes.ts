import type { BuiltinPaletteId, ColorPalette } from './types';

/**
 * 3 curated built-in limited palettes for Stage 1 Color Core.
 * Each palette is ordered from darkest to lightest tone for deterministic luminance & error-diffusion mapping.
 */
export const BUILTIN_PALETTES: readonly ColorPalette[] = [
  {
    id: 'gameboy-dmg',
    name: 'DMG-01 Olive',
    description: '4-shade classic dot-matrix handheld green',
    colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  },
  {
    id: 'nordic-slate',
    name: 'Nordic Graphite',
    description: '6-tone architectural slate, glacier blue, and warm paper',
    colors: ['#0d1117', '#263244', '#4b6584', '#6ea8fe', '#c5d4e8', '#f2f0e6'],
  },
  {
    id: 'pico8-retro',
    name: 'PICO-8 Arcade',
    description: '16-color iconic fantasy console bitmap palette',
    colors: [
      '#000000',
      '#1d2b53',
      '#7e2553',
      '#008751',
      '#ab5236',
      '#5f574f',
      '#c2c3c7',
      '#fff1e8',
      '#ff004d',
      '#ffa300',
      '#ffec27',
      '#00e436',
      '#29adff',
      '#83769c',
      '#ff77a8',
      '#ffccaa',
    ],
  },
];

export function getBuiltinPalette(id: BuiltinPaletteId): ColorPalette {
  return BUILTIN_PALETTES.find((p) => p.id === id) ?? BUILTIN_PALETTES[0];
}
