import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getAssignmentsForStudent, submitAssignmentToDriveAndDb } from '../../services/rpgService.js';
import { prepareUploadPayload } from '../../lib/imageUtils.js';
import { escapeHtml, escapeAttr, safeHref } from '../../lib/sanitize.js';

let midChartInst = null;
let finChartInst = null;
let spcChartInst = null;

export async function renderStudentAcademicTab(containerEl, { profile, scores }) {
  const sc = scores || {};
  const gradeVal = sc.grade || '-';
  const isRisk = gradeVal === '0' || gradeVal === 'ร';

  containerEl.innerHTML = `
    <div class="fade-in">
      ${sc.alert_msg ? `
        <div class="dungeon-panel" style="border-color:rgba(245,158,11,0.5); background:rgba(245,158,11,0.1); margin-bottom:18px;">
          <div style="font-size:0.85rem; font-weight:600; color:var(--arcane-gold-light); display:flex; align-items:center; gap:6px; margin-bottom:4px;">
            ${iconHtml('bell-ring', 16)} ข้อความแจ้งเตือนจากครูผู้สอน
          </div>
          <div style="font-size:0.9rem; color:#fff; line-height:1.5;">${escapeHtml(sc.alert_msg).replace(/\n/g, '<br>')}</div>
        </div>
      ` : ''}

      <!-- กล่องส่งงาน (ไฟล์ขึ้น Google Drive / ลิงก์และสถานะเก็บใน Supabase) -->
      <div class="dungeon-panel" style="margin-bottom:18px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; gap:10px; flex-wrap:wrap;">
          <h3 style="font-size:1rem; color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
            ${iconHtml('cloud-upload', 18)} กระดานส่งงาน
          </h3>
          <button class="btn-ghost" id="btn-reload-assignments">${iconHtml('refresh-cw', 14)} รีเฟรชงาน</button>
        </div>
        <div id="student-quests-box" style="max-height:320px; overflow-y:auto; display:grid; gap:10px;">
          <p style="color:var(--text-secondary); font-size:0.85rem;">กำลังโหลดรายการงาน...</p>
        </div>
      </div>

      <!-- เกรด & กราฟคะแนน -->
      <div class="dungeon-panel" style="text-align:center;">
        <div style="font-size:0.75rem; color:var(--text-secondary); letter-spacing:2px; text-transform:uppercase;">Academic Mastery Grade</div>
        <div class="font-display" style="font-size:4rem; font-weight:800; margin:6px 0; color:${isRisk ? '#ef4444' : '#fcd34d'}; text-shadow:0 0 20px rgba(245,158,11,0.3);">
          ${gradeVal}
        </div>
        <div style="font-size:0.9rem; color:var(--text-secondary); margin-bottom:18px;">
          คะแนนรวมสะสม: <strong class="font-num" style="color:var(--spore-cyan); font-size:1.3rem;">${Number(sc.total_score || 0).toFixed(2)}</strong>
        </div>

        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap:14px;">
          <div class="stat-tile" style="padding:16px;">
            <div style="position:relative; width:90px; height:90px; margin:0 auto 8px;">
              <canvas id="acadMidChart"></canvas>
              <div class="font-num" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.95rem;">
                ${sc.midterm_score || 0}/${sc.midterm_full || 20}
              </div>
            </div>
            <span class="stat-name">สอบกลางภาค</span>
          </div>

          <div class="stat-tile" style="padding:16px;">
            <div style="position:relative; width:90px; height:90px; margin:0 auto 8px;">
              <canvas id="acadFinChart"></canvas>
              <div class="font-num" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.95rem;">
                ${sc.final_score || 0}/${sc.final_full || 30}
              </div>
            </div>
            <span class="stat-name">สอบปลายภาค</span>
          </div>

          <div class="stat-tile" style="padding:16px;">
            <div style="position:relative; width:90px; height:90px; margin:0 auto 8px;">
              <canvas id="acadSpcChart"></canvas>
              <div class="font-num" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.95rem;">
                ${sc.special_score || 0}/${sc.special_full || 10}
              </div>
            </div>
            <span class="stat-name">คะแนนพิเศษ</span>
          </div>
        </div>
      </div>
    </div>
  `;

  refreshIcons();

  // วาดกราฟโดนัท
  const drawDoughnut = (canvasId, score, full, color, oldInst) => {
    if (oldInst) oldInst.destroy();
    const rem = Math.max(0, (Number(full) || 1) - (Number(score) || 0));
    return new Chart(document.getElementById(canvasId), {
      type: 'doughnut',
      data: { datasets: [{ data: [Number(score) || 0, rem], backgroundColor: [color, 'rgba(255,255,255,0.08)'], borderWidth: 0 }] },
      options: { cutout: '76%', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { enabled: false } } }
    });
  };

  midChartInst = drawDoughnut('acadMidChart', sc.midterm_score, sc.midterm_full, '#f59e0b', midChartInst);
  finChartInst = drawDoughnut('acadFinChart', sc.final_score, sc.final_full, '#8b5cf6', finChartInst);
  spcChartInst = drawDoughnut('acadSpcChart', sc.special_score, sc.special_full, '#2dd4bf', spcChartInst);

  const loadQuests = async () => {
    const box = document.getElementById('student-quests-box');
    try {
      const res = await getAssignmentsForStudent(profile.id, profile.class_name);
      const renderCard = (t) => {
        const badgeCls = t.status === 'ผ่านแล้ว' ? 'badge-cyan' : (t.status === 'รอตรวจ' ? 'badge-violet' : 'badge-danger');
        const canUpload = t.status === 'ยังไม่ส่ง' || t.status === 'ส่งใหม่';
        return `
          <div style="background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <div>
                <b style="color:#fff; font-size:0.92rem;">${escapeHtml(t.title)}</b>
                <div class="font-num" style="font-size:0.75rem; color:var(--text-secondary);">Code: ${escapeHtml(t.code)}</div>
              </div>
              <span class="badge-arcane ${badgeCls}">${escapeHtml(t.status)}</span>
            </div>
            ${t.comment ? `<div style="margin-top:8px; font-size:0.78rem; color:#fca5a5; background:rgba(239,68,68,0.1); padding:6px 10px; border-radius:8px;">คอมเมนต์ครู: ${escapeHtml(t.comment)}</div>` : ''}
            <div style="display:flex; gap:8px; margin-top:10px; flex-wrap:wrap;">
              ${t.fileUrl ? `<a href="${safeHref(t.fileUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost" style="padding:6px 12px; font-size:0.78rem; text-decoration:none;">${iconHtml('external-link', 14)} ดูไฟล์ที่ส่ง</a>` : ''}
              ${canUpload ? `<button class="btn-arcane" style="padding:6px 14px; font-size:0.78rem;" data-submit-id="${escapeAttr(t.id)}" data-submit-code="${escapeAttr(t.code)}" data-submit-title="${escapeAttr(t.title)}">${iconHtml('upload', 14)} อัปโหลดไฟล์ส่งงาน</button>` : ''}
            </div>
          </div>
        `;
      };

      const allHtml = [
        res.missing.length ? `<div style="font-size:0.8rem; color:#fca5a5; font-weight:600;">งานที่ต้องดำเนินการ (${res.missing.length})</div>${res.missing.map(renderCard).join('')}` : '',
        res.pending.length ? `<div style="font-size:0.8rem; color:#c4b5fd; font-weight:600; margin-top:6px;">รอครูตรวจ (${res.pending.length})</div>${res.pending.map(renderCard).join('')}` : '',
        res.passed.length ? `<div style="font-size:0.8rem; color:#2dd4bf; font-weight:600; margin-top:6px;">ผ่านแล้ว (${res.passed.length})</div>${res.passed.map(renderCard).join('')}` : ''
      ].join('');

      box.innerHTML = allHtml || '<p style="text-align:center; color:var(--text-muted); padding:20px;">ยังไม่มีรายการสั่งงานสำหรับชั้นเรียนนี้</p>';
      refreshIcons();

      box.querySelectorAll('[data-submit-id]').forEach((btn) => {
        btn.onclick = () => promptUploadAssignment(profile, btn.dataset.submitId, btn.dataset.submitCode, btn.dataset.submitTitle, loadQuests);
      });
    } catch (err) {
      box.innerHTML = `<p style="color:#ef4444;">โหลดงานไม่สำเร็จ: ${err.message}</p>`;
    }
  };

  document.getElementById('btn-reload-assignments').onclick = loadQuests;
  await loadQuests();
}

async function promptUploadAssignment(profile, assignmentId, code, title, onDone) {
  const { value: file, isConfirmed } = await Swal.fire({
    title: `ส่งงาน: ${title}`,
    html: `
      <div style="font-size:0.82rem; margin-bottom:10px;">รหัสงาน: <b>${code}</b> (ไฟล์จะถูกเก็บลง Google Drive และบันทึกลิงก์เข้า Supabase)</div>
      <input type="file" id="swal-assign-file" class="dungeon-input" accept="image/*,application/pdf" />
      <div style="font-size:0.75rem; color:#2dd4bf; margin-top:8px;">รูปภาพจากมือถือจะถูกย่อขนาดอัตโนมัติ (PDF ไม่เกิน 3MB)</div>
    `,
    showCancelButton: true,
    confirmButtonText: 'อัปโหลดส่งงาน',
    confirmButtonColor: '#2dd4bf',
    preConfirm: () => {
      const f = document.getElementById('swal-assign-file').files[0];
      if (!f) { Swal.showValidationMessage('กรุณาเลือกไฟล์'); return false; }
      if (!f.type.startsWith('image/') && f.size > 3 * 1024 * 1024) {
        Swal.showValidationMessage('ไฟล์ PDF ใหญ่เกิน 3MB');
        return false;
      }
      return f;
    }
  });
  if (!isConfirmed || !file) return;

  document.getElementById('global-loader').style.display = 'flex';
  try {
    const payload = await prepareUploadPayload(file, 1400, 0.82);
    await submitAssignmentToDriveAndDb({
      userId: profile.id,
      memberId: profile.member_id,
      assignmentId,
      taskCode: code,
      fileName: payload.fileName,
      mimeType: payload.mimeType,
      base64Data: payload.base64Data,
      isSpecial: false
    });
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ส่งงานสำเร็จ', 'ไฟล์ถูกเก็บใน Google Drive และส่งให้ครูตรวจแล้ว', 'success');
    onDone();
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ส่งงานไม่สำเร็จ', err.message, 'error');
  }
}