import { iconHtml, refreshIcons } from './icons.js';

let globalListenersBound = false;
let selectObserver = null;

function closeAllCustomSelects(exceptWrap = null) {
  document.querySelectorAll('.custom-select-wrap.open').forEach((w) => {
    if (w !== exceptWrap) {
      w.classList.remove('open', 'open-up');
      w.querySelector('.custom-select-trigger')?.setAttribute('aria-expanded', 'false');
      w.closest('.dungeon-panel')?.classList.remove('has-open-select');
      w.closest('.swal2-html-container')?.classList.remove('has-open-select');
    }
  });
}

export function upgradeSelectElement(selectEl) {
  if (!selectEl || selectEl.tagName !== 'SELECT') return;
  if (selectEl.dataset.dungeonEnhanced === '1') return;
  selectEl.dataset.dungeonEnhanced = '1';

  const wrap = document.createElement('div');
  wrap.className = 'custom-select-wrap dungeon-auto-select-wrap';
  if (selectEl.classList.contains('font-num')) wrap.classList.add('font-num');

  // คงขนาดและระยะห่างตามสไตล์เดิมของ <select> นั้นๆ
  if (selectEl.style.width) wrap.style.width = selectEl.style.width;
  if (selectEl.style.width === 'auto') wrap.style.minWidth = '155px';
  if (selectEl.style.margin) wrap.style.margin = selectEl.style.margin;
  if (selectEl.style.marginBottom) wrap.style.marginBottom = selectEl.style.marginBottom;
  if (selectEl.style.marginTop) wrap.style.marginTop = selectEl.style.marginTop;
  if (selectEl.style.flex) wrap.style.flex = selectEl.style.flex;

  // ซ่อน <select> จริงไว้ด้านหลัง แต่เก็บ id, value และ event listeners เดิมไว้ทั้งหมด
  selectEl.style.display = 'none';
  selectEl.parentNode.insertBefore(wrap, selectEl.nextSibling);

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'dungeon-input custom-select-trigger dungeon-auto-trigger';
  if (selectEl.style.padding) trigger.style.padding = selectEl.style.padding;
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const labelSpan = document.createElement('span');
  labelSpan.className = 'custom-select-label-text';

  const arrowSpan = document.createElement('span');
  arrowSpan.className = 'custom-select-arrow';
  arrowSpan.innerHTML = iconHtml('chevron-down', 16);

  trigger.appendChild(labelSpan);
  trigger.appendChild(arrowSpan);

  const menu = document.createElement('div');
  menu.className = 'custom-select-menu dungeon-auto-menu';
  menu.setAttribute('role', 'listbox');

  wrap.appendChild(trigger);
  wrap.appendChild(menu);

  const syncFromSelect = () => {
    const opts = [...selectEl.options];
    const selectedOpt = opts.find((o) => o.value === selectEl.value) || opts[0];
    labelSpan.textContent = selectedOpt ? selectedOpt.textContent.trim() : '-- เลือก --';

    menu.innerHTML = '';
    opts.forEach((opt) => {
      const item = document.createElement('div');
      item.className = 'custom-select-option';
      if (opt.value === selectEl.value) item.classList.add('selected');
      if (opt.disabled) item.classList.add('disabled');
      item.dataset.value = opt.value;
      item.setAttribute('role', 'option');
      item.textContent = opt.textContent.trim();

      item.onclick = (e) => {
        e.stopPropagation();
        if (opt.disabled) return;
        selectEl.value = opt.value;
        syncFromSelect();
        closeAllCustomSelects();
        selectEl.dispatchEvent(new Event('input', { bubbles: true }));
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
      };
      menu.appendChild(item);
    });
  };

  syncFromSelect();
  refreshIcons();

  trigger.onclick = (e) => {
    e.stopPropagation();
    const willOpen = !wrap.classList.contains('open');
    closeAllCustomSelects(wrap);

    if (willOpen) {
      const rect = trigger.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow < 240 && rect.top > spaceBelow) {
        wrap.classList.add('open-up');
      } else {
        wrap.classList.remove('open-up');
      }

      if (rect.left > window.innerWidth * 0.55) {
        wrap.classList.add('align-right');
      } else {
        wrap.classList.remove('align-right');
      }

      wrap.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      wrap.closest('.dungeon-panel')?.classList.add('has-open-select');
      wrap.closest('.swal2-html-container')?.classList.add('has-open-select');
    } else {
      wrap.classList.remove('open', 'open-up');
      trigger.setAttribute('aria-expanded', 'false');
      wrap.closest('.dungeon-panel')?.classList.remove('has-open-select');
      wrap.closest('.swal2-html-container')?.classList.remove('has-open-select');
    }
  };

  const optObserver = new MutationObserver(() => syncFromSelect());
  optObserver.observe(selectEl, { childList: true, subtree: true, attributes: true });
}

export function enhanceAllSelectsIn(rootEl = document) {
  if (!rootEl || !rootEl.querySelectorAll) return;
  rootEl.querySelectorAll('select.dungeon-input').forEach((sel) => upgradeSelectElement(sel));
}

export function initGlobalCustomSelects() {
  enhanceAllSelectsIn(document);

  if (!globalListenersBound) {
    globalListenersBound = true;
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.custom-select-wrap')) {
        closeAllCustomSelects();
      }
    });
  }

  if (!selectObserver) {
    selectObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches && node.matches('select.dungeon-input')) {
            upgradeSelectElement(node);
          } else if (node.querySelectorAll) {
            enhanceAllSelectsIn(node);
          }
        }
      }
    });
    selectObserver.observe(document.body, { childList: true, subtree: true });
  }
}