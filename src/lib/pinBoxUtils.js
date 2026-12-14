const TRUSTED_PIN_PREFIX = 'wcmath_pin_trust_';
const TRUST_TTL_MS = 12 * 60 * 60 * 1000; // 12 ชั่วโมง

export function isPinSessionTrusted(userId) {
  if (!userId) return false;
  try {
    const raw = localStorage.getItem(`${TRUSTED_PIN_PREFIX}${userId}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || Number(parsed.exp) < Date.now()) {
      localStorage.removeItem(`${TRUSTED_PIN_PREFIX}${userId}`);
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

export function saveTrustedPinSession(userId) {
  if (!userId) return;
  try {
    localStorage.setItem(
      `${TRUSTED_PIN_PREFIX}${userId}`,
      JSON.stringify({ exp: Date.now() + TRUST_TTL_MS })
    );
  } catch (e) {}
}

export function clearAllTrustedPinSessions() {
  try {
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith(TRUSTED_PIN_PREFIX)) localStorage.removeItem(k);
    });
  } catch (e) {}
}

export function buildPinBoxesHtml(id, compact = false) {
  const cls = compact ? 'pin-boxes-wrapper is-compact' : 'pin-boxes-wrapper';
  let html = `<div class="${cls}" id="${id}">`;
  for (let i = 0; i < 6; i++) {
    html += `<input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="1" class="pin-digit-box" data-idx="${i}" autocomplete="off" />`;
  }
  return html + `</div>`;
}

export function bindPinBoxEvents(wrapperId, onEnterConfirm = null) {
  const container = document.getElementById(wrapperId);
  if (!container) return;
  const inputs = container.querySelectorAll('.pin-digit-box');
  inputs.forEach((input, idx) => {
    input.addEventListener('input', (e) => {
      const val = e.target.value.replace(/[^0-9]/g, '');
      e.target.value = val ? val[val.length - 1] : '';
      if (val && idx < inputs.length - 1) inputs[idx + 1].focus();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !e.target.value && idx > 0) inputs[idx - 1].focus();
      if (e.key === 'Enter' && onEnterConfirm) onEnterConfirm();
    });
    input.addEventListener('paste', (e) => {
      e.preventDefault();
      const paste = (e.clipboardData || window.clipboardData).getData('text').replace(/[^0-9]/g, '');
      for (let i = 0; i < inputs.length; i++) inputs[i].value = paste[i] || '';
      inputs[Math.min(paste.length, inputs.length - 1)].focus();
    });
  });
}

export function readPinBoxesValue(wrapperId) {
  let str = '';
  document.querySelectorAll(`#${wrapperId} .pin-digit-box`).forEach((b) => {
    str += b.value.trim();
  });
  return str;
}