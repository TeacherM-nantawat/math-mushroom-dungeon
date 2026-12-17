import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { ACTIVE_ACHIEVEMENTS_LIST, DEFERRED_ACHIEVEMENTS_REPORT } from '../../services/titlesConfig.js';
import { openCheckinModal, openShopModal, openSpecialWorkModal, openDungeonManualModal } from './studentQuickModals.js';
import { uploadStudentProfilePic, upgradeStats, syncAndEquipTitle, getMyAcademicArchives } from '../../services/rpgService.js';
import { updateOwnIdentity, changeOwnPin, changeOwnPassword } from '../../services/authService.js';
import { normalizeDriveImageUrl } from '../../lib/driveUtils.js';
import { prepareUploadPayload } from '../../lib/imageUtils.js';
import { buildPinBoxesHtml, bindPinBoxEvents, readPinBoxesValue } from '../../lib/pinBoxUtils.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';

let newsTimer = null;
let homeRadarInst = null;

function computeAdventurerRank(rpg, scores) {
  const nw = Number(rpg?.net_worth || 0);
  const wRank = Number(rpg?.weekly_rank || 0);
  const g = String(scores?.grade || '').trim();
  if ((wRank > 0 && wRank <= 3) || nw >= 500000) return { letter: 'S+', color: '#fef08a' };
  if ((wRank > 0 && wRank <= 10) || nw >= 200000 || g === '4') return { letter: 'S', color: '#fcd34d' };
  if (nw >= 80000 || g === '3.5' || g === '3') return { letter: 'A', color: '#38bdf8' };
  if (nw >= 25000 || g === '2.5' || g === '2') return { letter: 'B', color: '#34d399' };
  return { letter: 'C', color: '#cbd5e1' };
}

export function renderStudentHomeTab(containerEl, { profile, rpg, news, latestEvents = [], stocks = [], checkin = {}, scores = {}, onReload, onSwitchTab = null }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const avatarSrc = normalizeDriveImageUrl(profile.profile_pic_url, 600, true) || 'https://placehold.co/150x150/141d2e/2dd4bf?text=MUSH';
  const availPts = Number(rpg.available_points || 0);
  const bankSum = Number(rpg.bank_saving || 0) + Number(rpg.bank_fixed || 0);
  const advRank = computeAdventurerRank(rpg, scores);
  const showAcad = profile.use_academic !== false;

  const statItems = [
    { label: 'พลังงาน', short: 'ENG', val: Number(rpg.energy || 0), icon: 'zap', color: '#f59e0b', bar: 'linear-gradient(90deg, #f59e0b, #fde047)' },
    { label: 'ความรู้', short: 'KNW', val: Number(rpg.knowledge || 0), icon: 'book-open', color: '#38bdf8', bar: 'linear-gradient(90deg, #0284c7, #38bdf8)' },
    { label: 'ความสุข', short: 'HAP', val: Number(rpg.happiness || 0), icon: 'smile', color: '#10b981', bar: 'linear-gradient(90deg, #059669, #34d399)' },
    { label: 'เครดิต', short: 'CRD', val: Number(rpg.credit || 0), icon: 'briefcase', color: '#a78bfa', bar: 'linear-gradient(90deg, #7c3aed, #c4b5fd)' },
    { label: 'โชค', short: 'LCK', val: Number(rpg.luck || 0), icon: 'clover', color: '#2dd4bf', bar: 'linear-gradient(90deg, #0d9488, #5eead4)' }
  ];
  const radarCap = Math.max(50, ...statItems.map((s) => Math.max(0, s.val)));

  containerEl.innerHTML = `
    <div class="fade-in">
      <!-- Guild Card: โปรไฟล์ + Rank + NET WORTH + กราฟใยแมงมุม 5 ด้าน -->
      <div class="dungeon-panel tavern-panel-gold tavern-ornate" style="margin-bottom:16px; position:relative; overflow:hidden;">
        <div class="tavern-profile-header-row">
          <div class="tavern-profile-avatar-box">
            <img id="stu-profile-img" src="${avatarSrc}" alt="Avatar" referrerpolicy="no-referrer"
                 onerror="this.onerror=null; this.src='https://placehold.co/150x150/141d2e/2dd4bf?text=MUSH';"
                 style="width:100%; height:100%; border-radius:50%; object-fit:cover; border:3px solid #fcd34d; box-shadow:0 0 18px rgba(245,158,11,0.45); cursor:zoom-in;" />
            <button id="btn-change-avatar" title="เปลี่ยนรูปโปรไฟล์"
                    style="position:absolute; bottom:-2px; right:-2px; width:30px; height:30px; border-radius:50%; border:2px solid #140d08; background:linear-gradient(135deg,#fde047,#f59e0b); color:#291002; cursor:pointer; display:flex; align-items:center; justify-content:center;">
              ${iconHtml('camera', 14)}
            </button>
            <input type="file" id="input-avatar-file" accept="image/*" style="display:none;" />
          </div>

          <div class="tavern-profile-name-box">
            <h3 style="font-size:1.15rem; color:#fef9c3; margin-bottom:2px; line-height:1.3;">
              ${escapeHtml(profile.full_name)}
              ${profile.nickname ? `<span style="color:#5eead4; font-weight:500;">(${escapeHtml(profile.nickname)})</span>` : ''}
            </h3>
            ${profile.english_name ? `<div class="font-num" style="font-size:0.8rem; color:#fcd34d;">${escapeHtml(profile.english_name)}</div>` : ''}
          </div>

          <div class="tavern-profile-badges-box">
            <div class="tavern-badge-status-row">
              <button id="btn-open-titles" class="tavern-status-tag is-title" title="คลิกเพื่อเปลี่ยนฉายา">
                ${iconHtml('medal', 13)} <span id="home-title-text">${escapeHtml(rpg.equipped_title || 'ยังไม่มีฉายา')}</span>
              </button>
              <span class="tavern-status-tag is-career">
                ${iconHtml('briefcase', 13)} ${escapeHtml(rpg.career_name || 'นักเดินทางฝึกหัด')}
              </span>
            </div>
            <div class="tavern-badge-action-row">
              <button id="btn-edit-own-profile" class="tavern-mini-action">
                ${iconHtml('user-cog', 13)} ตั้งค่า / PIN
              </button>
              <button id="btn-view-my-archives" class="tavern-mini-action">
                ${iconHtml('award', 13)} ประวัติเทอมก่อน
              </button>
            </div>
          </div>

          <button type="button" id="btn-rank-crest-info" class="tavern-rank-crest" style="background:transparent; border:none; cursor:pointer; padding:0;" title="คลิกเพื่อดูเกณฑ์การคำนวณ Rank">
            <img src="/ui/rank-crest.png" alt="Rank Crest" class="tavern-rank-crest-img"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
            <div class="tavern-rank-crest-fallback" style="display:none; position:absolute; inset:6px;"></div>
            <div class="tavern-rank-overlay">
              <span class="tavern-rank-letter" style="color:${advRank.color};">${advRank.letter}</span>
              <span class="font-num" style="font-size:0.64rem; color:#fef08a; font-weight:700; letter-spacing:1px; margin-top:2px;">RANK</span>
            </div>
          </button>
        </div>

        <!-- NET WORTH (เต็มแถบ) -->
        <div class="tavern-networth-plaque" style="margin-top:14px; text-align:left;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
            <span style="font-size:0.75rem; color:#fcd34d; font-weight:700; display:inline-flex; align-items:center; gap:5px; letter-spacing:0.8px;">
              ${iconHtml('crown', 14)} NET WORTH (ความมั่งคั่งสุทธิ)
            </span>
            <span class="badge-arcane badge-cyan font-num" style="font-size:0.68rem;">อันดับห้อง #${rpg.weekly_rank || '-'}</span>
          </div>
          <div id="home-networth-val" class="tavern-networth-amount font-num">${fmt(rpg.net_worth)} MTB</div>
          <div class="font-num" style="font-size:0.76rem; color:#cbd5e1; margin-top:5px;">
            เงินสด <b style="color:#5eead4;">${fmt(rpg.cash)}</b> &bull; ธนาคาร <b style="color:#fcd34d;">${fmt(bankSum)}</b> MTB
          </div>
        </div>

        <!-- กราฟใยแมงมุม 5 แฉก + หลอดค่าพลัง 5 ด้าน -->
        <div class="tavern-stats-radar-grid">
          <div class="tavern-radar-box">
            <canvas id="homeStatsRadarChart"></canvas>
          </div>
          <div class="tavern-stat-bars-col">
            ${statItems.map((st) => {
              const pct = Math.max(4, Math.min(100, Math.round((Math.max(0, st.val) / radarCap) * 100)));
              return `
                <div class="tavern-stat-bar-row">
                  <div class="tavern-stat-bar-head">
                    <span style="display:inline-flex; align-items:center; gap:5px; color:#e2e8f0; font-weight:600;">
                      <span style="color:${st.color};">${iconHtml(st.icon, 14)}</span> ${st.label}
                    </span>
                    <b class="font-num" style="color:${st.val < 0 ? '#ef4444' : '#fff'};">${fmt(st.val)}</b>
                  </div>
                  <div class="tavern-stat-bar-track">
                    <div class="tavern-stat-bar-fill" style="--bar-pct:${pct}%; --bar-glow:${st.color}; background:${st.bar};"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <button id="btn-upgrade-stats" class="${availPts > 0 ? 'btn-gold' : 'btn-ghost'} tavern-upgrade-btn" style="width:100%; margin-top:14px;" ${availPts <= 0 ? 'disabled' : ''}>
          <span class="tavern-upg-label">${iconHtml('arrow-up-right', 16)} อัปเกรดสถานะ / แลกเงิน</span>
          <span class="tavern-upg-pill font-num">${availPts} พอยต์</span>
        </button>
      </div>

      <!-- แถบข่าวสาร (BREAKING NEWS: ประกาศครู + เหตุการณ์โลก + ตลาดหุ้น) -->
      <div id="home-news-banner" class="dungeon-panel tavern-breaking-bar" title="คลิกเพื่อดูข่าวสาร เหตุการณ์โลก และราคาหุ้นทั้งหมด">
        <span class="tavern-breaking-pill">${iconHtml('megaphone', 12)} BREAKING NEWS</span>
        <div id="home-news-slot" style="flex:1; min-width:0; font-size:0.86rem; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          ไม่มีประกาศสถานการณ์ปัจจุบัน
        </div>
        <span style="color:#fcd34d; flex-shrink:0; display:inline-flex; align-items:center; gap:2px; font-size:0.74rem;">
          ดูทั้งหมด ${iconHtml('chevron-right', 15)}
        </span>
      </div>

      <!-- เมนูลัด 6 ช่อง (Bento Shortcut Grid - RPG Carved Wood & Gold) -->
      <div class="tavern-bento-grid" style="margin-bottom:16px;">
        <button type="button" class="tavern-bento-tile is-crimson" id="btn-bento-quests">
          <div class="tavern-bento-art-stage">
            <img src="/ui/bento-quests.png" alt="ภารกิจ" class="tavern-bento-art-img"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
            <div class="tavern-bento-icon" style="display:none; color:#fecaca;">${iconHtml(showAcad ? 'scroll-text' : 'star', 24)}</div>
          </div>
          <div class="tavern-bento-plaque">
            <b>${showAcad ? 'ภารกิจ / ส่งงาน' : 'ส่งงานพิเศษ'}</b>
            <span>${showAcad ? 'เช็กงานค้าง & เกรด' : 'สะสมพอยต์อัปเกรด'}</span>
          </div>
        </button>

        <button type="button" class="tavern-bento-tile is-amethyst" id="btn-bento-tcg">
          <div class="tavern-bento-art-stage">
            <img src="/ui/bento-tcg.png" alt="Math TCG" class="tavern-bento-art-img"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
            <div class="tavern-bento-icon" style="display:none; color:#e9d5ff;">${iconHtml('swords', 24)}</div>
          </div>
          <div class="tavern-bento-plaque">
            <b>Math TCG</b>
            <span>ดันเจี้ยน &amp; PvP</span>
          </div>
        </button>

        <button type="button" class="tavern-bento-tile is-gold" id="btn-bento-shop">
          <div class="tavern-bento-art-stage">
            <img src="/ui/bento-shop.png" alt="ร้านค้าสหกรณ์" class="tavern-bento-art-img"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
            <div class="tavern-bento-icon" style="display:none; color:#fef08a;">${iconHtml('store', 24)}</div>
          </div>
          <div class="tavern-bento-plaque">
            <b>ร้านค้าสหกรณ์</b>
            <span>ซื้อไอเทมเสริมพลัง</span>
          </div>
        </button>

        <button type="button" class="tavern-bento-tile is-emerald" id="btn-bento-checkin">
          <div class="tavern-bento-art-stage">
            <img src="/ui/bento-checkin.png" alt="เช็คอิน 30 วัน" class="tavern-bento-art-img"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
            <div class="tavern-bento-icon" style="display:none; color:#a7f3d0;">${iconHtml('calendar-check', 24)}</div>
          </div>
          <div class="tavern-bento-plaque">
            <b>เช็คอิน 30 วัน</b>
            <span class="font-num">สะสม ${checkin?.current_day || 0}/30 วัน</span>
          </div>
        </button>

        <button type="button" class="tavern-bento-tile is-sapphire" id="btn-bento-town">
          <div class="tavern-bento-art-stage">
            <img src="/ui/bento-town.png" alt="หุ้น & เมืองธุรกิจ" class="tavern-bento-art-img"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
            <div class="tavern-bento-icon" style="display:none; color:#bae6fd;">${iconHtml('building-2', 24)}</div>
          </div>
          <div class="tavern-bento-plaque">
            <b>หุ้น &amp; เมืองธุรกิจ</b>
            <span>ลงทุนสร้างรายได้</span>
          </div>
        </button>

        <button type="button" class="tavern-bento-tile is-oak" id="btn-bento-manual">
          <div class="tavern-bento-art-stage">
            <img src="/ui/bento-manual.png" alt="คัมภีร์คู่มือ" class="tavern-bento-art-img"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
            <div class="tavern-bento-icon" style="display:none; color:#fde68a;">${iconHtml('book-open', 24)}</div>
          </div>
          <div class="tavern-bento-plaque">
            <b>คัมภีร์คู่มือ</b>
            <span>กติกา &amp; วิธีเล่น</span>
          </div>
        </button>
      </div>

      <!-- ภาพรวมความมั่งคั่ง (พับเก็บได้เพื่อลดความซ้ำซ้อนและความยาวหน้าจอ) -->
      <div class="dungeon-panel">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
          <h3 style="font-size:0.98rem; color:#fcd34d; display:flex; align-items:center; gap:8px; margin:0;">
            ${iconHtml('wallet', 18)} รายละเอียดทรัพย์สิน & รายการหัก
          </h3>
          <button type="button" id="btn-toggle-wealth-details" class="btn-ghost" style="padding:5px 12px; font-size:0.76rem;">
            <span>ดูรายละเอียด</span> ${iconHtml('chevron-down', 14)}
          </button>
        </div>

        <div class="tavern-wealth-mini-summary font-num">
          <span>ลงทุน: <b style="color:#38bdf8;">${fmt(rpg.invest_value)}</b></span>
          <span>หนี้: <b style="color:${Number(rpg.debt || 0) > 0 ? '#fca5a5' : '#cbd5e1'};">${fmt(rpg.debt)}</b></span>
          <span>บำนาญ: <b style="color:#c4b5fd;">${fmt(rpg.pension_total)}</b></span>
        </div>

        <div id="home-wealth-collapse" class="tavern-wealth-collapse">
          <div class="wealth-grid" style="margin-bottom:12px; margin-top:12px;">
          <div class="wealth-card wealth-highlight">
            <div class="wealth-label">${iconHtml('gem', 14)} ความมั่งคั่งสุทธิ (Net Worth)</div>
            <div class="wealth-val font-num" style="color:var(--arcane-gold-light);">${fmt(rpg.net_worth)} MTB</div>
          </div>
          <div class="wealth-card">
            <div class="wealth-label">${iconHtml('coins', 14)} เงินสด (Cash)</div>
            <div class="wealth-val font-num" style="color:var(--spore-cyan);">${fmt(rpg.cash)} MTB</div>
          </div>
          <div class="wealth-card">
            <div class="wealth-label">${iconHtml('landmark', 14)} เงินฝากธนาคาร (Saving + Fixed)</div>
            <div class="wealth-val font-num">${fmt(Number(rpg.bank_saving || 0) + Number(rpg.bank_fixed || 0))} MTB</div>
          </div>
          <div class="wealth-card">
            <div class="wealth-label">${iconHtml('trending-up', 14)} มูลค่าการลงทุน (Invest)</div>
            <div class="wealth-val font-num" style="color:#38bdf8;">${fmt(rpg.invest_value)} MTB</div>
          </div>
          <div class="wealth-card">
            <div class="wealth-label">${iconHtml('file-warning', 14)} หนี้สินคงค้าง (Debt)</div>
            <div class="wealth-val font-num" style="color:var(--crimson-danger);">${fmt(rpg.debt)} MTB</div>
          </div>
          <div class="wealth-card">
            <div class="wealth-label">${iconHtml('piggy-bank', 14)} กองทุนบำนาญสะสม (Week 20)</div>
            <div class="wealth-val font-num" style="color:#a78bfa;">${fmt(rpg.pension_total)} MTB</div>
          </div>
        </div>

        <div style="background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.28); border-radius:12px; padding:12px 14px;">
          <div style="font-size:0.8rem; color:#fca5a5; font-weight:600; margin-bottom:6px; display:flex; align-items:center; gap:6px;">
            ${iconHtml('calendar-clock', 15)} รายการหักเงินอัตโนมัติ (ทุกวันศุกร์ 17:00 น.)
          </div>
          ${(() => {
            const debtVal = Number(rpg.debt || 0);
            const dedDebt = Math.abs(Number(rpg.deduct_debt || 0));
            const nextInt = debtVal > 0 ? Math.round(debtVal * 0.07 * 100) / 100 : 0;
            const actualPay = debtVal > 0 ? Math.min(debtVal + nextInt, dedDebt) : 0;
            const intPart = Math.min(actualPay, nextInt);
            const prinPart = Math.max(0, Math.round((actualPay - intPart) * 100) / 100);
            return `
              <div style="display:flex; justify-content:space-around; flex-wrap:wrap; gap:8px; font-size:0.84rem;" class="font-num">
                <span>ฝากประจำ: <b style="color:#fca5a5;">${fmt(Math.abs(rpg.deduct_fixed || 0))} MTB</b></span>
                <span>
                  หักหนี้: <b style="color:#fca5a5;">${fmt(dedDebt)} MTB</b>
                  ${debtVal > 0 && dedDebt > 0
                    ? `<span style="font-size:0.74rem; color:#cbd5e1;"> (ต้น ${fmt(prinPart)} MTB + ดอก ${fmt(intPart)} MTB)</span>`
                    : ''}
                </span>
                <span>บำนาญ: <b style="color:#fca5a5;">${fmt(Math.abs(rpg.deduct_pension || 0))} MTB</b></span>
              </div>
            `;
          })()}
          </div>
        </div>
      </div>
    </div>
  `;

  refreshIcons();

  // ปุ่มเปิด/ซ่อนรายละเอียดทรัพย์สินทั้งหมด
  const wealthToggleBtn = document.getElementById('btn-toggle-wealth-details');
  const wealthCollapse = document.getElementById('home-wealth-collapse');
  if (wealthToggleBtn && wealthCollapse) {
    wealthToggleBtn.onclick = () => {
      const open = wealthCollapse.classList.toggle('is-open');
      wealthToggleBtn.innerHTML = open
        ? `<span>ซ่อนรายละเอียด</span> ${iconHtml('chevron-up', 14)}`
        : `<span>ดูรายละเอียด</span> ${iconHtml('chevron-down', 14)}`;
      refreshIcons();
    };
  }

  // แอนิเมชันนับตัวเลข Net Worth (Count-up + เด้งเขียว/แดงเมื่อยอดเปลี่ยนแปลง)
  const nwEl = document.getElementById('home-networth-val');
  if (nwEl) {
    const targetNw = Number(rpg.net_worth || 0);
    const nwStoreKey = `wcmath_last_nw_${profile.id}`;
    let prevNw = targetNw;
    try {
      const saved = sessionStorage.getItem(nwStoreKey);
      prevNw = saved !== null ? Number(saved) : Math.round(targetNw * 0.65);
      sessionStorage.setItem(nwStoreKey, String(targetNw));
    } catch (e) {}

    if (prevNw !== targetNw) {
      nwEl.classList.add(targetNw > prevNw ? 'is-nw-gain' : 'is-nw-loss');
    }
    const startVal = Number.isFinite(prevNw) ? prevNw : 0;
    const t0 = performance.now();
    const dur = 680;
    const stepNw = (now) => {
      if (!document.body.contains(nwEl)) return;
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = startVal + (targetNw - startVal) * eased;
      const displayVal = Number.isInteger(targetNw) ? Math.round(cur) : Number(cur.toFixed(1));
      nwEl.textContent = `${displayVal.toLocaleString('en-US')} MTB`;
      if (p < 1) requestAnimationFrame(stepNw);
      else nwEl.textContent = `${fmt(targetNw)} MTB`;
    };
    requestAnimationFrame(stepNw);
  }

  const radarCanvas = document.getElementById('homeStatsRadarChart');
  if (radarCanvas) {
    if (homeRadarInst) homeRadarInst.destroy();
    homeRadarInst = new Chart(radarCanvas, {
      type: 'radar',
      data: {
        labels: statItems.map((s) => `${s.label} (${s.val})`),
        datasets: [{
          label: 'ค่าสถานะ',
          data: statItems.map((s) => Math.max(0, s.val)),
          backgroundColor: 'rgba(45, 212, 191, 0.24)',
          borderColor: '#2dd4bf',
          borderWidth: 2,
          pointBackgroundColor: '#fcd34d',
          pointBorderColor: '#fff',
          pointRadius: 3.5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 820, easing: 'easeOutQuart' },
        layout: { padding: 4 },
        plugins: { legend: { display: false } },
        scales: {
          r: {
            beginAtZero: true,
            suggestedMax: radarCap,
            grid: { color: 'rgba(252, 211, 77, 0.18)' },
            angleLines: { color: 'rgba(252, 211, 77, 0.22)' },
            pointLabels: {
              color: '#fef9c3',
              padding: 6,
              font: { family: 'Prompt, sans-serif', size: window.innerWidth < 480 ? 10 : 11 }
            },
            ticks: { display: false }
          }
        }
      }
    });
  }

  const goTab = (t) => {
    if (typeof onSwitchTab === 'function') onSwitchTab(t);
    else document.querySelector(`[data-stutab="${t}"]`)?.click();
  };
  document.getElementById('btn-bento-quests').onclick = () => {
    if (showAcad) goTab('academic');
    else openSpecialWorkModal(profile, onReload);
  };
  document.getElementById('btn-bento-tcg').onclick = () => goTab('tcg');
  document.getElementById('btn-bento-shop').onclick = () => openShopModal(profile, rpg, onReload);
  document.getElementById('btn-bento-checkin').onclick = () => openCheckinModal(checkin, onReload);
  document.getElementById('btn-bento-town').onclick = () => goTab('invest');
  document.getElementById('btn-bento-manual').onclick = () => openDungeonManualModal(rpg, onReload);

  // News Ticker Rotation (รวมประกาศครู + เหตุการณ์โลกล่าสุด + ความเคลื่อนไหวหุ้น 8 ตัว)
  if (newsTimer) clearInterval(newsTimer);
  const newsSlot = document.getElementById('home-news-slot');
  const formatEventSummary = (ev) => {
    const parts = [];
    const sign = (v) => (Number(v) > 0 ? `+${v}` : `${v}`);
    if (Number(ev.money)) parts.push(`${Number(ev.money) > 0 ? '+' : '-'}${fmt(Math.abs(ev.money))} MTB`);
    if (Number(ev.energy)) parts.push(`พลังงาน${sign(ev.energy)}`);
    if (Number(ev.knowledge)) parts.push(`ความรู้${sign(ev.knowledge)}`);
    if (Number(ev.happiness)) parts.push(`ความสุข${sign(ev.happiness)}`);
    if (Number(ev.credit)) parts.push(`เครดิต${sign(ev.credit)}`);
    if (Number(ev.luck)) parts.push(`โชค${sign(ev.luck)}`);
    return parts.join(', ');
  };

  const getStockPct = (s) => {
    const cur = Number(s.current_price || 0);
    const prev = Number(s.prev_price || cur);
    if (prev > 0 && cur !== prev) return Number((((cur - prev) / prev) * 100).toFixed(2));
    return Number(s.change_pct || 0);
  };

  const tickerSlides = [];

  // 1. ประกาศจากครู
  (news || []).forEach((n) => {
    const valText = n.amount_display ? `: <b style="color:var(--arcane-gold-light);" class="font-num">${escapeHtml(n.amount_display)}</b> ${escapeHtml(n.unit || '')}` : '';
    const detText = n.detail ? ` <span style="color:var(--text-secondary);">| ${escapeHtml(n.detail)}</span>` : '';
    tickerSlides.push(`<span class="badge-arcane badge-gold" style="padding:2px 8px; font-size:0.68rem; margin-right:6px;">ประกาศ</span><b>${escapeHtml(n.title)}</b>${valText}${detText}`);
  });

  // 2. เหตุการณ์โลกล่าสุด (สูงสุด 2 เหตุการณ์ล่าสุด)
  (latestEvents || []).slice(0, 2).forEach((ev) => {
    const eff = formatEventSummary(ev);
    tickerSlides.push(`<span class="badge-arcane badge-violet" style="padding:2px 8px; font-size:0.68rem; margin-right:6px;">เหตุการณ์โลก</span><b>${escapeHtml(ev.title)}</b>${eff ? `: <b style="color:var(--arcane-gold-light);" class="font-num">${escapeHtml(eff)}</b>` : ''} <span style="color:var(--text-secondary);">| ${escapeHtml(ev.description)}</span>`);
  });

  // 3. ความเคลื่อนไหวราคาหุ้น 8 ตัว (แบ่ง 2 หน้า หน้าละ 4 ตัว)
  if (stocks && stocks.length > 0) {
    const formatStkChunk = (arr, label) => {
      const txt = arr.map((s) => {
        const pct = getStockPct(s);
        const clr = pct > 0 ? '#10b981' : (pct < 0 ? '#ef4444' : '#94a3b8');
        const pctStr = `${pct > 0 ? '+' : ''}${pct}%`;
        return `<b>${s.symbol}</b> ${Number(s.current_price).toLocaleString()} MTB (<b style="color:${clr};">${pctStr}</b>)`;
      }).join(' &bull; ');
      return `<span class="badge-arcane badge-cyan" style="padding:2px 8px; font-size:0.68rem; margin-right:6px;">${label}</span><span class="font-num">${txt}</span>`;
    };
    const firstHalf = stocks.slice(0, 4);
    const secondHalf = stocks.slice(4);
    if (firstHalf.length) tickerSlides.push(formatStkChunk(firstHalf, 'ตลาดหุ้น 1/2'));
    if (secondHalf.length) tickerSlides.push(formatStkChunk(secondHalf, 'ตลาดหุ้น 2/2'));
  }

  const applyTickerSlide = (html) => {
    newsSlot.classList.remove('is-news-anim');
    void newsSlot.offsetWidth;
    newsSlot.innerHTML = `<span class="tavern-news-marquee">${html}</span>`;
    newsSlot.classList.add('is-news-anim');
    const inner = newsSlot.firstElementChild;
    if (inner && inner.scrollWidth > newsSlot.clientWidth + 6) {
      inner.style.setProperty('--marquee-dist', `${Math.max(40, inner.scrollWidth - newsSlot.clientWidth + 18)}px`);
      inner.classList.add('should-scroll');
    }
  };

  if (tickerSlides.length > 0) {
    let idx = 0;
    applyTickerSlide(tickerSlides[0]);
    if (tickerSlides.length > 1) {
      newsTimer = setInterval(() => {
        if (!document.body.contains(newsSlot)) {
          clearInterval(newsTimer);
          return;
        }
        idx = (idx + 1) % tickerSlides.length;
        applyTickerSlide(tickerSlides[idx]);
      }, 4600);
    }
  }

  // คลิกแถบข่าวเพื่อเปิดดูประกาศทั้งหมด + เหตุการณ์โลก + ราคาหุ้น 8 ตัว
  document.getElementById('home-news-banner').onclick = () => {
    const newsHtml = (news || []).length === 0
      ? '<p style="color:var(--text-muted); font-size:0.82rem;">ไม่มีประกาศจากครูผู้สอน</p>'
      : news.map((n) => `
          <div style="background:rgba(7,10,16,0.65); border-left:3px solid var(--arcane-gold); padding:8px 12px; border-radius:8px; margin-bottom:6px; font-size:0.84rem;">
            <b>${escapeHtml(n.title)}</b> ${n.amount_display ? `<b style="color:var(--arcane-gold-light);" class="font-num">${escapeHtml(n.amount_display)} ${escapeHtml(n.unit || '')}</b>` : ''}
            ${n.detail ? `<div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">${escapeHtml(n.detail)}</div>` : ''}
          </div>
        `).join('');

    const evHtml = (latestEvents || []).length === 0
      ? '<p style="color:var(--text-muted); font-size:0.82rem;">ยังไม่มีเหตุการณ์โลกเกิดขึ้น</p>'
      : latestEvents.map((ev) => `
          <div style="background:rgba(7,10,16,0.65); border-left:3px solid #8b5cf6; padding:8px 12px; border-radius:8px; margin-bottom:6px; font-size:0.84rem;">
            <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <b style="color:#fff;">${escapeHtml(ev.title)}</b>
              <span class="font-num" style="font-size:0.74rem; color:#fcd34d;">${escapeHtml(formatEventSummary(ev))}</span>
            </div>
            <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">${escapeHtml(ev.description)}</div>
          </div>
        `).join('');

    const stkHtml = (stocks || []).length === 0
      ? '<p style="color:var(--text-muted); font-size:0.82rem;">ไม่มีข้อมูลหุ้น</p>'
      : `
        <table class="dungeon-table">
          <thead><tr><th>หลักทรัพย์</th><th>ราคาปัจจุบัน</th><th>เปลี่ยนแปลง</th></tr></thead>
          <tbody>
            ${stocks.map((s) => {
              const pct = getStockPct(s);
              const clr = pct > 0 ? '#10b981' : (pct < 0 ? '#ef4444' : '#94a3b8');
              return `
                <tr>
                  <td><b>${s.symbol}</b><br><span style="font-size:0.72rem; color:var(--text-secondary);">${s.name}</span></td>
                  <td class="font-num">${Number(s.current_price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MTB</td>
                  <td class="font-num" style="color:${clr}; font-weight:700;">${pct > 0 ? '+' : ''}${pct}%</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;

    Swal.fire({
      title: 'ศูนย์ข่าวสาร & สถานการณ์ตลาดล่าสุด',
      html: `
        <div style="max-height:62vh; overflow-y:auto; text-align:left; padding-right:4px;">
          <h4 style="color:var(--arcane-gold-light); margin-bottom:6px;">ประกาศจากครูผู้สอน</h4>
          ${newsHtml}
          <h4 style="color:#c4b5fd; margin:14px 0 6px;">เหตุการณ์โลกล่าสุด</h4>
          ${evHtml}
          <h4 style="color:var(--spore-cyan); margin:14px 0 6px;">กระดานความเคลื่อนไหวตลาดหุ้น 8 ตัว</h4>
          ${stkHtml}
        </div>
      `,
      customClass: { popup: 'swal-wide' },
      confirmButtonText: 'ปิด',
      confirmButtonColor: '#2dd4bf'
    });
  };

  // Lightbox Zoom
  document.getElementById('stu-profile-img').onclick = () => {
    Swal.fire({ imageUrl: avatarSrc, imageAlt: profile.full_name, showConfirmButton: false, showCloseButton: true });
  };

  // Upload Avatar to Google Drive (บีบอัด/ย่อรูปอัตโนมัติก่อนอัปโหลด)
  const fileInput = document.getElementById('input-avatar-file');
  document.getElementById('btn-change-avatar').onclick = () => fileInput.click();
  fileInput.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    document.getElementById('global-loader').style.display = 'flex';
    try {
      const { base64Data, mimeType } = await prepareUploadPayload(file, 640, 0.82);
      const newUrl = await uploadStudentProfilePic(profile.id, profile.member_id, base64Data, mimeType);
      profile.profile_pic_url = newUrl;
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire({ icon: 'success', title: 'อัปเดตโปรไฟล์สำเร็จ', timer: 1400, showConfirmButton: false });
      onReload();
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire('อัปโหลดไม่สำเร็จ', err.message, 'error');
    }
  };

  // เปิดหน้าแก้ไขชื่อเล่น / รหัสผ่าน / PIN, ดูประวัติสิ้นเทอม และเกณฑ์ Rank
  document.getElementById('btn-edit-own-profile').onclick = () => openEditProfileModal(profile, onReload);
  document.getElementById('btn-view-my-archives').onclick = () => openMyArchivesModal(profile);
  document.getElementById('btn-rank-crest-info').onclick = () => {
    Swal.fire({
      title: `แรงก์นักผจญภัยปัจจุบัน: ${advRank.letter}`,
      html: `
        <div style="text-align:left; font-size:0.82rem; display:grid; gap:8px;">
          <div style="background:rgba(7,10,16,0.75); border:1px solid var(--border-arcane); border-radius:10px; padding:10px;" class="font-num">
            <div>Net Worth: <b style="color:#fcd34d;">${fmt(rpg.net_worth)} MTB</b></div>
            <div>อันดับห้องประจำสัปดาห์: <b style="color:#2dd4bf;">#${rpg.weekly_rank || '-'}</b></div>
            <div>เกรดคณิตศาสตร์: <b style="color:#38bdf8;">${escapeHtml(scores?.grade || '-')}</b></div>
          </div>
          <div style="color:var(--text-secondary); font-size:0.76rem;">ระบบจะเลือกแรงก์ระดับสูงสุดที่ทำถึงเงื่อนไขอย่างใดอย่างหนึ่ง:</div>
          <div style="display:grid; gap:6px; font-size:0.78rem;">
            <div style="padding:7px 10px; border-radius:8px; background:rgba(254,240,138,0.12); border:1px solid rgba(254,240,138,0.4);"><b style="color:#fef08a;">RANK S+:</b> อันดับห้อง Top 3 หรือ Net Worth ≥ 500,000 MTB</div>
            <div style="padding:7px 10px; border-radius:8px; background:rgba(252,211,77,0.1); border:1px solid rgba(252,211,77,0.35);"><b style="color:#fcd34d;">RANK S:</b> อันดับห้อง Top 10 หรือ Net Worth ≥ 200,000 MTB หรือ เกรด 4</div>
            <div style="padding:7px 10px; border-radius:8px; background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.35);"><b style="color:#38bdf8;">RANK A:</b> Net Worth ≥ 80,000 MTB หรือ เกรด 3 – 3.5</div>
            <div style="padding:7px 10px; border-radius:8px; background:rgba(52,211,153,0.1); border:1px solid rgba(52,211,153,0.35);"><b style="color:#34d399;">RANK B:</b> Net Worth ≥ 25,000 MTB หรือ เกรด 2 – 2.5</div>
            <div style="padding:7px 10px; border-radius:8px; background:rgba(148,163,184,0.1); border:1px solid rgba(148,163,184,0.3);"><b style="color:#cbd5e1;">RANK C:</b> แรงก์เริ่มต้นของนักผจญภัยทุกคน</div>
          </div>
        </div>
      `,
      confirmButtonText: 'เข้าใจแล้ว',
      confirmButtonColor: '#2dd4bf'
    });
  };

  // เปิดคลังฉายา (ซิงก์และคัดกรองฉายา v1.0.0)
  document.getElementById('btn-open-titles').onclick = () => openTitlesModal(onReload);

  // อัปเกรดสเตตัส / แลกเงิน (แก้บั๊ก calcUpgPts แล้ว)
  if (availPts > 0) {
    document.getElementById('btn-upgrade-stats').onclick = () => openUpgradeStatsModal(availPts, onReload);
  }
}

async function openTitlesModal(onReload) {
  document.getElementById('global-loader').style.display = 'flex';
  try {
    const res = await syncAndEquipTitle(null);
    document.getElementById('global-loader').style.display = 'none';

    const unlocked = res.unlocked_ids || [];
    const customList = (res.custom_titles || []).map((c) => ({ ...c, icon: 'star', isCustom: true }));
    const allTitles = [...ACTIVE_ACHIEVEMENTS_LIST, ...customList];

    customList.forEach((c) => { if (!unlocked.includes(c.id)) unlocked.push(c.id); });

    const cardsHtml = allTitles.map((t) => {
      const isUnlocked = unlocked.includes(t.id);
      const isEquipped = res.equipped === t.name;
      const showName = !isUnlocked && t.isHidden ? '??? (ฉายาลับ)' : t.name;
      const showDesc = !isUnlocked && t.isHidden ? 'เงื่อนไขถูกซ่อนไว้ จงค้นหาด้วยตัวเอง' : t.desc;
      const showIcon = !isUnlocked && t.isHidden ? 'help-circle' : t.icon;

      return `
        <div class="title-item-card ${isEquipped ? 'equipped' : (isUnlocked ? 'unlocked' : 'locked')}"
             ${isUnlocked && !isEquipped ? `data-equip-title="${escapeAttr(t.name)}"` : ''}>
          <div style="width:40px; height:40px; border-radius:10px; background:rgba(245,158,11,0.12); color:${isUnlocked ? '#fcd34d' : '#64748b'}; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
            ${iconHtml(showIcon, 20)}
          </div>
          <div style="flex:1; text-align:left;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <b style="color:${isUnlocked ? '#fff' : '#94a3b8'}; font-size:0.9rem;">${escapeHtml(showName)}</b>
              ${isUnlocked ? `<span class="badge-arcane badge-gold font-num">${Number(t.rewardCash || 0).toLocaleString()} MTB</span>` : ''}
            </div>
            <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:2px;">${escapeHtml(showDesc)}</div>
            <div style="font-size:0.72rem; margin-top:4px; color:${isEquipped ? '#10b981' : (isUnlocked ? '#38bdf8' : '#ef4444')};">
              ${isEquipped ? 'กำลังสวมใส่อยู่' : (isUnlocked ? 'คลิกเพื่อสวมใส่ฉายา' : 'ยังไม่ปลดล็อก')}
            </div>
          </div>
        </div>
      `;
    }).join('');

    const deferredHtml = DEFERRED_ACHIEVEMENTS_REPORT.map(
      (g) => `<div style="margin-bottom:4px;"><b>${g.group}:</b> ${g.ids.join(', ')}</div>`
    ).join('');

    await Swal.fire({
      title: `คลังฉายา (${unlocked.length} / ${allTitles.length})`,
      html: `
        <div style="max-height:52vh; overflow-y:auto; padding-right:4px;">${cardsHtml}</div>
        <details style="margin-top:12px; text-align:left; font-size:0.75rem; background:rgba(7,10,16,0.6); padding:10px; border-radius:10px; border:1px solid var(--border-subtle);">
          <summary style="cursor:pointer; color:var(--arcane-gold-light); font-weight:600;">ฉายาที่พักไว้ชั่วคราวใน v1.0.0 (28 ฉายา)</summary>
          <div style="margin-top:6px; color:var(--text-secondary); line-height:1.5;">${deferredHtml}</div>
        </details>
      `,
      showConfirmButton: false,
      showCloseButton: true,
      customClass: { popup: 'swal-wide' },
      didOpen: () => {
        refreshIcons();
        document.querySelectorAll('[data-equip-title]').forEach((el) => {
          el.onclick = async () => {
            const titleName = el.dataset.equipTitle;
            Swal.close();
            document.getElementById('global-loader').style.display = 'flex';
            try {
              await syncAndEquipTitle(titleName);
              document.getElementById('global-loader').style.display = 'none';
              Swal.fire({ icon: 'success', title: 'เปลี่ยนฉายาสำเร็จ', text: titleName, timer: 1200, showConfirmButton: false });
              onReload();
            } catch (err) {
              document.getElementById('global-loader').style.display = 'none';
              Swal.fire('ผิดพลาด', err.message, 'error');
            }
          };
        });
      }
    });
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ผิดพลาด', err.message, 'error');
  }
}

async function openMyArchivesModal(profile) {
  document.getElementById('global-loader').style.display = 'flex';
  try {
    const rows = await getMyAcademicArchives();
    document.getElementById('global-loader').style.display = 'none';
    const html = rows.length === 0
      ? '<p style="color:var(--text-muted); padding:18px; text-align:center;">ยังไม่มีประวัติภาคเรียนที่ปิดจบแล้ว</p>'
      : rows.map((a) => `
          <div style="background:rgba(7,10,16,0.72); border:1px solid var(--border-gold); border-radius:12px; padding:12px; margin-bottom:8px; text-align:left;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
              <b style="color:var(--arcane-gold-light);">ภาคเรียนที่ ${escapeHtml(a.term_no)}/${escapeHtml(a.academic_year)} (${escapeHtml(a.class_name)} ${escapeHtml(a.room || '')})</b>
              <span class="badge-arcane badge-cyan font-num">อันดับ #${escapeHtml(a.final_rank || '-')}</span>
            </div>
            <div class="font-num" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(120px, 1fr)); gap:6px; margin-top:8px; font-size:0.78rem; color:#cbd5e1;">
              <div>Net Worth: <b style="color:#10b981;">${Number(a.net_worth || 0).toLocaleString()} MTB</b></div>
              <div>คะแนน/เกรด: <b style="color:#fcd34d;">${escapeHtml(a.total_score)} (${escapeHtml(a.grade)})</b></div>
              <div>อาชีพ: <b>${escapeHtml(a.career_name || '-')}</b></div>
              <div>TCG Lv: <b style="color:#38bdf8;">Lv.${Number(a.tcg_level || 1)}</b></div>
            </div>
          </div>
        `).join('');

    await Swal.fire({
      title: `เกียรติประวัติ: ${profile.full_name}`,
      html: `<div style="max-height:56vh; overflow-y:auto;">${html}</div>`,
      customClass: { popup: 'swal-wide' },
      confirmButtonText: 'ปิด',
      confirmButtonColor: '#2dd4bf'
    });
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ผิดพลาด', err.message, 'error');
  }
}

async function openEditProfileModal(profile, onReload) {
  let needsReload = false;
  const r = await Swal.fire({
    title: 'ตั้งค่าโปรไฟล์ & ความปลอดภัย',
    width: 'min(94vw, 520px)',
    html: `
      <div style="text-align:left; font-size:0.82rem;">
        <div class="portal-tabs" id="ep-tabs-bar" style="margin-bottom:12px;">
          <button type="button" class="portal-tab active" id="ep-tab-info">ชื่อเล่น & ข้อมูล</button>
          <button type="button" class="portal-tab" id="ep-tab-sec">รหัสผ่าน & PIN</button>
        </div>

        <div id="ep-inline-alert" style="display:none; margin-bottom:10px; padding:9px 12px; border-radius:10px; font-size:0.78rem; font-weight:600; line-height:1.45;"></div>

        <div id="ep-pane-info" style="display:grid; gap:10px;">
          <div>
            <label style="color:var(--spore-cyan); font-weight:600;">ชื่อเล่น (แก้ไขได้)</label>
            <input type="text" id="ep-nickname" class="dungeon-input" maxlength="40" placeholder="เช่น น้องเห็ด, กัปตัน" value="${escapeAttr(profile.nickname || '')}" />
          </div>
          <div>
            <label style="color:var(--arcane-gold-light); font-weight:600;">ชื่อภาษาอังกฤษ (English Name)</label>
            <input type="text" id="ep-english-name" class="dungeon-input font-num" maxlength="60" placeholder="เช่น Somchai Jaidee" value="${escapeAttr(profile.english_name || '')}" />
          </div>
          <div style="background:rgba(7,10,16,0.62); border:1px solid var(--border-subtle); border-radius:12px; padding:10px 12px; display:grid; gap:6px; opacity:0.85;">
            <div style="font-size:0.72rem; color:#fcd34d;">* ข้อมูลทางการด้านล่างล็อกไว้เพื่อความถูกต้องของผลการเรียน (หากผิดพลาดกรุณาแจ้งครูผู้สอน)</div>
            <div><b>ชื่อ - สกุล:</b> ${escapeHtml(profile.full_name || '-')}</div>
            <div class="font-num"><b>ชั้น/ห้อง:</b> ${escapeHtml(profile.class_name || '-')} ${escapeHtml(profile.room || '')} &bull; <b>รหัสนักเรียน:</b> ${escapeHtml(profile.student_sid || '-')}</div>
          </div>
          <button type="button" class="btn-arcane" id="btn-save-ep-info" style="margin-top:4px;">บันทึกข้อมูล</button>
        </div>

        <div id="ep-pane-sec" style="display:none; gap:12px; max-height:52vh; overflow-y:auto;">
          <div style="background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; display:grid; gap:8px;">
            <b style="color:var(--spore-cyan);">เปลี่ยนรหัสผ่านเข้าสู่ระบบ</b>
            <div style="font-size:0.74rem; color:var(--text-secondary); text-align:center;">กรอก 2FA PIN เดิม 6 หลัก (เพื่อยืนยันตัวตน)</div>
            ${buildPinBoxesHtml('ep-pw-pin-boxes', true)}
            <input type="password" id="ep-pw-new1" class="dungeon-input" placeholder="รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)" />
            <input type="password" id="ep-pw-new2" class="dungeon-input" placeholder="ยืนยันรหัสผ่านใหม่อีกครั้ง" />
            <button type="button" class="btn-gold" id="btn-save-ep-pw">อัปเดตรหัสผ่านใหม่</button>
          </div>

          <div style="background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; display:grid; gap:8px;">
            <b style="color:#a78bfa;">เปลี่ยนรหัส 2FA PIN (6 หลัก)</b>
            <div style="font-size:0.74rem; color:var(--text-secondary); text-align:center;">PIN เดิม 6 หลัก</div>
            ${buildPinBoxesHtml('ep-pin-old-boxes', true)}
            <div style="font-size:0.74rem; color:#2dd4bf; text-align:center;">PIN ใหม่ 6 หลัก</div>
            ${buildPinBoxesHtml('ep-pin-new1-boxes', true)}
            <div style="font-size:0.74rem; color:#fcd34d; text-align:center;">ยืนยัน PIN ใหม่ 6 หลัก</div>
            ${buildPinBoxesHtml('ep-pin-new2-boxes', true)}
            <button type="button" class="btn-violet" id="btn-save-ep-pin">อัปเดตรหัส PIN ใหม่</button>
          </div>
        </div>
      </div>
    `,
    showConfirmButton: false,
    showCloseButton: true,
    didOpen: () => {
      const tabsBar = document.getElementById('ep-tabs-bar');
      const tInfo = document.getElementById('ep-tab-info');
      const tSec = document.getElementById('ep-tab-sec');
      const pInfo = document.getElementById('ep-pane-info');
      const pSec = document.getElementById('ep-pane-sec');
      const alertBox = document.getElementById('ep-inline-alert');

      const showInlineAlert = (msg, type = 'error') => {
        if (!alertBox) return;
        alertBox.textContent = msg;
        alertBox.style.display = 'block';
        if (type === 'success') {
          alertBox.style.background = 'rgba(16,185,129,0.16)';
          alertBox.style.border = '1px solid rgba(16,185,129,0.55)';
          alertBox.style.color = '#6ee7b7';
        } else {
          alertBox.style.background = 'rgba(239,68,68,0.16)';
          alertBox.style.border = '1px solid rgba(239,68,68,0.55)';
          alertBox.style.color = '#fca5a5';
        }
        alertBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
      const clearInlineAlert = () => {
        if (alertBox) alertBox.style.display = 'none';
      };
      const clearPinBoxes = (id) => {
        document.querySelectorAll(`#${id} .pin-digit-box`).forEach((inp) => { inp.value = ''; });
      };

      bindPinBoxEvents('ep-pw-pin-boxes');
      bindPinBoxEvents('ep-pin-old-boxes');
      bindPinBoxEvents('ep-pin-new1-boxes');
      bindPinBoxEvents('ep-pin-new2-boxes');

      tInfo.onclick = () => {
        clearInlineAlert();
        tInfo.classList.add('active'); tSec.classList.remove('active');
        tabsBar?.classList.remove('is-tab-2');
        pInfo.style.display = 'grid'; pSec.style.display = 'none';
      };
      tSec.onclick = () => {
        clearInlineAlert();
        tSec.classList.add('active'); tInfo.classList.remove('active');
        tabsBar?.classList.add('is-tab-2');
        pSec.style.display = 'grid'; pInfo.style.display = 'none';
      };

      document.getElementById('btn-save-ep-info').onclick = async (e) => {
        const btn = e.currentTarget;
        const nickname = document.getElementById('ep-nickname').value.trim();
        const englishName = document.getElementById('ep-english-name').value.trim();
        const oldTxt = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'กำลังบันทึก...';
        clearInlineAlert();
        try {
          const out = await updateOwnIdentity({ nickname, englishName });
          profile.nickname = out.nickname ?? nickname;
          profile.english_name = out.english_name ?? englishName;
          needsReload = true;
          showInlineAlert(out.message || 'บันทึกชื่อเล่นและชื่อภาษาอังกฤษเรียบร้อยแล้ว!', 'success');
        } catch (err) {
          showInlineAlert(err.message || 'บันทึกข้อมูลไม่สำเร็จ', 'error');
        } finally {
          btn.disabled = false;
          btn.textContent = oldTxt;
        }
      };

      document.getElementById('btn-save-ep-pw').onclick = async (e) => {
        const btn = e.currentTarget;
        const pin = readPinBoxesValue('ep-pw-pin-boxes');
        const p1 = document.getElementById('ep-pw-new1').value;
        const p2 = document.getElementById('ep-pw-new2').value;
        if (!/^\d{6}$/.test(pin)) return showInlineAlert('กรุณากรอก PIN เดิมให้ครบ 6 หลัก');
        if (p1.length < 6) return showInlineAlert('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
        if (p1 !== p2) return showInlineAlert('รหัสผ่านใหม่ทั้ง 2 ช่องไม่ตรงกัน');

        const oldTxt = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'กำลังอัปเดต...';
        clearInlineAlert();
        try {
          const out = await changeOwnPassword(pin, p1);
          clearPinBoxes('ep-pw-pin-boxes');
          document.getElementById('ep-pw-new1').value = '';
          document.getElementById('ep-pw-new2').value = '';
          showInlineAlert(out.message || 'เปลี่ยนรหัสผ่านเข้าสู่ระบบเรียบร้อยแล้ว!', 'success');
        } catch (err) {
          showInlineAlert(err.message || 'ไม่สามารถเปลี่ยนรหัสผ่านได้', 'error');
        } finally {
          btn.disabled = false;
          btn.textContent = oldTxt;
        }
      };

      document.getElementById('btn-save-ep-pin').onclick = async (e) => {
        const btn = e.currentTarget;
        const oldPin = readPinBoxesValue('ep-pin-old-boxes');
        const n1 = readPinBoxesValue('ep-pin-new1-boxes');
        const n2 = readPinBoxesValue('ep-pin-new2-boxes');
        if (!/^\d{6}$/.test(oldPin) || !/^\d{6}$/.test(n1)) return showInlineAlert('กรุณากรอกรหัส PIN ให้ครบ 6 หลัก');
        if (n1 !== n2) return showInlineAlert('PIN ใหม่ทั้ง 2 ช่องไม่ตรงกัน');

        const oldTxt = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'กำลังอัปเดต...';
        clearInlineAlert();
        try {
          const out = await changeOwnPin(oldPin, n1);
          clearPinBoxes('ep-pin-old-boxes');
          clearPinBoxes('ep-pin-new1-boxes');
          clearPinBoxes('ep-pin-new2-boxes');
          showInlineAlert(out.message || 'เปลี่ยนรหัส PIN 6 หลักเรียบร้อยแล้ว!', 'success');
        } catch (err) {
          showInlineAlert(err.message || 'ไม่สามารถเปลี่ยนรหัส PIN ได้', 'error');
        } finally {
          btn.disabled = false;
          btn.textContent = oldTxt;
        }
      };
    }
  });
  if (needsReload) onReload();
  return r;
}

async function openUpgradeStatsModal(maxPts, onReload) {
  const fields = [
    { id: 'upg-energy', label: 'พลังงาน (+1)', icon: 'zap', color: '#f59e0b' },
    { id: 'upg-knowledge', label: 'ความรู้ (+1)', icon: 'book-open', color: '#38bdf8' },
    { id: 'upg-happiness', label: 'ความสุข (+1)', icon: 'smile', color: '#10b981' },
    { id: 'upg-credit', label: 'เครดิต (+1)', icon: 'briefcase', color: '#a78bfa' },
    { id: 'upg-luck', label: 'โชค (+1)', icon: 'clover', color: '#2dd4bf' },
    { id: 'upg-money', label: 'แลกเงิน (1:1,000 MTB)', icon: 'coins', color: '#fcd34d', gold: true }
  ];

  const res = await Swal.fire({
    title: 'อัปเกรดสถานะ / แลกเงินสด',
    width: 'min(94vw, 470px)',
    html: `
      <div class="upgrade-stats-wrap">
        <div style="background:rgba(45,212,191,0.1); border:1px solid var(--border-arcane); padding:8px 12px; border-radius:10px; margin-bottom:10px; font-size:0.86rem;">
          พอยต์คงเหลือ: <b id="upg-avail" class="font-num" style="font-size:1.15rem; color:#10b981;">${maxPts}</b> พอยต์
        </div>
        <div class="upgrade-stats-grid">
          ${fields.map((f) => `
            <div class="upgrade-stat-box" style="${f.gold ? 'border-color:rgba(245,158,11,0.45);' : ''}">
              <label style="${f.gold ? 'color:#fcd34d;' : ''}"><span style="color:${f.color};">${iconHtml(f.icon, 13)}</span> ${f.label}</label>
              <input type="number" id="${f.id}" class="dungeon-input font-num" min="0" value="0" />
            </div>
          `).join('')}
        </div>
        <div id="upg-warning" style="color:#ef4444; font-size:0.8rem; margin-top:8px; display:none; font-weight:600;">พอยต์ไม่เพียงพอ! กรุณาลดจำนวนลง</div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'ยืนยันอัปเกรด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => {
      refreshIcons();
      const ids = fields.map((f) => f.id);
      const clampAndRecalc = (changedId = null) => {
        if (changedId) {
          const changedEl = document.getElementById(changedId);
          let val = Math.floor(Number(changedEl.value) || 0);
          if (val < 0) val = 0;
          const othersSum = ids.reduce((acc, id) => {
            if (id === changedId) return acc;
            return acc + Math.max(0, Math.floor(Number(document.getElementById(id).value) || 0));
          }, 0);
          const maxForThis = Math.max(0, maxPts - othersSum);
          if (val > maxForThis) val = maxForThis;
          changedEl.value = String(val);
        }

        const sum = ids.reduce((acc, id) => acc + Math.max(0, Math.floor(Number(document.getElementById(id).value) || 0)), 0);
        const rem = Math.max(0, maxPts - sum);

        ids.forEach((id) => {
          const inp = document.getElementById(id);
          const cur = Math.max(0, Math.floor(Number(inp.value) || 0));
          inp.max = String(cur + rem);
        });

        const availEl = document.getElementById('upg-avail');
        const warnEl = document.getElementById('upg-warning');
        availEl.textContent = rem;
        availEl.style.color = rem === 0 ? '#f59e0b' : '#10b981';
        warnEl.style.display = 'none';
        Swal.getConfirmButton().disabled = sum <= 0 || sum > maxPts;
      };

      ids.forEach((id) => document.getElementById(id).addEventListener('input', () => clampAndRecalc(id)));
      clampAndRecalc();
      setTimeout(() => clampAndRecalc(), 30);
    },
    preConfirm: () => {
      const payload = {
        energy: Number(document.getElementById('upg-energy').value) || 0,
        knowledge: Number(document.getElementById('upg-knowledge').value) || 0,
        happiness: Number(document.getElementById('upg-happiness').value) || 0,
        credit: Number(document.getElementById('upg-credit').value) || 0,
        luck: Number(document.getElementById('upg-luck').value) || 0,
        moneyPts: Number(document.getElementById('upg-money').value) || 0
      };
      const total = payload.energy + payload.knowledge + payload.happiness + payload.credit + payload.luck + payload.moneyPts;
      if (total <= 0) { Swal.showValidationMessage('กรุณาระบุอย่างน้อย 1 แต้ม'); return false; }
      if (total > maxPts) { Swal.showValidationMessage('พอยต์ไม่เพียงพอ'); return false; }
      return payload;
    }
  });

  if (!res.isConfirmed) return;
  document.getElementById('global-loader').style.display = 'flex';
  try {
    const out = await upgradeStats(res.value);
    document.getElementById('global-loader').style.display = 'none';
    await Swal.fire('สำเร็จ', out.message, 'success');
    onReload();
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ผิดพลาด', err.message, 'error');
  }
}