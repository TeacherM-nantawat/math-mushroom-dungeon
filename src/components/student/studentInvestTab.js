import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getInvestBundle, doTradeStock, doTradeBusiness } from '../../services/financeService.js';

// หากครูวาดภาพแผนที่เมืองเอง สามารถนำลิงก์มาใส่ตรงนี้ได้ (รองรับ Google Drive; ถ้าปล่อยว่างจะแสดงแผนที่เมือง 4 โซนอัตโนมัติ)
export const TOWN_MAP_IMAGE_URL = '';

let stockChartInst = null;
let activeInvestSubTab = 'stock';
let bizViewMode = 'map'; // 'map' | 'list'
let mapZoom = 1;
let townAvatarPos = { x: 50, y: 50, flip: false };
let bizCart = [];

function formatShortBaht(n) {
  const v = Number(n || 0);
  if (v >= 1000000) return '฿' + (v / 1000000).toFixed(v % 1000000 === 0 ? 0 : 1) + 'M';
  if (v >= 1000) return '฿' + (v / 1000).toFixed(v % 1000 === 0 ? 0 : 1) + 'k';
  return '฿' + v.toLocaleString('en-US');
}

function getDriveFileId(url) {
  if (!url) return '';
  const clean = String(url).trim().replace(/^["']|["']$/g, '');
  if (clean.includes('/folders/')) return '';
  const match = clean.match(/\/d\/([a-zA-Z0-9_-]+)/) || clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return match && match[1] ? match[1] : '';
}

function normalizeBizPicUrl(url) {
  if (!url) return '';
  const clean = String(url).trim().replace(/^["']|["']$/g, '');
  const driveId = getDriveFileId(clean);
  if ((clean.includes('drive.google.com') || clean.includes('lh3.google') || clean.includes('drive.usercontent.google.com')) && driveId) {
    return `https://lh3.googleusercontent.com/d/${driveId}=w600`;
  }
  return clean;
}

function getBizFallbackUrl(url) {
  const driveId = getDriveFileId(url);
  return driveId ? `https://drive.google.com/thumbnail?id=${driveId}&sz=w600` : '';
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

    const stockRows = d.stocks.map((s) => {
      const ch = Number(s.change_pct || 0);
      const up = ch >= 0;
      return `
        <tr>
          <td>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <b style="color:#fff;">${s.name}</b> ${marketBadge(s.market_type)}
            </div>
            <div style="font-size:0.72rem; color:var(--text-secondary);">${s.symbol} &bull; ${s.sector} &bull; เสี่ยง: ${s.risk_level}</div>
          </td>
          <td class="font-num" style="font-weight:700; color:#fff;">฿${fmtDec(s.current_price)}</td>
          <td class="font-num" style="font-weight:600; color:${up ? '#10b981' : '#ef4444'};">${up ? '+' : ''}${ch}%</td>
          <td style="text-align:right;">
            <button class="btn-arcane" style="padding:6px 12px; font-size:0.78rem;" data-trade-sym="${s.symbol}">TRADE</button>
          </td>
        </tr>
      `;
    }).join('');

    const holdingsHtml = d.stocks
      .filter((s) => d.holdings[s.symbol] && Number(d.holdings[s.symbol].shares) > 0.0001)
      .map((s) => {
        const h = d.holdings[s.symbol];
        const val = Number(h.shares) * Number(s.current_price);
        const pl = val - Number(h.principal);
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:12px;">
            <div>
              <b style="color:#fff;">${s.name}</b>
              <div class="font-num" style="font-size:0.75rem; color:var(--text-secondary);">ถือครอง: ${fmtDec(h.shares)} หน่วย &bull; ทุน: ฿${fmt(h.principal)}</div>
            </div>
            <div class="font-num" style="text-align:right;">
              <div style="font-weight:700; color:var(--arcane-gold-light);">฿${fmtDec(val)}</div>
              <div style="font-size:0.78rem; color:${pl >= 0 ? '#10b981' : '#ef4444'};">${pl >= 0 ? '+' : ''}฿${fmtDec(pl)}</div>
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
      const remBranches = Math.max(0, Number(b.max_branches) - owned);
      const isMax = remBranches <= 0;
      const canBuy = !isMax && Number(rpg.cash) >= Number(b.price) && Number(rpg.energy) >= 3;
      const roi = Number(b.weekly_income) > 0 ? (Number(b.price) / Number(b.weekly_income)).toFixed(1) : '-';
      const bizImg = normalizeBizPicUrl(b.pic_url);
      const bizFallback = getBizFallbackUrl(b.pic_url);
      return `
        <div style="background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:14px; display:flex; gap:12px; align-items:flex-start; flex-wrap:wrap;">
          ${renderBizThumb(b, bizImg, bizFallback, 74)}
          <div style="flex:1; min-width:200px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <div>
                <b style="color:#fff; font-size:0.95rem;">${b.name}</b>
                <span class="badge-arcane badge-violet" style="margin-left:6px; font-size:0.66rem;">${b.zoneLabel}</span>
              </div>
              <span class="badge-arcane ${isMax ? 'badge-danger' : 'badge-cyan'} font-num">สาขา ${owned}/${b.max_branches}</span>
            </div>
            <p style="font-size:0.78rem; color:var(--text-secondary); margin:4px 0 8px;">${b.description || '-'}</p>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <div class="font-num" style="font-size:0.8rem;">
                <span style="color:#10b981;">รับ +฿${fmt(b.weekly_income)}/wk</span> &bull; <span style="color:#fcd34d;">คืนทุน ~${roi} wk</span>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="btn-ghost" style="padding:6px 11px; font-size:0.76rem;" ${isMax ? 'disabled' : ''} data-add-cart-biz="${b.code}">
                  ${iconHtml('shopping-cart', 13)} + ตะกร้า
                </button>
                <button class="btn-gold" style="padding:6px 14px; font-size:0.78rem;" ${!canBuy ? 'disabled' : ''} data-buy-biz="${b.code}">
                  ลงทุน ฿${fmt(b.price)} (3${iconHtml('zap', 13)})
                </button>
              </div>
            </div>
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
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:rgba(7,10,16,0.65); border:1px solid var(--border-gold); border-radius:12px; padding:12px;">
            <div style="display:flex; align-items:center; gap:12px;">
              ${renderBizThumb(b, bizImg, bizFallback, 60)}
              <div>
                <b style="color:#fff;">${b.name} (${cnt} สาขา)</b>
                <div class="font-num" style="font-size:0.78rem; color:#10b981;">รายได้รวม +฿${fmt(cnt * Number(b.weekly_income))} / สัปดาห์</div>
              </div>
            </div>
            <button class="btn-danger-outline" data-sell-biz="${b.code}">
              เซ้งกิจการ (+฿${fmt(sellVal)}/สาขา | 1${iconHtml('zap', 13)})
            </button>
          </div>
        `;
      }).join('');

    containerEl.innerHTML = `
      <div class="fade-in">
        <div class="portal-tabs" style="max-width:420px; margin:0 auto 16px;">
          <button class="portal-tab ${activeInvestSubTab === 'stock' ? 'active' : ''}" id="subtab-stock">${iconHtml('trending-up', 15)} ตลาดหุ้น (8 ตัว)</button>
          <button class="portal-tab ${activeInvestSubTab === 'biz' ? 'active' : ''}" id="subtab-biz">${iconHtml('store', 15)} ธุรกิจส่วนตัว</button>
        </div>

        <!-- ส่วนที่ 1: ตลาดหุ้น -->
        <div id="invest-stock-pane" style="display:${activeInvestSubTab === 'stock' ? 'block' : 'none'};">
          <div class="dungeon-panel" style="margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <div style="font-size:0.78rem; color:var(--text-secondary);">เงินสดพร้อมลงทุน &bull; ราคาหุ้นปรับอัตโนมัติทุก <b>วันพุธ & วันอาทิตย์</b></div>
              <div style="font-size:0.75rem; color:#fcd34d;">เทรดซื้อ/ขายใช้ 2 พลังงาน &bull; ขายมีกำไรหักภาษี 5% เข้ากองทุนห้อง</div>
            </div>
            <div class="font-num" style="font-size:1.35rem; font-weight:700; color:var(--spore-cyan);">฿${fmt(rpg.cash)}</div>
          </div>

          <div class="dungeon-panel" style="margin-bottom:16px;">
            <h4 style="font-size:0.95rem; color:#fff; margin-bottom:10px;">แนวโน้มราคาหุ้นทั้ง 8 ตัว</h4>
            <div style="overflow-x:auto; padding-bottom:8px;">
              <div style="height:230px; min-width:520px; position:relative;"><canvas id="stu8StockChart"></canvas></div>
            </div>
            <div style="overflow-x:auto; margin-top:12px;">
              <table class="dungeon-table">
                <thead><tr><th>หลักทรัพย์</th><th>ราคา</th><th>เปลี่ยนแปลง</th><th></th></tr></thead>
                <tbody>${stockRows}</tbody>
              </table>
            </div>
          </div>

          <div class="dungeon-panel">
            <h4 style="font-size:0.95rem; color:var(--arcane-gold-light); margin-bottom:10px;">พอร์ตการลงทุนของฉัน</h4>
            <div style="display:grid; gap:10px;">
              ${holdingsHtml || '<div style="text-align:center; padding:16px; color:var(--text-muted); border:1px dashed var(--border-subtle); border-radius:10px;">ยังไม่มีสินทรัพย์ในพอร์ต</div>'}
            </div>
          </div>
        </div>

        <!-- ส่วนที่ 2: ธุรกิจส่วนตัว (โหมดแผนที่เมือง <-> โหมดรายการ) -->
        <div id="invest-biz-pane" style="display:${activeInvestSubTab === 'biz' ? 'block' : 'none'};">
          <div class="dungeon-panel dungeon-panel-gold" style="margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <div style="font-size:0.75rem; color:var(--text-secondary);">รายได้ Passive ทุกวันศุกร์ 17:00 น.</div>
              <div class="font-num" style="font-size:1.35rem; font-weight:700; color:#10b981;">+฿${fmt(totalPassive)} / สัปดาห์</div>
            </div>
            <div class="font-num" style="text-align:right;">
              <div style="font-size:0.75rem; color:var(--text-secondary);">เงินสดพร้อมลงทุน &bull; พลังงาน ${rpg.energy}</div>
              <b style="color:var(--spore-cyan); font-size:1.1rem;">฿${fmt(rpg.cash)}</b>
            </div>
          </div>

          <!-- ตะกร้าลงทุนหลายที่พร้อมกัน -->
          <div id="biz-cart-panel" class="dungeon-panel" style="margin-bottom:16px; display:none; border-color:var(--border-gold);"></div>

          <!-- แถบสลับโหมดมุมมอง -->
          <div class="dungeon-panel" style="margin-bottom:16px;">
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
              <div class="town-map-legend">
                <span><i class="town-legend-dot" style="background:#f59e0b;"></i>กรอบทอง: ซื้อได้ทันที</span>
                <span><i class="town-legend-dot" style="background:#10b981;"></i>กรอบเขียว + ธง: เป็นเจ้าของแล้ว</span>
                <span><i class="town-legend-dot" style="background:#64748b;"></i>สีเทา: สาขาเต็ม / เงิน-พลังงานไม่พอ</span>
                <span style="color:var(--spore-cyan);">* จิ้มร้านบนแผนที่เพื่อเดินเข้าไปดูรายละเอียด</span>
              </div>

              <div class="town-map-viewport" id="town-map-viewport">
                <div class="town-map-canvas" id="town-map-canvas" style="width:${Math.round(1160 * mapZoom)}px; height:${Math.round(780 * mapZoom)}px;">
                  ${townBgUrl ? `<img src="${townBgUrl}" data-fallback="${townBgFallback}" referrerpolicy="no-referrer" class="town-map-custom-bg" onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';}" />` : ''}

                  <!-- ถนนเชื่อม 4 โซนและวงเวียนเห็ดกลางเมือง -->
                  <svg class="town-roads-svg" viewBox="0 0 1160 780" preserveAspectRatio="none">
                    <rect x="24" y="24" width="1112" height="732" rx="28" stroke="#1e293b" stroke-width="22" fill="none"/>
                    <line x1="580" y1="24" x2="580" y2="756" stroke="#334155" stroke-width="36" stroke-linecap="round"/>
                    <line x1="24" y1="390" x2="1136" y2="390" stroke="#334155" stroke-width="36" stroke-linecap="round"/>
                    <line x1="580" y1="24" x2="580" y2="756" stroke="rgba(45,212,191,0.4)" stroke-width="2" stroke-dasharray="12 12"/>
                    <line x1="24" y1="390" x2="1136" y2="390" stroke="rgba(245,158,11,0.4)" stroke-width="2" stroke-dasharray="12 12"/>
                    <circle cx="580" cy="390" r="46" fill="#0f172a" stroke="#2dd4bf" stroke-width="3"/>
                    <circle cx="580" cy="390" r="24" fill="rgba(45,212,191,0.18)" stroke="#f59e0b" stroke-width="2"/>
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
              <div style="display:grid; gap:10px;">${bizCatalogHtml || '<p style="color:var(--text-muted);">ยังไม่มีธุรกิจเปิดขาย</p>'}</div>
            </div>
          </div>

          <div class="dungeon-panel">
            <h4 style="font-size:0.95rem; color:var(--arcane-gold-light); margin-bottom:10px;">ธุรกิจที่คุณเป็นเจ้าของ</h4>
            <div style="display:grid; gap:10px;">${ownedBizHtml || '<div style="text-align:center; padding:16px; color:var(--text-muted); border:1px dashed var(--border-subtle); border-radius:10px;">ยังไม่มีธุรกิจส่วนตัว</div>'}</div>
          </div>
        </div>
      </div>
    `;

    refreshIcons();

    // ปุ่มสลับแท็บ หุ้น / ธุรกิจ
    const btnStock = document.getElementById('subtab-stock');
    const btnBiz = document.getElementById('subtab-biz');
    btnStock.onclick = () => {
      activeInvestSubTab = 'stock';
      btnStock.classList.add('active'); btnBiz.classList.remove('active');
      document.getElementById('invest-stock-pane').style.display = 'block';
      document.getElementById('invest-biz-pane').style.display = 'none';
    };
    btnBiz.onclick = () => {
      activeInvestSubTab = 'biz';
      btnBiz.classList.add('active'); btnStock.classList.remove('active');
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

    // ลากเลื่อนดูแผนที่ด้วยเมาส์บนคอมพิวเตอร์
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
      window.addEventListener('mousemove', (e) => {
        if (!isPanning) return;
        const dx = e.pageX - panStartX;
        const dy = e.pageY - panStartY;
        panMoved = Math.abs(dx) + Math.abs(dy);
        mapViewport.scrollLeft = panScrollL - dx;
        mapViewport.scrollTop = panScrollT - dy;
      });
      window.addEventListener('mouseup', () => { isPanning = false; });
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
              <div class="font-num" style="font-size:0.74rem; color:var(--text-secondary);">฿${fmt(subCost)} &bull; +฿${fmt(Number(b.weekly_income) * item.qty)}/wk</div>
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
          <span>รวมจ่าย: <b style="color:${enoughCash ? '#2dd4bf' : '#ef4444'};">฿${fmt(totalCost)}</b> &bull; ใช้พลังงาน: <b style="color:${enoughEnergy ? '#f59e0b' : '#ef4444'};">${totalEnergy}</b></span>
          <span style="color:#10b981;">รายได้เพิ่ม: <b>+฿${fmt(totalWeeklyGain)}/wk</b></span>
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
          html: `หักเงินสดรวม <b style="color:#2dd4bf;">฿${fmt(totalCost)}</b> และใช้พลังงาน <b style="color:#f59e0b;">${totalEnergy}</b> หน่วย`,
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
              <div class="stat-tile" style="padding:8px;"><span>ราคา/สาขา</span><b style="color:#fcd34d; font-size:0.95rem;">฿${fmt(unitPrice)}</b></div>
              <div class="stat-tile" style="padding:8px;"><span>รายได้/สัปดาห์</span><b style="color:#10b981; font-size:0.95rem;">+฿${fmt(b.weekly_income)}</b></div>
            </div>
            <div class="font-num" style="font-size:0.75rem; color:var(--text-secondary); margin-bottom:12px;">
              ระยะคืนทุน ~<b>${roi}</b> สัปดาห์ &bull; เงินสดของคุณ: <b style="color:var(--spore-cyan);">฿${fmt(rpg.cash)}</b> &bull; พลังงาน: <b style="color:#f59e0b;">${rpg.energy}</b>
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
                <label style="font-size:0.78rem; color:#fca5a5; display:block; margin-bottom:6px;">เซ้งกิจการคืน (รับ ฿${fmt(unitSell)}/สาขา | ใช้ 1 พลังงาน/สาขา):</label>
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
              buyPrev.innerHTML = `รวมจ่าย <b style="color:${okCash ? '#2dd4bf' : '#ef4444'};">฿${fmt(cost)}</b> &bull; พลังงาน <b style="color:${okEng ? '#f59e0b' : '#ef4444'};">${eng}</b>`;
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
              sellBtn.textContent = `เซ้ง ${q} สาขา (+฿${fmt(q * unitSell)})`;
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

    // วาดกราฟหุ้น 8 ตัว
    draw8StockChart('stu8StockChart', d.stocks, d.stockHistory);

    // ปุ่ม TRADE หุ้น
    containerEl.querySelectorAll('[data-trade-sym]').forEach((btn) => {
      btn.onclick = () => {
        const stk = d.stocks.find((x) => x.symbol === btn.dataset.tradeSym);
        const hold = d.holdings[stk.symbol] || { shares: 0, principal: 0 };
        openStockTradeModal(stk, hold, rpg.cash, onReload);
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

async function openStockTradeModal(stk, hold, cash, onReload) {
  const sharesOwned = Number(hold.shares || 0);
  const price = Number(stk.current_price);
  const avgCost = sharesOwned > 0 ? Number(hold.principal) / sharesOwned : 0;

  const r = await Swal.fire({
    title: `ซื้อ-ขาย: ${stk.name} (${stk.symbol})`,
    html: `
      <div style="font-size:0.85rem; margin-bottom:10px;">ราคาปัจจุบัน: <b class="font-num" style="color:#2dd4bf;">฿${price.toLocaleString()}</b> | มีในพอร์ต: <b class="font-num" style="color:#fcd34d;">${sharesOwned.toFixed(4)} หน่วย</b></div>
      <select id="tr-act" class="dungeon-input" style="margin-bottom:10px;">
        <option value="buy">ซื้อ (BUY)</option>
        <option value="sell" ${sharesOwned <= 0 ? 'disabled' : ''}>ขาย (SELL)</option>
      </select>
      <select id="tr-mode" class="dungeon-input" style="margin-bottom:10px;">
        <option value="money">ระบุเป็นจำนวนเงิน (฿)</option>
        <option value="shares">ระบุเป็นจำนวนหน่วย</option>
      </select>
      <input type="number" id="tr-val" class="dungeon-input font-num" placeholder="ระบุจำนวน..." step="any" />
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

      const updatePrev = () => {
        const v = Number(valEl.value) || 0;
        if (v <= 0) { prevEl.innerHTML = ''; return; }
        if (actEl.value === 'buy') {
          if (modeEl.value === 'money') prevEl.innerHTML = `จะได้ประมาณ <b>${(v / price).toFixed(4)} หน่วย</b> (เงินสดมี ฿${Number(cash).toLocaleString()})`;
          else prevEl.innerHTML = `ต้องชำระ <b>฿${(v * price).toLocaleString()}</b>`;
        } else {
          const sh = modeEl.value === 'shares' ? v : v / price;
          const gross = sh * price;
          const profit = gross - (sh * avgCost);
          const tax = profit > 0 ? profit * 0.05 : 0;
          prevEl.innerHTML = `ขาย ${sh.toFixed(4)} หน่วย ➔ รับสุทธิ <b>฿${(gross - tax).toLocaleString()}</b> ${tax > 0 ? `(หักภาษีกำไร 5% = ฿${tax.toFixed(2)})` : ''}`;
        }
      };
      [actEl, modeEl, valEl].forEach((el) => el.addEventListener('input', updatePrev));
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

async function runBizCall(fn, onReload) {
  document.getElementById('global-loader').style.display = 'flex';
  try {
    const out = await fn();
    document.getElementById('global-loader').style.display = 'none';
    await Swal.fire('สำเร็จ', out.message, 'success');
    onReload();
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ไม่สำเร็จ', err.message, 'error');
  }
}