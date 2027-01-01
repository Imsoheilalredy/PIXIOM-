export type RgbTuple = [number, number, number];
export type LabTuple = [number, number, number];

export type ColorMode = 'full' | 'monochrome' | 'palette';

export type PaletteSource = 'builtin' | 'extracted' | 'custom';

export type BuiltinPaletteId = 'gameboy-dmg' | 'nordic-slate' | 'pico8-retro';

export type ChannelSeparationMode = 'rgb' | 'luminance' | 'red' | 'green' | 'blue';

export type ColorDistanceMetric = 'cie76' | 'weighted-rgb';

export interface ColorPalette {
  readonly id: BuiltinPaletteId;
  readonly name: string;
  readonly description: string;
  /** Hex colors ordered from darkest to lightest luminance */
  readonly colors: readonly string[];
}

export interface CustomColorPalette {
  readonly id: string;
  readonly name: string;
  readonly colors: readonly string[];
  readonly updatedAt: number;
}

export interface MonochromeConfig {
  darkColor: string;
  lightColor: string;
}

export interface ColorCoreConfig {
  mode: ColorMode;
  monochrome: MonochromeConfig;
  paletteSource: PaletteSource;
  paletteId: BuiltinPaletteId;
  /** Number of dominant colors to extract via Median Cut (2..32) */
  extractCount: number;
  /** Extracted dominant palette hex colors */
  extractedColors: string[];
  /** Editable active custom palette hex colors */
  customColors: string[];
  /** Optional ID of currently loaded saved custom palette */
  activeCustomPaletteId: string | null;
  /** Pre-rendering channel isolation */
  channel: ChannelSeparationMode;
  /** Perceptual quantization distance metric */
  distanceMetric: ColorDistanceMetric;
  /** Preserves active palette when importing new images or switching engines */
  paletteLocked: boolean;
}
