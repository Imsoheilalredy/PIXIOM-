export type {
  RgbTuple,
  LabTuple,
  ColorMode,
  PaletteSource,
  BuiltinPaletteId,
  ChannelSeparationMode,
  ColorDistanceMetric,
  ColorPalette,
  CustomColorPalette,
  MonochromeConfig,
  ColorCoreConfig,
} from './types';

export { BUILTIN_PALETTES, getBuiltinPalette } from './palettes';
export { extractPaletteMedianCut } from './paletteExtractor';
export {
  sanitizeHexColor,
  sanitizePaletteName,
  loadSavedCustomPalettes,
  upsertCustomPalette,
  deleteSavedCustomPalette,
} from './paletteStorage';

export {
  clamp,
  hexToRgb,
  rgbToHex,
  rgbLuminance255,
  rgbToLab,
  deltaE76Sq,
  adjustChannelTone,
  applyChannelSeparation,
  nearestPaletteColor,
  createPaletteMatcher,
  quantizeChannel,
  lerpRgb,
  resolveActivePaletteHex,
  resolveActivePaletteRgb,
  resolveBinaryInkPair,
  type PaletteMatcher,
} from './colorProcessor';
