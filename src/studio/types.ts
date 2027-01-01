import type { ColorCoreConfig } from '../core/colorCore';
import type { ActiveExportFormat, PngExportOptions, SvgExportOptions } from '../core/exportCore';
import type { PixelStructureState } from '../core/pixelStructureCore';
import type { EngineConfigMap, EngineId } from '../core/renderingCore';
import type { SegmentationStudioConfig } from '../core/segmentationCore';
import type {
  StudioMediaMode,
  TemporalConsistencyConfig,
  VideoExportOptions,
  VideoPlaybackConfig,
} from '../core/videoCore';

export type ViewMode = 'result' | 'original' | 'split';

export type StageBackdrop = 'void' | 'graphite' | 'paper' | 'checker';

export interface BackgroundLayerOverrides {
  structure: PixelStructureState;
  color: ColorCoreConfig;
  engines: EngineConfigMap;
}

export interface PixomStudioState {
  mediaMode: StudioMediaMode;
  activeEngine: EngineId;
  engines: EngineConfigMap;
  structure: PixelStructureState;
  color: ColorCoreConfig;
  segmentation: SegmentationStudioConfig;
  backgroundOverrides: BackgroundLayerOverrides;
  videoTemporal: TemporalConsistencyConfig;
  videoPlayback: VideoPlaybackConfig;
  videoExport: VideoExportOptions;
  viewMode: ViewMode;
  splitRatio: number;
  backdrop: StageBackdrop;
  exportFormat: ActiveExportFormat;
  exportPng: PngExportOptions;
  exportSvg: SvgExportOptions;
}
