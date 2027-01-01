import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
  createPaletteMatcher,
  hexToRgb,
  quantizeChannel,
  resolveActivePaletteHex,
  rgbLuminance255,
  rgbToHex,
  type ColorCoreConfig,
  type RgbTuple,
} from '../../colorCore';
import type { PixelStructureResult } from '../../pixelStructureCore';
import type {
  ChromaSubsamplingMode,
  LowResConfig,
  RenderVectorOutput,
  RenderingEngine,
  VectorPrimitive,
} from '../types';
import { extractAdaptiveCellRects, extractPatternCells } from './patternHelpers';

function rgbToYCbCr(r: number, g: number, b: number): [number, number, number] {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return [y, cb, cr];
}

function yCbCrToRgb(y: number, cb: number, cr: number): RgbTuple {
  const r = y + 1.402 * (cr - 128);
  const g = y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128);
  const b = y + 1.772 * (cb - 128);
  return [
    Math.round(clamp(r, 0, 255)),
    Math.round(clamp(g, 0, 255)),
    Math.round(clamp(b, 0, 255)),
  ];
}

export const lowResEngine: RenderingEngine<'low-res'> = {
  id: 'low-res',
  name: 'Low Resolution',
  shortName: 'Low-Res',
  family: 'experimental',
  familyLabel: 'Experimental',
  description:
    'Retro low-bit hardware framebuffer reconstruction combining 1–5 bit channel posterization, YCbCr chroma subsampling, and optional pixel-grid seams.',

  createDefaultConfig(): LowResConfig {
    return {
      bitDepth: 3,
      chromaSubsampling: '4:2:0',
      gridSeam: 18,
      contrast: 8,
    };
  },

  validateConfig(config: LowResConfig): LowResConfig {
    const validChroma: ChromaSubsamplingMode[] = ['none', '4:2:2', '4:2:0', '4:1:1'];
    return {
      bitDepth: clamp(Math.round(config.bitDepth), 1, 5),
      chromaSubsampling: validChroma.includes(config.chromaSubsampling)
        ? config.chromaSubsampling
        : '4:2:0',
      gridSeam: clamp(Math.round(config.gridSeam), 0, 60),
      contrast: clamp(Math.round(config.contrast), -100, 100),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: LowResConfig
  ): RenderVectorOutput {
    const t0 = performance.now();
    const cfg = this.validateConfig(rawConfig);

    const levels = 1 << cfg.bitDepth; // 1-bit=2, 2-bit=4, 3-bit=8, 4-bit=16, 5-bit=32
    const monoDark = hexToRgb(colorConfig.monochrome.darkColor);
    const monoLight = hexToRgb(colorConfig.monochrome.lightColor);
    const matcher =
      colorConfig.mode === 'palette'
        ? createPaletteMatcher(
            resolveActivePaletteHex(colorConfig).map(hexToRgb),
            colorConfig.distanceMetric
          )
        : null;

    const cells = extractPatternCells(structure);
    const count = cells.length;

    // Step 1: Pre-adjust RGB & convert to YCbCr
    const yArr = new Float32Array(count);
    const cbArr = new Float32Array(count);
    const crArr = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const c = cells[i];
      const [sr, sg, sb] = applyChannelSeparation(c.r, c.g, c.b, colorConfig.channel, colorConfig.mode);
      const rAdj = adjustChannelTone(sr, 0, cfg.contrast);
      const gAdj = adjustChannelTone(sg, 0, cfg.contrast);
      const bAdj = adjustChannelTone(sb, 0, cfg.contrast);
      const [y, cb, cr] = rgbToYCbCr(rAdj, gAdj, bAdj);
      yArr[i] = y;
      cbArr[i] = cb;
      crArr[i] = cr;
    }

    // Step 2: Genuine YCbCr chroma subsampling (averages Cb/Cr across macroblocks while keeping crisp Y luma)
    if (cfg.chromaSubsampling !== 'none') {
      const bx = cfg.chromaSubsampling === '4:1:1' ? 4 : 2;
      const by = cfg.chromaSubsampling === '4:2:0' ? 2 : 1;

      if (structure.kind === 'regular') {
        const { cols, rows } = structure;
        for (let row = 0; row < rows; row += by) {
          for (let col = 0; col < cols; col += bx) {
            let sumCb = 0;
            let sumCr = 0;
            let n = 0;
            const rEnd = Math.min(rows, row + by);
            const cEnd = Math.min(cols, col + bx);
            for (let r = row; r < rEnd; r++) {
              for (let c = col; c < cEnd; c++) {
                const idx = r * cols + c;
                sumCb += cbArr[idx];
                sumCr += crArr[idx];
                n++;
              }
            }
            const avgCb = sumCb / Math.max(1, n);
            const avgCr = sumCr / Math.max(1, n);
            for (let r = row; r < rEnd; r++) {
              for (let c = col; c < cEnd; c++) {
                const idx = r * cols + c;
                cbArr[idx] = avgCb;
                crArr[idx] = avgCr;
              }
            }
          }
        }
      } else {
        // Spatial chroma macroblocks for Adaptive Quadtree cells
        const macroW = Math.max(8, (structure.sourceWidth / 80) * bx);
        const macroH = Math.max(8, (structure.sourceHeight / 60) * by);
        const buckets = new Map<string, { sumCb: number; sumCr: number; indices: number[] }>();
        for (let i = 0; i < count; i++) {
          const c = cells[i];
          const key = `${Math.floor(c.cx / macroW)}:${Math.floor(c.cy / macroH)}`;
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = { sumCb: 0, sumCr: 0, indices: [] };
            buckets.set(key, bucket);
          }
          bucket.sumCb += cbArr[i];
          bucket.sumCr += crArr[i];
          bucket.indices.push(i);
        }
        for (const bucket of buckets.values()) {
          const avgCb = bucket.sumCb / bucket.indices.length;
          const avgCr = bucket.sumCr / bucket.indices.length;
          for (let j = 0; j < bucket.indices.length; j++) {
            const idx = bucket.indices[j];
            cbArr[idx] = avgCb;
            crArr[idx] = avgCr;
          }
        }
      }
    }

    // Step 3: Bit-depth posterization + Color Core mapping + crisp vector rect emission
    const seamBgVal = Math.round(((60 - cfg.gridSeam) / 60) * 18);
    const seamBgHex = rgbToHex(seamBgVal, seamBgVal + 1, seamBgVal + 3);
    const seamRatio = (cfg.gridSeam / 100) * 0.24; // subtle hardware LCD/pixel grid gap

    const primitives: VectorPrimitive[] = [];

    for (let i = 0; i < count; i++) {
      const c = cells[i];
      if (c.a < 10) continue;

      const [rSub, gSub, bSub] = yCbCrToRgb(yArr[i], cbArr[i], crArr[i]);
      let finalRgb: RgbTuple;

      if (colorConfig.mode === 'monochrome') {
        const lum = quantizeChannel(rgbLuminance255(rSub, gSub, bSub), levels);
        const t = lum / 255;
        finalRgb = [
          Math.round(monoDark[0] + (monoLight[0] - monoDark[0]) * t),
          Math.round(monoDark[1] + (monoLight[1] - monoDark[1]) * t),
          Math.round(monoDark[2] + (monoLight[2] - monoDark[2]) * t),
        ];
      } else {
        const qr = quantizeChannel(rSub, levels);
        const qg = quantizeChannel(gSub, levels);
        const qb = quantizeChannel(bSub, levels);
        finalRgb = colorConfig.mode === 'palette' && matcher ? matcher.match(qr, qg, qb) : [qr, qg, qb];
      }

      const inset = cfg.gridSeam > 0 ? Math.min(1.6, Math.min(c.width, c.height) * seamRatio) : 0;
      const rw = Math.max(0.5, c.width - inset);
      const rh = Math.max(0.5, c.height - inset);

      primitives.push({
        type: 'rect',
        x: Math.round((c.x + inset * 0.5) * 100) / 100,
        y: Math.round((c.y + inset * 0.5) * 100) / 100,
        width: Math.round(rw * 100) / 100,
        height: Math.round(rh * 100) / 100,
        fill: rgbToHex(finalRgb[0], finalRgb[1], finalRgb[2]),
      });
    }

    return {
      kind: 'vector',
      engineId: this.id,
      structureKind: structure.kind,
      sourceWidth: structure.sourceWidth,
      sourceHeight: structure.sourceHeight,
      cols: structure.kind === 'regular' ? structure.cols : undefined,
      rows: structure.kind === 'regular' ? structure.rows : undefined,
      cellCount: structure.kind === 'adaptive' ? structure.cellCount : undefined,
      adaptiveCellRects: extractAdaptiveCellRects(structure),
      showCellBorders: structure.kind === 'adaptive' ? structure.showCellBorders : undefined,
      backgroundColor: seamBgHex,
      primitives,
      primitiveCount: primitives.length,
      renderMs: performance.now() - t0,
    };
  },
};
