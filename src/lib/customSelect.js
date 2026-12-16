const SVG_CHEVRON = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;"><path d="m6 9 6 6 6-6"/></svg>';
const SVG_MINUS = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;"><path d="M5 12h14"/></svg>';
const SVG_PLUS = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';

let globalListenersBound = false;
let selectObserver = null;
const activeElementObservers = new Set();

function cleanupDetachedObservers() {
  for (const entry of activeElementObservers) {
    if (!entry.el || !entry.el.isConnected) {
      try { entry.obs.disconnect(); } catch (e) {}
      activeElementObservers.delete(entry);
    }
  }
}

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
  arrowSpan.innerHTML = SVG_CHEVRON;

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
  optObserver.observe(selectEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected'] });
  activeElementObservers.add({ el: selectEl, obs: optObserver });
}

export function upgradeNumberElement(inputEl) {
  if (!inputEl || inputEl.tagName !== 'INPUT' || inputEl.type !== 'number') return;
  if (inputEl.dataset.numEnhanced === '1' || inputEl.classList.contains('no-stepper')) return;
  if (inputEl.classList.contains('swal2-input')) return;

  inputEl.dataset.numEnhanced = '1';

  const wrap = document.createElement('div');
  wrap.className = 'dungeon-num-wrap';

  if (inputEl.style.width) {
    const px = parseInt(inputEl.style.width, 10);
    if (inputEl.style.width.endsWith('px') && px < 130) {
      wrap.style.width = '136px';
    } else {
      wrap.style.width = inputEl.style.width;
    }
    inputEl.style.width = '';
  }
  ['margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'flex'].forEach((prop) => {
    if (inputEl.style[prop]) {
      wrap.style[prop] = inputEl.style[prop];
      inputEl.style[prop] = '';
    }
  });

  inputEl.classList.add('dungeon-num-input');
  inputEl.parentNode.insertBefore(wrap, inputEl);

  const minusBtn = document.createElement('button');
  minusBtn.type = 'button';
  minusBtn.className = 'dungeon-num-btn dungeon-num-btn-minus';
  minusBtn.tabIndex = -1;
  minusBtn.setAttribute('aria-label', 'ลดจำนวน');
  minusBtn.innerHTML = SVG_MINUS;

  const plusBtn = document.createElement('button');
  plusBtn.type = 'button';
  plusBtn.className = 'dungeon-num-btn dungeon-num-btn-plus';
  plusBtn.tabIndex = -1;
  plusBtn.setAttribute('aria-label', 'เพิ่มจำนวน');
  plusBtn.innerHTML = SVG_PLUS;

  wrap.appendChild(minusBtn);
  wrap.appendChild(inputEl);
  wrap.appendChild(plusBtn);

  const getStep = () => {
    const raw = inputEl.getAttribute('step');
    if (!raw || raw === 'any') return 1;
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  };

  const syncButtons = () => {
    const cur = parseFloat(inputEl.value);
    const hasMin = inputEl.min !== '';
    const hasMax = inputEl.max !== '';
    const minVal = hasMin ? parseFloat(inputEl.min) : -Infinity;
    const maxVal = hasMax ? parseFloat(inputEl.max) : Infinity;

    minusBtn.disabled = inputEl.disabled || inputEl.readOnly || (hasMin && Number.isFinite(cur) && cur <= minVal);
    plusBtn.disabled = inputEl.disabled || inputEl.readOnly || (hasMax && Number.isFinite(cur) && cur >= maxVal);
  };

  const applyDelta = (dir) => {
    if (inputEl.disabled || inputEl.readOnly) return;
    const step = getStep();
    const decimals = (String(step).split('.')[1] || '').length;
    const hasMin = inputEl.min !== '';
    const hasMax = inputEl.max !== '';
    const minVal = hasMin ? parseFloat(inputEl.min) : -Infinity;
    const maxVal = hasMax ? parseFloat(inputEl.max) : Infinity;
    const cur = parseFloat(inputEl.value);
    const base = Number.isFinite(cur) ? cur : (hasMin ? minVal : 0);

    let next = Number((base + dir * step).toFixed(decimals));
    if (hasMin && next < minVal) next = minVal;
    if (hasMax && next > maxVal) next = maxVal;

    inputEl.value = String(next);
    syncButtons();
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
  };

  minusBtn.onclick = (e) => { e.preventDefault(); applyDelta(-1); };
  plusBtn.onclick = (e) => { e.preventDefault(); applyDelta(1); };

  inputEl.addEventListener('input', syncButtons);
  inputEl.addEventListener('change', syncButtons);

  const attrObs = new MutationObserver(() => syncButtons());
  attrObs.observe(inputEl, { attributes: true, attributeFilter: ['min', 'max', 'disabled', 'readonly'] });
  activeElementObservers.add({ el: inputEl, obs: attrObs });
  syncButtons();
}

export function enhanceAllSelectsIn(rootEl = document) {
  if (!rootEl || !rootEl.querySelectorAll) return;
  rootEl.querySelectorAll('select.dungeon-input').forEach((sel) => upgradeSelectElement(sel));
  rootEl.querySelectorAll('input[type="number"].dungeon-input, input[type="number"].swal2-input').forEach((inp) => upgradeNumberElement(inp));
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
      let hasRemoved = false;
      for (const m of mutations) {
        if (m.removedNodes && m.removedNodes.length > 0) hasRemoved = true;
        if (m.type === 'attributes' && m.target && m.target.nodeType === 1) {
          if (m.target.matches('input[type="number"].dungeon-input, input[type="number"].swal2-input')) {
            upgradeNumberElement(m.target);
          }
          continue;
        }
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches && node.matches('select.dungeon-input')) {
            upgradeSelectElement(node);
          } else if (node.matches && node.matches('input[type="number"].dungeon-input, input[type="number"].swal2-input')) {
            upgradeNumberElement(node);
          } else if (node.querySelectorAll) {
            enhanceAllSelectsIn(node);
          }
        }
      }
      if (hasRemoved) cleanupDetachedObservers();
    });
    selectObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['type']
    });
  }
}