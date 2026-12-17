import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getAssignmentsForStudent, submitAssignmentToDriveAndDb, performDailyCheckin } from '../../services/rpgService.js';
import { prepareUploadPayload } from '../../lib/imageUtils.js';
import { escapeHtml, escapeAttr, safeHref } from '../../lib/sanitize.js';
import { playSfx } from '../../lib/soundFx.js';
import { openCheckinModal, openSpecialWorkModal, launchCheckinCelebration } from './studentQuickModals.js';

let midChartInst = null;
let finChartInst = null;
let spcChartInst = null;

function buildNextGradeHint(totalScore, gradeVal) {
  const s = Number(totalScore || 0);
  if (gradeVal === 'ร' || gradeVal === 'มส') return 'มีสถานะค้างประเมิน — ตรวจสอบภารกิจด้านล่าง';
  const steps = [50, 55, 60, 65, 70, 75, 80];
  const labels = ['1', '1.5', '2', '2.5', '3', '3.5', '4'];
  for (let i = 0; i < steps.length; i++) {
    if (s < steps[i]) {
      const diff = (steps[i] - s).toFixed(2).replace(/\.00$/, '');
      return `อีก ${diff} คะแนน ถึงเกรด ${labels[i]}`;
    }
  }
  return 'คะแนนถึงระดับสูงสุด (เกรด 4) แล้ว!';
}

export async function renderStudentAcademicTab(containerEl, { profile, scores, checkin = {}, rpg = {}, onReload = () => {}, onSwitchTab = null }) {
  const sc = scores || {};
  const gradeVal = sc.grade || '-';
  const isRisk = gradeVal === '0' || gradeVal === 'ร' || gradeVal === 'มส';
  const isMaster = ['3.5', '4'].includes(String(gradeVal).trim());
  const totalScore = Number(sc.total_score || 0);
  const totalPct = Math.max(0, Math.min(100, totalScore));

  const curDay = Number(checkin?.current_day || 0);
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const canCheck = checkin?.last_checkin_date !== todayStr;
  const milestoneDays = [1, 5, 10, 15, 20, 25, 30];

  const subScores = [
    {
      canvasId: 'acadMidChart',
      title: 'กลางภาค',
      score: Number(sc.midterm_score || 0),
      full: Number(sc.midterm_full || 20),
      color: '#d97706',
      tint: 'rgba(217, 119, 6, 0.14)'
    },
    {
      canvasId: 'acadFinChart',
      title: 'ปลายภาค',
      score: Number(sc.final_score || 0),
      full: Number(sc.final_full || 30),
      color: '#7c3aed',
      tint: 'rgba(124, 58, 237, 0.14)'
    },
    {
      canvasId: 'acadSpcChart',
      title: 'คะแนนพิเศษ',
      score: Number(sc.special_score || 0),
      full: Number(sc.special_full || 10),
      color: '#059669',
      tint: 'rgba(5, 150, 105, 0.14)'
    }
  ];

  const hasAlert = Boolean(sc.alert_msg && String(sc.alert_msg).trim());
  const footerMarqueeText = hasAlert
    ? `ประกาศจากครู: ${String(sc.alert_msg).replace(/\s+/g, ' ').trim()}`
    : 'กิจกรรมพิเศษ! ส่งงานพิเศษสะสมพอยต์อัปเกรดและฟื้นสถานะได้เลย';

  containerEl.innerHTML = `
    <div class="fade-in acad-wood-board">
      <span class="acad-rivet is-tl" aria-hidden="true"></span>
      <span class="acad-rivet is-tr" aria-hidden="true"></span>
      <span class="acad-rivet is-bl" aria-hidden="true"></span>
      <span class="acad-rivet is-br" aria-hidden="true"></span>

      <!-- แถบหัวไม้แกะสลักด้านบน (ปุ่มกลับ | ภารกิจวันนี้ & ผลการเรียน | ปุ่มปฏิทิน 30 วัน) -->
      <div class="acad-wood-header">
        <button type="button" class="acad-wood-circle-btn" id="btn-acad-back-home" title="กลับหน้าแรก">
          ${iconHtml('arrow-left', 18)}
        </button>
        <div class="acad-wood-title-wrap">
          <h2 class="acad-wood-title">ผลการเรียน &amp; ภารกิจวันนี้</h2>
          <span class="acad-wood-subtitle font-num">${escapeHtml(profile.class_name)} ${escapeHtml(profile.room || '')}</span>
        </div>
        <button type="button" class="acad-wood-circle-btn is-cal" id="btn-acad-top-cal" title="เช็คอินสะสม 30 วัน">
          ${iconHtml('calendar-days', 18)}
        </button>
      </div>

      <!-- แผ่นคัมภีร์หลัก (มือถือเรียงบน-ล่าง / จอใหญ่กางออก 2 หน้า) -->
      <div class="acad-parchment-shell">
        <div class="acad-tome-grid">
          <!-- ฝั่งซ้าย (หรือส่วนบนในมือถือ): ใบคะแนน GRADE + ตราขี้ผึ้ง + โดนัท 3 ช่อง -->
          <div class="acad-page-left">
            <div class="acad-grade-parchment">
              <span class="acad-scroll-lip is-top" aria-hidden="true"></span>
              <span class="acad-scroll-lip is-bottom" aria-hidden="true"></span>
              <span class="acad-corner-orn is-tl" aria-hidden="true"></span>
              <span class="acad-corner-orn is-tr" aria-hidden="true"></span>
              <span class="acad-corner-orn is-bl" aria-hidden="true"></span>
              <span class="acad-corner-orn is-br" aria-hidden="true"></span>
              <div class="acad-grade-main-row">
                <div class="acad-grade-left-col">
                  <div class="acad-grade-kicker">
                    <span class="acad-emblem-hook">
                      <img src="/ui/acad-emblem.png" alt="" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                      <span style="display:none; align-items:center;">${iconHtml('book-open-check', 13)}</span>
                    </span>
                    <span>GRADE / SCORE</span>
                  </div>
                  <div class="acad-grade-big-val font-display">
                    ${escapeHtml(gradeVal)} <span class="acad-grade-slash">/</span> <span class="font-num">${totalScore.toFixed(2)}</span>
                  </div>
                  <div class="acad-grade-hint font-th">${buildNextGradeHint(totalScore, gradeVal)}</div>

                  <!-- หลอดระดับความก้าวหน้าคะแนนรวม 0-100 -->
                  <div class="acad-ladder-track" title="คะแนนรวม ${totalScore.toFixed(2)} / 100">
                    <div class="acad-ladder-fill ${isRisk ? 'is-risk' : ''}" style="width:${totalPct}%;"></div>
                    <span class="acad-ladder-tick" style="left:50%;"><i>1</i></span>
                    <span class="acad-ladder-tick" style="left:60%;"><i>2</i></span>
                    <span class="acad-ladder-tick" style="left:70%;"><i>3</i></span>
                    <span class="acad-ladder-tick" style="left:80%;"><i>4</i></span>
                  </div>

                  <!-- ลายหมึกวาดทิวทัศน์จาง ๆ เหมือนภาพตัวอย่าง -->
                  <svg class="acad-ink-sketch" viewBox="0 0 220 42" fill="none" aria-hidden="true">
                    <path d="M4 36 C28 32, 48 35, 76 33 C102 31, 128 36, 168 33 C188 31, 206 34, 216 36" stroke="#8c5a2b" stroke-width="1.6" stroke-linecap="round" opacity="0.55"/>
                    <path d="M22 33 L34 18 L46 33 Z M40 33 L55 12 L70 33 Z M64 33 L76 20 L88 33 Z" fill="#8c5a2b" opacity="0.28"/>
                    <rect x="108" y="21" width="16" height="12" fill="#8c5a2b" opacity="0.34"/>
                    <path d="M105 22 L116 12 L127 22 Z" fill="#6b4423" opacity="0.48"/>
                    <path d="M138 33 Q144 20 150 33 M154 33 Q162 17 170 33" stroke="#6b4423" stroke-width="1.8" opacity="0.35"/>
                  </svg>
                </div>

                <!-- ตราประทับขี้ผึ้งแดงขอบหยัก 3 มิติ + หางริบบิ้น + Class Rank -->
                <div class="acad-seal-column">
                  <div class="acad-wax-seal ${isRisk ? 'is-risk' : (isMaster ? 'is-master' : '')}">
                    <span class="acad-wax-ribbons" aria-hidden="true"></span>
                    <svg class="acad-wax-scallop" viewBox="0 0 120 120" aria-hidden="true">
                      <defs>
                        <radialGradient id="waxGrad" cx="34%" cy="30%" r="70%">
                          <stop offset="0%" stop-color="#f87171"/>
                          <stop offset="45%" stop-color="#dc2626"/>
                          <stop offset="85%" stop-color="#991b1b"/>
                          <stop offset="100%" stop-color="#450a0a"/>
                        </radialGradient>
                      </defs>
                      <path d="M60 4 C68 4 72 11 79 10 C86 9 91 17 97 19 C103 21 105 29 110 34 C115 39 112 48 115 54 C118 60 113 67 114 74 C115 81 107 85 106 92 C105 99 96 100 92 106 C88 112 79 110 73 114 C67 118 59 114 53 116 C47 118 41 112 34 113 C27 114 23 106 17 104 C11 102 12 93 7 88 C2 83 7 75 4 68 C1 61 7 55 5 48 C3 41 10 36 11 29 C12 22 20 20 25 14 C30 8 38 11 44 7 C50 3 54 4 60 4 Z"
                            fill="url(#waxGrad)" stroke="#450a0a" stroke-width="2"/>
                    </svg>
                    <div class="acad-wax-core">
                      <span class="font-display acad-wax-letter">${escapeHtml(gradeVal)}</span>
                    </div>
                  </div>
                  <div class="acad-rank-caption">
                    <span>Class Rank</span>
                    <b class="font-num">#${rpg?.weekly_rank || '-'}</b>
                  </div>
                </div>
              </div>

              <!-- กราฟโดนัทคะแนนย่อย 3 ช่อง -->
              <div class="acad-subscores-strip">
                ${subScores.map((item) => {
                  const pct = item.full > 0 ? Math.min(100, Math.round((item.score / item.full) * 100)) : 0;
                  return `
                    <div class="acad-subscore-tile" style="--sub-accent:${item.color}; --sub-tint:${item.tint};">
                      <div class="acad-sub-donut">
                        <canvas id="${item.canvasId}"></canvas>
                        <div class="acad-sub-center font-num">
                          <b>${item.score}</b>
                          <span>/${item.full}</span>
                        </div>
                      </div>
                      <div class="acad-sub-meta">
                        <div class="acad-sub-head">
                          <b>${item.title}</b>
                          <span class="font-num">${pct}%</span>
                        </div>
                        <div class="acad-sub-bar"><span style="width:${pct}%; background:${item.color};"></span></div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            ${hasAlert ? `
              <div class="acad-teacher-note">
                <div class="acad-teacher-note-head">${iconHtml('bell-ring', 14)} แจ้งเตือนจากครูผู้สอน</div>
                <div class="acad-teacher-note-body">${escapeHtml(sc.alert_msg).replace(/\n/g, '<br>')}</div>
              </div>
            ` : ''}
          </div>

          <!-- ฝั่งขวา (หรือส่วนกลางในมือถือ): แถบ Ribbon + กล่องภารกิจส่งงาน -->
          <div class="acad-page-right">
            <!-- แถบ Ribbon ทอง -->
            <div class="acad-ribbon-bar">
              <div class="acad-ribbon-left">
                <span class="acad-quest-seal-hook">
                  <img src="/ui/acad-quest-seal.png" alt="" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                  <span style="display:none; align-items:center; color:#7c2d12;">${iconHtml('scroll-text', 16)}</span>
                </span>
                <b>ภารกิจส่งงาน</b>
                <div class="acad-ribbon-btns">
                  <button type="button" class="acad-mini-parchment-btn" id="btn-acad-special-work" title="ส่งงานพิเศษรับพอยต์">
                    ${iconHtml('star', 12)} งานพิเศษ
                  </button>
                  <button type="button" class="acad-mini-parchment-btn" id="btn-reload-assignments" title="รีเฟรชรายการงาน">
                    ${iconHtml('refresh-cw', 12)}
                  </button>
                </div>
              </div>
              <span class="acad-ribbon-count font-num" id="acad-quest-ratio">0 / 0</span>
            </div>

            <!-- กรอบภารกิจด้านใน -->
            <div class="acad-quest-inset">
              <div class="acad-quest-filters" id="acad-quest-filters">
                <button type="button" class="acad-qpill active" data-qfilter="all">ทั้งหมด (<span data-qcnt="all">0</span>)</button>
                <button type="button" class="acad-qpill" data-qfilter="missing">ต้องส่ง (<span data-qcnt="missing">0</span>)</button>
                <button type="button" class="acad-qpill" data-qfilter="pending">รอตรวจ (<span data-qcnt="pending">0</span>)</button>
                <button type="button" class="acad-qpill" data-qfilter="passed">ผ่าน (<span data-qcnt="passed">0</span>)</button>
              </div>

              <div id="student-quests-box" class="acad-quest-list">
                <p class="tavern-muted" style="font-size:0.84rem; text-align:center; padding:18px;">กำลังโหลดรายการงาน...</p>
              </div>
            </div>
          </div>
        </div>

        <!-- ส่วนเช็คอิน 30 วัน (7 หีบสมบัติ) -->
        <div class="acad-checkin-strip">
          <div class="acad-checkin-top">
            <div class="acad-checkin-title-row">
              <b>เช็คอิน 30 วัน</b>
              <span class="acad-checkin-days font-num">(${curDay}/30 วัน)</span>
            </div>
            <div class="acad-checkin-actions">
              <button type="button" class="acad-mini-parchment-btn" id="btn-acad-open-30d">ดูครบ 30 วัน</button>
              ${canCheck
                ? `<button type="button" class="acad-go-btn is-claim" id="btn-acad-claim-checkin">รับวันที่ ${curDay >= 30 ? 1 : curDay + 1}</button>`
                : `<span class="acad-claimed-tag">${iconHtml('check', 12)} เช็คอินแล้ว</span>`}
            </div>
          </div>

          <div class="acad-chest-grid">
            <div class="acad-chest-trail-line" aria-hidden="true">
              <span style="width:${Math.min(100, Math.round((curDay / 30) * 100))}%;"></span>
            </div>
            ${milestoneDays.map((d) => {
              const done = curDay >= d;
              const nextMilestone = canCheck && d === (curDay >= 30 ? 1 : curDay + 1);
              const imgSrc = done ? '/ui/chest-open.png' : '/ui/chest-closed.png';
              return `
                <div class="acad-chest-node ${done ? 'is-done' : (nextMilestone ? 'is-ready' : '')}" ${nextMilestone ? 'data-quick-checkin="1"' : ''} title="วันที่ ${d}">
                  ${nextMilestone ? '<span class="acad-chest-ready-pill">รับ!</span>' : ''}
                  <div class="acad-chest-art-wrap">
                    <img src="${imgSrc}" alt="Chest ${d}" class="acad-chest-img"
                         onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                    <span class="acad-chest-fallback" style="display:none; color:${done ? '#059669' : '#b45309'};">
                      ${iconHtml(done ? 'package-open' : (d === 30 ? 'crown' : 'gift'), 24)}
                    </span>
                    ${done ? `<span class="acad-chest-tick">${iconHtml('check', 10)}</span>` : ''}
                  </div>
                  <span class="acad-chest-num font-num">${d}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <!-- แถบโทรโข่งไม้ด้านล่างสุด (เหมือนภาพต้นแบบ) -->
      <button type="button" class="acad-wood-footer" id="btn-acad-megaphone">
        <span class="acad-megaphone-badge">
          <img src="/ui/acad-megaphone.png" alt="" class="acad-megaphone-img" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
          <span style="display:none; align-items:center;">${iconHtml('megaphone', 18)}</span>
        </span>
        <span class="acad-wood-footer-text">${escapeHtml(footerMarqueeText)}</span>
        <span class="acad-wood-footer-arrow">${iconHtml('chevron-right', 18)}</span>
      </button>
    </div>
  `;

  refreshIcons();

  // วาดกราฟโดนัท 3 ช่อง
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

  // ปุ่มหัวและท้ายกรอบไม้
  document.getElementById('btn-acad-back-home').onclick = () => {
    if (typeof onSwitchTab === 'function') onSwitchTab('home');
    else document.querySelector('[data-stutab="home"]')?.click();
  };
  document.getElementById('btn-acad-top-cal').onclick = () => openCheckinModal(checkin, onReload);
  document.getElementById('btn-acad-special-work').onclick = () => openSpecialWorkModal(profile, onReload);
  document.getElementById('btn-acad-open-30d').onclick = () => openCheckinModal(checkin, onReload);

  document.getElementById('btn-acad-megaphone').onclick = async () => {
    if (hasAlert) {
      const r = await Swal.fire({
        icon: 'info',
        title: 'ข้อความแจ้งเตือนจากครูผู้สอน',
        html: `<div style="text-align:left; font-size:0.9rem; line-height:1.6;">${escapeHtml(sc.alert_msg).replace(/\n/g, '<br>')}</div>`,
        showDenyButton: true,
        confirmButtonText: 'ปิด',
        denyButtonText: 'ส่งงานพิเศษ (+พอยต์)',
        confirmButtonColor: '#2dd4bf',
        denyButtonColor: '#f59e0b'
      });
      if (r.isDenied) openSpecialWorkModal(profile, onReload);
    } else {
      openSpecialWorkModal(profile, onReload);
    }
  };

  // เช็คอินรายวัน
  const doClaimCheckin = async () => {
    document.getElementById('global-loader').style.display = 'flex';
    try {
      const res = await performDailyCheckin();
      document.getElementById('global-loader').style.display = 'none';
      const claimedDay = curDay >= 30 ? 1 : curDay + 1;
      const isBonusDay = claimedDay === 30 || claimedDay % 5 === 0;
      playSfx('coin');
      if (isBonusDay) setTimeout(() => playSfx('victory'), 140);
      launchCheckinCelebration(isBonusDay);
      await Swal.fire('เช็คอินสำเร็จ', res.message, 'success');
      onReload();
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire('ไม่สามารถเช็คอินได้', err.message, 'error');
    }
  };
  document.getElementById('btn-acad-claim-checkin')?.addEventListener('click', doClaimCheckin);
  containerEl.querySelectorAll('[data-quick-checkin]').forEach((el) => { el.onclick = doClaimCheckin; });

  // กระดานภารกิจ + ตัวกรอง
  let activeQuestFilter = 'all';
  let cachedQuests = { missing: [], pending: [], passed: [] };

  const renderQuestList = () => {
    const box = document.getElementById('student-quests-box');
    const ratioEl = document.getElementById('acad-quest-ratio');
    const { missing, pending, passed } = cachedQuests;
    const total = missing.length + pending.length + passed.length;

    if (ratioEl) ratioEl.textContent = `${passed.length} / ${total}`;
    const counts = { all: total, missing: missing.length, pending: pending.length, passed: passed.length };
    Object.entries(counts).forEach(([k, v]) => {
      const el = containerEl.querySelector(`[data-qcnt="${k}"]`);
      if (el) el.textContent = String(v);
    });

    const renderCard = (t, tone) => {
      const canUpload = t.status === 'ยังไม่ส่ง' || t.status === 'ส่งใหม่';
      const isPassed = t.status === 'ผ่านแล้ว';
      const gemIcon = isPassed ? 'star' : (canUpload ? 'book-open' : 'flask-conical');

      return `
        <div class="acad-quest-card is-${tone}">
          <div class="acad-quest-row-main">
            <div class="acad-gem-icon is-${tone}">
              ${iconHtml(gemIcon, 19)}
            </div>
            <div class="acad-quest-info">
              <b class="acad-quest-title">${escapeHtml(t.title)}</b>
              <div class="acad-quest-sub font-num">
                <span>(${escapeHtml(t.code)})</span>
                ${t.fileUrl ? `<a href="${safeHref(t.fileUrl)}" target="_blank" rel="noopener noreferrer" class="acad-quest-filelink">${iconHtml('external-link', 11)} ดูไฟล์ที่ส่ง</a>` : ''}
              </div>
            </div>
            <div class="acad-quest-right">
              ${canUpload
                ? `<button type="button" class="acad-go-btn" data-submit-id="${escapeAttr(t.id)}" data-submit-code="${escapeAttr(t.code)}" data-submit-title="${escapeAttr(t.title)}">GO</button>`
                : (isPassed
                  ? `<span class="acad-status-circle is-pass" title="ผ่านแล้ว">${iconHtml('check', 19)}</span>`
                  : `<span class="acad-status-circle is-wait" title="รอครูตรวจ">${iconHtml('clock', 16)}</span>`)}
            </div>
          </div>
          ${t.comment ? `<div class="acad-quest-comment">คอมเมนต์ครู: ${escapeHtml(t.comment)}</div>` : ''}
        </div>
      `;
    };

    const showMissing = activeQuestFilter === 'all' || activeQuestFilter === 'missing';
    const showPending = activeQuestFilter === 'all' || activeQuestFilter === 'pending';
    const showPassed = activeQuestFilter === 'all' || activeQuestFilter === 'passed';

    const listItems = [
      ...(showMissing ? missing.map((t) => renderCard(t, 'missing')) : []),
      ...(showPending ? pending.map((t) => renderCard(t, 'pending')) : []),
      ...(showPassed ? passed.map((t) => renderCard(t, 'passed')) : [])
    ];

    box.innerHTML = listItems.length
      ? listItems.join('')
      : '<p class="tavern-muted" style="text-align:center; padding:20px 8px;">ไม่มีรายการในหมวดนี้</p>';
    refreshIcons();

    box.querySelectorAll('[data-submit-id]').forEach((btn) => {
      btn.onclick = () => promptUploadAssignment(profile, btn.dataset.submitId, btn.dataset.submitCode, btn.dataset.submitTitle, loadQuests);
    });
  };

  containerEl.querySelectorAll('[data-qfilter]').forEach((btn) => {
    btn.onclick = () => {
      activeQuestFilter = btn.dataset.qfilter;
      containerEl.querySelectorAll('[data-qfilter]').forEach((b) => b.classList.toggle('active', b.dataset.qfilter === activeQuestFilter));
      renderQuestList();
    };
  });

  const loadQuests = async () => {
    const box = document.getElementById('student-quests-box');
    try {
      cachedQuests = await getAssignmentsForStudent(profile.id, profile.class_name);
      renderQuestList();
    } catch (err) {
      box.innerHTML = `<p style="color:#991b1b; padding:12px;">โหลดงานไม่สำเร็จ: ${escapeHtml(err.message)}</p>`;
    }
  };

  document.getElementById('btn-reload-assignments').onclick = loadQuests;
  await loadQuests();
}

async function promptUploadAssignment(profile, assignmentId, code, title, onDone) {
  const { value: file, isConfirmed } = await Swal.fire({
    title: `ส่งงาน: ${title}`,
    html: `
      <div style="font-size:0.82rem; margin-bottom:10px;">รหัสงาน: <b>${escapeHtml(code)}</b> (ไฟล์จะถูกเก็บลง Google Drive และบันทึกลิงก์เข้า Supabase)</div>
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