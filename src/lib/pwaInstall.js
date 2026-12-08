import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from './icons.js';

let deferredInstallPrompt = null;

export function isAppInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

export function initPwaInstall() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });
}

export async function promptAddToHomeScreen() {
  if (isAppInstalled()) {
    return Swal.fire({
      icon: 'success',
      title: 'ติดตั้งบนหน้าจอแล้ว!',
      text: 'คุณกำลังเปิดใช้งานในโหมดแอปหน้าจอหลักอยู่แล้วครับ',
      confirmButtonColor: '#2dd4bf'
    });
  }

  // กรณี Android / PC (Chrome, Edge) ที่รองรับปุ่มติดตั้งอัตโนมัติในคลิกเดียว
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (choice.outcome === 'accepted') {
      return Swal.fire({
        icon: 'success',
        title: 'เพิ่มลงหน้าจอหลักสำเร็จ!',
        text: 'สามารถกดเปิดใช้งานจากไอคอนบนหน้าจอได้ทันทีครับ',
        confirmButtonColor: '#2dd4bf'
      });
    }
    return;
  }

  // กรณี iPhone / iPad (Safari) หรือเบราว์เซอร์ที่ต้องกดเพิ่มจากเมนูเอง
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  await Swal.fire({
    title: 'เพิ่มเว็บไว้บนหน้าจอหลัก',
    html: `
      <div style="text-align:center;">
        <img src="/logo.png" alt="Math Dungeon Logo"
             style="width:76px; height:76px; border-radius:18px; border:2px solid #f59e0b; box-shadow:0 8px 20px rgba(0,0,0,0.45); margin-bottom:10px;"
             onerror="this.style.display='none';" />
        <p style="font-size:0.84rem; color:#cbd5e1; margin-bottom:12px;">
          บันทึกลงหน้าจอเพื่อเข้าเรียนได้ทันทีด้วยไอคอน <b>Math Dungeon</b> โดยไม่ต้องจำลิงก์!
        </p>

        <div style="text-align:left; background:rgba(7,10,16,0.75); border:1px solid rgba(45,212,191,0.3); border-radius:14px; padding:12px 14px; font-size:0.82rem; line-height:1.7;">
          ${isIos ? `
            <div style="color:#fcd34d; font-weight:700; margin-bottom:6px;">สำหรับ iPhone / iPad (เปิดด้วย Safari):</div>
            <div>1. กดปุ่ม <b>แชร์ (Share)</b> ${iconHtml('share', 14)} ที่แถบด้านล่างหรือมุมขวาบน</div>
            <div>2. เลื่อนลงแล้วเลือก <b>"เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen)</b> ${iconHtml('plus-square', 14)}</div>
            <div>3. กดปุ่ม <b>เพิ่ม (Add)</b> มุมขวาบน เป็นอันเสร็จเรียบร้อย!</div>
          ` : `
            <div style="color:#2dd4bf; font-weight:700; margin-bottom:6px;">สำหรับ Android / คอมพิวเตอร์ (Chrome / Edge):</div>
            <div>1. กดปุ่มเมนู <b>จุดสามจุด</b> ${iconHtml('more-vertical', 14)} ที่มุมขวาบนของเบราว์เซอร์</div>
            <div>2. เลือก <b>"เพิ่มลงในหน้าจอหลัก" (Add to Home screen)</b> หรือ <b>"ติดตั้งแอป" (Install app)</b> ${iconHtml('smartphone', 14)}</div>
            <div>3. กด <b>ติดตั้ง / เพิ่ม</b> เพื่อสร้างไอคอนไว้บนหน้าจอทันที!</div>
          `}
        </div>
      </div>
    `,
    confirmButtonText: 'เข้าใจแล้ว!',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => refreshIcons()
  });
}