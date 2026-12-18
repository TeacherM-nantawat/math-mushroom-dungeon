import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  normalizeDriveImageUrl as normalizeFatePicUrl,
  getDriveFallbackUrl as getFateFallbackUrl
} from '../../lib/driveUtils.js';
import { getFateCardsList, drawWeeklyFateCard, getLottoBundle, buyLottoCart } from '../../services/financeService.js';
import { onSessionReset } from '../../services/authService.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';

let lottoCart = [];
onSessionReset(() => { lottoCart = []; });

// กำหนดยอดเงินรางวัลเต็มต่อ 1 ใบ ตามอัตราของประเทศไทย (ใบละ 80 บาท)
const LOTTO_PRIZES = [
  { dbCol: 'prize_p1', label: 'รางวัลที่ 1 (ตรง 6 หลัก)', amount: 6000000, accent: '#fcd34d', highlight: true },
  { dbCol: 'prize_p1_near', label: 'ใกล้เคียงรางวัลที่ 1 (2 รางวัล)', amount: 100000, accent: '#fb923c', highlight: false },
  { dbCol: 'prize_p3f', label: 'เลขหน้า 3 ตัว (2 รางวัล)', amount: 4000, accent: '#2dd4bf', highlight: false },
  { dbCol: 'prize_p3b', label: 'เลขท้าย 3 ตัว (2 รางวัล)', amount: 4000, accent: '#38bdf8', highlight: false },
  { dbCol: 'prize_p2', label: 'เลขท้าย 2 ตัว (1 รางวัล)', amount: 2000, accent: '#c4b5fd', highlight: false }
];

function formatShortPrize(val) {
  const n = Math.round(Number(val || 0));
  if (n >= 1e9) return `${(n / 1e9).toFixed(2).replace(/\.?0+$/, '')}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString('en-US');
}

export async function renderStudentLuckTab(containerEl, { profile, rpg, onReload }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const fateUsed = rpg.fate_status === 'สุ่มแล้ว';

  containerEl.innerHTML = `
    <div class="fade-in">
      <div class="portal-tabs" id="luck-subtabs-bar" style="max-width:420px; margin:0 auto 16px;">
        <button class="portal-tab active" id="subtab-fate">${iconHtml('sparkles', 15)} ไพ่โชคชะตา</button>
        <button class="portal-tab" id="subtab-lotto">${iconHtml('ticket', 15)} กองสลากห้องเรียน</button>
      </div>

      <!-- ไพ่โชคชะตา (Arcane Destiny Altar) -->
      <div id="luck-fate-pane" class="dungeon-panel tavern-ornate fate-altar-panel" style="text-align:center;">
        <div class="fate-status-strip font-num">
          <span class="badge-arcane badge-cyan">${iconHtml('clover', 13)} ค่าโชคของคุณ: <b>${Number(rpg.luck || 0)}</b></span>
          <span class="badge-arcane ${fateUsed ? 'badge-danger' : 'badge-gold'}">${fateUsed ? 'ใช้สิทธิ์สัปดาห์นี้แล้ว' : 'พร้อมเปิด 1 ใบฟรี!'}</span>
        </div>

        <h3 style="color:#fef08a; font-size:1.22rem; margin-bottom:4px;">ไพ่โชคชะตารายสัปดาห์</h3>
        <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:16px;">
          เลือกเปิดไพ่ทำนายดวง 1 ใบต่อสัปดาห์ (รีเซ็ตสิทธิ์ใหม่ทุกวันศุกร์ 17:00 น.)
        </p>

        ${fateUsed ? `
          <div class="fate-sealed-box">
            <div class="fate-sealed-crest">${iconHtml('lock', 28)}</div>
            <b style="color:#fecaca; font-size:0.96rem;">ผนึกคำทำนายประจำสัปดาห์นี้แล้ว</b>
            <p style="font-size:0.78rem; color:#cbd5e1; margin:4px 0 12px;">
              คุณได้เปิดการ์ดโชคชะตาไปแล้ว รอบใหม่จะเปิดให้สุ่มอีกครั้งวันศุกร์หลัง 17:00 น.
            </p>
            <button type="button" class="btn-tavern-gold" id="btn-fate-go-lotto" style="padding:9px 20px; font-size:0.84rem;">
              ${iconHtml('ticket', 16)} ไปลุ้นกองสลากห้องเรียนต่อ &raquo;
            </button>
          </div>
        ` : `
          <div id="fate-altar-intro">
            <div class="fate-fan-stage">
              <div class="fate-fan-aura" aria-hidden="true"></div>
              <img src="/ui/fate-altar.png" alt="Destiny Cards" class="fate-altar-custom-img"
                   onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
              <div class="fate-fan-cards" style="display:none;" aria-hidden="true">
                <div class="fate-fan-card is-left">
                  <img src="/card-back.png" alt="" onerror="this.style.display='none';" />
                  <span>${iconHtml('moon', 22)}</span>
                </div>
                <div class="fate-fan-card is-center">
                  <img src="/card-back.png" alt="" onerror="this.style.display='none';" />
                  <span>${iconHtml('sparkles', 28)}</span>
                </div>
                <div class="fate-fan-card is-right">
                  <img src="/card-back.png" alt="" onerror="this.style.display='none';" />
                  <span>${iconHtml('sun', 22)}</span>
                </div>
              </div>
            </div>

            <button class="btn-tavern-gold" id="btn-load-fate-cards" style="padding:12px 28px; font-size:0.98rem;">
              ${iconHtml('wand-sparkles', 18)} สับไพ่และเลือกเปิด 1 ใบ!
            </button>
          </div>
          <div id="fate-cards-board" class="fate-cards-board" style="display:none;"></div>
        `}
      </div>

      <!-- กองสลากกินแบ่ง -->
      <div id="luck-lotto-pane" class="dungeon-panel tavern-ornate" style="display:none;">
        <p style="color:var(--text-secondary);">กำลังโหลดงวดสลาก...</p>
      </div>
    </div>
  `;

  refreshIcons();

  const luckTabsBar = document.getElementById('luck-subtabs-bar');
  const btnFate = document.getElementById('subtab-fate');
  const btnLotto = document.getElementById('subtab-lotto');
  btnFate.onclick = () => {
    btnFate.classList.add('active'); btnLotto.classList.remove('active');
    luckTabsBar?.classList.remove('is-tab-2');
    document.getElementById('luck-fate-pane').style.display = 'block';
    document.getElementById('luck-lotto-pane').style.display = 'none';
  };
  btnLotto.onclick = () => {
    btnLotto.classList.add('active'); btnFate.classList.remove('active');
    luckTabsBar?.classList.add('is-tab-2');
    document.getElementById('luck-fate-pane').style.display = 'none';
    document.getElementById('luck-lotto-pane').style.display = 'block';
    loadLottoUI(document.getElementById('luck-lotto-pane'), profile, rpg, onReload);
  };

  document.getElementById('btn-fate-go-lotto')?.addEventListener('click', () => btnLotto.click());

  const btnStartFate = document.getElementById('btn-load-fate-cards');
  if (btnStartFate) {
    btnStartFate.onclick = async () => {
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const cards = await getFateCardsList();
        document.getElementById('global-loader').style.display = 'none';
        if (cards.length === 0) return Swal.fire('ยังไม่มีไพ่', 'ครูยังไม่ได้นำเข้าข้อมูลไพ่โชคชะตา', 'info');

        const introEl = document.getElementById('fate-altar-intro');
        if (introEl) introEl.style.display = 'none';
        const board = document.getElementById('fate-cards-board');
        const defaultBackRaw = cards.find((c) => c.pic_back)?.pic_back || '';
        board.style.display = 'grid';
        board.innerHTML = cards.map((c, idx) => {
          const rawBack = c.pic_back || defaultBackRaw;
          const backUrl = normalizeFatePicUrl(rawBack);
          const backFb = getFateFallbackUrl(rawBack);
          return `
            <button class="fate-card-btn" style="animation-delay:${Math.min(idx * 35, 420)}ms;" data-fate-pick="${idx}">
              ${backUrl
                ? `<img src="${backUrl}" data-fallback="${backFb}" alt="หลังการ์ดโชคชะตา" referrerpolicy="no-referrer" loading="lazy"
                        style="width:100%; height:100%; object-fit:cover; display:block;"
                        onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                   <span style="display:none; flex-direction:column; align-items:center; justify-content:center; gap:6px; width:100%; height:100%;">${iconHtml('sparkles', 26)}<span class="font-display" style="font-size:0.7rem;">DESTINY</span></span>`
                : `<span style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; width:100%; height:100%;">${iconHtml('sparkles', 26)}<span class="font-display" style="font-size:0.7rem;">DESTINY</span></span>`}
            </button>
          `;
        }).join('');
        refreshIcons();

        board.querySelectorAll('[data-fate-pick]').forEach((cardBtn) => {
          cardBtn.onclick = async () => {
            document.getElementById('global-loader').style.display = 'flex';
            try {
              const card = await drawWeeklyFateCard();
              document.getElementById('global-loader').style.display = 'none';

              const frontUrl = normalizeFatePicUrl(card.pic_front);
              const frontFb = getFateFallbackUrl(card.pic_front);
              const statColor = (v) => (Number(v) > 0 ? '#10b981' : (Number(v) < 0 ? '#ef4444' : '#94a3b8'));

              await Swal.fire({
                title: `โชคชะตาของคุณ: ${card.name}`,
                html: `
                  ${frontUrl
                    ? `<img src="${frontUrl}" data-fallback="${frontFb}" alt="${String(card.name || '').replace(/"/g, '&quot;')}" referrerpolicy="no-referrer"
                            class="fate-reveal-img"
                            onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';}" />`
                    : ''}
                  <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px; text-align:left;" class="font-num">
                    <div class="stat-tile"><span>เงินสด</span><b style="color:${statColor(card.money)};">${card.money >= 0 ? '+' : ''}${fmt(card.money)} MTB</b></div>
                    <div class="stat-tile"><span>พลังงาน</span><b style="color:${statColor(card.energy)};">${card.energy >= 0 ? '+' : ''}${card.energy}</b></div>
                    <div class="stat-tile"><span>ความรู้</span><b style="color:${statColor(card.knowledge)};">${card.knowledge >= 0 ? '+' : ''}${card.knowledge}</b></div>
                    <div class="stat-tile"><span>ความสุข</span><b style="color:${statColor(card.happiness)};">${card.happiness >= 0 ? '+' : ''}${card.happiness}</b></div>
                    <div class="stat-tile"><span>เครดิต</span><b style="color:${statColor(card.credit)};">${card.credit >= 0 ? '+' : ''}${card.credit}</b></div>
                    <div class="stat-tile"><span>โชค</span><b style="color:${statColor(card.luck)};">${card.luck >= 0 ? '+' : ''}${card.luck}</b></div>
                  </div>
                `,
                confirmButtonText: 'ยอมรับโชคชะตา',
                confirmButtonColor: '#f59e0b'
              });
              onReload();
            } catch (err) {
              document.getElementById('global-loader').style.display = 'none';
              Swal.fire('ผิดพลาด', err.message, 'error');
            }
          };
        });
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('ผิดพลาด', err.message, 'error');
      }
    };
  }
}

async function loadLottoUI(paneEl, profile, rpg, onReload) {
  try {
    const data = await getLottoBundle(profile.id);
    const openPeriods = data.periods.filter(
      (p) => p.status === 'เปิดขาย' && (!p.close_at || new Date(p.close_at) > new Date())
    );

    const buySection = openPeriods.length === 0
      ? `<div class="lotto-closed-box">${iconHtml('lock', 24)}<b>ขณะนี้ปิดรับการซื้อสลากกินแบ่ง</b><span>กรุณารอคุณครูเปิดงวดใหม่</span></div>`
      : `
        <div class="lotto-slip-card">
          <div class="lotto-slip-head">
            <b style="color:#fef08a; font-size:0.94rem;">${iconHtml('ticket', 16)} ซุ้มเลือกเลขสลาก</b>
            <span class="badge-arcane badge-gold font-num">ใบละ 80 MTB</span>
          </div>

          <label style="font-size:0.74rem; color:#cbd5e1; display:block; margin-bottom:4px;">เลือกงวดที่เปิดขาย</label>
          <select id="lt-period" class="dungeon-input font-num" style="margin-bottom:10px;">
            ${openPeriods.map((p) => `<option value="${escapeAttr(p.period_code)}">งวดที่: ${escapeHtml(p.period_code)}${p.close_at ? ` (ปิด ${new Date(p.close_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })})` : ''}</option>`).join('')}
          </select>

          <label style="font-size:0.74rem; color:#cbd5e1; display:block; margin-bottom:4px;">กรอกเลข 6 หลัก หรือกดสุ่มเลข</label>
          <input type="text" inputmode="numeric" id="lt-num" class="dungeon-input font-num lotto-digit-input" maxlength="6" placeholder="000000" />

          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin:10px 0 6px;">
            <span style="font-size:0.8rem; color:#cbd5e1;">จำนวนสลาก (ใบ):</span>
            <input type="number" id="lt-qty" class="dungeon-input font-num" value="1" min="1" style="width:120px; text-align:center;" />
          </div>

          <div class="lotto-qty-chips font-num">
            ${[1, 2, 5, 10].map((q) => `<button type="button" class="lotto-qty-chip" data-lt-qchip="${q}">${q} ใบ</button>`).join('')}
          </div>

          <div id="lt-slip-preview" class="lotto-slip-preview font-num"></div>

          <div style="display:flex; gap:8px; margin-top:10px;">
            <button class="btn-ghost" id="btn-lt-rand" style="flex:1;">${iconHtml('shuffle', 15)} สุ่มเลข</button>
            <button class="btn-arcane" id="btn-lt-add" style="flex:1.3;">${iconHtml('plus-circle', 15)} ใส่ตะกร้า</button>
          </div>
        </div>
      `;

    const histHtml = data.tickets.length === 0
      ? '<div style="text-align:center; color:var(--text-muted); font-size:0.82rem; padding:18px; border:1px dashed var(--border-subtle); border-radius:12px;">ยังไม่มีประวัติการซื้อสลาก</div>'
      : data.tickets.map((t) => {
          const isWin = String(t.status || '').startsWith('ถูก');
          const isWait = t.status === 'รอประกาศผล';
          return `
            <div class="lotto-ticket-stub ${isWin ? 'is-win' : (isWait ? 'is-wait' : 'is-miss')}">
              <div class="lotto-stub-left font-num">
                <b class="lotto-stub-num">${escapeHtml(t.ticket_number)}</b>
                <div style="font-size:0.7rem; color:var(--text-secondary);">งวด: ${escapeHtml(t.period_code)}</div>
              </div>
              <span class="badge-arcane ${isWin ? 'badge-cyan' : (isWait ? 'badge-gold' : 'badge-danger')}" style="flex-shrink:0;">${escapeHtml(t.status)}</span>
            </div>
          `;
        }).join('');

    paneEl.innerHTML = `
      <div class="tavern-lotto-hero tavern-ornate">
        <div style="display:flex; align-items:center; gap:12px; flex:1; min-width:210px; text-align:left;">
          <div class="lotto-hero-emblem">
            <img src="/ui/lotto-ticket.png" alt="Lottery"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
            <span style="display:none; color:#fef08a;">${iconHtml('ticket', 28)}</span>
          </div>
          <div>
            <span class="badge-arcane badge-gold" style="margin-bottom:3px;">${iconHtml('sparkles', 12)} LUCKY LOTTERY</span>
            <h3 style="color:#fef08a; font-size:1.14rem; margin:1px 0;">สลากกาชาโชคดีห้องเรียน</h3>
            <div style="font-size:0.76rem; color:#e9d5ff;">ลุ้นรางวัลสูงสุด 6,000,000 MTB! (หักภาษี 0.5%)</div>
          </div>
        </div>
        <div class="lotto-hero-stats font-num">
          <span>เงินสด: <b style="color:#5eead4;">${Number(rpg.cash || 0).toLocaleString()} MTB</b></span>
          <span>พลังงาน: <b style="color:#fcd34d;">${Number(rpg.energy || 0)} ⚡</b></span>
        </div>
      </div>

      <!-- กระดานเงินรางวัล (รางวัลที่ 1 เต็มแถว + 4 รางวัลรองสมมาตร) -->
      <div id="lt-prizes-board" class="lotto-prizes-board"></div>

      <!-- แถว 2 คอลัมน์บนคอมพ์: ซุ้มซื้อสลาก + ตะกร้า & ประวัติสลาก -->
      <div class="lotto-main-grid">
        <div>${buySection}</div>
        <div class="lotto-right-col">
          ${openPeriods.length > 0 ? '<div id="lt-cart-box" style="margin-bottom:14px;"></div>' : ''}
          <div class="lotto-history-box">
            <h4 style="font-size:0.9rem; color:#fcd34d; margin-bottom:10px; display:flex; align-items:center; gap:6px;">
              ${iconHtml('history', 16)} สลากล่าสุดของคุณ (${data.tickets.length})
            </h4>
            <div class="lotto-stubs-list">${histHtml}</div>
          </div>
        </div>
      </div>
    `;
    refreshIcons();

    const updateSlipPreview = () => {
      const prevEl = document.getElementById('lt-slip-preview');
      if (!prevEl) return;
      const qty = Math.max(1, Math.floor(Number(document.getElementById('lt-qty')?.value) || 1));
      const cost = qty * 80;
      const eCost = qty > 3 ? 3 : 1;
      const okCash = Number(rpg.cash || 0) >= cost;
      prevEl.innerHTML = `
        <span>รวม ${qty} ใบ = <b style="color:${okCash ? '#5eead4' : '#fca5a5'};">${cost.toLocaleString()} MTB</b></span>
        <span>ใช้ <b style="color:#fcd34d;">${eCost} ⚡</b></span>
      `;
    };

    const renderPrizesBoard = () => {
      const boardEl = document.getElementById('lt-prizes-board');
      if (!boardEl) return;
      const qty = Math.max(1, Math.floor(Number(document.getElementById('lt-qty')?.value) || 1));
      const selPeriodCode = document.getElementById('lt-period')?.value;
      const activePeriodObj = openPeriods.find((p) => p.period_code === selPeriodCode) || openPeriods[0] || {};

      boardEl.innerHTML = LOTTO_PRIZES.map((p, idx) => {
        const unitFull = Math.round(Number(activePeriodObj[p.dbCol] ?? p.amount ?? 0));
        const unitNet = Math.round(unitFull * 0.995);
        const totalFull = unitFull * qty;
        const totalNet = unitNet * qty;
        const isJackpot = idx === 0 || p.highlight;

        return `
          <div class="lotto-prize-card ${isJackpot ? 'is-jackpot' : ''}">
            <div style="display:flex; justify-content:${isJackpot ? 'center' : 'space-between'}; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
              <span style="font-size:0.74rem; color:${isJackpot ? '#fde68a' : 'var(--text-secondary)'}; font-weight:${isJackpot ? '700' : '500'};">${p.label}</span>
              <span class="badge-arcane ${isJackpot ? 'badge-gold' : 'badge-cyan'} font-num" style="font-size:0.65rem; padding:2px 7px;">
                ${formatShortPrize(totalFull)}
              </span>
            </div>
            <div class="font-num" style="font-size:${isJackpot ? '1.48rem' : '1.08rem'}; font-weight:800; color:${p.accent}; line-height:1.2;">
              ${totalNet.toLocaleString('en-US')} MTB
            </div>
            <div class="font-num" style="font-size:0.7rem; color:#cbd5e1; margin-top:2px;">
              สุทธิ${qty > 1 ? ` (${qty} ใบ)` : ' (หักภาษี 0.5%)'} &bull; เต็ม <b>${totalFull.toLocaleString('en-US')}</b>
            </div>
          </div>
        `;
      }).join('');
    };

    renderPrizesBoard();
    updateSlipPreview();

    if (openPeriods.length > 0) {
      const qtyInp = document.getElementById('lt-qty');
      const syncQty = () => {
        renderPrizesBoard();
        updateSlipPreview();
      };
      qtyInp?.addEventListener('input', syncQty);
      qtyInp?.addEventListener('change', syncQty);
      document.getElementById('lt-period')?.addEventListener('change', renderPrizesBoard);

      paneEl.querySelectorAll('[data-lt-qchip]').forEach((b) => {
        b.onclick = () => {
          if (!qtyInp) return;
          qtyInp.value = b.dataset.ltQchip;
          qtyInp.dispatchEvent(new Event('input', { bubbles: true }));
          paneEl.querySelectorAll('[data-lt-qchip]').forEach((x) => x.classList.toggle('active', x === b));
        };
      });

      document.getElementById('btn-lt-rand').onclick = () => {
        document.getElementById('lt-num').value = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
      };
      document.getElementById('btn-lt-add').onclick = () => {
        const num = document.getElementById('lt-num').value.replace(/\D/g, '');
        const qty = Math.max(1, Number(document.getElementById('lt-qty').value) || 1);
        const period = document.getElementById('lt-period').value;
        if (num.length !== 6) return Swal.fire('เลขไม่ครบ', 'กรุณากรอกเลข 6 หลัก', 'warning');
        lottoCart.push({ period, number: num, qty });
        document.getElementById('lt-num').value = '';
        renderCart();
      };

      const renderCart = () => {
        const box = document.getElementById('lt-cart-box');
        if (!box) return;
        if (lottoCart.length === 0) { box.innerHTML = ''; return; }
        let totalQty = 0;
        const rows = lottoCart.map((c, idx) => {
          totalQty += c.qty;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; background:rgba(7,10,16,0.72); border:1px solid rgba(252,211,77,0.3); border-radius:9px; margin-bottom:6px; font-size:0.84rem;" class="font-num">
              <span><b style="letter-spacing:1.5px; color:#fff;">${escapeHtml(c.number)}</b> <span style="color:#fcd34d;">(${c.qty} ใบ)</span></span>
              <button class="btn-danger-outline" style="padding:4px 9px;" data-rm-lt="${idx}">ลบ</button>
            </div>
          `;
        }).join('');
        const cost = totalQty * 80;
        const eCost = totalQty > 3 ? 3 : 1;
        box.innerHTML = `
          <div class="lotto-cart-panel">
            <div style="font-size:0.86rem; font-weight:700; color:#fef08a; margin-bottom:8px;">ตะกร้าสลากพร้อมจ่าย (${totalQty} ใบ)</div>
            ${rows}
            <div style="margin:10px 0; font-size:0.86rem;">รวมจ่าย <b class="font-num" style="color:var(--arcane-gold-light);">${cost.toLocaleString()} MTB</b> (ใช้ ${eCost} พลังงาน)</div>
            <button class="btn-tavern-gold" id="btn-lt-checkout" style="width:100%;">ยืนยันซื้อสลากทั้งหมด</button>
          </div>
        `;
        box.querySelectorAll('[data-rm-lt]').forEach((b) => {
          b.onclick = () => { lottoCart.splice(Number(b.dataset.rmLt), 1); renderCart(); };
        });
        document.getElementById('btn-lt-checkout').onclick = async () => {
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const out = await buyLottoCart(lottoCart);
            lottoCart = [];
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('ซื้อสลากสำเร็จ', out.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ซื้อไม่สำเร็จ', err.message, 'error');
          }
        };
      };
      renderCart();
    }
  } catch (err) {
    paneEl.innerHTML = `<p style="color:#ef4444;">Error: ${err.message}</p>`;
  }
}