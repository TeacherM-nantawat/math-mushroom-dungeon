import Swal from 'sweetalert2';
import { supabase } from '../lib/supabaseClient.js';
import { iconHtml, refreshIcons } from '../lib/icons.js';
import { logoutUser, fetchPendingRegistrations, approveRegistrationRequest, rejectRegistrationRequest } from '../services/authService.js';
import { checkAutoSchedules } from '../services/rpgService.js';
import { getAdminFullBundle } from '../services/adminService.js';
import { renderAdminCsvPanel } from './adminCsvPanel.js';
import {
  renderAdminDashboardTab, renderAdminTrackingTab, renderAdminStudentsTab,
  renderAdminBankTab, renderAdminMarketTab, renderAdminLottoTab,
  renderAdminWeeklyTab, renderAdminProgressTab
} from './admin/adminClassroomTabs.js';
import { renderAdminTcgTab } from './admin/adminTcgTab.js';

let activeAdminTab = 'dashboard';

export async function renderAdminShell(rootEl, profile, onLogout) {
  await checkAutoSchedules();
  const bundle = await getAdminFullBundle();

  rootEl.innerHTML = `
    <div class="app-container fade-in">
      <header class="dungeon-panel dungeon-panel-gold top-bar">
        <div style="display:flex; align-items:center; gap:12px;">
          <div style="width:46px; height:46px; border-radius:14px; background:linear-gradient(135deg, rgba(245,158,11,0.25), rgba(139,92,246,0.25)); border:1px solid var(--border-gold); display:flex; align-items:center; justify-content:center; color:var(--arcane-gold-light);">
            ${iconHtml('crown', 24)}
          </div>
          <div>
            <div style="display:flex; align-items:center; gap:8px;">
              <h2 style="font-size:1.15rem; font-family:var(--font-display); color:#fff;">DUNGEON MASTER CONSOLE</h2>
              <span class="badge-arcane badge-gold">ADMIN</span>
            </div>
            <p style="font-size:0.8rem; color:var(--text-secondary);">
              ${profile.full_name} &bull; <span class="font-num">${profile.member_id}</span> &bull; Week ${bundle.settings.current_week}
            </p>
          </div>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="btn-ghost" id="btn-adm-refresh" title="รีเฟรชข้อมูล">${iconHtml('refresh-cw', 15)}</button>
          <button class="btn-danger-outline" id="btn-admin-logout">${iconHtml('log-out', 15)} ออกจากระบบ</button>
        </div>
      </header>

      <nav class="nav-pills-scroll" id="admin-nav-pills">
        <button class="nav-pill-btn" data-tab="dashboard">${iconHtml('pie-chart', 15)} ภาพรวม</button>
        <button class="nav-pill-btn" data-tab="tracking">${iconHtml('list-checks', 15)} ติดตาม & ตรวจงาน</button>
        <button class="nav-pill-btn" data-tab="students">${iconHtml('users', 15)} จัดการนักเรียน</button>
        <button class="nav-pill-btn" data-tab="bank">${iconHtml('landmark', 15)} ธนาคาร</button>
        <button class="nav-pill-btn" data-tab="market">${iconHtml('trending-up', 15)} ตลาดหุ้น 8 ตัว & ข่าว</button>
        <button class="nav-pill-btn" data-tab="lotto">${iconHtml('ticket', 15)} กองสลาก</button>
        <button class="nav-pill-btn" data-tab="weekly">${iconHtml('calendar-clock', 15)} สรุปรายสัปดาห์</button>
        <button class="nav-pill-btn" data-tab="progress">${iconHtml('line-chart', 15)} กราฟพัฒนาการ</button>
        <button class="nav-pill-btn" data-tab="registrations">${iconHtml('user-plus', 15)} คำขอสมัคร & บัญชี</button>
        <button class="nav-pill-btn" data-tab="csv">${iconHtml('file-spreadsheet', 15)} นำเข้า CSV</button>
        <button class="nav-pill-btn" data-tab="tcg-lock">${iconHtml('swords', 15)} จัดการ Math TCG</button>
      </nav>

      <div id="admin-tab-body"></div>
    </div>
  `;

  refreshIcons();

  const reloadAdmin = () => renderAdminShell(rootEl, profile, onLogout);
  document.getElementById('btn-adm-refresh').onclick = reloadAdmin;
  document.getElementById('btn-admin-logout').onclick = async () => {
    await logoutUser();
    onLogout();
  };

  const tabBody = document.getElementById('admin-tab-body');
  const navBtns = document.querySelectorAll('#admin-nav-pills .nav-pill-btn');

  const switchTab = (tabName) => {
    activeAdminTab = tabName;
    navBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    if (tabName === 'dashboard') renderAdminDashboardTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'tracking') renderAdminTrackingTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'students') renderAdminStudentsTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'bank') renderAdminBankTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'market') renderAdminMarketTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'lotto') renderAdminLottoTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'weekly') renderAdminWeeklyTab(tabBody, bundle, reloadAdmin);
    else if (tabName === 'progress') renderAdminProgressTab(tabBody, bundle);
    else if (tabName === 'registrations') renderRegistrationsTab(tabBody);
    else if (tabName === 'csv') renderAdminCsvPanel(tabBody);
    else {
      renderAdminTcgTab(tabBody, bundle, reloadAdmin);
    }
  };

  navBtns.forEach((btn) => { btn.onclick = () => switchTab(btn.dataset.tab); });
  switchTab(activeAdminTab);
}

async function renderRegistrationsTab(containerEl) {
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดคำขอสมัคร...</p></div>`;
  try {
    const [reqs, membersRes] = await Promise.all([
      fetchPendingRegistrations(),
      supabase.from('profiles').select('id, member_id, email, student_sid, full_name, class_name, room, role, has_pin, use_academic').order('created_at', { ascending: false })
    ]);
    const members = membersRes.data || [];

    const reqRowsHtml = reqs.length === 0
      ? `<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">ไม่มีคำขอสมัครใหม่</td></tr>`
      : reqs.map((r) => `
          <tr>
            <td class="font-num" style="color:var(--spore-cyan);">${r.provisional_member_id}</td>
            <td><b>${r.full_name}</b><br><span style="font-size:0.75rem; color:var(--text-secondary);">SID: ${r.student_sid}</span></td>
            <td>${r.class_name} ${r.room ? `(${r.room})` : ''}</td>
            <td class="font-num">${r.email}</td>
            <td style="font-size:0.8rem;">${r.note || '-'}</td>
            <td>
              <button class="btn-arcane" style="padding:5px 10px; font-size:0.75rem;" data-approve="${r.id}">อนุมัติ & ส่งเมล</button>
              <button class="btn-danger-outline" style="padding:5px 8px; font-size:0.75rem;" data-reject="${r.id}">ปฏิเสธ</button>
            </td>
          </tr>
        `).join('');

    const memberRowsHtml = members.map((m) => `
      <tr>
        <td class="font-num" style="color:var(--arcane-gold-light);">${m.member_id}</td>
        <td><b>${m.full_name}</b></td><td>${m.class_name} ${m.room || ''}</td>
        <td class="font-num">${m.email}</td>
        <td>
          ${m.role}
          ${m.role === 'student' ? `<br><button class="badge-arcane ${m.use_academic !== false ? 'badge-cyan' : 'badge-gold'}" style="cursor:pointer; margin-top:3px;" data-toggle-acad="${m.id}" data-cur="${m.use_academic !== false}">${m.use_academic !== false ? 'ใช้ผลการเรียน' : 'ไม่ใช้ผลเรียน (ทดลอง)'}</button>` : ''}
        </td>
        <td>${m.has_pin ? `<button class="btn-ghost" style="padding:4px 8px; font-size:0.72rem;" data-reset-pin="${m.id}" data-name="${m.full_name}">รีเซ็ต PIN</button>` : 'ยังไม่ตั้ง'}</td>
      </tr>
    `).join('');

    containerEl.innerHTML = `
      <div class="dungeon-panel fade-in" style="margin-bottom:18px;">
        <h3 style="color:var(--spore-cyan); margin-bottom:12px;">คำขอสมัครสมาชิกใหม่ (${reqs.length})</h3>
        <div style="overflow-x:auto;"><table class="dungeon-table"><thead><tr><th>Member ID</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>อีเมล</th><th>หมายเหตุ</th><th>จัดการ</th></tr></thead><tbody>${reqRowsHtml}</tbody></table></div>
      </div>
      <div class="dungeon-panel fade-in">
        <h3 style="color:var(--arcane-gold-light); margin-bottom:12px;">สมาชิกทั้งหมด (${members.length})</h3>
        <div style="overflow-x:auto;"><table class="dungeon-table"><thead><tr><th>Member ID</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>อีเมล</th><th>บทบาท</th><th>2FA</th></tr></thead><tbody>${memberRowsHtml}</tbody></table></div>
      </div>
    `;
    refreshIcons();

    reqs.forEach((r) => {
      const appBtn = containerEl.querySelector(`[data-approve="${r.id}"]`);
      if (appBtn) {
        appBtn.onclick = async () => {
          const defaultAcad = r.class_name !== 'อื่นๆ';
          const defaultPass = 'Math' + Math.floor(100000 + Math.random() * 900000);
          const { value: formVal, isConfirmed } = await Swal.fire({
            title: `อนุมัติ: ${r.full_name}`,
            html: `
              <div style="text-align:left; font-size:0.84rem; display:grid; gap:10px;">
                <div style="color:var(--text-secondary);">ชั้น: <b>${r.class_name}</b> ${r.room || ''} &bull; รหัส: <b style="color:#2dd4bf;">${r.provisional_member_id}</b></div>
                <div>
                  <label style="display:block; margin-bottom:4px;">กำหนดรหัสผ่านเข้าสู่ระบบ:</label>
                  <input type="text" id="app-pass-inp" class="dungeon-input font-num" value="${defaultPass}" />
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
              const pass = document.getElementById('app-pass-inp').value.trim();
              if (!pass || pass.length < 6) { Swal.showValidationMessage('รหัสผ่านต้องมีอย่างน้อย 6 ตัว'); return false; }
              return { pass, useAcademic: document.getElementById('app-use-acad').checked };
            }
          });
          if (!isConfirmed || !formVal) return;
          document.getElementById('global-loader').style.display = 'flex';
          try {
            await approveRegistrationRequest(r, formVal.pass, formVal.useAcademic);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('สำเร็จ', `อนุมัติ ${r.provisional_member_id} และส่งเมลแล้ว`, 'success');
            renderRegistrationsTab(containerEl);
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ผิดพลาด', err.message, 'error');
          }
        };
      }
      const rejBtn = containerEl.querySelector(`[data-reject="${r.id}"]`);
      if (rejBtn) rejBtn.onclick = async () => { await rejectRegistrationRequest(r.id); renderRegistrationsTab(containerEl); };
    });

    containerEl.querySelectorAll('[data-reset-pin]').forEach((btn) => {
      btn.onclick = async () => {
        const { data } = await supabase.rpc('admin_reset_user_pin', { p_target_uid: btn.dataset.resetPin });
        Swal.fire(data?.status === 'success' ? 'สำเร็จ' : 'ผิดพลาด', data?.message, data?.status === 'success' ? 'success' : 'error');
        renderRegistrationsTab(containerEl);
      };
    });

    containerEl.querySelectorAll('[data-toggle-acad]').forEach((btn) => {
      btn.onclick = async () => {
        const nextVal = btn.dataset.cur !== 'true';
        const { data, error } = await supabase.rpc('rpc_admin_set_use_academic', {
          p_user_id: btn.dataset.toggleAcad,
          p_use_academic: nextVal
        });
        if (error) return Swal.fire('ผิดพลาด', error.message, 'error');
        Swal.fire({ icon: 'success', title: 'อัปเดตแล้ว', text: data?.message, timer: 1400, showConfirmButton: false });
        renderRegistrationsTab(containerEl);
      };
    });
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}