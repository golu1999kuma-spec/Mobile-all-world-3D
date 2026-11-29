import React, { useEffect, useRef, useState } from 'react';
import { Eye, Flame, Hammer, Pause, Sparkles, Swords, User, Volume2, VolumeX } from 'lucide-react';
import { BUILD_COSTS, BuildStructureType, CameraMode, HudSnapshot, PAL_SPECIES, PalSpeciesId } from '../game/types';
import { VirtualJoystick } from './VirtualJoystick';

interface GameHUDProps {
  hud: HudSnapshot;
  cameraMode: CameraMode;
  muted: boolean;
  onJoystick: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onAttack: () => void;
  onThrowSphere: () => void;
  onJump: () => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onSelectPartySlot: (index: number) => void;
  onBuildStructure: (type: BuildStructureType) => void;
  onToggleSummonPal: () => void;
  nameplateNodesRef: React.MutableRefObject<(HTMLDivElement | null)[]>;
}

const PalMiniEmblem: React.FC<{ species: PalSpeciesId }> = ({ species }) => {
  if (species === 'lambpuff') {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
        <circle cx="12" cy="13" r="7.5" fill="#F7F1E3" />
        <circle cx="12" cy="12" r="4.2" fill="#453A49" />
        <path d="M7 9 C5 6, 9 5, 10 8" stroke="#F2B84B" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M17 9 C19 6, 15 5, 14 8" stroke="#F2B84B" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </svg>
    );
  }
  if (species === 'sparkit') {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
        <polygon points="6,10 9,3 11,9" fill="#1E8F55" />
        <polygon points="18,10 15,3 13,9" fill="#1E8F55" />
        <circle cx="12" cy="13" r="6" fill="#3ED183" />
        <polygon points="12,11 14,14 12,17 10,14" fill="#FFC83D" />
      </svg>
    );
  }
  if (species === 'penglet') {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
        <ellipse cx="12" cy="13" rx="6.5" ry="7.5" fill="#2C7BE5" />
        <ellipse cx="12" cy="14.5" rx="4.2" ry="5" fill="#F4F8FC" />
        <polygon points="12,10 15,12 12,13.5 9,12" fill="#FFA826" />
        <polygon points="12,3 14,7 10,7" fill="#8EF2FF" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
      <polygon points="9,4 12,8 15,4 16,9 12,7 8,9" fill="#FFB32C" />
      <circle cx="12" cy="13.5" r="6.5" fill="#E6483B" />
      <ellipse cx="12" cy="15.5" rx="3.8" ry="3" fill="#FAD28A" />
    </svg>
  );
};

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  cameraMode,
  muted,
  onJoystick,
  onLookDelta,
  onAttack,
  onThrowSphere,
  onJump,
  onToggleCamera,
  onToggleMute,
  onPause,
  onSelectPartySlot,
  onBuildStructure,
  onToggleSummonPal,
  nameplateNodesRef,
}) => {
  const lookPointerId = useRef<number | null>(null);
  const lastLookPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showBanner, setShowBanner] = useState(false);
  const [buildMenuOpen, setBuildMenuOpen] = useState(false);

  useEffect(() => {
    if (!hud.hintBanner) {
      setShowBanner(false);
      return;
    }
    setShowBanner(true);
    const t = window.setTimeout(() => setShowBanner(false), 2300);
    return () => window.clearTimeout(t);
  }, [hud.hintBanner]);

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerId.current = e.pointerId;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastLookPos.current.x;
    const dy = e.clientY - lastLookPos.current.y;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
    onLookDelta(dx, dy);
  };

  const handleLookEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
      {/* Pooled Floating 3D Pal Nameplates & Health Bars (updated directly via refs at 60fps) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {Array.from({ length: 16 }).map((_, idx) => (
          <div
            key={idx}
            ref={(el) => {
              nameplateNodesRef.current[idx] = el;
            }}
            className="pointer-events-none absolute top-0 left-0 hidden w-28 rounded-lg border px-2 py-1 shadow-sm"
            style={{
              backgroundColor: 'rgba(15, 28, 42, 0.82)',
              borderColor: 'rgba(255, 255, 255, 0.22)',
            }}
          >
            <div className="flex items-center justify-between gap-1 text-[10px] leading-tight font-extrabold text-white">
              <span data-role="name" className="truncate">
                Pal
              </span>
              <span data-role="tag" className="hidden rounded bg-amber-400/90 px-1 text-[8px] font-black text-[#122030] uppercase">
                Stunned
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
              <div
                data-role="bar"
                className="h-full rounded-full transition-[width] duration-75"
                style={{ width: '100%', backgroundColor: '#4CD98A' }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Right-side touch drag surface for looking around */}
      <div
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookEnd}
        onPointerCancel={handleLookEnd}
        className="pointer-events-auto absolute top-0 right-0 bottom-0 left-[28vw] touch-none"
        aria-label="Drag to look around"
      />

      {/* Left-side virtual joystick */}
      <VirtualJoystick onChange={onJoystick} />

      {/* Center Reticle */}
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
        <div
          className="rounded-full border transition-all duration-150"
          style={{
            width: cameraMode === 'first' ? 14 : 10,
            height: cameraMode === 'first' ? 14 : 10,
            borderColor: 'rgba(255, 255, 255, 0.72)',
            backgroundColor: 'rgba(82, 247, 255, 0.38)',
          }}
        />
      </div>

      {/* Top-Left Compact Status Cluster */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-nowrap items-center gap-1.5 sm:top-3.5 sm:left-3.5 sm:gap-2">
        <div
          className="flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-bold text-white shadow-md sm:gap-2 sm:px-2.5 sm:py-1.5 sm:text-xs"
          style={{
            backgroundColor: 'rgba(17, 30, 44, 0.78)',
            borderColor: 'rgba(130, 224, 255, 0.35)',
          }}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="#1E2C3E" stroke="#7AE8FF" strokeWidth="1.5" />
            <path d="M 3 12 A 9 9 0 0 1 21 12 Z" fill="#2A84F2" />
            <path d="M 3 12 A 9 9 0 0 0 21 12 Z" fill="#F4F8FC" />
            <rect x="2.5" y="10.8" width="19" height="2.4" fill="#17202E" />
            <circle cx="12" cy="12" r="2.6" fill="#52F7FF" />
          </svg>
          <span className="tabular-nums text-[#52F7FF]">{hud.palsCaught}</span>
          <span className="hidden text-[#cde6f5] md:inline">Caught</span>
          <span className="text-white/30">·</span>
          <span className="tabular-nums text-[#FFE17D]">{hud.discoveredSpecies.length}/4</span>
          <span className="text-white/30">·</span>
          <span className="tabular-nums text-[#8FE4FF]">{hud.spheresRemaining}</span>
          <span className="text-[#cde6f5]">Orbs</span>
          <span className="hidden text-white/30 sm:inline">·</span>
          <span className="hidden tabular-nums text-[#52F7FF] sm:inline">{hud.paldiumShards}</span>
          <span className="hidden text-[#cde6f5] md:inline">Pal</span>
        </div>

        {/* Wood & Stone Resource Counter */}
        <div
          className="flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-bold text-white shadow-md sm:gap-2 sm:px-2.5 sm:py-1.5 sm:text-xs"
          style={{
            backgroundColor: 'rgba(17, 30, 44, 0.78)',
            borderColor: 'rgba(255, 225, 125, 0.3)',
          }}
        >
          <span className="flex items-center gap-1">
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true">
              <rect x="2" y="7" width="16" height="6" rx="2" fill="#9E6235" stroke="#5A3316" strokeWidth="1.2" />
              <ellipse cx="16" cy="10" rx="2" ry="3" fill="#DEB37E" />
              <circle cx="16" cy="10" r="0.9" fill="#8C542B" />
            </svg>
            <span className="tabular-nums text-[#FFE17D]">{hud.wood}</span>
            <span className="hidden text-[#cde6f5] sm:inline">Wood</span>
          </span>
          <span className="text-white/30">·</span>
          <span className="flex items-center gap-1">
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true">
              <polygon points="5,15 3,10 7,5 13,4 17,9 15,15" fill="#9AA5B1" stroke="#4D5763" strokeWidth="1.2" />
              <polygon points="7,5 13,4 11,10 6,9" fill="#C4CED8" />
            </svg>
            <span className="tabular-nums text-[#D8E6F3]">{hud.stone}</span>
            <span className="hidden text-[#cde6f5] sm:inline">Stone</span>
          </span>
        </div>
      </div>

      {/* Top-Right FPS Counter, Camera Toggle, Mute & Pause */}
      <div className="pointer-events-auto absolute top-2.5 right-2.5 flex items-center gap-1.5 sm:top-3.5 sm:right-3.5 sm:gap-2">
        <div
          className="pointer-events-none flex h-8 items-center gap-1 rounded-xl border px-2 text-[11px] font-extrabold tracking-wide shadow-md sm:h-9 sm:px-2.5 sm:text-xs"
          style={{
            backgroundColor: 'rgba(17, 30, 44, 0.8)',
            borderColor: 'rgba(107, 255, 176, 0.4)',
          }}
          aria-label={`Performance ${hud.fps} frames per second`}
        >
          <span
            className="tabular-nums"
            style={{ color: hud.fps >= 45 ? '#6BFFB0' : hud.fps >= 24 ? '#FFE17D' : '#FF8F6B' }}
          >
            {hud.fps}
          </span>
          <span className="text-[#cde6f5]">FPS</span>
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onToggleCamera}
          className="flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-extrabold tracking-wide text-white shadow-md transition-transform active:scale-95 sm:h-9 sm:px-3 sm:text-xs"
          style={{
            backgroundColor: cameraMode === 'first' ? 'rgba(34, 128, 178, 0.9)' : 'rgba(17, 30, 44, 0.82)',
            borderColor: 'rgba(130, 224, 255, 0.48)',
          }}
          title="Switch First-Person / Third-Person (V)"
        >
          {cameraMode === 'first' ? <Eye className="h-3.5 w-3.5 text-[#52F7FF] sm:h-4 sm:w-4" /> : <User className="h-3.5 w-3.5 text-[#FFE17D] sm:h-4 sm:w-4" />}
          <span className="sm:hidden">{cameraMode === 'first' ? '1st' : '3rd'}</span>
          <span className="hidden sm:inline">{cameraMode === 'first' ? '1st Person' : '3rd Person'}</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onToggleMute}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border text-white shadow-md transition-transform active:scale-95 sm:h-9 sm:w-9"
          style={{
            backgroundColor: 'rgba(17, 30, 44, 0.82)',
            borderColor: 'rgba(255, 255, 255, 0.22)',
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? <VolumeX className="h-4 w-4 text-rose-300" /> : <Volume2 className="h-4 w-4 text-[#8FE4FF]" />}
        </button>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onPause}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border text-white shadow-md transition-transform active:scale-95 sm:h-9 sm:w-9"
          style={{
            backgroundColor: 'rgba(17, 30, 44, 0.82)',
            borderColor: 'rgba(255, 255, 255, 0.22)',
          }}
          aria-label="Open Paldeck & Pause"
        >
          <Pause className="h-4 w-4" />
        </button>
      </div>

      {/* Hint / Capture Toast Banner */}
      {showBanner && hud.hintBanner && (
        <div
          className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 rounded-xl border px-3.5 py-1.5 text-center shadow-lg sm:top-14 sm:px-4 sm:py-2"
          style={{
            backgroundColor: 'rgba(17, 32, 48, 0.9)',
            borderColor: hud.hintBanner.accentHex,
          }}
        >
          <div className="text-[11px] font-extrabold tracking-wider uppercase sm:text-xs" style={{ color: hud.hintBanner.accentHex }}>
            {hud.hintBanner.title}
          </div>
          <div className="text-[11px] font-semibold text-white sm:text-xs">{hud.hintBanner.subtitle}</div>
        </div>
      )}

      {/* Bottom-Center 3-Slot Party Bar */}
      <div className="pointer-events-auto absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 sm:bottom-4 sm:gap-2">
        {hud.party.map((slot, idx) => {
          const isActive = idx === hud.activePartyIndex && slot !== null;
          const meta = slot ? PAL_SPECIES[slot.species] : null;
          return (
            <button
              key={idx}
              type="button"
              disabled={!slot}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (slot) onSelectPartySlot(idx);
              }}
              className={`flex h-11 w-[74px] items-center gap-1 rounded-xl border px-1.5 text-left transition-transform sm:h-13 sm:w-28 sm:gap-1.5 sm:px-2.5 ${
                slot ? 'cursor-pointer active:scale-95' : 'cursor-default opacity-65'
              }`}
              style={{
                backgroundColor: isActive ? 'rgba(29, 78, 128, 0.9)' : 'rgba(16, 29, 43, 0.82)',
                borderColor: isActive ? '#52F7FF' : 'rgba(255, 255, 255, 0.22)',
              }}
              aria-label={slot && meta ? `Party Slot ${idx + 1}: ${meta.name}` : `Empty Party Slot ${idx + 1}`}
            >
              {slot && meta ? (
                <>
                  <PalMiniEmblem species={slot.species} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-extrabold text-white">{meta.name}</span>
                      <span className="text-[9px] font-bold text-[#FFE17D] tabular-nums">Lv{slot.level}</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/45">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.round((slot.hp / slot.maxHp) * 100)}%`,
                          backgroundColor: meta.accentHex,
                        }}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex w-full items-center justify-center text-[10px] font-bold tracking-wider text-white/45 uppercase">
                  Slot {idx + 1}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Bottom-Right Mobile Action Buttons: Build, Summon Pal, Jump, Attack/Stun, & Throw Orb */}
      <div className="pointer-events-auto absolute right-2.5 bottom-2.5 flex flex-col items-end gap-1.5 sm:right-5 sm:bottom-5 sm:gap-2">
        {/* Compact Build Structure Picker Popover */}
        {buildMenuOpen && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="mb-0.5 flex flex-col gap-1 rounded-2xl border p-1.5 shadow-2xl"
            style={{
              backgroundColor: 'rgba(14, 26, 39, 0.94)',
              borderColor: 'rgba(130, 224, 255, 0.42)',
            }}
          >
            {(['campfire', 'workbench'] as BuildStructureType[]).map((type) => {
              const cost = BUILD_COSTS[type];
              const canAfford = hud.wood >= cost.wood && hud.stone >= cost.stone;
              return (
                <button
                  key={type}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onBuildStructure(type);
                    setBuildMenuOpen(false);
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-2.5 py-1.5 text-left transition-transform active:scale-95 ${
                    canAfford ? 'opacity-100' : 'opacity-65'
                  }`}
                  style={{
                    backgroundColor: canAfford ? 'rgba(31, 68, 102, 0.88)' : 'rgba(22, 34, 48, 0.85)',
                    borderColor: canAfford ? '#FFE17D' : 'rgba(255, 255, 255, 0.16)',
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    {type === 'campfire' ? (
                      <Flame className="h-3.5 w-3.5 text-[#FF9A42]" />
                    ) : (
                      <Hammer className="h-3.5 w-3.5 text-[#FFE17D]" />
                    )}
                    <span className="text-[11px] font-extrabold text-white">{cost.label}</span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-bold tabular-nums">
                    <span className={hud.wood >= cost.wood ? 'text-[#FFE17D]' : 'text-rose-300'}>
                      {cost.wood}W
                    </span>
                    <span className="text-white/30">·</span>
                    <span className={hud.stone >= cost.stone ? 'text-[#D8E6F3]' : 'text-rose-300'}>
                      {cost.stone}S
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Secondary Row: Build, Summon Pal, & Jump */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              setBuildMenuOpen((prev) => !prev);
            }}
            className="flex h-8 cursor-pointer items-center gap-1 rounded-xl border-2 px-2.5 text-[11px] font-extrabold text-white shadow-md transition-transform active:scale-95 sm:h-10 sm:gap-1.5 sm:px-3 sm:text-xs"
            style={{
              backgroundColor: buildMenuOpen ? 'rgba(186, 118, 32, 0.92)' : 'rgba(24, 44, 66, 0.86)',
              borderColor: buildMenuOpen ? '#FFE17D' : 'rgba(255, 225, 125, 0.55)',
            }}
            aria-label="Build Base Structure"
            title="Build Campfire or Workbench"
          >
            <Hammer className="h-3.5 w-3.5 text-[#FFE17D] sm:h-4 sm:w-4" />
            <span>Build</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleSummonPal();
            }}
            className="flex h-8 cursor-pointer items-center gap-1 rounded-xl border-2 px-2.5 text-[11px] font-extrabold text-white shadow-md transition-transform active:scale-95 sm:h-10 sm:gap-1.5 sm:px-3 sm:text-xs"
            style={{
              backgroundColor: hud.palSummoned ? 'rgba(28, 134, 88, 0.92)' : 'rgba(24, 44, 66, 0.86)',
              borderColor: hud.palSummoned ? '#6BFFB0' : 'rgba(124, 238, 255, 0.45)',
            }}
            aria-label={hud.palSummoned ? 'Recall Worker Pal' : 'Summon Pal to Gather'}
            title="Summon / Recall Worker Pal (R)"
          >
            <Sparkles className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${hud.palSummoned ? 'text-[#B8FFDA]' : 'text-[#52F7FF]'}`} />
            <span>{hud.palSummoned ? 'Working' : 'Summon Pal'}</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onJump();
            }}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 text-white shadow-md transition-transform active:scale-90 sm:h-10 sm:w-10"
            style={{
              backgroundColor: 'rgba(17, 30, 44, 0.78)',
              borderColor: 'rgba(255, 255, 255, 0.4)',
            }}
            aria-label="Jump"
            title="Jump (Space)"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5m0 0l-5 5m5-5l5 5" />
            </svg>
          </button>
        </div>

        <div className="flex items-end gap-2 sm:gap-2.5">
          {/* Attack / Stun Button */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onAttack();
            }}
            className="flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-white shadow-xl transition-transform active:scale-90 sm:h-17 sm:w-17"
            style={{
              backgroundColor: 'rgba(198, 84, 38, 0.9)',
              borderColor: '#FFE17D',
            }}
            aria-label="Attack / Stun"
            title="Attack / Stun (Q)"
          >
            <Swords className="h-5 w-5 text-[#FFF4CC] sm:h-6 sm:w-6" />
            <span className="mt-0.5 text-[8px] font-extrabold tracking-wide uppercase sm:text-[9px]">Attack</span>
          </button>

          {/* Throw Glowing Orb Button */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onThrowSphere();
            }}
            className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-white shadow-xl transition-transform active:scale-90 sm:h-19 sm:w-19"
            style={{
              backgroundColor: 'rgba(28, 92, 168, 0.92)',
              borderColor: '#7CEEFF',
            }}
            aria-label="Throw Orb"
            title="Throw Orb (E)"
          >
            <svg viewBox="0 0 28 28" className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true">
              <circle cx="14" cy="14" r="11" fill="#1A2533" stroke="#7CEEFF" strokeWidth="1.8" />
              <path d="M 4 14 A 10 10 0 0 1 24 14 Z" fill="#2A84F2" />
              <path d="M 4 14 A 10 10 0 0 0 24 14 Z" fill="#F4F8FC" />
              <rect x="3" y="12.6" width="22" height="2.8" fill="#17202E" />
              <circle cx="14" cy="14" r="3.4" fill="#52F7FF" />
            </svg>
            <span className="mt-0.5 text-[8px] font-extrabold tracking-wide uppercase sm:text-[9px]">Throw Orb</span>
          </button>
        </div>
      </div>
    </div>
  );
};
