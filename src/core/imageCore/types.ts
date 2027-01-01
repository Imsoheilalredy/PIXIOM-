export interface ImageBuffer {
  readonly width: number;
  readonly height: number;
  /** Immutable RGBA pixel data (length = width * height * 4) */
  readonly data: Uint8ClampedArray;
}

export interface LoadedImageAsset {
  readonly id: string;
  readonly name: string;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly fileSizeBytes?: number;
  /** Untouched original decoded working buffer */
  readonly originalBuffer: ImageBuffer;
  /** Original aspect-preserved working dimensions */
  readonly workingWidth: number;
  readonly workingHeight: number;
}

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
}

export type SampleImageId = 'sculpture' | 'architecture' | 'chromatic';

export interface SampleImageMeta {
  id: SampleImageId;
  label: string;
  subtitle: string;
}
