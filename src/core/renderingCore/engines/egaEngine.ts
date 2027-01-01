import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
  createPaletteMatcher,
  deltaE76Sq,
  hexToRgb,
  resolveActivePaletteHex,
  rgbLuminance255,
  rgbToHex,
  rgbToLab,
  type ColorCoreConfig,
  type LabTuple,
  type RgbTuple,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import { CGA_IRGB_16 } from './cgaEngine';
import type {
  EgaConfig,
  RenderedAdaptiveCell,
  RenderGridOutput,
  RenderingEngine,
} from '../types';

const EGA_LEVELS = [0x00, 0x55, 0xaa, 0xff] as const;

/** Authentic IBM EGA 64-color master palette (2-bit per RGB channel: 4 x 4 x 4 = 64 colors) */
export const EGA_MASTER_64: readonly RgbTuple[] = (() => {
  const list: RgbTuple[] = [];
  for (let r = 0; r < 4; r++) {
    for (let g = 0; g < 4; g++) {
      for (let b = 0; b < 4; b++) {
        list.push([EGA_LEVELS[r], EGA_LEVELS[g], EGA_LEVELS[b]]);
      }
    }
  }
  return list;
})();

const EGA_MASTER_64_LAB: readonly LabTuple[] = EGA_MASTER_64.map((c) => rgbToLab(c[0], c[1], c[2]));

/** Canonical IBM EGA 16-color default palette (matches 16-color IRGB with brown #aa5500) */
export const EGA_STANDARD_16: readonly RgbTuple[] = CGA_IRGB_16.map((entry) => entry.rgb);

function boostSaturationRgb(r: number, g: number, b: number, saturationPct: number): RgbTuple {
  if (saturationPct === 0) return [r, g, b];
  const factor = 1 + clamp(saturationPct, -100, 100) / 100;
  const lum = rgbLuminance255(r, g, b);
  return [
    clamp(lum + (r - lum) * factor, 0, 255),
    clamp(lum + (g - lum) * factor, 0, 255),
    clamp(lum + (b - lum) * factor, 0, 255),
  ];
}

function quantizeToEga64Index(r: number, g: number, b: number): number {
  const ri = Math.min(3, Math.floor((clamp(r, 0, 255) + 42.5) / 85));
  const gi = Math.min(3, Math.floor((clamp(g, 0, 255) + 42.5) / 85));
  const bi = Math.min(3, Math.floor((clamp(b, 0, 255) + 42.5) / 85));
  return (ri << 4) | (gi << 2) | bi;
}

/**
 * Selects the optimal 16 hardware color registers from the 64-color EGA master space
 * using histogram-weighted perceptual max-coverage selection (balances frequency + gamut spread).
 */
export function selectOptimal16From64Ega(binWeights: Float64Array): RgbTuple[] {
  const selectedIndices: number[] = [];
  const used = new Uint8Array(64);

  // Pick the highest-weight bin as anchor
  let firstIdx = 0;
  let maxW = -1;
  for (let i = 0; i < 64; i++) {
    if (binWeights[i] > maxW) {
      maxW = binWeights[i];
      firstIdx = i;
    }
  }
  selectedIndices.push(firstIdx);
  used[firstIdx] = 1;

  // Greedily pick remaining 15 registers maximizing log(weight) * min Lab distance to chosen set
  while (selectedIndices.length < 16) {
    let bestIdx = -1;
    let bestScore = -1;

    for (let i = 0; i < 64; i++) {
      if (used[i]) continue;
      const w = binWeights[i];
      if (w <= 0) continue;

      let minDist = Infinity;
      const labI = EGA_MASTER_64_LAB[i];
      for (let s = 0; s < selectedIndices.length; s++) {
        const d = deltaE76Sq(labI, EGA_MASTER_64_LAB[selectedIndices[s]]);
        if (d < minDist) minDist = d;
      }

      const score = Math.sqrt(w) * (Math.sqrt(minDist) + 4);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    selectedIndices.push(bestIdx);
    used[bestIdx] = 1;
  }

  // Pad with unused Standard 16 anchors if image had fewer than 16 occupied 64-color bins
  if (selectedIndices.length < 16) {
    for (let i = 0; i < 64 && selectedIndices.length < 16; i++) {
      if (!used[i]) {
        selectedIndices.push(i);
        used[i] = 1;
      }
    }
  }

  return selectedIndices
    .map((idx) => EGA_MASTER_64[idx])
    .sort((a, b) => rgbLuminance255(a[0], a[1], a[2]) - rgbLuminance255(b[0], b[1], b[2]));
}

export const egaEngine: RenderingEngine<'ega'> = {
  id: 'ega',
  name: 'EGA Hardware',
  shortName: 'EGA',
  family: 'classic-bitmap',
  familyLabel: 'Classic Bitmap',
  description:
    'Authentic IBM EGA 16-color renderer supporting both the Standard 16 IRGB table and Optimal 16-from-64 hardware register selection.',

  createDefaultConfig(): EgaConfig {
    return {
      paletteMode: 'optimal-16-of-64',
      contrast: 8,
      saturation: 15,
      brightness: 0,
    };
  },

  validateConfig(config: EgaConfig): EgaConfig {
    return {
      paletteMode: config.paletteMode === 'standard-16' ? 'standard-16' : 'optimal-16-of-64',
      contrast: Math.round(clamp(config.contrast, -100, 100)),
      saturation: Math.round(clamp(config.saturation, -100, 100)),
      brightness: Math.round(clamp(config.brightness, -100, 100)),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: EgaConfig
  ): RenderGridOutput {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = this.validateConfig(rawConfig);

    const preprocess = (rIn: number, gIn: number, bIn: number): RgbTuple => {
      const [sr, sg, sb] = applyChannelSeparation(
        rIn,
        gIn,
        bIn,
        colorConfig.channel,
        colorConfig.mode
      );
      const rc = adjustChannelTone(sr, cfg.brightness, cfg.contrast);
      const gc = adjustChannelTone(sg, cfg.brightness, cfg.contrast);
      const bc = adjustChannelTone(sb, cfg.brightness, cfg.contrast);
      return boostSaturationRgb(rc, gc, bc, cfg.saturation);
    };

    // Determine effective 16-color palette (respects Palette Lock if user locked a custom/extracted palette)
    let paletteRgb: readonly RgbTuple[];
    if (colorConfig.paletteLocked && colorConfig.mode === 'palette') {
      paletteRgb = resolveActivePaletteHex(colorConfig).map(hexToRgb);
    } else if (cfg.paletteMode === 'standard-16') {
      paletteRgb = EGA_STANDARD_16;
    } else {
      const hist = new Float64Array(64);
      if (structure.kind === 'adaptive') {
        for (let i = 0; i < structure.cells.length; i++) {
          const c = structure.cells[i];
          const [r, g, b] = preprocess(c.r, c.g, c.b);
          hist[quantizeToEga64Index(r, g, b)] += c.width * c.height;
        }
      } else {
        const total = structure.cols * structure.rows;
        for (let i = 0; i < total; i++) {
          const idx = i * 4;
          const [r, g, b] = preprocess(
            structure.rgba[idx],
            structure.rgba[idx + 1],
            structure.rgba[idx + 2]
          );
          hist[quantizeToEga64Index(r, g, b)] += 1;
        }
      }
      paletteRgb = selectOptimal16From64Ega(hist);
    }

    const matcher = createPaletteMatcher(paletteRgb, colorConfig.distanceMetric);
    const activeHardwarePalette = paletteRgb.map((c) => rgbToHex(c[0], c[1], c[2]));

    if (structure.kind === 'adaptive') {
      const { cells } = structure;
      const rendered: RenderedAdaptiveCell[] = new Array(cells.length);
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const [r, g, b] = preprocess(c.r, c.g, c.b);
        const matched = matcher.match(r, g, b);
        rendered[i] = {
          x: c.x,
          y: c.y,
          width: c.width,
          height: c.height,
          r: matched[0],
          g: matched[1],
          b: matched[2],
          a: c.a,
        };
      }
      const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return {
        kind: 'adaptive',
        engineId: this.id,
        sourceWidth: structure.sourceWidth,
        sourceHeight: structure.sourceHeight,
        cells: rendered,
        cellCount: rendered.length,
        showCellBorders: structure.showCellBorders,
        activeHardwarePalette,
        renderMs: Math.max(0, endMs - startMs),
      };
    }

    const { cols, rows, rgba } = structure;
    const total = cols * rows;
    const out = new Uint8ClampedArray(total * 4);
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const [r, g, b] = preprocess(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      const matched = matcher.match(r, g, b);
      out[idx] = matched[0];
      out[idx + 1] = matched[1];
      out[idx + 2] = matched[2];
      out[idx + 3] = rgba[idx + 3];
    }

    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      kind: 'regular',
      engineId: this.id,
      cols,
      rows,
      rgba: out,
      activeHardwarePalette,
      renderMs: Math.max(0, endMs - startMs),
    };
  },
};
