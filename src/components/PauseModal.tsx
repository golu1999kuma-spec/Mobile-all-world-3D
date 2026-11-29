import React from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { HudSnapshot, PAL_SPECIES, PalSpeciesId } from '../game/types';

interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onReset: () => void;
  onSelectCompanion: (species: PalSpeciesId) => void;
}

const SPECIES_ORDER: PalSpeciesId[] = ['lambpuff', 'sparkit', 'penglet', 'ignisaur'];

export const PauseModal: React.FC<PauseModalProps> = ({
  hud,
  onResume,
  onReset,
  onSelectCompanion,
}) => {
  return (
    <div
      className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(10, 20, 30, 0.72)' }}
    >
      <div
        className="w-full max-w-xl rounded-2xl border p-5 text-white shadow-2xl sm:p-6"
        style={{
          backgroundColor: 'rgba(18, 32, 46, 0.96)',
          borderColor: 'rgba(130, 224, 255, 0.35)',
        }}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-black tracking-wide text-[#FFE17D]">PALDECK &amp; CAMP</h2>
            <p className="text-xs text-[#a9cadf]">
              Tap any discovered Pal to call it as your active companion.
            </p>
          </div>
          <div className="text-right text-xs font-bold text-[#8FE4FF] tabular-nums">
            <div>{hud.palsCaught} Total Caught</div>
            <div className="text-[#a9cadf]">{hud.paldiumShards} Paldium Shards</div>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2.5">
          {SPECIES_ORDER.map((id) => {
            const meta = PAL_SPECIES[id];
            const found = hud.discoveredSpecies.includes(id);
            const isComp = hud.companionSpecies === id;
            const count = hud.speciesCounts[id] || 0;

            return (
              <button
                key={id}
                type="button"
                disabled={!found}
                onClick={() => found && onSelectCompanion(id)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  found ? 'cursor-pointer hover:bg-white/10' : 'cursor-default opacity-50'
                }`}
                style={{
                  backgroundColor: isComp ? 'rgba(42, 132, 242, 0.25)' : 'rgba(255, 255, 255, 0.04)',
                  borderColor: isComp ? '#52F7FF' : 'rgba(255, 255, 255, 0.14)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold" style={{ color: found ? meta.accentHex : '#94a3b8' }}>
                    {found ? meta.name : '???'}
                  </span>
                  <span className="rounded-md bg-black/30 px-1.5 py-0.5 text-[10px] font-bold text-[#cde6f5] tabular-nums">
                    {found ? `x${count}` : meta.element}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#bdd5e6]">
                  {found ? meta.tagline : 'Explore the valley to spot and catch this species.'}
                </p>
                {isComp && (
                  <div className="mt-1.5 text-[10px] font-extrabold tracking-wider text-[#52F7FF] uppercase">
                    Active Companion
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onReset}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold text-[#d5e8f7] transition-colors hover:bg-white/10"
            style={{ borderColor: 'rgba(255, 255, 255, 0.2)' }}
          >
            <RotateCcw className="h-4 w-4" />
            <span>New Valley</span>
          </button>
          <button
            type="button"
            onClick={onResume}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold text-[#0e2032] shadow-md transition-transform active:scale-95"
            style={{ backgroundColor: '#52F7FF' }}
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Resume</span>
          </button>
        </div>
      </div>
    </div>
  );
};
