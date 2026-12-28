// Deterministic seeded 2D/3D noise & fractal Brownian motion (FBM) utilities.
// Shared across terrain sculpting, prop placement, and procedural PBR generation.

const PERM = new Uint8Array(512);
const GRAD2 = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

(function seedPerm(seed = 8611) {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = seed >>> 0;
  for (let i = 255; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
})();

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(x, min, max) {
  return x < min ? min : x > max ? max : x;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mix(a, b, t) {
  return a + (b - a) * t;
}

// 2D Perlin-style gradient noise returning approximately [-1, 1]
export function noise2D(x, y) {
  const xi = Math.floor(x) & 255;
  const yi = Math.floor(y) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const u = fade(xf);
  const v = fade(yf);

  const aa = PERM[PERM[xi] + yi] & 7;
  const ab = PERM[PERM[xi] + yi + 1] & 7;
  const ba = PERM[PERM[xi + 1] + yi] & 7;
  const bb = PERM[PERM[xi + 1] + yi + 1] & 7;

  const gaa = GRAD2[aa];
  const gab = GRAD2[ab];
  const gba = GRAD2[ba];
  const gbb = GRAD2[bb];

  const x1 = lerp(gaa[0] * xf + gaa[1] * yf, gba[0] * (xf - 1) + gba[1] * yf, u);
  const x2 = lerp(gab[0] * xf + gab[1] * (yf - 1), gbb[0] * (xf - 1) + gbb[1] * (yf - 1), u);
  return lerp(x1, x2, v);
}

// Periodic 2D gradient noise for seamless tileable textures
export function periodicNoise2D(x, y, period) {
  const p = Math.max(1, Math.round(period));
  const xi = ((Math.floor(x) % p) + p) % p;
  const yi = ((Math.floor(y) % p) + p) % p;
  const xi1 = (xi + 1) % p;
  const yi1 = (yi + 1) % p;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const u = fade(xf);
  const v = fade(yf);

  const aa = PERM[PERM[xi & 255] + (yi & 255)] & 7;
  const ab = PERM[PERM[xi & 255] + (yi1 & 255)] & 7;
  const ba = PERM[PERM[xi1 & 255] + (yi & 255)] & 7;
  const bb = PERM[PERM[xi1 & 255] + (yi1 & 255)] & 7;

  const gaa = GRAD2[aa];
  const gab = GRAD2[ab];
  const gba = GRAD2[ba];
  const gbb = GRAD2[bb];

  const x1 = lerp(gaa[0] * xf + gaa[1] * yf, gba[0] * (xf - 1) + gba[1] * yf, u);
  const x2 = lerp(gab[0] * xf + gab[1] * (yf - 1), gbb[0] * (xf - 1) + gbb[1] * (yf - 1), u);
  return lerp(x1, x2, v);
}

export function fbm2D(x, y, octaves = 5, lacunarity = 2.04, gain = 0.5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2D(x * freq, y * freq);
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
    // Slight rotation per octave eliminates axial grid artifacts
    const nx = x * 0.866 - y * 0.5;
    const ny = x * 0.5 + y * 0.866;
    x = nx;
    y = ny;
  }
  return sum / norm;
}

// Ridged multifractal noise [0, 1] for razor-sharp Himalayan arêtes & couloirs
export function ridgedFbm2D(x, y, octaves = 5, lacunarity = 2.08, gain = 0.52) {
  let sum = 0;
  let weight = 1.0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(noise2D(x * freq, y * freq));
    n = n * n * weight;
    weight = clamp(n * 1.9, 0.15, 1.0);
    sum += n * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
    const nx = x * 0.8 - y * 0.6;
    const ny = x * 0.6 + y * 0.8;
    x = nx;
    y = ny;
  }
  return sum / norm;
}

export function periodicFbm2D(x, y, basePeriod, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * periodicNoise2D(x * freq, y * freq, basePeriod * freq);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

export function periodicRidged2D(x, y, basePeriod, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const r = 1.0 - Math.abs(periodicNoise2D(x * freq, y * freq, basePeriod * freq));
    sum += r * r * amp;
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

// Fast deterministic PRNG for prop scattering
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
