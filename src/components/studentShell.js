import Swal from 'sweetalert2';
import { supabase } from '../lib/supabaseClient.js';
import { iconHtml, refreshIcons } from '../lib/icons.js';
import { normalizeDriveImageUrl } from '../lib/driveUtils.js';
import { escapeHtml } from '../lib/sanitize.js';
import { showArcaneToast } from '../lib/toastUtils.js';
import { getScreenNotificationStatus, enableScreenNotifications, syncPushSubscriptionIfGranted } from '../lib/pushNotifications.js';
import { setAmbientWorldMode } from '../main.js';
import { logoutUser, onSessionReset } from '../services/authService.js';
import { checkAutoSchedules, getStudentDashboardBundle, getUserNotifications, markNotificationsRead } from '../services/rpgService.js';
import { renderStudentHomeTab } from './student/studentHomeTab.js';
import { renderStudentAcademicTab } from './student/studentAcademicTab.js';
import { renderStudentCareerTab } from './student/studentCareerTab.js';
import { renderStudentFinanceTab } from './student/studentFinanceTab.js';
import { renderStudentInvestTab } from './student/studentInvestTab.js';
import { renderStudentLuckTab } from './student/studentLuckTab.js';
import { renderStudentRankTab } from './student/studentRankTab.js';
import { mountQuickActionFab, checkAndHealNegativeStats, refreshQuickFabBadge } from './student/studentQuickModals.js';
import { renderMathTcgModule } from './tcg/tcgHubView.js';
import { isSfxMuted, toggleSfxMuted, syncAllSfxButtons, isBgmMuted, toggleBgmMuted, syncAllBgmButtons, setBgmTrack } from '../lib/soundFx.js';
import { maybeShowRealWorldOnboarding } from './student/onboardingGuide.js';

let activeStudentTab = 'home';
let negativeCheckedThisSession = false;
let studentRealtimeChannel = null;

function cleanupStudentRealtime() {
  if (studentRealtimeChannel) {
    supabase.removeChannel(studentRealtimeChannel);
    studentRealtimeChannel = null;
  }
}

onSessionReset(() => {
  activeStudentTab = 'home';
  negativeCheckedThisSession = false;
  cleanupStudentRealtime();
});

export async function renderStudentShell(rootEl, profile, onLogout) {
  cleanupStudentRealtime();
  // ตรวจรอบอัตโนมัติ (สุ่มหุ้น พุธ/อาทิตย์ และ สรุปสัปดาห์ ศุกร์ 17:00)
  await checkAutoSchedules();
  const bundle = await getStudentDashboardBundle(profile.id);
  const showAcademic = profile.use_academic !== false;
  if (!showAcademic && activeStudentTab === 'academic') activeStudentTab = 'home';

  const availPtsTop = Number(bundle.rpg?.available_points || 0);
  rootEl.innerHTML = `
    <div class="app-container fade-in">
      <header class="dungeon-panel tavern-topbar top-bar">
        <div style="display:flex; align-items:center; gap:12px;">
          <div class="tavern-avatar-ring">
            ${(() => {
              const safeSrc = normalizeDriveImageUrl(profile.profile_pic_url, 400, true);
              return safeSrc
                ? `<img src="${safeSrc}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;"
                        onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                   <span style="display:none; align-items:center; justify-content:center;">${iconHtml('shield', 24)}</span>`
                : iconHtml('shield', 24);
            })()}
          </div>
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h2 style="font-size:1.08rem; color:#fef9c3;">${escapeHtml(profile.full_name)}</h2>
              <span class="badge-arcane badge-gold font-num">${escapeHtml(profile.member_id)}</span>
            </div>
            <div style="font-size:0.78rem; color:#d6c3a5; margin-top:2px;">
              ${escapeHtml(profile.class_name)} ${escapeHtml(profile.room || '')} &bull; สัปดาห์ที่ <b class="font-num" style="color:#fcd34d;">${Number(bundle.settings.current_week)}</b>
            </div>
          </div>
        </div>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <span class="tavern-pts-pill" title="พอยต์อัปเกรดคงเหลือ">
            ${iconHtml('gem', 14)} ${availPtsTop} PTS
          </span>
          <button class="btn-ghost" id="btn-stu-sfx" data-sfx-toggle="1" title="เปิด/ปิดเสียงเอฟเฟกต์" style="padding:8px 11px;">
            ${iconHtml(isSfxMuted() ? 'volume-x' : 'volume-2', 15)}
          </button>
          <button class="btn-ghost" id="btn-stu-bgm" data-bgm-toggle="1" data-bgm-size="15" title="เปิด/ปิดเพลงคลอ" style="padding:8px 11px;">
            ${iconHtml(isBgmMuted() ? 'volume-x' : 'music', 15)}
          </button>
          <button class="btn-ghost" id="btn-stu-notifs" title="การแจ้งเตือน" style="position:relative;">
            ${iconHtml('bell', 15)}
            <span id="stu-notif-badge" class="font-num" style="display:none; position:absolute; top:-5px; right:-5px; min-width:18px; height:18px; padding:0 4px; border-radius:999px; background:#ef4444; color:#fff; font-size:0.66rem; font-weight:700; align-items:center; justify-content:center;">0</span>
          </button>
          <button class="btn-ghost" id="btn-stu-refresh" title="ซิงก์ข้อมูลล่าสุด">${iconHtml('refresh-cw', 15)}</button>
          <button class="btn-danger-outline" id="btn-student-logout">${iconHtml('log-out', 15)} ออก</button>
        </div>
      </header>

      <!-- Desktop/iPad Tavern Nav Bar -->
      <nav class="nav-pills-scroll desktop-nav-pills tavern-nav-pills" id="student-nav-pills">
        ${(() => {
          const navPic = (img, lucide, sz) => `
            <img src="/ui/${img}.png" alt="" class="nav-custom-img" style="width:${sz + 5}px; height:${sz + 5}px;"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
            <span style="display:none; align-items:center; justify-content:center;">${iconHtml(lucide, sz)}</span>
          `;
          return `
            <button class="nav-pill-btn" data-stutab="home">${navPic('nav-home', 'home', 15)} หน้าแรก</button>
            ${showAcademic ? `<button class="nav-pill-btn" data-stutab="academic">${navPic('nav-academic', 'scroll-text', 15)} ภารกิจ/เรียน</button>` : ''}
            <button class="nav-pill-btn" data-stutab="career">${navPic('nav-career', 'briefcase', 15)} อาชีพ</button>
            <button class="nav-pill-btn" data-stutab="finance">${navPic('nav-finance', 'landmark', 15)} การเงิน</button>
            <button class="nav-pill-btn" data-stutab="invest">${navPic('nav-invest', 'trending-up', 15)} หุ้น & เมือง</button>
            <button class="nav-pill-btn" data-stutab="luck">${navPic('nav-luck', 'sparkles', 15)} เสี่ยงโชค</button>
            <button class="nav-pill-btn" data-stutab="rank">${navPic('nav-rank', 'trophy', 15)} จัดอันดับ</button>
            <button class="nav-pill-btn" data-stutab="tcg">${navPic('nav-world', 'swords', 15)} Math World</button>
          `;
        })()}
      </nav>

      <!-- Main Tab Viewport -->
      <div id="student-tab-viewport"></div>

    </div>

    <!-- Mobile Sticky Tavern Bottom Navigation -->
    <nav class="mobile-bottom-nav tavern-mobile-nav" id="student-mobile-nav">
      ${(() => {
        const mobPic = (img, lucide, sz) => `
          <img src="/ui/${img}.png" alt="" class="nav-custom-img" style="width:${sz + 6}px; height:${sz + 6}px;"
               onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
          <span style="display:none; align-items:center; justify-content:center;">${iconHtml(lucide, sz)}</span>
        `;
        return `
          <button data-stutab="home">${mobPic('nav-home', 'home', 18)}<span>หน้าแรก</span></button>
          ${showAcademic ? `<button data-stutab="academic">${mobPic('nav-academic', 'scroll-text', 18)}<span>ภารกิจ</span></button>` : ''}
          <button data-stutab="career">${mobPic('nav-career', 'briefcase', 18)}<span>อาชีพ</span></button>
          <button data-stutab="finance">${mobPic('nav-finance', 'landmark', 18)}<span>การเงิน</span></button>
          <button data-stutab="invest">${mobPic('nav-invest', 'trending-up', 18)}<span>หุ้น/เมือง</span></button>
          <button data-stutab="luck">${mobPic('nav-luck', 'sparkles', 18)}<span>เสี่ยงโชค</span></button>
          <button data-stutab="rank">${mobPic('nav-rank', 'trophy', 18)}<span>อันดับ</span></button>
          <button data-stutab="tcg" style="color:#fcd34d;">${mobPic('nav-world', 'swords', 18)}<span>World</span></button>
        `;
      })()}
    </nav>
  `;

  refreshIcons();

  const reloadAll = () => renderStudentShell(rootEl, profile, onLogout);

  mountQuickActionFab({
    profile,
    rpg: bundle.rpg,
    checkin: bundle.checkin,
    onReload: reloadAll
  });

  let notifList = await getUserNotifications(profile.id);
  const syncNotifBadge = () => {
    const badgeEl = document.getElementById('stu-notif-badge');
    if (!badgeEl) return;
    const unread = notifList.filter((n) => !n.is_read).length;
    badgeEl.style.display = unread > 0 ? 'inline-flex' : 'none';
    badgeEl.textContent = unread > 99 ? '99+' : String(unread);
  };
  syncNotifBadge();
  syncPushSubscriptionIfGranted();

  document.getElementById('btn-stu-notifs').onclick = async () => {
    const unreadIds = notifList.filter((n) => !n.is_read).map((n) => n.id);
    const htmlList = notifList.length === 0
      ? '<p style="color:var(--text-muted); padding:20px; text-align:center;">ยังไม่มีการแจ้งเตือนในขณะนี้</p>'
      : notifList.map((n) => `
          <div style="text-align:left; padding:10px 12px; border-radius:10px; background:rgba(7,10,16,0.72); border:1px solid ${n.is_read ? 'var(--border-subtle)' : 'var(--border-arcane)'}; margin-bottom:7px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <b style="color:${n.category === 'error' ? '#fca5a5' : (n.category === 'warning' ? '#fcd34d' : '#2dd4bf')}; font-size:0.84rem;">${escapeHtml(n.title)}</b>
              <span class="font-num" style="font-size:0.68rem; color:var(--text-muted);">${new Date(n.created_at).toLocaleString('th-TH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div style="font-size:0.78rem; color:#cbd5e1; margin-top:3px;">${escapeHtml(n.body)}</div>
          </div>
        `).join('');

    if (unreadIds.length > 0) {
      notifList = notifList.map((n) => ({ ...n, is_read: true }));
      syncNotifBadge();
      markNotificationsRead(unreadIds);
    }

    const pushSt = getScreenNotificationStatus();
    const pushBannerHtml = pushSt === 'granted'
      ? `<div style="margin-bottom:10px; padding:8px 12px; border-radius:10px; background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.4); color:#6ee7b7; font-size:0.78rem; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
           <span>เปิดแจ้งเตือนขึ้นหน้าจอเรียบร้อยแล้ว ✓</span>
           <button type="button" class="btn-ghost" id="btn-enable-screen-push" style="padding:4px 10px; font-size:0.72rem;">ซิงก์เครื่องใหม่</button>
         </div>`
      : `<div style="margin-bottom:10px; padding:8px 12px; border-radius:10px; background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.4); display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
           <span style="font-size:0.76rem; color:#fde047;">รับแจ้งเตือนเด้งขึ้นหน้าจอแบบ IG/FB เมื่อมีข่าวหรือตรวจงาน</span>
           <button type="button" class="btn-gold" id="btn-enable-screen-push" style="padding:5px 11px; font-size:0.74rem;">เปิดแจ้งเตือนขึ้นหน้าจอ</button>
         </div>`;

    await Swal.fire({
      title: 'ศูนย์แจ้งเตือน (Notifications)',
      html: `${pushBannerHtml}<div style="max-height:50vh; overflow-y:auto; padding-right:4px;">${htmlList}</div>`,
      confirmButtonText: 'ปิด',
      confirmButtonColor: '#2dd4bf',
      didOpen: () => {
        document.getElementById('btn-enable-screen-push')?.addEventListener('click', async () => {
          try {
            await enableScreenNotifications();
            Swal.close();
          } catch (err) {
            Swal.showValidationMessage(err.message);
          }
        });
      }
    });
  };

  // Realtime: ฟังการแจ้งเตือนใหม่ + ตรวจการถูกระงับบัญชีทันทีระหว่างออนไลน์
  studentRealtimeChannel = supabase
    .channel(`stu_rt_${profile.id}_${Date.now()}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${profile.id}` },
      (payload) => {
        if (!payload.new) return;
        notifList.unshift(payload.new);
        syncNotifBadge();
        refreshQuickFabBadge();
        showArcaneToast({
          title: payload.new.title,
          text: payload.new.body,
          icon: payload.new.category || 'info'
        });
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${profile.id}` },
      async (payload) => {
        if (payload.new?.status === 'suspended') {
          cleanupStudentRealtime();
          document.body.classList.remove('tcg-immersive-mode');
          setAmbientWorldMode('real');
          document.getElementById('quick-fab-root')?.remove();
          await logoutUser();
          await Swal.fire({
            icon: 'error',
            title: 'บัญชีถูกระงับการใช้งาน',
            text: 'ครูผู้สอนได้ระงับบัญชีนี้ชั่วคราว กรุณาติดต่อครูผู้สอน'
          });
          onLogout();
        }
      }
    )
    .subscribe();

  const sfxBtn = document.getElementById('btn-stu-sfx');
  if (sfxBtn) {
    sfxBtn.onclick = () => {
      const muted = toggleSfxMuted();
      sfxBtn.innerHTML = iconHtml(muted ? 'volume-x' : 'volume-2', 15);
      refreshIcons();
      syncAllSfxButtons();
    };
    syncAllSfxButtons();
  }

  const bgmBtn = document.getElementById('btn-stu-bgm');
  if (bgmBtn) {
    bgmBtn.onclick = () => {
      toggleBgmMuted();
      syncAllBgmButtons();
    };
    syncAllBgmButtons();
  }

  document.getElementById('btn-stu-refresh').onclick = reloadAll;
  document.getElementById('btn-student-logout').onclick = async () => {
    document.body.classList.remove('tcg-immersive-mode');
    setAmbientWorldMode('real');
    setBgmTrack('none');
    document.getElementById('quick-fab-root')?.remove();
    await logoutUser();
    onLogout();
  };

  const viewport = document.getElementById('student-tab-viewport');

  const switchStuTab = (tabName) => {
    activeStudentTab = tabName;
    document.body.classList.toggle('tcg-immersive-mode', tabName === 'tcg');
    if (tabName !== 'tcg') document.body.classList.remove('tcg-in-battle');
    setAmbientWorldMode(tabName === 'tcg' ? 'mathworld' : 'real');
    if (tabName !== 'tcg') setBgmTrack('real');
    document.querySelectorAll('[data-stutab]').forEach((b) => b.classList.toggle('active', b.dataset.stutab === tabName));
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (tabName === 'home') renderStudentHomeTab(viewport, { profile, rpg: bundle.rpg, news: bundle.news, latestEvents: bundle.latestEvents, stocks: bundle.stocks, checkin: bundle.checkin, scores: bundle.scores, onReload: reloadAll, onSwitchTab: switchStuTab });
    else if (tabName === 'academic') renderStudentAcademicTab(viewport, { profile, scores: bundle.scores, checkin: bundle.checkin, rpg: bundle.rpg, onReload: reloadAll, onSwitchTab: switchStuTab });
    else if (tabName === 'career') renderStudentCareerTab(viewport, { rpg: bundle.rpg, onReload: reloadAll });
    else if (tabName === 'finance') renderStudentFinanceTab(viewport, { profile, rpg: bundle.rpg, onReload: reloadAll, onSwitchTab: switchStuTab });
    else if (tabName === 'invest') renderStudentInvestTab(viewport, { profile, rpg: bundle.rpg, onReload: reloadAll });
    else if (tabName === 'luck') renderStudentLuckTab(viewport, { profile, rpg: bundle.rpg, onReload: reloadAll });
    else if (tabName === 'rank') renderStudentRankTab(viewport, { profile, rpg: bundle.rpg, onSwitchTab: switchStuTab });
    else if (tabName === 'tcg') {
      renderMathTcgModule(viewport, {
        profile,
        rpg: bundle.rpg,
        onReload: reloadAll,
        onExitTcg: () => switchStuTab('home')
      });
    }
  };

  document.querySelectorAll('[data-stutab]').forEach((btn) => {
    btn.onclick = () => switchStuTab(btn.dataset.stutab);
  });

  switchStuTab(activeStudentTab);

  if (!negativeCheckedThisSession) {
    negativeCheckedThisSession = true;
    setTimeout(async () => {
      await checkAndHealNegativeStats(reloadAll);
      if (!Swal.isVisible()) {
        await maybeShowRealWorldOnboarding(profile, showAcademic);
      }
    }, 650);
  }
}