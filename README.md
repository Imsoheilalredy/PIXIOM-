# PIXIOM

**Pixel Image & Rendering Studio** — a modular, algorithm-first, non-AI web studio for pixel structures, classic bitmap rendering, dithering, halftone, display simulation, and frame-consistent video processing.

Every stage of decoding, quantization, segmentation, rendering, and export runs **100% locally in the browser** with no external AI models, cloud processing, or remote rendering APIs.

- **Live Studio:** [imsoheilalredy.github.io/PIXIOM-](https://imsoheilalredy.github.io/PIXIOM-/) *(served via GitHub Pages)*
- **Repository:** [github.com/Imsoheilalredy/PIXIOM-](https://github.com/Imsoheilalredy/PIXIOM-)
- **Sister Project:** [ASCIOM](https://imsoheilalredy.github.io/ASCIOM-/) ([source](https://github.com/Imsoheilalredy/ASCIOM-)) — architectural and visual design reference

---

## Key Highlights

- **18 Independent Rendering Engines** organized across 5 families, registered through a modular single-active-engine architecture (no fake presets, no placeholder controls, no multi-engine chaining in v1).
- **Two Structural Grids:** switch between a uniform **Regular Grid** and a genuine **Adaptive Quadtree Grid** driven by color variance and Sobel edge energy.
- **Full Color Core:** Median Cut palette extraction (2–32 colors), CIE76 Lab and weighted RGB perceptual quantization, local Custom Palette Editor, pre-render Channel Separation, and Palette Lock.
- **Genuine Vector SVG Export:** exports true `<rect>`, `<circle>`, `<line>`, and `<g>` geometry with horizontal RLE cell merging and color grouping—never raster-in-SVG `<image>` embeds.
- **Optional Image-Only Subject Separation:** Web Worker–accelerated classical computer vision with Automatic, Assisted FG/BG scribble, and touch-safe Manual Mask workflows, plus independent foreground and background styling.
- **Dedicated Video Pipeline:** full-clip or trimmed offline export (no 10-second cap), temporal consistency controls to suppress flicker, WebCodecs MP4/WebM muxing with automatic `MediaRecorder` fallback, and strict container-to-extension matching.
- **Mobile-First Dark Studio UI:** graphite glassmorphism workspace (`100dvh`, safe-area padding, pinch-zoom/pan, split comparison) built for both desktop and phone browsers, topped with a custom hand-drawn stencil SVG wordmark.

---

## Architecture (7 Modular Cores)

PIXIOM separates UI state from algorithmic pipelines across seven decoupled modules under `src/core/`:

| Core | Responsibility |
| :--- | :--- |
| **`imageCore`** | Local import (file picker, drag-and-drop, clipboard paste, 3 built-in studio test plates), decoding, untouched original buffer management, and mobile-safe working resolution guards. |
| **`segmentationCore`** | Optional, user-triggered, **image-only** classical subject separation running in a Web Worker. Never auto-runs on import and is never invoked in Video Mode. |
| **`pixelStructureCore`** | **Regular Grid** (uniform pixel geometry) and **Adaptive Grid** (Quadtree subdivision outputting variable-size cell arrays for both Canvas and SVG export). |
| **`colorCore`** | Full Color, Monochrome, built-in & custom palettes (persisted locally), Median Cut extraction, perceptual quantization (CIE76 Lab / weighted RGB), Channel Separation (`RGB`, `Luminance`, `R`, `G`, `B`), and Palette Lock. |
| **`renderingCore`** | Modular engine registry housing 18 distinct algorithms, typed engine-specific controls, and structured vector-ready geometric primitive emission. |
| **`videoCore`** | Separate frame pipeline with Web Worker processing, transferable buffers, temporal stabilization, Keyframe Palette Lock, preview scaling, and deterministic export. |
| **`exportCore`** | Lossless nearest-neighbor PNG export (with alpha transparency), optimized Vector SVG export with live primitive/size stats, and container-matched `.mp4` / `.webm` video export. |

---

## Rendering Engines (18 Engines · 5 Families)

Every engine works across both **Regular Grid** and **Adaptive Quadtree Grid** modes and respects active **Color Core** settings.

| Family | Engines |
| :--- | :--- |
| **Classic Bitmap** | `1-Bit Bitmap` · `2-Bit Bitmap` · `CGA Hardware` · `EGA Hardware` (Standard 16 / Optimal 16-of-64) |
| **Dithering** | `Floyd–Steinberg` · `Atkinson` · `Bayer Ordered` (2×2 / 4×4 / 8×8 / 16×16) · `Blue Noise` (64×64 seamless void-and-cluster mask) |
| **Pattern Rendering** | `Circular Halftone` · `Square Halftone` · `Crosshatch` · `Stipple` |
| **Display Simulation** | `LED Matrix` · `Scanline Bitmap` · `Phosphor Grid` (Aperture Grille / Shadow Mask / Slot Mask) · `Block Character` |
| **Experimental** | `Thermal Print` · `Low Resolution` |

---

## Image Workflows

### Adaptive Grid (Quadtree Subdivision)
Subdivides image regions dynamically based on local color variance and Sobel edge energy, preserving sharp contours while simplifying flat areas. Controls include Min/Max Cell Size, Variance Threshold, Edge Sensitivity, and an optional cell-border overlay.

### Optional Subject Separation *(Image Only)*
Subject Separation is strictly opt-in and runs locally inside a Web Worker using classical algorithms:

1. **Automatic Selection:** border background modeling combined with center-weighted saliency, connected components, hole filling, and sensitivity/confidence guidance.
2. **Assisted Selection:** paint foreground and background scribbles on the canvas to guide edge-snapping region refinement.
3. **Manual Mask:** mobile touch-safe brush painting and erasing (1-finger paint vs. 2-finger pinch-zoom/pan), adjustable size/hardness, edge refinement (feather, expand/contract), mask overlay, and undo/redo history.

Four background modes are supported: **`ORIGINAL`**, **`TRANSPARENT`**, **`SOLID`**, and **`FADE`**, with independent foreground/background color and rendering settings composited under the active engine.

### Vector SVG & PNG Export
- **PNG (Raster):** crisp nearest-neighbor scaling preserving exact pixel geometry and full alpha transparency when background mode is `TRANSPARENT`.
- **SVG (Vector):** emits genuine `<rect>`, `<circle>`, `<line>`, and `<g>` elements directly from primitive engines and cell grids. Supports horizontal **RLE cell merging** for contiguous same-color runs, color-grouped `<g>` blocks, optional background toggle, Compact/High coordinate precision, and live element-count / file-size estimation.

---

## Video Workflow

Switching to **Video Mode** isolates the pipeline completely—Subject Separation controls are hidden and disabled, and full frames are always processed.

- **Import & Preview:** supports local `MP4`, `WebM`, and `MOV` files (where browser-decodable), drag-and-drop, and a built-in Studio Motion Clip. Includes play/pause, frame stepping, timeline scrubber, optional **Trim In / Trim Out** handles, loop, `0.25×–2×` playback rate, preview scaling, `Result / Original / Split Compare` views, and current-frame PNG snapshots.
- **Temporal Consistency:**
  - Motion-aware luminance/chroma stabilization with scene-cut snapping.
  - Locked ordered-dither screen coordinates and deterministic stabilization for error-diffusion/stochastic engines.
  - Adaptive Grid Quadtree lock with variance hysteresis to prevent cell boundary flicker.
  - **Keyframe Palette Lock** for stable Median Cut and EGA 16-of-64 palettes across the entire clip.
- **Full-Duration Local Export:** exports the full clip duration or exact trim range (no 10-second cap) with configurable resolution, FPS, bitrate tier, and optional audio preservation. Prefers **WebCodecs** (`VideoDecoder` / `VideoEncoder` muxing) where supported, automatically falls back to **`MediaRecorder`** if rejected or unavailable, verifies non-empty Blobs, enforces exact `.mp4` / `.webm` extension matching, and provides progress reporting, cancellation, and inline replay before download.

---

## Tech Stack

- **UI & Build:** React, TypeScript, Vite (relative `./` base for subpath hosting), Tailwind CSS
- **Processing & Rendering:** HTML5 Canvas API, Web Workers, OffscreenCanvas / transferable buffers (with fallbacks), procedural SVG generation
- **Video & Storage:** WebCodecs API + `MediaRecorder` fallback, client-side muxing, browser persistence (`localStorage` / `IndexedDB`)
- **Deployment:** GitHub Actions → GitHub Pages (`.github/workflows/deploy.yml`)

---

## Project Structure

```text
PIXIOM-/
├── .github/
│   └── workflows/
│       └── deploy.yml          # GitHub Pages CI/CD build & deploy
├── public/
├── src/
│   ├── components/             # Studio UI panels, canvas overlays & modals
│   ├── core/
│   │   ├── imageCore/
│   │   ├── segmentationCore/
│   │   ├── pixelStructureCore/
│   │   ├── colorCore/
│   │   ├── renderingCore/
│   │   ├── videoCore/
│   │   └── exportCore/
│   ├── studio/                 # Workspace orchestration & state wiring
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Local Development

```bash
# Clone the repository
git clone [https://github.com/Imsoheilalredy/PIXIOM-.git](https://github.com/Imsoheilalredy/PIXIOM-.git)
cd PIXIOM-

# Install dependencies
# (--legacy-peer-deps resolves an optional esbuild peer range mismatch with Vite 8)
npm install --legacy-peer-deps

# Start development server
npm run dev

# Type-check and build for production
npx tsc --noEmit
npm run build
```

Production bundles emit to `dist/` with relative asset paths (`./`) and standalone ES module Web Worker chunks ready for static subpath hosting.

---

## Author

Designed and built by **Soheil** ([@Imsoheilalredy](https://github.com/Imsoheilalredy)) — graphic designer and creator of local-first, algorithm-driven web tools.

If you reference, fork, or build on PIXIOM, please keep attribution to the original repository and author.
