import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { adminDistributeWelfare } from '../../services/adminService.js';
import { exportDataToCsv } from '../../services/csvService.js';
import { escapeHtml, escapeAttr, safeHref } from '../../lib/sanitize.js';
import { copyTextSafe } from '../../lib/clipboardUtils.js';
import { withLoader } from '../../lib/uiHelpers.js';
import { fmt, getMergedClasses, runAdminCall } from './adminShared.js';

let dashBarChart = null;
let dashGradeDonut = null;

export function renderAdminDashboardTab(containerEl, bundle, reloadAdmin) {
  const classes = getMergedClasses(bundle.students);
  const latestSubs = (bundle.pendingSubmissions || []).slice(0, 5);
  const wfFund = Number(bundle.settings.welfare_fund || 0);
  const wfGoal = Math.max(1, Number(bundle.settings.welfare_goal || 500000));
  const wfPct = Math.min(100, Math.round((wfFund / wfGoal) * 100));

  containerEl.innerHTML = `
    <div class="dungeon-panel tavern-ornate fade-in">
      <div class="adm-mc-header">
        <div>
          <h3 style="color:#fef08a; display:flex; align-items:center; gap:8px; margin:0;">
            <span class="adm-ico-badge is-gold">${iconHtml('bar-chart-3', 18)}</span>
            <span>Mission Control — ชีพจรห้องเรียน</span>
          </h3>
          <div style="font-size:0.76rem; color:#cbd5e1; margin-top:3px;">
            ภาพรวมคะแนน สถานะ RPG และงานรอตรวจสอบ (สัปดาห์ที่ <b class="font-num" style="color:#fcd34d;">${Number(bundle.settings.current_week)}</b>)
          </div>
        </div>

        <div class="adm-mc-toolbar">
          <div class="adm-mc-filters">
            <select id="adm-dash-class" class="dungeon-input" style="width:auto; padding:7px 12px;">
              <option value="all">ทุกชั้น</option>
              ${classes.map((c) => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join('')}
            </select>
            <select id="adm-dash-cat" class="dungeon-input" style="width:auto; padding:7px 12px;">
              <option value="academic">หมวดการเรียน</option>
              <option value="status">หมวดสถานะ RPG</option>
            </select>
          </div>
          <div class="adm-mc-actions">
            <button class="btn-ghost" style="padding:7px 12px; font-size:0.78rem;" id="btn-rep-acad">${iconHtml('file-text', 14)} รายงานคะแนน</button>
            <button class="btn-danger-outline" id="btn-rep-risk">${iconHtml('alert-triangle', 14)} สรุปกลุ่มเสี่ยง</button>
            <button class="btn-arcane" style="padding:7px 12px; font-size:0.78rem;" id="btn-rep-csv">${iconHtml('download', 14)} Export CSV</button>
          </div>
        </div>
      </div>

      <!-- 4 การ์ด KPI 3 มิติ Mission Control -->
      <div class="adm-mc-kpi-4grid">
        <div class="tavern-mc-kpi is-gold">
          <span class="adm-kpi-wm" aria-hidden="true">${iconHtml('users', 46)}</span>
          <div class="adm-kpi-head">
            <span class="adm-kpi-socket is-gold">${iconHtml('users', 16)}</span>
            <span class="tavern-mc-kpi-label">นักเรียน / กลุ่มเสี่ยง</span>
          </div>
          <div style="display:flex; align-items:baseline; gap:10px; flex-wrap:wrap;" class="font-num">
            <strong id="adm-cnt-total" class="tavern-mc-kpi-val" style="color:#fef08a;">${bundle.students.length}</strong>
            <span class="badge-arcane badge-danger" style="font-size:0.7rem;">เสี่ยง <b id="adm-cnt-risk">0</b> คน</span>
          </div>
        </div>

        <div class="tavern-mc-kpi is-cyan">
          <span class="adm-kpi-wm" aria-hidden="true">${iconHtml('inbox', 46)}</span>
          <div class="adm-kpi-head">
            <span class="adm-kpi-socket is-cyan">${iconHtml('inbox', 16)}</span>
            <span class="tavern-mc-kpi-label">งานรอตรวจ &amp; คำขอกู้</span>
          </div>
          <div style="display:flex; align-items:baseline; gap:10px; flex-wrap:wrap;" class="font-num">
            <strong class="tavern-mc-kpi-val" style="color:#38bdf8;">${bundle.pendingSubmissions.length} งาน</strong>
            <span class="badge-arcane badge-gold" style="font-size:0.7rem;">กู้ ${bundle.pendingLoans.length} รายการ</span>
          </div>
        </div>

        <div class="tavern-mc-kpi is-emerald">
          <span class="adm-kpi-wm" aria-hidden="true">${iconHtml('gem', 46)}</span>
          <div class="adm-kpi-head">
            <span class="adm-kpi-socket is-emerald">${iconHtml('gem', 16)}</span>
            <span class="tavern-mc-kpi-label">มั่งคั่ง &amp; พลังงานเฉลี่ย</span>
          </div>
          <div style="display:flex; align-items:baseline; gap:8px; flex-wrap:wrap;" class="font-num">
            <strong id="adm-avg-nw" class="tavern-mc-kpi-val" style="color:#34d399;">0 MTB</strong>
            <span style="font-size:0.78rem; color:#fbbf24;">⚡ <b id="adm-avg-eng">0</b></span>
          </div>
        </div>

        <div class="tavern-mc-kpi is-welfare">
          <div class="adm-wf-top">
            <div class="adm-wf-chest" style="width:38px; height:38px; flex-shrink:0; overflow:hidden; display:flex; align-items:center; justify-content:center;">
              <img src="${wfPct >= 100 ? '/ui/chest-open.png' : '/ui/chest-closed.png'}" alt="Welfare"
                   style="width:100%; height:100%; max-width:32px; max-height:32px; object-fit:contain; display:block;"
                   onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
              <span style="display:none; color:#fcd34d;">${iconHtml('gift', 22)}</span>
            </div>
            <div style="min-width:0; flex:1;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                <span class="tavern-mc-kpi-label">กองทุนสวัสดิการ</span>
                <b class="font-num" style="font-size:0.74rem; color:#fcd34d;">${wfPct}%</b>
              </div>
              <div class="font-num" style="font-size:0.86rem; font-weight:700; color:#5eead4;">
                ${fmt(wfFund)} <span style="font-size:0.7rem; color:#94a3b8;">/ ${fmt(wfGoal)}</span>
              </div>
            </div>
          </div>
          <div class="adm-wf-bar"><span style="width:${wfPct}%;"></span></div>
          <button class="btn-tavern-gold" style="padding:5px 10px; font-size:0.74rem; width:100%;" id="btn-adm-welfare">
            ${iconHtml('gift', 14)} แจกสวัสดิการห้อง
          </button>
        </div>
      </div>

      <!-- กลาง: กราฟโดนัทสรุปผลการเรียน + รายการตรวจงานล่าสุด -->
      <div class="tavern-mc-mid-grid">
        <div class="tavern-mc-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <b style="color:#fef08a; font-size:0.9rem; display:inline-flex; align-items:center; gap:6px;">${iconHtml('pie-chart', 16)} สรุปผลการเรียน</b>
            <span id="adm-grade-scope-lbl" class="badge-arcane badge-gold font-num" style="font-size:0.68rem;">ทุกชั้น</span>
          </div>
          <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
            <div style="position:relative; width:126px; height:126px; margin:0 auto;">
              <canvas id="admGradeDonutChart"></canvas>
              <div style="position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; pointer-events:none;">
                <span style="font-size:0.62rem; color:var(--text-secondary);">คะแนนเฉลี่ย</span>
                <b id="adm-grade-center-val" class="font-num" style="font-size:1.25rem; color:#fef08a;">0</b>
              </div>
            </div>
            <div id="adm-grade-legend" style="flex:1; min-width:140px; display:grid; gap:5px; font-size:0.78rem;" class="font-num"></div>
          </div>
        </div>

        <div class="tavern-mc-card" style="display:flex; flex-direction:column;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:8px;">
            <b style="color:#5eead4; font-size:0.9rem; display:inline-flex; align-items:center; gap:6px;">${iconHtml('inbox', 16)} รายการตรวจงานล่าสุด (${bundle.pendingSubmissions.length})</b>
            <button type="button" class="btn-ghost" id="btn-mc-go-tracking" style="padding:4px 10px; font-size:0.72rem;">
              ไปกล่องตรวจงาน &raquo;
            </button>
          </div>
          <div style="display:grid; gap:6px; flex:1;">
            ${latestSubs.length === 0
              ? '<div style="text-align:center; color:var(--text-muted); padding:26px 8px; font-size:0.82rem;">ไม่มีงานรอตรวจในขณะนี้ เยี่ยมมาก!</div>'
              : latestSubs.map((s) => `
                  <div class="tavern-mc-sub-row">
                    <div style="min-width:0; flex:1;">
                      <b style="color:#fff;">${escapeHtml(s.studentName)}</b>
                      <span style="color:var(--text-secondary); font-size:0.72rem;">(${escapeHtml(s.className)})</span>
                      <div style="font-size:0.72rem; color:#fcd34d; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(s.assignmentTitle)}</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                      <a href="${safeHref(s.file_url)}" target="_blank" rel="noopener noreferrer" class="btn-ghost" style="padding:3px 9px; font-size:0.68rem; text-decoration:none;">ดูไฟล์</a>
                      <span class="badge-arcane badge-gold font-num">รอตรวจ</span>
                    </div>
                  </div>
                `).join('')}
          </div>
        </div>
      </div>

      <div class="adm-dash-chart-box">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; flex-wrap:wrap; gap:6px;">
          <b style="font-size:0.84rem; color:#cbd5e1;">กราฟเปรียบเทียบรายบุคคล</b>
          <span style="font-size:0.7rem; color:var(--text-muted);">* บนมือถือสามารถเลื่อนกราฟซ้าย–ขวาได้</span>
        </div>
        <div style="overflow-x:auto;"><div style="height:310px; min-width:580px;"><canvas id="admDashChart"></canvas></div></div>
      </div>
    </div>
  `;
  refreshIcons();

  document.getElementById('btn-mc-go-tracking')?.addEventListener('click', () => {
    document.querySelector('#admin-sidebar [data-tab="tracking"]')?.click();
  });

  const drawDash = () => {
    const cls = document.getElementById('adm-dash-class').value;
    const cat = document.getElementById('adm-dash-cat').value;
    const list = cls === 'all' ? bundle.students : bundle.students.filter((s) => s.class_name === cls);
    const n = list.length || 1;

    const risk = list.filter((s) => s.use_academic !== false && (s.academic.grade === '0' || s.academic.grade === 'ร')).length;
    const avgE = list.reduce((a, s) => a + Number(s.rpg.energy || 0), 0) / n;
    const avgNW = list.reduce((a, s) => a + Number(s.rpg.net_worth || 0), 0) / n;

    document.getElementById('adm-cnt-total').textContent = String(list.length);
    document.getElementById('adm-cnt-risk').textContent = risk;
    document.getElementById('adm-avg-eng').textContent = avgE.toFixed(1);
    document.getElementById('adm-avg-nw').textContent = fmt(Math.round(avgNW)) + ' MTB';
    document.getElementById('adm-grade-scope-lbl').textContent = cls === 'all' ? 'ทุกชั้น' : cls;

    const acadList = list.filter((s) => s.use_academic !== false);
    const gBuckets = [
      { label: 'เกรด 3–4 (ดีมาก)', count: 0, color: '#10b981' },
      { label: 'เกรด 2–2.5 (ปานกลาง)', count: 0, color: '#38bdf8' },
      { label: 'เกรด 1–1.5 (พอใช้)', count: 0, color: '#f59e0b' },
      { label: '0 / ร / อื่นๆ', count: 0, color: '#ef4444' }
    ];
    let totScoreSum = 0;
    acadList.forEach((s) => {
      totScoreSum += Number(s.academic.total_score || 0);
      const gv = String(s.academic.grade || '').trim();
      const numG = parseFloat(gv);
      if (numG >= 3) gBuckets[0].count++;
      else if (numG >= 2) gBuckets[1].count++;
      else if (numG >= 1) gBuckets[2].count++;
      else gBuckets[3].count++;
    });
    const avgAcadScore = acadList.length ? (totScoreSum / acadList.length).toFixed(1) : '0';
    document.getElementById('adm-grade-center-val').textContent = avgAcadScore;
    document.getElementById('adm-grade-legend').innerHTML = gBuckets.map((b) => {
      const pct = acadList.length ? Math.round((b.count / acadList.length) * 100) : 0;
      return `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <span style="display:inline-flex; align-items:center; gap:6px; color:#e2e8f0;">
            <i style="width:9px; height:9px; border-radius:50%; background:${b.color}; display:inline-block;"></i>${b.label}
          </span>
          <b style="color:${b.color};">${b.count} (${pct}%)</b>
        </div>
      `;
    }).join('');

    if (dashGradeDonut) dashGradeDonut.destroy();
    dashGradeDonut = new Chart(document.getElementById('admGradeDonutChart'), {
      type: 'doughnut',
      data: {
        labels: gBuckets.map((b) => b.label),
        datasets: [{ data: gBuckets.map((b) => b.count), backgroundColor: gBuckets.map((b) => b.color), borderWidth: 0 }]
      },
      options: { cutout: '72%', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
    });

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
    try {
      const cnt = await withLoader(() => exportDataToCsv('students_summary'));
      Swal.fire({ icon: 'success', title: 'Export CSV สำเร็จ!', text: `ส่งออกข้อมูลนักเรียน ${cnt} คนเรียบร้อย`, timer: 1800, showConfirmButton: false });
    } catch (err) {
      Swal.fire('ผิดพลาด', err.message, 'error');
    }
  };
}