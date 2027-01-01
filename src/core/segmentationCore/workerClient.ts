import type { ImageBuffer } from '../imageCore/types';
import { runAssistedSegmentation } from './assistedSegmentation';
import { runAutomaticSegmentation } from './automaticSegmentation';
import type {
  SegmentationWorkerRequest,
  SegmentationWorkerResponse,
} from './segmentationWorker';
import type {
  AssistedSegmentationResult,
  AutomaticSegmentationOptions,
  AutomaticSegmentationResult,
  ScribbleStroke,
} from './types';

interface PendingJob {
  resolve: (value: AutomaticSegmentationResult | AssistedSegmentationResult) => void;
  reject: (err: Error) => void;
}

let sharedWorker: Worker | null = null;
let workerFailed = false;
let nextJobId = 1;
const pendingJobs = new Map<number, PendingJob>();

function getSegmentationWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (!sharedWorker) {
    try {
      sharedWorker = new Worker(new URL('./segmentationWorker.ts', import.meta.url), {
        type: 'module',
      });
      sharedWorker.onmessage = (event: MessageEvent<SegmentationWorkerResponse>) => {
        const res = event.data;
        const job = pendingJobs.get(res.id);
        if (!job) return;
        pendingJobs.delete(res.id);
        if (res.type === 'error') {
          job.reject(new Error(res.message));
        } else {
          job.resolve(res.result);
        }
      };
      sharedWorker.onerror = () => {
        workerFailed = true;
        sharedWorker?.terminate();
        sharedWorker = null;
        for (const [, job] of pendingJobs) {
          job.reject(new Error('Segmentation worker encountered a runtime error.'));
        }
        pendingJobs.clear();
      };
    } catch {
      workerFailed = true;
      return null;
    }
  }
  return sharedWorker;
}

/**
 * Runs Automatic Subject Selection off the main thread via Web Worker,
 * falling back cleanly to synchronous execution if Workers are unavailable.
 */
export async function runAutomaticSegmentationAsync(
  source: ImageBuffer,
  options: AutomaticSegmentationOptions
): Promise<AutomaticSegmentationResult> {
  const worker = getSegmentationWorker();
  if (!worker) {
    return runAutomaticSegmentation(source, options);
  }

  return new Promise<AutomaticSegmentationResult>((resolve, reject) => {
    const id = nextJobId++;
    pendingJobs.set(id, {
      resolve: (res) => resolve(res as AutomaticSegmentationResult),
      reject,
    });
    // Clone data buffer so the untouched source.data is never detached/transferred
    const copy = new Uint8ClampedArray(source.data);
    const req: SegmentationWorkerRequest = {
      id,
      type: 'automatic',
      width: source.width,
      height: source.height,
      data: copy,
      options,
    };
    worker.postMessage(req, [copy.buffer]);
  });
}

/**
 * Runs Assisted FG/BG Scribble Segmentation off the main thread via Web Worker,
 * falling back cleanly to synchronous execution if Workers are unavailable.
 */
export async function runAssistedSegmentationAsync(
  source: ImageBuffer,
  strokes: readonly ScribbleStroke[]
): Promise<AssistedSegmentationResult> {
  const worker = getSegmentationWorker();
  if (!worker) {
    return runAssistedSegmentation(source, strokes);
  }

  return new Promise<AssistedSegmentationResult>((resolve, reject) => {
    const id = nextJobId++;
    pendingJobs.set(id, {
      resolve: (res) => resolve(res as AssistedSegmentationResult),
      reject,
    });
    const copy = new Uint8ClampedArray(source.data);
    const req: SegmentationWorkerRequest = {
      id,
      type: 'assisted',
      width: source.width,
      height: source.height,
      data: copy,
      strokes,
    };
    worker.postMessage(req, [copy.buffer]);
  });
}

/**
 * Terminates the shared segmentation Web Worker and releases its memory.
 * Safe to call on unmount or when switching to Video Mode; lazily respawns if needed again.
 */
export function disposeSegmentationWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
  for (const [, job] of pendingJobs) {
    job.reject(new Error('Segmentation worker disposed.'));
  }
  pendingJobs.clear();
}
