import * as THREE from 'three';
import {
  clamp,
  periodicFbm2D,
  periodicRidged2D,
} from '../math/noise.js';

function heightToNormalData(heights, size, strength = 3.5) {
  const data = new Uint8Array(size * size * 4);
  const idx = (x, y) => ((y + size) % size) * size + ((x + size) % size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = heights[idx(x - 1, y - 1)];
      const t = heights[idx(x, y - 1)];
      const tr = heights[idx(x + 1, y - 1)];
      const l = heights[idx(x - 1, y)];
      const r = heights[idx(x + 1, y)];
      const bl = heights[idx(x - 1, y + 1)];
      const b = heights[idx(x, y + 1)];
      const br = heights[idx(x + 1, y + 1)];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const o = (y * size + x) * 4;
      data[o] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  }
  return data;
}

function makeTexture(data, size, isSRGB = false) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function smoothstepLike(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createGraniteSet(size = 512) {
  const heights = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const warp = periodicFbm2D(u * 4, v * 4, 4, 3) * 0.17;
      const strata = Math.sin((v * 12.0 + warp * 9.0) * Math.PI * 2) * 0.5 + 0.5;
      const gneissBand = Math.sin((v * 28.0 + warp * 14.0) * Math.PI * 2) * 0.5 + 0.5;
      const macro = periodicFbm2D(u * 5, v * 5, 5, 4) * 0.5 + 0.5;
      const ridge = periodicRidged2D(u * 8 + warp, v * 8, 8, 3);
      const cracks = Math.pow(clamp(1.0 - Math.abs(periodicFbm2D(u * 11, v * 11, 11, 3)) * 4.2, 0, 1), 2.5);
      const grain = periodicFbm2D(u * 34, v * 34, 34, 2) * 0.5 + 0.5;
      const frostLedge = smoothstepLike(0.66, 0.90, strata * (0.45 + 0.55 * macro)) * (1.0 - cracks * 0.6);

      const h = clamp(macro * 0.36 + ridge * 0.28 + strata * 0.11 + gneissBand * 0.06 + grain * 0.17 - cracks * 0.38, 0, 1);
      heights[y * size + x] = h;

      const quartz = clamp((grain - 0.64) * 3.0, 0, 1) * 0.24;
      const wetStreak = clamp(Math.sin((u * 8.0 + warp * 6.5) * Math.PI * 2) * 0.5 + 0.5, 0, 1);
      const iceGlaze = smoothstepLike(0.68, 0.93, wetStreak * (0.42 + 0.58 * macro));

      const baseLum = 0.12 + h * 0.21 - cracks * 0.10 + quartz * 0.20 + gneissBand * 0.03;
      let r = clamp(baseLum * 0.88 + strata * 0.02 + quartz * 0.03, 0.04, 0.72);
      let g = clamp(baseLum * 0.95 + strata * 0.025 + iceGlaze * 0.06 + quartz * 0.03, 0.05, 0.76);
      let b = clamp(baseLum * 1.13 + strata * 0.035 + iceGlaze * 0.12 + quartz * 0.04, 0.07, 0.84);
      // Frost-dusted horizontal rock ledges
      r = r * (1.0 - frostLedge * 0.55) + 0.72 * frostLedge * 0.55;
      g = g * (1.0 - frostLedge * 0.55) + 0.80 * frostLedge * 0.55;
      b = b * (1.0 - frostLedge * 0.55) + 0.92 * frostLedge * 0.55;

      const o = (y * size + x) * 4;
      albedo[o] = Math.round(r * 255);
      albedo[o + 1] = Math.round(g * 255);
      albedo[o + 2] = Math.round(b * 255);
      albedo[o + 3] = 255;

      const rough = clamp(0.88 - h * 0.16 - iceGlaze * 0.48 + cracks * 0.10 + frostLedge * 0.06, 0.20, 0.96);
      const rv = Math.round(rough * 255);
      roughness[o] = rv;
      roughness[o + 1] = rv;
      roughness[o + 2] = rv;
      roughness[o + 3] = 255;
    }
  }

  return {
    albedo: makeTexture(albedo, size, true),
    normal: makeTexture(heightToNormalData(heights, size, 5.2), size, false),
    roughness: makeTexture(roughness, size, false),
  };
}

function createSnowSet(size = 512) {
  const heights = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const warpX = periodicFbm2D(u * 3 + 1.2, v * 3 - 0.7, 3, 3) * 0.28;
      const warpY = periodicFbm2D(u * 3 - 2.1, v * 3 + 1.4, 3, 3) * 0.28;
      const pillow = periodicFbm2D((u + warpX) * 4, (v + warpY) * 2.5, 4, 3) * 0.5 + 0.5;
      // Asymmetric wind-sculpted sastrugi wave ridges!
      const wavePhase = ((u * 4.0 + v * 2.0 + warpX * 5.2) % 1 + 1) % 1;
      const sastrugiWave = Math.pow(wavePhase, 0.65) * Math.pow(1.0 - wavePhase, 1.8) * 3.1;
      const softSastrugi = periodicFbm2D(u * 7 + warpX, v * 4 + warpY * 0.5, 7, 3) * 0.5 + 0.5;
      const micro = periodicFbm2D(u * 38, v * 38, 38, 2) * 0.5 + 0.5;
      // Micro-crystalline ice glitter specks
      const glint = clamp((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1, 0, 1);
      const glitter = glint > 0.992 ? 0.16 : 0.0;

      const h = clamp(pillow * 0.40 + softSastrugi * 0.26 + sastrugiWave * 0.18 + micro * 0.16, 0, 1);
      heights[y * size + x] = h;

      // Soft blue subsurface tint deep inside sastrugi troughs vs crisp sunlit crests!
      const trough = clamp(1.0 - h * 1.15, 0, 1);
      const lum = 0.78 + h * 0.13 + glitter;
      const o = (y * size + x) * 4;
      albedo[o] = Math.round(clamp(lum * (0.94 - trough * 0.11), 0, 1) * 255);
      albedo[o + 1] = Math.round(clamp(lum * (0.97 - trough * 0.05), 0, 1) * 255);
      albedo[o + 2] = Math.round(clamp(lum * (1.02 + trough * 0.05), 0, 1) * 255);
      albedo[o + 3] = 255;

      const rough = clamp(0.84 - softSastrugi * 0.10 - glitter * 2.8 + (1.0 - micro) * 0.09, 0.28, 0.95);
      const rv = Math.round(rough * 255);
      roughness[o] = rv;
      roughness[o + 1] = rv;
      roughness[o + 2] = rv;
      roughness[o + 3] = 255;
    }
  }

  return {
    albedo: makeTexture(albedo, size, true),
    normal: makeTexture(heightToNormalData(heights, size, 1.55), size, false),
    roughness: makeTexture(roughness, size, false),
  };
}

function createIceSet(size = 512) {
  const heights = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const warp = periodicFbm2D(u * 4, v * 4, 4, 3) * 0.22;
      const flow = periodicRidged2D(u * 5 + warp, v * 7, 7, 3);
      const strata = Math.sin((v * 11.0 + warp * 6.0) * Math.PI * 2) * 0.5 + 0.5;
      const deepIndigoBand = smoothstepLike(0.55, 0.92, Math.sin((v * 5.0 - warp * 3.0) * Math.PI * 2) * 0.5 + 0.5);
      const frost = clamp(periodicFbm2D(u * 10, v * 10, 10, 3) * 0.5 + 0.5, 0, 1);
      const fracture = Math.pow(
        clamp(1.0 - Math.abs(periodicFbm2D(u * 8 + 1.7, v * 8 - 0.8, 8, 3)) * 5.2, 0, 1),
        2.0
      );

      const h = clamp(flow * 0.36 + strata * 0.20 + frost * 0.20 + fracture * 0.32, 0, 1);
      heights[y * size + x] = h;

      // Deep translucent turquoise-indigo striations with bright frosted fracture fissures!
      const frostAmt = clamp(fracture * 0.90 + Math.max(0, frost - 0.52) * 1.10, 0, 1);
      const r = clamp(0.11 + strata * 0.11 - deepIndigoBand * 0.05 + frostAmt * 0.62, 0.06, 0.92);
      const g = clamp(0.42 + flow * 0.24 - deepIndigoBand * 0.12 + frostAmt * 0.42, 0.20, 0.96);
      const b = clamp(0.68 + flow * 0.20 + deepIndigoBand * 0.08 + frostAmt * 0.22, 0.48, 0.99);

      const o = (y * size + x) * 4;
      albedo[o] = Math.round(r * 255);
      albedo[o + 1] = Math.round(g * 255);
      albedo[o + 2] = Math.round(b * 255);
      albedo[o + 3] = 255;

      // Crisp low-roughness glacial specular sheen on clear turquoise ice vs frosted cracks
      const rough = clamp(0.16 + frostAmt * 0.56 + (1.0 - flow) * 0.10, 0.13, 0.84);
      const rv = Math.round(rough * 255);
      roughness[o] = rv;
      roughness[o + 1] = rv;
      roughness[o + 2] = rv;
      roughness[o + 3] = 255;
    }
  }

  return {
    albedo: makeTexture(albedo, size, true),
    normal: makeTexture(heightToNormalData(heights, size, 2.2), size, false),
    roughness: makeTexture(roughness, size, false),
  };
}

export function createProceduralTextures() {
  return {
    granite: createGraniteSet(768),
    snow: createSnowSet(768),
    ice: createIceSet(768),
  };
}
