import React, { useState } from 'react';
import { Cpu, Film, Grid3X3, Palette, Scissors, Sliders, X } from 'lucide-react';
import type { EngineId } from '../core/renderingCore';
import type { PixomStudioState } from '../studio/types';
import { ColorStudioSection } from './ColorStudioSection';
import { EngineSidebar } from './EngineSidebar';
import {
  EngineControlsSection,
  PixelStructureSection,
  type InspectorPanelProps,
} from './InspectorPanel';
import { SubjectSeparationSection } from './SubjectSeparationSection';
import { VideoControlsSection } from './VideoControlsSection';

type MobileSheetTab = 'engines' | 'controls' | 'structure' | 'color' | 'subject' | 'video' | null;

export interface MobileStudioDockProps extends InspectorPanelProps {
  onSelectEngine: (id: EngineId) => void;
}

export const MobileStudioDock: React.FC<MobileStudioDockProps> = ({
  state,
  asset,
  videoAsset,
  renderOutput,
  videoRenderOutput,
  bgRenderOutput,
  savedPalettes,
  hasMask,
  maskCoverage,
  scribbles,
  isSegmenting,
  autoConfidence,
  canUndoMask,
  canRedoMask,
  videoCapabilities,
  lockedVideoPalettes,
  isSamplingVideoPalette,
  onSelectEngine,
  onUpdateEngineConfig,
  onSetStructureMode,
  onUpdateRegularStructure,
  onUpdateAdaptiveStructure,
  onUpdateColor,
  onUpdateMonochrome,
  onExtractPalette,
  onSaveCustomPalette,
  onLoadCustomPalette,
  onDeleteCustomPalette,
  onResetActiveEngine,
  onToggleSegmentation,
  onQuickEnableAndAutoSegment,
  onSetSegmentationWorkflow,
  onSetSegmentationTool,
  onSetSegmentationLayer,
  onUpdateSegmentationConfig,
  onUpdateMaskRefinement,
  onUpdateBackgroundConfig,
  onRunAutoSelect,
  onRunAssistedSelect,
  onClearScribbles,
  onInvertMask,
  onResetMask,
  onUndoMask,
  onRedoMask,
  onSyncBgFromFg,
  onUpdateVideoTemporal,
  onUpdateVideoPlayback,
  onResampleVideoPalette,
  onOpenVideoExport,
  onSnapshotVideoPng,
}) => {
  const [activeTab, setActiveTab] = useState<MobileSheetTab>(null);
  const isVideo = state.mediaMode === 'video';

  // Ensure subject sheet cannot remain open in video mode, and vice versa
  const resolvedTab: MobileSheetTab =
    isVideo && activeTab === 'subject'
      ? null
      : !isVideo && activeTab === 'video'
        ? null
        : activeTab;

  const toggleTab = (tab: Exclude<MobileSheetTab, null>) => {
    setActiveTab((prev) => (prev === tab ? null : tab));
  };

  const isEditingBackground =
    !isVideo &&
    state.segmentation.enabled &&
    hasMask &&
    state.segmentation.activeLayer === 'background' &&
    (state.segmentation.background.mode === 'original' ||
      state.segmentation.background.mode === 'fade') &&
    state.segmentation.background.renderThroughEngine;

  const effectiveLayerState: PixomStudioState = isEditingBackground
    ? {
        ...state,
        engines: state.backgroundOverrides.engines,
        structure: state.backgroundOverrides.structure,
        color: state.backgroundOverrides.color,
      }
    : state;

  const effectiveRenderOutput = isVideo
    ? videoRenderOutput
    : isEditingBackground
      ? bgRenderOutput ?? renderOutput
      : renderOutput;

  const tabs: { id: Exclude<MobileSheetTab, null>; label: string; icon: React.ReactNode }[] = [
    { id: 'engines', label: 'Engines', icon: <Cpu className="w-4 h-4" /> },
    { id: 'controls', label: 'Controls', icon: <Sliders className="w-4 h-4" /> },
    { id: 'structure', label: 'Grid', icon: <Grid3X3 className="w-4 h-4" /> },
    { id: 'color', label: 'Color', icon: <Palette className="w-4 h-4" /> },
    isVideo
      ? { id: 'video', label: 'Video', icon: <Film className="w-4 h-4" /> }
      : { id: 'subject', label: 'Subject', icon: <Scissors className="w-4 h-4" /> },
  ];

  return (
    <div className="lg:hidden shrink-0 relative z-30 select-none">
      {/* Slide-up Glassmorphism Sheet */}
      {resolvedTab && (
        <div
          data-testid="mobile-controls-sheet"
          className="glass-floating absolute bottom-full inset-x-2 mb-2 rounded-2xl overflow-hidden flex flex-col max-h-[56dvh]"
        >
          <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[12.5px] font-semibold text-white truncate">
                {resolvedTab === 'engines'
                  ? 'Rendering Engines'
                  : resolvedTab === 'controls'
                    ? 'Engine Controls'
                    : resolvedTab === 'structure'
                      ? 'Pixel Structure'
                      : resolvedTab === 'color'
                        ? 'Color Core'
                        : resolvedTab === 'video'
                          ? 'Video & Temporal'
                          : 'Subject Separation'}
              </span>
              {isEditingBackground && resolvedTab !== 'engines' && resolvedTab !== 'subject' && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/35 text-[10px] font-medium text-amber-200 shrink-0">
                  BG Layer
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveTab(null)}
              aria-label="Close panel"
              className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 overflow-y-auto overscroll-contain">
            {resolvedTab === 'engines' && (
              <EngineSidebar
                compact
                activeEngine={state.activeEngine}
                onSelectEngine={(id) => {
                  onSelectEngine(id);
                }}
              />
            )}
            {resolvedTab === 'controls' && (
              <EngineControlsSection
                state={effectiveLayerState}
                renderOutput={effectiveRenderOutput}
                onUpdateEngineConfig={onUpdateEngineConfig}
                onResetActiveEngine={onResetActiveEngine}
              />
            )}
            {resolvedTab === 'structure' && (
              <PixelStructureSection
                state={effectiveLayerState}
                renderOutput={effectiveRenderOutput}
                onSetStructureMode={onSetStructureMode}
                onUpdateRegularStructure={onUpdateRegularStructure}
                onUpdateAdaptiveStructure={onUpdateAdaptiveStructure}
              />
            )}
            {resolvedTab === 'color' && (
              <ColorStudioSection
                color={effectiveLayerState.color}
                hasAsset={isVideo ? Boolean(videoAsset) : Boolean(asset)}
                savedPalettes={savedPalettes}
                onUpdateColor={onUpdateColor}
                onUpdateMonochrome={onUpdateMonochrome}
                onExtractPalette={onExtractPalette}
                onSaveCustomPalette={onSaveCustomPalette}
                onLoadCustomPalette={onLoadCustomPalette}
                onDeleteCustomPalette={onDeleteCustomPalette}
              />
            )}
            {resolvedTab === 'subject' && !isVideo && (
              <SubjectSeparationSection
                config={state.segmentation}
                hasAsset={Boolean(asset)}
                hasMask={hasMask}
                maskCoverage={maskCoverage}
                scribbles={scribbles}
                isSegmenting={isSegmenting}
                autoConfidence={autoConfidence}
                canUndoMask={canUndoMask}
                canRedoMask={canRedoMask}
                onToggleEnabled={onToggleSegmentation}
                onQuickEnableAndAuto={onQuickEnableAndAutoSegment}
                onSetWorkflow={onSetSegmentationWorkflow}
                onSetActiveTool={onSetSegmentationTool}
                onSetActiveLayer={onSetSegmentationLayer}
                onUpdateConfig={onUpdateSegmentationConfig}
                onUpdateRefinement={onUpdateMaskRefinement}
                onUpdateBackground={onUpdateBackgroundConfig}
                onRunAutoSelect={onRunAutoSelect}
                onRunAssistedSelect={onRunAssistedSelect}
                onClearScribbles={onClearScribbles}
                onInvertMask={onInvertMask}
                onResetMask={onResetMask}
                onUndoMask={onUndoMask}
                onRedoMask={onRedoMask}
                onSyncBgFromFg={onSyncBgFromFg}
              />
            )}
            {resolvedTab === 'video' && isVideo && (
              <VideoControlsSection
                videoAsset={videoAsset}
                structureMode={state.structure.activeMode}
                temporal={state.videoTemporal}
                playback={state.videoPlayback}
                capabilities={videoCapabilities}
                lockedPalettes={lockedVideoPalettes}
                isSamplingPalette={isSamplingVideoPalette}
                onUpdateTemporal={onUpdateVideoTemporal}
                onUpdatePlayback={onUpdateVideoPlayback}
                onResamplePalette={onResampleVideoPalette}
                onOpenVideoExport={onOpenVideoExport}
                onSnapshotPng={onSnapshotVideoPng}
              />
            )}
          </div>
        </div>
      )}

      {/* Compact Bottom Navigation Dock with Safe-Area Padding */}
      <nav
        aria-label="Mobile Studio Controls"
        className="glass-bar min-h-[54px] pb-safe border-t px-1.5 py-1.5 grid grid-cols-5 gap-1 items-center"
      >
        {tabs.map((tab) => {
          const active = resolvedTab === tab.id;
          const isSubjectActive = tab.id === 'subject' && state.segmentation.enabled && hasMask;
          const isVideoActive = tab.id === 'video' && Boolean(videoAsset);
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`mobile-tab-${tab.id}`}
              aria-expanded={active}
              onClick={() => toggleTab(tab.id)}
              className={`h-10 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap relative ${
                active
                  ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/40'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06] border border-transparent'
              }`}
            >
              <span
                className={
                  active
                    ? 'text-[#87BAFF]'
                    : isSubjectActive || isVideoActive
                      ? 'text-[#6EA8FE]'
                      : 'text-slate-400'
                }
              >
                {tab.icon}
              </span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

