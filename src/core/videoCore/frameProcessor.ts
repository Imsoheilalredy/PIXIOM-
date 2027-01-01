import type { ColorCoreConfig } from '../colorCore/types';
import type { ImageBuffer } from '../imageCore/types';
import type { AdaptiveTemporalHysteresis, PixelStructureConfig } from '../pixelStructureCore';
import {
  executeRenderingPipeline,
  type EngineConfigMap,
  type EngineId,
  type RenderGridOutput,
} from '../renderingCore';
import {
  resolveVideoColorConfig,
  stabilizeEngineConfigForVideo,
  TemporalFrameStabilizer,
} from './temporalStabilizer';
import type { TemporalConsistencyConfig, VideoLockedPalettes } from './types';

function runTypedVideoPipeline(
  buffer: ImageBuffer,
  structureConfig: PixelStructureConfig,
  colorConfig: ColorCoreConfig,
  engineId: EngineId,
  engines: EngineConfigMap,
  temporal: TemporalConsistencyConfig,
  adaptiveHysteresis?: AdaptiveTemporalHysteresis
): RenderGridOutput {
  switch (engineId) {
    case 'one-bit':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'one-bit',
        stabilizeEngineConfigForVideo('one-bit', engines['one-bit'], temporal),
        adaptiveHysteresis
      ).output;
    case '2bit':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        '2bit',
        stabilizeEngineConfigForVideo('2bit', engines['2bit'], temporal),
        adaptiveHysteresis
      ).output;
    case 'pattern-bitmap':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'pattern-bitmap',
        stabilizeEngineConfigForVideo('pattern-bitmap', engines['pattern-bitmap'], temporal),
        adaptiveHysteresis
      ).output;
    case 'cga':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'cga',
        stabilizeEngineConfigForVideo('cga', engines.cga, temporal),
        adaptiveHysteresis
      ).output;
    case 'ega':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'ega',
        stabilizeEngineConfigForVideo('ega', engines.ega, temporal),
        adaptiveHysteresis
      ).output;
    case 'floyd-steinberg':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'floyd-steinberg',
        stabilizeEngineConfigForVideo('floyd-steinberg', engines['floyd-steinberg'], temporal),
        adaptiveHysteresis
      ).output;
    case 'atkinson':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'atkinson',
        stabilizeEngineConfigForVideo('atkinson', engines.atkinson, temporal),
        adaptiveHysteresis
      ).output;
    case 'bayer':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'bayer',
        stabilizeEngineConfigForVideo('bayer', engines.bayer, temporal),
        adaptiveHysteresis
      ).output;
    case 'blue-noise':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'blue-noise',
        stabilizeEngineConfigForVideo('blue-noise', engines['blue-noise'], temporal),
        adaptiveHysteresis
      ).output;
    case 'halftone-circle':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'halftone-circle',
        stabilizeEngineConfigForVideo('halftone-circle', engines['halftone-circle'], temporal),
        adaptiveHysteresis
      ).output;
    case 'halftone-square':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'halftone-square',
        stabilizeEngineConfigForVideo('halftone-square', engines['halftone-square'], temporal),
        adaptiveHysteresis
      ).output;
    case 'crosshatch':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'crosshatch',
        stabilizeEngineConfigForVideo('crosshatch', engines.crosshatch, temporal),
        adaptiveHysteresis
      ).output;
    case 'stipple':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'stipple',
        stabilizeEngineConfigForVideo('stipple', engines.stipple, temporal),
        adaptiveHysteresis
      ).output;
    case 'led-matrix':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'led-matrix',
        stabilizeEngineConfigForVideo('led-matrix', engines['led-matrix'], temporal),
        adaptiveHysteresis
      ).output;
    case 'scanline':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'scanline',
        stabilizeEngineConfigForVideo('scanline', engines.scanline, temporal),
        adaptiveHysteresis
      ).output;
    case 'phosphor-grid':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'phosphor-grid',
        stabilizeEngineConfigForVideo('phosphor-grid', engines['phosphor-grid'], temporal),
        adaptiveHysteresis
      ).output;
    case 'block-character':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'block-character',
        stabilizeEngineConfigForVideo('block-character', engines['block-character'], temporal),
        adaptiveHysteresis
      ).output;
    case 'thermal-print':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'thermal-print',
        stabilizeEngineConfigForVideo('thermal-print', engines['thermal-print'], temporal),
        adaptiveHysteresis
      ).output;
    case 'low-res':
      return executeRenderingPipeline(
        buffer,
        structureConfig,
        colorConfig,
        'low-res',
        stabilizeEngineConfigForVideo('low-res', engines['low-res'], temporal),
        adaptiveHysteresis
      ).output;
  }
}

/**
 * Stateful per-stream video frame processing pipeline.
 *
 * CRITICAL ARCHITECTURAL INVARIANT:
 * This module NEVER imports or calls `segmentationCore`. Every video frame is processed
 * as a complete frame through Temporal Stabilization -> Pixel Structure Core -> Active Rendering Engine.
 */
export class VideoFramePipelineSession {
  private readonly stabilizer = new TemporalFrameStabilizer();
  private prevAdaptiveSplits = new Map<string, boolean>();
  private lastWidth = 0;
  private lastHeight = 0;

  reset(): void {
    this.stabilizer.reset();
    this.prevAdaptiveSplits.clear();
    this.lastWidth = 0;
    this.lastHeight = 0;
  }

  processFrame(
    source: ImageBuffer,
    structureConfig: PixelStructureConfig,
    colorConfig: ColorCoreConfig,
    engineId: EngineId,
    engines: EngineConfigMap,
    temporal: TemporalConsistencyConfig,
    lockedPalettes: VideoLockedPalettes | null
  ): RenderGridOutput {
    if (source.width !== this.lastWidth || source.height !== this.lastHeight) {
      this.prevAdaptiveSplits.clear();
      this.lastWidth = source.width;
      this.lastHeight = source.height;
    }

    const stabilized = this.stabilizer.stabilize(source, temporal);
    const effectiveColor = resolveVideoColorConfig(
      colorConfig,
      engineId,
      engines,
      lockedPalettes,
      temporal.lockPalette
    );

    let hysteresis: AdaptiveTemporalHysteresis | undefined;
    if (
      structureConfig.mode === 'adaptive' &&
      temporal.adaptiveGridLock &&
      temporal.flickerReduction > 0
    ) {
      const nextSplits = new Map<string, boolean>();
      // Scale hysteresis deadband smoothly: 0..100% -> 0..14 variance units
      const hysteresisDelta = (temporal.flickerReduction / 100) * 14;
      hysteresis = {
        prevSplits: this.prevAdaptiveSplits,
        nextSplits,
        hysteresisDelta,
      };
    }

    const output = runTypedVideoPipeline(
      stabilized,
      structureConfig,
      effectiveColor,
      engineId,
      engines,
      temporal,
      hysteresis
    );

    if (hysteresis) {
      this.prevAdaptiveSplits = hysteresis.nextSplits;
    } else if (structureConfig.mode !== 'adaptive') {
      this.prevAdaptiveSplits.clear();
    }

    return output;
  }
}
