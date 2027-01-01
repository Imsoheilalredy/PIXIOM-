import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4ArrayBufferTarget } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmArrayBufferTarget } from 'webm-muxer';
import type { ColorCoreConfig } from '../colorCore/types';
import type { ImageBuffer } from '../imageCore/types';
import type { PixelStructureConfig } from '../pixelStructureCore/types';
import {
  paintRenderedGridToCanvas,
  type EngineConfigMap,
  type EngineId,
} from '../renderingCore';
import {
  buildVideoExportFilename,
  computeVideoBitrateBps,
  computeVideoExportDimensions,
  computeVideoTrimSchedule,
  detectBestMediaRecorderMime,
  detectVideoCapabilities,
  resolveMimeForContainer,
} from './capabilities';
import type {
  LoadedVideoAsset,
  TemporalConsistencyConfig,
  VideoCapabilityReport,
  VideoContainerFormat,
  VideoExportOptions,
  VideoExportProgress,
  VideoExportResult,
  VideoLockedPalettes,
  VideoPlaybackConfig,
} from './types';
import { VideoFrameWorkerClient } from './videoFrameWorkerClient';

export interface VideoExportParams {
  asset: LoadedVideoAsset;
  playback: VideoPlaybackConfig;
  options: VideoExportOptions;
  structureConfig: PixelStructureConfig;
  colorConfig: ColorCoreConfig;
  engineId: EngineId;
  engines: EngineConfigMap;
  temporal: TemporalConsistencyConfig;
  lockedPalettes: VideoLockedPalettes | null;
  capabilities?: VideoCapabilityReport;
  signal?: AbortSignal;
  onProgress?: (progress: VideoExportProgress) => void;
}

function createAbortError(): Error {
  const err = new Error('Video export cancelled by user.');
  err.name = 'AbortError';
  return err;
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

function seekVideoDeterministic(
  video: HTMLVideoElement,
  targetSec: number,
  timeoutMs = 5000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const maxT = Number.isFinite(video.duration) && video.duration > 0 ? Math.max(0, video.duration - 0.005) : targetSec;
    const clamped = Math.max(0, Math.min(maxT, targetSec));

    if (Math.abs(video.currentTime - clamped) < 0.002 && video.readyState >= 2) {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onErr);
      resolve();
    };
    const onSeeked = () => finish();
    const onErr = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onErr);
      reject(new Error('Video decoder error while seeking frame during export.'));
    };

    const timer = window.setTimeout(finish, timeoutMs);
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onErr, { once: true });

    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

function loadOffscreenVideoElement(objectUrl: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
    video.src = objectUrl;

    const cleanup = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onError);
    };
    const onReady = () => {
      cleanup();
      resolve(video);
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to open video source for export.'));
    };

    if (video.readyState >= 2) {
      resolve(video);
      return;
    }
    video.addEventListener('loadeddata', onReady, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.load();
  });
}

interface DecodedAudioSlice {
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  readonly channelData: Float32Array[];
  readonly frameCount: number;
}

async function decodeSlicedAudio(
  file: File | Blob,
  startSec: number,
  durationSec: number
): Promise<DecodedAudioSlice | null> {
  if (typeof AudioContext === 'undefined') return null;
  let audioCtx: AudioContext | null = null;
  try {
    const arrayBuf = await file.arrayBuffer();
    audioCtx = new AudioContext();
    const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
    const sampleRate = decoded.sampleRate;
    const numberOfChannels = Math.min(2, decoded.numberOfChannels);
    const startSample = Math.max(0, Math.floor(startSec * sampleRate));
    const endSample = Math.min(decoded.length, Math.ceil((startSec + durationSec) * sampleRate));
    const frameCount = Math.max(0, endSample - startSample);
    if (frameCount < 128) return null;

    const channelData: Float32Array[] = [];
    for (let ch = 0; ch < numberOfChannels; ch++) {
      channelData.push(decoded.getChannelData(ch).slice(startSample, endSample));
    }

    return { sampleRate, numberOfChannels, channelData, frameCount };
  } catch {
    // Source clip may have no audio track or unsupported audio codec
    return null;
  } finally {
    if (audioCtx) {
      await audioCtx.close().catch(() => {});
    }
  }
}

async function probeWebCodecsEncoderConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
  preference: 'auto' | VideoContainerFormat
): Promise<{ codec: string; container: VideoContainerFormat; muxerCodec: 'avc' | 'vp9' | 'vp8' } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  const mp4Candidates: { codec: string; container: VideoContainerFormat; muxerCodec: 'avc' }[] = [
    { codec: 'avc1.640028', container: 'mp4', muxerCodec: 'avc' },
    { codec: 'avc1.4D0028', container: 'mp4', muxerCodec: 'avc' },
    { codec: 'avc1.42001F', container: 'mp4', muxerCodec: 'avc' },
  ];
  const webmCandidates: { codec: string; container: VideoContainerFormat; muxerCodec: 'vp9' | 'vp8' }[] = [
    { codec: 'vp09.00.10.08', container: 'webm', muxerCodec: 'vp9' },
    { codec: 'vp8', container: 'webm', muxerCodec: 'vp8' },
  ];

  const ordered =
    preference === 'webm'
      ? [...webmCandidates, ...mp4Candidates]
      : [...mp4Candidates, ...webmCandidates];

  for (const candidate of ordered) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: candidate.codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (support.supported) {
        return candidate;
      }
    } catch {
      // try next codec
    }
  }
  return null;
}

/**
 * Deterministic Offline WebCodecs + Client-Side MP4/WebM Muxer Export Path.
 * Renders every single frame cleanly at exact timestamps with immediate VideoFrame.close().
 */
async function exportViaWebCodecs(
  params: VideoExportParams,
  encoderChoice: { codec: string; container: VideoContainerFormat; muxerCodec: 'avc' | 'vp9' | 'vp8' },
  width: number,
  height: number,
  bitrate: number
): Promise<VideoExportResult> {
  const {
    asset,
    playback,
    options,
    structureConfig,
    colorConfig,
    engineId,
    engines,
    temporal,
    lockedPalettes,
    signal,
    onProgress,
  } = params;

  const schedule = computeVideoTrimSchedule(
    asset.durationSec,
    playback.trimInSec,
    playback.trimOutSec,
    options.useTrimRange,
    asset.fps,
    options.fpsMode
  );

  const tStart = performance.now();
  onProgress?.({
    phase: 'preparing',
    percent: 0,
    currentFrame: 0,
    totalFrames: schedule.frameCount,
    elapsedMs: 0,
    etaMs: null,
    detail: `Initializing ${encoderChoice.container.toUpperCase()} WebCodecs encoder…`,
  });

  // Optionally decode & verify audio encoder compatibility
  let audioSlice: DecodedAudioSlice | null = null;
  let audioCodecStr: string | null = null;
  if (
    options.keepAudio &&
    asset.hasAudio &&
    typeof AudioEncoder !== 'undefined' &&
    typeof AudioData !== 'undefined'
  ) {
    const decoded = await decodeSlicedAudio(asset.file, schedule.startSec, schedule.durationSec);
    if (decoded) {
      const candidateAudioCodec = encoderChoice.container === 'mp4' ? 'mp4a.40.2' : 'opus';
      try {
        const aSup = await AudioEncoder.isConfigSupported({
          codec: candidateAudioCodec,
          sampleRate: decoded.sampleRate,
          numberOfChannels: decoded.numberOfChannels,
          bitrate: 128_000,
        });
        if (aSup.supported) {
          audioSlice = decoded;
          audioCodecStr = candidateAudioCodec;
        }
      } catch {
        audioSlice = null;
      }
    }
  }

  checkAborted(signal);

  const isMp4 = encoderChoice.container === 'mp4';
  const mp4Target = isMp4 ? new Mp4ArrayBufferTarget() : null;
  const webmTarget = !isMp4 ? new WebmArrayBufferTarget() : null;

  const mp4Muxer = isMp4
    ? new Mp4Muxer({
        target: mp4Target!,
        video: { codec: 'avc', width, height },
        audio: audioSlice
          ? {
              codec: 'aac',
              numberOfChannels: audioSlice.numberOfChannels,
              sampleRate: audioSlice.sampleRate,
            }
          : undefined,
        fastStart: 'in-memory',
      })
    : null;

  const webmMuxer = !isMp4
    ? new WebmMuxer({
        target: webmTarget!,
        video: {
          codec: encoderChoice.muxerCodec === 'vp9' ? 'V_VP9' : 'V_VP8',
          width,
          height,
          frameRate: schedule.fps,
        },
        audio: audioSlice
          ? {
              codec: 'A_OPUS',
              numberOfChannels: audioSlice.numberOfChannels,
              sampleRate: audioSlice.sampleRate,
            }
          : undefined,
      })
    : null;

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
      else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: encoderChoice.codec,
    width,
    height,
    bitrate,
    framerate: schedule.fps,
  });

  const videoEl = await loadOffscreenVideoElement(asset.objectUrl);
  const workerClient = new VideoFrameWorkerClient();

  const extractCanvas = document.createElement('canvas');
  extractCanvas.width = width;
  extractCanvas.height = height;
  const extractCtx = extractCanvas.getContext('2d', { willReadFrequently: true });

  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = width;
  renderCanvas.height = height;
  const scratchCanvas = document.createElement('canvas');

  if (!extractCtx) {
    workerClient.dispose();
    videoEncoder.close();
    videoEl.pause();
    videoEl.removeAttribute('src');
    throw new Error('2D canvas context unavailable for video frame extraction.');
  }

  const frameDurUs = Math.round(1_000_000 / schedule.fps);
  const keyFrameInterval = Math.max(12, Math.round(schedule.fps * 2));

  try {
    for (let i = 0; i < schedule.frameCount; i++) {
      checkAborted(signal);
      if (encoderError) throw encoderError;

      const tSec = schedule.startSec + i * schedule.frameDurationSec;
      await seekVideoDeterministic(videoEl, tSec);
      checkAborted(signal);

      extractCtx.drawImage(videoEl, 0, 0, width, height);
      const rawImg = extractCtx.getImageData(0, 0, width, height);
      const frameBuf: ImageBuffer = {
        width,
        height,
        data: rawImg.data,
      };

      const rendered = await workerClient.processFrame(
        frameBuf,
        structureConfig,
        colorConfig,
        engineId,
        engines,
        temporal,
        lockedPalettes,
        i === 0
      );

      checkAborted(signal);

      paintRenderedGridToCanvas(rendered, renderCanvas, width, height, scratchCanvas);

      const videoFrame = new VideoFrame(renderCanvas, {
        timestamp: i * frameDurUs,
        duration: frameDurUs,
      });
      try {
        videoEncoder.encode(videoFrame, { keyFrame: i % keyFrameInterval === 0 });
      } finally {
        // Strictly release GPU/RAM handle immediately to prevent mobile OOM on long clips
        videoFrame.close();
      }

      if (videoEncoder.encodeQueueSize > 8) {
        await videoEncoder.flush();
      }

      const elapsedMs = performance.now() - tStart;
      const doneCount = i + 1;
      const pct = Math.min(94, Math.round((doneCount / schedule.frameCount) * 94));
      const etaMs =
        doneCount >= 2 ? Math.max(0, (elapsedMs / doneCount) * (schedule.frameCount - doneCount)) : null;

      onProgress?.({
        phase: 'rendering',
        percent: pct,
        currentFrame: doneCount,
        totalFrames: schedule.frameCount,
        elapsedMs,
        etaMs,
        detail: `Rendering frame ${doneCount.toLocaleString()} / ${schedule.frameCount.toLocaleString()}`,
      });

      // Keep UI responsive for progress bar repaint and instant Cancel clicks
      if (i % 4 === 0) {
        await new Promise<void>((r) => window.setTimeout(r, 0));
      }
    }

    // Encode optional audio track cleanly into muxer
    let audioIncluded = false;
    if (audioSlice && audioCodecStr) {
      onProgress?.({
        phase: 'muxing',
        percent: 95,
        currentFrame: schedule.frameCount,
        totalFrames: schedule.frameCount,
        elapsedMs: performance.now() - tStart,
        etaMs: 500,
        detail: 'Encoding & muxing audio track…',
      });

      let audioErr: Error | null = null;
      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => {
          if (mp4Muxer) mp4Muxer.addAudioChunk(chunk, meta);
          else if (webmMuxer) webmMuxer.addAudioChunk(chunk, meta);
        },
        error: (err) => {
          audioErr = err instanceof Error ? err : new Error(String(err));
        },
      });

      audioEncoder.configure({
        codec: audioCodecStr,
        sampleRate: audioSlice.sampleRate,
        numberOfChannels: audioSlice.numberOfChannels,
        bitrate: 128_000,
      });

      const chunkSamples = 1024;
      const chCount = audioSlice.numberOfChannels;
      for (let offset = 0; offset < audioSlice.frameCount; offset += chunkSamples) {
        checkAborted(signal);
        if (audioErr) break;
        const len = Math.min(chunkSamples, audioSlice.frameCount - offset);
        const planar = new Float32Array(len * chCount);
        for (let ch = 0; ch < chCount; ch++) {
          planar.set(audioSlice.channelData[ch].subarray(offset, offset + len), ch * len);
        }
        const timestampUs = Math.round((offset / audioSlice.sampleRate) * 1_000_000);
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: audioSlice.sampleRate,
          numberOfFrames: len,
          numberOfChannels: chCount,
          timestamp: timestampUs,
          data: planar,
        });
        try {
          audioEncoder.encode(audioData);
        } finally {
          audioData.close();
        }
      }
      await audioEncoder.flush();
      audioEncoder.close();
      if (!audioErr) audioIncluded = true;
    }

    onProgress?.({
      phase: 'finalizing',
      percent: 98,
      currentFrame: schedule.frameCount,
      totalFrames: schedule.frameCount,
      elapsedMs: performance.now() - tStart,
      etaMs: 0,
      detail: `Finalizing ${encoderChoice.container.toUpperCase()} container…`,
    });

    await videoEncoder.flush();
    videoEncoder.close();
    if (encoderError) throw encoderError;

    let blob: Blob;
    if (mp4Muxer && mp4Target) {
      mp4Muxer.finalize();
      blob = new Blob([mp4Target.buffer], { type: 'video/mp4' });
    } else if (webmMuxer && webmTarget) {
      webmMuxer.finalize();
      blob = new Blob([webmTarget.buffer], { type: 'video/webm' });
    } else {
      throw new Error('Muxer output missing.');
    }

    if (blob.size <= 0) {
      throw new Error('Video encoder produced an empty file.');
    }

    const mimeType = resolveMimeForContainer(encoderChoice.container);
    const filename = buildVideoExportFilename(engineId, encoderChoice.container);
    const objectUrl = URL.createObjectURL(blob);

    onProgress?.({
      phase: 'finalizing',
      percent: 100,
      currentFrame: schedule.frameCount,
      totalFrames: schedule.frameCount,
      elapsedMs: performance.now() - tStart,
      etaMs: 0,
      detail: 'Export ready',
    });

    return {
      blob,
      objectUrl,
      filename,
      container: encoderChoice.container,
      mimeType,
      backend: 'webcodecs',
      width,
      height,
      fps: schedule.fps,
      durationSec: schedule.durationSec,
      frameCount: schedule.frameCount,
      fileSizeBytes: blob.size,
      audioIncluded,
    };
  } catch (err) {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore close error
    }
    throw err;
  } finally {
    extractCanvas.width = 0;
    extractCanvas.height = 0;
    renderCanvas.width = 0;
    renderCanvas.height = 0;
    scratchCanvas.width = 0;
    scratchCanvas.height = 0;
    workerClient.dispose();
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
  }
}

/**
 * Fallback Export Path using Canvas captureStream + MediaRecorder.
 * Strictly honors exact container/MIME-to-extension matching and full clip / trim duration (no 10s cap).
 */
async function exportViaMediaRecorder(
  params: VideoExportParams,
  width: number,
  height: number,
  bitrate: number
): Promise<VideoExportResult> {
  const {
    asset,
    playback,
    options,
    structureConfig,
    colorConfig,
    engineId,
    engines,
    temporal,
    lockedPalettes,
    signal,
    onProgress,
  } = params;

  const mrChoice = detectBestMediaRecorderMime(options.containerPreference);
  if (!mrChoice) {
    throw new Error('Neither WebCodecs nor MediaRecorder video encoding is supported in this browser.');
  }

  const schedule = computeVideoTrimSchedule(
    asset.durationSec,
    playback.trimInSec,
    playback.trimOutSec,
    options.useTrimRange,
    asset.fps,
    options.fpsMode
  );

  const tStart = performance.now();
  const videoEl = await loadOffscreenVideoElement(asset.objectUrl);
  const workerClient = new VideoFrameWorkerClient();

  const extractCanvas = document.createElement('canvas');
  extractCanvas.width = width;
  extractCanvas.height = height;
  const extractCtx = extractCanvas.getContext('2d', { willReadFrequently: true });

  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = width;
  renderCanvas.height = height;
  const scratchCanvas = document.createElement('canvas');

  if (!extractCtx || typeof renderCanvas.captureStream !== 'function') {
    workerClient.dispose();
    videoEl.pause();
    videoEl.removeAttribute('src');
    throw new Error('Canvas stream capture is unavailable in this browser.');
  }

  const canvasStream = renderCanvas.captureStream(0);
  const videoTrack = canvasStream.getVideoTracks()[0] as MediaStreamTrack & {
    requestFrame?: () => void;
  };
  const tracks: MediaStreamTrack[] = [videoTrack];

  const combinedStream = new MediaStream(tracks);
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType: mrChoice.mimeType,
    videoBitsPerSecond: bitrate,
  });

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('MediaRecorder encountered an encoding error.'));
  });

  recorder.start(250);

  try {
    const frameIntervalMs = 1000 / schedule.fps;

    for (let i = 0; i < schedule.frameCount; i++) {
      checkAborted(signal);

      const frameStart = performance.now();
      const tSec = schedule.startSec + i * schedule.frameDurationSec;
      await seekVideoDeterministic(videoEl, tSec);
      checkAborted(signal);

      extractCtx.drawImage(videoEl, 0, 0, width, height);
      const rawImg = extractCtx.getImageData(0, 0, width, height);
      const rendered = await workerClient.processFrame(
        { width, height, data: rawImg.data },
        structureConfig,
        colorConfig,
        engineId,
        engines,
        temporal,
        lockedPalettes,
        i === 0
      );

      paintRenderedGridToCanvas(rendered, renderCanvas, width, height, scratchCanvas);
      videoTrack.requestFrame?.();

      const elapsedMs = performance.now() - tStart;
      const doneCount = i + 1;
      const pct = Math.min(96, Math.round((doneCount / schedule.frameCount) * 96));
      const etaMs =
        doneCount >= 2 ? Math.max(0, (elapsedMs / doneCount) * (schedule.frameCount - doneCount)) : null;

      onProgress?.({
        phase: 'rendering',
        percent: pct,
        currentFrame: doneCount,
        totalFrames: schedule.frameCount,
        elapsedMs,
        etaMs,
        detail: `Encoding frame ${doneCount.toLocaleString()} / ${schedule.frameCount.toLocaleString()} (MediaRecorder)`,
      });

      // Pace frame duration so MediaRecorder timestamps match target FPS accurately
      const spent = performance.now() - frameStart;
      const waitMs = Math.max(4, frameIntervalMs - spent);
      await new Promise<void>((r) => window.setTimeout(r, waitMs));
    }

    recorder.stop();
    await stopped;

    const mimeType = resolveMimeForContainer(mrChoice.container);
    const blob = new Blob(chunks, { type: mimeType });
    if (blob.size <= 0) {
      throw new Error('MediaRecorder produced an empty video file.');
    }

    const filename = buildVideoExportFilename(engineId, mrChoice.container);
    const objectUrl = URL.createObjectURL(blob);

    onProgress?.({
      phase: 'finalizing',
      percent: 100,
      currentFrame: schedule.frameCount,
      totalFrames: schedule.frameCount,
      elapsedMs: performance.now() - tStart,
      etaMs: 0,
      detail: 'Export ready',
    });

    return {
      blob,
      objectUrl,
      filename,
      container: mrChoice.container,
      mimeType,
      backend: 'mediarecorder',
      width,
      height,
      fps: schedule.fps,
      durationSec: schedule.durationSec,
      frameCount: schedule.frameCount,
      fileSizeBytes: blob.size,
      audioIncluded: false,
    };
  } catch (err) {
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {
      // ignore
    }
    throw err;
  } finally {
    combinedStream.getTracks().forEach((t) => t.stop());
    extractCanvas.width = 0;
    extractCanvas.height = 0;
    renderCanvas.width = 0;
    renderCanvas.height = 0;
    scratchCanvas.width = 0;
    scratchCanvas.height = 0;
    workerClient.dispose();
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
  }
}

/**
 * Main Video Export entry point:
 * Automatically selects deterministic WebCodecs + MP4/WebM muxer when supported,
 * and falls back cleanly to MediaRecorder with strict container-to-extension fidelity.
 */
export async function exportProcessedVideo(params: VideoExportParams): Promise<VideoExportResult> {
  const { asset, options, playback } = params;
  const caps = params.capabilities ?? (await detectVideoCapabilities());

  const { width, height } = computeVideoExportDimensions(
    asset.width,
    asset.height,
    options.resolution
  );
  const schedule = computeVideoTrimSchedule(
    asset.durationSec,
    playback.trimInSec,
    playback.trimOutSec,
    options.useTrimRange,
    asset.fps,
    options.fpsMode
  );
  const bitrate = computeVideoBitrateBps(width, height, schedule.fps, options.quality);

  if (caps.supportsWebCodecs) {
    const encoderChoice = await probeWebCodecsEncoderConfig(
      width,
      height,
      schedule.fps,
      bitrate,
      options.containerPreference
    );
    if (encoderChoice) {
      try {
        return await exportViaWebCodecs(params, encoderChoice, width, height, bitrate);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw err;
        }
        if (caps.supportsMediaRecorder) {
          params.onProgress?.({
            phase: 'preparing',
            percent: 0,
            currentFrame: 0,
            totalFrames: schedule.frameCount,
            elapsedMs: 0,
            etaMs: null,
            detail: 'Switching to MediaRecorder compatibility encoder…',
          });
          return exportViaMediaRecorder(params, width, height, bitrate);
        }
        throw err;
      }
    }
  }

  return exportViaMediaRecorder(params, width, height, bitrate);
}
