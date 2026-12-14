import Swal from 'sweetalert2';
import { showOsScreenNotification } from './pushNotifications.js';

const ArcaneToast = Swal.mixin({
  toast: true,
  position: 'top-end',
  showConfirmButton: false,
  timer: 4800,
  timerProgressBar: true,
  didOpen: (toast) => {
    toast.addEventListener('mouseenter', Swal.stopTimer);
    toast.addEventListener('mouseleave', Swal.resumeTimer);
  }
});

export function showArcaneToast({ title, text = '', icon = 'info' }) {
  // เด้งแถบแจ้งเตือนบนหน้าจอมือถือ/คอมพ์แบบ IG/FB ทันทีเมื่ออนุญาตสิทธิ์ไว้
  showOsScreenNotification({ title, body: text });

  // ป้องกันการไปปิด Modal หลักที่ผู้ใช้กำลังเปิดค้างไว้ (เช่น กำลังกรอกฟอร์ม หรือเปิดซองการ์ด)
  if (Swal.isVisible() && !Swal.getPopup()?.classList.contains('swal2-toast')) {
    return;
  }
  const safeIcon = ['success', 'error', 'warning', 'info', 'question'].includes(icon) ? icon : 'info';
  ArcaneToast.fire({
    icon: safeIcon,
    title,
    text
  });
}