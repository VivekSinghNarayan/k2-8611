import {
  ROUTE_CONTROL_POINTS,
  SUMMIT_RIDGE_LENGTH,
} from '../constants.js';
import { clamp, mix } from '../math/noise.js';

// Exact Catmull-Rom 3D spline with dense arc-length lookup table!
// Single source of truth for:
// - Route terrain ribbon mesh
// - Massif corridor carving / blending
// - Exact landmark placement (Camp II, Black Pyramid, Camp III, Camp IV, Bottleneck, 55s Trigger, Summit)
// - Fixed ropes, marker wands, prayer flags, cairns
// - Hidden debug teleports (keys 1-5, 9, 0)

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

const SAMPLES_PER_SEG = 48;
const rawSamples = [];
const nPts = ROUTE_CONTROL_POINTS.length;

for (let i = 0; i < nPts - 1; i++) {
  const p0 = ROUTE_CONTROL_POINTS[Math.max(0, i - 1)];
  const p1 = ROUTE_CONTROL_POINTS[i];
  const p2 = ROUTE_CONTROL_POINTS[i + 1];
  const p3 = ROUTE_CONTROL_POINTS[Math.min(nPts - 1, i + 2)];
  const steps = i === nPts - 2 ? SAMPLES_PER_SEG + 1 : SAMPLES_PER_SEG;
  for (let s = 0; s < steps; s++) {
    const t = s / SAMPLES_PER_SEG;
    const x = catmullRom(p0.x, p1.x, p2.x, p3.x, t);
    const y = catmullRom(p0.y, p1.y, p2.y, p3.y, t);
    const z = catmullRom(p0.z, p1.z, p2.z, p3.z, t);
    const width = mix(p1.width, p2.width, t);
    const idxFloat = i + t;
    rawSamples.push({ x, y, z, width, idxFloat, s: 0 });
  }
}

// Compute exact 3D cumulative arc length
let totalLength = 0;
rawSamples[0].s = 0;
for (let i = 1; i < rawSamples.length; i++) {
  const a = rawSamples[i - 1];
  const b = rawSamples[i];
  totalLength += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  b.s = totalLength;
}

export const ROUTE_TOTAL_LENGTH = totalLength;

// Exact arc length `s` where each tagged landmark sits
export const LANDMARK_S = {};
for (let i = 0; i < ROUTE_CONTROL_POINTS.length; i++) {
  const tag = ROUTE_CONTROL_POINTS[i].tag;
  const targetSample = rawSamples[Math.min(rawSamples.length - 1, i * SAMPLES_PER_SEG)];
  LANDMARK_S[tag] = targetSample.s;
}

// Precision 55-second trigger point measured BACKWARD exactly SUMMIT_RIDGE_LENGTH (187.0 units)
// from the 8,611 m summit cairn!
export const WARMTH_TRIGGER_S = Math.max(0, ROUTE_TOTAL_LENGTH - SUMMIT_RIDGE_LENGTH);

// Heavy Cloud-Fog Whiteout Belt between Camp III (2,696.5) and The Shoulder / Camp IV (3,991.0)
export const CLOUD_BELT_START_S = (LANDMARK_S.camp3 ?? 2697) + 125; // ~2,822
export const CLOUD_BELT_END_S = (LANDMARK_S.camp4 ?? 3991) - 61; // ~3,930 (clears right at Shoulder!)

// Near-Fall, Rope Rescue & Exhausted Breakdown cutscene trigger: narrow exposed traverse in upper cloud-fog!
export const NEARFALL_TRIGGER_S = 3420;

// Mid-mountain dreiton.mp3 trigger: pushing out of the cloud-fog belt onto The Shoulder overlooking cloud sea
export const DREITON_TRIGGER_S = CLOUD_BELT_END_S; // ~3,930

// Smooth 0..1 heavy whiteout density factor across the mid-mountain cloud belt
export function getCloudBeltDensity(s) {
  const enter = THREE_SMOOTH(CLOUD_BELT_START_S, CLOUD_BELT_START_S + 260, s);
  const exit = 1.0 - THREE_SMOOTH(CLOUD_BELT_END_S - 190, CLOUD_BELT_END_S + 15, s);
  return enter * exit;
}
function THREE_SMOOTH(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(0.001, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Mid-stage "Regret" cutscene trigger: harsh wind transition above Camp IV before the Bottleneck
export const REGRET_TRIGGER_S = (LANDMARK_S.camp4 ?? 3991) + 95;

// Death Zone (8,000 m) story milestone crossing just above Regret before Bottleneck
export const DEATH_ZONE_S = 4140;

// Bottleneck Serac Dread cutscene trigger: entering the narrow couloir beneath overhanging ice
export const SERAC_TRIGGER_S = (LANDMARK_S.bottleneck_entry ?? 4335) + 38;

// Binary-search arc-length lookup returning { x, y, z, width, s, u, tx, ty, tz, rx, rz }
export function sampleRouteByS(sQuery) {
  const s = clamp(sQuery, 0, ROUTE_TOTAL_LENGTH);
  let lo = 0;
  let hi = rawSamples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (rawSamples[mid].s < s) lo = mid;
    else hi = mid;
  }
  const a = rawSamples[lo];
  const b = rawSamples[hi];
  const span = b.s - a.s || 1;
  const t = clamp((s - a.s) / span, 0, 1);

  const x = mix(a.x, b.x, t);
  const y = mix(a.y, b.y, t);
  const z = mix(a.z, b.z, t);
  const width = mix(a.width, b.width, t);

  // Tangent & horizontal right-hand normal
  const tdx = b.x - a.x;
  const tdy = b.y - a.y;
  const tdz = b.z - a.z;
  const tLen = Math.hypot(tdx, tdy, tdz) || 1;
  const hLen = Math.hypot(tdx, tdz) || 1;

  return {
    x,
    y,
    z,
    width,
    s,
    u: s / ROUTE_TOTAL_LENGTH,
    tx: tdx / tLen,
    ty: tdy / tLen,
    tz: tdz / tLen,
    rx: -tdz / hLen,
    rz: tdx / hLen,
  };
}

// Coarse spatial polyline buckets for blazing-fast nearest-route queries in heightfield!
const BUCKET_STEP = 6;
const coarsePts = [];
for (let i = 0; i < rawSamples.length; i += BUCKET_STEP) {
  coarsePts.push(rawSamples[i]);
}
if (coarsePts[coarsePts.length - 1] !== rawSamples[rawSamples.length - 1]) {
  coarsePts.push(rawSamples[rawSamples.length - 1]);
}

// Returns nearest horizontal distance, arc length `s`, normalized `u`, route target `y`, and `width`
export function queryNearestRoute(x, z) {
  let minSq = Infinity;
  let bestIdx = 0;
  for (let i = 0; i < coarsePts.length - 1; i++) {
    const a = coarsePts[i];
    const b = coarsePts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / lenSq, 0, 1);
    const px = a.x + dx * t - x;
    const pz = a.z + dz * t - z;
    const dSq = px * px + pz * pz;
    if (dSq < minSq) {
      minSq = dSq;
      bestIdx = i + t;
    }
  }
  const i0 = Math.floor(bestIdx);
  const f = bestIdx - i0;
  const a = coarsePts[i0];
  const b = coarsePts[Math.min(coarsePts.length - 1, i0 + 1)];
  const s = mix(a.s, b.s, f);
  return {
    dist: Math.sqrt(minSq),
    s,
    u: s / ROUTE_TOTAL_LENGTH,
    y: mix(a.y, b.y, f),
    width: mix(a.width, b.width, f),
  };
}

// 3D world position for exact route trigger marker
export const WARMTH_TRIGGER_POINT = sampleRouteByS(WARMTH_TRIGGER_S);
export const ROUTE_SAMPLES = rawSamples;
