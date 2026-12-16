import Swal from 'sweetalert2';

let loaderDepth = 0;

export function showLoader() {
  loaderDepth++;
  const el = document.getElementById('global-loader');
  if (el) el.style.display = 'flex';
}

export function hideLoader() {
  loaderDepth = Math.max(0, loaderDepth - 1);
  if (loaderDepth === 0) {
    const el = document.getElementById('global-loader');
    if (el) el.style.display = 'none';
  }
}

export async function withLoader(fn) {
  showLoader();
  try {
    return await fn();
  } finally {
    hideLoader();
  }
}

export async function runActionWithFeedback(fn, onSuccess, { title = 'สำเร็จ', defaultMsg = 'ดำเนินการเรียบร้อย', errTitle = 'เกิดข้อผิดพลาด' } = {}) {
  try {
    const out = await withLoader(fn);
    await Swal.fire(title, out?.message || defaultMsg, 'success');
    if (typeof onSuccess === 'function') await onSuccess(out);
    return out;
  } catch (err) {
    Swal.fire(errTitle, err.message, 'error');
    return null;
  }
}