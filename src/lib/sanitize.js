const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;'
};

export function escapeHtml(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[&<>"'`]/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

export function escapeAttr(val) {
  return escapeHtml(val);
}

export function safeHref(url) {
  if (!url) return '#';
  const clean = String(url).trim();
  if (/^https?:\/\//i.test(clean) || clean.startsWith('/')) {
    return escapeAttr(clean);
  }
  return '#';
}