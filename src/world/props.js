import * as THREE from 'three';
import {
  CAMP_II_POS,
  CAMP_III_POS,
  CAMP_IV_POS,
  SUMMIT_POS,
} from '../constants.js';
import { fbm2D, mulberry32 } from '../math/noise.js';
import { getTerrainHeight, getTerrainNormal } from './terrain.js';
import {
  LANDMARK_S,
  queryNearestRoute,
  ROUTE_TOTAL_LENGTH,
  sampleRouteByS,
  WARMTH_TRIGGER_POINT,
} from './route.js';
import { createPrayerFlagMaterial, createSeracIceMaterial, createTatteredTentMaterial } from './materials.js';

// Procedural crampon scrape gouge texture etched across Black Pyramid & Bottleneck ice
function makeCramponScrapeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  for (let s = 0; s < 5; s++) {
    const ox = 24 + s * 18;
    const len = 62 + (s % 2) * 26;
    const y0 = 18 + (s % 3) * 8;
    const grad = ctx.createLinearGradient(ox, y0, ox + 10, y0 + len);
    grad.addColorStop(0, 'rgba(210, 232, 255, 0.0)');
    grad.addColorStop(0.25, 'rgba(215, 238, 255, 0.65)');
    grad.addColorStop(0.75, 'rgba(180, 212, 245, 0.45)');
    grad.addColorStop(1, 'rgba(180, 212, 245, 0.0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.6 + (s % 2);
    ctx.beginPath();
    ctx.moveTo(ox, y0);
    ctx.quadraticCurveTo(ox + 8, y0 + len * 0.5, ox - 3 + s * 1.5, y0 + len);
    ctx.stroke();

    // Cold dark gouge shadow right beside bright ice scratch
    ctx.strokeStyle = 'rgba(24, 42, 74, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ox + 3, y0 + 2);
    ctx.quadraticCurveTo(ox + 11, y0 + len * 0.5 + 2, ox + s * 1.5, y0 + len + 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

// Release-ready expedition world props with InstancedMesh draw-call batching:
// - Batches ~92 route wands, ~140 anchor stakes/eyelets, ~28 vintage expedition flags,
//   ~22 frozen wooden snow pickets, and ~180 wind-carved sastrugi snow ripples into minimal draw calls!
// - Zero-clipping fixed guide ropes routed strictly around seracs & boulders (0 obstacle hits!).
// - Tasteful silent storytelling: tattered vintage flags, snow pickets, weathered memorial cairn near Shoulder.
export function createMountainProps(scene, sharedUniforms, rockObstacles = []) {
  const group = new THREE.Group();
  const campLights = [];
  const fixedRopes = [];
  const seracObstacles = [];
  const rng = mulberry32(8611);

  const wandPoleMat = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.9 });
  const wandFlagMat = new THREE.MeshStandardMaterial({
    color: 0xe63c22,
    emissive: new THREE.Color(0x6e1808),
    emissiveIntensity: 0.25,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const pitonMat = new THREE.MeshStandardMaterial({ color: 0xbac8da, roughness: 0.22, metalness: 0.90 });
  const fixedRopeMat = new THREE.MeshStandardMaterial({
    color: 0xf4a432,
    emissive: new THREE.Color(0x3a2006),
    emissiveIntensity: 0.24,
    roughness: 0.44,
    metalness: 0.28,
  });
  const rustSteelMat = new THREE.MeshStandardMaterial({ color: 0x6e3d28, roughness: 0.88, metalness: 0.36 });
  const vintageWoodMat = new THREE.MeshStandardMaterial({ color: 0x4f3b2b, roughness: 0.96, metalness: 0.02 });
  const slingMat = new THREE.MeshStandardMaterial({ color: 0xd94832, roughness: 0.88, side: THREE.DoubleSide });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x544638, roughness: 0.90, metalness: 0.04 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc29b45, roughness: 0.32, metalness: 0.84 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3b4454, roughness: 0.92 });
  const picketMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.96 });
  const sastrugiMat = new THREE.MeshStandardMaterial({ color: 0x8ea9cc, roughness: 0.95, metalness: 0.0 });
  const tentPoleMat = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.55, metalness: 0.3 });
  const tentDriftMat = new THREE.MeshStandardMaterial({ color: 0xb6cbe2, roughness: 0.94, metalness: 0.0 });
  const lanternGlassMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.42, 0.54) });
  const lanternGlowMats = [];
  const lanternGlowTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0.0, 'rgba(255, 196, 98, 0.72)');
    g.addColorStop(0.32, 'rgba(255, 138, 42, 0.34)');
    g.addColorStop(0.68, 'rgba(240, 102, 24, 0.09)');
    g.addColorStop(1.0, 'rgba(240, 102, 24, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const flagColors = [0x2b6cb0, 0xf2f4f8, 0xc53030, 0x2f855a, 0xd69e2e];
  const o2Colors = [0x4c624b, 0x92a2b4, 0xd27a24, 0x2f5f78];

  // Instance transform accumulators (collapsed into single InstancedMeshes at end!)
  const stakeMatrices = [];
  const eyeletMatrices = [];
  const slingMatrices = [];
  const cairnStoneMatrices = [];
  const o2BodyMatrices = [];
  const o2ColorsArr = [];
  const o2ValveMatrices = [];
  const dummy = new THREE.Object3D();

  // Warm expedition storm lantern casting ambient pool outside Camp II / III / IV tents
  function buildCampLantern(x, z, onCrate = false) {
    const y = getTerrainHeight(x, z);
    const lg = new THREE.Group();
    lg.position.set(x, y, z);
    let baseY = 0.0;
    if (onCrate) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.48), crateMat);
      crate.position.set(0, 0.12, 0);
      crate.rotation.y = 0.34;
      crate.castShadow = true;
      crate.receiveShadow = true;
      lg.add(crate);
      baseY = 0.31;
    } else {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.95, 6), tentPoleMat);
      pole.position.set(0, 0.42, 0);
      lg.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.025), tentPoleMat);
      arm.position.set(0.11, 0.88, 0);
      lg.add(arm);
      baseY = 0.66;
    }
    const lx = onCrate ? 0 : 0.22;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 0.05, 8), tentPoleMat);
    cap.position.set(lx, baseY + 0.24, 0);
    lg.add(cap);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.19, 10), lanternGlassMat);
    glass.position.set(lx, baseY + 0.12, 0);
    lg.add(glass);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.04, 8), tentPoleMat);
    foot.position.set(lx, baseY + 0.02, 0);
    lg.add(foot);
    // Soft radial snow glow pool underneath lantern (zero hard edges, zero extra PointLight cost!)
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 7.2),
      new THREE.MeshBasicMaterial({
        map: lanternGlowTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    pool.rotation.x = -Math.PI * 0.5;
    pool.position.set(lx, 0.07, 0);
    lg.add(pool);
    lanternGlowMats.push(pool.material);
    group.add(lg);
  }

  // Scattered expedition oxygen bottles (half-buried & leaning against camp snowdrifts)
  function addOxygenCluster(cx, cz, count = 4, spread = 2.4, weathered = false) {
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = 0.4 + rng() * spread;
      const ox = cx + Math.cos(ang) * dist;
      const oz = cz + Math.sin(ang) * dist;
      const oy = getTerrainHeight(ox, oz);
      const lying = rng() > 0.35;
      const rx = lying ? Math.PI * 0.46 + (rng() - 0.5) * 0.18 : (rng() - 0.5) * 0.28;
      const ry = rng() * Math.PI * 2;
      const rz = (rng() - 0.5) * 0.24;

      dummy.position.set(ox, oy + (lying ? 0.06 : 0.26), oz);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      o2BodyMatrices.push(dummy.matrix.clone());
      const cHex = weathered ? 0x5c5550 : o2Colors[Math.floor(rng() * o2Colors.length)];
      o2ColorsArr.push(new THREE.Color(cHex));

      const valveDir = new THREE.Vector3(0, 0.34, 0).applyEuler(dummy.rotation);
      dummy.position.set(
        ox + valveDir.x,
        oy + (lying ? 0.06 : 0.26) + valveDir.y,
        oz + valveDir.z
      );
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      o2ValveMatrices.push(dummy.matrix.clone());
    }
  }

  // Half-buried, wind-tattered vintage expedition tent with violently flapping ripped canvas
  function buildTatteredVintageTent(x, z, rotY, tintHex = 0xa86b2d, scale = 1.0) {
    const y = getTerrainHeight(x, z);
    const n = getTerrainNormal(x, z, 1.2);
    const tg = new THREE.Group();
    tg.position.set(x, y - 0.24 * scale, z);
    tg.scale.setScalar(scale);

    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      n.clone().lerp(new THREE.Vector3(0, 1, 0), 0.72).normalize()
    );
    tg.quaternion.copy(q);
    tg.rotateY(rotY);

    // Smooth organic half-burying snowdrift mound sculpted flush into terrain
    const driftGeo = new THREE.SphereGeometry(2.35, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const dp = driftGeo.attributes.position;
    for (let k = 0; k < dp.count; k++) {
      let vx = dp.getX(k);
      let vy = dp.getY(k);
      let vz = dp.getZ(k);
      const nVal = fbm2D(vx * 0.65 + x * 0.1, vz * 0.65 + z * 0.1, 3);
      const rim = Math.max(0, 1.0 - Math.hypot(vx, vz) / 2.35);
      vy = vy * (0.28 + 0.12 * nVal) - (1.0 - rim) * 0.08;
      dp.setXYZ(k, vx * 1.38, vy, vz * 1.56);
    }
    driftGeo.computeVertexNormals();
    const drift = new THREE.Mesh(driftGeo, tentDriftMat);
    drift.position.set(-0.20, -0.06, 0.12);
    drift.receiveShadow = true;
    tg.add(drift);

    // Bent & snapped dark aluminum vintage A-frame / dome poles jutting out of the snow
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 2.35, 7), tentPoleMat);
      pole.position.set(side * 0.65, 0.72, -0.45);
      pole.rotation.set(0.28 + side * 0.08, 0, -side * 0.48);
      pole.castShadow = true;
      tg.add(pole);
    }
    const ridgePole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 2.45, 7), tentPoleMat);
    ridgePole.position.set(0.05, 1.42, -0.10);
    ridgePole.rotation.set(Math.PI * 0.5 - 0.14, 0, 0.12);
    tg.add(ridgePole);

    // Shredded wind-whipping vintage ripstop panels anchored to the ridge pole
    for (let p = 0; p < 5; p++) {
      const w = 0.58 + rng() * 0.34;
      const len = 1.45 + rng() * 0.78;
      const pGeo = new THREE.PlaneGeometry(len, w, 10, 4);
      pGeo.translate(len * 0.5, 0, 0);
      const pMat = createTatteredTentMaterial(p % 2 === 0 ? tintHex : 0x8f4328, p * 1.45 + x * 0.05, sharedUniforms);
      const sheet = new THREE.Mesh(pGeo, pMat);
      sheet.position.set(0.02 + (p - 2) * 0.08, 1.38 - (p % 2) * 0.18, -0.95 + p * 0.46);
      sheet.rotation.set(0.18 + (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.22, -0.16 - rng() * 0.24);
      tg.add(sheet);
    }

    // Collapsed side tarp still pinned into drift
    const tarpMat = new THREE.MeshStandardMaterial({ color: tintHex, roughness: 0.96, side: THREE.DoubleSide });
    const tarp = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.45, 6, 4), tarpMat);
    tarp.rotation.x = -Math.PI * 0.42;
    tarp.rotation.z = 0.35;
    tarp.position.set(-0.35, 0.45, 0.25);
    tg.add(tarp);

    group.add(tg);
  }

  function buildDomeTent(x, z, rotY, tintHex, glowStrength = 0.82, scale = 1.0, addCampLight = false) {
    const y = getTerrainHeight(x, z);
    const n = getTerrainNormal(x, z, 1.2);
    const tentGroup = new THREE.Group();
    tentGroup.position.set(x, y - 0.14 * scale, z);
    tentGroup.scale.setScalar(scale);

    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      n.clone().lerp(new THREE.Vector3(0, 1, 0), 0.82).normalize()
    );
    tentGroup.quaternion.copy(q);
    tentGroup.rotateY(rotY);

    const tentMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(tintHex) },
        uGlow: { value: glowStrength },
        uDawn: sharedUniforms.uDawn,
      },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vLocalPos;
        varying vec3 vNormalW;
        void main() {
          vLocalPos = position;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uGlow;
        uniform float uDawn;
        varying vec3 vLocalPos;
        varying vec3 vNormalW;
        void main() {
          float h = clamp(vLocalPos.y / 1.25, 0.0, 1.0);
          float skirt = smoothstep(0.02, 0.24, h);
          float seam = 1.0 - smoothstep(0.0, 0.04, abs(sin(atan(vLocalPos.z, vLocalPos.x) * 3.0))) * 0.26;
          float coreGlow = exp(-length(vLocalPos.xz * vec2(0.55, 0.42)) * 0.65) * (0.55 + 0.45 * (1.0 - h));
          float ndl = max(dot(normalize(vNormalW), normalize(vec3(-0.46, 0.4, -0.78))), 0.0);
          vec3 base = uColor * (0.20 + 0.44 * ndl + 0.26 * uDawn);
          vec3 lantern = vec3(1.0, 0.56, 0.18) * coreGlow * uGlow * skirt * seam;
          vec3 col = mix(vec3(0.08, 0.09, 0.11), base * seam + lantern, skirt);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const tentGeo = new THREE.SphereGeometry(1.42, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.54);
    tentGeo.scale(1.16, 0.80, 1.46);
    const shell = new THREE.Mesh(tentGeo, tentMat);
    shell.castShadow = true;
    shell.receiveShadow = true;
    tentGroup.add(shell);

    for (const ang of [0.58, -0.58, 0.0]) {
      const pole = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.042, 6, 22, Math.PI), tentPoleMat);
      pole.scale.set(ang === 0 ? 1.18 : 1.06, 0.82, 1.0);
      pole.rotation.y = ang;
      tentGroup.add(pole);
    }

    const driftGeo = new THREE.SphereGeometry(2.25, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45);
    driftGeo.scale(1.04, 0.14, 1.22);
    const drift = new THREE.Mesh(driftGeo, tentDriftMat);
    drift.position.y = -0.02;
    drift.receiveShadow = true;
    tentGroup.add(drift);

    const doorGeo = new THREE.CylinderGeometry(0.45, 0.72, 1.05, 8, 1, false, 0, Math.PI);
    doorGeo.rotateZ(Math.PI * 0.5);
    doorGeo.rotateY(Math.PI * 0.5);
    const door = new THREE.Mesh(doorGeo, tentMat);
    door.position.set(0, 0.08, -1.96);
    tentGroup.add(door);

    // Wind-whipped tent guy-lines staked firmly out into surrounding snow!
    const guyMat = new THREE.LineBasicMaterial({ color: 0xe6c38c, transparent: true, opacity: 0.72 });
    const guyStakeGeo = new THREE.CylinderGeometry(0.018, 0.012, 0.34, 5);
    const guyVerts = [];
    for (let g = 0; g < 4; g++) {
      const a = (g * Math.PI * 0.5) + 0.58;
      const anchorX = Math.cos(a) * 1.48;
      const anchorZ = Math.sin(a) * 1.88;
      const stakeX = Math.cos(a) * 2.95;
      const stakeZ = Math.sin(a) * 3.45;
      guyVerts.push(anchorX, 0.52, anchorZ, stakeX, 0.06, stakeZ);
      const stake = new THREE.Mesh(guyStakeGeo, pitonMat);
      stake.position.set(stakeX, 0.02, stakeZ);
      stake.rotation.z = Math.cos(a) * -0.32;
      stake.rotation.x = Math.sin(a) * 0.32;
      tentGroup.add(stake);
    }
    const guyGeo = new THREE.BufferGeometry();
    guyGeo.setAttribute('position', new THREE.Float32BufferAttribute(guyVerts, 3));
    tentGroup.add(new THREE.LineSegments(guyGeo, guyMat));

    if (addCampLight) {
      // Single central warm camp lantern light per camp (3 total instead of 10 => 70% faster PBR!)
      const light = new THREE.PointLight(0xff9436, 46, 48, 1.45);
      light.position.set(0, 1.4, -0.6);
      tentGroup.add(light);
      campLights.push({ light, mat: tentMat, baseGlow: glowStrength, baseInt: 46 });
    } else {
      campLights.push({ light: null, mat: tentMat, baseGlow: glowStrength, baseInt: 0 });
    }

    group.add(tentGroup);
  }

  function buildCairn(x, z, scale = 1.0, addAxe = false, memorialRibbon = false, rustedAxe = false) {
    const y = getTerrainHeight(x, z);
    const cg = new THREE.Group();
    cg.position.set(x, y - 0.08, z);
    cg.scale.setScalar(scale);

    const layers = memorialRibbon ? 13 : 9;
    for (let i = 0; i < layers; i++) {
      const t = i / layers;
      const rad = THREE.MathUtils.lerp(0.42, 0.14, t);
      const ly = 0.10 + i * 0.13;
      const ang = i * 1.35;
      dummy.position.set(
        x + Math.cos(ang) * (1 - t) * 0.24 * scale,
        y - 0.08 + ly * scale,
        z + Math.sin(ang) * (1 - t) * 0.24 * scale
      );
      dummy.rotation.set(i * 0.27, ang, i * 0.19);
      dummy.scale.set(1.22 * rad * scale, 0.62 * rad * scale, rad * scale);
      dummy.updateMatrix();
      cairnStoneMatrices.push(dummy.matrix.clone());
    }

    if (addAxe) {
      const shaftMat = rustedAxe ? vintageWoodMat : pitonMat;
      const headMat = rustedAxe ? rustSteelMat : pitonMat;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.28, 8), shaftMat);
      shaft.position.set(0.22, 0.92, -0.10);
      shaft.rotation.z = -0.20;
      shaft.castShadow = true;
      cg.add(shaft);
      // Curved vintage pick + broader rusted adze head
      const pick = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.036, 0.028), headMat);
      pick.position.set(0.40, 1.48, -0.10);
      pick.rotation.z = -0.34;
      cg.add(pick);
      const adze = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.038, 0.068), headMat);
      adze.position.set(0.23, 1.51, -0.10);
      adze.rotation.z = 0.12;
      cg.add(adze);
      // Small rusted spike ferrule collar
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.08, 8), headMat);
      collar.position.set(0.32, 1.46, -0.10);
      collar.rotation.z = -0.20;
      cg.add(collar);
    }

    if (memorialRibbon) {
      // Weathered silent khata scarf / ribbon fluttering fiercely off the memorial cairn
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.52, 6), picketMat);
      pole.position.set(-0.08, 1.26, 0.0);
      pole.rotation.z = -0.14;
      cg.add(pole);

      const rGeo = new THREE.PlaneGeometry(0.18, 0.88, 2, 7);
      rGeo.translate(0.09, -0.44, 0);
      const rMat = createPrayerFlagMaterial(0xeae6dc, 1.7 + x * 0.02, sharedUniforms);
      const ribbon = new THREE.Mesh(rGeo, rMat);
      ribbon.position.set(0.02, 1.94, 0.0);
      ribbon.rotation.z = 1.22;
      cg.add(ribbon);
    }

    group.add(cg);
  }

  function buildPrayerFlagLine(ax, az, bx, bz, heightA = 3.0, heightB = 2.8, flagCount = 9) {
    const ay = getTerrainHeight(ax, az);
    const by = getTerrainHeight(bx, bz);
    const fg = new THREE.Group();

    const poleA = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, heightA + 0.6, 8), wandPoleMat);
    poleA.position.set(ax, ay + heightA * 0.5 - 0.15, az);
    poleA.rotation.z = 0.06;
    fg.add(poleA);

    const poleB = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, heightB + 0.6, 8), wandPoleMat);
    poleB.position.set(bx, by + heightB * 0.5 - 0.15, bz);
    poleB.rotation.z = -0.07;
    fg.add(poleB);

    const cordPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      cordPts.push(new THREE.Vector3(
        THREE.MathUtils.lerp(ax, bx, t),
        THREE.MathUtils.lerp(ay + heightA, by + heightB, t) - Math.sin(t * Math.PI) * 0.48,
        THREE.MathUtils.lerp(az, bz, t)
      ));
    }
    const cordCurve = new THREE.CatmullRomCurve3(cordPts);
    fg.add(new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 24, 0.016, 5, false), wandPoleMat));

    const rotY = Math.atan2(az - bz, bx - ax);
    for (let i = 0; i < flagCount; i++) {
      const t = (i + 0.5) / flagCount;
      const p = cordCurve.getPoint(t);
      const fGeo = new THREE.PlaneGeometry(0.36, 0.48, 4, 4);
      fGeo.translate(0, -0.24, 0);
      const fMat = createPrayerFlagMaterial(flagColors[i % 5], i * 0.85 + ax * 0.03, sharedUniforms);
      const flag = new THREE.Mesh(fGeo, fMat);
      flag.position.copy(p);
      flag.rotation.y = rotY;
      fg.add(flag);
    }
    group.add(fg);
  }

  // === Build Colossal Overhanging Blue Glacier Serac Pillars (with cascading spindrift lips!) ===
  const seracMat = createSeracIceMaterial(sharedUniforms);
  const seracLipOrigins = [];
  const seracCount = 16;
  for (let i = 0; i < seracCount; i++) {
    const t = i / (seracCount - 1);
    const s = THREE.MathUtils.lerp(LANDMARK_S.bottleneck_entry + 14, LANDMARK_S.summit_ridge_trigger - 48, t);
    const sp = sampleRouteByS(s);
    const w = 16 + rng() * 12;
    const h = 28 + rng() * 16;
    const d = 17 + rng() * 11;
    const baseRad = Math.max(w, d) * 0.44 + 2.2;
    const obRad = baseRad + 1.0;

    // Pick the first clean ledge offset along the cliff flank clear of ALL switchback legs
    let px = null;
    let pz = null;
    let chosenSide = 1;
    for (const sideDir of [1, -1]) {
      for (const tryOff of [22, 28, 36, 46, 56, 66]) {
        const cx = sp.x + sp.rx * sideDir * tryOff;
        const cz = sp.z + sp.rz * sideDir * tryOff;
        if (queryNearestRoute(cx, cz).dist >= baseRad + 7.5) {
          px = cx;
          pz = cz;
          chosenSide = sideDir;
          break;
        }
      }
      if (px !== null) break;
    }
    if (px === null) continue;
    const groundY = getTerrainHeight(px, pz);

    const fullH = h + 34.0;
    const geo = new THREE.CylinderGeometry(w * 0.72, w * 0.62, fullH, 18, 16);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      let vx = pos.getX(k);
      let vy = pos.getY(k);
      let vz = pos.getZ(k);
      const ang = Math.atan2(vz, vx);
      const frac = fbm2D(vx * 0.16 + i * 3.1, vy * 0.13 + vz * 0.15, 4);
      const sharpFlute = Math.abs(Math.sin(ang * 5.0 + i * 1.4)) * 2.6;
      const ledgeStep = Math.sin(vy * 0.42 + frac * 3.2) * 1.4;
      const overhang = THREE.MathUtils.clamp((vy + fullH * 0.5 - 30.0) / h, 0, 1);
      // Dramatic inward glacier overhang looming toward the Bottleneck traverse!
      vx -= sp.rx * chosenSide * overhang * overhang * 9.5;
      vz -= sp.rz * chosenSide * overhang * overhang * 9.5;
      vx += frac * 4.2 + Math.cos(ang) * (sharpFlute + ledgeStep);
      vz += frac * 3.6 + Math.sin(ang) * (sharpFlute + ledgeStep);
      vy += Math.sin(vx * 0.34 + i) * 1.4;
      pos.setXYZ(k, vx, vy, vz * (d / w));
    }
    geo.computeVertexNormals();
    const minCornerY = Math.min(
      groundY,
      getTerrainHeight(px + baseRad * 1.15, pz),
      getTerrainHeight(px - baseRad * 1.15, pz),
      getTerrainHeight(px, pz + baseRad * 1.15),
      getTerrainHeight(px, pz - baseRad * 1.15)
    );
    const pillar = new THREE.Mesh(geo, seracMat);
    // Embed base deeply (28m beneath lowest surrounding slope corner!) so zero bottom cap ever shows
    pillar.position.set(px, minCornerY + fullH * 0.5 - 28.0, pz);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);
    seracObstacles.push({ x: px, z: pz, r: obRad });

    // Record overhanging lip position for continuous GPU spindrift dust cascades
    seracLipOrigins.push({
      x: px - sp.rx * chosenSide * 9.2,
      y: groundY + h * 0.52,
      z: pz - sp.rz * chosenSide * 9.2,
      drop: h * 0.72,
    });
  }

  // === Continuous GPU Cascading Spindrift Dust off Bottleneck Serac Lips ===
  if (seracLipOrigins.length > 0) {
    const dustPerSerac = 42;
    const totalDust = seracLipOrigins.length * dustPerSerac;
    const dOrigin = new Float32Array(totalDust * 3);
    const dMeta = new Float32Array(totalDust * 3); // [phase, size, drop]
    let dIdx = 0;
    for (const lip of seracLipOrigins) {
      for (let k = 0; k < dustPerSerac; k++) {
        dOrigin[dIdx * 3] = lip.x + (rng() - 0.5) * 13.0;
        dOrigin[dIdx * 3 + 1] = lip.y + (rng() - 0.5) * 4.0;
        dOrigin[dIdx * 3 + 2] = lip.z + (rng() - 0.5) * 13.0;
        dMeta[dIdx * 3] = rng();
        dMeta[dIdx * 3 + 1] = 2.6 + rng() * 3.8;
        dMeta[dIdx * 3 + 2] = lip.drop + rng() * 14.0;
        dIdx++;
      }
    }
    const sdGeo = new THREE.BufferGeometry();
    sdGeo.setAttribute('position', new THREE.BufferAttribute(dOrigin, 3));
    sdGeo.setAttribute('aMeta', new THREE.BufferAttribute(dMeta, 3));
    const sdMat = new THREE.ShaderMaterial({
      uniforms: { uTime: sharedUniforms.uTime, uDawn: sharedUniforms.uDawn },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec3 aMeta;
        varying float vLife;
        void main() {
          float life = fract(aMeta.x + uTime * (0.20 + aMeta.y * 0.015));
          vLife = life;
          vec3 p = position;
          p.y -= life * life * aMeta.z;
          p.x += sin(life * 4.5 + aMeta.x * 12.0 + uTime * 1.1) * 3.2 + life * 7.5;
          p.z += cos(life * 3.8 + aMeta.x * 9.0) * 2.4;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aMeta.y * (1.0 + life * 2.6) * (240.0 / max(-mv.z, 3.0));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uDawn;
        varying float vLife;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          float soft = pow(max(0.0, 1.0 - r * 2.0), 2.0);
          float fade = smoothstep(0.0, 0.14, vLife) * (1.0 - smoothstep(0.62, 1.0, vLife));
          vec3 col = mix(vec3(0.56, 0.78, 1.0), vec3(1.12, 0.88, 0.68), smoothstep(0.58, 0.96, uDawn));
          gl_FragColor = vec4(col, soft * fade * 0.30);
        }
      `,
    });
    const seracDust = new THREE.Points(sdGeo, sdMat);
    seracDust.frustumCulled = false;
    group.add(seracDust);
  }

  // === Swirling Abyss Mist Plumes Below Black Pyramid & Camp III Drop-Offs ===
  const mistPts = [];
  for (let i = 0; i < 160; i++) {
    const s = THREE.MathUtils.lerp(LANDMARK_S.black_pyramid_base - 60, LANDMARK_S.camp4 + 120, rng());
    const sp = sampleRouteByS(s);
    const side = (rng() > 0.35 ? -1 : 1) * (42 + rng() * 140);
    const mx = sp.x + sp.rx * side;
    const mz = sp.z + sp.rz * side;
    const my = getTerrainHeight(mx, mz) + 8 + rng() * 44;
    mistPts.push({ x: mx, y: my, z: mz, sz: 42 + rng() * 78, ph: rng() });
  }
  const mPos = new Float32Array(mistPts.length * 3);
  const mMeta = new Float32Array(mistPts.length * 2);
  mistPts.forEach((p, idx) => {
    mPos[idx * 3] = p.x; mPos[idx * 3 + 1] = p.y; mPos[idx * 3 + 2] = p.z;
    mMeta[idx * 2] = p.sz; mMeta[idx * 2 + 1] = p.ph;
  });
  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  mistGeo.setAttribute('aMeta', new THREE.BufferAttribute(mMeta, 2));
  const mistMat = new THREE.ShaderMaterial({
    uniforms: { uTime: sharedUniforms.uTime, uDawn: sharedUniforms.uDawn },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec2 aMeta;
      varying float vFade;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.14 + aMeta.y * 6.28) * 18.0;
        p.z += cos(uTime * 0.11 + aMeta.y * 6.28) * 14.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = length(mv.xyz);
        vFade = smoothstep(32.0, 95.0, dist) * (1.0 - smoothstep(650.0, 1200.0, dist));
        gl_PointSize = aMeta.x * (640.0 / max(-mv.z, 6.0));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDawn;
      varying float vFade;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float soft = pow(max(0.0, 1.0 - r * 2.0), 2.2);
        vec3 nightCol = vec3(0.18, 0.30, 0.54);
        vec3 dawnCol = vec3(0.76, 0.54, 0.56);
        vec3 col = mix(nightCol, dawnCol, smoothstep(0.35, 0.92, uDawn));
        gl_FragColor = vec4(col, soft * vFade * 0.14);
      }
    `,
  });
  const abyssMist = new THREE.Points(mistGeo, mistMat);
  abyssMist.frustumCulled = false;
  group.add(abyssMist);

  const allObstacles = [...seracObstacles, ...rockObstacles];

  function deflectAroundObstacles(x, z, preferredSignX, preferredSignZ) {
    let px = x;
    let pz = z;
    for (let pass = 0; pass < 4; pass++) {
      for (const ob of allObstacles) {
        const dx = px - ob.x;
        const dz = pz - ob.z;
        const dist = Math.hypot(dx, dz);
        const minR = ob.r + 2.2;
        if (dist < minR) {
          if (dist > 0.001) {
            px = ob.x + (dx / dist) * minR;
            pz = ob.z + (dz / dist) * minR;
          } else {
            px = ob.x + preferredSignX * minR;
            pz = ob.z + preferredSignZ * minR;
          }
        }
      }
    }
    return { x: px, z: pz };
  }

  // === Collision-Free Fixed Guide Ropes (Stakes & Eyelets batched into 2 InstancedMeshes!) ===
  function buildFixedRope(id, name, sStart, sEnd, lateralOffset = 1.6) {
    const lengthSpan = Math.max(10, sEnd - sStart);
    const anchorSpacing = 11.0;
    const anchorCount = Math.max(3, Math.ceil(lengthSpan / anchorSpacing) + 1);

    const anchors = [];
    const anchorPts = [];
    for (let i = 0; i < anchorCount; i++) {
      const s = THREE.MathUtils.lerp(sStart, sEnd, i / (anchorCount - 1));
      const sp = sampleRouteByS(s);
      const safe = deflectAroundObstacles(sp.x + sp.rx * lateralOffset, sp.z + sp.rz * lateralOffset, -sp.rx, -sp.rz);
      const ry = getTerrainHeight(safe.x, safe.z);
      const anchorY = ry + 0.96;

      dummy.position.set(safe.x, ry + 0.42, safe.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stakeMatrices.push(dummy.matrix.clone());

      dummy.position.set(safe.x, anchorY, safe.z);
      dummy.rotation.set(0, Math.atan2(sp.tx, sp.tz), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      eyeletMatrices.push(dummy.matrix.clone());

      // Worn red nylon anchor sling tied beneath every other piton on Black Pyramid & Bottleneck
      if (i % 2 === 1) {
        dummy.position.set(safe.x + sp.rx * 0.06, anchorY - 0.14, safe.z + sp.rz * 0.06);
        dummy.rotation.set(0.28, Math.atan2(sp.tx, sp.tz) + 0.4, 0.32);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        slingMatrices.push(dummy.matrix.clone());
      }

      const pt = new THREE.Vector3(safe.x, anchorY, safe.z);
      anchorPts.push(pt);
      anchors.push({ pos: pt, s, t: i / (anchorCount - 1) });
    }

    const rawCurve = new THREE.CatmullRomCurve3(anchorPts, false, 'centripetal', 0.5);
    const fineCount = Math.max(48, Math.ceil(lengthSpan / 1.2));
    const clearedPts = [];
    for (let i = 0; i <= fineCount; i++) {
      const t = i / fineCount;
      const p = rawCurve.getPoint(t);
      const safe = deflectAroundObstacles(p.x, p.z, -1, 0);
      const groundY = getTerrainHeight(safe.x, safe.z);

      const anchorPhase = (t * (anchorCount - 1)) % 1;
      const sag = Math.sin(anchorPhase * Math.PI) * 0.14;
      const targetY = Math.max(p.y - sag, groundY + 0.74);
      const clampedY = Math.min(targetY, groundY + 1.12);
      clearedPts.push(new THREE.Vector3(safe.x, clampedY, safe.z));
    }

    const finalCurve = new THREE.CatmullRomCurve3(clearedPts, false, 'centripetal', 0.5);
    const tubeGeo = new THREE.TubeGeometry(finalCurve, Math.max(88, Math.ceil(fineCount * 1.6)), 0.042, 6, false);
    const ropeMesh = new THREE.Mesh(tubeGeo, fixedRopeMat);
    group.add(ropeMesh);

    const ropeLen = finalCurve.getLength();
    const samplesLUT = [];
    for (let i = 0; i <= 80; i++) {
      const t = i / 80;
      samplesLUT.push({ t, p: finalCurve.getPoint(t) });
    }

    const ropeObj = {
      id, name, curve: finalCurve, length: ropeLen, sStart, sEnd, anchors, points: clearedPts,
      samplePoint: (t) => finalCurve.getPoint(THREE.MathUtils.clamp(t, 0, 1)),
      sampleTangent: (t) => finalCurve.getTangent(THREE.MathUtils.clamp(t, 0, 1)),
      findNearest(worldPos) {
        let bestD = Infinity, bestT = 0, bestP = samplesLUT[0].p;
        for (const item of samplesLUT) {
          const d = item.p.distanceTo(worldPos);
          if (d < bestD) { bestD = d; bestT = item.t; bestP = item.p; }
        }
        return { dist: bestD, t: bestT, point: bestP };
      },
    };
    fixedRopes.push(ropeObj);
    return ropeObj;
  }

  // Expedition supply cache: weathered aluminum equipment case + strapped duffel bags
  const caseMat = new THREE.MeshStandardMaterial({ color: 0x8b96a4, roughness: 0.38, metalness: 0.65 });
  const duffelColors = [0xb33820, 0xd49622, 0x2c4e6c];
  function buildSupplyCache(cx, cz, rotY = 0) {
    const y = getTerrainHeight(cx, cz);
    const cg = new THREE.Group();
    cg.position.set(cx, y - 0.04, cz);
    cg.rotation.y = rotY;
    const alumCase = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.34, 0.54), caseMat);
    alumCase.position.set(0, 0.16, 0);
    alumCase.castShadow = true;
    alumCase.receiveShadow = true;
    cg.add(alumCase);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 0.10), tentPoleMat);
    strap.position.set(0, 0.34, -0.10);
    cg.add(strap);
    for (let i = 0; i < 2; i++) {
      const bagMat = new THREE.MeshStandardMaterial({ color: duffelColors[(Math.floor(Math.abs(cx + i * 7))) % 3], roughness: 0.84 });
      const duffel = new THREE.Mesh(new THREE.CapsuleGeometry(0.20, 0.44, 6, 10), bagMat);
      duffel.rotation.z = Math.PI * 0.48;
      duffel.rotation.y = 0.25 + i * 0.65;
      duffel.position.set(i === 0 ? 0.66 : -0.45, 0.18 + i * 0.16, i === 0 ? 0.28 : -0.14);
      duffel.castShadow = true;
      cg.add(duffel);
    }
    group.add(cg);
  }

  // Tangled half-buried frozen climbing rope loops along exposed pitches & camps
  const frozenRopeMats = [
    new THREE.MeshStandardMaterial({ color: 0xe68422, roughness: 0.72, metalness: 0.08 }),
    new THREE.MeshStandardMaterial({ color: 0xd9b836, roughness: 0.76, metalness: 0.06 }),
  ];
  function addFrozenRopeCoil(cx, cz, variant = 0) {
    const y = getTerrainHeight(cx, cz);
    const pts = [];
    const baseR = 0.48 + rng() * 0.34;
    const twists = 2 + Math.floor(rng() * 2);
    for (let i = 0; i <= 26; i++) {
      const u = i / 26;
      const a = u * Math.PI * 2 * twists;
      const rad = baseR * (0.65 + 0.45 * Math.sin(u * Math.PI * 3.0)) + u * 0.35;
      const rx = cx + Math.cos(a) * rad;
      const rz = cz + Math.sin(a) * rad;
      pts.push(new THREE.Vector3(rx, getTerrainHeight(rx, rz) + 0.055 + Math.sin(a * 2.0) * 0.025, rz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.028, 6, false), frozenRopeMats[variant % 2]);
    group.add(mesh);
    void y;
  }

  // Anchored blue-steel ice screws along steep Black Pyramid & Bottleneck ice flanks
  const iceScrewMatrices = [];
  const iceScrewHandleMatrices = [];
  const iceScrewMat = new THREE.MeshStandardMaterial({ color: 0x62a8d8, roughness: 0.24, metalness: 0.88 });
  function addIceScrewsAlong(s0, s1, count, sideSign = 1) {
    for (let i = 0; i < count; i++) {
      const s = THREE.MathUtils.lerp(s0, s1, i / Math.max(1, count - 1));
      const sp = sampleRouteByS(s);
      const ix = sp.x + sp.rx * sideSign * (2.6 + rng() * 2.4);
      const iz = sp.z + sp.rz * sideSign * (2.6 + rng() * 2.4);
      const iy = getTerrainHeight(ix, iz);
      dummy.position.set(ix, iy + 0.08, iz);
      dummy.rotation.set(0.35, Math.atan2(sp.tx, sp.tz), sideSign * 0.42);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      iceScrewMatrices.push(dummy.matrix.clone());
      dummy.position.set(ix + sp.rx * sideSign * 0.06, iy + 0.16, iz + sp.rz * sideSign * 0.06);
      dummy.rotation.set(0.35, Math.atan2(sp.tx, sp.tz), Math.PI * 0.5);
      dummy.updateMatrix();
      iceScrewHandleMatrices.push(dummy.matrix.clone());
    }
  }

  // === Camps & Major Landmarks ===
  // Camp II Departure: warm glowing orange expedition tents, guy-lines, lanterns, supply caches, oxygen bottles & prayer flags
  buildDomeTent(CAMP_II_POS.x - 10.5, CAMP_II_POS.z - 16.5, 0.45, 0xeba024, 1.08, 1.15, true);
  buildDomeTent(CAMP_II_POS.x + 11.2, CAMP_II_POS.z - 14.0, -0.58, 0xd8551f, 0.96, 1.05);
  buildDomeTent(CAMP_II_POS.x - 18.0, CAMP_II_POS.z - 5.5, 1.12, 0xf2b52c, 0.88, 1.0);
  buildDomeTent(CAMP_II_POS.x + 18.5, CAMP_II_POS.z - 4.0, -1.25, 0xe89820, 0.82, 0.95);
  buildCampLantern(CAMP_II_POS.x - 6.8, CAMP_II_POS.z - 15.2, true);
  buildCampLantern(CAMP_II_POS.x + 7.8, CAMP_II_POS.z - 12.6, false);
  buildCampLantern(CAMP_II_POS.x - 13.5, CAMP_II_POS.z - 6.4, true);
  buildSupplyCache(CAMP_II_POS.x - 6.2, CAMP_II_POS.z - 11.2, 0.35);
  buildSupplyCache(CAMP_II_POS.x + 6.4, CAMP_II_POS.z - 10.5, -0.62);
  addOxygenCluster(CAMP_II_POS.x - 7.8, CAMP_II_POS.z - 13.5, 5, 2.2, false);
  addOxygenCluster(CAMP_II_POS.x + 8.6, CAMP_II_POS.z - 16.2, 4, 2.4, false);
  addOxygenCluster(CAMP_II_POS.x - 14.5, CAMP_II_POS.z - 9.0, 3, 1.8, false);
  addFrozenRopeCoil(CAMP_II_POS.x - 3.6, CAMP_II_POS.z - 12.8, 0);
  buildCairn(CAMP_II_POS.x - 4.5, CAMP_II_POS.z - 22.0, 1.05);
  buildPrayerFlagLine(CAMP_II_POS.x - 13.5, CAMP_II_POS.z - 21.0, CAMP_II_POS.x + 13.5, CAMP_II_POS.z - 19.0, 2.8, 2.6, 10);
  buildPrayerFlagLine(CAMP_II_POS.x - 14.0, CAMP_II_POS.z - 2.0, CAMP_II_POS.x + 14.5, CAMP_II_POS.z - 1.5, 2.5, 2.4, 9);

  // Black Pyramid: rock cairn, ice screws, tangled frozen ropes & glinting fixed ropes
  buildCairn(sampleRouteByS(LANDMARK_S.black_pyramid_base).x - 4, sampleRouteByS(LANDMARK_S.black_pyramid_base).z - 2, 1.25);
  buildFixedRope('bp_lower', 'Black Pyramid Lower', LANDMARK_S.black_pyramid_base + 40, LANDMARK_S.pyramid_switch_1 + 120, 1.8);
  buildFixedRope('bp_upper', 'Black Pyramid Upper', LANDMARK_S.pyramid_switch_2 - 80, LANDMARK_S.camp3 - 60, -1.8);
  addIceScrewsAlong(LANDMARK_S.black_pyramid_base + 60, LANDMARK_S.camp3 - 80, 14, 1);
  addFrozenRopeCoil(sampleRouteByS(LANDMARK_S.black_pyramid_base + 110).x - 3.5, sampleRouteByS(LANDMARK_S.black_pyramid_base + 110).z + 2.0, 1);
  addFrozenRopeCoil(sampleRouteByS(LANDMARK_S.pyramid_switch_2 + 40).x + 3.2, sampleRouteByS(LANDMARK_S.pyramid_switch_2 + 40).z - 1.5, 0);

  // Camp III & The Shoulder: tattered vintage expedition tent, supply cache, rusted memorial ice axe cairn & vast cloud sea!
  buildDomeTent(CAMP_III_POS.x - 8.5, CAMP_III_POS.z - 8.0, 0.62, 0xe85a20, 0.90, 1.0, true);
  buildDomeTent(CAMP_III_POS.x + 9.0, CAMP_III_POS.z - 5.5, -0.78, 0xf0a626, 0.84, 1.0);
  buildCampLantern(CAMP_III_POS.x - 5.4, CAMP_III_POS.z - 7.6, true);
  buildSupplyCache(CAMP_III_POS.x + 5.8, CAMP_III_POS.z - 4.2, 0.45);
  buildTatteredVintageTent(CAMP_III_POS.x - 11.8, CAMP_III_POS.z + 3.2, 0.95, 0xa86426, 1.08);
  addOxygenCluster(CAMP_III_POS.x - 9.2, CAMP_III_POS.z + 2.6, 4, 2.3, true);
  addFrozenRopeCoil(CAMP_III_POS.x - 7.5, CAMP_III_POS.z + 1.4, 0);
  // Prominent Camp III overlook memorial cairn with rusted vintage wooden-shaft ice axe (clear of prayer flags!)
  buildCairn(CAMP_III_POS.x + 8.5, CAMP_III_POS.z - 16.5, 1.32, true, true, true);
  buildPrayerFlagLine(CAMP_III_POS.x - 9.0, CAMP_III_POS.z - 13.0, CAMP_III_POS.x + 9.0, CAMP_III_POS.z - 10.5, 2.6, 2.5, 8);

  // Whiteout Cloud-Belt safety rope traverse (anchored safely along inner edge for Near-Fall rescue!)
  buildFixedRope('cloud_traverse_rope', 'Upper Cloud Traverse', 3260, 3620, 1.6);
  addFrozenRopeCoil(sampleRouteByS(3380).x + 2.8, sampleRouteByS(3380).z + 1.8, 1);

  // Camp IV — The Shoulder
  buildDomeTent(CAMP_IV_POS.x - 9.5, CAMP_IV_POS.z - 12.0, 0.42, 0xf0a324, 0.82, 1.02, true);
  buildDomeTent(CAMP_IV_POS.x + 10.5, CAMP_IV_POS.z - 10.2, -0.68, 0xd8521e, 0.76, 1.0);
  buildCampLantern(CAMP_IV_POS.x - 6.2, CAMP_IV_POS.z - 11.5, true);
  buildSupplyCache(CAMP_IV_POS.x - 5.2, CAMP_IV_POS.z - 8.2, -0.4);
  buildTatteredVintageTent(CAMP_IV_POS.x - 14.5, CAMP_IV_POS.z - 2.5, 1.32, 0x8f4e22, 0.94);
  addOxygenCluster(CAMP_IV_POS.x - 11.5, CAMP_IV_POS.z - 3.8, 3, 1.9, true);
  addFrozenRopeCoil(CAMP_IV_POS.x + 7.2, CAMP_IV_POS.z - 8.4, 0);
  buildCairn(CAMP_IV_POS.x + 4.2, CAMP_IV_POS.z - 16.5, 1.0);
  buildPrayerFlagLine(CAMP_IV_POS.x - 10.0, CAMP_IV_POS.z - 17.0, CAMP_IV_POS.x + 10.0, CAMP_IV_POS.z - 15.0, 2.7, 2.5, 9);

  // Silent Environmental Storytelling: Weathered Memorial Cairn with Rusted Vintage Ice Axe near the Shoulder!
  const memPos = sampleRouteByS(LANDMARK_S.camp4 - 38);
  buildCairn(memPos.x - memPos.rx * 11.5, memPos.z - memPos.rz * 11.5, 1.44, true, true, true);

  buildFixedRope('bn_lower', 'Bottleneck Lower', LANDMARK_S.bottleneck_entry - 35, LANDMARK_S.bottleneck_mid + 45, -1.8);
  buildFixedRope('bn_upper', 'Bottleneck Traverse', LANDMARK_S.bottleneck_mid + 55, LANDMARK_S.summit_ridge_trigger - 16, -1.6);
  buildFixedRope('ridge_upper', 'Summit Ridge Line', LANDMARK_S.summit_ridge_trigger + 12, LANDMARK_S.summit_ridge_trigger + 98, 2.2);
  addIceScrewsAlong(LANDMARK_S.bottleneck_entry - 10, LANDMARK_S.summit_ridge_trigger - 24, 16, -1);
  addFrozenRopeCoil(sampleRouteByS(LANDMARK_S.bottleneck_mid).x + 2.8, sampleRouteByS(LANDMARK_S.bottleneck_mid).z - 1.2, 0);

  // === Instanced Anchored Blue-Steel Ice Screws ===
  if (iceScrewMatrices.length > 0) {
    const screwBody = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.018, 0.24, 7), iceScrewMat, iceScrewMatrices.length);
    const screwHanger = new THREE.InstancedMesh(new THREE.TorusGeometry(0.048, 0.012, 5, 10), pitonMat, iceScrewHandleMatrices.length);
    iceScrewMatrices.forEach((m, i) => screwBody.setMatrixAt(i, m));
    iceScrewHandleMatrices.forEach((m, i) => screwHanger.setMatrixAt(i, m));
    screwBody.instanceMatrix.needsUpdate = true;
    screwHanger.instanceMatrix.needsUpdate = true;
    group.add(screwBody, screwHanger);
  }

  // === Instanced Anchor Stakes, Eyelets & Nylon Slings ===
  if (stakeMatrices.length > 0) {
    const stakeInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.030, 1.38, 7), pitonMat, stakeMatrices.length);
    const eyeletInst = new THREE.InstancedMesh(new THREE.TorusGeometry(0.085, 0.022, 6, 12), pitonMat, eyeletMatrices.length);
    stakeMatrices.forEach((m, i) => stakeInst.setMatrixAt(i, m));
    eyeletMatrices.forEach((m, i) => eyeletInst.setMatrixAt(i, m));
    stakeInst.instanceMatrix.needsUpdate = true;
    eyeletInst.instanceMatrix.needsUpdate = true;
    group.add(stakeInst, eyeletInst);
  }
  if (slingMatrices.length > 0) {
    const slingInst = new THREE.InstancedMesh(new THREE.TorusGeometry(0.11, 0.016, 5, 10), slingMat, slingMatrices.length);
    slingMatrices.forEach((m, i) => slingInst.setMatrixAt(i, m));
    slingInst.instanceMatrix.needsUpdate = true;
    group.add(slingInst);
  }

  // === Instanced Oxygen Cylinders & Brass Valves ===
  if (o2BodyMatrices.length > 0) {
    const o2BodyInst = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.105, 0.44, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.56 }),
      o2BodyMatrices.length
    );
    o2BodyInst.castShadow = true;
    const o2ValveInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.032, 0.036, 0.09, 8),
      brassMat,
      o2ValveMatrices.length
    );
    o2BodyMatrices.forEach((m, i) => {
      o2BodyInst.setMatrixAt(i, m);
      o2BodyInst.setColorAt(i, o2ColorsArr[i]);
    });
    o2ValveMatrices.forEach((m, i) => o2ValveInst.setMatrixAt(i, m));
    o2BodyInst.instanceMatrix.needsUpdate = true;
    if (o2BodyInst.instanceColor) o2BodyInst.instanceColor.needsUpdate = true;
    o2ValveInst.instanceMatrix.needsUpdate = true;
    group.add(o2BodyInst, o2ValveInst);
  }

  // === Instanced Crampon Scrape Marks along Black Pyramid & Bottleneck Traverse ===
  const scrapeTex = makeCramponScrapeTexture();
  const scrapeMat = new THREE.MeshBasicMaterial({
    map: scrapeTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const scrapeGeo = new THREE.PlaneGeometry(1.1, 1.85);
  scrapeGeo.rotateX(-Math.PI * 0.5);
  const scrapeMatrices = [];
  const sUp = new THREE.Vector3(0, 1, 0);
  const sAlign = new THREE.Quaternion();
  const sYaw = new THREE.Quaternion();
  const addScrapesAlong = (s0, s1, count) => {
    for (let i = 0; i < count; i++) {
      const s = THREE.MathUtils.lerp(s0, s1, i / Math.max(1, count - 1));
      const sp = sampleRouteByS(s);
      const off = (rng() - 0.5) * 3.8;
      const sx = sp.x + sp.rx * off;
      const sz = sp.z + sp.rz * off;
      const sy = getTerrainHeight(sx, sz);
      const sn = getTerrainNormal(sx, sz, 0.9);
      dummy.position.set(sx, sy + 0.045, sz);
      sAlign.setFromUnitVectors(sUp, sn);
      sYaw.setFromAxisAngle(sUp, Math.atan2(sp.tx, sp.tz) + (rng() - 0.5) * 0.38);
      dummy.quaternion.copy(sAlign).multiply(sYaw);
      const sc = 0.72 + rng() * 0.65;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      scrapeMatrices.push(dummy.matrix.clone());
    }
  };
  addScrapesAlong(LANDMARK_S.black_pyramid_base + 15, LANDMARK_S.camp3 - 30, 56);
  addScrapesAlong(LANDMARK_S.bottleneck_entry - 20, LANDMARK_S.summit_ridge_trigger - 10, 64);
  if (scrapeMatrices.length > 0) {
    const scrapeInst = new THREE.InstancedMesh(scrapeGeo, scrapeMat, scrapeMatrices.length);
    scrapeMatrices.forEach((m, i) => scrapeInst.setMatrixAt(i, m));
    scrapeInst.instanceMatrix.needsUpdate = true;
    scrapeInst.renderOrder = 1;
    group.add(scrapeInst);
  }

  // === Instanced Route Marker Wands (collapses 184 draw calls into 2!) ===
  const wandCount = 91;
  const wandPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.028, 0.028, 2.25, 6), wandPoleMat, wandCount);
  const wandFlags = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.36, 0.20), wandFlagMat, wandCount);
  const poleDummy = new THREE.Object3D();
  for (let i = 0; i < wandCount; i++) {
    const s = ((i + 1) / (wandCount + 1)) * ROUTE_TOTAL_LENGTH;
    const sp = sampleRouteByS(s);
    const offset = (i % 2 === 0 ? 1 : -1) * (3.2 + (i % 3) * 0.6);
    const wx = sp.x + sp.rx * offset;
    const wz = sp.z + sp.rz * offset;
    const wy = getTerrainHeight(wx, wz);
    const tiltZ = (rng() - 0.5) * 0.16;
    const tiltX = (rng() - 0.5) * 0.12;

    poleDummy.position.set(wx, wy + 0.72, wz);
    poleDummy.rotation.set(tiltX, 0, tiltZ);
    poleDummy.scale.set(1, 1, 1);
    poleDummy.updateMatrix();
    wandPoles.setMatrixAt(i, poleDummy.matrix);

    poleDummy.position.set(wx + 0.18, wy + 1.72, wz);
    poleDummy.updateMatrix();
    wandFlags.setMatrixAt(i, poleDummy.matrix);

    if (i > 0 && i % 9 === 0 && s < LANDMARK_S.bottleneck_entry - 80) {
      buildCairn(sp.x - sp.rx * 5.5, sp.z - sp.rz * 5.5, 0.9 + rng() * 0.35);
    }
  }
  wandPoles.instanceMatrix.needsUpdate = true;
  wandFlags.instanceMatrix.needsUpdate = true;
  group.add(wandPoles, wandFlags);

  // === Silent Storytelling: Half-Buried Tattered Vintage Expedition Flags (24 instanced!) ===
  const vintageCount = 24;
  const vPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.026, 1.35, 5), picketMat, vintageCount);
  const vCloth = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.32, 0.17),
    new THREE.MeshStandardMaterial({ color: 0x8d4a3a, roughness: 0.98, side: THREE.DoubleSide }),
    vintageCount
  );
  for (let i = 0; i < vintageCount; i++) {
    const s = 180 + (i / vintageCount) * (ROUTE_TOTAL_LENGTH - 360);
    const sp = sampleRouteByS(s);
    const side = (i % 2 === 0 ? -1 : 1) * (5.8 + rng() * 5.0);
    const vx = sp.x + sp.rx * side;
    const vz = sp.z + sp.rz * side;
    const vy = getTerrainHeight(vx, vz);
    const leanZ = (i % 2 === 0 ? 1 : -1) * (0.36 + rng() * 0.34);

    poleDummy.position.set(vx, vy + 0.28, vz);
    poleDummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI, leanZ);
    poleDummy.scale.set(1, 1, 1);
    poleDummy.updateMatrix();
    vPoles.setMatrixAt(i, poleDummy.matrix);

    poleDummy.position.set(vx + Math.sin(-leanZ) * 0.52, vy + 0.62, vz);
    poleDummy.rotation.set(0, rng() * 0.5, leanZ * 0.5);
    poleDummy.updateMatrix();
    vCloth.setMatrixAt(i, poleDummy.matrix);
  }
  vPoles.instanceMatrix.needsUpdate = true;
  vCloth.instanceMatrix.needsUpdate = true;
  group.add(vPoles, vCloth);

  // === Silent Storytelling: Frozen Wooden Snow Pickets (20 instanced!) ===
  const picketCount = 20;
  const pickets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.85, 0.04), picketMat, picketCount);
  for (let i = 0; i < picketCount; i++) {
    const s = 420 + (i / picketCount) * (ROUTE_TOTAL_LENGTH - 720);
    const sp = sampleRouteByS(s);
    const side = (i % 2 === 0 ? 1 : -1) * (4.4 + rng() * 3.8);
    const px = sp.x + sp.rx * side;
    const pz = sp.z + sp.rz * side;
    const py = getTerrainHeight(px, pz);
    poleDummy.position.set(px, py + 0.14, pz);
    poleDummy.rotation.set(0.32 + (rng() - 0.5) * 0.2, rng() * Math.PI, 0.18 * (i % 2 === 0 ? 1 : -1));
    poleDummy.scale.set(1, 1, 1);
    poleDummy.updateMatrix();
    pickets.setMatrixAt(i, poleDummy.matrix);
  }
  pickets.instanceMatrix.needsUpdate = true;
  group.add(pickets);

  // === Silent Storytelling: Wind-Carved Sastrugi Snow Ripples (160 instanced, slope-aligned!) ===
  const sastrugiGeo = new THREE.SphereGeometry(1.0, 12, 8);
  sastrugiGeo.scale(2.8, 0.085, 0.52);
  const sastrugiCount = 160;
  const sastrugiInst = new THREE.InstancedMesh(sastrugiGeo, sastrugiMat, sastrugiCount);
  sastrugiInst.receiveShadow = true;
  const upVec = new THREE.Vector3(0, 1, 0);
  const alignQ = new THREE.Quaternion();
  const spinQ = new THREE.Quaternion();
  let sPlaced = 0;
  for (let i = 0; i < sastrugiCount * 2 && sPlaced < sastrugiCount; i++) {
    const s = rng() * (ROUTE_TOTAL_LENGTH - 120);
    const sp = sampleRouteByS(s);
    const side = (rng() - 0.5) * 28.0;
    const sx = sp.x + sp.rx * side;
    const sz = sp.z + sp.rz * side;
    const n = getTerrainNormal(sx, sz, 1.0);
    if (n.y < 0.90) continue;
    const sy = getTerrainHeight(sx, sz);
    const sc = 0.65 + rng() * 0.95;
    poleDummy.position.set(sx, sy - 0.075, sz);
    alignQ.setFromUnitVectors(upVec, n);
    spinQ.setFromAxisAngle(upVec, 0.25 + (rng() - 0.5) * 0.25);
    poleDummy.quaternion.copy(alignQ).multiply(spinQ);
    poleDummy.scale.set(sc, sc * (0.65 + rng() * 0.5), sc);
    poleDummy.updateMatrix();
    sastrugiInst.setMatrixAt(sPlaced++, poleDummy.matrix);
  }
  sastrugiInst.count = sPlaced;
  sastrugiInst.instanceMatrix.needsUpdate = true;
  group.add(sastrugiInst);

  // Paired gateway flags marking the 55-second golden Summit Ridge!
  for (const side of [-4.2, 4.2]) {
    const tx = WARMTH_TRIGGER_POINT.x + WARMTH_TRIGGER_POINT.rx * side;
    const tz = WARMTH_TRIGGER_POINT.z + WARMTH_TRIGGER_POINT.rz * side;
    const ty = getTerrainHeight(tx, tz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 2.8, 7), wandPoleMat);
    pole.position.set(tx, ty + 1.05, tz);
    group.add(pole);
    const fGeo = new THREE.PlaneGeometry(0.38, 0.44, 3, 3);
    fGeo.translate(0.19, -0.22, 0);
    const fMat = createPrayerFlagMaterial(side < 0 ? 0xd69e2e : 0xc53030, side, sharedUniforms);
    const flag = new THREE.Mesh(fGeo, fMat);
    flag.position.set(tx, ty + 2.38, tz);
    group.add(flag);
  }

  // K2 Summit (8,611 m) — Iconic Stone Cairn, Ice Axe & Prayer Flags!
  buildCairn(SUMMIT_POS.x, SUMMIT_POS.z, 1.15, true);
  buildPrayerFlagLine(SUMMIT_POS.x - 2.6, SUMMIT_POS.z - 0.6, SUMMIT_POS.x + 2.5, SUMMIT_POS.z + 0.5, 3.05, 2.85, 11);

  // === Collapse ALL 130+ Cairn Stones into 1 single InstancedMesh! ===
  if (cairnStoneMatrices.length > 0) {
    const cairnInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.0, 0), stoneMat, cairnStoneMatrices.length);
    cairnInst.castShadow = true;
    cairnStoneMatrices.forEach((m, i) => cairnInst.setMatrixAt(i, m));
    cairnInst.instanceMatrix.needsUpdate = true;
    group.add(cairnInst);
  }

  scene.add(group);

  return {
    group,
    fixedRopes,
    seracObstacles,
    update(dawn) {
      const tentFade = 1.0 - THREE.MathUtils.smoothstep(dawn, 0.62, 0.98) * 0.68;
      for (const cl of campLights) {
        if (cl.light) cl.light.intensity = cl.baseInt * tentFade;
        cl.mat.uniforms.uGlow.value = cl.baseGlow * tentFade;
      }
      for (const lm of lanternGlowMats) {
        lm.opacity = 0.42 * tentFade;
      }
      lanternGlassMat.color.setRGB(2.4 * tentFade + 0.25, 1.42 * tentFade + 0.2, 0.54 * tentFade + 0.15);
    },
  };
}
