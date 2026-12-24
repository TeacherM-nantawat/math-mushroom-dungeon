import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  adminGetMissingTracking, adminCreateAssignment, adminUpdateAssignment, adminDeleteAssignment,
  adminGradeSubmissions, adminGrantCustomTitle, adminGrantStatus, adminUpdateAcademicScore
} from '../../services/adminService.js';
import { getActivityLogs } from '../../services/rpgService.js';
import { escapeHtml, escapeAttr, safeHref } from '../../lib/sanitize.js';
import { copyTextSafe } from '../../lib/clipboardUtils.js';
import { fmt, getMergedClasses, runAdminCall } from './adminShared.js';
import { openGrantBackpackGiftModal } from './adminEventGiftTab.js';

export function renderAdminTrackingTab(containerEl, bundle, reloadAdmin) {
  const classes = getMergedClasses(bundle.students);

  containerEl.innerHTML = `
    <div class="dungeon-panel tavern-ornate fade-in" style="margin-bottom:18px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
        <h3 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
          <span class="adm-ico-badge is-cyan">${iconHtml('clipboard-check', 18)}</span>
          <span>ติดตามงานค้าง &amp; สั่งงานใหม่</span>
        </h3>
        <div class="admin-ctrl-row" style="display:flex; gap:8px; flex-wrap:wrap;">
          <select id="trk-class" class="dungeon-input" style="width:auto; padding:8px 12px;">
            ${classes.map((c) => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join('') || '<option value="ม.5">ม.5</option>'}
          </select>
          <input type="text" id="trk-room" class="dungeon-input" style="width:110px; padding:8px 12px;" placeholder="ห้อง (หรือว่าง)" />
          <button class="btn-arcane" style="padding:8px 14px; font-size:0.82rem;" id="btn-trk-load">ดูงานค้าง</button>
          <button class="btn-gold" style="padding:8px 14px; font-size:0.82rem;" id="btn-trk-create">${iconHtml('plus', 15)} สร้างงานใหม่</button>
        </div>
      </div>
      <div id="trk-missing-grid" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:12px;"></div>
    </div>

    <div class="dungeon-panel tavern-ornate fade-in">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
        <h3 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:8px;">
          <span class="adm-ico-badge is-gold">${iconHtml('inbox', 18)}</span>
          <span>กล่องตรวจงานที่รอตรวจสอบ (${bundle.pendingSubmissions.length})</span>
        </h3>
        <button class="btn-arcane" style="padding:7px 14px; font-size:0.8rem;" id="btn-bulk-grade">
          ${iconHtml('check-check', 15)} ตรวจผ่านรายการที่ติ๊ก
        </button>
      </div>
      <div style="overflow-x:auto;">
        <table class="dungeon-table adm-rtable">
          <thead>
            <tr>
              <th><input type="checkbox" id="chk-all-subs" /></th>
              <th>วันที่ส่ง</th><th>นักเรียน</th><th>งาน</th><th>ไฟล์ (Drive)</th><th>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${bundle.pendingSubmissions.length === 0 ? '<tr><td colspan="6" class="adm-td-empty" style="text-align:center; padding:18px; color:var(--text-muted);">ไม่มีงานรอตรวจ</td></tr>' :
              bundle.pendingSubmissions.map((s) => `
                <tr>
                  <td data-label="เลือก" class="adm-td-check"><input type="checkbox" class="chk-sub" value="${escapeAttr(s.id)}" data-special="${Boolean(s.is_special)}" /></td>
                  <td data-label="วันที่ส่ง" class="font-num" style="font-size:0.75rem;">${new Date(s.submitted_at).toLocaleDateString('th-TH')}</td>
                  <td data-label="นักเรียน"><div><b>${escapeHtml(s.studentName)}</b><br><span style="font-size:0.72rem; color:var(--text-secondary);">${escapeHtml(s.studentSid)} (${escapeHtml(s.className)})</span></div></td>
                  <td data-label="รายการงาน"><div><b>${escapeHtml(s.assignmentTitle)}</b><br><span class="badge-arcane ${s.is_special ? 'badge-gold' : 'badge-violet'} font-num">${escapeHtml(s.assignmentCode)}</span></div></td>
                  <td data-label="ไฟล์ส่ง"><a href="${safeHref(s.file_url)}" target="_blank" rel="noopener noreferrer" class="btn-ghost" style="padding:5px 10px; font-size:0.75rem; text-decoration:none;">เปิดดูไฟล์</a></td>
                  <td data-label="จัดการ">
                    <div style="display:flex; gap:6px; justify-content:flex-end;">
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
          html: `<input id="et-code" class="dungeon-input font-num" value="${escapeAttr(b.dataset.code)}" style="margin-bottom:8px;" />
                 <input id="et-title" class="dungeon-input" value="${escapeAttr(b.dataset.title)}" />`,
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

export function renderAdminStudentsTab(containerEl, bundle, reloadAdmin) {
  const classes = getMergedClasses(bundle.students);

  containerEl.innerHTML = `
    <div class="dungeon-panel tavern-ornate fade-in">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <h3 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
          <span class="adm-ico-badge is-cyan">${iconHtml('users', 18)}</span>
          <span>จัดการนักเรียน (${bundle.students.length} คน)</span>
        </h3>
        <div class="admin-ctrl-row" style="display:flex; gap:8px; flex-wrap:wrap;">
          <input type="text" id="adm-stu-search" class="dungeon-input" style="width:180px; padding:7px 12px;" placeholder="ค้นหาชื่อ / รหัส..." />
          <select id="adm-stu-cls" class="dungeon-input" style="width:auto; padding:7px 12px;">
            <option value="all">ทุกชั้น</option>
            ${classes.map((c) => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join('')}
          </select>
          <button class="btn-gold" style="padding:7px 14px; font-size:0.8rem;" id="btn-bulk-god">${iconHtml('wand-sparkles', 15)} เสกคนที่ติ๊ก</button>
          <button class="btn-violet" style="padding:7px 14px; font-size:0.8rem;" id="btn-bulk-backpack">${iconHtml('gift', 15)} เสกเข้ากระเป๋า</button>
        </div>
      </div>

      <div style="overflow-x:auto;">
        <table class="dungeon-table adm-rtable">
          <thead>
            <tr>
              <th><input type="checkbox" id="chk-all-stu" /></th>
              <th>Member ID / ชื่อ</th><th>ชั้น</th><th>เกรด</th><th>Net Worth</th><th>สถานะ RPG (⚡/📖/😊/💼/🍀)</th><th>จัดการ</th>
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
        <td data-label="เลือก" class="adm-td-check"><input type="checkbox" class="chk-stu" value="${escapeAttr(s.id)}" /></td>
        <td data-label="นักเรียน"><div><b>${escapeHtml(s.full_name)}</b><br><span class="font-num" style="font-size:0.72rem; color:var(--spore-cyan);">${escapeHtml(s.member_id)}</span></div></td>
        <td data-label="ชั้น/ห้อง">${escapeHtml(s.class_name)} ${escapeHtml(s.room || '')}</td>
        <td data-label="ผลการเรียน" class="font-num">
          ${s.use_academic !== false
            ? `<div><b>${escapeHtml(s.academic.grade || '-')}</b> <span style="font-size:0.68rem; color:var(--text-secondary);">(${Number(s.academic.total_score || 0)})</span></div>`
            : `<span class="badge-arcane badge-gold" style="font-size:0.68rem;">ทดลอง</span>`}
        </td>
        <td data-label="Net Worth" class="font-num" style="color:#10b981; font-weight:700;">${fmt(s.rpg.net_worth)} MTB</td>
        <td data-label="สถานะ RPG">
          <div class="adm-stat-chips font-num">
            <span class="is-e" title="พลังงาน">⚡${Number(s.rpg.energy || 0)}</span>
            <span class="is-k" title="ความรู้">📖${Number(s.rpg.knowledge || 0)}</span>
            <span class="is-h" title="ความสุข">😊${Number(s.rpg.happiness || 0)}</span>
            <span class="is-c" title="เครดิต">💼${Number(s.rpg.credit || 0)}</span>
            <span class="is-l" title="โชค">🍀${Number(s.rpg.luck || 0)}</span>
          </div>
        </td>
        <td data-label="จัดการ">
          <div style="display:flex; gap:5px; flex-wrap:wrap; justify-content:flex-end;">
            <button class="btn-arcane" style="padding:4px 8px; font-size:0.72rem;" data-score-one="${escapeAttr(s.id)}">คะแนน</button>
            <button class="btn-gold" style="padding:4px 8px; font-size:0.72rem;" data-god-one="${escapeAttr(s.id)}" data-name="${escapeAttr(s.full_name)}">เสก</button>
            <button class="btn-violet" style="padding:4px 8px; font-size:0.72rem;" data-gift-one="${escapeAttr(s.id)}">ของขวัญ</button>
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
    tbody.querySelectorAll('[data-gift-one]').forEach((b) => {
      b.onclick = () => openGrantBackpackGiftModal({
        students: bundle.students,
        preselectedIds: [b.dataset.giftOne]
      });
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
  document.getElementById('btn-bulk-backpack').onclick = () => {
    const ids = [...containerEl.querySelectorAll('.chk-stu:checked')].map((c) => c.value);
    openGrantBackpackGiftModal({
      students: bundle.students,
      preselectedIds: ids.length > 0 ? ids : null
    });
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
        const mFull = Number(document.getElementById('es-mid-full').value) || 0;
        const fFull = Number(document.getElementById('es-fin-full').value) || 0;
        const spFull = Number(document.getElementById('es-spc-full').value) || 0;
        const fullSum = mFull + fFull + spFull;
        const rawSum = m + f + sp;
        const sum = fullSum > 0 && fullSum !== 100
          ? Math.round(((rawSum / fullSum) * 100) * 100) / 100
          : Math.round(rawSum * 100) / 100;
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