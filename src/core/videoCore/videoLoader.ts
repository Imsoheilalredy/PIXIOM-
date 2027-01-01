import type { LoadedVideoAsset } from './types';

interface ExtendedVideoElement extends HTMLVideoElement {
  mozHasAudio?: boolean;
  webkitAudioDecodedByteCount?: number;
  audioTracks?: { length: number };
}

function detectVideoHasAudio(video: ExtendedVideoElement): boolean {
  if (typeof video.mozHasAudio === 'boolean') return video.mozHasAudio;
  if (video.audioTracks && typeof video.audioTracks.length === 'number') {
    return video.audioTracks.length > 0;
  }
  if (typeof video.webkitAudioDecodedByteCount === 'number' && video.webkitAudioDecodedByteCount > 0) {
    return true;
  }
  // Many Chromium builds report 0 decoded audio bytes until playback starts; assume audio may exist
  return true;
}

/**
 * Loads a local video File/Blob into a detached `<video>` decoder to extract authentic
 * clip metadata (dimensions, duration, approximate FPS, file size, audio availability).
 */
export async function loadVideoFileAsset(
  file: File | Blob,
  fallbackName = 'video-clip.mp4'
): Promise<LoadedVideoAsset> {
  const objectUrl = URL.createObjectURL(file);
  const name = file instanceof File && file.name ? file.name : fallbackName;
  const mimeType = file.type || (name.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4');

  const video = document.createElement('video') as ExtendedVideoElement;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      let done = false;
      const cleanup = () => {
        window.clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('loadeddata', onMeta);
        video.removeEventListener('error', onErr);
      };
      const onMeta = () => {
        if (done) return;
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          done = true;
          cleanup();
          resolve();
        }
      };
      const onErr = () => {
        if (done) return;
        done = true;
        cleanup();
        reject(
          new Error(
            `Unable to decode "${name}". Ensure the codec (H.264/MP4, VP8/VP9/WebM, or MOV) is supported by this browser.`
          )
        );
      };
      const timer = window.setTimeout(() => {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error(`Timed out reading metadata for "${name}".`));
      }, 12_000);

      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('loadeddata', onMeta);
      video.addEventListener('error', onErr);
      video.load();
    });

    // Some WebM recordings report duration === Infinity until seeking near the end
    let durationSec = video.duration;
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          video.removeEventListener('timeupdate', finish);
          video.removeEventListener('seeked', finish);
          resolve();
        };
        video.addEventListener('timeupdate', finish, { once: true });
        video.addEventListener('seeked', finish, { once: true });
        window.setTimeout(finish, 1500);
        try {
          video.currentTime = 1e6;
        } catch {
          finish();
        }
      });
      durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
      try {
        video.currentTime = 0;
      } catch {
        // ignore reset error
      }
    }

    const width = Math.max(16, video.videoWidth);
    const height = Math.max(16, video.videoHeight);
    const hasAudio = detectVideoHasAudio(video);

    // Default clean 30fps estimate (WebM/MP4 HTMLVideoElement does not expose container FPS natively)
    const fps = 30;

    return {
      id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      width,
      height,
      durationSec: Math.max(0.1, durationSec),
      fps,
      objectUrl,
      file,
      fileSizeBytes: file.size,
      mimeType,
      hasAudio,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}

export function revokeVideoAssetUrl(asset: LoadedVideoAsset | null): void {
  if (asset?.objectUrl) {
    try {
      URL.revokeObjectURL(asset.objectUrl);
    } catch {
      // ignore already revoked URL
    }
  }
}
