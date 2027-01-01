import type { ImageBuffer } from '../imageCore/types';
import { runAssistedSegmentation } from './assistedSegmentation';
import { runAutomaticSegmentation } from './automaticSegmentation';
import type {
  AssistedSegmentationResult,
  AutomaticSegmentationOptions,
  AutomaticSegmentationResult,
  ScribbleStroke,
} from './types';

export type SegmentationWorkerRequest =
  | {
      id: number;
      type: 'automatic';
      width: number;
      height: number;
      data: Uint8ClampedArray;
      options: AutomaticSegmentationOptions;
    }
  | {
      id: number;
      type: 'assisted';
      width: number;
      height: number;
      data: Uint8ClampedArray;
      strokes: readonly ScribbleStroke[];
    };

export type SegmentationWorkerResponse =
  | {
      id: number;
      type: 'automatic-result';
      result: AutomaticSegmentationResult;
    }
  | {
      id: number;
      type: 'assisted-result';
      result: AssistedSegmentationResult;
    }
  | {
      id: number;
      type: 'error';
      message: string;
    };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<SegmentationWorkerRequest>) => void) | null;
  postMessage: (message: SegmentationWorkerResponse, transfer?: Transferable[]) => void;
};

workerScope.onmessage = (event: MessageEvent<SegmentationWorkerRequest>) => {
  const req = event.data;
  try {
    const source: ImageBuffer = {
      width: req.width,
      height: req.height,
      data: req.data,
    };

    if (req.type === 'automatic') {
      const result = runAutomaticSegmentation(source, req.options);
      const response: SegmentationWorkerResponse = {
        id: req.id,
        type: 'automatic-result',
        result,
      };
      workerScope.postMessage(response, [result.mask.alpha.buffer as ArrayBuffer]);
    } else if (req.type === 'assisted') {
      const result = runAssistedSegmentation(source, req.strokes);
      const response: SegmentationWorkerResponse = {
        id: req.id,
        type: 'assisted-result',
        result,
      };
      workerScope.postMessage(response, [result.mask.alpha.buffer as ArrayBuffer]);
    }
  } catch (err) {
    const response: SegmentationWorkerResponse = {
      id: req.id,
      type: 'error',
      message: err instanceof Error ? err.message : 'Segmentation worker failed.',
    };
    workerScope.postMessage(response);
  }
};
