import React from 'react';
import {
  AlignJustify,
  Asterisk,
  Binary,
  Boxes,
  Circle,
  CircleDot,
  Columns3,
  Contrast,
  Diamond,
  Grid2X2,
  Grid3X3,
  Grip,
  Hash,
  Layers,
  LayoutGrid,
  Monitor,
  Printer,
  Shapes,
  Square,
} from 'lucide-react';
import { engineRegistry, type EngineId } from '../core/renderingCore';

export interface EngineSidebarProps {
  activeEngine: EngineId;
  onSelectEngine: (engineId: EngineId) => void;
  className?: string;
  compact?: boolean;
}

const ENGINE_ICONS: Record<EngineId, React.ReactNode> = {
  'one-bit': <Binary className="w-4 h-4" />,
  '2bit': <Contrast className="w-4 h-4" />,
  'pattern-bitmap': <Shapes className="w-4 h-4" />,
  cga: <Monitor className="w-4 h-4" />,
  ega: <Layers className="w-4 h-4" />,
  'floyd-steinberg': <Grid3X3 className="w-4 h-4" />,
  atkinson: <Grip className="w-4 h-4" />,
  bayer: <LayoutGrid className="w-4 h-4" />,
  'blue-noise': <CircleDot className="w-4 h-4" />,
  'halftone-circle': <Circle className="w-4 h-4" />,
  'halftone-square': <Diamond className="w-4 h-4" />,
  crosshatch: <Hash className="w-4 h-4" />,
  stipple: <Asterisk className="w-4 h-4" />,
  'led-matrix': <Grid2X2 className="w-4 h-4" />,
  scanline: <AlignJustify className="w-4 h-4" />,
  'phosphor-grid': <Columns3 className="w-4 h-4" />,
  'block-character': <Boxes className="w-4 h-4" />,
  'thermal-print': <Printer className="w-4 h-4" />,
  'low-res': <Square className="w-4 h-4" />,
};

export const EngineSidebar: React.FC<EngineSidebarProps> = ({
  activeEngine,
  onSelectEngine,
  className = '',
  compact = false,
}) => {
  const families = engineRegistry.listByFamily();
  const activeMeta = engineRegistry.get(activeEngine);

  return (
    <aside
      aria-label="Rendering Engines"
      className={`${
        compact ? 'flex flex-col' : 'glass-panel rounded-2xl flex flex-col min-h-0 overflow-hidden'
      } select-none ${className}`}
    >
      {!compact && (
        <div className="px-4 py-3 border-b border-white/[0.07] shrink-0 flex items-center justify-between">
          <h2 className="text-[12.5px] font-semibold tracking-tight text-slate-200">
            Rendering Engines
          </h2>
          <span className="text-[11px] font-mono-code text-slate-500 tabular-nums">
            {engineRegistry.list().length}
          </span>
        </div>
      )}

      <div
        className={`${
          compact ? 'space-y-3' : 'flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-4'
        }`}
      >
        {families.map((family) => (
          <div key={family.id} data-testid={`engine-family-${family.id}`}>
            <div className="px-2 pb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wide text-slate-400">
                {family.label}
              </span>
              <span className="text-[10.5px] font-mono-code text-slate-500 tabular-nums">
                {family.engines.length}
              </span>
            </div>
            <div className={compact ? 'grid grid-cols-2 gap-1.5' : 'space-y-1'}>
              {family.engines.map((engine) => {
                const isActive = engine.id === activeEngine;
                return (
                  <button
                    key={engine.id}
                    type="button"
                    data-testid={`engine-btn-${engine.id}`}
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => onSelectEngine(engine.id)}
                    className={`w-full ${
                      compact ? 'px-2.5 py-2' : 'px-2.5 py-2'
                    } rounded-xl flex items-center gap-2.5 text-left transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-[#6EA8FE]/[0.14] text-white border-[#6EA8FE]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'bg-transparent text-slate-300 border-transparent hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <span
                      className={`shrink-0 transition-colors ${
                        isActive ? 'text-[#87BAFF]' : 'text-slate-400'
                      }`}
                    >
                      {ENGINE_ICONS[engine.id]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium truncate leading-tight">
                        {compact ? engine.shortName : engine.name}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Active engine editorial description */}
      <div
        className={`${
          compact
            ? 'mt-3 pt-3 border-t border-white/[0.07]'
            : 'px-4 py-3 border-t border-white/[0.07] bg-white/[0.015] shrink-0'
        } space-y-1`}
      >
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <span>{activeMeta.familyLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="text-slate-200 font-medium truncate">{activeMeta.name}</span>
        </div>
        <p className="text-[11.5px] leading-[1.48] text-slate-400">{activeMeta.description}</p>
      </div>
    </aside>
  );
};
