import type {
  ChannelSeparationMode,
  ColorCoreConfig,
  ColorDistanceMetric,
  ColorMode,
  PaletteSource,
} from '../core/colorCore/types';
import type {
  AdaptiveGridConfig,
  PixelStructureMode,
  RegularGridConfig,
} from '../core/pixelStructureCore/types';
import { engineRegistry, type EngineConfigMap, type EngineId } from '../core/renderingCore';
import type { PixomStudioState } from './types';

export type PresetCategoryId =
  | 'color-riso'
  | 'bw-portrait'
  | 'retro'
  | 'crt-led'
  | 'cosmic'
  | 'print-exp'
  | 'saved';

export type PresetFilterId = 'all' | PresetCategoryId;

export interface PresetCategoryMeta {
  readonly id: PresetCategoryId;
  readonly label: string;
}

export const PRESET_CATEGORIES: readonly PresetCategoryMeta[] = [
  { id: 'color-riso', label: 'Color & Riso' },
  { id: 'bw-portrait', label: 'B&W Portrait' },
  { id: 'retro', label: 'Retro' },
  { id: 'crt-led', label: 'CRT & LED' },
  { id: 'cosmic', label: 'Cosmic' },
  { id: 'print-exp', label: 'Print & Exp' },
  { id: 'saved', label: 'Saved' },
] as const;

export interface PresetColorSpec {
  readonly mode: ColorMode;
  readonly paletteSource?: PaletteSource;
  readonly customColors?: readonly string[];
  readonly monochrome?: {
    readonly darkColor: string;
    readonly lightColor: string;
  };
  readonly extractCount?: number;
  readonly distanceMetric?: ColorDistanceMetric;
  readonly channel?: ChannelSeparationMode;
  readonly paletteLocked?: boolean;
}

export interface StudioPreset<TId extends EngineId = EngineId> {
  readonly id: string;
  readonly name: string;
  readonly category: PresetCategoryId;
  readonly builtIn: boolean;
  readonly gridMode: PixelStructureMode;
  readonly regular?: Partial<Omit<RegularGridConfig, 'mode'>>;
  readonly adaptive?: Partial<Omit<AdaptiveGridConfig, 'mode'>>;
  readonly engineId: TId;
  readonly engineParams: Partial<EngineConfigMap[TId]>;
  readonly color: PresetColorSpec;
  /** Preview hex swatches for card strip; empty/undefined triggers Auto Extract or Hardware badge */
  readonly previewSwatches?: readonly string[];
  /** Optional explicit badge label when no fixed hex swatches apply (e.g. Auto Extract, EGA 16) */
  readonly swatchBadgeLabel?: string;
  readonly createdAt?: number;
}

function definePreset<TId extends EngineId>(preset: StudioPreset<TId>): StudioPreset {
  return preset as unknown as StudioPreset;
}

/**
 * 35 curated, high-taste built-in PIXIOM Studio Presets across 6 editorial categories.
 */
export const BUILTIN_STUDIO_PRESETS: readonly StudioPreset[] = [
  // =========================================================================
  // A. Color Pop & Risograph (7)
  // =========================================================================
  definePreset({
    id: 'tokyo-riso-zine',
    name: 'Tokyo Riso Zine',
    category: 'color-riso',
    builtIn: true,
    gridMode: 'adaptive',
    adaptive: {
      minCellSize: 4,
      maxCellSize: 44,
      detailThreshold: 18,
      edgeSensitivity: 60,
      showCellBorders: false,
    },
    engineId: 'halftone-circle',
    engineParams: {
      angle: 22,
      dotScale: 1.05,
      minRadiusRatio: 0.08,
      maxRadiusRatio: 0.94,
      invert: false,
      colorMode: 'color-core',
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#F4F1DE', '#1D2D44', '#E63946'],
      distanceMetric: 'cie76',
      channel: 'rgb',
      paletteLocked: true,
    },
    previewSwatches: ['#F4F1DE', '#1D2D44', '#E63946'],
  }),

  definePreset({
    id: 'bauhaus-primary',
    name: 'Bauhaus Primary',
    category: 'color-riso',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 8 },
    engineId: 'halftone-square',
    engineParams: {
      rotationAngle: 45,
      fillScale: 0.92,
      contrast: 12,
      invert: false,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#F8F5EC', '#121212', '#D62828', '#003049', '#F77F00'],
      distanceMetric: 'cie76',
      channel: 'rgb',
      paletteLocked: true,
    },
    previewSwatches: ['#F8F5EC', '#121212', '#D62828', '#003049', '#F77F00'],
  }),

  definePreset({
    id: 'velvet-sunset-6-color',
    name: 'Velvet Sunset 6-Color',
    category: 'color-riso',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'floyd-steinberg',
    engineParams: {
      strength: 0.95,
      serpentine: true,
      levels: 4,
      brightness: 0,
      contrast: 10,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#14091E', '#3D1847', '#8F2D56', '#D84A5A', '#F49E4C', '#FBE7C6'],
      distanceMetric: 'cie76',
      channel: 'rgb',
      paletteLocked: true,
    },
    previewSwatches: ['#14091E', '#3D1847', '#8F2D56', '#D84A5A', '#F49E4C', '#FBE7C6'],
  }),

  definePreset({
    id: 'cobalt-and-tangerine',
    name: 'Cobalt & Tangerine',
    category: 'color-riso',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 5 },
    engineId: 'bayer',
    engineParams: {
      matrixSize: 8,
      spread: 0.85,
      levels: 3,
      brightness: 0,
      contrast: 14,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#0B132B', '#1C2541', '#FF6B35', '#FFF3E0'],
      distanceMetric: 'cie76',
      channel: 'rgb',
      paletteLocked: true,
    },
    previewSwatches: ['#0B132B', '#1C2541', '#FF6B35', '#FFF3E0'],
  }),

  definePreset({
    id: 'matcha-and-terracotta',
    name: 'Matcha & Terracotta',
    category: 'color-riso',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 5 },
    engineId: '2bit',
    engineParams: {
      gamma: 1.0,
      spread: 1.0,
      brightness: 0,
      contrast: 10,
      invert: false,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#1B261D', '#52796F', '#E07A5F', '#F4F1DE'],
      distanceMetric: 'cie76',
      channel: 'rgb',
      paletteLocked: true,
    },
    previewSwatches: ['#1B261D', '#52796F', '#E07A5F', '#F4F1DE'],
  }),

  definePreset({
    id: 'acid-lime-brutalism',
    name: 'Acid Lime Brutalism',
    category: 'color-riso',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'atkinson',
    engineParams: {
      strength: 1.0,
      serpentine: true,
      levels: 2,
      contrast: 22,
      bias: 0,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#0A0D0A', '#CCFF00'],
      monochrome: { darkColor: '#0A0D0A', lightColor: '#CCFF00' },
      distanceMetric: 'cie76',
      channel: 'rgb',
      paletteLocked: true,
    },
    previewSwatches: ['#0A0D0A', '#CCFF00'],
  }),

  definePreset({
    id: 'cyber-magenta-duotone',
    name: 'Cyber Magenta Duotone',
    category: 'color-riso',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'blue-noise',
    engineParams: {
      strength: 0.9,
      scale: 1,
      bias: 0,
      levels: 3,
      contrast: 14,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#090414', '#FF2A85', '#FFD6E8'],
      distanceMetric: 'cie76',
      channel: 'rgb',
      paletteLocked: true,
    },
    previewSwatches: ['#090414', '#FF2A85', '#FFD6E8'],
  }),

  // =========================================================================
  // B. Editorial B&W & Portraits (6)
  // =========================================================================
  definePreset({
    id: 'macintosh-silk',
    name: 'Macintosh Silk',
    category: 'bw-portrait',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 3 },
    engineId: 'atkinson',
    engineParams: {
      strength: 1.0,
      serpentine: true,
      levels: 2,
      contrast: 28,
      bias: 4,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#141210', lightColor: '#F4EFE6' },
      customColors: ['#141210', '#F4EFE6'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#141210', '#F4EFE6'],
  }),

  definePreset({
    id: 'darkroom-silver',
    name: 'Darkroom Silver',
    category: 'bw-portrait',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 3 },
    engineId: 'blue-noise',
    engineParams: {
      strength: 0.85,
      scale: 1,
      bias: 0,
      levels: 2,
      contrast: 16,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#0D1117', lightColor: '#E8ECF1' },
      customColors: ['#0D1117', '#E8ECF1'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#0D1117', '#E8ECF1'],
  }),

  definePreset({
    id: 'obra-dinn-nocturne',
    name: 'Obra Dinn Nocturne',
    category: 'bw-portrait',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 3 },
    engineId: 'atkinson',
    engineParams: {
      strength: 1.0,
      serpentine: false,
      levels: 2,
      contrast: 24,
      bias: 22,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#0B0E11', lightColor: '#D8E2DC' },
      customColors: ['#0B0E11', '#D8E2DC'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#0B0E11', '#D8E2DC'],
  }),

  definePreset({
    id: 'quadtree-avant-garde',
    name: 'Quadtree Avant-Garde',
    category: 'bw-portrait',
    builtIn: true,
    gridMode: 'adaptive',
    adaptive: {
      minCellSize: 2,
      maxCellSize: 20,
      detailThreshold: 14,
      edgeSensitivity: 88,
      showCellBorders: false,
    },
    engineId: 'bayer',
    engineParams: {
      matrixSize: 4,
      spread: 0.9,
      levels: 2,
      brightness: 0,
      contrast: 18,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#111111', lightColor: '#F7F5F0' },
      customColors: ['#111111', '#F7F5F0'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#111111', '#F7F5F0'],
  }),

  definePreset({
    id: 'zine-4-tone-charcoal',
    name: 'Zine 4-Tone Charcoal',
    category: 'bw-portrait',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: '2bit',
    engineParams: {
      gamma: 1.05,
      spread: 1.05,
      brightness: 0,
      contrast: 12,
      invert: false,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#0F0F12', '#4F4B52', '#A8A29E', '#F5F2EB'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#0F0F12', '#4F4B52', '#A8A29E', '#F5F2EB'],
  }),

  definePreset({
    id: 'blue-channel-drama',
    name: 'Blue Channel Drama',
    category: 'bw-portrait',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 3 },
    engineId: 'atkinson',
    engineParams: {
      strength: 1.0,
      serpentine: true,
      levels: 2,
      contrast: 22,
      bias: 0,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#0E0E10', lightColor: '#F3F2EE' },
      customColors: ['#0E0E10', '#F3F2EE'],
      channel: 'blue',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#0E0E10', '#F3F2EE'],
  }),

  // =========================================================================
  // C. Retro Hardware & Console (6)
  // =========================================================================
  definePreset({
    id: 'dmg-olive-pocket',
    name: 'DMG Olive Pocket',
    category: 'retro',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: '2bit',
    engineParams: {
      gamma: 1.0,
      spread: 1.0,
      brightness: 2,
      contrast: 10,
      invert: false,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#0F380F', '#306230', '#8BAC0F', '#9BBC0F'],
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#0F380F', '#306230', '#8BAC0F', '#9BBC0F'],
  }),

  definePreset({
    id: 'ibm-cga-cyber',
    name: 'IBM CGA Cyber',
    category: 'retro',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'cga',
    engineParams: {
      palette: 'p1-high',
      backgroundIndex: 0,
      chromaWeight: 1.15,
      brightness: 0,
      contrast: 10,
    },
    color: {
      mode: 'full',
      channel: 'rgb',
      distanceMetric: 'weighted-rgb',
      paletteLocked: false,
    },
    previewSwatches: ['#000000', '#55FFFF', '#FF55FF', '#FFFFFF'],
  }),

  definePreset({
    id: 'ibm-cga-warm-retro',
    name: 'IBM CGA Warm Retro',
    category: 'retro',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'cga',
    engineParams: {
      palette: 'p0-high',
      backgroundIndex: 0,
      chromaWeight: 1.15,
      brightness: 0,
      contrast: 10,
    },
    color: {
      mode: 'full',
      channel: 'rgb',
      distanceMetric: 'weighted-rgb',
      paletteLocked: false,
    },
    previewSwatches: ['#000000', '#55FF55', '#FF5555', '#FFFF55'],
  }),

  definePreset({
    id: 'ega-16-color-studio',
    name: 'EGA 16-Color Studio',
    category: 'retro',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'ega',
    engineParams: {
      paletteMode: 'optimal-16-of-64',
      contrast: 12,
      saturation: 28,
      brightness: 0,
    },
    color: {
      mode: 'full',
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: false,
    },
    swatchBadgeLabel: 'Auto Extract · EGA 16',
  }),

  definePreset({
    id: 'c64-block-mosaic',
    name: 'C64 Block Mosaic',
    category: 'retro',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 6 },
    engineId: 'block-character',
    engineParams: {
      blockSet: 'quadrant-2x2',
      subCellContrast: 16,
      threshold: 128,
      invert: false,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: [
        '#1A1914',
        '#3B3355',
        '#4F7CAC',
        '#68A691',
        '#B56576',
        '#E56B6F',
        '#EAAC8B',
        '#F2EFE9',
      ],
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: [
      '#1A1914',
      '#3B3355',
      '#4F7CAC',
      '#68A691',
      '#B56576',
      '#E56B6F',
      '#EAAC8B',
      '#F2EFE9',
    ],
  }),

  definePreset({
    id: '16-bit-framebuffer',
    name: '16-Bit Framebuffer',
    category: 'retro',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'low-res',
    engineParams: {
      bitDepth: 3,
      chromaSubsampling: '4:2:0',
      gridSeam: 18,
      contrast: 8,
    },
    color: {
      mode: 'full',
      channel: 'rgb',
      distanceMetric: 'weighted-rgb',
      paletteLocked: false,
    },
    swatchBadgeLabel: '3-Bit RGB · 4:2:0',
  }),

  // =========================================================================
  // D. CRT, LED & Display Optics (6)
  // =========================================================================
  definePreset({
    id: 'trinitron-aperture-grille',
    name: 'Trinitron Aperture Grille',
    category: 'crt-led',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 5 },
    engineId: 'phosphor-grid',
    engineParams: {
      layout: 'aperture-grille',
      subpixelGap: 0.14,
      brightnessBoost: 1.95,
      blackMaskContrast: 72,
    },
    color: {
      mode: 'palette',
      paletteSource: 'extracted',
      extractCount: 12,
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: false,
    },
    swatchBadgeLabel: 'Auto Extract · 12',
  }),

  definePreset({
    id: 'arcade-shadow-mask',
    name: 'Arcade Shadow Mask',
    category: 'crt-led',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 6 },
    engineId: 'phosphor-grid',
    engineParams: {
      layout: 'shadow-mask',
      subpixelGap: 0.2,
      brightnessBoost: 1.85,
      blackMaskContrast: 92,
    },
    color: {
      mode: 'palette',
      paletteSource: 'extracted',
      extractCount: 12,
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: false,
    },
    swatchBadgeLabel: 'Auto Extract · 12',
  }),

  definePreset({
    id: 'p31-green-terminal',
    name: 'P31 Green Terminal',
    category: 'crt-led',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'scanline',
    engineParams: {
      density: 0.72,
      beamModulation: 58,
      glow: 48,
      tint: 'green-p31',
      contrast: 18,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#020A04', lightColor: '#33FF66' },
      customColors: ['#020A04', '#33FF66'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#020A04', '#33FF66'],
  }),

  definePreset({
    id: 'amber-monochrome-crt',
    name: 'Amber Monochrome CRT',
    category: 'crt-led',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'scanline',
    engineParams: {
      density: 0.74,
      beamModulation: 55,
      glow: 46,
      tint: 'amber-p3',
      contrast: 16,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#0C0600', lightColor: '#FFB000' },
      customColors: ['#0C0600', '#FFB000'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#0C0600', '#FFB000'],
  }),

  definePreset({
    id: 'times-square-led-wall',
    name: 'Times Square LED Wall',
    category: 'crt-led',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 7 },
    engineId: 'led-matrix',
    engineParams: {
      gap: 0.24,
      shape: 'circle',
      glow: 82,
      panelBrightness: 6,
      contrast: 14,
    },
    color: {
      mode: 'palette',
      paletteSource: 'extracted',
      extractCount: 16,
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: false,
    },
    swatchBadgeLabel: 'Auto Extract · 16',
  }),

  definePreset({
    id: 'oled-subpixel-macro',
    name: 'OLED Subpixel Macro',
    category: 'crt-led',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 5 },
    engineId: 'phosphor-grid',
    engineParams: {
      layout: 'slot-mask',
      subpixelGap: 0.08,
      brightnessBoost: 1.7,
      blackMaskContrast: 86,
    },
    color: {
      mode: 'palette',
      paletteSource: 'extracted',
      extractCount: 16,
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: false,
    },
    swatchBadgeLabel: 'Auto Extract · 16',
  }),

  // =========================================================================
  // E. Cosmic, Sci-Fi & Telemetry (5)
  // =========================================================================
  definePreset({
    id: 'event-horizon-grain',
    name: 'Event Horizon Grain',
    category: 'cosmic',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'blue-noise',
    engineParams: {
      strength: 0.92,
      scale: 1,
      bias: -4,
      levels: 4,
      contrast: 18,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#000000', '#2B1B3B', '#C98DA8', '#FFF5EB'],
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#000000', '#2B1B3B', '#C98DA8', '#FFF5EB'],
  }),

  definePreset({
    id: 'observatory-radar-map',
    name: 'Observatory Radar Map',
    category: 'cosmic',
    builtIn: true,
    gridMode: 'adaptive',
    adaptive: {
      minCellSize: 2,
      maxCellSize: 64,
      detailThreshold: 18,
      edgeSensitivity: 68,
      showCellBorders: true,
    },
    engineId: 'led-matrix',
    engineParams: {
      gap: 0.18,
      shape: 'rounded-square',
      glow: 58,
      panelBrightness: 4,
      contrast: 16,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#000000', '#0D1B4C', '#1E88E5', '#64FFDA', '#FFFFFF'],
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#000000', '#0D1B4C', '#1E88E5', '#64FFDA', '#FFFFFF'],
  }),

  definePreset({
    id: 'comet-tail-lab-split',
    name: 'Comet Tail Lab-Split',
    category: 'cosmic',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'atkinson',
    engineParams: {
      strength: 0.96,
      serpentine: true,
      levels: 4,
      contrast: 16,
      bias: 0,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#04040C', '#1F6BFF', '#E0569C', '#63FFF3'],
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#04040C', '#1F6BFF', '#E0569C', '#63FFF3'],
  }),

  definePreset({
    id: 'deep-space-blueprint',
    name: 'Deep Space Blueprint',
    category: 'cosmic',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'bayer',
    engineParams: {
      matrixSize: 8,
      spread: 0.88,
      levels: 3,
      brightness: 0,
      contrast: 16,
    },
    color: {
      mode: 'palette',
      paletteSource: 'custom',
      customColors: ['#040B1A', '#38BDF8', '#E0F2FE'],
      channel: 'rgb',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#040B1A', '#38BDF8', '#E0F2FE'],
  }),

  definePreset({
    id: 'inverted-star-atlas',
    name: 'Inverted Star Atlas',
    category: 'cosmic',
    builtIn: true,
    gridMode: 'adaptive',
    adaptive: {
      minCellSize: 2,
      maxCellSize: 48,
      detailThreshold: 16,
      edgeSensitivity: 64,
      showCellBorders: false,
    },
    engineId: 'stipple',
    engineParams: {
      density: 72,
      dotRadius: 1.25,
      sizeVariation: 'tone-weighted',
      gamma: 1.0,
      contrast: 16,
      invert: true,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#111827', lightColor: '#F4F1EA' },
      customColors: ['#F4F1EA', '#111827'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#F4F1EA', '#111827'],
  }),

  // =========================================================================
  // F. Vector, Print & Experimental (5)
  // =========================================================================
  definePreset({
    id: 'banknote-engraving',
    name: 'Banknote Engraving',
    category: 'print-exp',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 6 },
    engineId: 'crosshatch',
    engineParams: {
      levels: 5,
      baseAngle: 35,
      lineWeight: 1.05,
      spacing: 1.0,
      jitter: 22,
      invert: false,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#132A13', lightColor: '#ECF39E' },
      customColors: ['#ECF39E', '#132A13'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#ECF39E', '#132A13'],
  }),

  definePreset({
    id: 'architectural-rapidograph',
    name: 'Architectural Rapidograph',
    category: 'print-exp',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 6 },
    engineId: 'crosshatch',
    engineParams: {
      levels: 3,
      baseAngle: 45,
      lineWeight: 0.95,
      spacing: 1.05,
      jitter: 0,
      invert: false,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#0F172A', lightColor: '#FFFFFF' },
      customColors: ['#FFFFFF', '#0F172A'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#FFFFFF', '#0F172A'],
  }),

  definePreset({
    id: 'botanical-stipple-plate',
    name: 'Botanical Stipple Plate',
    category: 'print-exp',
    builtIn: true,
    gridMode: 'adaptive',
    adaptive: {
      minCellSize: 3,
      maxCellSize: 28,
      detailThreshold: 16,
      edgeSensitivity: 62,
      showCellBorders: false,
    },
    engineId: 'stipple',
    engineParams: {
      density: 78,
      dotRadius: 1.2,
      sizeVariation: 'tone-weighted',
      gamma: 1.05,
      contrast: 12,
      invert: false,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#1E1B18', lightColor: '#FAF8F2' },
      customColors: ['#FAF8F2', '#1E1B18'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#FAF8F2', '#1E1B18'],
  }),

  definePreset({
    id: 'convenience-receipt',
    name: 'Convenience Receipt',
    category: 'print-exp',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 3 },
    engineId: 'thermal-print',
    engineParams: {
      heatThreshold: 132,
      burnIntensity: 78,
      paperTone: 'bright-white',
      inkDarkness: 92,
      grain: 34,
    },
    color: {
      mode: 'full',
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: false,
    },
    previewSwatches: ['#F8FAFC', '#1E242B'],
  }),

  definePreset({
    id: 'archived-fax-1994',
    name: 'Archived Fax 1994',
    category: 'print-exp',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'thermal-print',
    engineParams: {
      heatThreshold: 146,
      burnIntensity: 68,
      paperTone: 'aged-thermal',
      inkDarkness: 96,
      grain: 52,
    },
    color: {
      mode: 'full',
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: false,
    },
    previewSwatches: ['#E7DEC8', '#221E1A'],
  }),

  // =========================================================================
  // PATTERN BITMAP SHOWCASE PRESETS (+6 -> 41 Built-In Studio Presets Total)
  // =========================================================================
  definePreset({
    id: 'y2k-plus-grid',
    name: 'Y2K Plus Grid',
    category: 'color-riso',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 7 },
    engineId: 'pattern-bitmap',
    engineParams: {
      pattern: 'plus-cross',
      scale: 1.0,
      angle: 0,
      contrast: 18,
      gamma: 0.95,
      thresholdBias: 4,
      minStroke: 0.1,
      maxStroke: 0.88,
      invert: true,
      crispEdges: true,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#0C0D10', lightColor: '#E9FF70' },
      customColors: ['#0C0D10', '#E9FF70'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#0C0D10', '#E9FF70'],
  }),

  definePreset({
    id: 'manga-sparkle-star',
    name: 'Manga Sparkle Star',
    category: 'bw-portrait',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 8 },
    engineId: 'pattern-bitmap',
    engineParams: {
      pattern: 'diamond-star',
      scale: 1.0,
      angle: 0,
      contrast: 16,
      gamma: 1.0,
      thresholdBias: 2,
      invert: false,
      crispEdges: false,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#121116', lightColor: '#F8F5EE' },
      customColors: ['#F8F5EE', '#121116'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#F8F5EE', '#121116'],
  }),

  definePreset({
    id: 'engraved-sine-portrait',
    name: 'Engraved Sine Portrait',
    category: 'bw-portrait',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 5 },
    engineId: 'pattern-bitmap',
    engineParams: {
      pattern: 'wave-line',
      scale: 1.0,
      angle: 0,
      contrast: 14,
      gamma: 1.05,
      thresholdBias: 0,
      minStroke: 0.08,
      maxStroke: 0.84,
      waveFrequency: 1.5,
      waveAmplitude: 0.48,
      invert: false,
      crispEdges: false,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#171412', lightColor: '#F2EAE0' },
      customColors: ['#F2EAE0', '#171412'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#F2EAE0', '#171412'],
  }),

  definePreset({
    id: 'radial-focus',
    name: 'Radial Focus',
    category: 'cosmic',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 5 },
    engineId: 'pattern-bitmap',
    engineParams: {
      pattern: 'concentric',
      scale: 1.0,
      contrast: 16,
      gamma: 0.95,
      thresholdBias: 2,
      minStroke: 0.08,
      maxStroke: 0.86,
      centerX: 50,
      centerY: 40,
      invert: true,
      crispEdges: false,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#0B0E17', lightColor: '#D8F3FF' },
      customColors: ['#0B0E17', '#D8F3FF'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#0B0E17', '#D8F3FF'],
  }),

  definePreset({
    id: 'macpaint-weave',
    name: 'MacPaint Weave',
    category: 'retro',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 4 },
    engineId: 'pattern-bitmap',
    engineParams: {
      pattern: 'basketweave',
      scale: 1.0,
      contrast: 14,
      gamma: 1.0,
      thresholdBias: 0,
      invert: false,
      crispEdges: true,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#111111', lightColor: '#EFECE6' },
      customColors: ['#EFECE6', '#111111'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#EFECE6', '#111111'],
  }),

  definePreset({
    id: 'newsprint-screentone',
    name: 'Newsprint Screentone',
    category: 'print-exp',
    builtIn: true,
    gridMode: 'regular',
    regular: { sizingMode: 'pixelSize', pixelSize: 3 },
    engineId: 'pattern-bitmap',
    engineParams: {
      pattern: 'cluster-dot',
      scale: 1.0,
      clusterSize: 8,
      contrast: 15,
      gamma: 1.02,
      thresholdBias: 0,
      invert: false,
      crispEdges: true,
    },
    color: {
      mode: 'monochrome',
      monochrome: { darkColor: '#1A1918', lightColor: '#EFE7D6' },
      customColors: ['#EFE7D6', '#1A1918'],
      channel: 'luminance',
      distanceMetric: 'cie76',
      paletteLocked: true,
    },
    previewSwatches: ['#EFE7D6', '#1A1918'],
  }),
];

const CUSTOM_PRESETS_STORAGE_KEY = 'pixiom_custom_studio_presets_v1';
const VALID_ENGINE_IDS = new Set<string>(engineRegistry.list().map((e) => e.id));

export function loadCustomPresets(): StudioPreset[] {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StudioPreset =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.engineId === 'string' &&
        VALID_ENGINE_IDS.has(item.engineId) &&
        (item.gridMode === 'regular' || item.gridMode === 'adaptive') &&
        Boolean(item.color)
    );
  } catch {
    return [];
  }
}

function persistCustomPresets(list: readonly StudioPreset[]): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function createPresetFromStudioState(name: string, state: PixomStudioState): StudioPreset {
  const trimmed = name.trim() || 'Untitled Studio Preset';
  const engineId = state.activeEngine;
  const gridMode = state.structure.activeMode;

  let previewSwatches: string[] | undefined;
  let swatchBadgeLabel: string | undefined;

  if (state.color.mode === 'monochrome') {
    previewSwatches = [state.color.monochrome.darkColor, state.color.monochrome.lightColor];
  } else if (state.color.mode === 'palette') {
    if (state.color.paletteSource === 'custom' && state.color.customColors.length > 0) {
      previewSwatches = [...state.color.customColors];
    } else if (state.color.paletteSource === 'extracted') {
      previewSwatches =
        state.color.extractedColors.length > 0 ? [...state.color.extractedColors] : undefined;
      swatchBadgeLabel = `Auto Extract · ${state.color.extractCount}`;
    } else {
      swatchBadgeLabel = 'Built-in Palette';
    }
  } else {
    swatchBadgeLabel = 'Full Color';
  }

  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed,
    category: 'saved',
    builtIn: false,
    gridMode,
    regular: {
      sizingMode: state.structure.regular.sizingMode,
      pixelSize: state.structure.regular.pixelSize,
      targetWidth: state.structure.regular.targetWidth,
    },
    adaptive: {
      minCellSize: state.structure.adaptive.minCellSize,
      maxCellSize: state.structure.adaptive.maxCellSize,
      detailThreshold: state.structure.adaptive.detailThreshold,
      edgeSensitivity: state.structure.adaptive.edgeSensitivity,
      showCellBorders: state.structure.adaptive.showCellBorders,
    },
    engineId,
    engineParams: { ...state.engines[engineId] },
    color: {
      mode: state.color.mode,
      paletteSource: state.color.paletteSource,
      customColors: [...state.color.customColors],
      monochrome: { ...state.color.monochrome },
      extractCount: state.color.extractCount,
      distanceMetric: state.color.distanceMetric,
      channel: state.color.channel,
      paletteLocked: state.color.paletteLocked,
    },
    previewSwatches,
    swatchBadgeLabel,
    createdAt: Date.now(),
  };
}

export function saveCustomPreset(preset: StudioPreset): StudioPreset[] {
  const existing = loadCustomPresets();
  const next = [preset, ...existing.filter((p) => p.id !== preset.id)].slice(0, 48);
  persistCustomPresets(next);
  return next;
}

export function deleteCustomPreset(presetId: string): StudioPreset[] {
  const next = loadCustomPresets().filter((p) => p.id !== presetId);
  persistCustomPresets(next);
  return next;
}

/**
 * Applies a StudioPreset cleanly onto the studio state:
 * Configures Pixel Structure (Regular or Adaptive + parameters), Active Engine + engine params,
 * and Color Core (mode, palette, quantization metric, channel separation, palette lock),
 * strictly preserving mediaMode, segmentation state (never triggers segmentation), and video settings.
 */
export function applyPresetToStudioState(
  prev: PixomStudioState,
  preset: StudioPreset,
  freshExtractedColors?: readonly string[]
): PixomStudioState {
  const engine = engineRegistry.get(preset.engineId);
  const baseEngineConfig = engine.createDefaultConfig();
  const mergedEngineConfig = engine.validateConfig({
    ...baseEngineConfig,
    ...preset.engineParams,
  } as never);

  const nextRegular: RegularGridConfig = {
    ...prev.structure.regular,
    mode: 'regular',
    sizingMode: preset.regular?.sizingMode ?? 'pixelSize',
    pixelSize: preset.regular?.pixelSize ?? prev.structure.regular.pixelSize,
    targetWidth: preset.regular?.targetWidth ?? prev.structure.regular.targetWidth,
  };

  const nextAdaptive: AdaptiveGridConfig = {
    ...prev.structure.adaptive,
    mode: 'adaptive',
    minCellSize: preset.adaptive?.minCellSize ?? prev.structure.adaptive.minCellSize,
    maxCellSize: preset.adaptive?.maxCellSize ?? prev.structure.adaptive.maxCellSize,
    detailThreshold: preset.adaptive?.detailThreshold ?? prev.structure.adaptive.detailThreshold,
    edgeSensitivity: preset.adaptive?.edgeSensitivity ?? prev.structure.adaptive.edgeSensitivity,
    showCellBorders: preset.adaptive?.showCellBorders ?? false,
  };

  const nextColor: ColorCoreConfig = {
    ...prev.color,
    mode: preset.color.mode,
    paletteSource: preset.color.paletteSource ?? prev.color.paletteSource,
    customColors:
      preset.color.customColors && preset.color.customColors.length >= 2
        ? [...preset.color.customColors]
        : prev.color.customColors,
    monochrome: preset.color.monochrome
      ? { ...preset.color.monochrome }
      : prev.color.monochrome,
    extractCount: preset.color.extractCount ?? prev.color.extractCount,
    extractedColors:
      freshExtractedColors && freshExtractedColors.length >= 2
        ? [...freshExtractedColors]
        : prev.color.extractedColors,
    activeCustomPaletteId: null,
    channel: preset.color.channel ?? 'rgb',
    distanceMetric: preset.color.distanceMetric ?? 'cie76',
    paletteLocked: preset.color.paletteLocked ?? false,
  };

  return {
    ...prev,
    activeEngine: preset.engineId,
    engines: {
      ...prev.engines,
      [preset.engineId]: mergedEngineConfig,
    },
    structure: {
      activeMode: preset.gridMode,
      regular: nextRegular,
      adaptive: nextAdaptive,
    },
    color: nextColor,
  };
}
