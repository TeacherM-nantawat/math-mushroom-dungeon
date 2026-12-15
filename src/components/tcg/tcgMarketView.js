import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  getMarketListings, listCardOnMarket, cancelMarketListing,
  buyMarketListing, sellExcessCards, sellSingleCard
} from '../../services/tcgService.js';
import { normalizeCardArtUrl, getCardArtFallbackUrl } from './tcgPackOpener.js';
import { renderCardMiniHtml } from './tcgDeckAndShop.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';

let activeMarketTab = 'buy'; // 'buy' | 'sell' | 'my'

export async function renderTcgMarketPane(containerEl, { profile, bundle, rpg, onReload }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const { allCards, cardMap, ownedMap, tcgProfile } = bundle;
  const myMtc = Number(tcgProfile?.game_coins || 0);

  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังเปิดตลาดซื้อขายการ์ด...</p></div>`;

  try {
    const listings = await getMarketListings();
    let searchQ = '';
    let filterColor = 'all';
    let sortBy = 'newest';

    const renderMarketUI = () => {
      const activeListings = listings.filter((l) => l.status === 'active' && cardMap[l.card_id]);
      const marketBuyList = activeListings
        .filter((l) => l.seller_id !== profile.id)
        .filter((l) => {
          const c = cardMap[l.card_id];
          if (filterColor !== 'all' && c.color !== filterColor) return false;
          if (searchQ.trim()) {
            const q = searchQ.trim().toLowerCase();
            if (!c.name.toLowerCase().includes(q) && !(l.seller_name || '').toLowerCase().includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => {
          if (sortBy === 'price_asc') return Number(a.price_per_card) - Number(b.price_per_card);
          if (sortBy === 'price_desc') return Number(b.price_per_card) - Number(a.price_per_card);
          return new Date(b.created_at) - new Date(a.created_at);
        });

      const myActiveList = activeListings.filter((l) => l.seller_id === profile.id);
      const myHistoryList = listings.filter((l) => l.status !== 'active' && (l.seller_id === profile.id || l.buyer_id === profile.id) && cardMap[l.card_id]).slice(0, 20);

      const myOwnedCards = allCards.filter((c) => (ownedMap[c.id] || 0) > 0 && (
        !searchQ.trim() || c.name.toLowerCase().includes(searchQ.trim().toLowerCase())
      ) && (filterColor === 'all' || c.color === filterColor));

      containerEl.innerHTML = `
        <div class="market-shell fade-in">
          <!-- แถบหัวตลาด -->
          <div class="dungeon-panel market-topbar">
            <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
              <button type="button" class="${activeMarketTab === 'buy' ? 'btn-arcane' : 'btn-ghost'}" style="padding:7px 14px; font-size:0.8rem;" data-mkt-tab="buy">
                ${iconHtml('shopping-bag', 15)} ซื้อการ์ดจากผู้เล่น (${activeListings.filter((l) => l.seller_id !== profile.id).length})
              </button>
              <button type="button" class="${activeMarketTab === 'sell' ? 'btn-gold' : 'btn-ghost'}" style="padding:7px 14px; font-size:0.8rem;" data-mkt-tab="sell">
                ${iconHtml('tag', 15)} ตั้งขายการ์ด / ขายคืนร้าน
              </button>
              <button type="button" class="${activeMarketTab === 'my' ? 'btn-violet' : 'btn-ghost'}" style="padding:7px 14px; font-size:0.8rem;" data-mkt-tab="my">
                ${iconHtml('clipboard-list', 15)} รายการของฉัน (${myActiveList.length})
              </button>
            </div>
            <div class="font-num" style="display:flex; align-items:center; gap:10px;">
              <span style="font-size:0.8rem; color:var(--text-secondary);">แมตคอยในเกม: <b style="color:var(--spore-cyan); font-size:0.98rem;">${fmt(myMtc)} MTC</b></span>
            </div>
          </div>

          <!-- ตัวกรอง -->
          ${activeMarketTab !== 'my' ? `
            <div class="dungeon-panel" style="padding:10px 14px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
              <input type="text" id="mkt-search-inp" class="dungeon-input" style="padding:7px 12px; font-size:0.8rem; flex:1; min-width:160px;" placeholder="ค้นหาชื่อการ์ด หรือชื่อผู้ขาย..." value="${escapeAttr(searchQ)}" />
              <div class="deck-pill-group">
                ${[
                  { k: 'all', lbl: 'ทุกสี' },
                  { k: 'Yellow', lbl: 'เหลือง' },
                  { k: 'Red', lbl: 'แดง' },
                  { k: 'Blue', lbl: 'น้ำเงิน' },
                  { k: 'Multicolor', lbl: 'หลายสี' }
                ].map((x) => `<button type="button" class="deck-filter-pill ${filterColor === x.k ? 'active' : ''}" data-mkt-color="${x.k}">${x.lbl}</button>`).join('')}
              </div>
              ${activeMarketTab === 'buy' ? `
                <select id="mkt-sort-sel" class="dungeon-input" style="width:auto; padding:7px 12px; font-size:0.78rem;">
                  <option value="newest" ${sortBy === 'newest' ? 'selected' : ''}>ลงขายล่าสุด</option>
                  <option value="price_asc" ${sortBy === 'price_asc' ? 'selected' : ''}>ราคาถูกสุดก่อน</option>
                  <option value="price_desc" ${sortBy === 'price_desc' ? 'selected' : ''}>ราคาแพงสุดก่อน</option>
                </select>
              ` : `
                <button type="button" class="btn-gold" id="btn-mkt-sell-excess" style="padding:7px 12px; font-size:0.76rem;">
                  ${iconHtml('coins', 14)} ขายส่วนเกินทั้งหมด (>3 ใบ) คืนร้านกลาง
                </button>
              `}
            </div>
          ` : ''}

          <!-- เนื้อหาแต่ละแท็บ -->
          <div class="dungeon-panel market-body-pane">
            ${activeMarketTab === 'buy' ? `
              <div class="market-cards-grid">
                ${marketBuyList.map((l) => {
                  const c = cardMap[l.card_id];
                  const unitPrice = Number(l.price_per_card);
                  const canAffordOne = myMtc >= unitPrice;
                  const artUrl = normalizeCardArtUrl(c.art_url);
                  const artFb = getCardArtFallbackUrl(c.art_url);
                  return `
                    <div class="vault-card-tile tcg-color-${c.color}">
                      <div style="display:flex; justify-content:space-between; align-items:center;">
                        <span class="tcg-rarity-badge tcg-rarity-${c.rarity}" style="font-size:0.62rem;">${c.rarity}</span>
                        <span class="badge-arcane badge-gold font-num" style="font-size:0.66rem;">เหลือ ${l.quantity} ใบ</span>
                      </div>
                      <div class="vault-tile-art is-full-contain" data-mkt-inspect="${c.id}" style="cursor:pointer;">
                        ${artUrl
                          ? `<img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" alt="${c.name}" loading="lazy"
                                  onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />`
                          : iconHtml('shield', 24)}
                      </div>
                      <b style="color:#fff; font-size:0.8rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(c.name)}</b>
                      <div style="font-size:0.68rem; color:var(--text-secondary);">ผู้ขาย: <b style="color:#cbd5e1;">${escapeHtml(l.seller_name)}</b></div>
                      <div class="font-num" style="display:flex; justify-content:space-between; align-items:center; background:rgba(7,10,16,0.75); padding:5px 8px; border-radius:8px; margin-top:auto;">
                        <span style="font-size:0.7rem; color:#94a3b8;">ราคาขาย</span>
                        <b style="color:#fcd34d; font-size:0.84rem;">${fmt(unitPrice)} MTC / ใบ</b>
                      </div>
                      <button type="button" class="${canAffordOne ? 'btn-arcane' : 'btn-ghost'}" style="width:100%; padding:6px; font-size:0.76rem;" ${!canAffordOne ? 'disabled' : ''} data-mkt-buy="${l.id}">
                        ${canAffordOne ? (l.quantity > 1 ? 'เลือกจำนวนซื้อ' : 'ซื้อเลย!') : 'เงินไม่พอ'}
                      </button>
                    </div>
                  `;
                }).join('') || '<p style="grid-column:1/-1; text-align:center; color:var(--text-muted); padding:28px;">ยังไม่มีการ์ดจากผู้เล่นอื่นวางขายในขณะนี้</p>'}
              </div>
            ` : (activeMarketTab === 'sell' ? `
              <div class="market-cards-grid">
                ${myOwnedCards.map((c) => {
                  const owned = ownedMap[c.id] || 0;
                  const artUrl = normalizeCardArtUrl(c.art_url);
                  const artFb = getCardArtFallbackUrl(c.art_url);
                  return `
                    <div class="vault-card-tile tcg-color-${c.color}">
                      <div style="display:flex; justify-content:space-between; align-items:center;">
                        <span class="tcg-rarity-badge tcg-rarity-${c.rarity}" style="font-size:0.62rem;">${c.rarity}</span>
                        <span class="badge-arcane badge-cyan font-num" style="font-size:0.64rem;">มี ${owned} ใบ</span>
                      </div>
                      <div class="vault-tile-art is-full-contain" data-mkt-inspect="${c.id}" style="cursor:pointer;">
                        ${artUrl
                          ? `<img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" alt="${c.name}" loading="lazy"
                                  onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />`
                          : iconHtml('shield', 24)}
                      </div>
                      <b style="color:#fff; font-size:0.8rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.name}</b>
                      <div style="font-size:0.68rem; color:var(--text-secondary);">${c.card_type} &bull; ${c.color}</div>
                      <div style="display:grid; gap:5px; margin-top:auto; padding-top:4px;">
                        <button type="button" class="btn-gold" style="padding:6px; font-size:0.74rem;" data-mkt-list="${c.id}">
                          ${iconHtml('tag', 13)} ตั้งขายให้ผู้เล่น
                        </button>
                        <button type="button" class="btn-ghost" style="padding:5px; font-size:0.7rem;" data-mkt-npc="${c.id}">
                          ขายคืนร้าน (${fmt(c.sell_price)} MTC)
                        </button>
                      </div>
                    </div>
                  `;
                }).join('') || '<p style="grid-column:1/-1; text-align:center; color:var(--text-muted); padding:28px;">ไม่พบการ์ดในคลัง</p>'}
              </div>
            ` : `
              <div>
                <h4 style="color:var(--arcane-gold-light); margin-bottom:10px;">การ์ดที่คุณกำลังวางขาย (${myActiveList.length})</h4>
                <div class="market-cards-grid" style="margin-bottom:18px;">
                  ${myActiveList.map((l) => {
                    const c = cardMap[l.card_id];
                    const artUrl = normalizeCardArtUrl(c.art_url);
                    const artFb = getCardArtFallbackUrl(c.art_url);
                    return `
                      <div class="vault-card-tile tcg-color-${c.color}">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                          <span class="badge-arcane badge-gold font-num">x${l.quantity} ใบ</span>
                          <span class="font-num" style="color:#fcd34d; font-size:0.78rem;"><b>${fmt(l.price_per_card)} MTC</b>/ใบ</span>
                        </div>
                        <div class="vault-tile-art is-full-contain">
                          ${artUrl ? `<img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" />` : iconHtml('shield', 24)}
                        </div>
                        <b style="color:#fff; font-size:0.8rem;">${c.name}</b>
                        <button type="button" class="btn-danger-outline" style="width:100%; margin-top:auto; padding:6px; font-size:0.74rem;" data-mkt-cancel="${l.id}">
                          ยกเลิก & รับการ์ดคืน
                        </button>
                      </div>
                    `;
                  }).join('') || '<p style="grid-column:1/-1; color:var(--text-muted); font-size:0.82rem;">คุณยังไม่มีรายการวางขายอยู่</p>'}
                </div>

                <h4 style="color:var(--spore-cyan); margin-bottom:8px;">ประวัติการซื้อ-ขายล่าสุด</h4>
                <div style="display:grid; gap:6px;">
                  ${myHistoryList.map((h) => {
                    const c = cardMap[h.card_id];
                    const isBuyer = h.buyer_id === profile.id;
                    const badge = h.status === 'cancelled' ? '<span class="badge-arcane badge-danger">ยกเลิกแล้ว</span>'
                      : (isBuyer ? '<span class="badge-arcane badge-cyan">ซื้อเข้า</span>' : '<span class="badge-arcane badge-gold">ขายออก</span>');
                    return `
                      <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(7,10,16,0.65); padding:8px 12px; border-radius:10px; font-size:0.78rem;">
                        <span>${badge} <b>${c?.name || 'การ์ด'}</b> x${h.quantity}</span>
                        <span class="font-num" style="color:${isBuyer ? '#ef4444' : '#10b981'};">
                          ${h.status === 'cancelled' ? 'คืนคลัง' : `${isBuyer ? '-' : '+'}${fmt(Number(h.quantity) * Number(h.price_per_card))} MTC`}
                        </span>
                      </div>
                    `;
                  }).join('') || '<p style="color:var(--text-muted); font-size:0.8rem;">ยังไม่มีประวัติซื้อ-ขาย</p>'}
                </div>
              </div>
            `)}
          </div>
        </div>
      `;
      refreshIcons();

      containerEl.querySelectorAll('[data-mkt-tab]').forEach((b) => {
        b.onclick = () => { activeMarketTab = b.dataset.mktTab; renderMarketUI(); };
      });
      containerEl.querySelectorAll('[data-mkt-color]').forEach((b) => {
        b.onclick = () => { filterColor = b.dataset.mktColor; renderMarketUI(); };
      });
      const sInp = document.getElementById('mkt-search-inp');
      if (sInp) {
        sInp.oninput = (e) => {
          searchQ = e.target.value;
          const pos = e.target.selectionStart;
          renderMarketUI();
          const ref = document.getElementById('mkt-search-inp');
          if (ref) { ref.focus(); try { ref.setSelectionRange(pos, pos); } catch (err) {} }
        };
      }
      const sortSel = document.getElementById('mkt-sort-sel');
      if (sortSel) sortSel.onchange = (e) => { sortBy = e.target.value; renderMarketUI(); };

      containerEl.querySelectorAll('[data-mkt-inspect]').forEach((el) => {
        el.onclick = () => {
          const c = cardMap[el.dataset.mktInspect];
          if (!c) return;
          Swal.fire({ html: `<div style="max-width:270px; margin:0 auto;">${renderCardMiniHtml(c)}</div>`, confirmButtonText: 'ปิด', confirmButtonColor: '#2dd4bf', didOpen: () => refreshIcons() });
        };
      });

      // ซื้อจากผู้เล่น (เลือกจำนวนใบที่จะซื้อได้หากวางขายหลายใบ)
      containerEl.querySelectorAll('[data-mkt-buy]').forEach((b) => {
        b.onclick = async () => {
          const l = listings.find((x) => x.id === b.dataset.mktBuy);
          const c = cardMap[l?.card_id];
          if (!l || !c) return;
          const unitPrice = Number(l.price_per_card);
          const maxCanBuy = Number(l.quantity);

          const conf = await Swal.fire({
            title: `ซื้อการ์ด: ${c.name}`,
            html: `
              <div style="text-align:left; font-size:0.84rem; display:grid; gap:10px;">
                <div>ผู้ขาย: <b>${l.seller_name}</b> &bull; ราคา: <b class="font-num" style="color:#fcd34d;">${fmt(unitPrice)} MTC / ใบ</b> (วางขาย ${maxCanBuy} ใบ)</div>
                ${maxCanBuy > 1 ? `
                  <div>
                    <label>เลือกจำนวนใบที่ต้องการซื้อ (1 - ${maxCanBuy} ใบ)</label>
                    <input type="number" id="mb-qty" class="dungeon-input font-num" value="1" min="1" max="${maxCanBuy}" style="margin-top:4px;" />
                  </div>
                ` : `<input type="hidden" id="mb-qty" value="1" />`}
                <div id="mb-preview" class="font-num" style="background:rgba(7,10,16,0.75); border:1px solid var(--border-arcane); border-radius:10px; padding:10px; text-align:center;">
                  ยอดชำระรวม: <b style="color:#2dd4bf;">${fmt(unitPrice)} MTC</b>
                </div>
              </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'ยืนยันการซื้อ',
            confirmButtonColor: '#2dd4bf',
            didOpen: () => {
              const qtyEl = document.getElementById('mb-qty');
              const prevEl = document.getElementById('mb-preview');
              const okBtn = Swal.getConfirmButton();
              const updatePrev = () => {
                const q = Math.floor(Number(qtyEl.value) || 0);
                const total = q * unitPrice;
                const validQ = q >= 1 && q <= maxCanBuy;
                const enough = myMtc >= total;
                if (!validQ) {
                  prevEl.innerHTML = `<span style="color:#ef4444;">กรุณาระบุจำนวน 1 - ${maxCanBuy} ใบ</span>`;
                } else if (!enough) {
                  prevEl.innerHTML = `ซื้อ ${q} ใบ = <b style="color:#ef4444;">${fmt(total)} MTC</b> (MTC ไม่พอ)`;
                } else {
                  prevEl.innerHTML = `ซื้อ <b>${q} ใบ</b> &bull; ยอดชำระรวม: <b style="color:#2dd4bf;">${fmt(total)} MTC</b>`;
                }
                okBtn.disabled = !(validQ && enough);
              };
              qtyEl.addEventListener('input', updatePrev);
              qtyEl.addEventListener('change', updatePrev);
              updatePrev();
            },
            preConfirm: () => {
              const q = Math.floor(Number(document.getElementById('mb-qty').value) || 0);
              if (q < 1 || q > maxCanBuy) { Swal.showValidationMessage(`ระบุจำนวน 1 - ${maxCanBuy} ใบ`); return false; }
              return q;
            }
          });
          if (!conf.isConfirmed) return;
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const res = await buyMarketListing(l.id, conf.value);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('สำเร็จ', res.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ซื้อไม่สำเร็จ', err.message, 'error');
          }
        };
      });

      // ตั้งขายให้ผู้เล่น (ระบุจำนวนใบ + ราคาต่อใบ + แสดงยอดรวมที่จะได้รับ)
      containerEl.querySelectorAll('[data-mkt-list]').forEach((b) => {
        b.onclick = async () => {
          const c = cardMap[b.dataset.mktList];
          const owned = ownedMap[c?.id] || 0;
          if (!c || owned <= 0) return;
          const defaultPrice = Math.max(100, Number(c.sell_price || 100) * 2);
          const r = await Swal.fire({
            title: `ตั้งขาย: ${c.name}`,
            html: `
              <div style="text-align:left; font-size:0.82rem; display:grid; gap:10px;">
                <div>คุณมีในคลัง: <b style="color:#2dd4bf;">${owned} ใบ</b> (การ์ดที่ตั้งขายจะถูกแยกออกจากคลังจนกว่าจะขายออกหรือกดยกเลิก)</div>
                <div>
                  <label>จำนวนที่ต้องการวางขาย (ใบ)</label>
                  <input type="number" id="ml-qty" class="dungeon-input font-num" value="1" min="1" max="${owned}" />
                </div>
                <div>
                  <label>ตั้งราคาขายใบละ (MTC / ใบ — ขั้นต่ำ 10 MTC)</label>
                  <input type="number" id="ml-price" class="dungeon-input font-num" value="${defaultPrice}" min="10" />
                </div>
                <div id="ml-preview" class="font-num" style="background:rgba(7,10,16,0.75); border:1px solid var(--border-gold); border-radius:10px; padding:10px; text-align:center; color:#fde047;">
                  วางขาย 1 ใบ • ใบละ ${fmt(defaultPrice)} MTC • รวม ${fmt(defaultPrice)} MTC
                </div>
              </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'ลงขายในตลาดเลย!',
            confirmButtonColor: '#f59e0b',
            didOpen: () => {
              const qEl = document.getElementById('ml-qty');
              const pEl = document.getElementById('ml-price');
              const pvEl = document.getElementById('ml-preview');
              const updateSellPrev = () => {
                const q = Math.max(0, Math.floor(Number(qEl.value) || 0));
                const p = Math.max(0, Math.floor(Number(pEl.value) || 0));
                pvEl.innerHTML = `วางขาย <b>${q} ใบ</b> &bull; ใบละ <b style="color:#2dd4bf;">${fmt(p)} MTC</b><br>หากขายหมดจะได้รับรวม <b style="color:#10b981;">${fmt(q * p)} MTC</b>`;
              };
              qEl.addEventListener('input', updateSellPrev);
              pEl.addEventListener('input', updateSellPrev);
              updateSellPrev();
            },
            preConfirm: () => {
              const q = Math.floor(Number(document.getElementById('ml-qty').value) || 0);
              const p = Math.floor(Number(document.getElementById('ml-price').value) || 0);
              if (q < 1 || q > owned) { Swal.showValidationMessage(`ระบุจำนวนระหว่าง 1 - ${owned} ใบ`); return false; }
              if (p < 10) { Swal.showValidationMessage('ราคาต่อใบต้องอย่างน้อย 10 MTC'); return false; }
              return { q, p };
            }
          });
          if (!r.isConfirmed) return;
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const res = await listCardOnMarket(c.id, r.value.q, r.value.p);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('ลงขายสำเร็จ', res.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ผิดพลาด', err.message, 'error');
          }
        };
      });

      // ขายคืนร้านกลาง
      containerEl.querySelectorAll('[data-mkt-npc]').forEach((b) => {
        b.onclick = async () => {
          const c = cardMap[b.dataset.mktNpc];
          if (!c) return;
          const conf = await Swal.fire({ title: `ขาย ${c.name} 1 ใบคืนร้านกลาง?`, text: `รับทันที ${fmt(c.sell_price)} MTC (+โบนัสคลาสถ้ามี)`, showCancelButton: true, confirmButtonText: 'ขายเลย' });
          if (!conf.isConfirmed) return;
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const res = await sellSingleCard(c.id, 1);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('ขายสำเร็จ', res.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ผิดพลาด', err.message, 'error');
          }
        };
      });

      // ขายส่วนเกินทั้งหมดคืนร้านกลาง
      document.getElementById('btn-mkt-sell-excess')?.addEventListener('click', async () => {
        const c = await Swal.fire({
          title: 'ขายการ์ดส่วนเกินทั้งหมดคืนร้าน?',
          text: 'ระบบจะเก็บการ์ดไว้ให้ชื่อละ 3 ใบ (และ Domain 1 ใบ) แล้วขายใบที่เกินทั้งหมดเป็นแมตคอย (MTC) ทันที',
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
      });

      // ยกเลิกการขาย
      containerEl.querySelectorAll('[data-mkt-cancel]').forEach((b) => {
        b.onclick = async () => {
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const res = await cancelMarketListing(b.dataset.mktCancel);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('ยกเลิกแล้ว', res.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ผิดพลาด', err.message, 'error');
          }
        };
      });
    };

    renderMarketUI();
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}