import * as THREE from 'three';
import { CAMP_II_POS, CAMP_IV_POS, SUMMIT_POS } from '../constants.js';
import { clamp, mix, smoothstep } from '../math/noise.js';
import { queryNearestRoute, sampleRouteByS } from '../world/route.js';
import { getTerrainHeight } from '../world/terrain.js';

// Narrative Cutscene Director for K2:
// 1. Opening Vista Cutscene ('opening'):
//    Sweeping atmospheric shot behind the climber at Camp II looking up at K2's towering
//    silhouette beneath the stars before gliding smoothly into first-person gameplay.
// 2. Mid-Stage "Regret" Cutscene ('regret'):
//    Hyperrealistic FP shivering, creeping frost, heartbeat/gasping breath, looking down at
//    trembling mittens & drop, glancing back at Camp IV, then forcing eyes up at the wall.
// 3. Bottleneck Serac Dread Cutscene ('serac'):
//    Tight FP upward tilt beneath overhanging glacier seracs with deep ice-groan rumble,
//    overhead cascading spindrift, subtle micro-shake & 2 stark lower-third subtitles.
// 4. Final Summit "Acceptance" Cutscene ('acceptance'):
//    Zero shake, frost cleared, warm golden bloom orbit around the upright climber & flags.
// 5. Final Summit Floating Ending ('ending_float'):
//    Seamless continuation gliding gently behind and slightly above the climber facing the
//    golden Karakoram horizon while "K2 SUMMIT REACHED" fades in over the sky.
//    Pressing Space or E smoothly dismisses the title & retracts letterbox for free walking.

const REGRET_SUBTITLES = [
  { start: 0.4, end: 4.9, text: 'My fingers are completely numb... why did I even come up here?' },
  { start: 5.4, end: 9.7, text: 'Every breath feels like swallowing broken glass.' },
  { start: 10.3, end: 15.3, text: 'Nobody forced me to do this. I could turn around right now and go home.' },
  { start: 16.0, end: 20.4, text: "Just one more step... just don't look down." },
];

const SERAC_SUBTITLES = [
  { start: 0.5, end: 4.8, text: 'Millions of tons of blue ice hanging right over my head...' },
  { start: 5.2, end: 9.2, text: "Don't stop moving. Keep your eyes on the line." },
];

const NEARFALL_SUBTITLES = [
  { start: 16.2, end: 18.8, text: "One slip... that's all it takes up here." },
  { start: 19.0, end: 22.0, text: 'My legs are shaking. Everything in my body is screaming to quit.' },
  { start: 22.2, end: 24.4, text: '...Not yet. Get up.' },
];

const ACCEPTANCE_SUBTITLES = [
  { start: 0.8, end: 4.8, text: "It's so quiet up here..." },
  { start: 5.6, end: 10.8, text: 'All that cold, all that doubt... it feels a million miles away now.' },
  { start: 11.5, end: 16.8, text: "I don't even care about conquering anything. I'm just glad I didn't turn back." },
  { start: 17.5, end: 22.0, text: 'Just breathe. Let the warmth in.' },
];

export function createCutsceneDirector(subtitleBox, subtitleText, endingCard, rootStyle, audio) {
  let active = null; // null | 'opening' | 'regret' | 'serac' | 'acceptance' | 'ending_float'
  let elapsed = 0;

  let openingDone = false;
  let regretDone = false;
  let seracDone = false;
  let nearfallDone = false;
  let acceptanceDone = false;

  let heartbeatTimer = 0;
  let gaspTimer = 0;
  let cascadeTimer = 0;
  let seracGroan1 = false;
  let seracGroan2 = false;
  let nfCrackFired = false;
  let nfCatchFired = false;
  let nfHaulCreakFired = false;
  let nfLastBeat = -1;
  let lastSubIdx = -1;
  let snapCamNext = false;

  const tempLook = new THREE.Vector3();
  const tempTargetPos = new THREE.Vector3();
  const basePos = new THREE.Vector3();
  const cascadePos = new THREE.Vector3();
  const nfAnchorPos = new THREE.Vector3();
  const nfClimberPos = new THREE.Vector3();
  const seracRight = new THREE.Vector3(1, 0, 0);
  const seracFwd = new THREE.Vector3(0, 0, -1);

  function setLetterbox(open) {
    rootStyle.setProperty('--letterbox-scale', open ? '1' : '0');
  }

  function showSubtitle(list, t) {
    let idx = -1;
    for (let i = 0; i < list.length; i++) {
      if (t >= list[i].start && t <= list[i].end) {
        idx = i;
        break;
      }
    }
    if (idx !== lastSubIdx) {
      lastSubIdx = idx;
      if (idx >= 0) {
        subtitleText.textContent = list[idx].text;
        subtitleBox.classList.add('is-visible');
      } else {
        subtitleBox.classList.remove('is-visible');
      }
    }
  }

  function hideSubtitle() {
    subtitleBox.classList.remove('is-visible');
    lastSubIdx = -1;
  }

  function clearVisuals() {
    hideSubtitle();
    if (endingCard) endingCard.classList.remove('is-visible');
    setLetterbox(false);
    rootStyle.setProperty('--frost-intensity', '0');
    rootStyle.setProperty('--blur-px', '0px');
    rootStyle.setProperty('--blur-opacity', '0');
    rootStyle.setProperty('--warmth-opacity', '0');
  }

  function startOpening(playerPos) {
    if (active === 'opening') return;
    active = 'opening';
    openingDone = true;
    elapsed = 0;
    hideSubtitle();
    if (endingCard) endingCard.classList.remove('is-visible');
    snapCamNext = true;
    basePos.copy(playerPos || CAMP_II_POS);
    setLetterbox(true);
    audio.setWindBoost(1.0);
    rootStyle.setProperty('--frost-intensity', '0');
    rootStyle.setProperty('--blur-px', '0px');
    rootStyle.setProperty('--blur-opacity', '0');
    rootStyle.setProperty('--warmth-opacity', '0');
  }

  function startRegret(playerPos) {
    if (active === 'regret') return;
    active = 'regret';
    regretDone = true;
    elapsed = 0;
    hideSubtitle();
    if (endingCard) endingCard.classList.remove('is-visible');
    heartbeatTimer = 0.2;
    gaspTimer = 0.7;
    snapCamNext = true;
    basePos.copy(playerPos);
    setLetterbox(true);
    audio.setWindBoost(1.65);
  }

  function startSerac(playerPos) {
    if (active === 'serac') return;
    active = 'serac';
    seracDone = true;
    elapsed = 0;
    hideSubtitle();
    if (endingCard) endingCard.classList.remove('is-visible');
    cascadeTimer = 0.35;
    seracGroan1 = false;
    seracGroan2 = false;
    snapCamNext = true;
    basePos.copy(playerPos);
    setLetterbox(true);
    audio.setWindBoost(1.32);

    const rt = queryNearestRoute(playerPos.x, playerPos.z);
    const sp = sampleRouteByS(rt.s);
    seracFwd.set(sp.tx, 0, sp.tz).normalize();
    seracRight.set(sp.rx, 0, sp.rz).normalize();
  }

  function startNearfall(playerPos) {
    if (active === 'nearfall') return;
    active = 'nearfall';
    nearfallDone = true;
    elapsed = 0;
    hideSubtitle();
    if (endingCard) endingCard.classList.remove('is-visible');
    nfCrackFired = false;
    nfCatchFired = false;
    nfHaulCreakFired = false;
    nfLastBeat = -1;
    heartbeatTimer = 0.4;
    gaspTimer = 0.5;
    snapCamNext = true;
    basePos.copy(playerPos);
    const rt = queryNearestRoute(playerPos.x, playerPos.z);
    const sp = sampleRouteByS(rt.s);
    seracFwd.set(sp.tx, 0, sp.tz).normalize();
    seracRight.set(sp.rx, 0, sp.rz).normalize();
    // Anchor point right on the fixed safety line on the SOLID inner edge above the outer South cliff drop!
    const groundAtBase = getTerrainHeight(basePos.x, basePos.z);
    nfAnchorPos.set(basePos.x + seracRight.x * 1.6, groundAtBase + 1.02, basePos.z + seracRight.z * 1.6);
    setLetterbox(true);
    audio.setWindBoost(1.92);
    audio.playCarabinerClink(true);
  }

  function startAcceptance(playerPos) {
    if (active === 'acceptance') return;
    active = 'acceptance';
    acceptanceDone = true;
    elapsed = 0;
    hideSubtitle();
    if (endingCard) endingCard.classList.remove('is-visible');
    snapCamNext = true;
    basePos.copy(playerPos);
    setLetterbox(true);
    audio.setWindBoost(1.0);
    rootStyle.setProperty('--frost-intensity', '0');
    rootStyle.setProperty('--blur-px', '0px');
    rootStyle.setProperty('--blur-opacity', '0');
  }

  function startEndingFloat(playerPos) {
    active = 'ending_float';
    acceptanceDone = true;
    elapsed = 0;
    hideSubtitle();
    snapCamNext = false;
    if (playerPos) basePos.copy(playerPos);
    setLetterbox(true);
    audio.setWindBoost(1.0);
    rootStyle.setProperty('--frost-intensity', '0');
    rootStyle.setProperty('--blur-px', '0px');
    rootStyle.setProperty('--blur-opacity', '0');
    rootStyle.setProperty('--warmth-opacity', '0.14');
    if (endingCard) endingCard.classList.add('is-visible');
  }

  function dismissEnding() {
    if (active !== 'ending_float') return null;
    active = null;
    elapsed = 0;
    clearVisuals();
    // Face player straight into the sunrise horizon matching the ending vista
    return { finished: 'ending', yaw: -1.04, pitch: 0.06 };
  }

  function resetAll() {
    active = null;
    elapsed = 0;
    openingDone = false;
    regretDone = false;
    seracDone = false;
    nearfallDone = false;
    acceptanceDone = false;
    seracGroan1 = false;
    seracGroan2 = false;
    nfCrackFired = false;
    nfCatchFired = false;
    nfHaulCreakFired = false;
    clearVisuals();
    audio.setWindBoost(1.0);
  }

  function update(dt, time, playerPos, playerYaw, camera, climberRig, particles, dawn = 0) {
    if (!active) return null;
    elapsed += dt;

    if (active === 'opening') {
      const duration = 10.6;
      const t = elapsed;
      const p = clamp(t / duration, 0, 1);

      const trailAhead = sampleRouteByS(42);
      const trailYaw = Math.atan2(-(trailAhead.x - basePos.x), -(trailAhead.z - basePos.z));
      const fwdX = -Math.sin(trailYaw);
      const fwdZ = -Math.cos(trailYaw);
      const rightX = Math.cos(trailYaw);
      const rightZ = -Math.sin(trailYaw);
      const cY = getTerrainHeight(basePos.x, basePos.z);

      // Show climber hero standing peacefully at Camp II until final seamless glide into FP eyes
      const fadeIntoFP = smoothstep(duration - 1.15, duration - 0.15, t);
      climberRig.setRegretHands(false, 0, time);
      climberRig.root.visible = t < duration - 0.25;
      climberRig.fpRig.visible = false;
      climberRig.root.position.set(basePos.x, cY, basePos.z);
      climberRig.root.rotation.y = trailYaw;
      climberRig.update(dt, {
        speed: 0,
        stepPhase: 0,
        climbing: false,
        axeClimbing: false,
        mantling: false,
        slopePitch: 0.08,
        dawn,
        isThirdPerson: true,
        time,
      });

      // Dramatic sweeping arc behind Camp II climber soaring up toward K2 beneath the stars!
      const sweep = smoothstep(0.0, 0.78, p);
      const settle = smoothstep(0.72, 1.0, p);

      const backDist = mix(mix(12.2, 7.6, sweep), 0.0, settle);
      const sideOff = mix(mix(4.2, -2.0, sweep), 0.0, settle);
      const camH = mix(mix(6.2, 3.4, sweep), 1.82, settle);

      const cx = basePos.x - fwdX * backDist + rightX * sideOff;
      const cz = basePos.z - fwdZ * backDist + rightZ * sideOff;
      const groundAtCam = getTerrainHeight(cx, cz);
      const cy = Math.max(cY + camH, groundAtCam + (1.85 * (1 - settle) + 1.82 * settle));

      tempTargetPos.set(cx, cy, cz);
      if (snapCamNext) {
        camera.position.copy(tempTargetPos);
        snapCamNext = false;
      } else {
        camera.position.lerp(tempTargetPos, Math.min(1, dt * mix(3.2, 8.5, settle)));
      }

      // Sweep gaze from climber & towering starry K2 crest smoothly down to eye-level uphill trail pitch
      const gazeX = mix(SUMMIT_POS.x * 0.14 + basePos.x * 0.86, basePos.x + fwdX * 32, settle);
      const gazeZ = mix(SUMMIT_POS.z * 0.14 + basePos.z * 0.86, basePos.z + fwdZ * 32, settle);
      const gazeY = mix(mix(cY + 58, cY + 34, sweep), cY + 1.82 + Math.tan(0.26) * 32, settle);

      // Gentle organic aerial breathing
      tempLook.set(
        gazeX + Math.sin(time * 0.35) * 2.4 * (1 - fadeIntoFP),
        gazeY + Math.cos(time * 0.28) * 1.4 * (1 - fadeIntoFP),
        gazeZ
      );
      camera.lookAt(tempLook);

      if (t >= duration) {
        active = null;
        setLetterbox(false);
        return { finished: 'opening', yaw: trailYaw, pitch: 0.26 };
      }
      return { active: 'opening' };
    }

    if (active === 'regret') {
      const duration = 21.4;
      const t = elapsed;

      showSubtitle(REGRET_SUBTITLES, t);

      const envIn = smoothstep(0.0, 1.4, t);
      const envOut = 1.0 - smoothstep(duration - 2.0, duration, t);
      const env = envIn * envOut;

      heartbeatTimer -= dt;
      if (heartbeatTimer <= 0) {
        audio.playHeartbeat(0.75 + 0.25 * env);
        heartbeatTimer = t < 15.5 ? 0.56 : 0.78;
      }

      gaspTimer -= dt;
      if (gaspTimer <= 0) {
        audio.playBreath(true, 0.85 * env);
        gaspTimer = t < 15.5 ? 2.15 : 2.9;
      }

      const pulse = 0.90 + 0.10 * Math.sin(time * 4.8);
      rootStyle.setProperty('--frost-intensity', (0.86 * env * pulse).toFixed(3));
      rootStyle.setProperty('--blur-px', (7.5 * env).toFixed(2) + 'px');
      rootStyle.setProperty('--blur-opacity', (0.95 * env).toFixed(3));
      rootStyle.setProperty('--warmth-opacity', '0');

      const campYaw = Math.atan2(-(CAMP_IV_POS.x - playerPos.x), -(CAMP_IV_POS.z - playerPos.z));
      const upYaw = playerYaw;

      let targetYaw = upYaw;
      let targetPitch = -0.44;
      if (t < 5.4) {
        targetPitch = mix(0.08, -0.48, smoothstep(0.0, 1.8, t));
        targetYaw = upYaw + Math.sin(t * 0.8) * 0.12;
      } else if (t < 10.3) {
        targetPitch = -0.42 + Math.sin(t * 1.9) * 0.05;
        targetYaw = upYaw - 0.18 * smoothstep(5.4, 8.2, t);
      } else if (t < 15.6) {
        const turnBack = smoothstep(10.3, 12.6, t);
        let dYaw = campYaw - upYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        targetYaw = upYaw + dYaw * turnBack * 0.88;
        targetPitch = mix(-0.42, -0.14, turnBack);
      } else {
        const turnUp = smoothstep(15.6, 18.6, t);
        let dYaw = campYaw - upYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        targetYaw = upYaw + dYaw * (1.0 - turnUp) * 0.88;
        targetPitch = mix(-0.14, 0.28, turnUp);
      }

      const shiver = (0.85 - 0.35 * smoothstep(16.0, 21.0, t)) * env;
      const jx = (Math.sin(time * 27.3) * 0.008 + Math.sin(time * 41.7) * 0.005) * shiver;
      const jy = (Math.sin(time * 31.1) * 0.009 + Math.cos(time * 19.4) * 0.006 + Math.sin(time * 2.8) * 0.012) * shiver;
      const jz = Math.sin(time * 23.8) * 0.024 * shiver;

      const py = getTerrainHeight(playerPos.x, playerPos.z);
      camera.position.set(
        playerPos.x + Math.sin(time * 14.5) * 0.018 * shiver,
        py + 1.72 - 0.10 * smoothstep(0.0, 2.0, t) * envOut + Math.sin(time * 2.6) * 0.035 * shiver,
        playerPos.z
      );
      camera.rotation.order = 'YXZ';
      camera.rotation.y = targetYaw + jx;
      camera.rotation.x = clamp(targetPitch + jy, -1.25, 1.2);
      camera.rotation.z = jz;

      climberRig.root.visible = false;
      climberRig.fpRig.visible = true;
      climberRig.setRegretHands(true, env, time);

      if (t >= duration) {
        active = null;
        climberRig.setRegretHands(false, 0, time);
        clearVisuals();
        audio.setWindBoost(1.0);
        return { finished: 'regret', yaw: upYaw, pitch: 0.24 };
      }
      return { active: 'regret', handsIntensity: env };
    }

    if (active === 'serac') {
      const duration = 9.6;
      const t = elapsed;

      showSubtitle(SERAC_SUBTITLES, t);

      const envIn = smoothstep(0.0, 1.1, t);
      const envOut = 1.0 - smoothstep(duration - 1.4, duration, t);
      const env = envIn * envOut;

      // Deep glacier ice groans echoing overhead!
      if (!seracGroan1 && t >= 0.22) {
        seracGroan1 = true;
        audio.playIceGroan(0.95);
      }
      if (!seracGroan2 && t >= 5.05) {
        seracGroan2 = true;
        audio.playIceGroan(0.58);
      }

      // Cascading overhead spindrift pouring off the right-flank overhanging seracs
      if (particles && t >= 0.35 && t <= 5.6) {
        cascadeTimer -= dt;
        if (cascadeTimer <= 0) {
          cascadeTimer = 0.22;
          cascadePos.set(
            playerPos.x + seracRight.x * 9.5 + seracFwd.x * 8.0,
            playerPos.y + 4.5,
            playerPos.z + seracRight.z * 9.5 + seracFwd.z * 8.0
          );
          particles.emitSeracCascade(cascadePos, dawn);
        }
      }

      rootStyle.setProperty('--frost-intensity', (0.26 * env).toFixed(3));
      rootStyle.setProperty('--blur-px', (2.4 * env).toFixed(2) + 'px');
      rootStyle.setProperty('--blur-opacity', (0.45 * env).toFixed(3));
      rootStyle.setProperty('--warmth-opacity', '0');

      // Tight FP gaze tilting sharply upward toward the looming blue serac wall on the right flank
      const wallYaw = Math.atan2(-(seracFwd.x * 0.56 + seracRight.x * 0.83), -(seracFwd.z * 0.56 + seracRight.z * 0.83));
      const trailYaw = Math.atan2(-seracFwd.x, -seracFwd.z);

      let targetYaw = wallYaw;
      let targetPitch = 0.58;
      if (t < 4.9) {
        const upTilt = smoothstep(0.0, 1.8, t);
        let dYaw = wallYaw - trailYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        targetYaw = trailYaw + dYaw * upTilt;
        targetPitch = mix(0.18, 0.72, upTilt) + Math.sin(time * 1.4) * 0.025;
      } else {
        const backToLine = smoothstep(4.9, 8.2, t);
        let dYaw = wallYaw - trailYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        targetYaw = trailYaw + dYaw * (1.0 - backToLine);
        targetPitch = mix(0.70, 0.24, backToLine);
      }

      // Low dread rumble micro-shake synced with the groan burst
      const rumbleEnv = Math.exp(-Math.max(0, t - 0.3) * 0.55) * 0.8 + Math.exp(-Math.max(0, t - 5.1) * 0.7) * 0.4;
      const tremor = (0.006 + rumbleEnv * 0.009) * env;

      const py = getTerrainHeight(playerPos.x, playerPos.z);
      camera.position.set(
        playerPos.x + Math.sin(time * 24.0) * tremor * 1.8,
        py + 1.78 + Math.sin(time * 1.8) * 0.022 + Math.cos(time * 29.0) * tremor * 1.6,
        playerPos.z
      );
      camera.rotation.order = 'YXZ';
      camera.rotation.y = targetYaw + Math.sin(time * 18.7) * tremor;
      camera.rotation.x = clamp(targetPitch + Math.cos(time * 22.1) * tremor, -1.25, 1.25);
      camera.rotation.z = Math.sin(time * 15.3) * tremor * 1.5;

      climberRig.setRegretHands(false, 0, time);
      climberRig.root.visible = false;
      climberRig.fpRig.visible = false;

      if (t >= duration) {
        active = null;
        clearVisuals();
        audio.setWindBoost(1.0);
        return { finished: 'serac', yaw: trailYaw, pitch: 0.24 };
      }
      return { active: 'serac' };
    }

    if (active === 'nearfall') {
      const duration = 26.8;
      const t = elapsed;
      showSubtitle(NEARFALL_SUBTITLES, t);

      const baseY = getTerrainHeight(basePos.x, basePos.z);
      const trailYaw = Math.atan2(-seracFwd.x, -seracFwd.z);

      let hanging = 0;
      let hauling = 0;
      let kneeling = 0;
      let tremor = 0;
      let cx = basePos.x;
      let cy = baseY;
      let cz = basePos.z;
      let cYaw = trailYaw;
      let camTargetX = basePos.x;
      let camTargetY = baseY + 1.8;
      let camTargetZ = basePos.z;
      let lookX = basePos.x;
      let lookY = baseY + 1.0;
      let lookZ = basePos.z;

      // Outer South cliff abyss direction (-seracRight) — guaranteed real 28m drop right next to path!
      const fallX = -seracRight.x;
      const fallZ = -seracRight.z;

      if (t < 3.6) {
        // Beat 1 — The Slip: cornice shears away beneath outer crampon & climber plunges off sheer outer edge!
        if (!nfCrackFired && t >= 0.45) {
          nfCrackFired = true;
          audio.playCorniceCrack();
          if (particles) particles.emitCorniceShear(new THREE.Vector3(basePos.x + fallX * 2.2, baseY, basePos.z + fallZ * 2.2), dawn);
        }
        const slipP = smoothstep(0.55, 3.6, t);
        const dropCurve = slipP * slipP;
        const outDist = dropCurve * 11.2;
        cx = basePos.x + fallX * outDist;
        cz = basePos.z + fallZ * outDist;
        const gClimber = getTerrainHeight(cx, cz);
        cy = Math.max(gClimber + 0.55, baseY - dropCurve * 3.8);
        hanging = smoothstep(1.0, 2.5, t);
        cYaw = Math.atan2(-fallX, -fallZ) + Math.PI + dropCurve * 0.35;

        camTargetX = basePos.x + fallX * (4.5 + slipP * 11.5) - seracFwd.x * 6.5;
        camTargetZ = basePos.z + fallZ * (4.5 + slipP * 11.5) - seracFwd.z * 6.5;
        const gCam = getTerrainHeight(camTargetX, camTargetZ);
        camTargetY = Math.max(gCam + 1.8, baseY + 1.8 - dropCurve * 1.6);
        lookX = cx; lookY = cy + 0.85; lookZ = cz;
        rootStyle.setProperty('--frost-intensity', (0.28 + dropCurve * 0.28).toFixed(3));
      } else if (t < 10.6) {
        // Beat 2 — The Catch & Swing: taut tether arrests fall in REAL open air above the 28m misty drop!
        const p = (t - 3.6) / 7.0;
        if (!nfCatchFired && t >= 3.95) {
          nfCatchFired = true;
          audio.playCarabinerClink(true);
          audio.playRopeCreak(1.0);
          audio.playBreath(true, 0.95);
          audio.playHeartbeat(0.95);
        }
        const catchSnap = t < 4.2 ? smoothstep(3.6, 4.05, t) : 1.0;
        const bounce = t >= 4.0 ? Math.exp(-(t - 4.0) * 2.2) * Math.sin((t - 4.0) * 14.0) * 0.42 : 0;
        const swingAng = Math.sin((t - 4.0) * 1.15) * (0.48 * (1.0 - p * 0.32));
        const tetherDrop = 3.8 + catchSnap * 1.85 + bounce;

        const outDist = 11.8 + Math.sin(swingAng) * 1.6;
        cx = basePos.x + fallX * outDist + seracFwd.x * Math.cos(swingAng) * 0.85;
        cz = basePos.z + fallZ * outDist + seracFwd.z * Math.cos(swingAng) * 0.85;
        const gClimber = getTerrainHeight(cx, cz);
        cy = Math.max(gClimber + 1.4, baseY - tetherDrop);
        hanging = 1.0;
        cYaw = Math.atan2(-fallX, -fallZ) + Math.sin((t - 4.0) * 0.85) * 0.55;

        const orbit = p * 0.9;
        const jolt = t >= 3.95 && t <= 4.6 ? Math.exp(-(t - 3.95) * 6.0) * 0.45 : 0;
        camTargetX = basePos.x + fallX * (18.8 - orbit * 1.8) - seracFwd.x * (6.2 - orbit * 3.8) + Math.sin(time * 32) * jolt;
        camTargetZ = basePos.z + fallZ * (18.8 - orbit * 1.8) - seracFwd.z * (6.2 - orbit * 3.8);
        const gCam = getTerrainHeight(camTargetX, camTargetZ);
        // Frame climber hanging against the towering snow ridge lip & swirling twilight mist!
        camTargetY = Math.max(gCam + 2.2, baseY - 2.6 + Math.cos(time * 28) * jolt);
        lookX = cx * 0.72 + basePos.x * 0.28;
        lookY = cy + 2.1;
        lookZ = cz * 0.72 + basePos.z * 0.28;
        rootStyle.setProperty('--frost-intensity', (0.44 + Math.sin(time * 3.8) * 0.08).toFixed(3));
        rootStyle.setProperty('--blur-px', '2.6px');
        rootStyle.setProperty('--blur-opacity', '0.48');
      } else if (t < 16.0) {
        // Beat 3 — The Scramble Back: hand-over-hand haul straight up the sheer outer edge onto the path!
        if (!nfHaulCreakFired) {
          nfHaulCreakFired = true;
          audio.playRopeCreak(0.75);
        }
        gaspTimer -= dt;
        if (gaspTimer <= 0) {
          audio.playBreath(true, 0.82);
          gaspTimer = 1.85;
        }
        const p = smoothstep(10.6, 15.8, t);
        const outDist = mix(11.8, 0.0, p);
        cx = basePos.x + fallX * outDist;
        cz = basePos.z + fallZ * outDist;
        const gClimber = getTerrainHeight(cx, cz);
        cy = Math.max(gClimber + 0.15, mix(baseY - 5.4, baseY, smoothstep(0.0, 0.90, p)));
        hauling = 1.0 - smoothstep(0.82, 1.0, p);
        hanging = 1.0 - smoothstep(0.0, 0.25, p);
        cYaw = Math.atan2(fallX, fallZ) + (1.0 - p) * 0.2;

        camTargetX = basePos.x + fallX * (13.5 - p * 8.2) - seracFwd.x * (5.6 - p * 2.2);
        camTargetZ = basePos.z + fallZ * (13.5 - p * 8.2) - seracFwd.z * (5.6 - p * 2.2);
        const gCam = getTerrainHeight(camTargetX, camTargetZ);
        camTargetY = Math.max(gCam + 1.9, mix(baseY - 1.2, baseY + 2.1, p));
        lookX = cx; lookY = cy + 0.95; lookZ = cz;
        rootStyle.setProperty('--frost-intensity', '0.38');
        rootStyle.setProperty('--blur-px', '2.0px');
        rootStyle.setProperty('--blur-opacity', '0.40');
      } else if (t < 23.8) {
        // Beat 4 — The Breakdown & Willpower: collapse to knees gripping planted ice axe, ragged breath!
        const kneelIn = smoothstep(16.0, 17.0, t);
        heartbeatTimer -= dt;
        if (heartbeatTimer <= 0) {
          audio.playHeartbeat(0.82);
          heartbeatTimer = 0.64;
        }
        gaspTimer -= dt;
        if (gaspTimer <= 0) {
          audio.playBreath(true, 0.92);
          gaspTimer = 1.75;
        }
        kneeling = kneelIn;
        tremor = 0.88 - smoothstep(22.0, 23.8, t) * 0.45;
        const shX = Math.sin(time * 24.0) * 0.032 * tremor;
        const shY = Math.cos(time * 19.5) * 0.024 * tremor;

        // Frame from outer-front side so fixed safety rope sits CLEANLY behind the kneeling climber
        // and both knees + single planted ice axe rest visibly flush on solid trail snow!
        camTargetX = basePos.x + fallX * 1.95 + seracFwd.x * 2.95 + shX;
        camTargetZ = basePos.z + fallZ * 1.95 + seracFwd.z * 2.95;
        camTargetY = Math.max(baseY + 1.15, getTerrainHeight(camTargetX, camTargetZ) + 0.95) + shY;
        lookX = basePos.x; lookY = baseY + 0.62; lookZ = basePos.z;
        const pulse = 0.9 + 0.1 * Math.sin(time * 4.5);
        rootStyle.setProperty('--frost-intensity', (0.64 * pulse).toFixed(3));
        rootStyle.setProperty('--blur-px', '3.8px');
        rootStyle.setProperty('--blur-opacity', '0.62');
      } else {
        // Beat 5 — The Push Onward: heavily force back onto feet & glide smoothly behind into WASD control!
        const standP = smoothstep(23.8, 26.8, t);
        kneeling = 1.0 - smoothstep(23.8, 25.4, t);
        tremor = 0.35 * (1.0 - standP);

        const endBackX = basePos.x - seracFwd.x * 5.2 - seracRight.x * 0.6;
        const endBackZ = basePos.z - seracFwd.z * 5.2 - seracRight.z * 0.6;
        camTargetX = mix(basePos.x + fallX * 1.95 + seracFwd.x * 2.95, endBackX, standP);
        camTargetZ = mix(basePos.z + fallZ * 1.95 + seracFwd.z * 2.95, endBackZ, standP);
        camTargetY = Math.max(mix(baseY + 1.05, baseY + 2.0, standP), getTerrainHeight(camTargetX, camTargetZ) + 1.15);
        lookX = basePos.x + seracFwd.x * (standP * 10);
        lookY = baseY + mix(0.62, 1.85, standP);
        lookZ = basePos.z + seracFwd.z * (standP * 10);
        rootStyle.setProperty('--frost-intensity', (0.36 * (1.0 - standP)).toFixed(3));
        rootStyle.setProperty('--blur-px', (2.2 * (1.0 - standP)).toFixed(2) + 'px');
        rootStyle.setProperty('--blur-opacity', (0.42 * (1.0 - standP)).toFixed(3));
      }

      // Position climber & live taut safety rope tether anchored on the ridge lip!
      nfClimberPos.set(cx, cy, cz);
      climberRig.setRegretHands(false, 0, time);
      climberRig.root.visible = true;
      climberRig.fpRig.visible = false;
      climberRig.root.position.copy(nfClimberPos);
      climberRig.root.rotation.y = cYaw;
      climberRig.updateTether(t < 16.4, nfAnchorPos, nfClimberPos, true);
      climberRig.update(dt, {
        speed: 0,
        stepPhase: 0,
        climbing: false,
        axeClimbing: false,
        mantling: false,
        slopePitch: 0,
        dawn,
        isThirdPerson: true,
        time,
        fatigue: 0.78,
        gustStrength: 0.85,
        cloudBelt: 0.9,
        hanging,
        hauling,
        kneeling,
        tremor,
        postFallExhaustion: 0.9,
      });

      tempTargetPos.set(camTargetX, camTargetY, camTargetZ);
      if (snapCamNext) {
        camera.position.copy(tempTargetPos);
        snapCamNext = false;
      } else {
        camera.position.lerp(tempTargetPos, Math.min(1, dt * 4.8));
      }
      tempLook.set(lookX, lookY, lookZ);
      camera.lookAt(tempLook);

      if (t >= duration) {
        active = null;
        climberRig.updateTether(false, null, nfClimberPos, true);
        clearVisuals();
        audio.setWindBoost(1.0);
        return { finished: 'nearfall', yaw: trailYaw, pitch: 0.20, triggerExhaustion: true };
      }
      return { active: 'nearfall' };
    }

    if (active === 'acceptance') {
      const duration = 23.2;
      const t = elapsed;
      showSubtitle(ACCEPTANCE_SUBTITLES, t);

      const envIn = smoothstep(0.0, 2.4, t);
      const envOut = 1.0 - smoothstep(duration - 2.2, duration, t) * 0.55;
      rootStyle.setProperty('--warmth-opacity', (0.44 * envIn * envOut).toFixed(3));
      rootStyle.setProperty('--frost-intensity', '0');
      rootStyle.setProperty('--blur-px', '0px');
      rootStyle.setProperty('--blur-opacity', '0');

      climberRig.setRegretHands(false, 0, time);
      climberRig.root.visible = true;
      climberRig.fpRig.visible = false;
      const cY = getTerrainHeight(playerPos.x, playerPos.z);
      climberRig.root.position.set(playerPos.x, cY, playerPos.z);
      climberRig.root.rotation.y = -1.04;
      climberRig.update(dt, {
        speed: 0,
        stepPhase: 0,
        climbing: false,
        axeClimbing: false,
        mantling: false,
        slopePitch: 0,
        dawn: 1.0,
        isThirdPerson: true,
        time,
      });

      const p = clamp(t / duration, 0, 1);
      const arcAng = mix(3.75, 4.35, smoothstep(0.0, 1.0, p));
      const rad = mix(6.8, 9.6, smoothstep(0.0, 1.0, p));
      const cx = SUMMIT_POS.x + Math.sin(arcAng) * rad;
      const cz = SUMMIT_POS.z + Math.cos(arcAng) * rad;
      const sY = getTerrainHeight(SUMMIT_POS.x, SUMMIT_POS.z);
      const cy = Math.max(getTerrainHeight(cx, cz) + 1.9, sY + mix(2.2, 3.1, p));

      tempTargetPos.set(cx, cy, cz);
      if (snapCamNext) {
        camera.position.copy(tempTargetPos);
        snapCamNext = false;
      } else {
        camera.position.lerp(tempTargetPos, Math.min(1, dt * 2.4));
        camera.position.y = Math.max(camera.position.y, getTerrainHeight(camera.position.x, camera.position.z) + 1.6);
      }
      tempLook.set(SUMMIT_POS.x + 1.6, sY + 1.65, SUMMIT_POS.z - 1.4);
      camera.lookAt(tempLook);

      if (t >= duration) {
        // Seamless transition straight into the floating summit vista & title card!
        startEndingFloat(playerPos);
        return { active: 'ending_float' };
      }
      return { active: 'acceptance' };
    }

    if (active === 'ending_float') {
      const t = elapsed;
      const blend = smoothstep(0.0, 5.2, t);

      climberRig.setRegretHands(false, 0, time);
      climberRig.root.visible = true;
      climberRig.fpRig.visible = false;
      const cY = getTerrainHeight(basePos.x, basePos.z);
      climberRig.root.position.set(basePos.x, cY, basePos.z);
      climberRig.root.rotation.y = -1.04;
      climberRig.update(dt, {
        speed: 0,
        stepPhase: 0,
        climbing: false,
        axeClimbing: false,
        mantling: false,
        slopePitch: 0,
        dawn: 1.0,
        isThirdPerson: true,
        time,
      });

      // Float gracefully directly behind & slightly above the upright mountaineer facing sunrise!
      // Climber faces yaw = -1.04 (ENE forward = +0.862, -0.506); behind = (-0.862, +0.506) => angle 5.243 rad.
      // Frame climber slightly left-of-center (5.06 rad) so golden horizon & prayer flags shine wide!
      const arcAng = mix(4.35, 5.06, blend) + Math.sin(time * 0.18) * 0.045;
      const rad = mix(9.6, 11.2, blend) + Math.cos(time * 0.23) * 0.45;
      const sY = getTerrainHeight(SUMMIT_POS.x, SUMMIT_POS.z);

      const cx = basePos.x + Math.sin(arcAng) * rad;
      const cz = basePos.z + Math.cos(arcAng) * rad;
      const hoverY = Math.sin(time * 0.52) * 0.22 + Math.cos(time * 0.31) * 0.10;
      const cy = Math.max(getTerrainHeight(cx, cz) + 2.0, sY + mix(3.1, 4.05, blend) + hoverY);

      tempTargetPos.set(cx, cy, cz);
      if (snapCamNext) {
        camera.position.copy(tempTargetPos);
        snapCamNext = false;
      } else {
        camera.position.lerp(tempTargetPos, Math.min(1, dt * 1.45));
        camera.position.y = Math.max(camera.position.y, getTerrainHeight(camera.position.x, camera.position.z) + 1.8);
      }

      // Gentle breathing horizon look toward glowing Karakoram sunrise & prayer flags
      const fwdX = -Math.sin(-1.04);
      const fwdZ = -Math.cos(-1.04);
      tempLook.set(
        basePos.x + fwdX * 16 + Math.sin(time * 0.27) * 0.55,
        cY + 2.35 + Math.cos(time * 0.34) * 0.22,
        basePos.z + fwdZ * 16
      );
      camera.lookAt(tempLook);
      return { active: 'ending_float' };
    }

    return null;
  }

  return {
    startOpening,
    startRegret,
    startSerac,
    startNearfall,
    startAcceptance,
    startEndingFloat,
    dismissEnding,
    update,
    resetAll,
    isActive: () => active !== null,
    isEndingFloat: () => active === 'ending_float',
    getActiveName: () => active,
    hasOpeningPlayed: () => openingDone,
    hasRegretPlayed: () => regretDone,
    hasSeracPlayed: () => seracDone,
    hasNearfallPlayed: () => nearfallDone,
    hasAcceptancePlayed: () => acceptanceDone,
    markOpeningSeen: () => { openingDone = true; },
    markRegretSeen: () => { regretDone = true; },
    markSeracSeen: () => { seracDone = true; },
    markNearfallSeen: () => { nearfallDone = true; },
    _forceTime: (tSec) => { elapsed = tSec; snapCamNext = true; },
  };
}
