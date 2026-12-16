import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  normalizeDriveImageUrl as normalizeFatePicUrl,
  getDriveFallbackUrl as getFateFallbackUrl
} from '../../lib/driveUtils.js';
import { getFateCardsList, drawWeeklyFateCard, getLottoBundle, buyLottoCart } from '../../services/financeService.js';
import { onSessionReset } from '../../services/authService.js';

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

      <!-- ไพ่โชคชะตา -->
      <div id="luck-fate-pane" class="dungeon-panel" style="text-align:center;">
        <h3 style="color:var(--arcane-gold-light); margin-bottom:6px;">ไพ่โชคชะตารายสัปดาห์</h3>
        <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:18px;">
          เลือกเปิดไพ่ 1 ใบต่อสัปดาห์ (รีเซ็ตสิทธิ์ใหม่ทุกวันศุกร์ 17:00 น.)
        </p>
        ${fateUsed ? `
          <div style="padding:18px; border:1px dashed rgba(239,68,68,0.4); border-radius:14px; color:#fca5a5;">
            คุณได้เปิดการ์ดโชคชะตาของสัปดาห์นี้ไปแล้ว! รอรอบใหม่วันศุกร์หลัง 17:00 น. นะครับ
          </div>
        ` : `
          <button class="btn-gold" id="btn-load-fate-cards" style="padding:14px 28px; font-size:1rem;">
            ${iconHtml('wand-sparkles', 18)} สับไพ่และเลือกเปิด 1 ใบ!
          </button>
          <div id="fate-cards-board" class="fate-cards-board" style="display:none;"></div>
        `}
      </div>

      <!-- กองสลากกินแบ่ง -->
      <div id="luck-lotto-pane" class="dungeon-panel" style="display:none;">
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

  const btnStartFate = document.getElementById('btn-load-fate-cards');
  if (btnStartFate) {
    btnStartFate.onclick = async () => {
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const cards = await getFateCardsList();
        document.getElementById('global-loader').style.display = 'none';
        if (cards.length === 0) return Swal.fire('ยังไม่มีไพ่', 'ครูยังไม่ได้นำเข้าข้อมูลไพ่โชคชะตา', 'info');

        btnStartFate.style.display = 'none';
        const board = document.getElementById('fate-cards-board');
        const defaultBackRaw = cards.find((c) => c.pic_back)?.pic_back || '';
        board.style.display = 'grid';
        board.innerHTML = cards.map((c, idx) => {
          const rawBack = c.pic_back || defaultBackRaw;
          const backUrl = normalizeFatePicUrl(rawBack);
          const backFb = getFateFallbackUrl(rawBack);
          return `
            <button class="fate-card-btn" data-fate-pick="${idx}">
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
      ? `<div style="padding:18px; border:1px dashed rgba(239,68,68,0.4); border-radius:12px; color:#fca5a5; text-align:center;">ขณะนี้ปิดรับการซื้อสลากกินแบ่ง</div>`
      : `
        <div style="max-width:360px; margin:0 auto;">
          <select id="lt-period" class="dungeon-input font-num" style="margin-bottom:10px;">
            ${openPeriods.map((p) => `<option value="${p.period_code}">งวดที่: ${p.period_code}${p.close_at ? ` (ปิด ${new Date(p.close_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })})` : ''}</option>`).join('')}
          </select>
          <input type="text" id="lt-num" class="dungeon-input font-num" maxlength="6" placeholder="000000" style="text-align:center; font-size:1.7rem; letter-spacing:8px; margin-bottom:10px;" />
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <span style="font-size:0.85rem; color:var(--text-secondary);">จำนวน (ใบละ 80 MTB):</span>
            <input type="number" id="lt-qty" class="dungeon-input font-num" value="1" min="1" style="width:90px; text-align:center;" />
          </div>
          <div style="display:flex; gap:10px;">
            <button class="btn-ghost" id="btn-lt-rand" style="flex:1;">${iconHtml('shuffle', 15)} สุ่มเลข</button>
            <button class="btn-arcane" id="btn-lt-add" style="flex:1;">${iconHtml('plus-circle', 15)} เพิ่มลงตะกร้า</button>
          </div>
          <div id="lt-cart-box" style="margin-top:16px;"></div>
        </div>
      `;

    const histHtml = data.tickets.length === 0
      ? '<p style="text-align:center; color:var(--text-muted); font-size:0.82rem;">ยังไม่มีประวัติการซื้อสลาก</p>'
      : data.tickets.map((t) => `
          <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(7,10,16,0.6); border:1px solid var(--border-subtle); border-radius:10px; padding:10px 12px; margin-bottom:6px;">
            <div class="font-num">
              <b style="font-size:1.1rem; letter-spacing:2px; color:#fff;">${t.ticket_number}</b>
              <div style="font-size:0.72rem; color:var(--text-secondary);">งวด: ${t.period_code}</div>
            </div>
            <span class="badge-arcane ${t.status.startsWith('ถูก') ? 'badge-cyan' : (t.status === 'รอประกาศผล' ? 'badge-gold' : 'badge-danger')}">${t.status}</span>
          </div>
        `).join('');

    paneEl.innerHTML = `
      <div class="tavern-lotto-hero tavern-ornate">
        <div style="text-align:left; flex:1; min-width:200px;">
          <span class="badge-arcane badge-gold" style="margin-bottom:4px;">${iconHtml('ticket', 13)} LUCKY LOTTERY</span>
          <h3 style="color:#fef08a; font-size:1.12rem; margin:2px 0;">สลากกาชาโชคดีห้องเรียน</h3>
          <div style="font-size:0.78rem; color:#e9d5ff;">ลุ้นรางวัลใหญ่สูงสุด 6,000,000 MTB! (หักภาษีรางวัล 0.5%)</div>
        </div>
        <div class="btn-tavern-gold font-num" style="padding:8px 16px; border-radius:14px; font-weight:800; pointer-events:none;">
          ใบละ ฿80 MTB
        </div>
      </div>
      <div id="lt-prizes-board" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap:8px; margin-bottom:16px;"></div>
      ${buySection}
      <div style="margin-top:22px; border-top:1px solid var(--border-subtle); padding-top:14px;">
        <h4 style="font-size:0.88rem; color:var(--text-secondary); margin-bottom:10px;">สลากล่าสุดของคุณ</h4>
        ${histHtml}
      </div>
    `;
    refreshIcons();

    const renderPrizesBoard = () => {
      const boardEl = document.getElementById('lt-prizes-board');
      if (!boardEl) return;
      const qty = Math.max(1, Math.floor(Number(document.getElementById('lt-qty')?.value) || 1));
      const selPeriodCode = document.getElementById('lt-period')?.value;
      const activePeriodObj = openPeriods.find((p) => p.period_code === selPeriodCode) || openPeriods[0] || {};

      boardEl.innerHTML = LOTTO_PRIZES.map((p) => {
        const unitFull = Math.round(Number(activePeriodObj[p.dbCol] ?? p.amount ?? 0));
        const unitNet = Math.round(unitFull * 0.995);
        const totalFull = unitFull * qty;
        const totalNet = unitNet * qty;

        return `
          <div style="background:rgba(7,10,16,0.74); border:1px solid ${p.highlight ? 'var(--border-gold)' : 'var(--border-subtle)'}; border-radius:12px; padding:10px 12px; text-align:center;">
            <div style="display:flex; justify-content:center; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
              <span style="font-size:0.74rem; color:var(--text-secondary);">${p.label}</span>
              <span class="badge-arcane ${p.highlight ? 'badge-gold' : 'badge-cyan'} font-num" style="font-size:0.66rem; padding:2px 7px;">
                ${formatShortPrize(totalFull)}
              </span>
            </div>
            <div class="font-num" style="font-size:0.7rem; color:#94a3b8;">
              หากถูกจะได้รับสุทธิ${qty > 1 ? ` (${qty} ใบ)` : ' (หักภาษี 0.5%)'}
            </div>
            <div class="font-num" style="font-size:1.12rem; font-weight:700; color:${p.accent}; margin:2px 0;">
              ${totalNet.toLocaleString('en-US')} MTB
            </div>
            <div class="font-num" style="font-size:0.72rem; color:#cbd5e1;">
              มูลค่ารางวัลเต็ม: <b style="color:#fff;">${totalFull.toLocaleString('en-US')} MTB</b>
            </div>
            ${qty > 1 ? `
              <div class="font-num" style="font-size:0.65rem; color:var(--text-muted); margin-top:3px;">
                ต่อ 1 ใบ: เต็ม ${unitFull.toLocaleString('en-US')} / รับ ${unitNet.toLocaleString('en-US')} MTB
              </div>
            ` : ''}
          </div>
        `;
      }).join('');
    };

    renderPrizesBoard();

    if (openPeriods.length > 0) {
      document.getElementById('lt-qty')?.addEventListener('input', renderPrizesBoard);
      document.getElementById('lt-qty')?.addEventListener('change', renderPrizesBoard);
      document.getElementById('lt-period')?.addEventListener('change', renderPrizesBoard);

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
        if (lottoCart.length === 0) { box.innerHTML = ''; return; }
        let totalQty = 0;
        const rows = lottoCart.map((c, idx) => {
          totalQty += c.qty;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:8px; background:rgba(7,10,16,0.7); border-radius:8px; margin-bottom:6px; font-size:0.84rem;" class="font-num">
              <span><b>${c.number}</b> (${c.qty} ใบ)</span>
              <button class="btn-danger-outline" style="padding:4px 8px;" data-rm-lt="${idx}">ลบ</button>
            </div>
          `;
        }).join('');
        const cost = totalQty * 80;
        const eCost = totalQty > 3 ? 3 : 1;
        box.innerHTML = `
          ${rows}
          <div style="margin:10px 0; font-size:0.88rem;">รวม ${totalQty} ใบ = <b class="font-num" style="color:var(--arcane-gold-light);">${cost.toLocaleString()} MTB</b> (ใช้ ${eCost} พลังงาน)</div>
          <button class="btn-gold" id="btn-lt-checkout" style="width:100%;">ยืนยันซื้อสลากทั้งหมด</button>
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