import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  normalizeDriveImageUrl as normalizeFatePicUrl,
  getDriveFallbackUrl as getFateFallbackUrl
} from '../../lib/driveUtils.js';
import { getFateCardsList, drawWeeklyFateCard, getLottoBundle, buyLottoCart } from '../../services/financeService.js';
import { onSessionReset } from '../../services/authService.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { playSfx } from '../../lib/soundFx.js';

let lottoCart = [];
onSessionReset(() => { lottoCart = []; });

const THAI_DIGIT_WORDS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const ENG_DIGIT_CODES = ['ZRO', 'ONE', 'TWO', 'THR', 'FOR', 'FIV', 'SIX', 'SVN', 'EGT', 'NIN'];

const LOTTO_STARBURST_SVG = `
  <svg viewBox="0 0 40 40" class="lt2-starburst-svg" aria-hidden="true">
    <polygon points="20,1 24,7 31,4 31,11 38,13 34,19 39,25 32,28 33,35 26,34 22,39 18,34 11,36 11,29 4,27 8,21 3,15 10,12 9,5 16,6"
             fill="none" stroke="#ec008c" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="20" cy="20" r="12" fill="#fdf2f8" stroke="#ec008c" stroke-width="1.4"/>
    <path d="M13 21 C13 15, 27 15, 27 21 Z" fill="#ec008c" opacity="0.88"/>
    <rect x="17.5" y="21" width="5" height="6" rx="1.5" fill="#be185d"/>
    <circle cx="17" cy="18" r="1.1" fill="#fff"/><circle cx="22.5" cy="18.5" r="0.9" fill="#fff"/>
  </svg>
`;

const LOTTO_QR_SVG = `
  <svg viewBox="0 0 28 28" class="lt2-qr-svg" aria-hidden="true">
    <rect width="28" height="28" fill="#fff"/>
    <path d="M2 2h8v8H2zM4 4v4h4V4zM18 2h8v8h-8zM20 4v4h4V4zM2 18h8v8H2zM4 20v4h4v-4z" fill="#0f172a"/>
    <path d="M5 5h2v2H5zM21 5h2v2h-2zM5 21h2v2H5zM12 3h2v2h-2zM15 4h2v3h-2zM12 8h4v2h-4zM3 12h3v2H3zM8 12h4v3H8zM14 12h3v2h-3zM19 12h5v2h-5zM12 16h2v4h-2zM16 15h4v2h-4zM22 16h4v4h-4zM15 19h2v3h-2zM19 20h3v2h-3zM12 23h4v3h-4zM18 24h3v2h-3zM23 22h3v4h-3z" fill="#0f172a"/>
  </svg>
`;

const LOTTO_MATRIX_SVG = `
  <svg viewBox="0 0 20 20" class="lt2-matrix-svg" aria-hidden="true">
    <rect width="20" height="20" fill="#fff"/>
    <path d="M1 1h2v18H1zM1 17h18v2H1zM5 2h2v2H5zM9 2h4v2H9zM15 2h3v2h-3zM5 6h4v2H5zM11 6h2v4h-2zM15 6h3v3h-3zM5 10h2v3H5zM9 11h3v2H9zM14 11h4v2h-4zM5 14h4v2H5zM11 14h2v2h-2zM15 14h3v2h-3z" fill="#0f172a"/>
  </svg>
`;

const LOTTO_SIGN_SVG = `
  <svg viewBox="0 0 110 42" class="lt2-sign-svg" aria-hidden="true">
    <g fill="none" stroke="#0284c7" stroke-width="0.85" opacity="0.48">
      <ellipse cx="55" cy="21" rx="34" ry="15" transform="rotate(-14 55 21)"/>
      <ellipse cx="55" cy="21" rx="34" ry="15" transform="rotate(16 55 21)"/>
      <ellipse cx="55" cy="21" rx="30" ry="17" transform="rotate(42 55 21)"/>
      <ellipse cx="55" cy="21" rx="30" ry="17" transform="rotate(-42 55 21)"/>
    </g>
    <path d="M22 22 C28 10, 34 26, 40 16 C44 10, 48 24, 54 18 C59 13, 66 20, 74 15 C80 12, 84 19, 90 16"
          fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
`;

function renderRealLottoTicketHtml({
  number = '',
  period = '-',
  status = 'รอประกาศผล',
  qty = null,
  isPreview = false,
  isInspect = false,
  createdAt = null
}) {
  const cleanDigits = String(number || '').replace(/\D/g, '').slice(0, 6);
  const chars = Array.from({ length: 6 }, (_, i) => cleanDigits[i] ?? (isPreview ? '?' : '0'));
  const isWin = !isPreview && String(status || '').startsWith('ถูก');
  const isWait = isPreview || status === 'รอประกาศผล';
  const stateCls = isPreview ? 'is-preview' : (isWin ? 'is-win' : (isWait ? 'is-wait' : 'is-miss'));
  const stampText = isPreview
    ? (qty ? `ตัวอย่าง • ${Number(qty)} ใบ` : 'ตัวอย่างสลาก')
    : (isWin ? 'ถูกรางวัล!' : (isWait ? 'รอตรวจผล' : 'ไม่ถูกรางวัล'));

  const periodStr = String(period || '-').trim();
  const periodNumMatch = periodStr.match(/\d+/);
  const periodShort = periodNumMatch ? periodNumMatch[0] : (periodStr.slice(0, 8) || '-');
  const setCode = cleanDigits.length >= 2 ? cleanDigits.slice(0, 2) : '01';
  const thaiReadFull = chars.map((ch) => (/^\d$/.test(ch) ? THAI_DIGIT_WORDS[Number(ch)] : '•')).join('');
  const orangeCode = cleanDigits.length === 6 ? cleanDigits : `${cleanDigits.padEnd(4, '0')}XX`;
  const barcodeTxt = `M S H  ${chars.join(' ')}  ${setCode}  8 0`;
  const dateLabel = createdAt
    ? new Date(createdAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })
    : `งวด: ${periodStr}`;

  const digitsStripHtml = chars.map((ch) => {
    const isNum = /^\d$/.test(ch);
    const engCode = isNum ? ENG_DIGIT_CODES[Number(ch)] : '---';
    return `
      <div class="lt2-digit-cell">
        <span class="lt2-digit-num font-num">${escapeHtml(ch)}</span>
        <span class="lt2-digit-eng font-num">${engCode}</span>
      </div>
    `;
  }).join('');

  return `
    <div class="lt2-ticket ${stateCls} ${isInspect ? 'is-inspect' : ''}"
         ${!isPreview && !isInspect
           ? `data-inspect-ticket="${escapeAttr(cleanDigits)}" data-inspect-period="${escapeAttr(periodStr)}" data-inspect-status="${escapeAttr(status)}" data-inspect-date="${escapeAttr(createdAt || '')}" title="แตะเพื่อดูสลากใบใหญ่"`
           : ''}>
      <!-- แถบปรุขอบซ้าย + คำขวัญแนวตั้ง -->
      <div class="lt2-left-gutter" aria-hidden="true">
        <span>สลากสรรค์สร้าง....เพื่อห้องเรียน</span>
      </div>

      <!-- โซนซ้าย: มาสคอต + ชื่อสลาก + ภาพสีน้ำ + 80 MTB + QR + ลายเซ็น -->
      <div class="lt2-col-left">
        <div class="lt2-header">
          <img src="/ui/mascot-mushroom.png" alt="Mascot" class="lt2-mascot-img"
               onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='/mascot-mushroom.png';}else{this.style.display='none';}" />
          <div class="lt2-title-banner">
            <div class="lt2-title-th">สลากกินแบ่งห้องเรียน</div>
            <div class="lt2-title-en font-num">CLASSROOM LOTTERY</div>
          </div>
        </div>

        <div class="lt2-subtitle">
          <div class="lt2-sub-pink">ยินดีต้อนรับสู่ห้องเรียนคณิตศาสตร์</div>
          <div class="lt2-sub-blue">Math Mushroom Dungeon</div>
        </div>

        <div class="lt2-art-frame">
          <img src="/mushroom-gate.jpg" alt="Classroom Dungeon" class="lt2-art-img"
               onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
          <div class="lt2-art-fallback" style="display:none;">
            ${iconHtml('sparkles', 22)}
            <span>MATH DUNGEON</span>
          </div>
        </div>

        <div class="lt2-bottom-left">
          <div class="lt2-price-col font-num">
            <b>80</b>
            <span>MTB</span>
          </div>
          ${LOTTO_QR_SVG}
          <div class="lt2-sign-col">
            ${LOTTO_SIGN_SVG}
            <div class="lt2-sign-cap">คณะกรรมการห้องเรียนคณิตศาสตร์</div>
          </div>
        </div>

        <div class="lt2-footer-slogan">Welcome to the Mathematics classroom.</div>
      </div>

      <!-- โซนกลาง-ขวา: แถบสถานะบน + เลข 6 หลัก + รหัสกำกับ + งวดที่/ชุดที่ + บาร์โค้ด -->
      <div class="lt2-col-right">
        <div class="lt2-right-top-bar">
          <span class="lt2-right-kicker font-num">LOTTERY NUMBER</span>
          <div class="lt2-status-stamp">${escapeHtml(stampText)}</div>
        </div>

        <div class="lt2-num-box">
          <div class="lt2-digits-grid">${digitsStripHtml}</div>
        </div>

        <div class="lt2-mid-area">
          <div class="lt2-mid-icons">
            ${LOTTO_MATRIX_SVG}
            <div class="lt2-mini-4icons" aria-hidden="true">
              <span>${iconHtml('sparkles', 10)}</span>
              <span>${iconHtml('heart', 10)}</span>
              <span>${iconHtml('coins', 10)}</span>
              <span>${iconHtml('landmark', 10)}</span>
            </div>
          </div>

          <div class="lt2-mid-info">
            <div class="lt2-date-th">${escapeHtml(dateLabel)}</div>
            <div class="lt2-date-pink font-num">PERIOD: ${escapeHtml(periodStr)}${qty ? ` &bull; ${Number(qty)} ใบ` : ''}</div>
            <div class="lt2-orange-code font-num">${escapeHtml(orangeCode)}</div>
            <div class="lt2-period-pills font-num">
              <div class="lt2-pill"><span>งวดที่</span><b>${escapeHtml(periodShort)}</b></div>
              <div class="lt2-pill"><span>ชุดที่</span><b>${escapeHtml(setCode)}</b></div>
            </div>
          </div>
        </div>

        <div class="lt2-barcode-wrap">
          <div class="lt2-barcode-bars" aria-hidden="true"></div>
          <div class="lt2-barcode-txt font-num">${escapeHtml(barcodeTxt)}</div>
        </div>
      </div>

      <!-- ขอบขวาสุด: ลายคลื่นสีฟ้า + คำอ่านเลขไทยแนวตั้ง -->
      <div class="lt2-right-edge">
        <span class="lt2-edge-th">${escapeHtml(thaiReadFull)}</span>
        <span class="lt2-edge-en font-num">CLASSROOM LOTTERY OFFICE</span>
      </div>
    </div>
  `;
}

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

function getNextFridayCountdownText() {
  const bkkOffsetMs = 7 * 60 * 60 * 1000;
  const bkkNow = new Date(Date.now() + bkkOffsetMs);
  const daysToFri = (5 - bkkNow.getUTCDay() + 7) % 7;
  const target = new Date(Date.UTC(
    bkkNow.getUTCFullYear(),
    bkkNow.getUTCMonth(),
    bkkNow.getUTCDate() + daysToFri,
    17, 0, 0
  ));
  if (target.getTime() <= bkkNow.getTime()) {
    target.setUTCDate(target.getUTCDate() + 7);
  }
  const diffMin = Math.max(1, Math.ceil((target.getTime() - bkkNow.getTime()) / 60000));
  const d = Math.floor(diffMin / (60 * 24));
  const h = Math.floor((diffMin % (60 * 24)) / 60);
  const m = diffMin % 60;
  if (d > 0) return `อีก ${d} วัน ${h} ชม.`;
  if (h > 0) return `อีก ${h} ชม. ${m} นาที`;
  return `อีก ${m} นาที`;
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
            <div class="fate-sealed-stage">
              <div class="fate-sealed-aura" aria-hidden="true"></div>
              <svg class="fate-sealed-rune-ring" viewBox="0 0 140 140" aria-hidden="true">
                <circle cx="70" cy="70" r="64" fill="none" stroke="rgba(252,211,77,0.38)" stroke-width="1.4" stroke-dasharray="6 5"/>
                <circle cx="70" cy="70" r="53" fill="none" stroke="rgba(248,113,113,0.45)" stroke-width="1.2" stroke-dasharray="3 4"/>
                <polygon points="70,12 120,99 20,99" fill="none" stroke="rgba(252,211,77,0.28)" stroke-width="1.1"/>
                <polygon points="70,128 20,41 120,41" fill="none" stroke="rgba(248,113,113,0.28)" stroke-width="1.1"/>
              </svg>

              <div class="fate-sealed-card-shadow">
                <img src="/card-back.png" alt="" onerror="this.style.display='none';" />
                <span class="fate-seal-ribbon is-a" aria-hidden="true"></span>
                <span class="fate-seal-ribbon is-b" aria-hidden="true"></span>
              </div>

              <div class="fate-sealed-crest">
                <img src="/ui/fate-sealed.png" alt="Sealed" class="fate-sealed-custom-img"
                     onerror="this.style.display='none'; this.nextElementSibling.style.display='block';" />
                <svg viewBox="0 0 48 48" class="fate-sealed-lock-svg" style="display:block;" aria-hidden="true">
                  <defs>
                    <linearGradient id="sealGold" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stop-color="#fef9c3"/>
                      <stop offset="50%" stop-color="#f59e0b"/>
                      <stop offset="100%" stop-color="#92400e"/>
                    </linearGradient>
                    <radialGradient id="sealRuby" cx="35%" cy="30%" r="70%">
                      <stop offset="0%" stop-color="#fb7185"/>
                      <stop offset="55%" stop-color="#dc2626"/>
                      <stop offset="100%" stop-color="#7f1d1d"/>
                    </radialGradient>
                  </defs>
                  <path d="M16 21 V15 C16 10.5 19.5 7 24 7 C28.5 7 32 10.5 32 15 V21"
                        fill="none" stroke="url(#sealGold)" stroke-width="4.2" stroke-linecap="round"/>
                  <rect x="11" y="20" width="26" height="21" rx="6" fill="url(#sealRuby)" stroke="url(#sealGold)" stroke-width="2.2"/>
                  <circle cx="24" cy="29" r="3" fill="#fef08a"/>
                  <path d="M22.6 31 L25.4 31 L26 36.5 L22 36.5 Z" fill="#fef08a"/>
                </svg>
              </div>
            </div>

            <b class="fate-sealed-title">ผนึกคำทำนายประจำสัปดาห์นี้แล้ว</b>
            <p class="fate-sealed-desc">
              คุณได้เปิดการ์ดโชคชะตาไปแล้ว<br>
              รอบใหม่เปิดให้สุ่มอีกครั้งวันศุกร์หลัง <span style="white-space:nowrap;">17:00&nbsp;น.</span>
            </p>
            <div class="fate-sealed-countdown font-num">
              ${iconHtml('clock', 13)} ปลดผนึกรอบถัดไป: <b>${getNextFridayCountdownText()}</b>
            </div>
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
        playSfx('shuffle');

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
              playSfx('reveal', 'R');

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

          <div id="lt-live-ticket-preview" class="lt-live-preview-wrap" title="แตะเพื่อพิมพ์เลข 6 หลัก"></div>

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
      : data.tickets.map((t) => renderRealLottoTicketHtml({
          number: t.ticket_number,
          period: t.period_code,
          status: t.status,
          createdAt: t.created_at || null
        })).join('');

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

    const renderLiveTicketPreview = () => {
      const mount = document.getElementById('lt-live-ticket-preview');
      if (!mount) return;
      const numVal = document.getElementById('lt-num')?.value || '';
      const periodVal = document.getElementById('lt-period')?.value || '-';
      const qtyVal = Math.max(1, Math.floor(Number(document.getElementById('lt-qty')?.value) || 1));
      mount.innerHTML = renderRealLottoTicketHtml({
        number: numVal,
        period: periodVal,
        qty: qtyVal,
        isPreview: true
      });
      refreshIcons();
    };

    renderPrizesBoard();
    updateSlipPreview();
    renderLiveTicketPreview();

    paneEl.querySelectorAll('[data-inspect-ticket]').forEach((card) => {
      card.onclick = () => {
        Swal.fire({
          title: 'สลากกินแบ่งห้องเรียน',
          html: renderRealLottoTicketHtml({
            number: card.dataset.inspectTicket,
            period: card.dataset.inspectPeriod,
            status: card.dataset.inspectStatus,
            createdAt: card.dataset.inspectDate || null,
            isInspect: true
          }),
          width: 'min(96vw, 560px)',
          confirmButtonText: 'ปิด',
          confirmButtonColor: '#2dd4bf',
          didOpen: () => refreshIcons()
        });
      };
    });

    if (openPeriods.length > 0) {
      const qtyInp = document.getElementById('lt-qty');
      const numInp = document.getElementById('lt-num');
      const periodSel = document.getElementById('lt-period');

      const syncQty = () => {
        renderPrizesBoard();
        updateSlipPreview();
        renderLiveTicketPreview();
      };
      qtyInp?.addEventListener('input', syncQty);
      qtyInp?.addEventListener('change', syncQty);
      periodSel?.addEventListener('change', () => {
        renderPrizesBoard();
        renderLiveTicketPreview();
      });
      numInp?.addEventListener('input', (e) => {
        e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6);
        renderLiveTicketPreview();
      });
      document.getElementById('lt-live-ticket-preview')?.addEventListener('click', () => {
        numInp?.focus();
      });

      paneEl.querySelectorAll('[data-lt-qchip]').forEach((b) => {
        b.onclick = () => {
          if (!qtyInp) return;
          qtyInp.value = b.dataset.ltQchip;
          qtyInp.dispatchEvent(new Event('input', { bubbles: true }));
          paneEl.querySelectorAll('[data-lt-qchip]').forEach((x) => x.classList.toggle('active', x === b));
        };
      });

      document.getElementById('btn-lt-rand').onclick = () => {
        if (numInp) numInp.value = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
        renderLiveTicketPreview();
      };
      document.getElementById('btn-lt-add').onclick = () => {
        const num = (numInp?.value || '').replace(/\D/g, '');
        const qty = Math.max(1, Number(qtyInp?.value) || 1);
        const period = periodSel?.value || '';
        if (num.length !== 6) return Swal.fire('เลขไม่ครบ', 'กรุณากรอกเลข 6 หลัก', 'warning');
        lottoCart.push({ period, number: num, qty });
        if (numInp) numInp.value = '';
        renderLiveTicketPreview();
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
            <div class="lt-cart-mini-ticket font-num">
              <div class="lt-cart-mini-left">
                <span class="lt-cart-mini-tag">80 MTB</span>
                <div style="min-width:0;">
                  <b class="lt-cart-mini-num">${escapeHtml(c.number)}</b>
                  <div class="lt-cart-mini-sub">งวด ${escapeHtml(c.period)} &bull; ${c.qty} ใบ (${(c.qty * 80).toLocaleString()} MTB)</div>
                </div>
              </div>
              <button type="button" class="btn-danger-outline" style="padding:4px 9px; flex-shrink:0;" data-rm-lt="${idx}">ลบ</button>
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