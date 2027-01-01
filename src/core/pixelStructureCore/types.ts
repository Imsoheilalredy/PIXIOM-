import type { ImageBuffer } from '../imageCore/types';

export type PixelStructureMode = 'regular' | 'adaptive';

export type RegularGridSizingMode = 'pixelSize' | 'targetWidth';

export interface RegularGridConfig {
  mode: 'regular';
  sizingMode: RegularGridSizingMode;
  /** Uniform pixel block size in source working pixels (1..32) */
  pixelSize: number;
  /** Target horizontal resolution in grid cells when sizingMode === 'targetWidth' (16..320) */
  targetWidth: number;
}

export interface AdaptiveGridConfig {
  mode: 'adaptive';
  /** Minimum leaf cell dimension in pixels (2..16) */
  minCellSize: number;
  /** Maximum leaf cell dimension in pixels (16..128) */
  maxCellSize: number;
  /** Color variance / detail cutoff threshold (4..64; lower subdivides more aggressively) */
  detailThreshold: number;
  /** Sobel edge/gradient weight in subdivision score (0..100%) */
  edgeSensitivity: number;
  /** Optional subtle outline overlay to inspect quadtree subdivision cells */
  showCellBorders: boolean;
}

export interface PixelStructureState {
  activeMode: PixelStructureMode;
  regular: RegularGridConfig;
  adaptive: AdaptiveGridConfig;
}

export type PixelStructureConfig = RegularGridConfig | AdaptiveGridConfig;

/** Explicit variable-size rectangular cell usable by Canvas rendering and future vector SVG export */
export interface AdaptiveCell {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
  /** Rec.709 perceptual luminance [0..1] */
  readonly lum: number;
}

export interface PixelGrid {
  readonly kind: 'regular';
  readonly mode: 'regular';
  readonly cols: number;
  readonly rows: number;
  /** Effective floating cell dimensions mapping back to working canvas */
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  /** Sampled RGBA values per grid cell (length = cols * rows * 4) */
  readonly rgba: Uint8ClampedArray;
  /** Rec.709 perceptual luminance [0..1] per grid cell (length = cols * rows) */
  readonly luminance: Float32Array;
}

export interface AdaptivePixelGrid {
  readonly kind: 'adaptive';
  readonly mode: 'adaptive';
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly minCellSize: number;
  readonly maxCellSize: number;
  readonly cells: readonly AdaptiveCell[];
  readonly cellCount: number;
  readonly showCellBorders: boolean;
}

export type PixelStructureResult = PixelGrid | AdaptivePixelGrid;

export interface PixelStructureBuilder {
  readonly mode: PixelStructureMode;
  build(source: ImageBuffer, config: PixelStructureConfig): PixelStructureResult;
}
