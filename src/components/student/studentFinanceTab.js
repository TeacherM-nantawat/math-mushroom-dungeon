import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { runActionWithFeedback } from '../../lib/uiHelpers.js';
import { getBankBundle, doBankTx, doTransferMoney, doRequestLoan, doGuarantorAction, doPayDebt } from '../../services/financeService.js';

function bindCommaNumberInput(el) {
  if (!el) return;
  const format = () => {
    const rawBefore = el.value.slice(0, el.selectionStart || 0).replace(/[^\d]/g, '').length;
    const digits = el.value.replace(/[^\d]/g, '');
    if (!digits) { el.value = ''; return; }
    const formatted = Number(digits).toLocaleString('en-US');
    el.value = formatted;
    let pos = 0, seen = 0;
    while (pos < formatted.length && seen < rawBefore) {
      if (/\d/.test(formatted[pos])) seen++;
      pos++;
    }
    try { el.setSelectionRange(pos, pos); } catch (e) {}
  };
  el.addEventListener('input', format);
  if (el.value) format();
}

const parseCommaNum = (val) => Number(String(val || '').replace(/,/g, '').trim()) || 0;

export async function renderStudentFinanceTab(containerEl, { profile, rpg, onReload, onSwitchTab = null }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังเชื่อมต่อ Royal Math Bank...</p></div>`;

  try {
    const b = await getBankBundle(profile.id);
    const cashVal = Number(rpg.cash || 0);
    const saving = Number(rpg.bank_saving || 0);
    const fixed = Number(rpg.bank_fixed || 0);
    const totalBank = saving + fixed;
    const estSavingInt = Math.round(saving * 0.015);
    const estFixedInt = Math.round(fixed * 0.04);
    const totalEstInt = estSavingInt + estFixedInt;

    const liqTotal = Math.max(1, Math.max(0, cashVal) + totalBank);
    const bankSharePct = Math.min(100, Math.round((totalBank / liqTotal) * 100));
    const cashSharePct = 100 - bankSharePct;

    const wPctNum = Math.min(100, (b.welfareFund / (b.welfareGoal || 1)) * 100);
    const wPct = wPctNum.toFixed(1);
    const wRem = Math.max(0, Number(b.welfareGoal || 0) - Number(b.welfareFund || 0));
    const debtVal = Number(rpg.debt || 0);
    const fixedUnlocked = Number(b.week || 1) >= 12;

    const formatTxRow = (tx) => {
      const rawType = String(tx.tx_type || tx.type || tx.action || '').toLowerCase();
      const rawAcc = String(tx.account_type || tx.account || '').toLowerCase();
      const accLabel = rawAcc === 'saving' ? 'ออมทรัพย์' : (rawAcc === 'fixed' ? 'ฝากประจำ' : (tx.account_type || ''));
      let title = tx.detail || tx.description || '';
      if (!title) {
        if (rawType.includes('deposit') || rawType.includes('ฝาก')) title = `ฝากเงิน${accLabel ? ` (${accLabel})` : ''}`;
        else if (rawType.includes('withdraw') || rawType.includes('ถอน')) title = `ถอนเงิน${accLabel ? ` (${accLabel})` : ''}`;
        else if (rawType.includes('interest') || rawType.includes('ดอกเบี้ย')) title = `รับดอกเบี้ย${accLabel ? ` (${accLabel})` : ''}`;
        else title = rawType || 'ธุรกรรมธนาคาร';
      }
      const rawAmt = Number(tx.amount || 0);
      const isOut = rawAmt < 0 || rawType.includes('withdraw') || rawType.includes('ถอน');
      const absAmt = Math.abs(rawAmt);
      const sign = rawAmt === 0 ? '' : (isOut ? '-' : '+');
      const clr = rawAmt === 0 ? '#cbd5e1' : (isOut ? '#fca5a5' : '#34d399');
      const dt = tx.created_at
        ? new Date(tx.created_at).toLocaleString('th-TH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        : '-';
      return { title, sign, absAmt, clr, dt, isOut };
    };

    const allTxList = Array.isArray(b.transactions) ? b.transactions : [];
    const renderTxRows = (list) => list.map((tx) => {
      const row = formatTxRow(tx);
      return `
        <div class="fin-tx-row">
          <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
            <span class="fin-tx-ico ${row.isOut ? 'is-out' : 'is-in'}">
              ${iconHtml(row.isOut ? 'arrow-up-right' : 'arrow-down-left', 14)}
            </span>
            <div style="min-width:0;">
              <div style="font-size:0.8rem; color:#f1f5f9; font-weight:500; overflow-wrap:anywhere;">${escapeHtml(row.title)}</div>
              <div class="font-num" style="font-size:0.68rem; color:var(--text-muted);">${escapeHtml(row.dt)}</div>
            </div>
          </div>
          <b class="font-num" style="color:${row.clr}; font-size:0.88rem; white-space:nowrap;">${row.sign}${fmt(row.absAmt)} MTB</b>
        </div>
      `;
    }).join('');

    containerEl.innerHTML = `
      <div class="fade-in">
        <!-- โซนบน: บัตร Black-Gold VIP Royal Math Bank + แผงควบคุมปุ่มอัญมณี 3 มิติ -->
        <div class="dungeon-panel tavern-ornate fin-bank-stage">
          <!-- ซ้าย: บัตรธนาคารจริง ทรง Black-Gold VIP Credit Card -->
          <div class="fin-vip-card">
            <div class="fin-vip-sheen" aria-hidden="true"></div>
            <svg class="fin-bank-watermark" viewBox="0 0 120 120" fill="none" aria-hidden="true">
              <circle cx="60" cy="60" r="54" stroke="#fcd34d" stroke-width="2" stroke-dasharray="5 4"/>
              <circle cx="60" cy="60" r="42" stroke="#2dd4bf" stroke-width="1.5"/>
              <path d="M26 50 L60 28 L94 50 Z M34 54 V84 M51 54 V84 M69 54 V84 M86 54 V84 M24 88 H96" stroke="#fcd34d" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>

            <div class="fin-vip-head">
              <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                <!-- ชิปทอง EMV 3 มิติ + สัญลักษณ์ Contactless -->
                <div class="fin-emv-chip" aria-hidden="true">
                  <span></span><span></span><span></span><span></span>
                </div>
                <span style="color:rgba(252,211,77,0.75); display:inline-flex;">${iconHtml('wifi', 16)}</span>
                <div style="min-width:0;">
                  <div class="font-display fin-bank-brand">ROYAL MATH BANK</div>
                  <div class="font-num" style="font-size:0.64rem; color:#d6c3a5; letter-spacing:1.2px;">ROYAL TREASURY PASS &bull; WK ${b.week}</div>
                </div>
              </div>
              <div class="fin-mascot-seal">
                <img src="/ui/mascot-mushroom.png" alt="Royal Mascot" style="width:100%; height:100%; object-fit:contain;"
                     onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                <span style="display:none; color:#fcd34d;">${iconHtml('landmark', 22)}</span>
              </div>
            </div>

            <div class="fin-vip-balance">
              <div style="font-size:0.72rem; color:#d6c3a5; letter-spacing:0.4px;">ยอดเงินฝากรวมในบัญชี (Total Bank)</div>
              <div class="tavern-networth-amount font-num">${fmt(totalBank)} MTB</div>
              ${totalEstInt > 0
                ? `<div class="font-num" style="font-size:0.72rem; color:#6ee7b7; margin-top:2px;">ดอกเบี้ยศุกร์นี้ประมาณ <b>+${fmt(totalEstInt)} MTB</b></div>`
                : `<div class="font-num" style="font-size:0.72rem; color:#94a3b8; margin-top:2px;">ฝากเงินเพื่อรับดอกเบี้ยทบต้นทุกวันศุกร์</div>`}
            </div>

            <div class="fin-vip-foot font-num">
              <div style="min-width:0;">
                <div class="fin-vip-cardnum">${escapeHtml(profile.member_id || 'MSH-0001')} &bull; VIP</div>
                <div class="fin-vip-holder">${escapeHtml(profile.full_name || 'ADVENTURER')}</div>
              </div>
              <div class="fin-vip-cash-tag">
                <span>เงินสด</span>
                <b style="color:${cashVal < 0 ? '#ef4444' : '#5eead4'};">${fmt(cashVal)} MTB</b>
              </div>
            </div>
          </div>

          <!-- ขวา: ตู้นิรภัย 2 บัญชี + สัดส่วนสภาพคล่อง + ปุ่มอัญมณี 3 มิติ 4 สี -->
          <div class="fin-bank-deck">
            <div class="fin-vault-grid font-num">
              <div class="fin-vault-box is-saving">
                <div class="fin-vault-head">
                  <span>${iconHtml('piggy-bank', 14)} ออมทรัพย์</span>
                  <span class="badge-arcane badge-cyan" style="font-size:0.62rem; padding:1px 7px;">+1.5%/wk</span>
                </div>
                <b class="fin-vault-amt">${fmt(saving)} MTB</b>
                <div class="fin-vault-sub">ถอนได้ตลอด &bull; ~<b>+${fmt(estSavingInt)}</b>/wk</div>
              </div>

              <div class="fin-vault-box is-fixed">
                <div class="fin-vault-head">
                  <span>${iconHtml('lock', 14)} ฝากประจำ</span>
                  <span class="badge-arcane badge-gold" style="font-size:0.62rem; padding:1px 7px;">+4%/wk</span>
                </div>
                <b class="fin-vault-amt" style="color:#fde047;">${fmt(fixed)} MTB</b>
                <div class="fin-vault-sub">${fixedUnlocked ? 'พร้อมถอน' : 'ปลดล็อก Wk 12'} &bull; ~<b style="color:#fcd34d;">+${fmt(estFixedInt)}</b>/wk</div>
              </div>
            </div>

            <!-- แถบสัดส่วน เงินฝาก vs เงินสด + พลังงาน -->
            <div class="fin-liq-panel font-num">
              <div class="fin-liq-labels">
                <span style="color:#fcd34d;">ในธนาคาร ${bankSharePct}%</span>
                <span style="color:#fde68a;">⚡ พลังงาน ${Number(rpg.energy || 0)}</span>
                <span style="color:#5eead4;">เงินสด ${cashSharePct}%</span>
              </div>
              <div class="fin-liq-bar">
                <span class="is-bank" style="width:${bankSharePct}%;"></span>
                <span class="is-cash" style="width:${cashSharePct}%;"></span>
              </div>
            </div>

            <!-- 4 ปุ่มอัญมณีสลักนูน 3 มิติ (รองรับรูป PNG /ui/bank-*.png + fallback อัตโนมัติ) -->
            <div class="tavern-bank-grid-2x2">
              <button type="button" class="fin-gem-btn is-emerald" id="btn-bank-deposit">
                <span class="fin-gem-socket">
                  <img src="/ui/bank-deposit.png" alt="" class="fin-gem-img"
                       onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                  <span style="display:none; align-items:center;">${iconHtml('arrow-down-left', 18)}</span>
                </span>
                <span class="fin-gem-text">
                  <b>ฝากเงิน</b>
                  <small>ออมทรัพย์ / ประจำ</small>
                </span>
                <span class="fin-gem-cost font-num ${Number(rpg.energy || 0) < 1 ? 'is-low' : ''}">-1${iconHtml('zap', 11)}</span>
              </button>

              <button type="button" class="fin-gem-btn is-sapphire" id="btn-bank-withdraw">
                <span class="fin-gem-socket">
                  <img src="/ui/bank-withdraw.png" alt="" class="fin-gem-img"
                       onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                  <span style="display:none; align-items:center;">${iconHtml('arrow-up-right', 18)}</span>
                </span>
                <span class="fin-gem-text">
                  <b>ถอนเงิน</b>
                  <small>${totalBank > 0 ? 'รับเงินสดเข้าตัว' : 'ยังไม่มียอดเงินฝาก'}</small>
                </span>
                <span class="fin-gem-cost font-num ${Number(rpg.energy || 0) < 1 ? 'is-low' : ''}">-1${iconHtml('zap', 11)}</span>
              </button>

              <button type="button" class="fin-gem-btn is-amethyst" id="btn-bank-transfer">
                <span class="fin-gem-socket">
                  <img src="/ui/bank-transfer.png" alt="" class="fin-gem-img"
                       onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                  <span style="display:none; align-items:center;">${iconHtml('send', 17)}</span>
                </span>
                <span class="fin-gem-text">
                  <b>โอนเงิน</b>
                  <small>ค่าธรรมเนียม 2%</small>
                </span>
                <span class="fin-gem-cost font-num ${Number(rpg.energy || 0) < 2 ? 'is-low' : ''}">-2${iconHtml('zap', 11)}</span>
              </button>

              <button type="button" class="fin-gem-btn is-gold" id="btn-req-loan">
                <span class="fin-gem-socket">
                  <img src="/ui/bank-loan.png" alt="" class="fin-gem-img"
                       onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                  <span style="display:none; align-items:center;">${iconHtml('landmark', 17)}</span>
                </span>
                <span class="fin-gem-text">
                  <b>กู้ยืมเงิน</b>
                  <small>${debtVal > 0 ? `หนี้ค้าง ${fmt(debtVal)}` : 'ต้องมีผู้ค้ำประกัน'}</small>
                </span>
                <span class="fin-gem-cost font-num ${Number(rpg.energy || 0) < 3 ? 'is-low' : ''}">-3${iconHtml('zap', 11)}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- แถวกลาง 2 คอลัมน์บนคอมพ์: กองทุนสวัสดิการ + วงล้ออาชีพ 3 มิติ -->
        <div class="fin-mid-grid">
          <div class="dungeon-panel tavern-ornate fin-welfare-card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
              <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                <div class="fin-chest-badge">
                  <img src="${wPctNum >= 100 ? '/ui/chest-open.png' : '/ui/chest-closed.png'}" alt="Welfare Chest"
                       onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                  <span style="display:none; color:#38bdf8;">${iconHtml('heart-handshake', 24)}</span>
                </div>
                <div style="min-width:0;">
                  <div style="font-size:0.92rem; font-weight:700; color:#7dd3fc;">กองทุนสวัสดิการห้องเรียน</div>
                  <div style="font-size:0.72rem; color:var(--text-secondary);">สะสมจากภาษี &amp; ค่าธรรมเนียมห้อง</div>
                </div>
              </div>
              <span class="badge-arcane ${wPctNum >= 100 ? 'badge-cyan' : 'badge-gold'} font-num" style="font-size:0.86rem; padding:4px 10px;">${wPct}%</span>
            </div>

            <div class="fin-welfare-track-wrap">
              <div class="fin-welfare-track">
                <div class="fin-welfare-fill" style="width:${wPct}%;"></div>
                <span class="fin-welfare-tick" style="left:25%;"></span>
                <span class="fin-welfare-tick" style="left:50%;"></span>
                <span class="fin-welfare-tick" style="left:75%;"></span>
              </div>
              <div class="font-num" style="display:flex; justify-content:space-between; font-size:0.76rem; color:var(--text-secondary); margin-top:8px; flex-wrap:wrap; gap:6px;">
                <span>สะสมแล้ว: <b style="color:#fff;">${fmt(b.welfareFund)} MTB</b></span>
                <span>เป้าหมาย: <b style="color:#7dd3fc;">${fmt(b.welfareGoal)} MTB</b></span>
              </div>
              <div class="font-num" style="margin-top:6px; font-size:0.74rem; color:${wRem === 0 ? '#34d399' : '#fcd34d'}; font-weight:600;">
                ${wRem === 0 ? 'ครบเป้าหมายแล้ว! รอคุณครูแจกสวัสดิการทุกคน' : `อีก ${fmt(wRem)} MTB จะครบเป้าหมายกองทุน!`}
              </div>
            </div>
          </div>

          <!-- การ์ดวงล้ออาชีพ 3 มิติ (Career Roulette) -->
          <div class="tavern-roulette-teaser tavern-ornate fin-roulette-card">
            <div class="fin-roulette-stage">
              <img src="/ui/career-roulette.png?v=2" alt="Career Roulette" class="fin-roulette-custom-img"
                   onerror="this.style.display='none'; this.nextElementSibling.style.display='block';" />
              <svg class="fin-roulette-svg" viewBox="0 0 320 185" fill="none" style="display:none;" aria-hidden="true">
                <defs>
                  <radialGradient id="rlGlow" cx="50%" cy="85%" r="65%">
                    <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.45"/>
                    <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
                  </radialGradient>
                  <linearGradient id="rlGold" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#fef9c3"/>
                    <stop offset="45%" stop-color="#f59e0b"/>
                    <stop offset="100%" stop-color="#92400e"/>
                  </linearGradient>
                  <linearGradient id="rlHub" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#fde047"/>
                    <stop offset="100%" stop-color="#b45309"/>
                  </linearGradient>
                </defs>
                <!-- แสงรัศมีด้านหลังวงล้อ -->
                <ellipse cx="160" cy="155" rx="148" ry="125" fill="url(#rlGlow)"/>
                <!-- 5 ช่องสีอัญมณี -->
                <path d="M160 162 L34 162 A126 126 0 0 1 58.1 87.9 Z" fill="#991b1b" stroke="url(#rlGold)" stroke-width="2.5"/>
                <path d="M160 162 L58.1 87.9 A126 126 0 0 1 121.1 42.2 Z" fill="#b45309" stroke="url(#rlGold)" stroke-width="2.5"/>
                <path d="M160 162 L121.1 42.2 A126 126 0 0 1 198.9 42.2 Z" fill="#0369a1" stroke="url(#rlGold)" stroke-width="2.5"/>
                <path d="M160 162 L198.9 42.2 A126 126 0 0 1 261.9 87.9 Z" fill="#6d28d9" stroke="url(#rlGold)" stroke-width="2.5"/>
                <path d="M160 162 L261.9 87.9 A126 126 0 0 1 286 162 Z" fill="#a16207" stroke="url(#rlGold)" stroke-width="2.5"/>
                <!-- ขอบทองด้านนอกซ้อน 2 ชั้น -->
                <path d="M28 162 A132 132 0 0 1 292 162" stroke="url(#rlGold)" stroke-width="9" stroke-linecap="round"/>
                <path d="M35 162 A125 125 0 0 1 285 162" stroke="#451a03" stroke-width="2"/>
                <!-- ไอคอนใน 5 ช่อง -->
                <circle cx="74" cy="134" r="10" fill="rgba(0,0,0,0.3)" stroke="#fecaca" stroke-width="1.2"/>
                <path d="M70 134 L74 128 L78 134 L74 140 Z" fill="#fda4af"/>
                <circle cx="107" cy="89" r="10" fill="rgba(0,0,0,0.3)" stroke="#fde68a" stroke-width="1.2"/>
                <rect x="101" y="85" width="12" height="8" rx="2" fill="#fde047"/>
                <circle cx="160" cy="72" r="11" fill="rgba(0,0,0,0.3)" stroke="#bae6fd" stroke-width="1.2"/>
                <path d="M160 65 L166 72 L160 79 L154 72 Z" fill="#5eead4"/>
                <circle cx="213" cy="89" r="10" fill="rgba(0,0,0,0.3)" stroke="#e9d5ff" stroke-width="1.2"/>
                <path d="M213 82 L215 87 L220 89 L215 91 L213 96 L211 91 L206 89 L211 87 Z" fill="#d8b4fe"/>
                <circle cx="246" cy="134" r="10" fill="rgba(0,0,0,0.3)" stroke="#fef08a" stroke-width="1.2"/>
                <circle cx="244" cy="135" r="4" fill="#fde047"/><circle cx="249" cy="133" r="4" fill="#f59e0b"/>
                <!-- ไฟเพชรประดับขอบ 7 ดวง -->
                <circle cx="29.3" cy="143.6" r="4" fill="#fef08a" stroke="#78350f"/>
                <circle cx="53.2" cy="84.4" r="4" fill="#fef08a" stroke="#78350f"/>
                <circle cx="100.1" cy="44.4" r="4" fill="#fef08a" stroke="#78350f"/>
                <path d="M160 22 L166 30 L160 38 L154 30 Z" fill="#fef9c3" stroke="#92400e" stroke-width="1.2"/>
                <circle cx="219.9" cy="44.4" r="4" fill="#fef08a" stroke="#78350f"/>
                <circle cx="266.8" cy="84.4" r="4" fill="#fef08a" stroke="#78350f"/>
                <circle cx="290.7" cy="143.6" r="4" fill="#fef08a" stroke="#78350f"/>
                <!-- ดุมกลางทอง + มงกุฎ 3 มิติ -->
                <path d="M108 162 A52 52 0 0 1 212 162 Z" fill="#291506" stroke="url(#rlGold)" stroke-width="4"/>
                <path d="M116 162 A44 44 0 0 1 204 162 Z" fill="url(#rlHub)" opacity="0.24"/>
                <path d="M140 144 L145 123 L154 134 L160 118 L166 134 L175 123 L180 144 Z" fill="url(#rlGold)" stroke="#451a03" stroke-width="1.6" stroke-linejoin="round"/>
                <rect x="139" y="144" width="42" height="6" rx="2" fill="url(#rlGold)" stroke="#451a03" stroke-width="1.4"/>
              </svg>

              <!-- ป้ายชื่อสลักขอบทองทับฐานวงล้อเหมือนป้ายในเกม -->
              <div class="fin-roulette-plaque">
                <b>เลือกอาชีพ</b>
                <span class="font-display">CAREER ROULETTE</span>
              </div>
            </div>

            <div style="font-size:0.78rem; color:#fcd34d; margin-top:4px;">
              อาชีพปัจจุบัน: <b style="color:#fff;">${escapeHtml(rpg.career_name || 'นักเดินทางฝึกหัด')}</b>
              <div class="font-num" style="font-size:0.74rem; color:#5eead4; margin-top:2px;">รายได้ฐาน +${fmt(rpg.salary || 0)} MTB / สัปดาห์</div>
            </div>

            <button type="button" class="btn-tavern-gold" id="btn-fin-go-career" style="margin-top:10px; padding:9px 18px; font-size:0.84rem; width:100%;">
              ${iconHtml('rotate-cw', 16)} เข้าสู่ศูนย์อาชีพ &amp; หมุนวงล้อ
            </button>
          </div>
        </div>

        <!-- สินเชื่อ, หนี้สิน & ค้ำประกัน -->
        <div class="dungeon-panel tavern-ornate" style="margin-bottom:16px;">
          <div class="fin-debt-header">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h4 style="font-size:0.98rem; color:#fcd34d; display:flex; align-items:center; gap:6px;">
                ${iconHtml('hand-coins', 18)} สินเชื่อ, หนี้สิน &amp; การค้ำประกัน
              </h4>
              <span class="badge-arcane ${debtVal > 0 ? 'badge-danger' : 'badge-cyan'} font-num">
                ${debtVal > 0 ? `หนี้ค้าง ${fmt(debtVal)} MTB` : 'ปลอดหนี้ 100%'}
              </span>
            </div>
            <button class="btn-tavern-crimson" id="btn-pay-debt" style="padding:7px 14px; font-size:0.8rem;" ${debtVal <= 0 ? 'disabled' : ''}>
              <span class="bank-btn-label">${iconHtml('check-square', 14)} ปิดหนี้</span>
              <span class="bank-btn-cost font-num">(1${iconHtml('zap', 12)})</span>
            </button>
          </div>

          ${debtVal > 0 ? `
            <div class="fin-debt-alert font-num">
              ${iconHtml('calendar-clock', 15)}
              <span>หักชำระหนี้อัตโนมัติทุกวันศุกร์ 17:00 น.: <b>${fmt(Math.abs(rpg.deduct_debt || 0))} MTB/สัปดาห์</b> (คิดดอกเบี้ยคงเหลือ 7%/สัปดาห์)</span>
            </div>
          ` : ''}

          <div style="font-size:0.82rem; color:var(--arcane-gold-light); margin-bottom:8px; font-weight:600;">คำขอให้คุณค้ำประกัน (${b.requestsToMe.length})</div>
          <div style="display:grid; gap:8px; margin-bottom:16px;">
            ${b.requestsToMe.length === 0 ? '<div style="font-size:0.8rem; color:var(--text-muted); padding:10px; border:1px dashed var(--border-subtle); border-radius:10px; text-align:center;">ไม่มีคำขอค้ำประกัน</div>' :
              b.requestsToMe.map((r) => `
                <div class="fin-list-row is-gua">
                  <div style="flex:1; min-width:170px;">
                    <b style="color:#fff;">${escapeHtml(r.borrowerName)}</b> <span class="font-num" style="font-size:0.75rem; color:var(--text-secondary);">(${escapeHtml(r.ref_code)})</span>
                    <div class="font-num" style="color:#fca5a5; font-weight:700;">ขอกู้ ${fmt(r.amount)} MTB <span style="font-weight:400; font-size:0.74rem; color:#cbd5e1;">(${r.term_weeks || 4} สัปดาห์ · งวดละ ${fmt(r.weekly_payment || 0)} MTB)</span></div>
                  </div>
                  <div class="fin-gua-actions">
                    <button class="btn-arcane" style="padding:6px 12px; font-size:0.78rem;" data-gua-id="${escapeAttr(r.id)}" data-gua-act="true">อนุมัติ</button>
                    <button class="btn-danger-outline" style="padding:6px 10px; font-size:0.78rem;" data-gua-id="${escapeAttr(r.id)}" data-gua-act="false">ปฏิเสธ</button>
                  </div>
                </div>
              `).join('')}
          </div>

          <div style="font-size:0.82rem; color:var(--spore-cyan); margin-bottom:8px; font-weight:600;">สถานะการกู้ยืมของคุณ</div>
          <div style="display:grid; gap:8px;">
            ${b.myLoans.length === 0 ? '<div style="font-size:0.8rem; color:var(--text-muted); padding:10px; border:1px dashed var(--border-subtle); border-radius:10px; text-align:center;">ไม่มีประวัติการกู้เงิน</div>' :
              b.myLoans.map((l) => `
                <div class="fin-list-row">
                  <div style="flex:1; min-width:170px;">
                    <b class="font-num" style="color:#fff;">${fmt(l.amount)} MTB</b> <span style="font-size:0.75rem; color:var(--text-secondary);">(${escapeHtml(l.ref_code)} · ${l.term_weeks || 4} สัปดาห์ · ${fmt(l.weekly_payment || 0)} MTB/wk)</span>
                    <div style="font-size:0.75rem; color:var(--text-secondary);">ผู้ค้ำ: ${escapeHtml(l.guarantorName)}</div>
                  </div>
                  <span class="badge-arcane ${l.status.includes('ไม่อนุมัติ') ? 'badge-danger' : (l.status === 'ธนาคารอนุมัติ' ? 'badge-cyan' : 'badge-gold')}" style="flex-shrink:0;">${escapeHtml(l.status)}</span>
                </div>
              `).join('')}
          </div>
        </div>

        <!-- สมุดบัญชีธนาคารล่าสุด (ใช้ข้อมูลจาก getBankBundle โดยตรง) -->
        <div class="dungeon-panel tavern-ornate">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <h4 style="font-size:0.95rem; color:#5eead4; display:flex; align-items:center; gap:6px; margin:0;">
              ${iconHtml('history', 17)} รายการเดินบัญชีธนาคารล่าสุด (${allTxList.length})
            </h4>
            ${allTxList.length > 5 ? `
              <button type="button" class="btn-ghost" id="btn-fin-toggle-tx" style="padding:4px 11px; font-size:0.74rem;">
                ดูทั้งหมด (${allTxList.length})
              </button>
            ` : ''}
          </div>
          <div id="fin-tx-list" style="display:grid; gap:6px;">
            ${allTxList.length === 0
              ? '<div style="font-size:0.8rem; color:var(--text-muted); padding:12px; border:1px dashed var(--border-subtle); border-radius:10px; text-align:center;">ยังไม่มีรายการธุรกรรมธนาคาร</div>'
              : renderTxRows(allTxList.slice(0, 5))}
          </div>
        </div>
      </div>
    `;

    refreshIcons();

    let txExpanded = false;
    const txToggleBtn = document.getElementById('btn-fin-toggle-tx');
    const txListEl = document.getElementById('fin-tx-list');
    if (txToggleBtn && txListEl) {
      txToggleBtn.onclick = () => {
        txExpanded = !txExpanded;
        txListEl.innerHTML = renderTxRows(txExpanded ? allTxList : allTxList.slice(0, 5));
        txToggleBtn.textContent = txExpanded ? 'ย่อรายการ' : `ดูทั้งหมด (${allTxList.length})`;
        refreshIcons();
      };
    }

    document.getElementById('btn-fin-go-career')?.addEventListener('click', () => {
      if (typeof onSwitchTab === 'function') onSwitchTab('career');
      else document.querySelector('[data-stutab="career"]')?.click();
    });

    // ปุ่มฝากเงิน
    document.getElementById('btn-bank-deposit').onclick = async () => {
      const r = await Swal.fire({
        title: 'ฝากเงินธนาคาร (ใช้ 1 พลังงาน)',
        html: `
          <div style="font-size:0.84rem; margin-bottom:10px;">เงินสดพร้อมฝาก: <b style="color:#2dd4bf;">${fmt(rpg.cash)} MTB</b></div>
          <select id="dp-type" class="dungeon-input" style="margin-bottom:10px;">
            <option value="saving">บัญชีออมทรัพย์ (ถอนได้ตลอด ดอกเบี้ย 1.5%)</option>
            <option value="fixed">บัญชีฝากประจำแบบเดียว (ดอกเบี้ย 4% + ตั้งหักอัตโนมัติ)</option>
          </select>
          <input type="text" inputmode="numeric" id="dp-amt" class="dungeon-input font-num" placeholder="ระบุจำนวนเงิน (MTB)" />
        `,
        showCancelButton: true,
        confirmButtonText: 'ยืนยันฝากเงิน',
        confirmButtonColor: '#2dd4bf',
        didOpen: () => bindCommaNumberInput(document.getElementById('dp-amt')),
        preConfirm: () => {
          const t = document.getElementById('dp-type').value;
          const a = parseCommaNum(document.getElementById('dp-amt').value);
          if (!a || a <= 0) { Swal.showValidationMessage('กรุณาระบุจำนวนเงิน'); return false; }
          if (a > Number(rpg.cash)) { Swal.showValidationMessage('เงินสดไม่เพียงพอ'); return false; }
          return { t, a };
        }
      });
      if (!r.isConfirmed) return;
      await runBankCall(() => doBankTx('deposit', r.value.t, r.value.a), onReload);
    };

    // ปุ่มถอนเงิน
    document.getElementById('btn-bank-withdraw').onclick = async () => {
      const r = await Swal.fire({
        title: 'ถอนเงินธนาคาร (ใช้ 1 พลังงาน)',
        html: `
          <select id="wd-type" class="dungeon-input" style="margin-bottom:10px;">
            <option value="saving">ออมทรัพย์ (มี ${fmt(saving)} MTB)</option>
            <option value="fixed">ฝากประจำ (มี ${fmt(fixed)} MTB — ปลดล็อกสัปดาห์ที่ 12)</option>
          </select>
          <input type="text" inputmode="numeric" id="wd-amt" class="dungeon-input font-num" placeholder="ระบุจำนวนเงินถอน (MTB)" />
        `,
        showCancelButton: true,
        confirmButtonText: 'ยืนยันถอนเงิน',
        confirmButtonColor: '#f59e0b',
        didOpen: () => bindCommaNumberInput(document.getElementById('wd-amt')),
        preConfirm: () => {
          const t = document.getElementById('wd-type').value;
          const a = parseCommaNum(document.getElementById('wd-amt').value);
          if (!a || a <= 0) { Swal.showValidationMessage('กรุณาระบุจำนวนเงิน'); return false; }
          return { t, a };
        }
      });
      if (!r.isConfirmed) return;
      await runBankCall(() => doBankTx('withdraw', r.value.t, r.value.a), onReload);
    };

    // ปุ่มโอนเงิน (พร้อมช่องค้นหาชื่อเพื่อน + พิมพ์เลขขึ้นลูกน้ำ)
    document.getElementById('btn-bank-transfer').onclick = async () => {
      const renderPeerOpts = (q = '') => {
        const cleanQ = q.trim().toLowerCase();
        const filtered = b.peers.filter((p) =>
          !cleanQ ||
          String(p.full_name || '').toLowerCase().includes(cleanQ) ||
          String(p.member_id || '').toLowerCase().includes(cleanQ) ||
          String(p.class_name || '').toLowerCase().includes(cleanQ)
        );
        const fundOpt = !cleanQ || 'กองทุนห้องเรียนครูผู้สอน'.includes(cleanQ)
          ? '<option value="">ส่งเข้ากองทุนห้องเรียน (ครูผู้สอน)</option>'
          : '';
        const listOpts = filtered.map((p) => `<option value="${p.id}">${p.member_id} - ${p.full_name} (${p.class_name})</option>`).join('');
        return fundOpt + listOpts || '<option value="" disabled>ไม่พบรายชื่อที่ค้นหา</option>';
      };

      const r = await Swal.fire({
        title: 'โอนเงิน (ใช้ 2 พลังงาน + ค่าธรรมเนียม 2%)',
        html: `
          <select id="tf-src" class="dungeon-input" style="margin-bottom:10px;">
            <option value="cash">เงินสด (มี ${fmt(rpg.cash)} MTB)</option>
            <option value="saving">ออมทรัพย์ (มี ${fmt(saving)} MTB)</option>
          </select>
          <input type="text" id="tf-rec-search" class="dungeon-input" placeholder="ค้นหาผู้รับโอน (ชื่อ / รหัสสมาชิก / ชั้น)..." style="margin-bottom:8px;" />
          <select id="tf-rec" class="dungeon-input" style="margin-bottom:10px;">
            ${renderPeerOpts('')}
          </select>
          <input type="text" inputmode="numeric" id="tf-amt" class="dungeon-input font-num" placeholder="จำนวนเงินที่ต้องการโอน (MTB)" />
          <div id="tf-fee-preview" style="font-size:0.8rem; color:#fcd34d; margin-top:8px;"></div>
        `,
        showCancelButton: true,
        confirmButtonText: 'ยืนยันการโอน',
        confirmButtonColor: '#8b5cf6',
        didOpen: () => {
          const amtEl = document.getElementById('tf-amt');
          const searchEl = document.getElementById('tf-rec-search');
          const recEl = document.getElementById('tf-rec');
          bindCommaNumberInput(amtEl);

          amtEl.addEventListener('input', () => {
            const v = parseCommaNum(amtEl.value);
            const fee = Math.ceil(v * 0.02);
            document.getElementById('tf-fee-preview').innerHTML = v > 0 ? `ค่าธรรมเนียม 2%: ${fmt(fee)} MTB | หักรวม: <b>${fmt(v + fee)} MTB</b>` : '';
          });

          searchEl.addEventListener('input', () => {
            recEl.innerHTML = renderPeerOpts(searchEl.value);
            const firstEnabled = [...recEl.options].find((o) => !o.disabled);
            if (firstEnabled) recEl.value = firstEnabled.value;
          });
        },
        preConfirm: () => {
          const src = document.getElementById('tf-src').value;
          const recEl = document.getElementById('tf-rec');
          const selOpt = recEl.options[recEl.selectedIndex];
          if (selOpt && selOpt.disabled) { Swal.showValidationMessage('กรุณาเลือกผู้รับโอนที่ถูกต้อง'); return false; }
          const rec = recEl.value;
          const amt = parseCommaNum(document.getElementById('tf-amt').value);
          if (!amt || amt <= 0) { Swal.showValidationMessage('กรุณาระบุจำนวนเงิน'); return false; }
          return { src, rec: rec || null, amt };
        }
      });
      if (!r.isConfirmed) return;
      await runBankCall(() => doTransferMoney(r.value.rec, r.value.amt, r.value.src), onReload);
    };

    // ปุ่มขอกู้เงิน (เลือกจำนวนสัปดาห์ 2-12 + คำนวณค่างวด ต้น/ดอก 7% + ค้นหาผู้ค้ำ)
    document.getElementById('btn-req-loan').onclick = async () => {
      const renderGuaOpts = (q = '') => {
        const cleanQ = q.trim().toLowerCase();
        const filtered = b.peers.filter((p) =>
          !cleanQ ||
          String(p.full_name || '').toLowerCase().includes(cleanQ) ||
          String(p.member_id || '').toLowerCase().includes(cleanQ) ||
          String(p.class_name || '').toLowerCase().includes(cleanQ)
        );
        if (filtered.length === 0) {
          return '<option value="" disabled selected>ไม่พบรายชื่อที่ค้นหา</option>';
        }
        return `<option value="" selected>-- กรุณาเลือกเพื่อนผู้ค้ำประกัน (${filtered.length} คน) --</option>` +
          filtered.map((p) => `<option value="${p.id}">${p.member_id} - ${p.full_name} (${p.class_name})</option>`).join('');
      };

      const r = await Swal.fire({
        title: 'ยื่นเรื่องขอกู้เงิน (ใช้ 3 พลังงาน)',
        html: `
          <div style="text-align:left; font-size:0.82rem; display:grid; gap:8px;">
            <div>
              <label style="color:var(--text-secondary);">จำนวนเงินที่ขอกู้ (MTB)</label>
              <input type="text" inputmode="numeric" id="ln-amt" class="dungeon-input font-num" placeholder="ระบุจำนวนเงิน เช่น 10,000" style="margin-top:4px;" />
            </div>
            <div>
              <label style="color:var(--text-secondary);">ระยะเวลาผ่อนคืน (ขั้นต่ำ 2 สัปดาห์ — สูงสุด 12 สัปดาห์)</label>
              <select id="ln-weeks" class="dungeon-input font-num" style="margin-top:4px;">
                ${Array.from({ length: 11 }, (_, i) => i + 2).map((w) => `<option value="${w}" ${w === 4 ? 'selected' : ''}>ผ่อนคืนใน ${w} สัปดาห์</option>`).join('')}
              </select>
            </div>
            <div id="ln-calc-preview" style="background:rgba(7,10,16,0.75); border:1px solid rgba(245,158,11,0.35); border-radius:10px; padding:10px; font-size:0.78rem; color:#cbd5e1;" class="font-num">
              กรอกจำนวนเงินเพื่อดูค่างวดที่ต้องจ่ายต่อสัปดาห์ (ดอกเบี้ย 7%/สัปดาห์)
            </div>
            <div>
              <label style="color:var(--text-secondary);">เลือกเพื่อนผู้ค้ำประกัน</label>
              <input type="text" id="ln-gua-search" class="dungeon-input" placeholder="ค้นหาชื่อ / รหัสผู้ค้ำ..." style="margin-top:4px; margin-bottom:6px;" />
              <select id="ln-gua" class="dungeon-input">${renderGuaOpts('')}</select>
            </div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'ส่งคำขอกู้',
        didOpen: () => {
          const amtEl = document.getElementById('ln-amt');
          const wkEl = document.getElementById('ln-weeks');
          const prevEl = document.getElementById('ln-calc-preview');
          const guaSearch = document.getElementById('ln-gua-search');
          const guaEl = document.getElementById('ln-gua');

          bindCommaNumberInput(amtEl);

          const updatePreview = () => {
            const P = parseCommaNum(amtEl.value);
            const n = Number(wkEl.value) || 4;
            const rate = 0.07;
            if (P <= 0) {
              prevEl.innerHTML = 'กรอกจำนวนเงินเพื่อดูค่างวดที่ต้องจ่ายต่อสัปดาห์ (ดอกเบี้ย 7%/สัปดาห์)';
              return;
            }
            const pmt = Math.ceil((P * rate * Math.pow(1 + rate, n)) / (Math.pow(1 + rate, n) - 1));
            const firstInt = Math.round(P * rate);
            const firstPrin = Math.max(0, pmt - firstInt);
            const totalPay = pmt * n;
            prevEl.innerHTML = `
              <div>หักอัตโนมัติทุกวันศุกร์ 17:00 น.: <b style="color:#fcd34d; font-size:0.95rem;">${fmt(pmt)} MTB / สัปดาห์</b></div>
              <div style="margin-top:3px;">งวดแรก: <span style="color:#2dd4bf;">หักเงินต้น ${fmt(firstPrin)} MTB</span> + <span style="color:#fca5a5;">ดอกเบี้ย 7% ${fmt(firstInt)} MTB</span></div>
              <div style="margin-top:2px; color:#94a3b8;">รวมชำระตลอด ${n} สัปดาห์ ~${fmt(totalPay)} MTB (ดอกเบี้ยรวม ~${fmt(Math.max(0, totalPay - P))} MTB)</div>
            `;
          };

          amtEl.addEventListener('input', updatePreview);
          wkEl.addEventListener('change', updatePreview);
          guaSearch.addEventListener('input', () => {
            guaEl.innerHTML = renderGuaOpts(guaSearch.value);
            guaEl.value = '';
          });
        },
        preConfirm: () => {
          const amt = parseCommaNum(document.getElementById('ln-amt').value);
          const weeks = Number(document.getElementById('ln-weeks').value) || 4;
          const gua = document.getElementById('ln-gua').value;
          if (!amt || amt <= 0) { Swal.showValidationMessage('กรุณาระบุจำนวนเงินที่ขอกู้'); return false; }
          if (!gua) { Swal.showValidationMessage('กรุณาพิมพ์ค้นหาและเลือกเพื่อนผู้ค้ำประกันก่อนครับ'); return false; }
          return { amt, weeks, gua };
        }
      });
      if (!r.isConfirmed) return;
      await runBankCall(() => doRequestLoan(r.value.gua, r.value.amt, r.value.weeks), onReload);
    };

    // ปุ่มปิดหนี้ (พิมพ์เลขขึ้นลูกน้ำ)
    document.getElementById('btn-pay-debt').onclick = async () => {
      if (Number(rpg.debt) <= 0) return Swal.fire('ไม่มีหนี้สิน', 'คุณไม่มีหนี้สินค้างชำระในขณะนี้', 'info');
      const r = await Swal.fire({
        title: 'ชำระหนี้ธนาคาร (ใช้ 1 พลังงาน)',
        html: `<div style="margin-bottom:10px;">หนี้คงค้าง: <b style="color:#ef4444;">${fmt(rpg.debt)} MTB</b> | เงินสด: <b style="color:#2dd4bf;">${fmt(rpg.cash)} MTB</b></div>
               <input type="text" inputmode="numeric" id="pd-amt" class="dungeon-input font-num" value="${Math.min(Number(rpg.debt), Math.max(0, Number(rpg.cash)))}" />`,
        showCancelButton: true,
        confirmButtonText: 'ชำระหนี้เลย',
        confirmButtonColor: '#ef4444',
        didOpen: () => bindCommaNumberInput(document.getElementById('pd-amt')),
        preConfirm: () => {
          const amt = parseCommaNum(document.getElementById('pd-amt').value);
          if (!amt || amt <= 0) { Swal.showValidationMessage('ระบุจำนวนไม่ถูกต้อง'); return false; }
          return amt;
        }
      });
      if (!r.isConfirmed) return;
      await runBankCall(() => doPayDebt(r.value), onReload);
    };

    // ปุ่มตอบรับ/ปฏิเสธค้ำประกัน
    containerEl.querySelectorAll('[data-gua-id]').forEach((btn) => {
      btn.onclick = () => runBankCall(() => doGuarantorAction(btn.dataset.guaId, btn.dataset.guaAct === 'true'), onReload);
    });
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}

function runBankCall(fn, onReload) {
  return runActionWithFeedback(fn, onReload, { errTitle: 'ทำรายการไม่สำเร็จ' });
}