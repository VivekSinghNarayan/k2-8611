import * as THREE from 'three';

// Overhauled Procedural High-Altitude Expedition Mountaineer:
// - Fluid weight-shifted crampon step cycle with asymmetric knee lift & ankle slope compensation
// - Split pelvis / upperTorso groups for true hip-shoulder counter-rotation!
// - Dynamic terrain lean + heavy crosswind lean + Death Zone (>8,000m) fatigued trudge
//   that visibly straightens into calm, upright awe upon reaching the 8,611m summit plateau!
// - Expressive head-tracking turning helmet/goggles toward nearby landmarks, ropes, seracs, & rising sun
// - Diegetic Ice-Axe Wind Brace pose (C / Ctrl) and Contemplative Rest / Sit pose (R)
// - First-person ice axes + trembling rounded mittens (Regret cutscene) + carabiner/tether

function makeIceAxe(steelMat, shaftMat, gripMat) {
  const axe = new THREE.Group();

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.017, 0.62, 10),
    shaftMat
  );
  shaft.position.y = -0.18;
  axe.add(shaft);

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.021, 0.16, 10),
    gripMat
  );
  grip.position.y = -0.44;
  axe.add(grip);

  const pick = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.022, 0.016),
    steelMat
  );
  pick.position.set(0.08, 0.11, 0);
  pick.rotation.z = -0.32;
  axe.add(pick);

  const adze = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.026, 0.045),
    steelMat
  );
  adze.position.set(-0.045, 0.12, 0);
  adze.rotation.z = 0.2;
  axe.add(adze);

  return axe;
}

export function createClimberRig() {
  const root = new THREE.Group();

  const suitMat = new THREE.MeshStandardMaterial({ color: 0xd84622, roughness: 0.72, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x314056, roughness: 0.68, metalness: 0.10 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x2c3a4f, roughness: 0.80, metalness: 0.06 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xd8a84e, roughness: 0.9, metalness: 0.0 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xecf1f8, roughness: 0.28, metalness: 0.12 });
  const goggleMat = new THREE.MeshStandardMaterial({ color: 0x182538, roughness: 0.08, metalness: 0.92 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.88 });
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x3a485e, roughness: 0.40, metalness: 0.68 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x222936, roughness: 0.82 });

  // Pelvis pivot (drives vertical bob, lateral weight shift, sit/crouch height & hip sway)
  const body = new THREE.Group();
  body.position.y = 0.92;
  root.add(body);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.21, 0.09, 14), trimMat);
  belt.scale.set(1.06, 1.0, 0.82);
  belt.position.set(0, 0.03, 0);
  body.add(belt);

  // Split upper torso pivot for hip/shoulder counter-rotation, fatigue bow & wind lean!
  const upperTorso = new THREE.Group();
  upperTorso.position.y = 0.08;
  body.add(upperTorso);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.20, 0.34, 8, 18), suitMat);
  torso.position.y = 0.17;
  torso.scale.set(1.08, 1.0, 0.84);
  torso.castShadow = true;
  upperTorso.add(torso);

  for (let b = 0; b < 3; b++) {
    const baffle = new THREE.Mesh(
      new THREE.TorusGeometry(0.195 - b * 0.008, 0.042, 8, 20),
      suitMat
    );
    baffle.scale.set(1.08, 1.0, 0.84);
    baffle.rotation.x = Math.PI * 0.5;
    baffle.position.y = 0.06 + b * 0.135;
    upperTorso.add(baffle);
  }

  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.33), trimMat);
  yoke.position.set(0, 0.37, 0);
  yoke.castShadow = true;
  upperTorso.add(yoke);

  const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.26, 6, 14), packMat);
  pack.scale.set(1.12, 1.0, 0.72);
  pack.position.set(0, 0.22, 0.22);
  pack.castShadow = true;
  upperTorso.add(pack);

  const padMat = new THREE.MeshStandardMaterial({ color: 0x3b4d5e, roughness: 0.92 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 10), padMat);
  pad.rotation.z = Math.PI * 0.5;
  pad.position.set(0, 0.01, 0.27);
  upperTorso.add(pad);

  const ropeCoil = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.028, 8, 20), ropeMat);
  ropeCoil.position.set(0, 0.45, 0.22);
  ropeCoil.rotation.x = Math.PI * 0.44;
  upperTorso.add(ropeCoil);

  // Fluttering backpack webbing straps & jacket waist pull-tabs driven by gusts & whiteout belt!
  const strapMat = new THREE.MeshStandardMaterial({ color: 0xdf6b24, roughness: 0.78, side: THREE.DoubleSide });
  const packStraps = [];
  for (const side of [-1, 1]) {
    const sGeo = new THREE.PlaneGeometry(0.032, 0.28, 1, 3);
    sGeo.translate(0, -0.14, 0);
    const strap = new THREE.Mesh(sGeo, strapMat);
    strap.position.set(side * 0.14, 0.09, 0.30);
    upperTorso.add(strap);
    packStraps.push({ mesh: strap, side, len: 0.28, phase: side * 1.4 });
  }
  const hemTabs = [];
  for (const side of [-1, 1]) {
    const hGeo = new THREE.PlaneGeometry(0.065, 0.16, 1, 2);
    hGeo.translate(0, -0.08, 0);
    const tab = new THREE.Mesh(hGeo, suitMat);
    tab.position.set(side * 0.17, 0.02, 0.14);
    upperTorso.add(tab);
    hemTabs.push({ mesh: tab, side, phase: side * 2.1 + 0.7 });
  }

  // Expressive Head / Helmet / Goggles (turns smoothly toward landmarks, ropes, seracs & sun!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.60, -0.02);
  upperTorso.add(headGroup);

  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 14), trimMat);
  hood.castShadow = true;
  headGroup.add(hood);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.165, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    helmetMat
  );
  helmet.position.y = 0.015;
  helmet.castShadow = true;
  headGroup.add(helmet);

  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.075, 0.06), goggleMat);
  goggles.position.set(0, 0.02, -0.14);
  headGroup.add(goggles);

  const lampBulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.0, 1.55) });
  const headlamp = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.032, 0.03), lampBulbMat);
  headlamp.position.set(0, 0.095, -0.155);
  headGroup.add(headlamp);

  const headlampLight = new THREE.SpotLight(0xfff0d4, 16, 48, Math.PI * 0.25, 0.65, 1.35);
  headlampLight.position.set(0, 0.095, -0.36);
  const lampTarget = new THREE.Object3D();
  lampTarget.position.set(0, -1.6, -12.0);
  headGroup.add(lampTarget);
  headlampLight.target = lampTarget;
  headGroup.add(headlampLight);

  // Articulated Legs + Ankle Pivot + Crampons
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135, 0.0, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.26, 6, 12), suitMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    hip.add(knee);

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.26, 6, 12), trimMat);
    calf.position.y = -0.20;
    calf.castShadow = true;
    knee.add(calf);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.41, 0);
    knee.add(ankle);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.26), gripMat);
    boot.position.set(0, -0.01, -0.04);
    boot.castShadow = true;
    ankle.add(boot);

    const crampon = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.025, 0.24), steelMat);
    crampon.position.set(0, -0.07, -0.055);
    ankle.add(crampon);

    // Seamless rounded knee joint articulation + subtle front cap (no boxy protrusion!)
    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), trimMat);
    kneeJoint.position.set(0, 0.0, 0.0);
    kneeJoint.castShadow = true;
    knee.add(kneeJoint);

    const toePointL = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.055, 4), steelMat);
    toePointL.rotation.x = -Math.PI * 0.5;
    toePointL.position.set(-0.04, -0.072, -0.195);
    ankle.add(toePointL);
    const toePointR = toePointL.clone();
    toePointR.position.x = 0.04;
    ankle.add(toePointR);

    return { hip, knee, ankle };
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg.hip, rightLeg.hip);

  // Articulated Arms attached to upperTorso so shoulders counter-rotate with every stride!
  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.28, 0.37, 0);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.22, 6, 10), suitMat);
    upper.position.y = -0.17;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.34;
    shoulder.add(elbow);

    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.20, 6, 10), trimMat);
    fore.position.y = -0.15;
    fore.castShadow = true;
    elbow.add(fore);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), gripMat);
    glove.position.set(0, -0.31, -0.01);
    elbow.add(glove);

    // Pivot right at the axe head inside the glove for natural cane carry & brace plant!
    const axePivot = new THREE.Group();
    axePivot.position.set(side * 0.015, -0.31, -0.02);
    const axe = makeIceAxe(steelMat, shaftMat, gripMat);
    axe.position.set(0, -0.11, 0);
    axePivot.add(axe);
    axePivot.rotation.set(-0.34, Math.PI * 0.5, side * 0.06);
    elbow.add(axePivot);

    return { shoulder, elbow, axe: axePivot };
  }

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  upperTorso.add(leftArm.shoulder, rightArm.shoulder);

  // === First-Person Hands, Ice Axes & Rounded Tremor Mittens (Regret Cutscene) ===
  const fpRig = new THREE.Group();
  const fpLeftAxe = makeIceAxe(steelMat, shaftMat, gripMat);
  const fpRightAxe = makeIceAxe(steelMat, shaftMat, gripMat);
  fpLeftAxe.position.set(-0.38, -0.78, -0.52);
  fpRightAxe.position.set(0.38, -0.78, -0.52);
  fpLeftAxe.rotation.set(0.28, -0.32, -0.22);
  fpRightAxe.rotation.set(0.28, 0.32, 0.22);
  fpRig.add(fpLeftAxe, fpRightAxe);

  const gloveShellMat = new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.90, metalness: 0.04 });
  const glovePalmMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.96, metalness: 0.02 });
  const gloveCuffMat = new THREE.MeshStandardMaterial({ color: 0xb83818, roughness: 0.84 });
  const makeGlovedHand = (side) => {
    const hg = new THREE.Group();
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.078, 0.24, 14), gloveCuffMat);
    cuff.rotation.x = Math.PI * 0.44;
    cuff.position.set(0, -0.07, 0.14);
    hg.add(cuff);
    const gaiter = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.012, 8, 16), glovePalmMat);
    gaiter.position.set(0, -0.02, 0.05);
    hg.add(gaiter);
    const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.062, 8, 14), gloveShellMat);
    palm.rotation.x = Math.PI * 0.48;
    palm.scale.set(1.22, 1.0, 0.68);
    palm.position.set(0, 0, -0.02);
    hg.add(palm);
    const fLens = [0.054, 0.066, 0.062, 0.048];
    for (let f = 0; f < 4; f++) {
      const fx = -0.036 + f * 0.024;
      const fin = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, fLens[f], 6, 10), gloveShellMat);
      fin.rotation.x = Math.PI * 0.34;
      fin.position.set(fx, -0.012 - (f === 1 || f === 2 ? 0.002 : 0), -0.088 - (f === 1 ? 0.008 : 0));
      hg.add(fin);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.048, 6, 10), glovePalmMat);
    thumb.rotation.set(Math.PI * 0.34, 0, side * -0.58);
    thumb.position.set(side * -0.058, -0.006, -0.032);
    hg.add(thumb);
    return hg;
  };

  const regretHands = new THREE.Group();
  const handL = makeGlovedHand(-1);
  const handR = makeGlovedHand(1);
  handL.position.set(-0.18, -0.145, -0.64);
  handR.position.set(0.18, -0.145, -0.64);
  regretHands.add(handL, handR);
  regretHands.visible = false;
  fpRig.add(regretHands);

  // World-space metallic carabiner & taut tether cord
  const carabinerGroup = new THREE.Group();
  const binerGate = new THREE.Mesh(
    new THREE.TorusGeometry(0.095, 0.018, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0xe2b84a, roughness: 0.22, metalness: 0.92 })
  );
  carabinerGroup.add(binerGate);
  carabinerGroup.visible = false;

  const tetherGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const tetherMat = new THREE.LineBasicMaterial({ color: 0xf4a83a, linewidth: 2 });
  const tetherLine = new THREE.Line(tetherGeo, tetherMat);
  tetherLine.frustumCulled = false;
  tetherLine.visible = false;

  const damp = THREE.MathUtils.damp;
  const clamp = THREE.MathUtils.clamp;
  const lerp = THREE.MathUtils.lerp;

  const THIGH_LEN = 0.44;
  const SHIN_LEN = 0.41;
  const BOOT_SOLE_OFFSET = 0.0825;

  // Store default cane-carry ice-axe orientations (head in hand, shaft angling down-back!)
  const DEFAULT_AXE_ROT_L = { x: -0.34, y: Math.PI * 0.5, z: -0.06 };
  const DEFAULT_AXE_ROT_R = { x: -0.34, y: Math.PI * 0.5, z: 0.06 };

  // Smoothed procedural pose accumulators (prevents snappy transitions between all states)
  let fpLift = 0;
  let moveBlend = 0;
  let sprintBlend = 0;
  let braceBlend = 0;
  let restBlend = 0;
  let clipBlend = 0;
  let shieldBlend = 0;
  let hangBlend = 0;
  let haulBlend = 0;
  let kneelBlend = 0;
  let headYaw = 0;
  let headPitch = 0;
  let headRoll = 0;
  let smoothLean = 0;
  let smoothCrossTilt = 0;
  let smoothSlopePitch = 0;
  let smoothFatigue = 0;
  let smoothGust = 0;
  let stumbleTimer = 0;
  let stumbleDir = 1;
  let lastStumbleWave = 0;
  let nextStumbleCooldown = 14.0;
  let curPhase = 0;

  // Biomechanical gait cycle evaluator (left at stepPhase, right at stepPhase + PI)
  // Guaranteed invariant: knee.rotation.x <= 0 (strictly anatomical backward shin flexion!)
  function evalLegCycle(phi, strideAmp, kneeSwingAmp, slopeBoost, fatigueAmt, moveW) {
    const s = Math.sin(phi);
    const c = Math.cos(phi);
    // Swing bell peaks at mid-swing (phi = 0, foot clearing ground directly beneath hip)
    const swingBell = Math.pow(Math.max(0, c), 1.25);
    // Cushioned weight-bearing knee flexion peaks at mid-stance (phi = PI)
    const stanceCushion = Math.pow(Math.max(0, -c), 1.15);
    // Subtle push-off flexion leaving toe-off (phi ~ -PI/2)
    const toeOffFlex = Math.pow(Math.max(0, -s), 1.45) * 0.20;

    const hipLift = swingBell * (0.18 + slopeBoost * 0.28);
    const hip = (s * strideAmp + hipLift) * moveW + slopeBoost * 0.14;

    const baseFlex = 0.07 + fatigueAmt * 0.05;
    const kneeMag = baseFlex + (swingBell * kneeSwingAmp + stanceCushion * (0.08 + strideAmp * 0.13) + toeOffFlex) * moveW + slopeBoost * 0.16;
    const knee = -clamp(kneeMag, 0.03, 1.85);

    // Slight dorsiflexion clearing snow during swing, gentle plantarflexion at toe-off
    const gaitAnkle = (Math.max(0, c) * 0.14 - Math.max(0, -s) * 0.16) * moveW;
    return { hip, knee, gaitAnkle };
  }

  // Analytic foot height relative to hip along world vertical (keeps stance foot planted on snow!)
  function computeFootRelY(bodyX, hipX, kneeX, hipZ) {
    const worldThigh = bodyX + hipX;
    const worldShin = worldThigh + kneeX;
    const reach = THIGH_LEN * Math.cos(worldThigh) + SHIN_LEN * Math.cos(worldShin);
    return -reach * Math.cos(hipZ) - BOOT_SOLE_OFFSET;
  }

  function triggerStumble(dir = null) {
    stumbleTimer = 1.15;
    stumbleDir = dir !== null ? dir : (Math.random() > 0.5 ? 1 : -1);
  }

  function setRegretHands(visible, intensity, time) {
    regretHands.visible = visible;
    if (!visible) return;
    fpLeftAxe.visible = false;
    fpRightAxe.visible = false;
    const tL = Math.sin(time * 28.4) * 0.007 * intensity;
    const tR = Math.cos(time * 31.7) * 0.007 * intensity;
    handL.position.set(-0.20 + tL, -0.145 + Math.sin(time * 23.1) * 0.006 * intensity, -0.64);
    handR.position.set(0.20 + tR, -0.145 + Math.cos(time * 26.8) * 0.006 * intensity, -0.64);
    handL.rotation.set(0.18, 0.24, -0.18 + Math.sin(time * 21.0) * 0.05 * intensity);
    handR.rotation.set(0.18, -0.24, 0.18 + Math.cos(time * 24.5) * 0.05 * intensity);
  }

  function updateTether(clipped, anchorPoint, climberWorldPos, isTP) {
    carabinerGroup.visible = clipped;
    tetherLine.visible = clipped;
    if (!clipped || !anchorPoint) return;
    carabinerGroup.position.copy(anchorPoint);
    const hipY = climberWorldPos.y + (isTP ? 1.05 : 1.15);
    const posArr = tetherGeo.attributes.position.array;
    posArr[0] = climberWorldPos.x;
    posArr[1] = hipY;
    posArr[2] = climberWorldPos.z;
    posArr[3] = anchorPoint.x;
    posArr[4] = anchorPoint.y;
    posArr[5] = anchorPoint.z;
    tetherGeo.attributes.position.needsUpdate = true;
  }

  function update(dt, state) {
    const safeDt = clamp(dt || 0.016, 0.0, 0.05);
    const {
      speed = 0,
      stepPhase = 0,
      climbing = false,
      axeClimbing = false,
      mantling = false,
      slopePitch = 0,
      dawn = 0,
      isThirdPerson = false,
      time = 0,
      fatigue = 0, // 0..1 Death Zone (>8,000m) trudge -> lifts cleanly at 8,611m summit awe!
      gustStrength = 0, // 0..1 fierce ridge crosswind strength
      bracing = false, // Holding C / Ctrl to anchor ice axe against wind!
      resting = false, // Sitting calmly on snow ridge with R!
      isClipped = false, // Clipped onto fixed guide rope via E
      sprinting = false,
      strafeInput = 0,
      cloudBelt = 0, // 0..1 whiteout belt density (whips pack straps & jacket hem!)
      hanging = 0, // 0..1 suspended mid-air on safety rope (Near-Fall cutscene)
      hauling = 0, // 0..1 scrambling hand-over-hand up rope (Near-Fall cutscene)
      kneeling = 0, // 0..1 exhausted collapsed on knees gripping planted ice axe
      tremor = 0, // 0..1 exhausted trembling intensity
      postFallExhaustion = 0, // 0..1 heavy recovering stride after Near-Fall
      lookTargetYawOffset = 0, // Relative yaw toward landmark / rope / serac / rising sun
      lookTargetPitch = 0, // Relative pitch toward target
    } = state;

    root.visible = isThirdPerson;
    fpRig.visible = !isThirdPerson;

    const lampFade = 1.0 - THREE.MathUtils.smoothstep(dawn, 0.50, 0.78);
    headlampLight.intensity = isThirdPerson ? lampFade * 7.5 : 0.0;
    lampBulbMat.color.setRGB(0.45 + 1.85 * lampFade, 0.45 + 1.65 * lampFade, 0.45 + 1.2 * lampFade);

    // Smooth exponential damping across EVERY state transition (frame-rate independent!)
    braceBlend = damp(braceBlend, bracing ? 1 : 0, 9.5, safeDt);
    restBlend = damp(restBlend, resting ? 1 : 0, 5.2, safeDt);
    clipBlend = damp(clipBlend, isClipped ? 1 : 0, 8.0, safeDt);
    hangBlend = damp(hangBlend, hanging, 10.0, safeDt);
    haulBlend = damp(haulBlend, hauling, 9.0, safeDt);
    kneelBlend = damp(kneelBlend, kneeling, 8.0, safeDt);
    smoothSlopePitch = damp(smoothSlopePitch, slopePitch, 7.0, safeDt);
    smoothFatigue = damp(smoothFatigue, clamp(Math.max(fatigue, postFallExhaustion * 0.92), 0, 1), 4.0, safeDt);
    smoothGust = damp(smoothGust, gustStrength, 5.0, safeDt);

    const activeLocomotion = (1 - braceBlend) * (1 - restBlend) * (1 - hangBlend) * (1 - haulBlend) * (1 - kneelBlend);
    const speedNorm = clamp(speed / 6.0, 0, 1.35) * activeLocomotion;
    moveBlend = damp(moveBlend, clamp(speedNorm * 1.15, 0, 1.0), 8.5, safeDt);
    sprintBlend = damp(sprintBlend, sprinting && speedNorm > 0.25 ? 1 : 0, 7.5, safeDt);

    // Shielding visor with gloved left arm during fierce unbraced gusts
    const wantShield = smoothGust > 0.28 && !bracing && !resting && !axeClimbing && !mantling && !isClipped && hangBlend < 0.1 && haulBlend < 0.1 && kneelBlend < 0.1;
    shieldBlend = damp(shieldBlend, wantShield ? clamp((smoothGust - 0.24) / 0.35, 0, 1) : 0, 5.5, safeDt);

    // Keep continuous smooth phase with zero jump
    curPhase = stepPhase;

    // Fluttering backpack straps & jacket waist tabs whipped by gusts and cloud-belt winds!
    const windWhip = clamp(0.18 + smoothGust * 0.95 + cloudBelt * 0.58 + hangBlend * 0.72, 0, 1.8);
    for (const s of packStraps) {
      s.mesh.rotation.x = 0.20 + windWhip * 0.52 + Math.sin(time * (12.0 + windWhip * 11.0) + s.phase) * (0.14 + windWhip * 0.24);
      s.mesh.rotation.z = s.side * 0.12 + windWhip * 0.45 + Math.cos(time * (15.5 + windWhip * 9.0) + s.phase) * (0.10 + windWhip * 0.20);
    }
    for (const t of hemTabs) {
      t.mesh.rotation.x = 0.14 + windWhip * 0.42 + Math.sin(time * (14.5 + windWhip * 8.5) + t.phase) * (0.09 + windWhip * 0.18);
      t.mesh.rotation.z = windWhip * 0.36 + Math.sin(time * 18.0 + t.phase) * (0.08 + windWhip * 0.16);
    }

    // Occasional Death Zone (>8,000m) subtle balance recovery stumble
    if (stumbleTimer > 0) {
      stumbleTimer = Math.max(0, stumbleTimer - safeDt);
    } else if (smoothFatigue > 0.38 && moveBlend > 0.35 && !isClipped && !bracing && !resting) {
      nextStumbleCooldown -= safeDt;
      if (nextStumbleCooldown <= 0) {
        triggerStumble();
        nextStumbleCooldown = 13.0 + Math.random() * 6.5;
      }
    }
    const stumbleWave = stumbleTimer > 0 ? Math.sin((1.0 - stumbleTimer / 1.15) * Math.PI) : 0;
    lastStumbleWave = stumbleWave;
    const stumblePeak = stumbleWave * stumbleWave;

    const summitCalm = THREE.MathUtils.smoothstep(dawn, 0.94, 0.995) * (1.0 - moveBlend * 0.65);

    if (isThirdPerson) {
      // === Dynamic Terrain, Fatigue, Breath & Wind Posture ===
      const breathRate = lerp(1.25, 2.75, smoothFatigue) + sprintBlend * 0.9;
      const breathWave = Math.sin(time * breathRate);
      const breathAmp = (0.010 + smoothFatigue * 0.032 + sprintBlend * 0.014) * (1.0 - summitCalm * 0.55);

      const baseSlopeLean = clamp(smoothSlopePitch * 0.62, -0.08, 0.44);
      const fatigueBow = smoothFatigue * (0.19 + 0.045 * breathWave) * (1.0 - summitCalm);
      const braceLean = braceBlend * 0.54;
      const walkLean = (0.075 + sprintBlend * 0.14) * moveBlend + (axeClimbing ? 0.24 : climbing ? 0.16 : 0);
      const stumbleLean = stumblePeak * 0.24;
      const summitUpright = summitCalm * -0.04;
      const targetLean = lerp(baseSlopeLean + walkLean + fatigueBow + braceLean + stumbleLean + summitUpright, 0.14, restBlend);
      smoothLean = damp(smoothLean, targetLean, 7.2, safeDt);

      // Lean naturally INTO heavy crosswinds sweeping from West->East (+X), plus stumble lurch
      const targetCrossTilt = (
        smoothGust * (0.14 + 0.10 * braceBlend) +
        Math.sin(time * 2.1) * smoothGust * 0.032 +
        stumblePeak * 0.15 * stumbleDir -
        strafeInput * 0.06 * moveBlend
      ) * (1 - restBlend);
      smoothCrossTilt = damp(smoothCrossTilt, targetCrossTilt, 6.2, safeDt);

      // === Asymmetric Crampon Step Cycle (Anatomically Correct Backward-Flexing Knees!) ===
      const slopeBoost = clamp(smoothSlopePitch / 0.55, 0, 1.0) * moveBlend;
      const strideAmp = lerp(0.50, 0.72, sprintBlend) * lerp(1.0, 0.76, smoothFatigue) * lerp(1.0, 0.86, clipBlend);
      const kneeSwingAmp = lerp(0.76, 1.12, sprintBlend) * lerp(1.0, 0.78, smoothFatigue);

      const legL = evalLegCycle(curPhase, strideAmp, kneeSwingAmp, slopeBoost, smoothFatigue, moveBlend);
      const legR = evalLegCycle(curPhase + Math.PI, strideAmp, kneeSwingAmp, slopeBoost, smoothFatigue, moveBlend);

      // Ice-Axe Wind Brace lunge: front (left) bent low & forward, rear (right) braced wide behind
      const braceHipL = 0.96;
      const braceKneeL = -1.16;
      const braceHipR = -0.18;
      const braceKneeR = -0.44;

      // Contemplative Rest/Sit: hips resting flush on snow, thighs raised hugging chest, shins down to boots
      const restHipL = 1.98;
      const restKneeL = -1.52;
      const restHipR = 1.92;
      const restKneeR = -1.44;

      // Near-Fall Hang / Haul / Exhausted Kneel poses (all knees strictly <= 0!)
      const hangHipL = 0.28 + Math.sin(time * 2.4) * 0.14;
      const hangKneeL = -0.58 - Math.cos(time * 2.1) * 0.12;
      const hangHipR = -0.14 + Math.cos(time * 2.0) * 0.12;
      const hangKneeR = -0.34 - Math.sin(time * 2.6) * 0.10;

      const scrambleL = Math.sin(time * 6.2);
      const haulHipL = 0.52 + Math.max(0, scrambleL) * 0.42;
      const haulKneeL = -0.88 - Math.max(0, -scrambleL) * 0.36;
      const haulHipR = 0.52 + Math.max(0, -scrambleL) * 0.42;
      const haulKneeR = -0.88 - Math.max(0, scrambleL) * 0.36;

      // Exhausted Kneeling Breakdown: knees planted flat on snow, shins tucked backward along snow!
      const kneelHipL = 0.22;
      const kneelKneeL = -1.62;
      const kneelHipR = 0.16;
      const kneelKneeR = -1.56;

      const stumbleHipDrop = stumblePeak * 0.14;
      let targetHipL = lerp(lerp(legL.hip + stumbleHipDrop, braceHipL, braceBlend), restHipL, restBlend);
      let targetHipR = lerp(lerp(legR.hip + stumbleHipDrop * 0.5, braceHipR, braceBlend), restHipR, restBlend);
      let targetKneeL = lerp(lerp(legL.knee - stumblePeak * 0.22, braceKneeL, braceBlend), restKneeL, restBlend);
      let targetKneeR = lerp(lerp(legR.knee - stumblePeak * 0.16, braceKneeR, braceBlend), restKneeR, restBlend);

      targetHipL = lerp(targetHipL, hangHipL, hangBlend);
      targetHipR = lerp(targetHipR, hangHipR, hangBlend);
      targetKneeL = lerp(targetKneeL, hangKneeL, hangBlend);
      targetKneeR = lerp(targetKneeR, hangKneeR, hangBlend);

      targetHipL = lerp(targetHipL, haulHipL, haulBlend);
      targetHipR = lerp(targetHipR, haulHipR, haulBlend);
      targetKneeL = lerp(targetKneeL, haulKneeL, haulBlend);
      targetKneeR = lerp(targetKneeR, haulKneeR, haulBlend);

      targetHipL = lerp(targetHipL, kneelHipL, kneelBlend);
      targetHipR = lerp(targetHipR, kneelHipR, kneelBlend);
      targetKneeL = lerp(targetKneeL, kneelKneeL, kneelBlend);
      targetKneeR = lerp(targetKneeR, kneelKneeR, kneelBlend);

      // HARD ANATOMICAL SAFETY CLAMP: knees NEVER hyperextend forward!
      targetKneeL = Math.min(-0.03, targetKneeL);
      targetKneeR = Math.min(-0.03, targetKneeR);

      const targetHipLZ = lerp(lerp(-0.03 - stumblePeak * 0.08, -0.16, braceBlend), -0.18, restBlend + kneelBlend * 0.55);
      const targetHipRZ = lerp(lerp(0.03 + stumblePeak * 0.08, 0.16, braceBlend), 0.18, restBlend + kneelBlend * 0.55);

      // Smooth pelvis / torso rotations (counter-rotating hips & shoulders!)
      let pelvisPitch = lerp(-smoothLean * 0.30, -0.06, restBlend);
      pelvisPitch = lerp(pelvisPitch, -0.22, hangBlend);
      pelvisPitch = lerp(pelvisPitch, -0.44, haulBlend);
      pelvisPitch = lerp(pelvisPitch, -0.18, kneelBlend);
      const pelvisYaw = -Math.sin(curPhase) * lerp(0.085, 0.135, sprintBlend) * moveBlend;
      const pelvisRoll = smoothCrossTilt - Math.cos(curPhase) * 0.034 * moveBlend;

      body.rotation.x = damp(body.rotation.x, pelvisPitch, 9.0, safeDt);
      body.rotation.y = damp(body.rotation.y, pelvisYaw, 9.5, safeDt);
      body.rotation.z = damp(body.rotation.z, pelvisRoll, 8.0, safeDt);

      // Apply damped leg angles first so FK grounding matches current pose frame-accurately
      leftLeg.hip.rotation.x = damp(leftLeg.hip.rotation.x, targetHipL, 12.5, safeDt);
      rightLeg.hip.rotation.x = damp(rightLeg.hip.rotation.x, targetHipR, 12.5, safeDt);
      leftLeg.knee.rotation.x = Math.min(-0.02, damp(leftLeg.knee.rotation.x, targetKneeL, 12.5, safeDt));
      rightLeg.knee.rotation.x = Math.min(-0.02, damp(rightLeg.knee.rotation.x, targetKneeR, 12.5, safeDt));
      leftLeg.hip.rotation.z = damp(leftLeg.hip.rotation.z, targetHipLZ, 10.0, safeDt);
      rightLeg.hip.rotation.z = damp(rightLeg.hip.rotation.z, targetHipRZ, 10.0, safeDt);

      // Analytic planted-foot grounding! Keeps stance crampon firmly on snow (zero float / zero sink)
      const footRelYL = computeFootRelY(body.rotation.x, leftLeg.hip.rotation.x, leftLeg.knee.rotation.x, leftLeg.hip.rotation.z);
      const footRelYR = computeFootRelY(body.rotation.x, rightLeg.hip.rotation.x, rightLeg.knee.rotation.x, rightLeg.hip.rotation.z);
      const minFootRelY = Math.min(footRelYL, footRelYR);
      const groundedStandY = clamp(-0.012 - minFootRelY, 0.56, 0.94) - stumblePeak * 0.04;
      const seatedY = 0.125 + Math.sin(time * 0.85) * 0.006;
      const kneelBodyY = 0.50 + Math.sin(time * 2.8) * 0.008 * kneelBlend;
      let targetBodyY = lerp(groundedStandY, seatedY, restBlend);
      targetBodyY = lerp(targetBodyY, 0.88, hangBlend + haulBlend * 0.5);
      targetBodyY = lerp(targetBodyY, kneelBodyY, kneelBlend);

      // Lateral weight shift directly over the planted stance leg (left stance at cos = -1 -> -X!)
      const targetBodyX = Math.cos(curPhase) * lerp(0.036, 0.048, sprintBlend) * moveBlend + stumblePeak * 0.06 * stumbleDir;
      body.position.y = damp(body.position.y, targetBodyY, 13.5, safeDt);
      body.position.x = damp(body.position.x, targetBodyX, 10.0, safeDt);

      // Upper torso: hip-shoulder counter-rotation + Death Zone labored breathing heave!
      const shiver = tremor > 0.01 ? Math.sin(time * 27.5) * 0.018 * tremor : 0;
      const kneelHeave = kneelBlend * Math.sin(time * 3.1) * 0.065;
      let torsoPitch = lerp(-smoothLean * 0.72, -0.22, restBlend) - breathWave * breathAmp * 0.65;
      torsoPitch = lerp(torsoPitch, 0.18, hangBlend);
      torsoPitch = lerp(torsoPitch, -0.26, haulBlend);
      torsoPitch = lerp(torsoPitch, -0.56 - kneelHeave, kneelBlend);
      const torsoYaw = Math.sin(curPhase) * lerp(0.14, 0.22, sprintBlend) * moveBlend + smoothGust * shieldBlend * 0.14;
      const torsoRoll = Math.cos(curPhase) * 0.042 * moveBlend + stumblePeak * 0.08 * stumbleDir + shiver;
      upperTorso.rotation.x = damp(upperTorso.rotation.x, torsoPitch, 9.0, safeDt);
      upperTorso.rotation.y = damp(upperTorso.rotation.y, torsoYaw, 9.5, safeDt);
      upperTorso.rotation.z = damp(upperTorso.rotation.z, torsoRoll, 8.0, safeDt);
      upperTorso.position.y = damp(upperTorso.position.y, 0.08 + breathWave * breathAmp * 0.45 + Math.abs(kneelHeave) * 0.28, 8.0, safeDt);
      const chestExpand = 1.0 + breathWave * (0.010 + smoothFatigue * 0.034 + sprintBlend * 0.016 + kneelBlend * 0.052) * (1.0 - summitCalm * 0.5);
      upperTorso.scale.set(chestExpand, 1.0, 1.0 + (chestExpand - 1.0) * 1.25);

      // Ankle slope & ground-level compensation so crampons stay flush to slope & swing cleanly
      const worldShinL = body.rotation.x + leftLeg.hip.rotation.x + leftLeg.knee.rotation.x;
      const worldShinR = body.rotation.x + rightLeg.hip.rotation.x + rightLeg.knee.rotation.x;
      const flatTargetL = clamp(smoothSlopePitch * 0.55 - worldShinL + lerp(legL.gaitAnkle, 0.0, braceBlend + restBlend), -0.58, 0.58);
      const flatTargetR = clamp(smoothSlopePitch * 0.55 - worldShinR + lerp(legR.gaitAnkle, 0.0, braceBlend + restBlend), -0.58, 0.58);
      leftLeg.ankle.rotation.x = damp(leftLeg.ankle.rotation.x, flatTargetL, 12.0, safeDt);
      rightLeg.ankle.rotation.x = damp(rightLeg.ankle.rotation.x, flatTargetR, 12.0, safeDt);

      // === Rhythmic Ice-Axe Arms (counter-swing, wind shield, rope hold, brace plant, stumble flare & rest) ===
      const armSwing = lerp(0.42, 0.68, sprintBlend) * lerp(1.0, 0.72, smoothFatigue) * moveBlend;
      const shoulderHeave = Math.max(0, breathWave) * (0.008 + smoothFatigue * 0.032 + sprintBlend * 0.012) * (1 - summitCalm * 0.6);
      leftArm.shoulder.position.y = damp(leftArm.shoulder.position.y, 0.37 + shoulderHeave, 8.0, safeDt);
      rightArm.shoulder.position.y = damp(rightArm.shoulder.position.y, 0.37 + shoulderHeave, 8.0, safeDt);

      let shLX = -Math.sin(curPhase) * armSwing + 0.14 + sprintBlend * 0.18;
      let shRX = Math.sin(curPhase) * armSwing + 0.14 + sprintBlend * 0.18;
      let elLX = 0.28 + sprintBlend * 0.38 + smoothFatigue * 0.14;
      let elRX = 0.28 + sprintBlend * 0.38 + smoothFatigue * 0.14;
      let shLZ = -0.10 - smoothFatigue * 0.04;
      let shRZ = 0.10 + smoothFatigue * 0.04;

      if (axeClimbing || mantling) {
        const reachL = Math.max(0, Math.sin(curPhase * 1.25));
        const reachR = Math.max(0, -Math.sin(curPhase * 1.25));
        shLX = 1.65 + reachL * 0.68;
        shRX = 1.65 + reachR * 0.68;
        elLX = 0.35 + (1 - reachL) * 0.35;
        elRX = 0.35 + (1 - reachR) * 0.35;
        shLZ = -0.18;
        shRZ = 0.18;
      }

      // Clipped onto fixed rope: right hand rides closer to rope side ahead
      shRX = lerp(shRX, 0.88 + Math.sin(curPhase) * 0.08 * moveBlend, clipBlend);
      elRX = lerp(elRX, 0.56, clipBlend);
      shRZ = lerp(shRZ, 0.22, clipBlend);

      // Fierce gusts: raise left gloved arm to shield visor from blowing spindrift!
      shLX = lerp(shLX, 1.98, shieldBlend);
      elLX = lerp(elLX, 1.38, shieldBlend);
      shLZ = lerp(shLZ, 0.34, shieldBlend);
      shRZ = lerp(shRZ, 0.24, shieldBlend * 0.7);

      // Death Zone balance stumble: arms flare briefly outward to regain stability
      shLZ -= stumblePeak * 0.36;
      shRZ += stumblePeak * 0.36;
      shLX = lerp(shLX, 0.65, stumblePeak * 0.5);
      shRX = lerp(shRX, 0.55, stumblePeak * 0.45);

      // Ice-Axe Wind Brace: drive right ice axe shaft cleanly DOWN into snow ahead, left hand braces over head/knee!
      shLX = lerp(shLX, 1.12, braceBlend);
      elLX = lerp(elLX, 0.72, braceBlend);
      shLZ = lerp(shLZ, 0.26, braceBlend);

      shRX = lerp(shRX, 0.88, braceBlend);
      elRX = lerp(elRX, 0.22, braceBlend);
      shRZ = lerp(shRZ, -0.16, braceBlend);

      // Rest/Sit: forearms rest peacefully across raised bent knees overlooking the Karakoram
      shLX = lerp(shLX, 1.02, restBlend);
      shRX = lerp(shRX, 1.04, restBlend);
      elLX = lerp(elLX, 0.78, restBlend);
      elRX = lerp(elRX, 0.74, restBlend);
      shLZ = lerp(shLZ, 0.04, restBlend);
      shRZ = lerp(shRZ, -0.04, restBlend);

      // Hanging from taut safety rope: right arm grips line above, left arm braces outward/up
      shLX = lerp(shLX, 2.05 + Math.sin(time * 2.2) * 0.14, hangBlend);
      shRX = lerp(shRX, 2.65 + Math.cos(time * 1.9) * 0.08, hangBlend);
      elLX = lerp(elLX, 0.85, hangBlend);
      elRX = lerp(elRX, 0.34, hangBlend);
      shLZ = lerp(shLZ, -0.28, hangBlend);
      shRZ = lerp(shRZ, 0.14, hangBlend);

      // Hauling hand-over-hand back up the line onto the ridge
      const hReach = Math.sin(time * 5.8);
      shLX = lerp(shLX, 2.15 + Math.max(0, hReach) * 0.58, haulBlend);
      shRX = lerp(shRX, 2.15 + Math.max(0, -hReach) * 0.58, haulBlend);
      elLX = lerp(elLX, 0.45 + Math.max(0, -hReach) * 0.82, haulBlend);
      elRX = lerp(elRX, 0.45 + Math.max(0, hReach) * 0.82, haulBlend);
      shLZ = lerp(shLZ, 0.14, haulBlend);
      shRZ = lerp(shRZ, -0.14, haulBlend);

      // Exhausted Kneeling Breakdown: both trembling hands clamp planted ice axe ahead!
      shLX = lerp(shLX, 1.12 + shiver, kneelBlend);
      shRX = lerp(shRX, 1.10 - shiver, kneelBlend);
      elLX = lerp(elLX, 0.38, kneelBlend);
      elRX = lerp(elRX, 0.34, kneelBlend);
      shLZ = lerp(shLZ, 0.24, kneelBlend);
      shRZ = lerp(shRZ, -0.22, kneelBlend);

      leftArm.shoulder.rotation.x = damp(leftArm.shoulder.rotation.x, shLX, 10.5, safeDt);
      leftArm.shoulder.rotation.z = damp(leftArm.shoulder.rotation.z, shLZ, 10.5, safeDt);
      rightArm.shoulder.rotation.x = damp(rightArm.shoulder.rotation.x, shRX, 10.5, safeDt);
      rightArm.shoulder.rotation.z = damp(rightArm.shoulder.rotation.z, shRZ, 10.5, safeDt);
      leftArm.elbow.rotation.x = clamp(damp(leftArm.elbow.rotation.x, elLX, 10.5, safeDt), 0.04, 2.35);
      rightArm.elbow.rotation.x = clamp(damp(rightArm.elbow.rotation.x, elRX, 10.5, safeDt), 0.04, 2.35);

      // Orient ice axes cleanly across every pose:
      let tgtAxeRX = lerp(DEFAULT_AXE_ROT_R.x, -0.60, braceBlend);
      tgtAxeRX = lerp(tgtAxeRX, -1.52, restBlend);
      tgtAxeRX = lerp(tgtAxeRX, -0.78, kneelBlend);
      let tgtAxeLX = lerp(DEFAULT_AXE_ROT_L.x, -0.92, braceBlend);
      tgtAxeLX = lerp(tgtAxeLX, -1.52, restBlend);
      tgtAxeLX = lerp(tgtAxeLX, -0.82, kneelBlend);
      tgtAxeLX = lerp(tgtAxeLX, -2.92, shieldBlend * (1 - restBlend) * (1 - braceBlend) * (1 - kneelBlend));
      // Hide hand axes briefly while gripping safety rope; keep single planted axe in kneeling breakdown
      const showHandAxes = hangBlend < 0.35 && haulBlend < 0.35;
      leftArm.axe.visible = showHandAxes && kneelBlend < 0.25;
      rightArm.axe.visible = showHandAxes;

      const tgtAxeRZ = lerp(DEFAULT_AXE_ROT_R.z, 0.04, braceBlend + kneelBlend);
      const tgtAxeLZ = lerp(DEFAULT_AXE_ROT_L.z, -0.18, restBlend);
      rightArm.axe.rotation.x = damp(rightArm.axe.rotation.x, tgtAxeRX, 10.0, safeDt);
      rightArm.axe.rotation.z = damp(rightArm.axe.rotation.z, tgtAxeRZ, 10.0, safeDt);
      leftArm.axe.rotation.x = damp(leftArm.axe.rotation.x, tgtAxeLX, 10.0, safeDt);
      leftArm.axe.rotation.z = damp(leftArm.axe.rotation.z, tgtAxeLZ, 10.0, safeDt);

      // === Expressive Head-Tracking (turns away from wind gusts, bows in Death Zone/breakdown, rises at Summit!) ===
      const calmLookUp = resting ? 0.14 : (kneelBlend > 0.1 ? -0.46 * kneelBlend : (hangBlend > 0.1 ? 0.42 * hangBlend : (summitCalm > 0.2 ? 0.12 * summitCalm : -smoothFatigue * 0.20 - braceBlend * 0.16)));
      const windAvertYaw = shieldBlend * 0.28;
      const tgtHYaw = clamp(lookTargetYawOffset + windAvertYaw, -0.78, 0.78) * (1 - braceBlend * 0.72);
      const tgtHPitch = clamp(lookTargetPitch + calmLookUp + smoothLean * 0.62 - stumblePeak * 0.22 - shieldBlend * 0.14, -0.56, 0.48);
      const tgtHRoll = -smoothCrossTilt * 0.28 + shieldBlend * 0.08;
      headYaw = damp(headYaw, tgtHYaw, 5.2, safeDt);
      headPitch = damp(headPitch, tgtHPitch, 5.2, safeDt);
      headRoll = damp(headRoll, tgtHRoll, 5.2, safeDt);
      headGroup.rotation.set(headPitch, headYaw, headRoll);
    } else if (!regretHands.visible) {
      fpLeftAxe.visible = true;
      fpRightAxe.visible = true;
      const targetLift = braceBlend > 0.1 ? 0.52 * braceBlend : (axeClimbing ? 0.42 : mantling ? 0.22 : 0.0);
      fpLift = damp(fpLift, targetLift, 8.5, safeDt);
      const strokeL = Math.sin(curPhase * 1.25) * (1 - braceBlend);
      const strokeR = -strokeL;

      fpLeftAxe.position.set(-0.36 + braceBlend * 0.10, -0.78 + fpLift * 0.40 + Math.max(0, strokeL) * 0.08 * fpLift, -0.52 - fpLift * 0.06);
      fpRightAxe.position.set(0.36 - braceBlend * 0.12, -0.78 + fpLift * 0.46 + Math.max(0, strokeR) * 0.08 * fpLift, -0.56 - fpLift * 0.08);
      fpLeftAxe.rotation.set(0.28 + braceBlend * 0.42 + Math.max(0, strokeL) * 0.32 * fpLift, -0.32, -0.22);
      fpRightAxe.rotation.set(0.28 + braceBlend * 0.65 + Math.max(0, strokeR) * 0.32 * fpLift, 0.32, 0.22);
    }
  }

  return {
    root,
    fpRig,
    carabinerGroup,
    tetherLine,
    headlampLight,
    setRegretHands,
    updateTether,
    triggerStumble,
    getJointDebug: () => ({
      bodyY: Number(body.position.y.toFixed(3)),
      bodyRotX: Number(body.rotation.x.toFixed(3)),
      torsoRotX: Number(upperTorso.rotation.x.toFixed(3)),
      hipLX: Number(leftLeg.hip.rotation.x.toFixed(3)),
      hipRX: Number(rightLeg.hip.rotation.x.toFixed(3)),
      kneeLX: Number(leftLeg.knee.rotation.x.toFixed(3)),
      kneeRX: Number(rightLeg.knee.rotation.x.toFixed(3)),
      ankleLX: Number(leftLeg.ankle.rotation.x.toFixed(3)),
      ankleRX: Number(rightLeg.ankle.rotation.x.toFixed(3)),
      footRelYL: Number(computeFootRelY(body.rotation.x, leftLeg.hip.rotation.x, leftLeg.knee.rotation.x, leftLeg.hip.rotation.z).toFixed(3)),
      footRelYR: Number(computeFootRelY(body.rotation.x, rightLeg.hip.rotation.x, rightLeg.knee.rotation.x, rightLeg.hip.rotation.z).toFixed(3)),
      shieldBlend: Number(shieldBlend.toFixed(2)),
      braceBlend: Number(braceBlend.toFixed(2)),
      restBlend: Number(restBlend.toFixed(2)),
      hangBlend: Number(hangBlend.toFixed(2)),
      haulBlend: Number(haulBlend.toFixed(2)),
      kneelBlend: Number(kneelBlend.toFixed(2)),
      stumbleWave: Number(lastStumbleWave.toFixed(2)),
    }),
    update,
  };
}
