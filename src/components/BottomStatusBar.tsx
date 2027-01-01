import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { LoadedImageAsset } from '../core/imageCore';
import type { PixelStructureMode } from '../core/pixelStructureCore';
import { engineRegistry, type EngineId, type RenderGridOutput } from '../core/renderingCore';
import {
  formatDurationCompact,
  type LoadedVideoAsset,
  type StudioMediaMode,
  type VideoCapabilityReport,
} from '../core/videoCore';

export interface BottomStatusBarProps {
  mediaMode: StudioMediaMode;
  activeEngine: EngineId;
  structureMode: PixelStructureMode;
  asset: LoadedImageAsset | null;
  videoAsset: LoadedVideoAsset | null;
  renderOutput: RenderGridOutput | null;
  videoRenderOutput: RenderGridOutput | null;
  videoCapabilities: VideoCapabilityReport | null;
  statusText: string;
  zoom: number;
  isFitZoom: boolean;
  onZoomFit: () => void;
  onResetAll: () => void;
}

export const BottomStatusBar: React.FC<BottomStatusBarProps> = ({
  mediaMode,
  activeEngine,
  structureMode,
  asset,
  videoAsset,
  renderOutput,
  videoRenderOutput,
  videoCapabilities,
  statusText,
  zoom,
  isFitZoom,
  onZoomFit,
  onResetAll,
}) => {
  const engineMeta = engineRegistry.get(activeEngine);
  const isVideo = mediaMode === 'video';
  const activeOutput = isVideo ? videoRenderOutput : renderOutput;

  return (
    <footer className="glass-bar h-[36px] shrink-0 border-t px-3 sm:px-4 hidden lg:flex items-center justify-between gap-3 text-[11.5px] text-slate-400 select-none z-30">
      {/* Left: Active Engine, Grid Structure & Status */}
      <div className="flex items-center gap-2 min-w-0 truncate">
        <span className="text-slate-200 font-medium shrink-0">{engineMeta.name}</span>
        <span aria-hidden="true" className="text-white/20">
          ·
        </span>
        <span className="text-slate-400 shrink-0">
          {structureMode === 'adaptive' ? 'Adaptive Grid' : 'Regular Grid'}
        </span>
        <span aria-hidden="true" className="text-white/20">
          ·
        </span>
        <span data-testid="status-text" className="truncate text-slate-400">
          {statusText}
        </span>
      </div>

      {/* Center: Dimensions, Grid / Video Metadata, Zoom */}
      {!isVideo && asset && activeOutput && (
        <div className="flex items-center gap-2.5 font-mono-code text-[11px] text-slate-400 shrink-0 tabular-nums">
          <span>
            {asset.naturalWidth}×{asset.naturalHeight}px
          </span>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <span>
            {activeOutput.kind === 'adaptive'
              ? `${activeOutput.cellCount.toLocaleString()} cells`
              : activeOutput.kind === 'vector'
                ? `${activeOutput.primitiveCount.toLocaleString()} shapes`
                : `${activeOutput.cols}×${activeOutput.rows} grid`}
          </span>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <button
            type="button"
            onClick={onZoomFit}
            title="Reset zoom to Fit"
            className="text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {isFitZoom ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </button>
        </div>
      )}

      {isVideo && videoAsset && (
        <div className="flex items-center gap-2.5 font-mono-code text-[11px] text-slate-400 shrink-0 tabular-nums">
          <span>
            {videoAsset.width}×{videoAsset.height}px
          </span>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <span>
            {formatDurationCompact(videoAsset.durationSec)} · ~{videoAsset.fps}fps
          </span>
          {videoCapabilities && (
            <>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span>
                {videoCapabilities.preferredBackend === 'webcodecs'
                  ? 'WebCodecs'
                  : videoCapabilities.preferredBackend === 'mediarecorder'
                    ? 'MediaRecorder'
                    : 'Local'}
              </span>
            </>
          )}
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <button
            type="button"
            onClick={onZoomFit}
            title="Reset zoom to Fit"
            className="text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {isFitZoom ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </button>
        </div>
      )}

      {/* Right: Reset Workspace */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          data-testid="reset-studio-btn"
          onClick={onResetAll}
          className="h-6 px-2 rounded-md text-slate-300 hover:text-white hover:bg-white/[0.07] flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>
    </footer>
  );
};
