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
    const saving = Number(rpg.bank_saving || 0);
    const fixed = Number(rpg.bank_fixed || 0);
    const totalBank = saving + fixed;
    const wPct = Math.min(100, (b.welfareFund / (b.welfareGoal || 1)) * 100).toFixed(1);

    containerEl.innerHTML = `
      <div class="fade-in">
        <!-- บัตร Royal Math Bank สีดำ-ทอง + ปุ่มอัญมณี 4 สี -->
        <div class="tavern-bank-card tavern-ornate" style="margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:10px;">
            <div>
              <div class="font-display" style="font-size:0.95rem; font-weight:800; color:#fef08a; letter-spacing:1.4px;">
                ROYAL MATH BANK
              </div>
              <div style="font-size:0.72rem; color:#d6c3a5;">คลังสมบัติกลาง &bull; สัปดาห์ที่ ${b.week} &bull; เงินสด ${fmt(rpg.cash)} MTB</div>
            </div>
            <div style="width:54px; height:54px; border-radius:50%; border:2px solid #fcd34d; background:rgba(15,23,42,0.85); overflow:hidden; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
              <img src="/ui/mascot-mushroom.png" alt="Royal Mascot" style="width:100%; height:100%; object-fit:contain;"
                   onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
              <span style="display:none; color:#fcd34d;">${iconHtml('landmark', 24)}</span>
            </div>
          </div>

          <div style="text-align:center; padding:8px 0 12px; border-top:1px solid rgba(252,211,77,0.22); border-bottom:1px solid rgba(252,211,77,0.22); margin-bottom:12px;">
            <div style="font-size:0.74rem; color:#d6c3a5;">ยอดเงินฝากในบัญชีธนาคารรวม</div>
            <div class="tavern-networth-amount font-num">${fmt(totalBank)} MTB</div>
            <div style="display:flex; justify-content:center; flex-wrap:wrap; gap:14px; font-size:0.8rem; margin-top:6px;" class="font-num">
              <span>ออมทรัพย์ (1.5%/wk): <b style="color:#5eead4;">${fmt(saving)} MTB</b></span>
              <span>ฝากประจำ (4%/wk): <b style="color:#fcd34d;">${fmt(fixed)} MTB</b></span>
            </div>
          </div>

          <!-- 4 ปุ่มอัญมณี 3D (ฝาก / ถอน / โอน / กู้ยืม) -->
          <div class="tavern-bank-grid-2x2">
            <button type="button" class="btn-tavern-emerald tavern-bank-gem-btn" id="btn-bank-deposit">
              <span class="bank-btn-label">${iconHtml('arrow-down-left', 16)} ฝากเงิน</span>
              <span class="bank-btn-cost font-num">(1${iconHtml('zap', 12)})</span>
            </button>
            <button type="button" class="btn-tavern-sapphire tavern-bank-gem-btn" id="btn-bank-withdraw">
              <span class="bank-btn-label">${iconHtml('arrow-up-right', 16)} ถอนเงิน</span>
              <span class="bank-btn-cost font-num">(1${iconHtml('zap', 12)})</span>
            </button>
            <button type="button" class="btn-tavern-amethyst tavern-bank-gem-btn" id="btn-bank-transfer">
              <span class="bank-btn-label">${iconHtml('send', 16)} โอนเงิน</span>
              <span class="bank-btn-cost font-num">(2${iconHtml('zap', 12)})</span>
            </button>
            <button type="button" class="btn-tavern-gold tavern-bank-gem-btn" id="btn-req-loan">
              <span class="bank-btn-label">${iconHtml('landmark', 16)} กู้ยืมเงิน</span>
              <span class="bank-btn-cost font-num">(3${iconHtml('zap', 12)})</span>
            </button>
          </div>
        </div>

        <!-- การ์ดวงล้ออาชีพ (Career Roulette Shortcut) -->
        <div class="tavern-roulette-teaser">
          <div class="tavern-roulette-arc">
            <div class="tavern-roulette-hub">${iconHtml('crown', 24)}</div>
          </div>
          <div style="margin-top:16px; font-size:0.76rem; color:#fcd34d;">อาชีพปัจจุบัน: <b>${escapeHtml(rpg.career_name || 'นักเดินทางฝึกหัด')}</b> (${fmt(rpg.salary || 0)} MTB/wk)</div>
          <button type="button" class="btn-tavern-gold" id="btn-fin-go-career" style="margin-top:10px; padding:9px 22px; font-size:0.86rem;">
            ${iconHtml('rotate-cw', 16)} เลือกอาชีพ / หมุนวงล้อเลื่อนขั้น (Career Roulette)
          </button>
        </div>

        <!-- กองทุนสวัสดิการห้องเรียน -->
        <div class="dungeon-panel" style="margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <span style="font-size:0.88rem; font-weight:600; color:#38bdf8; display:flex; align-items:center; gap:6px;">
              ${iconHtml('heart-handshake', 17)} กองทุนสวัสดิการห้องเรียน (มาจากภาษี & ค่าธรรมเนียม)
            </span>
            <b class="font-num" style="color:${Number(wPct) >= 100 ? '#10b981' : '#38bdf8'};">${wPct}%</b>
          </div>
          <div style="width:100%; height:10px; background:rgba(7,10,16,0.75); border-radius:10px; overflow:hidden; margin-bottom:6px;">
            <div style="width:${wPct}%; height:100%; background:linear-gradient(90deg, #38bdf8, #2dd4bf);"></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:0.75rem; color:var(--text-secondary);" class="font-num">
            <span>สะสม: <b style="color:#fff;">${fmt(b.welfareFund)} MTB</b></span>
            <span>เป้าหมาย: <b>${fmt(b.welfareGoal)} MTB</b></span>
          </div>
        </div>

        <!-- สินเชื่อ & ค้ำประกัน -->
        <div class="dungeon-panel" style="margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
            <h4 style="font-size:0.95rem; color:#fcd34d; display:flex; align-items:center; gap:6px;">
              ${iconHtml('hand-coins', 17)} สินเชื่อ, หนี้สิน &amp; การค้ำประกัน
            </h4>
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
              <span class="font-num" style="font-size:0.8rem; color:#fca5a5;">หนี้ค้าง: <b>${fmt(rpg.debt)} MTB</b></span>
              <button class="btn-tavern-crimson" id="btn-pay-debt" style="padding:7px 14px; font-size:0.8rem;">
                <span class="bank-btn-label">${iconHtml('check-square', 14)} ปิดหนี้</span>
                <span class="bank-btn-cost font-num">(1${iconHtml('zap', 12)})</span>
              </button>
            </div>
          </div>

          <div style="font-size:0.82rem; color:var(--arcane-gold-light); margin-bottom:8px; font-weight:600;">คำขอให้คุณค้ำประกัน (${b.requestsToMe.length})</div>
          <div style="display:grid; gap:8px; margin-bottom:16px;">
            ${b.requestsToMe.length === 0 ? '<div style="font-size:0.8rem; color:var(--text-muted); padding:10px; border:1px dashed var(--border-subtle); border-radius:10px; text-align:center;">ไม่มีคำขอค้ำประกัน</div>' :
              b.requestsToMe.map((r) => `
                <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(7,10,16,0.65); border:1px solid rgba(245,158,11,0.35); border-radius:10px; padding:10px 12px;">
                  <div>
                    <b style="color:#fff;">${escapeHtml(r.borrowerName)}</b> <span class="font-num" style="font-size:0.75rem; color:var(--text-secondary);">(${escapeHtml(r.ref_code)})</span>
                    <div class="font-num" style="color:#fca5a5; font-weight:700;">ขอกู้ ${fmt(r.amount)} MTB <span style="font-weight:400; font-size:0.74rem; color:#cbd5e1;">(${r.term_weeks || 4} สัปดาห์ · งวดละ ${fmt(r.weekly_payment || 0)} MTB)</span></div>
                  </div>
                  <div style="display:flex; gap:6px;">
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
                <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:10px; padding:10px 12px;">
                  <div>
                    <b class="font-num" style="color:#fff;">${fmt(l.amount)} MTB</b> <span style="font-size:0.75rem; color:var(--text-secondary);">(${escapeHtml(l.ref_code)} · ${l.term_weeks || 4} สัปดาห์ · ${fmt(l.weekly_payment || 0)} MTB/wk)</span>
                    <div style="font-size:0.75rem; color:var(--text-secondary);">ผู้ค้ำ: ${escapeHtml(l.guarantorName)}</div>
                  </div>
                  <span class="badge-arcane ${l.status.includes('ไม่อนุมัติ') ? 'badge-danger' : (l.status === 'ธนาคารอนุมัติ' ? 'badge-cyan' : 'badge-gold')}">${escapeHtml(l.status)}</span>
                </div>
              `).join('')}
          </div>
        </div>
      </div>
    `;

    refreshIcons();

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