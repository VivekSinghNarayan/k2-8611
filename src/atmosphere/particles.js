import * as THREE from 'three';

export function createParticleSystems(scene) {
  const count = 2800;
  const offsets = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    offsets[i * 3] = (Math.random() - 0.5) * 110;
    offsets[i * 3 + 1] = (Math.random() - 0.5) * 52;
    offsets[i * 3 + 2] = (Math.random() - 0.5) * 110;
    seeds[i * 3] = Math.random();
    seeds[i * 3 + 1] = Math.random() * Math.PI * 2;
    seeds[i * 3 + 2] = Math.random();
  }

  const spinGeo = new THREE.BufferGeometry();
  spinGeo.setAttribute('position', new THREE.BufferAttribute(offsets, 3));
  spinGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const spinUniforms = {
    uTime: { value: 0.0 },
    uCenter: { value: new THREE.Vector3(0, 0, 0) },
    uDawn: { value: 0.0 },
    uWind: { value: 1.0 },
    uCloudBelt: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(0.84, -0.26, -0.47).normalize() },
  };

  const spinMat = new THREE.ShaderMaterial({
    uniforms: spinUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCenter;
      uniform float uWind;
      attribute vec3 aSeed;
      varying float vAlpha;
      varying float vBright;

      void main() {
        vec3 box = vec3(110.0, 52.0, 110.0);
        float speed = (0.65 + aSeed.x * 1.15) * uWind;
        vec3 p = position;
        p.x += uTime * 9.5 * speed;
        p.y -= uTime * (1.2 + aSeed.z * 1.6);
        p.z -= uTime * 2.4 * speed;
        p.y += sin(uTime * 1.3 + aSeed.y + p.x * 0.08) * 1.4;
        p.z += cos(uTime * 1.1 + aSeed.y + p.x * 0.06) * 1.8;

        vec3 wrapped = mod(p - uCenter + box * 0.5, box) - box * 0.5 + uCenter;
        float dist = length(wrapped - uCenter);
        float edgeFade = 1.0 - smoothstep(32.0, 55.0, dist);
        float nearFade = smoothstep(4.5, 11.0, dist);

        vec4 mv = modelViewMatrix * vec4(wrapped, 1.0);
        float pt = mix(1.3, 3.2, aSeed.x * aSeed.x);
        gl_PointSize = pt * (105.0 / max(-mv.z, 2.5));
        gl_Position = projectionMatrix * mv;

        vAlpha = edgeFade * nearFade * (0.28 + 0.52 * aSeed.z);
        vBright = aSeed.z;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDawn;
      uniform float uCloudBelt;
      varying float vAlpha;
      varying float vBright;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        uv.y *= 1.65;
        float r = length(uv);
        if (r > 0.5) discard;
        float soft = pow(max(0.0, 1.0 - r * 2.0), 1.9);
        vec3 nightSnow = vec3(0.46, 0.64, 0.96);
        vec3 dawnSnow = vec3(1.18, 0.88, 0.62);
        vec3 mistSnow = vec3(0.70, 0.82, 0.98);
        vec3 col = mix(nightSnow, dawnSnow, smoothstep(0.55, 0.98, uDawn));
        col = mix(col, mistSnow, uCloudBelt * 0.65) * (0.7 + 0.5 * vBright);
        float boost = mix(0.42, 0.88, uCloudBelt);
        gl_FragColor = vec4(col, soft * vAlpha * boost);
      }
    `,
  });

  const spindrift = new THREE.Points(spinGeo, spinMat);
  spindrift.frustumCulled = false;
  scene.add(spindrift);

  // === 1b. Crisp Snow-Dust Motes Catching Headlamp Cone & Sunrise Beams ===
  const moteCount = 420;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed = new Float32Array(moteCount * 2);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 24;
    motePos[i * 3 + 1] = (Math.random() - 0.5) * 14;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 24;
    moteSeed[i * 2] = Math.random();
    moteSeed[i * 2 + 1] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 2));
  const moteMat = new THREE.ShaderMaterial({
    uniforms: spinUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCenter;
      attribute vec2 aSeed;
      varying float vTwinkle;
      varying float vFade;
      void main() {
        vec3 box = vec3(24.0, 14.0, 24.0);
        vec3 p = position;
        p.x += sin(uTime * 0.42 + aSeed.y) * 1.4 + uTime * 0.45;
        p.y += cos(uTime * 0.36 + aSeed.y * 1.3) * 0.85;
        p.z += sin(uTime * 0.31 + aSeed.y * 0.7) * 1.2;
        vec3 wrapped = mod(p - uCenter + box * 0.5, box) - box * 0.5 + uCenter;
        float dist = length(wrapped - uCenter);
        vFade = smoothstep(1.8, 4.5, dist) * (1.0 - smoothstep(8.5, 12.0, dist));
        vTwinkle = 0.45 + 0.55 * sin(uTime * (2.2 + aSeed.x * 3.0) + aSeed.y);
        vec4 mv = modelViewMatrix * vec4(wrapped, 1.0);
        gl_PointSize = (1.1 + aSeed.x * 1.5) * (42.0 / max(-mv.z, 1.5));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDawn;
      varying float vTwinkle;
      varying float vFade;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float dotSoft = pow(max(0.0, 1.0 - r * 2.0), 2.4);
        vec3 lampTint = vec3(0.95, 0.86, 0.68);
        vec3 sunTint  = vec3(1.18, 0.90, 0.58);
        gl_FragColor = vec4(mix(lampTint, sunTint, smoothstep(0.6, 0.98, uDawn)), dotSoft * vFade * vTwinkle * 0.52);
      }
    `,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  scene.add(motes);

  // === 1c. Dense Drifting Volumetric-Style Low-Hanging Cloud Banks (Cloud-Fog Whiteout Belt!) ===
  const bankCount = 260;
  const bankPos = new Float32Array(bankCount * 3);
  const bankSeed = new Float32Array(bankCount * 3);
  for (let i = 0; i < bankCount; i++) {
    bankPos[i * 3] = (Math.random() - 0.5) * 140;
    bankPos[i * 3 + 1] = (Math.random() - 0.35) * 34;
    bankPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    bankSeed[i * 3] = Math.random(); // phase
    bankSeed[i * 3 + 1] = 24 + Math.random() * 44; // billboard scale
    bankSeed[i * 3 + 2] = Math.random(); // speed bias
  }
  const bankGeo = new THREE.BufferGeometry();
  bankGeo.setAttribute('position', new THREE.BufferAttribute(bankPos, 3));
  bankGeo.setAttribute('aSeed', new THREE.BufferAttribute(bankSeed, 3));
  const bankMat = new THREE.ShaderMaterial({
    uniforms: spinUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCenter;
      uniform float uWind;
      uniform float uCloudBelt;
      attribute vec3 aSeed;
      varying float vFade;
      varying float vTint;
      void main() {
        vec3 box = vec3(140.0, 34.0, 140.0);
        vec3 p = position;
        float spd = (0.55 + aSeed.z * 0.9) * max(1.0, uWind * 0.7);
        p.x += uTime * 7.8 * spd;
        p.z -= uTime * 2.2 * spd;
        p.y += sin(uTime * 0.45 + aSeed.x * 6.28) * 1.8;
        vec3 wrapped = mod(p - uCenter + box * 0.5, box) - box * 0.5 + uCenter;
        float d = length(wrapped - uCenter);
        float nearFade = smoothstep(5.5, 16.0, d);
        float farFade = 1.0 - smoothstep(42.0, 70.0, d);
        vFade = nearFade * farFade * uCloudBelt * (0.48 + 0.52 * aSeed.z);
        vTint = aSeed.x;
        vec4 mv = modelViewMatrix * vec4(wrapped, 1.0);
        gl_PointSize = uCloudBelt > 0.01 ? aSeed.y * (260.0 / max(-mv.z, 4.0)) : 0.0;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDawn;
      varying float vFade;
      varying float vTint;
      void main() {
        if (vFade < 0.005) discard;
        vec2 uv = gl_PointCoord - 0.5;
        uv.y *= 1.45;
        float r = length(uv);
        if (r > 0.5) discard;
        float puff = pow(max(0.0, 1.0 - r * 2.0), 1.9);
        vec3 coolDark = vec3(0.18, 0.27, 0.44);
        vec3 coolLit  = vec3(0.42, 0.54, 0.74);
        vec3 twiLit   = vec3(0.56, 0.52, 0.68);
        vec3 col = mix(coolDark, mix(coolLit, twiLit, smoothstep(0.32, 0.76, uDawn)), 0.35 + 0.65 * vTint);
        gl_FragColor = vec4(col, puff * vFade * 0.26);
      }
    `,
  });
  const cloudBanks = new THREE.Points(bankGeo, bankMat);
  cloudBanks.frustumCulled = false;
  scene.add(cloudBanks);

  const poolSize = 280;
  const bPos = new Float32Array(poolSize * 3);
  const bVel = new Float32Array(poolSize * 3);
  const bLife = new Float32Array(poolSize);
  const bMaxLife = new Float32Array(poolSize);
  const bSize = new Float32Array(poolSize);
  const bColor = new Float32Array(poolSize * 3);
  const bGravity = new Float32Array(poolSize);

  const burstGeo = new THREE.BufferGeometry();
  const bPosAttr = new THREE.BufferAttribute(bPos, 3);
  const bLifeAttr = new THREE.BufferAttribute(bLife, 1);
  const bSizeAttr = new THREE.BufferAttribute(bSize, 1);
  const bColorAttr = new THREE.BufferAttribute(bColor, 3);

  burstGeo.setAttribute('position', bPosAttr);
  burstGeo.setAttribute('aLife', bLifeAttr);
  burstGeo.setAttribute('aSize', bSizeAttr);
  burstGeo.setAttribute('aColor', bColorAttr);

  const burstMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aLife;
      attribute float aSize;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vAlpha = aLife;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aLife > 0.001 ? aSize * (155.0 / max(-mv.z, 0.8)) : 0.0;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float soft = pow(max(0.0, 1.0 - r * 2.0), 1.85);
        gl_FragColor = vec4(vColor, soft * vAlpha * 0.48);
      }
    `,
  });

  const bursts = new THREE.Points(burstGeo, burstMat);
  bursts.frustumCulled = false;
  scene.add(bursts);

  let writeIdx = 0;

  function spawnParticle(px, py, pz, vx, vy, vz, life, size, r, g, b, grav) {
    const i = writeIdx;
    writeIdx = (writeIdx + 1) % poolSize;
    bPos[i * 3] = px;
    bPos[i * 3 + 1] = py;
    bPos[i * 3 + 2] = pz;
    bVel[i * 3] = vx;
    bVel[i * 3 + 1] = vy;
    bVel[i * 3 + 2] = vz;
    bMaxLife[i] = life;
    bLife[i] = 1.0;
    bSize[i] = size;
    bColor[i * 3] = r;
    bColor[i * 3 + 1] = g;
    bColor[i * 3 + 2] = b;
    bGravity[i] = grav;
  }

  function emitFootPuff(pos, surface, dawn) {
    const warm = THREE.MathUtils.smoothstep(dawn, 0.62, 1.0);
    const n = surface === 'ice' ? 7 : 10;
    for (let k = 0; k < n; k++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 1.6;
      let r = 0.68 + warm * 0.30;
      let g = 0.78 + warm * 0.12;
      let b = 0.94 - warm * 0.22;
      if (surface === 'ice') {
        r = 0.48 + warm * 0.26;
        g = 0.84 + warm * 0.06;
        b = 1.0 - warm * 0.08;
      } else if (surface === 'rock') {
        r = 0.40 + warm * 0.14;
        g = 0.42 + warm * 0.08;
        b = 0.46;
      }
      spawnParticle(
        pos.x + (Math.random() - 0.5) * 0.28,
        pos.y + 0.08,
        pos.z + (Math.random() - 0.5) * 0.28,
        Math.cos(ang) * spd + 0.6,
        0.7 + Math.random() * 1.3,
        Math.sin(ang) * spd,
        0.55 + Math.random() * 0.42,
        surface === 'ice' ? 0.58 + Math.random() * 0.45 : 0.88 + Math.random() * 0.78,
        r, g, b,
        surface === 'ice' ? 6.2 : 3.0
      );
    }
  }

  function emitAxeChips(pos, surface, dawn) {
    const warm = THREE.MathUtils.smoothstep(dawn, 0.62, 1.0);
    for (let k = 0; k < 12; k++) {
      const isIce = surface === 'ice' || Math.random() > 0.35;
      spawnParticle(
        pos.x + (Math.random() - 0.5) * 0.22,
        pos.y + 0.15,
        pos.z + (Math.random() - 0.5) * 0.22,
        (Math.random() - 0.5) * 3.2 + 0.7,
        1.2 + Math.random() * 2.5,
        (Math.random() - 0.5) * 3.2,
        0.4 + Math.random() * 0.32,
        0.42 + Math.random() * 0.48,
        isIce ? 0.62 + warm * 0.28 : 0.68,
        isIce ? 0.90 : 0.66,
        isIce ? 1.0 - warm * 0.16 : 0.64,
        7.8
      );
    }
  }

  function emitBreath(pos, forward, dawn) {
    const lampBoost = 1.0 - THREE.MathUtils.smoothstep(dawn, 0.55, 0.92);
    const warm = THREE.MathUtils.smoothstep(dawn, 0.62, 1.0);
    const countPuffs = lampBoost > 0.25 ? 5 : 3;
    for (let k = 0; k < countPuffs; k++) {
      const lr = 0.86 + lampBoost * 0.26 + warm * 0.12;
      const lg = 0.88 + lampBoost * 0.18 + warm * 0.02;
      const lb = 0.94 - lampBoost * 0.12 - warm * 0.20;
      spawnParticle(
        pos.x + forward.x * (0.48 + k * 0.12) + (Math.random() - 0.5) * 0.10,
        pos.y - 0.16 + (Math.random() - 0.5) * 0.06,
        pos.z + forward.z * (0.48 + k * 0.12) + (Math.random() - 0.5) * 0.10,
        forward.x * 0.72 + 0.45 + (Math.random() - 0.5) * 0.22,
        0.16 + Math.random() * 0.24,
        forward.z * 0.72 + (Math.random() - 0.5) * 0.22,
        1.1 + Math.random() * 0.65,
        (lampBoost > 0.25 ? 1.65 : 1.15) + Math.random() * 0.75,
        lr, lg, lb,
        -0.30
      );
    }
  }

  // Overhead cascading spindrift pouring down during the Bottleneck Serac Dread cutscene!
  function emitSeracCascade(centerPos, dawn) {
    const warm = THREE.MathUtils.smoothstep(dawn, 0.62, 1.0);
    for (let k = 0; k < 14; k++) {
      spawnParticle(
        centerPos.x + (Math.random() - 0.5) * 14.0,
        centerPos.y + 8.0 + Math.random() * 6.0,
        centerPos.z + (Math.random() - 0.5) * 12.0,
        0.9 + (Math.random() - 0.5) * 2.2,
        -4.5 - Math.random() * 3.8,
        (Math.random() - 0.5) * 2.2,
        1.4 + Math.random() * 0.9,
        1.3 + Math.random() * 1.4,
        0.64 + warm * 0.25,
        0.82 + warm * 0.08,
        0.98 - warm * 0.14,
        3.8
      );
    }
  }

  // Burst of shearing snow & ice slabs when the ridge cornice breaks during Near-Fall!
  function emitCorniceShear(centerPos, dawn) {
    const warm = THREE.MathUtils.smoothstep(dawn, 0.62, 1.0);
    for (let k = 0; k < 28; k++) {
      spawnParticle(
        centerPos.x + (Math.random() - 0.5) * 3.0,
        centerPos.y + 0.1 + Math.random() * 0.4,
        centerPos.z + (Math.random() - 0.5) * 2.6,
        (Math.random() - 0.5) * 3.6 + 1.8,
        0.8 + Math.random() * 2.2,
        (Math.random() - 0.5) * 3.6,
        1.1 + Math.random() * 0.9,
        1.0 + Math.random() * 1.6,
        0.74 + warm * 0.18,
        0.84 + warm * 0.08,
        0.98 - warm * 0.12,
        6.5
      );
    }
  }

  return {
    emitFootPuff,
    emitAxeChips,
    emitBreath,
    emitSeracCascade,
    emitCorniceShear,
    update(dt, time, centerPos, dawn, sunDir, altitudeProgress, gustStrength = 0, cloudBelt = 0) {
      spinUniforms.uTime.value = time;
      spinUniforms.uCenter.value.copy(centerPos);
      spinUniforms.uDawn.value = dawn;
      spinUniforms.uSunDir.value.copy(sunDir).normalize();
      spinUniforms.uCloudBelt.value = cloudBelt;
      spinUniforms.uWind.value = 0.75 + altitudeProgress * 0.82 + gustStrength * 1.95 + cloudBelt * 1.45;

      for (let i = 0; i < poolSize; i++) {
        if (bLife[i] <= 0) continue;
        bLife[i] = Math.max(0, bLife[i] - dt / Math.max(0.1, bMaxLife[i]));
        bVel[i * 3 + 1] -= bGravity[i] * dt;
        bVel[i * 3] += 0.75 * dt;
        bPos[i * 3] += bVel[i * 3] * dt;
        bPos[i * 3 + 1] += bVel[i * 3 + 1] * dt;
        bPos[i * 3 + 2] += bVel[i * 3 + 2] * dt;
      }
      bPosAttr.needsUpdate = true;
      bLifeAttr.needsUpdate = true;
    },
    dispose() {
      spinGeo.dispose();
      spinMat.dispose();
      moteGeo.dispose();
      moteMat.dispose();
      bankGeo.dispose();
      bankMat.dispose();
      burstGeo.dispose();
      burstMat.dispose();
    },
  };
}
