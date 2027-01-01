import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4ArrayBufferTarget } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmArrayBufferTarget } from 'webm-muxer';
import { detectBestMediaRecorderMime, detectVideoCapabilities } from './capabilities';

function drawStudioTestFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tSec: number,
  durationSec: number
): void {
  const phase = (tSec / Math.max(0.1, durationSec)) * Math.PI * 2;

  // Deep studio graphite radial backdrop
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    width * 0.05,
    width * 0.5,
    height * 0.5,
    width * 0.72
  );
  bgGrad.addColorStop(0, '#1e283b');
  bgGrad.addColorStop(0.55, '#101521');
  bgGrad.addColorStop(1, '#07090f');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural grid lines (ideal for verifying temporal stability!)
  ctx.strokeStyle = 'rgba(130, 165, 220, 0.14)';
  ctx.lineWidth = 1;
  const step = 32;
  ctx.beginPath();
  for (let x = step; x < width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = step; y < height; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // Orbiting chromatic prism spheres (vivid color + tonal gradient study)
  const cx = width * 0.5;
  const cy = height * 0.48;
  const orbitR = Math.min(width, height) * 0.25;

  const orbs = [
    { angle: phase, radius: 52, colors: ['#ffe6a7', '#f59e0b', '#7c2d12'] },
    { angle: phase + (Math.PI * 2) / 3, radius: 44, colors: ['#bae6fd', '#38bdf8', '#0c4a6e'] },
    { angle: phase + (Math.PI * 4) / 3, radius: 48, colors: ['#fecdd3', '#f43f5e', '#4c0519'] },
  ];

  // Draw central tonal monolith ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(phase * 0.5);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(-72, -72, 144, 144);
  ctx.restore();

  for (const orb of orbs) {
    const ox = cx + Math.cos(orb.angle) * orbitR;
    const oy = cy + Math.sin(orb.angle) * orbitR * 0.72;
    const g = ctx.createRadialGradient(
      ox - orb.radius * 0.32,
      oy - orb.radius * 0.32,
      orb.radius * 0.1,
      ox,
      oy,
      orb.radius
    );
    g.addColorStop(0, orb.colors[0]);
    g.addColorStop(0.55, orb.colors[1]);
    g.addColorStop(1, orb.colors[2]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ox, oy, orb.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sweeping high-contrast tonal bar at bottom for frame pacing verification
  const barX = width * 0.1 + ((tSec / Math.max(0.1, durationSec)) * width * 0.8);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(width * 0.1, height - 34, width * 0.8, 6);
  ctx.fillStyle = '#6ea8fe';
  ctx.fillRect(width * 0.1, height - 34, Math.max(4, barX - width * 0.1), 6);
}

/**
 * Generates a real, decodable local studio motion test video File in-browser
 * using WebCodecs + muxer (fast ~200ms offline render) or MediaRecorder fallback.
 */
export async function generateStudioSampleVideoFile(
  durationSec = 4,
  fps = 24,
  width = 480,
  height = 270
): Promise<File> {
  const caps = await detectVideoCapabilities();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable for studio clip generation.');
  }

  try {
    // Fast deterministic WebCodecs path
    if (caps.supportsWebCodecs && caps.webCodecsVideoCodec && caps.webCodecsContainer && caps.webCodecsMuxerCodec) {
      const isMp4 = caps.webCodecsContainer === 'mp4';
      const mp4Target = isMp4 ? new Mp4ArrayBufferTarget() : null;
      const webmTarget = !isMp4 ? new WebmArrayBufferTarget() : null;

      const mp4Muxer = isMp4
        ? new Mp4Muxer({
            target: mp4Target!,
            video: { codec: 'avc', width, height },
            fastStart: 'in-memory',
          })
        : null;

      const webmMuxer = !isMp4
        ? new WebmMuxer({
            target: webmTarget!,
            video: {
              codec: caps.webCodecsMuxerCodec === 'vp9' ? 'V_VP9' : 'V_VP8',
              width,
              height,
              frameRate: fps,
            },
          })
        : null;

      let encoderError: Error | null = null;
      const encoder = new VideoEncoder({
        output: (chunk, meta) => {
          if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
          else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
        },
        error: (err) => {
          encoderError = err instanceof Error ? err : new Error(String(err));
        },
      });

      try {
        encoder.configure({
          codec: caps.webCodecsVideoCodec,
          width,
          height,
          bitrate: 2_400_000,
          framerate: fps,
        });

        const totalFrames = Math.max(1, Math.round(durationSec * fps));
        const frameDurUs = Math.round(1_000_000 / fps);

        for (let i = 0; i < totalFrames; i++) {
          if (encoderError) throw encoderError;
          drawStudioTestFrame(ctx, width, height, i / fps, durationSec);
          const frame = new VideoFrame(canvas, {
            timestamp: i * frameDurUs,
            duration: frameDurUs,
          });
          try {
            encoder.encode(frame, { keyFrame: i % fps === 0 });
          } finally {
            frame.close();
          }
          if (encoder.encodeQueueSize > 8) {
            await encoder.flush();
          }
        }

        await encoder.flush();
        if (encoderError) throw encoderError;
      } finally {
        try {
          if (encoder.state !== 'closed') encoder.close();
        } catch {
          // ignore close error
        }
      }

      if (mp4Muxer && mp4Target) {
        mp4Muxer.finalize();
        const blob = new Blob([mp4Target.buffer], { type: 'video/mp4' });
        if (blob.size > 0) {
          return new File([blob], 'pixiom_motion_study.mp4', { type: 'video/mp4' });
        }
      }
      if (webmMuxer && webmTarget) {
        webmMuxer.finalize();
        const blob = new Blob([webmTarget.buffer], { type: 'video/webm' });
        if (blob.size > 0) {
          return new File([blob], 'pixiom_motion_study.webm', { type: 'video/webm' });
        }
      }
    }

    // MediaRecorder fallback if WebCodecs unavailable
    const mr = detectBestMediaRecorderMime('auto');
    if (!mr || typeof canvas.captureStream !== 'function') {
      throw new Error('This browser cannot synthesize a sample video. Please import a local MP4 or WebM file.');
    }

    const stream = canvas.captureStream(fps);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: mr.mimeType,
      videoBitsPerSecond: 2_200_000,
    });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const stopped = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('Sample clip recorder encountered an error.'));
    });

    recorder.start();
    const shortDur = Math.min(2.5, durationSec);
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const tick = () => {
        const elapsed = (performance.now() - start) / 1000;
        drawStudioTestFrame(ctx, width, height, Math.min(elapsed, shortDur), shortDur);
        if (elapsed >= shortDur) {
          resolve();
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    });

    recorder.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());

    const ext = mr.container === 'mp4' ? 'mp4' : 'webm';
    const mime = mr.container === 'mp4' ? 'video/mp4' : 'video/webm';
    const blob = new Blob(chunks, { type: mime });
    if (blob.size <= 0) {
      throw new Error('Sample video synthesis produced an empty file.');
    }
    return new File([blob], `pixiom_motion_study.${ext}`, { type: mime });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
