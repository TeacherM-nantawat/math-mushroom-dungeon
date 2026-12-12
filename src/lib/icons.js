import { createIcons, icons } from 'lucide';

export function refreshIcons() {
  createIcons({ icons });
}

export function iconHtml(name, size = 16, extraClass = '') {
  return `<i data-lucide="${name}" style="width:${size}px;height:${size}px;display:inline-block;vertical-align:middle;" class="${extraClass}"></i>`;
}