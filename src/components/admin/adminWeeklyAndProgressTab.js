import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  adminRunWeeklySettlement, adminCloseTerm, adminStartNewSeason,
  adminGetAcademicArchives, adminGetWeeklyHistory, adminUpdateTermAndYear
} from '../../services/adminService.js';
import { exportDataToCsv } from '../../services/csvService.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { withLoader } from '../../lib/uiHelpers.js';
import { fmt, getMergedClasses, runAdminCall } from './adminShared.js';

let progFinChart = null;
let progRpgChart = null;
let progRankChart = null;
let progCareerChart = null;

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
                ${iconHtml('graduation-cap', 20)} ภาคเรียนที่ ${Number(curTerm)}/${escapeHtml(curYear)}
              </h3>
              <span class="badge-arcane ${termClosed ? 'badge-danger' : 'badge-cyan'}">${termClosed ? 'ปิดภาคเรียนแล้ว' : 'กำลังเปิดภาคเรียน'}</span>
              <button type="button" class="btn-ghost" id="btn-adm-edit-term" style="padding:3px 10px; font-size:0.72rem;">
                ${iconHtml('pencil', 12)} แก้ไขเทอม/ปี
              </button>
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

      <div class="dungeon-panel tavern-ornate">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <div>
            <h3 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
              <span class="adm-ico-badge is-cyan">${iconHtml('calendar-clock', 18)}</span>
              <span>ระบบโอนเงิน &amp; สรุปประจำสัปดาห์ที่ ${Number(bundle.settings.current_week)}</span>
            </h3>
            <p style="font-size:0.8rem; color:var(--text-secondary); margin-top:4px;">
              ทำงาน <b>อัตโนมัติทุกวันศุกร์ 17:00 น.</b> &bull; รันล่าสุด: <b style="color:#fcd34d;">${lastRun}</b>
            </p>
          </div>
          <button class="btn-tavern-gold" id="btn-force-weekly">${iconHtml('play-circle', 16)} กดรันสรุปสัปดาห์ทันที</button>
        </div>

        <div class="adm-weekly-summary-strip font-num">
          <div><span>เงินสดรวมทั้งห้อง</span><b style="color:#5eead4;">${fmt(bundle.students.reduce((a, s) => a + Number(s.rpg.cash || 0), 0))} MTB</b></div>
          <div><span>เงินฝากธนาคารรวม</span><b style="color:#38bdf8;">${fmt(bundle.students.reduce((a, s) => a + Number(s.rpg.bank_saving || 0) + Number(s.rpg.bank_fixed || 0), 0))} MTB</b></div>
          <div><span>หนี้สินรวมทั้งห้อง</span><b style="color:#fca5a5;">${fmt(bundle.students.reduce((a, s) => a + Number(s.rpg.debt || 0), 0))} MTB</b></div>
        </div>

        <div style="overflow-x:auto;">
          <table class="dungeon-table adm-rtable">
            <thead><tr><th>ชื่อ-สกุล</th><th>อาชีพ</th><th>เงินเดือนสุทธิ</th><th>เงินสด</th><th>ธนาคาร</th><th>หนี้</th><th>Net Worth</th><th>อันดับ</th></tr></thead>
            <tbody>
              ${bundle.students.map((s) => `
                <tr>
                  <td data-label="นักเรียน">${escapeHtml(s.full_name)}</td>
                  <td data-label="อาชีพ">${escapeHtml(s.rpg.career_name || '-')}</td>
                  <td data-label="เงินเดือนสุทธิ" class="font-num" style="color:#10b981;">${fmt(Number(s.rpg.salary || 0) + Number(s.rpg.expenses || 0))} MTB</td>
                  <td data-label="เงินสด" class="font-num">${fmt(s.rpg.cash)} MTB</td>
                  <td data-label="ธนาคาร" class="font-num">${fmt(Number(s.rpg.bank_saving || 0) + Number(s.rpg.bank_fixed || 0))} MTB</td>
                  <td data-label="หนี้สิน" class="font-num" style="color:#ef4444;">${fmt(s.rpg.debt)} MTB</td>
                  <td data-label="Net Worth" class="font-num" style="color:var(--arcane-gold-light); font-weight:700;">${fmt(s.rpg.net_worth)} MTB</td>
                  <td data-label="อันดับ" class="font-num">#${s.rpg.weekly_rank || '-'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  refreshIcons();

  document.getElementById('btn-adm-edit-term').onclick = async () => {
    const r = await Swal.fire({
      title: 'แก้ไขภาคเรียน / ปีการศึกษา',
      html: `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; text-align:left; font-size:0.82rem;">
          <div>
            <label>ภาคเรียนที่</label>
            <select id="et-term" class="dungeon-input">
              <option value="1" ${Number(curTerm) === 1 ? 'selected' : ''}>เทอม 1</option>
              <option value="2" ${Number(curTerm) === 2 ? 'selected' : ''}>เทอม 2</option>
            </select>
          </div>
          <div>
            <label>ปีการศึกษา</label>
            <input type="text" id="et-year" class="dungeon-input font-num" value="${escapeAttr(curYear)}" />
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'บันทึก',
      preConfirm: () => {
        const yr = document.getElementById('et-year').value.trim();
        if (!yr) { Swal.showValidationMessage('กรุณากรอกปีการศึกษา'); return false; }
        return { termNo: document.getElementById('et-term').value, academicYear: yr };
      }
    });
    if (r.isConfirmed) {
      await runAdminCall(() => adminUpdateTermAndYear(r.value.termNo, r.value.academicYear), reloadAdmin);
    }
  };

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
            <div><label>ปีการศึกษาใหม่</label><input type="text" id="ns-year" class="dungeon-input font-num" value="${escapeAttr(nextSuggestedYear)}" /></div>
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
    try {
      const rows = await withLoader(() => adminGetAcademicArchives());
      const tblHtml = rows.length === 0
        ? '<p style="color:var(--text-muted); padding:20px;">ยังไม่มีประวัติภาคเรียนที่บันทึกไว้</p>'
        : `<table class="dungeon-table">
            <thead><tr><th>เทอม/ปี</th><th>อันดับ</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>คะแนน/เกรด</th><th>Net Worth</th><th>TCG Lv</th></tr></thead>
            <tbody>
              ${rows.map((a) => `
                <tr>
                  <td class="font-num">${Number(a.term_no)}/${escapeHtml(a.academic_year)}</td>
                  <td class="font-num">#${Number(a.final_rank)}</td>
                  <td>${escapeHtml(a.full_name)}</td>
                  <td>${escapeHtml(a.class_name)} ${escapeHtml(a.room || '')}</td>
                  <td class="font-num">${Number(a.total_score || 0)} (${escapeHtml(a.grade || '-')})</td>
                  <td class="font-num" style="color:#10b981;">${fmt(a.net_worth)} MTB</td>
                  <td class="font-num">Lv.${Number(a.tcg_level || 1)}</td>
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
      Swal.fire('ผิดพลาด', err.message, 'error');
    }
  };
}

export async function renderAdminProgressTab(containerEl, bundle) {
  const classes = getMergedClasses(bundle.students);

  if (!Array.isArray(bundle.weeklyHistory)) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดประวัติพัฒนาการรายสัปดาห์...</p></div>`;
    const guardEl = containerEl.firstElementChild;
    try {
      const hist = await adminGetWeeklyHistory();
      if (!guardEl || !document.body.contains(guardEl)) return;
      bundle.weeklyHistory = hist;
    } catch (err) {
      if (guardEl && document.body.contains(guardEl)) {
        containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">โหลดกราฟไม่สำเร็จ: ${escapeHtml(err.message)}</p></div>`;
      }
      return;
    }
  }

  containerEl.innerHTML = `
    <div class="dungeon-panel tavern-ornate fade-in">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <h3 style="color:var(--spore-cyan); margin:0; display:flex; align-items:center; gap:8px;">
          <span class="adm-ico-badge is-cyan">${iconHtml('line-chart', 18)}</span>
          <span>กราฟพัฒนาการรายสัปดาห์ (รายบุคคล vs ค่าเฉลี่ย)</span>
        </h3>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:10px; margin-bottom:16px;">
        <select id="prg-cls" class="dungeon-input">
          <option value="all">ทุกชั้น</option>
          ${classes.map((c) => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join('')}
        </select>
        <select id="prg-stu" class="dungeon-input">
          <option value="">-- ดูเฉพาะค่าเฉลี่ยห้อง --</option>
          ${bundle.students.map((s) => `<option value="${escapeAttr(s.id)}">${escapeHtml(s.member_id)} - ${escapeHtml(s.full_name)}</option>`).join('')}
        </select>
      </div>

      <div class="adm-progress-2x2">
        <div class="adm-chart-card">
          <h4 style="color:#34d399;">${iconHtml('wallet', 15)} พัฒนาการด้านการเงิน (Net Worth &amp; Cash)</h4>
          <div style="height:240px;"><canvas id="admPrgFin"></canvas></div>
        </div>
        <div class="adm-chart-card">
          <h4 style="color:#38bdf8;">${iconHtml('zap', 15)} พัฒนาการด้านสถานะ RPG</h4>
          <div style="height:240px;"><canvas id="admPrgRpg"></canvas></div>
        </div>
        <div class="adm-chart-card">
          <h4 style="color:#fcd34d;">${iconHtml('trophy', 15)} อันดับประจำสัปดาห์ (อันดับ 1 อยู่ด้านบน)</h4>
          <div style="height:230px;"><canvas id="admPrgRank"></canvas></div>
        </div>
        <div class="adm-chart-card">
          <h4 style="color:#c4b5fd;">${iconHtml('briefcase', 15)} อาชีพยอดนิยมปัจจุบัน</h4>
          <div style="height:230px;"><canvas id="admPrgCareer"></canvas></div>
        </div>
      </div>
    </div>
  `;
  refreshIcons();

  const stuClassMap = {};
  bundle.students.forEach((s) => { stuClassMap[s.id] = s.class_name; });

  const redraw = () => {
    const cls = document.getElementById('prg-cls').value;
    const targetStu = document.getElementById('prg-stu').value;
    const hist = bundle.weeklyHistory.filter((h) => (cls === 'all' ? Boolean(stuClassMap[h.user_id]) : stuClassMap[h.user_id] === cls));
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