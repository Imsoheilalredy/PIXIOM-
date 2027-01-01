import { paintRenderedGridToCanvas, type RenderGridOutput } from '../renderingCore';
import { compositeSegmentedCanvases } from '../segmentationCore';
import type { PngExportOptions, PngExportResult, SegmentationExportContext } from './types';

export function sanitizeExportFilename(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\.png$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'pixiom-export';
}

export function computePngOutputDimensions(
  output:
    | { kind: 'regular'; cols: number; rows: number }
    | { kind: 'adaptive'; sourceWidth: number; sourceHeight: number }
    | { kind: 'vector'; sourceWidth: number; sourceHeight: number },
  workingWidth: number,
  workingHeight: number,
  options: Pick<PngExportOptions, 'scale' | 'sizingMode'>
): { width: number; height: number } {
  const safeScale = Math.max(1, Math.min(16, Math.round(options.scale)));
  if (output.kind === 'regular' && options.sizingMode === 'pixel-exact') {
    return {
      width: Math.max(1, output.cols * safeScale),
      height: Math.max(1, output.rows * safeScale),
    };
  }
  const baseW =
    output.kind === 'adaptive' || output.kind === 'vector' ? output.sourceWidth : workingWidth;
  const baseH =
    output.kind === 'adaptive' || output.kind === 'vector' ? output.sourceHeight : workingHeight;
  return {
    width: Math.max(1, Math.round(baseW * safeScale)),
    height: Math.max(1, Math.round(baseH * safeScale)),
  };
}

function clampSafePngDimensions(width: number, height: number): { width: number; height: number } {
  const isCompact = typeof window !== 'undefined' && window.innerWidth < 768;
  const maxEdge = isCompact ? 4096 : 8192;
  const maxArea = isCompact ? 16_777_216 : 67_108_864;

  let scale = 1;
  const longest = Math.max(width, height);
  if (longest > maxEdge) {
    scale = Math.min(scale, maxEdge / longest);
  }
  const area = width * height;
  if (area > maxArea) {
    scale = Math.min(scale, Math.sqrt(maxArea / area));
  }
  if (scale >= 1) return { width, height };
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

export async function exportRenderedGridToPng(
  output: RenderGridOutput,
  workingWidth: number,
  workingHeight: number,
  options: PngExportOptions,
  segmentation?: SegmentationExportContext | null
): Promise<PngExportResult> {
  const requested = computePngOutputDimensions(
    output,
    workingWidth,
    workingHeight,
    options
  );
  const { width, height } = clampSafePngDimensions(requested.width, requested.height);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = width;
  dstCanvas.height = height;

  let fgCanvas: HTMLCanvasElement | null = null;
  let bgCanvas: HTMLCanvasElement | null = null;

  try {
    if (segmentation) {
      fgCanvas = document.createElement('canvas');
      fgCanvas.width = width;
      fgCanvas.height = height;
      paintRenderedGridToCanvas(output, fgCanvas, width, height);

      if (segmentation.background.renderThroughEngine && segmentation.backgroundOutput) {
        bgCanvas = document.createElement('canvas');
        bgCanvas.width = width;
        bgCanvas.height = height;
        paintRenderedGridToCanvas(segmentation.backgroundOutput, bgCanvas, width, height);
      }

      compositeSegmentedCanvases(
        fgCanvas,
        bgCanvas,
        segmentation.originalBuffer,
        segmentation.mask,
        segmentation.background,
        dstCanvas,
        width,
        height
      );
    } else {
      paintRenderedGridToCanvas(output, dstCanvas, width, height);
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      dstCanvas.toBlob((result) => {
        if (result && result.size > 0) resolve(result);
        else reject(new Error('Failed to encode PNG output. Try a smaller export scale on mobile devices.'));
      }, 'image/png');
    });

    return {
      blob,
      filename: `${sanitizeExportFilename(options.filename)}.png`,
      width,
      height,
    };
  } finally {
    dstCanvas.width = 0;
    dstCanvas.height = 0;
    if (fgCanvas) {
      fgCanvas.width = 0;
      fgCanvas.height = 0;
    }
    if (bgCanvas) {
      bgCanvas.width = 0;
      bgCanvas.height = 0;
    }
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
