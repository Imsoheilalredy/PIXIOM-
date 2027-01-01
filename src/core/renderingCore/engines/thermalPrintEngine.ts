import {
  applyChannelSeparation,
  clamp,
  createPaletteMatcher,
  hexToRgb,
  resolveActivePaletteHex,
  rgbLuminance255,
  type ColorCoreConfig,
  type RgbTuple,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  RenderAdaptiveOutput,
  RenderedAdaptiveCell,
  RenderGridOutput,
  RenderingEngine,
  RenderRegularOutput,
  ThermalPaperTone,
  ThermalPrintConfig,
} from '../types';
import { deterministicHash01 } from './patternHelpers';

const THERMAL_PAPER_STOCK: Record<ThermalPaperTone, { paper: RgbTuple; scorch: RgbTuple }> = {
  'bright-white': { paper: [246, 248, 250], scorch: [194, 198, 204] },
  'warm-receipt': { paper: [242, 237, 226], scorch: [186, 174, 154] },
  'aged-thermal': { paper: [229, 219, 196], scorch: [164, 146, 118] },
};

function mixRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

export const thermalPrintEngine: RenderingEngine<'thermal-print'> = {
  id: 'thermal-print',
  name: 'Thermal Print',
  shortName: 'Thermal',
  family: 'experimental',
  familyLabel: 'Experimental',
  description:
    'Direct thermal receipt and fax head simulation modeling printhead heat accumulation, vertical dark-run bleed, and fibrous thermal stock.',

  createDefaultConfig(): ThermalPrintConfig {
    return {
      heatThreshold: 132,
      burnIntensity: 58,
      paperTone: 'warm-receipt',
      inkDarkness: 86,
      grain: 28,
    };
  },

  validateConfig(config: ThermalPrintConfig): ThermalPrintConfig {
    const validTones: ThermalPaperTone[] = ['bright-white', 'warm-receipt', 'aged-thermal'];
    return {
      heatThreshold: clamp(Math.round(config.heatThreshold), 20, 235),
      burnIntensity: clamp(Math.round(config.burnIntensity), 0, 100),
      paperTone: validTones.includes(config.paperTone) ? config.paperTone : 'warm-receipt',
      inkDarkness: clamp(Math.round(config.inkDarkness), 30, 100),
      grain: clamp(Math.round(config.grain), 0, 100),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: ThermalPrintConfig
  ): RenderGridOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);

    const stock = THERMAL_PAPER_STOCK[cfg.paperTone];
    const inkLevel = Math.round(((100 - cfg.inkDarkness) / 100) * 68);
    const carbonInk: RgbTuple = [inkLevel, inkLevel + 2, inkLevel + 6];
    const burnFactor = cfg.burnIntensity / 100;
    const grainFactor = cfg.grain / 100;

    // Honor Palette Lock if user explicitly locked a custom/built-in palette
    const lockedMatcher =
      colorConfig.paletteLocked && colorConfig.mode === 'palette'
        ? createPaletteMatcher(
            resolveActivePaletteHex(colorConfig).map(hexToRgb),
            colorConfig.distanceMetric
          )
        : null;

    const shadeThermalPixel = (
      lum: number,
      headHeat: number,
      gx: number,
      gy: number
    ): { rgb: RgbTuple; nextHeat: number } => {
      // Deterministic paper fiber grain & tiny printhead micro-variation
      const fiber = (deterministicHash01(gx, gy, 71) - 0.5) * 2;
      const verticalStreak = (deterministicHash01(gx, 3, 19) - 0.5) * 0.6;
      const grainOffset = (fiber * 26 + verticalStreak * 14) * grainFactor;

      // Accumulated printhead heat lowers activation threshold (thermal hysteresis)
      const effectiveThreshold = cfg.heatThreshold + headHeat * 42 * burnFactor;
      const darkness = 255 - lum + grainOffset;
      const fired = darkness > 255 - effectiveThreshold;

      // Compute burn density (smooth leuco-dye activation + trailing vertical smear from hot head)
      let burnAmount = 0;
      let nextHeat: number;
      if (fired) {
        const over = clamp((darkness - (255 - effectiveThreshold)) / 92, 0, 1);
        burnAmount = clamp(0.68 + over * 0.32 + headHeat * 0.24 * burnFactor, 0, 1);
        nextHeat = clamp(headHeat * (0.56 + burnFactor * 0.24) + 0.42 + over * 0.22, 0, 1.35);
      } else {
        // Residual heat leaves a subtle vertical thermal tail right below dense dark runs
        const bleed = Math.max(0, headHeat - 0.42) * burnFactor * 0.62;
        burnAmount = clamp(bleed, 0, 0.55);
        nextHeat = headHeat * (0.46 + burnFactor * 0.22);
      }

      // Apply paper grain tint + scorch halo + leuco-dye carbon ink
      const paperBase: RgbTuple = [
        clamp(Math.round(stock.paper[0] + fiber * 11 * grainFactor), 0, 255),
        clamp(Math.round(stock.paper[1] + fiber * 10 * grainFactor), 0, 255),
        clamp(Math.round(stock.paper[2] + fiber * 9 * grainFactor), 0, 255),
      ];

      let outRgb: RgbTuple;
      if (burnAmount < 0.02) {
        outRgb = paperBase;
      } else if (burnAmount < 0.58) {
        outRgb = mixRgb(paperBase, stock.scorch, burnAmount / 0.58);
      } else {
        const inkT = (burnAmount - 0.58) / 0.42;
        outRgb = mixRgb(stock.scorch, carbonInk, 0.35 + inkT * 0.65);
      }

      if (lockedMatcher) {
        outRgb = lockedMatcher.match(outRgb[0], outRgb[1], outRgb[2]);
      }

      return { rgb: outRgb, nextHeat };
    };

    if (structure.kind === 'adaptive') {
      // Sort cell indices top-to-bottom so thermal printhead heat flows authentically downward
      const count = structure.cells.length;
      const order = Array.from({ length: count }, (_, i) => i).sort(
        (a, b) => structure.cells[a].y - structure.cells[b].y || structure.cells[a].x - structure.cells[b].x
      );

      const bins = Math.max(16, Math.min(256, Math.round(structure.sourceWidth / 4)));
      const headHeatBins = new Float32Array(bins);
      const renderedCells: RenderedAdaptiveCell[] = new Array(count);

      for (let oi = 0; oi < count; oi++) {
        const idx = order[oi];
        const c = structure.cells[idx];
        const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
        const lum = rgbLuminance255(sr, sg, sb);

        const binStart = clamp(Math.floor((c.x / Math.max(1, structure.sourceWidth)) * bins), 0, bins - 1);
        const binEnd = clamp(
          Math.floor(((c.x + c.width) / Math.max(1, structure.sourceWidth)) * bins),
          binStart,
          bins - 1
        );
        let avgHeat = 0;
        for (let b = binStart; b <= binEnd; b++) avgHeat += headHeatBins[b];
        avgHeat /= binEnd - binStart + 1;

        const { rgb, nextHeat } = shadeThermalPixel(lum, avgHeat, Math.round(c.x), Math.round(c.y));
        for (let b = binStart; b <= binEnd; b++) headHeatBins[b] = nextHeat;

        renderedCells[idx] = {
          x: c.x,
          y: c.y,
          width: c.width,
          height: c.height,
          r: rgb[0],
          g: rgb[1],
          b: rgb[2],
          a: c.a,
        };
      }

      const out: RenderAdaptiveOutput = {
        kind: 'adaptive',
        engineId: this.id,
        sourceWidth: structure.sourceWidth,
        sourceHeight: structure.sourceHeight,
        cells: renderedCells,
        cellCount: count,
        showCellBorders: structure.showCellBorders,
        renderMs: performance.now() - t0,
      };
      return out;
    }

    // Regular Grid: authentic column-wise top-to-bottom thermal printhead pass
    const { cols, rows, rgba: src } = structure;
    const out = new Uint8ClampedArray(cols * rows * 4);
    const headHeat = new Float32Array(cols);

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const idx = (row * cols + col) * 4;
        const [sr, sg, sb] = applyChannelSeparation(
          src[idx],
          src[idx + 1],
          src[idx + 2],
          colorConfig.channel,
          colorConfig.mode
        );
        const lum = rgbLuminance255(sr, sg, sb);
        const { rgb, nextHeat } = shadeThermalPixel(lum, headHeat[col], col, row);
        headHeat[col] = nextHeat;

        out[idx] = rgb[0];
        out[idx + 1] = rgb[1];
        out[idx + 2] = rgb[2];
        out[idx + 3] = src[idx + 3];
      }
    }

    const res: RenderRegularOutput = {
      kind: 'regular',
      engineId: this.id,
      cols,
      rows,
      rgba: out,
      renderMs: performance.now() - t0,
    };
    return res;
  },
};
