import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getAssignmentsForStudent, submitAssignmentToDriveAndDb, performDailyCheckin } from '../../services/rpgService.js';
import { prepareUploadPayload } from '../../lib/imageUtils.js';
import { escapeHtml, escapeAttr, safeHref } from '../../lib/sanitize.js';
import { playSfx } from '../../lib/soundFx.js';
import { openCheckinModal, openSpecialWorkModal } from './studentQuickModals.js';

let midChartInst = null;
let finChartInst = null;
let spcChartInst = null;

export async function renderStudentAcademicTab(containerEl, { profile, scores, checkin = {}, rpg = {}, onReload = () => {} }) {
  const sc = scores || {};
  const gradeVal = sc.grade || '-';
  const isRisk = gradeVal === '0' || gradeVal === 'ร';

  const curDay = Number(checkin?.current_day || 0);
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const canCheck = checkin?.last_checkin_date !== todayStr;
  const milestoneDays = [1, 5, 10, 15, 20, 25, 30];

  containerEl.innerHTML = `
    <div class="fade-in">
      ${sc.alert_msg ? `
        <div class="dungeon-panel tavern-panel-gold" style="margin-bottom:16px;">
          <div style="font-size:0.85rem; font-weight:700; color:#fcd34d; display:flex; align-items:center; gap:6px; margin-bottom:4px;">
            ${iconHtml('bell-ring', 16)} ข้อความแจ้งเตือนจากครูผู้สอน
          </div>
          <div style="font-size:0.9rem; color:#fff; line-height:1.5;">${escapeHtml(sc.alert_msg).replace(/\n/g, '<br>')}</div>
        </div>
      ` : ''}

      <!-- กระดาษโบราณ Parchment: เกรด, คะแนนรวม & ภารกิจส่งงาน -->
      <div class="dungeon-panel tavern-parchment" style="margin-bottom:16px;">
        <div class="tavern-grade-hero">
          <div>
            <div style="font-size:0.74rem; font-weight:700; letter-spacing:1.2px; text-transform:uppercase;" class="tavern-muted">
              Academic Mastery Ledger
            </div>
            <div style="display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; margin-top:2px;">
              <span class="font-display" style="font-size:2.3rem; font-weight:800; color:#2c190b;">
                ${Number(sc.total_score || 0).toFixed(2)}
              </span>
              <span style="font-size:0.85rem; font-weight:600;" class="tavern-muted">คะแนนรวมสะสม</span>
            </div>
            <div class="font-num" style="font-size:0.8rem; font-weight:600; color:#6b4423; margin-top:2px;">
              Class / Weekly Rank: <b>#${rpg?.weekly_rank || '-'}</b> &bull; ${escapeHtml(profile.class_name)} ${escapeHtml(profile.room || '')}
            </div>
          </div>

          <div class="tavern-wax-seal" style="${isRisk ? 'background:radial-gradient(circle at 32% 30%, #dc2626, #7f1d1d);' : ''}">
            <span style="font-size:0.62rem; letter-spacing:1px; opacity:0.9;">GRADE</span>
            <strong class="font-display" style="font-size:2.2rem; line-height:1;">${escapeHtml(gradeVal)}</strong>
          </div>
        </div>

        <!-- 3 กราฟโดนัทคะแนนย่อย -->
        <div style="display:grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap:10px; margin-bottom:16px;">
          <div class="tavern-parchment-tile">
            <div style="position:relative; width:74px; height:74px; margin:0 auto 6px;">
              <canvas id="acadMidChart"></canvas>
              <div class="font-num" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.78rem; color:#2c190b;">
                ${sc.midterm_score || 0}/${sc.midterm_full || 20}
              </div>
            </div>
            <span style="font-size:0.76rem; font-weight:700; color:#2c190b;">กลางภาค</span>
          </div>

          <div class="tavern-parchment-tile">
            <div style="position:relative; width:74px; height:74px; margin:0 auto 6px;">
              <canvas id="acadFinChart"></canvas>
              <div class="font-num" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.78rem; color:#2c190b;">
                ${sc.final_score || 0}/${sc.final_full || 30}
              </div>
            </div>
            <span style="font-size:0.76rem; font-weight:700; color:#2c190b;">ปลายภาค</span>
          </div>

          <div class="tavern-parchment-tile">
            <div style="position:relative; width:74px; height:74px; margin:0 auto 6px;">
              <canvas id="acadSpcChart"></canvas>
              <div class="font-num" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.78rem; color:#2c190b;">
                ${sc.special_score || 0}/${sc.special_full || 10}
              </div>
            </div>
            <span style="font-size:0.76rem; font-weight:700; color:#2c190b;">คะแนนพิเศษ</span>
          </div>
        </div>

        <!-- หัวข้อกระดานภารกิจงานสั่ง -->
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:8px; flex-wrap:wrap;">
          <h3 style="font-size:1rem; display:flex; align-items:center; gap:7px; color:#2c190b;">
            ${iconHtml('scroll-text', 18)} กระดานภารกิจส่งงาน
          </h3>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn-tavern-gold" id="btn-acad-special-work" style="padding:6px 12px; font-size:0.76rem;">
              ${iconHtml('star', 14)} ส่งงานพิเศษ
            </button>
            <button type="button" class="btn-ghost" id="btn-reload-assignments" style="padding:6px 11px; font-size:0.76rem; background:rgba(44,25,11,0.12); border-color:rgba(140,90,43,0.45); color:#2c190b;">
              ${iconHtml('refresh-cw', 13)} รีเฟรช
            </button>
          </div>
        </div>

        <div id="student-quests-box" style="max-height:330px; overflow-y:auto; display:grid; gap:8px; padding-right:2px;">
          <p class="tavern-muted" style="font-size:0.85rem;">กำลังโหลดรายการงาน...</p>
        </div>
      </div>

      <!-- แถบเช็คอิน 30 วัน (หีบสมบัติทอง) -->
      <div class="dungeon-panel tavern-panel-gold">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
          <div>
            <h3 style="font-size:0.98rem; color:#fcd34d; display:flex; align-items:center; gap:7px;">
              ${iconHtml('gift', 18)} เช็คอินสะสมหีบสมบัติ 30 วัน (${curDay}/30 วัน)
            </h3>
            <div style="font-size:0.74rem; color:#cbd5e1;">วันที่ 5, 10, 15, 20, 25 แจกเงิน+พอยต์ &bull; วันที่ 30 รับ 15,000 MTB + โชค+5 + พอยต์+3!</div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn-ghost" id="btn-acad-open-30d" style="padding:6px 12px; font-size:0.76rem;">ดูครบ 30 วัน</button>
            ${canCheck ? `<button type="button" class="btn-tavern-gold" id="btn-acad-claim-checkin" style="padding:6px 14px; font-size:0.78rem;">รับรางวัลวันที่ ${curDay >= 30 ? 1 : curDay + 1}!</button>` : `<span class="badge-arcane badge-cyan">${iconHtml('check', 13)} เช็คอินวันนี้แล้ว</span>`}
          </div>
        </div>

        <div class="tavern-chest-track">
          ${milestoneDays.map((d) => {
            const done = curDay >= d;
            const nextMilestone = canCheck && d === (curDay >= 30 ? 1 : curDay + 1);
            const imgSrc = done ? '/ui/chest-open.png' : '/ui/chest-closed.png';
            return `
              <div class="tavern-chest-slot ${done ? 'is-done' : (nextMilestone ? 'is-ready' : '')}" ${nextMilestone ? 'data-quick-checkin="1"' : ''}>
                <img src="${imgSrc}" alt="Chest ${d}" class="tavern-chest-img"
                     onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                <span style="display:none; width:34px; height:34px; align-items:center; justify-content:center; color:${done ? '#34d399' : '#fcd34d'};">
                  ${iconHtml(done ? 'check-circle-2' : (d === 30 ? 'crown' : 'gift'), 22)}
                </span>
                <span class="font-num" style="font-size:0.72rem; font-weight:700; color:${done ? '#6ee7b7' : '#fef08a'};">${d}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;

  refreshIcons();

  // วาดกราฟโดนัทบนพื้นกระดาษโบราณ
  const drawDoughnut = (canvasId, score, full, color, oldInst) => {
    if (oldInst) oldInst.destroy();
    const rem = Math.max(0, (Number(full) || 1) - (Number(score) || 0));
    return new Chart(document.getElementById(canvasId), {
      type: 'doughnut',
      data: { datasets: [{ data: [Number(score) || 0, rem], backgroundColor: [color, 'rgba(107, 68, 35, 0.16)'], borderWidth: 0 }] },
      options: { cutout: '74%', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { enabled: false } } }
    });
  };

  midChartInst = drawDoughnut('acadMidChart', sc.midterm_score, sc.midterm_full, '#d97706', midChartInst);
  finChartInst = drawDoughnut('acadFinChart', sc.final_score, sc.final_full, '#7c3aed', finChartInst);
  spcChartInst = drawDoughnut('acadSpcChart', sc.special_score, sc.special_full, '#059669', spcChartInst);

  document.getElementById('btn-acad-special-work').onclick = () => openSpecialWorkModal(profile, onReload);
  document.getElementById('btn-acad-open-30d').onclick = () => openCheckinModal(checkin, onReload);

  const doClaimCheckin = async () => {
    document.getElementById('global-loader').style.display = 'flex';
    try {
      const res = await performDailyCheckin();
      document.getElementById('global-loader').style.display = 'none';
      playSfx('coin');
      await Swal.fire('เช็คอินสำเร็จ', res.message, 'success');
      onReload();
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire('ไม่สามารถเช็คอินได้', err.message, 'error');
    }
  };
  document.getElementById('btn-acad-claim-checkin')?.addEventListener('click', doClaimCheckin);
  containerEl.querySelectorAll('[data-quick-checkin]').forEach((el) => { el.onclick = doClaimCheckin; });

  const loadQuests = async () => {
    const box = document.getElementById('student-quests-box');
    try {
      const res = await getAssignmentsForStudent(profile.id, profile.class_name);
      const renderCard = (t) => {
        const canUpload = t.status === 'ยังไม่ส่ง' || t.status === 'ส่งใหม่';
        const isPassed = t.status === 'ผ่านแล้ว';
        return `
          <div class="tavern-quest-row">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
              <div style="min-width:0; flex:1;">
                <b style="font-size:0.9rem;">${escapeHtml(t.title)}</b>
                <div class="font-num tavern-muted" style="font-size:0.74rem;">รหัสงาน: ${escapeHtml(t.code)}</div>
              </div>
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                ${t.fileUrl ? `<a href="${safeHref(t.fileUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost" style="padding:5px 10px; font-size:0.74rem; text-decoration:none; background:rgba(44,25,11,0.1); border-color:rgba(140,90,43,0.4); color:#2c190b;">${iconHtml('external-link', 13)} ดูไฟล์</a>` : ''}
                ${canUpload
                  ? `<button class="btn-tavern-crimson" style="padding:5px 14px; font-size:0.76rem;" data-submit-id="${escapeAttr(t.id)}" data-submit-code="${escapeAttr(t.code)}" data-submit-title="${escapeAttr(t.title)}">GO · ส่งงาน</button>`
                  : (isPassed
                    ? `<span class="badge-arcane" style="background:#059669; color:#fff; border-color:#047857; padding:5px 10px;">${iconHtml('check', 13)} ผ่านแล้ว</span>`
                    : `<span class="badge-arcane" style="background:#6d28d9; color:#fff; border-color:#5b21b6; padding:5px 10px;">รอครูตรวจ</span>`)}
              </div>
            </div>
            ${t.comment ? `<div style="margin-top:7px; font-size:0.76rem; color:#991b1b; background:rgba(239,68,68,0.14); padding:5px 9px; border-radius:8px;">คอมเมนต์ครู: ${escapeHtml(t.comment)}</div>` : ''}
          </div>
        `;
      };

      const allHtml = [
        res.missing.length ? `<div style="font-size:0.8rem; color:#991b1b; font-weight:700;">ภารกิจที่ต้องส่ง (${res.missing.length})</div>${res.missing.map(renderCard).join('')}` : '',
        res.pending.length ? `<div style="font-size:0.8rem; color:#5b21b6; font-weight:700; margin-top:6px;">รอครูตรวจ (${res.pending.length})</div>${res.pending.map(renderCard).join('')}` : '',
        res.passed.length ? `<div style="font-size:0.8rem; color:#065f46; font-weight:700; margin-top:6px;">ผ่านแล้ว (${res.passed.length})</div>${res.passed.map(renderCard).join('')}` : ''
      ].join('');

      box.innerHTML = allHtml || '<p class="tavern-muted" style="text-align:center; padding:18px;">ยังไม่มีรายการสั่งงานสำหรับชั้นเรียนนี้</p>';
      refreshIcons();

      box.querySelectorAll('[data-submit-id]').forEach((btn) => {
        btn.onclick = () => promptUploadAssignment(profile, btn.dataset.submitId, btn.dataset.submitCode, btn.dataset.submitTitle, loadQuests);
      });
    } catch (err) {
      box.innerHTML = `<p style="color:#991b1b;">โหลดงานไม่สำเร็จ: ${err.message}</p>`;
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