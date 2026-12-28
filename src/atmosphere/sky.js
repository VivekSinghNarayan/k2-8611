import * as THREE from 'three';

// Extended 30-minute atmospheric scattering sky dome (24 km radius):
// dawn 0.00 -> 0.26: Deep starry polar night (Camp II snowfields, vivid Milky Way)
// dawn 0.26 -> 0.49: Faint blue astronomical twilight (Black Pyramid -> Camp III)
// dawn 0.49 -> 0.75: Indigo/violet pre-dawn (Camp III -> Camp IV The Shoulder)
// dawn 0.75 -> 0.90: Rose-violet horizon breaking (Bottleneck -> 55s Summit Ridge entry)
// dawn 0.90 -> 1.00: Radiant amber-gold Himalayan sunrise (8,611 m Summit!)
export function createSkySystem(scene, renderer) {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0.84, -0.26, -0.47).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.46, 0.36, -0.81).normalize() },
    uDawn: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const skyGeo = new THREE.SphereGeometry(24000, 64, 40);
  const skyMat = new THREE.ShaderMaterial({
    name: 'K2ExtendedSky',
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform float uDawn;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }

      float noise2(vec2 p) {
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
          v += a * noise2(p);
          p = m * p * 2.07;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, -0.25, 1.0);
        float horiz = pow(1.0 - max(elev, 0.0), 3.2);
        float midBand = pow(1.0 - max(elev, 0.0), 1.45);

        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunAzMatch = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);

        vec3 s0Zen = vec3(0.004, 0.009, 0.028);
        vec3 s0Mid = vec3(0.010, 0.022, 0.062);
        vec3 s0Hor = vec3(0.028, 0.052, 0.118);

        vec3 s1Zen = vec3(0.010, 0.024, 0.072);
        vec3 s1Mid = vec3(0.028, 0.056, 0.145);
        vec3 s1Hor = vec3(0.095, 0.148, 0.285);

        vec3 s2Zen = vec3(0.022, 0.044, 0.135);
        vec3 s2Mid = vec3(0.095, 0.105, 0.255);
        vec3 s2Hor = vec3(0.46, 0.24, 0.34);

        vec3 s3Zen = vec3(0.024, 0.082, 0.265);
        vec3 s3Mid = vec3(0.145, 0.215, 0.425);
        vec3 s3Hor = vec3(0.80, 0.38, 0.22);

        float w1 = smoothstep(0.08, 0.44, uDawn);
        float w2 = smoothstep(0.40, 0.74, uDawn);
        float w3 = smoothstep(0.70, 1.00, uDawn);

        vec3 zenithCol = mix(mix(mix(s0Zen, s1Zen, w1), s2Zen, w2), s3Zen, w3);
        vec3 midCol    = mix(mix(mix(s0Mid, s1Mid, w1), s2Mid, w2), s3Mid, w3);
        vec3 horizCol  = mix(mix(mix(s0Hor, s1Hor, w1), s2Hor, w2), s3Hor, w3);

        vec3 sky = mix(zenithCol, midCol, midBand);
        sky = mix(sky, horizCol, horiz);

        float eastBelt = pow(sunAzMatch, 2.5) * pow(1.0 - max(elev, 0.0), 2.7);
        vec3 blueHint = vec3(0.08, 0.14, 0.30) * smoothstep(0.14, 0.45, uDawn);
        vec3 roseBelt = vec3(0.68, 0.26, 0.24) * smoothstep(0.46, 0.80, uDawn);
        vec3 goldBelt = vec3(0.84, 0.48, 0.20) * smoothstep(0.72, 1.0, uDawn);
        sky += (blueHint + roseBelt + goldBelt) * eastBelt * (0.35 + 0.65 * smoothstep(-0.26, 0.14, uSunDir.y));

        float antiSun = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), -normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
        float venusBand = exp(-pow((elev - 0.08) / 0.11, 2.0)) * antiSun * smoothstep(0.48, 0.90, uDawn);
        sky += vec3(0.30, 0.14, 0.28) * venusBand * 0.56;

        float g = 0.80;
        float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * sunCos, 1.5);
        float sunAboveMask = smoothstep(-0.14, 0.04, uSunDir.y);
        float horizonFade = smoothstep(-0.08, 0.06, dir.y);
        vec3 sunColor = mix(vec3(1.15, 0.42, 0.18), vec3(1.45, 0.98, 0.54), smoothstep(-0.02, 0.18, uSunDir.y));
        sky += sunColor * hg * 0.032 * sunAboveMask * (0.35 + 0.65 * horizonFade) * smoothstep(0.62, 0.96, uDawn);

        float sunCorona = pow(sunCos, 190.0) * 0.44 + pow(sunCos, 28.0) * 0.075;
        float sunDisc = smoothstep(0.99920, 0.99970, dot(dir, normalize(uSunDir)));
        sky += sunColor * (sunCorona + sunDisc * 2.25) * sunAboveMask * smoothstep(-0.02, 0.02, dir.y);

        if (dir.y > 0.025) {
          vec2 cUV = dir.xz / (dir.y + 0.16);
          cUV *= 1.45;
          cUV.x += uTime * 0.002;
          cUV.y += uTime * 0.0006;
          float c1 = fbm(cUV * vec2(1.0, 2.6));
          float c2 = fbm(cUV * vec2(2.4, 0.9) + vec2(4.1, -2.3));
          float cirrus = smoothstep(0.55, 0.85, c1 * 0.68 + c2 * 0.32);
          cirrus *= smoothstep(0.025, 0.22, dir.y) * smoothstep(0.85, 0.28, dir.y);

          vec3 nightCirrus = vec3(0.04, 0.065, 0.14);
          vec3 dawnCirrus = mix(vec3(0.92, 0.42, 0.40), vec3(1.38, 0.88, 0.48), pow(sunCos, 2.2) * 0.8 + 0.2);
          vec3 cirrusCol = mix(nightCirrus, dawnCirrus, smoothstep(0.45, 0.94, uDawn));
          sky = mix(sky, cirrusCol, cirrus * mix(0.14, 0.44, smoothstep(0.4, 0.94, uDawn)));
        }

        float starVis = (1.0 - smoothstep(0.50, 0.90, uDawn)) * smoothstep(0.01, 0.20, dir.y);
        starVis *= (1.0 - 0.82 * eastBelt * smoothstep(0.32, 0.68, uDawn));
        if (starVis > 0.01) {
          vec3 mwAxis = normalize(vec3(0.62, 0.38, -0.68));
          float mwDist = abs(dot(dir, mwAxis));
          float mwBand = exp(-mwDist * mwDist * 16.0);
          float mwDetail = fbm(dir.xz * 4.5 + dir.y * 3.0);
          sky += vec3(0.062, 0.088, 0.175) * mwBand * (0.45 + 0.95 * mwDetail) * starVis;

          vec3 cell = dir * 185.0;
          vec3 ci = floor(cell);
          vec3 cf = fract(cell) - 0.5;
          float rnd = hash31(ci);
          if (rnd > 0.956) {
            float d = length(cf);
            float mag = pow((rnd - 0.956) / 0.044, 2.0);
            float twinkle = 0.72 + 0.28 * sin(uTime * (1.8 + rnd * 3.2) + rnd * 62.8);
            float starSpot = smoothstep(0.22, 0.02, d) * mag * twinkle;
            vec3 starTint = mix(vec3(0.76, 0.87, 1.0), vec3(1.0, 0.90, 0.76), fract(rnd * 37.1));
            sky += starTint * starSpot * 2.5 * starVis;
          }

          vec3 cell2 = dir * 320.0;
          vec3 ci2 = floor(cell2);
          vec3 cf2 = fract(cell2) - 0.5;
          float rnd2 = hash31(ci2 + 19.7);
          if (rnd2 > 0.968) {
            sky += vec3(0.78, 0.86, 1.0) * smoothstep(0.26, 0.04, length(cf2)) * 0.75 * starVis;
          }
        }

        float moonCos = dot(dir, normalize(uMoonDir));
        float moonVis = 1.0 - smoothstep(0.72, 1.0, uDawn) * 0.65;
        if (moonCos > 0.85) {
          float halo = pow(max(moonCos, 0.0), 48.0) * 0.24 + pow(max(moonCos, 0.0), 420.0) * 0.55;
          float disc = smoothstep(0.99935, 0.99962, moonCos);
          vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), normalize(uMoonDir)));
          float limb = smoothstep(-0.025, 0.028, dot(dir - normalize(uMoonDir), mRight) + 0.012);
          sky += vec3(0.68, 0.82, 1.0) * (halo + disc * (0.45 + 1.55 * limb)) * moonVis;
        }

        float below = smoothstep(0.02, -0.18, dir.y);
        vec3 abyssCol = mix(
          mix(vec3(0.014, 0.026, 0.062), vec3(0.08, 0.11, 0.22), w1),
          vec3(0.42, 0.26, 0.28),
          smoothstep(0.55, 0.98, uDawn)
        );
        sky = mix(sky, abyssCol, below);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMat));

  let currentRT = null;
  let lastBakedDawn = -1;

  function bakeEnvironment(dawnValue) {
    if (Math.abs(dawnValue - lastBakedDawn) < 0.06 && currentRT) return;
    lastBakedDawn = dawnValue;
    const prevTone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    const rt = pmrem.fromScene(envScene, 0.04);
    renderer.toneMapping = prevTone;
    if (currentRT) currentRT.dispose();
    currentRT = rt;
    scene.environment = rt.texture;
  }

  return {
    mesh: skyMesh,
    uniforms,
    update(time, dawn, sunDir, moonDir, playerPos) {
      uniforms.uTime.value = time;
      uniforms.uDawn.value = dawn;
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uMoonDir.value.copy(moonDir).normalize();
      skyMesh.position.copy(playerPos);
      bakeEnvironment(dawn);
    },
    dispose() {
      if (currentRT) currentRT.dispose();
      pmrem.dispose();
      skyGeo.dispose();
      skyMat.dispose();
    },
  };
}
