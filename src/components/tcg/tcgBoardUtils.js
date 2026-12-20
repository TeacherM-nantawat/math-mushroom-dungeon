import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import {
  normalizeCardArtUrl,
  getCardArtFallbackUrl,
  renderTcgArtHtml,
  renderTcgCardBackHtml,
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

export function renderSharedArenaUnitSlotHtml(u, i, {
  isOppSide = false,
  isAtkTarget = false,
  isSpellTarget = false,
  isSummonNew = false,
  isOppAttacking = false,
  ready = false,
  isSelected = false,
  showSwordBadge = false,
  isHit = false,
  hasDmg = false,
  dmgText = '',
  rootAttr = 'data-atk-unit',
  inspectAttr = 'data-inspect-my-u'
} = {}) {
  if (!u) return `<div class="arena-slot-empty"><span>ว่าง</span></div>`;
  const descSnippet = u.description && u.description !== '-' ? u.description : '';
  if (isOppSide) {
    return `
      <div class="arena-unit-card tcg-color-${escapeAttr(u.color)} ${isAtkTarget || isSpellTarget ? 'is-targetable' : ''} ${isSummonNew ? 'is-just-summoned' : ''} ${isOppAttacking ? 'is-boss-attacking' : ''}" ${rootAttr}="${i}">
        <button type="button" class="card-inspect-btn" ${inspectAttr}="${i}" title="ดูการ์ด">${iconHtml('eye', 11)}</button>
        ${isAtkTarget ? `<span class="unit-action-badge is-target">${iconHtml('crosshair', 11)} เป้าหมาย</span>` : ''}
        ${isSpellTarget ? `<span class="unit-action-badge is-spell">${iconHtml('wand-sparkles', 11)} เลือกเป้า</span>` : ''}
        <span class="arena-card-cost font-num">${Number(u.mana_cost || 0)}</span>
        <div class="arena-unit-art">${renderTcgArtHtml(u, 20)}</div>
        <div class="arena-unit-name">${escapeHtml(u.name)}</div>
        ${descSnippet ? `<div class="arena-unit-desc">${escapeHtml(descSnippet)}</div><span class="unit-skill-pip" title="${escapeAttr(descSnippet)}">${iconHtml('sparkles', 9)}</span>` : ''}
        <div class="arena-unit-stats font-num">
          <span class="st-atk">${iconHtml('swords', 10)}${u.curAtk}</span>
          <span class="st-hp">${iconHtml('heart', 10)}${u.curHp}</span>
        </div>
      </div>
    `;
  }
  return `
    <div class="arena-unit-card tcg-color-${escapeAttr(u.color)} ${ready ? 'is-ready' : ''} ${isSelected ? 'is-selected' : ''} ${isSpellTarget ? 'is-spell-target' : ''} ${isHit ? 'is-hit-flash' : ''}" ${rootAttr}="${i}">
      <button type="button" class="card-inspect-btn" ${inspectAttr}="${i}" title="ดูการ์ด">${iconHtml('eye', 11)}</button>
      ${showSwordBadge ? `<span class="unit-action-badge is-sword">${iconHtml('swords', 11)} โจมตี</span>` : ''}
      ${isSpellTarget ? `<span class="unit-action-badge is-spell">${iconHtml('sparkles', 11)} เลือกเป้า</span>` : ''}
      ${hasDmg ? `<span class="dmg-pop-float font-num">${escapeHtml(dmgText)}</span>` : ''}
      <span class="arena-card-cost font-num">${Number(u.mana_cost || 0)}</span>
      <div class="arena-unit-art">${renderTcgArtHtml(u, 20)}</div>
      <div class="arena-unit-name">${escapeHtml(u.name)}</div>
      ${descSnippet ? `<div class="arena-unit-desc">${escapeHtml(descSnippet)}</div><span class="unit-skill-pip" title="${escapeAttr(descSnippet)}">${iconHtml('sparkles', 9)}</span>` : ''}
      <div class="arena-unit-stats font-num">
        <span class="st-atk">${iconHtml('swords', 10)}${u.curAtk}</span>
        <span class="st-hp">${iconHtml('heart', 10)}${u.curHp}</span>
      </div>
    </div>
  `;
}

export function renderSharedArenaHandHtml(hand = [], {
  canPlayNormal = false,
  canPlayReaction = false,
  dimWhenNotPlayable = true,
  mana = 0,
  isInstantPlayableFn = () => false,
  lastDrawnUid = null,
  playAttr = 'data-play-hand',
  inspectAttr = 'data-inspect-hand'
} = {}) {
  if (!hand || hand.length === 0) {
    return '<div style="color:var(--text-muted); font-size:0.8rem;">ไม่มีการ์ดบนมือ</div>';
  }
  const midIdx = (hand.length - 1) / 2;
  return hand.map((c, idx) => {
    const offset = idx - midIdx;
    const rawAngle = hand.length > 7 ? offset * 1.1 : offset * 2.1;
    const angle = Math.max(-7, Math.min(7, rawAngle)).toFixed(2);
    const lift = Math.min(8, Math.abs(offset) * 1.6).toFixed(1);
    const isInstantReady = canPlayReaction && isInstantPlayableFn(c);
    const playable = (canPlayNormal && Number(c.mana_cost || 0) <= Number(mana || 0)) || isInstantReady;
    const isNewlyDrawn = Boolean(lastDrawnUid && c.uid === lastDrawnUid);
    const cardDesc = c.description && c.description !== '-' ? c.description : (c.spell_timing || c.card_type);
    const stateCls = isInstantReady
      ? 'is-instant-playable'
      : (playable ? 'is-playable' : (dimWhenNotPlayable ? 'is-dimmed' : ''));
    return `
      <div class="battle-hand-fan-card tcg-color-${escapeAttr(c.color)} ${stateCls} ${isNewlyDrawn ? 'is-newly-drawn' : ''}"
           style="--fan-angle:${angle}deg; --fan-lift:${lift}px;"
           ${playAttr}="${idx}">
        <button type="button" class="card-inspect-btn" ${inspectAttr}="${idx}" title="ดูรายละเอียดเต็ม">${iconHtml('eye', 11)}</button>
        <div class="hand-fan-head">
          <span class="tcg-mana-orb">${Number(c.mana_cost || 0)}</span>
          <span class="hand-fan-title">${escapeHtml(c.name)}</span>
        </div>
        <div class="hand-fan-art">${renderTcgArtHtml(c, 22)}</div>
        <div class="hand-fan-desc">${escapeHtml(cardDesc)}</div>
        <div class="font-num hand-fan-sub">
          ${c.card_type === 'Unit' ? `<span style="color:#fcd34d;">ATK ${Number(c.atk || 0)}</span> · <span style="color:#6ee7b7;">HP ${Number(c.hp || 0)}</span>` : `<span>${escapeHtml(c.spell_timing || c.card_type)}</span>`}
        </div>
      </div>
    `;
  }).join('');
}

export function renderSharedArenaBoardHtml({
  logDrawerId,
  closeLogBtnId,
  toggleLogBtnId,
  isLogOpen = false,
  logs = [],
  isDrawingFly = false,
  diceOverlayHtml = '',
  player,
  opp,
  bannerHtml = '',
  phase,
  deck,
  myGraveBtnId,
  mat,
  sideRightHtml = '',
  hand
}) {
  const pHpPct = Math.max(0, Math.min(100, (Number(player.hp || 0) / (Number(player.maxHp) || 1)) * 100));
  const oppHpPct = Math.max(0, Math.min(100, (Number(opp.hp || 0) / (Number(opp.maxHp) || 1)) * 100));
  const manaPct = Math.max(0, Math.min(100, (Number(player.mana || 0) / 15) * 100));
  const oppHandCnt = Math.min(7, Number(opp.handBackCount || 0));

  return `
    <div class="arena-landscape-board tavern-arena-tabletop fade-in">
      <aside class="arena-left-log-drawer ${isLogOpen ? 'open' : ''}" id="${escapeAttr(logDrawerId)}">
        <div class="left-log-head">
          <b>${iconHtml('history', 15)} ประวัติ & ผลการเล่น</b>
          <button type="button" class="btn-ghost" style="padding:4px 8px;" id="${escapeAttr(closeLogBtnId)}">${iconHtml('x', 14)}</button>
        </div>
        <div class="left-log-body">
          ${(logs || []).map((l, idx) => `<div class="left-log-item ${idx === 0 ? 'is-latest' : ''}">${escapeHtml(l)}</div>`).join('')}
        </div>
      </aside>

      ${isDrawingFly ? `<div class="draw-fly-card">${renderTcgCardBackHtml('is-fly')}</div>` : ''}
      ${diceOverlayHtml || ''}

      <div class="arena-top-hud">
        <div class="arena-hud-box is-player ${player.isDomHit ? 'is-hit-flash' : ''}">
          ${player.hasDomDmg ? `<span class="dmg-pop-float font-num">${escapeHtml(player.dmgText || '')}</span>` : ''}
          <div class="arena-avatar-ring tcg-color-${escapeAttr(player.domain.color)}" ${escapeAttr(player.topInspectAttr)}="1" style="cursor:pointer;" title="แตะเพื่อดู Domain เต็มใบ">
            ${renderTcgArtHtml(player.domain, 22)}
            <span class="arena-lv-badge font-num">${escapeHtml(player.lvBadgeText)}</span>
          </div>
          <div class="arena-hud-meta">
            <div class="arena-hud-name">${player.headerHtml}</div>
            <div class="arena-hp-bar">
              <div class="arena-hp-fill is-blue" style="width:${pHpPct}%;"></div>
              <span class="font-num">${Math.max(0, Number(player.hp || 0))} / ${Number(player.maxHp || 0)}</span>
            </div>
            <div class="arena-mark-line font-num">${player.markLineHtml}</div>
          </div>
        </div>

        <div class="opp-mini-hand-fan" title="การ์ดบนมือคู่ต่อสู้ (${Number(opp.handBackCount || 0)} ใบ)">
          ${Array.from({ length: oppHandCnt }, (_, k) => `<span class="opp-mini-back" style="--oi:${k - (oppHandCnt - 1) / 2};">${renderTcgCardBackHtml()}</span>`).join('')}
        </div>

        <div class="arena-top-right-wrap">
          <div class="arena-hud-box is-boss ${opp.isTargetable ? 'is-targetable' : ''} ${opp.isAttacking ? 'is-boss-attacking' : ''}" id="${escapeAttr(opp.boxId)}" style="cursor:pointer; position:relative;" title="${escapeAttr(opp.boxTitle || '')}">
            ${opp.isTargetable ? `<span class="unit-action-badge is-target" style="top:-9px; left:12px;">${iconHtml('crosshair', 11)} เป้าหมาย</span>` : ''}
            <div class="arena-hud-meta" style="text-align:right;">
              <div class="arena-hud-name" style="display:flex; align-items:center; justify-content:flex-end; gap:6px;">
                ${opp.headerHtml}
              </div>
              <div class="arena-hp-bar">
                <div class="arena-hp-fill is-red" style="width:${oppHpPct}%;"></div>
                <span class="font-num">${Math.max(0, Number(opp.hp || 0))} / ${Number(opp.maxHp || 0)}</span>
              </div>
              ${opp.extraBarHtml || ''}
              <div class="arena-mark-line font-num" style="justify-content:flex-end; color:#fca5a5;">
                ${opp.metaLineHtml}
              </div>
            </div>
            ${opp.avatarHtml}
          </div>
          <button type="button" class="btn-danger-outline" id="${escapeAttr(opp.surrenderBtnId)}" style="padding:7px 10px;" title="ยอมแพ้">${iconHtml('flag', 14)}</button>
        </div>
      </div>

      ${bannerHtml || ''}

      <div class="arena-center-stage">
        <div class="arena-side-left">
          <div class="arena-phase-banner ${phase.bannerClass || ''}">
            <div class="phase-title">${iconHtml(phase.iconName, 14)} ${escapeHtml(phase.title)}</div>
            <div class="tavern-phase-pills">
              <span class="tavern-phase-pill ${phase.isDrawNow ? 'is-now' : ''}">Draw</span>
              <span class="tavern-phase-pill ${phase.isMainNow ? 'is-now' : ''}">Main</span>
              <span class="tavern-phase-pill ${phase.isBattleNow ? 'is-now' : ''}">Battle</span>
            </div>
            <div class="phase-sub">${escapeHtml(phase.sub)}</div>
          </div>

          <div class="arena-piles-col font-num">
            <button type="button" class="arena-deck-pile-btn ${deck.isDrawReady ? 'is-draw-ready' : ''}" id="${escapeAttr(deck.btnId)}" title="${escapeAttr(deck.title || '')}">
              ${deck.isDrawReady ? `<span class="draw-tap-pill">จั่ว!</span>` : ''}
              <div class="pile-card-stack-real">${renderTcgCardBackHtml()}</div>
              <span>เด็ค <b>${Number(player.deckCount || 0)}</b></span>
            </button>
            <div class="arena-pile-box is-clickable" id="${escapeAttr(myGraveBtnId)}" title="คลิกดูสุสานการ์ด">
              <span style="color:#94a3b8;">${iconHtml('skull', 16)}</span>
              <span>สุสาน <b>${Number(player.graveCount || 0)}</b></span>
            </div>
          </div>

          <button type="button" class="arena-left-log-btn ${isLogOpen ? 'active' : ''}" id="${escapeAttr(toggleLogBtnId)}">
            ${iconHtml('history', 14)}
            <span>ประวัติ (${(logs || []).length})</span>
          </button>
        </div>

        <div class="arena-battle-mat">
          <div class="arena-mat-row is-opp-mat">
            <div class="arena-units-5">
              ${mat.oppUnitsHtml}
            </div>
            <div class="arena-field-slot ${mat.oppFieldCard ? 'has-card' : ''}" id="${escapeAttr(mat.oppFieldId)}" style="cursor:${mat.oppFieldCard ? 'pointer' : 'default'};">
              <span class="field-slot-tag">Field</span>
              ${mat.oppFieldCard ? `<div class="arena-field-card">${renderTcgArtHtml(mat.oppFieldCard, 16)}</div>` : `<span class="field-slot-empty">ว่าง</span>`}
            </div>
          </div>

          <div class="arena-mat-row is-my-mat">
            <div class="arena-units-5">
              ${mat.myUnitsHtml}
            </div>
            <div class="arena-field-slot ${mat.myFieldCard ? 'has-card' : ''}" id="${escapeAttr(mat.myFieldId)}" style="cursor:${mat.myFieldCard ? 'pointer' : 'default'};">
              <span class="field-slot-tag">Field</span>
              ${mat.myFieldCard ? `<div class="arena-field-card">${renderTcgArtHtml(mat.myFieldCard, 16)}</div>` : `<span class="field-slot-empty">ว่าง</span>`}
            </div>
          </div>
        </div>

        <div class="arena-side-right">
          ${sideRightHtml}
        </div>
      </div>

      <div class="arena-bottom-hud">
        <div class="arena-bottom-left-col">
          <div class="arena-mana-widget font-num">
            <div class="mana-widget-top">
              <span class="mana-gem-badge">${iconHtml('gem', 14)} MANA</span>
              <strong class="mana-big-num">${Number(player.mana || 0)}<span>/15</span></strong>
            </div>
            <div class="mana-bar-track"><div class="mana-bar-fill" style="width:${manaPct}%;"></div></div>
          </div>

          <div class="arena-hud-box is-player-bottom ${player.canDomainAttack ? 'is-ready' : ''} ${player.isDomainSelected ? 'is-selected' : ''}" id="${escapeAttr(player.bottomDomId)}" style="position:relative;">
            ${player.canDomainAttack && !player.isAnyAttackerSelected ? `<span class="unit-action-badge is-sword" style="top:-9px; right:8px;">${iconHtml('swords', 11)} โจมตี</span>` : ''}
            <div class="arena-avatar-ring tcg-color-${escapeAttr(player.domain.color)}" ${player.bottomInspectAttr ? `${escapeAttr(player.bottomInspectAttr)}="1" style="cursor:pointer;" title="แตะเพื่อดู Domain เต็มใบ"` : ''}>
              ${renderTcgArtHtml(player.domain, 20)}
              <span class="arena-lv-badge font-num">ATK ${Number(player.atk || 0)}</span>
            </div>
            <div class="arena-hud-meta">
              <div class="arena-hud-name">${escapeHtml(player.domain.name)}</div>
              <div style="font-size:0.65rem; color:${player.canDomainAttack ? '#fcd34d' : '#94a3b8'};">
                ${player.canDomainAttack ? 'แตะสั่ง Domain โจมตี' : 'Domain Character'}
              </div>
            </div>
          </div>
        </div>

        <div class="arena-hand-fan-wrap">
          <button type="button" class="hand-scroll-btn is-left" id="${escapeAttr(hand.leftBtnId)}" aria-label="เลื่อนซ้าย" style="display:none;">${iconHtml('chevron-left', 16)}</button>
          <div class="battle-hand-fan is-compact" id="${escapeAttr(hand.scrollId)}">
            ${hand.cardsHtml}
          </div>
          <button type="button" class="hand-scroll-btn is-right" id="${escapeAttr(hand.rightBtnId)}" aria-label="เลื่อนขวา" style="display:none;">${iconHtml('chevron-right', 16)}</button>
        </div>

        <div class="arena-hand-counter font-num" title="การ์ดบนมือ / สูงสุด 7">
          ${iconHtml('layers', 18)}
          <b>${Number(player.handCount || 0)}/7</b>
        </div>
      </div>
    </div>
  `;
}