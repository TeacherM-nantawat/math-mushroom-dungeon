import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getDriveFileId } from '../../lib/driveUtils.js';
import { playSfx } from '../../lib/soundFx.js';

export const PACK_COVER_IMAGE_URL = '/pack-cover.png';
export const CARD_BACK_IMAGE_URL = '/card-back.png';

export function normalizeCardArtUrl(url) {
  if (!url) return '';
  const clean = String(url).trim();
  if (clean.includes('lh3.googleusercontent.com/d/') || clean.includes('drive.google.com/thumbnail')) {
    return clean;
  }
  const id = getDriveFileId(clean);
  if (id) {
    return `https://drive.google.com/thumbnail?id=${id}&sz=w800`;
  }
  return clean;
}

export function getCardArtFallbackUrl(url) {
  const clean = String(url || '').trim();
  const id = getDriveFileId(clean);
  if (!id) return '';
  if (clean.includes('lh3.googleusercontent.com')) {
    return `https://drive.google.com/thumbnail?id=${id}&sz=w800`;
  }
  return `https://lh3.googleusercontent.com/d/${id}`;
}

export function renderTcgCardBackHtml(extraClass = '') {
  const backUrl = normalizeCardArtUrl(CARD_BACK_IMAGE_URL);
  const backFb = getCardArtFallbackUrl(CARD_BACK_IMAGE_URL);
  return `
    <div class="real-card-back ${extraClass}">
      ${backUrl
        ? `<img src="${backUrl}" data-fb="${backFb}" referrerpolicy="no-referrer" alt="Card Back"
                onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
           <div class="card-back-css-fallback" style="display:none;">${iconHtml('compass', 16)}</div>`
        : `<div class="card-back-css-fallback">${iconHtml('compass', 16)}</div>`}
    </div>
  `;
}

export function renderTcgArtHtml(card, iconSize = 22) {
  const artUrl = normalizeCardArtUrl(card?.art_url);
  const artFb = getCardArtFallbackUrl(card?.art_url);
  const fallbackIcon = card?.card_type === 'Domain Character' ? 'crown' : (card?.card_type === 'Unit' ? 'shield' : 'wand-sparkles');
  if (!artUrl) {
    return `<div class="battle-art-fallback">${iconHtml(fallbackIcon, iconSize)}</div>`;
  }
  return `
    <img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" alt="${String(card.name || '').replace(/"/g, '&quot;')}" decoding="async"
         onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
    <div class="battle-art-fallback" style="display:none;">${iconHtml(fallbackIcon, iconSize)}</div>
  `;
}

export function openTcgCardInspectModal(card, maxWidth = '295px') {
  if (!card) return;
  const isUnitOrDomain = card.card_type === 'Unit' || card.card_type === 'Domain Character';
  const curAtk = card.curAtk ?? card.atk ?? 0;
  const curHp = card.curHp ?? card.hp ?? 0;
  Swal.fire({
    html: `
      <div class="tcg-card-frame tcg-color-${card.color} rarity-glow-${card.rarity || 'R'}" style="max-width:${maxWidth}; margin:0 auto; text-align:left;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="tcg-rarity-badge tcg-rarity-${card.rarity || 'C'}">${card.rarity || 'C'}</span>
          ${card.card_type !== 'Domain Character' ? `<span class="tcg-mana-orb">${card.mana_cost}</span>` : `<span class="badge-arcane badge-gold" style="font-size:0.65rem;">DOMAIN</span>`}
        </div>
        <div class="inspect-art-box ${String(card?.card_code || '').startsWith('DM-BS') ? 'is-square-full' : ''}">${renderTcgArtHtml(card, 40)}</div>
        <div>
          <b style="color:#fff; font-size:0.98rem;">${card.name}</b>
          <div style="font-size:0.72rem; color:var(--text-secondary);">${card.card_type} &bull; ${card.color}</div>
        </div>
        ${isUnitOrDomain ? `
          <div class="font-num" style="display:flex; justify-content:space-between; background:rgba(7,10,16,0.85); padding:6px 12px; border-radius:8px; font-size:0.84rem;">
            <span style="color:#f59e0b;">ATK <b>${curAtk}</b></span>
            <span style="color:#10b981;">HP <b>${curHp}</b></span>
          </div>
        ` : `<div style="font-size:0.74rem; color:#38bdf8;">${card.spell_timing || card.card_type}</div>`}
        <div style="font-size:0.78rem; color:var(--text-secondary); line-height:1.45;">
          ${card.domain_victory_text ? `<b style="color:#fcd34d;">Domain Victory:</b> ${card.domain_victory_text}` : (card.description || '-')}
        </div>
      </div>
    `,
    showConfirmButton: true,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => refreshIcons()
  });
}

export function openInteractivePackModal(cards, packsCount, onComplete, options = {}) {
  const existing = document.getElementById('tcg-pack-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'tcg-pack-overlay';
  overlay.className = 'pack-overlay fade-in';
  document.body.appendChild(overlay);

  let stage = options.initialStage || 'sealed'; // 'sealed' | 'ripping' | 'stack' | 'summary'
  let currentIdx = 0;
  let isCurrentRevealed = false;

  const getRarityLabel = (r) => {
    const map = { C: 'COMMON', UC: 'UNCOMMON', R: 'RARE', SR: 'SUPER RARE', UR: 'ULTRA RARE' };
    return map[r] || r;
  };

  const renderPackBodyHtml = () => {
    const url = normalizeCardArtUrl(PACK_COVER_IMAGE_URL);
    const fb = getCardArtFallbackUrl(PACK_COVER_IMAGE_URL);
    if (url) {
      return `<img src="${url}" data-fb="${fb}" referrerpolicy="no-referrer" alt="Math TCG Pack" class="pack-custom-img"
                   onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />`;
    }
    return `
      <div class="pack-default-art">
        <div class="pack-top-crimp"></div>
        <div class="pack-body-emblem">
          <div class="pack-logo-circle">${iconHtml('sparkles', 38)}</div>
          <div class="font-display pack-title-main">MATH TCG</div>
          <div class="font-num pack-title-sub">CORE SET 1.0 &bull; ${packsCount} PACK${packsCount > 1 ? 'S' : ''}</div>
          <div class="pack-card-count-badge font-num">${cards.length} CARDS INSIDE</div>
        </div>
        <div class="pack-bottom-crimp"></div>
      </div>
    `;
  };

  const renderCardFrontHtml = (card, withHolo = false) => {
    const artUrl = normalizeCardArtUrl(card.art_url);
    const artFb = getCardArtFallbackUrl(card.art_url);
    const isDomain = card.card_type === 'Domain Character';
    const isUnit = card.card_type === 'Unit';
    const hasHolo = withHolo && ['R', 'SR', 'UR'].includes(card.rarity);

    return `
      <div class="reveal-card-front tcg-color-${card.color} rarity-glow-${card.rarity} ${hasHolo ? 'has-holo-foil' : ''}">
        ${hasHolo ? '<div class="holo-foil-sweep"></div>' : ''}
        <div style="display:flex; justify-content:space-between; align-items:center; position:relative; z-index:2;">
          <span class="tcg-rarity-badge tcg-rarity-${card.rarity}">${card.rarity} &bull; ${getRarityLabel(card.rarity)}</span>
          ${!isDomain ? `<span class="tcg-mana-orb">${card.mana_cost}</span>` : `<span class="badge-arcane badge-gold" style="font-size:0.65rem;">DOMAIN</span>`}
        </div>

        <div class="reveal-art-box is-full-contain" style="position:relative; z-index:2;">
          ${artUrl
            ? `<img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" alt="${card.name}" class="reveal-art-img"
                    onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
               <div class="reveal-art-placeholder" style="display:none;">${iconHtml(isDomain ? 'crown' : (isUnit ? 'shield' : 'wand-sparkles'), 42)}<span>${card.math_domain}</span></div>`
            : `<div class="reveal-art-placeholder">${iconHtml(isDomain ? 'crown' : (isUnit ? 'shield' : 'wand-sparkles'), 42)}<span>${card.math_domain}</span></div>`}
        </div>

        <div style="position:relative; z-index:2;">
          <div style="font-weight:700; color:#fff; font-size:0.96rem; line-height:1.2;">${card.name}</div>
          <div style="font-size:0.7rem; color:var(--text-secondary); margin-top:2px;">${card.card_type} &bull; ${card.color}</div>
        </div>

        ${(isDomain || isUnit) ? `
          <div class="font-num" style="position:relative; z-index:2; display:flex; justify-content:space-between; background:rgba(7,10,16,0.85); padding:5px 12px; border-radius:8px; font-size:0.84rem;">
            <span style="color:#f59e0b;">ATK <b>${card.atk}</b></span>
            <span style="color:#10b981;">HP <b>${card.hp}</b></span>
          </div>
        ` : `
          <div style="position:relative; z-index:2; font-size:0.72rem; color:#38bdf8; background:rgba(56,189,248,0.12); padding:5px 10px; border-radius:8px;">
            ${card.spell_timing || card.card_type}
          </div>
        `}

        <div style="position:relative; z-index:2; font-size:0.74rem; color:var(--text-secondary); line-height:1.35; max-height:58px; overflow-y:auto;">
          ${card.domain_victory_text ? `<b style="color:#fcd34d;">Domain Victory:</b> ${card.domain_victory_text}` : card.description}
        </div>
      </div>
    `;
  };

  const renderStage = () => {
    if (stage === 'sealed') {
      overlay.innerHTML = `
        <div class="pack-stage-center">
          <div class="pack-header-hint">
            <h2 class="font-display" style="color:var(--arcane-gold-light);">BOOSTER PACK SUMMON</h2>
            <p style="font-size:0.84rem; color:var(--text-secondary);">ลากกรรไกรจากซ้ายไปขวาตามรอยปรุ หรือกดปุ่มด้านล่างเพื่อตัดเปิดซอง</p>
          </div>

          <div class="pack-wrapper pro-pack-wrapper" id="pack-interactive-wrap">
            <div class="pack-light-burst" id="pack-light-burst"></div>
            <div class="pack-top-cap-piece" id="pack-top-cap"></div>
            ${renderPackBodyHtml()}

            <!-- แถบรอยปรุ + กรรไกรตัดซอง -->
            <div class="pack-scissor-track" id="pack-scissor-track">
              <div class="pack-cut-line"></div>
              <div class="pack-cut-fill" id="pack-cut-fill"></div>
              <div class="pack-scissor-sparks" id="pack-scissor-sparks"></div>
              <div class="pack-scissor-handle" id="pack-scissor-handle">
                ${iconHtml('scissors', 18)}
              </div>
              <span class="pack-cut-hint font-th">รูดกรรไกรตัดซอง &rsaquo;&rsaquo;</span>
            </div>
          </div>

          <div style="display:flex; gap:10px; margin-top:18px; flex-wrap:wrap; justify-content:center;">
            <button class="btn-gold" id="btn-rip-pack-now">${iconHtml('scissors', 17)} ตัดซองเปิดเลย!</button>
            <button class="btn-ghost" id="btn-skip-to-summary">${iconHtml('fast-forward', 16)} ข้ามไปดูผลทั้งหมด</button>
          </div>
        </div>
      `;
      refreshIcons();

      const wrap = document.getElementById('pack-interactive-wrap');
      const track = document.getElementById('pack-scissor-track');
      const handle = document.getElementById('pack-scissor-handle');
      const fill = document.getElementById('pack-cut-fill');
      const sparks = document.getElementById('pack-scissor-sparks');

      const updateCutProgress = (pct) => {
        const clamped = Math.max(0, Math.min(100, pct));
        handle.style.left = `calc(${clamped}% - 18px)`;
        fill.style.width = `${clamped}%`;
        sparks.style.left = `${clamped}%`;
        sparks.style.opacity = clamped > 4 && clamped < 98 ? '1' : '0';
      };

      const finishSlice = () => {
        if (stage !== 'sealed') return;
        stage = 'ripping';
        playSfx('packOpen');
        updateCutProgress(100);
        wrap.classList.add('is-sliced-open');
        setTimeout(() => {
          stage = 'stack';
          currentIdx = 0;
          isCurrentRevealed = false;
          renderStage();
        }, 950);
      };

      const autoAnimateSlice = () => {
        if (stage !== 'sealed') return;
        let p = 0;
        const timer = setInterval(() => {
          p += 7;
          updateCutProgress(p);
          if (p >= 100) {
            clearInterval(timer);
            finishSlice();
          }
        }, 24);
      };

      // Drag Scissor Interaction
      let draggingCut = false;
      track.addEventListener('pointerdown', (e) => {
        if (stage !== 'sealed') return;
        draggingCut = true;
        track.setPointerCapture(e.pointerId);
        const rect = track.getBoundingClientRect();
        updateCutProgress(((e.clientX - rect.left) / rect.width) * 100);
      });
      track.addEventListener('pointermove', (e) => {
        if (!draggingCut || stage !== 'sealed') return;
        const rect = track.getBoundingClientRect();
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        updateCutProgress(pct);
        if (pct >= 84) {
          draggingCut = false;
          finishSlice();
        }
      });
      const stopCutDrag = () => {
        if (!draggingCut) return;
        draggingCut = false;
        if (stage === 'sealed') updateCutProgress(0);
      };
      track.addEventListener('pointerup', stopCutDrag);
      track.addEventListener('pointercancel', stopCutDrag);

      document.getElementById('btn-rip-pack-now').onclick = autoAnimateSlice;
      document.getElementById('btn-skip-to-summary').onclick = () => {
        stage = 'summary';
        renderStage();
      };
      return;
    }

    if (stage === 'stack') {
      const card = cards[currentIdx];
      const remCount = cards.length - currentIdx - 1;
      const artUrl = normalizeCardArtUrl(card.art_url);
      const backUrl = normalizeCardArtUrl(CARD_BACK_IMAGE_URL);
      const backFb = getCardArtFallbackUrl(CARD_BACK_IMAGE_URL);

      overlay.innerHTML = `
        <div class="pack-stage-center">
          <div style="display:flex; justify-content:space-between; align-items:center; width:100%; max-width:340px; margin-bottom:10px;">
            <span class="badge-arcane badge-cyan font-num">ใบที่ ${currentIdx + 1} / ${cards.length}</span>
            <button class="btn-ghost" id="btn-reveal-all-stack" style="padding:6px 12px; font-size:0.78rem;">
              ${iconHtml('layers', 14)} เปิดทั้งหมด
            </button>
          </div>

          <div class="stack-stage-box pre-aura-${card.rarity}">
            ${remCount >= 2 ? '<div class="stack-depth-card depth-2"></div>' : ''}
            ${remCount >= 1 ? '<div class="stack-depth-card depth-1"></div>' : ''}

            <!-- ชั้นแง้มดู -->
            <div class="stack-peek-underlayer tcg-color-${card.color} rarity-glow-${card.rarity}">
              <div class="peek-top-strip">
                <span class="tcg-rarity-badge tcg-rarity-${card.rarity}">${card.rarity}</span>
                <span style="font-size:0.72rem; color:var(--text-secondary);">ปัดขึ้นอีกเพื่อเปิด!</span>
              </div>
              <div class="peek-blur-body">
                ${artUrl ? `<img src="${artUrl}" class="peek-blur-img" alt="" />` : ''}
                <div class="peek-mystery-mask">${iconHtml('eye', 28)}<span>กำลังแง้มดูการ์ด...</span></div>
              </div>
            </div>

            <div class="stack-active-card ${isCurrentRevealed ? 'is-flipped' : ''}" id="active-stack-card">
              <div class="card-face card-face-back" id="pack-card-cover" style="${backUrl ? 'padding:0; border:2px solid #f59e0b;' : ''}">
                ${backUrl ? `
                  <div style="position:relative; width:100%; height:100%;">
                    <img src="${backUrl}" data-fb="${backFb}" alt="Card Back" referrerpolicy="no-referrer"
                         style="width:100%; height:100%; object-fit:cover; display:block;"
                         onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />
                    <div style="position:absolute; left:10px; right:10px; bottom:10px; background:rgba(7,10,16,0.85); backdrop-filter:blur(6px); border:1px solid rgba(45,212,191,0.45); border-radius:10px; padding:6px 8px; font-size:0.72rem; color:#e2e8f0; text-align:center;">
                      ${iconHtml('arrow-up', 13)} ลากขึ้นเพื่อแง้ม · แตะเพื่อพลิกเปิด
                    </div>
                  </div>
                ` : `
                  <div class="card-back-inner">
                    <div class="card-back-ring">${iconHtml('compass', 40)}</div>
                    <div class="font-display" style="font-size:1.1rem; color:#fcd34d; letter-spacing:2px;">MATH TCG</div>
                    <div style="font-size:0.74rem; color:#94a3b8; margin-top:8px;">
                      ${iconHtml('arrow-up', 14)} ลากขึ้นเพื่อแง้ม · แตะเพื่อพลิกเปิด
                    </div>
                  </div>
                `}
              </div>
              <div class="card-face card-face-front">
                ${renderCardFrontHtml(card, true)}
              </div>
            </div>
          </div>

          <div style="display:flex; gap:10px; margin-top:16px; justify-content:center; flex-wrap:wrap;">
            ${!isCurrentRevealed ? `
              <button class="btn-gold" id="btn-flip-current">${iconHtml('rotate-cw', 16)} เปิดการ์ดใบนี้</button>
            ` : `
              <button class="btn-arcane" id="btn-next-card">
                ${currentIdx + 1 < cards.length ? `${iconHtml('arrow-right', 16)} ใบถัดไป (${currentIdx + 2}/${cards.length})` : `${iconHtml('layout-grid', 16)} ดูสรุปการ์ดทั้งหมด`}
              </button>
            `}
          </div>
        </div>
      `;
      refreshIcons();

      const activeCardEl = document.getElementById('active-stack-card');
      const cardCoverEl = document.getElementById('pack-card-cover');

      const revealNow = () => {
        if (isCurrentRevealed) return;
        isCurrentRevealed = true;
        playSfx('reveal', card.rarity);
        activeCardEl.style.transform = '';
        activeCardEl.classList.add('is-flipped', `reveal-burst-${card.rarity}`);
        setTimeout(() => renderStage(), 460);
      };

      const nextCard = () => {
        if (currentIdx + 1 < cards.length) {
          currentIdx++;
          isCurrentRevealed = false;
          renderStage();
        } else {
          stage = 'summary';
          renderStage();
        }
      };

      document.getElementById('btn-reveal-all-stack').onclick = () => {
        stage = 'summary';
        renderStage();
      };

      if (document.getElementById('btn-flip-current')) {
        document.getElementById('btn-flip-current').onclick = revealNow;
      }
      if (document.getElementById('btn-next-card')) {
        document.getElementById('btn-next-card').onclick = nextCard;
      }

      if (!isCurrentRevealed && cardCoverEl) {
        let startY = 0;
        let isDragging = false;
        let movedDist = 0;

        cardCoverEl.addEventListener('pointerdown', (e) => {
          isDragging = true;
          startY = e.clientY;
          movedDist = 0;
          activeCardEl.style.transition = 'none';
          cardCoverEl.setPointerCapture(e.pointerId);
        });

        cardCoverEl.addEventListener('pointermove', (e) => {
          if (!isDragging) return;
          const dy = e.clientY - startY;
          movedDist = Math.abs(dy);
          const clampedUp = Math.max(-150, Math.min(10, dy));
          const tilt = Math.min(20, Math.max(0, -clampedUp * 0.14));
          activeCardEl.style.transform = `translateY(${clampedUp}px) rotateX(${tilt}deg)`;
        });

        const endDrag = (e) => {
          if (!isDragging) return;
          isDragging = false;
          const dy = e.clientY - startY;
          activeCardEl.style.transition = 'transform 0.35s cubic-bezier(0.16, 1, 0.3, 1)';
          if (dy <= -95 || movedDist < 8) revealNow();
          else activeCardEl.style.transform = 'translateY(0px) rotateX(0deg)';
        };

        cardCoverEl.addEventListener('pointerup', endDrag);
        cardCoverEl.addEventListener('pointercancel', endDrag);
      }
      return;
    }

    if (stage === 'summary') {
      const rarityRank = { UR: 5, SR: 4, R: 3, UC: 2, C: 1 };
      const sorted = [...cards].sort((a, b) => (rarityRank[b.rarity] || 0) - (rarityRank[a.rarity] || 0));
      const countsByRarity = { UR: 0, SR: 0, R: 0, UC: 0, C: 0 };
      sorted.forEach((c) => { if (countsByRarity[c.rarity] !== undefined) countsByRarity[c.rarity]++; });

      overlay.innerHTML = `
        <div class="pack-summary-container fade-in">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
            <div>
              <h2 style="color:var(--arcane-gold-light); font-size:1.25rem;">${options.title || `สรุปการ์ดทั้งหมดที่ได้รับ (${cards.length} ใบ)`}</h2>
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;" class="font-num">
                ${Object.entries(countsByRarity).filter(([, n]) => n > 0).map(([r, n]) =>
                  `<span class="tcg-rarity-badge tcg-rarity-${r}">${r}: ${n}</span>`
                ).join('')}
              </div>
            </div>
            <button class="btn-arcane" id="btn-close-pack-summary">${iconHtml('check', 16)} ${options.closeLabel || 'เก็บเข้าคลัง & กลับหน้าหลัก'}</button>
          </div>

          <div class="tcg-cards-grid pack-summary-grid">
            ${sorted.map((c, idx) => {
              const artUrl = normalizeCardArtUrl(c.art_url);
              const artFb = getCardArtFallbackUrl(c.art_url);
              const isDomain = c.card_type === 'Domain Character';
              const isUnit = c.card_type === 'Unit';
              const hasHolo = ['R', 'SR', 'UR'].includes(c.rarity);
              return `
                <div class="tcg-card-frame tcg-color-${c.color} rarity-glow-${c.rarity} ${hasHolo ? 'has-holo-foil' : ''} summary-card-pop" style="animation-delay:${Math.min(idx * 45, 500)}ms; cursor:pointer; overflow:hidden;" data-inspect-idx="${idx}">
                  ${hasHolo ? '<div class="holo-foil-sweep"></div>' : ''}
                  <div style="display:flex; justify-content:space-between; align-items:center; position:relative; z-index:2;">
                    <span class="tcg-rarity-badge tcg-rarity-${c.rarity}">${c.rarity}</span>
                    ${!isDomain ? `<span class="tcg-mana-orb">${c.mana_cost}</span>` : `<span class="badge-arcane badge-gold" style="font-size:0.65rem;">DOMAIN</span>`}
                  </div>
                  <div class="summary-mini-art is-full-contain" style="position:relative; z-index:2;">
                    ${artUrl
                      ? `<img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" alt="${c.name}"
                              onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                         <div class="summary-mini-placeholder" style="display:none;">${iconHtml(isDomain ? 'crown' : (isUnit ? 'shield' : 'wand-sparkles'), 26)}</div>`
                      : `<div class="summary-mini-placeholder">${iconHtml(isDomain ? 'crown' : (isUnit ? 'shield' : 'wand-sparkles'), 26)}</div>`}
                  </div>
                  <b style="color:#fff; font-size:0.84rem; line-height:1.2; position:relative; z-index:2;">${c.name}</b>
                  <div style="font-size:0.7rem; color:var(--text-secondary); position:relative; z-index:2;">${c.card_type} &bull; ${c.color}</div>
                  ${(isDomain || isUnit) ? `<div class="font-num" style="font-size:0.75rem; color:#fcd34d; position:relative; z-index:2;">ATK ${Number(c.atk || 0)} / HP ${Number(c.hp || 0)}</div>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
      refreshIcons();

      overlay.querySelectorAll('[data-inspect-idx]').forEach((el) => {
        el.onclick = () => {
          const c = sorted[Number(el.dataset.inspectIdx)];
          Swal.fire({
            html: `<div style="max-width:290px; margin:0 auto;">${renderCardFrontHtml(c, true)}</div>`,
            showConfirmButton: true,
            confirmButtonText: 'ปิด',
            confirmButtonColor: '#2dd4bf',
            didOpen: () => refreshIcons()
          });
        };
      });

      document.getElementById('btn-close-pack-summary').onclick = () => {
        overlay.remove();
        if (onComplete) onComplete();
      };
    }
  };

  renderStage();
}