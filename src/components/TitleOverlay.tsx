import React, { useEffect } from 'react';

interface TitleOverlayProps {
  onStart: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({ onStart }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex flex-col items-center justify-between px-4 py-4 md:px-6 md:py-10">
      {/* Top calm spacing */}
      <div />

      {/* Bespoke Inline SVG Title Lockup */}
      <div className="flex flex-col items-center text-center">
        <div
          className="mb-3 rounded-3xl border px-5 py-3 shadow-2xl md:mb-5 md:px-7 md:py-5"
          style={{
            backgroundColor: 'rgba(17, 31, 46, 0.72)',
            borderColor: 'rgba(148, 226, 255, 0.36)',
          }}
        >
          <svg
            viewBox="0 0 380 86"
            className="h-12 w-auto md:h-20"
            role="img"
            aria-label="Palvale 3D"
          >
            <defs>
              <linearGradient id="palTitleGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FFF7DC" />
                <stop offset="55%" stopColor="#FFE17D" />
                <stop offset="100%" stopColor="#F5A63B" />
              </linearGradient>
            </defs>
            {/* Pal Sphere Crest */}
            <g transform="translate(40, 43)">
              <circle cx="0" cy="0" r="24" fill="#1E2B3C" stroke="#8BE9FF" strokeWidth="3" />
              <path d="M -22 0 A 22 22 0 0 1 22 0 Z" fill="#2A84F2" />
              <path d="M -22 0 A 22 22 0 0 0 22 0 Z" fill="#F4F8FC" />
              <rect x="-23" y="-3" width="46" height="6" fill="#17202E" />
              <circle cx="0" cy="0" r="7.5" fill="#17202E" />
              <circle cx="0" cy="0" r="4.5" fill="#52F7FF" />
            </g>
            {/* Wordmark */}
            <text
              x="82"
              y="55"
              fill="url(#palTitleGrad)"
              fontFamily="system-ui, -apple-system, sans-serif"
              fontWeight="900"
              fontSize="48"
              letterSpacing="4"
            >
              PALVALE
            </text>
            <text
              x="85"
              y="74"
              fill="#A8E6FF"
              fontFamily="system-ui, -apple-system, sans-serif"
              fontWeight="700"
              fontSize="12"
              letterSpacing="5.5"
            >
              LOW-POLY WILDS
            </text>
          </svg>
        </div>

        <button
          type="button"
          onClick={onStart}
          className="flex cursor-pointer items-center gap-2.5 rounded-2xl border-2 px-10 py-3.5 text-lg font-extrabold tracking-wide text-[#0f2133] shadow-xl transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97]"
          style={{
            backgroundColor: '#52F7FF',
            borderColor: '#E8FCFF',
          }}
        >
          <svg viewBox="0 0 20 20" className="h-5 w-5 fill-current" aria-hidden="true">
            <polygon points="5,3 17,10 5,17" />
          </svg>
          <span>Play</span>
        </button>
      </div>

      {/* Single flat control-hint line */}
      <div
        className="rounded-xl border px-4 py-2 text-center text-xs font-semibold tracking-wide text-[#eef7ff] sm:text-sm"
        style={{
          backgroundColor: 'rgba(15, 28, 41, 0.72)',
          borderColor: 'rgba(255, 255, 255, 0.2)',
        }}
      >
        Joystick / WASD Move · Drag Look · Q Attack/Gather · E Throw Orb · R Summon Pal · V Camera
      </div>
    </div>
  );
};
