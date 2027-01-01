import { createAssetFromCanvas } from './imageLoader';
import type { LoadedImageAsset, SampleImageId, SampleImageMeta } from './types';

export const STUDIO_SAMPLES: SampleImageMeta[] = [
  { id: 'sculpture', label: 'Studio Bust', subtitle: 'Tonal study' },
  { id: 'architecture', label: 'Brutalist Arch', subtitle: 'Geometry' },
  { id: 'chromatic', label: 'Prism Sphere', subtitle: 'Color prism' },
];

/**
 * Generates deterministic, high-craft procedural studio test images locally on canvas
 * so users can immediately inspect 1-Bit and Floyd-Steinberg dithering tonal gradients.
 */
export function createStudioSampleAsset(kind: SampleImageId): LoadedImageAsset {
  const w = 960;
  const h = 720;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'sculpture') {
    // Rich monochrome-warm studio chiaroscuro composition ideal for 1-Bit & Dithering
    const bg = ctx.createRadialGradient(w * 0.36, h * 0.32, 30, w * 0.5, h * 0.5, w * 0.72);
    bg.addColorStop(0, '#3e4858');
    bg.addColorStop(0.5, '#191e27');
    bg.addColorStop(1, '#090b10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle studio backdrop floor horizon
    const floor = ctx.createLinearGradient(0, h * 0.72, 0, h);
    floor.addColorStop(0, '#141820');
    floor.addColorStop(1, '#07090d');
    ctx.fillStyle = floor;
    ctx.fillRect(0, h * 0.72, w, h * 0.28);

    // Rim light arc behind subject
    ctx.save();
    const halo = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.42, 310);
    halo.addColorStop(0, 'rgba(218, 232, 255, 0.34)');
    halo.addColorStop(0.55, 'rgba(110, 168, 254, 0.12)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.42, 310, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Pedestal cylinder with smooth shading
    const pedGrad = ctx.createLinearGradient(w * 0.34, 0, w * 0.66, 0);
    pedGrad.addColorStop(0, '#0d1016');
    pedGrad.addColorStop(0.28, '#464f5e');
    pedGrad.addColorStop(0.48, '#b8c2d1');
    pedGrad.addColorStop(0.7, '#343b48');
    pedGrad.addColorStop(1, '#0a0c10');
    ctx.fillStyle = pedGrad;
    ctx.fillRect(w * 0.36, h * 0.64, w * 0.28, h * 0.36);

    // Sculpted shoulders
    const shoulderGrad = ctx.createRadialGradient(w * 0.42, h * 0.52, 20, w * 0.5, h * 0.64, 240);
    shoulderGrad.addColorStop(0, '#eef3fa');
    shoulderGrad.addColorStop(0.4, '#8d99ab');
    shoulderGrad.addColorStop(0.75, '#2b3240');
    shoulderGrad.addColorStop(1, '#0d1017');
    ctx.fillStyle = shoulderGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.66, 195, 118, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(w * 0.5 + 195, h * 0.72);
    ctx.lineTo(w * 0.5 - 195, h * 0.72);
    ctx.closePath();
    ctx.fill();

    // Neck column seamlessly connecting head and shoulders
    const neckGrad = ctx.createLinearGradient(w * 0.43, 0, w * 0.57, 0);
    neckGrad.addColorStop(0, '#2c3442');
    neckGrad.addColorStop(0.35, '#a8b3c4');
    neckGrad.addColorStop(0.62, '#e2e8f2');
    neckGrad.addColorStop(1, '#2c3442');
    ctx.fillStyle = neckGrad;
    ctx.fillRect(w * 0.445, h * 0.44, w * 0.11, h * 0.16);

    // Classical sculptural head sphere with dramatic key light + specular
    const headGrad = ctx.createRadialGradient(w * 0.43, h * 0.27, 16, w * 0.5, h * 0.34, 158);
    headGrad.addColorStop(0, '#ffffff');
    headGrad.addColorStop(0.24, '#e3e9f2');
    headGrad.addColorStop(0.54, '#7d889a');
    headGrad.addColorStop(0.82, '#242a36');
    headGrad.addColorStop(1, '#0c0f15');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.34, 118, 146, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sculptural brow & cheek planes for crisp dithering tonal transitions
    const planeGrad = ctx.createLinearGradient(w * 0.38, h * 0.22, w * 0.62, h * 0.48);
    planeGrad.addColorStop(0, 'rgba(255,255,255,0.42)');
    planeGrad.addColorStop(0.5, 'rgba(130,145,168,0.12)');
    planeGrad.addColorStop(1, 'rgba(8,10,16,0.55)');
    ctx.fillStyle = planeGrad;
    ctx.beginPath();
    ctx.moveTo(w * 0.43, h * 0.25);
    ctx.lineTo(w * 0.57, h * 0.25);
    ctx.lineTo(w * 0.54, h * 0.45);
    ctx.lineTo(w * 0.46, h * 0.45);
    ctx.closePath();
    ctx.fill();

    // Floating geometric accent ring
    ctx.strokeStyle = 'rgba(225, 236, 255, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.34, 210, 52, -0.24, 0.2, Math.PI * 1.15);
    ctx.stroke();

    return createAssetFromCanvas(canvas, 'studio_bust_sample.png');
  }

  if (kind === 'architecture') {
    const sky = ctx.createLinearGradient(0, 0, w, h);
    sky.addColorStop(0, '#0b101b');
    sky.addColorStop(0.52, '#223149');
    sky.addColorStop(1, '#5d7496');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Sun disc
    const sun = ctx.createRadialGradient(w * 0.74, h * 0.24, 8, w * 0.74, h * 0.24, 130);
    sun.addColorStop(0, '#fff7e8');
    sun.addColorStop(0.45, '#f6d29d');
    sun.addColorStop(1, 'rgba(246, 210, 157, 0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(w * 0.74, h * 0.24, 130, 0, Math.PI * 2);
    ctx.fill();

    // Main sunlit concrete monolith
    const litFace = ctx.createLinearGradient(120, 120, 420, 620);
    litFace.addColorStop(0, '#eef2f6');
    litFace.addColorStop(0.6, '#b7c2d0');
    litFace.addColorStop(1, '#79879b');
    ctx.fillStyle = litFace;
    ctx.fillRect(140, 140, 270, 580);

    // Deep shadow side of monolith
    ctx.fillStyle = '#151b26';
    ctx.fillRect(410, 140, 130, 580);

    // Recessed brutalist window bays
    for (let row = 0; row < 8; row++) {
      const y = 182 + row * 58;
      ctx.fillStyle = '#121821';
      ctx.fillRect(175, y, 84, 30);
      ctx.fillRect(285, y, 84, 30);
      ctx.fillStyle = '#d4dce6';
      ctx.fillRect(175, y + 30, 84, 5);
      ctx.fillRect(285, y + 30, 84, 5);
    }

    // Sweeping concrete overpass bridge
    const bridge = ctx.createLinearGradient(0, 420, w, 340);
    bridge.addColorStop(0, '#d9e1eb');
    bridge.addColorStop(0.5, '#f4f7fb');
    bridge.addColorStop(1, '#93a2b7');
    ctx.fillStyle = bridge;
    ctx.beginPath();
    ctx.moveTo(0, 520);
    ctx.lineTo(w, 340);
    ctx.lineTo(w, 425);
    ctx.lineTo(0, 615);
    ctx.closePath();
    ctx.fill();

    // Shadow underside
    ctx.fillStyle = '#0c1018';
    ctx.beginPath();
    ctx.moveTo(0, 615);
    ctx.lineTo(w, 425);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    return createAssetFromCanvas(canvas, 'brutalist_arch_sample.png');
  }

  // Chromatic Prism Sphere — rich spectral gradients for palette & Floyd-Steinberg testing
  ctx.fillStyle = '#090b12';
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const blobs: [number, number, number, string][] = [
    [w * 0.34, h * 0.44, 270, '#ff3d71'],
    [w * 0.56, h * 0.35, 260, '#38bdf8'],
    [w * 0.64, h * 0.6, 250, '#f59e0b'],
    [w * 0.42, h * 0.64, 230, '#34d399'],
  ];
  for (const [cx, cy, r, col] of blobs) {
    const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Central glass-like chromatic sphere with clean rim
  const sphere = ctx.createRadialGradient(w * 0.44, h * 0.42, 16, w * 0.5, h * 0.5, 195);
  sphere.addColorStop(0, '#ffffff');
  sphere.addColorStop(0.28, '#9fd0ff');
  sphere.addColorStop(0.62, '#3b5bdb');
  sphere.addColorStop(0.88, '#1a1b3a');
  sphere.addColorStop(1, '#090b14');
  ctx.fillStyle = sphere;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.5, 195, 0, Math.PI * 2);
  ctx.fill();

  // Crisp calibration color bars at bottom edge
  const swatchColors = ['#ffffff', '#fde047', '#38bdf8', '#34d399', '#f472b6', '#ef4444', '#3b82f6', '#111827'];
  const barW = 54;
  const startX = (w - swatchColors.length * barW) / 2;
  swatchColors.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.fillRect(startX + idx * barW, h - 76, barW, 30);
  });

  return createAssetFromCanvas(canvas, 'chromatic_prism_sample.png');
}
