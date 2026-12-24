import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  adminGetV11Bundle,
  adminSetV11Mode,
  adminSaveCampaign,
  adminDeleteCampaign,
  adminGrantBackpackGift
} from '../../services/adminService.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { withLoader } from '../../lib/uiHelpers.js';
import { getMergedClasses } from './adminShared.js';

// ============================================================================
// 3 เทมเพลตแคมเปญเทศกาลพร้อมใช้ (แก้ไขตัวเลขได้ทุกช่องหลังโหลด)
// ============================================================================
export const CAMPAIGN_PRESETS = {
  launch: {
    key: 'launch',
    label: 'แบบที่ 1: เปิดโลก V1.1.0 / ปีใหม่',
    title: 'ฉลองเปิดโลก V 1.1.0 & ปีใหม่สุดพิเศษ',
    subtitle: 'ล็อกอินสะสมครบ 7 วันภายในระยะเวลาที่กำหนด รับทุนตั้งตัว + ซองการ์ดฟรี!',
    theme_key: 'launch',
    days: [
      { day_number: 1, reward_title: 'ทุนปฐมฤกษ์ปีใหม่', reward_mtb: 800, reward_mtc: 150, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      { day_number: 2, reward_title: 'ซองการ์ดเปิดประเดิม', reward_mtb: 500, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 1, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      { day_number: 3, reward_title: 'ปลุกพลังนักผจญภัย', reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 150, reward_stamina: 10, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      { day_number: 4, reward_title: 'ของดีจากโลกเวทมนตร์', reward_mtb: 0, reward_mtc: 250, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '__RANDOM__', reward_mw_item_qty: 1, reward_gift_box_json: null },
      { day_number: 5, reward_title: 'เปิดกรุซองการ์ดคู่', reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 2, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      { day_number: 6, reward_title: 'โบนัสพลังกาย & ทุนเสริม', reward_mtb: 1500, reward_mtc: 0, reward_points: 1, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      {
        day_number: 7,
        reward_title: 'กล่องของขวัญปฐมฤกษ์',
        reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0,
        reward_gift_box_json: {
          title: 'กล่องของขวัญปฐมฤกษ์ V 1.1.0',
          description: 'รางวัลใหญ่ครบ 7 วัน! เปิดรับซองการ์ด ×3 + 500 MTC + 1,000 MTB',
          mtb: 1000, mtc: 500, pack_qty: 3, points: 0, tcg_exp: 0, stamina: 0, mw_item_code: '', mw_item_qty: 0
        }
      }
    ]
  },
  childrensday: {
    key: 'childrensday',
    label: 'แบบที่ 2: วันเด็กหรรษา (เน้นซองการ์ด)',
    title: 'วันเด็กหรรษา ล่าขุมทรัพย์เห็ด',
    subtitle: 'แจกซองการ์ด Math TCG จัดเต็ม + พลัง Stamina ลุยดันเจี้ยน!',
    theme_key: 'childrensday',
    days: [
      { day_number: 1, reward_title: 'ซองการ์ดต้อนรับวันเด็ก', reward_mtb: 0, reward_mtc: 100, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 1, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      { day_number: 2, reward_title: 'เติมพลังลุยดันเจี้ยน', reward_mtb: 600, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 15, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      { day_number: 3, reward_title: 'ซองการ์ดวันเด็ก ×2', reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 2, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      { day_number: 4, reward_title: 'คลังไอเทม & EXP', reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 200, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '__RANDOM__', reward_mw_item_qty: 2, reward_gift_box_json: null },
      { day_number: 5, reward_title: 'ค่าขนมวันเด็ก', reward_mtb: 1000, reward_mtc: 300, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      { day_number: 6, reward_title: 'ซองการ์ดสะสม ×2', reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 2, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      {
        day_number: 7,
        reward_title: 'กล่องสมบัติวันเด็ก',
        reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0,
        reward_gift_box_json: {
          title: 'กล่องสมบัติวันเด็กหรรษา',
          description: 'รางวัลใหญ่ครบ 7 วัน! เปิดรับซองการ์ด ×4 + 500 MTC + สุ่มไอเทม MW ×1',
          mtb: 0, mtc: 500, pack_qty: 4, points: 0, tcg_exp: 0, stamina: 0, mw_item_code: '__RANDOM__', mw_item_qty: 1
        }
      }
    ]
  },
  christmas: {
    key: 'christmas',
    label: 'แบบที่ 3: คริสต์มาสเห็ดวิเศษ (เน้นกล่องสุ่ม)',
    title: 'คริสต์มาสเห็ดวิเศษ Merry Dungeon',
    subtitle: 'ลุ้นถุงของขวัญซานต้า + ทุนเศรษฐกิจโลกจริง + ซองการ์ด Math TCG!',
    theme_key: 'christmas',
    days: [
      { day_number: 1, reward_title: 'ของขวัญคืนคริสต์มาสอีฟ', reward_mtb: 1000, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 1, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      {
        day_number: 2,
        reward_title: 'ถุงของขวัญซานต้า',
        reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0,
        reward_gift_box_json: {
          title: 'ถุงของขวัญซานต้า',
          description: 'กดเปิดลุ้นรับ 150–400 MTC + โบนัส 500 MTB!',
          mtb: 500, mtc: 0, mtc_min: 150, mtc_max: 400, pack_qty: 0, points: 0, tcg_exp: 0, stamina: 0, mw_item_code: '', mw_item_qty: 0
        }
      },
      { day_number: 3, reward_title: 'พรแห่งเกล็ดหิมะ', reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 150, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '__RANDOM__', reward_mw_item_qty: 1, reward_gift_box_json: null },
      { day_number: 4, reward_title: 'ซองการ์ดใต้ต้นคริสต์มาส', reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 2, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      { day_number: 5, reward_title: 'โบนัสลงทุนส่งท้ายปี', reward_mtb: 2000, reward_mtc: 200, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0, reward_gift_box_json: null },
      {
        day_number: 6,
        reward_title: 'ถุงของขวัญซานต้า (พิเศษ)',
        reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0,
        reward_gift_box_json: {
          title: 'ถุงของขวัญซานต้า (พิเศษ)',
          description: 'กดเปิดลุ้นรับ 250–600 MTC + 500 MTB + ซองการ์ด ×1!',
          mtb: 500, mtc: 0, mtc_min: 250, mtc_max: 600, pack_qty: 1, points: 0, tcg_exp: 0, stamina: 0, mw_item_code: '', mw_item_qty: 0
        }
      },
      {
        day_number: 7,
        reward_title: 'กล่องคริสต์มาส Grand Box',
        reward_mtb: 0, reward_mtc: 0, reward_points: 0, reward_tcg_exp: 0, reward_stamina: 0, reward_pack_qty: 0, reward_mw_item_code: '', reward_mw_item_qty: 0,
        reward_gift_box_json: {
          title: 'กล่องของขวัญคริสต์มาสใหญ่',
          description: 'เปิดรับซองการ์ด ×3 + 1,500 MTB + 400 MTC + สุ่มไอเทม MW ×1!',
          mtb: 1500, mtc: 400, pack_qty: 3, points: 0, tcg_exp: 0, stamina: 0, mw_item_code: '__RANDOM__', mw_item_qty: 1
        }
      }
    ]
  }
};

function toLocalInputStr(d) {
  const dt = d instanceof Date ? d : new Date(d);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function summarizeReward(rw) {
  const p = [];
  if (Number(rw.reward_mtb) > 0) p.push(`+${Number(rw.reward_mtb).toLocaleString()} MTB`);
  if (Number(rw.reward_mtc) > 0) p.push(`+${Number(rw.reward_mtc).toLocaleString()} MTC`);
  if (Number(rw.reward_pack_qty) > 0) p.push(`ซอง ×${rw.reward_pack_qty}`);
  if (Number(rw.reward_points) > 0) p.push(`+${rw.reward_points} พอยต์`);
  if (Number(rw.reward_tcg_exp) > 0) p.push(`+${rw.reward_tcg_exp} EXP`);
  if (Number(rw.reward_stamina) > 0) p.push(`+${rw.reward_stamina} Stamina`);
  if (rw.reward_mw_item_code && Number(rw.reward_mw_item_qty) > 0) p.push(`ไอเทม ×${rw.reward_mw_item_qty}`);
  if (rw.reward_gift_box_json?.title) p.push(`${rw.reward_gift_box_json.title}`);
  return p.join(' · ') || '-';
}

// ============================================================================
// MODAL เสกซองการ์ด / กล่องของขวัญเข้ากระเป๋านักเรียน (เรียกใช้ได้จากหลายหน้า)
// ============================================================================
export async function openGrantBackpackGiftModal({ students = [], preselectedIds = null, onDone = null } = {}) {
  const classes = getMergedClasses(students);
  const isPreselected = Array.isArray(preselectedIds) && preselectedIds.length > 0;
  const preselectedNames = isPreselected
    ? students.filter((s) => preselectedIds.includes(s.id)).map((s) => s.full_name)
    : [];

  const r = await Swal.fire({
    title: 'เสกซองการ์ด / ของขวัญเข้ากระเป๋านักเรียน',
    width: 'min(95vw, 600px)',
    html: `
      <div style="text-align:left; font-size:0.82rem; display:grid; gap:10px;">
        <div style="background:rgba(7,10,16,0.7); border:1px solid var(--border-subtle); border-radius:12px; padding:10px;">
          <label style="color:#fcd34d; font-weight:600;">1. กลุ่มผู้รับ:</label>
          ${isPreselected ? `
            <div style="margin-top:4px; color:#5eead4;">
              เลือกไว้ <b>${preselectedIds.length} คน</b>: ${escapeHtml(preselectedNames.slice(0, 4).join(', '))}${preselectedNames.length > 4 ? ` และอีก ${preselectedNames.length - 4} คน` : ''}
            </div>
          ` : `
            <div style="display:grid; grid-template-columns:1fr; gap:6px; margin-top:6px;">
              <select id="bg-scope" class="dungeon-input">
                <option value="all">นักเรียนทุกคน (${students.length} คน)</option>
                <option value="class">แยกระดับชั้นเรียน</option>
                <option value="single">เลือกนักเรียน 1 คน</option>
              </select>
              <select id="bg-class-pick" class="dungeon-input" style="display:none;">
                ${classes.map((c) => `<option value="${escapeAttr(c)}">${escapeHtml(c)} (${students.filter((s) => s.class_name === c).length} คน)</option>`).join('')}
              </select>
              <select id="bg-stu-pick" class="dungeon-input" style="display:none;">
                ${students.map((s) => `<option value="${escapeAttr(s.id)}">${escapeHtml(s.member_id)} - ${escapeHtml(s.full_name)} (${escapeHtml(s.class_name)})</option>`).join('')}
              </select>
            </div>
          `}
        </div>

        <div style="background:rgba(7,10,16,0.7); border:1px solid var(--border-subtle); border-radius:12px; padding:10px;">
          <label style="color:#2dd4bf; font-weight:600;">2. ประเภทของขวัญที่ส่งเข้ากระเป๋า:</label>
          <select id="bg-type" class="dungeon-input" style="margin-top:6px;">
            <option value="standard_pack">ซองการ์ดมาตรฐาน Math TCG (เก็บไว้เปิดในกระเป๋า)</option>
            <option value="gift_box">กล่องของขวัญจากครู (ใส่รางวัล + ข้อความได้)</option>
          </select>

          <div id="bg-pack-fields" style="margin-top:10px;">
            <label>จำนวนซองการ์ด (ซอง):</label>
            <input type="number" id="bg-pack-qty" class="dungeon-input font-num" value="1" min="1" max="50" />
          </div>

          <div id="bg-gift-fields" style="display:none; margin-top:10px; gap:8px;">
            <div>
              <label>ชื่อกล่องของขวัญ:</label>
              <input type="text" id="bg-gift-title" class="dungeon-input" value="กล่องของขวัญพิเศษจากคุณครู" />
            </div>
            <div class="tcg-modal-form-2col">
              <div><label>เงิน MTB ในกล่อง:</label><input type="number" id="bg-g-mtb" class="dungeon-input font-num" value="500" min="0" /></div>
              <div><label>เหรียญ MTC ในกล่อง:</label><input type="number" id="bg-g-mtc" class="dungeon-input font-num" value="200" min="0" /></div>
              <div><label>ซองการ์ดในกล่อง:</label><input type="number" id="bg-g-pack" class="dungeon-input font-num" value="1" min="0" /></div>
              <div><label>พอยต์โลกจริง:</label><input type="number" id="bg-g-pts" class="dungeon-input font-num" value="0" min="0" /></div>
              <div><label>TCG EXP:</label><input type="number" id="bg-g-exp" class="dungeon-input font-num" value="0" min="0" /></div>
              <div><label>Stamina:</label><input type="number" id="bg-g-stam" class="dungeon-input font-num" value="0" min="0" /></div>
            </div>
          </div>
        </div>

        <div>
          <label>3. ข้อความจากคุณครู (แสดงบนกระเป๋า & แจ้งเตือน):</label>
          <input type="text" id="bg-msg" class="dungeon-input" value="สุขสันต์วันพิเศษ! ตั้งใจเรียนและสนุกกับการเปิดการ์ดนะ" />
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'ส่งเข้ากระเป๋าเลย!',
    confirmButtonColor: '#8b5cf6',
    didOpen: () => {
      const scopeEl = document.getElementById('bg-scope');
      const clsEl = document.getElementById('bg-class-pick');
      const stuEl = document.getElementById('bg-stu-pick');
      if (scopeEl) {
        scopeEl.onchange = () => {
          clsEl.style.display = scopeEl.value === 'class' ? 'block' : 'none';
          stuEl.style.display = scopeEl.value === 'single' ? 'block' : 'none';
        };
      }
      const typeEl = document.getElementById('bg-type');
      const packBox = document.getElementById('bg-pack-fields');
      const giftBox = document.getElementById('bg-gift-fields');
      typeEl.onchange = () => {
        const isGift = typeEl.value === 'gift_box';
        packBox.style.display = isGift ? 'none' : 'block';
        giftBox.style.display = isGift ? 'grid' : 'none';
      };
    },
    preConfirm: () => {
      let targetIds = preselectedIds;
      if (!isPreselected) {
        const sc = document.getElementById('bg-scope').value;
        if (sc === 'all') targetIds = students.map((s) => s.id);
        else if (sc === 'class') {
          const cls = document.getElementById('bg-class-pick').value;
          targetIds = students.filter((s) => s.class_name === cls).map((s) => s.id);
        } else {
          targetIds = [document.getElementById('bg-stu-pick').value];
        }
      }
      if (!targetIds || targetIds.length === 0) {
        Swal.showValidationMessage('ไม่พบนักเรียนเป้าหมาย');
        return false;
      }

      const grantType = document.getElementById('bg-type').value;
      const msg = document.getElementById('bg-msg').value.trim();
      if (grantType === 'standard_pack') {
        const packQty = Math.max(1, Number(document.getElementById('bg-pack-qty').value) || 1);
        return { userIds: targetIds, grantType, packQty, giftTitle: '', giftMessage: msg, giftPayload: {} };
      }

      const giftTitle = document.getElementById('bg-gift-title').value.trim() || 'กล่องของขวัญจากคุณครู';
      const giftPayload = {
        mtb: Math.max(0, Number(document.getElementById('bg-g-mtb').value) || 0),
        mtc: Math.max(0, Number(document.getElementById('bg-g-mtc').value) || 0),
        pack_qty: Math.max(0, Number(document.getElementById('bg-g-pack').value) || 0),
        points: Math.max(0, Number(document.getElementById('bg-g-pts').value) || 0),
        tcg_exp: Math.max(0, Number(document.getElementById('bg-g-exp').value) || 0),
        stamina: Math.max(0, Number(document.getElementById('bg-g-stam').value) || 0)
      };
      return { userIds: targetIds, grantType, packQty: 1, giftTitle, giftMessage: msg, giftPayload };
    }
  });

  if (!r.isConfirmed) return;
  try {
    const out = await withLoader(() => adminGrantBackpackGift(r.value));
    await Swal.fire('ส่งเข้ากระเป๋าสำเร็จ!', out.message, 'success');
    if (onDone) onDone();
  } catch (err) {
    Swal.fire('ผิดพลาด', err.message, 'error');
  }
}

// ============================================================================
// TAB หลักฝั่งครู: จัดการ V1.1.0, แคมเปญเช็คอิน 7 วัน และเสกของเข้ากระเป๋า
// ============================================================================
export async function renderAdminCampaignsAndGiftTab(containerEl, bundle, reloadAdmin) {
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดศูนย์ควบคุมแคมเปญและกระเป๋าของขวัญ...</p></div>`;

  let v11;
  try {
    v11 = await adminGetV11Bundle();
  } catch (err) {
    containerEl.innerHTML = `
      <div class="dungeon-panel" style="border-color:rgba(239,68,68,0.45);">
        <h3 style="color:#fca5a5;">ยังไม่ได้ติดตั้งตารางระบบ V 1.1.0 บน Supabase</h3>
        <p style="font-size:0.84rem; color:var(--text-secondary); margin-top:6px;">
          กรุณานำไฟล์ <b>supabase/phase5_event_checkin_and_backpack.sql</b> ไปกด Run ใน Supabase SQL Editor ก่อนครับ (${escapeHtml(err.message)})
        </p>
      </div>
    `;
    return;
  }

  const mode = v11.v1_1_mode || 'off';
  const campaigns = v11.campaigns || [];
  const mwItems = v11.mw_items || [];
  const nowMs = Date.now();

  const openCampaignEditorModal = async (prefill = null, isClone = false) => {
    const basePreset = CAMPAIGN_PRESETS.launch;
    const initTitle = prefill ? (isClone ? `${prefill.title} (รอบใหม่)` : prefill.title) : basePreset.title;
    const initSub = prefill ? prefill.subtitle : basePreset.subtitle;
    const initTheme = prefill ? prefill.theme_key : basePreset.theme_key;
    const initActive = prefill ? (isClone ? true : Boolean(prefill.is_active)) : true;
    const now = new Date();
    const startDefault = prefill && !isClone ? new Date(prefill.start_at) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0);
    const endDefault = prefill && !isClone ? new Date(prefill.end_at) : new Date(startDefault.getTime() + 15 * 86400000 - 60000);

    let draftDays = Array.from({ length: 7 }, (_, i) => {
      const dNum = i + 1;
      const found = prefill?.rewards?.find((x) => Number(x.day_number) === dNum);
      return found ? JSON.parse(JSON.stringify(found)) : JSON.parse(JSON.stringify(basePreset.days[i]));
    });

    const mwOptsHtml = (selectedCode) => {
      const sel = String(selectedCode || '');
      return `
        <option value="">-- ไม่มี --</option>
        <option value="__RANDOM__" ${sel === '__RANDOM__' ? 'selected' : ''}>สุ่มไอเทม Math World 1 ชนิด</option>
        ${mwItems.map((m) => `<option value="${escapeAttr(m.code)}" ${sel === m.code ? 'selected' : ''}>${escapeHtml(m.name)}</option>`).join('')}
      `;
    };

    const renderDaysEditorHtml = () => draftDays.map((d, idx) => {
      const g = d.reward_gift_box_json || {};
      const hasGift = Boolean(g && g.title);
      return `
        <div class="adm-camp-day-box" data-day-idx="${idx}">
          <div class="adm-camp-day-head">
            <b class="font-num" style="color:#fcd34d;">วันที่ ${d.day_number}</b>
            <input type="text" class="dungeon-input cmp-d-title" data-idx="${idx}" value="${escapeAttr(d.reward_title || '')}" placeholder="ชื่อป้ายรางวัล" style="flex:1; padding:5px 9px; font-size:0.78rem;" />
          </div>
          <div class="adm-camp-day-grid font-num">
            <div><label>MTB</label><input type="number" class="dungeon-input cmp-d-mtb" value="${Number(d.reward_mtb || 0)}" min="0" /></div>
            <div><label>MTC</label><input type="number" class="dungeon-input cmp-d-mtc" value="${Number(d.reward_mtc || 0)}" min="0" /></div>
            <div><label>ซองการ์ด</label><input type="number" class="dungeon-input cmp-d-pack" value="${Number(d.reward_pack_qty || 0)}" min="0" /></div>
            <div><label>พอยต์</label><input type="number" class="dungeon-input cmp-d-pts" value="${Number(d.reward_points || 0)}" min="0" /></div>
            <div><label>TCG EXP</label><input type="number" class="dungeon-input cmp-d-exp" value="${Number(d.reward_tcg_exp || 0)}" min="0" /></div>
            <div><label>Stamina</label><input type="number" class="dungeon-input cmp-d-stam" value="${Number(d.reward_stamina || 0)}" min="0" /></div>
            <div style="grid-column:span 2;"><label>ไอเทม Math World</label><select class="dungeon-input cmp-d-mw">${mwOptsHtml(d.reward_mw_item_code)}</select></div>
            <div><label>จำนวน</label><input type="number" class="dungeon-input cmp-d-mwq" value="${Number(d.reward_mw_item_qty || 0)}" min="0" /></div>
          </div>
          <details class="adm-camp-gift-details" ${hasGift ? 'open' : ''}>
            <summary>${hasGift ? `กล่องของขวัญ: ${escapeHtml(g.title)}` : '+ แนบกล่องของขวัญพิเศษ (เข้ากระเป๋า)'}</summary>
            <div class="adm-camp-gift-inner font-num">
              <div style="grid-column:1/-1;"><label>ชื่อกล่อง (ว่าง = ไม่แนบกล่อง)</label><input type="text" class="dungeon-input cmp-g-title" value="${escapeAttr(g.title || '')}" placeholder="เช่น กล่องของขวัญวันเด็ก" /></div>
              <div style="grid-column:1/-1;"><label>คำอธิบายกล่อง</label><input type="text" class="dungeon-input cmp-g-desc" value="${escapeAttr(g.description || '')}" /></div>
              <div><label>MTB ในกล่อง</label><input type="number" class="dungeon-input cmp-g-mtb" value="${Number(g.mtb || 0)}" min="0" /></div>
              <div><label>MTC คงที่</label><input type="number" class="dungeon-input cmp-g-mtc" value="${Number(g.mtc || 0)}" min="0" /></div>
              <div><label>MTC สุ่มต่ำสุด</label><input type="number" class="dungeon-input cmp-g-mtcmin" value="${Number(g.mtc_min || 0)}" min="0" /></div>
              <div><label>MTC สุ่มสูงสุด</label><input type="number" class="dungeon-input cmp-g-mtcmax" value="${Number(g.mtc_max || 0)}" min="0" /></div>
              <div><label>ซองการ์ดในกล่อง</label><input type="number" class="dungeon-input cmp-g-pack" value="${Number(g.pack_qty || 0)}" min="0" /></div>
              <div><label>ไอเทม MW ในกล่อง</label><select class="dungeon-input cmp-g-mw">${mwOptsHtml(g.mw_item_code)}</select></div>
              <div><label>จำนวนไอเทม</label><input type="number" class="dungeon-input cmp-g-mwq" value="${Number(g.mw_item_qty || 0)}" min="0" /></div>
            </div>
          </details>
        </div>
      `;
    }).join('');

    const collectDraftDaysFromDom = () => {
      return [...document.querySelectorAll('.adm-camp-day-box')].map((box, idx) => {
        const gTitle = box.querySelector('.cmp-g-title')?.value.trim() || '';
        const giftObj = gTitle ? {
          title: gTitle,
          description: box.querySelector('.cmp-g-desc')?.value.trim() || 'กดเปิดเพื่อรับรางวัลพิเศษ!',
          mtb: Number(box.querySelector('.cmp-g-mtb')?.value) || 0,
          mtc: Number(box.querySelector('.cmp-g-mtc')?.value) || 0,
          mtc_min: Number(box.querySelector('.cmp-g-mtcmin')?.value) || 0,
          mtc_max: Number(box.querySelector('.cmp-g-mtcmax')?.value) || 0,
          pack_qty: Number(box.querySelector('.cmp-g-pack')?.value) || 0,
          mw_item_code: box.querySelector('.cmp-g-mw')?.value || '',
          mw_item_qty: Number(box.querySelector('.cmp-g-mwq')?.value) || 0
        } : null;

        return {
          day_number: idx + 1,
          reward_title: box.querySelector('.cmp-d-title')?.value.trim() || `รางวัลวันที่ ${idx + 1}`,
          reward_mtb: Number(box.querySelector('.cmp-d-mtb')?.value) || 0,
          reward_mtc: Number(box.querySelector('.cmp-d-mtc')?.value) || 0,
          reward_pack_qty: Number(box.querySelector('.cmp-d-pack')?.value) || 0,
          reward_points: Number(box.querySelector('.cmp-d-pts')?.value) || 0,
          reward_tcg_exp: Number(box.querySelector('.cmp-d-exp')?.value) || 0,
          reward_stamina: Number(box.querySelector('.cmp-d-stam')?.value) || 0,
          reward_mw_item_code: box.querySelector('.cmp-d-mw')?.value || '',
          reward_mw_item_qty: Number(box.querySelector('.cmp-d-mwq')?.value) || 0,
          reward_gift_box_json: giftObj
        };
      });
    };

    const res = await Swal.fire({
      title: prefill && !isClone ? `แก้ไขแคมเปญ: ${prefill.title}` : 'สร้างแคมเปญเช็คอิน 7 วัน',
      width: 'min(96vw, 760px)',
      html: `
        <div style="text-align:left; font-size:0.8rem; display:grid; gap:10px; max-height:68vh; overflow-y:auto; padding-right:4px;">
          <div style="background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.35); border-radius:12px; padding:10px;">
            <b style="color:#fcd34d; display:block; margin-bottom:6px;">โหลดเทมเพลตของรางวัลสำเร็จรูป (3 แบบแนะนำ):</b>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${Object.values(CAMPAIGN_PRESETS).map((pr) =>
                `<button type="button" class="btn-ghost" style="padding:5px 10px; font-size:0.74rem;" data-load-preset="${pr.key}">${escapeHtml(pr.label)}</button>`
              ).join('')}
            </div>
          </div>

          <div class="tcg-modal-form-2col">
            <div style="grid-column:1/-1;"><label>ชื่อกิจกรรม / แคมเปญ</label><input type="text" id="cmp-title" class="dungeon-input" value="${escapeAttr(initTitle)}" /></div>
            <div style="grid-column:1/-1;"><label>คำอธิบายสั้น</label><input type="text" id="cmp-sub" class="dungeon-input" value="${escapeAttr(initSub)}" /></div>
            <div>
              <label>ธีมตกแต่งป้าย</label>
              <select id="cmp-theme" class="dungeon-input">
                <option value="launch" ${initTheme === 'launch' ? 'selected' : ''}>ฉลองเปิดโลก V1.1.0</option>
                <option value="newyear" ${initTheme === 'newyear' ? 'selected' : ''}>เทศกาลปีใหม่</option>
                <option value="childrensday" ${initTheme === 'childrensday' ? 'selected' : ''}>วันเด็กหรรษา</option>
                <option value="christmas" ${initTheme === 'christmas' ? 'selected' : ''}>คริสต์มาสเห็ดวิเศษ</option>
                <option value="custom" ${initTheme === 'custom' ? 'selected' : ''}>กิจกรรมพิเศษทั่วไป</option>
              </select>
            </div>
            <div style="display:flex; align-items:flex-end;">
              <label style="display:flex; align-items:center; gap:8px; cursor:pointer; background:rgba(7,10,16,0.7); padding:9px 12px; border-radius:10px; border:1px solid var(--border-subtle); width:100%;">
                <input type="checkbox" id="cmp-active" ${initActive ? 'checked' : ''} style="width:17px; height:17px; accent-color:#2dd4bf;" />
                <span>เปิดใช้งานตามช่วงวันที่กำหนด</span>
              </label>
            </div>
            <div>
              <label>วัน-เวลา เริ่มต้นให้กดรับ</label>
              <input type="datetime-local" id="cmp-start" class="dungeon-input font-num" value="${toLocalInputStr(startDefault)}" />
            </div>
            <div>
              <label>วัน-เวลา สิ้นสุด (หมดเขตแล้วซ่อนอัตโนมัติ)</label>
              <input type="datetime-local" id="cmp-end" class="dungeon-input font-num" value="${toLocalInputStr(endDefault)}" />
            </div>
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <span style="font-size:0.74rem; color:var(--text-secondary);">ตั้งวันหมดเขตด่วนจากวันเริ่ม:</span>
            <button type="button" class="btn-ghost" style="padding:4px 9px; font-size:0.72rem;" data-dur-days="7">+7 วัน</button>
            <button type="button" class="btn-ghost" style="padding:4px 9px; font-size:0.72rem;" data-dur-days="10">+10 วัน</button>
            <button type="button" class="btn-arcane" style="padding:4px 9px; font-size:0.72rem;" data-dur-days="15">+15 วัน (แนะนำ)</button>
            <button type="button" class="btn-ghost" style="padding:4px 9px; font-size:0.72rem;" data-dur-days="30">+30 วัน</button>
          </div>

          <div style="border-top:1px solid var(--border-subtle); padding-top:8px;">
            <b style="color:#5eead4; display:block; margin-bottom:8px;">กำหนดรางวัลทั้ง 7 วัน:</b>
            <div id="cmp-days-editor" style="display:grid; gap:8px;">${renderDaysEditorHtml()}</div>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'บันทึกแคมเปญ',
      confirmButtonColor: '#2dd4bf',
      didOpen: () => {
        document.querySelectorAll('[data-load-preset]').forEach((b) => {
          b.onclick = () => {
            const p = CAMPAIGN_PRESETS[b.dataset.loadPreset];
            if (!p) return;
            document.getElementById('cmp-title').value = p.title;
            document.getElementById('cmp-sub').value = p.subtitle;
            document.getElementById('cmp-theme').value = p.theme_key;
            draftDays = JSON.parse(JSON.stringify(p.days));
            document.getElementById('cmp-days-editor').innerHTML = renderDaysEditorHtml();
          };
        });
        document.querySelectorAll('[data-dur-days]').forEach((b) => {
          b.onclick = () => {
            const sVal = document.getElementById('cmp-start').value;
            const sDate = sVal ? new Date(sVal) : new Date();
            const eDate = new Date(sDate.getTime() + Number(b.dataset.durDays) * 86400000 - 60000);
            document.getElementById('cmp-end').value = toLocalInputStr(eDate);
          };
        });
      },
      preConfirm: () => {
        const title = document.getElementById('cmp-title').value.trim();
        const startVal = document.getElementById('cmp-start').value;
        const endVal = document.getElementById('cmp-end').value;
        if (!title || !startVal || !endVal) {
          Swal.showValidationMessage('กรุณากรอกชื่อกิจกรรมและวัน-เวลาเริ่ม-สิ้นสุดให้ครบ');
          return false;
        }
        if (new Date(endVal) <= new Date(startVal)) {
          Swal.showValidationMessage('วัน-เวลาสิ้นสุดต้องมากกว่าวันเริ่มต้น');
          return false;
        }
        return {
          id: prefill && !isClone ? prefill.id : null,
          title,
          subtitle: document.getElementById('cmp-sub').value.trim(),
          theme_key: document.getElementById('cmp-theme').value,
          start_at: startVal,
          end_at: endVal,
          is_active: document.getElementById('cmp-active').checked,
          rewards: collectDraftDaysFromDom()
        };
      }
    });

    if (!res.isConfirmed) return;
    try {
      const out = await withLoader(() => adminSaveCampaign(res.value));
      await Swal.fire('สำเร็จ', out.message, 'success');
      renderAdminCampaignsAndGiftTab(containerEl, bundle, reloadAdmin);
    } catch (err) {
      Swal.fire('บันทึกไม่สำเร็จ', err.message, 'error');
    }
  };

  containerEl.innerHTML = `
    <div class="fade-in" style="display:grid; gap:16px;">
      <!-- 1. แผงควบคุมสวิตช์เปิด-ปิด V 1.1.0 -->
      <div class="dungeon-panel dungeon-panel-gold tavern-ornate">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <h3 style="color:#fef9c3; display:flex; align-items:center; gap:8px;">
              ${iconHtml('sparkles', 20)} สวิตช์ควบคุมระบบ V 1.1.0 (ปุ่มดาว: เช็คอินกิจกรรม + กระเป๋าเก็บของ)
            </h3>
            <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:3px;">
              สามารถอัปเดตโค้ดและตั้งค่าแคมเปญล่วงหน้าไว้ได้ แล้วค่อยกดสลับเป็น <b>"เปิดใช้งานจริง"</b> เมื่อพร้อม!
            </p>
          </div>
          <div class="adm-v11-mode-bar">
            <button type="button" class="btn-ghost ${mode === 'off' ? 'is-mode-active-off' : ''}" data-v11-mode="off">
              ปิด (คงหน้า V1.0.0)
            </button>
            <button type="button" class="btn-violet ${mode === 'test' ? 'is-mode-active' : ''}" data-v11-mode="test">
              โหมดทดลอง (ครู+บัญชีทดลอง)
            </button>
            <button type="button" class="btn-arcane ${mode === 'live' ? 'is-mode-active' : ''}" data-v11-mode="live">
              เปิดใช้งานจริงทุกคน (V1.1.0)
            </button>
          </div>
        </div>
      </div>

      <!-- 2. ศูนย์เสกซองการ์ด & กล่องของขวัญเข้ากระเป๋า -->
      <div class="dungeon-panel tavern-ornate" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <h3 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
            ${iconHtml('gift', 19)} เสกซองการ์ด / กล่องของขวัญเข้ากระเป๋านักเรียน
          </h3>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:3px;">
            ส่งซองการ์ดมาตรฐานหรือกล่องของขวัญพร้อมข้อความเข้ากระเป๋า (รายคน / ทั้งระดับชั้น / ทั้งโรงเรียน)
          </p>
        </div>
        <button type="button" class="btn-tavern-gold" id="btn-adm-open-grant-bp">
          ${iconHtml('send', 16)} เสกของเข้ากระเป๋านักเรียน
        </button>
      </div>

      <!-- 3. คลังแคมเปญเช็คอิน 7 วันตามช่วงเวลา -->
      <div class="dungeon-panel tavern-ornate">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <div>
            <h3 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:8px;">
              ${iconHtml('calendar-clock', 19)} แคมเปญเช็คอิน 7 วันตามช่วงเทศกาล (${campaigns.length})
            </h3>
            <p style="font-size:0.76rem; color:var(--text-secondary);">
              เมื่อพ้นวัน-เวลาสิ้นสุด ปุ่มเช็คอินจะหายจากปุ่มรูปดาวอัตโนมัติ และสามารถกด <b>"ใช้ซ้ำรอบใหม่"</b> ในเทศกาลถัดไปได้เสมอ
            </p>
          </div>
          <button type="button" class="btn-arcane" id="btn-adm-new-camp">
            ${iconHtml('plus', 16)} สร้างแคมเปญใหม่ (มี 3 เทมเพลต)
          </button>
        </div>

        <div style="display:grid; gap:12px;">
          ${campaigns.length === 0 ? `
            <div style="text-align:center; padding:26px; border:1.5px dashed var(--border-subtle); border-radius:14px; color:var(--text-muted);">
              ยังไม่มีแคมเปญเช็คอิน 7 วัน กดปุ่ม <b>"สร้างแคมเปญใหม่"</b> ด้านบนเพื่อเริ่มสร้างจากเทมเพลตได้เลยครับ
            </div>
          ` : campaigns.map((c) => {
            const sMs = new Date(c.start_at).getTime();
            const eMs = new Date(c.end_at).getTime();
            const isLiveNow = c.is_active && nowMs >= sMs && nowMs <= eMs;
            const isUpcoming = c.is_active && nowMs < sMs;
            const isExpired = nowMs > eMs;
            const statusBadge = !c.is_active
              ? `<span class="badge-arcane badge-danger">ปิดชั่วคราว</span>`
              : (isLiveNow
                ? `<span class="badge-arcane badge-cyan">กำลังเปิดรับอยู่ตอนนี้</span>`
                : (isUpcoming
                  ? `<span class="badge-arcane badge-gold">รอถึงวันเปิด</span>`
                  : `<span class="badge-arcane badge-violet">หมดเขตแล้ว (ซ่อนจากปุ่มดาว)</span>`));

            return `
              <div class="adm-camp-card ${isLiveNow ? 'is-live' : ''}">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
                  <div>
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                      <b style="color:#fff; font-size:0.98rem;">${escapeHtml(c.title)}</b>
                      ${statusBadge}
                      <span class="badge-arcane badge-gold font-num">รับแล้ว ${Number(c.claim_users || 0)} คน</span>
                    </div>
                    ${c.subtitle ? `<div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">${escapeHtml(c.subtitle)}</div>` : ''}
                    <div class="font-num" style="font-size:0.73rem; color:#fcd34d; margin-top:4px;">
                      ช่วงเวลา: ${new Date(c.start_at).toLocaleString('th-TH')} &rarr; ${new Date(c.end_at).toLocaleString('th-TH')}
                      ${isExpired ? ' (ครบกำหนดแล้ว)' : ''}
                    </div>
                  </div>
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="btn-ghost" style="padding:5px 10px; font-size:0.74rem;" data-camp-clone="${escapeAttr(c.id)}">${iconHtml('copy', 13)} ใช้ซ้ำรอบใหม่</button>
                    <button type="button" class="btn-arcane" style="padding:5px 10px; font-size:0.74rem;" data-camp-edit="${escapeAttr(c.id)}">แก้ไข</button>
                    <button type="button" class="btn-danger-outline" style="padding:5px 10px; font-size:0.74rem;" data-camp-del="${escapeAttr(c.id)}" data-title="${escapeAttr(c.title)}">ลบ</button>
                  </div>
                </div>
                <div class="adm-camp-days-preview">
                  ${(c.rewards || []).map((rw) => `
                    <div class="adm-camp-day-mini">
                      <span class="font-num" style="color:#fcd34d; font-weight:700;">D${rw.day_number}</span>
                      <div style="font-size:0.7rem; color:#e2e8f0; line-height:1.25;">${escapeHtml(summarizeReward(rw))}</div>
                    </div>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
  refreshIcons();

  containerEl.querySelectorAll('[data-v11-mode]').forEach((b) => {
    b.onclick = async () => {
      const nextMode = b.dataset.v11Mode;
      const modeLabel = nextMode === 'live' ? 'เปิดใช้งานจริง V 1.1.0 สำหรับทุกคน' : (nextMode === 'test' ? 'โหมดทดลอง (เห็นเฉพาะครูและบัญชีทดลอง)' : 'ปิด V 1.1.0 (แสดงหน้า V 1.0.0 เดิม)');
      const conf = await Swal.fire({
        icon: 'question',
        title: `ยืนยันเปลี่ยนโหมดเป็น "${modeLabel}"?`,
        showCancelButton: true,
        confirmButtonText: 'ยืนยัน'
      });
      if (!conf.isConfirmed) return;
      try {
        const res = await withLoader(() => adminSetV11Mode(nextMode));
        await Swal.fire({ icon: 'success', title: res.message, timer: 1300, showConfirmButton: false });
        renderAdminCampaignsAndGiftTab(containerEl, bundle, reloadAdmin);
      } catch (err) {
        Swal.fire('ผิดพลาด', err.message, 'error');
      }
    };
  });

  document.getElementById('btn-adm-open-grant-bp').onclick = () => openGrantBackpackGiftModal({
    students: bundle.students || []
  });

  document.getElementById('btn-adm-new-camp').onclick = () => openCampaignEditorModal(null, false);

  containerEl.querySelectorAll('[data-camp-edit]').forEach((b) => {
    b.onclick = () => {
      const c = campaigns.find((x) => x.id === b.dataset.campEdit);
      if (c) openCampaignEditorModal(c, false);
    };
  });

  containerEl.querySelectorAll('[data-camp-clone]').forEach((b) => {
    b.onclick = () => {
      const c = campaigns.find((x) => x.id === b.dataset.campClone);
      if (c) openCampaignEditorModal(c, true);
    };
  });

  containerEl.querySelectorAll('[data-camp-del]').forEach((b) => {
    b.onclick = async () => {
      const conf = await Swal.fire({
        icon: 'warning',
        title: `ยืนยันลบแคมเปญ "${b.dataset.title}"?`,
        text: 'สถิติการรับของในแคมเปญนี้จะถูกลบออกด้วย',
        showCancelButton: true,
        confirmButtonText: 'ยืนยันลบ'
      });
      if (!conf.isConfirmed) return;
      try {
        await withLoader(() => adminDeleteCampaign(b.dataset.campDel, b.dataset.title));
        renderAdminCampaignsAndGiftTab(containerEl, bundle, reloadAdmin);
      } catch (err) {
        Swal.fire('ผิดพลาด', err.message, 'error');
      }
    };
  });
}