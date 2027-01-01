import {
  adjustChannelTone,
  applyChannelSeparation,
  clamp,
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
import type {
  CgaConfig,
  CgaPalettePreset,
  RenderedAdaptiveCell,
  RenderGridOutput,
  RenderingEngine,
} from '../types';

/**
 * Authentic IBM CGA 16-Color IRGB Hardware Palette (IBM 5153 monitor specification,
 * including the hardware brown tweak at index 6: #aa5500 instead of dark yellow #aaaa00).
 */
export const CGA_IRGB_16: readonly { readonly name: string; readonly hex: string; readonly rgb: RgbTuple }[] = [
  { name: 'Black', hex: '#000000', rgb: [0, 0, 0] },
  { name: 'Blue', hex: '#0000aa', rgb: [0, 0, 170] },
  { name: 'Green', hex: '#00aa00', rgb: [0, 170, 0] },
  { name: 'Cyan', hex: '#00aaaa', rgb: [0, 170, 170] },
  { name: 'Red', hex: '#aa0000', rgb: [170, 0, 0] },
  { name: 'Magenta', hex: '#aa00aa', rgb: [170, 0, 170] },
  { name: 'Brown', hex: '#aa5500', rgb: [170, 85, 0] },
  { name: 'Light Gray', hex: '#aaaaaa', rgb: [170, 170, 170] },
  { name: 'Dark Gray', hex: '#555555', rgb: [85, 85, 85] },
  { name: 'Light Blue', hex: '#5555ff', rgb: [85, 85, 255] },
  { name: 'Light Green', hex: '#55ff55', rgb: [85, 255, 85] },
  { name: 'Light Cyan', hex: '#55ffff', rgb: [85, 255, 255] },
  { name: 'Light Red', hex: '#ff5555', rgb: [255, 85, 85] },
  { name: 'Light Magenta', hex: '#ff55ff', rgb: [255, 85, 255] },
  { name: 'Yellow', hex: '#ffff55', rgb: [255, 255, 85] },
  { name: 'White', hex: '#ffffff', rgb: [255, 255, 255] },
];

export const CGA_PALETTE_OPTIONS: readonly {
  readonly id: CgaPalettePreset;
  readonly label: string;
  readonly foregroundIndices: readonly [number, number, number];
}[] = [
  { id: 'p1-high', label: 'Palette 1 High (Cyan / Magenta / White)', foregroundIndices: [11, 13, 15] },
  { id: 'p1-low', label: 'Palette 1 Low (Cyan / Magenta / Gray)', foregroundIndices: [3, 5, 7] },
  { id: 'p0-high', label: 'Palette 0 High (Green / Red / Yellow)', foregroundIndices: [10, 12, 14] },
  { id: 'p0-low', label: 'Palette 0 Low (Green / Red / Brown)', foregroundIndices: [2, 4, 6] },
  { id: 'mode5-high', label: 'Mode 5 High (Cyan / Red / White)', foregroundIndices: [11, 12, 15] },
  { id: 'mode5-low', label: 'Mode 5 Low (Cyan / Red / Gray)', foregroundIndices: [3, 4, 7] },
];

export function resolveCgaHardwarePalette(
  preset: CgaPalettePreset,
  backgroundIndex: number
): RgbTuple[] {
  const bg = CGA_IRGB_16[clamp(Math.round(backgroundIndex), 0, 15)]?.rgb ?? CGA_IRGB_16[0].rgb;
  const spec = CGA_PALETTE_OPTIONS.find((p) => p.id === preset) ?? CGA_PALETTE_OPTIONS[0];
  return [
    bg,
    CGA_IRGB_16[spec.foregroundIndices[0]].rgb,
    CGA_IRGB_16[spec.foregroundIndices[1]].rgb,
    CGA_IRGB_16[spec.foregroundIndices[2]].rgb,
  ];
}

function resolveEffectiveCgaPalette(cfg: CgaConfig, colorConfig: ColorCoreConfig): RgbTuple[] {
  // Respect locked custom/extracted/built-in palette when Palette Lock is active
  if (colorConfig.paletteLocked && colorConfig.mode === 'palette') {
    const locked = resolveActivePaletteHex(colorConfig)
      .map(hexToRgb)
      .sort((a, b) => rgbLuminance255(a[0], a[1], a[2]) - rgbLuminance255(b[0], b[1], b[2]));
    if (locked.length >= 4) {
      const last = locked.length - 1;
      return [
        locked[0],
        locked[Math.round(last / 3)],
        locked[Math.round((last * 2) / 3)],
        locked[last],
      ];
    }
    if (locked.length >= 2) return locked;
  }
  return resolveCgaHardwarePalette(cfg.palette, cfg.backgroundIndex);
}

/**
 * Matches an RGB input against the 4-color CGA palette using a tunable Luma vs Chroma weight
 * in CIE L*a*b* space (0% = pure luminance match, 100% = full chroma-weighted match).
 */
function matchCgaColor(
  r: number,
  g: number,
  b: number,
  paletteRgb: readonly RgbTuple[],
  paletteLab: readonly LabTuple[],
  chromaWeightRatio: number
): RgbTuple {
  const lab = rgbToLab(r, g, b);
  const lumaWeight = 1.6 - chromaWeightRatio * 0.9; // strong luminance anchor at low chromaWeight
  const abWeight = chromaWeightRatio * chromaWeightRatio * 1.45;

  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < paletteLab.length; i++) {
    const p = paletteLab[i];
    const dL = lab[0] - p[0];
    const da = lab[1] - p[1];
    const db = lab[2] - p[2];
    const dist = dL * dL * lumaWeight + (da * da + db * db) * abWeight;
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return paletteRgb[bestIdx] ?? paletteRgb[0];
}

export const cgaEngine: RenderingEngine<'cga'> = {
  id: 'cga',
  name: 'CGA Hardware',
  shortName: 'CGA',
  family: 'classic-bitmap',
  familyLabel: 'Classic Bitmap',
  description:
    'Authentic IBM CGA 4-color hardware graphics modes with selectable 16-color IRGB background and luma/chroma balance.',

  createDefaultConfig(): CgaConfig {
    return {
      palette: 'p1-high',
      backgroundIndex: 0,
      chromaWeight: 58,
      brightness: 0,
      contrast: 10,
    };
  },

  validateConfig(config: CgaConfig): CgaConfig {
    const validPreset = CGA_PALETTE_OPTIONS.some((p) => p.id === config.palette)
      ? config.palette
      : 'p1-high';
    return {
      palette: validPreset,
      backgroundIndex: Math.round(clamp(config.backgroundIndex, 0, 15)),
      chromaWeight: Math.round(clamp(config.chromaWeight, 0, 100)),
      brightness: Math.round(clamp(config.brightness, -100, 100)),
      contrast: Math.round(clamp(config.contrast, -100, 100)),
    };
  },

  render(
    structure: PixelStructureResult,
    colorConfig: ColorCoreConfig,
    rawConfig: CgaConfig
  ): RenderGridOutput {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = this.validateConfig(rawConfig);
    const paletteRgb = resolveEffectiveCgaPalette(cfg, colorConfig);
    const paletteLab = paletteRgb.map((p) => rgbToLab(p[0], p[1], p[2]));
    const activeHardwarePalette = paletteRgb.map((p) => rgbToHex(p[0], p[1], p[2]));
    const chromaRatio = cfg.chromaWeight / 100;

    const mapPixel = (rIn: number, gIn: number, bIn: number): RgbTuple => {
      const [sr, sg, sb] = applyChannelSeparation(
        rIn,
        gIn,
        bIn,
        colorConfig.channel,
        colorConfig.mode
      );
      const r = adjustChannelTone(sr, cfg.brightness, cfg.contrast);
      const g = adjustChannelTone(sg, cfg.brightness, cfg.contrast);
      const b = adjustChannelTone(sb, cfg.brightness, cfg.contrast);
      return matchCgaColor(r, g, b, paletteRgb, paletteLab, chromaRatio);
    };

    if (structure.kind === 'adaptive') {
      const { cells } = structure;
      const rendered: RenderedAdaptiveCell[] = new Array(cells.length);
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const [r, g, b] = mapPixel(c.r, c.g, c.b);
        rendered[i] = {
          x: c.x,
          y: c.y,
          width: c.width,
          height: c.height,
          r,
          g,
          b,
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
      const [r, g, b] = mapPixel(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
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
