import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { ACTIVE_ACHIEVEMENTS_LIST, DEFERRED_ACHIEVEMENTS_REPORT } from '../../services/titlesConfig.js';
import { uploadStudentProfilePic, upgradeStats, syncAndEquipTitle, getMyAcademicArchives } from '../../services/rpgService.js';
import { updateOwnIdentity, changeOwnPin, changeOwnPassword } from '../../services/authService.js';
import { normalizeDriveImageUrl } from '../../lib/driveUtils.js';
import { prepareUploadPayload } from '../../lib/imageUtils.js';
import { buildPinBoxesHtml, bindPinBoxEvents, readPinBoxesValue } from '../../lib/pinBoxUtils.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';

let newsTimer = null;

export function renderStudentHomeTab(containerEl, { profile, rpg, news, latestEvents = [], stocks = [], onReload }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const avatarSrc = normalizeDriveImageUrl(profile.profile_pic_url, 600, true) || 'https://placehold.co/150x150/141d2e/2dd4bf?text=MUSH';
  const availPts = Number(rpg.available_points || 0);

  containerEl.innerHTML = `
    <div class="fade-in">
      <!-- การ์ดโปรไฟล์ & สเตตัส 5 ค่า -->
      <div class="dungeon-panel" style="text-align:center; margin-bottom:18px; position:relative; overflow:hidden;">
        <div style="position:absolute; top:0; left:0; right:0; height:84px; background:linear-gradient(135deg, rgba(45,212,191,0.16), rgba(139,92,246,0.18)); border-bottom:1px solid var(--border-arcane);"></div>

        <div style="position:relative; z-index:2; width:104px; height:104px; margin:10px auto 12px;">
          <img id="stu-profile-img" src="${avatarSrc}" alt="Avatar" referrerpolicy="no-referrer"
               onerror="this.onerror=null; this.src='https://placehold.co/150x150/141d2e/2dd4bf?text=MUSH';"
               style="width:100%; height:100%; border-radius:50%; object-fit:cover; border:3px solid var(--spore-cyan); box-shadow:var(--glow-cyan); cursor:zoom-in;" />
          <button id="btn-change-avatar" title="เปลี่ยนรูปโปรไฟล์"
                  style="position:absolute; bottom:0; right:0; width:34px; height:34px; border-radius:50%; border:2px solid #0f1623; background:var(--arcane-gold); color:#1f1100; cursor:pointer; display:flex; align-items:center; justify-content:center;">
            ${iconHtml('camera', 16)}
          </button>
          <input type="file" id="input-avatar-file" accept="image/*" style="display:none;" />
        </div>

        <h3 style="font-size:1.15rem; color:#fff; margin-bottom:4px;">
          ${escapeHtml(profile.full_name)}
          ${profile.nickname ? `<span style="color:var(--spore-cyan); font-weight:500;">(${escapeHtml(profile.nickname)})</span>` : ''}
        </h3>
        ${profile.english_name ? `<div class="font-num" style="font-size:0.84rem; color:var(--arcane-gold-light); margin-bottom:6px;">${escapeHtml(profile.english_name)}</div>` : ''}

        <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
          <button id="btn-open-titles" class="badge-arcane badge-gold" style="cursor:pointer; padding:6px 12px;">
            ${iconHtml('medal', 14)} <span id="home-title-text">${escapeHtml(rpg.equipped_title || 'ยังไม่มีฉายา')}</span>
          </button>
          <span class="badge-arcane badge-cyan">${iconHtml('briefcase', 13)} ${escapeHtml(rpg.career_name || 'นักเดินทางฝึกหัด')}</span>
          <button id="btn-edit-own-profile" class="badge-arcane badge-violet" style="cursor:pointer; padding:6px 12px;">
            ${iconHtml('user-cog', 14)} ชื่อเล่น / ชื่ออังกฤษ / รหัส / PIN
          </button>
          <button id="btn-view-my-archives" class="badge-arcane badge-cyan" style="cursor:pointer; padding:6px 12px;">
            ${iconHtml('award', 14)} เกียรติประวัติเทอมก่อน
          </button>
        </div>

        <!-- กริด 5 สเตตัส -->
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap:10px; margin-top:16px;">
          <div class="stat-tile"><span style="color:#f59e0b;">${iconHtml('zap', 20)}</span><span class="stat-name">พลังงาน</span><strong class="font-num">${fmt(rpg.energy)}</strong></div>
          <div class="stat-tile"><span style="color:#38bdf8;">${iconHtml('brain', 20)}</span><span class="stat-name">ความรู้</span><strong class="font-num">${fmt(rpg.knowledge)}</strong></div>
          <div class="stat-tile"><span style="color:#10b981;">${iconHtml('smile', 20)}</span><span class="stat-name">ความสุข</span><strong class="font-num">${fmt(rpg.happiness)}</strong></div>
          <div class="stat-tile"><span style="color:#a78bfa;">${iconHtml('briefcase', 20)}</span><span class="stat-name">ความน่าเชื่อถือ</span><strong class="font-num">${fmt(rpg.credit)}</strong></div>
          <div class="stat-tile"><span style="color:#2dd4bf;">${iconHtml('clover', 20)}</span><span class="stat-name">โชค</span><strong class="font-num">${fmt(rpg.luck)}</strong></div>
        </div>

        <button id="btn-upgrade-stats" class="${availPts > 0 ? 'btn-gold' : 'btn-ghost'}" style="width:100%; margin-top:16px;" ${availPts <= 0 ? 'disabled' : ''}>
          ${iconHtml('arrow-up-right', 16)} อัปเกรดสถานะ / แลกเงิน (พอยต์คงเหลือ: ${availPts})
        </button>
      </div>

      <!-- แถบข่าวสาร (News Ticker: ประกาศครู + เหตุการณ์โลก + ความเคลื่อนไหวตลาดหุ้น) -->
      <div id="home-news-banner" class="dungeon-panel" title="คลิกเพื่อดูข่าวสาร เหตุการณ์โลก และราคาหุ้นทั้งหมด"
           style="padding:14px 18px; margin-bottom:18px; border-color:var(--border-gold); background:linear-gradient(135deg, rgba(245,158,11,0.12), rgba(18,26,41,0.9)); display:flex; align-items:center; gap:12px; cursor:pointer;">
        <span style="color:var(--arcane-gold-light); flex-shrink:0;">${iconHtml('megaphone', 20)}</span>
        <div id="home-news-slot" style="flex:1; min-width:0; font-size:0.88rem; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          ไม่มีประกาศสถานการณ์ปัจจุบัน
        </div>
        <span style="color:var(--text-secondary); flex-shrink:0; display:inline-flex; align-items:center; gap:3px; font-size:0.74rem;">
          ดูทั้งหมด ${iconHtml('chevron-right', 15)}
        </span>
      </div>

      <!-- ภาพรวมความมั่งคั่ง -->
      <div class="dungeon-panel">
        <h3 style="font-size:1rem; color:var(--spore-cyan); margin-bottom:14px; display:flex; align-items:center; gap:8px;">
          ${iconHtml('wallet', 18)} ภาพรวมความมั่งคั่ง & รายการหักรายสัปดาห์
        </h3>

        <div class="wealth-grid" style="margin-bottom:12px;">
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
  `;

  refreshIcons();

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

  if (tickerSlides.length > 0) {
    let idx = 0;
    newsSlot.innerHTML = tickerSlides[0];
    if (tickerSlides.length > 1) {
      newsTimer = setInterval(() => {
        if (!document.body.contains(newsSlot)) {
          clearInterval(newsTimer);
          return;
        }
        idx = (idx + 1) % tickerSlides.length;
        newsSlot.innerHTML = tickerSlides[idx];
      }, 4200);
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

  // เปิดหน้าแก้ไขชื่อเล่น / รหัสผ่าน / PIN และดูประวัติสิ้นเทอม
  document.getElementById('btn-edit-own-profile').onclick = () => openEditProfileModal(profile, onReload);
  document.getElementById('btn-view-my-archives').onclick = () => openMyArchivesModal(profile);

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
    { id: 'upg-knowledge', label: 'ความรู้ (+1)', icon: 'brain', color: '#38bdf8' },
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