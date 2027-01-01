import type { ImageBuffer } from '../imageCore/types';
import type { EngineId, RenderGridOutput } from '../renderingCore';
import type { BackgroundProcessConfig, SubjectMask } from '../segmentationCore';

export type ExportFormat = 'png' | 'svg' | 'video';

export type ActiveExportFormat = 'png' | 'svg';

export type PngExportMode = 'canvas' | 'pixel-exact';

export interface PngExportOptions {
  filename: string;
  /** Integer pixel multiplier (1, 2, 4, 8) */
  scale: number;
  /** 'canvas' exports at working image aspect dimensions * scale; 'pixel-exact' exports exact grid cells * scale */
  sizingMode: PngExportMode;
}

export interface PngExportResult {
  readonly blob: Blob;
  readonly filename: string;
  readonly width: number;
  readonly height: number;
}

export type SvgCoordinatePrecision = 'compact' | 'high';

export interface SvgExportOptions {
  /** Merge contiguous same-color horizontal runs (RLE) and skip background-matching cells */
  optimizeMerge: boolean;
  /** Emit background <rect> layer; when false, exports transparent vector artwork */
  includeBackground: boolean;
  /** Coordinate rounding: 'compact' (1 decimal) vs 'high' (2 decimals) */
  precision: SvgCoordinatePrecision;
}

export interface SvgVectorStats {
  readonly elementCount: number;
  readonly rawElementCount: number;
  readonly groupCount: number;
  readonly estimatedBytes: number;
  readonly width: number;
  readonly height: number;
  readonly mergedSavingsPct: number;
  readonly isHeavyForMobile: boolean;
}

export interface SvgExportResult {
  readonly svg: string;
  readonly blob: Blob;
  readonly filename: string;
  readonly stats: SvgVectorStats;
}

export interface SegmentationExportContext {
  readonly mask: SubjectMask;
  readonly background: BackgroundProcessConfig;
  readonly originalBuffer: ImageBuffer;
  readonly backgroundOutput: RenderGridOutput | null;
}

export interface ExportCoreContract {
  exportPng(
    output: RenderGridOutput,
    workingWidth: number,
    workingHeight: number,
    options: PngExportOptions,
    segmentation?: SegmentationExportContext | null
  ): Promise<PngExportResult>;
  exportSvg(
    output: RenderGridOutput,
    workingWidth: number,
    workingHeight: number,
    engineId: EngineId,
    options: SvgExportOptions,
    segmentation?: SegmentationExportContext | null
  ): SvgExportResult;
}
