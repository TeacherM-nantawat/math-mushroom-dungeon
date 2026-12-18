import { iconHtml, refreshIcons } from './icons.js';

const SFX_STORAGE_KEY = 'wcmath_sfx_muted';
const BGM_STORAGE_KEY = 'wcmath_bgm_muted';
const BGM_VOLUME = 0.2;

const SFX_FILES = {
  click: '/audio/click.mp3',
  coin: '/audio/coin-gain.mp3',
  coinToss: '/audio/coin-toss.mp3',
  coinLand: '/audio/coin-land.mp3',
  dice: '/audio/dice-roll.mp3',
  draw: '/audio/card-draw.mp3',
  shuffle: '/audio/card-shuffle.mp3',
  cardPlay: '/audio/card-play.mp3',
  spell: '/audio/spell-cast.mp3',
  packRip: '/audio/pack-rip.mp3',
  packOpen: '/audio/pack-open.mp3',
  reveal: '/audio/card-reveal.mp3',
  revealRare: '/audio/card-reveal-rare.mp3',
  wheelTick: '/audio/wheel-tick.mp3',
  attack: '/audio/attack.mp3',
  victory: '/audio/victory.mp3',
  defeat: '/audio/defeat.mp3'
};

const BGM_FILES = {
  real: '/audio/bgm-real.mp3',
  mathworld: '/audio/bgm-mathworld.mp3',
  battle: '/audio/bgm-battle.mp3'
};

let audioCtx = null;
let noiseBuffer = null;
let globalListenerBound = false;

const sfxBufferCache = new Map(); // key -> AudioBuffer | 'missing' | 'loading'
const bgmProbeCache = new Map();  // track -> 'ready' | 'missing' | 'checking'
let desiredBgmTrack = 'none';
let activeBgmTrack = 'none';
let activeBgmAudio = null;
let bgmFadeTimer = null;
let userUnlockedAudio = false;

export function isSfxMuted() {
  try { return localStorage.getItem(SFX_STORAGE_KEY) === '1'; } catch (e) { return false; }
}

export function setSfxMuted(muted) {
  try { localStorage.setItem(SFX_STORAGE_KEY, muted ? '1' : '0'); } catch (e) {}
  syncAllSfxButtons();
}

export function toggleSfxMuted() {
  const next = !isSfxMuted();
  setSfxMuted(next);
  if (!next) playSfx('click');
  return next;
}

export function syncAllSfxButtons() {
  const muted = isSfxMuted();
  document.querySelectorAll('[data-sfx-toggle]').forEach((btn) => {
    btn.title = muted ? 'เสียงเอฟเฟกต์ปิดอยู่ (คลิกเพื่อเปิด)' : 'เสียงเอฟเฟกต์เปิดอยู่ (คลิกเพื่อปิด)';
    btn.style.opacity = muted ? '0.62' : '1';
    btn.style.borderColor = muted ? 'rgba(239,68,68,0.45)' : 'rgba(45,212,191,0.45)';
    btn.style.color = muted ? '#fca5a5' : '#2dd4bf';
    btn.setAttribute('aria-pressed', String(!muted));
  });
}

export function isBgmMuted() {
  try { return localStorage.getItem(BGM_STORAGE_KEY) === '1'; } catch (e) { return false; }
}

export function setBgmMuted(muted) {
  try { localStorage.setItem(BGM_STORAGE_KEY, muted ? '1' : '0'); } catch (e) {}
  syncAllBgmButtons();
  if (muted) {
    stopActiveBgm();
  } else {
    userUnlockedAudio = true;
    startBgmIfReady();
  }
}

export function toggleBgmMuted() {
  const next = !isBgmMuted();
  setBgmMuted(next);
  return next;
}

export function syncAllBgmButtons() {
  const muted = isBgmMuted();
  let needsRefresh = false;
  document.querySelectorAll('[data-bgm-toggle]').forEach((btn) => {
    btn.title = muted ? 'เพลงคลอปิดอยู่ (คลิกเพื่อเปิด)' : 'เพลงคลอเปิดอยู่ (คลิกเพื่อปิด)';
    btn.style.opacity = muted ? '0.62' : '1';
    btn.style.borderColor = muted ? 'rgba(239,68,68,0.45)' : 'rgba(252,211,77,0.45)';
    btn.style.color = muted ? '#fca5a5' : '#fcd34d';
    btn.setAttribute('aria-pressed', String(!muted));
    const sz = Number(btn.dataset.bgmSize || 15);
    const wantedIcon = muted ? 'volume-x' : 'music';
    if (btn.dataset.curIcon !== wantedIcon) {
      btn.dataset.curIcon = wantedIcon;
      btn.innerHTML = iconHtml(wantedIcon, sz);
      needsRefresh = true;
    }
  });
  if (needsRefresh) refreshIcons();
}

function getCtx() {
  if (typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  if (!audioCtx) audioCtx = new AudioCtor();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx) {
  if (noiseBuffer) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 0.6);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buf;
  return buf;
}

function tone(ctx, { freq = 440, endFreq = null, type = 'sine', start = 0, dur = 0.12, gain = 0.08 }) {
  const now = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
  }
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.018, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

function noiseBurst(ctx, { filterType = 'bandpass', freq = 1400, endFreq = null, q = 1.6, start = 0, dur = 0.1, gain = 0.12 }) {
  const now = ctx.currentTime + start;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, now);
  if (endFreq && endFreq !== freq) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), now + dur);
  }
  filter.Q.value = q;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.015, dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start(now);
  src.stop(now + dur + 0.02);
}

async function loadSfxBuffer(cacheKey, url) {
  if (sfxBufferCache.has(cacheKey)) return;
  sfxBufferCache.set(cacheKey, 'loading');
  try {
    const res = await fetch(url);
    const cType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || cType.includes('text/html')) {
      sfxBufferCache.set(cacheKey, 'missing');
      return;
    }
    const arr = await res.arrayBuffer();
    const ctx = getCtx();
    if (!ctx) { sfxBufferCache.set(cacheKey, 'missing'); return; }
    const decoded = await ctx.decodeAudioData(arr);
    sfxBufferCache.set(cacheKey, decoded);
  } catch (e) {
    sfxBufferCache.set(cacheKey, 'missing');
  }
}

function playDecodedBuffer(ctx, buf, volume = 0.75) {
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = buf;
  g.gain.value = volume;
  src.connect(g);
  g.connect(ctx.destination);
  src.start();
}

function playSynthFallback(ctx, name, arg = '') {
  if (name === 'click') {
    tone(ctx, { freq: 580, endFreq: 740, type: 'triangle', dur: 0.045, gain: 0.045 });
  } else if (name === 'coin') {
    tone(ctx, { freq: 987.77, type: 'sine', start: 0, dur: 0.09, gain: 0.07 });
    tone(ctx, { freq: 1318.51, type: 'sine', start: 0.07, dur: 0.19, gain: 0.08 });
  } else if (name === 'coinToss') {
    tone(ctx, { freq: 1950, endFreq: 2650, type: 'sine', start: 0, dur: 0.14, gain: 0.065 });
    tone(ctx, { freq: 2950, endFreq: 3400, type: 'triangle', start: 0.02, dur: 0.11, gain: 0.035 });
    [0.14, 0.24, 0.34, 0.45, 0.58, 0.72].forEach((t, i) => {
      tone(ctx, { freq: 2100 + (i % 2) * 320, type: 'sine', start: t, dur: 0.038, gain: 0.028 });
    });
  } else if (name === 'coinLand') {
    tone(ctx, { freq: 1750, endFreq: 1620, type: 'sine', start: 0, dur: 0.16, gain: 0.075 });
    tone(ctx, { freq: 2680, type: 'triangle', start: 0.01, dur: 0.11, gain: 0.035 });
  } else if (name === 'dice') {
    [0, 0.08, 0.17, 0.29, 0.44].forEach((t, i) => {
      const pitch = 950 + (i % 3) * 260;
      noiseBurst(ctx, { filterType: 'bandpass', freq: pitch, q: 2.2, start: t, dur: 0.045, gain: 0.13 });
      tone(ctx, { freq: 190 - i * 12, endFreq: 95, type: 'triangle', start: t, dur: 0.045, gain: 0.05 });
    });
  } else if (name === 'draw') {
    noiseBurst(ctx, { filterType: 'bandpass', freq: 1100, endFreq: 2900, q: 1.5, start: 0, dur: 0.11, gain: 0.13 });
    tone(ctx, { freq: 380, endFreq: 680, type: 'triangle', start: 0.01, dur: 0.08, gain: 0.035 });
  } else if (name === 'shuffle') {
    [0, 0.055, 0.11, 0.165, 0.22].forEach((t, i) => {
      noiseBurst(ctx, { filterType: 'bandpass', freq: 1600 + i * 150, q: 1.8, start: t, dur: 0.042, gain: 0.12 });
    });
  } else if (name === 'cardPlay') {
    tone(ctx, { freq: 150, endFreq: 58, type: 'triangle', start: 0, dur: 0.09, gain: 0.11 });
    noiseBurst(ctx, { filterType: 'lowpass', freq: 900, start: 0, dur: 0.05, gain: 0.1 });
  } else if (name === 'spell') {
    tone(ctx, { freq: 440, endFreq: 880, type: 'triangle', start: 0, dur: 0.18, gain: 0.065 });
    tone(ctx, { freq: 659.25, endFreq: 1318.5, type: 'sine', start: 0.06, dur: 0.22, gain: 0.055 });
    noiseBurst(ctx, { filterType: 'highpass', freq: 2400, endFreq: 4200, start: 0.02, dur: 0.2, gain: 0.045 });
  } else if (name === 'packRip') {
    noiseBurst(ctx, { filterType: 'highpass', freq: 2200, endFreq: 3800, q: 1.2, start: 0, dur: 0.24, gain: 0.14 });
    noiseBurst(ctx, { filterType: 'bandpass', freq: 3100, q: 2.5, start: 0.08, dur: 0.18, gain: 0.1 });
  } else if (name === 'packOpen') {
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, idx) => {
      tone(ctx, { freq: f, type: 'triangle', start: idx * 0.06, dur: 0.25, gain: 0.065 });
    });
  } else if (name === 'reveal') {
    const rar = String(arg || '').toUpperCase();
    if (rar === 'UR' || rar === 'SR') {
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, idx) => {
        tone(ctx, { freq: f, type: 'sine', start: idx * 0.055, dur: 0.28, gain: 0.075 });
      });
    } else {
      noiseBurst(ctx, { filterType: 'bandpass', freq: 1800, start: 0, dur: 0.06, gain: 0.08 });
      tone(ctx, { freq: 587.33, endFreq: 880, type: 'triangle', start: 0.02, dur: 0.14, gain: 0.06 });
    }
  } else if (name === 'wheelTick') {
    tone(ctx, { freq: 1120, endFreq: 420, type: 'triangle', start: 0, dur: 0.025, gain: 0.065 });
  } else if (name === 'attack') {
    tone(ctx, { freq: 220, endFreq: 62, type: 'sawtooth', start: 0, dur: 0.16, gain: 0.09 });
    noiseBurst(ctx, { filterType: 'lowpass', freq: 1400, start: 0, dur: 0.11, gain: 0.12 });
  } else if (name === 'victory') {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      tone(ctx, { freq: f, type: 'triangle', start: idx * 0.1, dur: idx === 3 ? 0.36 : 0.16, gain: 0.08 });
    });
  } else if (name === 'defeat') {
    [392, 349.23, 311.13, 261.63].forEach((f, idx) => {
      tone(ctx, { freq: f, type: 'sine', start: idx * 0.13, dur: 0.22, gain: 0.07 });
    });
  }
}

export function playSfx(name, arg = '') {
  if (isSfxMuted()) return;
  try {
    const ctx = getCtx();
    if (!ctx) return;

    let key = name;
    if (name === 'reveal' && ['SR', 'UR'].includes(String(arg || '').toUpperCase())) {
      key = 'revealRare';
    }
    const url = SFX_FILES[key];
    if (url) {
      const cached = sfxBufferCache.get(key);
      if (cached && typeof cached !== 'string') {
        playDecodedBuffer(ctx, cached, key === 'click' ? 0.45 : 0.78);
        return;
      }
      if (!cached) loadSfxBuffer(key, url);
    }
    playSynthFallback(ctx, name, arg);
  } catch (e) {}
}

// --- BGM Controller (Auto-unlock, Smooth Fade, Auto-Pause on Tab Switch) ---
function stopActiveBgm() {
  if (bgmFadeTimer) { clearInterval(bgmFadeTimer); bgmFadeTimer = null; }
  if (activeBgmAudio) {
    try {
      activeBgmAudio.pause();
      activeBgmAudio.currentTime = 0;
    } catch (e) {}
    activeBgmAudio = null;
  }
  activeBgmTrack = 'none';
}

async function probeBgmTrack(track) {
  const url = BGM_FILES[track];
  if (!url) return false;
  const st = bgmProbeCache.get(track);
  if (st === 'ready') return true;
  if (st === 'missing' || st === 'checking') return false;

  bgmProbeCache.set(track, 'checking');
  try {
    const res = await fetch(url, { method: 'HEAD' });
    const cType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && !cType.includes('text/html')) {
      bgmProbeCache.set(track, 'ready');
      return true;
    }
  } catch (e) {}
  bgmProbeCache.set(track, 'missing');
  return false;
}

async function startBgmIfReady() {
  if (!userUnlockedAudio || isBgmMuted() || desiredBgmTrack === 'none' || document.hidden) return;
  const target = desiredBgmTrack;
  if (activeBgmTrack === target && activeBgmAudio) {
    if (activeBgmAudio.paused) activeBgmAudio.play().catch(() => {});
    return;
  }
  const ok = await probeBgmTrack(target);
  if (!ok || desiredBgmTrack !== target || isBgmMuted() || document.hidden) return;

  stopActiveBgm();
  const audio = new Audio(BGM_FILES[target]);
  audio.loop = true;
  audio.volume = 0.02;
  activeBgmAudio = audio;
  activeBgmTrack = target;

  audio.play().then(() => {
    let v = 0.02;
    bgmFadeTimer = setInterval(() => {
      if (!activeBgmAudio || activeBgmAudio !== audio || isBgmMuted()) {
        clearInterval(bgmFadeTimer);
        return;
      }
      v = Math.min(BGM_VOLUME, v + 0.03);
      audio.volume = v;
      if (v >= BGM_VOLUME) clearInterval(bgmFadeTimer);
    }, 60);
  }).catch(() => {
    stopActiveBgm();
  });
}

export function setBgmTrack(track = 'none') {
  if (desiredBgmTrack === track) return;
  desiredBgmTrack = track;
  if (track === 'none') {
    stopActiveBgm();
    return;
  }
  if (activeBgmTrack !== track) {
    stopActiveBgm();
    startBgmIfReady();
  }
}

export function initGlobalSfxClickFeedback() {
  if (globalListenerBound) return;
  globalListenerBound = true;

  const unlockAudio = () => {
    if (!userUnlockedAudio) {
      userUnlockedAudio = true;
      getCtx();
      Object.entries(SFX_FILES).forEach(([k, u]) => loadSfxBuffer(k, u));
      startBgmIfReady();
    }
  };
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('keydown', unlockAudio, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (activeBgmAudio && !activeBgmAudio.paused) activeBgmAudio.pause();
    } else if (!isBgmMuted() && desiredBgmTrack !== 'none') {
      if (activeBgmAudio) activeBgmAudio.play().catch(() => {});
      else startBgmIfReady();
    }
  });

  document.addEventListener('click', (e) => {
    const target = e.target?.closest?.(
      '.btn-arcane, .btn-gold, .btn-violet, .btn-ghost, .btn-danger-outline, .nav-pill-btn, .tcg-menu-card, .quick-fab-item, .quick-fab-main, .mobile-bottom-nav button, .adm-side-btn'
    );
    if (!target || target.disabled || target.hasAttribute('data-sfx-toggle') || target.hasAttribute('data-bgm-toggle')) return;
    playSfx('click');
  }, { passive: true });
}