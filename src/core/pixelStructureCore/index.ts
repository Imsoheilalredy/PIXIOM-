import type { ImageBuffer } from '../imageCore/types';
import {
  buildAdaptiveGrid,
  normalizeAdaptiveGridConfig,
  type AdaptiveTemporalHysteresis,
} from './adaptiveGrid';
import { buildRegularGrid, computeRegularGridDimensions } from './regularGrid';
import type { PixelStructureConfig, PixelStructureResult } from './types';

export type {
  PixelStructureMode,
  RegularGridSizingMode,
  RegularGridConfig,
  AdaptiveGridConfig,
  PixelStructureState,
  PixelStructureConfig,
  AdaptiveCell,
  PixelGrid,
  AdaptivePixelGrid,
  PixelStructureResult,
  PixelStructureBuilder,
} from './types';
export type { AdaptiveTemporalHysteresis };

export { computeRegularGridDimensions, buildRegularGrid };
export { buildAdaptiveGrid, normalizeAdaptiveGridConfig };

export function buildPixelStructure(
  source: ImageBuffer,
  config: PixelStructureConfig
): PixelStructureResult {
  if (config.mode === 'adaptive') {
    return buildAdaptiveGrid(source, config);
  }
  return buildRegularGrid(source, config);
}
