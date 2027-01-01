export type {
  EngineFamilyId,
  EngineId,
  OneBitConfig,
  TwoBitConfig,
  PatternBitmapMode,
  ClusterMatrixSize,
  PatternBitmapConfig,
  CgaPalettePreset,
  CgaConfig,
  EgaPaletteMode,
  EgaConfig,
  FloydSteinbergConfig,
  AtkinsonConfig,
  BayerMatrixSize,
  BayerConfig,
  BlueNoiseConfig,
  HalftoneColorMode,
  HalftoneCircleConfig,
  HalftoneSquareConfig,
  CrosshatchConfig,
  StippleSizeVariation,
  StippleConfig,
  LedDiodeShape,
  LedMatrixConfig,
  ScanlineTint,
  ScanlineConfig,
  PhosphorMaskLayout,
  PhosphorGridConfig,
  BlockCharacterSet,
  BlockCharacterConfig,
  ThermalPaperTone,
  ThermalPrintConfig,
  ChromaSubsamplingMode,
  LowResConfig,
  EngineConfigMap,
  RenderedAdaptiveCell,
  VectorPrimitive,
  RenderRegularOutput,
  RenderAdaptiveOutput,
  RenderVectorOutput,
  RenderGridOutput,
  RenderingEngine,
} from './types';

export { oneBitEngine, computeOtsuThreshold } from './engines/oneBitEngine';
export { twoBitEngine } from './engines/twoBitEngine';
export {
  patternBitmapEngine,
  PATTERN_BITMAP_OPTIONS,
  CLUSTER_DOT_4X4,
  CLUSTER_DOT_8X8,
  BASKETWEAVE_8X8,
  type PatternBitmapOptionMeta,
} from './engines/patternBitmapEngine';
export {
  cgaEngine,
  CGA_IRGB_16,
  CGA_PALETTE_OPTIONS,
  resolveCgaHardwarePalette,
} from './engines/cgaEngine';
export {
  egaEngine,
  EGA_MASTER_64,
  EGA_STANDARD_16,
  selectOptimal16From64Ega,
} from './engines/egaEngine';
export { floydSteinbergEngine } from './engines/floydSteinbergEngine';
export { atkinsonEngine } from './engines/atkinsonEngine';
export { bayerEngine, buildBayerMatrix } from './engines/bayerEngine';
export {
  blueNoiseEngine,
  BLUE_NOISE_TILE_SIZE,
  getBlueNoiseMask64,
} from './engines/blueNoiseEngine';
export { halftoneCircleEngine } from './engines/halftoneCircleEngine';
export { halftoneSquareEngine } from './engines/halftoneSquareEngine';
export { crosshatchEngine, clipLineToRect } from './engines/crosshatchEngine';
export { stippleEngine } from './engines/stippleEngine';
export { ledMatrixEngine } from './engines/ledMatrixEngine';
export { scanlineEngine } from './engines/scanlineEngine';
export { phosphorGridEngine } from './engines/phosphorGridEngine';
export { blockCharacterEngine } from './engines/blockCharacterEngine';
export { thermalPrintEngine } from './engines/thermalPrintEngine';
export { lowResEngine } from './engines/lowResEngine';

export {
  RenderingEngineRegistry,
  createDefaultEngineRegistry,
  engineRegistry,
  type EngineFamilyGroup,
} from './registry';

export {
  executeRenderingPipeline,
  paintRenderedGridToCanvas,
  type PipelineExecutionResult,
} from './pipeline';
