import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../lib/icons.js';
import { loginWithEmail, requestMembership, submitPinAction, submitPasswordResetRequest } from '../services/authService.js';
import { isAppInstalled, promptAddToHomeScreen } from '../lib/pwaInstall.js';
import {
  buildPinBoxesHtml,
  bindPinBoxEvents,
  readPinBoxesValue,
  isPinSessionTrusted,
  saveTrustedPinSession
} from '../lib/pinBoxUtils.js';

let loginDocClickHandler = null;

export function renderLoginView(rootEl, onAuthenticated) {
  rootEl.innerHTML = `
    <div class="portal-stage fade-in">
      <!-- เอฟเฟกต์แสงเวทมนตร์และบรรยากาศแฟนตาซีพื้นหลัง -->
      <div class="portal-ambient-glow" aria-hidden="true"></div>

      <!-- กรอบซีนซุ้มประตูเห็ดแบบเต็มภาพ (ใช้ภาพต้นฉบับจริง 100%) -->
      <div class="mushroom-scene-frame">
        <div class="mushroom-scene-aura" aria-hidden="true"></div>

        <!-- กล่องฟอร์มที่วางซ้อนพอดีเป๊ะในช่องโถงประตู -->
        <div class="portal-doorway-box">
          <div class="portal-tabs">
            <button class="portal-tab active" id="tab-portal-login">
              ${iconHtml('key-round', 15)} เข้าสู่ระบบ
            </button>
            <button class="portal-tab" id="tab-portal-register">
              ${iconHtml('mail-plus', 15)} ขอสมัครสมาชิก
            </button>
          </div>

          <!-- Form 1: Login ด้วย Email & Password -->
          <form id="form-dungeon-login">
            <div class="input-icon-wrap">
              <span class="input-icon-left">${iconHtml('mail', 16)}</span>
              <input type="email" id="login-email" class="dungeon-input portal-pill-input" placeholder="อีเมลที่ลงทะเบียนไว้กับครู" required autocomplete="email" />
            </div>

            <div class="input-icon-wrap">
              <span class="input-icon-left">${iconHtml('lock', 16)}</span>
              <input type="password" id="login-password" class="dungeon-input portal-pill-input" style="padding-right:42px;" placeholder="รหัสผ่านเข้าดันเจี้ยน" required />
              <span class="input-icon-right" id="toggle-login-pass">${iconHtml('eye', 16)}</span>
            </div>

            <button type="submit" class="btn-portal-gold" style="width:100%; margin-top:2px;">
              ${iconHtml('door-open', 18)} เปิดประตูซุ้มเห็ดเข้าสู่ระบบ
            </button>

            <div style="text-align:center; margin-top:8px;">
              <button type="button" id="btn-forgot-password" style="background:transparent; border:none; color:#9a3412; font-family:var(--font-th); font-size:0.78rem; font-weight:700; text-decoration:underline; cursor:pointer;">
                ลืมรหัสผ่าน? แจ้งขอรหัสใหม่กับแอดมิน
              </button>
            </div>

            <div class="portal-helper-text">
              ใช้ได้เฉพาะอีเมลที่ครูเอ็มลงทะเบียนไว้เท่านั้น หากยังไม่มีบัญชีให้กดแท็บ "ขอสมัครสมาชิก"
            </div>
          </form>

          <!-- Form 2: ขอสมัครสมาชิก -->
          <form id="form-dungeon-register" style="display:none;">
            <div class="input-icon-wrap">
              <span class="input-icon-left">${iconHtml('mail', 15)}</span>
              <input type="email" id="reg-email" class="dungeon-input portal-pill-input" placeholder="อีเมลของคุณ (สำหรับรับรหัสผ่าน)" required />
            </div>

            <div class="form-grid-2">
              <div class="input-icon-wrap">
                <span class="input-icon-left">${iconHtml('hash', 15)}</span>
                <input type="text" id="reg-sid" class="dungeon-input portal-pill-input" placeholder="เลขประจำตัว นร." required />
              </div>
              <div class="input-icon-wrap custom-select-wrap" id="reg-class-wrap">
                <span class="input-icon-left">${iconHtml('graduation-cap', 15)}</span>
                <input type="hidden" id="reg-class" value="ม.5" />
                <button type="button" class="dungeon-input portal-pill-input custom-select-trigger" id="reg-class-trigger" aria-haspopup="listbox" aria-expanded="false">
                  <span id="reg-class-label">ม.5</span>
                  <span class="custom-select-arrow">${iconHtml('chevron-down', 15)}</span>
                </button>
                <div class="custom-select-menu" id="reg-class-menu" role="listbox">
                  <div class="custom-select-option" data-value="ม.1">ม.1</div>
                  <div class="custom-select-option" data-value="ม.2">ม.2</div>
                  <div class="custom-select-option" data-value="ม.3">ม.3</div>
                  <div class="custom-select-option" data-value="ม.4">ม.4</div>
                  <div class="custom-select-option selected" data-value="ม.5">ม.5</div>
                  <div class="custom-select-option" data-value="ม.6">ม.6</div>
                  <div class="custom-select-option" data-value="อื่น ๆ">อื่น ๆ / บุคคลทั่วไป</div>
                </div>
              </div>
            </div>

            <div class="form-grid-name-room">
              <div class="input-icon-wrap">
                <span class="input-icon-left">${iconHtml('user', 15)}</span>
                <input type="text" id="reg-fullname" class="dungeon-input portal-pill-input" placeholder="ชื่อ - นามสกุล" required />
              </div>
              <div class="input-icon-wrap">
                <span class="input-icon-left">${iconHtml('door-closed', 15)}</span>
                <input type="text" id="reg-room" class="dungeon-input portal-pill-input" placeholder="ห้อง" />
              </div>
            </div>

            <div class="input-icon-wrap">
              <span class="input-icon-left">${iconHtml('message-square', 15)}</span>
              <input type="text" id="reg-note" class="dungeon-input portal-pill-input" value="ต้องการร่วมกิจกรรม" placeholder="ข้อความถึงครูเอ็ม" />
            </div>

            <button type="submit" class="btn-portal-gold" style="width:100%;">
              ${iconHtml('send', 16)} ส่งคำขอเข้าร่วมกิจกรรมทางเมล
            </button>
          </form>
        </div>
      </div>

      <footer class="portal-footer">
        ${!isAppInstalled() ? `
          <div style="margin-bottom:10px;">
            <button type="button" class="btn-ghost" id="btn-portal-install-pwa" style="padding:7px 15px; font-size:0.78rem; border-color:rgba(45,212,191,0.4); color:#2dd4bf; background:rgba(15,23,42,0.78);">
              ${iconHtml('smartphone', 15)} เพิ่มแอปลงหน้าจอหลัก (เข้าเรียนง่ายในคลิกเดียว)
            </button>
          </div>
        ` : ''}
        พัฒนาโดย <span class="portal-footer-author">นายนันทวัฒน์ ขันธวุธ (ครูเอ็ม)</span> | กลุ่มสาระการเรียนรู้คณิตศาสตร์<br>
        โรงเรียนวิทยาศาสตร์จุฬาภรณราชวิทยาลัย กาฬสินธุ์ &bull; Math Mushroom Dungeon v1.1.2
      </footer>
    </div>
  `;

  refreshIcons();

  const installBtn = document.getElementById('btn-portal-install-pwa');
  if (installBtn) {
    installBtn.onclick = () => promptAddToHomeScreen();
  }

  // ควบคุม Custom Dropdown เลือกระดับชั้นแบบโค้งมน
  const classWrap = document.getElementById('reg-class-wrap');
  const classTrigger = document.getElementById('reg-class-trigger');
  const classMenu = document.getElementById('reg-class-menu');
  const classInput = document.getElementById('reg-class');
  const classLabel = document.getElementById('reg-class-label');

  classTrigger.onclick = (e) => {
    e.stopPropagation();
    const isOpen = classWrap.classList.toggle('open');
    classTrigger.setAttribute('aria-expanded', isOpen);
  };

  classMenu.querySelectorAll('.custom-select-option').forEach((opt) => {
    opt.onclick = (e) => {
      e.stopPropagation();
      classInput.value = opt.dataset.value;
      classLabel.textContent = opt.textContent.trim();
      classMenu.querySelectorAll('.custom-select-option').forEach((o) => o.classList.remove('selected'));
      opt.classList.add('selected');
      classWrap.classList.remove('open');
      classTrigger.setAttribute('aria-expanded', 'false');
    };
  });

  if (loginDocClickHandler) document.removeEventListener('click', loginDocClickHandler);
  loginDocClickHandler = (e) => {
    if (!document.body.contains(classWrap)) {
      document.removeEventListener('click', loginDocClickHandler);
      return;
    }
    if (!classWrap.contains(e.target)) {
      classWrap.classList.remove('open');
      classTrigger.setAttribute('aria-expanded', 'false');
    }
  };
  document.addEventListener('click', loginDocClickHandler);

  const tabLogin = document.getElementById('tab-portal-login');
  const tabReg = document.getElementById('tab-portal-register');
  const formLogin = document.getElementById('form-dungeon-login');
  const formReg = document.getElementById('form-dungeon-register');

  tabLogin.onclick = () => {
    tabLogin.classList.add('active');
    tabReg.classList.remove('active');
    formLogin.style.display = 'block';
    formReg.style.display = 'none';
  };

  tabReg.onclick = () => {
    tabReg.classList.add('active');
    tabLogin.classList.remove('active');
    formReg.style.display = 'block';
    formLogin.style.display = 'none';
  };

  document.getElementById('toggle-login-pass').onclick = () => {
    const inp = document.getElementById('login-password');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  };

  document.getElementById('btn-forgot-password').onclick = async () => {
    const preEmail = document.getElementById('login-email').value.trim();
    const r = await Swal.fire({
      title: 'แจ้งลืมรหัสผ่านถึงแอดมิน',
      html: `
        <div style="text-align:left; font-size:0.82rem; display:grid; gap:9px;">
          <p style="color:var(--text-secondary);">กรอกข้อมูลเพื่อแจ้งให้คุณครูรีเซ็ตรหัสผ่านใหม่ให้ครับ (อย่างน้อย 1 ช่อง)</p>
          <div><label>อีเมลที่ใช้สมัคร</label><input type="email" id="fp-email" class="dungeon-input" value="${preEmail.replace(/"/g, '&quot;')}" placeholder="example@school.ac.th" /></div>
          <div><label>รหัสสมาชิก (ถ้าจำได้)</label><input type="text" id="fp-mid" class="dungeon-input font-num" placeholder="เช่น MSH-0001" /></div>
          <div><label>ชื่อ - นามสกุล / ชั้น</label><input type="text" id="fp-name" class="dungeon-input" placeholder="เช่น ด.ช.สมชาย ใจดี ม.5/1" /></div>
          <div><label>ข้อความเพิ่มเติมถึงครู</label><input type="text" id="fp-note" class="dungeon-input" placeholder="เช่น ลืมรหัสผ่าน ขอตั้งใหม่ครับ" /></div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'ส่งคำขอถึงแอดมิน',
      confirmButtonColor: '#f59e0b',
      preConfirm: () => {
        const email = document.getElementById('fp-email').value.trim();
        const memberId = document.getElementById('fp-mid').value.trim();
        const fullName = document.getElementById('fp-name').value.trim();
        const note = document.getElementById('fp-note').value.trim();
        if (!email && !memberId) {
          Swal.showValidationMessage('กรุณากรอกอีเมล หรือรหัสสมาชิกอย่างน้อย 1 อย่าง');
          return false;
        }
        return { email, memberId, fullName, note };
      }
    });
    if (!r.isConfirmed) return;
    const loader = document.getElementById('global-loader');
    loader.style.display = 'flex';
    try {
      const res = await submitPasswordResetRequest(r.value);
      loader.style.display = 'none';
      await Swal.fire('ส่งคำขอแล้ว!', res.message, 'success');
    } catch (err) {
      loader.style.display = 'none';
      Swal.fire('ไม่สามารถส่งคำขอได้', err.message, 'error');
    }
  };

  formLogin.onsubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const pass = document.getElementById('login-password').value;

    const loader = document.getElementById('global-loader');
    loader.style.display = 'flex';
    try {
      const user = await loginWithEmail(email, pass);
      loader.style.display = 'none';
      await onAuthenticated(user);
    } catch (err) {
      loader.style.display = 'none';
      Swal.fire({ icon: 'error', title: 'เข้าสู่ดันเจี้ยนไม่สำเร็จ', text: err.message, confirmButtonColor: '#ef4444' });
    }
  };

  formReg.onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      email: document.getElementById('reg-email').value,
      studentSid: document.getElementById('reg-sid').value,
      fullName: document.getElementById('reg-fullname').value,
      className: document.getElementById('reg-class').value,
      room: document.getElementById('reg-room').value,
      note: document.getElementById('reg-note').value
    };

    const loader = document.getElementById('global-loader');
    loader.style.display = 'flex';
    try {
      const res = await requestMembership(payload);
      loader.style.display = 'none';
      await Swal.fire({
        icon: 'success',
        title: 'ส่งคำขอเข้าร่วมสำเร็จ',
        html: `
          <div style="text-align:left; font-size:0.88rem; line-height:1.7;">
            รหัสสมาชิกของคุณที่ถูกสร้างรอไว้คือ:<br>
            <div style="text-align:center; margin:10px 0; padding:10px; background:rgba(45,212,191,0.12); border:1px dashed #2dd4bf; border-radius:10px;">
              <strong class="font-num" style="font-size:1.25rem; color:#2dd4bf;">${res.request.provisional_member_id}</strong>
            </div>
            ${res.mailMsg}<br>
            เมื่อคุณครูอนุมัติแล้ว จะส่งรหัสผ่านกลับไปที่อีเมล <b>${payload.email}</b> ครับ
          </div>
        `,
        confirmButtonColor: '#2dd4bf'
      });
      formReg.reset();
      classInput.value = 'ม.5';
      classLabel.textContent = 'ม.5';
      classMenu.querySelectorAll('.custom-select-option').forEach((o) => {
        o.classList.toggle('selected', o.dataset.value === 'ม.5');
      });
      tabLogin.click();
    } catch (err) {
      loader.style.display = 'none';
      Swal.fire({ icon: 'error', title: 'ส่งคำขอไม่สำเร็จ', text: err.message });
    }
  };
}

// ระบบบังคับตั้ง/ยืนยัน 2FA PIN 6 หลัก (กล่องสี่เหลี่ยม 6 ช่อง + ตัวเลือกจำเครื่องส่วนตัว 12 ชม.)
export async function promptTwoFactorPinModal(profile) {
  const isFirstTime = !profile.has_pin;
  if (!isFirstTime && isPinSessionTrusted(profile.id)) {
    return true;
  }

  let wantTrustDevice = false;

  const trustBoxHtml = `
    <label style="display:inline-flex; align-items:flex-start; gap:8px; text-align:left; font-size:0.76rem; color:#cbd5e1; cursor:pointer; margin:4px auto 2px; max-width:305px; line-height:1.45; background:rgba(7,10,16,0.48); padding:8px 11px; border-radius:11px; border:1px solid rgba(148,163,184,0.2);">
      <input type="checkbox" id="pin-trust-device" style="width:16px; height:16px; margin-top:2px; flex-shrink:0; accent-color:#2dd4bf;" />
      <span>
        <b style="color:#f1f5f9;">จำเครื่องส่วนตัวนี้ 12 ชม.</b><br>
        <span style="font-size:0.7rem; color:#94a3b8;">ไม่ต้องกรอกซ้ำเมื่อรีเฟรช <span style="color:#fca5a5;">(ห้ามติ๊กบนคอมพ์ห้องเรียน)</span></span>
      </span>
    </label>
  `;

  const result = await Swal.fire({
    title: isFirstTime ? 'ตั้งรหัสผ่านชั้นที่ 2 (2FA PIN)' : 'ยืนยันรหัสผ่านชั้นที่ 2',
    html: isFirstTime
      ? `
        <div style="font-size:0.84rem; line-height:1.55; margin-bottom:10px;">
          กรุณากำหนดรหัส <b>PIN 6 หลัก</b> ให้บัญชี<br>
          <span class="badge-arcane badge-cyan font-num" style="margin-top:4px; white-space:nowrap;">${profile.member_id}</span>
        </div>
        <div style="font-size:0.82rem; font-weight:600; color:#2dd4bf;">กำหนด PIN 6 หลัก</div>
        ${buildPinBoxesHtml('pin-set-1')}
        <div style="font-size:0.82rem; font-weight:600; color:#fcd34d;">ยืนยัน PIN 6 หลักอีกครั้ง</div>
        ${buildPinBoxesHtml('pin-set-2')}
        ${trustBoxHtml}
      `
      : `
        <div style="font-size:0.85rem; line-height:1.55; margin-bottom:8px;">
          กรุณากรอก <b>PIN 6 หลัก</b> ของสมาชิก<br>
          <span class="badge-arcane badge-cyan font-num" style="margin:5px 0 3px; font-size:0.82rem; white-space:nowrap;">${profile.member_id}</span><br>
          <span style="color:#e2e8f0; font-weight:600;">${profile.full_name}</span>
        </div>
        ${buildPinBoxesHtml('pin-verify-1')}
        ${trustBoxHtml}
      `,
    showCancelButton: true,
    confirmButtonText: isFirstTime ? 'บันทึกรหัส PIN' : 'ปลดล็อกประตูดันเจี้ยน',
    cancelButtonText: 'ออกจากระบบ',
    confirmButtonColor: '#2dd4bf',
    allowOutsideClick: false,
    allowEscapeKey: false,
    didOpen: () => {
      if (isFirstTime) {
        bindPinBoxEvents('pin-set-1', () => Swal.clickConfirm());
        bindPinBoxEvents('pin-set-2', () => Swal.clickConfirm());
        document.querySelector('#pin-set-1 .pin-digit-box')?.focus();
      } else {
        bindPinBoxEvents('pin-verify-1', () => Swal.clickConfirm());
        document.querySelector('#pin-verify-1 .pin-digit-box')?.focus();
      }
    },
    preConfirm: () => {
      wantTrustDevice = Boolean(document.getElementById('pin-trust-device')?.checked);
      if (isFirstTime) {
        const p1 = readPinBoxesValue('pin-set-1');
        const p2 = readPinBoxesValue('pin-set-2');
        if (p1.length !== 6 || p2.length !== 6) {
          Swal.showValidationMessage('กรุณากรอกตัวเลขให้ครบ 6 หลักทั้งสองแถว');
          return false;
        }
        if (p1 !== p2) {
          Swal.showValidationMessage('รหัส PIN ทั้ง 2 แถวไม่ตรงกัน');
          return false;
        }
        return p1;
      } else {
        const p = readPinBoxesValue('pin-verify-1');
        if (p.length !== 6) {
          Swal.showValidationMessage('กรุณากรอก PIN ให้ครบ 6 หลัก');
          return false;
        }
        return p;
      }
    }
  });

  if (!result.isConfirmed) return false;

  const loader = document.getElementById('global-loader');
  loader.style.display = 'flex';
  try {
    await submitPinAction(result.value, isFirstTime ? 'set' : 'verify');
    if (wantTrustDevice) saveTrustedPinSession(profile.id);
    loader.style.display = 'none';
    return true;
  } catch (err) {
    loader.style.display = 'none';
    await Swal.fire({ icon: 'error', title: 'PIN ไม่ถูกต้อง', text: err.message });
    return await promptTwoFactorPinModal(profile);
  }
}