import { DREITON_TRIGGER_S, WARMTH_TRIGGER_S } from '../world/route.js';

export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let windGain = null;
  let musicGain = null;
  let dreitonGain = null;
  let whistleFilter = null;
  let rumbleFilter = null;

  let initialized = false;
  let muted = false;
  let warmthTriggered = false;
  let warmthAvailable = null;
  let dreitonTriggered = false;
  let dreitonPlaying = false;
  let dreitonAvailable = null;
  let dreitonFadeTimer = null;
  let dreitonSeq = 0;
  let usingFallbackPad = false;
  let fallbackPad = null;
  let triggerSeq = 0;

  const decks = [];
  let activeDeckIdx = 0;
  let loopCrossfading = false;
  const dreitonDecks = [];
  let activeDreitonIdx = 0;
  let dreitonCrossfading = false;

  const WIND_FADEOUT_SEC = 4.5;
  const DREITON_FADEIN_SEC = 5.0;
  const DREITON_FADEOUT_SEC = 4.0;
  const LOOP_XFADE_SEC = 6.0;

  // Audio-device disconnect recovery state (Bluetooth -> MacBook speakers)
  let pendingResume = false;
  let listenersAttached = false;
  let recoveryTimers = [];
  let recoveryEvents = 0;
  let pauseEventCount = 0;
  let lastRecoveryReason = null;
  let lastPlayError = null;

  let nextGustTime = 9.0;
  let nextGearTime = 11.0;
  let windBoost = 1.0;

  function clearRecoveryTimers() {
    for (const id of recoveryTimers) window.clearTimeout(id);
    recoveryTimers = [];
  }

  function safePauseDeck(deck) {
    if (!deck) return;
    deck.expectedPause = true;
    deck.el.pause();
  }

  function resumeAudio(reason = 'manual') {
    if (!initialized || !ctx) return false;
    lastRecoveryReason = reason;
    let attempted = false;

    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      attempted = true;
      ctx.resume().then(() => {
        if (!muted && masterGain) {
          masterGain.gain.setTargetAtTime(0.85, ctx.currentTime, 0.06);
        }
        if (!warmthTriggered && windGain) {
          windGain.gain.setTargetAtTime(0.42, ctx.currentTime, 0.25);
        }
        recoveryEvents++;
      }).catch(() => {
        pendingResume = true;
      });
    }

    if (warmthTriggered && !usingFallbackPad && decks.length > 0 && !muted) {
      const targetDecks = loopCrossfading ? decks : [decks[activeDeckIdx]];
      for (const deck of targetDecks) {
        if (deck && deck.el.paused && !deck.el.ended && !deck.expectedPause) {
          attempted = true;
          musicGain.gain.setTargetAtTime(0.86, ctx.currentTime, 0.12);
          deck.el.play().then(() => {
            pendingResume = false;
            lastPlayError = null;
            recoveryEvents++;
          }).catch((err) => {
            lastPlayError = err ? String(err.name || err.message || err) : 'play-rejected';
            pendingResume = true;
          });
        }
      }
    }

    if (dreitonPlaying && dreitonDecks.length > 0 && !muted) {
      const targetDecks = dreitonCrossfading ? dreitonDecks : [dreitonDecks[activeDreitonIdx]];
      for (const deck of targetDecks) {
        if (deck && deck.el.paused && !deck.el.ended && !deck.expectedPause) {
          attempted = true;
          if (!warmthTriggered) dreitonGain.gain.setTargetAtTime(0.76, ctx.currentTime, 0.25);
          deck.el.play().then(() => {
            pendingResume = false;
            lastPlayError = null;
            recoveryEvents++;
          }).catch((err) => {
            lastPlayError = err ? String(err.name || err.message || err) : 'dreiton-play-rejected';
            pendingResume = true;
          });
        }
      }
    }

    return attempted;
  }

  function scheduleDeviceRecovery(reason) {
    if (!initialized || muted) return;
    clearRecoveryTimers();
    resumeAudio(reason);
    // macOS CoreAudio may take ~150-550ms to reroute to MacBook speakers after BT disconnect
    recoveryTimers.push(window.setTimeout(() => resumeAudio(`${reason}+180ms`), 180));
    recoveryTimers.push(window.setTimeout(() => resumeAudio(`${reason}+650ms`), 650));
  }

  function onDeviceChange() {
    scheduleDeviceRecovery('devicechange');
  }

  function onContextStateChange() {
    if (!ctx) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      scheduleDeviceRecovery(`ctx:${ctx.state}`);
    }
  }

  function onUserGestureFallback() {
    if (!initialized) return;
    const needCtx = ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted');
    const cur = decks[activeDeckIdx];
    const needDeck = warmthTriggered && !usingFallbackPad && cur && cur.el.paused && !cur.el.ended && !cur.expectedPause && !muted;
    const curD = dreitonDecks[activeDreitonIdx];
    const needDreiton = dreitonPlaying && curD && curD.el.paused && !curD.el.ended && !curD.expectedPause && !muted;
    if (pendingResume || needCtx || needDeck || needDreiton) {
      pendingResume = false;
      resumeAudio('gesture-fallback');
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'visible' && initialized && !muted) {
      scheduleDeviceRecovery('visibilitychange');
    }
  }

  function attachResilienceListeners() {
    if (listenersAttached) return;
    listenersAttached = true;
    if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
      navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
    }
    window.addEventListener('pointerdown', onUserGestureFallback, { passive: true, capture: true });
    window.addEventListener('keydown', onUserGestureFallback, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  function makeNoiseBuffer(type, seconds = 5.0) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      if (type === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
          b6 = white * 0.115926;
        }
      } else {
        let last = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          data[i] = (last + 0.02 * white) / 1.02;
          last = data[i];
          data[i] *= 1.45;
        }
      }
      const fadeLen = Math.floor(ctx.sampleRate * 0.08);
      for (let i = 0; i < fadeLen; i++) {
        const w = i / fadeLen;
        data[i] = data[i] * w + data[length - fadeLen + i] * (1 - w);
      }
    }
    return buf;
  }

  function buildWindBed() {
    windGain = ctx.createGain();
    windGain.gain.value = 0.0001;
    windGain.connect(masterGain);

    const pinkSrc = ctx.createBufferSource();
    pinkSrc.buffer = makeNoiseBuffer('pink', 5.0);
    pinkSrc.loop = true;

    whistleFilter = ctx.createBiquadFilter();
    whistleFilter.type = 'bandpass';
    whistleFilter.frequency.value = 500;
    whistleFilter.Q.value = 1.65;

    const pinkLevel = ctx.createGain();
    pinkLevel.gain.value = 0.56;

    const whistleLfo = ctx.createOscillator();
    whistleLfo.frequency.value = 0.09;
    const whistleDepth = ctx.createGain();
    whistleDepth.gain.value = 250;
    whistleLfo.connect(whistleDepth);
    whistleDepth.connect(whistleFilter.frequency);
    whistleLfo.start();

    pinkSrc.connect(whistleFilter);
    whistleFilter.connect(pinkLevel);
    pinkLevel.connect(windGain);
    pinkSrc.start();

    const brownSrc = ctx.createBufferSource();
    brownSrc.buffer = makeNoiseBuffer('brown', 5.0);
    brownSrc.loop = true;

    rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 200;

    const brownLevel = ctx.createGain();
    brownLevel.gain.value = 0.44;

    const rumbleLfo = ctx.createOscillator();
    rumbleLfo.frequency.value = 0.065;
    const rumbleDepth = ctx.createGain();
    rumbleDepth.gain.value = 70;
    rumbleLfo.connect(rumbleDepth);
    rumbleDepth.connect(rumbleFilter.frequency);
    rumbleLfo.start();

    brownSrc.connect(rumbleFilter);
    rumbleFilter.connect(brownLevel);
    brownLevel.connect(windGain);
    brownSrc.start();

    windGain.gain.setTargetAtTime(0.42, ctx.currentTime, 0.9);
  }

  function createReverbImpulse(duration = 4.5, decay = 2.5) {
    const len = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return impulse;
  }

  function startFallbackPad() {
    if (fallbackPad) return;
    usingFallbackPad = true;
    const padBus = ctx.createGain();
    padBus.gain.value = 0.52;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 400;
    lp.Q.value = 0.7;

    const convolver = ctx.createConvolver();
    convolver.buffer = createReverbImpulse(4.5, 2.5);

    const wet = ctx.createGain();
    wet.gain.value = 0.58;
    const dry = ctx.createGain();
    dry.gain.value = 0.48;

    padBus.connect(lp);
    lp.connect(dry);
    lp.connect(convolver);
    convolver.connect(wet);
    dry.connect(musicGain);
    wet.connect(musicGain);

    lp.frequency.linearRampToValueAtTime(1650, ctx.currentTime + 55);

    const chords = [
      [174.61, 220.0, 261.63, 329.63, 392.0],
      [146.83, 220.0, 261.63, 329.63, 440.0],
      [116.54, 174.61, 220.0, 293.66, 349.23],
      [130.81, 196.0, 261.63, 293.66, 392.0],
    ];

    const oscs = [];
    for (let i = 0; i < chords[0].length; i++) {
      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.value = chords[0][i];
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = i === 0 ? 0.14 : 0.055;
        osc.connect(g);
        g.connect(padBus);
        osc.start();
        oscs.push({ osc, voice: i });
      }
    }

    let chordIdx = 0;
    const timer = window.setInterval(() => {
      if (!ctx || ctx.state === 'closed') {
        window.clearInterval(timer);
        return;
      }
      chordIdx = (chordIdx + 1) % chords.length;
      const next = chords[chordIdx];
      const now = ctx.currentTime;
      for (const entry of oscs) {
        entry.osc.frequency.setTargetAtTime(next[entry.voice], now, 2.6);
      }
    }, 10500);

    fallbackPad = { timer, oscs, padBus };
  }

  function stopFallbackPad() {
    if (!fallbackPad) return;
    window.clearInterval(fallbackPad.timer);
    for (const entry of fallbackPad.oscs) {
      try { entry.osc.stop(); entry.osc.disconnect(); } catch {}
    }
    try { fallbackPad.padBus.disconnect(); } catch {}
    fallbackPad = null;
    usingFallbackPad = false;
  }

  function createTrackDeck(url, targetBus, deckIdx, isDreiton = false) {
    const el = new Audio(url);
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    el.loop = false;
    const gain = ctx.createGain();
    gain.gain.value = 0.0;
    const src = ctx.createMediaElementSource(el);
    src.connect(gain);
    gain.connect(targetBus);
    const deck = { el, gain, src, expectedPause: false, idx: deckIdx, isDreiton };

    // Auto-resume playback if OS pauses mid-climb (e.g. Bluetooth disconnect)
    el.addEventListener('pause', () => {
      pauseEventCount++;
      if (deck.expectedPause || muted || el.ended) return;
      if (isDreiton) {
        if (!dreitonPlaying) return;
        const isCurrent = deckIdx === activeDreitonIdx || dreitonCrossfading;
        if (isCurrent) scheduleDeviceRecovery('dreiton:pause');
      } else {
        if (!warmthTriggered || usingFallbackPad) return;
        const isCurrent = deckIdx === activeDeckIdx || loopCrossfading;
        if (isCurrent) scheduleDeviceRecovery('audio:pause');
      }
    });

    el.addEventListener('playing', () => {
      deck.expectedPause = false;
      pendingResume = false;
      lastPlayError = null;
      if (!isDreiton && usingFallbackPad) stopFallbackPad();
    });

    return deck;
  }

  function createWarmthDeck(deckIdx) {
    return createTrackDeck('/warmth.mp3', musicGain, deckIdx, false);
  }

  async function checkFileAvailability(url, cached) {
    if (cached !== null) return cached;
    try {
      const res = await fetch(url, { method: 'HEAD' });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !ct.includes('text/html')) return true;
    } catch {}
    return false;
  }

  async function checkWarmthAvailability() {
    warmthAvailable = await checkFileAvailability('/warmth.mp3', warmthAvailable);
    return warmthAvailable;
  }

  async function checkDreitonAvailability() {
    dreitonAvailable = await checkFileAvailability('/dreiton.mp3', dreitonAvailable);
    return dreitonAvailable;
  }

  function fadeOutDreiton(durationSec = DREITON_FADEOUT_SEC) {
    if (!ctx || !dreitonGain || dreitonDecks.length === 0) return;
    if (dreitonFadeTimer) {
      window.clearTimeout(dreitonFadeTimer);
      dreitonFadeTimer = null;
    }
    dreitonPlaying = false;
    const now = ctx.currentTime;
    dreitonGain.gain.cancelScheduledValues(now);
    dreitonGain.gain.setValueAtTime(Math.max(0.0001, dreitonGain.gain.value), now);
    dreitonGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
    dreitonFadeTimer = window.setTimeout(() => {
      dreitonFadeTimer = null;
      for (const d of dreitonDecks) {
        safePauseDeck(d);
        d.el.currentTime = 0;
      }
    }, Math.ceil((durationSec + 0.15) * 1000));
  }

  async function triggerDreiton(restart = false) {
    if ((dreitonTriggered && !restart) || warmthTriggered || !initialized || !ctx) return;
    const mySeq = ++dreitonSeq;
    dreitonTriggered = true;
    dreitonCrossfading = false;
    if (dreitonFadeTimer) {
      window.clearTimeout(dreitonFadeTimer);
      dreitonFadeTimer = null;
    }

    const hasFile = await checkDreitonAvailability();
    if (mySeq !== dreitonSeq || warmthTriggered) return;
    if (!hasFile) return;

    try {
      if (dreitonDecks.length === 0) {
        dreitonDecks.push(
          createTrackDeck('/dreiton.mp3', dreitonGain, 0, true),
          createTrackDeck('/dreiton.mp3', dreitonGain, 1, true)
        );
      }
      safePauseDeck(dreitonDecks[0]);
      safePauseDeck(dreitonDecks[1]);
      dreitonDecks[0].el.currentTime = 0;
      dreitonDecks[1].el.currentTime = 0;
      dreitonDecks[0].gain.gain.cancelScheduledValues(ctx.currentTime);
      dreitonDecks[1].gain.gain.cancelScheduledValues(ctx.currentTime);
      dreitonDecks[0].gain.gain.setValueAtTime(1.0, ctx.currentTime);
      dreitonDecks[1].gain.gain.setValueAtTime(0.0, ctx.currentTime);
      activeDreitonIdx = 0;

      dreitonGain.gain.cancelScheduledValues(ctx.currentTime);
      dreitonGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      dreitonPlaying = true;
      const p = dreitonDecks[0].el.play();
      if (p && typeof p.then === 'function') await p;
      if (mySeq !== dreitonSeq || warmthTriggered) return;
      dreitonDecks[0].expectedPause = false;
      // Smooth 5.0-second fade-in as player emerges onto The Shoulder overlooking cloud sea
      dreitonGain.gain.linearRampToValueAtTime(0.76, ctx.currentTime + DREITON_FADEIN_SEC);
    } catch (err) {
      if (mySeq !== dreitonSeq) return;
      if (err && err.name === 'AbortError') return;
      lastPlayError = err ? String(err.name || err.message || err) : 'dreiton-play-failed';
    }
  }

  async function triggerWarmth(restart = false) {
    if ((warmthTriggered && !restart) || !initialized || !ctx) return;
    const mySeq = ++triggerSeq;
    warmthTriggered = true;
    loopCrossfading = false;

    const now = ctx.currentTime;
    // Smoothly fade out dreiton.mp3 over 4.0 seconds as warmth.mp3 starts from 0:00!
    if (dreitonPlaying || dreitonDecks.some((d) => !d.el.paused)) {
      fadeOutDreiton(DREITON_FADEOUT_SEC);
    }
    if (windGain) {
      windGain.gain.cancelScheduledValues(now);
      windGain.gain.setValueAtTime(Math.max(0.001, windGain.gain.value), now);
      windGain.gain.linearRampToValueAtTime(0.0001, now + WIND_FADEOUT_SEC);
    }

    const hasFile = await checkWarmthAvailability();
    if (mySeq !== triggerSeq) return;
    if (hasFile) {
      try {
        if (decks.length === 0) {
          decks.push(createWarmthDeck(0), createWarmthDeck(1));
          decks[0].el.addEventListener('error', () => {
            if (decks[0].el.error) startFallbackPad();
          }, { once: true });
        }
        stopFallbackPad();
        safePauseDeck(decks[0]);
        safePauseDeck(decks[1]);
        decks[0].el.currentTime = 0;
        decks[1].el.currentTime = 0;
        decks[0].gain.gain.cancelScheduledValues(ctx.currentTime);
        decks[1].gain.gain.cancelScheduledValues(ctx.currentTime);
        decks[0].gain.gain.setValueAtTime(1.0, ctx.currentTime);
        decks[1].gain.gain.setValueAtTime(0.0, ctx.currentTime);
        activeDeckIdx = 0;

        musicGain.gain.cancelScheduledValues(ctx.currentTime);
        musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);
        // Clear expectedPause strictly once play() initiates so queued prior pause events don't race
        const p = decks[0].el.play();
        if (p && typeof p.then === 'function') {
          await p;
        }
        if (mySeq !== triggerSeq) return;
        decks[0].expectedPause = false;
        musicGain.gain.linearRampToValueAtTime(0.86, ctx.currentTime + 0.85);
        return;
      } catch (err) {
        if (mySeq !== triggerSeq) return;
        // AbortError happens if another play()/pause() superseded this call — never latch fallback pad!
        if (err && err.name === 'AbortError') return;
        lastPlayError = err ? String(err.name || err.message || err) : 'play-failed';
      }
    }

    if (mySeq !== triggerSeq) return;
    musicGain.gain.cancelScheduledValues(ctx.currentTime);
    musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    startFallbackPad();
    musicGain.gain.linearRampToValueAtTime(0.76, ctx.currentTime + 2.5);
  }

  function updateDeckPoolLoop(pool, activeIdxRef, isCrossfadingRef, onSwap) {
    if (pool.length < 2 || isCrossfadingRef.val) return;
    const cur = pool[activeIdxRef.val];
    const nextIdx = 1 - activeIdxRef.val;
    const nxt = pool[nextIdx];
    if (!cur.el.duration || !Number.isFinite(cur.el.duration)) return;
    if (cur.el.currentTime >= cur.el.duration - LOOP_XFADE_SEC) {
      isCrossfadingRef.val = true;
      const now = ctx.currentTime;
      nxt.el.currentTime = 0;
      nxt.gain.gain.cancelScheduledValues(now);
      cur.gain.gain.cancelScheduledValues(now);
      nxt.gain.gain.setValueAtTime(0.0001, now);
      cur.gain.gain.setValueAtTime(1.0, now);
      nxt.expectedPause = false;
      nxt.el.play().then(() => {
        const t = ctx.currentTime;
        nxt.gain.gain.linearRampToValueAtTime(1.0, t + LOOP_XFADE_SEC);
        cur.gain.gain.linearRampToValueAtTime(0.0001, t + LOOP_XFADE_SEC);
        window.setTimeout(() => {
          safePauseDeck(cur);
          cur.el.currentTime = 0;
          onSwap(nextIdx);
        }, (LOOP_XFADE_SEC + 0.3) * 1000);
      }).catch(() => {
        isCrossfadingRef.val = false;
      });
    }
  }

  function updateSeamlessLoop() {
    if (warmthTriggered && !usingFallbackPad && decks.length >= 2 && !loopCrossfading) {
      const xf = { val: loopCrossfading };
      updateDeckPoolLoop(decks, { val: activeDeckIdx }, xf, (idx) => {
        activeDeckIdx = idx;
        loopCrossfading = false;
      });
      loopCrossfading = xf.val;
    }
    if (dreitonPlaying && dreitonDecks.length >= 2 && !dreitonCrossfading) {
      const xf = { val: dreitonCrossfading };
      updateDeckPoolLoop(dreitonDecks, { val: activeDreitonIdx }, xf, (idx) => {
        activeDreitonIdx = idx;
        dreitonCrossfading = false;
      });
      dreitonCrossfading = xf.val;
    }
  }

  function unlock() {
    attachResilienceListeners();
    if (initialized) {
      resumeAudio('unlock');
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    ctx.addEventListener('statechange', onContextStateChange);
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0.0001 : 0.85;
    masterGain.connect(ctx.destination);

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.0001;
    musicGain.connect(masterGain);

    dreitonGain = ctx.createGain();
    dreitonGain.gain.value = 0.0001;
    dreitonGain.connect(masterGain);

    buildWindBed();
    checkWarmthAvailability();
    checkDreitonAvailability();
    initialized = true;
  }

  function playFootstep(surface = 'snow', intensity = 1.0) {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dur = surface === 'snow' ? 0.24 : surface === 'ice' ? 0.13 : 0.095;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = surface === 'snow'
        ? Math.pow(Math.sin(t * Math.PI), 1.35) * (0.62 + 0.38 * Math.sin(t * 26.0))
        : surface === 'ice'
          ? Math.exp(-t * 16.0) + Math.exp(-Math.max(0, t - 0.26) * 24.0) * 0.55
          : Math.exp(-t * 14.0);
      d[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    if (surface === 'snow') {
      filter.type = 'bandpass';
      filter.frequency.value = 1040 + Math.random() * 340;
      filter.Q.value = 0.85;
      g.gain.value = 0.16 * intensity;
      // Soft compacted snow heel thump
      const thump = ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(108, now);
      thump.frequency.exponentialRampToValueAtTime(48, now + 0.09);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.065 * intensity, now);
      tg.gain.exponentialRampToValueAtTime(0.0005, now + 0.10);
      thump.connect(tg);
      tg.connect(masterGain);
      thump.start(now);
      thump.stop(now + 0.11);
    } else if (surface === 'ice') {
      filter.type = 'highpass';
      filter.frequency.value = 2350 + Math.random() * 820;
      g.gain.value = 0.15 * intensity;
      // Crisp steel crampon prong bite ping on hard blue glacier ice!
      const ping = ctx.createOscillator();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(2800 + Math.random() * 650, now);
      ping.frequency.exponentialRampToValueAtTime(1400, now + 0.048);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.042 * intensity, now);
      pg.gain.exponentialRampToValueAtTime(0.0005, now + 0.055);
      ping.connect(pg);
      pg.connect(masterGain);
      ping.start(now);
      ping.stop(now + 0.06);
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = 820 + Math.random() * 260;
      filter.Q.value = 1.4;
      g.gain.value = 0.13 * intensity;
    }
    src.connect(filter);
    filter.connect(g);
    g.connect(masterGain);
    src.start(now);
  }

  function playIceAxePlant(surface = 'ice') {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(surface === 'rock' ? 240 : 145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.17, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(og);
    og.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
    playFootstep(surface === 'snow' ? 'ice' : surface, 0.85);
  }

  function playGearCreak() {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const f = 1480 + Math.random() * 680;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.055);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.024, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.065);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  function playDistantGust(progress) {
    if (!initialized || !ctx || muted || ctx.state !== 'running' || warmthTriggered) return;
    const now = ctx.currentTime;
    const dur = 3.6 + Math.random() * 2.2;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer('pink', dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(280 + progress * 220, now);
    bp.frequency.exponentialRampToValueAtTime(720 + progress * 280, now + dur * 0.42);
    bp.frequency.exponentialRampToValueAtTime(240, now + dur);
    bp.Q.value = 1.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.11 + progress * 0.08, now + dur * 0.45);
    g.gain.linearRampToValueAtTime(0.0005, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(masterGain);
    src.start(now);
  }

  // Crisp metallic aluminum carabiner snap + resonant latch ring!
  function playCarabinerClink(clippingIn = true) {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Bright dual metallic overtone ping
    const freqs = clippingIn ? [2420, 3890, 5620] : [2080, 3320, 4880];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.008);
      osc.frequency.exponentialRampToValueAtTime(f * 0.94, now + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + idx * 0.008);
      g.gain.linearRampToValueAtTime(0.09 / (idx + 1), now + idx * 0.008 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now + idx * 0.008);
      osc.stop(now + 0.17);
    });

    // Tight mechanical spring gate click
    const len = Math.floor(ctx.sampleRate * 0.032);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-(i / len) * 24);
    }
    const click = ctx.createBufferSource();
    click.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = clippingIn ? 3400 : 2700;
    hp.Q.value = 3.2;
    const cg = ctx.createGain();
    cg.gain.value = 0.22;
    click.connect(hp);
    hp.connect(cg);
    cg.connect(masterGain);
    click.start(now + (clippingIn ? 0.025 : 0.0));
  }

  // Deep visceral double-thump (lub-dub) heartbeat for the Regret cutscene!
  function playHeartbeat(intensity = 0.85) {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const beat = (offset, peakFreq, vol) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(peakFreq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(36, now + offset + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.linearRampToValueAtTime(vol * intensity, now + offset + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.17);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    };
    beat(0.0, 74, 0.36);
    beat(0.19, 64, 0.24);
  }

  // Organic filtered-noise high-altitude breathing (heavier during Sprint & trembling gasps in Regret!)
  function playBreath(isGasp = false, intensity = 0.5) {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dur = isGasp ? 0.92 : 0.72;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = isGasp
        ? (t < 0.35 ? Math.pow(t / 0.35, 1.5) : Math.pow(1 - (t - 0.35) / 0.65, 1.8))
        : Math.sin(t * Math.PI);
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isGasp ? 980 : 620, now);
    bp.frequency.exponentialRampToValueAtTime(isGasp ? 420 : 340, now + dur);
    bp.Q.value = isGasp ? 1.5 : 1.1;
    const g = ctx.createGain();
    g.gain.value = (isGasp ? 0.14 : 0.085) * intensity;
    src.connect(bp);
    bp.connect(g);
    g.connect(masterGain);
    src.start(now);
  }

  // Deep visceral glacial ice-groan & crevasse fracture rumble echoing overhead in Bottleneck!
  function playIceGroan(intensity = 0.9) {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dur = 4.8;

    // Low creaking sub-bass bending resonance
    const sub = ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(58, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + dur * 0.72);
    sub.frequency.exponentialRampToValueAtTime(28, now + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(160, now);
    lp.frequency.exponentialRampToValueAtTime(310, now + 1.6);
    lp.frequency.exponentialRampToValueAtTime(85, now + dur);
    lp.Q.value = 3.8;

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.24 * intensity, now + 0.55);
    sg.gain.setValueAtTime(0.20 * intensity, now + 2.4);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    sub.connect(lp);
    lp.connect(sg);
    sg.connect(masterGain);
    sub.start(now);
    sub.stop(now + dur + 0.05);

    // High crystalline shear crackle
    const crackDur = 1.6;
    const len = Math.floor(ctx.sampleRate * crackDur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const burst = Math.random() > 0.996 ? 1.0 : 0.08;
      d[i] = (Math.random() * 2 - 1) * burst * Math.pow(1 - t, 0.8);
    }
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 1.6;
    const cg = ctx.createGain();
    cg.gain.value = 0.22 * intensity;
    crackSrc.connect(bp);
    bp.connect(cg);
    cg.connect(masterGain);
    crackSrc.start(now + 0.85);
  }

  // Tactile insulated-glove wipe sweeping across frosted polycarbonate ski goggles!
  function playVisorWipe() {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dur = 0.48;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer('pink', dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1180, now);
    bp.frequency.exponentialRampToValueAtTime(2480, now + 0.20);
    bp.frequency.exponentialRampToValueAtTime(920, now + dur);
    bp.Q.value = 2.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(masterGain);
    src.start(now);
  }

  // Distant deep glacier / avalanche rumble echoing across the dark valley below!
  function playAvalancheRumble(intensity = 0.75) {
    if (!initialized || !ctx || muted || ctx.state !== 'running' || warmthTriggered) return;
    const now = ctx.currentTime;
    const dur = 6.2 + Math.random() * 2.2;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer('brown', dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(75, now);
    lp.frequency.exponentialRampToValueAtTime(155, now + 1.4);
    lp.frequency.exponentialRampToValueAtTime(56, now + dur);
    lp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.22 * intensity, now + 1.1);
    g.gain.setValueAtTime(0.16 * intensity, now + 2.6);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    src.connect(lp);
    lp.connect(g);
    g.connect(masterGain);
    src.start(now);
  }

  let gustStrength = 0.0;
  let nextRumbleTime = 14.0;

  function setGustStrength(strength = 0.0) {
    gustStrength = strength;
  }

  function setWindBoost(factor = 1.0) {
    windBoost = factor;
  }

  // Sharp snow cornice shear crack & tumbling slab burst for Near-Fall cutscene
  function playCorniceCrack() {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.55);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const crack = t < 0.08 ? Math.exp(-t * 32.0) * 1.4 : Math.exp(-(t - 0.08) * 5.2) * (0.45 + 0.55 * Math.sin(t * 90));
      d[i] = (Math.random() * 2 - 1) * crack;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.48);
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.value = 0.36;
    src.connect(bp);
    bp.connect(g);
    g.connect(masterGain);
    src.start(now);
    // Low sub snow-slab drop thud
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.32);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.32, now);
    sg.gain.exponentialRampToValueAtTime(0.0005, now + 0.36);
    sub.connect(sg);
    sg.connect(masterGain);
    sub.start(now);
    sub.stop(now + 0.38);
  }

  // Strained nylon climbing-rope fiber tension creak on catch & swing
  function playRopeCreak(intensity = 0.9) {
    if (!initialized || !ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dur = 0.85;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(118, now + dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 540;
    bp.Q.value = 4.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14 * intensity, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(bp);
    bp.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  function update(dt, routeS, progress, nearFixedRope, dawn = 0, cloudBelt = 0) {
    if (!initialized || !ctx) return;

    if (!warmthTriggered && windGain) {
      // Gently duck raw wind roar while dreiton.mp3 plays so boot crunch & breathing blend cleanly!
      const musicDuck = dreitonPlaying ? 0.38 : 1.0;
      const baseWind = (0.34 + Math.min(0.26, progress * 0.28) + cloudBelt * 0.34) * windBoost + gustStrength * (0.42 + cloudBelt * 0.24);
      const targetWind = Math.min(0.98, baseWind * musicDuck);
      windGain.gain.setTargetAtTime(targetWind, ctx.currentTime, 0.35);
      if (whistleFilter) {
        whistleFilter.frequency.setTargetAtTime(440 + progress * 340 + (windBoost - 1) * 260 + gustStrength * 520 + cloudBelt * 240, ctx.currentTime, 0.30);
      }

      nextGustTime -= dt;
      if (nextGustTime <= 0) {
        nextGustTime = cloudBelt > 0.35 ? (5.5 + Math.random() * 5.0) : (11 + Math.random() * 14);
        playDistantGust(progress + cloudBelt * 0.35);
      }

      if (dawn < 0.68) {
        nextRumbleTime -= dt;
        if (nextRumbleTime <= 0) {
          nextRumbleTime = 20 + Math.random() * 18;
          playAvalancheRumble(0.65 + (1 - dawn) * 0.35);
        }
      }

      if (nearFixedRope) {
        nextGearTime -= dt;
        if (nextGearTime <= 0) {
          nextGearTime = 7 + Math.random() * 9;
          playGearCreak();
        }
      }
    }

    if (!warmthTriggered && !dreitonTriggered && routeS >= DREITON_TRIGGER_S && routeS < WARMTH_TRIGGER_S) {
      triggerDreiton(false);
    }

    if (!warmthTriggered && routeS >= WARMTH_TRIGGER_S) {
      triggerWarmth(false);
    }

    updateSeamlessLoop();
  }

  function toggleMute() {
    muted = !muted;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0.0001 : 0.85, ctx.currentTime, 0.08);
    }
    return muted;
  }

  function resetTrack() {
    triggerSeq++;
    dreitonSeq++;
    if (dreitonFadeTimer) {
      window.clearTimeout(dreitonFadeTimer);
      dreitonFadeTimer = null;
    }
    warmthTriggered = false;
    dreitonTriggered = false;
    dreitonPlaying = false;
    loopCrossfading = false;
    dreitonCrossfading = false;
    pendingResume = false;
    clearRecoveryTimers();
    stopFallbackPad();
    for (const d of decks) {
      safePauseDeck(d);
      d.el.currentTime = 0;
      if (ctx) d.gain.gain.setValueAtTime(0, ctx.currentTime);
    }
    for (const d of dreitonDecks) {
      safePauseDeck(d);
      d.el.currentTime = 0;
      if (ctx) d.gain.gain.setValueAtTime(0, ctx.currentTime);
    }
    if (musicGain && ctx) {
      musicGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.35);
    }
    if (dreitonGain && ctx) {
      dreitonGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.35);
    }
    if (windGain && ctx) {
      windGain.gain.setTargetAtTime(0.42, ctx.currentTime, 0.8);
    }
  }

  return {
    unlock,
    update,
    playFootstep,
    playIceAxePlant,
    playGearCreak,
    playCarabinerClink,
    playCorniceCrack,
    playRopeCreak,
    playHeartbeat,
    playBreath,
    playIceGroan,
    playVisorWipe,
    playAvalancheRumble,
    setGustStrength,
    setWindBoost,
    toggleMute,
    resetTrack,
    getWarmthTime: () => (decks[activeDeckIdx]?.el?.currentTime || 0),
    getDreitonTime: () => (dreitonDecks[activeDreitonIdx]?.el?.currentTime || 0),
    isWarmthActive: () => warmthTriggered,
    isDreitonActive: () => dreitonPlaying,
    isWarmthFileAvailable: () => warmthAvailable,
    isDreitonFileAvailable: () => dreitonAvailable,
    isMuted: () => muted,
    getDiagnostics: () => {
      const cur = decks[activeDeckIdx];
      const curD = dreitonDecks[activeDreitonIdx];
      return {
        initialized,
        ctxState: ctx ? ctx.state : 'none',
        warmthTriggered,
        dreitonTriggered,
        dreitonPlaying,
        usingFallbackPad,
        muted,
        activeDeckIdx,
        deckPaused: cur?.el?.paused ?? null,
        deckEnded: cur?.el?.ended ?? null,
        deckReadyState: cur?.el?.readyState ?? null,
        deckTime: cur ? Number(cur.el.currentTime.toFixed(2)) : null,
        deckError: cur?.el?.error ? cur.el.error.code : null,
        deckExpectedPause: cur?.expectedPause ?? null,
        dreitonPaused: curD?.el?.paused ?? null,
        dreitonTime: curD ? Number(curD.el.currentTime.toFixed(2)) : null,
        dreitonExpectedPause: curD?.expectedPause ?? null,
        dreitonGain: dreitonGain ? Number(dreitonGain.gain.value.toFixed(3)) : null,
        musicGain: musicGain ? Number(musicGain.gain.value.toFixed(3)) : null,
        windGain: windGain ? Number(windGain.gain.value.toFixed(3)) : null,
        hasDeviceChangeListener: Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function'),
        listenersAttached,
        pendingResume,
        pauseEventCount,
        recoveryEvents,
        lastRecoveryReason,
        lastPlayError,
      };
    },
    _simulateDeckPause: () => {
      const cur = decks[activeDeckIdx];
      if (cur) cur.el.pause();
    },
    _simulateDreitonPause: () => {
      const curD = dreitonDecks[activeDreitonIdx];
      if (curD) curD.el.pause();
    },
    _simulateCtxSuspend: () => {
      if (ctx && typeof ctx.suspend === 'function') return ctx.suspend();
      return Promise.resolve();
    },
    _forceTriggerDreiton: (restart = true) => triggerDreiton(restart),
    _forceTriggerWarmth: (restart = true) => triggerWarmth(restart),
  };
}
