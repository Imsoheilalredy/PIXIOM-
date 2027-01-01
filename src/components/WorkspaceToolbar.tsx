import React from 'react';
import { Download, Film, Image as ImageIcon, ImagePlus, Redo2, Undo2, Video } from 'lucide-react';
import type { LoadedImageAsset } from '../core/imageCore';
import { formatDurationCompact, type LoadedVideoAsset, type StudioMediaMode } from '../core/videoCore';
import { PixiomLogo } from './PixiomLogo';

export interface WorkspaceToolbarProps {
  mediaMode: StudioMediaMode;
  asset: LoadedImageAsset | null;
  videoAsset: LoadedVideoAsset | null;
  canUndo: boolean;
  canRedo: boolean;
  onSetMediaMode: (mode: StudioMediaMode) => void;
  onImportImage: () => void;
  onImportVideo: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenExport: () => void;
}

export const WorkspaceToolbar: React.FC<WorkspaceToolbarProps> = ({
  mediaMode,
  asset,
  videoAsset,
  canUndo,
  canRedo,
  onSetMediaMode,
  onImportImage,
  onImportVideo,
  onUndo,
  onRedo,
  onOpenExport,
}) => {
  const isVideo = mediaMode === 'video';
  const hasActiveMedia = isVideo ? Boolean(videoAsset) : Boolean(asset);

  return (
    <header className="glass-bar h-[52px] shrink-0 border-b px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-3 relative z-40 select-none">
      {/* Zone 1: Brand Wordmark + Image / Video Mode Switcher + Active File Reference */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="flex items-center shrink-0">
          <PixiomLogo className="h-[20px] sm:h-[24px]" />
        </div>

        {/* Clean Top-Level Image vs Video Mode Switcher */}
        <div
          role="tablist"
          aria-label="Studio Media Mode"
          className="p-0.5 rounded-xl bg-white/[0.045] border border-white/[0.09] flex items-center gap-0.5 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isVideo}
            data-testid="media-mode-image"
            onClick={() => onSetMediaMode('image')}
            className={`h-7 px-2 sm:px-2.5 rounded-lg text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              !isVideo
                ? 'bg-[#6EA8FE]/22 text-white border border-[#6EA8FE]/45'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Image</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isVideo}
            data-testid="media-mode-video"
            onClick={() => onSetMediaMode('video')}
            className={`h-7 px-2 sm:px-2.5 rounded-lg text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              isVideo
                ? 'bg-[#6EA8FE]/22 text-white border border-[#6EA8FE]/45'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Video</span>
          </button>
        </div>

        {!isVideo && asset && (
          <div className="hidden md:flex items-center gap-2 pl-2.5 border-l border-white/[0.08] text-[12px] text-slate-400 min-w-0">
            <span className="text-slate-200 font-medium truncate max-w-[180px]" title={asset.name}>
              {asset.name}
            </span>
            <span aria-hidden="true" className="text-white/20">
              ·
            </span>
            <span className="font-mono-code text-slate-400 shrink-0 tabular-nums">
              {asset.naturalWidth}×{asset.naturalHeight}
            </span>
          </div>
        )}

        {isVideo && videoAsset && (
          <div
            data-testid="toolbar-video-meta"
            className="hidden md:flex items-center gap-2 pl-2.5 border-l border-white/[0.08] text-[12px] text-slate-400 min-w-0"
          >
            <span
              className="text-slate-200 font-medium truncate max-w-[170px]"
              title={videoAsset.name}
            >
              {videoAsset.name}
            </span>
            <span aria-hidden="true" className="text-white/20">
              ·
            </span>
            <span className="font-mono-code text-slate-400 shrink-0 tabular-nums">
              {videoAsset.width}×{videoAsset.height}
            </span>
            <span aria-hidden="true" className="text-white/20">
              ·
            </span>
            <span className="font-mono-code text-slate-300 shrink-0 tabular-nums">
              {formatDurationCompact(videoAsset.durationSec)}
            </span>
          </div>
        )}
      </div>

      {/* Zone 2: Primary Studio Actions (Undo/Redo, Import, Export) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="hidden sm:flex items-center gap-0.5 pr-1.5 mr-0.5 border-r border-white/[0.08]">
          <button
            type="button"
            data-testid="undo-btn"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="redo-btn"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          data-testid={isVideo ? 'import-video-btn' : 'import-image-btn'}
          onClick={isVideo ? onImportVideo : onImportImage}
          title={isVideo ? 'Import Video (Ctrl+O)' : 'Import Image (Ctrl+O)'}
          className="h-8 px-2.5 sm:px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12px] sm:text-[12.5px] font-medium text-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          {isVideo ? (
            <Video className="w-3.5 h-3.5 text-[#7DB8FF]" />
          ) : (
            <ImagePlus className="w-3.5 h-3.5 text-[#7DB8FF]" />
          )}
          <span className="hidden sm:inline">{isVideo ? 'Import Video' : 'Import Image'}</span>
          <span className="sm:hidden">Import</span>
        </button>

        <button
          type="button"
          data-testid="open-export-btn"
          disabled={!hasActiveMedia}
          onClick={onOpenExport}
          title={
            hasActiveMedia
              ? isVideo
                ? 'Export Video (Ctrl+E)'
                : 'Export Artwork (Ctrl+E)'
              : isVideo
                ? 'Import a video first'
                : 'Import an image first'
          }
          className="h-8 px-2.5 sm:px-3.5 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:bg-white/[0.06] disabled:text-slate-500 disabled:border-white/[0.06] border border-[#96C2FF]/40 text-[#070B13] text-[12px] sm:text-[12.5px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer disabled:cursor-not-allowed shadow-[0_2px_12px_rgba(110,168,254,0.24)] disabled:shadow-none"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
