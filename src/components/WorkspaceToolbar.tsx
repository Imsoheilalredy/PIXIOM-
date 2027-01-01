import React from 'react';
import {
  Download,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Redo2,
  Sparkles,
  Undo2,
  Video,
} from 'lucide-react';
import type { LoadedImageAsset } from '../core/imageCore';
import { formatDurationCompact, type LoadedVideoAsset, type StudioMediaMode } from '../core/videoCore';
import { PixiomLogo } from './PixiomLogo';

export interface WorkspaceToolbarProps {
  mediaMode: StudioMediaMode;
  asset: LoadedImageAsset | null;
  videoAsset: LoadedVideoAsset | null;
  canUndo: boolean;
  canRedo: boolean;
  hasActivePreset?: boolean;
  onSetMediaMode: (mode: StudioMediaMode) => void;
  onImportImage: () => void;
  onImportVideo: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenPresets: () => void;
  onOpenExport: () => void;
}

export const WorkspaceToolbar: React.FC<WorkspaceToolbarProps> = ({
  mediaMode,
  asset,
  videoAsset,
  canUndo,
  canRedo,
  hasActivePreset = false,
  onSetMediaMode,
  onImportImage,
  onImportVideo,
  onUndo,
  onRedo,
  onOpenPresets,
  onOpenExport,
}) => {
  const isVideo = mediaMode === 'video';
  const hasActiveMedia = isVideo ? Boolean(videoAsset) : Boolean(asset);

  return (
    <header className="glass-bar shrink-0 border-b px-3 py-2 sm:py-0 sm:h-[52px] sm:px-4 flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-2 sm:gap-3 relative z-40 select-none">
      {/* Row 1 Left (Mobile) / Zone 1 Left (Desktop): Brand Wordmark */}
      <div className="order-1 flex items-center min-w-0 shrink-0">
        <PixiomLogo className="h-[19px] sm:h-[24px]" />
      </div>

      {/* Row 2 Full-Width (Mobile) / Zone 1 Inline (Desktop): Image | Video Mode Switcher + File Meta */}
      <div className="order-3 w-full sm:order-2 sm:w-auto sm:min-w-0 flex items-center sm:gap-3">
        <div
          role="tablist"
          aria-label="Studio Media Mode"
          className="p-0.5 rounded-xl bg-white/[0.045] border border-white/[0.09] grid grid-cols-2 w-full sm:flex sm:w-auto items-center gap-0.5 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isVideo}
            data-testid="media-mode-image"
            onClick={() => onSetMediaMode('image')}
            className={`h-8 sm:h-7 px-2.5 rounded-lg text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              !isVideo
                ? 'bg-[#6EA8FE]/22 text-white border border-[#6EA8FE]/45'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Image</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isVideo}
            data-testid="media-mode-video"
            onClick={() => onSetMediaMode('video')}
            className={`h-8 sm:h-7 px-2.5 rounded-lg text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              isVideo
                ? 'bg-[#6EA8FE]/22 text-white border border-[#6EA8FE]/45'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" />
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

      {/* Row 1 Right (Mobile) / Zone 2 Right (Desktop): Primary Studio Actions */}
      <div className="order-2 sm:order-3 ml-auto flex items-center gap-1.5 shrink-0">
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
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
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
            <Redo2 className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        <button
          type="button"
          data-testid="open-presets-btn"
          onClick={onOpenPresets}
          title="Studio Presets"
          aria-label="Studio Presets"
          className={`h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg border text-[12px] sm:text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            hasActivePreset
              ? 'bg-[#6EA8FE]/18 hover:bg-[#6EA8FE]/26 border-[#6EA8FE]/45 text-white'
              : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-slate-100'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-[#7DB8FF] shrink-0" />
          <span className="hidden sm:inline">Presets</span>
        </button>

        <button
          type="button"
          data-testid={isVideo ? 'import-video-btn' : 'import-image-btn'}
          onClick={isVideo ? onImportVideo : onImportImage}
          title={isVideo ? 'Import Video (Ctrl+O)' : 'Import Image (Ctrl+O)'}
          className="h-8 px-2.5 sm:px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12px] sm:text-[12.5px] font-medium text-slate-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          {isVideo ? (
            <Video className="w-3.5 h-3.5 text-[#7DB8FF] shrink-0" />
          ) : (
            <ImagePlus className="w-3.5 h-3.5 text-[#7DB8FF] shrink-0" />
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
          className="h-8 px-2.5 sm:px-3.5 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:bg-white/[0.06] disabled:text-slate-500 disabled:border-white/[0.06] border border-[#96C2FF]/40 text-[#070B13] text-[12px] sm:text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer disabled:cursor-not-allowed shadow-[0_2px_12px_rgba(110,168,254,0.24)] disabled:shadow-none"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
