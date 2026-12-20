import { iconHtml, refreshIcons } from './icons.js';
import { playSfx } from './soundFx.js';

let activeCleanup = null;

function ensureSpotlightStyles() {
  if (document.getElementById('mw-spotlight-styles')) return;
  const st = document.createElement('style');
  st.id = 'mw-spotlight-styles';
  st.textContent = `
    .mw-spot-root {
      position: fixed;
      inset: 0;
      z-index: 99980;
      pointer-events: none;
    }
    .mw-spot-blocker {
      position: fixed;
      background: transparent;
      pointer-events: auto;
      z-index: 99981;
    }
    .mw-spot-ring {
      position: fixed;
      z-index: 99982;
      border-radius: 14px;
      border: 2.5px solid #fcd34d;
      box-shadow: 0 0 0 9999px rgba(3, 7, 18, 0.8), 0 0 22px rgba(252, 211, 77, 0.65), inset 0 0 14px rgba(45, 212, 191, 0.35);
      pointer-events: none;
      transition: top 0.24s ease, left 0.24s ease, width 0.24s ease, height 0.24s ease;
      animation: mwSpotPulse 1.5s infinite ease-in-out;
    }
    .mw-spot-backdrop-full {
      position: fixed;
      inset: 0;
      z-index: 99981;
      background: rgba(3, 7, 18, 0.82);
      pointer-events: auto;
    }
    @keyframes mwSpotPulse {
      0%, 100% { box-shadow: 0 0 0 9999px rgba(3, 7, 18, 0.8), 0 0 18px rgba(252, 211, 77, 0.55), inset 0 0 10px rgba(45, 212, 191, 0.3); }
      50% { box-shadow: 0 0 0 9999px rgba(3, 7, 18, 0.8), 0 0 30px rgba(45, 212, 191, 0.85), inset 0 0 18px rgba(252, 211, 77, 0.5); }
    }
    .mw-spot-card {
      position: fixed;
      z-index: 99985;
      width: min(92vw, 390px);
      max-height: min(46vh, 340px);
      overflow-y: auto;
      background: linear-gradient(155deg, rgba(15, 23, 42, 0.98), rgba(7, 10, 18, 0.98));
      border: 1.5px solid rgba(252, 211, 77, 0.6);
      border-radius: 16px;
      padding: 14px 16px;
      color: #e2e8f0;
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.72);
      pointer-events: auto;
      font-family: 'Prompt', sans-serif;
      transition: top 0.22s ease, left 0.22s ease, bottom 0.22s ease;
    }
    .mw-spot-head {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 8px;
    }
    .mw-spot-icon {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .mw-spot-body {
      font-size: 0.82rem;
      line-height: 1.55;
      color: #cbd5e1;
      margin-bottom: 12px;
    }
    .mw-spot-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mw-spot-action-hint {
      font-size: 0.74rem;
      color: #fcd34d;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      animation: mwSpotHintBlink 1.3s infinite ease-in-out;
    }
    @keyframes mwSpotHintBlink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.55; }
    }
    @media (max-width: 639px), (max-height: 500px) {
      .mw-spot-card {
        width: min(94vw, 440px);
        max-height: 42vh;
        padding: 12px 14px;
      }
      .mw-spot-body {
        font-size: 0.78rem;
        margin-bottom: 10px;
      }
    }
  `;
  document.head.appendChild(st);
}

export function findVisibleElement(selector) {
  if (!selector) return null;
  const list = document.querySelectorAll(selector);
  for (const el of list) {
    const r = el.getBoundingClientRect();
    const st = window.getComputedStyle(el);
    if (r.width > 0 && r.height > 0 && st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0') {
      return el;
    }
  }
  return null;
}

export function destroySpotlightTour() {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }
  document.getElementById('mw-spotlight-root')?.remove();
}

/**
 * steps: [{
 *   selector?: string | null,
 *   title: string,
 *   bodyHtml: string,
 *   icon?: string,
 *   color?: string,
 *   requireAction?: boolean,
 *   actionText?: string,
 *   nextLabel?: string,
 *   extraBtn?: { label: string, className?: string, onClick: () => void },
 *   onBeforeStep?: () => Promise<void> | void
 * }]
 */
export function runSpotlightTour(steps = [], { onFinish = () => {}, onSkip = () => {} } = {}) {
  destroySpotlightTour();
  ensureSpotlightStyles();

  if (!Array.isArray(steps) || steps.length === 0) {
    onFinish();
    return { advance: () => {}, destroy: () => {} };
  }

  let idx = 0;
  let closed = false;
  let curTargetEl = null;
  let curClickListener = null;

  const root = document.createElement('div');
  root.id = 'mw-spotlight-root';
  root.className = 'mw-spot-root';
  root.innerHTML = `
    <div id="mw-spot-backdrop" class="mw-spot-backdrop-full" style="display:none;"></div>
    <div id="mw-spot-b-top" class="mw-spot-blocker" style="display:none;"></div>
    <div id="mw-spot-b-bottom" class="mw-spot-blocker" style="display:none;"></div>
    <div id="mw-spot-b-left" class="mw-spot-blocker" style="display:none;"></div>
    <div id="mw-spot-b-right" class="mw-spot-blocker" style="display:none;"></div>
    <div id="mw-spot-b-hole" class="mw-spot-blocker" style="display:none;"></div>
    <div id="mw-spot-ring" class="mw-spot-ring" style="display:none;"></div>
    <div id="mw-spot-card" class="mw-spot-card"></div>
  `;
  document.body.appendChild(root);

  const backdropEl = document.getElementById('mw-spot-backdrop');
  const bTop = document.getElementById('mw-spot-b-top');
  const bBottom = document.getElementById('mw-spot-b-bottom');
  const bLeft = document.getElementById('mw-spot-b-left');
  const bRight = document.getElementById('mw-spot-b-right');
  const bHole = document.getElementById('mw-spot-b-hole');
  const ringEl = document.getElementById('mw-spot-ring');
  const cardEl = document.getElementById('mw-spot-card');

  const detachActionListener = () => {
    if (curTargetEl && curClickListener) {
      curTargetEl.removeEventListener('click', curClickListener, true);
    }
    curTargetEl = null;
    curClickListener = null;
  };

  const closeTour = (wasSkipped = false) => {
    if (closed) return;
    closed = true;
    detachActionListener();
    window.removeEventListener('resize', positionNow);
    window.removeEventListener('scroll', positionNow, true);
    root.remove();
    activeCleanup = null;
    if (wasSkipped) onSkip();
    else onFinish();
  };

  activeCleanup = () => {
    closed = true;
    detachActionListener();
    window.removeEventListener('resize', positionNow);
    window.removeEventListener('scroll', positionNow, true);
  };

  const positionNow = () => {
    if (closed || !document.body.contains(root)) return;
    const s = steps[idx];
    if (!s) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const target = s.selector ? findVisibleElement(s.selector) : null;

    if (!target) {
      backdropEl.style.display = 'block';
      bTop.style.display = 'none';
      bBottom.style.display = 'none';
      bLeft.style.display = 'none';
      bRight.style.display = 'none';
      bHole.style.display = 'none';
      ringEl.style.display = 'none';

      cardEl.style.top = '50%';
      cardEl.style.left = '50%';
      cardEl.style.bottom = 'auto';
      cardEl.style.transform = 'translate(-50%, -50%)';
      return;
    }

    backdropEl.style.display = 'none';
    const raw = target.getBoundingClientRect();
    const pad = 6;
    const r = {
      top: Math.max(2, raw.top - pad),
      left: Math.max(2, raw.left - pad),
      right: Math.min(vw - 2, raw.right + pad),
      bottom: Math.min(vh - 2, raw.bottom + pad)
    };
    const rw = Math.max(24, r.right - r.left);
    const rh = Math.max(24, r.bottom - r.top);

    ringEl.style.display = 'block';
    ringEl.style.top = `${r.top}px`;
    ringEl.style.left = `${r.left}px`;
    ringEl.style.width = `${rw}px`;
    ringEl.style.height = `${rh}px`;

    bTop.style.display = 'block';
    bTop.style.cssText = `display:block; top:0; left:0; width:${vw}px; height:${r.top}px;`;
    bBottom.style.display = 'block';
    bBottom.style.cssText = `display:block; top:${r.bottom}px; left:0; width:${vw}px; height:${Math.max(0, vh - r.bottom)}px;`;
    bLeft.style.display = 'block';
    bLeft.style.cssText = `display:block; top:${r.top}px; left:0; width:${r.left}px; height:${rh}px;`;
    bRight.style.display = 'block';
    bRight.style.cssText = `display:block; top:${r.top}px; left:${r.right}px; width:${Math.max(0, vw - r.right)}px; height:${rh}px;`;

    if (s.requireAction) {
      bHole.style.display = 'none';
    } else {
      bHole.style.display = 'block';
      bHole.style.cssText = `display:block; top:${r.top}px; left:${r.left}px; width:${rw}px; height:${rh}px;`;
    }

    const cardRect = cardEl.getBoundingClientRect();
    const cw = cardRect.width || Math.min(vw * 0.92, 390);
    const ch = cardRect.height || 180;
    const isCompact = vw < 640 || vh < 500;

    if (isCompact) {
      const targetMidY = r.top + rh / 2;
      cardEl.style.left = '50%';
      cardEl.style.transform = 'translateX(-50%)';
      if (targetMidY < vh * 0.5) {
        cardEl.style.top = 'auto';
        cardEl.style.bottom = 'max(12px, env(safe-area-inset-bottom))';
      } else {
        cardEl.style.bottom = 'auto';
        cardEl.style.top = 'max(12px, env(safe-area-inset-top))';
      }
      return;
    }

    cardEl.style.transform = 'none';
    cardEl.style.bottom = 'auto';
    let topPos = r.bottom + 14;
    if (topPos + ch > vh - 14) {
      topPos = r.top - ch - 14;
    }
    if (topPos < 14) {
      topPos = Math.max(14, Math.min(vh - ch - 14, r.top));
    }
    let leftPos = r.left + rw / 2 - cw / 2;
    leftPos = Math.max(14, Math.min(vw - cw - 14, leftPos));

    cardEl.style.top = `${topPos}px`;
    cardEl.style.left = `${leftPos}px`;
  };

  window.addEventListener('resize', positionNow);
  window.addEventListener('scroll', positionNow, true);

  const renderStep = async () => {
    if (closed) return;
    detachActionListener();
    const s = steps[idx];
    if (!s) return closeTour(false);

    if (typeof s.onBeforeStep === 'function') {
      try { await s.onBeforeStep(); } catch (e) {}
    }
    if (closed) return;

    if (s.selector) {
      const el = findVisibleElement(s.selector);
      if (el) {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
          await new Promise((res) => setTimeout(res, 220));
        } catch (e) {}
      } else if (s.skipIfMissing) {
        idx++;
        return renderStep();
      }
    }
    if (closed) return;

    const accent = s.color || '#fcd34d';
    const isLast = idx === steps.length - 1;

    cardEl.innerHTML = `
      <div class="mw-spot-head">
        <div class="mw-spot-icon" style="background:${accent}22; color:${accent}; border:1px solid ${accent}55;">
          ${iconHtml(s.icon || 'sparkles', 19)}
        </div>
        <div style="flex:1; min-width:0;">
          <div class="font-num" style="font-size:0.68rem; color:${accent}; font-weight:700;">
            ขั้นตอนที่ ${idx + 1} / ${steps.length}
          </div>
          <b style="color:#fff; font-size:0.94rem; line-height:1.25;">${s.title}</b>
        </div>
        <button type="button" class="btn-ghost" id="mw-spot-skip-x" style="padding:3px 8px; font-size:0.7rem;" title="ข้ามการสอน">
          ข้าม
        </button>
      </div>
      <div class="mw-spot-body">${s.bodyHtml}</div>
      <div class="mw-spot-footer">
        ${s.requireAction
          ? `<span class="mw-spot-action-hint">${iconHtml('hand', 14)} ${s.actionText || 'แตะปุ่มที่ส่องแสงเพื่อทำตาม'}</span>`
          : `<div style="display:flex; gap:6px; align-items:center; width:100%; justify-content:space-between; flex-wrap:wrap;">
               <button type="button" class="btn-ghost" id="mw-spot-prev" style="padding:6px 11px; font-size:0.76rem; ${s.hidePrev ? 'display:none;' : ''}" ${idx === 0 || s.hidePrev ? 'disabled' : ''}>
                 ${iconHtml('arrow-left', 13)} ย้อนกลับ
               </button>
               <div style="display:flex; gap:6px; flex-wrap:wrap;">
                 ${s.extraBtn ? `<button type="button" class="${s.extraBtn.className || 'btn-arcane'}" id="mw-spot-extra" style="padding:6px 12px; font-size:0.76rem;">${s.extraBtn.label}</button>` : ''}
                 <button type="button" class="${isLast ? 'btn-gold' : 'btn-arcane'}" id="mw-spot-next" style="padding:7px 14px; font-size:0.78rem;">
                   ${s.nextLabel || (isLast ? `${iconHtml('check', 14)} เสร็จสิ้น` : `ถัดไป ${iconHtml('arrow-right', 13)}`)}
                 </button>
               </div>
             </div>`}
      </div>
    `;
    refreshIcons();
    positionNow();

    document.getElementById('mw-spot-skip-x').onclick = () => {
      playSfx('click');
      closeTour(true);
    };

    if (!s.requireAction) {
      document.getElementById('mw-spot-prev').onclick = () => {
        if (idx > 0) {
          playSfx('click');
          idx--;
          renderStep();
        }
      };
      document.getElementById('mw-spot-next').onclick = () => {
        playSfx('click');
        if (idx < steps.length - 1) {
          idx++;
          renderStep();
        } else {
          closeTour(false);
        }
      };
      if (s.extraBtn) {
        document.getElementById('mw-spot-extra').onclick = () => {
          playSfx('click');
          const fn = s.extraBtn.onClick;
          closeTour(false);
          if (typeof fn === 'function') fn();
        };
      }
    } else if (s.selector && !s.manualAdvance) {
      const target = findVisibleElement(s.selector);
      if (target) {
        curTargetEl = target;
        curClickListener = () => {
          setTimeout(() => {
            if (closed) return;
            if (idx < steps.length - 1) {
              idx++;
              renderStep();
            } else {
              closeTour(false);
            }
          }, 180);
        };
        target.addEventListener('click', curClickListener, true);
      }
    }
  };

  renderStep();

  return {
    advance: (expectedStepId = null) => {
      if (closed) return;
      const cur = steps[idx];
      if (expectedStepId && cur?.stepId && cur.stepId !== expectedStepId) return;
      if (idx < steps.length - 1) {
        idx++;
        renderStep();
      } else {
        closeTour(false);
      }
    },
    destroy: () => closeTour(true)
  };
}