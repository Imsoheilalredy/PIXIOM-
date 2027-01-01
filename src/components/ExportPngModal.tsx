import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Code2, Download, FileImage, Loader2, X } from 'lucide-react';
import {
  computePngOutputDimensions,
  formatByteSize,
  type ActiveExportFormat,
  type PngExportMode,
  type PngExportOptions,
  type SvgCoordinatePrecision,
  type SvgExportOptions,
  type SvgVectorStats,
} from '../core/exportCore';
import type { LoadedImageAsset } from '../core/imageCore';
import type { EngineId, RenderGridOutput } from '../core/renderingCore';

export interface ExportPngModalProps {
  open: boolean;
  format: ActiveExportFormat;
  activeEngine: EngineId;
  pngOptions: PngExportOptions;
  svgOptions: SvgExportOptions;
  svgStats: SvgVectorStats | null;
  asset: LoadedImageAsset | null;
  renderOutput: RenderGridOutput | null;
  isExporting: boolean;
  exportMessage: string;
  onChangeFormat: (format: ActiveExportFormat) => void;
  onChangePngOptions: (patch: Partial<PngExportOptions>) => void;
  onChangeSvgOptions: (patch: Partial<SvgExportOptions>) => void;
  onClose: () => void;
  onDownloadPng: () => void;
  onDownloadSvg: () => void;
}

export const ExportPngModal: React.FC<ExportPngModalProps> = ({
  open,
  format,
  activeEngine,
  pngOptions,
  svgOptions,
  svgStats,
  asset,
  renderOutput,
  isExporting,
  exportMessage,
  onChangeFormat,
  onChangePngOptions,
  onChangeSvgOptions,
  onClose,
  onDownloadPng,
  onDownloadSvg,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isExporting, onClose]);

  if (!open || !asset || !renderOutput) return null;

  const isSvg = format === 'svg';
  const dims = computePngOutputDimensions(
    renderOutput,
    asset.workingWidth,
    asset.workingHeight,
    pngOptions
  );
  const isRegular = renderOutput.kind === 'regular';

  const subtitleText = isSvg
    ? 'Pure vector geometry · zero embedded raster'
    : renderOutput.kind === 'adaptive'
      ? `Lossless adaptive quadtree (${renderOutput.cellCount.toLocaleString()} cells)`
      : renderOutput.kind === 'vector'
        ? `Resolution-independent pattern (${renderOutput.primitiveCount.toLocaleString()} vector shapes)`
        : 'Lossless nearest-neighbor pixel rendering';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isExporting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-artwork-title"
        data-testid="export-modal"
        className="glass-floating w-full max-w-[460px] rounded-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#6EA8FE]/15 border border-[#6EA8FE]/30 flex items-center justify-center text-[#87BAFF]">
              {isSvg ? <Code2 className="w-4 h-4" /> : <FileImage className="w-4 h-4" />}
            </div>
            <div>
              <h3 id="export-artwork-title" className="text-[14.5px] font-semibold text-white leading-tight">
                Export Artwork
              </h3>
              <p className="text-[11.5px] text-slate-400">{subtitleText}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            aria-label="Close export modal"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Format Switcher: PNG (Raster) vs SVG (Vector) */}
          <div className="p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] grid grid-cols-2 gap-1">
            {(
              [
                { id: 'png', label: 'PNG (Raster)' },
                { id: 'svg', label: 'SVG (Vector)' },
              ] as { id: ActiveExportFormat; label: string }[]
            ).map((tab) => {
              const active = format === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`modal-format-${tab.id}`}
                  disabled={isExporting}
                  onClick={() => onChangeFormat(tab.id)}
                  className={`h-8 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/45'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {!isSvg ? (
            <>
              <div className="space-y-1.5">
                <label htmlFor="export-filename-input" className="block text-[12px] font-medium text-slate-300">
                  File Name
                </label>
                <div className="flex items-center rounded-lg bg-white/[0.05] border border-white/[0.11] focus-within:border-[#6EA8FE]/65 overflow-hidden">
                  <input
                    id="export-filename-input"
                    type="text"
                    disabled={isExporting}
                    value={pngOptions.filename}
                    onChange={(e) => onChangePngOptions({ filename: e.target.value })}
                    className="flex-1 h-9 px-3 bg-transparent text-[13px] text-white focus:outline-none"
                  />
                  <span className="px-3 text-[12px] font-mono-code text-slate-400 border-l border-white/[0.08]">
                    .png
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-slate-300">Output Geometry</span>
                  <span
                    data-testid="export-dimensions-readout"
                    className="font-mono-code text-slate-200 tabular-nums"
                  >
                    {dims.width} × {dims.height}px
                  </span>
                </div>

                {isRegular && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        {
                          id: 'canvas',
                          title: 'Canvas Aspect',
                          desc: `${asset.workingWidth}×${asset.workingHeight} base`,
                        },
                        {
                          id: 'pixel-exact',
                          title: 'Pixel-Exact Grid',
                          desc: `${renderOutput.cols}×${renderOutput.rows} cells`,
                        },
                      ] as { id: PngExportMode; title: string; desc: string }[]
                    ).map((m) => {
                      const active = pngOptions.sizingMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          data-testid={`export-sizing-${m.id}`}
                          disabled={isExporting}
                          onClick={() => onChangePngOptions({ sizingMode: m.id })}
                          className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#6EA8FE]/16 border-[#6EA8FE]/50 text-white'
                              : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="text-[12px] font-semibold leading-tight">{m.title}</div>
                          <div className="text-[10.5px] font-mono-code text-slate-400 mt-0.5">
                            {m.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-4 pt-1">
                <span className="text-[12px] font-medium text-slate-300">Scale Multiplier</span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 4, 8].map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      data-testid={`export-scale-${sc}`}
                      disabled={isExporting}
                      onClick={() => onChangePngOptions({ scale: sc })}
                      className={`h-8 px-3 rounded-lg text-[12px] font-mono-code transition-colors cursor-pointer ${
                        pngOptions.scale === sc
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                          : 'bg-white/[0.04] text-slate-300 border border-white/[0.08] hover:bg-white/[0.09]'
                      }`}
                    >
                      {sc}×
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4" data-testid="modal-svg-controls">
              {/* Live Vector Stats Preview */}
              {svgStats && (
                <div
                  data-testid="modal-svg-stats"
                  className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Vector Output Stats
                    </span>
                    <span className="text-[11px] font-mono-code text-slate-400 tabular-nums">
                      viewBox 0 0 {svgStats.width} {svgStats.height}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-0.5">
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] px-2.5 py-2">
                      <div className="text-[10.5px] text-slate-400">Elements</div>
                      <div
                        data-testid="modal-svg-element-count"
                        className="text-[13px] font-mono-code font-semibold text-white tabular-nums mt-0.5"
                      >
                        {svgStats.elementCount.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] px-2.5 py-2">
                      <div className="text-[10.5px] text-slate-400">Est. Size</div>
                      <div
                        data-testid="modal-svg-size"
                        className="text-[13px] font-mono-code font-semibold text-white tabular-nums mt-0.5"
                      >
                        {formatByteSize(svgStats.estimatedBytes)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] px-2.5 py-2">
                      <div className="text-[10.5px] text-slate-400">Saved</div>
                      <div className="text-[13px] font-mono-code font-semibold text-[#87BAFF] tabular-nums mt-0.5">
                        {svgOptions.optimizeMerge && svgStats.mergedSavingsPct > 0
                          ? `−${svgStats.mergedSavingsPct}%`
                          : '0%'}
                      </div>
                    </div>
                  </div>

                  <div className="text-[10.5px] font-mono-code text-slate-400 truncate pt-0.5">
                    pixiom-export-{activeEngine}-&lt;timestamp&gt;.svg
                  </div>
                </div>
              )}

              {/* Optimize / Merge Adjacent Cells */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <label htmlFor="modal-svg-optimize" className="text-[12.5px] font-medium text-slate-200 cursor-pointer block">
                    Optimize / Merge Adjacent Cells
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Run-length encodes adjacent cells, groups fills, and skips background duplicates
                  </p>
                </div>
                <button
                  id="modal-svg-optimize"
                  type="button"
                  role="switch"
                  aria-checked={svgOptions.optimizeMerge}
                  data-testid="modal-svg-optimize-toggle"
                  disabled={isExporting}
                  onClick={() => onChangeSvgOptions({ optimizeMerge: !svgOptions.optimizeMerge })}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                    svgOptions.optimizeMerge
                      ? 'bg-[#6EA8FE] border-[#87BAFF]'
                      : 'bg-white/[0.08] border-white/[0.14]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                      svgOptions.optimizeMerge ? 'translate-x-[18px]' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* Include Background Layer */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <label htmlFor="modal-svg-bg" className="text-[12.5px] font-medium text-slate-200 cursor-pointer block">
                    Include Background Layer
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Disable to export transparent vector artwork without a backing rectangle
                  </p>
                </div>
                <button
                  id="modal-svg-bg"
                  type="button"
                  role="switch"
                  aria-checked={svgOptions.includeBackground}
                  data-testid="modal-svg-bg-toggle"
                  disabled={isExporting}
                  onClick={() =>
                    onChangeSvgOptions({ includeBackground: !svgOptions.includeBackground })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                    svgOptions.includeBackground
                      ? 'bg-[#6EA8FE] border-[#87BAFF]'
                      : 'bg-white/[0.08] border-white/[0.14]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                      svgOptions.includeBackground ? 'translate-x-[18px]' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* Coordinate Precision */}
              <div className="flex items-center justify-between gap-4 pt-0.5">
                <div>
                  <span className="text-[12.5px] font-medium text-slate-200 block">
                    Coordinate Precision
                  </span>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Compact (1 dec) for smaller files · High (2 dec) for exact curves
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(
                    [
                      { id: 'compact', label: 'Compact' },
                      { id: 'high', label: 'High' },
                    ] as { id: SvgCoordinatePrecision; label: string }[]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`modal-svg-precision-${p.id}`}
                      disabled={isExporting}
                      onClick={() => onChangeSvgOptions({ precision: p.id })}
                      className={`h-8 px-3 rounded-lg text-[12px] font-medium transition-colors cursor-pointer ${
                        svgOptions.precision === p.id
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                          : 'bg-white/[0.04] text-slate-300 border border-white/[0.08] hover:bg-white/[0.09]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {svgStats?.isHeavyForMobile && (
                <div
                  data-testid="modal-svg-mobile-warning"
                  className="rounded-xl px-3 py-2.5 bg-amber-500/10 border border-amber-400/25 flex items-start gap-2 text-[11.5px] text-amber-200/95 leading-snug"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                  <span>
                    Large vector file ({svgStats.elementCount.toLocaleString()} elements ·{' '}
                    {formatByteSize(svgStats.estimatedBytes)}). Increase pixel size or keep RLE
                    merging enabled for smoother editing on mobile devices.
                  </span>
                </div>
              )}
            </div>
          )}

          {exportMessage && (
            <div className="glass-surface-subtle rounded-xl px-3 py-2.5 flex items-center gap-2 text-[12px] text-slate-200">
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6EA8FE] shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )}
              <span className="truncate">{exportMessage}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] flex items-center justify-end gap-2 bg-white/[0.02] shrink-0">
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="h-8 px-3.5 rounded-lg text-[12.5px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            data-testid="confirm-export-btn"
            disabled={isExporting}
            onClick={isSvg ? onDownloadSvg : onDownloadPng}
            className="h-8 px-4 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:opacity-50 text-[#070B13] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-[0_2px_12px_rgba(110,168,254,0.28)]"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{isSvg ? 'Building SVG…' : 'Encoding…'}</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>{isSvg ? 'Download .svg' : 'Download .png'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
