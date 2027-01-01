import React from 'react';

export interface PixiomLogoProps {
  className?: string;
}

/**
 * Custom PIXIOM monoline stencil wordmark faithfully traced from the creator's
 * hand-drawn modular typography sketch (P · I · X · I · O · M) with rounded
 * stroke caps and intentional stencil micro-gaps.
 */
export const PixiomLogo: React.FC<PixiomLogoProps> = ({ className = 'h-[22px]' }) => {
  return (
    <span
      className={`inline-flex items-center select-none ${className}`}
      aria-label="PIXIOM"
      data-testid="pixiom-logo"
    >
      <svg
        viewBox="0 0 344 76"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-auto block"
        role="img"
        aria-label="PIXIOM"
      >
        <g
          stroke="currentColor"
          strokeWidth="3.35"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-white"
        >
          {/* P: split vertical stem with micro-gaps + rounded-corner bowl */}
          <path d="M 14 15.5 L 14 33" />
          <path d="M 14 43.5 L 14 66" />
          <path d="M 14 10 L 29.5 10 C 35.5 10 38 13.5 38 24 C 38 34.5 35.5 38 29.5 38 L 14 38" />

          {/* First I: detached top & bottom serifs + center vertical stem */}
          <path d="M 51 10 L 65 10" />
          <path d="M 58 16.5 L 58 59.5" />
          <path d="M 51 66 L 65 66" />

          {/* X: four detached serif feet + short stems + unbroken NW-SE diagonal + broken SW-NE diagonal */}
          <path d="M 79 10 L 97 10" />
          <path d="M 88 16.5 L 88 30.5" />
          <path d="M 118 10 L 136 10" />
          <path d="M 127 16.5 L 127 30.5" />
          <path d="M 94 34 L 121 50" />
          <path d="M 122 36 L 112.5 39.5" />
          <path d="M 103.5 45 L 93.5 49" />
          <path d="M 88 53.5 L 88 60" />
          <path d="M 79 66 L 97 66" />
          <path d="M 127 53.5 L 127 60" />
          <path d="M 118 66 L 136 66" />

          {/* Second I: detached top & bottom serifs + center vertical stem */}
          <path d="M 149 10 L 163 10" />
          <path d="M 156 16.5 L 156 59.5" />
          <path d="M 149 66 L 163 66" />

          {/* O: tall boxy rounded-rectangle loop */}
          <rect x="177" y="10" width="38" height="56" rx="10" ry="10" />

          {/* M: wide architectural segmented boxy stencil */}
          <path d="M 232 15.5 L 232 65.5" />
          <path d="M 239 10 L 276 10" />
          <path d="M 287 10 L 324 10" />
          <path d="M 331 15.5 L 331 65.5" />
          <path d="M 281.5 17 L 281.5 32.5" />
          <path d="M 257 42.5 L 257 60" />
          <path d="M 306 42.5 L 306 60" />
          <path d="M 239 66 L 250.5 66" />
          <path d="M 264 66 L 299 66" />
          <path d="M 312.5 66 L 324 66" />
        </g>
      </svg>
    </span>
  );
};
