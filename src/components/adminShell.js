import Swal from 'sweetalert2';
import { supabase } from '../lib/supabaseClient.js';
import { iconHtml, refreshIcons } from '../lib/icons.js';
import {
  logoutUser, onSessionReset, fetchPendingRegistrations, approveRegistrationRequest, rejectRegistrationRequest,
  fetchPendingPasswordResets, adminResetStudentPassword, adminResolvePasswordReset
} from '../services/authService.js';
import { checkAutoSchedules, getUserNotifications, markNotificationsRead } from '../services/rpgService.js';
import { getAdminFullBundle, adminSetUseAcademic, adminSetTestAccount, adminUpdateStudentProfile, adminSetUserStatus, adminGetAuditLogs } from '../services/adminService.js';
import { renderAdminCsvPanel } from './adminCsvPanel.js';
import {
  renderAdminDashboardTab, renderAdminTrackingTab, renderAdminStudentsTab,
  renderAdminBankTab, renderAdminMarketTab, renderAdminLottoTab,
  renderAdminWeeklyTab, renderAdminProgressTab
} from './admin/adminClassroomTabs.js';
import { renderAdminTcgTab } from './admin/adminTcgTab.js';
import { renderAdminCampaignsAndGiftTab } from './admin/adminEventGiftTab.js';
import { escapeHtml, escapeAttr } from '../lib/sanitize.js';
import { withLoader } from '../lib/uiHelpers.js';
import { showArcaneToast } from '../lib/toastUtils.js';
import { getScreenNotificationStatus, enableScreenNotifications, syncPushSubscriptionIfGranted } from '../lib/pushNotifications.js';

let activeAdminTab = 'dashboard';
let adminRealtimeChannel = null;

function cleanupAdminRealtime() {
  if (adminRealtimeChannel) {
    supabase.removeChannel(adminRealtimeChannel);
    adminRealtimeChannel = null;
  }
}

onSessionReset(() => {
  activeAdminTab = 'dashboard';
  cleanupAdminRealtime();
});

const ADMIN_MENU_GROUPS = [
  {
    group: 'ห้องเรียน & นักเรียน',
    items: [
      { id: 'dashboard', icon: 'pie-chart', label: 'ภาพรวมห้องเรียน' },
      { id: 'tracking', icon: 'list-checks', label: 'ติดตาม & ตรวจงาน', badgeKey: 'sub' },
      { id: 'students', icon: 'users', label: 'จัดการนักเรียน' }
    ]
  },
  {
    group: 'เศรษฐกิจ & กิจกรรม',
    items: [
      { id: 'bank', icon: 'landmark', label: 'ธนาคารกลาง', badgeKey: 'loan' },
      { id: 'market', icon: 'trending-up', label: 'ตลาดหุ้น 8 ตัว & ข่าว' },
      { id: 'lotto', icon: 'ticket', label: 'กองสลากห้องเรียน' },
      { id: 'events', icon: 'gift', label: 'แคมเปญ & ของขวัญ', gold: true },
      { id: 'weekly', icon: 'calendar-clock', label: 'สรุปรายสัปดาห์' }
    ]
  },
  {
    group: 'วิเคราะห์ & ระบบ',
    items: [
      { id: 'progress', icon: 'line-chart', label: 'กราฟพัฒนาการ' },
      { id: 'registrations', icon: 'user-plus', label: 'คำขอสมัคร & บัญชี', badgeKey: 'reg' },
      { id: 'csv', icon: 'file-spreadsheet', label: 'นำเข้า / Export CSV' },
      { id: 'audit', icon: 'shield-alert', label: 'ประวัติผู้ดูแล (Audit)' },
      { id: 'tcg-lock', icon: 'swords', label: 'จัดการ Math TCG', gold: true }
    ]
  }
];

export async function renderAdminShell(rootEl, profile, onLogout) {
  cleanupAdminRealtime();
  await checkAutoSchedules();
  const [bundle, regCountRes, pwrCountRes] = await Promise.all([
    getAdminFullBundle(),
    supabase.from('registration_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('password_reset_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending')
  ]);

  const counts = {
    sub: bundle.pendingSubmissions?.length || 0,
    loan: bundle.pendingLoans?.length || 0,
    reg: (regCountRes?.count || 0) + (pwrCountRes?.count || 0)
  };
  const totalAlerts = counts.sub + counts.loan + counts.reg;

  const findLabel = (tabId) => {
    for (const g of ADMIN_MENU_GROUPS) {
      const found = g.items.find((it) => it.id === tabId);
      if (found) return found.label;
    }
    return 'ภาพรวมห้องเรียน';
  };

  const renderBadge = (key) => {
    const n = counts[key] || 0;
    if (n <= 0) return '';
    const cls = key === 'reg' ? 'badge-danger' : (key === 'sub' ? 'badge-gold' : 'badge-cyan');
    return `<span class="adm-side-badge ${cls} font-num">${n}</span>`;
  };

  const sidebarGroupsHtml = ADMIN_MENU_GROUPS.map((g) => `
    <div class="adm-side-group">
      <div class="adm-side-group-title">${g.group}</div>
      ${g.items.map((it) => `
        <button type="button" class="adm-side-btn ${it.gold ? 'is-gold' : ''}" data-tab="${it.id}">
          <span class="adm-side-btn-left">
            <span class="adm-side-ico">${iconHtml(it.icon, 15)}</span>
            <span>${it.label}</span>
          </span>
          ${it.badgeKey ? renderBadge(it.badgeKey) : ''}
        </button>
      `).join('')}
    </div>
  `).join('');

  const wfFund = Number(bundle.settings.welfare_fund || 0);
  const wfGoal = Math.max(1, Number(bundle.settings.welfare_goal || 500000));
  const wfPct = Math.min(100, Math.round((wfFund / wfGoal) * 100));

  rootEl.innerHTML = `
    <div class="app-container admin-app-container" id="admin-app-root">
      <div id="admin-drawer-backdrop" class="admin-drawer-backdrop"></div>

      <header class="dungeon-panel dungeon-panel-gold tavern-topbar tavern-ornate top-bar adm-dm-topbar">
        <div style="display:flex; align-items:center; gap:12px; min-width:0;">
          <div class="adm-dm-crest" style="width:50px; height:50px; flex-shrink:0; overflow:hidden; display:flex; align-items:center; justify-content:center;">
            <img src="/ui/admin-crest.png" alt="Dungeon Master"
                 style="width:100%; height:100%; max-width:44px; max-height:44px; object-fit:contain; display:block;"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
            <span style="display:none; align-items:center; justify-content:center; color:var(--arcane-gold-light);">${iconHtml('crown', 26)}</span>
          </div>
          <div style="min-width:0;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h2 style="font-size:clamp(0.98rem, 2.2vw, 1.18rem); font-family:var(--font-display); color:#fef9c3; letter-spacing:0.6px;">DUNGEON MASTER CONSOLE</h2>
              <span class="badge-arcane badge-gold">ADMIN</span>
            </div>
            <p style="font-size:0.78rem; color:#d6c3a5; margin-top:2px;">
              ${escapeHtml(profile.full_name)} &bull; <span class="font-num">${escapeHtml(profile.member_id)}</span> &bull; <b style="color:#fcd34d;" class="font-num">Week ${Number(bundle.settings.current_week)}</b>
            </p>
          </div>
        </div>

        <div class="adm-top-right">
          <div class="adm-top-alerts font-num">
            ${counts.sub > 0 ? `<button type="button" class="adm-top-alert-chip is-gold" data-adm-jump="tracking" title="ไปตรวจงาน">${iconHtml('inbox', 13)} งาน <b>${counts.sub}</b></button>` : ''}
            ${counts.loan > 0 ? `<button type="button" class="adm-top-alert-chip is-cyan" data-adm-jump="bank" title="ไปอนุมัติเงินกู้">${iconHtml('landmark', 13)} กู้ <b>${counts.loan}</b></button>` : ''}
            ${counts.reg > 0 ? `<button type="button" class="adm-top-alert-chip is-red" data-adm-jump="registrations" title="ไปดูคำขอบัญชี">${iconHtml('user-plus', 13)} บัญชี <b>${counts.reg}</b></button>` : ''}
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <button class="btn-ghost" id="btn-adm-notifs" title="การแจ้งเตือนฝั่งครู" style="position:relative;">
              ${iconHtml('bell', 15)}
              <span id="adm-notif-badge" class="font-num" style="display:none; position:absolute; top:-5px; right:-5px; min-width:18px; height:18px; padding:0 4px; border-radius:999px; background:#ef4444; color:#fff; font-size:0.66rem; font-weight:700; align-items:center; justify-content:center;">0</span>
            </button>
            <button class="btn-ghost" id="btn-adm-refresh" title="รีเฟรชข้อมูล">${iconHtml('refresh-cw', 15)}</button>
            <button class="btn-danger-outline" id="btn-admin-logout">${iconHtml('log-out', 15)} ออกจากระบบ</button>
          </div>
        </div>
      </header>

      <!-- แถบเปิดเมนูด้านข้างสำหรับมือถือ / แท็บเล็ต -->
      <div class="admin-mobile-bar tavern-ornate">
        <button type="button" class="btn-tavern-gold admin-drawer-toggle-btn" id="btn-open-adm-drawer">
          ${iconHtml('menu', 18)}
          <span>เมนูผู้ดูแล</span>
          ${totalAlerts > 0 ? `<span class="adm-side-badge badge-danger font-num" style="background:#dc2626; color:#fff; border:1px solid #fecaca;">${totalAlerts}</span>` : ''}
        </button>
        <div class="admin-current-tab-pill">
          <span style="color:var(--text-muted); font-size:0.72rem;">หน้า:</span>
          <b id="adm-current-tab-label" style="color:#fcd34d; font-size:0.82rem;">${findLabel(activeAdminTab)}</b>
        </div>
      </div>

      <div class="admin-layout-grid">
        <!-- แถบเมนูด้านข้าง (PC = เต็มกรอบซ้ายมือ / มือถือ = เลื่อนเปิดจากด้านข้าง) -->
        <aside id="admin-sidebar" class="dungeon-panel tavern-admin-sidebar tavern-ornate admin-sidebar">
          <div class="admin-sidebar-inner">
            <div class="admin-sidebar-head">
              <span style="font-weight:700; color:var(--arcane-gold-light); display:flex; align-items:center; gap:6px; font-size:0.9rem;">
                ${iconHtml('compass', 17)} เมนูควบคุมระบบ
              </span>
              <button type="button" class="btn-ghost admin-drawer-close-btn" id="btn-close-adm-drawer" style="padding:5px 8px;">
                ${iconHtml('x', 16)}
              </button>
            </div>

            <!-- ป้ายสถานะห้องเรียนจิ๋วบน Sidebar -->
            <div class="adm-side-status-plaque font-num">
              <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.72rem;">
                <span style="color:#fde68a; font-weight:700;">WEEK ${Number(bundle.settings.current_week)}</span>
                <span style="color:#5eead4;">นักเรียน ${bundle.students.length} คน</span>
              </div>
              <div class="adm-side-wf-bar" title="กองทุนสวัสดิการ ${wfPct}%">
                <span style="width:${wfPct}%;"></span>
              </div>
              <div style="font-size:0.65rem; color:#94a3b8; display:flex; justify-content:space-between;">
                <span>กองทุนสวัสดิการ</span>
                <b style="color:#fcd34d;">${wfPct}%</b>
              </div>
            </div>

            ${sidebarGroupsHtml}
          </div>
        </aside>

        <main class="admin-main-area">
          <div id="admin-tab-body" class="fade-in"></div>
        </main>
      </div>
    </div>
  `;

  refreshIcons();

  const reloadAdmin = () => renderAdminShell(rootEl, profile, onLogout);

  let admNotifList = await getUserNotifications(profile.id);
  const syncAdmNotifBadge = () => {
    const badgeEl = document.getElementById('adm-notif-badge');
    if (!badgeEl) return;
    const unread = admNotifList.filter((n) => !n.is_read).length;
    badgeEl.style.display = unread > 0 ? 'inline-flex' : 'none';
    badgeEl.textContent = unread > 99 ? '99+' : String(unread);
  };
  syncAdmNotifBadge();
  syncPushSubscriptionIfGranted();

  document.getElementById('btn-adm-notifs').onclick = async () => {
    const unreadIds = admNotifList.filter((n) => !n.is_read).map((n) => n.id);
    const htmlList = admNotifList.length === 0
      ? '<p style="color:var(--text-muted); padding:20px; text-align:center;">ยังไม่มีการแจ้งเตือนในขณะนี้</p>'
      : admNotifList.map((n) => `
          <div style="text-align:left; padding:10px 12px; border-radius:10px; background:rgba(7,10,16,0.72); border:1px solid ${n.is_read ? 'var(--border-subtle)' : 'var(--border-gold)'}; margin-bottom:7px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <b style="color:${n.category === 'error' ? '#fca5a5' : (n.category === 'warning' ? '#fcd34d' : '#2dd4bf')}; font-size:0.84rem;">${escapeHtml(n.title)}</b>
              <span class="font-num" style="font-size:0.68rem; color:var(--text-muted);">${new Date(n.created_at).toLocaleString('th-TH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div style="font-size:0.78rem; color:#cbd5e1; margin-top:3px;">${escapeHtml(n.body)}</div>
          </div>
        `).join('');

    if (unreadIds.length > 0) {
      admNotifList = admNotifList.map((n) => ({ ...n, is_read: true }));
      syncAdmNotifBadge();
      markNotificationsRead(unreadIds);
    }

    const pushSt = getScreenNotificationStatus();
    const pushBannerHtml = pushSt === 'granted'
      ? `<div style="margin-bottom:10px; padding:8px 12px; border-radius:10px; background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.4); color:#6ee7b7; font-size:0.78rem; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
           <span>เปิดแจ้งเตือนขึ้นหน้าจอเรียบร้อยแล้ว ✓</span>
           <button type="button" class="btn-ghost" id="btn-adm-enable-push" style="padding:4px 10px; font-size:0.72rem;">ซิงก์เครื่องใหม่</button>
         </div>`
      : `<div style="margin-bottom:10px; padding:8px 12px; border-radius:10px; background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.4); display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
           <span style="font-size:0.76rem; color:#fde047;">รับแจ้งเตือนเด้งขึ้นหน้าจอเมื่อนักเรียนส่งงาน ขอกู้ หรือสมัครใหม่</span>
           <button type="button" class="btn-gold" id="btn-adm-enable-push" style="padding:5px 11px; font-size:0.74rem;">เปิดแจ้งเตือนขึ้นหน้าจอ</button>
         </div>`;

    await Swal.fire({
      title: 'ศูนย์แจ้งเตือนผู้ดูแล (Admin Notifications)',
      html: `${pushBannerHtml}<div style="max-height:50vh; overflow-y:auto; padding-right:4px;">${htmlList}</div>`,
      confirmButtonText: 'ปิด',
      confirmButtonColor: '#2dd4bf',
      didOpen: () => {
        document.getElementById('btn-adm-enable-push')?.addEventListener('click', async () => {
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

  adminRealtimeChannel = supabase
    .channel(`adm_rt_${profile.id}_${Date.now()}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${profile.id}` },
      (payload) => {
        if (!payload.new) return;
        admNotifList.unshift(payload.new);
        syncAdmNotifBadge();
        showArcaneToast({
          title: payload.new.title,
          text: payload.new.body,
          icon: payload.new.category || 'info'
        });
      }
    )
    .subscribe();

  document.getElementById('btn-adm-refresh').onclick = reloadAdmin;
  document.getElementById('btn-admin-logout').onclick = async () => {
    cleanupAdminRealtime();
    await logoutUser();
    onLogout();
  };

  const appRoot = document.getElementById('admin-app-root');
  const sidebar = document.getElementById('admin-sidebar');
  const backdrop = document.getElementById('admin-drawer-backdrop');
  const openDrawer = () => {
    appRoot?.classList.add('drawer-is-open');
    sidebar.classList.add('open');
    backdrop.classList.add('open');
  };
  const closeDrawer = () => {
    appRoot?.classList.remove('drawer-is-open');
    sidebar.classList.remove('open');
    backdrop.classList.remove('open');
  };

  document.getElementById('btn-open-adm-drawer').onclick = openDrawer;
  document.getElementById('btn-close-adm-drawer').onclick = closeDrawer;
  backdrop.onclick = closeDrawer;

  const tabBody = document.getElementById('admin-tab-body');
  const navBtns = document.querySelectorAll('#admin-sidebar [data-tab]');
  const curTabLabelEl = document.getElementById('adm-current-tab-label');

  const switchTab = (tabName) => {
    activeAdminTab = tabName;
    navBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    if (curTabLabelEl) curTabLabelEl.textContent = findLabel(tabName);
    closeDrawer(); // พับเก็บแถบด้านข้างอัตโนมัติบนมือถือ
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (tabName === 'dashboard') renderAdminDashboardTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'tracking') renderAdminTrackingTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'students') renderAdminStudentsTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'bank') renderAdminBankTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'market') renderAdminMarketTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'lotto') renderAdminLottoTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'events') renderAdminCampaignsAndGiftTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'weekly') renderAdminWeeklyTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'progress') renderAdminProgressTab(tabBody, bundle);
    else if (tabName === 'registrations') renderRegistrationsTab(tabBody);
    else if (tabName === 'csv') renderAdminCsvPanel(tabBody);
    else if (tabName === 'audit') renderAdminAuditTab(tabBody);
    else {
      renderAdminTcgTab(tabBody, bundle, reloadAdmin);
    }
  };

  navBtns.forEach((btn) => { btn.onclick = () => switchTab(btn.dataset.tab); });
  rootEl.querySelectorAll('[data-adm-jump]').forEach((btn) => {
    btn.onclick = () => switchTab(btn.dataset.admJump);
  });
  switchTab(activeAdminTab);
}

async function renderRegistrationsTab(containerEl) {
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดคำขอสมัคร...</p></div>`;
  try {
    const [reqs, pwrReqs, membersRes] = await Promise.all([
      fetchPendingRegistrations(),
      fetchPendingPasswordResets(),
      supabase.from('profiles').select('id, member_id, email, student_sid, full_name, nickname, english_name, class_name, room, role, status, has_pin, use_academic, is_test_account').order('created_at', { ascending: false })
    ]);
    const members = membersRes.data || [];
    const distinctClasses = [...new Set(members.map((m) => m.class_name).filter(Boolean))].sort();

    const reqRowsHtml = reqs.length === 0
      ? `<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">ไม่มีคำขอสมัครใหม่</td></tr>`
      : reqs.map((r) => `
          <tr>
            <td class="font-num" style="color:var(--spore-cyan);">${escapeHtml(r.provisional_member_id)}</td>
            <td><b>${escapeHtml(r.full_name)}</b><br><span style="font-size:0.75rem; color:var(--text-secondary);">SID: ${escapeHtml(r.student_sid)}</span></td>
            <td>${escapeHtml(r.class_name)} ${r.room ? `(${escapeHtml(r.room)})` : ''}</td>
            <td class="font-num">${escapeHtml(r.email)}</td>
            <td style="font-size:0.8rem;">${escapeHtml(r.note || '-')}</td>
            <td>
              <button class="btn-arcane" style="padding:5px 10px; font-size:0.75rem;" data-approve="${escapeAttr(r.id)}">อนุมัติ & ส่งเมล</button>
              <button class="btn-danger-outline" style="padding:5px 8px; font-size:0.75rem;" data-reject="${escapeAttr(r.id)}">ปฏิเสธ</button>
            </td>
          </tr>
        `).join('');

    const pwrRowsHtml = pwrReqs.length === 0
      ? `<tr><td colspan="5" style="text-align:center; padding:16px; color:var(--text-muted);">ไม่มีคำขอรีเซ็ตรหัสผ่าน</td></tr>`
      : pwrReqs.map((pr) => `
          <tr>
            <td class="font-num" style="color:var(--arcane-gold-light);">${escapeHtml(pr.member_id || '-')}</td>
            <td><b>${escapeHtml(pr.full_name || '-')}</b><br><span class="font-num" style="font-size:0.74rem; color:var(--text-secondary);">${escapeHtml(pr.email || '-')}</span></td>
            <td style="font-size:0.78rem;">${escapeHtml(pr.note || '-')}</td>
            <td class="font-num" style="font-size:0.74rem;">${new Date(pr.created_at).toLocaleString('th-TH')}</td>
            <td>
              <div style="display:flex; gap:5px; flex-wrap:wrap;">
                ${pr.matched_user_id ? `<button class="btn-gold" style="padding:5px 10px; font-size:0.74rem;" data-pwr-reset="${escapeAttr(pr.id)}" data-uid="${escapeAttr(pr.matched_user_id)}" data-email="${escapeAttr(pr.email)}" data-mid="${escapeAttr(pr.member_id)}" data-name="${escapeAttr(pr.full_name)}">ตั้งรหัสใหม่ & ส่งเมล</button>` : '<span class="badge-arcane badge-danger">ไม่พบบัญชีในระบบ</span>'}
                <button class="btn-ghost" style="padding:5px 9px; font-size:0.72rem;" data-pwr-done="${escapeAttr(pr.id)}">ปิดคำขอ</button>
              </div>
            </td>
          </tr>
        `).join('');

    containerEl.innerHTML = `
      <div class="dungeon-panel fade-in" style="margin-bottom:18px; border-color:rgba(245,158,11,0.4);">
        <h3 style="color:var(--arcane-gold-light); margin-bottom:12px;">คำขอรีเซ็ตรหัสผ่าน (ลืมรหัสผ่าน) (${pwrReqs.length})</h3>
        <div style="overflow-x:auto;"><table class="dungeon-table"><thead><tr><th>Member ID</th><th>ชื่อ / อีเมล</th><th>ข้อความ</th><th>เวลาแจ้ง</th><th>จัดการ</th></tr></thead><tbody>${pwrRowsHtml}</tbody></table></div>
      </div>
      <div class="dungeon-panel fade-in" style="margin-bottom:18px;">
        <h3 style="color:var(--spore-cyan); margin-bottom:12px;">คำขอสมัครสมาชิกใหม่ (${reqs.length})</h3>
        <div style="overflow-x:auto;"><table class="dungeon-table"><thead><tr><th>Member ID</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>อีเมล</th><th>หมายเหตุ</th><th>จัดการ</th></tr></thead><tbody>${reqRowsHtml}</tbody></table></div>
      </div>
      <div class="dungeon-panel fade-in">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
          <h3 style="color:var(--arcane-gold-light);">จัดการสมาชิกทั้งหมด (<span id="adm-mem-count">${members.length}</span> / ${members.length})</h3>
          <div class="admin-ctrl-row" style="display:flex; gap:8px; flex-wrap:wrap;">
            <input type="text" id="adm-mem-search" class="dungeon-input" style="width:190px; padding:7px 12px;" placeholder="ค้นหาชื่อ / รหัส / อีเมล..." />
            <select id="adm-mem-cls" class="dungeon-input" style="width:auto; padding:7px 12px;">
              <option value="all">ทุกชั้นเรียน</option>
              ${distinctClasses.map((c) => `<option value="${c}">${c}</option>`).join('')}
            </select>
            <select id="adm-mem-status" class="dungeon-input" style="width:auto; padding:7px 12px;">
              <option value="all">ทุกสถานะ</option>
              <option value="active">ใช้งานปกติ</option>
              <option value="suspended">ถูกระงับบัญชี</option>
            </select>
          </div>
        </div>
        <div style="overflow-x:auto;"><table class="dungeon-table"><thead><tr><th>Member ID</th><th>ชื่อ-สกุล / ชื่อเล่น</th><th>ชั้น</th><th>อีเมล</th><th>บทบาท</th><th>จัดการ & 2FA</th></tr></thead><tbody id="adm-mem-tbody"></tbody></table></div>
      </div>
    `;
    refreshIcons();

    const bindMemberRowActions = () => {
      containerEl.querySelectorAll('[data-reset-pin]').forEach((btn) => {
        btn.onclick = async () => {
          const c = await Swal.fire({
            icon: 'warning',
            title: `รีเซ็ต PIN ของ ${btn.dataset.name}?`,
            text: 'นักเรียนจะต้องตั้งรหัส PIN 6 หลักใหม่ในการเข้าสู่ระบบครั้งถัดไป',
            showCancelButton: true,
            confirmButtonText: 'ยืนยันรีเซ็ต'
          });
          if (!c.isConfirmed) return;
          const { data } = await supabase.rpc('admin_reset_user_pin', { p_target_uid: btn.dataset.resetPin });
          Swal.fire(data?.status === 'success' ? 'สำเร็จ' : 'ผิดพลาด', data?.message, data?.status === 'success' ? 'success' : 'error');
          renderRegistrationsTab(containerEl);
        };
      });

      containerEl.querySelectorAll('[data-toggle-acad]').forEach((btn) => {
        btn.onclick = async () => {
          const nextVal = btn.dataset.cur !== 'true';
          try {
            const data = await adminSetUseAcademic(btn.dataset.toggleAcad, nextVal);
            Swal.fire({ icon: 'success', title: 'อัปเดตแล้ว', text: data?.message, timer: 1400, showConfirmButton: false });
            renderRegistrationsTab(containerEl);
          } catch (err) {
            Swal.fire('ผิดพลาด', err.message, 'error');
          }
        };
      });

      containerEl.querySelectorAll('[data-toggle-test]').forEach((btn) => {
        btn.onclick = async () => {
          const nextVal = btn.dataset.curTest !== 'true';
          try {
            const data = await adminSetTestAccount(btn.dataset.toggleTest, nextVal);
            Swal.fire({ icon: 'success', title: 'อัปเดตแล้ว', text: data?.message, timer: 1400, showConfirmButton: false });
            renderRegistrationsTab(containerEl);
          } catch (err) {
            Swal.fire('ผิดพลาด', err.message, 'error');
          }
        };
      });

      const openAdminPasswordResetDialog = async ({ targetUserId, requestId = null, email = '', memberId = '', fullName = '' }) => {
        const defaultPass = 'Math' + Math.floor(100000 + Math.random() * 900000);
        const r = await Swal.fire({
          title: `ตั้งรหัสผ่านใหม่: ${fullName || memberId}`,
          html: `
            <div style="text-align:left; font-size:0.82rem; display:grid; gap:8px;">
              <div>อีเมลปลายทาง: <b class="font-num" style="color:#2dd4bf;">${escapeHtml(email || '-')}</b></div>
              <div><label>กำหนดรหัสผ่านใหม่ (อย่างน้อย 6 ตัว):</label><input type="text" id="arp-newpass" class="dungeon-input font-num" value="${defaultPass}" /></div>
              <label style="display:flex; align-items:center; gap:7px; cursor:pointer;">
                <input type="checkbox" id="arp-send-mail" ${email ? 'checked' : ''} />
                <span>ส่งรหัสผ่านใหม่เข้าอีเมลนักเรียนอัตโนมัติ</span>
              </label>
            </div>
          `,
          showCancelButton: true,
          confirmButtonText: 'ยืนยันเปลี่ยนรหัสผ่าน',
          confirmButtonColor: '#f59e0b',
          preConfirm: () => {
            const p = document.getElementById('arp-newpass').value.trim();
            if (p.length < 6) { Swal.showValidationMessage('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'); return false; }
            return { p, sendMail: document.getElementById('arp-send-mail').checked };
          }
        });
        if (!r.isConfirmed) return;
        try {
          const res = await withLoader(() => adminResetStudentPassword({
            targetUserId,
            newPassword: r.value.p,
            requestId,
            email: r.value.sendMail ? email : '',
            memberId
          }));
          await Swal.fire(
            'เปลี่ยนรหัสผ่านสำเร็จ!',
            `รหัสผ่านใหม่คือ: <b class="font-num">${escapeHtml(r.value.p)}</b>${res.mailStatus === 'skipped' ? ' (ระบบบันทึกแล้ว กรุณาแจ้งรหัสให้นักเรียนด้วยตนเอง)' : ' และส่งเข้าอีเมลนักเรียนแล้ว!'}`,
            'success'
          );
          renderRegistrationsTab(containerEl);
        } catch (err) {
          Swal.fire('ผิดพลาด', err.message, 'error');
        }
      };

      containerEl.querySelectorAll('[data-pwr-reset]').forEach((btn) => {
        btn.onclick = () => openAdminPasswordResetDialog({
          targetUserId: btn.dataset.uid,
          requestId: btn.dataset.pwrReset,
          email: btn.dataset.email,
          memberId: btn.dataset.mid,
          fullName: btn.dataset.name
        });
      });

      containerEl.querySelectorAll('[data-pwr-done]').forEach((btn) => {
        btn.onclick = async () => {
          await adminResolvePasswordReset(btn.dataset.pwrDone, 'resolved');
          renderRegistrationsTab(containerEl);
        };
      });

      containerEl.querySelectorAll('[data-reset-pass-uid]').forEach((btn) => {
        btn.onclick = () => openAdminPasswordResetDialog({
          targetUserId: btn.dataset.resetPassUid,
          email: btn.dataset.email,
          memberId: btn.dataset.mid,
          fullName: btn.dataset.name
        });
      });

      containerEl.querySelectorAll('[data-edit-member]').forEach((btn) => {
        btn.onclick = async () => {
          const m = members.find((x) => x.id === btn.dataset.editMember);
          if (!m) return;
          const r = await Swal.fire({
            title: `แก้ไขข้อมูล: ${escapeHtml(m.member_id)}`,
            html: `
              <div style="text-align:left; display:grid; gap:8px; font-size:0.82rem;">
                <div><label>ชื่อ-สกุล</label><input type="text" id="em-name" class="dungeon-input" value="${escapeAttr(m.full_name || '')}" /></div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                  <div><label>ชั้น</label><input type="text" id="em-cls" class="dungeon-input" value="${escapeAttr(m.class_name || '')}" /></div>
                  <div><label>ห้อง</label><input type="text" id="em-room" class="dungeon-input" value="${escapeAttr(m.room || '')}" /></div>
                </div>
                <div><label>รหัสนักเรียน (SID)</label><input type="text" id="em-sid" class="dungeon-input font-num" value="${escapeAttr(m.student_sid || '')}" /></div>
              </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'บันทึก',
            preConfirm: () => ({
              userId: m.id,
              fullName: document.getElementById('em-name').value.trim(),
              className: document.getElementById('em-cls').value.trim(),
              room: document.getElementById('em-room').value.trim(),
              studentSid: document.getElementById('em-sid').value.trim()
            })
          });
          if (!r.isConfirmed) return;
          try {
            await adminUpdateStudentProfile(r.value);
            Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', timer: 1200, showConfirmButton: false });
            renderRegistrationsTab(containerEl);
          } catch (err) { Swal.fire('ผิดพลาด', err.message, 'error'); }
        };
      });

      containerEl.querySelectorAll('[data-toggle-status]').forEach((btn) => {
        btn.onclick = async () => {
          const nextStatus = btn.dataset.curStatus === 'suspended' ? 'active' : 'suspended';
          const c = await Swal.fire({
            icon: 'warning',
            title: nextStatus === 'suspended' ? 'ยืนยันระงับบัญชีนี้?' : 'ปลดระงับบัญชีนี้?',
            text: nextStatus === 'suspended' ? 'หากนักเรียนออนไลน์อยู่ ระบบจะดีดออกจากระบบทันที' : '',
            showCancelButton: true
          });
          if (!c.isConfirmed) return;
          try {
            const res = await adminSetUserStatus(btn.dataset.toggleStatus, nextStatus);
            Swal.fire({ icon: 'success', title: res.message, timer: 1300, showConfirmButton: false });
            renderRegistrationsTab(containerEl);
          } catch (err) { Swal.fire('ผิดพลาด', err.message, 'error'); }
        };
      });
    };

    const renderMemberRows = () => {
      const q = (document.getElementById('adm-mem-search')?.value || '').trim().toLowerCase();
      const cls = document.getElementById('adm-mem-cls')?.value || 'all';
      const st = document.getElementById('adm-mem-status')?.value || 'all';

      const filtered = members.filter((m) => {
        if (cls !== 'all' && m.class_name !== cls) return false;
        const curSt = m.status || 'active';
        if (st !== 'all' && curSt !== st) return false;
        if (q) {
          const hit = String(m.full_name || '').toLowerCase().includes(q)
            || String(m.nickname || '').toLowerCase().includes(q)
            || String(m.member_id || '').toLowerCase().includes(q)
            || String(m.student_sid || '').toLowerCase().includes(q)
            || String(m.email || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      });

      document.getElementById('adm-mem-count').textContent = String(filtered.length);
      document.getElementById('adm-mem-tbody').innerHTML = filtered.map((m) => `
        <tr style="${m.status === 'suspended' ? 'opacity:0.65;' : ''}">
          <td class="font-num" style="color:var(--arcane-gold-light);">${escapeHtml(m.member_id)}</td>
          <td>
            <b>${escapeHtml(m.full_name)}</b>
            ${m.nickname ? `<span style="color:var(--spore-cyan); font-size:0.78rem;">(${escapeHtml(m.nickname)})</span>` : ''}
            ${m.student_sid ? `<div class="font-num" style="font-size:0.7rem; color:var(--text-muted);">SID: ${escapeHtml(m.student_sid)}</div>` : ''}
          </td>
          <td>${escapeHtml(m.class_name)} ${escapeHtml(m.room || '')}</td>
          <td class="font-num" style="font-size:0.78rem;">${escapeHtml(m.email)}</td>
          <td>
            ${escapeHtml(m.role)}
            ${m.status === 'suspended' ? '<span class="badge-arcane badge-danger" style="margin-left:4px;">ระงับ</span>' : ''}
            ${m.role === 'student' ? `<br><button class="badge-arcane ${m.use_academic !== false ? 'badge-cyan' : 'badge-gold'}" style="cursor:pointer; margin-top:3px;" data-toggle-acad="${escapeAttr(m.id)}" data-cur="${m.use_academic !== false}">${m.use_academic !== false ? 'ใช้ผลการเรียน' : 'ไม่ใช้ผลเรียน (บุคคลทั่วไป)'}</button> <button class="badge-arcane ${m.is_test_account ? 'badge-violet' : 'badge-cyan'}" style="cursor:pointer; margin-top:3px;" data-toggle-test="${escapeAttr(m.id)}" data-cur-test="${Boolean(m.is_test_account)}">${m.is_test_account ? 'บัญชีทดลอง (ไม่จัดแรงค์)' : 'จัดแรงค์ปกติ'}</button>` : ''}
          </td>
          <td>
            <div style="display:flex; gap:4px; flex-wrap:wrap; align-items:center;">
              ${m.has_pin ? `<button class="btn-ghost" style="padding:4px 8px; font-size:0.72rem;" data-reset-pin="${escapeAttr(m.id)}" data-name="${escapeAttr(m.full_name)}">รีเซ็ต PIN</button>` : '<span style="font-size:0.72rem;color:var(--text-muted);">ยังไม่ตั้ง PIN</span>'}
              ${m.role === 'student' ? `
                <button class="btn-ghost" style="padding:4px 8px; font-size:0.72rem;" data-reset-pass-uid="${escapeAttr(m.id)}" data-email="${escapeAttr(m.email)}" data-mid="${escapeAttr(m.member_id)}" data-name="${escapeAttr(m.full_name)}">รีเซ็ตรหัส</button>
                <button class="btn-arcane" style="padding:4px 8px; font-size:0.72rem;" data-edit-member="${escapeAttr(m.id)}">แก้ไข</button>
                <button class="${m.status === 'suspended' ? 'btn-gold' : 'btn-danger-outline'}" style="padding:4px 8px; font-size:0.72rem;" data-toggle-status="${escapeAttr(m.id)}" data-cur-status="${escapeAttr(m.status || 'active')}">
                  ${m.status === 'suspended' ? 'ปลดระงับ' : 'ระงับบัญชี'}
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `).join('') || '<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">ไม่พบสมาชิกตามเงื่อนไขที่กรอง</td></tr>';

      bindMemberRowActions();
    };

    document.getElementById('adm-mem-search').oninput = renderMemberRows;
    document.getElementById('adm-mem-cls').onchange = renderMemberRows;
    document.getElementById('adm-mem-status').onchange = renderMemberRows;
    renderMemberRows();

    reqs.forEach((r) => {
      const appBtn = containerEl.querySelector(`[data-approve="${r.id}"]`);
      if (appBtn) {
        appBtn.onclick = async () => {
          const defaultAcad = r.class_name !== 'อื่น ๆ';
          const defaultPass = 'Math' + Math.floor(100000 + Math.random() * 900000);
          const initSid = String(r.student_sid || '').trim();
          const sidConflict = members.find((m) => initSid && String(m.student_sid || '').trim() === initSid);
          const emailConflict = members.find((m) => String(m.email || '').trim().toLowerCase() === String(r.email || '').trim().toLowerCase());
          const { value: formVal, isConfirmed } = await Swal.fire({
            title: `อนุมัติ: ${r.full_name}`,
            html: `
              <div style="text-align:left; font-size:0.84rem; display:grid; gap:10px;">
                <div style="color:var(--text-secondary);">ชั้น: <b>${escapeHtml(r.class_name)}</b> ${escapeHtml(r.room || '')} &bull; รหัส: <b style="color:#2dd4bf;">${escapeHtml(r.provisional_member_id)}</b></div>
                ${emailConflict ? `<div style="padding:8px 10px; border-radius:10px; background:rgba(239,68,68,0.16); border:1px solid rgba(239,68,68,0.5); color:#fca5a5; font-size:0.78rem;">อีเมลนี้มีบัญชีอยู่แล้ว (${escapeHtml(emailConflict.member_id)} - ${escapeHtml(emailConflict.full_name)})</div>` : ''}
                ${sidConflict ? `<div style="padding:8px 10px; border-radius:10px; background:rgba(245,158,11,0.16); border:1px solid rgba(245,158,11,0.5); color:#fde047; font-size:0.78rem;">เลขประจำตัว <b>"${escapeHtml(initSid)}"</b> ซ้ำกับสมาชิก <b>${escapeHtml(sidConflict.member_id)}</b> (${escapeHtml(sidConflict.full_name)}) กรุณาแก้ไขด้านล่างก่อนอนุมัติ</div>` : ''}
                <div>
                  <label style="display:block; margin-bottom:4px;">เลขประจำตัว นร. (SID — ห้ามซ้ำกับสมาชิกเดิม):</label>
                  <input type="text" id="app-sid-inp" class="dungeon-input font-num" value="${escapeAttr(initSid)}" />
                </div>
                <div>
                  <label style="display:block; margin-bottom:4px;">กำหนดรหัสผ่านเข้าสู่ระบบ:</label>
                  <input type="text" id="app-pass-inp" class="dungeon-input font-num" value="${escapeAttr(defaultPass)}" />
                </div>
                <label style="display:flex; align-items:center; gap:8px; background:rgba(7,10,16,0.65); padding:10px 12px; border-radius:10px; border:1px solid var(--border-arcane); cursor:pointer;">
                  <input type="checkbox" id="app-use-acad" ${defaultAcad ? 'checked' : ''} style="width:18px; height:18px; accent-color:#2dd4bf;" />
                  <span><b>ใช้ระบบผลการเรียน</b> (แสดงแท็บผลการเรียน/ส่งงาน/ตัดเกรด)</span>
                </label>
                <div style="font-size:0.74rem; color:#fcd34d;">*หากเป็นผู้เล่นภายนอก/ทดลองเล่น ให้ติ๊กออกเพื่อซ่อนแท็บผลการเรียน</div>
              </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'สร้างบัญชี & ส่งรหัสผ่าน',
            confirmButtonColor: '#2dd4bf',
            preConfirm: () => {
              const sid = document.getElementById('app-sid-inp').value.trim();
              const pass = document.getElementById('app-pass-inp').value.trim();
              if (!sid) { Swal.showValidationMessage('กรุณากรอกเลขประจำตัว นร. (SID)'); return false; }
              const dupSid = members.find((m) => String(m.student_sid || '').trim() === sid);
              if (dupSid) {
                Swal.showValidationMessage(`เลขประจำตัว "${sid}" ซ้ำกับสมาชิก ${dupSid.member_id} (${dupSid.full_name}) กรุณาเปลี่ยนใหม่`);
                return false;
              }
              const dupEmail = members.find((m) => String(m.email || '').trim().toLowerCase() === String(r.email || '').trim().toLowerCase());
              if (dupEmail) {
                Swal.showValidationMessage(`อีเมล "${r.email}" มีบัญชีอยู่ในระบบแล้ว (${dupEmail.member_id})`);
                return false;
              }
              if (!pass || pass.length < 6) { Swal.showValidationMessage('รหัสผ่านต้องมีอย่างน้อย 6 ตัว'); return false; }
              return { pass, sid, useAcademic: document.getElementById('app-use-acad').checked };
            }
          });
          if (!isConfirmed || !formVal) return;
          try {
            await withLoader(() => approveRegistrationRequest({ ...r, student_sid: formVal.sid }, formVal.pass, formVal.useAcademic));
            await Swal.fire('สำเร็จ', `อนุมัติ ${r.provisional_member_id} และส่งเมลแล้ว`, 'success');
            renderRegistrationsTab(containerEl);
          } catch (err) {
            Swal.fire('ผิดพลาด', err.message, 'error');
          }
        };
      }
      const rejBtn = containerEl.querySelector(`[data-reject="${r.id}"]`);
      if (rejBtn) rejBtn.onclick = async () => { await rejectRegistrationRequest(r.id); renderRegistrationsTab(containerEl); };
    });

    } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}

async function renderAdminAuditTab(containerEl) {
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดประวัติการทำงานผู้ดูแล (Audit Logs)...</p></div>`;
  try {
    const logs = await adminGetAuditLogs(150);
    containerEl.innerHTML = `
      <div class="dungeon-panel fade-in">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <h3 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
            ${iconHtml('shield-alert', 20)} ประวัติการทำงานผู้ดูแลระบบ (Admin Audit Log)
          </h3>
          <input type="text" id="adm-audit-search" class="dungeon-input" style="width:220px; padding:7px 12px;" placeholder="ค้นหากิจกรรม / เป้าหมาย..." />
        </div>
        <div style="overflow-x:auto; max-height:65vh;">
          <table class="dungeon-table">
            <thead><tr><th>วัน-เวลา</th><th>ผู้ดูแล</th><th>ประเภทคำสั่ง</th><th>เป้าหมาย</th><th>รายละเอียด</th></tr></thead>
            <tbody id="adm-audit-tbody"></tbody>
          </table>
        </div>
      </div>
    `;
    refreshIcons();

    const drawAudit = () => {
      const q = (document.getElementById('adm-audit-search')?.value || '').trim().toLowerCase();
      const list = logs.filter((l) => !q ||
        String(l.action_type || '').toLowerCase().includes(q) ||
        String(l.target_info || '').toLowerCase().includes(q) ||
        String(l.detail || '').toLowerCase().includes(q) ||
        String(l.admin_name || '').toLowerCase().includes(q)
      );
      document.getElementById('adm-audit-tbody').innerHTML = list.map((l) => `
        <tr>
          <td class="font-num" style="font-size:0.74rem; white-space:nowrap;">${new Date(l.created_at).toLocaleString('th-TH')}</td>
          <td>${escapeHtml(l.admin_name || 'Admin')}</td>
          <td><span class="badge-arcane badge-violet font-num">${escapeHtml(l.action_type)}</span></td>
          <td><b>${escapeHtml(l.target_info || '-')}</b></td>
          <td style="font-size:0.8rem; color:#cbd5e1;">${escapeHtml(l.detail || '-')}</td>
        </tr>
      `).join('') || '<tr><td colspan="5" style="text-align:center; padding:18px; color:var(--text-muted);">ยังไม่มีประวัติการทำงาน</td></tr>';
    };

    document.getElementById('adm-audit-search').oninput = drawAudit;
    drawAudit();
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}