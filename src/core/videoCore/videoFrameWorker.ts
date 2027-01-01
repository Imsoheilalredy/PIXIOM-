import type { ColorCoreConfig } from '../colorCore/types';
import type { ImageBuffer } from '../imageCore/types';
import type { PixelStructureConfig } from '../pixelStructureCore/types';
import type { EngineConfigMap, EngineId, RenderGridOutput } from '../renderingCore/types';
import { VideoFramePipelineSession } from './frameProcessor';
import type { TemporalConsistencyConfig, VideoLockedPalettes } from './types';

export type VideoFrameWorkerRequest =
  | {
      id: number;
      type: 'process';
      width: number;
      height: number;
      data: Uint8ClampedArray;
      structureConfig: PixelStructureConfig;
      colorConfig: ColorCoreConfig;
      engineId: EngineId;
      engines: EngineConfigMap;
      temporal: TemporalConsistencyConfig;
      lockedPalettes: VideoLockedPalettes | null;
      resetTemporal?: boolean;
    }
  | {
      id: number;
      type: 'reset';
    };

export type VideoFrameWorkerResponse =
  | {
      id: number;
      type: 'result';
      output: RenderGridOutput;
    }
  | {
      id: number;
      type: 'reset-ok';
    }
  | {
      id: number;
      type: 'error';
      message: string;
    };

const session = new VideoFramePipelineSession();

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<VideoFrameWorkerRequest>) => void) | null;
  postMessage: (message: VideoFrameWorkerResponse, transfer?: Transferable[]) => void;
};

workerScope.onmessage = (event: MessageEvent<VideoFrameWorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'reset') {
      session.reset();
      workerScope.postMessage({ id: req.id, type: 'reset-ok' });
      return;
    }

    if (req.resetTemporal) {
      session.reset();
    }

    const buffer: ImageBuffer = {
      width: req.width,
      height: req.height,
      data: req.data,
    };

    const output = session.processFrame(
      buffer,
      req.structureConfig,
      req.colorConfig,
      req.engineId,
      req.engines,
      req.temporal,
      req.lockedPalettes
    );

    const response: VideoFrameWorkerResponse = {
      id: req.id,
      type: 'result',
      output,
    };

    if (output.kind === 'regular') {
      workerScope.postMessage(response, [output.rgba.buffer as ArrayBuffer]);
    } else {
      workerScope.postMessage(response);
    }
  } catch (err) {
    workerScope.postMessage({
      id: req.id,
      type: 'error',
      message: err instanceof Error ? err.message : 'Video frame worker failed.',
    });
  }
};
