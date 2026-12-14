import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../lib/icons.js';
import { CSV_TEMPLATES, downloadSampleCsv, parseCsvFile, importCsvRowsToSupabase, exportDataToCsv } from '../services/csvService.js';

export function renderAdminCsvPanel(containerEl) {
  let parsedRowsCache = [];
  let selectedKey = 'students_accounts';

  const optionsHtml = Object.keys(CSV_TEMPLATES)
    .map((key) => `<option value="${key}">${CSV_TEMPLATES[key].label}</option>`)
    .join('');

  containerEl.innerHTML = `
    <div class="dungeon-panel fade-in">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:18px; border-bottom:1px solid var(--border-subtle); padding-bottom:14px;">
        <div>
          <h3 style="font-size:1.15rem; color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
            ${iconHtml('database-zap', 20)} ศูนย์นำเข้าข้อมูล CSV (Data Forge)
          </h3>
          <p style="font-size:0.82rem; color:var(--text-secondary); margin-top:4px;">
            รองรับการนำเข้าข้อมูลจำนวนมากในคลิกเดียว พร้อมไฟล์ตัวอย่างรูปแบบ CSV (UTF-8 สำหรับเปิดใน Excel ไม่เพี้ยน)
          </p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn-arcane" id="btn-export-selected-csv">
            ${iconHtml('file-down', 16)} Export ตารางที่เลือกเป็น CSV
          </button>
          <button class="btn-gold" id="btn-download-sample-csv">
            ${iconHtml('download', 16)} ดาวน์โหลดไฟล์ตัวอย่าง CSV
          </button>
        </div>
      </div>

      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:14px; padding:10px 14px; border-radius:12px; background:rgba(7,10,16,0.55); border:1px solid var(--border-subtle);">
        <span style="font-size:0.78rem; color:var(--arcane-gold-light); font-weight:600;">ส่งออกรายงานรวมด่วน:</span>
        <button type="button" class="btn-ghost" id="btn-exp-stu-summary" style="padding:6px 12px; font-size:0.76rem;">
          ${iconHtml('users', 14)} Export สรุปนักเรียนปัจจุบันทั้งหมด
        </button>
        <button type="button" class="btn-ghost" id="btn-exp-archives" style="padding:6px 12px; font-size:0.76rem;">
          ${iconHtml('archive', 14)} Export ประวัติสิ้นภาคเรียน (Archives)
        </button>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:16px; margin-bottom:20px;">
        <div>
          <label style="display:block; font-size:0.82rem; color:var(--text-secondary); margin-bottom:6px; font-weight:600;">
            1. เลือกตารางข้อมูลที่ต้องการนำเข้า
          </label>
          <select id="csv-template-select" class="dungeon-input">
            ${optionsHtml}
          </select>
        </div>

        <div>
          <label style="display:block; font-size:0.82rem; color:var(--text-secondary); margin-bottom:6px; font-weight:600;">
            2. อัปโหลดไฟล์ .CSV ที่กรอกข้อมูลแล้ว
          </label>
          <input type="file" id="csv-file-input" accept=".csv,text/csv" class="dungeon-input" style="padding:10px;" />
        </div>
      </div>

      <div id="csv-schema-hint" style="background:rgba(7,10,16,0.6); border:1px dashed var(--border-arcane); border-radius:12px; padding:12px 16px; margin-bottom:16px; font-size:0.78rem;"></div>

      <div id="csv-preview-area" style="display:none;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:10px;">
          <span class="badge-arcane badge-cyan" id="csv-row-count">พบข้อมูล 0 แถว</span>
          <button class="btn-arcane" id="btn-execute-csv-import">
            ${iconHtml('upload-cloud', 16)} ยืนยันนำเข้าข้อมูลสู่ Supabase
          </button>
        </div>
        <div id="csv-progress-bar-wrap" style="display:none; margin-bottom:12px;">
          <div style="font-size:0.8rem; color:var(--arcane-gold-light); margin-bottom:4px;" id="csv-progress-text">กำลังนำเข้า...</div>
          <div style="width:100%; height:8px; background:rgba(255,255,255,0.1); border-radius:6px; overflow:hidden;">
            <div id="csv-progress-fill" style="width:0%; height:100%; background:linear-gradient(90deg, var(--spore-cyan), var(--arcane-gold)); transition:0.2s;"></div>
          </div>
        </div>
        <div style="max-height:320px; overflow:auto; border:1px solid var(--border-subtle); border-radius:12px;" id="csv-preview-table-wrap"></div>
      </div>
    </div>
  `;

  refreshIcons();

  const selectEl = document.getElementById('csv-template-select');
  const fileEl = document.getElementById('csv-file-input');
  const hintEl = document.getElementById('csv-schema-hint');
  const previewArea = document.getElementById('csv-preview-area');
  const tableWrap = document.getElementById('csv-preview-table-wrap');

  const updateHint = () => {
    selectedKey = selectEl.value;
    const tpl = CSV_TEMPLATES[selectedKey];
    hintEl.innerHTML = `
      <div style="color:var(--arcane-gold-light); font-weight:600; margin-bottom:4px;">คอลัมน์ที่ต้องมีใน ${tpl.filename}:</div>
      <code class="font-num" style="color:var(--spore-cyan); word-break:break-word;">${tpl.headers.join(', ')}</code>
    `;
    parsedRowsCache = [];
    previewArea.style.display = 'none';
    fileEl.value = '';
  };

  updateHint();
  selectEl.onchange = updateHint;

  document.getElementById('btn-download-sample-csv').onclick = () => {
    downloadSampleCsv(selectEl.value);
    Swal.fire({ icon: 'success', title: 'ดาวน์โหลดไฟล์ตัวอย่างแล้ว', text: `ไฟล์ ${CSV_TEMPLATES[selectEl.value].filename} พร้อมใช้งานใน Excel`, timer: 2000, showConfirmButton: false });
  };

  const runCsvExport = async (key) => {
    document.getElementById('global-loader').style.display = 'flex';
    try {
      const cnt = await exportDataToCsv(key);
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire({ icon: 'success', title: 'Export CSV สำเร็จ!', text: `ส่งออกข้อมูลทั้งหมด ${cnt} แถวเรียบร้อย (รองรับภาษาไทยใน Excel)`, timer: 2200, showConfirmButton: false });
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire('Export ไม่สำเร็จ', err.message, 'error');
    }
  };
  document.getElementById('btn-export-selected-csv').onclick = () => runCsvExport(selectEl.value);
  document.getElementById('btn-exp-stu-summary').onclick = () => runCsvExport('students_summary');
  document.getElementById('btn-exp-archives').onclick = () => runCsvExport('academic_archives');

  fileEl.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const rows = await parseCsvFile(file, selectEl.value);
      parsedRowsCache = rows;
      document.getElementById('csv-row-count').innerText = `พร้อมนำเข้า ${rows.length} แถว`;

      const headers = CSV_TEMPLATES[selectEl.value].headers;
      const previewRows = rows.slice(0, 15);
      tableWrap.innerHTML = `
        <table class="dungeon-table">
          <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
          <tbody>
            ${previewRows.map((r) => `<tr>${headers.map((h) => `<td>${r[h] ?? ''}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
        ${rows.length > 15 ? `<div style="padding:8px; text-align:center; font-size:0.75rem; color:var(--text-muted);">แสดงตัวอย่าง 15 แถวแรกจากทั้งหมด ${rows.length} แถว</div>` : ''}
      `;
      previewArea.style.display = 'block';
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'ไฟล์ CSV ไม่ถูกต้อง', text: err.message });
      fileEl.value = '';
    }
  };

  document.getElementById('btn-execute-csv-import').onclick = async () => {
    if (parsedRowsCache.length === 0) return;

    const confirm = await Swal.fire({
      icon: 'question',
      title: `ยืนยันนำเข้า ${parsedRowsCache.length} รายการ?`,
      text: `ปลายทาง: ${CSV_TEMPLATES[selectEl.value].label}`,
      showCancelButton: true,
      confirmButtonText: 'นำเข้าเลย',
      confirmButtonColor: '#2dd4bf'
    });
    if (!confirm.isConfirmed) return;

    const progWrap = document.getElementById('csv-progress-bar-wrap');
    const progFill = document.getElementById('csv-progress-fill');
    const progText = document.getElementById('csv-progress-text');
    progWrap.style.display = 'block';

    const res = await importCsvRowsToSupabase(selectEl.value, parsedRowsCache, (done, total) => {
      const pct = Math.round((done / total) * 100);
      progFill.style.width = `${pct}%`;
      progText.innerText = `กำลังประมวลผล ${done} / ${total} (${pct}%)`;
    });

    await Swal.fire({
      icon: res.errors.length === 0 ? 'success' : 'warning',
      title: 'เสร็จสิ้นการนำเข้า CSV',
      html: `
        <div style="text-align:left; font-size:0.86rem;">
          <p style="color:#10b981;">นำเข้าสำเร็จ: <b>${res.successCount}</b> รายการ</p>
          ${res.errors.length > 0 ? `<p style="color:#ef4444; margin-top:8px;">พบข้อผิดพลาด (${res.errors.length}):</p><div style="max-height:140px; overflow:auto; font-size:0.75rem; background:#070a10; padding:8px; border-radius:8px;">${res.errors.join('<br>')}</div>` : ''}
        </div>
      `,
      customClass: { popup: 'swal-wide' }
    });
  };
}