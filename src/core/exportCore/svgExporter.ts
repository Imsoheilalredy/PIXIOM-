import { rgbToHex } from '../colorCore';
import type {
  EngineId,
  RenderAdaptiveOutput,
  RenderGridOutput,
  RenderRegularOutput,
  RenderVectorOutput,
  VectorPrimitive,
} from '../renderingCore';
import { filterRenderOutputByMask } from '../segmentationCore';
import type {
  SegmentationExportContext,
  SvgCoordinatePrecision,
  SvgExportOptions,
  SvgExportResult,
  SvgVectorStats,
} from './types';

const CRISP_EDGE_ENGINES = new Set<EngineId>([
  'one-bit',
  '2bit',
  'cga',
  'ega',
  'floyd-steinberg',
  'atkinson',
  'bayer',
  'blue-noise',
  'thermal-print',
  'low-res',
  'block-character',
  'scanline',
]);

const MOBILE_HEAVY_ELEMENT_THRESHOLD = 28_000;
const MOBILE_HEAVY_BYTES_THRESHOLD = 2.5 * 1024 * 1024;

export function createDefaultSvgExportOptions(): SvgExportOptions {
  return {
    optimizeMerge: true,
    includeBackground: true,
    precision: 'high',
  };
}

/**
 * Formats numbers cleanly to 1 decimal ('compact') or 2 decimals ('high'),
 * stripping redundant trailing zeroes and negative zero.
 */
export function formatSvgNumber(value: number, precision: SvgCoordinatePrecision): string {
  const factor = precision === 'compact' ? 10 : 100;
  const rounded = Math.round(value * factor) / factor;
  if (Math.abs(rounded) < 1e-6) return '0';
  if (Number.isInteger(rounded)) return String(rounded);
  return precision === 'compact'
    ? rounded.toFixed(1).replace(/\.0$/, '')
    : rounded.toFixed(2).replace(/\.?0+$/, '');
}

/**
 * Formats timestamped PIXIOM SVG export filename:
 * `pixiom-export-<engineId>-<YYYYMMDD-HHMMSS>.svg`
 */
export function buildSvgExportFilename(engineId: EngineId, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `pixiom-export-${engineId}-${stamp}.svg`;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function escapeXmlAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function alphaToSvgOpacity(alpha255: number): string | null {
  if (alpha255 >= 254) return null;
  return (alpha255 / 255).toFixed(2).replace(/\.?0+$/, '');
}

interface ColorRect {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  opacity?: string;
}

/**
 * Merges horizontally contiguous same-height, same-color rects using Run-Length Encoding (RLE).
 * Used by Adaptive Grid cells and contiguous unrotated Vector rects (e.g. Low Resolution, Block Character).
 */
function mergeHorizontalSameHeightRects(rects: readonly ColorRect[]): ColorRect[] {
  if (rects.length <= 1) return [...rects];

  // Bucket by quantized (y, height) band
  const bands = new Map<string, ColorRect[]>();
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const key = `${Math.round(r.y * 100)}|${Math.round(r.height * 100)}`;
    let list = bands.get(key);
    if (!list) {
      list = [];
      bands.set(key, list);
    }
    list.push(r);
  }

  const merged: ColorRect[] = [];
  for (const list of bands.values()) {
    list.sort((a, b) => a.x - b.x);
    let cur = { ...list[0] };
    for (let i = 1; i < list.length; i++) {
      const next = list[i];
      const touches = Math.abs(cur.x + cur.width - next.x) <= 0.05;
      if (touches && cur.fill === next.fill && cur.opacity === next.opacity) {
        cur.width = next.x + next.width - cur.x;
      } else {
        merged.push(cur);
        cur = { ...next };
      }
    }
    merged.push(cur);
  }

  return merged;
}

function appendGroupedRects(
  parts: string[],
  rects: readonly ColorRect[],
  precision: SvgCoordinatePrecision
): { elementCount: number; groupCount: number } {
  const byStyle = new Map<string, { fill: string; opacity?: string; items: ColorRect[] }>();
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const key = r.opacity ? `${r.fill}|${r.opacity}` : r.fill;
    let bucket = byStyle.get(key);
    if (!bucket) {
      bucket = { fill: r.fill, opacity: r.opacity, items: [] };
      byStyle.set(key, bucket);
    }
    bucket.items.push(r);
  }

  let elementCount = 0;
  let groupCount = 0;

  for (const group of byStyle.values()) {
    if (group.items.length === 0) continue;
    groupCount++;
    const opacityAttr = group.opacity ? ` fill-opacity="${group.opacity}"` : '';
    parts.push(`<g fill="${escapeXmlAttr(group.fill)}"${opacityAttr}>`);
    for (let i = 0; i < group.items.length; i++) {
      const r = group.items[i];
      const xStr = formatSvgNumber(r.x, precision);
      const yStr = formatSvgNumber(r.y, precision);
      const wStr = formatSvgNumber(r.width, precision);
      const hStr = formatSvgNumber(r.height, precision);
      parts.push(`<rect x="${xStr}" y="${yStr}" width="${wStr}" height="${hStr}"/>`);
      elementCount++;
    }
    parts.push('</g>');
  }

  return { elementCount, groupCount };
}

function buildRegularGridSvgBody(
  output: RenderRegularOutput,
  viewW: number,
  viewH: number,
  options: SvgExportOptions,
  parts: string[]
): { elementCount: number; rawElementCount: number; groupCount: number } {
  const { cols, rows, rgba } = output;
  const totalCells = cols * rows;
  const cellW = viewW / Math.max(1, cols);
  const cellH = viewH / Math.max(1, rows);

  // Decode hex per cell & track frequency of opaque colors to pick dominant background
  const cellHex = new Array<string>(totalCells);
  const cellAlpha = new Uint8Array(totalCells);
  const freq = new Map<string, number>();
  let opaqueCount = 0;

  for (let i = 0; i < totalCells; i++) {
    const idx = i * 4;
    const a = rgba[idx + 3];
    cellAlpha[i] = a;
    if (a === 0) {
      cellHex[i] = '';
      continue;
    }
    const hex = rgbToHex(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
    cellHex[i] = hex;
    opaqueCount++;
    if (a >= 254) {
      freq.set(hex, (freq.get(hex) ?? 0) + 1);
    }
  }

  let dominantHex: string | null = null;
  let maxFreq = 0;
  for (const [hex, count] of freq.entries()) {
    if (count > maxFreq) {
      maxFreq = count;
      dominantHex = hex;
    }
  }

  let elementCount = 0;
  const skipBgColor = options.includeBackground && options.optimizeMerge ? dominantHex : null;

  if (options.includeBackground && dominantHex) {
    parts.push(
      `<rect width="${formatSvgNumber(viewW, options.precision)}" height="${formatSvgNumber(viewH, options.precision)}" fill="${dominantHex}"/>`
    );
    elementCount++;
  }

  const rects: ColorRect[] = [];

  const snap = (val: number): number => {
    const f = options.precision === 'compact' ? 10 : 100;
    return Math.round(val * f) / f;
  };

  for (let row = 0; row < rows; row++) {
    const y0 = snap(row * cellH);
    const y1 = snap((row + 1) * cellH);
    const rowH = Math.max(0.01, y1 - y0);
    const rowOffset = row * cols;

    if (options.optimizeMerge) {
      let col = 0;
      while (col < cols) {
        const i = rowOffset + col;
        const a = cellAlpha[i];
        const hex = cellHex[i];
        if (a === 0 || (a >= 254 && hex === skipBgColor)) {
          col++;
          continue;
        }
        const startCol = col;
        col++;
        while (col < cols && cellAlpha[rowOffset + col] === a && cellHex[rowOffset + col] === hex) {
          col++;
        }
        const x0 = snap(startCol * cellW);
        const x1 = snap(col * cellW);
        const op = alphaToSvgOpacity(a) ?? undefined;
        rects.push({ x: x0, y: y0, width: Math.max(0.01, x1 - x0), height: rowH, fill: hex, opacity: op });
      }
    } else {
      for (let col = 0; col < cols; col++) {
        const i = rowOffset + col;
        const a = cellAlpha[i];
        const hex = cellHex[i];
        if (a === 0) continue;
        const x0 = snap(col * cellW);
        const x1 = snap((col + 1) * cellW);
        const op = alphaToSvgOpacity(a) ?? undefined;
        rects.push({ x: x0, y: y0, width: Math.max(0.01, x1 - x0), height: rowH, fill: hex, opacity: op });
      }
    }
  }

  const grouped = appendGroupedRects(parts, rects, options.precision);
  return {
    elementCount: elementCount + grouped.elementCount,
    rawElementCount: opaqueCount + (options.includeBackground && dominantHex ? 1 : 0),
    groupCount: grouped.groupCount,
  };
}

function buildAdaptiveGridSvgBody(
  output: RenderAdaptiveOutput,
  options: SvgExportOptions,
  parts: string[]
): { elementCount: number; rawElementCount: number; groupCount: number } {
  const { cells, sourceWidth, sourceHeight, showCellBorders } = output;

  // Area-weighted dominant color detection for background absorption
  const areaByHex = new Map<string, number>();
  let opaqueCount = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.a === 0) continue;
    opaqueCount++;
    if (c.a >= 254) {
      const hex = rgbToHex(c.r, c.g, c.b);
      areaByHex.set(hex, (areaByHex.get(hex) ?? 0) + c.width * c.height);
    }
  }

  let dominantHex: string | null = null;
  let maxArea = 0;
  for (const [hex, area] of areaByHex.entries()) {
    if (area > maxArea) {
      maxArea = area;
      dominantHex = hex;
    }
  }

  let elementCount = 0;
  const skipBgColor = options.includeBackground && options.optimizeMerge ? dominantHex : null;

  if (options.includeBackground && dominantHex) {
    parts.push(
      `<rect width="${formatSvgNumber(sourceWidth, options.precision)}" height="${formatSvgNumber(sourceHeight, options.precision)}" fill="${dominantHex}"/>`
    );
    elementCount++;
  }

  const rawRects: ColorRect[] = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.a === 0) continue;
    const hex = rgbToHex(c.r, c.g, c.b);
    if (c.a >= 254 && hex === skipBgColor) continue;
    const op = alphaToSvgOpacity(c.a) ?? undefined;
    rawRects.push({
      x: c.x,
      y: c.y,
      width: c.width,
      height: c.height,
      fill: hex,
      opacity: op,
    });
  }

  const finalRects = options.optimizeMerge ? mergeHorizontalSameHeightRects(rawRects) : rawRects;
  const grouped = appendGroupedRects(parts, finalRects, options.precision);
  elementCount += grouped.elementCount;
  let groupCount = grouped.groupCount;

  if (showCellBorders && cells.length > 0) {
    groupCount++;
    parts.push('<g fill="none" stroke="#87baff" stroke-opacity="0.28" stroke-width="0.75">');
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      parts.push(
        `<rect x="${formatSvgNumber(c.x, options.precision)}" y="${formatSvgNumber(c.y, options.precision)}" width="${formatSvgNumber(c.width, options.precision)}" height="${formatSvgNumber(c.height, options.precision)}"/>`
      );
      elementCount++;
    }
    parts.push('</g>');
  }

  return {
    elementCount,
    rawElementCount: opaqueCount + (options.includeBackground && dominantHex ? 1 : 0),
    groupCount,
  };
}

function flushVectorLayer(
  layer: readonly VectorPrimitive[],
  skipPlainRectFill: string | null,
  options: SvgExportOptions,
  parts: string[]
): { elementCount: number; groupCount: number } {
  const { precision, optimizeMerge } = options;

  // Separate mergeable axis-aligned sharp opaque rects from general primitives so RLE merging applies cleanly
  const plainRects: ColorRect[] = [];
  const circleGroups = new Map<
    string,
    { fill: string; opacity?: string; items: Extract<VectorPrimitive, { type: 'circle' }>[] }
  >();
  const ringCircleGroups = new Map<
    string,
    {
      stroke: string;
      strokeWidth: string;
      opacity?: string;
      items: Extract<VectorPrimitive, { type: 'circle' }>[];
    }
  >();
  const styledRectGroups = new Map<
    string,
    { fill: string; opacity?: string; items: Extract<VectorPrimitive, { type: 'rect' }>[] }
  >();
  const lineGroups = new Map<
    string,
    {
      stroke: string;
      strokeWidth: string;
      lineCap: 'round' | 'butt' | 'square';
      opacity?: string;
      items: Extract<VectorPrimitive, { type: 'line' }>[];
    }
  >();
  const polygonGroups = new Map<
    string,
    {
      fill: string;
      stroke?: string;
      strokeWidth?: string;
      lineJoin: 'round' | 'miter' | 'bevel';
      opacity?: string;
      items: Extract<VectorPrimitive, { type: 'polygon' }>[];
    }
  >();
  const pathGroups = new Map<
    string,
    {
      fill: string;
      stroke?: string;
      strokeWidth?: string;
      lineCap: 'round' | 'butt' | 'square';
      lineJoin: 'round' | 'miter' | 'bevel';
      opacity?: string;
      items: Extract<VectorPrimitive, { type: 'path' }>[];
    }
  >();

  for (let i = 0; i < layer.length; i++) {
    const p = layer[i];
    const opNum = p.opacity ?? 1;
    const opStr = opNum < 0.995 ? formatSvgNumber(opNum, 'high') : undefined;

    if (p.type === 'circle') {
      if (p.fill === 'none' && p.stroke && (p.strokeWidth ?? 0) > 0) {
        const sw = formatSvgNumber(p.strokeWidth ?? 1, precision);
        const key = `${p.stroke}|${sw}|${opStr ?? ''}`;
        let grp = ringCircleGroups.get(key);
        if (!grp) {
          grp = { stroke: p.stroke, strokeWidth: sw, opacity: opStr, items: [] };
          ringCircleGroups.set(key, grp);
        }
        grp.items.push(p);
      } else {
        const key = opStr ? `${p.fill}|${opStr}` : p.fill;
        let grp = circleGroups.get(key);
        if (!grp) {
          grp = { fill: p.fill, opacity: opStr, items: [] };
          circleGroups.set(key, grp);
        }
        grp.items.push(p);
      }
    } else if (p.type === 'line') {
      const sw = formatSvgNumber(p.strokeWidth, precision);
      const lineCap = p.lineCap ?? 'round';
      const key = `${p.stroke}|${sw}|${lineCap}|${opStr ?? ''}`;
      let grp = lineGroups.get(key);
      if (!grp) {
        grp = { stroke: p.stroke, strokeWidth: sw, lineCap, opacity: opStr, items: [] };
        lineGroups.set(key, grp);
      }
      grp.items.push(p);
    } else if (p.type === 'polygon') {
      const fill = p.fill || 'none';
      const stroke = p.stroke && (p.strokeWidth ?? 0) > 0 ? p.stroke : undefined;
      const sw = stroke ? formatSvgNumber(p.strokeWidth ?? 1, precision) : undefined;
      const lineJoin = p.lineJoin ?? 'miter';
      const key = `${fill}|${stroke ?? ''}|${sw ?? ''}|${lineJoin}|${opStr ?? ''}`;
      let grp = polygonGroups.get(key);
      if (!grp) {
        grp = { fill, stroke, strokeWidth: sw, lineJoin, opacity: opStr, items: [] };
        polygonGroups.set(key, grp);
      }
      grp.items.push(p);
    } else if (p.type === 'path') {
      const fill = p.fill && p.fill !== 'none' ? p.fill : 'none';
      const stroke = p.stroke && (p.strokeWidth ?? 0) > 0 ? p.stroke : undefined;
      const sw = stroke ? formatSvgNumber(p.strokeWidth ?? 1, precision) : undefined;
      const lineCap = p.lineCap ?? 'round';
      const lineJoin = p.lineJoin ?? 'round';
      const key = `${fill}|${stroke ?? ''}|${sw ?? ''}|${lineCap}|${lineJoin}|${opStr ?? ''}`;
      let grp = pathGroups.get(key);
      if (!grp) {
        grp = { fill, stroke, strokeWidth: sw, lineCap, lineJoin, opacity: opStr, items: [] };
        pathGroups.set(key, grp);
      }
      grp.items.push(p);
    } else {
      const hasRotation = Math.abs(p.rotationDeg ?? 0) >= 0.01;
      const hasRadius = (p.rx ?? 0) >= 0.05;
      if (!hasRotation && !hasRadius) {
        if (!opStr && skipPlainRectFill && p.fill.toLowerCase() === skipPlainRectFill) {
          continue;
        }
        plainRects.push({
          x: p.x,
          y: p.y,
          width: p.width,
          height: p.height,
          fill: p.fill,
          opacity: opStr,
        });
      } else {
        const key = opStr ? `${p.fill}|${opStr}` : p.fill;
        let grp = styledRectGroups.get(key);
        if (!grp) {
          grp = { fill: p.fill, opacity: opStr, items: [] };
          styledRectGroups.set(key, grp);
        }
        grp.items.push(p);
      }
    }
  }

  let elementCount = 0;
  let groupCount = 0;

  if (plainRects.length > 0) {
    const finalPlain = optimizeMerge ? mergeHorizontalSameHeightRects(plainRects) : plainRects;
    const res = appendGroupedRects(parts, finalPlain, precision);
    elementCount += res.elementCount;
    groupCount += res.groupCount;
  }

  for (const grp of styledRectGroups.values()) {
    groupCount++;
    const opAttr = grp.opacity ? ` fill-opacity="${grp.opacity}"` : '';
    parts.push(`<g fill="${escapeXmlAttr(grp.fill)}"${opAttr}>`);
    for (let i = 0; i < grp.items.length; i++) {
      const r = grp.items[i];
      const xStr = formatSvgNumber(r.x, precision);
      const yStr = formatSvgNumber(r.y, precision);
      const wStr = formatSvgNumber(r.width, precision);
      const hStr = formatSvgNumber(r.height, precision);
      const rxVal = r.rx ?? 0;
      const rxAttr = rxVal >= 0.05 ? ` rx="${formatSvgNumber(rxVal, precision)}"` : '';
      const rot = r.rotationDeg ?? 0;
      let rotAttr = '';
      if (Math.abs(rot) >= 0.01) {
        const cxStr = formatSvgNumber(r.x + r.width * 0.5, precision);
        const cyStr = formatSvgNumber(r.y + r.height * 0.5, precision);
        rotAttr = ` transform="rotate(${formatSvgNumber(rot, precision)} ${cxStr} ${cyStr})"`;
      }
      parts.push(`<rect x="${xStr}" y="${yStr}" width="${wStr}" height="${hStr}"${rxAttr}${rotAttr}/>`);
      elementCount++;
    }
    parts.push('</g>');
  }

  for (const grp of circleGroups.values()) {
    groupCount++;
    const opAttr = grp.opacity ? ` fill-opacity="${grp.opacity}"` : '';
    parts.push(`<g fill="${escapeXmlAttr(grp.fill)}"${opAttr}>`);
    for (let i = 0; i < grp.items.length; i++) {
      const c = grp.items[i];
      parts.push(
        `<circle cx="${formatSvgNumber(c.cx, precision)}" cy="${formatSvgNumber(c.cy, precision)}" r="${formatSvgNumber(c.r, precision)}"/>`
      );
      elementCount++;
    }
    parts.push('</g>');
  }

  for (const grp of ringCircleGroups.values()) {
    groupCount++;
    const opAttr = grp.opacity ? ` stroke-opacity="${grp.opacity}"` : '';
    parts.push(
      `<g fill="none" stroke="${escapeXmlAttr(grp.stroke)}" stroke-width="${grp.strokeWidth}"${opAttr}>`
    );
    for (let i = 0; i < grp.items.length; i++) {
      const c = grp.items[i];
      parts.push(
        `<circle cx="${formatSvgNumber(c.cx, precision)}" cy="${formatSvgNumber(c.cy, precision)}" r="${formatSvgNumber(c.r, precision)}"/>`
      );
      elementCount++;
    }
    parts.push('</g>');
  }

  for (const grp of lineGroups.values()) {
    groupCount++;
    const opAttr = grp.opacity ? ` stroke-opacity="${grp.opacity}"` : '';
    parts.push(
      `<g fill="none" stroke="${escapeXmlAttr(grp.stroke)}" stroke-width="${grp.strokeWidth}" stroke-linecap="${grp.lineCap}"${opAttr}>`
    );
    for (let i = 0; i < grp.items.length; i++) {
      const l = grp.items[i];
      parts.push(
        `<line x1="${formatSvgNumber(l.x1, precision)}" y1="${formatSvgNumber(l.y1, precision)}" x2="${formatSvgNumber(l.x2, precision)}" y2="${formatSvgNumber(l.y2, precision)}"/>`
      );
      elementCount++;
    }
    parts.push('</g>');
  }

  for (const grp of polygonGroups.values()) {
    groupCount++;
    const fillAttr = `fill="${escapeXmlAttr(grp.fill)}"`;
    const strokeAttr = grp.stroke
      ? ` stroke="${escapeXmlAttr(grp.stroke)}" stroke-width="${grp.strokeWidth}" stroke-linejoin="${grp.lineJoin}"`
      : '';
    const opAttr = grp.opacity
      ? grp.fill !== 'none'
        ? ` fill-opacity="${grp.opacity}"`
        : ` stroke-opacity="${grp.opacity}"`
      : '';
    parts.push(`<g ${fillAttr}${strokeAttr}${opAttr}>`);
    for (let i = 0; i < grp.items.length; i++) {
      const poly = grp.items[i];
      const pts: string[] = [];
      for (let k = 0; k < poly.points.length; k += 2) {
        pts.push(
          `${formatSvgNumber(poly.points[k], precision)},${formatSvgNumber(poly.points[k + 1], precision)}`
        );
      }
      parts.push(`<polygon points="${pts.join(' ')}"/>`);
      elementCount++;
    }
    parts.push('</g>');
  }

  for (const grp of pathGroups.values()) {
    groupCount++;
    const fillAttr = `fill="${escapeXmlAttr(grp.fill)}"`;
    const strokeAttr = grp.stroke
      ? ` stroke="${escapeXmlAttr(grp.stroke)}" stroke-width="${grp.strokeWidth}" stroke-linecap="${grp.lineCap}" stroke-linejoin="${grp.lineJoin}"`
      : '';
    const opAttr = grp.opacity
      ? grp.fill !== 'none'
        ? ` fill-opacity="${grp.opacity}"`
        : ` stroke-opacity="${grp.opacity}"`
      : '';
    parts.push(`<g ${fillAttr}${strokeAttr}${opAttr}>`);
    for (let i = 0; i < grp.items.length; i++) {
      parts.push(`<path d="${escapeXmlAttr(grp.items[i].d)}"/>`);
      elementCount++;
    }
    parts.push('</g>');
  }

  return { elementCount, groupCount };
}

function buildVectorOutputSvgBody(
  output: RenderVectorOutput,
  options: SvgExportOptions,
  parts: string[]
): { elementCount: number; rawElementCount: number; groupCount: number } {
  const { sourceWidth, sourceHeight, backgroundColor, primitives, showCellBorders, adaptiveCellRects } = output;

  let elementCount = 0;
  let groupCount = 0;

  if (options.includeBackground && backgroundColor) {
    parts.push(
      `<rect width="${formatSvgNumber(sourceWidth, options.precision)}" height="${formatSvgNumber(sourceHeight, options.precision)}" fill="${escapeXmlAttr(backgroundColor)}"/>`
    );
    elementCount++;
  }

  const skipPlainRectFill =
    options.includeBackground && options.optimizeMerge && backgroundColor
      ? backgroundColor.toLowerCase()
      : null;

  // Partition primitives into sequential opacity bands so glow -> body -> core z-order stays intact
  // while still color-grouping within each band.
  let layer: VectorPrimitive[] = [];
  let prevTranslucent: boolean | null = null;

  for (let i = 0; i < primitives.length; i++) {
    const p = primitives[i];
    const isTranslucent = (p.opacity ?? 1) < 0.995;
    if (prevTranslucent !== null && isTranslucent !== prevTranslucent && layer.length > 0) {
      const res = flushVectorLayer(layer, skipPlainRectFill, options, parts);
      elementCount += res.elementCount;
      groupCount += res.groupCount;
      layer = [];
    }
    layer.push(p);
    prevTranslucent = isTranslucent;
  }

  if (layer.length > 0) {
    const res = flushVectorLayer(layer, skipPlainRectFill, options, parts);
    elementCount += res.elementCount;
    groupCount += res.groupCount;
  }

  if (showCellBorders && adaptiveCellRects && adaptiveCellRects.length > 0) {
    groupCount++;
    parts.push('<g fill="none" stroke="#87baff" stroke-opacity="0.3" stroke-width="0.75">');
    for (let i = 0; i < adaptiveCellRects.length; i++) {
      const c = adaptiveCellRects[i];
      parts.push(
        `<rect x="${formatSvgNumber(c.x, options.precision)}" y="${formatSvgNumber(c.y, options.precision)}" width="${formatSvgNumber(c.width, options.precision)}" height="${formatSvgNumber(c.height, options.precision)}"/>`
      );
      elementCount++;
    }
    parts.push('</g>');
  }

  return {
    elementCount,
    rawElementCount: primitives.length + (options.includeBackground && backgroundColor ? 1 : 0),
    groupCount,
  };
}

function appendOutputBody(
  output: RenderGridOutput,
  viewW: number,
  viewH: number,
  options: SvgExportOptions,
  parts: string[]
): { elementCount: number; rawElementCount: number; groupCount: number } {
  if (output.kind === 'regular') {
    return buildRegularGridSvgBody(output, viewW, viewH, options, parts);
  }
  if (output.kind === 'adaptive') {
    return buildAdaptiveGridSvgBody(output, options, parts);
  }
  return buildVectorOutputSvgBody(output, options, parts);
}

/**
 * Generates a standards-compliant, genuine vector SVG string and exact stats
 * from any PIXIOM RenderGridOutput (Regular Grid, Adaptive Quadtree, or Vector Primitives),
 * optionally clipped/composited with an active Subject Separation mask and background mode.
 * Strictly emits ONLY vector elements (<svg>, <g>, <rect>, <circle>, <line>) — NEVER raster <image>.
 */
export function generateVectorSvg(
  output: RenderGridOutput,
  workingWidth: number,
  workingHeight: number,
  options: SvgExportOptions,
  segmentation?: SegmentationExportContext | null
): { svg: string; stats: SvgVectorStats } {
  const viewW =
    output.kind === 'adaptive' || output.kind === 'vector'
      ? Math.max(1, output.sourceWidth)
      : Math.max(1, Math.round(workingWidth));
  const viewH =
    output.kind === 'adaptive' || output.kind === 'vector'
      ? Math.max(1, output.sourceHeight)
      : Math.max(1, Math.round(workingHeight));

  const shapeRendering =
    (output.kind === 'vector' && output.crispEdges) || CRISP_EDGE_ENGINES.has(output.engineId)
      ? 'crispEdges'
      : 'geometricPrecision';

  const wAttr = formatSvgNumber(viewW, options.precision);
  const hAttr = formatSvgNumber(viewH, options.precision);

  const parts: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wAttr} ${hAttr}" width="${wAttr}" height="${hAttr}" shape-rendering="${shapeRendering}">`,
  ];

  let bodyRes: { elementCount: number; rawElementCount: number; groupCount: number };

  if (segmentation) {
    let elementCount = 0;
    let rawElementCount = 0;
    let groupCount = 0;
    const { mask, background, backgroundOutput } = segmentation;

    // 1. Background vector layer (respects Transparent, Solid, Fade, and Original modes; NEVER emits raster <image>)
    if (background.mode === 'solid' && options.includeBackground) {
      parts.push(
        `<rect width="${wAttr}" height="${hAttr}" fill="${escapeXmlAttr(background.solidColor)}"/>`
      );
      elementCount++;
      rawElementCount++;
    } else if (
      (background.mode === 'original' || background.mode === 'fade') &&
      background.renderThroughEngine &&
      backgroundOutput
    ) {
      const maskedBg = filterRenderOutputByMask(backgroundOutput, mask, 'background');
      const bgAlpha =
        background.mode === 'fade' ? Math.max(0, Math.min(1, background.fadeOpacity / 100)) : 1;
      if (bgAlpha > 0.005) {
        const opAttr = bgAlpha < 0.995 ? ` opacity="${formatSvgNumber(bgAlpha, 'high')}"` : '';
        parts.push(`<g id="background-layer"${opAttr}>`);
        const bgRes = appendOutputBody(
          maskedBg,
          viewW,
          viewH,
          { ...options, includeBackground: false },
          parts
        );
        parts.push('</g>');
        elementCount += bgRes.elementCount;
        rawElementCount += bgRes.rawElementCount;
        groupCount += bgRes.groupCount + 1;
      }
    }

    // 2. Masked Foreground Subject vector layer (omit full-canvas background rect so BG / transparency shines through)
    const maskedFg = filterRenderOutputByMask(output, mask, 'foreground');
    parts.push('<g id="foreground-subject">');
    const fgRes = appendOutputBody(
      maskedFg,
      viewW,
      viewH,
      { ...options, includeBackground: false },
      parts
    );
    parts.push('</g>');

    bodyRes = {
      elementCount: elementCount + fgRes.elementCount,
      rawElementCount: rawElementCount + fgRes.rawElementCount,
      groupCount: groupCount + fgRes.groupCount + 1,
    };
  } else {
    bodyRes = appendOutputBody(output, viewW, viewH, options, parts);
  }

  parts.push('</svg>');
  const svg = parts.join('\n');

  const estimatedBytes = new TextEncoder().encode(svg).length;
  const savedRatio =
    bodyRes.rawElementCount > 0
      ? Math.max(0, Math.round(((bodyRes.rawElementCount - bodyRes.elementCount) / bodyRes.rawElementCount) * 100))
      : 0;

  const stats: SvgVectorStats = {
    elementCount: bodyRes.elementCount,
    rawElementCount: bodyRes.rawElementCount,
    groupCount: bodyRes.groupCount,
    estimatedBytes,
    width: viewW,
    height: viewH,
    mergedSavingsPct: savedRatio,
    isHeavyForMobile:
      bodyRes.elementCount > MOBILE_HEAVY_ELEMENT_THRESHOLD ||
      estimatedBytes > MOBILE_HEAVY_BYTES_THRESHOLD,
  };

  return { svg, stats };
}

/**
 * Generates an export-ready SVG Blob with standardized PIXIOM filename.
 */
export function exportRenderedGridToSvg(
  output: RenderGridOutput,
  workingWidth: number,
  workingHeight: number,
  engineId: EngineId,
  options: SvgExportOptions,
  now: Date = new Date(),
  segmentation?: SegmentationExportContext | null
): SvgExportResult {
  const { svg, stats } = generateVectorSvg(output, workingWidth, workingHeight, options, segmentation);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const filename = buildSvgExportFilename(engineId, now);
  return {
    svg,
    blob,
    filename,
    stats,
  };
}
