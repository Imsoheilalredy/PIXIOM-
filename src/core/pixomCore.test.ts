import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChannelSeparation,
  BUILTIN_PALETTES,
  createPaletteMatcher,
  extractPaletteMedianCut,
  getBuiltinPalette,
  hexToRgb,
  nearestPaletteColor,
  quantizeChannel,
  rgbToHex,
  rgbToLab,
  sanitizeHexColor,
  type ColorCoreConfig,
} from './colorCore';
import {
  buildSvgExportFilename,
  computePngOutputDimensions,
  createDefaultSvgExportOptions,
  exportRenderedGridToSvg,
  formatSvgNumber,
  generateVectorSvg,
  sanitizeExportFilename,
  type SegmentationExportContext,
} from './exportCore';
import {
  applyMaskRefinement,
  compositeRgbaBuffers,
  computeMaskCoverage,
  createEmptyMask,
  invertMask,
  morphologicalDilateErode,
  paintBrushStrokeIntoMask,
  runAssistedSegmentation,
  runAutomaticSegmentation,
  type BackgroundProcessConfig,
  type ScribbleStroke,
} from './segmentationCore';
import {
  cloneImageBuffer,
  computeWorkingDimensions,
  validateImageFile,
  type ImageBuffer,
} from './imageCore';
import {
  buildAdaptiveGrid,
  buildRegularGrid,
  computeRegularGridDimensions,
} from './pixelStructureCore';
import {
  atkinsonEngine,
  bayerEngine,
  blockCharacterEngine,
  BLUE_NOISE_TILE_SIZE,
  blueNoiseEngine,
  buildBayerMatrix,
  CGA_IRGB_16,
  cgaEngine,
  clipLineToRect,
  computeOtsuThreshold,
  crosshatchEngine,
  EGA_MASTER_64,
  EGA_STANDARD_16,
  egaEngine,
  engineRegistry,
  executeRenderingPipeline,
  floydSteinbergEngine,
  getBlueNoiseMask64,
  halftoneCircleEngine,
  halftoneSquareEngine,
  ledMatrixEngine,
  lowResEngine,
  oneBitEngine,
  PATTERN_BITMAP_OPTIONS,
  patternBitmapEngine,
  phosphorGridEngine,
  resolveCgaHardwarePalette,
  scanlineEngine,
  stippleEngine,
  thermalPrintEngine,
  twoBitEngine,
  type PatternBitmapMode,
} from './renderingCore';
import { createDefaultPixomState } from '../studio/defaults';
import {
  applyPresetToStudioState,
  BUILTIN_STUDIO_PRESETS,
} from '../studio/presets';
import {
  createHistoryStack,
  pushHistorySnapshot,
  redoHistorySnapshot,
  undoHistorySnapshot,
} from '../studio/history';
import {
  buildLockedPalettesFromBuffers,
  buildVideoExportFilename,
  computeVideoBitrateBps,
  computeVideoExportDimensions,
  computeVideoPreviewDimensions,
  computeVideoTrimSchedule,
  formatDurationCompact,
  isSegmentationAllowedForMediaMode,
  resolveContainerFromMime,
  resolveVideoColorConfig,
  stabilizeEngineConfigForVideo,
  TemporalFrameStabilizer,
  VideoFramePipelineSession,
} from './videoCore';

function createGradientBuffer(width: number, height: number): ImageBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const v = Math.round((x / Math.max(1, width - 1)) * 255);
      data[idx] = v;
      data[idx + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      data[idx + 2] = 255 - v;
      data[idx + 3] = 255;
    }
  }
  return { width, height, data };
}

/** Half flat uniform color on left, high-frequency checkerboard detail on right */
function createMixedDetailBuffer(width: number, height: number): ImageBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  const midX = Math.floor(width / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (x < midX) {
        data[idx] = 24;
        data[idx + 1] = 32;
        data[idx + 2] = 48;
      } else {
        const bright = ((Math.floor(x / 2) + Math.floor(y / 2)) & 1) === 0;
        data[idx] = bright ? 245 : 15;
        data[idx + 1] = bright ? 210 : 25;
        data[idx + 2] = bright ? 80 : 120;
      }
      data[idx + 3] = 255;
    }
  }
  return { width, height, data };
}

function makeTestColorConfig(overrides: Partial<ColorCoreConfig> = {}): ColorCoreConfig {
  return {
    ...createDefaultPixomState().color,
    ...overrides,
  };
}

test('Image Core validates formats, enforces size bounds, preserves aspect ratio, and isolates original buffer', () => {
  assert.equal(validateImageFile({ name: 'sprite.png', type: 'image/png', size: 4096 }).valid, true);
  assert.equal(validateImageFile({ name: 'photo.webp', type: 'image/webp', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'clip.mp4', type: 'video/mp4', size: 4096 }).valid, false);
  assert.equal(
    validateImageFile({ name: 'massive.png', type: 'image/png', size: 50 * 1024 * 1024 }).valid,
    false
  );

  assert.deepEqual(computeWorkingDimensions(2800, 1400, 1400), { width: 1400, height: 700 });
  assert.deepEqual(computeWorkingDimensions(640, 480, 1400), { width: 640, height: 480 });

  const orig = createGradientBuffer(16, 16);
  const copy = cloneImageBuffer(orig);
  copy.data[0] = 99;
  assert.notEqual(orig.data[0], 99, 'Original image buffer must stay untouched');
});

test('Pixel Structure Core Regular Grid supports both pixelSize and targetWidth sizing with area averaging', () => {
  const buf = createGradientBuffer(64, 32);

  const byPx = computeRegularGridDimensions(64, 32, {
    mode: 'regular',
    sizingMode: 'pixelSize',
    pixelSize: 8,
    targetWidth: 16,
  });
  assert.equal(byPx.cols, 8);
  assert.equal(byPx.rows, 4);

  const byWidth = computeRegularGridDimensions(64, 32, {
    mode: 'regular',
    sizingMode: 'targetWidth',
    pixelSize: 8,
    targetWidth: 16,
  });
  assert.equal(byWidth.cols, 16);
  assert.equal(byWidth.rows, 8);

  const grid = buildRegularGrid(buf, {
    mode: 'regular',
    sizingMode: 'pixelSize',
    pixelSize: 8,
    targetWidth: 16,
  });
  assert.equal(grid.kind, 'regular');
  assert.equal(grid.cols, 8);
  assert.equal(grid.rows, 4);
  assert.equal(grid.rgba.length, 8 * 4 * 4);
  assert.ok(grid.rgba[0] < grid.rgba[7 * 4]);
});

test('Pixel Structure Core Adaptive Grid uses genuine Quadtree Subdivision with variable cell sizes and exact area coverage', () => {
  const mixed = createMixedDetailBuffer(128, 128);
  const adaptive = buildAdaptiveGrid(mixed, {
    mode: 'adaptive',
    minCellSize: 4,
    maxCellSize: 32,
    detailThreshold: 16,
    edgeSensitivity: 60,
    showCellBorders: false,
  });

  assert.equal(adaptive.kind, 'adaptive');
  assert.ok(adaptive.cells.length > 0);

  let totalArea = 0;
  let leftLargeCount = 0;
  let rightSmallCount = 0;
  const distinctWidths = new Set<number>();

  for (const c of adaptive.cells) {
    assert.ok(c.width > 0 && c.height > 0);
    assert.ok(c.width <= 32 && c.height <= 32, `Cell exceeded maxCellSize: ${c.width}x${c.height}`);
    totalArea += c.width * c.height;
    distinctWidths.add(c.width);
    if (c.x + c.width <= 64 && c.width >= 16) leftLargeCount++;
    if (c.x >= 64 && c.width <= 8) rightSmallCount++;
  }

  assert.equal(totalArea, 128 * 128, 'Quadtree cells must cover 100% of source image area with no gaps');
  assert.ok(distinctWidths.size >= 2, 'Adaptive grid must produce genuinely variable cell sizes');
  assert.ok(leftLargeCount >= 4, `Flat left half should stay coarse, found ${leftLargeCount} large cells`);
  assert.ok(rightSmallCount >= 32, `Detailed right half should subdivide finely, found ${rightSmallCount} fine cells`);

  // Stricter variance threshold must yield >= cells than looser threshold
  const coarse = buildAdaptiveGrid(mixed, {
    mode: 'adaptive',
    minCellSize: 4,
    maxCellSize: 32,
    detailThreshold: 60,
    edgeSensitivity: 0,
    showCellBorders: false,
  });
  assert.ok(adaptive.cellCount >= coarse.cellCount);
});

test('Color Core supports Median Cut extraction, CIE76 Lab quantization, channel separation, and hex sanitization', () => {
  assert.equal(BUILTIN_PALETTES.length, 3);
  assert.equal(sanitizeHexColor('#abc'), '#aabbcc');
  assert.equal(sanitizeHexColor('6EA8FE'), '#6ea8fe');
  assert.equal(sanitizeHexColor('not-a-hex'), null);

  // Median Cut extraction on colorful gradient returns requested count sorted dark->light
  const grad = createGradientBuffer(96, 96);
  const extracted = extractPaletteMedianCut(grad, 8);
  assert.ok(extracted.length >= 4 && extracted.length <= 8);
  assert.ok(extracted.every((h) => /^#[0-9a-f]{6}$/.test(h)));

  // CIE Lab & O(1) matcher
  const labBlack = rgbToLab(0, 0, 0);
  const labWhite = rgbToLab(255, 255, 255);
  assert.ok(labBlack[0] < 1 && labWhite[0] > 99);

  const paletteRgb = getBuiltinPalette('pico8-retro').colors.map(hexToRgb);
  const labMatcher = createPaletteMatcher(paletteRgb, 'cie76');
  const redMatch = labMatcher.match(250, 10, 60);
  assert.deepEqual(redMatch, hexToRgb('#ff004d'));
  assert.deepEqual(
    nearestPaletteColor(10, 40, 12, getBuiltinPalette('gameboy-dmg').colors.map(hexToRgb), 'cie76'),
    hexToRgb('#0f380f')
  );

  // Channel separation
  assert.deepEqual(applyChannelSeparation(200, 100, 50, 'red', 'full'), [200, 0, 0]);
  assert.deepEqual(applyChannelSeparation(200, 100, 50, 'red', 'monochrome'), [200, 200, 200]);
  assert.deepEqual(applyChannelSeparation(200, 100, 50, 'blue', 'full'), [0, 0, 50]);
  assert.equal(quantizeChannel(130, 3), 128);
});

test('Rendering Engine Registry exposes all 19 engines cleanly grouped across 5 families', () => {
  const registered = engineRegistry.list();
  assert.equal(registered.length, 19);
  assert.deepEqual(
    registered.map((e) => e.id),
    [
      'one-bit',
      '2bit',
      'pattern-bitmap',
      'cga',
      'ega',
      'floyd-steinberg',
      'atkinson',
      'bayer',
      'blue-noise',
      'halftone-circle',
      'halftone-square',
      'crosshatch',
      'stipple',
      'led-matrix',
      'scanline',
      'phosphor-grid',
      'block-character',
      'thermal-print',
      'low-res',
    ]
  );

  const families = engineRegistry.listByFamily();
  assert.equal(families.length, 5);
  assert.equal(families[0].id, 'classic-bitmap');
  assert.equal(families[0].engines.length, 5);
  assert.equal(families[1].id, 'dithering');
  assert.equal(families[1].engines.length, 4);
  assert.equal(families[2].id, 'pattern');
  assert.equal(families[2].engines.length, 4);
  assert.equal(families[3].id, 'display');
  assert.equal(families[3].engines.length, 4);
  assert.equal(families[4].id, 'experimental');
  assert.equal(families[4].engines.length, 2);
});

test('1-Bit Engine works cleanly on both Regular Grid and Adaptive Quadtree Grid with area-weighted Otsu', () => {
  const bimodal = new Uint8Array(100);
  bimodal.fill(30, 0, 50);
  bimodal.fill(220, 50, 100);
  const otsu = computeOtsuThreshold(bimodal);
  assert.ok(otsu >= 30 && otsu < 220);

  const colorCfg = makeTestColorConfig({
    mode: 'monochrome',
    monochrome: { darkColor: '#101010', lightColor: '#f0f0f0' },
  });

  // Regular Grid
  const { output: regOut } = executeRenderingPipeline(
    createGradientBuffer(32, 32),
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 8 },
    colorCfg,
    'one-bit',
    { ...oneBitEngine.createDefaultConfig(), autoOtsu: true }
  );
  assert.equal(regOut.kind, 'regular');
  assert.equal(regOut.cols, 8);
  assert.equal(regOut.rows, 8);

  // Adaptive Quadtree Grid
  const { output: adapOut } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 50,
      showCellBorders: true,
    },
    colorCfg,
    'one-bit',
    { ...oneBitEngine.createDefaultConfig(), autoOtsu: true }
  );
  assert.equal(adapOut.kind, 'adaptive');
  assert.equal(adapOut.showCellBorders, true);
  assert.ok(adapOut.cellCount > 0);
  for (const c of adapOut.cells) {
    const isDark = c.r === 16 && c.g === 16 && c.b === 16;
    const isLight = c.r === 240 && c.g === 240 && c.b === 240;
    assert.ok(isDark || isLight, `Unexpected adaptive 1-bit color rgb(${c.r},${c.g},${c.b})`);
  }
});

test('Floyd-Steinberg Engine dithers cleanly on both Regular and Adaptive grids obeying active palettes', () => {
  const dmgPalette = getBuiltinPalette('gameboy-dmg');
  const allowedHex = new Set(dmgPalette.colors);

  const palColor = makeTestColorConfig({
    mode: 'palette',
    paletteSource: 'builtin',
    paletteId: 'gameboy-dmg',
    distanceMetric: 'cie76',
  });

  // Regular Grid
  const { output: regOut } = executeRenderingPipeline(
    createGradientBuffer(40, 40),
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 10 },
    palColor,
    'floyd-steinberg',
    floydSteinbergEngine.createDefaultConfig()
  );
  assert.equal(regOut.kind, 'regular');
  for (let i = 0; i < regOut.cols * regOut.rows; i++) {
    const hex = rgbToHex(regOut.rgba[i * 4], regOut.rgba[i * 4 + 1], regOut.rgba[i * 4 + 2]);
    assert.ok(allowedHex.has(hex), `Regular Floyd emitted out-of-palette color ${hex}`);
  }

  // Adaptive Quadtree Grid
  const { output: adapOut } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    palColor,
    'floyd-steinberg',
    floydSteinbergEngine.createDefaultConfig()
  );
  assert.equal(adapOut.kind, 'adaptive');
  assert.ok(adapOut.cellCount > 0);
  for (const c of adapOut.cells) {
    const hex = rgbToHex(c.r, c.g, c.b);
    assert.ok(allowedHex.has(hex), `Adaptive Floyd emitted out-of-palette color ${hex}`);
  }
});

test('2-Bit Bitmap Engine produces strictly 4 tonal levels on Regular and Adaptive grids and responds to gamma/invert', () => {
  const colorCfg = makeTestColorConfig({
    mode: 'monochrome',
    monochrome: { darkColor: '#0f380f', lightColor: '#9bbc0f' },
  });
  const grad = createGradientBuffer(64, 64);

  const { output: regNormal } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 16 },
    colorCfg,
    '2bit',
    twoBitEngine.createDefaultConfig()
  );
  assert.equal(regNormal.kind, 'regular');
  const uniqueNormal = new Set<string>();
  for (let i = 0; i < regNormal.cols * regNormal.rows; i++) {
    uniqueNormal.add(rgbToHex(regNormal.rgba[i * 4], regNormal.rgba[i * 4 + 1], regNormal.rgba[i * 4 + 2]));
  }
  assert.ok(uniqueNormal.size >= 3 && uniqueNormal.size <= 4, `Expected 3-4 tonal steps, got ${uniqueNormal.size}`);

  const { output: regInverted } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 16 },
    colorCfg,
    '2bit',
    { ...twoBitEngine.createDefaultConfig(), invert: true }
  );
  assert.equal(regInverted.kind, 'regular');
  assert.notEqual(regNormal.rgba[0], regInverted.rgba[0], 'Invert must flip 2-Bit tonal ramp');

  const { output: adapOut } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    colorCfg,
    '2bit',
    twoBitEngine.createDefaultConfig()
  );
  assert.equal(adapOut.kind, 'adaptive');
  const adapUnique = new Set(adapOut.cells.map((c) => rgbToHex(c.r, c.g, c.b)));
  assert.ok(adapUnique.size <= 4, `Adaptive 2-Bit exceeded 4 tones: ${adapUnique.size}`);
});

test('CGA Engine strictly emits authentic IBM CGA 4-color hardware registers and obeys Palette Lock', () => {
  assert.equal(CGA_IRGB_16.length, 16);
  assert.equal(CGA_IRGB_16[6].hex, '#aa5500', 'IBM 5153 hardware brown must be #aa5500');

  const cgaCfg = {
    ...cgaEngine.createDefaultConfig(),
    palette: 'p0-low' as const,
    backgroundIndex: 1, // IBM Blue #0000aa
  };
  const expectedSet = new Set(
    resolveCgaHardwarePalette(cgaCfg.palette, cgaCfg.backgroundIndex).map(([r, g, b]) =>
      rgbToHex(r, g, b)
    )
  );
  assert.equal(expectedSet.size, 4);

  const { output: regOut } = executeRenderingPipeline(
    createGradientBuffer(64, 64),
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 16 },
    makeTestColorConfig({ mode: 'full', paletteLocked: false }),
    'cga',
    cgaCfg
  );
  assert.equal(regOut.kind, 'regular');
  assert.equal(regOut.activeHardwarePalette?.length, 4);
  for (let i = 0; i < regOut.cols * regOut.rows; i++) {
    const hex = rgbToHex(regOut.rgba[i * 4], regOut.rgba[i * 4 + 1], regOut.rgba[i * 4 + 2]);
    assert.ok(expectedSet.has(hex), `CGA emitted non-hardware color ${hex}`);
  }

  // Adaptive + Palette Lock override
  const dmgSet = new Set(getBuiltinPalette('gameboy-dmg').colors);
  const { output: lockedOut } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 50,
      showCellBorders: false,
    },
    makeTestColorConfig({
      mode: 'palette',
      paletteSource: 'builtin',
      paletteId: 'gameboy-dmg',
      paletteLocked: true,
    }),
    'cga',
    cgaCfg
  );
  assert.equal(lockedOut.kind, 'adaptive');
  for (const c of lockedOut.cells) {
    assert.ok(dmgSet.has(rgbToHex(c.r, c.g, c.b)), 'Locked palette must override CGA registers');
  }
});

test('EGA Engine supports authentic Standard 16 and Optimal 16-from-64 hardware palettes on Regular and Adaptive grids', () => {
  assert.equal(EGA_MASTER_64.length, 64);
  assert.equal(EGA_STANDARD_16.length, 16);

  const stdSet = new Set(EGA_STANDARD_16.map(([r, g, b]) => rgbToHex(r, g, b)));
  const master64Set = new Set(EGA_MASTER_64.map(([r, g, b]) => rgbToHex(r, g, b)));

  const { output: stdOut } = executeRenderingPipeline(
    createGradientBuffer(64, 64),
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 16 },
    makeTestColorConfig({ mode: 'full', paletteLocked: false }),
    'ega',
    { ...egaEngine.createDefaultConfig(), paletteMode: 'standard-16' }
  );
  assert.equal(stdOut.kind, 'regular');
  for (let i = 0; i < stdOut.cols * stdOut.rows; i++) {
    const hex = rgbToHex(stdOut.rgba[i * 4], stdOut.rgba[i * 4 + 1], stdOut.rgba[i * 4 + 2]);
    assert.ok(stdSet.has(hex), `EGA Standard 16 emitted invalid color ${hex}`);
  }

  const { output: optOut } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 50,
      showCellBorders: false,
    },
    makeTestColorConfig({ mode: 'full', paletteLocked: false }),
    'ega',
    { ...egaEngine.createDefaultConfig(), paletteMode: 'optimal-16-of-64', saturation: 25 }
  );
  assert.equal(optOut.kind, 'adaptive');
  const usedOptColors = new Set<string>();
  for (const c of optOut.cells) {
    const hex = rgbToHex(c.r, c.g, c.b);
    usedOptColors.add(hex);
    assert.ok(master64Set.has(hex), `EGA Optimal 16/64 emitted color outside 64-color space: ${hex}`);
  }
  assert.ok(usedOptColors.size <= 16, `EGA Optimal emitted >16 colors: ${usedOptColors.size}`);
});

test('Atkinson Dithering uses authentic 6/8 kernel error diffusion across Regular and Adaptive grids', () => {
  // Uniform bright mid-tone (190) distinguishes Atkinson (6/8 energy -> pushes highlights cleaner) vs Floyd-Steinberg (16/16)
  const w = 32;
  const h = 32;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = 190;
    data[i * 4 + 1] = 190;
    data[i * 4 + 2] = 190;
    data[i * 4 + 3] = 255;
  }
  const uniformBright: ImageBuffer = { width: w, height: h, data };
  const monoCfg = makeTestColorConfig({
    mode: 'monochrome',
    monochrome: { darkColor: '#000000', lightColor: '#ffffff' },
  });

  const { output: atkOut } = executeRenderingPipeline(
    uniformBright,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 1, targetWidth: 32 },
    monoCfg,
    'atkinson',
    { ...atkinsonEngine.createDefaultConfig(), strength: 1, levels: 2, bias: 0, contrast: 0 }
  );
  const { output: floydOut } = executeRenderingPipeline(
    uniformBright,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 1, targetWidth: 32 },
    monoCfg,
    'floyd-steinberg',
    { ...floydSteinbergEngine.createDefaultConfig(), strength: 1, levels: 2, brightness: 0, contrast: 0 }
  );
  assert.equal(atkOut.kind, 'regular');
  assert.equal(floydOut.kind, 'regular');

  let atkWhite = 0;
  let floydWhite = 0;
  for (let i = 0; i < w * h; i++) {
    if (atkOut.rgba[i * 4] > 128) atkWhite++;
    if (floydOut.rgba[i * 4] > 128) floydWhite++;
  }
  assert.ok(atkWhite > 0 && atkWhite < w * h, 'Atkinson must produce genuine binary dithering pattern');
  assert.ok(atkWhite > floydWhite, 'Atkinson 6/8 energy discard should render crisper brighter highlights than 16/16 Floyd-Steinberg');

  const dmgSet = new Set(getBuiltinPalette('gameboy-dmg').colors);
  const { output: adapAtk } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    makeTestColorConfig({ mode: 'palette', paletteSource: 'builtin', paletteId: 'gameboy-dmg' }),
    'atkinson',
    atkinsonEngine.createDefaultConfig()
  );
  assert.equal(adapAtk.kind, 'adaptive');
  for (const c of adapAtk.cells) {
    assert.ok(dmgSet.has(rgbToHex(c.r, c.g, c.b)), 'Adaptive Atkinson emitted out-of-palette color');
  }
});

test('Bayer Ordered Dithering constructs exact recursive matrices (2x2..16x16) and renders on Regular and Adaptive grids', () => {
  // Zero-centered canonical 2x2 Bayer thresholds: ((rank + 0.5) / 4) - 0.5
  const m2 = buildBayerMatrix(2);
  assert.deepEqual(Array.from(m2), [-0.375, 0.125, 0.375, -0.125]);

  const m4 = buildBayerMatrix(4);
  assert.equal(m4.length, 16);
  assert.equal(new Set(m4).size, 16);

  const m8 = buildBayerMatrix(8);
  assert.equal(m8.length, 64);
  assert.equal(new Set(m8).size, 64);

  const m16 = buildBayerMatrix(16);
  assert.equal(m16.length, 256);
  assert.equal(new Set(m16).size, 256);

  const picoSet = new Set(getBuiltinPalette('pico8-retro').colors);
  const palCfg = makeTestColorConfig({ mode: 'palette', paletteSource: 'builtin', paletteId: 'pico8-retro' });

  const { output: regBayer } = executeRenderingPipeline(
    createGradientBuffer(48, 48),
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 3, targetWidth: 16 },
    palCfg,
    'bayer',
    { ...bayerEngine.createDefaultConfig(), matrixSize: 8 }
  );
  assert.equal(regBayer.kind, 'regular');
  for (let i = 0; i < regBayer.cols * regBayer.rows; i++) {
    const hex = rgbToHex(regBayer.rgba[i * 4], regBayer.rgba[i * 4 + 1], regBayer.rgba[i * 4 + 2]);
    assert.ok(picoSet.has(hex), `Regular Bayer emitted out-of-palette color ${hex}`);
  }

  const { output: adapBayer } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    palCfg,
    'bayer',
    { ...bayerEngine.createDefaultConfig(), matrixSize: 4 }
  );
  assert.equal(adapBayer.kind, 'adaptive');
  for (const c of adapBayer.cells) {
    assert.ok(picoSet.has(rgbToHex(c.r, c.g, c.b)), 'Adaptive Bayer emitted out-of-palette color');
  }
});

test('Blue Noise Dithering generates deterministic seamless 64x64 Void-and-Cluster mask and renders on Regular and Adaptive grids', () => {
  assert.equal(BLUE_NOISE_TILE_SIZE, 64);
  const maskA = getBlueNoiseMask64();
  const maskB = getBlueNoiseMask64();
  assert.equal(maskA.length, 4096);
  assert.strictEqual(maskA, maskB, 'Blue noise mask should be deterministically cached');

  // Verify uniform exact permutation of all 4096 zero-centered ranks in (-0.5, +0.5)
  const rankSet = new Set<number>();
  let minVal = 1;
  let maxVal = -1;
  for (let i = 0; i < maskA.length; i++) {
    const v = maskA[i];
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
    rankSet.add(Math.floor((v + 0.5) * 4096));
  }
  assert.equal(rankSet.size, 4096, 'Void-and-Cluster mask must contain every rank 0..4095 exactly once');
  assert.ok(minVal > -0.5 && maxVal < 0.5);

  const palCfg = makeTestColorConfig({ mode: 'palette', paletteSource: 'builtin', paletteId: 'nordic-slate' });
  const nordicSet = new Set(getBuiltinPalette('nordic-slate').colors);

  const { output: regBN } = executeRenderingPipeline(
    createGradientBuffer(48, 48),
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 3, targetWidth: 16 },
    palCfg,
    'blue-noise',
    blueNoiseEngine.createDefaultConfig()
  );
  assert.equal(regBN.kind, 'regular');
  for (let i = 0; i < regBN.cols * regBN.rows; i++) {
    const hex = rgbToHex(regBN.rgba[i * 4], regBN.rgba[i * 4 + 1], regBN.rgba[i * 4 + 2]);
    assert.ok(nordicSet.has(hex), `Regular Blue Noise emitted out-of-palette color ${hex}`);
  }

  const { output: adapBN } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    palCfg,
    'blue-noise',
    { ...blueNoiseEngine.createDefaultConfig(), scale: 2 }
  );
  assert.equal(adapBN.kind, 'adaptive');
  for (const c of adapBN.cells) {
    assert.ok(nordicSet.has(rgbToHex(c.r, c.g, c.b)), 'Adaptive Blue Noise emitted out-of-palette color');
  }
});

test('Circular Halftone emits vector circle primitives on rotated Regular and Adaptive grids obeying Color Core', () => {
  const grad = createGradientBuffer(64, 64);

  // Regular Grid with 45-degree rotated print screen
  const { output: regHT } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    makeTestColorConfig({ mode: 'monochrome', monochrome: { darkColor: '#111111', lightColor: '#f5f5f5' } }),
    'halftone-circle',
    { ...halftoneCircleEngine.createDefaultConfig(), angle: 45, colorMode: 'ink-on-paper' }
  );
  assert.equal(regHT.kind, 'vector');
  assert.equal(regHT.structureKind, 'regular');
  assert.equal(regHT.backgroundColor, '#f5f5f5');
  assert.ok(regHT.primitives.length > 0);
  for (const p of regHT.primitives) {
    assert.equal(p.type, 'circle');
    assert.equal(p.fill, '#111111');
    assert.ok(p.r > 0);
  }

  // Adaptive Grid + Color Core palette mode
  const picoSet = new Set(getBuiltinPalette('pico8-retro').colors);
  const { output: adapHT } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: true,
    },
    makeTestColorConfig({ mode: 'palette', paletteSource: 'builtin', paletteId: 'pico8-retro' }),
    'halftone-circle',
    { ...halftoneCircleEngine.createDefaultConfig(), colorMode: 'color-core' }
  );
  assert.equal(adapHT.kind, 'vector');
  assert.equal(adapHT.structureKind, 'adaptive');
  assert.ok((adapHT.adaptiveCellRects?.length ?? 0) > 0);
  assert.ok(adapHT.primitives.length > 0);
  for (const p of adapHT.primitives) {
    assert.equal(p.type, 'circle');
    assert.ok(picoSet.has(p.fill), `Adaptive Circular Halftone emitted out-of-palette fill ${p.fill}`);
  }
});

test('Square Halftone emits rotated vector rect primitives across Regular and Adaptive grids', () => {
  const dmgSet = new Set(getBuiltinPalette('gameboy-dmg').colors);
  const palCfg = makeTestColorConfig({ mode: 'palette', paletteSource: 'builtin', paletteId: 'gameboy-dmg' });

  const { output: regSq } = executeRenderingPipeline(
    createGradientBuffer(64, 64),
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    palCfg,
    'halftone-square',
    { ...halftoneSquareEngine.createDefaultConfig(), rotationAngle: 45 }
  );
  assert.equal(regSq.kind, 'vector');
  assert.ok(regSq.primitives.length > 0);
  for (const p of regSq.primitives) {
    assert.equal(p.type, 'rect');
    assert.equal(p.rotationDeg, 45);
    assert.ok(p.width > 0 && p.width === p.height);
    assert.ok(dmgSet.has(p.fill));
  }

  const { output: adapSq } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    palCfg,
    'halftone-square',
    { ...halftoneSquareEngine.createDefaultConfig(), rotationAngle: 0 }
  );
  assert.equal(adapSq.kind, 'vector');
  assert.equal(adapSq.structureKind, 'adaptive');
  assert.ok(adapSq.primitives.length > 0);
  assert.ok(adapSq.primitives.every((p) => p.type === 'rect' && p.rotationDeg === 0));
});

test('Crosshatch clips lines analytically and layers progressive tonal hatches on Regular and Adaptive grids', () => {
  // Exact analytical Liang-Barsky clip test
  const clipped = clipLineToRect(-10, -10, 20, 20, 0, 0, 10, 10);
  assert.deepEqual(clipped, [0, 0, 10, 10]);
  assert.equal(clipLineToRect(-10, 20, -5, 25, 0, 0, 10, 10), null);

  // Dark buffer should produce far more hatch lines than bright buffer
  const mkSolid = (v: number): ImageBuffer => {
    const data = new Uint8ClampedArray(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) {
      data[i * 4] = v;
      data[i * 4 + 1] = v;
      data[i * 4 + 2] = v;
      data[i * 4 + 3] = 255;
    }
    return { width: 64, height: 64, data };
  };

  const monoCfg = makeTestColorConfig({ mode: 'monochrome' });
  const cfg = { ...crosshatchEngine.createDefaultConfig(), levels: 4, jitter: 20 };

  const { output: darkOut } = executeRenderingPipeline(
    mkSolid(18),
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    monoCfg,
    'crosshatch',
    cfg
  );
  const { output: lightOut } = executeRenderingPipeline(
    mkSolid(245),
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    monoCfg,
    'crosshatch',
    cfg
  );
  assert.equal(darkOut.kind, 'vector');
  assert.equal(lightOut.kind, 'vector');
  assert.ok(darkOut.primitiveCount > 40, 'Dark shadow must generate multi-layer crosshatch lines');
  assert.ok(darkOut.primitiveCount > lightOut.primitiveCount * 5, 'Highlights should stay clean paper');
  assert.ok(darkOut.primitives.every((p) => p.type === 'line' && p.strokeWidth === cfg.lineWeight));

  // Adaptive Grid crosshatch determinism
  const mixed = createMixedDetailBuffer(64, 64);
  const adapCfg = {
    mode: 'adaptive' as const,
    minCellSize: 4,
    maxCellSize: 32,
    detailThreshold: 18,
    edgeSensitivity: 55,
    showCellBorders: false,
  };
  const { output: adapA } = executeRenderingPipeline(mixed, adapCfg, monoCfg, 'crosshatch', cfg);
  const { output: adapB } = executeRenderingPipeline(mixed, adapCfg, monoCfg, 'crosshatch', cfg);
  assert.equal(adapA.kind, 'vector');
  assert.equal(adapB.kind, 'vector');
  assert.equal(adapA.primitiveCount, adapB.primitiveCount, 'Crosshatch jitter must be 100% deterministic');
});

test('Stipple produces deterministic density-driven well-spaced circle primitives on Regular and Adaptive grids', () => {
  const grad = createGradientBuffer(64, 64);
  const monoCfg = makeTestColorConfig({ mode: 'monochrome' });
  const cfg = { ...stippleEngine.createDefaultConfig(), density: 6, sizeVariation: 'fixed' as const };

  const { output: regA } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    monoCfg,
    'stipple',
    cfg
  );
  const { output: regB } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    monoCfg,
    'stipple',
    cfg
  );
  assert.equal(regA.kind, 'vector');
  assert.equal(regB.kind, 'vector');
  assert.ok(regA.primitiveCount > 20);
  assert.deepEqual(regA.primitives, regB.primitives, 'Stipple distribution must be deterministic');
  assert.ok(regA.primitives.every((p) => p.type === 'circle'));

  // Adaptive Grid stipple with Palette quantization and tone-weighted radii
  const nordicSet = new Set(getBuiltinPalette('nordic-slate').colors);
  const { output: adapStp } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    makeTestColorConfig({ mode: 'palette', paletteSource: 'builtin', paletteId: 'nordic-slate' }),
    'stipple',
    { ...stippleEngine.createDefaultConfig(), sizeVariation: 'tone-weighted' }
  );
  assert.equal(adapStp.kind, 'vector');
  assert.equal(adapStp.structureKind, 'adaptive');
  assert.ok(adapStp.primitiveCount > 0);
  for (const p of adapStp.primitives) {
    assert.equal(p.type, 'circle');
    assert.ok(nordicSet.has(p.fill), `Adaptive Stipple emitted out-of-palette color ${p.fill}`);
  }
});

test('LED Matrix engine emits vector circle & rounded-square diodes with glow across Regular and Adaptive grids', () => {
  const grad = createGradientBuffer(64, 64);
  const fullColor = makeTestColorConfig({ mode: 'full' });

  const { output: regCircle } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    fullColor,
    'led-matrix',
    { ...ledMatrixEngine.createDefaultConfig(), shape: 'circle', glow: 60 }
  );
  assert.equal(regCircle.kind, 'vector');
  assert.equal(regCircle.structureKind, 'regular');
  assert.ok(regCircle.primitives.length > 64, 'LED matrix with glow should emit diode + bloom primitives');
  assert.ok(regCircle.primitives.every((p) => p.type === 'circle'));
  assert.ok(
    regCircle.primitives.some((p) => (p.opacity ?? 1) < 1),
    'LED glow should emit translucent bloom primitives'
  );

  const { output: adapRounded } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: true,
    },
    makeTestColorConfig({ mode: 'palette', paletteSource: 'builtin', paletteId: 'pico8-retro' }),
    'led-matrix',
    { ...ledMatrixEngine.createDefaultConfig(), shape: 'rounded-square', glow: 30 }
  );
  assert.equal(adapRounded.kind, 'vector');
  assert.equal(adapRounded.structureKind, 'adaptive');
  assert.ok(adapRounded.primitives.length > 0);
  assert.ok(adapRounded.primitives.every((p) => p.type === 'rect' && (p.rx ?? 0) > 0));
});

test('Scanline engine emits horizontal CRT scanline bars and honors phosphor tints on Regular and Adaptive grids', () => {
  const grad = createGradientBuffer(64, 64);

  const { output: regScan } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    makeTestColorConfig({ mode: 'full' }),
    'scanline',
    { ...scanlineEngine.createDefaultConfig(), tint: 'green-p31', glow: 40 }
  );
  assert.equal(regScan.kind, 'vector');
  assert.ok(regScan.primitives.length > 0);
  assert.ok(regScan.primitives.every((p) => p.type === 'rect'));
  // Green P31 tint must have green dominant over red/blue
  const sampleFill = regScan.primitives.find((p) => (p.opacity ?? 1) === 1 && p.type === 'rect');
  assert.ok(sampleFill && sampleFill.type === 'rect');
  const [r, g, b] = hexToRgb(sampleFill.fill);
  assert.ok(g >= r && g >= b, `Expected Green P31 phosphor dominance, got ${sampleFill.fill}`);

  // Tall Adaptive cells should subdivide into multiple horizontal scanlines
  const { output: adapScan } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    makeTestColorConfig({ mode: 'full' }),
    'scanline',
    { ...scanlineEngine.createDefaultConfig(), density: 0.75, tint: 'amber-p3' }
  );
  assert.equal(adapScan.kind, 'vector');
  assert.equal(adapScan.structureKind, 'adaptive');
  assert.ok(adapScan.primitives.length > (adapScan.adaptiveCellRects?.length ?? 0));
});

test('Phosphor Grid engine decomposes cells into RGB subpixels across all 3 CRT mask layouts', () => {
  const grad = createGradientBuffer(64, 64);
  const fullColor = makeTestColorConfig({ mode: 'full' });

  const { output: grille } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    fullColor,
    'phosphor-grid',
    { ...phosphorGridEngine.createDefaultConfig(), layout: 'aperture-grille' }
  );
  assert.equal(grille.kind, 'vector');
  assert.ok(grille.primitives.length > 64);
  assert.ok(grille.primitives.every((p) => p.type === 'rect'));

  const { output: shadow } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    fullColor,
    'phosphor-grid',
    { ...phosphorGridEngine.createDefaultConfig(), layout: 'shadow-mask' }
  );
  assert.equal(shadow.kind, 'vector');
  assert.ok(shadow.primitives.length > 64);
  assert.ok(shadow.primitives.every((p) => p.type === 'circle'));

  const { output: slotAdaptive } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    fullColor,
    'phosphor-grid',
    { ...phosphorGridEngine.createDefaultConfig(), layout: 'slot-mask' }
  );
  assert.equal(slotAdaptive.kind, 'vector');
  assert.equal(slotAdaptive.structureKind, 'adaptive');
  assert.ok(slotAdaptive.primitives.length > 0);
  assert.ok(slotAdaptive.primitives.every((p) => p.type === 'rect' && (p.rx ?? 0) > 0));
});

test('Block Character engine reconstructs Teletext/ANSI geometric blocks across Regular and Adaptive grids', () => {
  const grad = createGradientBuffer(64, 64);
  const dmgSet = new Set(getBuiltinPalette('gameboy-dmg').colors);
  const palCfg = makeTestColorConfig({ mode: 'palette', paletteSource: 'builtin', paletteId: 'gameboy-dmg' });

  for (const blockSet of ['quadrant-2x2', 'half-blocks', 'shade-blocks'] as const) {
    const { output: regBlk } = executeRenderingPipeline(
      grad,
      { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
      palCfg,
      'block-character',
      { ...blockCharacterEngine.createDefaultConfig(), blockSet }
    );
    assert.equal(regBlk.kind, 'vector');
    assert.ok(regBlk.primitives.length > 0, `Expected primitives for ${blockSet}`);
    for (const p of regBlk.primitives) {
      assert.equal(p.type, 'rect');
      assert.ok(dmgSet.has(p.fill), `Block Character (${blockSet}) emitted out-of-palette fill ${p.fill}`);
    }
  }

  const { output: adapBlk } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    palCfg,
    'block-character',
    { ...blockCharacterEngine.createDefaultConfig(), blockSet: 'quadrant-2x2' }
  );
  assert.equal(adapBlk.kind, 'vector');
  assert.equal(adapBlk.structureKind, 'adaptive');
  assert.ok(adapBlk.primitives.length > 0);
});

test('Thermal Print engine simulates downward printhead heat bleed, deterministic grain, and Palette Lock on Regular & Adaptive grids', () => {
  // Top half solid black bar (builds printhead heat), bottom half mid-light gray (shows downward thermal bleed)
  const w = 32;
  const h = 32;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y < 12 ? 10 : 175;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  const barBuf: ImageBuffer = { width: w, height: h, data };
  const fullColor = makeTestColorConfig({ mode: 'full', paletteLocked: false });

  const { output: noBurn } = executeRenderingPipeline(
    barBuf,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 2, targetWidth: 16 },
    fullColor,
    'thermal-print',
    { ...thermalPrintEngine.createDefaultConfig(), burnIntensity: 0, grain: 0, heatThreshold: 128 }
  );
  const { output: heavyBurn } = executeRenderingPipeline(
    barBuf,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 2, targetWidth: 16 },
    fullColor,
    'thermal-print',
    { ...thermalPrintEngine.createDefaultConfig(), burnIntensity: 95, grain: 0, heatThreshold: 128 }
  );
  assert.equal(noBurn.kind, 'regular');
  assert.equal(heavyBurn.kind, 'regular');

  // Row 6 (just below the 12px = 6-cell dark bar) should be visibly darker with heavy printhead heat bleed
  const rowAfterBar = 6;
  const noBurnLum = noBurn.rgba[(rowAfterBar * noBurn.cols + 4) * 4];
  const heavyBurnLum = heavyBurn.rgba[(rowAfterBar * heavyBurn.cols + 4) * 4];
  assert.ok(
    heavyBurnLum < noBurnLum,
    `Expected thermal printhead bleed to darken row after dark bar (${heavyBurnLum} < ${noBurnLum})`
  );

  // Adaptive grid + Palette Lock must strictly output palette colors
  const dmgSet = new Set(getBuiltinPalette('gameboy-dmg').colors);
  const { output: adapThermal } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    makeTestColorConfig({
      mode: 'palette',
      paletteSource: 'builtin',
      paletteId: 'gameboy-dmg',
      paletteLocked: true,
    }),
    'thermal-print',
    thermalPrintEngine.createDefaultConfig()
  );
  assert.equal(adapThermal.kind, 'adaptive');
  for (const c of adapThermal.cells) {
    assert.ok(dmgSet.has(rgbToHex(c.r, c.g, c.b)), 'Locked palette must constrain Thermal Print');
  }
});

test('Low Resolution engine applies authentic bit-depth posterization, YCbCr chroma subsampling, and vector pixel seams', () => {
  const grad = createGradientBuffer(64, 64);
  const fullColor = makeTestColorConfig({ mode: 'full' });

  // 1-bit per channel = max 2^3 = 8 unique RGB colors
  const { output: oneBitPerChan } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 16 },
    fullColor,
    'low-res',
    { ...lowResEngine.createDefaultConfig(), bitDepth: 1, chromaSubsampling: 'none', gridSeam: 20 }
  );
  assert.equal(oneBitPerChan.kind, 'vector');
  const uniqueColors = new Set(
    oneBitPerChan.primitives.filter((p) => p.type === 'rect').map((p) => p.fill)
  );
  assert.ok(uniqueColors.size <= 8, `1-bit per channel should yield <=8 unique colors, got ${uniqueColors.size}`);

  // Verify YCbCr 4:2:0 chroma subsampling alters alternating chroma stripes vs 4:4:4 ('none')
  const stripeData = new Uint8ClampedArray(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const idx = (y * 64 + x) * 4;
      const redStripe = (Math.floor(x / 4) & 1) === 0;
      stripeData[idx] = redStripe ? 240 : 20;
      stripeData[idx + 1] = 100;
      stripeData[idx + 2] = redStripe ? 20 : 240;
      stripeData[idx + 3] = 255;
    }
  }
  const stripeBuf: ImageBuffer = { width: 64, height: 64, data: stripeData };

  const { output: chroma444 } = executeRenderingPipeline(
    stripeBuf,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 16 },
    fullColor,
    'low-res',
    { ...lowResEngine.createDefaultConfig(), bitDepth: 5, chromaSubsampling: 'none', gridSeam: 0 }
  );
  const { output: chroma420 } = executeRenderingPipeline(
    stripeBuf,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 16 },
    fullColor,
    'low-res',
    { ...lowResEngine.createDefaultConfig(), bitDepth: 5, chromaSubsampling: '4:2:0', gridSeam: 0 }
  );
  assert.equal(chroma444.kind, 'vector');
  assert.equal(chroma420.kind, 'vector');
  const first444 = chroma444.primitives[0];
  const first420 = chroma420.primitives[0];
  assert.ok(first444.type === 'rect' && first420.type === 'rect');
  assert.notEqual(
    first444.fill,
    first420.fill,
    '4:2:0 chroma subsampling must average Cb/Cr across alternating chroma blocks'
  );

  // Adaptive Grid support
  const { output: adapLowRes } = executeRenderingPipeline(
    createMixedDetailBuffer(64, 64),
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 32,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    fullColor,
    'low-res',
    { ...lowResEngine.createDefaultConfig(), bitDepth: 3, chromaSubsampling: '4:2:0', gridSeam: 20 }
  );
  assert.equal(adapLowRes.kind, 'vector');
  assert.equal(adapLowRes.structureKind, 'adaptive');
  assert.ok(adapLowRes.primitives.length > 0);
});

test('Export Core computes PNG dimensions for Regular, Adaptive, and Vector outputs, uses PIXIOM filename default, and History Stack works', () => {
  assert.equal(sanitizeExportFilename('  My Pixel Art!!.png '), 'My_Pixel_Art');
  assert.equal(sanitizeExportFilename('   '), 'pixiom-export');
  assert.equal(createDefaultPixomState().exportPng.filename, 'pixiom-export');

  assert.deepEqual(
    computePngOutputDimensions({ kind: 'regular', cols: 120, rows: 90 }, 960, 720, {
      scale: 2,
      sizingMode: 'canvas',
    }),
    { width: 1920, height: 1440 }
  );

  assert.deepEqual(
    computePngOutputDimensions({ kind: 'adaptive', sourceWidth: 960, sourceHeight: 720 }, 960, 720, {
      scale: 2,
      sizingMode: 'pixel-exact',
    }),
    { width: 1920, height: 1440 }
  );

  assert.deepEqual(
    computePngOutputDimensions({ kind: 'vector', sourceWidth: 960, sourceHeight: 720 }, 960, 720, {
      scale: 4,
      sizingMode: 'canvas',
    }),
    { width: 3840, height: 2880 }
  );

  const s0 = createDefaultPixomState();
  let h = createHistoryStack(s0);
  const s1 = { ...s0, activeEngine: 'one-bit' as const };
  h = pushHistorySnapshot(h, s1);
  const u = undoHistorySnapshot(h);
  assert.equal(u.state?.activeEngine, 'floyd-steinberg');
  const r = redoHistorySnapshot(u.history);
  assert.equal(r.state?.activeEngine, 'one-bit');
});

test('Vector SVG Exporter emits zero <image> tags, valid viewBox, and RLE-merges Regular Grid rects cleanly', () => {
  const grad = createGradientBuffer(64, 64);
  const monoCfg = makeTestColorConfig({
    mode: 'monochrome',
    monochrome: { darkColor: '#10141c', lightColor: '#f0f4fa' },
  });

  const { output: regOut } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 16 },
    monoCfg,
    'one-bit',
    { ...oneBitEngine.createDefaultConfig(), autoOtsu: true }
  );

  const optimized = generateVectorSvg(regOut, 64, 64, {
    optimizeMerge: true,
    includeBackground: true,
    precision: 'high',
  });
  const unoptimized = generateVectorSvg(regOut, 64, 64, {
    optimizeMerge: false,
    includeBackground: true,
    precision: 'high',
  });

  assert.ok(optimized.svg.includes('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"'));
  assert.ok(optimized.svg.includes('shape-rendering="crispEdges"'));
  assert.equal(/<image\b/i.test(optimized.svg), false, 'SVG must NEVER embed raster <image> tags');
  assert.equal(/data:image\//i.test(optimized.svg), false, 'SVG must NEVER embed base64 raster data');
  assert.ok(optimized.svg.includes('<g fill="'), 'SVG should group cells by fill color');
  assert.ok(optimized.svg.includes('<rect '), 'Regular Grid SVG must emit genuine <rect> elements');

  const optRects = (optimized.svg.match(/<rect\b/g) ?? []).length;
  const rawRects = (unoptimized.svg.match(/<rect\b/g) ?? []).length;
  assert.ok(
    optRects < rawRects * 0.6,
    `Expected RLE + background skipping to dramatically reduce <rect> count (${optRects} vs ${rawRects})`
  );
  assert.ok(optimized.stats.mergedSavingsPct >= 40);
  assert.ok(optimized.stats.estimatedBytes < unoptimized.stats.estimatedBytes);

  // Include Background OFF omits full-canvas background rect
  const transparent = generateVectorSvg(regOut, 64, 64, {
    optimizeMerge: true,
    includeBackground: false,
    precision: 'high',
  });
  assert.equal(
    /<rect width="64" height="64" fill="/.test(transparent.svg),
    false,
    'Disabling background layer must omit the backing <rect>'
  );
});

test('Vector SVG Exporter merges adjacent same-height Adaptive Quadtree cells and preserves zero-raster purity', () => {
  const mixed = createMixedDetailBuffer(64, 64);
  const monoCfg = makeTestColorConfig({
    mode: 'monochrome',
    monochrome: { darkColor: '#0e1117', lightColor: '#e8edf7' },
  });

  const { output: adapOut } = executeRenderingPipeline(
    mixed,
    {
      mode: 'adaptive',
      minCellSize: 4,
      maxCellSize: 16,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
    monoCfg,
    'one-bit',
    { ...oneBitEngine.createDefaultConfig(), autoOtsu: true }
  );

  const opt = generateVectorSvg(adapOut, 64, 64, createDefaultSvgExportOptions());
  const raw = generateVectorSvg(adapOut, 64, 64, {
    optimizeMerge: false,
    includeBackground: true,
    precision: 'high',
  });

  assert.ok(opt.svg.includes('viewBox="0 0 64 64"'));
  assert.equal(/<image\b/i.test(opt.svg), false);
  assert.ok(
    opt.stats.elementCount < raw.stats.elementCount,
    `Adaptive SVG optimization must reduce element count (${opt.stats.elementCount} < ${raw.stats.elementCount})`
  );
});

test('Vector SVG Exporter directly emits genuine <circle>, rotated/rounded <rect>, and <line> elements for primitive engines', () => {
  const grad = createGradientBuffer(64, 64);
  const fullColor = makeTestColorConfig({ mode: 'full' });

  // Circular Halftone -> <circle>
  const { output: htCircle } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    fullColor,
    'halftone-circle',
    halftoneCircleEngine.createDefaultConfig()
  );
  const svgCircle = generateVectorSvg(htCircle, 64, 64, createDefaultSvgExportOptions());
  assert.ok(svgCircle.svg.includes('shape-rendering="geometricPrecision"'));
  assert.ok(svgCircle.svg.includes('<circle cx='), 'Circular Halftone SVG must emit <circle> elements');
  assert.equal(/<image\b/i.test(svgCircle.svg), false);

  // Square Halftone (45 deg) -> rotated <rect transform="rotate(...)">
  const { output: htSquare } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    fullColor,
    'halftone-square',
    { ...halftoneSquareEngine.createDefaultConfig(), rotationAngle: 45 }
  );
  const svgSquare = generateVectorSvg(htSquare, 64, 64, createDefaultSvgExportOptions());
  assert.ok(svgSquare.svg.includes('transform="rotate(45 '), 'Square Halftone SVG must preserve rotation transforms');
  assert.equal(/<image\b/i.test(svgSquare.svg), false);

  // Crosshatch -> <line>
  const { output: hatch } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    makeTestColorConfig({ mode: 'monochrome' }),
    'crosshatch',
    crosshatchEngine.createDefaultConfig()
  );
  const svgHatch = generateVectorSvg(hatch, 64, 64, createDefaultSvgExportOptions());
  assert.ok(svgHatch.svg.includes('<line x1='), 'Crosshatch SVG must emit genuine <line> elements');
  assert.equal(/<image\b/i.test(svgHatch.svg), false);

  // LED Matrix rounded-square -> <rect rx=...> with opacity bloom layers & transparent background toggle
  const { output: led } = executeRenderingPipeline(
    grad,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    fullColor,
    'led-matrix',
    { ...ledMatrixEngine.createDefaultConfig(), shape: 'rounded-square', glow: 60 }
  );
  const ledExport = exportRenderedGridToSvg(
    led,
    64,
    64,
    'led-matrix',
    { optimizeMerge: true, includeBackground: false, precision: 'compact' },
    new Date(2027, 0, 1, 14, 5, 9)
  );
  assert.equal(ledExport.filename, 'pixiom-export-led-matrix-20270101-140509.svg');
  assert.ok(ledExport.svg.includes(' rx="'), 'Rounded-square LED SVG must emit rx corner radii');
  assert.ok(ledExport.svg.includes('fill-opacity="'), 'LED bloom layers must preserve fill-opacity');
  assert.equal(/<rect width="64" height="64"/.test(ledExport.svg), false, 'Transparent SVG must omit background rect');
  assert.equal(formatSvgNumber(12.3456, 'compact'), '12.3');
  assert.equal(formatSvgNumber(12.3456, 'high'), '12.35');
  assert.equal(formatSvgNumber(12.0, 'high'), '12');
  assert.equal(
    buildSvgExportFilename('halftone-circle', new Date(2027, 0, 1, 9, 8, 7)),
    'pixiom-export-halftone-circle-20270101-090807.svg'
  );
});

function createSubjectOnBackdropBuffer(width = 96, height = 96): ImageBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  const cx = width * 0.5;
  const cy = height * 0.5;
  const radius = Math.min(width, height) * 0.27;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= radius) {
        // Warm bright foreground subject
        data[idx] = 236;
        data[idx + 1] = 148;
        data[idx + 2] = 64;
        data[idx + 3] = 255;
      } else {
        // Cool dark studio backdrop
        data[idx] = 18;
        data[idx + 1] = 26;
        data[idx + 2] = 44;
        data[idx + 3] = 255;
      }
    }
  }
  return { width, height, data };
}

test('Automatic Subject Selection separates central subject from studio backdrop with clean confidence', () => {
  const buf = createSubjectOnBackdropBuffer(96, 96);
  const res = runAutomaticSegmentation(buf, { sensitivity: 55 });

  assert.equal(res.mask.width, 96);
  assert.equal(res.mask.height, 96);
  assert.ok(
    res.foregroundRatio > 0.14 && res.foregroundRatio < 0.42,
    `Expected realistic subject area ratio, got ${res.foregroundRatio}`
  );
  assert.ok(res.confidence === 'high' || res.confidence === 'medium');

  // Center of subject must be opaque foreground; corners must be background
  const centerAlpha = res.mask.alpha[48 * 96 + 48];
  const cornerTL = res.mask.alpha[2 * 96 + 2];
  const cornerBR = res.mask.alpha[93 * 96 + 93];
  assert.ok(centerAlpha >= 200, `Expected subject center alpha >= 200, got ${centerAlpha}`);
  assert.ok(cornerTL <= 40, `Expected top-left corner background alpha <= 40, got ${cornerTL}`);
  assert.ok(cornerBR <= 40, `Expected bottom-right corner background alpha <= 40, got ${cornerBR}`);
});

test('Morphological Expand/Contract, Edge-Aware Feathering, and Manual Brush Paint/Erase/Invert operate cleanly', () => {
  const buf = createSubjectOnBackdropBuffer(64, 64);
  const empty = createEmptyMask(64, 64, 0);
  assert.equal(computeMaskCoverage(empty).ratio, 0);

  // Paint a hard subject disk in the center
  const painted = paintBrushStrokeIntoMask(
    empty,
    [
      { x: 26, y: 32 },
      { x: 38, y: 32 },
    ],
    10,
    95,
    'add'
  );
  const paintedCov = computeMaskCoverage(painted).ratio;
  assert.ok(paintedCov > 0.08, `Painted mask should cover >8%, got ${paintedCov}`);
  assert.ok(painted.alpha[32 * 64 + 32] >= 240);

  // Erase a hole in the center
  const erased = paintBrushStrokeIntoMask(painted, [{ x: 32, y: 32 }], 4, 100, 'erase');
  assert.equal(erased.alpha[32 * 64 + 32], 0, 'Erase brush must clear center pixel to 0');
  assert.ok(computeMaskCoverage(erased).ratio < paintedCov);

  // Invert swaps foreground and background exactly
  const inv = invertMask(painted);
  assert.equal(inv.alpha[32 * 64 + 32], 255 - painted.alpha[32 * 64 + 32]);
  assert.equal(inv.alpha[0], 255 - painted.alpha[0]);

  // Morphological Expand (+) grows subject area; Contract (-) shrinks subject area
  const expanded = morphologicalDilateErode(painted.alpha, 64, 64, 4);
  const contracted = morphologicalDilateErode(painted.alpha, 64, 64, -4);
  const countFg = (arr: Uint8ClampedArray) => {
    let n = 0;
    for (let i = 0; i < arr.length; i++) if (arr[i] >= 128) n++;
    return n;
  };
  const baseCount = countFg(painted.alpha);
  assert.ok(countFg(expanded) > baseCount, 'Morphological expand must increase foreground pixels');
  assert.ok(countFg(contracted) < baseCount, 'Morphological contract must decrease foreground pixels');

  // Non-destructive applyMaskRefinement applies expand + edge-aware feather without mutating base mask
  const baseCenterBefore = painted.alpha[32 * 64 + 32];
  const refined = applyMaskRefinement(painted, buf, {
    expandContract: 2,
    feather: 4,
    showOverlay: false,
  });
  assert.equal(painted.alpha[32 * 64 + 32], baseCenterBefore, 'Base mask must remain immutable');
  assert.ok(countFg(refined.alpha) > baseCount);
});

test('Assisted Selection uses FG/BG scribbles with geodesic + color clustering to isolate targeted regions', () => {
  // Left half bright emerald, right half dark violet
  const w = 80;
  const h = 80;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (x < 40) {
        data[idx] = 45;
        data[idx + 1] = 210;
        data[idx + 2] = 135;
      } else {
        data[idx] = 48;
        data[idx + 1] = 22;
        data[idx + 2] = 78;
      }
      data[idx + 3] = 255;
    }
  }
  const splitBuf: ImageBuffer = { width: w, height: h, data };

  const scribbles: ScribbleStroke[] = [
    {
      id: 'fg-1',
      kind: 'fg',
      radius: 4,
      points: [
        { x: 16, y: 20 },
        { x: 16, y: 60 },
      ],
    },
    {
      id: 'bg-1',
      kind: 'bg',
      radius: 4,
      points: [
        { x: 64, y: 20 },
        { x: 64, y: 60 },
      ],
    },
  ];

  const res = runAssistedSegmentation(splitBuf, scribbles);
  assert.ok(
    res.foregroundRatio > 0.35 && res.foregroundRatio < 0.65,
    `Expected ~50% FG ratio on split plate, got ${res.foregroundRatio}`
  );
  // Left region (away from stroke) should be FG; right region should be BG
  assert.ok(res.mask.alpha[40 * w + 28] >= 180, 'Left region should be classified as foreground');
  assert.ok(res.mask.alpha[40 * w + 52] <= 75, 'Right region should be classified as background');
  // Hard strokes strictly enforced
  assert.equal(res.mask.alpha[40 * w + 16], 255);
  assert.equal(res.mask.alpha[40 * w + 64], 0);
});

test('RGBA Foreground/Background Compositor accurately handles Transparent, Solid, Fade, and Original modes', () => {
  const mask = createEmptyMask(2, 1, 0);
  mask.alpha[0] = 255; // pixel 0 = FG
  mask.alpha[1] = 0;   // pixel 1 = BG

  const fg = new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255]);
  const bg = new Uint8ClampedArray([0, 0, 255, 255, 0, 0, 255, 255]);

  const baseBg: BackgroundProcessConfig = {
    mode: 'transparent',
    solidColor: '#123456',
    fadeOpacity: 40,
    renderThroughEngine: false,
  };

  // Transparent: pixel 0 opaque red, pixel 1 alpha = 0
  const compTrans = compositeRgbaBuffers(fg, bg, mask, { ...baseBg, mode: 'transparent' });
  assert.equal(compTrans[0], 255);
  assert.equal(compTrans[3], 255);
  assert.equal(compTrans[7], 0, 'Background pixel must have alpha = 0 in transparent mode');

  // Solid: pixel 1 gets exact solid hex color #123456 (18, 52, 86)
  const compSolid = compositeRgbaBuffers(fg, bg, mask, { ...baseBg, mode: 'solid' });
  assert.equal(compSolid[4], 18);
  assert.equal(compSolid[5], 52);
  assert.equal(compSolid[6], 86);
  assert.equal(compSolid[7], 255);

  // Fade (40%): pixel 1 has blue color with ~102 alpha
  const compFade = compositeRgbaBuffers(fg, bg, mask, { ...baseBg, mode: 'fade', fadeOpacity: 40 });
  assert.equal(compFade[6], 255);
  assert.ok(Math.abs(compFade[7] - 102) <= 2, `Expected ~40% alpha (102), got ${compFade[7]}`);

  // Original: pixel 1 full blue opaque
  const compOrig = compositeRgbaBuffers(fg, bg, mask, { ...baseBg, mode: 'original' });
  assert.equal(compOrig[6], 255);
  assert.equal(compOrig[7], 255);
});

test('Segmented Vector SVG Export clips primitives cleanly across Transparent, Solid, and Dual-Layer Fade modes with ZERO raster images', () => {
  const buf = createSubjectOnBackdropBuffer(64, 64);
  const autoRes = runAutomaticSegmentation(buf, { sensitivity: 55 });

  const { output: fgOut } = executeRenderingPipeline(
    buf,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 4, targetWidth: 16 },
    makeTestColorConfig({ mode: 'full' }),
    'halftone-circle',
    halftoneCircleEngine.createDefaultConfig()
  );

  const { output: bgOut } = executeRenderingPipeline(
    buf,
    { mode: 'regular', sizingMode: 'pixelSize', pixelSize: 8, targetWidth: 8 },
    makeTestColorConfig({ mode: 'monochrome', monochrome: { darkColor: '#10141c', lightColor: '#667788' } }),
    'halftone-circle',
    halftoneCircleEngine.createDefaultConfig()
  );

  const fullSvg = generateVectorSvg(fgOut, 64, 64, createDefaultSvgExportOptions());

  // 1. Transparent mode: omits full background rect, emits foreground-subject group, fewer shapes than full image
  const segTransCtx: SegmentationExportContext = {
    mask: autoRes.mask,
    originalBuffer: buf,
    background: { mode: 'transparent', solidColor: '#112233', fadeOpacity: 35, renderThroughEngine: false },
    backgroundOutput: null,
  };
  const svgTrans = generateVectorSvg(fgOut, 64, 64, createDefaultSvgExportOptions(), segTransCtx);
  assert.equal(/<image\b/i.test(svgTrans.svg), false, 'Segmented SVG must NEVER embed <image>');
  assert.equal(/data:image\//i.test(svgTrans.svg), false);
  assert.ok(svgTrans.svg.includes('<g id="foreground-subject">'));
  assert.equal(/<rect width="64" height="64"/.test(svgTrans.svg), false, 'Transparent segmented SVG must omit backing rect');
  assert.ok(svgTrans.stats.elementCount < fullSvg.stats.elementCount, 'Masked SVG should drop background primitives');

  // 2. Solid mode: emits solid color backing rect + masked foreground subject
  const segSolidCtx: SegmentationExportContext = {
    ...segTransCtx,
    background: { mode: 'solid', solidColor: '#112233', fadeOpacity: 35, renderThroughEngine: false },
  };
  const svgSolid = generateVectorSvg(fgOut, 64, 64, createDefaultSvgExportOptions(), segSolidCtx);
  assert.ok(svgSolid.svg.includes('<rect width="64" height="64" fill="#112233"/>'));
  assert.ok(svgSolid.svg.includes('<g id="foreground-subject">'));
  assert.equal(/<image\b/i.test(svgSolid.svg), false);

  // 3. Dual-layer Fade mode with independent BG processing
  const segDualCtx: SegmentationExportContext = {
    mask: autoRes.mask,
    originalBuffer: buf,
    background: { mode: 'fade', solidColor: '#112233', fadeOpacity: 35, renderThroughEngine: true },
    backgroundOutput: bgOut,
  };
  const svgDual = generateVectorSvg(fgOut, 64, 64, createDefaultSvgExportOptions(), segDualCtx);
  assert.ok(svgDual.svg.includes('<g id="background-layer" opacity="0.35">'));
  assert.ok(svgDual.svg.includes('<g id="foreground-subject">'));
  assert.equal(/<image\b/i.test(svgDual.svg), false);
});

// ============================================================================
// Stage 4 — Video Core Unit Tests
// ============================================================================

test('TemporalFrameStabilizer damps subtle frame noise while snapping immediately on motion and scene cuts', () => {
  const stabilizer = new TemporalFrameStabilizer();
  const w = 16;
  const h = 16;
  const mkSolid = (r: number, g: number, b: number): ImageBuffer => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = r;
      data[i * 4 + 1] = g;
      data[i * 4 + 2] = b;
      data[i * 4 + 3] = 255;
    }
    return { width: w, height: h, data };
  };

  const temporal = {
    stabilizeLuminance: true,
    temporalSmoothing: 80,
    lockPalette: true,
    flickerReduction: 50,
    adaptiveGridLock: true,
    stabilizeDithering: true,
  };

  // Frame 0 initializes state
  const f0 = stabilizer.stabilize(mkSolid(120, 120, 120), temporal);
  assert.equal(f0.data[0], 120);

  // Frame 1 has tiny +/-3 sensor/compression flicker -> should be heavily damped toward 120
  const f1 = stabilizer.stabilize(mkSolid(123, 123, 123), temporal);
  assert.ok(
    f1.data[0] <= 121,
    `Expected tiny flicker (+3) to be damped toward 120, got ${f1.data[0]}`
  );

  // Frame 2 has a localized high-motion jump on pixel 0 (+90) -> pixel 0 snaps immediately
  const motionBuf = mkSolid(120, 120, 120);
  motionBuf.data[0] = 210;
  motionBuf.data[1] = 210;
  motionBuf.data[2] = 210;
  const f2 = stabilizer.stabilize(motionBuf, temporal);
  assert.ok(
    f2.data[0] >= 205,
    `Expected high-motion pixel to snap without ghosting, got ${f2.data[0]}`
  );

  // Frame 3 is a full scene cut (dark -> bright 240) -> entire frame snaps immediately to 240
  const f3 = stabilizer.stabilize(mkSolid(240, 240, 240), temporal);
  assert.equal(f3.data[0], 240, 'Scene cut must snap immediately without temporal ghosting');
});

test('Adaptive Grid temporal hysteresis preserves quadtree splits under subtle frame flicker', () => {
  const base = createMixedDetailBuffer(64, 64);
  const noisy = cloneImageBuffer(base);
  // Perturb pixels slightly (+/-4) to mimic video compression noise near the split boundary
  for (let i = 0; i < noisy.data.length; i += 4) {
    const delta = ((i / 4) % 2 === 0 ? 4 : -4);
    noisy.data[i] = Math.max(0, Math.min(255, noisy.data[i] + delta));
    noisy.data[i + 1] = Math.max(0, Math.min(255, noisy.data[i + 1] + delta));
    noisy.data[i + 2] = Math.max(0, Math.min(255, noisy.data[i + 2] + delta));
  }

  const adapCfg = {
    mode: 'adaptive' as const,
    minCellSize: 4,
    maxCellSize: 32,
    detailThreshold: 18,
    edgeSensitivity: 55,
    showCellBorders: false,
  };

  const prevSplits = new Map<string, boolean>();
  const grid0 = buildAdaptiveGrid(base, adapCfg, {
    prevSplits: new Map<string, boolean>(),
    nextSplits: prevSplits,
    hysteresisDelta: 8,
  });
  assert.ok(prevSplits.size > 0, 'First frame should record quadtree split keys');

  const nextSplits = new Map<string, boolean>();
  const grid1Locked = buildAdaptiveGrid(noisy, adapCfg, {
    prevSplits,
    nextSplits,
    hysteresisDelta: 12,
  });

  // With strong hysteresis, identical quadtree topology should be preserved across noisy frames
  assert.equal(
    grid1Locked.cells.length,
    grid0.cells.length,
    `Adaptive Grid hysteresis should stabilize cell count (${grid1Locked.cells.length} vs ${grid0.cells.length})`
  );
});

test('Keyframe Palette Lock builds consistent Median Cut & EGA 16-of-64 palettes across distinct frames', () => {
  const frameA = createGradientBuffer(48, 48);
  const frameB = createSubjectOnBackdropBuffer(48, 48);

  const locked = buildLockedPalettesFromBuffers([frameA, frameB], 6);
  assert.equal(locked.sampledFrameCount, 2);
  assert.ok(locked.medianCutHex && locked.medianCutHex.length === 6);
  assert.ok(locked.egaOptimalHex && locked.egaOptimalHex.length === 16);

  const defaults = createDefaultPixomState();
  const baseColor = makeTestColorConfig({
    mode: 'palette',
    paletteSource: 'extracted',
    extractedColors: ['#000000', '#ffffff'],
  });
  const resolved = resolveVideoColorConfig(
    baseColor,
    'floyd-steinberg',
    defaults.engines,
    locked,
    true
  );
  assert.deepEqual(resolved.extractedColors, locked.medianCutHex);

  // EGA Optimal 16-of-64 should also lock cleanly via paletteLocked
  const resolvedEga = resolveVideoColorConfig(
    makeTestColorConfig({ mode: 'full', paletteLocked: false }),
    'ega',
    { ...defaults.engines, ega: { ...defaults.engines.ega, paletteMode: 'optimal-16-of-64' } },
    locked,
    true
  );
  assert.equal(resolvedEga.paletteLocked, true);
  assert.deepEqual(resolvedEga.extractedColors, locked.egaOptimalHex);
});

test('Video Trim Schedule supports full 15s, 30s, and 60s+ durations with ZERO 10-second truncation cap', () => {
  // 15s clip at 30fps -> 450 frames
  const sched15 = computeVideoTrimSchedule(15, 0, 15, false, 30, 'source');
  assert.equal(sched15.durationSec, 15);
  assert.equal(sched15.fps, 30);
  assert.equal(sched15.frameCount, 450);

  // 30s clip at 24fps -> 720 frames
  const sched30 = computeVideoTrimSchedule(30, 0, 30, false, 30, '24');
  assert.equal(sched30.durationSec, 30);
  assert.equal(sched30.fps, 24);
  assert.equal(sched30.frameCount, 720);

  // 65s clip at 30fps -> 1950 frames (zero 10s truncation!)
  const sched65 = computeVideoTrimSchedule(65, 0, 65, false, 30, '30');
  assert.equal(sched65.durationSec, 65);
  assert.equal(sched65.frameCount, 1950);

  // Custom Trim In (4.5s) -> Trim Out (22.5s) on a 40s clip -> 18.0s exact span
  const schedTrim = computeVideoTrimSchedule(40, 4.5, 22.5, true, 30, 'source');
  assert.equal(schedTrim.startSec, 4.5);
  assert.equal(schedTrim.endSec, 22.5);
  assert.equal(schedTrim.durationSec, 18);
  assert.equal(schedTrim.frameCount, 540);
});

test('Video Container/MIME matching, even export dimensions, and strict Image-Only segmentation invariant', () => {
  // Strict MIME -> container matching (NEVER mismatch WebM bytes with .mp4!)
  assert.equal(resolveContainerFromMime('video/mp4;codecs=avc1.42001f'), 'mp4');
  assert.equal(resolveContainerFromMime('video/webm;codecs=vp9'), 'webm');
  assert.equal(resolveContainerFromMime('video/webm;codecs=vp8'), 'webm');

  const mp4Name = buildVideoExportFilename('floyd-steinberg', 'mp4', new Date(2027, 0, 1, 12, 30, 45));
  assert.ok(mp4Name.endsWith('.mp4'), `Expected .mp4 extension, got ${mp4Name}`);
  const webmName = buildVideoExportFilename('bayer', 'webm', new Date(2027, 0, 1, 12, 30, 45));
  assert.ok(webmName.endsWith('.webm'), `Expected .webm extension, got ${webmName}`);

  // Export dimensions must be aspect-preserving and even for H.264/VP9 encoders
  const d720 = computeVideoExportDimensions(1920, 1080, '720p');
  assert.equal(d720.height, 720);
  assert.equal(d720.width, 1280);
  assert.equal(d720.width % 2, 0);
  assert.equal(d720.height % 2, 0);

  const dOdd = computeVideoExportDimensions(853, 481, 'source');
  assert.equal(dOdd.width % 2, 0);
  assert.equal(dOdd.height % 2, 0);

  const previewAuto = computeVideoPreviewDimensions(1920, 1080, 'auto', false);
  assert.ok(previewAuto.width <= 720 && previewAuto.width % 2 === 0);
  const previewMobile = computeVideoPreviewDimensions(1920, 1080, 'auto', true);
  assert.ok(previewMobile.width <= 540 && previewMobile.width % 2 === 0);
  assert.ok(computeVideoBitrateBps(1280, 720, 30, 'studio') > computeVideoBitrateBps(1280, 720, 30, 'standard'));

  // Accurate duration formatting in seconds
  assert.equal(formatDurationCompact(3.5), '3.5s');
  assert.equal(formatDurationCompact(15), '15s');
  assert.equal(formatDurationCompact(65), '1m 5s');

  // CRITICAL ARCHITECTURAL RULE: segmentationCore is strictly IMAGE-ONLY
  assert.equal(isSegmentationAllowedForMediaMode('image'), true);
  assert.equal(isSegmentationAllowedForMediaMode('video'), false);

  // VideoFramePipelineSession processes full frames deterministically across engines without segmentation
  const defaults = createDefaultPixomState();
  const session = new VideoFramePipelineSession();
  const frameBuf = createMixedDetailBuffer(64, 48);

  const outFloyd = session.processFrame(
    frameBuf,
    defaults.structure.regular,
    defaults.color,
    'floyd-steinberg',
    defaults.engines,
    defaults.videoTemporal,
    null
  );
  assert.equal(outFloyd.kind, 'regular');
  assert.ok(outFloyd.cols > 0 && outFloyd.rows > 0);

  const outAdap = session.processFrame(
    frameBuf,
    defaults.structure.adaptive,
    defaults.color,
    'halftone-circle',
    defaults.engines,
    defaults.videoTemporal,
    null
  );
  assert.equal(outAdap.kind, 'vector');
  assert.equal(outAdap.structureKind, 'adaptive');
  assert.ok(outAdap.primitives.length > 0);

  // Dither stabilization deterministically damps high error-diffusion strength slightly to curb video boiling
  const damped = stabilizeEngineConfigForVideo(
    'floyd-steinberg',
    { ...defaults.engines['floyd-steinberg'], strength: 1.0 },
    { ...defaults.videoTemporal, temporalSmoothing: 80, stabilizeDithering: true }
  );
  assert.ok(damped.strength < 1.0 && damped.strength >= 0.65);
});

test('Pattern Bitmap engine renders all 10 distinct patterns across Regular & Adaptive Grids and emits pure vector SVG', () => {
  assert.equal(PATTERN_BITMAP_OPTIONS.length, 10);

  const src = createGradientBuffer(96, 96);
  const regularCfg = { mode: 'regular' as const, sizingMode: 'pixelSize' as const, pixelSize: 6, targetWidth: 16 };
  const adaptiveCfg = {
    mode: 'adaptive' as const,
    minCellSize: 4,
    maxCellSize: 24,
    detailThreshold: 14,
    edgeSensitivity: 55,
    showCellBorders: false,
  };
  const colorCfg = makeTestColorConfig({
    mode: 'monochrome',
    monochrome: { darkColor: '#121116', lightColor: '#F8F5EE' },
  });
  const baseCfg = patternBitmapEngine.createDefaultConfig();

  const expectedTagByPattern: Record<PatternBitmapMode, RegExp> = {
    'line-screen': /<line\s/,
    'wave-line': /<path\s/,
    concentric: /<(path|circle)\s/,
    'plus-cross': /<line\s/,
    'hollow-ring': /<circle\s/,
    'diamond-star': /<(polygon|path)\s/,
    'cluster-dot': /<rect\s/,
    basketweave: /<rect\s/,
    chevron: /<path\s/,
    'hex-lattice': /<polygon\s/,
  };

  const signatures = new Set<string>();

  for (const opt of PATTERN_BITMAP_OPTIONS) {
    const regRes = executeRenderingPipeline(src, regularCfg, colorCfg, 'pattern-bitmap', {
      ...baseCfg,
      pattern: opt.id,
      crispEdges: opt.id === 'diamond-star' ? true : baseCfg.crispEdges,
    });
    assert.equal(regRes.output.kind, 'vector', `${opt.id} must emit RenderVectorOutput on Regular Grid`);
    assert.ok(regRes.output.primitives.length > 0, `${opt.id} must emit non-empty primitives on Regular Grid`);

    const svgRes = generateVectorSvg(
      regRes.output,
      src.width,
      src.height,
      createDefaultSvgExportOptions()
    );
    assert.ok(!svgRes.svg.includes('<image'), `${opt.id} SVG must NEVER contain embedded raster <image>`);
    assert.match(
      svgRes.svg,
      expectedTagByPattern[opt.id],
      `${opt.id} SVG should emit genuine vector geometry`
    );

    const firstType = regRes.output.primitives[0]?.type ?? 'none';
    signatures.add(`${firstType}:${regRes.output.primitives.length}:${svgRes.stats.elementCount}`);

    // Also verify Adaptive Quadtree Grid cleanly produces primitives
    const adapRes = executeRenderingPipeline(src, adaptiveCfg, colorCfg, 'pattern-bitmap', {
      ...baseCfg,
      pattern: opt.id,
    });
    assert.equal(adapRes.output.kind, 'vector');
    assert.equal(adapRes.output.structureKind, 'adaptive');
    assert.ok(adapRes.output.primitives.length > 0, `${opt.id} must emit primitives on Adaptive Grid`);
  }

  // Ensure patterns are genuinely distinct rather than duplicated code paths
  assert.ok(signatures.size >= 8, `Expected distinct primitive signatures across 10 patterns, got ${signatures.size}`);

  // Verify 4x4 vs 8x8 Clustered Dot matrices produce distinct outputs
  const cluster4 = executeRenderingPipeline(src, regularCfg, colorCfg, 'pattern-bitmap', {
    ...baseCfg,
    pattern: 'cluster-dot',
    clusterSize: 4,
  }).output;
  const cluster8 = executeRenderingPipeline(src, regularCfg, colorCfg, 'pattern-bitmap', {
    ...baseCfg,
    pattern: 'cluster-dot',
    clusterSize: 8,
  }).output;
  assert.equal(cluster4.kind, 'vector');
  assert.equal(cluster8.kind, 'vector');
  assert.notDeepEqual(cluster4.primitives, cluster8.primitives);

  // Verify Crisp 1-Bit vs Smooth AA edge mode updates SVG shape-rendering and diamond-star geometry
  const smoothStar = executeRenderingPipeline(src, regularCfg, colorCfg, 'pattern-bitmap', {
    ...baseCfg,
    pattern: 'diamond-star',
    crispEdges: false,
  }).output;
  assert.equal(smoothStar.kind, 'vector');
  assert.equal(smoothStar.crispEdges, false);
  const smoothSvg = generateVectorSvg(smoothStar, src.width, src.height, createDefaultSvgExportOptions()).svg;
  assert.ok(smoothSvg.includes('shape-rendering="geometricPrecision"'));
  assert.ok(smoothSvg.includes('<path '));
});

test('Studio Presets catalog exposes 41 built-in presets including all 6 Pattern Bitmap showcase presets', () => {
  assert.equal(BUILTIN_STUDIO_PRESETS.length, 41);

  const ids = new Set(BUILTIN_STUDIO_PRESETS.map((p) => p.id));
  assert.equal(ids.size, 41, 'All 41 built-in preset IDs must be unique');

  const requiredPatternPresets = [
    'y2k-plus-grid',
    'manga-sparkle-star',
    'engraved-sine-portrait',
    'radial-focus',
    'macpaint-weave',
    'newsprint-screentone',
  ];

  const baseState = createDefaultPixomState();
  for (const id of requiredPatternPresets) {
    const preset = BUILTIN_STUDIO_PRESETS.find((p) => p.id === id);
    assert.ok(preset, `Expected Pattern Bitmap showcase preset "${id}"`);
    assert.equal(preset.engineId, 'pattern-bitmap');

    const applied = applyPresetToStudioState(
      { ...baseState, mediaMode: 'video' },
      preset
    );
    assert.equal(applied.activeEngine, 'pattern-bitmap');
    assert.equal(applied.mediaMode, 'video', 'Applying preset must preserve Video Mode');
    assert.equal(applied.segmentation.enabled, false, 'Applying preset must NEVER trigger segmentation');
  }
});



