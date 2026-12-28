import * as THREE from 'three';
import {
  ALT_RANGE,
  ALT_START,
  CAMP_II_POS,
  SUMMIT_POS,
  SUMMIT_Y,
  WALK_SPEED_FLAT,
  WALK_SPEED_RIDGE,
  WALK_SPEED_STEEP,
  WORLD_PLAY_RADIUS,
} from '../constants.js';
import { clamp, mix } from '../math/noise.js';
import {
  getSurfaceType,
  getTerrainHeight,
  getTerrainNormal,
} from '../world/terrain.js';
import {
  DEATH_ZONE_S,
  LANDMARK_S,
  queryNearestRoute,
  ROUTE_TOTAL_LENGTH,
  sampleRouteByS,
  WARMTH_TRIGGER_S,
} from '../world/route.js';

// Grounded, realistic K2 expedition controller:
// - ZERO thin-air levitation: strict heightfield ground-snapping at all times
// - Space: single small grounded step/hop when on snow
// - Shift: Sprint mode along terrain surface (heavier bob, faster footsteps, breathing audio)
// - E: Interactive carabiner clipping onto fixed guide ropes
// - C / Ctrl: Ice-Axe Wind Brace (crouch low & plant ice axe to hold ground in heavy ridge gusts!)
// - R: Contemplative Rest / Sit (sit peacefully on the snow ridge as camera pulls back wide!)
// - V: First/third-person toggle, pointer-lock + drag-look fallback
// - Persistent snow footprints laid on every snow step
// - Death Zone (>8,000m) fatigued trudge smoothly lifting into upright awe at 8,611m!
// - Expressive head-tracking toward nearby landmarks, rope anchors, seracs & rising sun
export function createPlayerController(
  camera,
  canvas,
  climberRig,
  particles,
  audio,
  fixedRopes,
  footprints,
  onTeleport,
  onInputBlocked
) {
  const startY = getTerrainHeight(CAMP_II_POS.x, CAMP_II_POS.z);
  const pos = new THREE.Vector3(CAMP_II_POS.x, startY, CAMP_II_POS.z);
  const vel = new THREE.Vector3();

  const fpLamp = new THREE.SpotLight(0xffe8c2, 18, 82, Math.PI * 0.28, 0.78, 1.35);
  fpLamp.position.set(0, 0.08, -0.15);
  const fpLampTarget = new THREE.Object3D();
  fpLampTarget.position.set(0, -1.8, -18.0);
  camera.add(fpLamp);
  camera.add(fpLampTarget);
  fpLamp.target = fpLampTarget;

  const initDx = SUMMIT_POS.x - CAMP_II_POS.x;
  const initDz = SUMMIT_POS.z - CAMP_II_POS.z;
  let yaw = Math.atan2(-initDx, -initDz);
  let pitch = 0.26;

  let isThirdPerson = false;
  let active = false;
  let lockedByCutscene = false;
  let devMenuOpen = false;
  let dragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  let onGround = true;
  let jumpLatch = false;
  let stepPhase = 0;
  let lastStepHalf = 0;
  let breathTimer = 1.6;
  let sprintBreathTimer = 0.8;
  let fatigueBreathTimer = 2.4;
  let sprintEffort = 0;
  let currentFov = 62;
  let camBlend = 0;
  let restCamBlend = 0;
  let currentRouteS = 0;
  let freeCamOverride = null;

  // Diegetic mechanics state
  let bracing = false;
  let bracePlantedOnce = false;
  let resting = false;
  let fatigue = 0;
  let postFallExhaustion = 0;

  // Interactive carabiner rope-clipping state
  let clippedRope = null;
  let clippedT = 0;
  let nearestRopePrompt = null;

  const damp = THREE.MathUtils.damp;
  const keys = new Set();
  const eyeHeight = 1.82;
  const tpDistance = 5.4;
  const tpHeightOffset = 2.05;

  // Smoothly damped movie-camera choreography state
  let dynDist = tpDistance;
  let dynHeight = tpHeightOffset;
  let dynSide = 0.35;
  let dynLookY = 2.25;
  let dynFovOff = 0.0;
  let bodyYawOffset = 0.0;
  let smoothSpeed = 0.0;

  // Terrain-mood camera director: shifts framing smoothly across the 30-min climb
  function computeCinemaFraming(s, time) {
    const bp = LANDMARK_S.black_pyramid_base;
    const c3 = LANDMARK_S.camp3;
    const c4 = LANDMARK_S.camp4;
    const bn = LANDMARK_S.bottleneck_entry;
    const sr = LANDMARK_S.summit_ridge_trigger;

    // Weights across iconic terrain moods (smoothstepped, always sum nicely)
    const wCamp2 = 1.0 - THREE.MathUtils.smoothstep(s, 220, 640);
    const wBP = THREE.MathUtils.smoothstep(s, bp - 180, bp + 80) * (1.0 - THREE.MathUtils.smoothstep(s, c3 - 120, c3 + 60));
    const wCloudSea = THREE.MathUtils.smoothstep(s, c3 - 90, c3 + 110) * (1.0 - THREE.MathUtils.smoothstep(s, bn - 160, bn - 20));
    const wBottleneck = THREE.MathUtils.smoothstep(s, bn - 120, bn + 40) * (1.0 - THREE.MathUtils.smoothstep(s, sr - 90, sr + 10));
    const wSummit = THREE.MathUtils.smoothstep(s, sr - 45, sr + 55);

    // Base neutral expedition framing
    let dist = 5.8;
    let height = 2.0;
    let side = 0.35;
    let lookY = 2.25;
    let fovOff = 0.0;

    // Camp II departure: wide low-angle heroic framing looking up at K2 & camp glow
    dist = mix(dist, 7.1, wCamp2);
    height = mix(height, 1.52, wCamp2);
    side = mix(side, 0.72, wCamp2);
    lookY = mix(lookY, 3.05, wCamp2);
    fovOff = mix(fovOff, 2.2, wCamp2);

    // Black Pyramid: intimate steeper over-the-shoulder action framing
    dist = mix(dist, 4.45, wBP);
    height = mix(height, 1.72, wBP);
    side = mix(side, 0.85, wBP);
    lookY = mix(lookY, 2.65, wBP);
    fovOff = mix(fovOff, -1.6, wBP);

    // Camp III & The Shoulder: sweeping panoramic pull-back over cloud sea
    const shoulderPeak = THREE.MathUtils.smoothstep(s, c4 - 160, c4 + 40) * (1.0 - THREE.MathUtils.smoothstep(s, c4 + 140, bn - 40));
    dist = mix(dist, 8.8 + shoulderPeak * 1.1, wCloudSea);
    height = mix(height, 3.15 + shoulderPeak * 0.45, wCloudSea);
    side = mix(side, -1.18, wCloudSea);
    lookY = mix(lookY, 1.98, wCloudSea);
    fovOff = mix(fovOff, 4.4, wCloudSea);

    // Bottleneck & Traverse: tight tense low framing beneath overhanging blue seracs
    dist = mix(dist, 4.2, wBottleneck);
    height = mix(height, 1.46, wBottleneck);
    side = mix(side, -0.92, wBottleneck);
    lookY = mix(lookY, 2.95, wBottleneck);
    fovOff = mix(fovOff, -2.4, wBottleneck);

    // Final 55s Summit Ridge: expansive golden panoramic hero shot
    dist = mix(dist, 7.5, wSummit);
    height = mix(height, 2.55, wSummit);
    side = mix(side, 0.52, wSummit);
    lookY = mix(lookY, 2.25, wSummit);
    fovOff = mix(fovOff, 5.2, wSummit);

    // Subtle organic cinema lens FOV breathing
    const breathFov = Math.sin(time * 0.34) * 0.55 + Math.cos(time * 0.19) * 0.30;
    return { dist, height, side, lookY, fovOff: fovOff + breathFov };
  }

  const SPRINT_SPEED_FLAT = 5.85;
  const SPRINT_SPEED_STEEP = 4.35;
  const HOP_VEL = 4.65;
  const GRAVITY = 19.5;

  const tempNormal = new THREE.Vector3();
  const tempForward = new THREE.Vector3();
  const tempRight = new THREE.Vector3();
  const tempMove = new THREE.Vector3();
  const tempTargetCam = new THREE.Vector3();
  const tempLookAt = new THREE.Vector3();
  const smoothedCamPos = new THREE.Vector3();
  let camInitialized = false;

  function unclipRope(silent = false) {
    if (!clippedRope) return;
    clippedRope = null;
    climberRig.updateTether(false, null, pos, isThirdPerson);
    if (!silent) audio.playCarabinerClink(false);
  }

  function tryToggleRopeClip() {
    if (clippedRope) {
      unclipRope(false);
      return;
    }
    if (nearestRopePrompt && nearestRopePrompt.rope) {
      resting = false;
      clippedRope = nearestRopePrompt.rope;
      clippedT = nearestRopePrompt.t;
      audio.unlock();
      audio.playCarabinerClink(true);
    }
  }

  function setResting(flag) {
    resting = flag;
    if (flag) {
      vel.set(0, 0, 0);
      unclipRope(true);
    }
  }

  function teleportToRouteS(sTarget, triggerWarmthNow = false) {
    freeCamOverride = null;
    resting = false;
    bracing = false;
    unclipRope(true);
    const sp = sampleRouteByS(sTarget);
    const y = getTerrainHeight(sp.x, sp.z);
    pos.set(sp.x, y, sp.z);
    vel.set(0, 0, 0);
    onGround = true;
    sprintEffort = 0;
    currentRouteS = sp.s;

    const lookAhead = sampleRouteByS(Math.min(ROUTE_TOTAL_LENGTH, sp.s + 24));
    const dx = lookAhead.x - sp.x;
    const dz = lookAhead.z - sp.z;
    if (Math.hypot(dx, dz) > 0.1) {
      yaw = Math.atan2(-dx, -dz);
    } else {
      yaw = Math.atan2(-SUMMIT_POS.x + sp.x, -SUMMIT_POS.z + sp.z);
    }
    pitch = sTarget >= ROUTE_TOTAL_LENGTH - 5 ? 0.04 : 0.20;
    camInitialized = false;
    const cineSnap = computeCinemaFraming(sp.s, 0);
    dynDist = cineSnap.dist;
    dynHeight = cineSnap.height;
    dynSide = cineSnap.side;
    dynLookY = cineSnap.lookY;
    dynFovOff = cineSnap.fovOff;

    if (triggerWarmthNow) {
      audio.unlock();
      audio._forceTriggerWarmth(true);
    } else if (sTarget < WARMTH_TRIGGER_S) {
      audio.resetTrack();
    }
    if (onTeleport) onTeleport(sp.s, triggerWarmthNow);
  }

  function teleport(x, z, lookYaw = null, lookPitch = null) {
    freeCamOverride = null;
    resting = false;
    bracing = false;
    unclipRope(true);
    const y = getTerrainHeight(x, z);
    pos.set(x, y, z);
    vel.set(0, 0, 0);
    onGround = true;
    currentRouteS = queryNearestRoute(x, z).s;
    if (lookYaw !== null) yaw = lookYaw;
    if (lookPitch !== null) pitch = lookPitch;
    camInitialized = false;
  }

  function setFreeCam(cx, cy, cz, tx, ty, tz, showClimber = null) {
    if (cx === null || cx === undefined) {
      freeCamOverride = null;
      return;
    }
    freeCamOverride = { pos: [cx, cy, cz], target: [tx, ty, tz], showClimber };
  }

  const onKeyDown = (e) => {
    const code = e.code;
    keys.add(code);
    if (active && !devMenuOpen && (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight')) {
      e.preventDefault();
    }
    if (lockedByCutscene || devMenuOpen) return;

    if (code === 'KeyV' && !e.repeat) isThirdPerson = !isThirdPerson;
    if (code === 'KeyR' && !e.repeat && active) setResting(!resting);
    if (code === 'KeyE' && !e.repeat && active) tryToggleRopeClip();

    // Stand up smoothly on movement keys while resting
    if (resting && active && (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' || code === 'Space')) {
      resting = false;
    }

    // Silent hidden teleport keys (zero HUD text)
    if (!e.repeat) {
      if (code === 'Digit1') teleportToRouteS(0, false);
      else if (code === 'Digit2') teleportToRouteS(LANDMARK_S.black_pyramid_base, false);
      else if (code === 'Digit3') teleportToRouteS(LANDMARK_S.camp3, false);
      else if (code === 'Digit4') teleportToRouteS(LANDMARK_S.camp4, false);
      else if (code === 'Digit5') teleportToRouteS(LANDMARK_S.bottleneck_entry, false);
      else if (code === 'Digit9') teleportToRouteS(WARMTH_TRIGGER_S, true);
      else if (code === 'Digit0') teleportToRouteS(ROUTE_TOTAL_LENGTH - 8, false);
    }
  };

  const onKeyUp = (e) => {
    keys.delete(e.code);
    if (e.code === 'Space') jumpLatch = false;
  };

  const onMouseMove = (e) => {
    if ((!active && !dragging) || lockedByCutscene || devMenuOpen) return;
    if (document.pointerLockElement === canvas) {
      yaw -= e.movementX * 0.0021;
      pitch = clamp(pitch - e.movementY * 0.0021, -1.25, 1.32);
    } else if (dragging) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      yaw -= dx * 0.0042;
      pitch = clamp(pitch - dy * 0.0042, -1.25, 1.32);
    }
  };

  const onMouseDown = (e) => {
    if (!active || lockedByCutscene || devMenuOpen) return;
    dragging = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try {
        const res = canvas.requestPointerLock();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Fallback drag look stays active
      }
    }
  };

  const onMouseUp = () => { dragging = false; };
  const onLockChange = () => canvas.classList.toggle('is-locked', document.pointerLockElement === canvas);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  document.addEventListener('pointerlockchange', onLockChange);

  function setActive(flag) {
    active = flag;
    if (flag && !devMenuOpen && canvas.requestPointerLock) {
      try {
        const res = canvas.requestPointerLock();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {}
    }
  }

  function updateProximityPrompt() {
    if (lockedByCutscene || !active || resting) {
      nearestRopePrompt = null;
      return;
    }
    if (clippedRope) {
      nearestRopePrompt = { rope: clippedRope, t: clippedT, label: 'Unclip' };
      return;
    }
    let best = null;
    for (const rope of fixedRopes) {
      const res = rope.findNearest(pos);
      if (res.dist < 6.4 && (!best || res.dist < best.dist)) {
        best = { rope, t: res.t, dist: res.dist, label: 'Clip In' };
      }
    }
    nearestRopePrompt = best;
  }

  // Expressive head-tracking target: nearest rope anchor, Bottleneck serac flank, summit cairn, or rising sun!
  function computeHeadLookTarget(dawn, sunDir) {
    let tx = pos.x - Math.sin(yaw) * 18;
    let ty = pos.y + 1.8;
    let tz = pos.z - Math.cos(yaw) * 18;
    let pitchBias = 0;

    if (nearestRopePrompt && nearestRopePrompt.rope) {
      const p = nearestRopePrompt.rope.samplePoint(nearestRopePrompt.t);
      tx = p.x; ty = p.y; tz = p.z;
    } else if (currentRouteS >= LANDMARK_S.bottleneck_entry - 15 && currentRouteS <= WARMTH_TRIGGER_S - 60) {
      const sp = sampleRouteByS(currentRouteS);
      tx = pos.x + sp.rx * 20; ty = pos.y + 14; tz = pos.z + sp.rz * 20;
      pitchBias = 0.22;
    } else if (dawn > 0.72 || Math.hypot(pos.x, pos.z) < 90) {
      tx = pos.x + sunDir.x * 40;
      ty = pos.y + 2.0 + sunDir.y * 40;
      tz = pos.z + sunDir.z * 40;
      pitchBias = dawn > 0.94 ? 0.08 : 0.04;
    }

    const desiredYaw = Math.atan2(-(tx - pos.x), -(tz - pos.z));
    let dYaw = desiredYaw - yaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    return { dYaw, pitchBias };
  }

  function update(dt, time, dawn, summitProgress, gustStrength = 0, sunDir = new THREE.Vector3(1, 0.2, -0.5), cloudBelt = 0) {
    const clampedDt = Math.min(dt, 0.05);
    const blocked = lockedByCutscene || devMenuOpen || (onInputBlocked && onInputBlocked());

    // Gradually recover post-fall exhaustion over ~38s climbing toward The Shoulder
    if (!blocked && postFallExhaustion > 0) {
      postFallExhaustion = Math.max(0, postFallExhaustion - clampedDt / 38.0);
    }

    const lampFade = 1.0 - THREE.MathUtils.smoothstep(dawn, 0.54, 0.84);
    fpLamp.intensity = (!isThirdPerson && !freeCamOverride && !resting) ? lampFade * (lockedByCutscene ? 8.5 : 18.0) : 0.0;

    if (blocked) {
      updateProximityPrompt();
      return { sprintEffort, nearestRopePrompt, isClipped: Boolean(clippedRope), bracing: false, resting, fatigue };
    }

    tempForward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    tempRight.set(Math.cos(yaw), 0, -Math.sin(yaw));

    let inF = 0;
    let inR = 0;
    if (active && !resting) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) inF += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) inF -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inR += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inR -= 1;
    }

    const wantBrace = active && !resting && onGround && (keys.has('KeyC') || keys.has('ControlLeft') || keys.has('ControlRight'));
    if (wantBrace && !bracePlantedOnce) {
      bracePlantedOnce = true;
      audio.playIceAxePlant(getSurfaceType(pos.x, pos.z));
    } else if (!wantBrace) {
      bracePlantedOnce = false;
    }
    bracing = wantBrace;

    const wantJump = active && !resting && !bracing && keys.has('Space');
    const wantSprint = active && !resting && !bracing && (keys.has('ShiftLeft') || keys.has('ShiftRight')) && inF > 0;

    tempMove.set(0, 0, 0);
    if (!bracing && (inF !== 0 || inR !== 0)) {
      tempMove.addScaledVector(tempForward, inF).addScaledVector(tempRight, inR).normalize();
    }

    const groundYNow = getTerrainHeight(pos.x, pos.z);
    getTerrainNormal(pos.x, pos.z, 1.1, tempNormal);

    const probeX = pos.x + (tempMove.lengthSq() > 0.01 ? tempMove.x : tempForward.x) * 1.6;
    const probeZ = pos.z + (tempMove.lengthSq() > 0.01 ? tempMove.z : tempForward.z) * 1.6;
    const aheadY = getTerrainHeight(probeX, probeZ);
    const slopeRise = (aheadY - groundYNow) / 1.6;
    const slopePitch = Math.atan(slopeRise);
    const onSteep = tempNormal.y < 0.72 || slopeRise > 0.52;

    const rtNow = queryNearestRoute(pos.x, pos.z);
    currentRouteS = rtNow.s;
    const onFinalRidge = currentRouteS >= WARMTH_TRIGGER_S - 8;

    // Death Zone (>8,000m) + post-fall exhaustion fatigue factor (clears softly at summit plateau!)
    const currentAlt = ALT_START + (pos.y / SUMMIT_Y) * ALT_RANGE;
    const summitClear = THREE.MathUtils.smoothstep(currentRouteS, ROUTE_TOTAL_LENGTH - 110, ROUTE_TOTAL_LENGTH - 22);
    const targetFatigue = Math.max(THREE.MathUtils.smoothstep(currentAlt, 7940, 8110), postFallExhaustion * 0.92) * (1.0 - summitClear);
    fatigue = damp(fatigue, targetFatigue, 2.2, clampedDt);

    // Pace slows subtly inside the Death Zone (except final 55s Summit Ridge preserves EXACT 3.40 u/s timing!)
    const fatigueSlow = onFinalRidge ? 1.0 : mix(1.0, 0.80, fatigue);
    let targetSpeed = WALK_SPEED_FLAT * fatigueSlow;
    if (bracing || resting) {
      targetSpeed = 0;
    } else if (wantSprint) {
      targetSpeed = (onSteep ? SPRINT_SPEED_STEEP : SPRINT_SPEED_FLAT) * fatigueSlow;
    } else if (onFinalRidge) {
      targetSpeed = WALK_SPEED_RIDGE; // Exact 3.40 u/s => 55.00 s Summit Ridge walk!
    } else if (onSteep) {
      targetSpeed = WALK_SPEED_STEEP * fatigueSlow;
    }

    const isMoving = tempMove.lengthSq() > 0.01 && !bracing && !resting;
    const isSprinting = wantSprint && isMoving && !clippedRope;

    if (isSprinting) {
      sprintEffort = clamp(sprintEffort + clampedDt * 0.145, 0, 1);
    } else {
      sprintEffort = clamp(sprintEffort - clampedDt * (resting ? 0.34 : 0.17), 0, 1);
    }

    if (clippedRope) {
      const rTan = clippedRope.sampleTangent(clippedT);
      const rTanXZ = new THREE.Vector3(rTan.x, 0, rTan.z).normalize();
      const align = tempForward.dot(rTanXZ);
      const dirSign = align >= 0 ? 1 : -1;
      const moveAlong = bracing ? 0 : inF * dirSign;
      const slideSpeed = (wantSprint ? 4.4 : 3.2) * fatigueSlow;

      if (Math.abs(moveAlong) > 0.01) {
        clippedT = clamp(clippedT + (moveAlong * slideSpeed * clampedDt) / Math.max(1, clippedRope.length), 0, 1);
      }
      const ropePt = clippedRope.samplePoint(clippedT);
      const sideX = -rTanXZ.z * 1.15;
      const sideZ = rTanXZ.x * 1.15;
      pos.x = damp(pos.x, ropePt.x + sideX, 12, clampedDt);
      pos.z = damp(pos.z, ropePt.z + sideZ, 12, clampedDt);
      pos.y = getTerrainHeight(pos.x, pos.z);
      vel.set(rTanXZ.x * moveAlong * slideSpeed, 0, rTanXZ.z * moveAlong * slideSpeed);
      onGround = true;

      climberRig.updateTether(true, ropePt, pos, isThirdPerson);
    } else {
      climberRig.updateTether(false, null, pos, isThirdPerson);

      // Fierce crosswind push when unbraced & unclipped on exposed ridges (stronger in whiteout cloud belt!)
      const windPush = (!bracing && !resting && gustStrength > 0.34)
        ? (gustStrength - 0.34) * (1.85 + cloudBelt * 1.25)
        : 0.0;

      const accel = onGround ? (bracing ? 16.0 : 9.0) : 4.2;
      vel.x = damp(vel.x, tempMove.x * targetSpeed + windPush, accel, clampedDt);
      vel.z = damp(vel.z, tempMove.z * targetSpeed, accel, clampedDt);

      if (wantJump && onGround && !jumpLatch) {
        vel.y = HOP_VEL;
        onGround = false;
        jumpLatch = true;
      }

      if (!onGround) {
        vel.y -= GRAVITY * clampedDt;
      }

      pos.x += vel.x * clampedDt;
      pos.z += vel.z * clampedDt;
      pos.y += vel.y * clampedDt;

      const distFromCenter = Math.hypot(pos.x, pos.z);
      if (distFromCenter > WORLD_PLAY_RADIUS) {
        const pull = (distFromCenter - WORLD_PLAY_RADIUS) * 0.25;
        pos.x -= (pos.x / distFromCenter) * pull;
        pos.z -= (pos.z / distFromCenter) * pull;
      }

      const newGroundY = getTerrainHeight(pos.x, pos.z);
      if (pos.y <= newGroundY || (onGround && vel.y <= 0)) {
        pos.y = newGroundY;
        vel.y = 0;
        onGround = true;
      }
    }

    const horizSpeed = Math.hypot(vel.x, vel.z);
    smoothSpeed = damp(smoothSpeed, horizSpeed, 10.0, clampedDt);
    const surface = getSurfaceType(pos.x, pos.z);

    // Continuous smooth stepPhase accumulation (no abrupt threshold freeze/jump!)
    const activePhaseWeight = onGround && !bracing && !resting ? clamp(smoothSpeed / 0.55, 0, 1) : 0;
    const phaseRate = (2.15 + smoothSpeed * (isSprinting ? 0.66 : 0.52)) * mix(1.0, 0.84, fatigue);
    stepPhase += clampedDt * phaseRate * activePhaseWeight;

    if (activePhaseWeight > 0.65 && smoothSpeed > 0.45) {
      const halfIdx = Math.floor((stepPhase + Math.PI * 0.5) / Math.PI);
      if (halfIdx !== lastStepHalf) {
        lastStepHalf = halfIdx;
        audio.playFootstep(surface, clamp(smoothSpeed / 3.8, 0.45, isSprinting ? 1.25 : 0.95));
        particles.emitFootPuff(pos, surface, dawn);
        if (footprints) footprints.placeTrack(pos, yaw + bodyYawOffset, time, surface);
      }
    }

    // Dynamic high-altitude breathing (heavier in Death Zone & Sprint, slowing into serene quiet at summit!)
    const onSummitCalm = summitClear > 0.72 || dawn > 0.95;
    if (!onSummitCalm && !resting) {
      if (sprintEffort > 0.22) {
        sprintBreathTimer -= clampedDt;
        if (sprintBreathTimer <= 0) {
          audio.playBreath(sprintEffort > 0.72, 0.45 + sprintEffort * 0.55);
          sprintBreathTimer = mix(2.2, 0.98, sprintEffort);
        }
      } else if (fatigue > 0.28) {
        fatigueBreathTimer -= clampedDt;
        if (fatigueBreathTimer <= 0) {
          audio.playBreath(fatigue > 0.75, 0.28 + fatigue * 0.34);
          fatigueBreathTimer = mix(4.2, 2.35, fatigue);
        }
      }
    }

    breathTimer -= clampedDt;
    if (breathTimer <= 0) {
      breathTimer = resting ? 4.4 : (isSprinting ? 1.2 : mix(3.0, 2.1, fatigue));
      particles.emitBreath(new THREE.Vector3(pos.x, pos.y + (resting ? 1.12 : 1.66), pos.z), tempForward, dawn);
    }

    const { dYaw, pitchBias } = computeHeadLookTarget(dawn, sunDir);
    const showHeroModel = isThirdPerson || resting;

    // Subtle body turn into strafe/diagonal movement (avoids stiff sideways sliding!)
    let targetBodyYawOff = 0;
    if (isMoving && !clippedRope && inF >= 0 && inR !== 0) {
      targetBodyYawOff = inF > 0 ? -inR * 0.42 : -inR * 0.72;
    }
    bodyYawOffset = damp(bodyYawOffset, targetBodyYawOff, 7.5, clampedDt);

    climberRig.root.position.copy(pos);
    climberRig.root.rotation.y = yaw + bodyYawOffset;
    climberRig.update(clampedDt, {
      speed: smoothSpeed * 1.8,
      stepPhase,
      climbing: false,
      axeClimbing: false,
      mantling: false,
      slopePitch,
      dawn,
      isThirdPerson: showHeroModel,
      time,
      fatigue,
      gustStrength,
      cloudBelt,
      postFallExhaustion,
      bracing,
      resting,
      isClipped: Boolean(clippedRope),
      sprinting: isSprinting,
      strafeInput: inR,
      lookTargetYawOffset: dYaw - bodyYawOffset,
      lookTargetPitch: pitchBias,
    });

    // Dynamic Movie-Like Camera Choreography (smoothly damped across terrain moods!)
    const cine = computeCinemaFraming(currentRouteS, time);
    dynDist = damp(dynDist, cine.dist, 1.35, clampedDt);
    dynHeight = damp(dynHeight, cine.height, 1.35, clampedDt);
    dynSide = damp(dynSide, cine.side, 1.15, clampedDt);
    dynLookY = damp(dynLookY, cine.lookY, 1.45, clampedDt);
    dynFovOff = damp(dynFovOff, cine.fovOff, 1.5, clampedDt);

    const sprintFov = isSprinting ? 5.6 * (0.4 + 0.6 * sprintEffort) : 0;
    const restFov = resting ? 3.8 : 0;
    const braceFov = bracing ? -3.0 : 0;
    const targetFov = clamp(61.5 + dynFovOff * (isThirdPerson ? 1.0 : 0.42) + sprintFov + restFov + braceFov, 54, 72);
    currentFov = damp(currentFov, targetFov, 3.8, clampedDt);
    if (Math.abs(camera.fov - currentFov) > 0.02) {
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
    }

    updateProximityPrompt();

    if (freeCamOverride) {
      camera.position.set(...freeCamOverride.pos);
      camera.lookAt(...freeCamOverride.target);
      const vis = freeCamOverride.showClimber === null ? (isThirdPerson || resting) : Boolean(freeCamOverride.showClimber);
      climberRig.root.visible = vis;
      climberRig.fpRig.visible = false;
      return { sprintEffort, nearestRopePrompt, isClipped: Boolean(clippedRope), bracing, resting, fatigue };
    }

    // Smoothly blend camera back into wide sweeping Karakoram vista while sitting & resting (`R`)!
    restCamBlend = damp(restCamBlend, resting ? 1 : 0, 2.4, clampedDt);
    camBlend = damp(camBlend, isThirdPerson ? 1 : 0, 6.2, clampedDt);
    const effectiveThird = Math.max(camBlend, restCamBlend);

    const steadiness = (clippedRope || bracing) ? 0.22 : 1.0;
    const gustShake = gustStrength * (bracing ? 0.010 : 0.042) * (1 - restCamBlend * 0.5);
    const bobAmp = clamp(smoothSpeed / 3.6, 0, 1.45) * (onGround ? (isSprinting ? 0.090 : 0.048) : 0.015) * steadiness * (1 - restCamBlend);
    const breathSway = Math.sin(time * (0.88 + sprintEffort * 1.15 + fatigue * 0.6)) * (0.028 + sprintEffort * 0.022) * steadiness;
    const braceDip = bracing ? 0.56 : 0.0;
    const titleSwayX = active ? 0 : Math.sin(time * 0.22) * 0.52;
    const titleSwayY = active ? 0 : Math.cos(time * 0.29) * 0.14;

    const fpX = pos.x + titleSwayX + Math.sin(time * 21.0) * gustShake;
    const fpY = pos.y + eyeHeight - braceDip + breathSway + titleSwayY + Math.abs(Math.sin(stepPhase)) * bobAmp + Math.cos(time * 18.0) * gustShake;
    const fpZ = pos.z;

    const dirX = -Math.sin(yaw) * Math.cos(pitch);
    const dirY = Math.sin(pitch);
    const dirZ = -Math.cos(yaw) * Math.cos(pitch);

    const distOut = mix(dynDist, 13.5, restCamBlend) + (isSprinting ? 0.65 * sprintEffort : 0) - (bracing ? 0.65 : 0);
    const hOut = mix(dynHeight, 4.2, restCamBlend) - (bracing ? 0.34 : 0);
    const sideOut = mix(dynSide, 1.8, restCamBlend) * (1 - (bracing ? 0.45 : 0));
    const restOrbit = restCamBlend * Math.sin(time * 0.14) * 2.4;
    const tpX = pos.x - dirX * distOut + tempRight.x * (sideOut + restOrbit);
    let tpY = pos.y + hOut - dirY * (distOut * 0.35);
    const tpZ = pos.z - dirZ * distOut + tempRight.z * (sideOut + restOrbit);
    const camGround = getTerrainHeight(tpX, tpZ);
    if (tpY < camGround + 1.25) tpY = camGround + 1.25;

    tempTargetCam.set(
      mix(fpX, tpX, effectiveThird),
      mix(fpY, tpY, effectiveThird),
      mix(fpZ, tpZ, effectiveThird)
    );

    if (!camInitialized) {
      smoothedCamPos.copy(tempTargetCam);
      camInitialized = true;
    } else {
      const followRate = effectiveThird > 0.05 ? 6.8 : 18.0;
      smoothedCamPos.x = damp(smoothedCamPos.x, tempTargetCam.x, followRate, clampedDt);
      smoothedCamPos.y = damp(smoothedCamPos.y, tempTargetCam.y, followRate, clampedDt);
      smoothedCamPos.z = damp(smoothedCamPos.z, tempTargetCam.z, followRate, clampedDt);
    }

    camera.position.copy(smoothedCamPos);

    if (effectiveThird < 0.08) {
      camera.rotation.order = 'YXZ';
      const strafeBank = (-inR * 0.016 + Math.sin(stepPhase) * (isSprinting ? 0.016 : 0.0) + gustStrength * 0.025) * steadiness;
      camera.rotation.y = yaw + (active ? 0 : Math.sin(time * 0.15) * 0.022);
      camera.rotation.x = pitch + Math.sin(stepPhase) * bobAmp * 0.18;
      camera.rotation.z = damp(camera.rotation.z, strafeBank, 7.0, clampedDt);
    } else {
      const lookSide = sideOut * 0.25;
      tempLookAt.set(
        pos.x + dirX * 16 + tempRight.x * lookSide,
        pos.y + mix(dynLookY, 1.85, restCamBlend) + dirY * 14,
        pos.z + dirZ * 16 + tempRight.z * lookSide
      );
      camera.lookAt(tempLookAt);
    }

    return { sprintEffort, nearestRopePrompt, isClipped: Boolean(clippedRope), bracing, resting, fatigue };
  }

  return {
    pos,
    update,
    setActive,
    setCutsceneLocked: (flag) => { lockedByCutscene = flag; },
    setDevMenuOpen: (flag) => {
      devMenuOpen = flag;
      if (flag && document.pointerLockElement && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch {}
      }
    },
    setYawPitch: (y, p) => { yaw = y; pitch = p; },
    teleport,
    teleportToRouteS,
    setFreeCam,
    setResting,
    unclipRope,
    tryToggleRopeClip,
    toggleCamera: () => { isThirdPerson = !isThirdPerson; },
    isThirdPerson: () => isThirdPerson,
    isClipped: () => Boolean(clippedRope),
    isBracing: () => bracing,
    isResting: () => resting,
    getFatigue: () => fatigue,
    getPostFallExhaustion: () => postFallExhaustion,
    triggerPostFallExhaustion: () => { postFallExhaustion = 1.0; },
    resetExhaustion: () => { postFallExhaustion = 0.0; },
    getClippedInfo: () => (clippedRope ? { id: clippedRope.id, name: clippedRope.name, t: clippedT } : null),
    getSprintEffort: () => sprintEffort,
    getRouteS: () => currentRouteS,
    getYawPitch: () => ({ yaw, pitch }),
    getCameraInfo: () => ({
      pos: [Number(camera.position.x.toFixed(2)), Number(camera.position.y.toFixed(2)), Number(camera.position.z.toFixed(2))],
      fov: Number(camera.fov.toFixed(2)),
      dynDist: Number(dynDist.toFixed(2)),
      dynHeight: Number(dynHeight.toFixed(2)),
      dynSide: Number(dynSide.toFixed(2)),
    }),
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerlockchange', onLockChange);
    },
  };
}
