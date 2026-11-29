export type GamePhase = 'title' | 'playing' | 'paused';
export type CameraMode = 'third' | 'first';
export type PalSpeciesId = 'lambpuff' | 'sparkit' | 'penglet' | 'ignisaur';
export type BuildStructureType = 'campfire' | 'workbench';

export const BUILD_COSTS: Record<BuildStructureType, { wood: number; stone: number; label: string }> = {
  campfire: { wood: 4, stone: 3, label: 'Campfire' },
  workbench: { wood: 6, stone: 4, label: 'Workbench' },
};

export interface PalSpeciesMeta {
  id: PalSpeciesId;
  name: string;
  element: 'Neutral' | 'Grass' | 'Ice' | 'Fire';
  accentHex: string;
  tagline: string;
}

export const PAL_SPECIES: Record<PalSpeciesId, PalSpeciesMeta> = {
  lambpuff: {
    id: 'lambpuff',
    name: 'Lambpuff',
    element: 'Neutral',
    accentHex: '#F7EFE0',
    tagline: 'Cloud-soft meadow grazer that rolls down sunlit slopes.',
  },
  sparkit: {
    id: 'sparkit',
    name: 'Sparkit',
    element: 'Grass',
    accentHex: '#4CD98A',
    tagline: 'Agile woodland kit whose leaf-crest shimmers near Paldium.',
  },
  penglet: {
    id: 'penglet',
    name: 'Penglet',
    element: 'Ice',
    accentHex: '#4DA6FF',
    tagline: 'Plucky azure diver that waddles briskly across highland crests.',
  },
  ignisaur: {
    id: 'ignisaur',
    name: 'Ignisaur',
    element: 'Fire',
    accentHex: '#FF6B4A',
    tagline: 'Fierce miniature drake sporting a glowing ember tail crystal.',
  },
};

export interface PartySlot {
  uid: string;
  species: PalSpeciesId;
  hp: number;
  maxHp: number;
  level: number;
}

export interface FloatingNameplate {
  visible: boolean;
  x: number;
  y: number;
  name: string;
  hpRatio: number;
  stunned: boolean;
  weakened: boolean;
  accentHex: string;
}

export interface HudSnapshot {
  fps: number;
  palsCaught: number;
  spheresRemaining: number;
  paldiumShards: number;
  wood: number;
  stone: number;
  campfiresBuilt: number;
  workbenchesBuilt: number;
  palSummoned: boolean;
  discoveredSpecies: PalSpeciesId[];
  speciesCounts: Record<PalSpeciesId, number>;
  party: (PartySlot | null)[];
  activePartyIndex: number;
  companionSpecies: PalSpeciesId | null;
  hintBanner: {
    title: string;
    subtitle: string;
    accentHex: string;
    timestamp: number;
  } | null;
}
