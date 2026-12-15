import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  normalizeDriveImageUrl as normalizeEvPicUrl,
  getDriveFallbackUrl as getEvFallbackUrl
} from '../../lib/driveUtils.js';
import { supabase } from '../../lib/supabaseClient.js';
import {
  adminUpdateWeek, adminPostNews, adminDeleteNews, adminGrantStatus,
  adminGrantCustomTitle, adminDistributeWelfare, adminProcessLoan,
  adminRandomizeStocks, adminManualStockPrice, adminApplyGlobalEvent,
  adminCreateLottoPeriod, adminDeleteLottoPeriod, adminCloseLottoSales, adminAnnounceLotto,
  adminCreateAssignment, adminUpdateAssignment, adminDeleteAssignment,
  adminGetMissingTracking, adminGradeSubmissions, adminRunWeeklySettlement,
  adminCloseTerm, adminStartNewSeason, adminGetAcademicArchives, adminLogAction,
  adminUpdateAcademicScore,
  adminGetFateAndEventsBundle, adminSaveFateCard, adminDeleteFateCard,
  adminSaveGlobalEvent, adminDeleteGlobalEvent, adminResetGlobalEventUsage
} from '../../services/adminService.js';
import { exportDataToCsv } from '../../services/csvService.js';
import { getActivityLogs } from '../../services/rpgService.js';
import { renderProStockBoard } from '../student/studentInvestTab.js';
import { escapeHtml, escapeAttr, safeHref } from '../../lib/sanitize.js';

async function copyTextSafe(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed; left:-9999px; top:0; opacity:0;';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  if (!ok) throw new Error('เบราว์เซอร์ไม่อนุญาตให้คัดลอกอัตโนมัติ');
}

let dashBarChart = null;
let progFinChart = null;
let progRpgChart = null;
let progRankChart = null;
let progCareerChart = null;

const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const BASE_CLASSES = ['ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6', 'อื่น ๆ'];
const getMergedClasses = (students) => {
  const extra = [...new Set((students || []).map((s) => s.class_name).filter((c) => c && !BASE_CLASSES.includes(c)))].sort();
  return [...BASE_CLASSES, ...extra];
};

// ============================================================================
// 1. DASHBOARD + สวัสดิการ + ออกรายงาน PDF / EXCEL
// ============================================================================
export function renderAdminDashboardTab(containerEl, bundle, reloadAdmin) {
  const classes = getMergedClasses(bundle.students);

  containerEl.innerHTML = `
    <div class="dungeon-panel fade-in">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
        <h3 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
          ${iconHtml('activity', 20)} ชีพจรห้องเรียน (สัปดาห์ที่ ${bundle.settings.current_week})
        </h3>
        <div class="admin-ctrl-row" style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn-gold" style="padding:7px 14px; font-size:0.8rem;" id="btn-adm-welfare">
            ${iconHtml('gift', 15)} กองทุนสวัสดิการ: ${fmt(bundle.settings.welfare_fund)} MTB / ${fmt(bundle.settings.welfare_goal)} MTB
          </button>
          <button class="btn-ghost" style="padding:7px 12px; font-size:0.78rem;" id="btn-rep-acad">${iconHtml('file-text', 14)} รายงานคะแนน</button>
          <button class="btn-danger-outline" id="btn-rep-risk">${iconHtml('alert-triangle', 14)} สรุปกลุ่มเสี่ยง</button>
          <button class="btn-arcane" style="padding:7px 12px; font-size:0.78rem;" id="btn-rep-csv">${iconHtml('download', 14)} Export CSV</button>
          <select id="adm-dash-class" class="dungeon-input" style="width:auto; padding:7px 12px;">
            <option value="all">ทุกชั้น</option>
            ${classes.map((c) => `<option value="${c}">${c}</option>`).join('')}
          </select>
          <select id="adm-dash-cat" class="dungeon-input" style="width:auto; padding:7px 12px;">
            <option value="academic">หมวดการเรียน</option>
            <option value="status">หมวดสถานะ RPG</option>
          </select>
        </div>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap:12px; margin-bottom:18px;">
        <div class="stat-tile"><span class="stat-name">นักเรียนกลุ่มเสี่ยง (0, ร)</span><strong id="adm-cnt-risk" class="font-num" style="color:#ef4444;">0</strong></div>
        <div class="stat-tile"><span class="stat-name">พลังงานเฉลี่ย</span><strong id="adm-avg-eng" class="font-num" style="color:#f59e0b;">0</strong></div>
        <div class="stat-tile"><span class="stat-name">ความมั่งคั่งเฉลี่ย (Net Worth)</span><strong id="adm-avg-nw" class="font-num" style="color:#10b981;">0 MTB</strong></div>
      </div>

      <div style="overflow-x:auto;"><div style="height:320px; min-width:650px;"><canvas id="admDashChart"></canvas></div></div>
    </div>
  `;
  refreshIcons();

  const drawDash = () => {
    const cls = document.getElementById('adm-dash-class').value;
    const cat = document.getElementById('adm-dash-cat').value;
    const list = cls === 'all' ? bundle.students : bundle.students.filter((s) => s.class_name === cls);
    const n = list.length || 1;

    const risk = list.filter((s) => s.use_academic !== false && (s.academic.grade === '0' || s.academic.grade === 'ร')).length;
    const avgE = list.reduce((a, s) => a + Number(s.rpg.energy || 0), 0) / n;
    const avgNW = list.reduce((a, s) => a + Number(s.rpg.net_worth || 0), 0) / n;

    document.getElementById('adm-cnt-risk').textContent = risk;
    document.getElementById('adm-avg-eng').textContent = avgE.toFixed(1);
    document.getElementById('adm-avg-nw').textContent = fmt(Math.round(avgNW)) + ' MTB';

    const labels = list.map((s) => s.full_name.split(' ')[0]);
    const datasets = cat === 'academic'
      ? [
          { label: 'กลางภาค', data: list.map((s) => Number(s.academic.midterm_score || 0)), backgroundColor: '#f59e0b' },
          { label: 'ปลายภาค', data: list.map((s) => Number(s.academic.final_score || 0)), backgroundColor: '#8b5cf6' },
          { label: 'คะแนนรวม', data: list.map((s) => Number(s.academic.total_score || 0)), backgroundColor: '#2dd4bf' }
        ]
      : [
          { label: 'พลังงาน', data: list.map((s) => Number(s.rpg.energy || 0)), backgroundColor: '#ef4444' },
          { label: 'ความรู้', data: list.map((s) => Number(s.rpg.knowledge || 0)), backgroundColor: '#38bdf8' },
          { label: 'ความสุข', data: list.map((s) => Number(s.rpg.happiness || 0)), backgroundColor: '#10b981' },
          { label: 'เครดิต', data: list.map((s) => Number(s.rpg.credit || 0)), backgroundColor: '#f59e0b' },
          { label: 'โชค', data: list.map((s) => Number(s.rpg.luck || 0)), backgroundColor: '#a78bfa' }
        ];

    if (dashBarChart) dashBarChart.destroy();
    dashBarChart = new Chart(document.getElementById('admDashChart'), {
      type: 'bar',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: { x: { ticks: { color: '#cbd5e1' } }, y: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.06)' } } }
      }
    });
  };

  document.getElementById('adm-dash-class').onchange = drawDash;
  document.getElementById('adm-dash-cat').onchange = drawDash;
  drawDash();

  // แจกสวัสดิการรัฐ
  document.getElementById('btn-adm-welfare').onclick = async () => {
    const r = await Swal.fire({
      title: 'ปลดล็อก & แจกสวัสดิการทุกคน',
      html: `
        <div style="font-size:0.84rem; margin-bottom:10px;">ยอดกองทุนปัจจุบัน: <b style="color:#2dd4bf;">${fmt(bundle.settings.welfare_fund)} MTB</b> (จะรีเซ็ตเป็น 0 หลังแจก)</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; text-align:left; font-size:0.8rem;">
          <div><label>เงินสด (MTB)</label><input type="number" id="wf-m" class="dungeon-input font-num" value="0" /></div>
          <div><label>พลังงาน</label><input type="number" id="wf-e" class="dungeon-input font-num" value="0" /></div>
          <div><label>ความรู้</label><input type="number" id="wf-k" class="dungeon-input font-num" value="0" /></div>
          <div><label>ความสุข</label><input type="number" id="wf-h" class="dungeon-input font-num" value="0" /></div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'แจกสวัสดิการทุกคน',
      preConfirm: () => ({
        money: document.getElementById('wf-m').value,
        energy: document.getElementById('wf-e').value,
        knowledge: document.getElementById('wf-k').value,
        happiness: document.getElementById('wf-h').value
      })
    });
    if (!r.isConfirmed) return;
    await runAdminCall(() => adminDistributeWelfare(r.value), reloadAdmin);
  };

  // ออกรายงาน PDF / Excel
  const openReport = (type) => {
    const cls = document.getElementById('adm-dash-class').value;
    let list = (cls === 'all' ? bundle.students : bundle.students.filter((s) => s.class_name === cls))
      .filter((s) => s.use_academic !== false);
    if (type === 'risk') list = list.filter((s) => s.academic.grade === '0' || s.academic.grade === 'ร' || Number(s.rpg.energy) < 0);

    const rows = list.map((s, i) => `
      <tr>
        <td>${i + 1}</td><td>${escapeHtml(s.student_sid || s.member_id)}</td><td style="text-align:left;">${escapeHtml(s.full_name)}</td><td>${escapeHtml(s.class_name)}</td>
        <td>${Number(s.academic.midterm_score || 0)}</td><td>${Number(s.academic.final_score || 0)}</td><td><b>${Number(s.academic.total_score || 0)}</b></td><td>${escapeHtml(s.academic.grade || '-')}</td><td>${Number(s.rpg.energy || 0)}</td>
      </tr>
    `).join('');

    const htmlTable = `
      <h2 style="text-align:center;">${type === 'academic' ? 'รายงานผลการเรียน' : 'รายงานนักเรียนกลุ่มเสี่ยง'} (${escapeHtml(cls)})</h2>
      <table id="export-rep-tbl" class="dungeon-table">
        <thead><tr><th>ที่</th><th>รหัส</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>กลางภาค</th><th>ปลายภาค</th><th>รวม</th><th>เกรด</th><th>พลังงาน</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="9">ไม่มีข้อมูล</td></tr>'}</tbody>
      </table>
    `;

    Swal.fire({
      title: 'ตัวอย่างรายงาน',
      html: `<div style="max-height:50vh; overflow:auto;">${htmlTable}</div>`,
      customClass: { popup: 'swal-wide' },
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'พิมพ์ / Save PDF',
      denyButtonText: 'คัดลอกวาง Excel'
    }).then(async (res) => {
      if (res.isConfirmed) {
        let area = document.getElementById('printable-report-area');
        if (!area) { area = document.createElement('div'); area.id = 'printable-report-area'; document.body.appendChild(area); }
        area.innerHTML = htmlTable;
        window.print();
      } else if (res.isDenied) {
        try {
          const cleanCell = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
          const tsvHeaders = ['ที่', 'รหัส', 'ชื่อ-สกุล', 'ชั้น', 'กลางภาค', 'ปลายภาค', 'รวม', 'เกรด', 'พลังงาน'].join('\t');
          const tsvRows = list.map((s, i) => [
            i + 1,
            cleanCell(s.student_sid || s.member_id),
            cleanCell(s.full_name),
            cleanCell(s.class_name),
            Number(s.academic.midterm_score || 0),
            Number(s.academic.final_score || 0),
            Number(s.academic.total_score || 0),
            cleanCell(s.academic.grade || '-'),
            Number(s.rpg.energy || 0)
          ].join('\t'));
          await copyTextSafe([tsvHeaders, ...tsvRows].join('\n'));
          Swal.fire('คัดลอกแล้ว', 'เปิด Excel หรือ Google Sheets แล้วกดวาง (Ctrl+V / วาง) ได้เลยครับ', 'success');
        } catch (copyErr) {
          Swal.fire('คัดลอกไม่สำเร็จ', copyErr.message, 'warning');
        }
      }
    });
  };

  document.getElementById('btn-rep-acad').onclick = () => openReport('academic');
  document.getElementById('btn-rep-risk').onclick = () => openReport('risk');
  document.getElementById('btn-rep-csv').onclick = async () => {
    document.getElementById('global-loader').style.display = 'flex';
    try {
      const cnt = await exportDataToCsv('students_summary');
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire({ icon: 'success', title: 'Export CSV สำเร็จ!', text: `ส่งออกข้อมูลนักเรียน ${cnt} คนเรียบร้อย`, timer: 1800, showConfirmButton: false });
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire('ผิดพลาด', err.message, 'error');
    }
  };
}

// ============================================================================
// 2. ติดตามงาน & ตรวจงาน (รวมตรวจแบบกลุ่ม + Google Drive Links)
// ============================================================================
export function renderAdminTrackingTab(containerEl, bundle, reloadAdmin) {
  const classes = getMergedClasses(bundle.students);

  containerEl.innerHTML = `
    <div class="dungeon-panel fade-in" style="margin-bottom:18px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
        <h3 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">${iconHtml('clipboard-check', 19)} ติดตามงานค้าง & สั่งงานใหม่</h3>
        <div class="admin-ctrl-row" style="display:flex; gap:8px; flex-wrap:wrap;">
          <select id="trk-class" class="dungeon-input" style="width:auto; padding:8px 12px;">
            ${classes.map((c) => `<option value="${c}">${c}</option>`).join('') || '<option value="ม.5">ม.5</option>'}
          </select>
          <input type="text" id="trk-room" class="dungeon-input" style="width:110px; padding:8px 12px;" placeholder="ห้อง (หรือว่าง)" />
          <button class="btn-arcane" style="padding:8px 14px; font-size:0.82rem;" id="btn-trk-load">ดูงานค้าง</button>
          <button class="btn-gold" style="padding:8px 14px; font-size:0.82rem;" id="btn-trk-create">${iconHtml('plus', 15)} สร้างงานใหม่</button>
        </div>
      </div>
      <div id="trk-missing-grid" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:12px;"></div>
    </div>

    <div class="dungeon-panel fade-in">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
        <h3 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:8px;">
          ${iconHtml('inbox', 19)} กล่องตรวจงานที่รอตรวจสอบ (${bundle.pendingSubmissions.length})
        </h3>
        <button class="btn-arcane" style="padding:7px 14px; font-size:0.8rem;" id="btn-bulk-grade">
          ${iconHtml('check-check', 15)} ตรวจผ่านรายการที่ติ๊ก
        </button>
      </div>
      <div style="overflow-x:auto;">
        <table class="dungeon-table">
          <thead>
            <tr>
              <th><input type="checkbox" id="chk-all-subs" /></th>
              <th>วันที่ส่ง</th><th>นักเรียน</th><th>งาน</th><th>ไฟล์ (Drive)</th><th>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${bundle.pendingSubmissions.length === 0 ? '<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">ไม่มีงานรอตรวจ</td></tr>' :
              bundle.pendingSubmissions.map((s) => `
                <tr>
                  <td><input type="checkbox" class="chk-sub" value="${escapeAttr(s.id)}" data-special="${Boolean(s.is_special)}" /></td>
                  <td class="font-num" style="font-size:0.75rem;">${new Date(s.submitted_at).toLocaleDateString('th-TH')}</td>
                  <td><b>${escapeHtml(s.studentName)}</b><br><span style="font-size:0.72rem; color:var(--text-secondary);">${escapeHtml(s.studentSid)} (${escapeHtml(s.className)})</span></td>
                  <td><b>${escapeHtml(s.assignmentTitle)}</b><br><span class="badge-arcane ${s.is_special ? 'badge-gold' : 'badge-violet'} font-num">${escapeHtml(s.assignmentCode)}</span></td>
                  <td><a href="${safeHref(s.file_url)}" target="_blank" rel="noopener noreferrer" class="btn-ghost" style="padding:5px 10px; font-size:0.75rem; text-decoration:none;">เปิดดูไฟล์</a></td>
                  <td>
                    <div style="display:flex; gap:6px;">
                      <button class="btn-arcane" style="padding:5px 10px; font-size:0.75rem;" data-pass-sub="${escapeAttr(s.id)}" data-special="${Boolean(s.is_special)}">ผ่าน</button>
                      <button class="btn-danger-outline" style="padding:5px 10px; font-size:0.75rem;" data-reject-sub="${escapeAttr(s.id)}">ส่งใหม่</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
  refreshIcons();

  document.getElementById('btn-trk-load').onclick = async () => {
    const cls = document.getElementById('trk-class').value;
    const room = document.getElementById('trk-room').value.trim() || 'all';
    const tasks = await adminGetMissingTracking(cls, room);
    const grid = document.getElementById('trk-missing-grid');
    grid.innerHTML = tasks.length === 0 ? '<p style="color:var(--text-muted);">ยังไม่มีงานที่สั่ง</p>' : tasks.map((t, idx) => `
      <div style="background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:12px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; margin-bottom:6px;">
          <div>
            <b style="color:#fff;">${escapeHtml(t.title)}</b>
            <div class="font-num" style="font-size:0.7rem; color:var(--text-muted);">${escapeHtml(t.code)}</div>
          </div>
          <span class="badge-arcane ${t.missing.length ? 'badge-danger' : 'badge-cyan'} font-num">ค้าง ${t.missing.length}</span>
        </div>
        <div style="font-size:0.75rem; color:var(--text-secondary); max-height:110px; overflow-y:auto;">
          ${t.missing.length === 0 ? '<span style="color:#10b981;">ส่งครบทุกคนแล้ว!</span>' : t.missing.map((m) => `<div>${escapeHtml(m.student_sid || '')} ${escapeHtml(m.full_name)}</div>`).join('')}
        </div>
        <div style="display:flex; gap:6px; margin-top:8px; flex-wrap:wrap;">
          ${t.missing.length > 0 ? `<button class="btn-ghost" style="flex:1; padding:5px 8px; font-size:0.72rem;" data-copy-miss="${idx}">คัดลอกค้างส่ง</button>` : ''}
          <button class="btn-arcane" style="padding:5px 9px; font-size:0.72rem;" data-edit-task="${escapeAttr(t.id)}" data-code="${escapeAttr(t.code)}" data-title="${escapeAttr(t.title)}">แก้ไข</button>
          <button class="btn-danger-outline" style="padding:5px 9px; font-size:0.72rem;" data-del-task="${escapeAttr(t.id)}" data-title="${escapeAttr(t.title)}">ลบ</button>
        </div>
      </div>
    `).join('');
    grid.querySelectorAll('[data-edit-task]').forEach((b) => {
      b.onclick = async () => {
        const r = await Swal.fire({
          title: 'แก้ไขรายการงาน',
          html: `<input id="et-code" class="dungeon-input font-num" value="${b.dataset.code}" style="margin-bottom:8px;" />
                 <input id="et-title" class="dungeon-input" value="${b.dataset.title}" />`,
          showCancelButton: true,
          preConfirm: () => ({ code: document.getElementById('et-code').value.trim(), title: document.getElementById('et-title').value.trim() })
        });
        if (r.isConfirmed && r.value.code && r.value.title) {
          await runAdminCall(() => adminUpdateAssignment(b.dataset.editTask, r.value.title, r.value.code), () => document.getElementById('btn-trk-load').click());
        }
      };
    });
    grid.querySelectorAll('[data-del-task]').forEach((b) => {
      b.onclick = async () => {
        const c = await Swal.fire({
          icon: 'warning',
          title: `ลบงาน "${b.dataset.title}"?`,
          text: 'งานและประวัติการส่งงานในรายการนี้จะถูกลบออกทั้งหมด ยืนยันหรือไม่?',
          showCancelButton: true,
          confirmButtonText: 'ยืนยันลบงาน'
        });
        if (c.isConfirmed) await runAdminCall(() => adminDeleteAssignment(b.dataset.delTask), () => document.getElementById('btn-trk-load').click());
      };
    });
    grid.querySelectorAll('[data-copy-miss]').forEach((b) => {
      b.onclick = async () => {
        const t = tasks[Number(b.dataset.copyMiss)];
        const txt = `แจ้งเตือนค้างส่งงาน: ${t.title} (${t.code})\n` + t.missing.map((m) => `- ${m.student_sid || ''} ${m.full_name}`).join('\n');
        try {
          await copyTextSafe(txt);
          Swal.fire({ icon: 'success', title: 'คัดลอกรายชื่อแล้ว', timer: 1200, showConfirmButton: false });
        } catch (err) {
          Swal.fire('คัดลอกไม่สำเร็จ', err.message, 'warning');
        }
      };
    });
  };

  document.getElementById('btn-trk-create').onclick = async () => {
    const cls = document.getElementById('trk-class').value;
    const r = await Swal.fire({
      title: `สร้างงานใหม่ (${cls})`,
      html: `<input type="text" id="nt-code" class="dungeon-input" placeholder="รหัสงาน เช่น HW1.1" style="margin-bottom:10px;" />
             <input type="text" id="nt-title" class="dungeon-input" placeholder="ชื่องาน เช่น แบบฝึกหัดเรื่องฟังก์ชัน" />`,
      showCancelButton: true,
      confirmButtonText: 'สร้างงาน',
      preConfirm: () => {
        const code = document.getElementById('nt-code').value.trim();
        const title = document.getElementById('nt-title').value.trim();
        if (!code || !title) { Swal.showValidationMessage('กรอกให้ครบ'); return false; }
        return { code, title };
      }
    });
    if (!r.isConfirmed) return;
    await runAdminCall(() => adminCreateAssignment(cls, r.value.code, r.value.title), reloadAdmin);
  };

  document.getElementById('chk-all-subs').onchange = (e) => {
    containerEl.querySelectorAll('.chk-sub').forEach((c) => { c.checked = e.target.checked; });
  };

  const judge = async (ids, isPass, hasSpecial) => {
    let pts = 0;
    let cmt = isPass ? 'ยอดเยี่ยมมาก!' : '';
    if (isPass && hasSpecial) {
      const pRes = await Swal.fire({
        title: 'ให้คะแนนพอยต์งานพิเศษ',
        input: 'number',
        inputValue: 2,
        inputAttributes: { min: 1 },
        showCancelButton: true
      });
      if (!pRes.isConfirmed) return;
      pts = Number(pRes.value) || 0;
    } else if (!isPass) {
      const cRes = await Swal.fire({ title: 'ระบุเหตุผลให้ส่งใหม่', input: 'text', inputValue: 'กรุณาแก้ไขและอัปโหลดใหม่', showCancelButton: true });
      if (!cRes.isConfirmed) return;
      cmt = cRes.value;
    }
    await runAdminCall(() => adminGradeSubmissions(ids, isPass, cmt, pts), reloadAdmin);
  };

  containerEl.querySelectorAll('[data-pass-sub]').forEach((b) => {
    b.onclick = () => judge([b.dataset.passSub], true, b.dataset.special === 'true');
  });
  containerEl.querySelectorAll('[data-reject-sub]').forEach((b) => {
    b.onclick = () => judge([b.dataset.rejectSub], false, false);
  });
  document.getElementById('btn-bulk-grade').onclick = () => {
    const chks = [...containerEl.querySelectorAll('.chk-sub:checked')];
    if (chks.length === 0) return Swal.fire('แจ้งเตือน', 'กรุณาติ๊กเลือกอย่างน้อย 1 รายการ', 'warning');
    judge(chks.map((c) => c.value), true, chks.some((c) => c.dataset.special === 'true'));
  };
}

// ============================================================================
// 3. จัดการนักเรียน (เสกรายคน / เสกกลุ่ม / ให้พอยต์ / มอบฉายา / ดูประวัติ)
// ============================================================================
export function renderAdminStudentsTab(containerEl, bundle, reloadAdmin) {
  const classes = getMergedClasses(bundle.students);

  containerEl.innerHTML = `
    <div class="dungeon-panel fade-in">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <h3 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">${iconHtml('users', 19)} จัดการนักเรียน (${bundle.students.length} คน)</h3>
        <div class="admin-ctrl-row" style="display:flex; gap:8px; flex-wrap:wrap;">
          <input type="text" id="adm-stu-search" class="dungeon-input" style="width:180px; padding:7px 12px;" placeholder="ค้นหาชื่อ / รหัส..." />
          <select id="adm-stu-cls" class="dungeon-input" style="width:auto; padding:7px 12px;">
            <option value="all">ทุกชั้น</option>
            ${classes.map((c) => `<option value="${c}">${c}</option>`).join('')}
          </select>
          <button class="btn-gold" style="padding:7px 14px; font-size:0.8rem;" id="btn-bulk-god">${iconHtml('wand-sparkles', 15)} เสกคนที่ติ๊ก</button>
        </div>
      </div>

      <div style="overflow-x:auto;">
        <table class="dungeon-table">
          <thead>
            <tr>
              <th><input type="checkbox" id="chk-all-stu" /></th>
              <th>Member ID / ชื่อ</th><th>ชั้น</th><th>เกรด</th><th>Net Worth</th><th><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#f59e0b;">${iconHtml('zap', 14)}</span>/<span style="color:#38bdf8;">${iconHtml('brain', 14)}</span>/<span style="color:#10b981;">${iconHtml('smile', 14)}</span>/<span style="color:#a78bfa;">${iconHtml('briefcase', 14)}</span>/<span style="color:#2dd4bf;">${iconHtml('clover', 14)}</span></span></th><th>จัดการ</th>
            </tr>
          </thead>
          <tbody id="adm-stu-tbody"></tbody>
        </table>
      </div>
    </div>
  `;
  refreshIcons();

  const renderRows = () => {
    const q = document.getElementById('adm-stu-search').value.toLowerCase();
    const cls = document.getElementById('adm-stu-cls').value;
    const list = bundle.students.filter((s) =>
      (cls === 'all' || s.class_name === cls) &&
      (s.full_name.toLowerCase().includes(q) || String(s.member_id).toLowerCase().includes(q) || String(s.student_sid || '').includes(q))
    );

    const tbody = document.getElementById('adm-stu-tbody');
    tbody.innerHTML = list.map((s) => `
      <tr>
        <td><input type="checkbox" class="chk-stu" value="${escapeAttr(s.id)}" /></td>
        <td><b>${escapeHtml(s.full_name)}</b><br><span class="font-num" style="font-size:0.72rem; color:var(--spore-cyan);">${escapeHtml(s.member_id)}</span></td>
        <td>${escapeHtml(s.class_name)} ${escapeHtml(s.room || '')}</td>
        <td class="font-num">${escapeHtml(s.academic.grade || '-')}<div style="font-size:0.68rem; color:var(--text-secondary);">${Number(s.academic.total_score || 0)}</div></td>
        <td class="font-num" style="color:#10b981; font-weight:600;">${fmt(s.rpg.net_worth)} MTB</td>
        <td class="font-num" style="font-size:0.78rem;">${s.rpg.energy || 0} / ${s.rpg.knowledge || 0} / ${s.rpg.happiness || 0} / ${s.rpg.credit || 0} / ${s.rpg.luck || 0}</td>
        <td>
          <div style="display:flex; gap:5px; flex-wrap:wrap;">
            <button class="btn-arcane" style="padding:4px 8px; font-size:0.72rem;" data-score-one="${escapeAttr(s.id)}">คะแนน</button>
            <button class="btn-gold" style="padding:4px 8px; font-size:0.72rem;" data-god-one="${escapeAttr(s.id)}" data-name="${escapeAttr(s.full_name)}">เสก</button>
            <button class="btn-violet" style="padding:4px 8px; font-size:0.72rem;" data-title-one="${escapeAttr(s.id)}" data-name="${escapeAttr(s.full_name)}">ฉายา</button>
            <button class="btn-ghost" style="padding:4px 8px; font-size:0.72rem;" data-log-one="${escapeAttr(s.id)}" data-name="${escapeAttr(s.full_name)}">ประวัติ</button>
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('[data-score-one]').forEach((b) => {
      b.onclick = () => {
        const stu = bundle.students.find((x) => x.id === b.dataset.scoreOne);
        if (stu) openEditScoreModal(stu, reloadAdmin);
      };
    });
    tbody.querySelectorAll('[data-god-one]').forEach((b) => {
      b.onclick = () => openGodModeModal([b.dataset.godOne], b.dataset.name, reloadAdmin);
    });
    tbody.querySelectorAll('[data-title-one]').forEach((b) => {
      b.onclick = async () => {
        const r = await Swal.fire({
          title: `มอบฉายาพิเศษ: ${b.dataset.name}`,
          html: `<input type="text" id="ct-name" class="dungeon-input" placeholder="ชื่อฉายาพิเศษ" style="margin-bottom:10px;" />
                 <input type="text" id="ct-desc" class="dungeon-input" placeholder="ที่มา / เงื่อนไข (เช่น ช่วยงานห้องเรียน)" />`,
          showCancelButton: true,
          preConfirm: () => ({ name: document.getElementById('ct-name').value.trim(), desc: document.getElementById('ct-desc').value.trim() })
        });
        if (r.isConfirmed && r.value.name) await runAdminCall(() => adminGrantCustomTitle(b.dataset.titleOne, r.value.name, r.value.desc), reloadAdmin);
      };
    });
    tbody.querySelectorAll('[data-log-one]').forEach((b) => {
      b.onclick = async () => {
        const logs = await getActivityLogs(b.dataset.logOne);
        Swal.fire({
          title: `ประวัติ: ${b.dataset.name}`,
          html: `<div style="max-height:50vh; overflow:auto;"><table class="dungeon-table"><thead><tr><th>เวลา</th><th>หมวด</th><th>รายการ</th><th>ยอด</th></tr></thead><tbody>${logs.map((l) => `<tr><td style="font-size:0.7rem;">${new Date(l.created_at).toLocaleString('th-TH')}</td><td>${escapeHtml(l.category)}</td><td>${escapeHtml(l.detail)}</td><td class="font-num">${fmt(l.amount)}</td></tr>`).join('') || '<tr><td colspan="4">ไม่มีประวัติ</td></tr>'}</tbody></table></div>`,
          customClass: { popup: 'swal-wide' }
        });
      };
    });
  };

  renderRows();
  document.getElementById('adm-stu-search').oninput = renderRows;
  document.getElementById('adm-stu-cls').onchange = renderRows;
  document.getElementById('chk-all-stu').onchange = (e) => {
    containerEl.querySelectorAll('.chk-stu').forEach((c) => { c.checked = e.target.checked; });
  };
  document.getElementById('btn-bulk-god').onclick = () => {
    const ids = [...containerEl.querySelectorAll('.chk-stu:checked')].map((c) => c.value);
    if (ids.length === 0) return Swal.fire('แจ้งเตือน', 'กรุณาติ๊กเลือกนักเรียนก่อนครับ', 'warning');
    openGodModeModal(ids, `กลุ่มที่เลือก (${ids.length} คน)`, reloadAdmin);
  };
}

async function openEditScoreModal(student, reloadAdmin) {
  const sc = student.academic || {};
  const gradeOptions = ['-', '4', '3.5', '3', '2.5', '2', '1.5', '1', '0', 'ร', 'มส'];
  const curGrade = String(sc.grade || '-').trim();
  const calcGradeFromScore = (tot) => {
    const t = Number(tot) || 0;
    if (t >= 80) return '4';
    if (t >= 75) return '3.5';
    if (t >= 70) return '3';
    if (t >= 65) return '2.5';
    if (t >= 60) return '2';
    if (t >= 55) return '1.5';
    if (t >= 50) return '1';
    return '0';
  };

  const r = await Swal.fire({
    title: `แก้ไขคะแนน: ${student.full_name}`,
    width: 'min(94vw, 560px)',
    html: `
      <div style="text-align:left; font-size:0.8rem; display:grid; gap:10px;">
        <div style="color:var(--spore-cyan);" class="font-num">${escapeHtml(student.member_id)} &bull; ${escapeHtml(student.class_name)} ${escapeHtml(student.room || '')}</div>
        <div class="tcg-modal-form-2col">
          <div><label>กลางภาค (ได้)</label><input type="number" step="any" id="es-mid" class="dungeon-input font-num" value="${Number(sc.midterm_score ?? 0)}" /></div>
          <div><label>กลางภาค (เต็ม)</label><input type="number" step="any" id="es-mid-full" class="dungeon-input font-num" value="${Number(sc.midterm_full ?? 20)}" /></div>
          <div><label>ปลายภาค (ได้)</label><input type="number" step="any" id="es-fin" class="dungeon-input font-num" value="${Number(sc.final_score ?? 0)}" /></div>
          <div><label>ปลายภาค (เต็ม)</label><input type="number" step="any" id="es-fin-full" class="dungeon-input font-num" value="${Number(sc.final_full ?? 30)}" /></div>
          <div><label>คะแนนพิเศษ (ได้)</label><input type="number" step="any" id="es-spc" class="dungeon-input font-num" value="${Number(sc.special_score ?? 0)}" /></div>
          <div><label>คะแนนพิเศษ (เต็ม)</label><input type="number" step="any" id="es-spc-full" class="dungeon-input font-num" value="${Number(sc.special_full ?? 10)}" /></div>
          <div><label style="color:#2dd4bf;">คะแนนรวมทั้งหมด</label><input type="number" step="any" id="es-tot" class="dungeon-input font-num" value="${Number(sc.total_score ?? 0)}" /></div>
          <div>
            <label style="color:#fcd34d;">เกรด</label>
            <select id="es-grade" class="dungeon-input font-num">
              ${gradeOptions.map((g) => `<option value="${escapeAttr(g)}" ${curGrade === g ? 'selected' : ''}>${escapeHtml(g)}</option>`).join('')}
              ${!gradeOptions.includes(curGrade) ? `<option value="${escapeAttr(curGrade)}" selected>${escapeHtml(curGrade)}</option>` : ''}
            </select>
          </div>
        </div>
        <button type="button" class="btn-ghost" id="btn-es-auto-calc" style="padding:6px 12px; font-size:0.76rem; justify-self:start;">
          คำนวณคะแนนรวม &amp; เกรดตามสัดส่วน (กลาง+ปลาย+พิเศษ)
        </button>
        <div>
          <label>ข้อความแจ้งเตือนหน้าผลการเรียน (Alert Message)</label>
          <textarea id="es-alert" class="dungeon-input" rows="2" placeholder="เช่น ระวังงานค้างส่ง หรือ ยอดเยี่ยมมาก!">${escapeHtml(sc.alert_msg || '')}</textarea>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'บันทึกคะแนน & เกรด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => {
      document.getElementById('btn-es-auto-calc').onclick = () => {
        const m = Number(document.getElementById('es-mid').value) || 0;
        const f = Number(document.getElementById('es-fin').value) || 0;
        const sp = Number(document.getElementById('es-spc').value) || 0;
        const sum = Math.round((m + f + sp) * 100) / 100;
        document.getElementById('es-tot').value = String(sum);
        const gEl = document.getElementById('es-grade');
        gEl.value = calcGradeFromScore(sum);
        gEl.dispatchEvent(new Event('change', { bubbles: true }));
      };
    },
    preConfirm: () => ({
      userId: student.id,
      studentName: student.full_name,
      midtermScore: document.getElementById('es-mid').value,
      midtermFull: document.getElementById('es-mid-full').value,
      finalScore: document.getElementById('es-fin').value,
      finalFull: document.getElementById('es-fin-full').value,
      specialScore: document.getElementById('es-spc').value,
      specialFull: document.getElementById('es-spc-full').value,
      totalScore: document.getElementById('es-tot').value,
      grade: document.getElementById('es-grade').value,
      alertMsg: document.getElementById('es-alert').value
    })
  });
  if (r.isConfirmed) await runAdminCall(() => adminUpdateAcademicScore(r.value), reloadAdmin);
}

async function openGodModeModal(userIds, label, reloadAdmin) {
  const r = await Swal.fire({
    title: `God Mode: ${label}`,
    html: `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; text-align:left; font-size:0.8rem;">
        <div><label>เงินสด (MTB)</label><input type="number" id="gm-m" class="dungeon-input font-num" value="0" /></div>
        <div><label>พอยต์สเตตัส</label><input type="number" id="gm-p" class="dungeon-input font-num" value="0" /></div>
        <div><label>พลังงาน</label><input type="number" id="gm-e" class="dungeon-input font-num" value="0" /></div>
        <div><label>ความรู้</label><input type="number" id="gm-k" class="dungeon-input font-num" value="0" /></div>
        <div><label>ความสุข</label><input type="number" id="gm-h" class="dungeon-input font-num" value="0" /></div>
        <div><label>เครดิต</label><input type="number" id="gm-c" class="dungeon-input font-num" value="0" /></div>
        <div><label>โชค</label><input type="number" id="gm-l" class="dungeon-input font-num" value="0" /></div>
        <div><label>หมายเหตุ</label><input type="text" id="gm-d" class="dungeon-input" value="ครูผู้สอนมอบให้" /></div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'ยืนยันเสกพลัง',
    preConfirm: () => ({
      userIds,
      money: document.getElementById('gm-m').value,
      points: document.getElementById('gm-p').value,
      energy: document.getElementById('gm-e').value,
      knowledge: document.getElementById('gm-k').value,
      happiness: document.getElementById('gm-h').value,
      credit: document.getElementById('gm-c').value,
      luck: document.getElementById('gm-l').value,
      detail: document.getElementById('gm-d').value
    })
  });
  if (r.isConfirmed) await runAdminCall(() => adminGrantStatus(r.value), reloadAdmin);
}

// ============================================================================
// 4. ธนาคารกลาง (อนุมัติเงินกู้)
// ============================================================================
export function renderAdminBankTab(containerEl, bundle, reloadAdmin) {
  containerEl.innerHTML = `
    <div class="dungeon-panel fade-in">
      <h3 style="color:var(--spore-cyan); margin-bottom:14px; display:flex; align-items:center; gap:8px;">
        ${iconHtml('landmark', 19)} คำขอกู้เงินที่ผู้ค้ำอนุมัติแล้ว (${bundle.pendingLoans.length})
      </h3>
      <div style="overflow-x:auto;">
        <table class="dungeon-table">
          <thead><tr><th>Ref</th><th>ผู้กู้</th><th>ผู้ค้ำประกัน</th><th>ยอดกู้ / ผ่อน</th><th>พิจารณา</th></tr></thead>
          <tbody>
            ${bundle.pendingLoans.length === 0 ? '<tr><td colspan="5" style="text-align:center; padding:18px; color:var(--text-muted);">ไม่มีรายการรออนุมัติ</td></tr>' :
              bundle.pendingLoans.map((l) => `
                <tr>
                  <td class="font-num">${escapeHtml(l.ref_code)}</td><td>${escapeHtml(l.borrowerName)}</td><td>${escapeHtml(l.guarantorName)}</td>
                  <td class="font-num">
                    <b style="color:#fca5a5;">${fmt(l.amount)} MTB</b>
                    <div style="font-size:0.74rem; color:#cbd5e1;">${l.term_weeks || 4} สัปดาห์ · ${fmt(l.weekly_payment || 0)} MTB/wk</div>
                  </td>
                  <td>
                    <button class="btn-arcane" style="padding:5px 10px; font-size:0.75rem;" data-ln-ok="${l.id}">อนุมัติ</button>
                    <button class="btn-danger-outline" style="padding:5px 10px; font-size:0.75rem;" data-ln-no="${l.id}">ปฏิเสธ</button>
                  </td>
                </tr>
              `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
  refreshIcons();
  containerEl.querySelectorAll('[data-ln-ok]').forEach((b) => { b.onclick = () => runAdminCall(() => adminProcessLoan(b.dataset.lnOk, true), reloadAdmin); });
  containerEl.querySelectorAll('[data-ln-no]').forEach((b) => { b.onclick = () => runAdminCall(() => adminProcessLoan(b.dataset.lnNo, false), reloadAdmin); });
}

// ============================================================================
// 5. ตลาดหุ้น 8 ตัว, เหตุการณ์โลก, และข่าวสาร News Ticker (ตัด Week 20 Preview ออกแล้ว)
// ============================================================================
export function renderAdminMarketTab(containerEl, bundle, reloadAdmin) {
  containerEl.innerHTML = `
    <div class="fade-in">
      <div class="dungeon-panel" style="margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <h3 style="color:#fff;">สัปดาห์ปัจจุบัน: <span class="font-num" style="color:var(--arcane-gold-light);">Week ${bundle.settings.current_week}</span></h3>
          <div style="font-size:0.78rem; color:var(--text-secondary);">การสุ่มหุ้นอัตโนมัติทำงานทุก <b>วันพุธ & วันอาทิตย์</b> (หรือกดสุ่มเองด้านล่าง)</div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn-arcane" id="btn-adm-catalog-mgr">${iconHtml('sliders', 15)} จัดการอาชีพ / ธุรกิจ / สินค้า</button>
          <button class="btn-gold" id="btn-adm-fate-ev-mgr">${iconHtml('sparkles', 15)} จัดการไพ่โชคชะตา & เหตุการณ์โลก</button>
          <button class="btn-ghost" id="btn-adm-edit-wk">แก้ไขเลขสัปดาห์</button>
          <button class="btn-violet" id="btn-adm-global-ev">${iconHtml('globe', 16)} สุ่มเหตุการณ์โลก (เหลือ ${bundle.availableEvents.length})</button>
        </div>
      </div>

      <!-- จัดการข่าวสาร News Ticker (จุดแจ้งข่าวสำหรับครูหลังอัปเดต!) -->
      <div class="dungeon-panel" style="margin-bottom:16px;">
        <h4 style="color:var(--arcane-gold-light); margin-bottom:10px; display:flex; align-items:center; gap:8px;">
          ${iconHtml('megaphone', 18)} ประกาศข่าวสารขึ้นแถบวิ่งหน้าแรกของนักเรียน (News Ticker)
        </h4>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:8px; margin-bottom:10px;">
          <input type="text" id="nw-title" class="dungeon-input" placeholder="1. หัวข้อ (เช่น ค่าครองชีพ)" />
          <input type="text" id="nw-amt" class="dungeon-input font-num" placeholder="2. ตัวเลข (เช่น 500)" />
          <input type="text" id="nw-unit" class="dungeon-input" placeholder="3. หน่วย (เช่น MTB/สัปดาห์)" />
          <input type="text" id="nw-det" class="dungeon-input" placeholder="4. รายละเอียดเพิ่มเติม" />
        </div>
        <button class="btn-arcane" id="btn-post-news" style="width:100%;">ส่งประกาศขึ้นหน้าเว็บนักเรียน</button>
        <div style="margin-top:12px; display:grid; gap:6px;">
          ${bundle.news.map((n) => `
            <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(7,10,16,0.6); padding:8px 12px; border-radius:8px; font-size:0.82rem;">
              <span><b>${escapeHtml(n.title)}</b> ${escapeHtml(n.amount_display)} ${escapeHtml(n.unit)} ${escapeHtml(n.detail)}</span>
              <button class="btn-danger-outline" style="padding:3px 8px;" data-del-news="${escapeAttr(n.id)}">ลบ</button>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- กระดานควบคุมตลาดหุ้น 8 ตัว -->
      <div class="dungeon-panel">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
          <h4 style="color:var(--spore-cyan);">กระดานควบคุมตลาดหุ้น 8 ตัว (ในประเทศ & ต่างประเทศ)</h4>
          <button class="btn-gold" id="btn-rand-stocks-now">${iconHtml('shuffle', 15)} กดสุ่มปรับราคาหุ้น 8 ตัวทันที</button>
        </div>
        <div id="adm-pro-stock-board" style="margin-bottom:16px;"></div>
        <div style="overflow-x:auto;">
          <table class="dungeon-table">
            <thead><tr><th>รหัส</th><th>ชื่อหลักทรัพย์</th><th>ตลาด / ความเสี่ยง</th><th>ราคาปัจจุบัน</th><th>เปลี่ยน%</th><th></th></tr></thead>
            <tbody>
              ${bundle.stocks.map((s) => `
                <tr>
                  <td class="font-num" style="color:var(--spore-cyan);">${s.symbol}</td>
                  <td>${s.name}</td>
                  <td>${s.market_type} (${s.risk_level})</td>
                  <td class="font-num"><b>${Number(s.current_price).toLocaleString()} MTB</b></td>
                  <td class="font-num" style="color:${Number(s.change_pct) >= 0 ? '#10b981' : '#ef4444'};">${s.change_pct}%</td>
                  <td><button class="btn-ghost" style="padding:4px 10px; font-size:0.75rem;" data-edit-stk="${s.symbol}" data-price="${s.current_price}">ตั้งราคาเอง</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  refreshIcons();
  renderProStockBoard(document.getElementById('adm-pro-stock-board'), {
    stocks: bundle.stocks,
    stockHistory: bundle.stockHistory
  });

  document.getElementById('btn-adm-edit-wk').onclick = async () => {
    const r = await Swal.fire({ title: 'แก้ไขสัปดาห์ปัจจุบัน', input: 'number', inputValue: bundle.settings.current_week, showCancelButton: true });
    if (r.isConfirmed) await runAdminCall(() => adminUpdateWeek(r.value), reloadAdmin);
  };

  const openCatalogManagerModal = async (initialCat = 'shop_items') => {
    const [shopRes, bizRes, carRes] = await Promise.all([
      supabase.from('shop_items').select('*').order('code'),
      supabase.from('businesses').select('*').order('code'),
      supabase.from('careers').select('*').order('code')
    ]);
    let curCat = initialCat;
    const dataMap = {
      shop_items: shopRes.data || [],
      businesses: bizRes.data || [],
      careers: carRes.data || []
    };

    const openItemForm = async (prefill = null) => {
      let formHtml = '';
      if (curCat === 'shop_items') {
        formHtml = `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div><label>รหัสสินค้า</label><input id="cat-code" class="dungeon-input font-num" value="${prefill?.code || ''}" ${prefill ? 'readonly' : ''} /></div>
            <div><label>ชื่อสินค้า</label><input id="cat-name" class="dungeon-input" value="${prefill?.name || ''}" /></div>
            <div><label>ราคา (MTB)</label><input type="number" id="cat-price" class="dungeon-input font-num" value="${prefill?.price ?? 500}" /></div>
            <div><label>จำนวนจำกัด (ชิ้น)</label><input type="number" id="cat-max" class="dungeon-input font-num" value="${prefill?.max_qty ?? 5}" /></div>
            <div><label>+พลังงาน</label><input type="number" id="cat-se" class="dungeon-input font-num" value="${prefill?.stat_energy ?? 0}" /></div>
            <div><label>+ความรู้</label><input type="number" id="cat-sk" class="dungeon-input font-num" value="${prefill?.stat_knowledge ?? 0}" /></div>
            <div><label>+ความสุข</label><input type="number" id="cat-sh" class="dungeon-input font-num" value="${prefill?.stat_happiness ?? 0}" /></div>
            <div><label>+เครดิต</label><input type="number" id="cat-sc" class="dungeon-input font-num" value="${prefill?.stat_credit ?? 0}" /></div>
            <div style="grid-column:1/-1;"><label>เอฟเฟกต์พิเศษ (เช่น โชค25)</label><input id="cat-eff" class="dungeon-input" value="${prefill?.special_effect || ''}" /></div>
            <div style="grid-column:1/-1;"><label>ลิงก์รูปภาพ (/assets/... หรือ Drive URL)</label><input id="cat-pic" class="dungeon-input font-num" value="${prefill?.pic_url || ''}" /></div>
          </div>
        `;
      } else if (curCat === 'businesses') {
        formHtml = `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div><label>รหัสธุรกิจ</label><input id="cat-code" class="dungeon-input font-num" value="${prefill?.code || ''}" ${prefill ? 'readonly' : ''} /></div>
            <div><label>ชื่อธุรกิจ</label><input id="cat-name" class="dungeon-input" value="${prefill?.name || ''}" /></div>
            <div><label>ราคาเปิดสาขา (MTB)</label><input type="number" id="cat-price" class="dungeon-input font-num" value="${prefill?.price ?? 8000}" /></div>
            <div><label>รายได้/สัปดาห์ (MTB)</label><input type="number" id="cat-inc" class="dungeon-input font-num" value="${prefill?.weekly_income ?? 1200}" /></div>
            <div><label>สาขาสูงสุด</label><input type="number" id="cat-maxb" class="dungeon-input font-num" value="${prefill?.max_branches ?? 3}" /></div>
            <div><label>โซนแผนที่</label><input id="cat-zone" class="dungeon-input" value="${prefill?.map_zone || 'ตลาดเริ่มต้น'}" /></div>
            <div style="grid-column:1/-1;"><label>คำอธิบาย</label><input id="cat-desc" class="dungeon-input" value="${prefill?.description || ''}" /></div>
            <div style="grid-column:1/-1;"><label>ลิงก์รูปภาพ (/assets/... หรือ Drive URL)</label><input id="cat-pic" class="dungeon-input font-num" value="${prefill?.pic_url || ''}" /></div>
          </div>
        `;
      } else {
        formHtml = `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div><label>รหัสอาชีพ</label><input id="cat-code" class="dungeon-input font-num" value="${prefill?.code || ''}" ${prefill ? 'readonly' : ''} /></div>
            <div><label>ชื่อตำแหน่ง</label><input id="cat-name" class="dungeon-input" value="${prefill?.name || ''}" /></div>
            <div><label>สายอาชีพ</label><input id="cat-cat" class="dungeon-input" value="${prefill?.category || 'สายเทคโนโลยี'}" /></div>
            <div><label>เงินเดือน (MTB)</label><input type="number" id="cat-sal" class="dungeon-input font-num" value="${prefill?.salary ?? 3000}" /></div>
            <div><label>ต้องการความรู้</label><input type="number" id="cat-rk" class="dungeon-input font-num" value="${prefill?.req_knowledge ?? 10}" /></div>
            <div><label>ต้องการเครดิต</label><input type="number" id="cat-rc" class="dungeon-input font-num" value="${prefill?.req_credit ?? 10}" /></div>
            <div><label>ค่าดำเนินการ (MTB)</label><input type="number" id="cat-rm" class="dungeon-input font-num" value="${prefill?.req_money ?? 500}" /></div>
            <div><label>โอกาสสำเร็จ (%)</label><input type="number" id="cat-ch" class="dungeon-input font-num" value="${prefill?.upgrade_chance ?? 100}" /></div>
            <div style="grid-column:1/-1;"><label>โบนัสบำนาญ/กองทุน</label><input id="cat-bon" class="dungeon-input" value="${prefill?.bonus_type || ''}" /></div>
            <div style="grid-column:1/-1;"><label>ลิงก์รูปภาพ (/assets/... หรือ Drive URL)</label><input id="cat-pic" class="dungeon-input font-num" value="${prefill?.pic_url || ''}" /></div>
          </div>
        `;
      }

      const res = await Swal.fire({
        title: `${prefill ? 'แก้ไข' : 'เพิ่มใหม่'}: ${curCat === 'shop_items' ? 'สินค้าสหกรณ์' : (curCat === 'businesses' ? 'ธุรกิจ' : 'สายอาชีพ')}`,
        html: formHtml,
        width: 'min(94vw, 560px)',
        showCancelButton: true,
        confirmButtonText: 'บันทึก',
        preConfirm: () => {
          const code = document.getElementById('cat-code').value.trim();
          const name = document.getElementById('cat-name').value.trim();
          if (!code || !name) { Swal.showValidationMessage('กรอกรหัสและชื่อให้ครบ'); return false; }
          if (curCat === 'shop_items') {
            return {
              code, name,
              price: Number(document.getElementById('cat-price').value) || 0,
              max_qty: Number(document.getElementById('cat-max').value) || 1,
              stat_energy: Number(document.getElementById('cat-se').value) || 0,
              stat_knowledge: Number(document.getElementById('cat-sk').value) || 0,
              stat_happiness: Number(document.getElementById('cat-sh').value) || 0,
              stat_credit: Number(document.getElementById('cat-sc').value) || 0,
              special_effect: document.getElementById('cat-eff').value.trim(),
              pic_url: document.getElementById('cat-pic').value.trim(),
              is_open: prefill?.is_open ?? true
            };
          }
          if (curCat === 'businesses') {
            return {
              code, name,
              price: Number(document.getElementById('cat-price').value) || 0,
              weekly_income: Number(document.getElementById('cat-inc').value) || 0,
              max_branches: Number(document.getElementById('cat-maxb').value) || 1,
              map_zone: document.getElementById('cat-zone').value.trim(),
              description: document.getElementById('cat-desc').value.trim(),
              pic_url: document.getElementById('cat-pic').value.trim()
            };
          }
          return {
            code, name,
            category: document.getElementById('cat-cat').value.trim(),
            salary: Number(document.getElementById('cat-sal').value) || 0,
            req_knowledge: Number(document.getElementById('cat-rk').value) || 0,
            req_credit: Number(document.getElementById('cat-rc').value) || 0,
            req_money: Number(document.getElementById('cat-rm').value) || 0,
            upgrade_chance: Number(document.getElementById('cat-ch').value) || 100,
            bonus_type: document.getElementById('cat-bon').value.trim(),
            pic_url: document.getElementById('cat-pic').value.trim(),
            tax_energy: prefill?.tax_energy ?? 0,
            tax_knowledge: prefill?.tax_knowledge ?? 0,
            tax_happiness: prefill?.tax_happiness ?? 0,
            tax_credit: prefill?.tax_credit ?? 0,
            tax_money: prefill?.tax_money ?? 0
          };
        }
      });

      if (res.isConfirmed) {
        const { error } = await supabase.from(curCat).upsert(res.value, { onConflict: 'code' });
        if (error) await Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
        else {
          await adminLogAction('UPSERT_CATALOG', `${curCat}:${res.value.code}`, `${prefill ? 'แก้ไข' : 'เพิ่ม'} ${res.value.name}`);
          await Swal.fire({ icon: 'success', title: 'บันทึกสำเร็จ', timer: 1100, showConfirmButton: false });
        }
      }
      return openCatalogManagerModal(curCat);
    };

    const renderCatalogModalBody = () => {
      const rows = dataMap[curCat] || [];
      const listHtml = rows.map((r) => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border-radius:10px; background:rgba(7,10,16,0.7); border:1px solid var(--border-subtle); font-size:0.78rem;">
          <div>
            <b style="color:#fff;">[${r.code}] ${r.name}</b>
            <div class="font-num" style="color:var(--text-secondary); font-size:0.72rem;">
              ${curCat === 'shop_items' ? `ราคา ${fmt(r.price)} MTB | สูงสุด ${r.max_qty} | ${r.is_open ? 'เปิดขาย' : 'ปิดขาย'}` :
                (curCat === 'businesses' ? `ราคา ${fmt(r.price)} MTB | รายได้ +${fmt(r.weekly_income)}/wk | สูงสุด ${r.max_branches} สาขา` :
                `เงินเดือน ${fmt(r.salary)} MTB | โอกาส ${r.upgrade_chance}%`)}
            </div>
          </div>
          <div style="display:flex; gap:5px; flex-shrink:0; flex-wrap:wrap;">
            ${curCat === 'shop_items' ? `<button type="button" class="btn-ghost" style="padding:4px 8px; font-size:0.72rem;" data-cat-toggle="${r.code}">${r.is_open ? 'ปิดขาย' : 'เปิดขาย'}</button>` : ''}
            <button type="button" class="btn-arcane" style="padding:4px 8px; font-size:0.72rem;" data-cat-edit="${r.code}">แก้ไข</button>
            <button type="button" class="btn-danger-outline" style="padding:4px 8px; font-size:0.72rem;" data-cat-del="${r.code}">ลบ</button>
          </div>
        </div>
      `).join('') || '<p style="color:var(--text-muted); text-align:center;">ไม่มีข้อมูล</p>';

      return `
        <div style="display:flex; gap:6px; margin-bottom:10px; justify-content:center; flex-wrap:wrap;">
          <button type="button" class="${curCat === 'shop_items' ? 'btn-arcane' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-cat-tab="shop_items">สินค้าสหกรณ์ (${dataMap.shop_items.length})</button>
          <button type="button" class="${curCat === 'businesses' ? 'btn-gold' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-cat-tab="businesses">ธุรกิจ (${dataMap.businesses.length})</button>
          <button type="button" class="${curCat === 'careers' ? 'btn-violet' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-cat-tab="careers">สายอาชีพ (${dataMap.careers.length})</button>
          <button type="button" class="btn-gold" style="padding:6px 12px; font-size:0.78rem;" id="btn-adm-cat-add">+ เพิ่มรายการใหม่</button>
        </div>
        <div style="max-height:48vh; overflow-y:auto; display:grid; gap:6px; text-align:left;" id="adm-cat-list">${listHtml}</div>
      `;
    };

    const bindModalActions = () => {
      document.querySelectorAll('[data-cat-tab]').forEach((b) => {
        b.onclick = () => {
          curCat = b.dataset.catTab;
          Swal.getHtmlContainer().innerHTML = renderCatalogModalBody();
          bindModalActions();
        };
      });
      document.getElementById('btn-adm-cat-add').onclick = () => openItemForm(null);
      document.querySelectorAll('[data-cat-edit]').forEach((b) => {
        b.onclick = () => {
          const item = dataMap[curCat].find((x) => x.code === b.dataset.catEdit);
          if (item) openItemForm(item);
        };
      });
      document.querySelectorAll('[data-cat-toggle]').forEach((b) => {
        b.onclick = async () => {
          const item = dataMap.shop_items.find((x) => x.code === b.dataset.catToggle);
          if (!item) return;
          const nextOpen = !item.is_open;
          const { error } = await supabase.from('shop_items').update({ is_open: nextOpen }).eq('code', item.code);
          if (error) return Swal.showValidationMessage(`อัปเดตไม่สำเร็จ: ${error.message}`);
          item.is_open = nextOpen;
          adminLogAction('TOGGLE_SHOP_ITEM', item.code, `เปลี่ยนสถานะขายเป็น ${nextOpen}`);
          Swal.getHtmlContainer().innerHTML = renderCatalogModalBody();
          bindModalActions();
        };
      });
      document.querySelectorAll('[data-cat-del]').forEach((b) => {
        b.onclick = async () => {
          const code = b.dataset.catDel;
          const item = dataMap[curCat].find((x) => x.code === code);
          const conf = await Swal.fire({
            icon: 'warning',
            title: `ยืนยันลบ [${code}] ${item?.name || ''}?`,
            text: 'หากมีนักเรียนถือครองหรือเคยซื้อรายการนี้อยู่ อาจลบไม่ได้เพื่อรักษาประวัติ',
            showCancelButton: true,
            confirmButtonText: 'ยืนยันลบ'
          });
          if (conf.isConfirmed) {
            const { error } = await supabase.from(curCat).delete().eq('code', code);
            if (error) {
              await Swal.fire('ลบไม่สำเร็จ', `มีนักเรียนใช้งานข้อมูลนี้อยู่หรือติดสิทธิ์ฐานข้อมูล: ${error.message}`, 'error');
            } else {
              await adminLogAction('DELETE_CATALOG', `${curCat}:${code}`, `ลบ ${item?.name || code}`);
              await Swal.fire({ icon: 'success', title: 'ลบเรียบร้อย', timer: 1000, showConfirmButton: false });
            }
          }
          return openCatalogManagerModal(curCat);
        };
      });
    };

    await Swal.fire({
      title: 'จัดการข้อมูลระบบ (เพิ่ม / แก้ไข / เปิด-ปิดขาย / ลบ)',
      html: renderCatalogModalBody(),
      customClass: { popup: 'swal-wide' },
      confirmButtonText: 'ปิด',
      didOpen: bindModalActions
    });
  };

  document.getElementById('btn-adm-catalog-mgr').onclick = () => openCatalogManagerModal('shop_items');

  const openFateAndEventsManagerModal = async (initialTab = 'fate_cards') => {
    document.getElementById('global-loader').style.display = 'flex';
    let fateData;
    try {
      fateData = await adminGetFateAndEventsBundle();
      document.getElementById('global-loader').style.display = 'none';
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
      return Swal.fire('โหลดข้อมูลไม่สำเร็จ', err.message, 'error');
    }

    let curTab = initialTab;
    const fmtEff = (o) => {
      const p = [];
      if (Number(o.money)) p.push(`${Number(o.money) > 0 ? '+' : ''}${fmt(o.money)} MTB`);
      if (Number(o.energy)) p.push(`พลังงาน ${Number(o.energy) > 0 ? '+' : ''}${o.energy}`);
      if (Number(o.knowledge)) p.push(`ความรู้ ${Number(o.knowledge) > 0 ? '+' : ''}${o.knowledge}`);
      if (Number(o.happiness)) p.push(`ความสุข ${Number(o.happiness) > 0 ? '+' : ''}${o.happiness}`);
      if (Number(o.credit)) p.push(`เครดิต ${Number(o.credit) > 0 ? '+' : ''}${o.credit}`);
      if (Number(o.luck)) p.push(`โชค ${Number(o.luck) > 0 ? '+' : ''}${o.luck}`);
      return p.join(' · ') || 'ไม่มีผลต่อค่าสถานะ';
    };

    const openEditorForm = async (prefill = null) => {
      const isFate = curTab === 'fate_cards';
      const res = await Swal.fire({
        title: `${prefill ? 'แก้ไข' : 'เพิ่มใหม่'}: ${isFate ? 'ไพ่โชคชะตา' : 'เหตุการณ์โลก'}`,
        width: 'min(94vw, 560px)',
        html: `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div style="grid-column:1/-1;">
              <label>${isFate ? 'ชื่อไพ่โชคชะตา' : 'ชื่อเหตุการณ์โลก'}</label>
              <input type="text" id="fe-title" class="dungeon-input" value="${escapeAttr(isFate ? (prefill?.name || '') : (prefill?.title || ''))}" />
            </div>
            ${!isFate ? `
              <div style="grid-column:1/-1;">
                <label>คำอธิบายเหตุการณ์</label>
                <textarea id="fe-desc" class="dungeon-input" rows="2">${escapeHtml(prefill?.description || '')}</textarea>
              </div>
            ` : ''}
            <div><label>เงินสด (MTB)</label><input type="number" id="fe-m" class="dungeon-input font-num" value="${prefill?.money ?? 0}" /></div>
            <div><label>พลังงาน</label><input type="number" id="fe-e" class="dungeon-input font-num" value="${prefill?.energy ?? 0}" /></div>
            <div><label>ความรู้</label><input type="number" id="fe-k" class="dungeon-input font-num" value="${prefill?.knowledge ?? 0}" /></div>
            <div><label>ความสุข</label><input type="number" id="fe-h" class="dungeon-input font-num" value="${prefill?.happiness ?? 0}" /></div>
            <div><label>เครดิต</label><input type="number" id="fe-c" class="dungeon-input font-num" value="${prefill?.credit ?? 0}" /></div>
            <div><label>โชค</label><input type="number" id="fe-l" class="dungeon-input font-num" value="${prefill?.luck ?? 0}" /></div>
            <div style="grid-column:1/-1;">
              <label style="color:#fcd34d;">ลิงก์รูปด้านหน้าการ์ด (URL หรือ Google Drive)</label>
              <input type="text" id="fe-front" class="dungeon-input font-num" value="${escapeAttr(prefill?.pic_front || '')}" placeholder="https://..." />
            </div>
            <div style="grid-column:1/-1;">
              <label style="color:#2dd4bf;">ลิงก์รูปด้านหลังการ์ด (URL หรือ Google Drive)</label>
              <input type="text" id="fe-back" class="dungeon-input font-num" value="${escapeAttr(prefill?.pic_back || '')}" placeholder="https://..." />
            </div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'บันทึก',
        confirmButtonColor: '#2dd4bf',
        preConfirm: () => {
          const titleVal = document.getElementById('fe-title').value.trim();
          if (!titleVal) {
            Swal.showValidationMessage(isFate ? 'กรุณากรอกชื่อไพ่โชคชะตา' : 'กรุณากรอกชื่อเหตุการณ์โลก');
            return false;
          }
          const obj = {
            pic_front: document.getElementById('fe-front').value.trim(),
            pic_back: document.getElementById('fe-back').value.trim(),
            money: Number(document.getElementById('fe-m').value) || 0,
            energy: Number(document.getElementById('fe-e').value) || 0,
            knowledge: Number(document.getElementById('fe-k').value) || 0,
            happiness: Number(document.getElementById('fe-h').value) || 0,
            credit: Number(document.getElementById('fe-c').value) || 0,
            luck: Number(document.getElementById('fe-l').value) || 0
          };
          if (isFate) return { ...obj, name: titleVal };
          return {
            ...obj,
            title: titleVal,
            description: document.getElementById('fe-desc').value.trim() || '-'
          };
        }
      });

      if (res.isConfirmed) {
        document.getElementById('global-loader').style.display = 'flex';
        try {
          if (isFate) await adminSaveFateCard(res.value, prefill?.id || null);
          else await adminSaveGlobalEvent(res.value, prefill?.id || null);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire({ icon: 'success', title: 'บันทึกเรียบร้อย!', timer: 1000, showConfirmButton: false });
          if (!isFate) reloadAdmin();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('บันทึกไม่สำเร็จ', err.message, 'error');
        }
      }
      return openFateAndEventsManagerModal(curTab);
    };

    const renderBody = () => {
      const isFate = curTab === 'fate_cards';
      const rows = isFate ? fateData.fateCards : fateData.globalEvents;
      const usedCount = fateData.globalEvents.filter((x) => x.is_used).length;

      const listHtml = rows.map((row) => {
        const titleTxt = isFate ? row.name : row.title;
        const thumbUrl = normalizeEvPicUrl(row.pic_front || row.pic_back);
        const thumbFb = getEvFallbackUrl(row.pic_front || row.pic_back);
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 10px; border-radius:10px; background:rgba(7,10,16,0.72); border:1px solid ${!isFate && row.is_used ? 'rgba(239,68,68,0.35)' : 'var(--border-subtle)'}; font-size:0.78rem;">
            <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
              <div style="width:42px; height:58px; border-radius:7px; overflow:hidden; flex-shrink:0; background:#0f172a; border:1px solid var(--border-subtle); display:flex; align-items:center; justify-content:center; color:var(--arcane-gold-light);">
                ${thumbUrl
                  ? `<img src="${escapeAttr(thumbUrl)}" data-fb="${escapeAttr(thumbFb)}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />`
                  : iconHtml(isFate ? 'sparkles' : 'globe', 18)}
              </div>
              <div style="min-width:0; flex:1;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <b style="color:#fff;">${escapeHtml(titleTxt)}</b>
                  ${!isFate ? `<span class="badge-arcane ${row.is_used ? 'badge-danger' : 'badge-cyan'}" style="font-size:0.64rem;">${row.is_used ? 'สุ่มใช้แล้ว' : 'ยังไม่ถูกสุ่ม'}</span>` : ''}
                </div>
                ${!isFate && row.description ? `<div style="font-size:0.71rem; color:var(--text-secondary); margin-top:2px;">${escapeHtml(row.description)}</div>` : ''}
                <div class="font-num" style="font-size:0.71rem; color:var(--arcane-gold-light); margin-top:2px;">${escapeHtml(fmtEff(row))}</div>
              </div>
            </div>
            <div style="display:flex; gap:5px; flex-shrink:0; flex-wrap:wrap;">
              ${!isFate && row.is_used ? `<button type="button" class="btn-gold" style="padding:4px 8px; font-size:0.7rem;" data-fe-reset="${escapeAttr(row.id)}">รีเซ็ตใช้ใหม่</button>` : ''}
              <button type="button" class="btn-arcane" style="padding:4px 8px; font-size:0.72rem;" data-fe-edit="${escapeAttr(row.id)}">แก้ไข</button>
              <button type="button" class="btn-danger-outline" style="padding:4px 8px; font-size:0.72rem;" data-fe-del="${escapeAttr(row.id)}">ลบ</button>
            </div>
          </div>
        `;
      }).join('') || '<p style="color:var(--text-muted); text-align:center; padding:18px;">ยังไม่มีข้อมูลในหมวดนี้</p>';

      return `
        <div style="display:flex; gap:6px; margin-bottom:10px; justify-content:center; flex-wrap:wrap;">
          <button type="button" class="${curTab === 'fate_cards' ? 'btn-gold' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-fe-tab="fate_cards">ไพ่โชคชะตา (${fateData.fateCards.length})</button>
          <button type="button" class="${curTab === 'global_events' ? 'btn-violet' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-fe-tab="global_events">เหตุการณ์โลก (${fateData.globalEvents.length})</button>
          <button type="button" class="btn-arcane" style="padding:6px 12px; font-size:0.78rem;" id="btn-fe-add">+ เพิ่มรายการใหม่</button>
          ${!isFate && usedCount > 0 ? `<button type="button" class="btn-ghost" style="padding:6px 12px; font-size:0.78rem; border-color:#f59e0b; color:#fcd34d;" id="btn-fe-reset-all">รีเซ็ตที่ใช้แล้วทั้งหมด (${usedCount})</button>` : ''}
        </div>
        <div style="max-height:50vh; overflow-y:auto; display:grid; gap:7px; text-align:left;">${listHtml}</div>
      `;
    };

    const bindActions = () => {
      refreshIcons();
      document.querySelectorAll('[data-fe-tab]').forEach((b) => {
        b.onclick = () => {
          curTab = b.dataset.feTab;
          Swal.getHtmlContainer().innerHTML = renderBody();
          bindActions();
        };
      });
      document.getElementById('btn-fe-add').onclick = () => openEditorForm(null);
      document.getElementById('btn-fe-reset-all')?.addEventListener('click', async () => {
        const c = await Swal.fire({
          icon: 'question',
          title: 'รีเซ็ตเหตุการณ์โลกที่ใช้แล้วทั้งหมด?',
          text: 'เหตุการณ์ทั้งหมดจะกลับมาอยู่ในกองให้สุ่มใหม่ได้อีกครั้ง',
          showCancelButton: true,
          confirmButtonText: 'ยืนยันรีเซ็ตทั้งหมด'
        });
        if (c.isConfirmed) {
          await adminResetGlobalEventUsage(null);
          reloadAdmin();
        }
        openFateAndEventsManagerModal(curTab);
      });
      document.querySelectorAll('[data-fe-reset]').forEach((b) => {
        b.onclick = async () => {
          const item = fateData.globalEvents.find((x) => String(x.id) === b.dataset.feReset);
          await adminResetGlobalEventUsage(b.dataset.feReset, item?.title || '');
          reloadAdmin();
          openFateAndEventsManagerModal(curTab);
        };
      });
      document.querySelectorAll('[data-fe-edit]').forEach((b) => {
        b.onclick = () => {
          const pool = curTab === 'fate_cards' ? fateData.fateCards : fateData.globalEvents;
          const item = pool.find((x) => String(x.id) === b.dataset.feEdit);
          if (item) openEditorForm(item);
        };
      });
      document.querySelectorAll('[data-fe-del]').forEach((b) => {
        b.onclick = async () => {
          const isFate = curTab === 'fate_cards';
          const pool = isFate ? fateData.fateCards : fateData.globalEvents;
          const item = pool.find((x) => String(x.id) === b.dataset.feDel);
          const nameTxt = isFate ? item?.name : item?.title;
          const conf = await Swal.fire({
            icon: 'warning',
            title: `ยืนยันลบ "${nameTxt || ''}"?`,
            showCancelButton: true,
            confirmButtonText: 'ยืนยันลบ'
          });
          if (conf.isConfirmed) {
            try {
              if (isFate) await adminDeleteFateCard(b.dataset.feDel, nameTxt);
              else {
                await adminDeleteGlobalEvent(b.dataset.feDel, nameTxt);
                reloadAdmin();
              }
              await Swal.fire({ icon: 'success', title: 'ลบเรียบร้อย', timer: 900, showConfirmButton: false });
            } catch (err) {
              await Swal.fire('ลบไม่สำเร็จ', err.message, 'error');
            }
          }
          openFateAndEventsManagerModal(curTab);
        };
      });
    };

    await Swal.fire({
      title: 'จัดการไพ่โชคชะตา & เหตุการณ์โลก',
      html: renderBody(),
      customClass: { popup: 'swal-wide' },
      confirmButtonText: 'ปิด',
      didOpen: bindActions
    });
  };

  document.getElementById('btn-adm-fate-ev-mgr').onclick = () => openFateAndEventsManagerModal('fate_cards');

  document.getElementById('btn-post-news').onclick = async () => {
    const title = document.getElementById('nw-title').value.trim();
    if (!title) return Swal.fire('แจ้งเตือน', 'กรอกหัวข้อข่าวก่อน', 'warning');
    await runAdminCall(() => adminPostNews({
      title,
      amount_display: document.getElementById('nw-amt').value.trim(),
      unit: document.getElementById('nw-unit').value.trim(),
      detail: document.getElementById('nw-det').value.trim()
    }), reloadAdmin);
  };

  containerEl.querySelectorAll('[data-del-news]').forEach((b) => {
    b.onclick = () => runAdminCall(() => adminDeleteNews(b.dataset.delNews), reloadAdmin);
  });

  document.getElementById('btn-rand-stocks-now').onclick = () => runAdminCall(() => adminRandomizeStocks(), reloadAdmin);

  containerEl.querySelectorAll('[data-edit-stk]').forEach((b) => {
    b.onclick = async () => {
      const r = await Swal.fire({ title: `ตั้งราคาใหม่: ${b.dataset.editStk}`, input: 'number', inputValue: b.dataset.price, inputAttributes: { step: 'any' }, showCancelButton: true });
      if (r.isConfirmed) await runAdminCall(() => adminManualStockPrice(b.dataset.editStk, r.value), reloadAdmin);
    };
  });

  document.getElementById('btn-adm-global-ev').onclick = async () => {
    if (bundle.availableEvents.length === 0) return Swal.fire('ใช้ครบแล้ว', 'ไม่มีเหตุการณ์โลกที่ยังไม่เคยใช้อีกแล้ว', 'info');
    const shuffled = [...bundle.availableEvents].sort(() => Math.random() - 0.5);
    const defaultBackRaw = bundle.availableEvents.find((e) => e.pic_back)?.pic_back || '';

    const cardsHtml = shuffled.map((ev) => {
      const rawBack = ev.pic_back || defaultBackRaw;
      const backUrl = normalizeEvPicUrl(rawBack);
      const backFb = getEvFallbackUrl(rawBack);
      return `
        <button class="global-event-card-btn" data-pick-ev="${ev.id}">
          ${backUrl
            ? `<img src="${backUrl}" data-fallback="${backFb}" alt="Global Event Card" referrerpolicy="no-referrer" loading="lazy"
                    style="width:100%; height:100%; object-fit:cover; display:block;"
                    onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
               <span style="display:none; flex-direction:column; align-items:center; justify-content:center; gap:6px; padding:10px; text-align:center;">${iconHtml('globe', 28)}<span class="font-display" style="font-size:0.75rem;">GLOBAL EVENT</span></span>`
            : `<span style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; padding:10px; text-align:center;">${iconHtml('globe', 28)}<span class="font-display" style="font-size:0.75rem;">GLOBAL EVENT</span></span>`}
        </button>
      `;
    }).join('');

    await Swal.fire({
      title: `สุ่มเหตุการณ์โลก (เหลือ ${shuffled.length} ใบ — ส่งผลทุกคนทันที!)`,
      html: `<div class="global-event-board">${cardsHtml}</div>`,
      customClass: { popup: 'swal-events-wide' },
      showConfirmButton: false,
      showCloseButton: true,
      didOpen: () => {
        refreshIcons();
        document.querySelectorAll('[data-pick-ev]').forEach((btn) => {
          btn.onclick = async () => {
            Swal.close();
            document.getElementById('global-loader').style.display = 'flex';
            try {
              const ev = await adminApplyGlobalEvent(btn.dataset.pickEv);
              document.getElementById('global-loader').style.display = 'none';

              const frontUrl = normalizeEvPicUrl(ev.pic_front);
              const frontFb = getEvFallbackUrl(ev.pic_front);
              const fmtSigned = (v, prefix = '') => `${Number(v) > 0 ? '+' : ''}${prefix}${Number(v || 0).toLocaleString('en-US')}`;
              const clr = (v) => (Number(v) > 0 ? '#10b981' : (Number(v) < 0 ? '#ef4444' : '#94a3b8'));

              await Swal.fire({
                title: `EVENT: ${ev.title}`,
                html: `
                  ${frontUrl
                    ? `<img src="${frontUrl}" data-fallback="${frontFb}" alt="${String(ev.title || '').replace(/"/g, '&quot;')}" referrerpolicy="no-referrer"
                            class="global-event-reveal-img"
                            onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';}" />`
                    : ''}
                  <div style="font-size:0.9rem; color:#e2e8f0; margin-bottom:12px; line-height:1.5;">${ev.description}</div>
                  <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap:8px; text-align:left;" class="font-num">
                    <div class="stat-tile"><span>เงินสด</span><b style="color:${clr(ev.money)};">${fmtSigned(ev.money)} MTB</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#f59e0b;">${iconHtml('zap', 13)}</span> พลังงาน</span><b style="color:${clr(ev.energy)};">${fmtSigned(ev.energy)}</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#38bdf8;">${iconHtml('brain', 13)}</span> ความรู้</span><b style="color:${clr(ev.knowledge)};">${fmtSigned(ev.knowledge)}</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#10b981;">${iconHtml('smile', 13)}</span> ความสุข</span><b style="color:${clr(ev.happiness)};">${fmtSigned(ev.happiness)}</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#a78bfa;">${iconHtml('briefcase', 13)}</span> เครดิต</span><b style="color:${clr(ev.credit)};">${fmtSigned(ev.credit)}</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#2dd4bf;">${iconHtml('clover', 13)}</span> โชค</span><b style="color:${clr(ev.luck)};">${fmtSigned(ev.luck)}</b></div>
                  </div>
                `,
                confirmButtonText: 'รับทราบเหตุการณ์โลก',
                confirmButtonColor: '#8b5cf6',
                didOpen: () => refreshIcons()
              });
              reloadAdmin();
            } catch (err) {
              document.getElementById('global-loader').style.display = 'none';
              Swal.fire('ผิดพลาด', err.message, 'error');
            }
          };
        });
      }
    });
  };
}

// ============================================================================
// 6. กองสลากโฉมใหม่ (เปิดงวดใหม่ + ปิดรับ + ประกาศผลอัตโนมัติ)
// ============================================================================
export function renderAdminLottoTab(containerEl, bundle, reloadAdmin) {
  const closedOrOpen = bundle.lottoPeriods.filter((p) => p.status !== 'ประกาศผลแล้ว');

  containerEl.innerHTML = `
    <div class="dungeon-panel fade-in">
      <h3 style="color:var(--arcane-gold-light); margin-bottom:14px; display:flex; align-items:center; gap:8px;">
        ${iconHtml('ticket', 20)} กองสลากกินแบ่งห้องเรียน
      </h3>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:12px; margin-bottom:18px;">
        <div style="background:rgba(7,10,16,0.65); padding:14px; border-radius:12px; border:1px solid var(--border-arcane);">
          <b style="color:var(--spore-cyan);">1. เปิดขายงวดใหม่ (ตั้งเวลาปิดอัตโนมัติได้)</b>
          <div style="display:grid; gap:8px; margin-top:8px;">
            <input type="text" id="lt-new-period" class="dungeon-input font-num" placeholder="ชื่องวด เช่น งวดที่ 1 (16/12)" />
            <div>
              <label style="font-size:0.74rem; color:var(--text-secondary); display:block; margin-bottom:5px;">วัน-เวลาปิดรับซื้ออัตโนมัติ (ไม่บังคับ):</label>
              <input type="hidden" id="lt-close-at" value="" />
              <button type="button" id="btn-lt-picker-toggle" class="lt-picker-trigger">
                <span style="display:flex; align-items:center; gap:8px; min-width:0;">
                  <span style="color:var(--spore-cyan); flex-shrink:0;">${iconHtml('calendar-clock', 16)}</span>
                  <span id="lt-close-preview" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">ไม่ตั้งเวลา (กดปิดด้วยตนเอง)</span>
                </span>
                <span style="color:var(--arcane-gold-light); flex-shrink:0;">${iconHtml('chevron-down', 15)}</span>
              </button>

              <div id="lt-picker-popover" class="lt-picker-popover" style="display:none;">
                <div class="lt-cal-header">
                  <button type="button" class="btn-ghost" id="lt-cal-prev" style="padding:4px 9px;">${iconHtml('chevron-left', 14)}</button>
                  <span id="lt-cal-month-label"></span>
                  <button type="button" class="btn-ghost" id="lt-cal-next" style="padding:4px 9px;">${iconHtml('chevron-right', 14)}</button>
                </div>
                <div class="lt-cal-weekdays"><span>อา</span><span>จ</span><span>อ</span><span>พ</span><span>พฤ</span><span>ศ</span><span>ส</span></div>
                <div class="lt-cal-days" id="lt-cal-days"></div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px;">
                  <div>
                    <label style="font-size:0.7rem; color:var(--text-secondary);">ชั่วโมง</label>
                    <select id="lt-pick-hr" class="dungeon-input font-num" style="padding:6px 10px;">
                      ${Array.from({ length: 24 }, (_, h) => `<option value="${String(h).padStart(2, '0')}" ${h === 15 ? 'selected' : ''}>${String(h).padStart(2, '0')} น.</option>`).join('')}
                    </select>
                  </div>
                  <div>
                    <label style="font-size:0.7rem; color:var(--text-secondary);">นาที</label>
                    <select id="lt-pick-min" class="dungeon-input font-num" style="padding:6px 10px;">
                      ${['00', '15', '30', '45'].map((m) => `<option value="${m}">${m} นาที</option>`).join('')}
                    </select>
                  </div>
                </div>

                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:10px;">
                  <button type="button" class="btn-ghost" style="padding:4px 9px; font-size:0.72rem;" data-lt-preset="today16">วันนี้ 16:00</button>
                  <button type="button" class="btn-ghost" style="padding:4px 9px; font-size:0.72rem;" data-lt-preset="tomorrow16">พรุ่งนี้ 16:00</button>
                  <button type="button" class="btn-ghost" style="padding:4px 9px; font-size:0.72rem;" data-lt-preset="fri15">ศุกร์ 15:00</button>
                  <button type="button" class="btn-danger-outline" style="padding:4px 9px; font-size:0.72rem;" data-lt-preset="clear">ล้างเวลา</button>
                </div>
              </div>
            </div>
            <button class="btn-arcane" id="btn-lt-open" style="width:100%;">เปิดขายงวดนี้</button>
          </div>
          ${bundle.lottoPeriods.filter((p) => p.status !== 'ประกาศผลแล้ว').length > 0 ? `
            <div style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--border-subtle); font-size:0.74rem; color:#cbd5e1; display:grid; gap:4px;">
              ${bundle.lottoPeriods.filter((p) => p.status !== 'ประกาศผลแล้ว').map((p) =>
                `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                  <span>• <b>${p.period_code}</b> [${p.status}] ${p.close_at ? `<span style="color:#fcd34d;">(${new Date(p.close_at).toLocaleString('th-TH')})</span>` : ''}</span>
                  <button type="button" class="btn-danger-outline" style="padding:2px 7px; font-size:0.68rem;" data-del-lotto="${p.id}">ลบงวด</button>
                </div>`
              ).join('')}
            </div>
          ` : ''}
        </div>

        <div style="background:rgba(7,10,16,0.65); padding:14px; border-radius:12px; border:1px solid rgba(239,68,68,0.35);">
          <b style="color:#fca5a5;">2. ปิดรับการซื้อหวย</b>
          <p style="font-size:0.75rem; color:var(--text-secondary); margin:4px 0 8px;">เปลี่ยนงวดที่ "เปิดขาย" ทั้งหมดเป็น "ปิดขาย"</p>
          <button class="btn-danger-outline" id="btn-lt-close" style="width:100%;">ปิดการขายงวดปัจจุบัน</button>
        </div>
      </div>

      <div style="background:rgba(7,10,16,0.65); padding:16px; border-radius:12px; border:1px solid var(--border-gold);">
        <b style="color:var(--arcane-gold-light);">3. ออกรางวัล & โอนเงินรางวัลอัตโนมัติ (หักภาษี 0.5%)</b>
        <select id="lt-ann-period" class="dungeon-input font-num" style="margin:10px 0;">
          ${closedOrOpen.map((p) => `<option value="${p.period_code}">${p.period_code} (${p.status})</option>`).join('') || '<option value="">ไม่มีงวดที่รอประกาศผล</option>'}
        </select>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap:8px; margin-bottom:12px;">
          <input type="text" id="lt-p1" class="dungeon-input font-num" maxlength="6" placeholder="รางวัลที่ 1 (6 หลัก)" />
          <input type="text" id="lt-p2" class="dungeon-input font-num" maxlength="2" placeholder="ท้าย 2 ตัว (2 หลัก)" />
          <input type="text" id="lt-f1" class="dungeon-input font-num" maxlength="3" placeholder="หน้า 3 ตัว (1)" />
          <input type="text" id="lt-f2" class="dungeon-input font-num" maxlength="3" placeholder="หน้า 3 ตัว (2)" />
          <input type="text" id="lt-b1" class="dungeon-input font-num" maxlength="3" placeholder="ท้าย 3 ตัว (1)" />
          <input type="text" id="lt-b2" class="dungeon-input font-num" maxlength="3" placeholder="ท้าย 3 ตัว (2)" />
        </div>
        <button class="btn-gold" id="btn-lt-announce" style="width:100%;">ประกาศผลและจ่ายรางวัลเลย!</button>
      </div>
    </div>
  `;
  refreshIcons();

  const ltCloseInp = document.getElementById('lt-close-at');
  const ltClosePrev = document.getElementById('lt-close-preview');
  const ltPopover = document.getElementById('lt-picker-popover');
  const ltToggle = document.getElementById('btn-lt-picker-toggle');
  const ltHr = document.getElementById('lt-pick-hr');
  const ltMin = document.getElementById('lt-pick-min');

  const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const todayDate = new Date();
  let viewYear = todayDate.getFullYear();
  let viewMonth = todayDate.getMonth();
  let pickedDate = null;

  const toLocalInpVal = (d) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const syncPickedToInput = () => {
    if (!pickedDate) {
      ltCloseInp.value = '';
      ltClosePrev.textContent = 'ไม่ตั้งเวลา (กดปิดด้วยตนเอง)';
      ltClosePrev.style.color = '#94a3b8';
      return;
    }
    const d = new Date(pickedDate.getFullYear(), pickedDate.getMonth(), pickedDate.getDate(), Number(ltHr.value), Number(ltMin.value), 0);
    ltCloseInp.value = toLocalInpVal(d);
    ltClosePrev.textContent = 'ปิดรับ: ' + d.toLocaleString('th-TH', {
      weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    }) + ' น.';
    ltClosePrev.style.color = '#fcd34d';
  };

  const renderCalendar = () => {
    document.getElementById('lt-cal-month-label').textContent = `${thaiMonths[viewMonth]} ${viewYear + 543}`;
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysEl = document.getElementById('lt-cal-days');
    let html = '';
    for (let i = 0; i < firstDow; i++) html += `<button type="button" class="lt-cal-day is-empty" disabled></button>`;
    for (let day = 1; day <= totalDays; day++) {
      const isToday = viewYear === todayDate.getFullYear() && viewMonth === todayDate.getMonth() && day === todayDate.getDate();
      const isSel = pickedDate && viewYear === pickedDate.getFullYear() && viewMonth === pickedDate.getMonth() && day === pickedDate.getDate();
      html += `<button type="button" class="lt-cal-day ${isToday ? 'is-today' : ''} ${isSel ? 'is-selected' : ''}" data-pick-day="${day}">${day}</button>`;
    }
    daysEl.innerHTML = html;
    daysEl.querySelectorAll('[data-pick-day]').forEach((b) => {
      b.onclick = () => {
        pickedDate = new Date(viewYear, viewMonth, Number(b.dataset.pickDay));
        syncPickedToInput();
        renderCalendar();
      };
    });
  };

  ltToggle.onclick = () => {
    const show = ltPopover.style.display === 'none';
    ltPopover.style.display = show ? 'block' : 'none';
    if (show) renderCalendar();
  };
  document.getElementById('lt-cal-prev').onclick = () => {
    viewMonth--;
    if (viewMonth < 0) { viewMonth = 11; viewYear--; }
    renderCalendar();
  };
  document.getElementById('lt-cal-next').onclick = () => {
    viewMonth++;
    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    renderCalendar();
  };
  ltHr.onchange = () => { if (!pickedDate) pickedDate = new Date(); syncPickedToInput(); renderCalendar(); };
  ltMin.onchange = () => { if (!pickedDate) pickedDate = new Date(); syncPickedToInput(); renderCalendar(); };

  containerEl.querySelectorAll('[data-lt-preset]').forEach((b) => {
    b.onclick = () => {
      const mode = b.dataset.ltPreset;
      const now = new Date();
      if (mode === 'clear') {
        pickedDate = null;
      } else {
        if (mode === 'tomorrow16') now.setDate(now.getDate() + 1);
        if (mode === 'fri15') {
          const diff = (5 - now.getDay() + 7) % 7 || 7;
          now.setDate(now.getDate() + diff);
        }
        pickedDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        viewYear = pickedDate.getFullYear();
        viewMonth = pickedDate.getMonth();
        ltHr.value = mode === 'fri15' ? '15' : '16';
        ltMin.value = '00';
      }
      syncPickedToInput();
      renderCalendar();
    };
  });

  syncPickedToInput();

  document.getElementById('btn-lt-open').onclick = () => {
    const p = document.getElementById('lt-new-period').value.trim();
    const closeAt = ltCloseInp.value;
    if (!p) return Swal.fire('แจ้งเตือน', 'ระบุชื่องวดก่อน', 'warning');
    runAdminCall(() => adminCreateLottoPeriod(p, closeAt || null), reloadAdmin);
  };
  document.getElementById('btn-lt-close').onclick = () => runAdminCall(() => adminCloseLottoSales(), reloadAdmin);
  containerEl.querySelectorAll('[data-del-lotto]').forEach((b) => {
    b.onclick = async () => {
      const c = await Swal.fire({
        icon: 'warning',
        title: 'ยืนยันลบงวดสลากนี้?',
        text: 'หากมีนักเรียนซื้อสลากในงวดนี้ไปแล้ว ระบบจะคืนเงิน 80 MTB/ใบ ให้อัตโนมัติ',
        showCancelButton: true,
        confirmButtonText: 'ยืนยันลบ & คืนเงิน'
      });
      if (c.isConfirmed) await runAdminCall(() => adminDeleteLottoPeriod(b.dataset.delLotto), reloadAdmin);
    };
  });
  document.getElementById('btn-lt-announce').onclick = () => {
    const payload = {
      period: document.getElementById('lt-ann-period').value,
      p1: document.getElementById('lt-p1').value.trim(),
      p2: document.getElementById('lt-p2').value.trim(),
      p3f1: document.getElementById('lt-f1').value.trim(),
      p3f2: document.getElementById('lt-f2').value.trim(),
      p3b1: document.getElementById('lt-b1').value.trim(),
      p3b2: document.getElementById('lt-b2').value.trim()
    };
    if (!payload.period || payload.p1.length !== 6 || payload.p2.length !== 2) return Swal.fire('ข้อมูลไม่ครบ', 'กรอกเลขรางวัลให้ครบหลักครับ', 'warning');
    runAdminCall(() => adminAnnounceLotto(payload), reloadAdmin);
  };
}

// ============================================================================
// 7. สรุปรายสัปดาห์ (อัตโนมัติทุกวันศุกร์ 17:00 น. + พรีวิว + ปุ่มกดเสริม)
// ============================================================================
export function renderAdminWeeklyTab(containerEl, bundle, reloadAdmin) {
  const lastRun = bundle.settings.last_weekly_settlement
    ? new Date(bundle.settings.last_weekly_settlement).toLocaleString('th-TH')
    : 'ยังไม่เคยรันสรุปสัปดาห์';
  const curTerm = bundle.settings.term_no || 1;
  const curYear = bundle.settings.academic_year || '2569';
  const termClosed = Boolean(bundle.settings.term_closed);

  containerEl.innerHTML = `
    <div class="fade-in" style="display:grid; gap:16px;">
      <!-- ศูนย์ปิดภาคเรียน & เปิดปีการศึกษาใหม่ / เลื่อนชั้น -->
      <div class="dungeon-panel dungeon-panel-gold">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h3 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:8px;">
                ${iconHtml('graduation-cap', 20)} ภาคเรียนที่ ${curTerm}/${curYear}
              </h3>
              <span class="badge-arcane ${termClosed ? 'badge-danger' : 'badge-cyan'}">${termClosed ? 'ปิดภาคเรียนแล้ว' : 'กำลังเปิดภาคเรียน'}</span>
            </div>
            <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:4px;">
              ปุ่มปิดภาคเรียนจะคืนเงินฝากประจำ (+4%) & กองทุนบำนาญทั้งหมด และเก็บ Snapshot ถาวรไว้ในคลังประวัติก่อนเริ่มเทอม/ปีการศึกษาใหม่
            </p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-ghost" id="btn-view-adm-archives" style="padding:8px 13px; font-size:0.8rem;">
              ${iconHtml('archive', 15)} ดูประวัติภาคเรียนเก่า
            </button>
            <button type="button" class="btn-gold" id="btn-close-term-finale" style="padding:8px 14px; font-size:0.8rem;" ${termClosed ? 'disabled' : ''}>
              ${iconHtml('award', 15)} ปิดภาคเรียน (End-of-Term)
            </button>
            <button type="button" class="btn-violet" id="btn-start-new-season" style="padding:8px 14px; font-size:0.8rem;">
              ${iconHtml('sparkles', 15)} เปิดปีการศึกษาใหม่ / ขึ้นเทอมใหม่
            </button>
          </div>
        </div>
      </div>

      <div class="dungeon-panel">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <div>
            <h3 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
              ${iconHtml('calendar-clock', 19)} ระบบโอนเงิน & สรุปประจำสัปดาห์ที่ ${bundle.settings.current_week}
            </h3>
            <p style="font-size:0.8rem; color:var(--text-secondary); margin-top:4px;">
              ระบบตั้งเวลาทำงาน <b>อัตโนมัติทุกวันศุกร์ เวลา 17:00 น.</b> &bull; รันล่าสุด: <b style="color:#fcd34d;">${lastRun}</b>
            </p>
          </div>
          <button class="btn-gold" id="btn-force-weekly">${iconHtml('play-circle', 16)} กดรันสรุปสัปดาห์ด้วยตนเองทันที</button>
        </div>

        <div style="overflow-x:auto;">
          <table class="dungeon-table">
            <thead><tr><th>ชื่อ-สกุล</th><th>อาชีพ</th><th>เงินเดือนสุทธิ</th><th>เงินสด</th><th>ธนาคาร</th><th>หนี้</th><th>Net Worth</th><th>อันดับ</th></tr></thead>
            <tbody>
              ${bundle.students.map((s) => `
                <tr>
                  <td>${s.full_name}</td><td>${s.rpg.career_name || '-'}</td>
                  <td class="font-num" style="color:#10b981;">${fmt(Number(s.rpg.salary || 0) + Number(s.rpg.expenses || 0))} MTB</td>
                  <td class="font-num">${fmt(s.rpg.cash)} MTB</td>
                  <td class="font-num">${fmt(Number(s.rpg.bank_saving || 0) + Number(s.rpg.bank_fixed || 0))} MTB</td>
                  <td class="font-num" style="color:#ef4444;">${fmt(s.rpg.debt)} MTB</td>
                  <td class="font-num" style="color:var(--arcane-gold-light); font-weight:700;">${fmt(s.rpg.net_worth)} MTB</td>
                  <td class="font-num">#${s.rpg.weekly_rank || '-'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  refreshIcons();

  document.getElementById('btn-force-weekly').onclick = async () => {
    const c = await Swal.fire({
      icon: 'warning',
      title: 'รันสรุปรายสัปดาห์ตอนนี้เลย?',
      text: 'ระบบจะโอนเงินเดือน/ธุรกิจ หักฝากประจำ/หนี้/บำนาญ คำนวณดอกเบี้ย และเลื่อนสัปดาห์ +1',
      showCancelButton: true,
      confirmButtonText: 'ยืนยันรันเลย'
    });
    if (c.isConfirmed) await runAdminCall(() => adminRunWeeklySettlement(), reloadAdmin);
  };

  document.getElementById('btn-close-term-finale').onclick = async () => {
    const c = await Swal.fire({
      icon: 'warning',
      title: `ยืนยันปิดภาคเรียน ${curTerm}/${curYear}?`,
      html: 'ระบบจะคืนเงิน <b>ฝากประจำ (+ดอกเบี้ย 4%)</b> และ <b>กองทุนบำนาญ</b> เข้ากระเป๋าเงินสดนักเรียนทุกคน และบันทึก Snapshot ประวัติเก็บไว้ถาวร',
      showCancelButton: true,
      confirmButtonText: 'ยืนยันปิดภาคเรียน!',
      confirmButtonColor: '#f59e0b'
    });
    if (c.isConfirmed) await runAdminCall(() => adminCloseTerm(), reloadAdmin);
  };

  document.getElementById('btn-start-new-season').onclick = async () => {
    const nextSuggestedYear = curTerm === 1 ? curYear : String((Number(curYear) || 2569) + 1);
    const nextSuggestedTerm = curTerm === 1 ? 2 : 1;
    const r = await Swal.fire({
      title: 'เปิดปีการศึกษาใหม่ / ขึ้นเทอมใหม่',
      width: 'min(95vw, 560px)',
      html: `
        <div style="text-align:left; font-size:0.82rem; display:grid; gap:10px;">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <div><label>ปีการศึกษาใหม่</label><input type="text" id="ns-year" class="dungeon-input font-num" value="${nextSuggestedYear}" /></div>
            <div><label>เทอมที่</label><select id="ns-term" class="dungeon-input"><option value="1" ${nextSuggestedTerm === 1 ? 'selected' : ''}>เทอม 1</option><option value="2" ${nextSuggestedTerm === 2 ? 'selected' : ''}>เทอม 2</option></select></div>
          </div>
          <label style="display:flex; gap:8px; align-items:center; background:rgba(45,212,191,0.08); padding:9px 12px; border-radius:10px; border:1px solid var(--border-arcane); cursor:pointer;">
            <input type="checkbox" id="ns-promote" ${nextSuggestedTerm === 1 ? 'checked' : ''} style="width:17px;height:17px;accent-color:#2dd4bf;" />
            <span><b>เลื่อนชั้นเรียนอัตโนมัติ</b> (ม.1➔ม.2 ... ม.5➔ม.6, ม.6➔ศิษย์เก่า)</span>
          </label>
          <label style="display:flex; gap:8px; align-items:center; padding:4px 12px; cursor:pointer;">
            <input type="checkbox" id="ns-m3grad" style="width:16px;height:16px;accent-color:#8b5cf6;" />
            <span>ย้าย ม.3 เป็น "ศิษย์เก่า (ม.3)" แทนการเลื่อนขึ้น ม.4</span>
          </label>
          <label style="display:flex; gap:8px; align-items:center; padding:4px 12px; cursor:pointer;">
            <input type="checkbox" id="ns-reset-acad" checked style="width:16px;height:16px;accent-color:#2dd4bf;" />
            <span>รีเซ็ตคะแนนเรียนและงานสั่งสำหรับเทอมใหม่</span>
          </label>
          <label style="display:flex; gap:8px; align-items:center; padding:4px 12px; cursor:pointer;">
            <input type="checkbox" id="ns-reset-econ" style="width:16px;height:16px;accent-color:#f59e0b;" />
            <span>รีเซ็ตเงิน/หุ้น/ธุรกิจโลกจริงเริ่มใหม่เท่ากันทุกคน (5,000 MTB)</span>
          </label>
          <label style="display:flex; gap:8px; align-items:center; padding:4px 12px; cursor:pointer;">
            <input type="checkbox" id="ns-reset-ev" checked style="width:16px;height:16px;accent-color:#2dd4bf;" />
            <span>รีเซ็ตเหตุการณ์โลกให้กลับมาสุ่มใหม่ได้ทั้งกอง</span>
          </label>
          <div style="font-size:0.74rem; color:#fcd34d; background:rgba(245,158,11,0.1); padding:8px 10px; border-radius:8px;">
            * บัญชีผู้ใช้, รูปโปรไฟล์, PIN, ฉายา, ประวัติสิ้นเทอมเก่า และคลังการ์ด/เลเวล Math World จะคงอยู่ครบ 100%
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'ยืนยันเริ่มซีซั่นใหม่',
      confirmButtonColor: '#8b5cf6',
      preConfirm: () => ({
        newYear: document.getElementById('ns-year').value.trim(),
        newTerm: Number(document.getElementById('ns-term').value) || 1,
        promoteClasses: document.getElementById('ns-promote').checked,
        promoteM3ToGrad: document.getElementById('ns-m3grad').checked,
        resetAcademic: document.getElementById('ns-reset-acad').checked,
        resetEconomy: document.getElementById('ns-reset-econ').checked,
        resetEvents: document.getElementById('ns-reset-ev').checked
      })
    });
    if (r.isConfirmed) await runAdminCall(() => adminStartNewSeason(r.value), reloadAdmin);
  };

  document.getElementById('btn-view-adm-archives').onclick = async () => {
    document.getElementById('global-loader').style.display = 'flex';
    try {
      const rows = await adminGetAcademicArchives();
      document.getElementById('global-loader').style.display = 'none';
      const tblHtml = rows.length === 0
        ? '<p style="color:var(--text-muted); padding:20px;">ยังไม่มีประวัติภาคเรียนที่บันทึกไว้</p>'
        : `<table class="dungeon-table">
            <thead><tr><th>เทอม/ปี</th><th>อันดับ</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>คะแนน/เกรด</th><th>Net Worth</th><th>TCG Lv</th></tr></thead>
            <tbody>
              ${rows.map((a) => `
                <tr>
                  <td class="font-num">${a.term_no}/${a.academic_year}</td>
                  <td class="font-num">#${a.final_rank}</td>
                  <td>${a.full_name}</td>
                  <td>${a.class_name} ${a.room || ''}</td>
                  <td class="font-num">${a.total_score} (${a.grade})</td>
                  <td class="font-num" style="color:#10b981;">${fmt(a.net_worth)} MTB</td>
                  <td class="font-num">Lv.${a.tcg_level}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>`;

      await Swal.fire({
        title: `คลังประวัติสิ้นภาคเรียน (${rows.length} รายการ)`,
        html: `<div style="max-height:55vh; overflow:auto;">${tblHtml}</div>`,
        customClass: { popup: 'swal-wide' },
        showDenyButton: rows.length > 0,
        denyButtonText: 'Export ประวัติเป็น CSV',
        denyButtonColor: '#2dd4bf',
        confirmButtonText: 'ปิด'
      }).then((res) => {
        if (res.isDenied) exportDataToCsv('academic_archives');
      });
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire('ผิดพลาด', err.message, 'error');
    }
  };
}

// ============================================================================
// 8. กราฟพัฒนาการรายสัปดาห์ (เปรียบเทียบรายบุคคล vs ค่าเฉลี่ยห้อง)
// ============================================================================
export function renderAdminProgressTab(containerEl, bundle) {
  const classes = getMergedClasses(bundle.students);

  containerEl.innerHTML = `
    <div class="dungeon-panel fade-in">
      <h3 style="color:var(--spore-cyan); margin-bottom:14px; display:flex; align-items:center; gap:8px;">
        ${iconHtml('line-chart', 19)} กราฟพัฒนาการรายสัปดาห์ (รายบุคคล vs ค่าเฉลี่ย)
      </h3>
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:10px; margin-bottom:18px;">
        <select id="prg-cls" class="dungeon-input">
          <option value="all">ทุกชั้น</option>
          ${classes.map((c) => `<option value="${c}">${c}</option>`).join('')}
        </select>
        <select id="prg-stu" class="dungeon-input">
          <option value="">-- ดูเฉพาะค่าเฉลี่ยห้อง --</option>
          ${bundle.students.map((s) => `<option value="${s.id}">${s.member_id} - ${s.full_name}</option>`).join('')}
        </select>
      </div>

      <h4 style="color:#10b981; margin-bottom:6px;">พัฒนาการด้านการเงิน (Net Worth & Cash)</h4>
      <div style="height:240px; margin-bottom:18px;"><canvas id="admPrgFin"></canvas></div>

      <h4 style="color:#38bdf8; margin-bottom:6px;">พัฒนาการด้านสถานะ RPG</h4>
      <div style="height:240px; margin-bottom:18px;"><canvas id="admPrgRpg"></canvas></div>

      <h4 style="color:#f59e0b; margin-bottom:6px;">อันดับประจำสัปดาห์ (อันดับ 1 อยู่ด้านบน)</h4>
      <div style="height:220px; margin-bottom:18px;"><canvas id="admPrgRank"></canvas></div>

      <h4 style="color:#a78bfa; margin-bottom:6px;">อาชีพยอดนิยมปัจจุบัน</h4>
      <div style="height:220px;"><canvas id="admPrgCareer"></canvas></div>
    </div>
  `;
  refreshIcons();

  const stuClassMap = {};
  bundle.students.forEach((s) => { stuClassMap[s.id] = s.class_name; });

  const redraw = () => {
    const cls = document.getElementById('prg-cls').value;
    const targetStu = document.getElementById('prg-stu').value;
    const hist = bundle.weeklyHistory.filter((h) => cls === 'all' || stuClassMap[h.user_id] === cls);
    const weeks = [...new Set(hist.map((h) => h.week_num))].sort((a, b) => a - b);
    const labels = weeks.map((w) => `Week ${w}`);

    const avgByWeek = (key) => weeks.map((w) => {
      const rows = hist.filter((h) => h.week_num === w);
      return rows.length ? Math.round(rows.reduce((a, r) => a + Number(r[key] || 0), 0) / rows.length) : null;
    });
    const stuByWeek = (key) => weeks.map((w) => {
      const row = bundle.weeklyHistory.find((h) => h.week_num === w && h.user_id === targetStu);
      return row ? Number(row[key] || 0) : null;
    });

    const mkSeries = (key, color, name) => {
      const arr = [{ label: `${name} (เฉลี่ย)`, data: avgByWeek(key), borderColor: color, borderDash: targetStu ? [5, 5] : [], borderWidth: 2, tension: 0.3 }];
      if (targetStu) arr.unshift({ label: `${name} (รายบุคคล)`, data: stuByWeek(key), borderColor: color, borderWidth: 3, tension: 0.3 });
      return arr;
    };

    if (progFinChart) progFinChart.destroy();
    progFinChart = new Chart(document.getElementById('admPrgFin'), {
      type: 'line',
      data: { labels, datasets: [...mkSeries('net_worth', '#10b981', 'Net Worth'), ...mkSeries('cash', '#38bdf8', 'เงินสด')] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#cbd5e1' } } }, scales: { x: { ticks: { color: '#cbd5e1' } }, y: { ticks: { color: '#cbd5e1' } } } }
    });

    if (progRpgChart) progRpgChart.destroy();
    progRpgChart = new Chart(document.getElementById('admPrgRpg'), {
      type: 'line',
      data: { labels, datasets: [...mkSeries('energy', '#ef4444', 'พลังงาน'), ...mkSeries('knowledge', '#38bdf8', 'ความรู้'), ...mkSeries('luck', '#2dd4bf', 'โชค')] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#cbd5e1' } } }, scales: { x: { ticks: { color: '#cbd5e1' } }, y: { ticks: { color: '#cbd5e1' } } } }
    });

    if (progRankChart) progRankChart.destroy();
    progRankChart = new Chart(document.getElementById('admPrgRank'), {
      type: 'line',
      data: { labels, datasets: mkSeries('rank_num', '#f59e0b', 'อันดับ') },
      options: { responsive: true, maintainAspectRatio: false, scales: { y: { reverse: true, ticks: { color: '#cbd5e1' } }, x: { ticks: { color: '#cbd5e1' } } } }
    });

    const cCounts = {};
    bundle.students.filter((s) => cls === 'all' || s.class_name === cls).forEach((s) => {
      const c = s.rpg.career_name || 'นักเดินทางฝึกหัด';
      cCounts[c] = (cCounts[c] || 0) + 1;
    });
    if (progCareerChart) progCareerChart.destroy();
    progCareerChart = new Chart(document.getElementById('admPrgCareer'), {
      type: 'bar',
      data: { labels: Object.keys(cCounts), datasets: [{ label: 'จำนวนคน', data: Object.values(cCounts), backgroundColor: '#8b5cf6' }] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: '#cbd5e1', stepSize: 1 } }, y: { ticks: { color: '#cbd5e1' } } } }
    });
  };

  document.getElementById('prg-cls').onchange = redraw;
  document.getElementById('prg-stu').onchange = redraw;
  redraw();
}

async function runAdminCall(fn, reloadAdmin) {
  document.getElementById('global-loader').style.display = 'flex';
  try {
    const out = await fn();
    document.getElementById('global-loader').style.display = 'none';
    await Swal.fire('สำเร็จ', out?.message || 'ดำเนินการเรียบร้อย', 'success');
    reloadAdmin();
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('เกิดข้อผิดพลาด', err.message, 'error');
  }
}