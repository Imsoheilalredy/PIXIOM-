import { atkinsonEngine } from './engines/atkinsonEngine';
import { bayerEngine } from './engines/bayerEngine';
import { blockCharacterEngine } from './engines/blockCharacterEngine';
import { blueNoiseEngine } from './engines/blueNoiseEngine';
import { cgaEngine } from './engines/cgaEngine';
import { crosshatchEngine } from './engines/crosshatchEngine';
import { egaEngine } from './engines/egaEngine';
import { floydSteinbergEngine } from './engines/floydSteinbergEngine';
import { halftoneCircleEngine } from './engines/halftoneCircleEngine';
import { halftoneSquareEngine } from './engines/halftoneSquareEngine';
import { ledMatrixEngine } from './engines/ledMatrixEngine';
import { lowResEngine } from './engines/lowResEngine';
import { oneBitEngine } from './engines/oneBitEngine';
import { patternBitmapEngine } from './engines/patternBitmapEngine';
import { phosphorGridEngine } from './engines/phosphorGridEngine';
import { scanlineEngine } from './engines/scanlineEngine';
import { stippleEngine } from './engines/stippleEngine';
import { thermalPrintEngine } from './engines/thermalPrintEngine';
import { twoBitEngine } from './engines/twoBitEngine';
import type { EngineFamilyId, EngineId, RenderingEngine } from './types';

export interface EngineFamilyGroup {
  readonly id: EngineFamilyId;
  readonly label: string;
  readonly engines: readonly RenderingEngine[];
}

export class RenderingEngineRegistry {
  private readonly engines = new Map<EngineId, RenderingEngine>();

  register<TId extends EngineId>(engine: RenderingEngine<TId>): void {
    if (this.engines.has(engine.id)) {
      throw new Error(`Rendering engine "${engine.id}" is already registered.`);
    }
    this.engines.set(engine.id, engine as unknown as RenderingEngine);
  }

  get<TId extends EngineId>(id: TId): RenderingEngine<TId> {
    const engine = this.engines.get(id);
    if (!engine) {
      throw new Error(`Rendering engine "${id}" is not registered.`);
    }
    return engine as unknown as RenderingEngine<TId>;
  }

  list(): RenderingEngine[] {
    return Array.from(this.engines.values());
  }

  listByFamily(): EngineFamilyGroup[] {
    const grouped = new Map<EngineFamilyId, { label: string; engines: RenderingEngine[] }>();
    for (const engine of this.engines.values()) {
      const existing = grouped.get(engine.family);
      if (existing) {
        existing.engines.push(engine);
      } else {
        grouped.set(engine.family, {
          label: engine.familyLabel,
          engines: [engine],
        });
      }
    }
    return Array.from(grouped.entries()).map(([id, entry]) => ({
      id,
      label: entry.label,
      engines: entry.engines,
    }));
  }
}

export function createDefaultEngineRegistry(): RenderingEngineRegistry {
  const registry = new RenderingEngineRegistry();
  // Classic Bitmap family (5)
  registry.register(oneBitEngine);
  registry.register(twoBitEngine);
  registry.register(patternBitmapEngine);
  registry.register(cgaEngine);
  registry.register(egaEngine);
  // Dithering family (4)
  registry.register(floydSteinbergEngine);
  registry.register(atkinsonEngine);
  registry.register(bayerEngine);
  registry.register(blueNoiseEngine);
  // Pattern Rendering family (4)
  registry.register(halftoneCircleEngine);
  registry.register(halftoneSquareEngine);
  registry.register(crosshatchEngine);
  registry.register(stippleEngine);
  // Display Simulation family (4)
  registry.register(ledMatrixEngine);
  registry.register(scanlineEngine);
  registry.register(phosphorGridEngine);
  registry.register(blockCharacterEngine);
  // Experimental family (2)
  registry.register(thermalPrintEngine);
  registry.register(lowResEngine);
  return registry;
}

export const engineRegistry = createDefaultEngineRegistry();
