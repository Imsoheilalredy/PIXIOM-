import { createDefaultSvgExportOptions } from '../core/exportCore';
import {
  atkinsonEngine,
  bayerEngine,
  blockCharacterEngine,
  blueNoiseEngine,
  cgaEngine,
  crosshatchEngine,
  egaEngine,
  floydSteinbergEngine,
  halftoneCircleEngine,
  halftoneSquareEngine,
  ledMatrixEngine,
  lowResEngine,
  oneBitEngine,
  patternBitmapEngine,
  phosphorGridEngine,
  scanlineEngine,
  stippleEngine,
  thermalPrintEngine,
  twoBitEngine,
} from '../core/renderingCore';
import type { PixomStudioState } from './types';

function createDefaultEngineConfigs() {
  return {
    'one-bit': oneBitEngine.createDefaultConfig(),
    '2bit': twoBitEngine.createDefaultConfig(),
    'pattern-bitmap': patternBitmapEngine.createDefaultConfig(),
    cga: cgaEngine.createDefaultConfig(),
    ega: egaEngine.createDefaultConfig(),
    'floyd-steinberg': floydSteinbergEngine.createDefaultConfig(),
    atkinson: atkinsonEngine.createDefaultConfig(),
    bayer: bayerEngine.createDefaultConfig(),
    'blue-noise': blueNoiseEngine.createDefaultConfig(),
    'halftone-circle': halftoneCircleEngine.createDefaultConfig(),
    'halftone-square': halftoneSquareEngine.createDefaultConfig(),
    crosshatch: crosshatchEngine.createDefaultConfig(),
    stipple: stippleEngine.createDefaultConfig(),
    'led-matrix': ledMatrixEngine.createDefaultConfig(),
    scanline: scanlineEngine.createDefaultConfig(),
    'phosphor-grid': phosphorGridEngine.createDefaultConfig(),
    'block-character': blockCharacterEngine.createDefaultConfig(),
    'thermal-print': thermalPrintEngine.createDefaultConfig(),
    'low-res': lowResEngine.createDefaultConfig(),
  };
}

function createDefaultStructureState() {
  return {
    activeMode: 'regular' as const,
    regular: {
      mode: 'regular' as const,
      sizingMode: 'pixelSize' as const,
      pixelSize: 6,
      targetWidth: 160,
    },
    adaptive: {
      mode: 'adaptive' as const,
      minCellSize: 4,
      maxCellSize: 48,
      detailThreshold: 18,
      edgeSensitivity: 55,
      showCellBorders: false,
    },
  };
}

function createDefaultColorState() {
  return {
    mode: 'monochrome' as const,
    monochrome: {
      darkColor: '#0a0d14',
      lightColor: '#edf2fb',
    },
    paletteSource: 'builtin' as const,
    paletteId: 'nordic-slate' as const,
    extractCount: 8,
    extractedColors: ['#0d1117', '#263244', '#4b6584', '#6ea8fe', '#c5d4e8', '#f2f0e6'],
    customColors: ['#0d1117', '#2b3a4a', '#5f85db', '#90b8f8', '#e6edf7'],
    activeCustomPaletteId: null,
    channel: 'rgb' as const,
    distanceMetric: 'cie76' as const,
    paletteLocked: false,
  };
}

export function createDefaultPixomState(): PixomStudioState {
  const bgStructure = createDefaultStructureState();
  bgStructure.regular.pixelSize = 10;

  return {
    mediaMode: 'image',
    activeEngine: 'floyd-steinberg',
    engines: createDefaultEngineConfigs(),
    structure: createDefaultStructureState(),
    color: createDefaultColorState(),
    segmentation: {
      enabled: false,
      workflow: 'automatic',
      activeLayer: 'foreground',
      activeTool: 'pan',
      autoSensitivity: 50,
      brushSize: 28,
      brushHardness: 75,
      refinement: {
        expandContract: 0,
        feather: 1,
        showOverlay: false,
      },
      background: {
        mode: 'transparent',
        solidColor: '#0d1117',
        fadeOpacity: 35,
        renderThroughEngine: false,
      },
    },
    backgroundOverrides: {
      structure: bgStructure,
      color: {
        ...createDefaultColorState(),
        mode: 'monochrome',
        monochrome: {
          darkColor: '#090c12',
          lightColor: '#4c5b73',
        },
      },
      engines: createDefaultEngineConfigs(),
    },
    videoTemporal: {
      stabilizeLuminance: true,
      temporalSmoothing: 45,
      lockPalette: true,
      flickerReduction: 40,
      adaptiveGridLock: true,
      stabilizeDithering: true,
    },
    videoPlayback: {
      loop: true,
      playbackRate: 1,
      previewScale: 'auto',
      trimInSec: 0,
      trimOutSec: 0,
    },
    videoExport: {
      resolution: 'source',
      fpsMode: 'source',
      quality: 'high',
      keepAudio: true,
      useTrimRange: false,
      containerPreference: 'auto',
    },
    viewMode: 'result',
    splitRatio: 0.5,
    backdrop: 'void',
    exportFormat: 'png',
    exportPng: {
      filename: 'pixiom-export',
      scale: 2,
      sizingMode: 'canvas',
    },
    exportSvg: createDefaultSvgExportOptions(),
  };
}
