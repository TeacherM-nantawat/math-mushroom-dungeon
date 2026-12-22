import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { openCardPacks, saveTcgDeck, setActiveDeck } from '../../services/tcgService.js';
import { openInteractivePackModal, normalizeCardArtUrl, getCardArtFallbackUrl } from './tcgPackOpener.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { withLoader } from '../../lib/uiHelpers.js';

export function renderCardMiniHtml(card, extraFooter = '') {
  const isDomain = card.card_type === 'Domain Character';
  const isUnit = card.card_type === 'Unit';
  const artUrl = normalizeCardArtUrl(card.art_url);
  const artFb = getCardArtFallbackUrl(card.art_url);
  return `
    <div class="tcg-card-frame tcg-color-${escapeAttr(card.color)} rarity-glow-${escapeAttr(card.rarity)}">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
        <span class="tcg-rarity-badge tcg-rarity-${escapeAttr(card.rarity)}">${escapeHtml(card.rarity)}</span>
        ${!isDomain ? `<span class="tcg-mana-orb">${Number(card.mana_cost || 0)}</span>` : `<span class="badge-arcane badge-gold" style="font-size:0.65rem;">DOMAIN</span>`}
      </div>
      <div class="tcg-art-box is-full-contain">
        ${artUrl
          ? `<img src="${escapeAttr(artUrl)}" data-fb="${escapeAttr(artFb)}" referrerpolicy="no-referrer" alt="${escapeAttr(card.name)}" loading="lazy"
                  onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
             <div class="tcg-art-empty" style="display:none;">${iconHtml(isDomain ? 'crown' : (isUnit ? 'shield' : 'wand-sparkles'), 24)}<span>${escapeHtml(card.card_code)}</span></div>`
          : `<div class="tcg-art-empty">${iconHtml(isDomain ? 'crown' : (isUnit ? 'shield' : 'wand-sparkles'), 24)}<span>${escapeHtml(card.card_code)}</span></div>`}
      </div>
      <div>
        <div style="font-weight:700; color:#fff; font-size:0.86rem; line-height:1.25;">${escapeHtml(card.name)}</div>
        <div style="font-size:0.68rem; color:var(--text-secondary); margin-top:2px;">${escapeHtml(card.card_type)} &bull; ${escapeHtml(card.color)}</div>
      </div>
      ${(isDomain || isUnit) ? `
        <div class="font-num" style="display:flex; justify-content:space-between; background:rgba(7,10,16,0.75); padding:5px 8px; border-radius:8px; font-size:0.78rem;">
          <span style="color:#f59e0b;">ATK <b>${Number(card.atk || 0)}</b></span>
          <span style="color:#10b981;">HP <b>${Number(card.hp || 0)}</b></span>
        </div>
      ` : `
        <div style="font-size:0.72rem; color:#38bdf8; background:rgba(56,189,248,0.1); padding:4px 8px; border-radius:8px;">
          ${escapeHtml(card.spell_timing || card.card_type)}
        </div>
      `}
      <div style="font-size:0.72rem; color:var(--text-secondary); line-height:1.35;">
        ${card.domain_victory_text ? `<b style="color:#fcd34d;">เงื่อนไขชนะ:</b> ${escapeHtml(card.domain_victory_text)}` : escapeHtml(card.description)}
      </div>
      ${extraFooter}
    </div>
  `;
}

export function renderTcgGachaPane(containerEl, { rpg, tcgProfile = {}, classInfo = null, bundle = null, onReload }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const coins = Number(tcgProfile.game_coins || 0);
  const clsOk = Boolean(tcgProfile.class_selected && classInfo && classInfo.is_stat_eligible !== false);
  const eqSkills = Array.isArray(bundle?.equippedSkills) ? bundle.equippedSkills.filter(Boolean) : [];

  let skillDisc = 0;
  let skillLuck = 0;
  eqSkills.forEach((sk) => {
    const ev = sk.effect_value || {};
    if (sk.effect_code === 'pack_discount' || sk.effect_code === 'wisdom_treasury') skillDisc += Number(ev.discount_pct || 0);
    if (sk.effect_code === 'luck_and_mtc') skillLuck += Number(ev.drop_pct || 0);
  });

  const rawDisc = (clsOk ? Number(classInfo?.pack_discount_pct || 0) : 0) + skillDisc;
  const discPct = Math.min(20, Math.max(0, rawDisc));
  const luckBoost = (clsOk ? Number(classInfo?.bonus_luck_pct || 0) : 0) + skillLuck;
  const p1Price = Math.round(1000 * (1 - discPct / 100));
  const p5Price = Math.round(4500 * (1 - discPct / 100));

  containerEl.innerHTML = `
    <div class="dungeon-panel tavern-ornate fade-in" style="text-align:center;">
      <div class="tcg-gacha-pack-stage">
        <div class="tcg-gacha-aura" aria-hidden="true"></div>
        <div class="tcg-gacha-pack-card">
          <img src="/pack-cover.png" alt="Math TCG Booster Pack" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
          <div style="display:none; width:100%; height:100%; align-items:center; justify-content:center; color:var(--arcane-gold-light);">${iconHtml('package-open', 44)}</div>
        </div>
      </div>
      <h3 style="color:#fff; font-size:1.25rem; margin-bottom:4px;">สุ่มซองการ์ด Core Set 1.0</h3>
      <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:14px;">
        1 ซอง บรรจุการ์ด 5 ใบ (ใบที่ 5 การันตีระดับ R ขึ้นไปเสมอ!) &bull; แมตคอยของคุณ: <b class="font-num" style="color:var(--spore-cyan);">${fmt(coins)} MTC</b>
        ${discPct > 0 ? `<br><span class="badge-arcane badge-gold" style="margin-top:4px;">ส่วนลดพิเศษ (คลาส &amp; สกิล): ลด ${discPct}%</span>` : ''}
      </p>

      <div style="display:flex; justify-content:center; gap:12px; flex-wrap:wrap; max-width:480px; margin:0 auto 18px;">
        <button class="btn-arcane" id="btn-tcg-pack-1" style="flex:1; min-width:170px;" ${coins < p1Price ? 'disabled' : ''}>
          ${iconHtml('sparkles', 16)} เปิด 1 ซอง (${fmt(p1Price)} MTC)
        </button>
        <button class="btn-gold" id="btn-tcg-pack-5" style="flex:1; min-width:170px;" ${coins < p5Price ? 'disabled' : ''}>
          ${iconHtml('flame', 16)} เปิด 5 ซอง (${fmt(p5Price)} MTC)
        </button>
      </div>

      <div style="max-width:460px; margin:0 auto; text-align:left; background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; font-size:0.78rem; color:var(--text-secondary);">
        <b style="color:var(--arcane-gold-light); display:block; margin-bottom:4px;">อัตราการดรอปการ์ด (โชคโลกจริง: ${rpg.luck || 0} | โบนัสคลาส: +${luckBoost}%)</b>
        <div>ใบที่ 1–4: C (58%), UC (30%), R (9.5%), SR (2.1%), UR (0.4%)</div>
        <div>ใบที่ 5 (การันตี): R (82%), SR (15%), UR (3%) + โบนัสโชค & คลาส</div>
      </div>
    </div>
  `;
  refreshIcons();

  const doOpen = async (packs) => {
    try {
      const res = await withLoader(() => openCardPacks(packs));
      openInteractivePackModal(res.cards, packs, onReload);
    } catch (err) {
      Swal.fire('เปิดซองไม่สำเร็จ', err.message, 'error');
    }
  };

  document.getElementById('btn-tcg-pack-1').onclick = () => doOpen(1);
  document.getElementById('btn-tcg-pack-5').onclick = () => doOpen(5);
}

export function renderTcgDeckAndVaultPane(containerEl, { profile, bundle, onReload }) {
  const { allCards, cardMap, ownedMap, decks, tcgProfile } = bundle;
  let activeDeck = decks.find((d) => d.id === tcgProfile.active_deck_id) || decks[0] || null;

  let draftName = activeDeck ? activeDeck.deck_name : 'My Math Deck';
  let draftDomainId = activeDeck
    ? activeDeck.domain_card_id
    : (allCards.find((c) => c.card_type === 'Domain Character' && (ownedMap[c.id] || 0) > 0)?.id || '');
  let draftCounts = {};
  if (activeDeck && Array.isArray(activeDeck.cards_json)) {
    activeDeck.cards_json.forEach((it) => { draftCounts[it.card_id] = it.qty; });
  }

  let searchQuery = '';
  let filterColor = 'all';
  let filterType = 'all';
  let onlyMatchDomain = true;
  let mobileDeckPane = 'vault';

  const ownedDomains = allCards.filter((c) => c.card_type === 'Domain Character' && (ownedMap[c.id] || 0) > 0);

  const countSameNameInDeck = (card) => {
    const nameKey = String(card?.name || '').trim().toLowerCase();
    return Object.keys(draftCounts).reduce((sum, cid) => {
      const cc = cardMap[cid];
      return cc && String(cc.name || '').trim().toLowerCase() === nameKey ? sum + (draftCounts[cid] || 0) : sum;
    }, 0);
  };

  const renderUI = () => {
    const selDomain = cardMap[draftDomainId] || null;
    const totalCards = Object.values(draftCounts).reduce((a, b) => a + b, 0);
    const pct = Math.min(100, Math.round((totalCards / 40) * 100));

    let unitCnt = 0; let spellCnt = 0; let fieldCnt = 0;
    const curve = [0, 0, 0, 0, 0, 0]; // 0-1, 2, 3, 4, 5, 6+
    const deckCardIds = Object.keys(draftCounts)
      .filter((cid) => draftCounts[cid] > 0 && cardMap[cid])
      .sort((a, b) => Number(cardMap[a].mana_cost) - Number(cardMap[b].mana_cost) || cardMap[a].name.localeCompare(cardMap[b].name));

    deckCardIds.forEach((cid) => {
      const c = cardMap[cid];
      const q = draftCounts[cid] || 0;
      if (c.card_type === 'Unit') unitCnt += q;
      else if (c.card_type === 'Spell') spellCnt += q;
      else if (c.card_type === 'Field') fieldCnt += q;
      const mc = Number(c.mana_cost || 0);
      const bucket = mc <= 1 ? 0 : mc >= 6 ? 5 : mc - 1;
      curve[bucket] += q;
    });
    const maxCurve = Math.max(1, ...curve);

    const getFilteredPool = () => allCards.filter((c) => {
      const qtyOwned = ownedMap[c.id] || 0;
      if (qtyOwned <= 0) return false;
      if (onlyMatchDomain && selDomain && selDomain.color !== 'Multicolor' && c.card_type !== 'Domain Character' && c.color !== selDomain.color) {
        return false;
      }
      if (filterColor !== 'all' && c.color !== filterColor) return false;
      if (filterType !== 'all' && c.card_type !== filterType) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (!String(c.name || '').toLowerCase().includes(q) && !String(c.description || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const filteredPool = getFilteredPool();

    const buildVaultGridHtml = (pool) => pool.map((c) => {
      const owned = ownedMap[c.id] || 0;
      const inDeck = draftCounts[c.id] || 0;
      const isDom = c.card_type === 'Domain Character';
      const isCurDom = selDomain?.id === c.id;
      const colorMatch = !selDomain || selDomain.color === 'Multicolor' || c.color === selDomain.color;
      const canAdd = !isDom && colorMatch && countSameNameInDeck(c) < 3 && inDeck < owned && totalCards < 40;
      const artUrl = normalizeCardArtUrl(c.art_url);
      const artFb = getCardArtFallbackUrl(c.art_url);

      return `
        <div class="vault-card-tile tcg-color-${escapeAttr(c.color)} ${inDeck > 0 || isCurDom ? 'in-deck' : ''}">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="tcg-rarity-badge tcg-rarity-${escapeAttr(c.rarity)}" style="font-size:0.62rem;">${escapeHtml(c.rarity)}</span>
            ${!isDom ? `<span class="tcg-mana-orb" style="width:22px;height:22px;font-size:0.74rem;">${Number(c.mana_cost || 0)}</span>` : `<span class="badge-arcane badge-gold" style="font-size:0.6rem;">DOMAIN</span>`}
          </div>
          <div class="vault-tile-art is-full-contain" data-inspect-vault="${escapeAttr(c.id)}" style="cursor:pointer;" title="แตะเพื่อดูเต็มใบ">
            ${artUrl
              ? `<img src="${escapeAttr(artUrl)}" data-fb="${escapeAttr(artFb)}" referrerpolicy="no-referrer" alt="${escapeAttr(c.name)}" loading="lazy"
                      onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                 <div class="battle-art-fallback" style="display:none;">${iconHtml(isDom ? 'crown' : 'shield', 22)}</div>`
              : `<div class="battle-art-fallback">${iconHtml(isDom ? 'crown' : 'shield', 22)}</div>`}
          </div>
          <div style="font-weight:700; color:#fff; font-size:0.78rem; line-height:1.2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(c.name)}</div>
          <div class="font-num" style="font-size:0.68rem; color:var(--text-secondary);">
            ${c.card_type === 'Unit' || isDom ? `ATK ${Number(c.atk || 0)} · HP ${Number(c.hp || 0)}` : escapeHtml(c.spell_timing || c.card_type)}
          </div>
          <div style="font-size:0.65rem; color:#cbd5e1; line-height:1.25; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; min-height:2.5em;">
            ${escapeHtml(c.domain_victory_text || c.description || '-')}
          </div>
          <div class="vault-tile-actions">
            <span class="font-num" style="font-size:0.68rem; color:var(--spore-cyan);">มี ${owned}</span>
            <div style="display:flex; align-items:center; gap:4px;">
              ${isDom ? `
                <button type="button" class="${isCurDom ? 'btn-gold' : 'btn-arcane'}" style="padding:3px 8px; font-size:0.68rem;" ${isCurDom ? 'disabled' : ''} data-pick-dom="${escapeAttr(c.id)}">
                  ${isCurDom ? 'ใช้อยู่' : 'เลือกเป็นหลัก'}
                </button>
              ` : `
                <button type="button" class="deck-mini-btn" ${inDeck <= 0 ? 'disabled' : ''} data-dec-deck="${escapeAttr(c.id)}">-</button>
                <b class="font-num" style="font-size:0.78rem; min-width:14px; text-align:center;">${inDeck}</b>
                <button type="button" class="deck-mini-btn is-plus" ${!canAdd ? 'disabled' : ''} data-add-card="${escapeAttr(c.id)}">+</button>
              `}
            </div>
          </div>
        </div>
      `;
    }).join('') || '<p style="color:var(--text-muted); grid-column:1/-1; text-align:center; padding:24px;">ไม่พบการ์ดตามเงื่อนไขที่กรอง</p>';

    const deckListHtml = deckCardIds.map((cid) => {
      const c = cardMap[cid];
      const q = draftCounts[cid];
      const artUrl = normalizeCardArtUrl(c.art_url);
      const artFb = getCardArtFallbackUrl(c.art_url);
      const canPlus = countSameNameInDeck(c) < 3 && q < (ownedMap[cid] || 0) && totalCards < 40;
      return `
        <div class="deck-side-row tcg-color-${escapeAttr(c.color)}">
          <div class="deck-row-thumb">
            ${artUrl ? `<img src="${escapeAttr(artUrl)}" data-fb="${escapeAttr(artFb)}" referrerpolicy="no-referrer" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />` : ''}
          </div>
          <span class="tcg-mana-orb" style="width:22px;height:22px;font-size:0.72rem;">${Number(c.mana_cost || 0)}</span>
          <div style="flex:1; min-width:0;">
            <div style="font-size:0.76rem; font-weight:600; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(c.name)}</div>
            <div style="font-size:0.64rem; color:var(--text-secondary);">${escapeHtml(c.card_type)}</div>
          </div>
          <div style="display:flex; align-items:center; gap:4px;">
            <button type="button" class="deck-mini-btn" data-dec-deck="${escapeAttr(cid)}">-</button>
            <b class="font-num" style="min-width:18px; text-align:center; font-size:0.8rem; color:#fcd34d;">${q}</b>
            <button type="button" class="deck-mini-btn" ${!canPlus ? 'disabled' : ''} data-inc-deck="${escapeAttr(cid)}">+</button>
          </div>
        </div>
      `;
    }).join('');

    const domUrl = normalizeCardArtUrl(selDomain?.art_url);
    const domFb = getCardArtFallbackUrl(selDomain?.art_url);

    containerEl.innerHTML = `
      <div class="deck-workbench fade-in">
        <!-- แถบสลับหน้าจอบนมือถือ (PC จะซ่อนอัตโนมัติ) -->
        <div class="deck-mobile-tabs">
          <button type="button" class="deck-mobile-tab-btn ${mobileDeckPane === 'vault' ? 'active' : ''}" data-mob-decktab="vault">
            ${iconHtml('layers', 15)} <span>คลังการ์ด (<span id="mob-vault-count">${filteredPool.length}</span>)</span>
          </button>
          <button type="button" class="deck-mobile-tab-btn ${mobileDeckPane === 'deck' ? 'active' : ''}" data-mob-decktab="deck">
            ${iconHtml('sparkles', 15)} <span>เด็คของฉัน <b class="font-num" style="color:${totalCards === 40 ? '#10b981' : '#fcd34d'};">(${totalCards}/40)</b></span>
          </button>
        </div>

        <!-- ฝั่งซ้าย: คลังการ์ดส่วนตัว -->
        <div class="dungeon-panel deck-vault-pane ${mobileDeckPane !== 'vault' ? 'is-mob-hidden' : ''}">
          <div class="deck-vault-toolbar">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
              <h3 style="color:var(--spore-cyan); font-size:0.98rem; display:flex; align-items:center; gap:6px;">
                ${iconHtml('layers', 17)} คลังการ์ดของคุณ (<span id="vault-pool-count">${filteredPool.length}</span> แบบ)
              </h3>
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                <label style="display:inline-flex; align-items:center; gap:5px; font-size:0.74rem; color:#cbd5e1; cursor:pointer; background:rgba(7,10,16,0.65); padding:4px 10px; border-radius:999px; border:1px solid var(--border-subtle);">
                  <input type="checkbox" id="chk-only-match-dom" ${onlyMatchDomain ? 'checked' : ''} style="accent-color:#2dd4bf;" />
                  เฉพาะสีที่ใส่เด็คนี้ได้
                </label>
              </div>
            </div>

            <div class="deck-filter-row">
              <input type="text" id="vault-search-inp" class="dungeon-input" style="padding:7px 12px; font-size:0.8rem; flex:1; min-width:140px;" placeholder="ค้นหาชื่อ / ความสามารถการ์ด..." value="${escapeAttr(searchQuery)}" />
              <div class="deck-pill-group">
                ${[
                  { k: 'all', lbl: 'ทุกสี' },
                  { k: 'Yellow', lbl: 'เหลือง' },
                  { k: 'Red', lbl: 'แดง' },
                  { k: 'Blue', lbl: 'น้ำเงิน' },
                  { k: 'White', lbl: 'ขาว' },
                  { k: 'Multicolor', lbl: 'หลายสี' }
                ].map((x) => `<button type="button" class="deck-filter-pill ${filterColor === x.k ? 'active' : ''}" data-f-color="${x.k}">${x.lbl}</button>`).join('')}
              </div>
              <div class="deck-pill-group">
                ${[
                  { k: 'all', lbl: 'ทุกชนิด' },
                  { k: 'Unit', lbl: 'Unit' },
                  { k: 'Spell', lbl: 'Spell' },
                  { k: 'Field', lbl: 'Field' },
                  { k: 'Domain Character', lbl: 'Domain' }
                ].map((x) => `<button type="button" class="deck-filter-pill ${filterType === x.k ? 'active' : ''}" data-f-type="${x.k}">${x.lbl}</button>`).join('')}
              </div>
            </div>
          </div>

          <div class="deck-vault-grid" id="deck-vault-grid">${buildVaultGridHtml(filteredPool)}</div>
        </div>

        <!-- ฝั่งขวา: เด็ค 40 ใบที่กำลังจัด -->
        <aside class="dungeon-panel dungeon-panel-gold deck-sidebar-pane ${mobileDeckPane !== 'deck' ? 'is-mob-hidden' : ''}">
          <div class="deck-name-row">
            <select id="db-deck-select" class="dungeon-input" style="padding:7px 10px; font-size:0.8rem;">
              ${decks.map((d) => `<option value="${escapeAttr(d.id)}" ${activeDeck?.id === d.id ? 'selected' : ''}>${escapeHtml(d.deck_name)} ${tcgProfile.active_deck_id === d.id ? '(ใช้งานอยู่)' : ''}</option>`).join('')}
              <option value="__new__" ${!activeDeck ? 'selected' : ''}>+ สร้างเด็คใหม่</option>
            </select>
            <input type="text" id="db-deck-name" class="dungeon-input" style="padding:7px 10px; font-size:0.8rem;" placeholder="ตั้งชื่อเด็ค..." value="${escapeAttr(draftName)}" />
          </div>

          <!-- Domain Character Box -->
          <div class="deck-domain-chip ${selDomain ? `tcg-color-${selDomain.color}` : ''}">
            <div class="deck-dom-thumb">
              ${domUrl ? `<img src="${domUrl}" data-fb="${domFb}" referrerpolicy="no-referrer" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />` : iconHtml('crown', 20)}
            </div>
            <div style="flex:1; min-width:0;">
              <div style="font-size:0.65rem; color:#fcd34d;">DOMAIN CHARACTER</div>
              <select id="db-domain-select" class="dungeon-input" style="padding:4px 8px; font-size:0.76rem; margin-top:2px;">
                ${ownedDomains.length === 0 ? '<option value="">ยังไม่มี Domain</option>' :
                  ownedDomains.map((d) => `<option value="${escapeAttr(d.id)}" ${draftDomainId === d.id ? 'selected' : ''}>${escapeHtml(d.name)} (${escapeHtml(d.color)})</option>`).join('')}
              </select>
            </div>
          </div>

          <!-- Progress Bar 40/40 + Mana Curve -->
          <div class="deck-progress-box">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.78rem;" class="font-num">
              <span>จำนวนการ์ดในเด็ค</span>
              <b style="color:${totalCards === 40 ? '#10b981' : '#fcd34d'}; font-size:0.95rem;">${totalCards} / 40</b>
            </div>
            <div class="deck-progress-track"><div style="width:${pct}%; background:${totalCards === 40 ? '#10b981' : 'linear-gradient(90deg, #2dd4bf, #f59e0b)'};"></div></div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:6px;">
              <span class="font-num" style="font-size:0.68rem; color:var(--text-secondary);">Unit:${unitCnt} · Spell:${spellCnt} · Field:${fieldCnt}</span>
              <div class="deck-mana-curve font-num" title="สัดส่วนค่าร่าย Mana">
                ${curve.map((cnt, idx) => `
                  <div class="curve-col">
                    <div class="curve-bar" style="height:${Math.max(3, Math.round((cnt / maxCurve) * 22))}px;"></div>
                    <span>${idx === 0 ? '0-1' : (idx === 5 ? '6+' : idx + 1)}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <!-- รายการการ์ดในเด็ค -->
          <div class="deck-side-list">
            ${deckListHtml || '<div style="text-align:center; color:var(--text-muted); font-size:0.78rem; padding:24px 8px;">กดปุ่ม <b>+</b> ที่การ์ดฝั่งซ้ายเพื่อเพิ่มลงเด็ค<br>หรือกดปุ่ม <b>เติมอัตโนมัติ</b> ด้านล่าง</div>'}
          </div>

          <!-- ปุ่มควบคุมเด็ค -->
          <div class="deck-actions-footer">
            <button type="button" class="btn-gold" id="btn-smart-autobuild" style="width:100%; padding:8px; font-size:0.78rem;" ${!selDomain ? 'disabled' : ''}>
              ${iconHtml('sparkles', 15)} จัดเด็คอัตโนมัติ (ตาม Domain ที่เลือก)
            </button>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
              <button type="button" class="btn-ghost" id="btn-autofill-deck" style="padding:7px; font-size:0.74rem;" ${!selDomain || totalCards >= 40 ? 'disabled' : ''}>
                ${iconHtml('wand-sparkles', 14)} เติมให้ครบ 40
              </button>
              <button type="button" class="btn-danger-outline" id="btn-clear-deck" style="padding:7px; font-size:0.74rem;" ${totalCards === 0 ? 'disabled' : ''}>
                ${iconHtml('trash-2', 14)} ล้างเด็ค
              </button>
            </div>
            ${(() => {
              const hasShortage = !draftDomainId || (ownedMap[draftDomainId] || 0) < 1 || deckCardIds.some((cid) => (draftCounts[cid] || 0) > (ownedMap[cid] || 0));
              return `
                ${hasShortage ? `<div style="font-size:0.72rem; color:#fca5a5; text-align:center;">* มีการ์ดในเด็คเกินจำนวนที่ถือครอง (อาจขาย/ลงตลาดไปแล้ว)</div>` : ''}
                <button type="button" class="btn-arcane" id="btn-save-deck" style="width:100%; padding:9px; font-size:0.84rem;" ${totalCards !== 40 || !draftDomainId || hasShortage ? 'disabled' : ''}>
                  ${iconHtml('save', 15)} บันทึกเด็ค & ตั้งเป็นเด็คหลัก
                </button>
              `;
            })()}
          </div>
        </aside>
      </div>
    `;
    refreshIcons();

    document.getElementById('chk-only-match-dom').onchange = (e) => { onlyMatchDomain = e.target.checked; renderUI(); };
    containerEl.querySelectorAll('[data-mob-decktab]').forEach((b) => {
      b.onclick = () => { mobileDeckPane = b.dataset.mobDecktab; renderUI(); };
    });
    const bindVaultButtons = (scope = containerEl) => {
      scope.querySelectorAll('[data-inspect-vault]').forEach((el) => {
        el.onclick = () => {
          const c = cardMap[el.dataset.inspectVault];
          if (!c) return;
          Swal.fire({
            html: `<div style="max-width:270px; margin:0 auto;">${renderCardMiniHtml(c)}</div>`,
            confirmButtonText: 'ปิด',
            confirmButtonColor: '#2dd4bf',
            didOpen: () => refreshIcons()
          });
        };
      });
      scope.querySelectorAll('[data-pick-dom]').forEach((b) => {
        b.onclick = () => switchDomain(b.dataset.pickDom);
      });
      scope.querySelectorAll('[data-add-card], [data-inc-deck]').forEach((b) => {
        b.onclick = () => {
          const cid = b.dataset.addCard || b.dataset.incDeck;
          const c = cardMap[cid];
          if (!c) return;
          const curTot = Object.values(draftCounts).reduce((a, x) => a + x, 0);
          if (countSameNameInDeck(c) < 3 && (draftCounts[cid] || 0) < (ownedMap[cid] || 0) && curTot < 40) {
            draftCounts[cid] = (draftCounts[cid] || 0) + 1;
            renderUI();
          }
        };
      });
      scope.querySelectorAll('[data-dec-deck]').forEach((b) => {
        b.onclick = () => {
          const cid = b.dataset.decDeck;
          if ((draftCounts[cid] || 0) > 1) draftCounts[cid]--;
          else delete draftCounts[cid];
          renderUI();
        };
      });
    };

    const renderVaultGridOnly = () => {
      const nextPool = getFilteredPool();
      const gridEl = document.getElementById('deck-vault-grid');
      const cntEl = document.getElementById('vault-pool-count');
      const mobCntEl = document.getElementById('mob-vault-count');
      if (cntEl) cntEl.textContent = String(nextPool.length);
      if (mobCntEl) mobCntEl.textContent = String(nextPool.length);
      if (gridEl) {
        gridEl.innerHTML = buildVaultGridHtml(nextPool);
        refreshIcons();
        bindVaultButtons(gridEl);
      }
    };

    const searchEl = document.getElementById('vault-search-inp');
    searchEl.oninput = (e) => {
      searchQuery = e.target.value;
      renderVaultGridOnly();
    };

    containerEl.querySelectorAll('[data-f-color]').forEach((b) => {
      b.onclick = () => { filterColor = b.dataset.fColor; renderUI(); };
    });
    containerEl.querySelectorAll('[data-f-type]').forEach((b) => {
      b.onclick = () => { filterType = b.dataset.fType; renderUI(); };
    });

    document.getElementById('db-deck-name').oninput = (e) => { draftName = e.target.value; };
    document.getElementById('db-deck-select').onchange = async (e) => {
      if (e.target.value === '__new__') {
        activeDeck = null; draftName = 'เด็คใหม่ของฉัน'; draftCounts = {}; renderUI();
      } else {
        activeDeck = decks.find((d) => d.id === e.target.value);
        draftName = activeDeck.deck_name;
        draftDomainId = activeDeck.domain_card_id;
        draftCounts = {};
        (activeDeck.cards_json || []).forEach((it) => { draftCounts[it.card_id] = it.qty; });
        await setActiveDeck(profile.id, activeDeck.id);
        renderUI();
      }
    };

    const runSmartAutoBuild = (targetDomain = selDomain, showFeedback = true) => {
      if (!targetDomain) return;
      const eff = String(targetDomain.effect_type || '');
      const isSpellFocus = ['domain_mark_spell', 'domain_mark_boss_05', 'domain_mark_boss_06', 'domain_mark_boss_09'].includes(eff);
      const isAggroFocus = ['domain_mark_damage', 'domain_mark_atk', 'domain_mark_boss_01', 'domain_mark_boss_02', 'domain_mark_boss_07'].includes(eff);
      const isTankFocus = ['domain_mark_survive', 'domain_mark_boss_03', 'domain_mark_boss_04', 'domain_mark_boss_08'].includes(eff);

      const quotas = isSpellFocus
        ? { Unit: 20, Spell: 17, Field: 3 }
        : (isAggroFocus
          ? { Unit: 26, Spell: 11, Field: 3 }
          : (isTankFocus ? { Unit: 25, Spell: 12, Field: 3 } : { Unit: 24, Spell: 13, Field: 3 }));

      const rarityWeight = { UR: 35, SR: 26, R: 18, UC: 10, C: 4 };
      const scoreCard = (c) => {
        let s = rarityWeight[c.rarity] || 4;
        const cost = Number(c.mana_cost || 0);
        if (cost >= 1 && cost <= 4) s += 14;
        else if (cost === 5) s += 6;
        else s -= 2;

        if (c.card_type === 'Unit') {
          s += Number(c.atk || 0) * 1.4 + Number(c.hp || 0) * 1.1;
          if (eff === 'domain_mark_boss_01' && cost <= 2) s += 18;
          if (isAggroFocus && Number(c.atk || 0) >= 4) s += 10;
          if (isTankFocus && Number(c.hp || 0) >= 6) s += 10;
        } else if (c.card_type === 'Spell') {
          if (/instant/i.test(String(c.spell_timing || ''))) s += 10;
          if (isSpellFocus && ['draw', 'gain_mana', 'damage_all_enemy_units', 'damage_enemy_unit'].includes(c.effect_type)) s += 14;
          if (isTankFocus && ['heal_domain', 'heal_all_units', 'buff_unit_hp', 'buff_all_hp'].includes(c.effect_type)) s += 12;
          if (isAggroFocus && ['buff_unit_atk', 'buff_all_atk', 'direct_damage_enemy'].includes(c.effect_type)) s += 12;
        } else if (c.card_type === 'Field') {
          s += 16;
        }
        return s;
      };

      const pool = allCards
        .filter((c) => c.card_type !== 'Domain Character' && (ownedMap[c.id] || 0) > 0 && (targetDomain.color === 'Multicolor' || c.color === targetDomain.color))
        .sort((a, b) => scoreCard(b) - scoreCard(a));

      draftCounts = {};
      let total = 0;
      const typeTotals = { Unit: 0, Spell: 0, Field: 0 };
      const nameTotals = {};
      let highCostCount = 0;

      const tryAddCard = (c, limitPerPass = 3) => {
        const own = ownedMap[c.id] || 0;
        const nKey = String(c.name || '').trim().toLowerCase();
        const curName = nameTotals[nKey] || 0;
        const curId = draftCounts[c.id] || 0;
        if (total >= 40 || curName >= 3 || curId >= own || curId >= limitPerPass) return false;
        if (Number(c.mana_cost || 0) >= 6 && highCostCount >= 6 && total < 34) return false;
        draftCounts[c.id] = curId + 1;
        nameTotals[nKey] = curName + 1;
        typeTotals[c.card_type] = (typeTotals[c.card_type] || 0) + 1;
        if (Number(c.mana_cost || 0) >= 6) highCostCount++;
        total++;
        return true;
      };

      // รอบที่ 1: จัดสมดุลตามสัดส่วน (ให้ Multicolor ดึงสลับสีด้วย)
      const colorsOrder = targetDomain.color === 'Multicolor' ? ['Yellow', 'Red', 'Blue', 'White'] : [targetDomain.color];
      ['Field', 'Unit', 'Spell'].forEach((tName) => {
        const targetQty = quotas[tName] || 0;
        let round = 0;
        while (typeTotals[tName] < targetQty && total < 40 && round < 4) {
          round++;
          let addedInRound = false;
          for (const clr of colorsOrder) {
            const candidates = pool.filter((c) => c.card_type === tName && (targetDomain.color !== 'Multicolor' || c.color === clr));
            for (const c of candidates) {
              if (typeTotals[tName] >= targetQty || total >= 40) break;
              if (tryAddCard(c, Math.min(3, round))) addedInRound = true;
            }
          }
          if (!addedInRound) break;
        }
      });

      // รอบที่ 2: หากยังไม่ครบ 40 ใบ เติมจากการ์ดที่เหลือทั้งหมดที่มี
      for (const c of pool) {
        while (total < 40 && tryAddCard(c, 3)) {}
        if (total >= 40) break;
      }

      renderUI();
      if (showFeedback) {
        Swal.fire({
          icon: total === 40 ? 'success' : 'info',
          title: total === 40 ? 'จัดเด็คอัตโนมัติ 40 ใบสำเร็จ!' : `จัดได้สูงสุด ${total} ใบ`,
          html: total === 40
            ? `จัดตามสไตล์ <b>${escapeHtml(targetDomain.name)}</b><br><span class="font-num" style="color:#2dd4bf;">Unit ${typeTotals.Unit} · Spell ${typeTotals.Spell} · Field ${typeTotals.Field}</span><br><span style="font-size:0.78rem; color:#fcd34d;">(อย่าลืมกด "บันทึกเด็ค &amp; ตั้งเป็นเด็คหลัก" ด้านล่างนะครับ)</span>`
            : `คุณมีการ์ดสีนี้ในคลังรวม ${total} ใบ (ยังไม่ครบ 40 ใบ) ลองเปิดซองเพิ่มหรือซื้อในตลาดการ์ดนะครับ`,
          confirmButtonColor: '#2dd4bf'
        });
      }
    };

    const switchDomain = async (newDomId) => {
      draftDomainId = newDomId;
      const newDom = cardMap[draftDomainId];
      if (newDom && newDom.color !== 'Multicolor') {
        Object.keys(draftCounts).forEach((cid) => {
          if (cardMap[cid]?.color !== newDom.color) delete draftCounts[cid];
        });
      }
      renderUI();
      if (newDom) {
        const res = await Swal.fire({
          title: `เลือก Domain: ${newDom.name}`,
          text: 'ต้องการให้ระบบลองจัดเด็ค 40 ใบอัตโนมัติให้เข้ากับตัวละครนี้เลยไหม?',
          icon: 'question',
          showCancelButton: true,
          confirmButtonText: 'จัดเด็คอัตโนมัติเลย!',
          cancelButtonText: 'จัดเองทีหลัง',
          confirmButtonColor: '#f59e0b'
        });
        if (res.isConfirmed) {
          runSmartAutoBuild(newDom, true);
        }
      }
    };

    document.getElementById('db-domain-select').onchange = (e) => switchDomain(e.target.value);
    bindVaultButtons(containerEl);

    document.getElementById('btn-smart-autobuild').onclick = async () => {
      if (!selDomain) return;
      if (totalCards > 0) {
        const c = await Swal.fire({
          title: 'จัดเด็คอัตโนมัติใหม่ทั้งชุด?',
          text: `ระบบจะจัดเรียง 40 ใบใหม่ให้เข้ากับ ${selDomain.name} (แทนที่รายการชั่วคราวปัจจุบัน จนกว่าคุณจะกดบันทึก)`,
          icon: 'question',
          showCancelButton: true,
          confirmButtonText: 'จัดให้เลย!',
          confirmButtonColor: '#f59e0b'
        });
        if (!c.isConfirmed) return;
      }
      runSmartAutoBuild(selDomain, true);
    };

    document.getElementById('btn-clear-deck').onclick = () => {
      draftCounts = {};
      renderUI();
    };

    document.getElementById('btn-autofill-deck').onclick = () => {
      if (!selDomain) return;
      let curTot = Object.values(draftCounts).reduce((a, x) => a + x, 0);
      const pool = allCards
        .filter((c) => c.card_type !== 'Domain Character' && (ownedMap[c.id] || 0) > 0 && (selDomain.color === 'Multicolor' || c.color === selDomain.color))
        .sort((a, b) => Number(a.mana_cost) - Number(b.mana_cost));

      for (const c of pool) {
        while (curTot < 40 && (draftCounts[c.id] || 0) < (ownedMap[c.id] || 0) && countSameNameInDeck(c) < 3) {
          draftCounts[c.id] = (draftCounts[c.id] || 0) + 1;
          curTot++;
        }
        if (curTot >= 40) break;
      }
      renderUI();
    };

    document.getElementById('btn-save-deck').onclick = async () => {
      const cardsJson = Object.keys(draftCounts).filter((cid) => draftCounts[cid] > 0).map((cid) => ({ card_id: cid, qty: draftCounts[cid] }));
      try {
        const res = await withLoader(() => saveTcgDeck({ deckId: activeDeck?.id || null, deckName: draftName, domainCardId: draftDomainId, cardsJson }));
        await Swal.fire('สำเร็จ', res.message, 'success');
        onReload();
      } catch (err) {
        Swal.fire('บันทึกไม่สำเร็จ', err.message, 'error');
      }
    };
  };

  renderUI();
}