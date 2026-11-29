// Deterministic zero-allocation 2D procedural noise & terrain height functions

const PERM = new Uint8Array(512);
const GRAD2: ReadonlyArray<[number, number]> = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

(function initPerm() {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let seed = 133742;
  for (let i = 255; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) {
    PERM[i] = p[i & 255];
  }
})();

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function noise2D(x: number, y: number): number {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const u = fade(xf);
  const v = fade(yf);

  const aa = PERM[PERM[X] + Y] & 7;
  const ab = PERM[PERM[X] + Y + 1] & 7;
  const ba = PERM[PERM[X + 1] + Y] & 7;
  const bb = PERM[PERM[X + 1] + Y + 1] & 7;

  const gAA = GRAD2[aa];
  const gBA = GRAD2[ba];
  const gAB = GRAD2[ab];
  const gBB = GRAD2[bb];

  const x1 = lerp(gAA[0] * xf + gAA[1] * yf, gBA[0] * (xf - 1) + gBA[1] * yf, u);
  const x2 = lerp(
    gAB[0] * xf + gAB[1] * (yf - 1),
    gBB[0] * (xf - 1) + gBB[1] * (yf - 1),
    u,
  );
  return lerp(x1, x2, v);
}

export function fbm2D(x: number, y: number, octaves = 3): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2D(x * freq, y * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return value / norm;
}

/**
 * Analytic ground height at world (x, z).
 * Smooth rolling Palworld-like sunlit meadows with gentle ridges and a flat spawn clearing.
 */
export function getTerrainHeight(x: number, z: number): number {
  const broad = fbm2D(x * 0.014, z * 0.014, 3) * 9.5;
  const ridgeRaw = 1 - Math.abs(noise2D(x * 0.0085 + 17.3, z * 0.0085 - 9.1));
  const ridges = ridgeRaw * ridgeRaw * 5.2 - 1.5;
  const detail = noise2D(x * 0.055, z * 0.055) * 0.85;

  let h = broad + ridges + detail;

  // Keep spawn area gentle and inviting
  const distSq = x * x + z * z;
  if (distSq < 900) {
    const t = Math.min(1, distSq / 900);
    const smoothT = t * t * (3 - 2 * t);
    h = lerp(1.2, h, smoothT);
  }
  return h;
}

/**
 * Biome moisture/warmth value in [-1, 1] for subtle terrain & foliage tinting.
 */
export function getBiomeValue(x: number, z: number): number {
  return fbm2D(x * 0.009 + 41.2, z * 0.009 - 23.7, 2);
}

/**
 * Fast deterministic pseudo-random generator for chunk seeding.
 */
export function createChunkRng(cx: number, cz: number): () => number {
  let s = ((cx * 73856093) ^ (cz * 19349663) ^ 0x9e3779b9) >>> 0;
  if (s === 0) s = 123456789;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
