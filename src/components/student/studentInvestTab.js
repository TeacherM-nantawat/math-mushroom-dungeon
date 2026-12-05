import Chart from 'chart.js/auto';
import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getInvestBundle, doTradeStock, doTradeBusiness } from '../../services/financeService.js';

let stockChartInst = null;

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

    const bizCatalogHtml = d.businesses.map((b) => {
      const owned = d.myBusinesses[b.code] || 0;
      const isMax = owned >= b.max_branches;
      const canBuy = !isMax && Number(rpg.cash) >= Number(b.price) && Number(rpg.energy) >= 3;
      const roi = (Number(b.price) / Number(b.weekly_income)).toFixed(1);
      return `
        <div style="background:rgba(7,10,16,0.65); border:1px solid var(--border-subtle); border-radius:12px; padding:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <b style="color:#fff; font-size:0.95rem;">${b.name}</b>
            <span class="badge-arcane ${isMax ? 'badge-danger' : 'badge-cyan'} font-num">สาขา ${owned}/${b.max_branches}</span>
          </div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin:4px 0 8px;">${b.description}</p>
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div class="font-num" style="font-size:0.8rem;">
              <span style="color:#10b981;">รับ +฿${fmt(b.weekly_income)}/wk</span> &bull; <span style="color:#fcd34d;">คืนทุน ~${roi} wk</span>
            </div>
            <button class="btn-gold" style="padding:6px 14px; font-size:0.78rem;" ${!canBuy ? 'disabled' : ''} data-buy-biz="${b.code}" data-name="${b.name}" data-price="${b.price}">
              ลงทุน ฿${fmt(b.price)} (3${iconHtml('zap', 13)})
            </button>
          </div>
        </div>
      `;
    }).join('');

    const ownedBizHtml = d.businesses
      .filter((b) => (d.myBusinesses[b.code] || 0) > 0)
      .map((b) => {
        const cnt = d.myBusinesses[b.code];
        const sellVal = Math.floor(Number(b.price) * 0.8);
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:rgba(7,10,16,0.65); border:1px solid var(--border-gold); border-radius:12px; padding:12px;">
            <div>
              <b style="color:#fff;">${b.name} (${cnt} สาขา)</b>
              <div class="font-num" style="font-size:0.78rem; color:#10b981;">รายได้รวม +฿${fmt(cnt * Number(b.weekly_income))} / สัปดาห์</div>
            </div>
            <button class="btn-danger-outline" data-sell-biz="${b.code}" data-name="${b.name}" data-sell="${sellVal}">
              เซ้ง 1 สาขา (+฿${fmt(sellVal)} | 1${iconHtml('zap', 13)})
            </button>
          </div>
        `;
      }).join('');

    containerEl.innerHTML = `
      <div class="fade-in">
        <div class="portal-tabs" style="max-width:420px; margin:0 auto 16px;">
          <button class="portal-tab active" id="subtab-stock">${iconHtml('trending-up', 15)} ตลาดหุ้น (8 ตัว)</button>
          <button class="portal-tab" id="subtab-biz">${iconHtml('store', 15)} ธุรกิจส่วนตัว</button>
        </div>

        <!-- ส่วนที่ 1: ตลาดหุ้น -->
        <div id="invest-stock-pane">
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

        <!-- ส่วนที่ 2: ธุรกิจส่วนตัว -->
        <div id="invest-biz-pane" style="display:none;">
          <div class="dungeon-panel dungeon-panel-gold" style="margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <div style="font-size:0.75rem; color:var(--text-secondary);">รายได้ Passive ทุกวันศุกร์ 17:00 น.</div>
              <div class="font-num" style="font-size:1.35rem; font-weight:700; color:#10b981;">+฿${fmt(totalPassive)} / สัปดาห์</div>
            </div>
            <div class="font-num" style="text-align:right;">
              <div style="font-size:0.75rem; color:var(--text-secondary);">เงินสดพร้อมลงทุน</div>
              <b style="color:var(--spore-cyan); font-size:1.1rem;">฿${fmt(rpg.cash)}</b>
            </div>
          </div>

          <div class="dungeon-panel" style="margin-bottom:16px;">
            <h4 style="font-size:0.95rem; color:var(--spore-cyan); margin-bottom:10px;">แฟรนไชส์ที่เปิดให้ลงทุน</h4>
            <div style="display:grid; gap:10px;">${bizCatalogHtml || '<p style="color:var(--text-muted);">ยังไม่มีธุรกิจเปิดขาย</p>'}</div>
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
      btnStock.classList.add('active'); btnBiz.classList.remove('active');
      document.getElementById('invest-stock-pane').style.display = 'block';
      document.getElementById('invest-biz-pane').style.display = 'none';
    };
    btnBiz.onclick = () => {
      btnBiz.classList.add('active'); btnStock.classList.remove('active');
      document.getElementById('invest-stock-pane').style.display = 'none';
      document.getElementById('invest-biz-pane').style.display = 'block';
    };

    // วาดกราฟหุ้น 8 ตัว
    draw8StockChart('stu8StockChart', d.stocks, d.stockHistory);

    // ปุ่ม TRADE
    containerEl.querySelectorAll('[data-trade-sym]').forEach((btn) => {
      btn.onclick = () => {
        const stk = d.stocks.find((x) => x.symbol === btn.dataset.tradeSym);
        const hold = d.holdings[stk.symbol] || { shares: 0, principal: 0 };
        openStockTradeModal(stk, hold, rpg.cash, onReload);
      };
    });

    // ปุ่มซื้อ/เซ้งธุรกิจ
    containerEl.querySelectorAll('[data-buy-biz]').forEach((btn) => {
      btn.onclick = async () => {
        const conf = await Swal.fire({
          title: `ลงทุนธุรกิจ: ${btn.dataset.name}`,
          text: `ใช้เงินสด ฿${fmt(btn.dataset.price)} และพลังงาน 3 หน่วย`,
          showCancelButton: true,
          confirmButtonText: 'ลงทุนเลย',
          confirmButtonColor: '#2dd4bf'
        });
        if (!conf.isConfirmed) return;
        await runBizCall(() => doTradeBusiness(btn.dataset.buyBiz, 'buy'), onReload);
      };
    });

    containerEl.querySelectorAll('[data-sell-biz]').forEach((btn) => {
      btn.onclick = async () => {
        const conf = await Swal.fire({
          icon: 'warning',
          title: `เซ้ง 1 สาขา: ${btn.dataset.name}`,
          text: `รับเงินคืน 80% (฿${fmt(btn.dataset.sell)}) และใช้พลังงาน 1 หน่วย`,
          showCancelButton: true,
          confirmButtonText: 'ยืนยันเซ้งกิจการ',
          confirmButtonColor: '#ef4444'
        });
        if (!conf.isConfirmed) return;
        await runBizCall(() => doTradeBusiness(btn.dataset.sellBiz, 'sell'), onReload);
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