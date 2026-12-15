const SFX_STORAGE_KEY = 'wcmath_sfx_muted';
let audioCtx = null;
let globalListenerBound = false;

export function isSfxMuted() {
  try {
    return localStorage.getItem(SFX_STORAGE_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function setSfxMuted(muted) {
  try {
    localStorage.setItem(SFX_STORAGE_KEY, muted ? '1' : '0');
  } catch (e) {}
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
    btn.title = muted ? 'เสียงปิดอยู่ (คลิกเพื่อเปิด)' : 'เสียงเปิดอยู่ (คลิกเพื่อปิด)';
    btn.style.opacity = muted ? '0.62' : '1';
    btn.style.borderColor = muted ? 'rgba(239,68,68,0.45)' : 'rgba(45,212,191,0.45)';
    btn.style.color = muted ? '#fca5a5' : '#2dd4bf';
    const labelEl = btn.querySelector('[data-sfx-label]');
    if (labelEl) labelEl.textContent = muted ? 'ปิดเสียง' : 'เปิดเสียง';
    const iconEl = btn.querySelector('i[data-lucide], svg');
    if (iconEl) {
      btn.setAttribute('aria-pressed', String(!muted));
    }
  });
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
  g.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.02, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

export function playSfx(name, arg = '') {
  if (isSfxMuted()) return;
  try {
    const ctx = getCtx();
    if (!ctx) return;

    if (name === 'click') {
      tone(ctx, { freq: 620, endFreq: 780, type: 'triangle', dur: 0.055, gain: 0.045 });
    } else if (name === 'coin') {
      tone(ctx, { freq: 987.77, type: 'sine', start: 0, dur: 0.09, gain: 0.07 });
      tone(ctx, { freq: 1318.51, type: 'sine', start: 0.07, dur: 0.18, gain: 0.08 });
    } else if (name === 'draw') {
      tone(ctx, { freq: 340, endFreq: 690, type: 'triangle', start: 0, dur: 0.11, gain: 0.065 });
    } else if (name === 'dice') {
      tone(ctx, { freq: 520, endFreq: 380, type: 'square', start: 0, dur: 0.05, gain: 0.035 });
      tone(ctx, { freq: 640, endFreq: 460, type: 'square', start: 0.07, dur: 0.05, gain: 0.035 });
      tone(ctx, { freq: 780, endFreq: 880, type: 'triangle', start: 0.14, dur: 0.1, gain: 0.05 });
    } else if (name === 'packOpen') {
      [440, 554.37, 659.25, 880, 1108.73].forEach((f, idx) => {
        tone(ctx, { freq: f, type: 'triangle', start: idx * 0.06, dur: 0.24, gain: 0.065 });
      });
    } else if (name === 'reveal') {
      const rar = String(arg || '').toUpperCase();
      if (rar === 'UR' || rar === 'SR') {
        [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, idx) => {
          tone(ctx, { freq: f, type: 'sine', start: idx * 0.055, dur: 0.28, gain: 0.075 });
        });
      } else {
        tone(ctx, { freq: 587.33, endFreq: 880, type: 'triangle', start: 0, dur: 0.14, gain: 0.06 });
      }
    } else if (name === 'attack') {
      tone(ctx, { freq: 220, endFreq: 68, type: 'sawtooth', start: 0, dur: 0.16, gain: 0.09 });
      tone(ctx, { freq: 440, endFreq: 160, type: 'square', start: 0.02, dur: 0.1, gain: 0.04 });
    } else if (name === 'victory') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        tone(ctx, { freq: f, type: 'triangle', start: idx * 0.1, dur: idx === 3 ? 0.36 : 0.16, gain: 0.08 });
      });
    } else if (name === 'defeat') {
      [392, 349.23, 311.13, 261.63].forEach((f, idx) => {
        tone(ctx, { freq: f, type: 'sine', start: idx * 0.13, dur: 0.22, gain: 0.07 });
      });
    }
  } catch (e) {}
}

export function initGlobalSfxClickFeedback() {
  if (globalListenerBound) return;
  globalListenerBound = true;
  document.addEventListener('click', (e) => {
    const target = e.target?.closest?.(
      '.btn-arcane, .btn-gold, .btn-violet, .btn-ghost, .btn-danger-outline, .nav-pill-btn, .tcg-menu-card, .quick-fab-item, .quick-fab-main, .mobile-bottom-nav button, .adm-side-btn'
    );
    if (!target || target.disabled || target.hasAttribute('data-sfx-toggle')) return;
    playSfx('click');
  }, { passive: true });
}