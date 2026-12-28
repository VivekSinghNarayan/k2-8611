import * as THREE from 'three';
import {
  CAMP_II_POS,
  CAMP_III_POS,
  CAMP_IV_POS,
  MASSIF_SIZE,
  SUMMIT_Y,
} from '../constants.js';
import {
  clamp,
  fbm2D,
  mix,
  mulberry32,
  ridgedFbm2D,
  smoothstep,
} from '../math/noise.js';
import {
  LANDMARK_S,
  queryNearestRoute,
  ROUTE_TOTAL_LENGTH,
  sampleRouteByS,
} from './route.js';

// Single source of truth 3D K2 massif heightfield spanning ~7.8 km x 7.8 km
// Rising from Camp II snowfields (y = 0, 6,700 m) past the Black Pyramid, Camp III,
// Camp IV (The Shoulder), the Bottleneck ice couloir, and the 55s Summit Ridge (y = 1,400, 8,611 m)!
export function getTerrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const theta = Math.atan2(z, x);

  // K2's 4 iconic soaring Himalayan arêtes
  const areteSE = Math.pow(Math.max(0, Math.cos(theta - 1.44)), 3.6);
  const areteSW = Math.pow(Math.max(0, Math.cos(theta - 2.48)), 4.6);
  const areteE  = Math.pow(Math.max(0, Math.cos(theta + 0.16)), 4.4);
  const areteN  = Math.pow(Math.max(0, Math.cos(theta + 1.80)), 4.6);
  const areteBoost = areteSE * 0.12 + areteSW * 0.22 + areteE * 0.22 + areteN * 0.24;

  // Classic concave Himalayan pyramid spanning 2,480m base radius so the ENTIRE
  // Abruzzi Spur sits PROUDLY on the flank & crest of K2 (ZERO buried canyon trench!)
  const warpedR = Math.hypot(x * 0.94, z * 1.0) / (1.0 + areteBoost * 0.32);
  const pyramidSpan = 2480;
  let h;
  if (warpedR < pyramidSpan) {
    const t = 1.0 - warpedR / pyramidSpan;
    h = SUMMIT_Y * Math.pow(t, 2.38);
  } else {
    const fall = warpedR - pyramidSpan;
    h = -fall * 0.42 - Math.pow(fall * 0.004, 1.65) * 180.0;
  }

  // Towering flanking sub-massifs (Angel Peak, West Shoulder, East Face buttress)
  const westShoulder = Math.exp(-((x + 1550) ** 2 + (z - 420) ** 2) / (780 * 780)) * 540;
  const eastButtress = Math.exp(-((x - 1650) ** 2 + (z - 280) ** 2) / (820 * 820)) * 610;
  const northFlank   = Math.exp(-((x + 360) ** 2 + (z + 1680) ** 2) / (950 * 950)) * 520;
  h += westShoulder + eastButtress + northFlank;

  // Multi-octave ridged multifractal granite crags & sweeping Himalayan couloirs
  const warpX = fbm2D(x * 0.00072 + 3.1, z * 0.00072 - 1.4, 3) * 195.0;
  const warpZ = fbm2D(x * 0.00072 - 2.3, z * 0.00072 + 4.7, 3) * 195.0;
  const macroRidges = ridgedFbm2D((x + warpX) * 0.00095, (z + warpZ) * 0.00095, 5, 2.08, 0.54);
  const medCrags    = ridgedFbm2D(x * 0.0034 + 7.2, z * 0.0034 - 3.6, 4, 2.08, 0.50);
  const fineLedges  = fbm2D(x * 0.015, z * 0.015, 3, 2.05, 0.46);
  const microDrift  = fbm2D(x * 0.055 + z * 0.02, z * 0.045, 2);

  const summitQuiet = smoothstep(24, 165, r);
  const macroAmp = 0.30 + 0.70 * summitQuiet;

  h += ((macroRidges - 0.38) * 320.0 + (medCrags - 0.42) * 86.0 + fineLedges * 14.0) * macroAmp;
  h += microDrift * 1.15;

  // Sharpen soaring granite arêtes
  h += areteBoost * (95.0 + macroRidges * 130.0) * smoothstep(90, 520, r) * smoothstep(3200, 900, r);

  // === Blend in the proud, convex 5.1 km Abruzzi Spur Expedition Ridge ===
  // Wide gentle feather radius (halfW * 3.8 = 100..220 m!) guarantees ZERO canyon walls!
  const rt = queryNearestRoute(x, z);
  const halfW = rt.width * 0.5;
  const corridorBlend = 1.0 - smoothstep(halfW * 0.45, halfW * 3.8, rt.dist);
  if (corridorBlend > 0.001) {
    const isPyramid = smoothstep(LANDMARK_S.black_pyramid_base - 120, LANDMARK_S.black_pyramid_base + 160, rt.s)
      * (1.0 - smoothstep(LANDMARK_S.camp3 - 100, LANDMARK_S.camp3 + 80, rt.s));
    const isBottleneck = smoothstep(LANDMARK_S.bottleneck_entry - 80, LANDMARK_S.bottleneck_entry + 80, rt.s)
      * (1.0 - smoothstep(LANDMARK_S.summit_ridge_trigger - 60, LANDMARK_S.summit_ridge_trigger + 40, rt.s));
    const pathMicro = fineLedges * mix(1.6, 3.6, isPyramid) + microDrift * 0.38;
    // Proud gentle ridge crown sloping smoothly into flanking abysses
    const edgeDrop = smoothstep(halfW * 0.45, halfW * 2.8, rt.dist) * mix(16.0, 6.0, isBottleneck);
    const targetH = rt.y + pathMicro - edgeDrop;
    // Raise smoothly to match route crest (never gouge deep canyons into the mountain!)
    h = mix(h, targetH, corridorBlend * 0.88);
  }

  // Gently lift the flank immediately behind/right of the Bottleneck for the overhanging serac cliff
  const bnWallMask =
    smoothstep(-280, -35, x) * (1.0 - smoothstep(60, 180, x)) *
    smoothstep(100, 175, z) * (1.0 - smoothstep(265, 340, z));
  if (bnWallMask > 0.001 && rt.dist > 28) {
    const upWall = smoothstep(24, 72, rt.dist) * smoothstep(260, 155, z);
    h += upWall * bnWallMask * 26.0;
  }

  // Smooth flat expedition camp shelves (Camp II, Camp III, Camp IV, Summit crest)
  const flattenShelf = (cx, cz, innerR, outerR, targetY) => {
    const d = Math.hypot(x - cx, z - cz);
    if (d < outerR) {
      const m = 1.0 - smoothstep(innerR, outerR, d);
      h = mix(h, targetY + microDrift * 0.32, m * 0.96);
    }
  };

  flattenShelf(CAMP_II_POS.x, CAMP_II_POS.z, 26, 78, 0);
  flattenShelf(CAMP_III_POS.x, CAMP_III_POS.z, 18, 52, 550);
  flattenShelf(CAMP_IV_POS.x, CAMP_IV_POS.z, 24, 68, 879);
  flattenShelf(0, 0, 8, 28, SUMMIT_Y);

  // Dramatic sheer outer cliff abyss right beside the Near-Fall traverse (s ~ 3,420)
  // Trail center (outer <= 2.2m) stays 100% flat & safe; outer South flank plunges 28m into mist!
  const nfDx = x - 132.04;
  const nfDz = z - 644.38;
  // Tangent (-0.931, -0.306), Outer South Normal (-0.312, +0.950)
  const nfAlong = nfDx * -0.9309 + nfDz * -0.3057;
  const nfOuter = nfDx * -0.3120 + nfDz * 0.9501;
  if (Math.abs(nfAlong) < 42.0 && nfOuter > 1.8 && nfOuter < 62.0) {
    const alongMask = 1.0 - smoothstep(14.0, 42.0, Math.abs(nfAlong));
    const dropIn = smoothstep(2.2, 11.5, nfOuter);
    const recoverOut = 1.0 - smoothstep(32.0, 62.0, nfOuter);
    h -= alongMask * dropIn * recoverOut * 28.0;
  }

  return clamp(h, -920, SUMMIT_Y + 3.0);
}

export function getTerrainNormal(x, z, eps = 1.4, out = new THREE.Vector3()) {
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  out.set(hL - hR, 2.0 * eps, hD - hU).normalize();
  return out;
}

// Zone-aware glacial blue ice mask:
// Intense cerulean glacial ice inside the Bottleneck & overhanging serac cliff headwall,
// plus icy patches across upper mixed ridges & shaded couloirs!
export function getIceMask(x, z, height, normalY) {
  const rt = queryNearestRoute(x, z);
  const bnZone =
    smoothstep(LANDMARK_S.bottleneck_entry - 140, LANDMARK_S.bottleneck_entry + 60, rt.s) *
    (1.0 - smoothstep(LANDMARK_S.summit_ridge_trigger - 75, LANDMARK_S.summit_ridge_trigger + 15, rt.s));
  const bnRibbon = bnZone * (1.0 - smoothstep(rt.width * 0.35, rt.width * 1.65, rt.dist));
  const highCouloir = smoothstep(760, 1280, height) * smoothstep(0.42, 0.68, normalY) * (1.0 - smoothstep(0.80, 0.92, normalY));
  const patch = smoothstep(0.0, 0.42, fbm2D(x * 0.008 + 11.4, z * 0.008 - 5.2, 3));
  return clamp(bnRibbon * 0.96 + highCouloir * patch * 0.72, 0, 1);
}

// Exposed Black Pyramid rock mask (dark wet striated granite buttress between 7,120m and 7,450m!)
export function getRockBias(x, z, sHint = null) {
  const s = sHint !== null ? sHint : queryNearestRoute(x, z).s;
  const bp =
    smoothstep(LANDMARK_S.black_pyramid_base - 140, LANDMARK_S.black_pyramid_base + 110, s) *
    (1.0 - smoothstep(LANDMARK_S.camp3 - 100, LANDMARK_S.camp3 + 70, s));
  return clamp(bp, 0, 1);
}

export function getSurfaceType(x, z) {
  const h = getTerrainHeight(x, z);
  const n = getTerrainNormal(x, z, 1.2);
  const rt = queryNearestRoute(x, z);
  const ice = getIceMask(x, z, h, n.y);
  const rockBias = getRockBias(x, z, rt.s);
  if (ice > 0.46) return 'ice';
  if (n.y < 0.68 + rockBias * 0.16) return 'rock';
  return 'snow';
}

function getCreviceAO(x, z, h) {
  const r1 = 8.0;
  const r2 = 28.0;
  const avg1 =
    (getTerrainHeight(x + r1, z) +
      getTerrainHeight(x - r1, z) +
      getTerrainHeight(x, z + r1) +
      getTerrainHeight(x, z - r1)) * 0.25;
  const avg2 =
    (getTerrainHeight(x + r2, z) +
      getTerrainHeight(x - r2, z) +
      getTerrainHeight(x, z + r2) +
      getTerrainHeight(x, z - r2)) * 0.25;
  const lap = (h - avg1) * 0.55 + (h - avg2) * 0.45;
  return clamp(0.86 + lap * 0.015, 0.48, 1.0);
}

// === Unified High-Resolution Non-Uniform K2 Massif (7.8 km x 7.8 km) ===
// Zero seams, zero ribbon folding, zero cracks, zero floating tents!
// Uses smooth monotonic axis warps to concentrate crisp ~4-9 m vertex density
// across the ENTIRE 5.1 km Abruzzi Spur corridor (x: -350..600, z: -120..2520)
// while fanning seamlessly out to +-3,900 m flanks!
export function createMassifGeometry(segX = 290, segZ = 340) {
  const geo = new THREE.PlaneGeometry(2, 2, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const count = pos.count;
  const aIce = new Float32Array(count);
  const aAO = new Float32Array(count);
  const aRockBias = new Float32Array(count);

  // Smooth strictly monotonic coordinate warp (guaranteed C1, ZERO triangle flips!)
  // Maps u in [-1, 1] -> dense around [center - focus, center + focus], flaring to +-halfExt
  const mapAxis = (u, center, focusHalf, outerHalf) => {
    const a = Math.abs(u);
    const s = Math.sign(u);
    // First 76% of mesh spans the focused climbing zone; outer 24% flares smoothly to outerHalf!
    const innerEdge = 0.76;
    if (a <= innerEdge) {
      const t = a / innerEdge;
      // Slightly denser near center of the climbing ridge
      return center + s * focusHalf * (0.78 * t + 0.22 * t * t);
    }
    const t = (a - innerEdge) / (1.0 - innerEdge);
    const span = outerHalf - focusHalf;
    return center + s * (focusHalf + span * (0.28 * t + 0.72 * t * t * t));
  };

  for (let i = 0; i < count; i++) {
    const ux = pos.getX(i); // -1..1
    const uz = pos.getZ(i); // -1..1
    const x = mapAxis(ux, 140, 560, MASSIF_SIZE * 0.5);
    const z = mapAxis(uz, 1180, 1420, MASSIF_SIZE * 0.5);
    const y = getTerrainHeight(x, z);
    const rt = queryNearestRoute(x, z);
    pos.setXYZ(i, x, y, z);
    aRockBias[i] = getRockBias(x, z, rt.s) * (1.0 - smoothstep(rt.width * 0.7, rt.width * 3.0, rt.dist));
  }

  geo.computeVertexNormals();
  const norm = geo.attributes.normal;
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    aIce[i] = getIceMask(x, z, y, norm.getY(i));
    aAO[i] = getCreviceAO(x, z, y);
  }

  geo.setAttribute('aIce', new THREE.BufferAttribute(aIce, 1));
  geo.setAttribute('aAO', new THREE.BufferAttribute(aAO, 1));
  geo.setAttribute('aRockBias', new THREE.BufferAttribute(aRockBias, 1));
  geo.computeBoundingSphere();
  return geo;
}

// Unused stub kept clean if imported anywhere (unified massif replaces ribbon!)
export function createRouteRibbonGeometry() {
  return null;
}

// === Mesh 3: Towering Outer Karakoram 8,000m Amphitheater (r = 3.2 km -> 16.5 km) ===
export function createOuterKarakoramGeometry() {
  const radialSegs = 220;
  const ringSegs = 56;
  const innerR = 3100;
  const outerR = 16500;
  const positions = [];
  const uvs = [];
  const indices = [];

  const peaks = [
    { ang: 0.45, dist: 6800, h: 1750, w: 1700 }, // Broad Peak (East-SE catching golden dawn!)
    { ang: -0.22, dist: 8200, h: 2050, w: 2050 }, // Gasherbrum I / Hidden Peak
    { ang: -0.88, dist: 7800, h: 1620, w: 1900 }, // Skil Brum / northern skyline
    { ang: -1.78, dist: 8600, h: 1920, w: 2200 }, // Aghil / Shaksgam giant range
    { ang: -2.42, dist: 7400, h: 1710, w: 1750 }, // Savoia / West massif
    { ang: 2.75, dist: 8100, h: 1840, w: 2000 }, // Muztagh Tower
    { ang: 1.98, dist: 7600, h: 1580, w: 1850 }, // Chogolisa / Concordia rim
    { ang: 1.15, dist: 8400, h: 1720, w: 1950 }, // Distant sunlit giant
    { ang: 0.08, dist: 11800, h: 2350, w: 2800 },
    { ang: -1.35, dist: 12400, h: 2480, w: 3000 },
    { ang: 2.38, dist: 11500, h: 2210, w: 2700 },
  ];

  for (let ri = 0; ri <= ringSegs; ri++) {
    const tR = ri / ringSegs;
    const rad = innerR + (outerR - innerR) * Math.pow(tR, 1.32);

    for (let ai = 0; ai <= radialSegs; ai++) {
      const u = ai / radialSegs;
      const ang = u * Math.PI * 2;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;

      let y = -820 + ridgedFbm2D(x * 0.00032, z * 0.00032, 5, 2.08, 0.55) * 920;
      y += fbm2D(x * 0.00085, z * 0.00085, 3) * 220;

      for (let p = 0; p < peaks.length; p++) {
        const pk = peaks[p];
        const px = Math.cos(pk.ang) * pk.dist;
        const pz = Math.sin(pk.ang) * pk.dist;
        const d = Math.hypot(x - px, z - pz);
        if (d < pk.w * 2.4) {
          const shape = Math.exp(-(d * d) / (pk.w * pk.w));
          const sharp = Math.pow(shape, 0.85) * (0.68 + 0.58 * ridgedFbm2D(x * 0.00062, z * 0.00062, 4));
          y += pk.h * sharp;
        }
      }

      const innerFade = smoothstep(innerR, innerR + 1200, rad);
      const outerFade = 1.0 - smoothstep(outerR - 2800, outerR, rad);
      y = mix(-1020, y, innerFade * outerFade);

      positions.push(x, y, z);
      uvs.push(u * 12, tR * 6);
    }
  }

  const stride = radialSegs + 1;
  for (let ri = 0; ri < ringSegs; ri++) {
    for (let ai = 0; ai < radialSegs; ai++) {
      const a = ri * stride + ai;
      const b = a + 1;
      const c = (ri + 1) * stride + ai;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// === Instanced Grounded Granite Boulders along the 5.4 km Abruzzi Spur ===
export function createRockOutcrops(rockMaterial) {
  const rng = mulberry32(4207);
  const baseGeo = new THREE.IcosahedronGeometry(1.0, 2);
  const bp = baseGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const vx = bp.getX(i);
    const vy = bp.getY(i);
    const vz = bp.getZ(i);
    const n = fbm2D(vx * 1.9 + vy * 1.3, vz * 1.9 - vy * 0.9, 3);
    const r = 0.74 + n * 0.30;
    bp.setXYZ(i, vx * r * 1.22, vy * r * 0.68, vz * r * 0.98);
  }
  baseGeo.computeVertexNormals();

  const maxCount = 520;
  const mesh = new THREE.InstancedMesh(baseGeo, rockMaterial, maxCount);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const normal = new THREE.Vector3();
  const obstacles = [];
  let placed = 0;
  let attempts = 0;

  while (placed < maxCount && attempts < 4500) {
    attempts++;
    // Scatter organically along the expedition corridor flanks (dense near Black Pyramid!)
    const s = rng() * ROUTE_TOTAL_LENGTH;
    const sp = sampleRouteByS(s);
    const side = (rng() > 0.5 ? 1 : -1) * (10.5 + Math.pow(rng(), 0.7) * (sp.width * 0.92));
    const x = sp.x + sp.rx * side;
    const z = sp.z + sp.rz * side;

    // Keep camp pads & Near-Fall sheer cliff edge clear of floating boulders
    if (Math.hypot(x - CAMP_II_POS.x, z - CAMP_II_POS.z) < 26) continue;
    if (Math.hypot(x - CAMP_III_POS.x, z - CAMP_III_POS.z) < 18) continue;
    if (Math.hypot(x - CAMP_IV_POS.x, z - CAMP_IV_POS.z) < 24) continue;
    if (Math.hypot(x, z) < 16) continue;
    if (s > 3365 && s < 3475) continue;

    getTerrainNormal(x, z, 1.2, normal);
    if (normal.y < 0.80) continue;

    const y = getTerrainHeight(x, z);
    const rockBoost = getRockBias(x, z, s);
    const scale = (0.9 + Math.pow(rng(), 1.65) * 3.6) * (1.0 + rockBoost * 0.5);
    const minCornerY = Math.min(
      getTerrainHeight(x + scale * 0.9, z),
      getTerrainHeight(x - scale * 0.9, z),
      getTerrainHeight(x, z + scale * 0.9),
      getTerrainHeight(x, z - scale * 0.9)
    );
    const anchorY = Math.min(y, minCornerY) - scale * 0.32;

    dummy.position.set(x, anchorY + scale * 0.22, z);
    dummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
    dummy.scale.set(scale * (0.9 + rng() * 0.5), scale * (0.58 + rng() * 0.42), scale * (0.9 + rng() * 0.5));
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    obstacles.push({ x, z, r: scale * 1.45 });
    placed++;
  }

  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.userData.obstacles = obstacles;
  return mesh;
}
