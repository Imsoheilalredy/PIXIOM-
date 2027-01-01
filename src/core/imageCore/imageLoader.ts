import type { ImageBuffer, ImageValidationResult, LoadedImageAsset } from './types';

const SUPPORTED_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg']);
const MAX_IMAGE_FILE_BYTES = 45 * 1024 * 1024;
const WARN_IMAGE_FILE_BYTES = 12 * 1024 * 1024;
export const DEFAULT_MAX_WORKING_DIM = 1400;
export const MOBILE_MAX_WORKING_DIM = 1024;

export function getRecommendedMaxWorkingDim(): number {
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    return MOBILE_MAX_WORKING_DIM;
  }
  return DEFAULT_MAX_WORKING_DIM;
}

export function validateImageFile(file: {
  name: string;
  type: string;
  size: number;
}): ImageValidationResult {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();
  const isSupported = mime.startsWith('image/') || SUPPORTED_IMAGE_EXTENSIONS.has(ext);

  if (!isSupported) {
    return {
      valid: false,
      error: `Unsupported image format "${ext || mime || 'unknown'}". Use PNG, JPG, WebP, GIF, BMP, or SVG.`,
    };
  }

  if (file.size > MAX_IMAGE_FILE_BYTES) {
    return {
      valid: false,
      error: 'Image exceeds the 45 MB local browser processing limit.',
    };
  }

  const warning =
    file.size > WARN_IMAGE_FILE_BYTES
      ? `Large image (${(file.size / (1024 * 1024)).toFixed(1)} MB) — working preview buffer scaled for smooth real-time rendering.`
      : undefined;

  return { valid: true, warning };
}

export function computeWorkingDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDim = DEFAULT_MAX_WORKING_DIM
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(naturalWidth));
  const safeH = Math.max(1, Math.round(naturalHeight));
  const longest = Math.max(safeW, safeH);

  if (longest <= maxDim) {
    return { width: safeW, height: safeH };
  }

  const scale = maxDim / longest;
  return {
    width: Math.max(16, Math.round(safeW * scale)),
    height: Math.max(16, Math.round(safeH * scale)),
  };
}

/**
 * Creates an isolated copy of an ImageBuffer so downstream stages never mutate the untouched original.
 */
export function cloneImageBuffer(buffer: ImageBuffer): ImageBuffer {
  return {
    width: buffer.width,
    height: buffer.height,
    data: new Uint8ClampedArray(buffer.data),
  };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image file.'));
    img.src = src;
  });
}

function extractImageBuffer(
  source: CanvasImageSource,
  width: number,
  height: number
): ImageBuffer {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('2D canvas context is unavailable in this browser.');
    }
    ctx.drawImage(source, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return {
      width,
      height,
      data: new Uint8ClampedArray(imageData.data),
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function decodeImageFromFile(
  file: File,
  maxWorkingDim = DEFAULT_MAX_WORKING_DIM
): Promise<LoadedImageAsset> {
  const validation = validateImageFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid image file.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(objectUrl);
    const naturalWidth = Math.max(1, img.naturalWidth || img.width);
    const naturalHeight = Math.max(1, img.naturalHeight || img.height);
    const { width, height } = computeWorkingDimensions(naturalWidth, naturalHeight, maxWorkingDim);
    const originalBuffer = extractImageBuffer(img, width, height);

    return {
      id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      naturalWidth,
      naturalHeight,
      fileSizeBytes: file.size,
      workingWidth: width,
      workingHeight: height,
      originalBuffer,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function createAssetFromCanvas(
  canvas: HTMLCanvasElement,
  name: string,
  maxWorkingDim = DEFAULT_MAX_WORKING_DIM
): LoadedImageAsset {
  const naturalWidth = Math.max(1, canvas.width);
  const naturalHeight = Math.max(1, canvas.height);
  const { width, height } = computeWorkingDimensions(naturalWidth, naturalHeight, maxWorkingDim);
  const originalBuffer = extractImageBuffer(canvas, width, height);

  return {
    id: `sample_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    naturalWidth,
    naturalHeight,
    workingWidth: width,
    workingHeight: height,
    originalBuffer,
  };
}

/**
 * Draws an ImageBuffer cleanly onto a destination canvas for untouched Original / Split preview.
 */
export function writeBufferToCanvas(buffer: ImageBuffer, canvas: HTMLCanvasElement): void {
  if (canvas.width !== buffer.width) canvas.width = buffer.width;
  if (canvas.height !== buffer.height) canvas.height = buffer.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.createImageData(buffer.width, buffer.height);
  imgData.data.set(buffer.data);
  ctx.putImageData(imgData, 0, 0);
}
