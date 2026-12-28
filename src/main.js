import * as THREE from 'three';
import {
  ALT_RANGE,
  ALT_START,
  ALT_SUMMIT,
  SUMMIT_RIDGE_DURATION_SEC,
  SUMMIT_Y,
} from './constants.js';
import { clamp, mix } from './math/noise.js';
import { createProceduralTextures } from './world/textures.js';
import {
  createMassifGeometry,
  createOuterKarakoramGeometry,
  createRockOutcrops,
  getTerrainHeight,
} from './world/terrain.js';
import {
  CLOUD_BELT_END_S,
  CLOUD_BELT_START_S,
  DEATH_ZONE_S,
  DREITON_TRIGGER_S,
  getCloudBeltDensity,
  LANDMARK_S,
  NEARFALL_TRIGGER_S,
  REGRET_TRIGGER_S,
  ROUTE_TOTAL_LENGTH,
  SERAC_TRIGGER_S,
  WARMTH_TRIGGER_S,
} from './world/route.js';
import {
  createK2TerrainMaterial,
  createOuterKarakoramMaterial,
  createRockOutcropMaterial,
  createTerrainUniforms,
} from './world/materials.js';
import { createMountainProps } from './world/props.js';
import { createFootprintSystem } from './world/footprints.js';
import { createSkySystem } from './atmosphere/sky.js';
import { createCloudSystems } from './atmosphere/clouds.js';
import { createParticleSystems } from './atmosphere/particles.js';
import { createPostProcessing } from './atmosphere/postprocessing.js';
import { createClimberRig } from './player/climber.js';
import { createPlayerController } from './player/controller.js';
import { createAudioEngine } from './audio/audio.js';
import { createCutsceneDirector } from './cinematics/cutscenes.js';

// === 30-Minute Inner-Monologue Storytelling Arc (non-blocking lower-third subtitles) ===
const STORY_MONOLOGUES = [
  {
    id: 'camp2',
    sMin: 26,
    sMax: 240,
    teleportS: 30,
    text: 'Six thousand seven hundred meters. Still in the dark. Still sane.',
  },
  {
    id: 'bp',
    sMin: LANDMARK_S.black_pyramid_base + 15,
    sMax: LANDMARK_S.black_pyramid_base + 240,
    teleportS: LANDMARK_S.black_pyramid_base + 20,
    text: 'Rock turns to vertical ice. Every hold feels like a promise you have to keep.',
  },
  {
    id: 'camp3',
    sMin: LANDMARK_S.camp3 + 12,
    sMax: LANDMARK_S.camp3 + 240,
    teleportS: LANDMARK_S.camp3 + 16,
    text: 'The world below is just a sea of frozen clouds now.',
  },
  {
    id: 'dz',
    sMin: DEATH_ZONE_S,
    sMax: DEATH_ZONE_S + 135,
    teleportS: DEATH_ZONE_S + 4,
    text: 'Eight thousand meters. Where the air stops forgiving mistakes.',
  },
];

// === Renderer ===
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
});

let dprCap = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(dprCap);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// === Scene & Extended Alpine Fog ===
const scene = new THREE.Scene();
const fogNight = new THREE.Color(0x050b1c);
const fogBlue = new THREE.Color(0x16223e);
const fogViolet = new THREE.Color(0x302242);
const fogDawn = new THREE.Color(0x8e5244);
const fogWhiteout = new THREE.Color(0x4b5f84);
scene.fog = new THREE.FogExp2(fogNight.getHex(), 0.00018);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.35, 28000);
scene.add(camera);

// === Lighting Rig ===
const primaryLight = new THREE.DirectionalLight(0x7ca2e8, 0.72);
primaryLight.castShadow = true;
primaryLight.shadow.mapSize.set(2048, 2048);
primaryLight.shadow.bias = -0.00055;
primaryLight.shadow.normalBias = 0.42;
const shadowExtent = 165;
primaryLight.shadow.camera.left = -shadowExtent;
primaryLight.shadow.camera.right = shadowExtent;
primaryLight.shadow.camera.top = shadowExtent;
primaryLight.shadow.camera.bottom = -shadowExtent;
primaryLight.shadow.camera.near = 25;
primaryLight.shadow.camera.far = 950;
scene.add(primaryLight);
scene.add(primaryLight.target);

const rimLight = new THREE.DirectionalLight(0x3c62a8, 0.28);
rimLight.position.set(160, 120, 220);
scene.add(rimLight);

const hemiLight = new THREE.HemisphereLight(0x28427a, 0x080f22, 0.56);
scene.add(hemiLight);

// === World Construction ===
const textures = createProceduralTextures();
const terrainUniforms = createTerrainUniforms();
const terrainMat = createK2TerrainMaterial(textures, terrainUniforms);

const massifGeo = createMassifGeometry(280, 320);
const massifMesh = new THREE.Mesh(massifGeo, terrainMat);
massifMesh.receiveShadow = true;
massifMesh.castShadow = true;
scene.add(massifMesh);

const outerGeo = createOuterKarakoramGeometry();
const outerMat = createOuterKarakoramMaterial(terrainUniforms);
scene.add(new THREE.Mesh(outerGeo, outerMat));

const rockMat = createRockOutcropMaterial(textures);
const rockOutcrops = createRockOutcrops(rockMat);
scene.add(rockOutcrops);

const props = createMountainProps(scene, terrainUniforms, rockOutcrops.userData.obstacles || []);
const footprints = createFootprintSystem(scene);
const sky = createSkySystem(scene, renderer);
const clouds = createCloudSystems(scene);
const particles = createParticleSystems(scene);
const climberRig = createClimberRig();
scene.add(climberRig.root);
scene.add(climberRig.carabinerGroup);
scene.add(climberRig.tetherLine);
camera.add(climberRig.fpRig);

const audio = createAudioEngine();

// === HUD & Cinematic DOM Refs ===
const rootStyle = document.documentElement.style;
const introVeil = document.getElementById('intro-veil');
const endingCard = document.getElementById('ending-card');
const hud = document.getElementById('hud');
const altValueEl = document.getElementById('altitude-value');
const hintsEl = document.getElementById('hints');
const audioToggle = document.getElementById('audio-toggle');
const ropePrompt = document.getElementById('rope-prompt');
const ropePromptKey = document.getElementById('rope-prompt-key');
const ropePromptLabel = document.getElementById('rope-prompt-label');
const subtitleBox = document.getElementById('subtitle-box');
const subtitleText = document.getElementById('subtitle-text');
const visorWipeEl = document.getElementById('visor-wipe');

// Dev Menu DOM
const devMenu = document.getElementById('dev-menu');
const devStats = document.getElementById('dev-stats');
const devBtnOpening = document.getElementById('dev-btn-opening');
const devBtnNearfall = document.getElementById('dev-btn-nearfall');
const devBtnDreiton = document.getElementById('dev-btn-dreiton');
const devBtnRegret = document.getElementById('dev-btn-regret');
const devBtnSerac = document.getElementById('dev-btn-serac');
const devBtnWarmth = document.getElementById('dev-btn-warmth');
const devBtnAcceptance = document.getElementById('dev-btn-acceptance');
const devBtnGust = document.getElementById('dev-btn-gust');
const devBtnFrost = document.getElementById('dev-btn-frost');
const devBtnRest = document.getElementById('dev-btn-rest');
const devBtnReset = document.getElementById('dev-btn-reset');

const cutscenes = createCutsceneDirector(subtitleBox, subtitleText, endingCard, rootStyle, audio);

let started = false;
let hintsTimer = null;
let smoothedDawn = 0.0;
let smoothedCloudBelt = 0.0;
let forcedDawn = null;
let ridgeElapsedSec = 0.0;
let onSummitRidgeTimer = false;
let devMenuOpen = false;

// Story monologue state
const playedMonologues = new Set();
let activeMonologue = null;
let monologueTimer = 0;

// Diegetic weather & visor frost state
let gustTimer = 34.0;
let gustRemaining = 0.0;
let gustDuration = 7.5;
let gustStrength = 0.0;
let visorFrost = 0.0;
let frostHintShown = false;
let gustHintShown = false;

function triggerMonologue(entry) {
  playedMonologues.add(entry.id);
  activeMonologue = entry;
  monologueTimer = 5.8;
  if (!cutscenes.isActive()) {
    subtitleText.textContent = entry.text;
    subtitleBox.classList.add('is-visible');
  }
}

function clearMonologue() {
  activeMonologue = null;
  monologueTimer = 0;
  if (!cutscenes.isActive()) subtitleBox.classList.remove('is-visible');
}

function triggerVisorWipe() {
  if (!started || cutscenes.isActive() || visorFrost < 0.08) return;
  audio.unlock();
  audio.playVisorWipe();
  visorFrost = 0.0;
  visorWipeEl.classList.remove('is-wiping');
  void visorWipeEl.offsetWidth;
  visorWipeEl.classList.add('is-wiping');
}

function triggerWindGustNow(dur = 7.8) {
  gustDuration = dur;
  gustRemaining = dur;
  gustTimer = 38 + Math.random() * 14;
}

function dismissIntroUI(revealHud = true) {
  started = true;
  introVeil.classList.add('is-dismissed');
  hud.classList.toggle('is-hidden', !revealHud);
  player.setActive(true);
}

const player = createPlayerController(
  camera,
  canvas,
  climberRig,
  particles,
  audio,
  props.fixedRopes,
  footprints,
  (sTarget, triggerWarmth) => {
    forcedDawn = null;
    smoothedDawn = computeDawnFromRouteS(sTarget, 0);
    smoothedCloudBelt = getCloudBeltDensity(sTarget);
    if (sTarget > NEARFALL_TRIGGER_S + 25) cutscenes.markNearfallSeen();
    if (sTarget > REGRET_TRIGGER_S + 25) cutscenes.markRegretSeen();
    if (sTarget > SERAC_TRIGGER_S + 25) cutscenes.markSeracSeen();
    if (triggerWarmth) {
      onSummitRidgeTimer = true;
      ridgeElapsedSec = 0.0;
    } else {
      if (sTarget < WARMTH_TRIGGER_S) {
        onSummitRidgeTimer = false;
        ridgeElapsedSec = 0.0;
      }
      if (sTarget < DREITON_TRIGGER_S) {
        audio.resetTrack();
      }
    }
  },
  () => cutscenes.isActive()
);

const post = createPostProcessing(renderer, scene, camera);

function showHintsTemporarily() {
  hintsEl.classList.remove('is-faded');
  if (hintsTimer) window.clearTimeout(hintsTimer);
  hintsTimer = window.setTimeout(() => hintsEl.classList.add('is-faded'), 9500);
}

function setDevMenuOpen(open) {
  devMenuOpen = open;
  devMenu.classList.toggle('is-hidden', !open);
  player.setDevMenuOpen(open);
}

function beginFromIntro() {
  if (started) return;
  audio.unlock();
  player.teleportToRouteS(0, false);
  dismissIntroUI(false);
  cutscenes.startOpening(player.pos);
  player.setCutsceneLocked(true);
}

introVeil.addEventListener('click', beginFromIntro);
introVeil.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    beginFromIntro();
  }
});

// === Dev Menu Wiring ===
devMenu.querySelectorAll('[data-story]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-story');
    const entry = STORY_MONOLOGUES.find((m) => m.id === id);
    if (!entry) return;
    dismissIntroUI(true);
    audio.unlock();
    cutscenes.resetAll();
    clearMonologue();
    player.setCutsceneLocked(false);
    player.teleportToRouteS(entry.teleportS, false);
    playedMonologues.delete(entry.id);
    triggerMonologue(entry);
    setDevMenuOpen(false);
  });
});

devBtnOpening.addEventListener('click', () => {
  dismissIntroUI(false);
  audio.unlock();
  cutscenes.resetAll();
  clearMonologue();
  player.teleportToRouteS(0, false);
  cutscenes.startOpening(player.pos);
  player.setCutsceneLocked(true);
  setDevMenuOpen(false);
});

devBtnNearfall.addEventListener('click', () => {
  dismissIntroUI(true);
  audio.unlock();
  audio.resetTrack();
  cutscenes.resetAll();
  clearMonologue();
  player.resetExhaustion();
  player.setCutsceneLocked(false);
  player.teleportToRouteS(NEARFALL_TRIGGER_S - 20, false);
  setDevMenuOpen(false);
});

devBtnDreiton.addEventListener('click', () => {
  dismissIntroUI(true);
  audio.unlock();
  audio.resetTrack();
  cutscenes.resetAll();
  clearMonologue();
  player.resetExhaustion();
  player.setCutsceneLocked(false);
  player.teleportToRouteS(DREITON_TRIGGER_S - 20, false);
  setDevMenuOpen(false);
});

devBtnRegret.addEventListener('click', () => {
  dismissIntroUI(true);
  audio.unlock();
  cutscenes.resetAll();
  clearMonologue();
  player.setCutsceneLocked(false);
  player.teleportToRouteS(REGRET_TRIGGER_S - 20, false);
  setDevMenuOpen(false);
});

devBtnSerac.addEventListener('click', () => {
  dismissIntroUI(true);
  audio.unlock();
  cutscenes.resetAll();
  clearMonologue();
  player.setCutsceneLocked(false);
  player.teleportToRouteS(SERAC_TRIGGER_S, false);
  cutscenes.startSerac(player.pos);
  player.setCutsceneLocked(true);
  setDevMenuOpen(false);
});

devBtnWarmth.addEventListener('click', () => {
  dismissIntroUI(true);
  audio.unlock();
  audio.resetTrack();
  cutscenes.resetAll();
  clearMonologue();
  player.setCutsceneLocked(false);
  player.teleportToRouteS(WARMTH_TRIGGER_S - 20, false);
  setDevMenuOpen(false);
});

devBtnAcceptance.addEventListener('click', () => {
  dismissIntroUI(true);
  audio.unlock();
  clearMonologue();
  if (!audio.isWarmthActive()) audio._forceTriggerWarmth(false);
  player.teleportToRouteS(ROUTE_TOTAL_LENGTH - 6, true);
  forcedDawn = 1.0;
  smoothedDawn = 1.0;
  cutscenes.startAcceptance(player.pos);
  player.setCutsceneLocked(true);
  setDevMenuOpen(false);
});

devBtnGust.addEventListener('click', () => {
  dismissIntroUI(true);
  audio.unlock();
  triggerWindGustNow(9.0);
  setDevMenuOpen(false);
});

devBtnFrost.addEventListener('click', () => {
  dismissIntroUI(true);
  audio.unlock();
  visorFrost = 0.78;
  frostHintShown = false;
  setDevMenuOpen(false);
});

devBtnRest.addEventListener('click', () => {
  dismissIntroUI(true);
  audio.unlock();
  player.setResting(!player.isResting());
  setDevMenuOpen(false);
});

devBtnReset.addEventListener('click', () => {
  cutscenes.resetAll();
  clearMonologue();
  playedMonologues.clear();
  footprints.clear();
  visorFrost = 0;
  gustRemaining = 0;
  gustStrength = 0;
  frostHintShown = false;
  gustHintShown = false;
  player.setResting(false);
  player.resetExhaustion();
  player.setCutsceneLocked(false);
  audio.resetTrack();
  smoothedCloudBelt = getCloudBeltDensity(player.getRouteS());
  onSummitRidgeTimer = false;
  ridgeElapsedSec = 0;
  hud.classList.remove('is-hidden');
  rootStyle.setProperty('--frost-intensity', '0');
  rootStyle.setProperty('--blur-px', '0px');
  rootStyle.setProperty('--blur-opacity', '0');
  rootStyle.setProperty('--warmth-opacity', '0');
  rootStyle.setProperty('--letterbox-scale', '0');
});

devMenu.querySelectorAll('[data-jump]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const digit = Number(btn.getAttribute('data-jump'));
    dismissIntroUI(true);
    audio.unlock();
    cutscenes.resetAll();
    clearMonologue();
    player.setCutsceneLocked(false);
    if (digit === 1) player.teleportToRouteS(0, false);
    else if (digit === 2) player.teleportToRouteS(LANDMARK_S.black_pyramid_base, false);
    else if (digit === 3) player.teleportToRouteS(LANDMARK_S.camp3, false);
    else if (digit === 4) player.teleportToRouteS(LANDMARK_S.camp4, false);
    else if (digit === 5) player.teleportToRouteS(LANDMARK_S.bottleneck_entry, false);
    else if (digit === 0) player.teleportToRouteS(ROUTE_TOTAL_LENGTH - 8, true);
    setDevMenuOpen(false);
  });
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Backquote' || e.code === 'F2') {
    e.preventDefault();
    setDevMenuOpen(!devMenuOpen);
    return;
  }
  if (e.code === 'Escape' && devMenuOpen) {
    setDevMenuOpen(false);
    return;
  }
  if (!devMenuOpen && cutscenes.isEndingFloat() && (e.code === 'Space' || e.code === 'KeyE') && !e.repeat) {
    e.preventDefault();
    const res = cutscenes.dismissEnding();
    player.setCutsceneLocked(false);
    if (res) player.setYawPitch(res.yaw, res.pitch);
    hud.classList.remove('is-hidden');
    showHintsTemporarily();
    return;
  }
  if (!devMenuOpen && e.code === 'KeyF' && !e.repeat && started && !cutscenes.isActive()) {
    triggerVisorWipe();
    return;
  }
  if (!started && (e.code === 'Enter' || e.code === 'Space') && !e.repeat && !devMenuOpen) {
    e.preventDefault();
    beginFromIntro();
    return;
  }
  if (e.code === 'KeyM' && !e.repeat) {
    audio.unlock();
    audioToggle.classList.toggle('is-muted', audio.toggleMute());
  }
  if (e.code === 'KeyH' && !e.repeat && started && !cutscenes.isActive()) showHintsTemporarily();
  if (started) audio.unlock();
});

audioToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  audioToggle.classList.toggle('is-muted', audio.toggleMute());
});

// === Extended 30-Minute Dawn Curve ===
function computeDawnFromRouteS(routeS, ridgeElapsed = 0) {
  const u = clamp(routeS / ROUTE_TOTAL_LENGTH, 0, 1);
  if (u <= 0.31) return mix(0.0, 0.28, u / 0.31);
  if (u <= 0.52) return mix(0.28, 0.46, (u - 0.31) / 0.21);
  if (u <= 0.78) return mix(0.46, 0.64, (u - 0.52) / 0.26);
  const triggerU = WARMTH_TRIGGER_S / ROUTE_TOTAL_LENGTH;
  if (u <= triggerU) return mix(0.64, 0.79, (u - 0.78) / Math.max(0.01, triggerU - 0.78));
  const spatialFinal = clamp((u - triggerU) / Math.max(0.005, 1.0 - triggerU), 0, 1);
  const timeFinal = clamp(ridgeElapsed / SUMMIT_RIDGE_DURATION_SEC, 0, 1);
  return mix(0.79, 1.0, Math.max(spatialFinal, timeFinal * 0.94));
}

const moonDir = new THREE.Vector3(-0.46, 0.36, -0.81).normalize();
const sunDir = new THREE.Vector3(0.84, -0.26, -0.47).normalize();
const shadowTargetSnap = new THREE.Vector3();

const colMoon = new THREE.Color(0x88b0f2);
const colPreRose = new THREE.Color(0xff765c);
const colSunriseGold = new THREE.Color(0xffcc80);
const colSkyNight = new THREE.Color(0x223c74);
const colSkyBlue = new THREE.Color(0x4a5e98);
const colSkyDawn = new THREE.Color(0xe69c78);
const colGroundNight = new THREE.Color(0x060d1e);
const colGroundDawn = new THREE.Color(0x3a2a42);

function updateLightingAndAtmosphere(dawn, time, focusPos, cloudBelt = 0) {
  const sunElevRad = THREE.MathUtils.degToRad(mix(-15.5, 11.0, Math.pow(dawn, 1.08)));
  const sunAzRad = mix(0.72, 0.54, dawn);
  sunDir.set(
    Math.cos(sunElevRad) * Math.cos(sunAzRad),
    Math.sin(sunElevRad),
    -Math.cos(sunElevRad) * Math.sin(sunAzRad)
  ).normalize();

  const handoff = THREE.MathUtils.smoothstep(dawn, 0.56, 0.84);
  const activeDir = handoff < 0.5 ? moonDir : sunDir;

  const texelWorld = (shadowExtent * 2) / 2048;
  shadowTargetSnap.set(
    Math.round(focusPos.x / texelWorld) * texelWorld,
    Math.round(focusPos.y / texelWorld) * texelWorld,
    Math.round(focusPos.z / texelWorld) * texelWorld
  );
  primaryLight.target.position.copy(shadowTargetSnap);
  primaryLight.position.copy(shadowTargetSnap).addScaledVector(activeDir, 360);

  if (handoff < 0.5) {
    const mFade = 1.0 - THREE.MathUtils.smoothstep(handoff, 0.30, 0.5);
    primaryLight.color.copy(colMoon).lerp(colPreRose, THREE.MathUtils.smoothstep(dawn, 0.45, 0.72) * 0.30);
    primaryLight.intensity = mix(0.88, 1.48, THREE.MathUtils.smoothstep(dawn, 0.0, 0.45)) * Math.max(0.24, mFade);
  } else {
    const sRise = THREE.MathUtils.smoothstep(handoff, 0.5, 0.86);
    primaryLight.color.copy(colPreRose).lerp(colSunriseGold, THREE.MathUtils.smoothstep(dawn, 0.76, 0.98));
    primaryLight.intensity = mix(0.45, 2.35, sRise);
  }

  const oppDir = handoff < 0.5 ? sunDir : moonDir;
  rimLight.position.copy(focusPos).addScaledVector(oppDir, 320);
  rimLight.color.copy(handoff < 0.5 ? colPreRose : colMoon);
  rimLight.intensity = handoff < 0.5
    ? mix(0.18, 0.68, THREE.MathUtils.smoothstep(dawn, 0.25, 0.68))
    : mix(0.58, 0.48, dawn);

  const skyT1 = THREE.MathUtils.smoothstep(dawn, 0.12, 0.56);
  const skyT2 = THREE.MathUtils.smoothstep(dawn, 0.54, 0.96);
  hemiLight.color.copy(colSkyNight).lerp(colSkyBlue, skyT1).lerp(colSkyDawn, skyT2);
  hemiLight.groundColor.copy(colGroundNight).lerp(colGroundDawn, THREE.MathUtils.smoothstep(dawn, 0.45, 0.96));
  hemiLight.intensity = mix(0.52, 0.96, THREE.MathUtils.smoothstep(dawn, 0.08, 0.92));

  const f1 = THREE.MathUtils.smoothstep(dawn, 0.12, 0.48);
  const f2 = THREE.MathUtils.smoothstep(dawn, 0.44, 0.76);
  const f3 = THREE.MathUtils.smoothstep(dawn, 0.72, 1.0);
  scene.fog.color.copy(fogNight).lerp(fogBlue, f1).lerp(fogViolet, f2).lerp(fogDawn, f3);
  scene.fog.color.lerp(fogWhiteout, cloudBelt * 0.72);
  const baseFogDensity = mix(0.00018, 0.00012, dawn);
  // Dramatic heavy whiteout cloud belt drops visibility sharply below The Shoulder!
  scene.fog.density = mix(baseFogDensity, 0.0086, cloudBelt * cloudBelt);

  terrainUniforms.uTime.value = time;
  terrainUniforms.uDawn.value = dawn;
  terrainUniforms.uSunDir.value.copy(sunDir);
  terrainUniforms.uMoonDir.value.copy(moonDir);
  terrainUniforms.uFogColor.value.copy(scene.fog.color);
  terrainUniforms.uFogDensity.value = scene.fog.density;

  sky.update(time, dawn, sunDir, moonDir, focusPos);
  clouds.update(time, dawn, sunDir, moonDir);
  props.update(dawn);
}

// === Main Loop ===
let fpsSamples = [];
let lastPerfCheck = performance.now();
const clock = new THREE.Clock();
let elapsedTime = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsedTime += dt;

  const routeS = player.getRouteS();
  const routeProg = clamp(routeS / ROUTE_TOTAL_LENGTH, 0, 1);
  const currentAlt = Math.round(clamp(ALT_START + (player.pos.y / SUMMIT_Y) * ALT_RANGE, ALT_START, ALT_SUMMIT));

  if (started && routeS >= WARMTH_TRIGGER_S) {
    if (!onSummitRidgeTimer) {
      onSummitRidgeTimer = true;
      ridgeElapsedSec = 0;
    }
    ridgeElapsedSec += dt;
  }

  // Heavy mid-mountain cloud-fog whiteout density (between Camp III and The Shoulder)
  const targetCloudBelt = getCloudBeltDensity(routeS);
  smoothedCloudBelt = mix(smoothedCloudBelt, targetCloudBelt, Math.min(1, dt * 2.2));

  // Periodic exposed-ridge wind gusts (intensified with extreme directional gusts inside cloud belt!)
  if (started && !devMenuOpen && !cutscenes.isActive() && routeS < WARMTH_TRIGGER_S) {
    if (gustRemaining > 0) {
      gustRemaining = Math.max(0, gustRemaining - dt);
      const frac = 1.0 - gustRemaining / gustDuration;
      gustStrength = Math.max(smoothedCloudBelt * 0.48, Math.sin(frac * Math.PI) * (1.0 + smoothedCloudBelt * 0.25));
      gustStrength = Math.min(1.0, gustStrength);
    } else {
      gustStrength = mix(gustStrength, smoothedCloudBelt * 0.46, Math.min(1, dt * 1.6));
      if (routeS > 1200) {
        gustTimer -= dt * (1.0 + smoothedCloudBelt * 1.65);
        if (gustTimer <= 0) triggerWindGustNow(6.8 + Math.random() * 2.4 + smoothedCloudBelt * 2.6);
      }
    }
  } else {
    gustStrength = mix(gustStrength, cutscenes.getActiveName() === 'nearfall' ? 0.88 : 0, Math.min(1, dt * 2.0));
  }

  // Freezing visor frost buildup (faster in high altitude & gusts; melts softly in golden summit sunrise!)
  if (started && !cutscenes.isActive() && !devMenuOpen) {
    if (smoothedDawn > 0.90) {
      visorFrost = Math.max(0, visorFrost - dt * 0.08);
    } else {
      const altFreeze = clamp((currentAlt - 6900) / 1600, 0.12, 1.0);
      visorFrost = clamp(visorFrost + dt * (0.008 * altFreeze + gustStrength * 0.032), 0, 0.86);
    }
  }

  // Automatic once-per-session cutscenes
  if (started && !devMenuOpen && !cutscenes.isActive()) {
    if (!cutscenes.hasNearfallPlayed() && routeS >= NEARFALL_TRIGGER_S && routeS <= NEARFALL_TRIGGER_S + 85) {
      clearMonologue();
      player.unclipRope(true);
      hintsEl.classList.add('is-faded');
      cutscenes.startNearfall(player.pos);
      player.setCutsceneLocked(true);
    } else if (!cutscenes.hasRegretPlayed() && routeS >= REGRET_TRIGGER_S && routeS <= REGRET_TRIGGER_S + 85) {
      clearMonologue();
      player.unclipRope(true);
      hintsEl.classList.add('is-faded');
      cutscenes.startRegret(player.pos);
      player.setCutsceneLocked(true);
    } else if (!cutscenes.hasSeracPlayed() && routeS >= SERAC_TRIGGER_S && routeS <= SERAC_TRIGGER_S + 85) {
      clearMonologue();
      player.unclipRope(true);
      hintsEl.classList.add('is-faded');
      cutscenes.startSerac(player.pos);
      player.setCutsceneLocked(true);
    } else {
      const distSummit = Math.hypot(player.pos.x, player.pos.z);
      if (!cutscenes.hasAcceptancePlayed() && (routeS >= ROUTE_TOTAL_LENGTH - 18 || distSummit <= 16)) {
        clearMonologue();
        player.unclipRope(true);
        hintsEl.classList.add('is-faded');
        visorFrost = 0;
        if (!audio.isWarmthActive()) audio._forceTriggerWarmth(false);
        cutscenes.startAcceptance(player.pos);
        player.setCutsceneLocked(true);
      }
    }
  }

  // Seamless 30-Minute Story Inner-Monologue Triggers (never interrupts cutscenes!)
  if (started && !devMenuOpen && !cutscenes.isActive()) {
    if (activeMonologue) {
      monologueTimer -= dt;
      if (monologueTimer <= 0) clearMonologue();
    } else {
      for (const entry of STORY_MONOLOGUES) {
        if (!playedMonologues.has(entry.id) && routeS >= entry.sMin && routeS <= entry.sMax) {
          triggerMonologue(entry);
          break;
        }
      }
    }
  }

  const targetDawn = forcedDawn !== null ? forcedDawn : computeDawnFromRouteS(routeS, ridgeElapsedSec);
  smoothedDawn = mix(smoothedDawn, targetDawn, Math.min(1, dt * 1.45));

  const ctrlState = player.update(dt, elapsedTime, smoothedDawn, routeProg, gustStrength, sunDir, smoothedCloudBelt);
  const csResult = cutscenes.update(
    dt,
    elapsedTime,
    player.pos,
    player.getYawPitch().yaw,
    camera,
    climberRig,
    particles,
    smoothedDawn
  );

  if (csResult && csResult.finished) {
    player.setCutsceneLocked(false);
    if (csResult.finished === 'opening') {
      player.setYawPitch(csResult.yaw, csResult.pitch);
      hud.classList.remove('is-hidden');
      showHintsTemporarily();
    } else if (csResult.finished === 'regret' || csResult.finished === 'serac') {
      player.setYawPitch(csResult.yaw, csResult.pitch);
    } else if (csResult.finished === 'nearfall') {
      player.setYawPitch(csResult.yaw, csResult.pitch);
      if (csResult.triggerExhaustion) player.triggerPostFallExhaustion();
    }
  }

  if (cutscenes.isActive()) {
    hintsEl.classList.add('is-faded');
  } else {
    if (activeMonologue) hintsEl.classList.add('is-faded');
    const eff = ctrlState ? ctrlState.sprintEffort : 0;
    const pulse = 0.86 + 0.14 * Math.sin(elapsedTime * 3.6);
    const totalFrost = clamp(visorFrost + eff * 0.36 * pulse, 0, 0.92);
    rootStyle.setProperty('--frost-intensity', totalFrost.toFixed(3));
    rootStyle.setProperty('--blur-px', (eff * 2.6 + visorFrost * 2.2).toFixed(2) + 'px');
    rootStyle.setProperty('--blur-opacity', clamp(eff * 0.65 + visorFrost * 0.72, 0, 0.92).toFixed(3));
    rootStyle.setProperty('--warmth-opacity', '0');
  }

  // Tiny contextual single-slot diegetic prompt (only when directly relevant!)
  const rp = ctrlState ? ctrlState.nearestRopePrompt : null;
  if (started && !cutscenes.isActive() && !devMenuOpen) {
    if (rp) {
      ropePromptKey.textContent = 'E';
      ropePromptLabel.textContent = rp.label;
      ropePrompt.classList.add('is-visible');
    } else if (visorFrost > 0.42 && !frostHintShown) {
      frostHintShown = true;
      ropePromptKey.textContent = 'F';
      ropePromptLabel.textContent = 'Wipe Visor';
      ropePrompt.classList.add('is-visible');
      window.setTimeout(() => { if (ropePromptKey.textContent === 'F') ropePrompt.classList.remove('is-visible'); }, 4500);
    } else if (gustStrength > 0.35 && !ctrlState.bracing && !ctrlState.isClipped && !gustHintShown) {
      gustHintShown = true;
      ropePromptKey.textContent = 'C';
      ropePromptLabel.textContent = 'Hold to Brace';
      ropePrompt.classList.add('is-visible');
      window.setTimeout(() => { if (ropePromptKey.textContent === 'C') ropePrompt.classList.remove('is-visible'); }, 4500);
    } else if (ropePromptKey.textContent === 'E') {
      ropePrompt.classList.remove('is-visible');
    }
  } else {
    ropePrompt.classList.remove('is-visible');
  }

  updateLightingAndAtmosphere(smoothedDawn, elapsedTime, player.pos, smoothedCloudBelt);
  footprints.update(elapsedTime, smoothedDawn);
  particles.update(dt, elapsedTime, camera.position, smoothedDawn, sunDir, routeProg, gustStrength, smoothedCloudBelt);
  post.update(camera, sunDir, smoothedDawn, elapsedTime);

  const nearFixedRope =
    (routeS >= LANDMARK_S.black_pyramid_base && routeS <= LANDMARK_S.camp3) ||
    (routeS >= 3260 && routeS <= 3620) ||
    (routeS >= LANDMARK_S.bottleneck_entry - 40 && routeS <= WARMTH_TRIGGER_S);

  if (started) {
    audio.setGustStrength(gustStrength);
    audio.update(dt, routeS, routeProg, nearFixedRope, smoothedDawn, smoothedCloudBelt);
  }

  altValueEl.textContent = currentAlt.toLocaleString('en-US');

  if (devMenuOpen) {
    const tags = [];
    if (player.isClipped()) tags.push('Clipped');
    if (player.isBracing()) tags.push('Bracing');
    if (player.isResting()) tags.push('Resting');
    devStats.textContent = `${currentAlt.toLocaleString('en-US')} m · s=${Math.round(routeS)} / ${Math.round(ROUTE_TOTAL_LENGTH)}${tags.length ? ' · ' + tags.join(' ') : ''}`;
  }

  post.composer.render();

  fpsSamples.push(dt);
  const now = performance.now();
  if (now - lastPerfCheck > 2000 && fpsSamples.length > 15) {
    const avgDt = fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length;
    fpsSamples = [];
    lastPerfCheck = now;
    if (1 / Math.max(avgDt, 0.0001) < 46 && dprCap > 1.0) {
      dprCap = Math.max(1.0, dprCap - 0.25);
      renderer.setPixelRatio(dprCap);
      post.resize(window.innerWidth, window.innerHeight, dprCap);
    }
  }
}

updateLightingAndAtmosphere(0.0, 0.0, player.pos);
animate();

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(dprCap);
  renderer.setSize(w, h);
  post.resize(w, h, dprCap);
});

window.__K2__ = {
  getState: () => ({
    started,
    x: Number(player.pos.x.toFixed(1)),
    y: Number(player.pos.y.toFixed(1)),
    z: Number(player.pos.z.toFixed(1)),
    groundY: Number(getTerrainHeight(player.pos.x, player.pos.z).toFixed(1)),
    s: Number(player.getRouteS().toFixed(1)),
    totalS: Number(ROUTE_TOTAL_LENGTH.toFixed(1)),
    alt: Math.round(clamp(ALT_START + (player.pos.y / SUMMIT_Y) * ALT_RANGE, ALT_START, ALT_SUMMIT)),
    dawn: Number(smoothedDawn.toFixed(3)),
    thirdPerson: player.isThirdPerson(),
    isClipped: player.isClipped(),
    isBracing: player.isBracing(),
    isResting: player.isResting(),
    fatigue: Number(player.getFatigue().toFixed(2)),
    gustStrength: Number(gustStrength.toFixed(2)),
    visorFrost: Number(visorFrost.toFixed(2)),
    subtitle: subtitleBox.classList.contains('is-visible') ? subtitleText.textContent : null,
    cutscene: cutscenes.getActiveName(),
    letterboxScale: getComputedStyle(document.documentElement).getPropertyValue('--letterbox-scale').trim(),
    endingVisible: endingCard.classList.contains('is-visible'),
    warmthActive: audio.isWarmthActive(),
    warmthAvailable: audio.isWarmthFileAvailable(),
    warmthTime: Number(audio.getWarmthTime().toFixed(2)),
    dreitonActive: audio.isDreitonActive(),
    dreitonAvailable: audio.isDreitonFileAvailable(),
    dreitonTime: Number(audio.getDreitonTime().toFixed(2)),
    cloudBelt: Number(smoothedCloudBelt.toFixed(3)),
    fogDensity: Number(scene.fog.density.toFixed(5)),
    postFallExhaustion: Number(player.getPostFallExhaustion().toFixed(2)),
    devMenuOpen,
    hudHidden: hud.classList.contains('is-hidden'),
    title: document.title,
  }),
  getSceneStats: () => {
    let meshes = 0; let instanced = 0; let instancesTotal = 0; let points = 0; let lines = 0;
    scene.traverse((obj) => {
      if (obj.isInstancedMesh) { instanced++; instancesTotal += obj.count; }
      else if (obj.isMesh) meshes++;
      else if (obj.isPoints) points++;
      else if (obj.isLine) lines++;
    });
    return { meshes, instanced, instancesTotal, points, lines, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
  },
  getHeight: getTerrainHeight,
  toggleDevMenu: (open) => setDevMenuOpen(open ?? !devMenuOpen),
  toggleCamera: () => player.toggleCamera(),
  triggerStory: (id) => {
    const entry = STORY_MONOLOGUES.find((m) => m.id === id);
    if (!entry) return;
    dismissIntroUI(true);
    audio.unlock();
    cutscenes.resetAll();
    player.setCutsceneLocked(false);
    player.teleportToRouteS(entry.teleportS, false);
    playedMonologues.delete(entry.id);
    triggerMonologue(entry);
  },
  triggerGust: (dur = 9.0) => triggerWindGustNow(dur),
  setFrost: (v) => { visorFrost = clamp(v, 0, 0.86); },
  wipeVisor: () => triggerVisorWipe(),
  setResting: (f) => { dismissIntroUI(true); player.setResting(f); },
  beginFromIntro,
  startOpeningNow: (tSec = 0) => {
    dismissIntroUI(false); audio.unlock(); clearMonologue();
    player.teleportToRouteS(0, false); cutscenes.startOpening(player.pos); cutscenes._forceTime(tSec); player.setCutsceneLocked(true);
  },
  jumpToRegretMinus20: () => devBtnRegret.click(),
  jumpToWarmthMinus20: () => devBtnWarmth.click(),
  triggerRegretNow: (tSec = 0) => {
    dismissIntroUI(true); audio.unlock(); clearMonologue();
    player.teleportToRouteS(REGRET_TRIGGER_S, false); cutscenes.startRegret(player.pos); cutscenes._forceTime(tSec); player.setCutsceneLocked(true);
  },
  triggerSeracNow: (tSec = 0) => {
    dismissIntroUI(true); audio.unlock(); clearMonologue();
    player.teleportToRouteS(SERAC_TRIGGER_S, false); cutscenes.startSerac(player.pos); cutscenes._forceTime(tSec); player.setCutsceneLocked(true);
  },
  triggerAcceptanceNow: (tSec = 0) => {
    dismissIntroUI(true); audio.unlock(); clearMonologue();
    if (!audio.isWarmthActive()) audio._forceTriggerWarmth(false);
    player.teleportToRouteS(ROUTE_TOTAL_LENGTH - 6, true); forcedDawn = 1.0; smoothedDawn = 1.0;
    cutscenes.startAcceptance(player.pos); cutscenes._forceTime(tSec); player.setCutsceneLocked(true);
  },
  triggerEndingNow: (tSec = 5.5) => {
    dismissIntroUI(true); audio.unlock(); clearMonologue();
    if (!audio.isWarmthActive()) audio._forceTriggerWarmth(false);
    player.teleportToRouteS(ROUTE_TOTAL_LENGTH - 6, true); forcedDawn = 1.0; smoothedDawn = 1.0;
    cutscenes.startEndingFloat(player.pos); cutscenes._forceTime(tSec); player.setCutsceneLocked(true);
  },
  dismissEnding: () => {
    const res = cutscenes.dismissEnding();
    player.setCutsceneLocked(false);
    if (res) player.setYawPitch(res.yaw, res.pitch);
    hud.classList.remove('is-hidden');
  },
  jumpToKey: (digit) => {
    dismissIntroUI(true); audio.unlock(); cutscenes.resetAll(); clearMonologue(); player.setCutsceneLocked(false);
    if (digit === 1) player.teleportToRouteS(0, false);
    else if (digit === 2) player.teleportToRouteS(LANDMARK_S.black_pyramid_base, false);
    else if (digit === 3) player.teleportToRouteS(LANDMARK_S.camp3, false);
    else if (digit === 4) player.teleportToRouteS(LANDMARK_S.camp4, false);
    else if (digit === 5) player.teleportToRouteS(LANDMARK_S.bottleneck_entry, false);
    else if (digit === 9) player.teleportToRouteS(WARMTH_TRIGGER_S, true);
    else if (digit === 0) player.teleportToRouteS(ROUTE_TOTAL_LENGTH - 8, false);
  },
  setFreeCam: (cx, cy, cz, tx, ty, tz, showClimber = null) => player.setFreeCam(cx, cy, cz, tx, ty, tz, showClimber),
  setYawPitch: (yaw, pitch) => player.setYawPitch(yaw, pitch),
  getCameraInfo: () => player.getCameraInfo(),
  getJointDebug: () => climberRig.getJointDebug(),
  triggerStumble: (dir = 1) => climberRig.triggerStumble(dir),
  getAudioDiagnostics: () => audio.getDiagnostics(),
  simulateAudioPause: () => audio._simulateDeckPause(),
  simulateCtxSuspend: () => audio._simulateCtxSuspend(),
  triggerWarmthNow: () => { audio.unlock(); return audio._forceTriggerWarmth(true); },
  jumpToNearfallMinus20: () => devBtnNearfall.click(),
  jumpToDreitonMinus20: () => devBtnDreiton.click(),
  triggerNearfallNow: (tSec = 0) => {
    dismissIntroUI(true); audio.unlock(); clearMonologue();
    player.teleportToRouteS(NEARFALL_TRIGGER_S, false);
    smoothedCloudBelt = getCloudBeltDensity(NEARFALL_TRIGGER_S);
    cutscenes.startNearfall(player.pos); cutscenes._forceTime(tSec); player.setCutsceneLocked(true);
  },
  triggerDreitonNow: () => { audio.unlock(); return audio._forceTriggerDreiton(true); },
  simulateDreitonPause: () => audio._simulateDreitonPause(),
  getLandmarks: () => ({
    ...LANDMARK_S,
    warmthTriggerS: WARMTH_TRIGGER_S,
    dreitonTriggerS: DREITON_TRIGGER_S,
    nearfallTriggerS: NEARFALL_TRIGGER_S,
    cloudBeltStartS: CLOUD_BELT_START_S,
    cloudBeltEndS: CLOUD_BELT_END_S,
  }),
  toggleClip: () => player.tryToggleRopeClip(),
  dismissIntro: dismissIntroUI,
};
