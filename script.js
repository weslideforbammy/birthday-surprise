(() => {
  'use strict';

  /* =====================================================
     CONFIG  (the stuff you'll actually edit)
     ===================================================== */

  // Blow detection tuning. Use ?debug on the URL to watch live values.
  const CONFIG = {
    fftSize: 1024,
    calibrationMs: 600,   // measure ambient noise first
    minRms: 0.08,         // absolute loudness floor
    rmsMultiplier: 4,     // threshold = ambient * this (never below minRms)
    minFlatness: 0.15,    // noise-like (blow) vs tonal (voice/music)
    minLowRatio: 0.5,     // share of energy below lowCutHz
    lowCutHz: 1000,
    topHz: 6000,
    flatLoHz: 80,
    flatHiHz: 2000,
    sustainMs: 250        // how long the blow must hold
  };

  // Put the audio file path here (e.g. 'music/song.mp3'). Empty = no music, toggle hidden.
  const MUSIC_SRC = 'Music/Happy Birthday (Orchestral Version).mp4';

  // Paragraphs are separated by a blank line. The LAST paragraph is styled as the handwritten signature.
  const LETTER_CONTENT = `My Princess,

Happy 18th birthday.

I remember the first time we met, how you lit up the mood, and how I knew, instantly, that you were someone extraordinary. Every day since then has only confirmed it.

You have this rare, beautiful way of making the world softer just by being in it. Your kindness isn't performative; it's woven into the quiet things you do. The way you remember the small details, the way you listen with your whole heart.
We're still getting know each other and I want to continue learning more about you. I know this might be a small gesture but I wanted to make something special for your birthday even though I'm a few days late. I really do hope that you cherish and enojoy this little gift that I made for you!

18 suits you. This year, I hope you feel how deeply cherished you are. Not just today, but every ordinary day and every milestone in between.

I'm so proud of the person you are. I'm so grateful you let me witness it. And I'm so hopelessly, falling for you.

With all my heart,
-Bam`;

  /* =====================================================
     Helpers
     ===================================================== */
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  const rand = (a, b) => a + Math.random() * (b - a);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const haptic = (pattern) => { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (_) {} };

  const ui = {
    cakeScreen: $('cake-screen'),
    letterScreen: $('letter-screen'),
    finalScreen: $('final-screen'),
    cake: $('cake'),
    title: $('birthday-title'),
    wish: $('wish'),
    startBtn: $('start-btn'),
    manualBtn: $('manual-btn'),
    continueBtn: $('continue-btn'),
    note: $('mic-note'),
    status: $('status'),
    statusText: $('status-text'),
    meter: $('meter'),
    candles: Array.from(document.querySelectorAll('.candle')),

    petals: $('petals'),
    musicToggle: $('music-toggle'),
    stage: $('envelope-stage'),
    envelope: $('envelope'),
    seal: $('wax-seal'),
    overlay: $('letter-overlay'),
    letter: $('letter'),
    letterScroll: $('letter-scroll'),
    letterBody: $('letter-body'),
    letterSr: $('letter-sr'),
    skipBtn: $('skip-btn'),
    letterContinue: $('letter-continue'),
    toPage3: $('continue-to-page3')
  };

  /* =====================================================
     FX: ambient motes (behind UI) + celebration bursts (above UI)
     ===================================================== */
  const FX = (() => {
    const amb = $('ambient');
    const fx = $('fx');
    const actx = amb.getContext('2d');
    const fctx = fx.getContext('2d');
    let w = 0, h = 0, dpr = 1, lastW = 0, last = 0, raf = null, hadBursts = false;
    let motes = [];
    const bursts = [];

    const mote = (anywhere) => ({
      x: rand(0, w),
      y: anywhere ? rand(0, h) : h + 10,
      r: rand(0.6, 2),
      vy: rand(0.12, 0.35),
      sway: rand(0.4, 1.2),
      ph: rand(0, Math.PI * 2),
      tw: rand(0.8, 2),
      a: rand(0.25, 0.65),
      rgb: Math.random() < 0.8 ? '212,175,55' : '184,29,36'
    });

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      [amb, fx].forEach((c) => { c.width = w * dpr; c.height = h * dpr; });
      actx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (w !== lastW) { // rebuild only on width change (mobile URL bar resizes height)
        lastW = w;
        const count = Math.round(Math.min(40, (w * h) / 16000));
        motes = Array.from({ length: count }, () => mote(true));
      }
      if (reduceMotion) drawAmbient(0);
    }

    function drawAmbient(t) {
      actx.clearRect(0, 0, w, h);
      for (const p of motes) {
        if (!reduceMotion) {
          p.y -= p.vy;
          p.x += Math.sin((t / 1000) * p.sway + p.ph) * 0.15;
          if (p.y < -10) Object.assign(p, mote(false), { x: rand(0, w) });
        }
        const tw = reduceMotion ? 1 : 0.6 + 0.4 * Math.sin((t / 1000) * p.tw + p.ph);
        const a = p.a * tw;
        actx.fillStyle = `rgba(${p.rgb},${a * 0.2})`;
        actx.beginPath(); actx.arc(p.x, p.y, p.r * 3, 0, Math.PI * 2); actx.fill();
        actx.fillStyle = `rgba(${p.rgb},${a})`;
        actx.beginPath(); actx.arc(p.x, p.y, p.r, 0, Math.PI * 2); actx.fill();
      }
    }

    function drawBursts(dt) {
      if (!bursts.length) {
        if (hadBursts) { fctx.clearRect(0, 0, w, h); hadBursts = false; }
        return;
      }
      hadBursts = true;
      fctx.clearRect(0, 0, w, h);
      for (let i = bursts.length - 1; i >= 0; i--) {
        const p = bursts[i];
        p.life += dt;
        if (p.life >= p.max) { bursts.splice(i, 1); continue; }
        p.vx *= 0.985;
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        const k = 1 - p.life / p.max;
        const a = Math.min(1, k * 1.6);
        if (p.petal) {
          fctx.save();
          fctx.translate(p.x, p.y);
          fctx.rotate(p.rot);
          fctx.fillStyle = `rgba(${p.rgb},${a * 0.9})`;
          fctx.beginPath();
          fctx.ellipse(0, 0, p.s * 1.7, p.s * 0.85, 0, 0, Math.PI * 2);
          fctx.fill();
          fctx.restore();
        } else {
          fctx.fillStyle = `rgba(${p.rgb},${a * 0.25})`;
          fctx.beginPath(); fctx.arc(p.x, p.y, p.s * 3, 0, Math.PI * 2); fctx.fill();
          fctx.fillStyle = `rgba(${p.rgb},${a})`;
          fctx.beginPath(); fctx.arc(p.x, p.y, p.s, 0, Math.PI * 2); fctx.fill();
        }
      }
    }

    function frame(t) {
      const dt = Math.min(3, (t - last) / 16.67 || 1);
      last = t;
      drawAmbient(t);
      drawBursts(dt);
      raf = requestAnimationFrame(frame);
    }
    function start() { if (!raf && !reduceMotion) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = null; }

    /** Fan of gold sparks + crimson petals from (x, y) in viewport pixels. */
    function burst(x, y, { count = 60, power = 1, petals = 0.35 } = {}) {
      if (reduceMotion) return;
      for (let i = 0; i < count; i++) {
        const petal = Math.random() < petals;
        const ang = rand(-Math.PI * 0.95, -Math.PI * 0.05);
        const sp = rand(2, 7) * power;
        bursts.push({
          x, y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          g: petal ? 0.04 : 0.07,
          s: petal ? rand(3, 5.5) : rand(0.8, 2.2),
          rot: rand(0, 6.28),
          vr: rand(-0.15, 0.15),
          life: 0,
          max: petal ? rand(110, 190) : rand(60, 120),
          petal,
          rgb: petal ? (Math.random() < 0.5 ? '184,29,36' : '140,20,26') : '212,175,55'
        });
      }
    }

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
    resize();
    start();

    return { burst };
  })();

  /* =====================================================
     Title: letter-by-letter reveal
     ===================================================== */
  (function splitTitle() {
    const el = ui.title;
    if (!el) return;
    const text = el.textContent.trim();
    el.setAttribute('aria-label', text);
    el.textContent = '';
    let i = 0;
    const words = text.split(' ');
    words.forEach((word, wi) => {
      const wEl = document.createElement('span');
      wEl.className = 'word';
      wEl.setAttribute('aria-hidden', 'true');
      for (const ch of word) {
        const s = document.createElement('span');
        s.className = 'ch';
        s.textContent = ch;
        s.style.setProperty('--cd', (0.3 + i * 0.05).toFixed(3) + 's');
        i++;
        wEl.appendChild(s);
      }
      el.appendChild(wEl);
      if (wi < words.length - 1) el.appendChild(document.createTextNode(' '));
    });
  })();

  // Stagger the pearl twinkle
  document.querySelectorAll('.pearls circle').forEach((c, i) => {
    c.style.animationDelay = ((i * 0.23) % 3).toFixed(2) + 's';
  });

  /* =====================================================
     Blow detector (Web Audio API)
     ===================================================== */
  class MicError extends Error {
    constructor(kind) { super(kind); this.kind = kind; }
  }

  class BlowDetector {
    constructor({ onBlow, onReady, onLevel, onDebug, onLost }) {
      Object.assign(this, { onBlow, onReady, onLevel, onDebug, onLost });
      this.running = false;
      this.token = null;
    }

    async start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new MicError('unsupported');
      if (!window.isSecureContext) throw new MicError('insecure');

      const token = (this.token = Symbol('session'));
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new MicError('unsupported');

      // Create + resume inside the user gesture (needed on iOS Safari)
      this.ctx = new AC();
      if (this.ctx.resume) this.ctx.resume();

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });
        if (token !== this.token) { // cancelled while the permission prompt was open
          stream.getTracks().forEach((t) => t.stop());
          throw new MicError('cancelled');
        }
        this.stream = stream;
        if (this.ctx.state === 'suspended') await this.ctx.resume();

        this.source = this.ctx.createMediaStreamSource(stream);
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = CONFIG.fftSize;
        this.analyser.smoothingTimeConstant = 0.3;
        this.source.connect(this.analyser); // NOT connected to speakers (no feedback)

        const binHz = this.ctx.sampleRate / CONFIG.fftSize;
        const maxBin = this.analyser.frequencyBinCount - 1;
        this.lowBin = Math.min(maxBin, Math.floor(CONFIG.lowCutHz / binHz));
        this.topBin = Math.min(maxBin, Math.floor(CONFIG.topHz / binHz));
        this.flatLo = Math.max(1, Math.floor(CONFIG.flatLoHz / binHz));
        this.flatHi = Math.min(maxBin, Math.floor(CONFIG.flatHiHz / binHz));
        this.td = new Float32Array(this.analyser.fftSize);
        this.fd = new Float32Array(this.analyser.frequencyBinCount);

        stream.getAudioTracks().forEach((t) =>
          t.addEventListener('ended', () => { if (this.running && this.onLost) this.onLost(); })
        );

        this.cal = [];
        this.threshold = null;
        this.sustain = 0;
        this.level = 0;
        this.startedAt = performance.now();
        this.last = this.startedAt;
        this.running = true;
        this.raf = requestAnimationFrame(this._tick);
      } catch (err) {
        this.stop();
        throw err;
      }
    }

    _tick = (now) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(this._tick);

      const dt = Math.min(Math.max(now - this.last, 0), 100);
      this.last = now;

      // 1) Loudness (RMS of the waveform)
      this.analyser.getFloatTimeDomainData(this.td);
      let sum = 0;
      for (let i = 0; i < this.td.length; i++) sum += this.td[i] * this.td[i];
      const rms = Math.sqrt(sum / this.td.length);

      // Calibration: learn the room's ambient level
      if (now - this.startedAt < CONFIG.calibrationMs) { this.cal.push(rms); return; }
      if (this.threshold === null) {
        const sorted = this.cal.slice().sort((a, b) => a - b);
        const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
        this.threshold = Math.max(CONFIG.minRms, Math.min(median, 0.05) * CONFIG.rmsMultiplier);
        if (this.onReady) this.onReady();
      }

      // 2) Spectrum: flatness (noise-like?) + low-frequency share
      this.analyser.getFloatFrequencyData(this.fd);
      let logSum = 0, linSum = 0, n = 0, eLow = 0, eAll = 0;
      for (let i = 1; i <= this.topBin; i++) {
        const db = Math.max(this.fd[i], -120);
        const m = Math.pow(10, db / 20);
        const e = m * m;
        eAll += e;
        if (i <= this.lowBin) eLow += e;
        if (i >= this.flatLo && i <= this.flatHi) {
          logSum += Math.log(m + 1e-12);
          linSum += m;
          n++;
        }
      }
      const flatness = n ? Math.exp(logSum / n) / (linSum / n + 1e-12) : 0;
      const lowRatio = eLow / (eAll + 1e-12);

      // 3) Decide + require it to be sustained
      const isBlow =
        rms > this.threshold &&
        flatness > CONFIG.minFlatness &&
        lowRatio > CONFIG.minLowRatio;

      this.sustain = isBlow ? this.sustain + dt : Math.max(0, this.sustain - dt * 2);

      // UI level (smoothed)
      const target = Math.min(1, rms / (this.threshold * 1.2));
      this.level += (target - this.level) * 0.25;
      if (this.onLevel) this.onLevel(this.level);
      if (this.onDebug) this.onDebug({ rms, thr: this.threshold, flatness, lowRatio, sustain: this.sustain, isBlow });

      if (this.sustain >= CONFIG.sustainMs) {
        this.running = false;
        if (this.onBlow) this.onBlow();
      }
    };

    /** Idempotent: releases mic, audio graph, and loop. */
    stop() {
      this.running = false;
      this.token = null;
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = null;
      try { if (this.source) this.source.disconnect(); } catch (_) {}
      try { if (this.analyser) this.analyser.disconnect(); } catch (_) {}
      if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
      if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {});
      this.source = this.analyser = this.stream = this.ctx = null;
    }
  }
  

  /* =====================================================
     PAGE 1 UI state
     ===================================================== */
  let mode = 'idle'; // idle | starting | listening | error | done

  const ERROR_MESSAGES = {
    denied: "Microphone access was blocked. No worries, you can still blow them out with a tap.",
    nomic: "I couldn't find a microphone on this device. You can still blow them out with a tap.",
    insecure: "The microphone needs a secure (https) connection. You can still blow them out with a tap.",
    unsupported: "This browser can't use the microphone here. You can still blow them out with a tap.",
    generic: "Something went wrong with the microphone. You can still blow them out with a tap."
  };

  function classify(err) {
    if (err instanceof MicError) return err.kind;
    switch (err && err.name) {
      case 'NotAllowedError':
      case 'SecurityError': return 'denied';
      case 'NotFoundError':
      case 'OverconstrainedError': return 'nomic';
      default: return 'generic';
    }
  }

  function setMode(next, detail) {
    mode = next;
    const show = (el, on) => { el.hidden = !on; };

    ui.startBtn.disabled = next === 'starting';
    ui.startBtn.textContent = next === 'starting' ? 'Waiting for permission…' : "I'm ready";
    ui.manualBtn.classList.toggle('btn--primary', next === 'error');
    ui.manualBtn.classList.toggle('btn--ghost', next !== 'error');
    ui.manualBtn.textContent = next === 'error' ? 'Blow out the candles' : 'Or tap here to blow them out';

    show(ui.startBtn, next === 'idle' || next === 'starting');
    show(ui.note, next === 'idle' || next === 'starting' || next === 'error');
    show(ui.status, next === 'listening');
    show(ui.meter, next === 'listening');
    show(ui.manualBtn, next !== 'done');
    show(ui.continueBtn, false);

    if (next !== 'listening') ui.cake.style.setProperty('--lean', 0);

    if (next === 'idle' || next === 'starting') {
      ui.note.textContent = "Tap the button and allow your microphone. It's only used to hear you blow. Nothing is recorded or saved.";
      ui.note.removeAttribute('role');
    }
    if (next === 'listening') ui.statusText.textContent = 'Getting ready…';
    if (next === 'error') {
      ui.note.textContent = ERROR_MESSAGES[detail] || ERROR_MESSAGES.generic;
      ui.note.setAttribute('role', 'alert');
    }
  }

  function setWishText(text) {
    if (reduceMotion) { ui.wish.textContent = text; return; }
    ui.wish.classList.add('is-fading');
    setTimeout(() => {
      ui.wish.textContent = text;
      ui.wish.classList.remove('is-fading');
    }, 450);
  }
const IntroMusic = (() => {
  let audio = null;

  function start() {
    if (!audio) {
      audio = new Audio(MUSIC_SRC);
      audio.loop = false;
      audio.volume = 0.45;
      audio.preload = 'auto';
    }

    audio.currentTime = 0;
    audio.play().catch(err => {
      console.warn('Birthday music could not play:', err);
    });
  }

  function fadeOut() {
    if (!audio || audio.paused) return;

    const startVolume = audio.volume;
    const duration = 1800;
    const startTime = performance.now();

    function fade(now) {
      const progress = Math.min((now - startTime) / duration, 1);
      audio.volume = startVolume * (1 - progress);

      if (progress < 1) {
        requestAnimationFrame(fade);
      } else {
        audio.pause();
        audio.currentTime = 0;
        audio.volume = startVolume;
      }
    }

    requestAnimationFrame(fade);
  }

  function stop() {
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
  }

  return { start, fadeOut, stop };
})();
  /* =====================================================
     Candle logic
     ===================================================== */
  let candlesOut = false;

  function extinguishCandles() {
    if (candlesOut) return;
    candlesOut = true;
      IntroMusic.fadeOut();
    detector.stop();
    setMode('done');
    ui.cakeScreen.classList.add('is-out');
    haptic([30, 40, 60]);

    // Center outward
    const mid = (ui.candles.length - 1) / 2;
    const order = ui.candles
      .map((_, i) => i)
      .sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    order.forEach((idx, step) => {
      const delay = reduceMotion ? 0 : step * 140 + Math.random() * 60;
      setTimeout(() => ui.candles[idx].classList.add('out'), delay);
    });

    // Celebration burst from the top of the cake
    setTimeout(() => {
      const r = ui.cake.getBoundingClientRect();
      FX.burst(r.left + r.width / 2, r.top + r.height * 0.3, { count: 80, power: 1.1 });
    }, reduceMotion ? 0 : 750);

    setTimeout(finish, reduceMotion ? 400 : 2300);
  }

  function finish() {
    setWishText('May every wish find its way to you.');
    ui.continueBtn.hidden = false;
  }

  /* =====================================================
     Debug readout (?debug)
     ===================================================== */
  const debugOn = new URLSearchParams(location.search).has('debug');
  let debugEl = null;
  if (debugOn) {
    debugEl = document.createElement('pre');
    debugEl.style.cssText =
      'position:fixed;top:6px;left:6px;z-index:99;font:11px/1.4 monospace;color:#A3B8AE;' +
      'background:rgba(0,0,0,.65);padding:6px 8px;border-radius:6px;pointer-events:none';
    document.body.appendChild(debugEl);
  }

  const detector = new BlowDetector({
    onBlow: extinguishCandles,
    onReady: () => { if (mode === 'listening') ui.statusText.textContent = 'Take a deep breath… and blow'; },
    onLevel: (lvl) => {
      ui.meter.style.setProperty('--level', lvl.toFixed(3));
      // Flames bend with her breath
      const lean = Math.max(0, Math.min(1, (lvl - 0.25) / 0.75));
      ui.cake.style.setProperty('--lean', lean.toFixed(3));
    },
    onLost: () => { if (mode === 'listening') { detector.stop(); setMode('error', 'generic'); } },
    onDebug: debugOn
      ? (d) => {
          debugEl.textContent =
            `rms   ${d.rms.toFixed(3)} / thr ${d.thr.toFixed(3)}\n` +
            `flat  ${d.flatness.toFixed(2)} (min ${CONFIG.minFlatness})\n` +
            `low   ${d.lowRatio.toFixed(2)} (min ${CONFIG.minLowRatio})\n` +
            `hold  ${Math.round(d.sustain)} / ${CONFIG.sustainMs}ms ${d.isBlow ? 'BLOW' : ''}`;
        }
      : null
  });

  ui.startBtn.addEventListener('click', async () => {
    if (mode !== 'idle') return;
      IntroMusic.start();
    setMode('starting');
    try {
      await detector.start();
      if (mode === 'starting') setMode('listening');
    } catch (err) {
      if (err instanceof MicError && err.kind === 'cancelled') return;
      setMode('error', classify(err));
    }
  });

  ui.manualBtn.addEventListener('click', extinguishCandles);

  setMode('idle');

  /* =====================================================
     Screen transitions
     ===================================================== */
  function goTo(from, to, after) {
    from.classList.add('is-leaving');
    setTimeout(() => {
      from.hidden = true;
      from.classList.remove('is-leaving');
      to.hidden = false;
      to.classList.add('screen-enter');
      window.scrollTo(0, 0);
      if (after) after();
    }, reduceMotion ? 0 : 800);
  }

  /* =====================================================
     Music (optional). iOS ignores volume, so mute = pause.
     ===================================================== */
  const Music = (() => {
    let audio = null, muted = false, started = false, fadeId = 0;
    const TARGET = 0.45;

    function init() {
      if (!MUSIC_SRC || audio) return;
      audio = new Audio(MUSIC_SRC);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = 0;
      audio.addEventListener('error', () => { audio = null; ui.musicToggle.hidden = true; });
      ui.musicToggle.hidden = false;
    }

    function fadeTo(target, ms, done) {
      if (!audio) return;
      cancelAnimationFrame(fadeId);
      const from = audio.volume, t0 = performance.now();
      const step = (now) => {
        if (!audio) return;
        const p = Math.min(1, (now - t0) / ms);
        audio.volume = from + (target - from) * p;
        if (p < 1) fadeId = requestAnimationFrame(step);
        else if (done) done();
      };
      fadeId = requestAnimationFrame(step);
    }

    /** Call from inside a click handler so autoplay is allowed. */
    function start() {
      init();
      if (!audio || muted) return;
      started = true;
      audio.play().then(() => fadeTo(TARGET, 2200)).catch(() => {});
    }

    function toggle() {
      if (!audio) return;
      muted = !muted;
      ui.musicToggle.classList.toggle('muted', muted);
      ui.musicToggle.setAttribute('aria-pressed', String(!muted));
      if (muted) fadeTo(0, 400, () => audio && audio.pause());
      else audio.play().then(() => fadeTo(TARGET, 700)).catch(() => {});
    }

    function pause() { if (audio && !audio.paused) audio.pause(); }
    function resume() { if (audio && started && !muted && audio.paused) audio.play().catch(() => {}); }
    function stop() { cancelAnimationFrame(fadeId); if (audio) { audio.pause(); audio = null; } }

    ui.musicToggle.addEventListener('click', toggle);
    return { start, pause, resume, stop };
  })();

  /* =====================================================
     PAGE 2: petals, envelope, letter
     ===================================================== */
  let letterState = 'idle'; // idle | envelope | opening | typing | done

  function spawnPetals() {
    const box = ui.petals;
    if (!box || reduceMotion || box.childElementCount) return;
    const n = Math.min(22, Math.max(10, Math.floor(window.innerWidth / 22)));
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span');
      p.className = 'petal';
      const s = rand(9, 17);
      const r0 = rand(-90, 90);
      p.style.cssText =
        `left:${rand(0, 100).toFixed(1)}%;width:${s.toFixed(1)}px;height:${(s * 1.5).toFixed(1)}px;` +
        `--dur:${rand(11, 20).toFixed(1)}s;--delay:${(-rand(0, 18)).toFixed(1)}s;` +
        `--sway:${rand(3.5, 6.5).toFixed(1)}s;--sx:${rand(14, 38).toFixed(0)}px;` +
        `--r0:${r0.toFixed(0)}deg;--r1:${(r0 + rand(300, 620)).toFixed(0)}deg;--op:${rand(0.35, 0.7).toFixed(2)}`;
      box.appendChild(p);
    }
  }

  function enterLetter() {
    letterState = 'envelope';
    spawnPetals();
    ui.stage.classList.remove('is-opening', 'is-away');
  }

  function openEnvelope() {
    if (letterState !== 'envelope') return;
    letterState = 'opening';
    ui.stage.classList.add('is-opening');
    ui.envelope.setAttribute('aria-disabled', 'true');
    haptic(20);

    // Gold sparks from the seal
    const r = ui.seal.getBoundingClientRect();
    FX.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 46, power: 0.7, petals: 0.1 });

    setTimeout(showLetter, reduceMotion ? 200 : 1500);
  }
  ui.envelope.addEventListener('click', openEnvelope);

  /* ---- Letter overlay + typewriter ---- */
  const paras = LETTER_CONTENT.trim().split(/\n{2,}/);
  const cursor = document.createElement('span');
  cursor.className = 'cursor';
  cursor.setAttribute('aria-hidden', 'true');

  let timer = null, pIdx = 0, cIdx = 0, curText = null, follow = true;

  function addPara(i) {
    const p = document.createElement('p');
    if (i === paras.length - 1) p.className = 'letter__sign';
    curText = document.createTextNode('');
    p.appendChild(curText);
    ui.letterBody.appendChild(p);
    return p;
  }

  function showLetter() {
    letterState = 'typing';
    ui.letterSr.textContent = LETTER_CONTENT.trim();
    ui.overlay.hidden = false;
    ui.overlay.setAttribute('aria-hidden', 'false');
    void ui.overlay.offsetWidth; // flush so the transition runs
    ui.overlay.classList.add('is-open');
    ui.stage.classList.add('is-away');
    ui.letter.focus({ preventScroll: true });

    ui.letterBody.textContent = '';
    follow = true;

    if (reduceMotion) { renderAll(); finishTyping(); return; }
    ui.skipBtn.hidden = false;
    setTimeout(typeStep, 1100);
  }

  function typeStep() {
    if (letterState !== 'typing') return;
    if (pIdx >= paras.length) { finishTyping(); return; }

    let p = ui.letterBody.lastElementChild;
    if (cIdx === 0) p = addPara(pIdx);
    p.appendChild(cursor);

    const text = paras[pIdx];
    const ch = text[cIdx];
    curText.data += ch;
    cIdx++;

    let delay;
    if ('.!?'.includes(ch)) delay = 28 * 4;
    else if (',;:'.includes(ch)) delay = 28 * 2;
    else if (ch === '\n') delay = 28 * 3;
    else delay = 28 * (0.7 + Math.random() * 0.6);

    if (cIdx >= text.length) { pIdx++; cIdx = 0; delay = 650; }
    if (follow) ui.letterScroll.scrollTop = ui.letterScroll.scrollHeight;
    timer = setTimeout(typeStep, delay);
  }

  function renderAll() {
    ui.letterBody.textContent = '';
    paras.forEach((t, i) => { const p = addPara(i); p.textContent = t; });
  }

  function finishTyping() {
    if (letterState === 'done') return;
    letterState = 'done';
    clearTimeout(timer);
    cursor.remove();
    ui.skipBtn.hidden = true;
    setTimeout(() => {
      ui.letterContinue.hidden = false;
      ui.letterScroll.scrollTo({ top: ui.letterScroll.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' });
      const r = ui.letter.getBoundingClientRect();
      FX.burst(r.left + r.width / 2, r.bottom - 40, { count: 36, power: 0.8, petals: 0.5 });
    }, reduceMotion ? 50 : 500);
  }

  ui.letterScroll.addEventListener('touchstart', () => { follow = false; }, { passive: true });
  ui.letterScroll.addEventListener('wheel', () => { follow = false; }, { passive: true });

  ui.skipBtn.addEventListener('click', () => {
    clearTimeout(timer);
    renderAll();
    finishTyping();
  });

  ui.toPage3.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('birthday:page3')); // hook for the next section
    ui.overlay.classList.remove('is-open');
    setTimeout(() => {
      ui.overlay.hidden = true;
      ui.overlay.setAttribute('aria-hidden', 'true');
    }, reduceMotion ? 0 : 800);
        goTo(ui.letterScreen, ui.finalScreen, () => Island.enter());
  });

  /* =====================================================
     Page 1 -> Page 2
     ===================================================== */
  ui.continueBtn.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('birthday:continue'));
    Music.start(); // inside the click so autoplay is allowed
    goTo(ui.cakeScreen, ui.letterScreen, enterLetter);
  });
  /* =====================================================
     PAGE 3: A LITTLE TURTLE ISLAND
     ===================================================== */

  // ╔═══════════════════════════════════════════════════════════╗
  // ║  EDIT ME  —  Page 3 content                               ║
  // ╚═══════════════════════════════════════════════════════════╝

  // Paste your video links between the quotes. Supported:
  //   • YouTube: watch links, youtu.be links, shorts links
  //   • Your own files: 'videos/baby-turtle.mp4' (.mp4 .webm .mov)
  //   • Anything else (TikTok, Instagram, Drive...): opens in a new tab
  // Leave '' and the card shows a friendly "coming soon" note.
  const VIDEO_URLS = {
    baby: 'https://youtu.be/HYF_vUBFSsA?si=Vwz5nQT1m_MMqs-Q',      // Turtle 1: "A Little Dose of Cuteness" (cute baby turtle)
    explorer: 'https://youtu.be/juN8qEgLScw?si=4RDR6mhzJj8OEvha',  // Turtle 2: "The Tiny Explorer"          (funny / adorable turtle)
    sea: 'https://youtu.be/JsFolTWnyAg?si=6clS9FdorZPqVKHk'        // Turtle 3: "Under the Sea"              (sea turtle swimming)
  };

  // The special turtle's message (Turtle 4). Line breaks are kept.
  const SPECIAL_MESSAGE =
    `Just a little reminder that I love seeing the things that make you happy. I hope this little island makes you smile.`;
  const SPECIAL_SIGNOFF = '-Bam'; // '' to hide

  // Main turtle's speech bubble. First line shows by default; tapping cycles the rest.
  const HERO_LINES = [
    'Hi! Welcome to my little island!',
    'Happy birthday, Michelle! 🎂',
    'Psst… my friends have surprises for you.',
    'Take your time. No rush here.'
  ];

  // Play button loads the player AND starts it (she chose to press play).
  // Set to false if you want her to press play a second time inside the player.
  const PLAY_ON_TAP = true;

  // Page 4 hook: give your Page 4 <section> this id, or listen for the 'birthday:page4' event.
  const PAGE4_SCREEN_ID = 'page4-screen';

  // Card captions (personalise these!)
  const TURTLES = {
    baby: {
      title: 'A Little Dose of Cuteness',
      eyebrow: 'turtle surprise · one',
      caption: 'I\'m pretty sure this one was made to make you smile.',
      art: { shell: '#6DBB82', scute: '#8AD19B', skin: '#CBE8CF', skin2: '#A8D2B0', head: 'sprout' }
    },
    explorer: {
      title: 'The Tiny Explorer',
      eyebrow: 'turtle surprise · two',
      caption: 'Watermelon, big plans. Very relatable.',
      art: { shell: '#3E8A62', scute: '#5BA57F', skin: '#A3C9A8', skin2: '#86B08D', head: 'hat' }
    },
    sea: {
      title: 'Under the Sea',
      eyebrow: 'turtle surprise · three',
      caption: 'Pure peace. Take a breath and watch it glide.',
      art: { shell: '#2F7F86', scute: '#4FA3A8', skin: '#8CC7C3', skin2: '#6FB0AE', head: 'goggles' }
    },
    special: {
      title: 'A Special Little Surprise',
      eyebrow: 'just for you',
      special: true,
      art: { shell: '#2F8F5B', scute: '#49AD77', skin: '#A9D5B1', skin2: '#8DC09B', head: 'crown', gold: true, spark: true }
    }
  };

  /* ---------- Turtle drawing (inline SVG, built once per turtle) ---------- */
  const T_ACC = {
    sprout: '<path d="M104 40 C104 34 100 31 96 32 C97 37 100 40 104 40Z M104 40 C104 34 108 31 112 32 C111 37 108 40 104 40Z" fill="#6DBB82"/>',
    hat: '<ellipse cx="104" cy="41" rx="18" ry="4.5" fill="#8FA89B"/><path d="M91 41 C92 28 116 28 117 41Z" fill="#A3B8AE"/><rect x="91.5" y="36" width="25" height="3.5" fill="#B81D24"/>',
    goggles: '<g fill="rgba(255,255,255,.18)" stroke="#D4AF37" stroke-width="1.8"><circle cx="98" cy="52" r="6"/><circle cx="110" cy="52" r="6"/></g>',
    crown: '<path d="M93 42 L96 32 L100 38 L104 29 L108 38 L112 32 L115 42Z" fill="#D4AF37"/><circle cx="104" cy="35" r="1.4" fill="#FAF8F5"/><rect x="93" y="41" width="22" height="2" rx="1" fill="#B8922A"/>'
  };
  const T_FLOWER = '<g transform="translate(60 23) scale(.95)"><g fill="#B81D24"><circle cx="0" cy="-4.2" r="2.8"/><circle cx="4" cy="-1.3" r="2.8"/><circle cx="2.5" cy="3.4" r="2.8"/><circle cx="-2.5" cy="3.4" r="2.8"/><circle cx="-4" cy="-1.3" r="2.8"/></g><circle r="2" fill="#D4AF37"/></g>';
  const HERO_ART = { shell: '#2F8F5B', scute: '#49AD77', skin: '#A9D5B1', skin2: '#8DC09B', onShell: T_FLOWER };
  const STAR = '<svg viewBox="-6 -6 12 12" aria-hidden="true"><path d="M0 -5.5 L1.4 -1.4 L5.5 0 L1.4 1.4 L0 5.5 L-1.4 1.4 L-5.5 0 L-1.4 -1.4Z" fill="currentColor"/></svg>';
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.2C4.5 7.4 6.6 5.5 9 5.5c1.5 0 2.5.7 3 1.6.5-.9 1.5-1.6 3-1.6 2.4 0 4.5 1.9 4.5 4.8 0 5.6-7.5 10.2-7.5 10.2z" fill="currentColor"/></svg>';

  function turtleSVG(o = {}) {
    const c = Object.assign({
      shell: '#2F8F5B', scute: '#49AD77', skin: '#A9D5B1', skin2: '#8DC09B', rim: '#EAE3D3',
      head: '', onShell: '', gold: false, spark: false
    }, o);
    const line = c.gold ? '#D4AF37' : 'rgba(0,0,0,.2)';
    const spark = (x, y, s, d) =>
      `<g transform="translate(${x} ${y}) scale(${s})"><g class="t-spark" style="animation-delay:${d}s"><path d="M0 -5 L1.3 -1.3 L5 0 L1.3 1.3 L0 5 L-1.3 1.3 L-5 0 L-1.3 -1.3Z" fill="#D4AF37"/></g></g>`;
    return `<svg class="tsvg" viewBox="0 0 120 92" aria-hidden="true" focusable="false">
  <ellipse cx="60" cy="85" rx="42" ry="5" fill="#000" opacity=".28"/>
  <g class="t-leg" style="transform-origin:31px 70px"><ellipse cx="31" cy="77" rx="9" ry="8" fill="${c.skin2}"/></g>
  <g class="t-leg t-leg--b" style="transform-origin:49px 70px"><ellipse cx="49" cy="79" rx="8" ry="7" fill="${c.skin2}"/></g>
  <g class="t-leg t-leg--b" style="transform-origin:71px 70px"><ellipse cx="71" cy="79" rx="8" ry="7" fill="${c.skin2}"/></g>
  <g class="t-leg" style="transform-origin:89px 70px"><ellipse cx="89" cy="77" rx="9" ry="8" fill="${c.skin2}"/></g>
  <path d="M24 70 L10 77 L26 78Z" fill="${c.skin2}"/>
  <ellipse cx="60" cy="71" rx="40" ry="9" fill="${c.skin}"/>
  <path d="M20 71 C20 38 38 20 60 20 C82 20 100 38 100 71 Z" fill="${c.shell}"/>
  <path d="M29 54 C32 40 43 30 56 28" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3.4" stroke-linecap="round"/>
  <g fill="${c.scute}" stroke="${line}" stroke-width="1.2" stroke-linejoin="round">
    <path d="M60 31 L73 40 L68 55 L52 55 L47 40Z"/>
    <path d="M47 40 L52 55 L44 66 L27 66 L30 49Z"/>
    <path d="M73 40 L68 55 L76 66 L93 66 L90 49Z"/>
    <path d="M52 55 L68 55 L76 66 L44 66Z"/>
  </g>
  ${c.gold ? '<path d="M20 71 C20 38 38 20 60 20 C82 20 100 38 100 71" fill="none" stroke="#D4AF37" stroke-width="1.8"/>' : ''}
  <path d="M17 69 H103 a4.5 4.5 0 0 1 0 8 H17 a4.5 4.5 0 0 1 0 -8z" fill="${c.rim}"/>
  ${c.onShell}
  ${c.spark ? spark(12, 26, .9, 0) + spark(112, 14, .7, .8) + spark(60, 8, .6, 1.5) : ''}
  <g class="t-head" style="transform-origin:90px 66px">
    <ellipse cx="94" cy="64" rx="12" ry="9" fill="${c.skin}"/>
    <circle cx="104" cy="54" r="15" fill="${c.skin}"/>
    <ellipse cx="97" cy="60" rx="4" ry="2.6" fill="#E8767A" opacity=".5"/>
    <ellipse cx="111" cy="60" rx="4" ry="2.6" fill="#E8767A" opacity=".5"/>
    <g class="t-eye" style="transform-origin:98px 52px"><circle cx="98" cy="52" r="3.4" fill="#16201B"/><circle cx="99.2" cy="50.8" r="1.2" fill="#fff"/></g>
    <g class="t-eye" style="transform-origin:110px 52px"><circle cx="110" cy="52" r="3.4" fill="#16201B"/><circle cx="111.2" cy="50.8" r="1.2" fill="#fff"/></g>
    <path d="M101 60 Q104 63 107 60" stroke="#16201B" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    ${T_ACC[c.head] || ''}
  </g>
</svg>`;
  }

  function thumbHTML(kind, { play = true, soon = false } = {}) {
    return `<div class="thumb thumb--${kind}">
  <span class="thumb__bg" aria-hidden="true"></span>
  <span class="thumb__turtle" aria-hidden="true">${turtleSVG(TURTLES[kind].art)}</span>
  ${play ? '<button class="thumb__play" type="button" data-play aria-label="Play video"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></button>' : ''}
  ${soon ? '<span class="thumb__soon">coming soon</span>' : ''}
</div>`;
  }

  /* ---------- Video link parsing ---------- */
  function parseTime(t) {
    if (!t) return 0;
    if (/^\d+$/.test(t)) return +t;
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  }

  /** Returns null (no/invalid link) or {type:'youtube'|'file'|'link', ...} */
  function parseVideo(raw) {
    const s = (raw || '').trim();
    if (!s) return null;
    let u;
    try { u = new URL(s, location.href); } catch (_) { return null; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
    let id = null, vertical = false;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else {
        const m = /^\/(shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname);
        if (m) { id = m[2]; vertical = m[1] === 'shorts'; }
      }
    }
    if (id && /^[\w-]{11}$/.test(id)) {
      return { type: 'youtube', id, vertical, href: u.href,
               start: parseTime(u.searchParams.get('t') || u.searchParams.get('start')) };
    }
    if (/\.(mp4|webm|ogv|mov|m4v)$/i.test(u.pathname)) return { type: 'file', src: u.href, href: u.href };
    return { type: 'link', href: u.href };
  }

  /* ---------- The island ---------- */
  const Island = (() => {
    const el = {
      screen: ui.finalScreen,
      island: $('island'),
      scene: document.querySelector('#island .island__scene'),
      fx: $('island-fx'),
      hero: $('hero-turtle'),
      bubble: $('hero-bubble'),
      bubbleText: $('bubble-text'),
      hint: $('island-hint'),
      next: $('island-continue'),
      overlay: $('card-overlay'),
      card: $('card'),
      close: $('card-close'),
      media: $('card-media'),
      eyebrow: $('card-eyebrow'),
      title: $('card-title'),
      caption: $('card-caption'),
      sign: $('card-sign'),
      actions: $('card-actions')
    };

    let ready = false, openId = null, lastFocus = null, opening = false, leaving = false;
    let playing = false, hideTimer = null, heroIdx = 0;
    const visited = new Set();

    /* --- setup (runs once) --- */
    function decorate() {
      el.hero.querySelector('.tt__flip').innerHTML = turtleSVG(HERO_ART);
      el.island.querySelectorAll('.tt[data-turtle]').forEach((b) => {
        b.querySelector('.tt__flip').innerHTML = turtleSVG(TURTLES[b.dataset.turtle].art);
        b.insertAdjacentHTML('beforeend', `<span class="tt__hint" aria-hidden="true">${STAR}</span><span class="tt__badge" aria-hidden="true">${HEART}</span>`);
      });
    }

    function spawnPollen() {
      if (reduceMotion || el.fx.querySelector('.pollen')) return;
      for (let i = 0; i < 8; i++) {
        const p = document.createElement('span');
        p.className = 'pollen';
        p.style.cssText =
          `left:${rand(8, 92).toFixed(1)}%;top:${rand(30, 90).toFixed(1)}%;` +
          `--pd:${rand(9, 15).toFixed(1)}s;--pdl:${(-rand(0, 12)).toFixed(1)}s;--px:${rand(-26, 26).toFixed(0)}px`;
        el.fx.appendChild(p);
      }
    }

    function syncPause() { el.island.classList.toggle('is-paused', document.hidden || !!openId); }

    function init() {
      if (ready) return;
      ready = true;
      decorate();

      el.scene.addEventListener('click', (e) => {
        const t = e.target.closest('[data-turtle]');
        if (t) return tapTurtle(t);
        if (e.target.closest('#hero-turtle')) tapHero();
      });

      el.media.addEventListener('click', (e) => {
        if (!e.target.closest('[data-play]') || !openId) return;
        const v = parseVideo(VIDEO_URLS[openId]);
        if (!v) return showNote('This little video is still being wrapped up. It\'ll be here soon 🎁', true);
        if (v.type === 'link') { window.open(v.href, '_blank', 'noopener'); return; }
        playInline(v);
      });

      el.close.addEventListener('click', closeCard);
      el.overlay.addEventListener('click', (e) => { if (e.target === el.overlay) closeCard(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) closeCard(); });
      el.card.addEventListener('keydown', trapTab);
      el.next.addEventListener('click', goToPage4);

      document.addEventListener('visibilitychange', () => {
        syncPause();
        // Music's own handler resumes the song when the tab returns; keep it quiet during a video.
        if (!document.hidden && playing) setTimeout(() => Music.pause(), 50);
      });
    }

    /* --- entering the page --- */
    function enter() {
      init();
      el.island.classList.add('is-in');
      spawnPollen();
      syncPause();
    }

    /* --- turtle taps --- */
    function burstAt(node, opts) {
      const r = node.getBoundingClientRect();
      FX.burst(r.left + r.width / 2, r.top + r.height * 0.25, opts);
    }

    function tapHero() {
      el.hero.classList.remove('is-pop'); void el.hero.offsetWidth; el.hero.classList.add('is-pop');
      setTimeout(() => el.hero.classList.remove('is-pop'), 520);
      heroIdx = (heroIdx + 1) % HERO_LINES.length;
      el.bubbleText.textContent = HERO_LINES[heroIdx];
      el.bubble.classList.remove('is-talk'); void el.bubble.offsetWidth; el.bubble.classList.add('is-talk');
      burstAt(el.hero, { count: 12, power: .45, petals: .6 });
      haptic(12);
    }

    function tapTurtle(btn) {
      if (opening || openId) return;
      const id = btn.dataset.turtle;
      if (!TURTLES[id]) return;
      opening = true;
      btn.classList.add('is-pop');
      burstAt(btn, TURTLES[id].special ? { count: 36, power: .8, petals: .3 } : { count: 14, power: .5, petals: .5 });
      haptic(TURTLES[id].special ? [20, 30, 40] : 15);
      setTimeout(() => {
        btn.classList.remove('is-pop');
        btn.classList.add('is-visited');
        visited.add(id);
        el.hint.textContent = visited.size >= 4 ? 'You met everyone ♡' : `${visited.size} of 4 turtles visited`;
        opening = false;
        openCard(id, btn);
      }, reduceMotion ? 0 : 260);
    }

    /* --- card --- */
    function clearNote() { const n = $('card-note'); if (n) n.remove(); }

    function showNote(msg, nudge) {
      clearNote();
      const p = document.createElement('p');
      p.className = 'tcard__note';
      p.id = 'card-note';
      p.setAttribute('role', 'status');
      p.textContent = msg;
      el.media.after(p);
      if (nudge) {
        const th = el.media.querySelector('.thumb');
        if (th) { th.classList.remove('is-nudge'); void th.offsetWidth; th.classList.add('is-nudge'); }
      }
    }

    function openCard(id, opener) {
      const t = TURTLES[id];
      clearTimeout(hideTimer);
      openId = id;
      lastFocus = opener || null;

      el.card.classList.toggle('tcard--special', !!t.special);
      el.eyebrow.textContent = t.eyebrow;
      el.title.textContent = t.title;
      el.caption.textContent = t.special ? SPECIAL_MESSAGE : t.caption;
      el.sign.textContent = t.special ? SPECIAL_SIGNOFF : '';
      el.sign.hidden = !(t.special && SPECIAL_SIGNOFF);

      const v = t.special ? null : parseVideo(VIDEO_URLS[id]);
      el.media.classList.remove('is-playing');
      el.media.innerHTML = thumbHTML(id, { play: !t.special, soon: !t.special && !v });
      clearNote();

      el.actions.textContent = '';
      if (v && v.type === 'youtube') {
        const a = document.createElement('a');
        a.className = 'tcard__link';
        a.href = v.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.textContent = 'Open on YouTube';
        el.actions.appendChild(a);
      }
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'btn btn--emerald';
      back.textContent = 'Back to the island';
      back.addEventListener('click', closeCard);
      el.actions.appendChild(back);

      el.overlay.hidden = false;
      el.overlay.setAttribute('aria-hidden', 'false');
      void el.overlay.offsetWidth;
      el.overlay.classList.add('is-open');
      document.documentElement.classList.add('no-scroll');
      syncPause();
      el.card.scrollTop = 0;
      el.card.focus({ preventScroll: true });
    }

    function playInline(v) {
      const box = document.createElement('div');
      box.className = 'player' + (v.vertical ? ' is-vertical' : '');
      let node;
      if (v.type === 'youtube') {
        node = document.createElement('iframe');
        const q = new URLSearchParams({ rel: '0', playsinline: '1', modestbranding: '1', autoplay: PLAY_ON_TAP ? '1' : '0' });
        if (v.start) q.set('start', String(v.start));
        node.src = `https://www.youtube-nocookie.com/embed/${v.id}?${q}`;
        node.title = TURTLES[openId].title;
        node.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        node.allowFullscreen = true;
        node.referrerPolicy = 'strict-origin-when-cross-origin';
      } else {
        node = document.createElement('video');
        node.src = v.src;
        node.controls = true;
        node.playsInline = true;
        node.preload = 'metadata';
        node.autoplay = PLAY_ON_TAP;
      }
      box.appendChild(node);
      el.media.textContent = '';
      el.media.appendChild(box);
      el.media.classList.add('is-playing');
      playing = true;
      Music.pause(); // quiet the song while the video plays
    }

    function closeCard() {
      if (!openId) return;
      openId = null;
      playing = false;
      // stop any video right away
      el.media.querySelectorAll('iframe, video').forEach((n) => { if (n.pause) n.pause(); n.remove(); });
      el.overlay.classList.remove('is-open');
      document.documentElement.classList.remove('no-scroll');
      Music.resume();
      syncPause();
      const back = lastFocus;
      hideTimer = setTimeout(() => {
        el.overlay.hidden = true;
        el.overlay.setAttribute('aria-hidden', 'true');
        el.media.textContent = '';
        clearNote();
        if (back && back.focus) back.focus({ preventScroll: true });
      }, reduceMotion ? 0 : 450);
    }

    function trapTab(e) {
      if (e.key !== 'Tab') return;
      const f = el.card.querySelectorAll('button, a[href], iframe, video');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    /* --- navigation to Page 4 (integration point) --- */
    function goToPage4() {
      if (leaving) return;
      document.dispatchEvent(new CustomEvent('birthday:page4')); // Page 4 code can listen for this
      const next = document.getElementById(PAGE4_SCREEN_ID);
      if (!next) {
        console.info(`[Page 3] Page 4 isn't built yet (no #${PAGE4_SCREEN_ID}).`);
        burstAt(el.next, { count: 30, power: .8, petals: .4 });
        return;
      }
      leaving = true;
      goTo(el.screen, next, () => Page4.enter());
    }

    return { enter };
  })();

  // Testing shortcut: open the site with ?page3 to jump straight to the island.
  if (new URLSearchParams(location.search).has('page3')) {
    ui.cakeScreen.hidden = true;
    ui.finalScreen.hidden = false;
    Island.enter();
  }
    /* =====================================================
     PAGE 4: EVERY SECOND OF YOU
     ===================================================== */

  // ╔═══════════════════════════════════════════════════════════╗
  // ║  EDIT ME  —  Page 4 configuration                         ║
  // ╚═══════════════════════════════════════════════════════════╝

  // Her birthday. NO timezone is stored here on purpose.
  // The exact birth time is unknown, so we use MIDNIGHT (12:00 AM) on this date as an
  // approximation. The very first time the page runs, that midnight is built in the
  // visitor's own local timezone and saved (see establishAnchor). After that it is
  // loaded, never rebuilt, so travelling or changing timezones never resets her age.
  const BIRTH = { year: 2008, month: 12, day: 8, hour: 0, minute: 0 };

  const ANCHOR_STORE_KEY = 'birthday:birth-anchor:v1';
  const PAGE5_SCREEN_ID = 'page5-screen'; // Page 5 hook: give your Page 5 <section> this id

  const Page4 = (() => {
    const el = {
      screen: $('page4-screen'),
      cosmos: $('cosmos'),
      total: $('p4-total'),
      years: $('u-years'), days: $('u-days'), hours: $('u-hours'),
      minutes: $('u-minutes'), seconds: $('u-seconds'),
      sr: $('p4-sr'),
      time: $('p4-time'), ldate: $('p4-ldate'), zone: $('p4-zone'),
      ring: $('p4-ring'), date: $('p4-date'),
      next: $('p4-continue')
    };

    let anchor = null, active = false, ready = false, leaving = false;
    let timer = null, revealTimer = null, observer = null;
    const fmt = { tz: undefined, time: null, date: null, zone: null };

    const pad = (n, w) => String(n).padStart(w, '0');
    const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

    /* ---------- Timezone (no GPS, no external services) ---------- */
    function detectTz() {
      // Dev-only: ?tz=Asia/Tokyo simulates travelling (changes the local clock card ONLY).
      const o = new URLSearchParams(location.search).get('tz');
      if (o) { try { new Intl.DateTimeFormat('en-US', { timeZone: o }); return o; } catch (_) {} }
      try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch (_) { return undefined; }
    }

    /* ---------- The fixed starting timestamp ---------- */
    function establishAnchor() {
      const key = `${BIRTH.year}-${pad(BIRTH.month, 2)}-${pad(BIRTH.day, 2)}T${pad(BIRTH.hour, 2)}:${pad(BIRTH.minute, 2)}`;
      const sane = (ts) => Number.isFinite(ts) && Math.abs(ts - Date.UTC(BIRTH.year, BIRTH.month - 1, BIRTH.day)) < 2 * 86400000;
      try {
        const saved = JSON.parse(localStorage.getItem(ANCHOR_STORE_KEY) || 'null');
        if (saved && saved.key === key && sane(saved.ts)) return saved; // already established: reuse, never rebuild
      } catch (_) {}
      // First run: midnight on her birthday, in THIS device's local timezone.
      const ts = new Date(BIRTH.year, BIRTH.month - 1, BIRTH.day, BIRTH.hour, BIRTH.minute, 0, 0).getTime();
      const a = { key, ts, tz: detectTz() || null };
      try { localStorage.setItem(ANCHOR_STORE_KEY, JSON.stringify(a)); } catch (_) {}
      return a;
    }

    /* ---------- Age maths (always recomputed from the real clock) ---------- */
    function breakdown(nowMs) {
      const total = Math.max(0, Math.floor((nowMs - anchor.ts) / 1000));
      // Years = whole anniversaries since the anchor instant. UTC calendar maths, so leap
      // years are handled by Date.UTC and nothing depends on the viewer's timezone.
      const a = new Date(anchor.ts);
      const ann = (n) => Date.UTC(a.getUTCFullYear() + n, a.getUTCMonth(), a.getUTCDate(),
                                  a.getUTCHours(), a.getUTCMinutes(), a.getUTCSeconds());
      let years = Math.max(0, new Date(nowMs).getUTCFullYear() - a.getUTCFullYear());
      while (years > 0 && ann(years) > nowMs) years--;
      while (ann(years + 1) <= nowMs) years++;
      // The rest is REAL elapsed time since the last anniversary, so a DST change can never
      // make a "day" 23 or 25 hours long.
      const rem = Math.max(0, Math.floor((nowMs - ann(years)) / 1000));
      return {
        total, years,
        days: Math.floor(rem / 86400),
        hours: Math.floor((rem % 86400) / 3600),
        minutes: Math.floor((rem % 3600) / 60),
        seconds: rem % 60
      };
    }

    /* ---------- Digit rendering (only changed digits animate) ---------- */
    function setDigits(box, str, animate) {
      if (box._str === str) return;
      if (box.childElementCount !== str.length) {
        box.textContent = '';
        for (const ch of str) {
          const s = document.createElement('span');
          s.className = ch === ',' ? 'cm' : 'dg';
          s.textContent = ch;
          box.appendChild(s);
        }
      } else {
        const kids = box.children;
        for (let i = 0; i < str.length; i++) {
          if (kids[i].textContent === str[i]) continue;
          kids[i].textContent = str[i];
          if (animate && !reduceMotion && str[i] !== ',') {
            kids[i].classList.remove('tick'); void kids[i].offsetWidth; kids[i].classList.add('tick');
          }
        }
      }
      box._str = str;
    }

    /* ---------- Local clock ---------- */
    function localClock(nowMs) {
      const tz = detectTz(); // re-checked every tick so travel / DST is picked up
      if (!fmt.time || fmt.tz !== tz) {
        const o = tz ? { timeZone: tz } : {};
        fmt.tz = tz;
        fmt.time = new Intl.DateTimeFormat('en-US', { ...o, hour: 'numeric', minute: '2-digit', second: '2-digit' });
        fmt.date = new Intl.DateTimeFormat('en-US', { ...o, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
        fmt.zone = new Intl.DateTimeFormat('en-US', { ...o, timeZoneName: 'short' });
      }
      const part = fmt.zone.formatToParts(nowMs).find((p) => p.type === 'timeZoneName');
      const name = tz ? tz.replace(/_/g, ' ') : 'Your local time';
      return {
        time: fmt.time.format(nowMs),
        date: fmt.date.format(nowMs),
        zone: part && part.value ? `${name} · ${part.value}` : name
      };
    }

    /* ---------- The tick ---------- */
    function tick(first) {
      const now = Date.now();
      const b = breakdown(now);
      const anim = !first;
      setDigits(el.total, group(b.total), anim);
      setDigits(el.years, String(b.years), anim);
      setDigits(el.days, pad(b.days, 3), anim);
      setDigits(el.hours, pad(b.hours, 2), anim);
      setDigits(el.minutes, pad(b.minutes, 2), anim);
      setDigits(el.seconds, pad(b.seconds, 2), anim);
      const c = localClock(now);
      setText(el.time, c.time); setText(el.ldate, c.date); setText(el.zone, c.zone);
      if (first || b.seconds === 0) { // screen readers get a calm, once-a-minute update
        el.sr.textContent = `You have been here for about ${group(b.total)} seconds.`;
      }
    }

    function loop() {
      tick(false);
      timer = setTimeout(loop, 1000 - (Date.now() % 1000) + 8); // land just after each second boundary
    }
    function stopLoop() { clearTimeout(timer); timer = null; }

    // Tab suspended / resumed: recompute straight from the clock (nothing is "counted up")
    function onVis() {
      if (!active) return;
      stopLoop();
      if (!document.hidden) loop();
    }

    /* ---------- Visual setup ---------- */
    function buildSky() {
      const wide = window.innerWidth >= 600;
      const make = (n, colors, blur) => Array.from({ length: n }, () =>
        `${rand(1, 99).toFixed(1)}vw ${rand(1, 99).toFixed(1)}vh ${blur}px 0 ${colors[Math.floor(Math.random() * colors.length)]}`
      ).join(',');
      const soft = ['rgba(250,248,245,.9)', 'rgba(163,184,174,.8)', 'rgba(212,175,55,.85)'];
      $('sky-a').style.boxShadow = make(wide ? 70 : 40, soft, 0);
      $('sky-b').style.boxShadow = make(wide ? 28 : 16, soft, 0);
      $('sky-c').style.boxShadow = make(wide ? 12 : 7, ['rgba(212,175,55,.95)', 'rgba(250,248,245,.95)'], 4);
    }

    function buildRing() {
      let dots = '';
      for (let i = 0; i < 18; i++) { // eighteen little stars
        const a = (i / 18) * Math.PI * 2 - Math.PI / 2;
        dots += `<circle class="rd" cx="${(50 * Math.cos(a)).toFixed(2)}" cy="${(50 * Math.sin(a)).toFixed(2)}" r="${i === 0 ? 2.4 : 1.6}"` +
                `${i === 0 ? ' fill="#B81D24"' : ''} style="animation-delay:${(i * 0.17).toFixed(2)}s"/>`;
      }
      el.ring.innerHTML =
        '<svg viewBox="-60 -60 120 120" aria-hidden="true" focusable="false">' +
        '<circle r="50" fill="none" stroke="#D4AF37" stroke-opacity=".35" stroke-width=".8"/>' +
        '<circle r="42" fill="none" stroke="#D4AF37" stroke-opacity=".18" stroke-width=".6" stroke-dasharray="1 3"/>' +
        `<g fill="#D4AF37">${dots}</g>` +
        '<text x="0" y="12" text-anchor="middle" font-family="Cormorant Garamond, Georgia, serif" font-style="italic" font-size="34" fill="#FAF8F5">18</text></svg>';
    }

    function setupReveal() {
      const items = el.screen.querySelectorAll('.rv');
      if (reduceMotion || !('IntersectionObserver' in window)) { items.forEach((i) => i.classList.add('is-visible')); return; }
      observer = new IntersectionObserver((entries) => {
        entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-visible'); observer.unobserve(e.target); } });
      }, { threshold: 0.2 });
      items.forEach((i) => observer.observe(i));
    }

    /* ---------- Enter / leave ---------- */
    function enter() {
      if (active) return;
      active = true; leaving = false;
      if (!anchor) anchor = establishAnchor();
      if (!ready) {
        ready = true;
        buildRing();
        // date text comes from BIRTH so the config is the single source of truth
        el.date.textContent = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })
          .format(Date.UTC(BIRTH.year, BIRTH.month - 1, BIRTH.day, 12));
      }
      buildSky();

      document.documentElement.classList.add('is-cosmos');
      el.cosmos.classList.remove('is-out');
      el.cosmos.hidden = false;
      void el.cosmos.offsetWidth; // restart the entrance animations
      el.cosmos.classList.add('is-in');
      el.screen.classList.add('is-in');

      tick(true);
      stopLoop();
      timer = setTimeout(loop, 1000 - (Date.now() % 1000) + 8);
      document.addEventListener('visibilitychange', onVis);
      el.next.addEventListener('click', goToPage5);
      revealTimer = setTimeout(setupReveal, reduceMotion ? 0 : 5600); // below-the-fold items wait for the intro
    }

    function leave() {
      active = false;
      stopLoop();
      clearTimeout(revealTimer);
      if (observer) { observer.disconnect(); observer = null; }
      document.removeEventListener('visibilitychange', onVis);
      el.next.removeEventListener('click', goToPage5);
      el.cosmos.classList.add('is-out');
      setTimeout(() => {
        if (active) return;
        el.cosmos.hidden = true;
        el.cosmos.classList.remove('is-in');
        el.screen.classList.remove('is-in');
        document.documentElement.classList.remove('is-cosmos');
      }, 1000);
    }

    /* ---------- Navigation to Page 5 (integration point) ---------- */
    function goToPage5() {
      if (leaving) return;
      document.dispatchEvent(new CustomEvent('birthday:page5')); // Page 5 code can listen for this
      const next = document.getElementById(PAGE5_SCREEN_ID);
      if (!next) {
        console.info(`[Page 4] Page 5 isn't built yet (no #${PAGE5_SCREEN_ID}).`);
        const r = el.next.getBoundingClientRect();
        FX.burst(r.left + r.width / 2, r.top, { count: 30, power: .8, petals: .4 });
        return;
      }
      leaving = true;
      leave();
     goTo(el.screen, next, () => Page5.enter()); // when Page 5 exists, pass its enter() as the 3rd argument
    }

    return { enter };
  })();

  // Testing shortcut: open the site with ?page4 to jump straight to Page 4.
  if (new URLSearchParams(location.search).has('page4')) {
    ui.cakeScreen.hidden = true;
    ui.finalScreen.hidden = true;
    $('page4-screen').hidden = false;
    Page4.enter();
  }
    /* =====================================================
     PAGE 5: THE FINAL BLOOM  (procedural spider lily on <canvas>)
     ===================================================== */
  const Page5 = (() => {

    // ╔═══════════════════════════════════════════════════════════╗
    // ║  EDIT ME  —  Page 5 timing and look                       ║
    // ╚═══════════════════════════════════════════════════════════╝
    // Seconds on the page-5 clock. Test faster with ?p5speed=4 on the URL.
    const TL = {
      bud: 0.8,        // bud starts to appear
      stem: 2.0,       // stem starts to thread down from the bud
      stemSpan: 3.2,
      pistil: 8.0,     // first filament emerges
      stamen: 9.0,
      tepal: 10.5,     // long petals begin to open
      full: 22,        // full bloom reached
      pulse: 23,       // first light pulse (repeats every 8s)
      text: 27.5       // "Happy birthday" fades in
    };
    const LOOK = { brightness: 1, density: 1 }; // lower either if it is too bright / heavy
    const SPEED = (() => {
      const v = parseFloat(new URLSearchParams(location.search).get('p5speed'));
      return v > 0 && v <= 10 ? v : 1;
    })();

    const el = {
      screen: $('page5-screen'), canvas: $('bloom-canvas'), title: $('bloom-title'),
      aura: $('bloom-aura'), rays: $('bloom-rays')
    };
    const ctx = el.canvas ? el.canvas.getContext('2d') : null;
    if (!el.screen || !ctx) {
      console.warn('[Page 5] Missing #page5-screen or #bloom-canvas.');
      return { enter() {}, leave() {} };
    }

    /* ---------- helpers ---------- */
    const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
    const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const eIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const mulberry = (a) => () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    /* ---------- glow sprites (pre-rendered once; no shadowBlur) ---------- */
    const RAMP = [[140, 20, 26], [184, 29, 36], [232, 62, 140], [255, 105, 180], [255, 155, 203]];
    const NR = 14, S_GREEN = NR, S_GOLD = NR + 5, S_IVORY = NR + 6, S_PINK = NR + 7;
    const sprites = [];

    function makeSprite(rgb, core, size) {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d'), h = size / 2;
      const lr = Math.round(rgb[0] + (255 - rgb[0]) * core);
      const lg = Math.round(rgb[1] + (255 - rgb[1]) * core);
      const lb = Math.round(rgb[2] + (255 - rgb[2]) * core);
      const base = `${rgb[0]},${rgb[1]},${rgb[2]}`;
      const gr = g.createRadialGradient(h, h, 0, h, h, h);
      gr.addColorStop(0, `rgba(${lr},${lg},${lb},1)`);
      gr.addColorStop(0.2, `rgba(${base},.85)`);
      gr.addColorStop(0.55, `rgba(${base},.22)`);
      gr.addColorStop(1, `rgba(${base},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, size, size);
      return c;
    }
    function buildSprites() {
      for (let k = 0; k < NR; k++) {
        const f = (k / (NR - 1)) * (RAMP.length - 1);
        const i = Math.min(RAMP.length - 2, Math.floor(f)), m = f - i;
        const rgb = [0, 1, 2].map((c) => RAMP[i][c] + (RAMP[i + 1][c] - RAMP[i][c]) * m);
        sprites.push(makeSprite(rgb, 0.45, 48));
      }
      [[24, 96, 66], [46, 125, 91], [80, 170, 120], [120, 205, 155], [170, 235, 195]]
        .forEach((rgb) => sprites.push(makeSprite(rgb, 0.3, 32)));
      sprites.push(makeSprite([212, 175, 55], 0.6, 48));   // gold (anthers)
      sprites.push(makeSprite([250, 248, 245], 0, 32));    // ivory dust
      sprites.push(makeSprite([255, 155, 203], 0.5, 32));  // pink dust
    }

    /* ---------- data (typed arrays: nothing is allocated per frame) ---------- */
    const NF = 14;                  // 0 stem, 1-6 tepals, 7-12 stamens, 13 pistil
    const MAXP = 2600, POOL = 150, NAMB = 55, NBOK = 12;
    const BUD_R = 0.17, BUD_H = 0.55;

    const fCos = new Float32Array(NF), fSin = new Float32Array(NF);
    const fStart = new Float32Array(NF), fDur = new Float32Array(NF);
    const fRip = new Float32Array(NF), fRipF = new Float32Array(NF), fRipPh = new Float32Array(NF);
    const fOpen = new Float32Array(NF).fill(1);
    const finR = new Float32Array(NF * 4), finH = new Float32Array(NF * 4);
    const clsR = new Float32Array(NF * 4), clsH = new Float32Array(NF * 4);
    const curR = new Float32Array(NF * 4), curH = new Float32Array(NF * 4);

    const pKind = new Uint8Array(MAXP), pFil = new Uint8Array(MAXP);
    const pT = new Float32Array(MAXP), pU = new Float32Array(MAXP), pPh = new Float32Array(MAXP);
    const pTw = new Float32Array(MAXP), pArr = new Float32Array(MAXP), pTrav = new Float32Array(MAXP);
    const pOx = new Float32Array(MAXP), pOy = new Float32Array(MAXP), pOz = new Float32Array(MAXP);
    const pSize = new Float32Array(MAXP), pAlpha = new Float32Array(MAXP), pRamp = new Float32Array(MAXP);
    let nP = 0;

    const aX = new Float32Array(NAMB), aY = new Float32Array(NAMB), aS = new Float32Array(NAMB);
    const aV = new Float32Array(NAMB), aPh = new Float32Array(NAMB), aTw = new Float32Array(NAMB);
    const aA = new Float32Array(NAMB), aSpr = new Uint8Array(NAMB);
    const bX = new Float32Array(NBOK), bY = new Float32Array(NBOK), bS = new Float32Array(NBOK);
    const bV = new Float32Array(NBOK), bA = new Float32Array(NBOK), bSpr = new Uint8Array(NBOK);

    const lx = new Float32Array(POOL), ly = new Float32Array(POOL);
    const lvx = new Float32Array(POOL), lvy = new Float32Array(POOL);
    const lLife = new Float32Array(POOL), lMax = new Float32Array(POOL), lSize = new Float32Array(POOL);
    const lSpr = new Uint8Array(POOL), lMode = new Uint8Array(POOL);
    let poolPtr = 0, gatherAcc = 0, driftAcc = 0;

    /* ---------- state ---------- */
    let built = false, active = false, raf = 0, lastNow = 0, T = 0, textShown = false;
    let emaDt = 0.016, skip = 0, lastAura = -1, lastRays = -1;
    let W = 0, H = 0, CX = 0, CY = 0, U = 100, S = 2.5, sizeScale = 1, dpr = 1;
    let PX = 0, PY = 0, PZ = 0, SX = 0, SY = 0, SS = 1, DZ = 0;
    let cYaw = 1, sYaw = 0, cPit = 1, sPit = 0, cRol = 1, sRol = 0;

    /* ---------- build the flower (once, seeded so it is always the same flower) ---------- */
    function build() {
      const rnd = mulberry(20081208);
      const mobile = Math.min(window.innerWidth, window.innerHeight) < 520;
      const dens = (mobile ? 0.78 : 1) * LOOK.density;
      nP = 0;

      const setFil = (f, phi, fr, fh, cr, ch, start, dur, rip, ripF) => {
        fCos[f] = Math.cos(phi); fSin[f] = Math.sin(phi);
        for (let k = 0; k < 4; k++) {
          finR[f * 4 + k] = fr[k]; finH[f * 4 + k] = fh[k];
          clsR[f * 4 + k] = cr[k]; clsH[f * 4 + k] = ch[k];
        }
        fStart[f] = start; fDur[f] = dur; fRip[f] = rip; fRipF[f] = ripF; fRipPh[f] = rnd() * 6.283;
      };
      const add = (kind, fil, t, lat, size, alpha, ramp, arr, trav, mag) => {
        if (nP >= MAXP) return;
        const i = nP++;
        pKind[i] = kind; pFil[i] = fil; pT[i] = t; pU[i] = lat;
        pPh[i] = rnd() * 6.283; pTw[i] = 1 + rnd() * 2.2;
        pSize[i] = size; pAlpha[i] = alpha; pRamp[i] = ramp; pArr[i] = arr; pTrav[i] = trav;
        const a = rnd() * 6.283, b = rnd() * 2 - 1, s = Math.sqrt(1 - b * b), m = mag * (0.4 + 0.6 * rnd());
        pOx[i] = Math.cos(a) * s * m; pOy[i] = b * m * 0.9 + m * 0.25; pOz[i] = Math.sin(a) * s * m;
      };

      // Stem (curve is rebuilt every frame from S)
      setFil(0, 0.35, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], 0, 1, 0, 0);

      // Six long, recurved, rippling tepals
      const order = [0, 1, 2, 3, 4, 5];
      for (let i = 5; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
      for (let i = 0; i < 6; i++) {
        const L = 0.92 + rnd() * 0.2, v = () => (rnd() - 0.5) * 0.08;
        setFil(1 + i, (i / 6) * Math.PI * 2 + 0.25 + (rnd() - 0.5) * 0.3,
          [0, 0.20 * L + v(), 0.72 * L + v(), 1.02 * L + v()],
          [0, 0.62 * L + v(), 0.86 * L + v(), 0.20 * L + v()],
          [0, 0.02, 0.04, 0.05], [0, 0.20 * L, 0.40 * L, 0.58 * L],
          TL.tepal + order[i] * 0.55, 7.5 + rnd(), 0.034 + rnd() * 0.02, 8 + rnd() * 4);
      }
      // Six long curved stamens, tips lifting upward
      for (let i = 0; i < 6; i++) {
        const M = 1.1 + rnd() * 0.2;
        setFil(7 + i, ((i + 0.5) / 6) * Math.PI * 2 + 0.25 + (rnd() - 0.5) * 0.3,
          [0, 0.20 * M, 0.68 * M, 1.0 * M], [0, 0.45 * M, 0.75 * M, 0.92 * M],
          [0, 0.02, 0.03, 0.04], [0, 0.18 * M, 0.36 * M, 0.5 * M],
          TL.stamen + i * 0.5, 6.5 + rnd(), 0.012 + rnd() * 0.008, 7 + rnd() * 3);
      }
      // The pistil: the longest filament, arcing to one side
      setFil(13, 0.9, [0, 0.05, 0.22, 0.5], [0, 0.6, 1.1, 1.45],
        [0, 0.01, 0.02, 0.03], [0, 0.25, 0.45, 0.6], TL.pistil, 5.5, 0.01, 6);

      // Tepal particles: bright edges + a soft centre line
      const tepN = Math.round(150 * dens);
      for (let f = 1; f <= 6; f++) {
        for (let j = 0; j < tepN; j++) {
          const t = (j + rnd()) / tepN, edge = rnd() > 0.45;
          const u = edge ? (rnd() < 0.5 ? -1 : 1) * (0.65 + rnd() * 0.35) : (rnd() - 0.5) * 0.25;
          const w = 0.042 * Math.pow(Math.sin(Math.PI * Math.min(t * 0.94 + 0.03, 1)), 0.7);
          const rb = clamp01(0.04 + 0.96 * Math.pow(t, 1.25) + (rnd() - 0.5) * 0.1);
          add(0, f, t, u * w, edge ? 3 + rnd() * 2 : 5 + rnd() * 3, edge ? 0.5 : 0.26 + rnd() * 0.1, rb,
            fStart[f] + t * fDur[f] * 0.8 + rnd() * fDur[f] * 0.2, 1.4 + rnd() * 1.2, 0.3 + rnd() * 0.9);
        }
      }
      // Stamens + pistil, each tipped with gold anthers
      for (let f = 7; f <= 13; f++) {
        const n = Math.round((f === 13 ? 64 : 72) * dens);
        for (let j = 0; j < n; j++) {
          const t = (j + rnd()) / n;
          add(1, f, t, (rnd() - 0.5) * 0.016, 3 + rnd() * 1.8, 0.55, clamp01(0.2 + 0.8 * t + (rnd() - 0.5) * 0.08),
            fStart[f] + t * fDur[f] * 0.8 + rnd() * fDur[f] * 0.2, 1.4 + rnd() * 1.2, 0.3 + rnd() * 0.8);
        }
        for (let k = 0; k < 7; k++) {
          add(5, f, 0.955 + rnd() * 0.045, (rnd() - 0.5) * 0.05, 6 + rnd() * 4, 0.75, 0,
            fStart[f] + fDur[f] * 0.82 + rnd() * fDur[f] * 0.18 + 0.2, 1.4, 0.5);
        }
      }
      // Stem threads down from the bud
      const stN = Math.round(240 * dens);
      for (let j = 0; j < stN; j++) {
        const t = (j + rnd()) / stN;
        add(3, 0, t, (rnd() - 0.5) * 0.05, 3 + rnd() * 3, 0.34 + rnd() * 0.26, (1 + rnd() * 3) | 0,
          TL.stem + (1 - t) * TL.stemSpan + rnd(), 1.6 + rnd(), 0.25);
      }
      // Bud
      const bdN = Math.round(130 * dens);
      for (let j = 0; j < bdN; j++) {
        const s = (j + rnd()) / bdN;
        add(4, 0, s, rnd() * 6.283, 4 + rnd() * 4, 0.5 + rnd() * 0.3,
          clamp01(0.12 + 0.6 * s + (rnd() - 0.5) * 0.1), TL.bud + rnd() * 1.8, 1.8, 0.4);
      }

      // Ambient dust + bokeh
      for (let k = 0; k < NAMB; k++) {
        aX[k] = Math.random(); aY[k] = Math.random(); aS[k] = 2 + Math.random() * 4;
        aV[k] = 0.004 + Math.random() * 0.012; aPh[k] = Math.random() * 6.283; aTw[k] = 0.6 + Math.random() * 1.6;
        aA[k] = 0.25 + Math.random() * 0.4; aSpr[k] = k % 3 === 0 ? S_GOLD : k % 3 === 1 ? S_IVORY : S_PINK;
      }
      for (let k = 0; k < NBOK; k++) {
        bX[k] = Math.random(); bY[k] = Math.random(); bS[k] = 50 + Math.random() * 90;
        bV[k] = 0.5 + Math.random() * 1.2; bA[k] = 0.05 + Math.random() * 0.08; bSpr[k] = 6 + ((Math.random() * 6) | 0);
      }
    }

    /* ---------- layout ---------- */
    function layout() {
      W = el.screen.clientWidth || window.innerWidth;
      H = el.screen.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      el.canvas.width = Math.round(W * dpr);
      el.canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      U = Math.min(W * 0.30, H * 0.24);
      CX = W / 2;
      CY = Math.max(H * 0.42, U * 1.65 + 14);
      S = Math.max(1.4, (H * 1.02 - CY) / (U * 0.95));
      sizeScale = U / 120;
      const as = U * 5.4, rs = U * 4.8;
      el.aura.style.width = el.aura.style.height = as + 'px';
      el.aura.style.left = (CX - as / 2) + 'px'; el.aura.style.top = (CY - as / 2) + 'px';
      el.rays.style.width = el.rays.style.height = rs + 'px';
      el.rays.style.left = (CX - rs / 2) + 'px'; el.rays.style.top = (CY - rs / 2) + 'px';
    }

    /* ---------- geometry ---------- */
    // Filament point (cubic Bézier in the radial plane, then wrapped around its azimuth).
    function placeFil(f, t, lat) {
      const o = f * 4, mt = 1 - t, b0 = mt * mt * mt, b1 = 3 * mt * mt * t, b2 = 3 * mt * t * t, b3 = t * t * t;
      let r = b0 * curR[o] + b1 * curR[o + 1] + b2 * curR[o + 2] + b3 * curR[o + 3];
      let h = b0 * curH[o] + b1 * curH[o + 1] + b2 * curH[o + 2] + b3 * curH[o + 3];
      const rip = fRip[f];
      if (rip > 0) {
        const k = rip * fOpen[f] * t, a = t * fRipF[f] + fRipPh[f] + T * 0.9;
        lat += Math.sin(a) * k;
        h += Math.cos(a * 0.8) * k * 0.5;
        r += Math.sin(a * 0.7 + 1.3) * k * 0.35;
      }
      PX = r * fCos[f] - lat * fSin[f];
      PZ = r * fSin[f] + lat * fCos[f];
      PY = h;
    }
    // Camera: yaw, pitch, soft perspective, then a tiny breeze-roll around the stem base.
    function cam(x, y, z) {
      const x1 = x * cYaw + z * sYaw, z1 = -x * sYaw + z * cYaw;
      const y2 = y * cPit - z1 * sPit, z2 = y * sPit + z1 * cPit;
      const s = 1 / (1 - z2 * 0.1);
      const px = x1 * s, py = y2 * s, by = py + S;
      SX = CX + (px * cRol - by * sRol) * U;
      SY = CY - (px * sRol + by * cRol - S) * U;
      SS = s; DZ = z2;
    }

    /* ---------- floating pool (gathering dust + petal drift) ---------- */
    function freeSlot() {
      for (let n = 0; n < POOL; n++) { poolPtr = (poolPtr + 1) % POOL; if (lMax[poolPtr] <= 0) return poolPtr; }
      return -1;
    }
    function spawnGather() {
      const k = freeSlot(); if (k < 0) return;
      const a = Math.random() * 6.283, r = U * (0.9 + Math.random() * 1.1);
      lx[k] = CX + Math.cos(a) * r; ly[k] = CY - U * 0.1 + Math.sin(a) * r * 0.8;
      lvx[k] = lvy[k] = 0; lLife[k] = 0; lMax[k] = 3.5 + Math.random() * 2.5;
      lSize[k] = 3 + Math.random() * 3; lSpr[k] = Math.random() < 0.5 ? S_PINK : S_IVORY; lMode[k] = 1;
    }
    function spawnDrift() {
      const k = freeSlot(); if (k < 0) return;
      placeFil(1 + ((Math.random() * 12) | 0), 0.45 + Math.random() * 0.55, 0);
      cam(PX, PY, PZ);
      lx[k] = SX; ly[k] = SY;
      lvx[k] = (Math.random() - 0.5) * 14 * sizeScale; lvy[k] = -(8 + Math.random() * 22) * sizeScale;
      lLife[k] = 0; lMax[k] = 5 + Math.random() * 4;
      lSize[k] = 2.5 + Math.random() * 3; lSpr[k] = Math.random() < 0.55 ? S_PINK : S_GOLD; lMode[k] = 2;
    }

    /* ---------- one frame ---------- */
    function render(dt) {
      const bloomAmt = sstep(TL.tepal - 1, TL.full, T);
      const cm = 0.62 + 0.38 * sstep(11, TL.full + 2, T);
      const env = sstep(0, 2.5, T);
      const breath = 1 + 0.014 * Math.sin(T * 1.1) * bloomAmt;
      const yaw = 0.2 * Math.sin(T * 0.13) + 0.05;
      const pitch = 0.2 + 0.14 * sstep(8, TL.full, T);
      const roll = reduceMotion ? 0 : 0.016 * Math.sin(T * 0.45) + 0.007 * Math.sin(T * 0.93 + 1.3);
      cYaw = Math.cos(yaw); sYaw = Math.sin(yaw);
      cPit = Math.cos(pitch); sPit = Math.sin(pitch);
      cRol = Math.cos(roll); sRol = Math.sin(roll);
      const bright = LOOK.brightness;

      // Bud
      const bs = 0.22 * sstep(0.6, 3.0, T) + 0.38 * sstep(3.5, 9, T) - 0.34 * sstep(12, 21, T);
      const budOpen = sstep(8.5, 13, T);
      const budGlow = 0.65 + 0.7 * sstep(3.5, 8, T);

      // Light pulse travelling out along the filaments
      let pp = -9, auraPulse = 0;
      if (!reduceMotion && T > TL.pulse) {
        const c = (T - TL.pulse) % 8;
        if (c < 3) { pp = c / 2.2 - 0.2; auraPulse = 0.18 * Math.sin(Math.PI * clamp01((pp + 0.2) / 1.4)); }
      }

      // Control points for this frame (closed bud pose -> open pose, plus breeze)
      for (let f = 1; f < NF; f++) {
        const o = eIO(clamp01((T - fStart[f]) / (fDur[f] * 1.15)));
        fOpen[f] = o;
        for (let k = 0; k < 4; k++) {
          const i = f * 4 + k;
          let r = clsR[i] + (finR[i] - clsR[i]) * o, h = clsH[i] + (finH[i] - clsH[i]) * o;
          if (k > 0) {
            const sw = k * 0.016 * (0.4 + 0.6 * o);
            r += Math.sin(T * 0.7 + fRipPh[f] + k * 0.9) * sw;
            h += Math.cos(T * 0.55 + fRipPh[f] * 1.7 + k) * sw * 0.7;
          }
          curR[i] = r * breath; curH[i] = h;
        }
      }
      const sc = Math.min(2.2, S * 0.5);
      curR[0] = 0; curR[1] = -0.06 * sc + Math.sin(T * 0.5 + 1) * 0.025; curR[2] = 0.07 * sc + Math.sin(T * 0.5 + 2) * 0.05; curR[3] = 0;
      curH[0] = -S; curH[1] = -0.68 * S; curH[2] = -0.34 * S; curH[3] = 0;

      // Draw
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';

      for (let k = 0; k < NBOK; k++) { // bokeh
        const x = (bX[k] + Math.sin(T * 0.05 * bV[k] + k) * 0.04) * W;
        let yy = bY[k] - T * 0.004 * bV[k]; yy -= Math.floor(yy);
        const sz = bS[k] * sizeScale;
        ctx.globalAlpha = bA[k] * env * (0.7 + 0.3 * Math.sin(T * 0.3 + k)) * bright;
        ctx.drawImage(sprites[bSpr[k]], x - sz / 2, yy * H - sz / 2, sz, sz);
      }
      for (let k = 0; k < NAMB; k++) { // ambient dust
        let yy = aY[k] - T * aV[k]; yy -= Math.floor(yy);
        const x = (aX[k] + Math.sin(T * 0.25 + aPh[k]) * 0.015) * W, sz = aS[k] * sizeScale;
        ctx.globalAlpha = aA[k] * env * (0.6 + 0.4 * Math.sin(T * aTw[k] + aPh[k]));
        ctx.drawImage(sprites[aSpr[k]], x - sz / 2, yy * H - sz / 2, sz, sz);
      }

      // Soft heart-of-the-flower glow
      cam(0, BUD_H * 0.4 * Math.max(bs, 0.05), 0);
      const halo = U * (0.22 + 0.55 * bs + 0.35 * bloomAmt) * 2;
      const haloA = 0.55 * sstep(0.8, 3, T) * (0.55 + 0.6 * budGlow) * bright;
      ctx.globalAlpha = Math.min(1, haloA * 0.5);
      ctx.drawImage(sprites[5], SX - halo * 1.1, SY - halo * 1.1, halo * 2.2, halo * 2.2);
      ctx.globalAlpha = Math.min(1, haloA * 0.7);
      ctx.drawImage(sprites[9], SX - halo / 2, SY - halo / 2, halo, halo);

      // The flower, made of particles
      for (let i = 0; i < nP; i++) {
        let p = (T - pArr[i]) / pTrav[i];
        if (p <= 0) continue;
        const kind = pKind[i];
        if (skip && kind !== 5 && i % skip === 0) continue;
        if (p > 1) p = 1;
        const e = p < 1 ? 1 - (1 - p) * (1 - p) * (1 - p) : 1;

        let x, y, z;
        if (kind === 4) {
          const s = pT[i], th = pU[i] + T * 0.15;
          let rho = BUD_R * Math.sin(Math.PI * Math.pow(s, 0.8)) * (1 - 0.25 * s);
          rho *= 1 + budOpen * s * 0.9;
          x = rho * Math.cos(th) * bs + Math.sin(T * 0.6) * 0.02 * s * bs;
          z = rho * Math.sin(th) * bs;
          y = s * BUD_H * bs;
        } else {
          placeFil(pFil[i], pT[i], pU[i]);
          x = PX; y = PY; z = PZ;
        }
        if (p < 1) { // dust gathering into place
          const k = 1 - e, wob = Math.sin(e * 3.14159) * 0.12 * Math.sin(pPh[i]);
          x += pOx[i] * k + wob; y += pOy[i] * k + wob * 0.5; z += pOz[i] * k;
        }
        cam(x, y, z);

        let a = pAlpha[i] * (p < 0.25 ? p * 4 : 1) * bright;
        a *= 0.82 + 0.18 * Math.sin(T * pTw[i] + pPh[i]);
        const dsh = 0.88 + 0.2 * DZ; a *= dsh < 0.6 ? 0.6 : dsh > 1.2 ? 1.2 : dsh;

        let pb = 0;
        if (pp > -1 && kind !== 3 && kind !== 4) { const d = pT[i] - pp; pb = Math.exp(-d * d * 40); a *= 1 + 1.6 * pb; }

        let si;
        if (kind === 3) { si = S_GREEN + (pRamp[i] | 0); a *= 0.3 + 0.7 * sstep(0, 0.4, pT[i]); }
        else if (kind === 5) si = S_GOLD;
        else if (kind === 4) { a *= budGlow; si = (clamp01(pRamp[i] * (0.8 + 0.2 * cm)) * (NR - 1) + 0.5) | 0; }
        else si = (clamp01(pRamp[i] * cm + 0.15 * pb) * (NR - 1) + 0.5) | 0;

        const d = pSize[i] * SS * sizeScale * (0.55 + 0.45 * p) * (1 + 0.5 * pb);
        ctx.globalAlpha = a > 1 ? 1 : a;
        ctx.drawImage(sprites[si], SX - d / 2, SY - d / 2, d, d);
      }

      // Gathering dust (awakening) and petal drift (full bloom)
      if (!reduceMotion) {
        gatherAcc += dt * 22 * sstep(4, 7, T) * (1 - sstep(17, 20, T));
        while (gatherAcc >= 1) { gatherAcc -= 1; spawnGather(); }
        driftAcc += dt * 14 * sstep(14, 19, T);
        while (driftAcc >= 1) { driftAcc -= 1; spawnDrift(); }
      }
      const cyT = CY - U * 0.1;
      for (let k = 0; k < POOL; k++) {
        if (lMax[k] <= 0) continue;
        lLife[k] += dt;
        const age = lLife[k] / lMax[k];
        if (age >= 1) { lMax[k] = 0; continue; }
        if (lMode[k] === 1) {
          const dx = CX - lx[k], dy = cyT - ly[k];
          if (dx * dx + dy * dy < U * U * 0.0144) { lMax[k] = 0; continue; }
          lvx[k] += (dx * 0.7 - dy * 0.45) * dt; lvy[k] += (dy * 0.7 + dx * 0.45) * dt;
          const damp = 1 - 1.4 * dt; lvx[k] *= damp; lvy[k] *= damp;
        } else {
          lvx[k] += Math.sin(T * 0.9 + k * 1.7) * 10 * sizeScale * dt;
          lvy[k] -= 6 * sizeScale * dt;
          const damp = 1 - 0.25 * dt; lvx[k] *= damp; lvy[k] *= damp;
        }
        lx[k] += lvx[k] * dt; ly[k] += lvy[k] * dt;
        const sz = lSize[k] * sizeScale;
        ctx.globalAlpha = Math.sin(Math.PI * age) * 0.85 * bright;
        ctx.drawImage(sprites[lSpr[k]], lx[k] - sz / 2, ly[k] - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;

      // CSS light layers follow the bloom
      const aOp = clamp01(0.10 * sstep(1, 6, T) + 0.26 * sstep(6, 12, T) + 0.64 * bloomAmt + auraPulse) * bright;
      if (Math.abs(aOp - lastAura) > 0.004) { lastAura = aOp; el.aura.style.opacity = aOp.toFixed(3); }
      const rOp = 0.85 * sstep(15, TL.full + 3, T);
      if (Math.abs(rOp - lastRays) > 0.004) { lastRays = rOp; el.rays.style.opacity = rOp.toFixed(3); }

      // The final words
      if (!textShown && T >= TL.text) { textShown = true; el.title.classList.add('is-shown'); }
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      let dt = (now - lastNow) / 1000; lastNow = now;
      if (!(dt > 0)) dt = 0.016;
      if (dt > 0.1) dt = 0.1;
      emaDt += (dt - emaDt) * 0.05;
      if (T > 4 && emaDt > 0.032 && skip !== 2) { skip = skip === 0 ? 3 : 2; emaDt = 0.016; } // slow device: draw fewer particles
      T += dt * SPEED;
      render(dt * SPEED);
    }

    /* ---------- lifecycle ---------- */
    function onResize() { if (!active) return; layout(); if (reduceMotion) render(0); }
    function onVis() {
      if (!active || reduceMotion) return;
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else if (!raf) { lastNow = performance.now(); raf = requestAnimationFrame(frame); }
    }

    function enter() {
      if (active) return;
      active = true;
      if (!built) { built = true; buildSprites(); build(); }
      document.documentElement.classList.add('is-bloom');
      el.title.classList.remove('is-shown');
      textShown = false; T = 0; skip = 0; emaDt = 0.016; lastAura = lastRays = -1;
      gatherAcc = driftAcc = 0; lMax.fill(0);
      layout();
      window.addEventListener('resize', onResize);
      document.addEventListener('visibilitychange', onVis);
      if (reduceMotion) { // calm, fully-bloomed still frame
        T = TL.text + 6;
        render(0);
      } else {
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }

    function leave() {
      active = false;
      cancelAnimationFrame(raf); raf = 0;
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      document.documentElement.classList.remove('is-bloom');
    }
    window.addEventListener('pagehide', leave);

    return { enter, leave };
  })();

  // Testing shortcut: open the site with ?page5 to jump straight to the finale.
  if (new URLSearchParams(location.search).has('page5')) {
    ui.cakeScreen.hidden = true;
    ui.finalScreen.hidden = true;
    $('page5-screen').hidden = false;
    Page5.enter();
  }
  /* =====================================================
     Lifecycle: free the mic, pause audio
     ===================================================== */
  window.addEventListener('pagehide', () => {
    detector.stop();
    clearTimeout(timer);
    Music.stop();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      Music.pause();
      if (mode === 'listening' || mode === 'starting') { detector.stop(); setMode('idle'); }
    } else {
      Music.resume();
    }
  });
})();
