import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// High-craft HDR post-processing pipeline:
// - HalfFloat MSAA render target (silky ridge silhouettes & fixed ropes, zero aliasing!)
// - RenderPass
// - Subtle UnrealBloomPass (snow glare, sun corona, diamond dust, Camp IV tent warmth)
// - Custom Volumetric Godray / Alpine Color Grade / Soft Vignette / Anti-Banding Film Grain
// - OutputPass (applies ACESFilmicToneMapping + sRGB cleanly once!)
export function createPostProcessing(renderer, scene, camera) {
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const pixelRatio = renderer.getPixelRatio();

  const rt = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(size.x * pixelRatio)),
    Math.max(1, Math.floor(size.y * pixelRatio)),
    {
      type: THREE.HalfFloatType,
      samples: renderer.capabilities.isWebGL2 ? 4 : 0,
    }
  );

  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(size.x, size.y);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(size.x, size.y),
    0.16, // delicate bloom strength (never washes out the dawn sky!)
    0.42, // tight radius
    1.22 // high threshold — ONLY sun disc edge, tent warmth & crisp diamond glints bloom!
  );
  composer.addPass(bloomPass);

  // Fast screen-space radial volumetric sun-shaft godray pass + subtle cinematic grading
  const godrayShader = {
    uniforms: {
      tDiffuse: { value: null },
      uSunScreen: { value: new THREE.Vector2(0.7, 0.4) },
      uGodrayIntensity: { value: 0.0 },
      uDawn: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uSunScreen;
      uniform float uGodrayIntensity;
      uniform float uDawn;
      uniform float uTime;
      varying vec2 vUv;

      float grainHash(vec2 p) {
        return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 3.17) * 43758.5453);
      }

      void main() {
        vec4 baseTex = texture2D(tDiffuse, vUv);
        vec3 col = baseTex.rgb;

        // Volumetric sun shafts radiating softly around jagged K2 summit silhouettes!
        if (uGodrayIntensity > 0.005) {
          vec2 delta = (vUv - uSunScreen) * (1.0 / 26.0) * 0.85;
          vec2 sampleUv = vUv;
          float decay = 1.0;
          vec3 rays = vec3(0.0);
          for (int i = 0; i < 18; i++) {
            sampleUv -= delta;
            if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) break;
            vec3 s = min(texture2D(tDiffuse, sampleUv).rgb, vec3(2.0));
            float luma = dot(s, vec3(0.2126, 0.7152, 0.0722));
            float bright = smoothstep(1.05, 1.85, luma);
            rays += s * bright * decay;
            decay *= 0.90;
          }
          vec3 warmTint = mix(vec3(1.0, 0.56, 0.34), vec3(1.0, 0.78, 0.48), smoothstep(0.55, 1.0, uDawn));
          col += rays * warmTint * uGodrayIntensity * 0.032;

          // Subtle horizontal anamorphic cinema lens streak across the rising sun disc
          float dy = (vUv.y - uSunScreen.y) * 24.0;
          float dx = (vUv.x - uSunScreen.x) * 2.1;
          float streak = exp(-dy * dy) * exp(-dx * dx * 1.4);
          vec3 flareTint = mix(vec3(1.0, 0.62, 0.38), vec3(1.0, 0.80, 0.52), uDawn);
          col += flareTint * streak * uGodrayIntensity * 0.14;
        }

        // Smooth three-stage color grading: indigo night -> blue hour -> violet-rose -> golden hour!
        float lumaBase = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float blueHour = smoothstep(0.18, 0.55, uDawn);
        float goldenHour = smoothstep(0.62, 1.0, uDawn);
        vec3 shadowShift = mix(
          mix(vec3(0.93, 0.97, 1.08), vec3(0.95, 0.97, 1.06), blueHour),
          vec3(1.02, 0.98, 1.02),
          goldenHour
        );
        vec3 highShift = mix(
          mix(vec3(0.96, 0.99, 1.06), vec3(0.99, 0.97, 1.05), blueHour),
          vec3(1.08, 1.01, 0.91),
          goldenHour
        );
        col *= mix(shadowShift, highShift, smoothstep(0.05, 0.9, lumaBase));

        // Ultra-subtle natural lens vignette
        vec2 vd = vUv - 0.5;
        float vig = 1.0 - dot(vd, vd) * 0.34;
        col *= clamp(vig, 0.78, 1.0);

        // Imperceptible fine dithering film grain (eliminates sky gradient banding!)
        col += (grainHash(gl_FragCoord.xy) - 0.5) * 0.0042;

        gl_FragColor = vec4(max(col, vec3(0.0)), baseTex.a);
      }
    `,
  };

  const godrayPass = new ShaderPass(godrayShader);
  composer.addPass(godrayPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const sunWorld = new THREE.Vector3();
  const sunNdc = new THREE.Vector3();
  const camFwd = new THREE.Vector3();

  return {
    composer,
    update(cameraRef, sunDir, dawn, time) {
      // Smoothly modulate bloom & exposure from moody pre-dawn to glowing golden sunrise
      bloomPass.strength = THREE.MathUtils.lerp(0.16, 0.25, THREE.MathUtils.smoothstep(dawn, 0.62, 1.0));
      renderer.toneMappingExposure = THREE.MathUtils.lerp(1.18, 0.96, THREE.MathUtils.smoothstep(dawn, 0.50, 0.98));

      // Project sun into normalized screen coordinates for volumetric godray scattering
      sunWorld.copy(cameraRef.position).addScaledVector(sunDir, 12000);
      sunNdc.copy(sunWorld).project(cameraRef);
      cameraRef.getWorldDirection(camFwd);

      const facingSun = camFwd.dot(sunDir);
      const sx = sunNdc.x * 0.5 + 0.5;
      const sy = sunNdc.y * 0.5 + 0.5;

      const sunElevMask = THREE.MathUtils.smoothstep(sunDir.y, -0.05, 0.08);
      const viewMask = THREE.MathUtils.smoothstep(facingSun, 0.15, 0.72);
      const offscreenFade = 1.0 - THREE.MathUtils.smoothstep(Math.max(Math.abs(sx - 0.5), Math.abs(sy - 0.5)), 0.55, 1.15);

      godrayPass.uniforms.uSunScreen.value.set(sx, sy);
      godrayPass.uniforms.uGodrayIntensity.value = sunElevMask * viewMask * offscreenFade * THREE.MathUtils.smoothstep(dawn, 0.70, 0.96);
      godrayPass.uniforms.uDawn.value = dawn;
      godrayPass.uniforms.uTime.value = time;
    },
    resize(width, height, dpr) {
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      bloomPass.resolution.set(width, height);
    },
  };
}
