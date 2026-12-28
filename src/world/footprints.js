import * as THREE from 'three';
import { getTerrainNormal } from './terrain.js';

// Persistent zero-GC snow footprint system:
// 180 instanced recessed crampon boot-track decals laid behind the climber on snow,
// accurately tilted to the terrain normal, gently fading into blowing spindrift over 42s!
function makeBootTrackTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);

  // Soft outer displaced snow rim highlight (subtle ridge framing boot depression)
  const rimGrad = ctx.createRadialGradient(64, 96, 22, 64, 96, 62);
  rimGrad.addColorStop(0.0, 'rgba(220, 232, 248, 0.0)');
  rimGrad.addColorStop(0.72, 'rgba(220, 232, 248, 0.16)');
  rimGrad.addColorStop(1.0, 'rgba(220, 232, 248, 0.0)');
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.ellipse(64, 96, 48, 78, 0, 0, Math.PI * 2);
  ctx.fill();

  // Deep recessed boot sole cavity (forefoot + heel)
  const fillSole = (cy, rx, ry) => {
    const g = ctx.createRadialGradient(64, cy, 4, 64, cy, ry);
    g.addColorStop(0.0, 'rgba(18, 28, 52, 0.68)');
    g.addColorStop(0.68, 'rgba(24, 38, 68, 0.42)');
    g.addColorStop(1.0, 'rgba(24, 38, 68, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(64, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  fillSole(62, 28, 38); // Forefoot
  fillSole(132, 23, 28); // Heel

  // Crisp steel crampon point impressions (front points + side teeth!)
  ctx.fillStyle = 'rgba(10, 16, 32, 0.78)';
  const teeth = [
    [52, 26], [76, 26], // Front crampon points
    [40, 50], [88, 50],
    [38, 72], [90, 72],
    [44, 118], [84, 118],
    [48, 144], [80, 144],
  ];
  for (const [tx, ty] of teeth) {
    ctx.beginPath();
    ctx.ellipse(tx, ty, 3.6, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export function createFootprintSystem(scene) {
  const MAX_TRACKS = 180;
  const FADE_SEC = 42.0;

  const geo = new THREE.PlaneGeometry(0.42, 0.58);
  geo.rotateX(-Math.PI / 2);

  const births = new Float32Array(MAX_TRACKS);
  births.fill(-9999);
  const birthAttr = new THREE.InstancedBufferAttribute(births, 1);
  geo.setAttribute('aBirth', birthAttr);

  const uniforms = {
    uMap: { value: makeBootTrackTexture() },
    uTime: { value: 0.0 },
    uDawn: { value: 0.0 },
    uFadeSec: { value: FADE_SEC },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      attribute float aBirth;
      varying vec2 vUv;
      varying float vAge;
      uniform float uTime;
      uniform float uFadeSec;
      void main() {
        vUv = uv;
        vAge = (uTime - aBirth) / uFadeSec;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uDawn;
      varying vec2 vUv;
      varying float vAge;
      void main() {
        if (vAge < 0.0 || vAge >= 1.0) discard;
        vec4 tex = texture2D(uMap, vUv);
        float fade = (1.0 - smoothstep(0.28, 1.0, vAge));
        float alpha = tex.a * fade * 0.86;
        if (alpha < 0.01) discard;
        // Cold indigo depression at night, cool lavender-blue recessed shadow at golden dawn
        vec3 nightCol = vec3(0.02, 0.04, 0.11);
        vec3 dawnCol  = vec3(0.20, 0.18, 0.34);
        vec3 col = mix(nightCol, dawnCol, smoothstep(0.45, 0.96, uDawn));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, MAX_TRACKS);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const surfNorm = new THREE.Vector3();
  const alignQ = new THREE.Quaternion();
  const yawQ = new THREE.Quaternion();

  // Park all inactive slots underground initially
  dummy.position.set(0, -5000, 0);
  dummy.scale.set(0, 0, 0);
  dummy.updateMatrix();
  for (let i = 0; i < MAX_TRACKS; i++) {
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);

  let writeIdx = 0;
  let footSide = 1;

  function placeTrack(pos, yaw, time, surface = 'snow') {
    if (surface !== 'snow') return;
    footSide *= -1;
    const rightX = Math.cos(yaw) * footSide * 0.16;
    const rightZ = -Math.sin(yaw) * footSide * 0.16;
    const tx = pos.x + rightX;
    const tz = pos.z + rightZ;
    getTerrainNormal(tx, tz, 0.8, surfNorm);

    dummy.position.set(tx, pos.y + 0.032, tz);
    alignQ.setFromUnitVectors(upVec, surfNorm);
    yawQ.setFromAxisAngle(upVec, yaw + footSide * -0.08);
    dummy.quaternion.copy(alignQ).multiply(yawQ);
    dummy.scale.set(footSide > 0 ? 1 : -1, 1, 1);
    dummy.updateMatrix();

    mesh.setMatrixAt(writeIdx, dummy.matrix);
    births[writeIdx] = time;
    mesh.instanceMatrix.needsUpdate = true;
    birthAttr.needsUpdate = true;
    writeIdx = (writeIdx + 1) % MAX_TRACKS;
  }

  function update(time, dawn) {
    uniforms.uTime.value = time;
    uniforms.uDawn.value = dawn;
  }

  function clear() {
    births.fill(-9999);
    birthAttr.needsUpdate = true;
  }

  return {
    placeTrack,
    update,
    clear,
    dispose() {
      geo.dispose();
      mat.dispose();
      uniforms.uMap.value.dispose();
    },
  };
}
