import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  normalizeDriveImageUrl as normalizeBizPicUrl,
  getDriveFallbackUrl as getBizFallbackUrl
} from '../../lib/driveUtils.js';
import { getInvestBundle, doTradeStock, doTradeBusiness } from '../../services/financeService.js';
import { onSessionReset } from '../../services/authService.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { runActionWithFeedback } from '../../lib/uiHelpers.js';

// หากครูวาดภาพแผนที่เมืองเอง สามารถนำลิงก์มาใส่ตรงนี้ได้ (รองรับ Google Drive; ถ้าปล่อยว่างจะแสดงแผนที่เมือง 4 โซนอัตโนมัติ)
export const TOWN_MAP_IMAGE_URL = '';

let stockChartInst = null;
let activeInvestSubTab = 'stock';
let bizViewMode = 'map'; // 'map' | 'list'
let mapZoom = 1;
let townAvatarPos = { x: 50, y: 50, flip: false };
let bizCart = [];
let townPanMoveHandler = null;
let townPanUpHandler = null;

onSessionReset(() => {
  activeInvestSubTab = 'stock';
  bizViewMode = 'map';
  mapZoom = 1;
  townAvatarPos = { x: 50, y: 50, flip: false };
  bizCart = [];
});

function formatShortBaht(n) {
  const v = Number(n || 0);
  if (v >= 1000000) return (v / 1000000).toFixed(v % 1000000 === 0 ? 0 : 1) + 'M MTB';
  if (v >= 1000) return (v / 1000).toFixed(v % 1000 === 0 ? 0 : 1) + 'K MTB';
  return v.toLocaleString('en-US') + ' MTB';
}

export async function renderStudentInvestTab(containerEl, { profile, rpg, onReload }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const fmtDec = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดตลาดหลักทรัพย์ 8 สินทรัพย์...</p></div>`;

  try {
    const d = await getInvestBundle(profile.id);
    const totalPassive = d.businesses.reduce((sum, b) => sum + ((d.myBusinesses[b.code] || 0) * Number(b.weekly_income)), 0);

    const marketBadge = (type) => {
      if (type === 'TH') return '<span class="badge-arcane badge-cyan">ตลาดไทย</span>';
      if (type === 'GLOBAL') return '<span class="badge-arcane badge-violet">ต่างประเทศ</span>';
      if (type === 'CRYPTO') return '<span class="badge-arcane badge-danger">คริปโต</span>';
      return '<span class="badge-arcane badge-gold">กองทุน</span>';
    };

    let portTotalVal = 0;
    let portTotalCost = 0;
    d.stocks.forEach((s) => {
      const h = d.holdings[s.symbol];
      if (h && Number(h.shares) > 0.0001) {
        portTotalVal += Number(h.shares) * Number(s.current_price);
        portTotalCost += Number(h.principal || 0);
      }
    });
    const portTotalPl = portTotalVal - portTotalCost;
    const portTotalPlPct = portTotalCost > 0 ? (portTotalPl / portTotalCost) * 100 : 0;

    const stockCardsHtml = d.stocks.map((s) => {
      const ch = Number(s.change_pct || 0);
      const up = ch >= 0;
      const ownedShares = Number(d.holdings[s.symbol]?.shares || 0);
      return `
        <div class="inv-stock-card ${up ? 'is-up' : 'is-down'}" data-focus-sym="${escapeAttr(s.symbol)}" title="แตะเพื่อดูกราฟ ${escapeAttr(s.symbol)}">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <b style="color:#fef9c3; font-size:0.92rem;">${escapeHtml(s.name)}</b>
                ${marketBadge(s.market_type)}
              </div>
              <div class="font-num" style="font-size:0.71rem; color:var(--text-secondary); margin-top:3px;">
                <b style="color:#7dd3fc;">${escapeHtml(s.symbol)}</b> &bull; ${escapeHtml(s.sector)} &bull; เสี่ยง: ${escapeHtml(s.risk_level)}
              </div>
            </div>
            <span class="badge-arcane ${up ? 'badge-cyan' : 'badge-danger'} font-num" style="flex-shrink:0; font-size:0.74rem;">
              ${iconHtml(up ? 'trending-up' : 'trending-down', 12)} ${up ? '+' : ''}${ch}%
            </span>
          </div>

          <div class="inv-stock-card-foot">
            <div class="font-num">
              <div style="font-size:1.12rem; font-weight:800; color:#fff;">${fmtDec(s.current_price)} <span style="font-size:0.74rem; color:#fcd34d;">MTB</span></div>
              ${ownedShares > 0.0001
                ? `<div style="font-size:0.68rem; color:#5eead4;">ถืออยู่ <b>${fmtDec(ownedShares)}</b> หน่วย</div>`
                : `<div style="font-size:0.68rem; color:var(--text-muted);">แตะการ์ดเพื่อดูกราฟ</div>`}
            </div>
            <button type="button" class="btn-arcane" style="padding:7px 14px; font-size:0.78rem;" data-trade-sym="${escapeAttr(s.symbol)}">
              ${iconHtml('arrow-left-right', 13)} TRADE
            </button>
          </div>
        </div>
      `;
    }).join('');

    const holdingsHtml = d.stocks
      .filter((s) => d.holdings[s.symbol] && Number(d.holdings[s.symbol].shares) > 0.0001)
      .map((s) => {
        const h = d.holdings[s.symbol];
        const shares = Number(h.shares);
        const val = shares * Number(s.current_price);
        const cost = Number(h.principal);
        const avgPrice = shares > 0 ? cost / shares : 0;
        const pl = val - cost;
        const plPct = cost > 0 ? ((pl / cost) * 100) : 0;
        const isProfit = pl >= 0;
        return `
          <div class="inv-holding-card ${isProfit ? 'is-profit' : 'is-loss'}">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
              <div style="min-width:0; flex:1;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <b style="color:#fff; font-size:0.94rem;">${escapeHtml(s.name)}</b>
                  <span class="badge-arcane badge-cyan font-num" style="font-size:0.66rem;">${escapeHtml(s.symbol)}</span>
                </div>
                <div class="font-num" style="font-size:0.73rem; color:var(--text-secondary); margin-top:3px;">
                  ถือ <b style="color:#fff;">${fmtDec(shares)}</b> หน่วย &bull; ทุนเฉลี่ย <b>${fmtDec(avgPrice)}</b> &bull; ตลาด <b>${fmtDec(s.current_price)}</b>
                </div>
              </div>
              <div class="font-num" style="text-align:right;">
                <div style="font-weight:800; font-size:1.02rem; color:var(--arcane-gold-light);">${fmtDec(val)} MTB</div>
                <div style="font-size:0.76rem; font-weight:700; color:${isProfit ? '#34d399' : '#fca5a5'};">
                  ${isProfit ? '+' : ''}${fmtDec(pl)} MTB (${isProfit ? '+' : ''}${plPct.toFixed(1)}%)
                </div>
              </div>
            </div>
            <div class="inv-holding-actions">
              <button type="button" class="btn-arcane" style="padding:6px 12px; font-size:0.76rem; flex:1;" data-port-buy="${escapeAttr(s.symbol)}">+ ซื้อเพิ่ม</button>
              <button type="button" class="btn-danger-outline" style="padding:6px 12px; font-size:0.76rem; flex:1;" data-port-sell="${escapeAttr(s.symbol)}">ขายทำกำไร</button>
            </div>
          </div>
        `;
      }).join('');

    const bizMap = {};
    d.businesses.forEach((b) => { bizMap[b.code] = b; });

    // ซิงก์ตะกร้าลงทุนให้ไม่เกินจำนวนสาขาที่ซื้อได้จริง
    bizCart = bizCart
      .map((item) => {
        const b = bizMap[item.code];
        if (!b) return null;
        const rem = Math.max(0, Number(b.max_branches) - (d.myBusinesses[b.code] || 0));
        if (rem <= 0) return null;
        return { code: item.code, qty: Math.min(item.qty, rem) };
      })
      .filter(Boolean);

    // คำนวณโซนและจัดตารางพิกัดอัตโนมัติบนแผนที่ 4 โซน (ไม่ทับซ้อนกัน)
    const ZONES_CFG = [
      {
        key: 0, label: 'ตลาดเริ่มต้น', color: '#2dd4bf',
        boxStyle: 'left:2%;top:3%;width:45%;height:44%;background:rgba(45,212,191,0.04);border-color:rgba(45,212,191,0.3);',
        cols3: [9.5, 24.5, 39.5], cols4: [7.5, 19, 30.5, 42], rows: [19.5, 36.5]
      },
      {
        key: 1, label: 'ย่านการค้ากลางเมือง', color: '#38bdf8',
        boxStyle: 'left:53%;top:3%;width:45%;height:44%;background:rgba(56,189,248,0.04);border-color:rgba(56,189,248,0.3);',
        cols3: [60.5, 75.5, 90.5], cols4: [58, 69.5, 81, 92.5], rows: [19.5, 36.5]
      },
      {
        key: 2, label: 'ย่านนวัตกรรม', color: '#a78bfa',
        boxStyle: 'left:2%;top:53%;width:45%;height:44%;background:rgba(139,92,246,0.05);border-color:rgba(139,92,246,0.32);',
        cols3: [9.5, 24.5, 39.5], cols4: [7.5, 19, 30.5, 42], rows: [69.5, 86.5]
      },
      {
        key: 3, label: 'ย่านอสังหาฯ ทองคำ', color: '#fcd34d',
        boxStyle: 'left:53%;top:53%;width:45%;height:44%;background:rgba(245,158,11,0.05);border-color:rgba(245,158,11,0.35);',
        cols3: [60.5, 75.5, 90.5], cols4: [58, 69.5, 81, 92.5], rows: [69.5, 86.5]
      }
    ];

    const totalBizLen = Math.max(1, d.businesses.length);
    const bizZoneList = d.businesses.map((b, idx) => {
      const zTxt = String(b.map_zone || '').trim();
      let zIdx = Math.min(3, Math.floor((idx * 4) / totalBizLen));
      if (zTxt) {
        if (zTxt.includes('ตลาด')) zIdx = 0;
        else if (zTxt.includes('การค้า') || zTxt.includes('กลางเมือง')) zIdx = 1;
        else if (zTxt.includes('นวัตกรรม') || zTxt.includes('เทคโนโลยี')) zIdx = 2;
        else if (zTxt.includes('อสังหา') || zTxt.includes('ทองคำ')) zIdx = 3;
      }
      return zIdx;
    });

    const zoneTotals = [0, 0, 0, 0];
    bizZoneList.forEach((z) => { zoneTotals[z]++; });

    const zoneCounters = [0, 0, 0, 0];
    const placedBusinesses = d.businesses.map((b, idx) => {
      const zIdx = bizZoneList[idx];
      const zCfg = ZONES_CFG[zIdx];
      const slotNo = zoneCounters[zIdx]++;
      const cols = zoneTotals[zIdx] > 6 ? zCfg.cols4 : zCfg.cols3;
      const colIdx = slotNo % cols.length;
      const rowIdx = Math.floor(slotNo / cols.length) % zCfg.rows.length;
      const overflowShift = Math.floor(slotNo / (cols.length * zCfg.rows.length)) * 3;

      const hasCustomPos = b.pos_x !== null && b.pos_x !== undefined && Number(b.pos_x) > 0 && b.pos_y !== null && b.pos_y !== undefined && Number(b.pos_y) > 0;
      const px = hasCustomPos ? Number(b.pos_x) : Math.min(94, cols[colIdx] + overflowShift);
      const py = hasCustomPos ? Number(b.pos_y) : Math.min(93, zCfg.rows[rowIdx] + overflowShift);

      return { ...b, zoneLabel: b.map_zone || zCfg.label, px, py };
    });

    const avatarImg = normalizeBizPicUrl(profile.profile_pic_url);
    const avatarFallback = getBizFallbackUrl(profile.profile_pic_url);
    const townBgUrl = normalizeBizPicUrl(TOWN_MAP_IMAGE_URL);
    const townBgFallback = getBizFallbackUrl(TOWN_MAP_IMAGE_URL);

    const renderBizThumb = (b, imgUrl, fallbackUrl, sizePx = 74) => `
      <div style="width:${sizePx}px; height:${sizePx}px; border-radius:12px; overflow:hidden; flex-shrink:0; border:1.5px solid var(--border-arcane); background:#0f1623; display:flex; align-items:center; justify-content:center; color:var(--text-muted); ${imgUrl ? 'cursor:zoom-in;' : ''}"
           ${imgUrl ? `data-zoom-biz-img="${imgUrl}" data-zoom-biz-fb="${fallbackUrl}" data-zoom-biz-name="${String(b.name || '').replace(/"/g, '&quot;')}" title="คลิกเพื่อดูรูปขนาดใหญ่"` : ''}>
        ${imgUrl
          ? `<img src="${imgUrl}" data-fallback="${fallbackUrl}" alt="${String(b.name || '').replace(/"/g, '&quot;')}" referrerpolicy="no-referrer" loading="lazy"
                  style="width:100%;height:100%;object-fit:cover;display:block;"
                  onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
             <span style="display:none;width:100%;height:100%;align-items:center;justify-content:center;">${iconHtml('store', 26)}</span>`
          : iconHtml('store', 26)}
      </div>
    `;

    const mapPinsHtml = placedBusinesses.map((b) => {
      const owned = d.myBusinesses[b.code] || 0;
      const remBranches = Math.max(0, Number(b.max_branches) - owned);
      const isMax = remBranches <= 0;
      const canBuy = !isMax && Number(rpg.cash) >= Number(b.price) && Number(rpg.energy) >= 3;
      const bizImg = normalizeBizPicUrl(b.pic_url);
      const bizFallback = getBizFallbackUrl(b.pic_url);

      let pinClass = 'town-pin-locked';
      if (owned > 0) pinClass = 'town-pin-owned';
      else if (canBuy) pinClass = 'town-pin-available';

      const tagText = owned > 0 ? `${owned}/${b.max_branches} สาขา` : formatShortBaht(b.price);

      return `
        <button type="button" class="town-pin ${pinClass}" style="left:${b.px}%; top:${b.py}%;"
                data-map-pin="${b.code}" data-px="${b.px}" data-py="${b.py}" title="${String(b.name || '').replace(/"/g, '&quot;')}">
          <div class="town-pin-card">
            ${bizImg
              ? `<img src="${bizImg}" data-fallback="${bizFallback}" alt="${String(b.name || '').replace(/"/g, '&quot;')}" referrerpolicy="no-referrer" loading="lazy"
                      onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                 <span style="display:none;width:100%;height:100%;align-items:center;justify-content:center;color:var(--text-muted);">${iconHtml('store', 24)}</span>`
              : `<span style="color:var(--text-muted);">${iconHtml('store', 24)}</span>`}
          </div>
          ${owned > 0 ? `<div class="town-pin-flag">${iconHtml('flag', 11)}</div>` : ''}
          <span class="town-pin-tag">${tagText}</span>
          <span style="font-size:0.65rem; color:#e2e8f0; background:rgba(7,10,16,0.85); padding:1px 6px; border-radius:6px; border:1px solid rgba(255,255,255,0.08); max-width:112px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-weight:600;">${b.name}</span>
        </button>
      `;
    }).join('');

    const bizCatalogHtml = placedBusinesses.map((b) => {
      const owned = d.myBusinesses[b.code] || 0;
      const maxBr = Math.max(1, Number(b.max_branches || 1));
      const remBranches = Math.max(0, maxBr - owned);
      const isMax = remBranches <= 0;
      const canBuy = !isMax && Number(rpg.cash) >= Number(b.price) && Number(rpg.energy) >= 3;
      const roi = Number(b.weekly_income) > 0 ? (Number(b.price) / Number(b.weekly_income)).toFixed(1) : '-';
      const branchPct = Math.min(100, Math.round((owned / maxBr) * 100));
      const bizImg = normalizeBizPicUrl(b.pic_url);
      const bizFallback = getBizFallbackUrl(b.pic_url);
      return `
        <div class="inv-biz-card tavern-ornate ${canBuy ? 'is-buyable' : ''}">
          <div style="display:flex; gap:12px; align-items:flex-start;">
            ${renderBizThumb(b, bizImg, bizFallback, 74)}
            <div style="flex:1; min-width:0;">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; flex-wrap:wrap;">
                <b style="color:#fef9c3; font-size:0.95rem; line-height:1.25;">${escapeHtml(b.name)}</b>
                <span class="badge-arcane ${isMax ? 'badge-danger' : 'badge-cyan'} font-num" style="font-size:0.68rem;">${owned}/${maxBr} สาขา</span>
              </div>
              <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:4px;">
                <span class="badge-arcane badge-violet" style="font-size:0.64rem;">${escapeHtml(b.zoneLabel)}</span>
                <span class="badge-arcane badge-gold font-num" style="font-size:0.64rem;">คืนทุน ~${roi} wk</span>
              </div>
              <p style="font-size:0.75rem; color:var(--text-secondary); margin:5px 0 0; line-height:1.35;">${escapeHtml(b.description || '-')}</p>
            </div>
          </div>

          <div class="inv-biz-branch-bar font-num">
            <div style="display:flex; justify-content:space-between; font-size:0.75rem; margin-bottom:4px;">
              <span style="color:#34d399;">รายได้: <b>+${fmt(b.weekly_income)} MTB/wk</b></span>
              <span style="color:#fcd34d;">ราคา <b>${fmt(b.price)}</b> MTB</span>
            </div>
            <div class="inv-branch-track"><span style="width:${branchPct}%;"></span></div>
          </div>

          <div class="inv-biz-actions">
            <button class="btn-ghost" style="padding:7px 12px; font-size:0.78rem;" ${isMax ? 'disabled' : ''} data-add-cart-biz="${escapeAttr(b.code)}">
              ${iconHtml('shopping-cart', 14)} + ตะกร้า
            </button>
            <button class="${canBuy ? 'btn-tavern-gold' : 'btn-ghost'}" style="padding:7px 14px; font-size:0.8rem; flex:1;" ${!canBuy ? 'disabled' : ''} data-buy-biz="${escapeAttr(b.code)}">
              ${isMax ? 'ครบโควต้าสาขา' : `ลงทุน (3${iconHtml('zap', 13)})`}
            </button>
          </div>
        </div>
      `;
    }).join('');

    const ownedBizHtml = placedBusinesses
      .filter((b) => (d.myBusinesses[b.code] || 0) > 0)
      .map((b) => {
        const cnt = d.myBusinesses[b.code];
        const sellVal = Math.floor(Number(b.price) * 0.8);
        const bizImg = normalizeBizPicUrl(b.pic_url);
        const bizFallback = getBizFallbackUrl(b.pic_url);
        return `
          <div class="inv-biz-card tavern-ornate is-owned">
            <div style="display:flex; align-items:center; gap:12px;">
              ${renderBizThumb(b, bizImg, bizFallback, 64)}
              <div style="min-width:0; flex:1;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                  <b style="color:#fef9c3;">${escapeHtml(b.name)}</b>
                  <span class="badge-arcane badge-gold font-num">${cnt}/${b.max_branches} สาขา</span>
                </div>
                <div class="font-num" style="font-size:0.82rem; color:#34d399; font-weight:700; margin-top:3px;">
                  +${fmt(cnt * Number(b.weekly_income))} MTB / สัปดาห์
                </div>
              </div>
            </div>
            <button class="btn-danger-outline" style="width:100%; margin-top:auto;" data-sell-biz="${escapeAttr(b.code)}">
              เซ้งกิจการ (+${fmt(sellVal)} MTB/สาขา | 1${iconHtml('zap', 13)})
            </button>
          </div>
        `;
      }).join('');

    containerEl.innerHTML = `
      <div class="fade-in">
        <div class="portal-tabs ${activeInvestSubTab === 'biz' ? 'is-tab-2' : ''}" id="invest-subtabs-bar" style="max-width:420px; margin:0 auto 16px;">
          <button class="portal-tab ${activeInvestSubTab === 'stock' ? 'active' : ''}" id="subtab-stock">${iconHtml('trending-up', 15)} ตลาดหุ้น (8 ตัว)</button>
          <button class="portal-tab ${activeInvestSubTab === 'biz' ? 'active' : ''}" id="subtab-biz">${iconHtml('store', 15)} ธุรกิจส่วนตัว</button>
        </div>

        <!-- ส่วนที่ 1: ตลาดหุ้น (Arcane Stock Terminal) -->
        <div id="invest-stock-pane" style="display:${activeInvestSubTab === 'stock' ? 'block' : 'none'};">
          <div class="inv-stock-hud font-num">
            <div class="inv-hud-tile">
              <span>${iconHtml('wallet', 14)} เงินสดพร้อมลงทุน</span>
              <b style="color:#5eead4;">${fmt(rpg.cash)} MTB</b>
            </div>
            <div class="inv-hud-tile">
              <span>${iconHtml('pie-chart', 14)} มูลค่าพอร์ตหุ้นรวม</span>
              <b style="color:#fcd34d;">${fmtDec(portTotalVal)} MTB</b>
            </div>
            <div class="inv-hud-tile">
              <span>${iconHtml('trending-up', 14)} กำไร / ขาดทุนรวม</span>
              <b style="color:${portTotalPl >= 0 ? '#34d399' : '#fca5a5'};">
                ${portTotalPl >= 0 ? '+' : ''}${fmtDec(portTotalPl)} (${portTotalPl >= 0 ? '+' : ''}${portTotalPlPct.toFixed(1)}%)
              </b>
            </div>
            <div class="inv-hud-tile">
              <span>${iconHtml('zap', 14)} พลังงานคงเหลือ</span>
              <b style="color:#f59e0b;">${Number(rpg.energy || 0)} ⚡</b>
            </div>
          </div>

          <div class="inv-schedule-note">
            ${iconHtml('calendar-clock', 14)}
            <span>ราคาหุ้นปรับอัตโนมัติทุก <b>วันพุธ &amp; วันอาทิตย์</b> &bull; เทรดซื้อ/ขายใช้ <b>2 พลังงาน</b> &bull; ขายมีกำไรหักภาษี 5% เข้ากองทุนห้อง</span>
          </div>

          <div class="dungeon-panel tavern-ornate" style="margin-bottom:16px;">
            <div id="stu-pro-stock-board" style="margin-bottom:16px;"></div>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin:4px 0 10px;">
              <h4 style="font-size:0.95rem; color:#fef08a; display:flex; align-items:center; gap:6px; margin:0;">
                ${iconHtml('bar-chart-3', 17)} กระดานหลักทรัพย์ 8 สินทรัพย์
              </h4>
              <span style="font-size:0.72rem; color:var(--text-secondary);">แตะการ์ดเพื่อเปลี่ยนกราฟ หรือกด TRADE เพื่อซื้อขาย</span>
            </div>
            <div class="inv-stock-grid">${stockCardsHtml}</div>
          </div>

          <div class="dungeon-panel tavern-ornate">
            <h4 style="font-size:0.95rem; color:var(--arcane-gold-light); margin-bottom:10px; display:flex; align-items:center; gap:6px;">
              ${iconHtml('briefcase', 17)} พอร์ตการลงทุนของฉัน
            </h4>
            <div class="inv-holdings-grid">
              ${holdingsHtml || '<div style="grid-column:1/-1; text-align:center; padding:18px; color:var(--text-muted); border:1px dashed var(--border-subtle); border-radius:10px;">ยังไม่มีสินทรัพย์ในพอร์ต</div>'}
            </div>
          </div>
        </div>

        <!-- ส่วนที่ 2: ธุรกิจส่วนตัว (การ์ดเกาะลอยฟ้า + โหมดแผนที่เมือง <-> โหมดรายการ) -->
        <div id="invest-biz-pane" style="display:${activeInvestSubTab === 'biz' ? 'block' : 'none'};">
          <div class="tavern-town-hero-card tavern-ornate">
            <div class="tavern-town-hero-media">
              <img src="/ui/town-island.jpg" alt="Floating Mushroom Business Town"
                   onerror="this.style.display='none';" />
              <div class="tavern-town-hero-scrim">
                <div style="display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:10px;">
                  <div>
                    <span class="badge-arcane badge-gold" style="margin-bottom:4px;">${iconHtml('map-pin', 12)} 4 โซนเมืองธุรกิจ</span>
                    <div style="font-size:0.78rem; color:#d6c3a5;">รายได้ธุรกิจของคุณ (รับทุกศุกร์ 17:00 น.)</div>
                    <div class="tavern-networth-amount font-num" style="font-size:1.6rem;">+${fmt(totalPassive)} MTB / สัปดาห์</div>
                  </div>
                  <div class="font-num" style="text-align:right; background:rgba(7,10,16,0.78); padding:6px 12px; border-radius:12px; border:1px solid rgba(45,212,191,0.45);">
                    <div style="font-size:0.7rem; color:#cbd5e1;">พร้อมลงทุน &bull; พลังงาน ${rpg.energy} ⚡</div>
                    <b style="color:#5eead4; font-size:1rem;">${fmt(rpg.cash)} MTB</b>
                  </div>
                </div>
              </div>
            </div>
            <div style="padding:10px 14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; background:rgba(11,17,29,0.95);">
              <span style="font-size:0.78rem; color:#cbd5e1;">ถือครองแล้ว <b class="font-num" style="color:#fcd34d;">${Object.values(d.myBusinesses).reduce((a, x) => a + Number(x || 0), 0)}</b> สาขา</span>
              <button type="button" class="btn-tavern-sapphire" id="btn-jump-town-map" style="padding:8px 18px; font-size:0.84rem; flex:1; min-width:190px; max-width:300px;">
                ${iconHtml('compass', 16)} เข้าสู่เมืองธุรกิจ &raquo;
              </button>
            </div>
          </div>

          <!-- ตะกร้าลงทุนหลายที่พร้อมกัน -->
          <div id="biz-cart-panel" class="dungeon-panel" style="margin-bottom:16px; display:none; border-color:var(--border-gold);"></div>

          <!-- แถบสลับโหมดมุมมอง -->
          <div class="dungeon-panel tavern-ornate" style="margin-bottom:16px;">
            <div class="town-map-toolbar">
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="${bizViewMode === 'map' ? 'btn-arcane' : 'btn-ghost'}" style="padding:7px 14px; font-size:0.8rem;" id="btn-biz-view-map">
                  ${iconHtml('map', 15)} โหมดแผนที่เมือง
                </button>
                <button class="${bizViewMode === 'list' ? 'btn-arcane' : 'btn-ghost'}" style="padding:7px 14px; font-size:0.8rem;" id="btn-biz-view-list">
                  ${iconHtml('list', 15)} โหมดรายการ (${placedBusinesses.length})
                </button>
              </div>
              <div id="town-zoom-controls" style="display:${bizViewMode === 'map' ? 'flex' : 'none'}; align-items:center; gap:6px;">
                <button class="btn-ghost" style="padding:5px 10px;" id="btn-map-zoom-out" title="ย่อ">${iconHtml('zoom-out', 14)}</button>
                <span class="font-num" id="town-zoom-label" style="font-size:0.78rem; color:var(--spore-cyan); min-width:44px; text-align:center;">${Math.round(mapZoom * 100)}%</span>
                <button class="btn-ghost" style="padding:5px 10px;" id="btn-map-zoom-in" title="ขยาย">${iconHtml('zoom-in', 14)}</button>
                <button class="btn-ghost" style="padding:5px 9px; font-size:0.72rem;" id="btn-map-zoom-reset">รีเซ็ต</button>
              </div>
            </div>

            <!-- มุมมอง 1: แผนที่เมืองเห็ด Click-to-Walk -->
            <div id="biz-map-view-wrap" style="display:${bizViewMode === 'map' ? 'block' : 'none'};">
              <!-- ปุ่มวาร์ปข้ามโซน (ช่วยให้เล่นง่ายบนจอมือถือ) -->
              <div class="town-zone-jump-bar">
                <button type="button" class="town-zone-pill" data-jump-x="24" data-jump-y="25">${iconHtml('store', 12)} ตลาดเริ่มต้น</button>
                <button type="button" class="town-zone-pill" data-jump-x="75" data-jump-y="25">${iconHtml('building-2', 12)} ย่านการค้า</button>
                <button type="button" class="town-zone-pill" data-jump-x="50" data-jump-y="50">${iconHtml('compass', 12)} วงเวียนกลาง</button>
                <button type="button" class="town-zone-pill" data-jump-x="24" data-jump-y="75">${iconHtml('cpu', 12)} ย่านนวัตกรรม</button>
                <button type="button" class="town-zone-pill" data-jump-x="75" data-jump-y="75">${iconHtml('crown', 12)} อสังหาฯ ทองคำ</button>
              </div>

              <div class="town-map-legend">
                <span><i class="town-legend-dot" style="background:#f59e0b;"></i>กรอบทอง: ซื้อได้ทันที</span>
                <span><i class="town-legend-dot" style="background:#10b981;"></i>กรอบเขียว + ธง: เป็นเจ้าของแล้ว</span>
                <span><i class="town-legend-dot" style="background:#64748b;"></i>สีเทา: สาขาเต็ม / เงิน-พลังงานไม่พอ</span>
                <span style="color:var(--spore-cyan);">* จิ้มร้านบนแผนที่เพื่อเดินเข้าไปดูรายละเอียด</span>
              </div>

              <div class="town-map-viewport" id="town-map-viewport">
                <div class="town-map-canvas" id="town-map-canvas" style="width:${Math.round(1160 * mapZoom)}px; height:${Math.round(780 * mapZoom)}px;">
                  ${townBgUrl ? `<img src="${townBgUrl}" data-fallback="${townBgFallback}" referrerpolicy="no-referrer" class="town-map-custom-bg" onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';}" />` : ''}

                  <!-- ถนนเชื่อม 4 โซน, กลุ่มเห็ดเรืองแสง และวงเวียนน้ำพุกลางเมือง -->
                  <svg class="town-roads-svg" viewBox="0 0 1160 780" preserveAspectRatio="none">
                    <rect x="24" y="24" width="1112" height="732" rx="28" stroke="#1e293b" stroke-width="22" fill="none"/>
                    <rect x="24" y="24" width="1112" height="732" rx="28" stroke="rgba(245,158,11,0.18)" stroke-width="2" fill="none"/>
                    <line x1="580" y1="24" x2="580" y2="756" stroke="#1e293b" stroke-width="44" stroke-linecap="round"/>
                    <line x1="24" y1="390" x2="1136" y2="390" stroke="#1e293b" stroke-width="44" stroke-linecap="round"/>
                    <line x1="580" y1="24" x2="580" y2="756" stroke="#334155" stroke-width="34" stroke-linecap="round"/>
                    <line x1="24" y1="390" x2="1136" y2="390" stroke="#334155" stroke-width="34" stroke-linecap="round"/>
                    <line x1="580" y1="24" x2="580" y2="756" stroke="rgba(45,212,191,0.45)" stroke-width="2" stroke-dasharray="12 12"/>
                    <line x1="24" y1="390" x2="1136" y2="390" stroke="rgba(245,158,11,0.45)" stroke-width="2" stroke-dasharray="12 12"/>
                    <!-- กลุ่มเห็ดเรืองแสงประดับสวน 4 มุม -->
                    <circle cx="52" cy="52" r="14" fill="rgba(45,212,191,0.18)"/><circle cx="52" cy="52" r="7" fill="#2dd4bf" opacity="0.5"/>
                    <circle cx="1108" cy="52" r="14" fill="rgba(56,189,248,0.18)"/><circle cx="1108" cy="52" r="7" fill="#38bdf8" opacity="0.5"/>
                    <circle cx="52" cy="728" r="14" fill="rgba(167,139,250,0.18)"/><circle cx="52" cy="728" r="7" fill="#a78bfa" opacity="0.5"/>
                    <circle cx="1108" cy="728" r="14" fill="rgba(252,211,77,0.18)"/><circle cx="1108" cy="728" r="7" fill="#fcd34d" opacity="0.5"/>
                    <!-- ลานน้ำพุวงเวียนกลางเมือง -->
                    <circle cx="580" cy="390" r="62" fill="rgba(15,23,42,0.9)" stroke="#b67e28" stroke-width="3"/>
                    <circle cx="580" cy="390" r="46" fill="#0f172a" stroke="#2dd4bf" stroke-width="3"/>
                    <circle cx="580" cy="390" r="26" fill="rgba(45,212,191,0.22)" stroke="#fcd34d" stroke-width="2"/>
                    <circle cx="580" cy="390" r="10" fill="#5eead4" opacity="0.75"/>
                  </svg>

                  <!-- โซนทั้ง 4 -->
                  ${ZONES_CFG.map((z) => `
                    <div class="town-zone-box" style="${z.boxStyle}">
                      <span class="town-zone-label" style="color:${z.color};">${z.label}</span>
                    </div>
                  `).join('')}

                  <!-- หมุดอาคารธุรกิจทั้งหมด -->
                  ${mapPinsHtml}

                  <!-- ตัวละคร Avatar เดินบนแผนที่ -->
                  <div class="town-avatar-walker" id="town-avatar-walker" style="left:${townAvatarPos.x}%; top:${townAvatarPos.y}%;">
                    <div class="town-avatar-sprite" id="town-avatar-sprite" style="transform:scaleX(${townAvatarPos.flip ? -1 : 1});">
                      ${avatarImg
                        ? `<img src="${avatarImg}" data-fallback="${avatarFallback}" referrerpolicy="no-referrer"
                                onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                           <span style="display:none;align-items:center;justify-content:center;">${iconHtml('user', 22)}</span>`
                        : iconHtml('user', 22)}
                    </div>
                    <div class="town-avatar-shadow"></div>
                  </div>
                </div>
              </div>
            </div>

            <!-- มุมมอง 2: โหมดรายการเปรียบเทียบ ROI -->
            <div id="biz-list-view-wrap" style="display:${bizViewMode === 'list' ? 'block' : 'none'};">
              <div class="inv-biz-grid">${bizCatalogHtml || '<p style="color:var(--text-muted);">ยังไม่มีธุรกิจเปิดขาย</p>'}</div>
            </div>
          </div>

          <div class="dungeon-panel tavern-ornate">
            <h4 style="font-size:0.95rem; color:var(--arcane-gold-light); margin-bottom:10px; display:flex; align-items:center; gap:6px;">
              ${iconHtml('building-2', 17)} ธุรกิจที่คุณเป็นเจ้าของ
            </h4>
            <div class="inv-biz-grid">${ownedBizHtml || '<div style="grid-column:1/-1; text-align:center; padding:18px; color:var(--text-muted); border:1px dashed var(--border-subtle); border-radius:10px;">ยังไม่มีธุรกิจส่วนตัว</div>'}</div>
          </div>
        </div>
      </div>
    `;

    refreshIcons();

    // ปุ่มสลับแท็บ หุ้น / ธุรกิจ
    const invTabsBar = document.getElementById('invest-subtabs-bar');
    const btnStock = document.getElementById('subtab-stock');
    const btnBiz = document.getElementById('subtab-biz');
    btnStock.onclick = () => {
      activeInvestSubTab = 'stock';
      btnStock.classList.add('active'); btnBiz.classList.remove('active');
      invTabsBar?.classList.remove('is-tab-2');
      document.getElementById('invest-stock-pane').style.display = 'block';
      document.getElementById('invest-biz-pane').style.display = 'none';
    };
    btnBiz.onclick = () => {
      activeInvestSubTab = 'biz';
      btnBiz.classList.add('active'); btnStock.classList.remove('active');
      invTabsBar?.classList.add('is-tab-2');
      document.getElementById('invest-stock-pane').style.display = 'none';
      document.getElementById('invest-biz-pane').style.display = 'block';
    };

    // ปุ่มสลับมุมมอง โหมดแผนที่เมือง <-> โหมดรายการ
    const btnMapMode = document.getElementById('btn-biz-view-map');
    const btnListMode = document.getElementById('btn-biz-view-list');
    const syncBizViewButtons = () => {
      const isMap = bizViewMode === 'map';
      btnMapMode.className = isMap ? 'btn-arcane' : 'btn-ghost';
      btnListMode.className = !isMap ? 'btn-arcane' : 'btn-ghost';
      document.getElementById('biz-map-view-wrap').style.display = isMap ? 'block' : 'none';
      document.getElementById('biz-list-view-wrap').style.display = !isMap ? 'block' : 'none';
      document.getElementById('town-zoom-controls').style.display = isMap ? 'flex' : 'none';
    };
    btnMapMode.onclick = () => { bizViewMode = 'map'; syncBizViewButtons(); };
    btnListMode.onclick = () => { bizViewMode = 'list'; syncBizViewButtons(); };
    document.getElementById('btn-jump-town-map')?.addEventListener('click', () => {
      bizViewMode = 'map';
      syncBizViewButtons();
      document.getElementById('town-map-viewport')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    // ปุ่ม Zoom แผนที่เมือง
    const applyZoom = () => {
      const canvas = document.getElementById('town-map-canvas');
      const lbl = document.getElementById('town-zoom-label');
      if (canvas) {
        canvas.style.width = `${Math.round(1160 * mapZoom)}px`;
        canvas.style.height = `${Math.round(780 * mapZoom)}px`;
      }
      if (lbl) lbl.textContent = `${Math.round(mapZoom * 100)}%`;
    };
    document.getElementById('btn-map-zoom-in').onclick = () => { mapZoom = Math.min(1.6, Number((mapZoom + 0.15).toFixed(2))); applyZoom(); };
    document.getElementById('btn-map-zoom-out').onclick = () => { mapZoom = Math.max(0.7, Number((mapZoom - 0.15).toFixed(2))); applyZoom(); };
    document.getElementById('btn-map-zoom-reset').onclick = () => { mapZoom = 1; applyZoom(); };

    // ลากเลื่อนดูแผนที่ด้วยเมาส์บนคอมพิวเตอร์ (ถอด listener เก่าทุกครั้งกันรั่ว)
    if (townPanMoveHandler) window.removeEventListener('mousemove', townPanMoveHandler);
    if (townPanUpHandler) window.removeEventListener('mouseup', townPanUpHandler);

    const mapViewport = document.getElementById('town-map-viewport');
    let isPanning = false; let panStartX = 0; let panStartY = 0; let panScrollL = 0; let panScrollT = 0; let panMoved = 0;
    if (mapViewport) {
      mapViewport.addEventListener('mousedown', (e) => {
        panMoved = 0;
        if (e.target.closest('.town-pin')) return;
        isPanning = true;
        panStartX = e.pageX;
        panStartY = e.pageY;
        panScrollL = mapViewport.scrollLeft;
        panScrollT = mapViewport.scrollTop;
      });
      townPanMoveHandler = (e) => {
        if (!document.body.contains(mapViewport)) {
          window.removeEventListener('mousemove', townPanMoveHandler);
          window.removeEventListener('mouseup', townPanUpHandler);
          return;
        }
        if (!isPanning) return;
        const dx = e.pageX - panStartX;
        const dy = e.pageY - panStartY;
        panMoved = Math.abs(dx) + Math.abs(dy);
        mapViewport.scrollLeft = panScrollL - dx;
        mapViewport.scrollTop = panScrollT - dy;
      };
      townPanUpHandler = () => { isPanning = false; };
      window.addEventListener('mousemove', townPanMoveHandler);
      window.addEventListener('mouseup', townPanUpHandler);
    }

    // คลิกขยายดูรูปธุรกิจ
    containerEl.querySelectorAll('[data-zoom-biz-img]').forEach((el) => {
      el.onclick = () => {
        Swal.fire({
          title: el.dataset.zoomBizName,
          html: `<img src="${el.dataset.zoomBizImg}" data-fallback="${el.dataset.zoomBizFb || ''}" referrerpolicy="no-referrer" style="max-width:100%;max-height:60vh;border-radius:12px;" onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}" />`,
          showConfirmButton: false,
          showCloseButton: true
        });
      };
    });

    // จัดการตะกร้าลงทุนหลายที่พร้อมกัน
    const renderBizCart = () => {
      const panel = document.getElementById('biz-cart-panel');
      if (!panel) return;
      if (bizCart.length === 0) {
        panel.style.display = 'none';
        panel.innerHTML = '';
        return;
      }
      panel.style.display = 'block';

      let totalBranches = 0;
      let totalCost = 0;
      let totalWeeklyGain = 0;
      const rowsHtml = bizCart.map((item, idx) => {
        const b = bizMap[item.code];
        const rem = Math.max(0, Number(b.max_branches) - (d.myBusinesses[b.code] || 0));
        const subCost = Number(b.price) * item.qty;
        totalBranches += item.qty;
        totalCost += subCost;
        totalWeeklyGain += Number(b.weekly_income) * item.qty;
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:rgba(7,10,16,0.7); padding:8px 12px; border-radius:10px;">
            <div>
              <b style="color:#fff; font-size:0.86rem;">${b.name}</b>
              <div class="font-num" style="font-size:0.74rem; color:var(--text-secondary);">${fmt(subCost)} MTB &bull; +${fmt(Number(b.weekly_income) * item.qty)} MTB/wk</div>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <button class="btn-ghost" style="padding:3px 9px;" data-cart-dec="${idx}">-</button>
              <b class="font-num" style="min-width:22px; text-align:center;">${item.qty}</b>
              <button class="btn-ghost" style="padding:3px 9px;" ${item.qty >= rem ? 'disabled' : ''} data-cart-inc="${idx}">+</button>
              <button class="btn-danger-outline" style="padding:3px 8px;" data-cart-rm="${idx}">ลบ</button>
            </div>
          </div>
        `;
      }).join('');

      const totalEnergy = totalBranches * 3;
      const enoughCash = Number(rpg.cash) >= totalCost;
      const enoughEnergy = Number(rpg.energy) >= totalEnergy;

      panel.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
          <h4 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:6px;">
            ${iconHtml('shopping-cart', 17)} ตะกร้าลงทุนหลายที่พร้อมกัน (${totalBranches} สาขา)
          </h4>
          <button class="btn-ghost" style="padding:4px 10px; font-size:0.74rem;" id="btn-biz-cart-clear">ล้างตะกร้า</button>
        </div>
        <div style="display:grid; gap:6px; margin-bottom:12px;">${rowsHtml}</div>
        <div class="font-num" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; font-size:0.84rem; margin-bottom:10px;">
          <span>รวมจ่าย: <b style="color:${enoughCash ? '#2dd4bf' : '#ef4444'};">${fmt(totalCost)} MTB</b> &bull; ใช้พลังงาน: <b style="color:${enoughEnergy ? '#f59e0b' : '#ef4444'};">${totalEnergy}</b></span>
          <span style="color:#10b981;">รายได้เพิ่ม: <b>+${fmt(totalWeeklyGain)} MTB/wk</b></span>
        </div>
        <button class="btn-gold" id="btn-biz-cart-checkout" style="width:100%;" ${(!enoughCash || !enoughEnergy) ? 'disabled' : ''}>
          ${iconHtml('check-circle-2', 16)} ${!enoughCash ? 'เงินสดไม่พอสำหรับตะกร้านี้' : (!enoughEnergy ? 'พลังงานไม่พอสำหรับตะกร้านี้' : `ยืนยันลงทุนทั้งหมด (${totalBranches} สาขา)`)}
        </button>
      `;
      refreshIcons();

      panel.querySelectorAll('[data-cart-dec]').forEach((b) => {
        b.onclick = () => {
          const idx = Number(b.dataset.cartDec);
          if (bizCart[idx].qty > 1) bizCart[idx].qty--;
          else bizCart.splice(idx, 1);
          renderBizCart();
        };
      });
      panel.querySelectorAll('[data-cart-inc]').forEach((b) => {
        b.onclick = () => {
          const idx = Number(b.dataset.cartInc);
          const item = bizCart[idx];
          const rem = Math.max(0, Number(bizMap[item.code].max_branches) - (d.myBusinesses[item.code] || 0));
          if (item.qty < rem) item.qty++;
          renderBizCart();
        };
      });
      panel.querySelectorAll('[data-cart-rm]').forEach((b) => {
        b.onclick = () => { bizCart.splice(Number(b.dataset.cartRm), 1); renderBizCart(); };
      });
      document.getElementById('btn-biz-cart-clear').onclick = () => { bizCart = []; renderBizCart(); };

      document.getElementById('btn-biz-cart-checkout').onclick = async () => {
        const conf = await Swal.fire({
          title: `ยืนยันลงทุน ${totalBranches} สาขา?`,
          html: `หักเงินสดรวม <b style="color:#2dd4bf;">${fmt(totalCost)} MTB</b> และใช้พลังงาน <b style="color:#f59e0b;">${totalEnergy}</b> หน่วย`,
          showCancelButton: true,
          confirmButtonText: 'ลงทุนทั้งหมดเลย!',
          confirmButtonColor: '#f59e0b'
        });
        if (!conf.isConfirmed) return;

        document.getElementById('global-loader').style.display = 'flex';
        const doneCodes = [];
        try {
          for (const item of bizCart) {
            await doTradeBusiness(item.code, 'buy', item.qty);
            doneCodes.push(item.code);
          }
          bizCart = [];
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('ลงทุนสำเร็จ!', `เปิดกิจการใหม่รวม ${totalBranches} สาขาเรียบร้อยแล้ว`, 'success');
          onReload();
        } catch (err) {
          bizCart = bizCart.filter((x) => !doneCodes.includes(x.code));
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('เกิดข้อผิดพลาดระหว่างลงทุน', err.message, 'error');
          if (doneCodes.length > 0) onReload();
        }
      };
    };

    renderBizCart();

    const addCodeToCart = (code, qtyToAdd = 1) => {
      const b = bizMap[code];
      if (!b) return;
      const rem = Math.max(0, Number(b.max_branches) - (d.myBusinesses[code] || 0));
      if (rem <= 0) return Swal.fire('เต็มโควต้าแล้ว', `${b.name} ครบโควต้าแล้ว`, 'info');
      const found = bizCart.find((x) => x.code === code);
      if (found) {
        if (found.qty >= rem) return Swal.fire('เต็มโควต้าแล้ว', `คุณใส่ ${b.name} ครบโควต้า (${rem} สาขา) ในตะกร้าแล้ว`, 'info');
        found.qty = Math.min(rem, found.qty + qtyToAdd);
      } else {
        bizCart.push({ code, qty: Math.min(rem, qtyToAdd) });
      }
      renderBizCart();
    };

    // ป๊อปอัปการ์ดร้านค้า (ลงทุน / + ตะกร้า / เซ้ง) ใช้ร่วมกันทั้งโหมดแผนที่และโหมดรายการ
    const openBusinessSpotModal = async (b) => {
      const owned = d.myBusinesses[b.code] || 0;
      const rem = Math.max(0, Number(b.max_branches) - owned);
      const unitPrice = Number(b.price);
      const unitSell = Math.floor(unitPrice * 0.8);
      const roi = Number(b.weekly_income) > 0 ? (unitPrice / Number(b.weekly_income)).toFixed(1) : '-';
      const bizImg = normalizeBizPicUrl(b.pic_url);
      const bizFallback = getBizFallbackUrl(b.pic_url);

      await Swal.fire({
        title: b.name,
        html: `
          <div style="text-align:center;">
            ${bizImg
              ? `<img src="${bizImg}" data-fallback="${bizFallback}" referrerpolicy="no-referrer" style="width:118px;height:118px;object-fit:cover;border-radius:16px;border:2px solid var(--border-gold);margin:0 auto 10px;display:block;" onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';}" />`
              : ''}
            <div style="display:flex; justify-content:center; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
              <span class="badge-arcane badge-violet">${b.zoneLabel}</span>
              <span class="badge-arcane ${rem === 0 ? 'badge-danger' : 'badge-cyan'} font-num">ถือครอง ${owned}/${b.max_branches} สาขา</span>
            </div>
            <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:10px;">${b.description || '-'}</p>

            <div class="font-num" style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px; text-align:left; font-size:0.8rem;">
              <div class="stat-tile" style="padding:8px;"><span>ราคา/สาขา</span><b style="color:#fcd34d; font-size:0.95rem;">${fmt(unitPrice)} MTB</b></div>
              <div class="stat-tile" style="padding:8px;"><span>รายได้/สัปดาห์</span><b style="color:#10b981; font-size:0.95rem;">+${fmt(b.weekly_income)} MTB</b></div>
            </div>
            <div class="font-num" style="font-size:0.75rem; color:var(--text-secondary); margin-bottom:12px;">
              ระยะคืนทุน ~<b>${roi}</b> สัปดาห์ &bull; เงินสดของคุณ: <b style="color:var(--spore-cyan);">${fmt(rpg.cash)} MTB</b> &bull; พลังงาน: <b style="color:#f59e0b;">${rpg.energy}</b>
            </div>

            ${rem > 0 ? `
              <div style="background:rgba(7,10,16,0.72); border:1px solid var(--border-arcane); border-radius:12px; padding:12px; margin-bottom:10px; text-align:left;">
                <label style="font-size:0.78rem; color:var(--spore-cyan); display:block; margin-bottom:6px;">เลือกจำนวนสาขาที่ต้องการลงทุน (เหลือ ${rem} สาขา):</label>
                <input type="number" id="modal-biz-buy-qty" class="dungeon-input font-num" value="1" min="1" max="${rem}" />
                <div id="modal-biz-buy-prev" class="font-num" style="font-size:0.8rem; margin:8px 0 10px; text-align:center;"></div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="btn-ghost" id="btn-modal-add-cart" style="flex:1; padding:8px 10px; font-size:0.8rem;">${iconHtml('shopping-cart', 14)} + ใส่ตะกร้า</button>
                  <button type="button" class="btn-gold" id="btn-modal-buy-now" style="flex:1.4; padding:8px 12px; font-size:0.84rem;">${iconHtml('check', 15)} ลงทุนเลย</button>
                </div>
              </div>
            ` : `<div style="padding:10px; border-radius:10px; border:1px dashed var(--border-subtle); color:#fca5a5; font-size:0.8rem; margin-bottom:10px;">ครบโควต้าสาขาสูงสุดแล้ว</div>`}

            ${owned > 0 ? `
              <div style="background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.35); border-radius:12px; padding:10px 12px; text-align:left;">
                <label style="font-size:0.78rem; color:#fca5a5; display:block; margin-bottom:6px;">เซ้งกิจการคืน (รับ ${fmt(unitSell)} MTB/สาขา | ใช้ 1 พลังงาน/สาขา):</label>
                <div style="display:flex; gap:8px; align-items:center;">
                  <input type="number" id="modal-biz-sell-qty" class="dungeon-input font-num" value="1" min="1" max="${owned}" style="width:140px;" />
                  <button type="button" class="btn-danger-outline" id="btn-modal-sell-now" style="flex:1; padding:9px 10px;">เซ้งกิจการ</button>
                </div>
              </div>
            ` : ''}
          </div>
        `,
        showConfirmButton: false,
        showCloseButton: true,
        didOpen: () => {
          refreshIcons();
          const buyInp = document.getElementById('modal-biz-buy-qty');
          const buyPrev = document.getElementById('modal-biz-buy-prev');
          const buyBtn = document.getElementById('btn-modal-buy-now');
          const cartBtn = document.getElementById('btn-modal-add-cart');

          if (buyInp) {
            const syncBuy = () => {
              const q = Math.max(1, Math.min(rem, Number(buyInp.value) || 1));
              const cost = q * unitPrice;
              const eng = q * 3;
              const okCash = Number(rpg.cash) >= cost;
              const okEng = Number(rpg.energy) >= eng;
              buyPrev.innerHTML = `รวมจ่าย <b style="color:${okCash ? '#2dd4bf' : '#ef4444'};">${fmt(cost)} MTB</b> &bull; พลังงาน <b style="color:${okEng ? '#f59e0b' : '#ef4444'};">${eng}</b>`;
              buyBtn.disabled = !(okCash && okEng && q >= 1 && q <= rem);
            };
            buyInp.addEventListener('input', syncBuy);
            syncBuy();

            cartBtn.onclick = () => {
              const q = Math.max(1, Math.min(rem, Number(buyInp.value) || 1));
              Swal.close();
              addCodeToCart(b.code, q);
              Swal.fire({ icon: 'success', title: 'เพิ่มลงตะกร้าแล้ว', text: `${b.name} x${q} สาขา`, timer: 1100, showConfirmButton: false });
            };
            buyBtn.onclick = async () => {
              const q = Math.max(1, Math.min(rem, Number(buyInp.value) || 1));
              Swal.close();
              await runBizCall(() => doTradeBusiness(b.code, 'buy', q), onReload);
            };
          }

          const sellInp = document.getElementById('modal-biz-sell-qty');
          const sellBtn = document.getElementById('btn-modal-sell-now');
          if (sellInp && sellBtn) {
            const syncSell = () => {
              const q = Math.max(1, Math.min(owned, Number(sellInp.value) || 1));
              sellBtn.disabled = Number(rpg.energy) < q;
              sellBtn.textContent = `เซ้ง ${q} สาขา (+${fmt(q * unitSell)} MTB)`;
            };
            sellInp.addEventListener('input', syncSell);
            syncSell();
            sellBtn.onclick = async () => {
              const q = Math.max(1, Math.min(owned, Number(sellInp.value) || 1));
              Swal.close();
              await runBizCall(() => doTradeBusiness(b.code, 'sell', q), onReload);
            };
          }
        }
      });
    };

    // กดหมุดบนแผนที่ -> ตัวละคร Avatar เดินไปหน้าร้านใน ~0.44 วินาที แล้วเปิดการ์ดร้าน
    let isWalkingNow = false;
    containerEl.querySelectorAll('[data-map-pin]').forEach((pinBtn) => {
      pinBtn.onclick = () => {
        if (panMoved > 6 || isWalkingNow) return;
        const b = placedBusinesses.find((x) => x.code === pinBtn.dataset.mapPin);
        if (!b) return;

        const targetX = Number(pinBtn.dataset.px);
        const targetY = Math.min(93, Number(pinBtn.dataset.py) + 7);
        const walker = document.getElementById('town-avatar-walker');
        const sprite = document.getElementById('town-avatar-sprite');

        isWalkingNow = true;
        const flip = targetX < townAvatarPos.x;
        townAvatarPos = { x: targetX, y: targetY, flip };

        if (walker && sprite) {
          sprite.style.transform = `scaleX(${flip ? -1 : 1})`;
          walker.classList.add('is-walking');
          walker.style.left = `${targetX}%`;
          walker.style.top = `${targetY}%`;
        }

        setTimeout(() => {
          if (walker) walker.classList.remove('is-walking');
          isWalkingNow = false;
          openBusinessSpotModal(b);
        }, 440);
      };
    });

    containerEl.querySelectorAll('[data-add-cart-biz]').forEach((btn) => {
      btn.onclick = () => addCodeToCart(btn.dataset.addCartBiz, 1);
    });

    // วาดกระดานกราฟหุ้นระดับโปร (แท่งเทียน / พื้นที่ / รวม 8 ตัว)
    renderProStockBoard(document.getElementById('stu-pro-stock-board'), {
      stocks: d.stocks,
      stockHistory: d.stockHistory,
      onTradeSymbol: (sym) => {
        const stk = d.stocks.find((x) => x.symbol === sym);
        if (!stk) return;
        const hold = d.holdings[stk.symbol] || { shares: 0, principal: 0 };
        openStockTradeModal(stk, hold, rpg.cash, onReload);
      }
    });

    // ปุ่มวาร์ปข้ามโซนบนแผนที่เมือง
    containerEl.querySelectorAll('[data-jump-x]').forEach((btn) => {
      btn.onclick = () => {
        const vp = document.getElementById('town-map-viewport');
        const cv = document.getElementById('town-map-canvas');
        if (!vp || !cv) return;
        const tx = (Number(btn.dataset.jumpX) / 100) * cv.offsetWidth - vp.clientWidth / 2;
        const ty = (Number(btn.dataset.jumpY) / 100) * cv.offsetHeight - vp.clientHeight / 2;
        vp.scrollTo({ left: Math.max(0, tx), top: Math.max(0, ty), behavior: 'smooth' });
        containerEl.querySelectorAll('[data-jump-x]').forEach((b) => b.classList.toggle('active', b === btn));
      };
    });

    // แตะการ์ดหุ้นเพื่อเปลี่ยนกราฟด้านบนทันที
    containerEl.querySelectorAll('[data-focus-sym]').forEach((card) => {
      card.onclick = (e) => {
        if (e.target.closest('[data-trade-sym]')) return;
        const sym = card.dataset.focusSym;
        const board = document.getElementById('stu-pro-stock-board');
        board?.querySelector(`[data-pick-sym="${sym}"]`)?.click();
        board?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
    });

    // ปุ่ม TRADE ในการ์ดหุ้น + ปุ่ม ซื้อเพิ่ม / ขาย ในพอร์ต
    containerEl.querySelectorAll('[data-trade-sym]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const stk = d.stocks.find((x) => x.symbol === btn.dataset.tradeSym);
        const hold = d.holdings[stk.symbol] || { shares: 0, principal: 0 };
        openStockTradeModal(stk, hold, rpg.cash, onReload, 'buy');
      };
    });
    containerEl.querySelectorAll('[data-port-buy]').forEach((btn) => {
      btn.onclick = () => {
        const stk = d.stocks.find((x) => x.symbol === btn.dataset.portBuy);
        const hold = d.holdings[stk.symbol] || { shares: 0, principal: 0 };
        openStockTradeModal(stk, hold, rpg.cash, onReload, 'buy');
      };
    });
    containerEl.querySelectorAll('[data-port-sell]').forEach((btn) => {
      btn.onclick = () => {
        const stk = d.stocks.find((x) => x.symbol === btn.dataset.portSell);
        const hold = d.holdings[stk.symbol] || { shares: 0, principal: 0 };
        openStockTradeModal(stk, hold, rpg.cash, onReload, 'sell');
      };
    });

    // ปุ่มลงทุน / เซ้งในโหมดรายการ
    containerEl.querySelectorAll('[data-buy-biz], [data-sell-biz]').forEach((btn) => {
      btn.onclick = () => {
        const code = btn.dataset.buyBiz || btn.dataset.sellBiz;
        const b = placedBusinesses.find((x) => x.code === code);
        if (b) openBusinessSpotModal(b);
      };
    });
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}

function buildOhlcCandles(stock, historyRows) {
  const rows = (historyRows || []).filter((h) => h.symbol === stock.symbol);
  const points = rows.map((r) => ({
    price: Number(r.price),
    label: new Date(r.recorded_at).toLocaleString('th-TH', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
    })
  }));

  const curP = Number(stock.current_price || 0);
  const prevP = Number(stock.prev_price || curP);

  if (points.length === 0) {
    points.push({ price: prevP, label: 'เปิดตลาด' });
  }
  if (points.length === 1 && prevP && prevP !== curP) {
    points.unshift({ price: prevP, label: 'รอบก่อนหน้า' });
  } else if (Math.abs(points[points.length - 1].price - curP) > 0.001) {
    points.push({ price: curP, label: 'ล่าสุด' });
  }

  const hashSeed = (str) => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 1000) / 1000;
  };

  return points.map((pt, idx) => {
    const open = idx === 0 ? prevP : points[idx - 1].price;
    const close = pt.price;
    const body = Math.abs(close - open);
    const baseVol = Math.max(close * 0.014, body * 0.45, 0.5);
    const s1 = hashSeed(`${stock.symbol}_${idx}_h`);
    const s2 = hashSeed(`${stock.symbol}_${idx}_l`);
    const high = Number((Math.max(open, close) + baseVol * (0.25 + s1 * 0.75)).toFixed(2));
    const low = Number(Math.max(1, Math.min(open, close) - baseVol * (0.25 + s2 * 0.75)).toFixed(2));

    const sliceStart = Math.max(0, idx - 2);
    const maSlice = points.slice(sliceStart, idx + 1);
    const ma = Number((maSlice.reduce((a, x) => a + x.price, 0) / maSlice.length).toFixed(2));

    return { label: pt.label, open, high, low, close, ma };
  });
}

function createProStockPlugin(candles, currentPrice, prevPrice, isCandleMode) {
  return {
    id: 'proStockOverlay',
    beforeDatasetsDraw(chart) {
      if (!isCandleMode) return;
      const { ctx, scales: { y } } = chart;
      const meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data) return;

      ctx.save();
      meta.data.forEach((barEl, idx) => {
        const c = candles[idx];
        if (!c || !barEl) return;
        const x = barEl.x;
        const yHigh = y.getPixelForValue(c.high);
        const yLow = y.getPixelForValue(c.low);
        const yOpen = y.getPixelForValue(c.open);
        const yClose = y.getPixelForValue(c.close);
        const isUp = c.close >= c.open;
        const color = isUp ? '#10b981' : '#ef4444';

        // วาดไส้เทียน (Wick) บน-ล่าง
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x, yHigh);
        ctx.lineTo(x, yLow);
        ctx.stroke();

        // กรณีราคาเปิด = ราคาปิด (Doji) วาดขีดแนวนอนให้เห็นชัด
        if (Math.abs(yClose - yOpen) < 2) {
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(x - 7, yClose);
          ctx.lineTo(x + 7, yClose);
          ctx.stroke();
        }
      });
      ctx.restore();
    },
    afterDatasetsDraw(chart) {
      const { ctx, chartArea, scales: { y } } = chart;
      if (!chartArea || !y) return;

      ctx.save();
      // 1. เส้นประราคาปิดรอบก่อน (Prev Close Reference)
      if (prevPrice > 0) {
        const yPrev = y.getPixelForValue(prevPrice);
        if (yPrev >= chartArea.top && yPrev <= chartArea.bottom) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(chartArea.left, yPrev);
          ctx.lineTo(chartArea.right, yPrev);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // 2. เส้นประราคาปัจจุบัน + ป้ายราคาติดแกนขวาแบบ TradingView
      const yCur = y.getPixelForValue(currentPrice);
      if (yCur >= chartArea.top && yCur <= chartArea.bottom) {
        const isUp = currentPrice >= prevPrice;
        const tagColor = isUp ? '#10b981' : '#ef4444';
        ctx.strokeStyle = tagColor;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(chartArea.left, yCur);
        ctx.lineTo(chartArea.right, yCur);
        ctx.stroke();
        ctx.setLineDash([]);

        const tagText = currentPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        ctx.font = '600 10px Poppins, sans-serif';
        const tw = ctx.measureText(tagText).width + 10;
        const boxX = Math.min(chartArea.right + 4, chart.width - tw - 2);
        const boxY = yCur - 9;
        ctx.fillStyle = tagColor;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(boxX, boxY, tw, 18, 4);
        else ctx.rect(boxX, boxY, tw, 18);
        ctx.fill();
        ctx.fillStyle = '#041014';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, boxX + 5, yCur);
      }

      // 3. Crosshair เส้นเล็งตอนชี้เมาส์
      const active = chart.tooltip?.getActiveElements?.() || [];
      if (active.length > 0 && active[0].element) {
        const pt = active[0].element;
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(pt.x, chartArea.top);
        ctx.lineTo(pt.x, chartArea.bottom);
        ctx.moveTo(chartArea.left, pt.y);
        ctx.lineTo(chartArea.right, pt.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  };
}

export function renderProStockBoard(mountEl, { stocks = [], stockHistory = [], onTradeSymbol = null } = {}) {
  if (!mountEl || stocks.length === 0) {
    if (mountEl) mountEl.innerHTML = '<p style="color:var(--text-muted); text-align:center;">ยังไม่มีข้อมูลหลักทรัพย์</p>';
    return;
  }

  let selectedSym = stocks[0].symbol;
  let viewMode = 'candle'; // 'candle' | 'area' | 'all'
  const canvasId = `pro_stk_cv_${Math.random().toString(36).slice(2, 8)}`;

  const renderTerminal = () => {
    const stk = stocks.find((s) => s.symbol === selectedSym) || stocks[0];
    const curP = Number(stk.current_price || 0);
    const prevP = Number(stk.prev_price || curP);
    const diff = curP - prevP;
    const chPct = prevP > 0 ? ((diff / prevP) * 100) : Number(stk.change_pct || 0);
    const isUp = diff >= 0;
    const trendClr = isUp ? '#10b981' : '#ef4444';

    const candles = buildOhlcCandles(stk, stockHistory);
    const lastC = candles[candles.length - 1] || { open: prevP, high: curP, low: curP, close: curP, ma: curP };

    mountEl.innerHTML = `
      <div class="stock-term-wrap">
        <!-- แถบเลือกหุ้น 8 ตัว -->
        <div class="stock-pill-bar">
          ${stocks.map((s) => {
            const pct = Number(s.change_pct || 0);
            const up = pct >= 0;
            const act = s.symbol === selectedSym && viewMode !== 'all';
            return `
              <button type="button" class="stock-pill-btn ${act ? 'active' : ''}" data-pick-sym="${s.symbol}">
                <span class="font-num" style="font-weight:700;">${s.symbol}</span>
                <span class="font-num" style="font-size:0.7rem; color:${up ? '#10b981' : '#ef4444'};">${up ? '+' : ''}${pct}%</span>
              </button>
            `;
          }).join('')}
        </div>

        <!-- หัวกระดานราคาจริง & ปุ่มสลับโหมดกราฟ -->
        <div class="stock-term-head">
          <div>
            ${viewMode === 'all' ? `
              <div style="font-size:1rem; font-weight:700; color:#fff;">เปรียบเทียบแนวโน้มราคาหุ้นทั้ง 8 ตัว</div>
              <div style="font-size:0.76rem; color:var(--text-secondary);">คลิกที่ชื่อหุ้นด้านบนเพื่อเจาะดูกราฟแท่งเทียนรายตัว</div>
            ` : `
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <b style="font-size:1.02rem; color:#fff;">${stk.name}</b>
                <span class="badge-arcane badge-cyan font-num">${stk.symbol}</span>
                <span class="badge-arcane badge-violet" style="font-size:0.68rem;">${stk.market_type} · เสี่ยง${stk.risk_level}</span>
              </div>
              <div class="font-num" style="display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; margin-top:4px;">
                <span style="font-size:1.55rem; font-weight:800; color:#fff;">${curP.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MTB</span>
                <span style="font-size:0.88rem; font-weight:700; color:${trendClr};">
                  ${isUp ? '+' : ''}${diff.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MTB (${isUp ? '+' : ''}${chPct.toFixed(2)}%)
                </span>
              </div>
            `}
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <div class="stock-mode-group">
              <button type="button" class="stock-mode-btn ${viewMode === 'candle' ? 'active' : ''}" data-stk-mode="candle">${iconHtml('candlestick-chart', 14)} แท่งเทียน</button>
              <button type="button" class="stock-mode-btn ${viewMode === 'area' ? 'active' : ''}" data-stk-mode="area">${iconHtml('area-chart', 14)} พื้นที่</button>
              <button type="button" class="stock-mode-btn ${viewMode === 'all' ? 'active' : ''}" data-stk-mode="all">${iconHtml('activity', 14)} เทียบ 8 ตัว</button>
            </div>
            ${onTradeSymbol && viewMode !== 'all' ? `
              <button type="button" class="btn-arcane" style="padding:7px 14px; font-size:0.78rem;" id="btn-term-trade-now">
                ${iconHtml('arrow-left-right', 14)} เทรด ${stk.symbol}
              </button>
            ` : ''}
          </div>
        </div>

        ${viewMode !== 'all' ? `
          <div class="stock-ohlc-bar font-num">
            <span>เปิด (O): <b>${lastC.open.toLocaleString()} MTB</b></span>
            <span>สูงสุด (H): <b style="color:#10b981;">${lastC.high.toLocaleString()} MTB</b></span>
            <span>ต่ำสุด (L): <b style="color:#ef4444;">${lastC.low.toLocaleString()} MTB</b></span>
            <span>ปิด (C): <b style="color:#fff;">${lastC.close.toLocaleString()} MTB</b></span>
            <span>MA(3): <b style="color:#f59e0b;">${lastC.ma.toLocaleString()} MTB</b></span>
          </div>
        ` : ''}

        <div style="${viewMode === 'all' ? 'overflow-x:auto;' : ''}">
          <div class="stock-chart-canvas-wrap" style="${viewMode === 'all' ? 'min-width:520px;' : 'width:100%;'} position:relative;">
            <canvas id="${canvasId}"></canvas>
          </div>
        </div>

        ${viewMode !== 'all' && candles.length <= 2 ? `
          <div style="font-size:0.72rem; color:var(--text-muted); margin-top:6px; text-align:center;">
            แท่งเทียนจะสะสมเพิ่มขึ้นอัตโนมัติทุกวันพุธ & วันอาทิตย์ (หรือเมื่อมีการปรับราคาหุ้น)
          </div>
        ` : ''}
      </div>
    `;
    refreshIcons();

    if (viewMode === 'all') {
      draw8StockChart(canvasId, stocks, stockHistory);
    } else {
      if (stockChartInst) stockChartInst.destroy();
      const canvas = document.getElementById(canvasId);
      const ctx = canvas.getContext('2d');
      const minLow = Math.min(...candles.map((c) => c.low), prevP || curP);
      const maxHigh = Math.max(...candles.map((c) => c.high), prevP || curP);
      const pad = Math.max(1, (maxHigh - minLow) * 0.16);
      const yMin = Math.max(0, Number((minLow - pad).toFixed(2)));
      const yMax = Number((maxHigh + pad).toFixed(2));
      const yAxisConfig = {
        position: 'right',
        beginAtZero: false,
        min: yMin,
        max: yMax,
        afterFit: (axis) => { axis.width = Math.max(axis.width, 62); },
        ticks: {
          color: '#cbd5e1',
          font: { size: 10 },
          maxTicksLimit: 6,
          callback: (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 })
        },
        grid: { color: 'rgba(255,255,255,0.06)' }
      };

      if (viewMode === 'candle') {
        stockChartInst = new Chart(canvas, {
          type: 'bar',
          data: {
            labels: candles.map((c) => c.label),
            datasets: [
              {
                label: `${stk.symbol} OHLC`,
                data: candles.map((c) => [Math.min(c.open, c.close), Math.max(c.open, c.close)]),
                backgroundColor: candles.map((c) => (c.close >= c.open ? 'rgba(16, 185, 129, 0.9)' : 'rgba(239, 68, 68, 0.9)')),
                borderColor: candles.map((c) => (c.close >= c.open ? '#34d399' : '#f87171')),
                borderWidth: 1,
                borderSkipped: false,
                barPercentage: 0.52,
                categoryPercentage: 0.76,
                maxBarThickness: 32,
                order: 2
              },
              {
                type: 'line',
                label: 'MA(3)',
                data: candles.map((c) => c.ma),
                borderColor: '#f59e0b',
                borderWidth: 1.8,
                tension: 0.3,
                pointRadius: 0,
                pointHoverRadius: 4,
                order: 1
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 4 } },
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: { display: false },
              tooltip: {
                backgroundColor: 'rgba(11, 16, 27, 0.95)',
                borderColor: 'rgba(45, 212, 191, 0.45)',
                borderWidth: 1,
                callbacks: {
                  label(context) {
                    if (context.datasetIndex === 0) {
                      const c = candles[context.dataIndex];
                      return [
                        `เปิด (O): ${c.open.toLocaleString()} MTB`,
                        `สูงสุด (H): ${c.high.toLocaleString()} MTB`,
                        `ต่ำสุด (L): ${c.low.toLocaleString()} MTB`,
                        `ปิด (C): ${c.close.toLocaleString()} MTB`
                      ];
                    }
                    return `MA(3): ${Number(context.parsed.y).toLocaleString()} MTB`;
                  }
                }
              }
            },
            scales: {
              x: { ticks: { color: '#94a3b8', maxTicksLimit: 5, font: { size: 9 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
              y: yAxisConfig
            }
          },
          plugins: [createProStockPlugin(candles, curP, prevP, true)]
        });
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, 260);
        grad.addColorStop(0, isUp ? 'rgba(16, 185, 129, 0.38)' : 'rgba(239, 68, 68, 0.38)');
        grad.addColorStop(1, isUp ? 'rgba(16, 185, 129, 0.0)' : 'rgba(239, 68, 68, 0.0)');

        stockChartInst = new Chart(canvas, {
          type: 'line',
          data: {
            labels: candles.map((c) => c.label),
            datasets: [{
              label: stk.symbol,
              data: candles.map((c) => c.close),
              borderColor: trendClr,
              backgroundColor: grad,
              borderWidth: 2.4,
              tension: 0.25,
              fill: true,
              pointRadius: 2.5,
              pointHoverRadius: 5,
              pointBackgroundColor: trendClr
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 4 } },
            interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: '#94a3b8', maxTicksLimit: 5, font: { size: 9 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
              y: yAxisConfig
            }
          },
          plugins: [createProStockPlugin(candles, curP, prevP, false)]
        });
      }
    }

    mountEl.querySelectorAll('[data-pick-sym]').forEach((b) => {
      b.onclick = () => {
        selectedSym = b.dataset.pickSym;
        if (viewMode === 'all') viewMode = 'candle';
        renderTerminal();
      };
    });
    mountEl.querySelectorAll('[data-stk-mode]').forEach((b) => {
      b.onclick = () => {
        viewMode = b.dataset.stkMode;
        renderTerminal();
      };
    });
    const tradeNowBtn = document.getElementById('btn-term-trade-now');
    if (tradeNowBtn && onTradeSymbol) {
      tradeNowBtn.onclick = () => onTradeSymbol(selectedSym);
    }
  };

  renderTerminal();
}

export function draw8StockChart(canvasId, stocks, historyRows) {
  if (stockChartInst) stockChartInst.destroy();
  const canvas = document.getElementById(canvasId);
  if (!canvas || !historyRows || historyRows.length === 0) return;

  const times = [...new Set(historyRows.map((h) => new Date(h.recorded_at).toLocaleString('th-TH', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })))];
  const palette = ['#2dd4bf', '#f59e0b', '#8b5cf6', '#38bdf8', '#10b981', '#ec4899', '#eab308', '#ef4444'];

  const datasets = stocks.map((s, idx) => {
    const mapTimePrice = {};
    historyRows.filter((h) => h.symbol === s.symbol).forEach((h) => {
      const t = new Date(h.recorded_at).toLocaleString('th-TH', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
      mapTimePrice[t] = Number(h.price);
    });
    let lastVal = null;
    const points = times.map((t) => {
      if (mapTimePrice[t] !== undefined) lastVal = mapTimePrice[t];
      return lastVal;
    });
    return {
      label: s.symbol,
      data: points,
      borderColor: palette[idx % palette.length],
      borderWidth: 2,
      tension: 0.28,
      pointRadius: 2
    };
  });

  stockChartInst = new Chart(canvas, {
    type: 'line',
    data: { labels: times, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { labels: { color: '#cbd5e1', boxWidth: 10, font: { size: 10 } } } },
      scales: {
        x: { ticks: { color: '#94a3b8', maxTicksLimit: 6, font: { size: 9 } }, grid: { color: 'rgba(255,255,255,0.05)' } },
        y: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.06)' } }
      }
    }
  });
}

async function openStockTradeModal(stk, hold, cash, onReload, defaultAction = 'buy') {
  const sharesOwned = Number(hold.shares || 0);
  const price = Number(stk.current_price);
  const avgCost = sharesOwned > 0 ? Number(hold.principal) / sharesOwned : 0;
  const initAct = defaultAction === 'sell' && sharesOwned > 0 ? 'sell' : 'buy';

  const r = await Swal.fire({
    title: `ซื้อ-ขาย: ${stk.name} (${stk.symbol})`,
    html: `
      <div style="font-size:0.85rem; margin-bottom:10px;">ราคาปัจจุบัน: <b class="font-num" style="color:#2dd4bf;">${price.toLocaleString()} MTB</b> | มีในพอร์ต: <b class="font-num" style="color:#fcd34d;">${sharesOwned.toFixed(4)} หน่วย</b></div>
      <select id="tr-act" class="dungeon-input" style="margin-bottom:10px;">
        <option value="buy" ${initAct === 'buy' ? 'selected' : ''}>ซื้อ (BUY)</option>
        <option value="sell" ${sharesOwned <= 0 ? 'disabled' : ''} ${initAct === 'sell' ? 'selected' : ''}>ขาย (SELL)</option>
      </select>
      <select id="tr-mode" class="dungeon-input" style="margin-bottom:10px;">
        <option value="money" ${initAct === 'buy' ? 'selected' : ''}>ระบุเป็นจำนวนเงิน (MTB)</option>
        <option value="shares" ${initAct === 'sell' ? 'selected' : ''}>ระบุเป็นจำนวนหน่วย</option>
      </select>
      <input type="number" id="tr-val" class="dungeon-input font-num" placeholder="ระบุจำนวน..." step="any" />
      <div id="tr-quick-sell-wrap" style="display:${initAct === 'sell' ? 'flex' : 'none'}; justify-content:flex-end; gap:6px; margin-top:8px;">
        <button type="button" class="btn-ghost" id="btn-tr-sell-half" style="padding:4px 10px; font-size:0.74rem;">ขาย 50%</button>
        <button type="button" class="btn-danger-outline" id="btn-tr-sell-all" style="padding:4px 10px; font-size:0.74rem;">ขายทั้งหมด (${sharesOwned.toFixed(4)} หน่วย)</button>
      </div>
      <div id="tr-preview" style="font-size:0.8rem; color:#fcd34d; margin-top:8px; min-height:20px;"></div>
    `,
    showCancelButton: true,
    confirmButtonText: 'ส่งคำสั่งเทรด (2 พลังงาน)',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => {
      const actEl = document.getElementById('tr-act');
      const modeEl = document.getElementById('tr-mode');
      const valEl = document.getElementById('tr-val');
      const prevEl = document.getElementById('tr-preview');
      const quickWrap = document.getElementById('tr-quick-sell-wrap');

      const updatePrev = () => {
        quickWrap.style.display = actEl.value === 'sell' && sharesOwned > 0 ? 'flex' : 'none';
        const v = Number(valEl.value) || 0;
        if (v <= 0) { prevEl.innerHTML = ''; return; }
        if (actEl.value === 'buy') {
          if (modeEl.value === 'money') prevEl.innerHTML = `จะได้ประมาณ <b>${(v / price).toFixed(4)} หน่วย</b> (เงินสดมี ${Number(cash).toLocaleString()} MTB)`;
          else prevEl.innerHTML = `ต้องชำระ <b>${(v * price).toLocaleString()} MTB</b>`;
        } else {
          const sh = modeEl.value === 'shares' ? v : v / price;
          const gross = sh * price;
          const profit = gross - (sh * avgCost);
          const tax = profit > 0 ? profit * 0.05 : 0;
          prevEl.innerHTML = `ขาย ${sh.toFixed(4)} หน่วย ➔ รับสุทธิ <b>${(gross - tax).toLocaleString()} MTB</b> ${tax > 0 ? `(หักภาษีกำไร 5% = ${tax.toFixed(2)} MTB)` : ''}`;
        }
      };

      document.getElementById('btn-tr-sell-half').onclick = () => {
        modeEl.value = 'shares';
        modeEl.dispatchEvent(new Event('change', { bubbles: true }));
        valEl.value = String(Math.floor((sharesOwned / 2) * 10000) / 10000);
        updatePrev();
      };

      document.getElementById('btn-tr-sell-all').onclick = () => {
        modeEl.value = 'shares';
        modeEl.dispatchEvent(new Event('change', { bubbles: true }));
        valEl.value = String(hold.shares);
        updatePrev();
      };

      [actEl, modeEl, valEl].forEach((el) => {
        el.addEventListener('input', updatePrev);
        el.addEventListener('change', updatePrev);
      });
      updatePrev();
    },
    preConfirm: () => {
      const act = document.getElementById('tr-act').value;
      const mode = document.getElementById('tr-mode').value;
      const v = Number(document.getElementById('tr-val').value);
      if (!v || v <= 0) { Swal.showValidationMessage('ระบุจำนวนให้ถูกต้อง'); return false; }
      if (act === 'buy') {
        return mode === 'money' ? { symbol: stk.symbol, action: 'buy', money: v } : { symbol: stk.symbol, action: 'buy', shares: v };
      } else {
        const sh = mode === 'shares' ? v : v / price;
        return { symbol: stk.symbol, action: 'sell', shares: sh };
      }
    }
  });

  if (!r.isConfirmed) return;
  document.getElementById('global-loader').style.display = 'flex';
  try {
    const out = await doTradeStock(r.value);
    document.getElementById('global-loader').style.display = 'none';
    await Swal.fire('สำเร็จ', out.message, 'success');
    onReload();
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ทำรายการไม่สำเร็จ', err.message, 'error');
  }
}

function runBizCall(fn, onReload) {
  return runActionWithFeedback(fn, onReload, { errTitle: 'ไม่สำเร็จ' });
}