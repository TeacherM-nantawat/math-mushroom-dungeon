import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { ACTIVE_ACHIEVEMENTS_LIST, DEFERRED_ACHIEVEMENTS_REPORT } from '../../services/titlesConfig.js';
import { uploadStudentProfilePic, upgradeStats, syncAndEquipTitle } from '../../services/rpgService.js';
import { updateOwnProfile, changeOwnPin, changeOwnPassword } from '../../services/authService.js';

let newsTimer = null;

export function renderStudentHomeTab(containerEl, { profile, rpg, news, latestEvents = [], stocks = [], onReload }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const rawAvatar = String(profile.profile_pic_url || '').trim();
  const avMatch = rawAvatar.match(/\/d\/([a-zA-Z0-9_-]+)/) || rawAvatar.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  const avatarSrc = (avMatch && (rawAvatar.includes('drive.google.com') || rawAvatar.includes('lh3.google')))
    ? `https://drive.google.com/thumbnail?id=${avMatch[1]}&sz=w600`
    : (rawAvatar || 'https://placehold.co/150x150/141d2e/2dd4bf?text=MUSH');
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

        <h3 style="font-size:1.15rem; color:#fff; margin-bottom:6px;">${profile.full_name}</h3>

        <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
          <button id="btn-open-titles" class="badge-arcane badge-gold" style="cursor:pointer; padding:6px 12px;">
            ${iconHtml('medal', 14)} <span id="home-title-text">${rpg.equipped_title || 'ยังไม่มีฉายา'}</span>
          </button>
          <span class="badge-arcane badge-cyan">${iconHtml('briefcase', 13)} ${rpg.career_name || 'นักเดินทางฝึกหัด'}</span>
          <button id="btn-edit-own-profile" class="badge-arcane badge-violet" style="cursor:pointer; padding:6px 12px;">
            ${iconHtml('user-cog', 14)} แก้ไขข้อมูล / รหัสผ่าน / PIN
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
    const valText = n.amount_display ? `: <b style="color:var(--arcane-gold-light);" class="font-num">${n.amount_display}</b> ${n.unit || ''}` : '';
    const detText = n.detail ? ` <span style="color:var(--text-secondary);">| ${n.detail}</span>` : '';
    tickerSlides.push(`<span class="badge-arcane badge-gold" style="padding:2px 8px; font-size:0.68rem; margin-right:6px;">ประกาศ</span><b>${n.title}</b>${valText}${detText}`);
  });

  // 2. เหตุการณ์โลกล่าสุด (สูงสุด 2 เหตุการณ์ล่าสุด)
  (latestEvents || []).slice(0, 2).forEach((ev) => {
    const eff = formatEventSummary(ev);
    tickerSlides.push(`<span class="badge-arcane badge-violet" style="padding:2px 8px; font-size:0.68rem; margin-right:6px;">เหตุการณ์โลก</span><b>${ev.title}</b>${eff ? `: <b style="color:var(--arcane-gold-light);" class="font-num">${eff}</b>` : ''} <span style="color:var(--text-secondary);">| ${ev.description}</span>`);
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
            <b>${n.title}</b> ${n.amount_display ? `<b style="color:var(--arcane-gold-light);" class="font-num">${n.amount_display} ${n.unit || ''}</b>` : ''}
            ${n.detail ? `<div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">${n.detail}</div>` : ''}
          </div>
        `).join('');

    const evHtml = (latestEvents || []).length === 0
      ? '<p style="color:var(--text-muted); font-size:0.82rem;">ยังไม่มีเหตุการณ์โลกเกิดขึ้น</p>'
      : latestEvents.map((ev) => `
          <div style="background:rgba(7,10,16,0.65); border-left:3px solid #8b5cf6; padding:8px 12px; border-radius:8px; margin-bottom:6px; font-size:0.84rem;">
            <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <b style="color:#fff;">${ev.title}</b>
              <span class="font-num" style="font-size:0.74rem; color:#fcd34d;">${formatEventSummary(ev)}</span>
            </div>
            <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">${ev.description}</div>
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

  // Upload Avatar to Google Drive
  const fileInput = document.getElementById('input-avatar-file');
  document.getElementById('btn-change-avatar').onclick = () => fileInput.click();
  fileInput.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) return Swal.fire('ไฟล์ใหญ่เกินไป', 'จำกัดขนาดภาพไม่เกิน 3MB', 'warning');

    const reader = new FileReader();
    reader.onload = async (evt) => {
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const newUrl = await uploadStudentProfilePic(profile.id, profile.member_id, evt.target.result, file.type);
        profile.profile_pic_url = newUrl;
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire({ icon: 'success', title: 'อัปเดตโปรไฟล์สำเร็จ', timer: 1400, showConfirmButton: false });
        onReload();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('อัปโหลดไม่สำเร็จ', err.message, 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  // เปิดหน้าแก้ไขข้อมูลส่วนตัว / รหัสผ่าน / PIN
  document.getElementById('btn-edit-own-profile').onclick = () => openEditProfileModal(profile, onReload);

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
             ${isUnlocked && !isEquipped ? `data-equip-title="${t.name}"` : ''}>
          <div style="width:40px; height:40px; border-radius:10px; background:rgba(245,158,11,0.12); color:${isUnlocked ? '#fcd34d' : '#64748b'}; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
            ${iconHtml(showIcon, 20)}
          </div>
          <div style="flex:1; text-align:left;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <b style="color:${isUnlocked ? '#fff' : '#94a3b8'}; font-size:0.9rem;">${showName}</b>
              ${isUnlocked ? `<span class="badge-arcane badge-gold font-num">${Number(t.rewardCash || 0).toLocaleString()} MTB</span>` : ''}
            </div>
            <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:2px;">${showDesc}</div>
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

async function openEditProfileModal(profile, onReload) {
  const classes = ['ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6', 'อื่น ๆ'];
  const r = await Swal.fire({
    title: 'ตั้งค่าโปรไฟล์ & ความปลอดภัย',
    html: `
      <div style="text-align:left; font-size:0.82rem;">
        <div class="portal-tabs" style="margin-bottom:14px;">
          <button type="button" class="portal-tab active" id="ep-tab-info">ข้อมูลส่วนตัว</button>
          <button type="button" class="portal-tab" id="ep-tab-sec">รหัสผ่าน & PIN</button>
        </div>

        <div id="ep-pane-info" style="display:grid; gap:10px;">
          <div>
            <label style="color:var(--text-secondary);">ชื่อ - นามสกุล</label>
            <input type="text" id="ep-name" class="dungeon-input" value="${profile.full_name || ''}" />
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <div>
              <label style="color:var(--text-secondary);">ระดับชั้น</label>
              <select id="ep-class" class="dungeon-input">
                ${classes.map((c) => `<option value="${c}" ${profile.class_name === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="color:var(--text-secondary);">ห้อง</label>
              <input type="text" id="ep-room" class="dungeon-input" value="${profile.room || ''}" />
            </div>
          </div>
          <div>
            <label style="color:var(--text-secondary);">เลขประจำตัวนักเรียน</label>
            <input type="text" id="ep-sid" class="dungeon-input font-num" value="${profile.student_sid || ''}" />
          </div>
          <button type="button" class="btn-arcane" id="btn-save-ep-info" style="margin-top:6px;">บันทึกข้อมูลส่วนตัว</button>
        </div>

        <div id="ep-pane-sec" style="display:none; gap:12px;">
          <div style="background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; display:grid; gap:8px;">
            <b style="color:var(--spore-cyan);">เปลี่ยนรหัสผ่านเข้าสู่ระบบ</b>
            <input type="password" inputmode="numeric" maxlength="6" id="ep-pw-pin" class="dungeon-input font-num" placeholder="กรอก 2FA PIN เดิม 6 หลัก (เพื่อยืนยัน)" />
            <input type="password" id="ep-pw-new1" class="dungeon-input" placeholder="รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)" />
            <input type="password" id="ep-pw-new2" class="dungeon-input" placeholder="ยืนยันรหัสผ่านใหม่อีกครั้ง" />
            <button type="button" class="btn-gold" id="btn-save-ep-pw">อัปเดตรหัสผ่านใหม่</button>
          </div>

          <div style="background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; display:grid; gap:8px;">
            <b style="color:#a78bfa;">เปลี่ยนรหัส 2FA PIN (6 หลัก)</b>
            <input type="password" inputmode="numeric" maxlength="6" id="ep-pin-old" class="dungeon-input font-num" placeholder="PIN เดิม 6 หลัก" />
            <input type="password" inputmode="numeric" maxlength="6" id="ep-pin-new1" class="dungeon-input font-num" placeholder="PIN ใหม่ 6 หลัก" />
            <input type="password" inputmode="numeric" maxlength="6" id="ep-pin-new2" class="dungeon-input font-num" placeholder="ยืนยัน PIN ใหม่ 6 หลัก" />
            <button type="button" class="btn-violet" id="btn-save-ep-pin">อัปเดตรหัส PIN ใหม่</button>
          </div>
        </div>
      </div>
    `,
    showConfirmButton: false,
    showCloseButton: true,
    didOpen: () => {
      const tInfo = document.getElementById('ep-tab-info');
      const tSec = document.getElementById('ep-tab-sec');
      const pInfo = document.getElementById('ep-pane-info');
      const pSec = document.getElementById('ep-pane-sec');

      tInfo.onclick = () => {
        tInfo.classList.add('active'); tSec.classList.remove('active');
        pInfo.style.display = 'grid'; pSec.style.display = 'none';
      };
      tSec.onclick = () => {
        tSec.classList.add('active'); tInfo.classList.remove('active');
        pSec.style.display = 'grid'; pInfo.style.display = 'none';
      };

      document.getElementById('btn-save-ep-info').onclick = async () => {
        const fullName = document.getElementById('ep-name').value.trim();
        const className = document.getElementById('ep-class').value;
        const room = document.getElementById('ep-room').value.trim();
        const studentSid = document.getElementById('ep-sid').value.trim();
        if (!fullName) return Swal.showValidationMessage('กรุณากรอกชื่อ-นามสกุล');
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const out = await updateOwnProfile({ fullName, className, room, studentSid });
          profile.full_name = fullName;
          profile.class_name = className;
          profile.room = room;
          profile.student_sid = studentSid;
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('สำเร็จ', out.message, 'success');
          onReload();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ผิดพลาด', err.message, 'error');
        }
      };

      document.getElementById('btn-save-ep-pw').onclick = async () => {
        const pin = document.getElementById('ep-pw-pin').value.trim();
        const p1 = document.getElementById('ep-pw-new1').value;
        const p2 = document.getElementById('ep-pw-new2').value;
        if (!/^\d{6}$/.test(pin)) return Swal.showValidationMessage('กรุณากรอก PIN เดิม 6 หลัก');
        if (p1.length < 6) return Swal.showValidationMessage('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
        if (p1 !== p2) return Swal.showValidationMessage('รหัสผ่านใหม่ทั้ง 2 ช่องไม่ตรงกัน');
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const out = await changeOwnPassword(pin, p1);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('สำเร็จ', out.message, 'success');
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ผิดพลาด', err.message, 'error');
        }
      };

      document.getElementById('btn-save-ep-pin').onclick = async () => {
        const oldPin = document.getElementById('ep-pin-old').value.trim();
        const n1 = document.getElementById('ep-pin-new1').value.trim();
        const n2 = document.getElementById('ep-pin-new2').value.trim();
        if (!/^\d{6}$/.test(oldPin) || !/^\d{6}$/.test(n1)) return Swal.showValidationMessage('รหัส PIN ต้องเป็นตัวเลข 6 หลัก');
        if (n1 !== n2) return Swal.showValidationMessage('PIN ใหม่ทั้ง 2 ช่องไม่ตรงกัน');
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const out = await changeOwnPin(oldPin, n1);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('สำเร็จ', out.message, 'success');
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ผิดพลาด', err.message, 'error');
        }
      };
    }
  });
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