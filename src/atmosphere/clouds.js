import * as THREE from 'three';
import { CLOUD_LEVEL_Y, SUMMIT_Y } from '../constants.js';

export function createCloudSystems(scene) {
  const sharedUniforms = {
    uTime: { value: 0.0 },
    uDawn: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(0.84, -0.26, -0.47).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.46, 0.36, -0.81).normalize() },
  };

  const cloudGroup = new THREE.Group();
  const layers = [];
  const layerCount = 4;

  for (let i = 0; i < layerCount; i++) {
    const t = i / (layerCount - 1);
    const geo = new THREE.PlaneGeometry(38000, 38000, 32, 32);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const px = pos.getX(k);
      const pz = pos.getZ(k);
      const d = Math.hypot(px, pz);
      pos.setY(k, -Math.pow(d / 16000, 2.0) * 650);
    }
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...sharedUniforms,
        uLayer: { value: t },
        uSeed: { value: i * 17.31 + 2.1 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uDawn;
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;
        uniform float uLayer;
        uniform float uSeed;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p = m * p * 2.03;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float dist = length(vWorldPos.xz);
          float outerFade = 1.0 - smoothstep(10500.0, 18200.0, dist);
          float innerClear = smoothstep(820.0, 2100.0, dist);

          vec2 drift = vec2(uTime * (0.006 + uLayer * 0.003), uTime * 0.002);
          vec2 p = vWorldPos.xz * (0.00032 + (1.0 - uLayer) * 0.00006) + drift + vec2(uSeed);
          float d1 = fbm(p);
          float d2 = fbm(p * 2.15 + vec2(d1 * 0.65, -uTime * 0.004));
          float density = smoothstep(0.32 + uLayer * 0.08, 0.78, d1 * 0.68 + d2 * 0.36);

          vec2 sunStep = normalize(uSunDir.xz + vec2(0.0001)) * 0.34;
          float dSun = fbm(p + sunStep);
          float lit = clamp(0.55 + (d1 - dSun) * 2.9 + uLayer * 0.25, 0.0, 1.0);

          vec3 viewDir = normalize(vWorldPos - cameraPosition);
          float sunForward = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 4.5);

          vec3 nightShadow = vec3(0.012, 0.024, 0.062);
          vec3 nightTop    = vec3(0.055, 0.095, 0.195);

          vec3 duskShadow  = vec3(0.11, 0.08, 0.18);
          vec3 duskTop     = vec3(0.58, 0.28, 0.32);

          vec3 dawnShadow  = vec3(0.20, 0.15, 0.28);
          vec3 dawnTop     = vec3(0.94, 0.56, 0.34);

          float t1 = smoothstep(0.22, 0.72, uDawn);
          float t2 = smoothstep(0.62, 1.0, uDawn);

          vec3 cShadow = mix(mix(nightShadow, duskShadow, t1), dawnShadow, t2);
          vec3 cTop    = mix(mix(nightTop, duskTop, t1), dawnTop, t2);

          vec3 col = mix(cShadow, cTop, lit);
          col += vec3(0.86, 0.44, 0.22) * sunForward * lit * smoothstep(0.58, 0.98, uDawn) * 0.64;

          float moonForward = pow(max(dot(viewDir, normalize(uMoonDir)), 0.0), 3.0);
          col += vec3(0.09, 0.16, 0.28) * moonForward * (1.0 - smoothstep(0.35, 0.80, uDawn)) * 0.5;

          vec3 hazeCol = mix(
            mix(vec3(0.024, 0.048, 0.118), vec3(0.20, 0.16, 0.30), t1),
            vec3(0.72, 0.40, 0.32),
            t2
          );
          col = mix(col, hazeCol, smoothstep(6500.0, 16500.0, dist) * 0.70);

          float alpha = density * outerFade * innerClear * mix(0.76, 0.52, uLayer);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = CLOUD_LEVEL_Y + i * 68;
    mesh.renderOrder = -2 + i * 0.1;
    cloudGroup.add(mesh);
    layers.push({ geo, mat });
  }

  scene.add(cloudGroup);

  const plumeCount = 28;
  const plumePos = new Float32Array(plumeCount * 3);
  const plumeSize = new Float32Array(plumeCount);
  const plumePhase = new Float32Array(plumeCount);
  for (let i = 0; i < plumeCount; i++) {
    plumeSize[i] = 48 + Math.random() * 82;
    plumePhase[i] = i / plumeCount;
  }
  const plumeGeo = new THREE.BufferGeometry();
  plumeGeo.setAttribute('position', new THREE.BufferAttribute(plumePos, 3));
  plumeGeo.setAttribute('aSize', new THREE.BufferAttribute(plumeSize, 1));
  plumeGeo.setAttribute('aPhase', new THREE.BufferAttribute(plumePhase, 1));

  const plumeMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aSize;
      attribute float aPhase;
      varying float vLife;
      void main() {
        float life = fract(aPhase + uTime * 0.048);
        vLife = life;
        vec3 p = vec3(
          14.0 + life * 480.0,
          ${(SUMMIT_Y - 6.0).toFixed(1)} + sin(life * 5.0 + uTime * 0.7) * 14.0 + life * 32.0,
          -life * 140.0 + cos(life * 4.2 + uTime * 0.5) * 18.0
        );
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * (0.6 + life * 1.9) * (920.0 / max(-mv.z, 2.0));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDawn;
      varying float vLife;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        if (r > 0.5) discard;
        float soft = pow(max(0.0, 1.0 - r * 2.0), 2.1);
        float fade = smoothstep(0.0, 0.16, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
        vec3 nightCol = vec3(0.28, 0.42, 0.72);
        vec3 dawnCol = vec3(1.12, 0.72, 0.50);
        vec3 col = mix(nightCol, dawnCol, smoothstep(0.48, 0.94, uDawn));
        gl_FragColor = vec4(col, soft * fade * 0.22);
      }
    `,
  });

  const plume = new THREE.Points(plumeGeo, plumeMat);
  plume.frustumCulled = false;
  scene.add(plume);

  // === Distant Peak Spindrift Plumes streaming off towering Karakoram summits into dawn light ===
  const distantOrigins = [
    { ang: 0.45, dist: 6800, y: 1580, len: 1800 }, // Broad Peak (East-SE!)
    { ang: -0.22, dist: 8200, y: 1840, len: 2100 }, // Gasherbrum I
    { ang: -1.78, dist: 8600, y: 1710, len: 1950 }, // Aghil range
    { ang: 2.75, dist: 8100, y: 1650, len: 1850 }, // Muztagh Tower
  ];
  const dpPerPeak = 16;
  const dpTotal = distantOrigins.length * dpPerPeak;
  const dpPos = new Float32Array(dpTotal * 3);
  const dpOrigin = new Float32Array(dpTotal * 3);
  const dpMeta = new Float32Array(dpTotal * 3); // [size, phase, len]
  let idx = 0;
  for (const pk of distantOrigins) {
    const ox = Math.cos(pk.ang) * pk.dist;
    const oz = Math.sin(pk.ang) * pk.dist;
    for (let k = 0; k < dpPerPeak; k++) {
      dpOrigin[idx * 3] = ox;
      dpOrigin[idx * 3 + 1] = pk.y;
      dpOrigin[idx * 3 + 2] = oz;
      dpMeta[idx * 3] = 220 + Math.random() * 260;
      dpMeta[idx * 3 + 1] = k / dpPerPeak;
      dpMeta[idx * 3 + 2] = pk.len;
      idx++;
    }
  }
  const dpGeo = new THREE.BufferGeometry();
  dpGeo.setAttribute('position', new THREE.BufferAttribute(dpPos, 3));
  dpGeo.setAttribute('aOrigin', new THREE.BufferAttribute(dpOrigin, 3));
  dpGeo.setAttribute('aMeta', new THREE.BufferAttribute(dpMeta, 3));
  const dpMat = new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec3 aOrigin;
      attribute vec3 aMeta;
      varying float vLife;
      void main() {
        float life = fract(aMeta.y + uTime * 0.028);
        vLife = life;
        vec3 p = aOrigin + vec3(
          life * aMeta.z,
          sin(life * 4.5 + uTime * 0.45) * 42.0 + life * 110.0,
          -life * aMeta.z * 0.28 + cos(life * 3.8 + uTime * 0.36) * 58.0
        );
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aMeta.x * (0.6 + life * 1.8) * (880.0 / max(-mv.z, 8.0));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDawn;
      varying float vLife;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float soft = pow(max(0.0, 1.0 - r * 2.0), 2.1);
        float fade = smoothstep(0.0, 0.16, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
        vec3 nightCol = vec3(0.24, 0.38, 0.68);
        vec3 blueCol  = vec3(0.46, 0.54, 0.78);
        vec3 dawnCol  = vec3(1.16, 0.74, 0.48);
        vec3 col = mix(mix(nightCol, blueCol, smoothstep(0.18, 0.58, uDawn)), dawnCol, smoothstep(0.58, 0.96, uDawn));
        gl_FragColor = vec4(col, soft * fade * 0.16);
      }
    `,
  });
  const distantPlumes = new THREE.Points(dpGeo, dpMat);
  distantPlumes.frustumCulled = false;
  scene.add(distantPlumes);

  return {
    update(time, dawn, sunDir, moonDir) {
      sharedUniforms.uTime.value = time;
      sharedUniforms.uDawn.value = dawn;
      sharedUniforms.uSunDir.value.copy(sunDir).normalize();
      sharedUniforms.uMoonDir.value.copy(moonDir).normalize();
    },
    dispose() {
      layers.forEach((l) => {
        l.geo.dispose();
        l.mat.dispose();
      });
      plumeGeo.dispose();
      plumeMat.dispose();
      dpGeo.dispose();
      dpMat.dispose();
    },
  };
}
