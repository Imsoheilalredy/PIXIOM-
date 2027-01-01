import type { ColorCoreConfig } from '../colorCore/types';
import type { ImageBuffer } from '../imageCore/types';
import type { PixelStructureConfig } from '../pixelStructureCore/types';
import type { EngineConfigMap, EngineId, RenderGridOutput } from '../renderingCore/types';
import { VideoFramePipelineSession } from './frameProcessor';
import type { TemporalConsistencyConfig, VideoLockedPalettes } from './types';
import type { VideoFrameWorkerRequest, VideoFrameWorkerResponse } from './videoFrameWorker';

interface PendingFrameJob {
  resolve: (output: RenderGridOutput) => void;
  reject: (err: Error) => void;
}

/**
 * Isolated Web Worker client for non-blocking video frame rendering.
 * Gracefully falls back to local VideoFramePipelineSession if Workers are unavailable.
 */
export class VideoFrameWorkerClient {
  private worker: Worker | null = null;
  private workerFailed = false;
  private fallbackSession: VideoFramePipelineSession | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingFrameJob>();

  private ensureWorker(): Worker | null {
    if (this.workerFailed || typeof Worker === 'undefined') {
      return null;
    }
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./videoFrameWorker.ts', import.meta.url), {
          type: 'module',
        });
        this.worker.onmessage = (event: MessageEvent<VideoFrameWorkerResponse>) => {
          const msg = event.data;
          if (msg.type === 'reset-ok') return;
          const job = this.pending.get(msg.id);
          if (!job) return;
          this.pending.delete(msg.id);
          if (msg.type === 'error') {
            job.reject(new Error(msg.message));
          } else {
            job.resolve(msg.output);
          }
        };
        this.worker.onerror = () => {
          this.workerFailed = true;
          this.worker?.terminate();
          this.worker = null;
          for (const [, job] of this.pending) {
            job.reject(new Error('Video frame worker encountered a runtime error.'));
          }
          this.pending.clear();
        };
      } catch {
        this.workerFailed = true;
        return null;
      }
    }
    return this.worker;
  }

  resetTemporal(): void {
    if (this.fallbackSession) {
      this.fallbackSession.reset();
    }
    const worker = this.ensureWorker();
    if (worker) {
      const req: VideoFrameWorkerRequest = {
        id: this.nextId++,
        type: 'reset',
      };
      worker.postMessage(req);
    }
  }

  async processFrame(
    source: ImageBuffer,
    structureConfig: PixelStructureConfig,
    colorConfig: ColorCoreConfig,
    engineId: EngineId,
    engines: EngineConfigMap,
    temporal: TemporalConsistencyConfig,
    lockedPalettes: VideoLockedPalettes | null,
    resetTemporal = false
  ): Promise<RenderGridOutput> {
    const worker = this.ensureWorker();
    if (!worker) {
      if (!this.fallbackSession) {
        this.fallbackSession = new VideoFramePipelineSession();
      }
      if (resetTemporal) this.fallbackSession.reset();
      return this.fallbackSession.processFrame(
        source,
        structureConfig,
        colorConfig,
        engineId,
        engines,
        temporal,
        lockedPalettes
      );
    }

    return new Promise<RenderGridOutput>((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      const copy = new Uint8ClampedArray(source.data);
      const req: VideoFrameWorkerRequest = {
        id,
        type: 'process',
        width: source.width,
        height: source.height,
        data: copy,
        structureConfig,
        colorConfig,
        engineId,
        engines,
        temporal,
        lockedPalettes,
        resetTemporal,
      };
      worker.postMessage(req, [copy.buffer]);
    });
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const [, job] of this.pending) {
      job.reject(new Error('Video frame worker disposed.'));
    }
    this.pending.clear();
    this.fallbackSession?.reset();
    this.fallbackSession = null;
  }
}
