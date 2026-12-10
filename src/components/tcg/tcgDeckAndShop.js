import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { openCardPacks, saveTcgDeck, setActiveDeck, sellExcessCards, sellSingleCard } from '../../services/tcgService.js';
import { openInteractivePackModal, normalizeCardArtUrl, getCardArtFallbackUrl } from './tcgPackOpener.js';

export function renderCardMiniHtml(card, extraFooter = '') {
  const isDomain = card.card_type === 'Domain Character';
  const isUnit = card.card_type === 'Unit';
  const artUrl = normalizeCardArtUrl(card.art_url);
  const artFb = getCardArtFallbackUrl(card.art_url);
  return `
    <div class="tcg-card-frame tcg-color-${card.color} rarity-glow-${card.rarity}">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
        <span class="tcg-rarity-badge tcg-rarity-${card.rarity}">${card.rarity}</span>
        ${!isDomain ? `<span class="tcg-mana-orb">${card.mana_cost}</span>` : `<span class="badge-arcane badge-gold" style="font-size:0.65rem;">DOMAIN</span>`}
      </div>
      <div class="tcg-art-box">
        ${artUrl
          ? `<img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" alt="${card.name}" loading="lazy"
                  onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
             <div class="tcg-art-empty" style="display:none;">${iconHtml(isDomain ? 'crown' : (isUnit ? 'shield' : 'wand-sparkles'), 24)}<span>${card.card_code}</span></div>`
          : `<div class="tcg-art-empty">${iconHtml(isDomain ? 'crown' : (isUnit ? 'shield' : 'wand-sparkles'), 24)}<span>${card.card_code}</span></div>`}
      </div>
      <div>
        <div style="font-weight:700; color:#fff; font-size:0.86rem; line-height:1.25;">${card.name}</div>
        <div style="font-size:0.68rem; color:var(--text-secondary); margin-top:2px;">${card.card_type} &bull; ${card.color}</div>
      </div>
      ${(isDomain || isUnit) ? `
        <div class="font-num" style="display:flex; justify-content:space-between; background:rgba(7,10,16,0.75); padding:5px 8px; border-radius:8px; font-size:0.78rem;">
          <span style="color:#f59e0b;">ATK <b>${card.atk}</b></span>
          <span style="color:#10b981;">HP <b>${card.hp}</b></span>
        </div>
      ` : `
        <div style="font-size:0.72rem; color:#38bdf8; background:rgba(56,189,248,0.1); padding:4px 8px; border-radius:8px;">
          ${card.spell_timing || card.card_type}
        </div>
      `}
      <div style="font-size:0.72rem; color:var(--text-secondary); line-height:1.35;">
        ${card.domain_victory_text ? `<b style="color:#fcd34d;">เงื่อนไขชนะ:</b> ${card.domain_victory_text}` : card.description}
      </div>
      ${extraFooter}
    </div>
  `;
}

export function renderTcgGachaPane(containerEl, { rpg, onReload }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');

  containerEl.innerHTML = `
    <div class="dungeon-panel fade-in" style="text-align:center;">
      <div style="width:68px; height:68px; margin:0 auto 12px; border-radius:18px; background:linear-gradient(135deg, rgba(245,158,11,0.25), rgba(139,92,246,0.28)); border:2px solid var(--border-gold); display:flex; align-items:center; justify-content:center; color:var(--arcane-gold-light);">
        ${iconHtml('package-open', 34)}
      </div>
      <h3 style="color:#fff; font-size:1.25rem; margin-bottom:4px;">สุ่มซองการ์ด Core Set 1.0</h3>
      <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:14px;">
        1 ซอง บรรจุการ์ด 5 ใบ (ใบที่ 5 การันตีระดับ R ขึ้นไปเสมอ!) &bull; เงินสดของคุณ: <b class="font-num" style="color:var(--spore-cyan);">฿${fmt(rpg.cash)}</b>
      </p>

      <div style="display:flex; justify-content:center; gap:12px; flex-wrap:wrap; max-width:480px; margin:0 auto 18px;">
        <button class="btn-arcane" id="btn-tcg-pack-1" style="flex:1; min-width:170px;" ${Number(rpg.cash) < 1000 ? 'disabled' : ''}>
          ${iconHtml('sparkles', 16)} เปิด 1 ซอง (฿1,000)
        </button>
        <button class="btn-gold" id="btn-tcg-pack-5" style="flex:1; min-width:170px;" ${Number(rpg.cash) < 4500 ? 'disabled' : ''}>
          ${iconHtml('flame', 16)} เปิด 5 ซอง (฿4,500)
        </button>
      </div>

      <div style="max-width:420px; margin:0 auto; text-align:left; background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; font-size:0.78rem; color:var(--text-secondary);">
        <b style="color:var(--arcane-gold-light); display:block; margin-bottom:4px;">อัตราการดรอปการ์ด (บวกโบนัสจากค่าโชค: ${rpg.luck || 0})</b>
        <div>ใบที่ 1–4: C (58%), UC (30%), R (9.5%), SR (2.1%), UR (0.4%)</div>
        <div>ใบที่ 5 (การันตี): R (82%), SR (15%), UR (3%) + โบนัสจากค่าโชค</div>
      </div>
    </div>
  `;
  refreshIcons();

  const doOpen = async (packs) => {
    document.getElementById('global-loader').style.display = 'flex';
    try {
      const res = await openCardPacks(packs);
      document.getElementById('global-loader').style.display = 'none';
      openInteractivePackModal(res.cards, packs, onReload);
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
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
  let draftDomainId = activeDeck ? activeDeck.domain_card_id : (allCards.find((c) => c.card_type === 'Domain Character' && (ownedMap[c.id] || 0) > 0)?.id || '');
  let draftCounts = {};
  if (activeDeck && Array.isArray(activeDeck.cards_json)) {
    activeDeck.cards_json.forEach((it) => { draftCounts[it.card_id] = it.qty; });
  }

  let filterColor = 'all';
  let filterType = 'all';

  const ownedDomains = allCards.filter((c) => c.card_type === 'Domain Character' && (ownedMap[c.id] || 0) > 0);

  const renderUI = () => {
    const selDomain = cardMap[draftDomainId] || null;
    const totalCards = Object.values(draftCounts).reduce((a, b) => a + b, 0);

    let unitCnt = 0; let spellCnt = 0; let fieldCnt = 0;
    Object.keys(draftCounts).forEach((cid) => {
      const c = cardMap[cid];
      const q = draftCounts[cid] || 0;
      if (!c || q <= 0) return;
      if (c.card_type === 'Unit') unitCnt += q;
      else if (c.card_type === 'Spell') spellCnt += q;
      else if (c.card_type === 'Field') fieldCnt += q;
    });

    const filteredPool = allCards.filter((c) => {
      const qtyOwned = ownedMap[c.id] || 0;
      if (qtyOwned <= 0) return false;
      if (filterColor !== 'all' && c.color !== filterColor) return false;
      if (filterType !== 'all' && c.card_type !== filterType) return false;
      return true;
    });

    const deckListHtml = Object.keys(draftCounts)
      .filter((cid) => draftCounts[cid] > 0 && cardMap[cid])
      .map((cid) => {
        const c = cardMap[cid];
        const q = draftCounts[cid];
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(7,10,16,0.7); padding:6px 10px; border-radius:8px; border-left:3px solid ${c.color === 'Yellow' ? '#f59e0b' : (c.color === 'Red' ? '#ef4444' : '#38bdf8')}; font-size:0.8rem;">
            <span><b class="font-num" style="color:#38bdf8;">[${c.mana_cost}]</b> ${c.name}</span>
            <div style="display:flex; align-items:center; gap:6px;">
              <button class="btn-ghost" style="padding:2px 8px;" data-dec-deck="${cid}">-</button>
              <b class="font-num">${q}</b>
              <button class="btn-ghost" style="padding:2px 8px;" data-inc-deck="${cid}">+</button>
            </div>
          </div>
        `;
      }).join('');

    containerEl.innerHTML = `
      <div class="fade-in" style="display:grid; gap:16px;">
        <div class="dungeon-panel" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="color:var(--spore-cyan); font-size:1rem; display:flex; align-items:center; gap:8px;">
              ${iconHtml('layers', 18)} จัดเด็ค 40 ใบ & คลังการ์ดส่วนตัว
            </h3>
            <p style="font-size:0.78rem; color:var(--text-secondary);">เด็คต้องมี Main Deck <b>40 ใบพอดี</b> (ซ้ำไม่เกิน 3 ใบ/ชื่อ) และตรงกับสีของ Domain Character</p>
          </div>
          <button class="btn-gold" id="btn-sell-all-excess" style="padding:8px 14px; font-size:0.82rem;">
            ${iconHtml('coins', 15)} ขายการ์ดส่วนเกินทั้งหมด (เก็บไว้ชื่อละ 3 ใบ)
          </button>
        </div>

        <div class="dungeon-panel dungeon-panel-gold">
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap:10px; margin-bottom:12px;">
            <div>
              <label style="font-size:0.75rem; color:var(--text-secondary);">เลือกเด็คที่บันทึกไว้ / สร้างใหม่</label>
              <select id="db-deck-select" class="dungeon-input" style="padding:9px;">
                ${decks.map((d) => `<option value="${d.id}" ${activeDeck?.id === d.id ? 'selected' : ''}>${d.deck_name} ${tcgProfile.active_deck_id === d.id ? '(ใช้งานอยู่)' : ''}</option>`).join('')}
                <option value="__new__" ${!activeDeck ? 'selected' : ''}>+ สร้างเด็คใหม่</option>
              </select>
            </div>
            <div>
              <label style="font-size:0.75rem; color:var(--text-secondary);">ชื่อเด็ค</label>
              <input type="text" id="db-deck-name" class="dungeon-input" style="padding:9px;" value="${draftName}" />
            </div>
            <div>
              <label style="font-size:0.75rem; color:var(--text-secondary);">Domain Character (กำหนดสีเด็ค)</label>
              <select id="db-domain-select" class="dungeon-input" style="padding:9px;">
                ${ownedDomains.length === 0 ? '<option value="">ยังไม่มี Domain Character</option>' :
                  ownedDomains.map((d) => `<option value="${d.id}" ${draftDomainId === d.id ? 'selected' : ''}>${d.name} (${d.color})</option>`).join('')}
              </select>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px; background:rgba(7,10,16,0.65); padding:10px 14px; border-radius:10px;">
            <div class="font-num" style="font-size:0.84rem;">
              จำนวนการ์ด: <b style="color:${totalCards === 40 ? '#10b981' : '#f59e0b'}; font-size:1.05rem;">${totalCards}/40</b> &bull;
              <span style="color:var(--text-secondary);">Unit: ${unitCnt} | Spell: ${spellCnt} | Field: ${fieldCnt}</span>
            </div>
            <button class="btn-arcane" id="btn-save-deck" style="padding:8px 16px; font-size:0.84rem;" ${totalCards !== 40 || !draftDomainId ? 'disabled' : ''}>
              ${iconHtml('save', 15)} บันทึกเด็คและตั้งเป็นเด็คหลัก
            </button>
          </div>

          <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap:6px; max-height:185px; overflow-y:auto;">
            ${deckListHtml || '<div style="grid-column:1/-1; text-align:center; color:var(--text-muted); padding:10px;">กดปุ่ม + ใส่เด็ค จากคลังการ์ดด้านล่างได้เลย</div>'}
          </div>
        </div>

        <div class="dungeon-panel">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px;">
            <h4 style="color:#fff;">การ์ดในคลังของคุณ (${filteredPool.length} แบบ)</h4>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <select id="vault-filter-color" class="dungeon-input" style="width:auto; padding:7px 12px;">
                <option value="all" ${filterColor === 'all' ? 'selected' : ''}>ทุกสี</option>
                <option value="Yellow" ${filterColor === 'Yellow' ? 'selected' : ''}>สีเหลือง (Number/Algebra)</option>
                <option value="Red" ${filterColor === 'Red' ? 'selected' : ''}>สีแดง (Geometry)</option>
                <option value="Blue" ${filterColor === 'Blue' ? 'selected' : ''}>สีน้ำเงิน (Stat/Prob)</option>
              </select>
              <select id="vault-filter-type" class="dungeon-input" style="width:auto; padding:7px 12px;">
                <option value="all" ${filterType === 'all' ? 'selected' : ''}>ทุกประเภท</option>
                <option value="Domain Character" ${filterType === 'Domain Character' ? 'selected' : ''}>Domain Character</option>
                <option value="Unit" ${filterType === 'Unit' ? 'selected' : ''}>Unit</option>
                <option value="Spell" ${filterType === 'Spell' ? 'selected' : ''}>Spell</option>
                <option value="Field" ${filterType === 'Field' ? 'selected' : ''}>Field</option>
              </select>
            </div>
          </div>

          <div class="tcg-cards-grid">
            ${filteredPool.map((c) => {
              const owned = ownedMap[c.id] || 0;
              const inDeck = draftCounts[c.id] || 0;
              const nameKey = String(c.name || '').trim().toLowerCase();
              const sameNameInDeck = Object.keys(draftCounts).reduce((sum, cid) => {
                const cc = cardMap[cid];
                return cc && String(cc.name || '').trim().toLowerCase() === nameKey ? sum + (draftCounts[cid] || 0) : sum;
              }, 0);
              const colorMatch = !selDomain || selDomain.color === 'Multicolor' || c.color === selDomain.color;
              const canAdd = c.card_type !== 'Domain Character' && colorMatch && sameNameInDeck < 3 && inDeck < owned && totalCards < 40;
              const footer = `
                <div style="border-top:1px solid var(--border-subtle); padding-top:6px; display:flex; justify-content:space-between; align-items:center; gap:4px; margin-top:auto;">
                  <span class="font-num" style="font-size:0.74rem; color:var(--spore-cyan);">มี <b>${owned}</b> ใบ</span>
                  <div style="display:flex; gap:4px;">
                    ${c.card_type !== 'Domain Character' ? `<button class="btn-arcane" style="padding:4px 9px; font-size:0.72rem;" ${!canAdd ? 'disabled' : ''} data-add-card="${c.id}">+ ใส่เด็ค</button>` : ''}
                    <button class="btn-ghost" style="padding:4px 8px; font-size:0.72rem;" data-sell-one="${c.id}" title="ขาย 1 ใบ (฿${c.sell_price})">฿${c.sell_price}</button>
                  </div>
                </div>
              `;
              return renderCardMiniHtml(c, footer);
            }).join('') || '<p style="color:var(--text-muted); grid-column:1/-1; text-align:center;">ไม่พบการ์ดตามเงื่อนไข</p>'}
          </div>
        </div>
      </div>
    `;
    refreshIcons();

    document.getElementById('vault-filter-color').onchange = (e) => { filterColor = e.target.value; renderUI(); };
    document.getElementById('vault-filter-type').onchange = (e) => { filterType = e.target.value; renderUI(); };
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

    document.getElementById('db-domain-select').onchange = (e) => {
      draftDomainId = e.target.value;
      const newDom = cardMap[draftDomainId];
      if (newDom && newDom.color !== 'Multicolor') {
        Object.keys(draftCounts).forEach((cid) => {
          if (cardMap[cid]?.color !== newDom.color) delete draftCounts[cid];
        });
      }
      renderUI();
    };

    containerEl.querySelectorAll('[data-add-card]').forEach((b) => {
      b.onclick = () => { draftCounts[b.dataset.addCard] = (draftCounts[b.dataset.addCard] || 0) + 1; renderUI(); };
    });
    containerEl.querySelectorAll('[data-inc-deck]').forEach((b) => {
      b.onclick = () => {
        const cid = b.dataset.incDeck;
        const targetCard = cardMap[cid];
        const nameKey = String(targetCard?.name || '').trim().toLowerCase();
        const sameNameInDeck = Object.keys(draftCounts).reduce((sum, id) => {
          const cc = cardMap[id];
          return cc && String(cc.name || '').trim().toLowerCase() === nameKey ? sum + (draftCounts[id] || 0) : sum;
        }, 0);
        if (sameNameInDeck < 3 && (draftCounts[cid] || 0) < (ownedMap[cid] || 0) && totalCards < 40) {
          draftCounts[cid] = (draftCounts[cid] || 0) + 1; renderUI();
        }
      };
    });
    containerEl.querySelectorAll('[data-dec-deck]').forEach((b) => {
      b.onclick = () => {
        const cid = b.dataset.decDeck;
        if ((draftCounts[cid] || 0) > 1) draftCounts[cid]--;
        else delete draftCounts[cid];
        renderUI();
      };
    });

    document.getElementById('btn-save-deck').onclick = async () => {
      const cardsJson = Object.keys(draftCounts).filter((cid) => draftCounts[cid] > 0).map((cid) => ({ card_id: cid, qty: draftCounts[cid] }));
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const res = await saveTcgDeck({ deckId: activeDeck?.id || null, deckName: draftName, domainCardId: draftDomainId, cardsJson });
        document.getElementById('global-loader').style.display = 'none';
        await Swal.fire('สำเร็จ', res.message, 'success');
        onReload();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('บันทึกไม่สำเร็จ', err.message, 'error');
      }
    };

    document.getElementById('btn-sell-all-excess').onclick = async () => {
      const c = await Swal.fire({
        title: 'ขายการ์ดส่วนเกินทั้งหมด?',
        text: 'ระบบจะเก็บการ์ดไว้ให้ชื่อละ 3 ใบ (และ Domain 1 ใบ) แล้วขายใบที่เกินทั้งหมดเป็นเงินสดทันที',
        showCancelButton: true,
        confirmButtonText: 'ขายเลย!',
        confirmButtonColor: '#f59e0b'
      });
      if (!c.isConfirmed) return;
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const res = await sellExcessCards();
        document.getElementById('global-loader').style.display = 'none';
        await Swal.fire('ขายสำเร็จ', res.message, 'success');
        onReload();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('แจ้งเตือน', err.message, 'info');
      }
    };

    containerEl.querySelectorAll('[data-sell-one]').forEach((b) => {
      b.onclick = async () => {
        const cid = b.dataset.sellOne;
        const c = cardMap[cid];
        const conf = await Swal.fire({ title: `ขาย ${c.name} 1 ใบ?`, text: `ได้รับเงินสด ฿${c.sell_price}`, showCancelButton: true, confirmButtonText: 'ขาย 1 ใบ' });
        if (!conf.isConfirmed) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await sellSingleCard(cid, 1);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('ขายสำเร็จ', res.message, 'success');
          onReload();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ผิดพลาด', err.message, 'error');
        }
      };
    });
  };

  renderUI();
}