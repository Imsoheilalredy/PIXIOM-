import type { ColorCoreConfig } from '../colorCore/types';
import type { PixelStructureResult } from '../pixelStructureCore/types';

export type EngineFamilyId =
  | 'classic-bitmap'
  | 'dithering'
  | 'pattern'
  | 'display'
  | 'experimental';

/** All 19 rendering engines implemented across all 5 families */
export type EngineId =
  | 'one-bit'
  | '2bit'
  | 'pattern-bitmap'
  | 'cga'
  | 'ega'
  | 'floyd-steinberg'
  | 'atkinson'
  | 'bayer'
  | 'blue-noise'
  | 'halftone-circle'
  | 'halftone-square'
  | 'crosshatch'
  | 'stipple'
  | 'led-matrix'
  | 'scanline'
  | 'phosphor-grid'
  | 'block-character'
  | 'thermal-print'
  | 'low-res';

export interface OneBitConfig {
  threshold: number;
  autoOtsu: boolean;
  invert: boolean;
  brightness: number;
  contrast: number;
  rgbChannelMode: boolean;
}

export interface TwoBitConfig {
  gamma: number;
  spread: number;
  brightness: number;
  contrast: number;
  invert: boolean;
}

export type PatternBitmapMode =
  | 'line-screen'
  | 'wave-line'
  | 'concentric'
  | 'plus-cross'
  | 'hollow-ring'
  | 'diamond-star'
  | 'cluster-dot'
  | 'basketweave'
  | 'chevron'
  | 'hex-lattice';

export type ClusterMatrixSize = 4 | 8;

export interface PatternBitmapConfig {
  /** Selected procedural / matrix bitmap pattern */
  pattern: PatternBitmapMode;
  /** Pattern scale / spacing multiplier relative to grid cell size [0.5..2.5] */
  scale: number;
  /** Orientation angle in degrees [0..180] for directional patterns */
  angle: number;
  /** Pre-pattern tonal contrast [-100..100] */
  contrast: number;
  /** Tone gamma curve [0.4..2.4] */
  gamma: number;
  /** Threshold / tonal density bias [-50..50] */
  thresholdBias: number;
  /** Minimum stroke / feature weight ratio [0.0..0.45] */
  minStroke: number;
  /** Maximum stroke / feature weight ratio [0.35..1.0] */
  maxStroke: number;
  /** Wave / chevron frequency multiplier [0.5..4.0] */
  waveFrequency: number;
  /** Wave / chevron amplitude ratio [0.05..1.0] */
  waveAmplitude: number;
  /** Concentric focal point X percentage [0..100] */
  centerX: number;
  /** Concentric focal point Y percentage [0..100] */
  centerY: number;
  /** Clustered-dot ordered dither matrix dimension (4x4 or 8x8) */
  clusterSize: ClusterMatrixSize;
  /** Invert ink vs paper polarity */
  invert: boolean;
  /** Crisp 1-Bit pixel-snapped edges vs Smooth Anti-Aliased editorial curves */
  crispEdges: boolean;
}

export type CgaPalettePreset =
  | 'p0-low'
  | 'p0-high'
  | 'p1-low'
  | 'p1-high'
  | 'mode5-low'
  | 'mode5-high';

export interface CgaConfig {
  palette: CgaPalettePreset;
  backgroundIndex: number;
  chromaWeight: number;
  brightness: number;
  contrast: number;
}

export type EgaPaletteMode = 'standard-16' | 'optimal-16-of-64';

export interface EgaConfig {
  paletteMode: EgaPaletteMode;
  contrast: number;
  saturation: number;
  brightness: number;
}

export interface FloydSteinbergConfig {
  strength: number;
  serpentine: boolean;
  levels: number;
  brightness: number;
  contrast: number;
}

export interface AtkinsonConfig {
  strength: number;
  serpentine: boolean;
  levels: number;
  contrast: number;
  bias: number;
}

export type BayerMatrixSize = 2 | 4 | 8 | 16;

export interface BayerConfig {
  matrixSize: BayerMatrixSize;
  spread: number;
  levels: number;
  brightness: number;
  contrast: number;
}

export interface BlueNoiseConfig {
  strength: number;
  scale: number;
  bias: number;
  levels: number;
  contrast: number;
}

export type HalftoneColorMode = 'ink-on-paper' | 'color-core';

export interface HalftoneCircleConfig {
  angle: number;
  dotScale: number;
  minRadiusRatio: number;
  maxRadiusRatio: number;
  invert: boolean;
  colorMode: HalftoneColorMode;
}

export interface HalftoneSquareConfig {
  rotationAngle: number;
  fillScale: number;
  contrast: number;
  invert: boolean;
}

export interface CrosshatchConfig {
  levels: number;
  baseAngle: number;
  lineWeight: number;
  spacing: number;
  jitter: number;
  invert: boolean;
}

export type StippleSizeVariation = 'fixed' | 'tone-weighted';

export interface StippleConfig {
  density: number;
  dotRadius: number;
  sizeVariation: StippleSizeVariation;
  gamma: number;
  contrast: number;
  invert: boolean;
}

export type LedDiodeShape = 'circle' | 'rounded-square';

export interface LedMatrixConfig {
  /** Dark bezel gap fraction around each diode [0.08..0.55] */
  gap: number;
  /** Physical LED diode silhouette */
  shape: LedDiodeShape;
  /** Bloom/glow intensity [0..100] */
  glow: number;
  /** Dark LED housing surface brightness [0..25] */
  panelBrightness: number;
  /** Pre-display contrast [-100..100] */
  contrast: number;
}

export type ScanlineTint = 'color-core' | 'green-p31' | 'amber-p3' | 'ice-blue';

export interface ScanlineConfig {
  /** Active scanline vertical fill fraction [0.3..0.95] */
  density: number;
  /** Beam vertical thickness modulation by luminance [0..100] */
  beamModulation: number;
  /** Subtle CRT horizontal bloom intensity [0..100] */
  glow: number;
  /** CRT phosphor tint or Color Core sync */
  tint: ScanlineTint;
  /** Pre-scanline contrast [-100..100] */
  contrast: number;
}

export type PhosphorMaskLayout = 'aperture-grille' | 'shadow-mask' | 'slot-mask';

export interface PhosphorGridConfig {
  /** Physical CRT RGB mask geometry */
  layout: PhosphorMaskLayout;
  /** Black aperture/mask gap between RGB subpixels [0.05..0.40] */
  subpixelGap: number;
  /** Phosphor luminance compensation boost [1.0..2.2] */
  brightnessBoost: number;
  /** Black mask backing darkness/contrast [0..100] */
  blackMaskContrast: number;
}

export type BlockCharacterSet = 'quadrant-2x2' | 'half-blocks' | 'shade-blocks';

export interface BlockCharacterConfig {
  /** Retro teletext / PETSCII / ANSI geometric block set */
  blockSet: BlockCharacterSet;
  /** Sub-cell contrast boost [-100..100] */
  subCellContrast: number;
  /** Luminance activation threshold [20..235] */
  threshold: number;
  /** Invert foreground / background block polarity */
  invert: boolean;
}

export type ThermalPaperTone = 'bright-white' | 'warm-receipt' | 'aged-thermal';

export interface ThermalPrintConfig {
  /** Printhead thermal activation threshold [20..235] */
  heatThreshold: number;
  /** Heat accumulation & downward thermal bleed/smear [0..100] */
  burnIntensity: number;
  /** Physical thermal paper stock tint */
  paperTone: ThermalPaperTone;
  /** Carbon / leuco-dye ink darkness [30..100] */
  inkDarkness: number;
  /** Subtle thermal paper fiber grain [0..100] */
  grain: number;
}

export type ChromaSubsamplingMode = 'none' | '4:2:2' | '4:2:0' | '4:1:1';

export interface LowResConfig {
  /** Hardware framebuffer bit-depth per RGB channel [1..5] */
  bitDepth: number;
  /** YCbCr chroma subsampling block mode */
  chromaSubsampling: ChromaSubsamplingMode;
  /** Optional subtle pixel-grid seam line strength [0..60] */
  gridSeam: number;
  /** Pre-posterization contrast [-100..100] */
  contrast: number;
}

export interface EngineConfigMap {
  'one-bit': OneBitConfig;
  '2bit': TwoBitConfig;
  'pattern-bitmap': PatternBitmapConfig;
  cga: CgaConfig;
  ega: EgaConfig;
  'floyd-steinberg': FloydSteinbergConfig;
  atkinson: AtkinsonConfig;
  bayer: BayerConfig;
  'blue-noise': BlueNoiseConfig;
  'halftone-circle': HalftoneCircleConfig;
  'halftone-square': HalftoneSquareConfig;
  crosshatch: CrosshatchConfig;
  stipple: StippleConfig;
  'led-matrix': LedMatrixConfig;
  scanline: ScanlineConfig;
  'phosphor-grid': PhosphorGridConfig;
  'block-character': BlockCharacterConfig;
  'thermal-print': ThermalPrintConfig;
  'low-res': LowResConfig;
}

export interface RenderedAdaptiveCell {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/**
 * Structured geometric vector primitives emitted by Pattern, Display Simulation,
 * and discrete-geometry engines. Directly consumable by Canvas 2D and future SVG export.
 */
export type VectorPrimitive =
  | {
      readonly type: 'circle';
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly fill: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly opacity?: number;
    }
  | {
      readonly type: 'rect';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly rx?: number;
      readonly rotationDeg?: number;
      readonly fill: string;
      readonly opacity?: number;
    }
  | {
      readonly type: 'line';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly strokeWidth: number;
      readonly stroke: string;
      readonly lineCap?: 'round' | 'butt' | 'square';
      readonly opacity?: number;
    }
  | {
      readonly type: 'polygon';
      /** Flat vertex list [x0, y0, x1, y1, ...] */
      readonly points: readonly number[];
      readonly fill: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly lineJoin?: 'round' | 'miter' | 'bevel';
      readonly opacity?: number;
    }
  | {
      readonly type: 'path';
      /** Compact SVG path data string (M/L/Q/Z) */
      readonly d: string;
      /** Geometric center anchor for segmentation mask filtering */
      readonly anchorX: number;
      readonly anchorY: number;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly lineCap?: 'round' | 'butt' | 'square';
      readonly lineJoin?: 'round' | 'miter' | 'bevel';
      readonly opacity?: number;
    };

export interface RenderRegularOutput {
  readonly kind: 'regular';
  readonly engineId: EngineId;
  readonly cols: number;
  readonly rows: number;
  readonly rgba: Uint8ClampedArray;
  readonly computedThreshold?: number;
  readonly activeHardwarePalette?: readonly string[];
  readonly renderMs: number;
}

export interface RenderAdaptiveOutput {
  readonly kind: 'adaptive';
  readonly engineId: EngineId;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly cells: readonly RenderedAdaptiveCell[];
  readonly cellCount: number;
  readonly showCellBorders: boolean;
  readonly computedThreshold?: number;
  readonly activeHardwarePalette?: readonly string[];
  readonly renderMs: number;
}

export interface RenderVectorOutput {
  readonly kind: 'vector';
  readonly engineId: EngineId;
  readonly structureKind: 'regular' | 'adaptive';
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly cols?: number;
  readonly rows?: number;
  readonly cellCount?: number;
  readonly adaptiveCellRects?: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[];
  readonly showCellBorders?: boolean;
  readonly crispEdges?: boolean;
  readonly backgroundColor: string;
  readonly primitives: readonly VectorPrimitive[];
  readonly primitiveCount: number;
  readonly computedThreshold?: number;
  readonly activeHardwarePalette?: readonly string[];
  readonly renderMs: number;
}

export type RenderGridOutput = RenderRegularOutput | RenderAdaptiveOutput | RenderVectorOutput;

export interface RenderingEngine<TId extends EngineId = EngineId> {
  readonly id: TId;
  readonly name: string;
  readonly shortName: string;
  readonly family: EngineFamilyId;
  readonly familyLabel: string;
  readonly description: string;
  createDefaultConfig(): EngineConfigMap[TId];
  validateConfig(config: EngineConfigMap[TId]): EngineConfigMap[TId];
  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    config: EngineConfigMap[TId]
  ): RenderGridOutput;
}
