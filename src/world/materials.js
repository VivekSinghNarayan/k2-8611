import * as THREE from 'three';

export function createTerrainUniforms() {
  return {
    uTime: { value: 0.0 },
    uDawn: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(0.84, -0.26, -0.47).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.46, 0.36, -0.81).normalize() },
    uFogColor: { value: new THREE.Color(0x050a18) },
    uFogDensity: { value: 0.00018 },
  };
}

// High-fidelity triplanar PBR terrain material spanning the entire 7.8 km K2 massif:
// - Seamless world-space triplanar mapping (zero cliff UV stretching!)
// - Dual-scale macro+micro detail (zero repetition up close or across 5 km!)
// - Zone-aware aRockBias (dark wet striated granite across the Black Pyramid!)
// - Bottleneck cerulean glacial blue ice + subsurface translucency
// - Extended night -> astronomical twilight -> pre-dawn -> rose-gold alpenglow -> amber sunrise!
// - Smooth circular pinpoint diamond-dust snow sparkles (zero square artifacts!)
export function createK2TerrainMaterial(textures, sharedUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.82,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uDawn = sharedUniforms.uDawn;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uMoonDir = sharedUniforms.uMoonDir;

    shader.uniforms.tGraniteCol = { value: textures.granite.albedo };
    shader.uniforms.tGraniteNrm = { value: textures.granite.normal };
    shader.uniforms.tGraniteRgh = { value: textures.granite.roughness };

    shader.uniforms.tSnowCol = { value: textures.snow.albedo };
    shader.uniforms.tSnowNrm = { value: textures.snow.normal };
    shader.uniforms.tSnowRgh = { value: textures.snow.roughness };

    shader.uniforms.tIceCol = { value: textures.ice.albedo };
    shader.uniforms.tIceNrm = { value: textures.ice.normal };
    shader.uniforms.tIceRgh = { value: textures.ice.roughness };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute float aIce;
        attribute float aAO;
        attribute float aRockBias;
        varying vec3 vK2WorldPos;
        varying vec3 vK2WorldNormal;
        varying float vK2Ice;
        varying float vK2AO;
        varying float vK2RockBias;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vec4 k2Wp = modelMatrix * vec4(transformed, 1.0);
        vK2WorldPos = k2Wp.xyz;
        vK2WorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vK2Ice = aIce;
        vK2AO = aAO;
        vK2RockBias = aRockBias;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform float uDawn;
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;

        uniform sampler2D tGraniteCol;
        uniform sampler2D tGraniteNrm;
        uniform sampler2D tGraniteRgh;
        uniform sampler2D tSnowCol;
        uniform sampler2D tSnowNrm;
        uniform sampler2D tSnowRgh;
        uniform sampler2D tIceCol;
        uniform sampler2D tIceNrm;
        uniform sampler2D tIceRgh;

        varying vec3 vK2WorldPos;
        varying vec3 vK2WorldNormal;
        varying float vK2Ice;
        varying float vK2AO;
        varying float vK2RockBias;

        float k2Hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        vec3 k2Hash33(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.xxy + p.yxx) * p.zyx);
        }

        float k2Noise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(k2Hash(i + vec3(0,0,0)), k2Hash(i + vec3(1,0,0)), f.x),
                mix(k2Hash(i + vec3(0,1,0)), k2Hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(k2Hash(i + vec3(0,0,1)), k2Hash(i + vec3(1,0,1)), f.x),
                mix(k2Hash(i + vec3(0,1,1)), k2Hash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }

        vec3 triplanarTex(sampler2D tex, vec3 p, vec3 blendW, float scale) {
          vec3 x = texture2D(tex, p.zy * scale).rgb;
          vec3 y = texture2D(tex, p.xz * scale).rgb;
          vec3 z = texture2D(tex, p.xy * scale).rgb;
          return x * blendW.x + y * blendW.y + z * blendW.z;
        }

        vec3 triplanarWorldNormal(sampler2D nrmTex, vec3 p, vec3 wn, vec3 blendW, float scale, float strength) {
          vec3 tnX = texture2D(nrmTex, p.zy * scale).xyz * 2.0 - 1.0;
          vec3 tnY = texture2D(nrmTex, p.xz * scale).xyz * 2.0 - 1.0;
          vec3 tnZ = texture2D(nrmTex, p.xy * scale).xyz * 2.0 - 1.0;
          tnX.xy *= strength; tnY.xy *= strength; tnZ.xy *= strength;
          vec3 nX = vec3(tnX.z * sign(wn.x), tnX.y, tnX.x);
          vec3 nY = vec3(tnY.x, tnY.z * sign(wn.y), tnY.y);
          vec3 nZ = vec3(tnZ.x, tnZ.y, tnZ.z * sign(wn.z));
          return normalize(nX * blendW.x + nY * blendW.y + nZ * blendW.z + wn * 0.55);
        }

        float snowSparkle(vec3 wp, float scale, vec3 halfV, vec3 nrm) {
          vec3 sp = wp * scale;
          vec3 cell = floor(sp);
          vec3 f = fract(sp) - 0.5;
          vec3 rnd = k2Hash33(cell);
          float d = length(f - (rnd - 0.5) * 0.58);
          float dotMask = smoothstep(0.11, 0.015, d);
          vec3 microN = normalize(nrm + (rnd - 0.5) * 0.78);
          float spec = pow(max(dot(microN, halfV), 0.0), 34.0);
          return dotMask * spec * step(0.68, rnd.z);
        }
        `
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #include <map_fragment>
        vec3 wn = normalize(vK2WorldNormal);
        vec3 k2Blend = pow(abs(wn), vec3(4.5));
        k2Blend /= max(k2Blend.x + k2Blend.y + k2Blend.z, 0.0001);

        float macroN = k2Noise(vK2WorldPos * 0.0075);
        float medN   = k2Noise(vK2WorldPos * 0.032 + vec3(3.1, -1.7, 2.4));
        float fineN  = k2Noise(vK2WorldPos * 0.14 - vec3(1.5, 4.2, 0.9));

        vec3 gColA = triplanarTex(tGraniteCol, vK2WorldPos, k2Blend, 0.042);
        vec3 gColB = triplanarTex(tGraniteCol, vK2WorldPos + vec3(11.3, 4.7, 2.1), k2Blend, 0.009);
        vec3 graniteCol = mix(gColA, gColB, 0.45);
        float strata = sin(vK2WorldPos.y * 0.095 + macroN * 4.8) * 0.5 + 0.5;
        graniteCol *= mix(0.76, 1.18, strata * 0.62 + medN * 0.38);

        // Darken granite slightly on the infamous Black Pyramid buttress (7,120 -> 7,450 m)!
        graniteCol *= mix(1.0, 0.66, vK2RockBias);

        vec3 sColA = triplanarTex(tSnowCol, vK2WorldPos, k2Blend, 0.036);
        vec3 sColB = triplanarTex(tSnowCol, vK2WorldPos + vec3(-7.2, 2.4, 9.5), k2Blend, 0.0075);
        vec3 snowCol = mix(sColA, sColB, 0.44);
        snowCol *= mix(vec3(0.70, 0.80, 0.98), vec3(0.96, 0.92, 0.94), smoothstep(0.28, 0.96, uDawn));

        vec3 iCol = mix(
          triplanarTex(tIceCol, vK2WorldPos, k2Blend, 0.045),
          triplanarTex(tIceCol, vK2WorldPos + vec3(5.0, 1.0, 3.0), k2Blend, 0.011),
          0.42
        );

        // Zone-aware snow slope mask: Black Pyramid strips snow to reveal dramatic dark granite spires!
        float altSnowBoost = smoothstep(220.0, 1280.0, vK2WorldPos.y) * 0.08;
        float snowThreshold = 0.56 + vK2RockBias * 0.30 - altSnowBoost;
        float snowSlope = smoothstep(snowThreshold - 0.08, snowThreshold + 0.10, wn.y + (macroN - 0.5) * 0.18 + (medN - 0.5) * 0.08);

        // Frosty rime dusting clinging inside granite shelves & Black Pyramid cracks
        float rimeMask = smoothstep(0.36, 0.62, wn.y + fineN * 0.18) * (1.0 - snowSlope) * mix(0.45, 0.28, vK2RockBias);
        float iceBlend = clamp(vK2Ice * smoothstep(0.24, 0.54, wn.y + (medN - 0.5) * 0.16), 0.0, 1.0);

        vec3 terrainAlbedo = mix(graniteCol, snowCol * 0.92, rimeMask);
        terrainAlbedo = mix(terrainAlbedo, snowCol, snowSlope);
        terrainAlbedo = mix(terrainAlbedo, iCol, iceBlend * 0.86);

        // Subtle wind-drifted snow sheen moving smoothly across ridges
        float windStreak = k2Noise(vec3(vK2WorldPos.x * 0.09 - uTime * 1.1, vK2WorldPos.y * 0.18, vK2WorldPos.z * 0.18 + uTime * 0.25));
        terrainAlbedo += vec3(0.045, 0.055, 0.075) * smoothstep(0.66, 0.96, windStreak) * snowSlope;

        float aoMod = mix(0.52, 1.04, vK2AO);
        diffuseColor.rgb = terrainAlbedo * aoMod;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        float gRgh = triplanarTex(tGraniteRgh, vK2WorldPos, k2Blend, 0.042).r;
        float sRgh = triplanarTex(tSnowRgh, vK2WorldPos, k2Blend, 0.036).r;
        float iRgh = triplanarTex(tIceRgh, vK2WorldPos, k2Blend, 0.045).r;
        float k2Rgh = mix(gRgh, sRgh, snowSlope);
        k2Rgh = mix(k2Rgh, iRgh, iceBlend * 0.9);
        // Wet frozen sheen on Black Pyramid vertical granite + crisp glacial ice specular sheen!
        k2Rgh = mix(k2Rgh, k2Rgh * 0.52, vK2RockBias * smoothstep(0.35, 0.8, 1.0 - wn.y) * smoothstep(0.35, 0.72, medN));
        roughnessFactor = clamp(k2Rgh, 0.14, 0.95);
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        vec3 nGranite = triplanarWorldNormal(tGraniteNrm, vK2WorldPos, wn, k2Blend, 0.052, 1.12);
        vec3 nSnow    = triplanarWorldNormal(tSnowNrm,    vK2WorldPos, wn, k2Blend, 0.040, 0.36);
        vec3 nIce     = triplanarWorldNormal(tIceNrm,     vK2WorldPos, wn, k2Blend, 0.056, 0.58);
        vec3 nMacro   = triplanarWorldNormal(tGraniteNrm, vK2WorldPos + vec3(4.1, 8.2, 1.5), wn, k2Blend, 0.008, 0.45);

        vec3 k2WorldN = mix(mix(nGranite, nMacro, 0.28), nSnow, snowSlope);
        k2WorldN = normalize(mix(k2WorldN, nIce, iceBlend * 0.84));
        normal = normalize((viewMatrix * vec4(k2WorldN, 0.0)).xyz);
        `
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        vec3 k2ViewDirW = normalize(cameraPosition - vK2WorldPos);
        vec3 k2Sun = normalize(uSunDir);
        vec3 k2Moon = normalize(uMoonDir);
        float k2Fresnel = pow(1.0 - max(dot(k2WorldN, k2ViewDirW), 0.0), 3.6);

        // 1. Backlit cerulean glacial ice translucency inside the Bottleneck & serac headwall!
        float iceBack = pow(clamp(dot(-k2ViewDirW, mix(k2Moon, k2Sun, uDawn)), 0.0, 1.0), 2.4);
        vec3 iceGlowCol = mix(vec3(0.03, 0.16, 0.34), vec3(0.10, 0.48, 0.66), smoothstep(0.45, 0.96, uDawn));
        totalEmissiveRadiance += iceGlowCol * iceBlend * (0.12 + 0.26 * iceBack + 0.20 * k2Fresnel) * vK2AO;
        // Soft blue subsurface scattering inside snow troughs & windswept crests
        float sssSnow = (1.0 - vK2AO) * snowSlope * 0.65;
        totalEmissiveRadiance += vec3(0.035, 0.085, 0.18) * sssSnow * (1.0 - smoothstep(0.75, 1.0, uDawn) * 0.5);

        // 2. Extended Himalayan alpenglow: summit tip catches rose light early while lower camps stay night blue!
        float altGlowBand = smoothstep(580.0, 1340.0, vK2WorldPos.y);
        float sunFace = smoothstep(-0.18, 0.65, dot(k2WorldN, k2Sun));
        float peakDawnWindow = smoothstep(0.32, 0.78, uDawn) * (1.0 - smoothstep(0.92, 1.0, uDawn) * 0.48);
        vec3 alpenglowCol = mix(vec3(0.76, 0.24, 0.28), vec3(0.98, 0.52, 0.24), smoothstep(0.72, 0.98, uDawn));
        totalEmissiveRadiance += alpenglowCol * altGlowBand * sunFace * peakDawnWindow * (0.14 + 0.12 * snowSlope) * vK2AO;

        // 3. Silver-cyan moonlight rim during starry night & astronomical twilight
        float moonRim = k2Fresnel * smoothstep(-0.1, 0.72, dot(k2WorldN, k2Moon)) * (1.0 - smoothstep(0.45, 0.85, uDawn));
        totalEmissiveRadiance += vec3(0.10, 0.18, 0.34) * moonRim * (0.42 + 0.50 * snowSlope);

        // 4. Warm sunrise grazing scatter across the final 55s Summit Ridge
        float sunRim = k2Fresnel * smoothstep(-0.05, 0.75, dot(k2WorldN, k2Sun)) * smoothstep(0.68, 0.98, uDawn);
        totalEmissiveRadiance += vec3(0.48, 0.26, 0.12) * sunRim * (0.24 + 0.42 * snowSlope);

        // 5. Crisp circular pinpoint diamond-dust snow glints (fade smoothly with distance)
        vec3 activeLight = normalize(mix(k2Moon, k2Sun, smoothstep(0.58, 0.86, uDawn)));
        vec3 halfV = normalize(activeLight + k2ViewDirW);
        float glintDistFade = 1.0 - smoothstep(45.0, 115.0, length(cameraPosition - vK2WorldPos));
        if (glintDistFade > 0.01 && max(snowSlope, iceBlend) > 0.2) {
          float sp1 = snowSparkle(vK2WorldPos, 3.6, halfV, k2WorldN);
          float sp2 = snowSparkle(vK2WorldPos + vec3(7.3, 2.1, 4.9), 7.2, halfV, k2WorldN);
          vec3 glintCol = mix(vec3(0.66, 0.84, 1.0) * 0.58, vec3(1.18, 0.92, 0.66) * 0.86, smoothstep(0.62, 0.98, uDawn));
          totalEmissiveRadiance += glintCol * (sp1 * 0.52 + sp2 * 0.82) * max(snowSlope, iceBlend * 0.8) * glintDistFade;
        }
        `
      );
  };

  return mat;
}

// Distant towering 8,000m Karakoram range shader (3 km -> 16.5 km)
export function createOuterKarakoramMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDawn;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;

      void main() {
        vec3 n = normalize(vNormalW);
        vec3 sun = normalize(uSunDir);
        vec3 moon = normalize(uMoonDir);
        vec3 activeL = normalize(mix(moon, sun, smoothstep(0.55, 0.86, uDawn)));

        float ndl = max(dot(n, activeL), 0.0);
        float snowLine = smoothstep(0.42, 0.70, n.y + smoothstep(-200.0, 1100.0, vWorldPos.y) * 0.22);

        vec3 nightRock = vec3(0.018, 0.032, 0.072);
        vec3 nightSnow = vec3(0.085, 0.14, 0.26);

        vec3 blueRock  = vec3(0.038, 0.058, 0.125);
        vec3 blueSnow  = vec3(0.24, 0.30, 0.48);

        vec3 dawnRock  = vec3(0.092, 0.076, 0.14);
        vec3 dawnSnow  = vec3(0.86, 0.48, 0.34);

        float t1 = smoothstep(0.18, 0.62, uDawn);
        float t2 = smoothstep(0.62, 1.0, uDawn);

        vec3 rock = mix(mix(nightRock, blueRock, t1), dawnRock, t2);
        vec3 snow = mix(mix(nightSnow, blueSnow, t1), dawnSnow, t2);

        vec3 base = mix(rock, snow, snowLine);
        vec3 shadowAmb = mix(mix(vec3(0.032, 0.056, 0.12), vec3(0.09, 0.12, 0.24), t1), vec3(0.22, 0.16, 0.28), t2);
        vec3 lightTint = mix(mix(vec3(0.32, 0.48, 0.82), vec3(0.64, 0.56, 0.84), t1), vec3(1.18, 0.70, 0.40), t2);

        vec3 col = base * (shadowAmb + lightTint * ndl * 0.88);

        float peakHeight = smoothstep(350.0, 1380.0, vWorldPos.y);
        float alpen = peakHeight * max(dot(n, sun), 0.0) * smoothstep(0.42, 0.94, uDawn);
        col += vec3(0.78, 0.28, 0.22) * alpen * 0.42;

        float dist = length(vWorldPos.xz);
        float haze = clamp(smoothstep(4200.0, 14800.0, dist) * 0.74 + smoothstep(-100.0, -760.0, vWorldPos.y) * 0.55, 0.0, 0.88);
        vec3 hazeCol = mix(
          mix(vec3(0.032, 0.062, 0.14), vec3(0.18, 0.18, 0.34), t1),
          vec3(0.72, 0.40, 0.32),
          t2
        );
        col = mix(col, hazeCol, haze);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// Stratified fractured glacial blue ice shader for the Bottleneck overhanging serac cliff!
export function createSeracIceMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDawn;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      void main() {
        // Compute crystalline glacial fracture normal perturbation via procedural micro-relief
        vec3 baseN = normalize(vNormalW);
        float c1 = noise3(vWorldPos * vec3(0.42, 0.14, 0.42));
        float c2 = noise3(vWorldPos * vec3(0.95, 0.36, 0.95) + 4.7);
        float c3 = noise3(vWorldPos * vec3(2.1, 0.9, 2.1) + 11.3);
        float relief = c1 * 0.52 + c2 * 0.32 + c3 * 0.16;
        float eps = 0.25;
        vec3 grad = vec3(
          noise3((vWorldPos + vec3(eps, 0.0, 0.0)) * vec3(0.48, 0.18, 0.48)) - c1,
          noise3((vWorldPos + vec3(0.0, eps, 0.0)) * vec3(0.48, 0.18, 0.48)) - c1,
          noise3((vWorldPos + vec3(0.0, 0.0, eps)) * vec3(0.48, 0.18, 0.48)) - c1
        ) * 2.8;
        vec3 n = normalize(baseN + grad);

        vec3 v = normalize(cameraPosition - vWorldPos);
        float dist = length(cameraPosition - vWorldPos);
        vec3 lightDir = normalize(mix(normalize(uMoonDir), normalize(uSunDir), smoothstep(0.55, 0.85, uDawn)));

        // Sharp vertical cleavage columns + annual glacial compression strata + deep crevasse cracks
        float strata = sin(vWorldPos.y * 0.58 + c1 * 5.2 + c2 * 2.4) * 0.5 + 0.5;
        float flute  = smoothstep(0.18, 0.82, c1 * 0.55 + c2 * 0.45);
        float crack  = smoothstep(0.42, 0.50, abs(c2 - 0.5) * 2.0 + c3 * 0.25);
        float topSnow = smoothstep(0.52, 0.76, n.y + flute * 0.20);

        vec3 abyssNight = vec3(0.012, 0.048, 0.11);
        vec3 iceNight   = vec3(0.085, 0.25, 0.46);
        vec3 abyssDawn  = vec3(0.025, 0.15, 0.30);
        vec3 iceDawn    = vec3(0.24, 0.60, 0.84);

        vec3 deepCore = mix(abyssNight, abyssDawn, smoothstep(0.35, 0.92, uDawn));
        vec3 cyanIce  = mix(iceNight, iceDawn, smoothstep(0.35, 0.92, uDawn));
        vec3 frostCap = mix(vec3(0.34, 0.48, 0.72), vec3(0.95, 0.78, 0.64), smoothstep(0.55, 0.96, uDawn));

        vec3 col = mix(deepCore, cyanIce, strata * 0.46 + flute * 0.54);
        col *= mix(0.42, 1.12, crack * (0.55 + 0.45 * relief));

        float ndl = max(dot(n, lightDir), 0.0);
        float fresnel = pow(1.0 - max(dot(n, v), 0.0), 3.0);

        vec3 amb = mix(vec3(0.15, 0.24, 0.42), vec3(0.28, 0.26, 0.42), smoothstep(0.35, 0.94, uDawn));
        vec3 lightCol = mix(vec3(0.56, 0.78, 1.0), vec3(1.18, 0.82, 0.56), smoothstep(0.55, 0.96, uDawn));

        col = col * (amb + lightCol * ndl * 1.05);
        float sss = pow(clamp(dot(-v, lightDir) * 0.6 + 0.4, 0.0, 1.0), 2.2) * (1.0 - topSnow);
        col += mix(vec3(0.04, 0.18, 0.34), vec3(0.18, 0.54, 0.74), smoothstep(0.4, 0.92, uDawn)) * sss * 0.56;
        col += lightCol * fresnel * 0.28;
        vec3 h = normalize(lightDir + v);
        col += lightCol * pow(max(dot(n, h), 0.0), 46.0) * 0.45;
        col = mix(col, frostCap * (amb + lightCol * ndl * 0.84), topSnow);

        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.94));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createRockOutcropMaterial(textures) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x3b465a,
    map: textures.granite.albedo,
    normalMap: textures.granite.normal,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: textures.granite.roughness,
    roughness: 0.78,
    metalness: 0.05,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRkNormW;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvRkNormW = normalize(mat3(modelMatrix) * objectNormal);'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRkNormW;')
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #include <map_fragment>
        float snowCap = smoothstep(0.56, 0.82, vRkNormW.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.81, 0.90), snowCap * 0.78);
        `
      );
  };
  return mat;
}

export function createPrayerFlagMaterial(hexColor, phase, sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uDawn: sharedUniforms.uDawn,
      uColor: { value: new THREE.Color(hexColor) },
      uPhase: { value: phase },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float free = 1.0 - uv.y;
        float wave = sin(uTime * 11.5 + uv.x * 5.0 + uPhase) * 0.14 * free;
        float flutter = sin(uTime * 21.0 + uv.y * 8.0 + uPhase * 2.1) * 0.045 * free;
        p.z += wave + flutter;
        p.x += free * 0.14;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uDawn;
      varying vec2 vUv;
      void main() {
        vec3 lightTint = mix(vec3(0.28, 0.38, 0.62), vec3(1.06, 0.84, 0.66), smoothstep(0.45, 0.96, uDawn));
        float weave = 0.90 + 0.10 * sin(vUv.y * 90.0);
        float printBand = smoothstep(0.18, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 0.82, vUv.x)) *
                          smoothstep(0.25, 0.30, vUv.y) * (1.0 - smoothstep(0.72, 0.78, vUv.y));
        vec3 col = uColor * lightTint * weave * (1.0 - printBand * 0.18);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// Wind-tattered vintage expedition tent fabric whipping violently in high-altitude gusts
export function createTatteredTentMaterial(hexColor, phase, sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uDawn: sharedUniforms.uDawn,
      uColor: { value: new THREE.Color(hexColor) },
      uPhase: { value: phase },
    },
    side: THREE.DoubleSide,
    transparent: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      varying float vTear;
      void main() {
        vUv = uv;
        vec3 p = position;
        // Free trailing edge whips violently; base anchored into snowdrift stays still
        float free = smoothstep(0.08, 1.0, uv.x);
        float gust = 0.65 + 0.35 * sin(uTime * 1.9 + uPhase * 0.7);
        float whip1 = sin(uTime * 17.5 + uv.x * 8.5 + uv.y * 4.2 + uPhase) * 0.28;
        float whip2 = sin(uTime * 29.0 + uv.x * 13.0 - uv.y * 9.0 + uPhase * 1.8) * 0.12;
        p.z += (whip1 + whip2) * free * gust;
        p.y += cos(uTime * 21.0 + uv.x * 7.0 + uPhase) * 0.08 * free * gust;
        vTear = free;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uDawn;
      varying vec2 vUv;
      varying float vTear;
      float h21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 41.7);
        return fract(p.x * p.y);
      }
      void main() {
        // Jagged frayed ripstop edges + bleached sun-rotted weathering
        float shred = sin(vUv.y * 28.0) * 0.14 + sin(vUv.y * 67.0 + 1.4) * 0.07;
        float alpha = smoothstep(0.02, 0.16, 1.0 - vUv.x + shred * vTear);
        float slit = step(0.16, fract(vUv.y * 4.5 + 0.12)) + (1.0 - smoothstep(0.45, 0.78, vUv.x));
        alpha *= clamp(slit, 0.0, 1.0);
        if (alpha < 0.08) discard;

        vec3 frostTint = vec3(0.76, 0.84, 0.94);
        vec3 base = mix(uColor, frostTint, 0.26 * (1.0 - vUv.y) + 0.18 * vTear);
        vec3 lightTint = mix(vec3(0.32, 0.44, 0.70), vec3(1.06, 0.84, 0.64), smoothstep(0.42, 0.96, uDawn));
        float weave = 0.88 + 0.12 * sin(vUv.x * 80.0) * sin(vUv.y * 80.0);
        float dirt = 0.78 + 0.22 * h21(floor(vUv * 24.0));
        gl_FragColor = vec4(base * lightTint * weave * dirt, alpha);
      }
    `,
  });
}
