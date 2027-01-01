import type { ImageBuffer } from '../imageCore/types';

/**
 * Stage 3B — Classical (Non-AI) Segmentation Core (Image-only, optional, user-triggered).
 * Never runs automatically on image import and never couples to videoCore.
 */
export type SegmentationWorkflow = 'automatic' | 'assisted' | 'manual';

export type BackgroundMode = 'original' | 'transparent' | 'solid' | 'fade';

export type SegmentationLayerTarget = 'foreground' | 'background';

export type CanvasInteractionTool =
  | 'pan'
  | 'scribble-fg'
  | 'scribble-bg'
  | 'brush-add'
  | 'brush-erase';

export interface MaskStrokePoint {
  readonly x: number;
  readonly y: number;
}

export interface ScribbleStroke {
  readonly id: string;
  readonly kind: 'fg' | 'bg';
  readonly radius: number;
  readonly points: readonly MaskStrokePoint[];
}

export interface SubjectMask {
  readonly width: number;
  readonly height: number;
  /** Per-pixel subject alpha [0..255], where 255 = foreground subject, 0 = background */
  readonly alpha: Uint8ClampedArray;
}

export type SegmentationConfidence = 'high' | 'medium' | 'low';

export interface AutomaticSegmentationOptions {
  /** Sensitivity [0..100]; higher captures more subtle foreground tones, lower tightens to core */
  sensitivity: number;
}

export interface AutomaticSegmentationResult {
  readonly mask: SubjectMask;
  readonly confidence: SegmentationConfidence;
  readonly foregroundRatio: number;
  readonly computeMs: number;
}

export interface AssistedSegmentationResult {
  readonly mask: SubjectMask;
  readonly foregroundRatio: number;
  readonly computeMs: number;
}

export interface MaskRefinementConfig {
  /** Morphological expand (+) or contract (-) in pixels [-12..12] */
  expandContract: number;
  /** Edge-aware feather/blur radius in pixels [0..16] */
  feather: number;
  /** Render translucent red rubylith overlay on preview canvas for mask inspection */
  showOverlay: boolean;
}

export interface BackgroundProcessConfig {
  mode: BackgroundMode;
  solidColor: string;
  /** Background opacity [0..100] when mode === 'fade' */
  fadeOpacity: number;
  /** When true (for original/fade modes), renders background through the active engine with independent BG settings */
  renderThroughEngine: boolean;
}

export interface SegmentationStudioConfig {
  enabled: boolean;
  workflow: SegmentationWorkflow;
  activeLayer: SegmentationLayerTarget;
  activeTool: CanvasInteractionTool;
  autoSensitivity: number;
  brushSize: number;
  brushHardness: number;
  refinement: MaskRefinementConfig;
  background: BackgroundProcessConfig;
}

export interface SegmentationEngineContract {
  readonly workflow: SegmentationWorkflow;
  computeMask(source: ImageBuffer): SubjectMask;
}
