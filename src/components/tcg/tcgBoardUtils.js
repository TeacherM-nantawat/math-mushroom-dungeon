import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import {
  normalizeCardArtUrl,
  getCardArtFallbackUrl,
  renderTcgArtHtml,
  openTcgCardInspectModal
} from './tcgPackOpener.js';

const preloadedImageUrls = new Set();

export function preloadTcgDeckImages(cards = [], extraUrls = []) {
  const urls = new Set();
  (cards || []).forEach((c) => {
    if (!c) return;
    const raw = c.art_url || c.boss_art_url || c.pic_url || '';
    const u1 = normalizeCardArtUrl(raw);
    const u2 = getCardArtFallbackUrl(raw);
    if (u1) urls.add(u1);
    if (u2) urls.add(u2);
  });
  (extraUrls || []).forEach((raw) => {
    const u1 = normalizeCardArtUrl(raw);
    if (u1) urls.add(u1);
  });

  urls.forEach((url) => {
    if (preloadedImageUrls.has(url)) return;
    preloadedImageUrls.add(url);
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.src = url;
  });
}

export function openSharedGraveyardModal(myGrave = [], oppGrave = [], oppName = 'คู่ต่อสู้', initialTab = 'my', title = 'สุสานการ์ด (Graveyard)') {
  let activeTab = initialTab;
  const renderList = (list) => {
    if (!list || list.length === 0) {
      return '<div style="grid-column:1/-1; text-align:center; padding:28px; color:var(--text-muted); font-size:0.84rem;">ยังไม่มีการ์ดในสุสานฝั่งนี้</div>';
    }
    return [...list].reverse().map((c, idx) => `
      <button type="button" class="grave-mini-card tcg-color-${escapeAttr(c.color || 'Yellow')}" data-shared-grave-idx="${list.length - 1 - idx}">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="tcg-mana-orb" style="width:18px;height:18px;font-size:0.66rem;">${Number(c.mana_cost ?? 0)}</span>
          <span style="font-size:0.62rem; color:var(--text-secondary);">${escapeHtml(c.card_type)}</span>
        </div>
        <div class="grave-mini-art">${renderTcgArtHtml(c, 18)}</div>
        <div style="font-size:0.74rem; font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(c.name)}</div>
        <div class="font-num" style="font-size:0.64rem; color:var(--text-secondary);">
          ${c.card_type === 'Unit' ? `ATK ${Number(c.atk || 0)} / HP ${Number(c.hp || 0)}` : escapeHtml(c.spell_timing || c.card_type)}
        </div>
      </button>
    `).join('');
  };

  Swal.fire({
    title,
    width: 'min(94vw, 680px)',
    html: `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
        <button type="button" id="sgv-tab-my" class="${activeTab === 'my' ? 'btn-arcane' : 'btn-ghost'}" style="padding:7px; font-size:0.8rem;">สุสานของเรา (${myGrave.length})</button>
        <button type="button" id="sgv-tab-opp" class="${activeTab === 'opp' ? 'btn-gold' : 'btn-ghost'}" style="padding:7px; font-size:0.8rem;">สุสาน ${escapeHtml(oppName)} (${oppGrave.length})</button>
      </div>
      <div id="sgv-grid" class="grave-viewer-grid">${renderList(activeTab === 'my' ? myGrave : oppGrave)}</div>
    `,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => {
      const bindCards = () => {
        refreshIcons();
        const curList = activeTab === 'my' ? myGrave : oppGrave;
        document.querySelectorAll('#sgv-grid [data-shared-grave-idx]').forEach((el) => {
          el.onclick = () => openTcgCardInspectModal(curList[Number(el.dataset.sharedGraveIdx)], '280px');
        });
      };
      const switchTab = (t) => {
        activeTab = t;
        document.getElementById('sgv-tab-my').className = t === 'my' ? 'btn-arcane' : 'btn-ghost';
        document.getElementById('sgv-tab-opp').className = t === 'opp' ? 'btn-gold' : 'btn-ghost';
        document.getElementById('sgv-grid').innerHTML = renderList(t === 'my' ? myGrave : oppGrave);
        bindCards();
      };
      document.getElementById('sgv-tab-my').onclick = () => switchTab('my');
      document.getElementById('sgv-tab-opp').onclick = () => switchTab('opp');
      bindCards();
    }
  });
}

export async function promptSharedDiscardModal(hand, needDrop, confirmLabel = 'ทิ้งการ์ดที่เลือก') {
  const pickedDrop = new Set();
  const dRes = await Swal.fire({
    title: `การ์ดบนมือเกิน 7 ใบ (ต้องทิ้ง ${needDrop} ใบ)`,
    width: 'min(95vw, 720px)',
    html: `
      <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:10px;">
        แตะเลือกการ์ดที่ต้องการทิ้งลงสุสานให้ครบ <b style="color:#fcd34d;">${needDrop} ใบ</b> (<span id="shared-drop-cnt" class="font-num">0/${needDrop}</span>)
      </p>
      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(120px, 1fr)); gap:8px; max-height:48vh; overflow-y:auto; padding:4px;" id="shared-discard-grid">
        ${hand.map((c, idx) => `
          <button type="button" class="tcg-mulligan-card tcg-color-${escapeAttr(c.color)}" data-shared-drop-idx="${idx}" style="margin:0;">
            <span class="mulligan-pick-pill" style="background:linear-gradient(135deg,#f87171,#dc2626); color:#fff;">ทิ้งใบนี้</span>
            <div style="display:flex; justify-content:space-between; align-items:center; width:100%;">
              <span class="tcg-mana-orb" style="width:20px;height:20px;font-size:0.68rem;">${Number(c.mana_cost || 0)}</span>
              <span class="tcg-rarity-badge tcg-rarity-${escapeAttr(c.rarity || 'C')}">${escapeHtml(c.rarity || 'C')}</span>
            </div>
            <div class="mulligan-art-box is-full-contain">${renderTcgArtHtml(c, 20)}</div>
            <div style="font-weight:700; color:#fff; font-size:0.74rem; line-height:1.2;">${escapeHtml(c.name)}</div>
            <div class="font-num" style="font-size:0.64rem; color:var(--text-secondary);">
              ${c.card_type === 'Unit' ? `ATK ${Number(c.atk || 0)} / HP ${Number(c.hp || 0)}` : escapeHtml(c.spell_timing || c.card_type)}
            </div>
          </button>
        `).join('')}
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: `${confirmLabel} (0/${needDrop})`,
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#ef4444',
    didOpen: () => {
      refreshIcons();
      const okBtn = Swal.getConfirmButton();
      const cntEl = document.getElementById('shared-drop-cnt');
      okBtn.disabled = true;
      document.querySelectorAll('#shared-discard-grid [data-shared-drop-idx]').forEach((el) => {
        el.onclick = () => {
          const idx = Number(el.dataset.sharedDropIdx);
          if (pickedDrop.has(idx)) {
            pickedDrop.delete(idx);
            el.classList.remove('is-picked');
          } else if (pickedDrop.size < needDrop) {
            pickedDrop.add(idx);
            el.classList.add('is-picked');
          }
          if (cntEl) cntEl.textContent = `${pickedDrop.size}/${needDrop}`;
          okBtn.disabled = pickedDrop.size !== needDrop;
          okBtn.textContent = `${confirmLabel} (${pickedDrop.size}/${needDrop})`;
        };
      });
    },
    preConfirm: () => {
      if (pickedDrop.size !== needDrop) {
        Swal.showValidationMessage(`กรุณาเลือกให้ครบ ${needDrop} ใบ`);
        return false;
      }
      return [...pickedDrop];
    }
  });
  return dRes.isConfirmed ? dRes.value : null;
}

export async function promptSharedSacrificeModal(field, incomingCardName) {
  let pickedSacIdx = null;
  await Swal.fire({
    title: 'สนามเต็ม (5/5) — เลือก Unit ส่งลงสุสาน',
    width: 'min(95vw, 680px)',
    html: `
      <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:10px;">
        เลือก Unit บนสนามของคุณ 1 ใบเพื่อส่งลงสุสาน เปิดพื้นที่อัญเชิญ <b style="color:#2dd4bf;">${escapeHtml(incomingCardName)}</b>
      </p>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(112px, 1fr)); gap:8px;" id="shared-sac-grid">
        ${field.map((u, idx) => `
          <button type="button" class="grave-mini-card tcg-color-${escapeAttr(u.color)}" data-shared-sac-idx="${idx}" style="align-items:stretch;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="tcg-mana-orb" style="width:18px;height:18px;font-size:0.66rem;">${Number(u.mana_cost || 0)}</span>
              <span style="font-size:0.62rem; color:#fca5a5;">ส่งลงสุสาน</span>
            </div>
            <div class="grave-mini-art">${renderTcgArtHtml(u, 18)}</div>
            <div style="font-size:0.74rem; font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(u.name)}</div>
            <div class="font-num" style="font-size:0.68rem; color:#fcd34d; text-align:center;">ATK ${Number(u.curAtk || 0)} / HP ${Number(u.curHp || 0)}</div>
          </button>
        `).join('')}
      </div>
    `,
    showConfirmButton: false,
    showCancelButton: true,
    cancelButtonText: 'ยกเลิก',
    didOpen: () => {
      refreshIcons();
      document.querySelectorAll('#shared-sac-grid [data-shared-sac-idx]').forEach((b) => {
        b.onclick = () => {
          pickedSacIdx = Number(b.dataset.sharedSacIdx);
          Swal.close();
        };
      });
    }
  });
  return pickedSacIdx;
}

export function renderSharedDiceOverlayHtml(diceOverlay, cubeId = 'boss-dice-cube') {
  if (!diceOverlay) return '';
  const d = diceOverlay;
  const pipsMap = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const pipsHtml = Array.from({ length: 9 }, (_, i) =>
    (pipsMap[d.value] || [4]).includes(i) ? '<span class="dice-pip"></span>' : '<span></span>'
  ).join('');
  return `
    <div class="boss-dice-backdrop">
      <div id="${cubeId}" class="boss-dice-cube ${d.rolling ? 'is-rolling' : 'is-landed'} ${d.tone ? `tone-${d.tone}` : ''}">${pipsHtml}</div>
      <div class="boss-dice-banner">
        <div style="font-weight:700; color:#fff; font-size:0.95rem;">${d.title}</div>
        <div style="font-size:0.78rem; color:${d.tone === 'dmg' ? '#fca5a5' : (d.tone === 'heal' ? '#6ee7b7' : '#7dd3fc')};">${d.sub}</div>
      </div>
    </div>
  `;
}

export function bindHandScrollControls(handEl, leftBtn, rightBtn) {
  if (!handEl || !leftBtn || !rightBtn) return;
  const syncHandArrows = () => {
    const hasOverflow = handEl.scrollWidth > handEl.clientWidth + 6;
    leftBtn.style.display = hasOverflow && handEl.scrollLeft > 4 ? 'flex' : 'none';
    rightBtn.style.display = hasOverflow && handEl.scrollLeft < (handEl.scrollWidth - handEl.clientWidth - 4) ? 'flex' : 'none';
  };
  handEl.addEventListener('wheel', (e) => {
    if (handEl.scrollWidth > handEl.clientWidth + 6 && Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      handEl.scrollLeft += e.deltaY;
    }
  }, { passive: false });
  handEl.addEventListener('scroll', syncHandArrows);
  leftBtn.onclick = () => handEl.scrollBy({ left: -240, behavior: 'smooth' });
  rightBtn.onclick = () => handEl.scrollBy({ left: 240, behavior: 'smooth' });
  setTimeout(syncHandArrows, 40);
}