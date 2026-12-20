import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  normalizeDriveImageUrl as normalizeEvPicUrl,
  getDriveFallbackUrl as getEvFallbackUrl
} from '../../lib/driveUtils.js';
import { supabase } from '../../lib/supabaseClient.js';
import {
  adminProcessLoan, adminUpdateWeek, adminPostNews, adminDeleteNews,
  adminRandomizeStocks, adminManualStockPrice, adminApplyGlobalEvent,
  adminLogAction, adminGetFateAndEventsBundle, adminSaveFateCard, adminDeleteFateCard,
  adminSaveGlobalEvent, adminDeleteGlobalEvent, adminResetGlobalEventUsage,
  adminCreateLottoPeriod, adminDeleteLottoPeriod, adminCloseLottoSales, adminAnnounceLotto,
  adminGetMarketBundle, adminGetLottoPeriods
} from '../../services/adminService.js';
import { renderProStockBoard } from '../student/studentInvestTab.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { withLoader } from '../../lib/uiHelpers.js';
import { fmt, runAdminCall } from './adminShared.js';

export function renderAdminBankTab(containerEl, bundle, reloadAdmin) {
  containerEl.innerHTML = `
    <div class="dungeon-panel tavern-ornate fade-in">
      <h3 style="color:var(--spore-cyan); margin-bottom:14px; display:flex; align-items:center; gap:8px;">
        <span class="adm-ico-badge is-cyan">${iconHtml('landmark', 18)}</span>
        <span>คำขอกู้เงินที่ผู้ค้ำอนุมัติแล้ว (${bundle.pendingLoans.length})</span>
      </h3>
      <div style="overflow-x:auto;">
        <table class="dungeon-table adm-rtable">
          <thead><tr><th>Ref</th><th>ผู้กู้</th><th>ผู้ค้ำประกัน</th><th>ยอดกู้ / ผ่อน</th><th>พิจารณา</th></tr></thead>
          <tbody>
            ${bundle.pendingLoans.length === 0 ? '<tr><td colspan="5" class="adm-td-empty" style="text-align:center; padding:18px; color:var(--text-muted);">ไม่มีรายการรออนุมัติ</td></tr>' :
              bundle.pendingLoans.map((l) => `
                <tr>
                  <td data-label="Ref" class="font-num">${escapeHtml(l.ref_code)}</td>
                  <td data-label="ผู้กู้">${escapeHtml(l.borrowerName)}</td>
                  <td data-label="ผู้ค้ำประกัน">${escapeHtml(l.guarantorName)}</td>
                  <td data-label="ยอดกู้/ผ่อน" class="font-num">
                    <div>
                      <b style="color:#fca5a5;">${fmt(l.amount)} MTB</b>
                      <div style="font-size:0.74rem; color:#cbd5e1;">${Number(l.term_weeks || 4)} สัปดาห์ · ${fmt(l.weekly_payment || 0)} MTB/wk</div>
                    </div>
                  </td>
                  <td data-label="พิจารณา">
                    <div style="display:flex; gap:6px; justify-content:flex-end;">
                      <button class="btn-arcane" style="padding:5px 10px; font-size:0.75rem;" data-ln-ok="${escapeAttr(l.id)}">อนุมัติ</button>
                      <button class="btn-danger-outline" style="padding:5px 10px; font-size:0.75rem;" data-ln-no="${escapeAttr(l.id)}">ปฏิเสธ</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
  refreshIcons();
  containerEl.querySelectorAll('[data-ln-ok]').forEach((b) => { b.onclick = () => runAdminCall(() => adminProcessLoan(b.dataset.lnOk, true), reloadAdmin); });
  containerEl.querySelectorAll('[data-ln-no]').forEach((b) => { b.onclick = () => runAdminCall(() => adminProcessLoan(b.dataset.lnNo, false), reloadAdmin); });
}

export async function renderAdminMarketTab(containerEl, bundle, reloadAdmin) {
  if (
    !Array.isArray(bundle.stocks) ||
    !Array.isArray(bundle.stockHistory) ||
    !Array.isArray(bundle.news) ||
    !Array.isArray(bundle.availableEvents)
  ) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดข้อมูลตลาดหุ้น 8 ตัว ข่าวสาร และเหตุการณ์โลก...</p></div>`;
    const guardEl = containerEl.firstElementChild;
    try {
      const mkt = await adminGetMarketBundle();
      if (!guardEl || !document.body.contains(guardEl)) return;
      bundle.stocks = mkt.stocks;
      bundle.stockHistory = mkt.stockHistory;
      bundle.news = mkt.news;
      bundle.availableEvents = mkt.availableEvents;
    } catch (err) {
      if (guardEl && document.body.contains(guardEl)) {
        containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">โหลดข้อมูลตลาดหุ้นไม่สำเร็จ: ${escapeHtml(err.message)}</p></div>`;
      }
      return;
    }
  }

  containerEl.innerHTML = `
    <div class="fade-in">
      <div class="dungeon-panel dungeon-panel-gold tavern-ornate" style="margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <span class="adm-ico-badge is-gold" style="width:44px;height:44px;">${iconHtml('globe', 22)}</span>
          <div>
            <h3 style="color:#fef9c3; margin:0;">สัปดาห์ปัจจุบัน: <span class="font-num" style="color:var(--arcane-gold-light);">Week ${Number(bundle.settings.current_week)}</span></h3>
            <div style="font-size:0.78rem; color:var(--text-secondary);">การสุ่มหุ้นอัตโนมัติทำงานทุก <b>วันพุธ &amp; วันอาทิตย์</b> (หรือกดสุ่มเองด้านล่าง)</div>
          </div>
        </div>
        <div class="admin-ctrl-row" style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn-arcane" id="btn-adm-catalog-mgr">${iconHtml('sliders', 15)} จัดการอาชีพ / ธุรกิจ / สินค้า</button>
          <button class="btn-gold" id="btn-adm-fate-ev-mgr">${iconHtml('sparkles', 15)} จัดการไพ่โชคชะตา &amp; เหตุการณ์โลก</button>
          <button class="btn-ghost" id="btn-adm-edit-wk">แก้ไขเลขสัปดาห์</button>
          <button class="btn-violet" id="btn-adm-global-ev">${iconHtml('globe', 16)} สุ่มเหตุการณ์โลก (เหลือ ${bundle.availableEvents.length})</button>
        </div>
      </div>

      <!-- จัดการข่าวสาร News Ticker -->
      <div class="dungeon-panel tavern-ornate" style="margin-bottom:16px;">
        <h4 style="color:var(--arcane-gold-light); margin-bottom:10px; display:flex; align-items:center; gap:8px;">
          <span class="adm-ico-badge is-gold">${iconHtml('megaphone', 16)}</span> ประกาศข่าวสารขึ้นแถบวิ่งหน้าแรกของนักเรียน (News Ticker)
        </h4>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:8px; margin-bottom:10px;">
          <input type="text" id="nw-title" class="dungeon-input" placeholder="1. หัวข้อ (เช่น ค่าครองชีพ)" />
          <input type="text" id="nw-amt" class="dungeon-input font-num" placeholder="2. ตัวเลข (เช่น 500)" />
          <input type="text" id="nw-unit" class="dungeon-input" placeholder="3. หน่วย (เช่น MTB/สัปดาห์)" />
          <input type="text" id="nw-det" class="dungeon-input" placeholder="4. รายละเอียดเพิ่มเติม" />
        </div>
        <button class="btn-arcane" id="btn-post-news" style="width:100%;">ส่งประกาศขึ้นหน้าเว็บนักเรียน</button>
        <div style="margin-top:12px; display:grid; gap:6px;">
          ${bundle.news.map((n) => `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:rgba(7,10,16,0.6); padding:8px 12px; border-radius:8px; font-size:0.82rem;">
              <span><b>${escapeHtml(n.title)}</b> ${escapeHtml(n.amount_display)} ${escapeHtml(n.unit)} ${escapeHtml(n.detail)}</span>
              <button class="btn-danger-outline" style="padding:3px 8px; flex-shrink:0;" data-del-news="${escapeAttr(n.id)}">ลบ</button>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- กระดานควบคุมตลาดหุ้น 8 ตัว -->
      <div class="dungeon-panel tavern-ornate">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
          <h4 style="color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
            <span class="adm-ico-badge is-cyan">${iconHtml('trending-up', 16)}</span> กระดานควบคุมตลาดหุ้น 8 ตัว (ในประเทศ &amp; ต่างประเทศ)
          </h4>
          <button class="btn-gold" id="btn-rand-stocks-now">${iconHtml('shuffle', 15)} กดสุ่มปรับราคาหุ้น 8 ตัวทันที</button>
        </div>
        <div id="adm-pro-stock-board" style="margin-bottom:16px;"></div>
        <div style="overflow-x:auto;">
          <table class="dungeon-table adm-rtable">
            <thead><tr><th>รหัส</th><th>ชื่อหลักทรัพย์</th><th>ตลาด / ความเสี่ยง</th><th>ราคาปัจจุบัน</th><th>เปลี่ยน%</th><th>จัดการ</th></tr></thead>
            <tbody>
              ${bundle.stocks.map((s) => `
                <tr>
                  <td data-label="รหัส" class="font-num" style="color:var(--spore-cyan);">${escapeHtml(s.symbol)}</td>
                  <td data-label="หลักทรัพย์">${escapeHtml(s.name)}</td>
                  <td data-label="ตลาด/เสี่ยง">${escapeHtml(s.market_type)} (${escapeHtml(s.risk_level)})</td>
                  <td data-label="ราคา" class="font-num"><b>${Number(s.current_price).toLocaleString()} MTB</b></td>
                  <td data-label="เปลี่ยน%" class="font-num" style="color:${Number(s.change_pct) >= 0 ? '#10b981' : '#ef4444'};">${Number(s.change_pct || 0)}%</td>
                  <td data-label="จัดการ"><button class="btn-ghost" style="padding:4px 10px; font-size:0.75rem;" data-edit-stk="${escapeAttr(s.symbol)}" data-price="${Number(s.current_price)}">ตั้งราคาเอง</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  refreshIcons();
  renderProStockBoard(document.getElementById('adm-pro-stock-board'), {
    stocks: bundle.stocks,
    stockHistory: bundle.stockHistory
  });

  document.getElementById('btn-adm-edit-wk').onclick = async () => {
    const r = await Swal.fire({ title: 'แก้ไขสัปดาห์ปัจจุบัน', input: 'number', inputValue: bundle.settings.current_week, showCancelButton: true });
    if (r.isConfirmed) await runAdminCall(() => adminUpdateWeek(r.value), reloadAdmin);
  };

  const openCatalogManagerModal = async (initialCat = 'shop_items') => {
    const [shopRes, bizRes, carRes] = await Promise.all([
      supabase.from('shop_items').select('*').order('code'),
      supabase.from('businesses').select('*').order('code'),
      supabase.from('careers').select('*').order('code')
    ]);
    let curCat = initialCat;
    const dataMap = {
      shop_items: shopRes.data || [],
      businesses: bizRes.data || [],
      careers: carRes.data || []
    };

    const openItemForm = async (prefill = null) => {
      let formHtml = '';
      if (curCat === 'shop_items') {
        formHtml = `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div><label>รหัสสินค้า</label><input id="cat-code" class="dungeon-input font-num" value="${escapeAttr(prefill?.code || '')}" ${prefill ? 'readonly' : ''} /></div>
            <div><label>ชื่อสินค้า</label><input id="cat-name" class="dungeon-input" value="${escapeAttr(prefill?.name || '')}" /></div>
            <div><label>ราคา (MTB)</label><input type="number" id="cat-price" class="dungeon-input font-num" value="${prefill?.price ?? 500}" /></div>
            <div><label>จำนวนจำกัด (ชิ้น)</label><input type="number" id="cat-max" class="dungeon-input font-num" value="${prefill?.max_qty ?? 5}" /></div>
            <div><label>+พลังงาน</label><input type="number" id="cat-se" class="dungeon-input font-num" value="${prefill?.stat_energy ?? 0}" /></div>
            <div><label>+ความรู้</label><input type="number" id="cat-sk" class="dungeon-input font-num" value="${prefill?.stat_knowledge ?? 0}" /></div>
            <div><label>+ความสุข</label><input type="number" id="cat-sh" class="dungeon-input font-num" value="${prefill?.stat_happiness ?? 0}" /></div>
            <div><label>+เครดิต</label><input type="number" id="cat-sc" class="dungeon-input font-num" value="${prefill?.stat_credit ?? 0}" /></div>
            <div style="grid-column:1/-1;"><label>เอฟเฟกต์พิเศษ (เช่น โชค25)</label><input id="cat-eff" class="dungeon-input" value="${escapeAttr(prefill?.special_effect || '')}" /></div>
            <div style="grid-column:1/-1;"><label>ลิงก์รูปภาพ (/assets/... หรือ Drive URL)</label><input id="cat-pic" class="dungeon-input font-num" value="${escapeAttr(prefill?.pic_url || '')}" /></div>
          </div>
        `;
      } else if (curCat === 'businesses') {
        formHtml = `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div><label>รหัสธุรกิจ</label><input id="cat-code" class="dungeon-input font-num" value="${escapeAttr(prefill?.code || '')}" ${prefill ? 'readonly' : ''} /></div>
            <div><label>ชื่อธุรกิจ</label><input id="cat-name" class="dungeon-input" value="${escapeAttr(prefill?.name || '')}" /></div>
            <div><label>ราคาเปิดสาขา (MTB)</label><input type="number" id="cat-price" class="dungeon-input font-num" value="${prefill?.price ?? 8000}" /></div>
            <div><label>รายได้/สัปดาห์ (MTB)</label><input type="number" id="cat-inc" class="dungeon-input font-num" value="${prefill?.weekly_income ?? 1200}" /></div>
            <div><label>สาขาสูงสุด</label><input type="number" id="cat-maxb" class="dungeon-input font-num" value="${prefill?.max_branches ?? 3}" /></div>
            <div><label>โซนแผนที่</label><input id="cat-zone" class="dungeon-input" value="${escapeAttr(prefill?.map_zone || 'ตลาดเริ่มต้น')}" /></div>
            <div style="grid-column:1/-1;"><label>คำอธิบาย</label><input id="cat-desc" class="dungeon-input" value="${escapeAttr(prefill?.description || '')}" /></div>
            <div style="grid-column:1/-1;"><label>ลิงก์รูปภาพ (/assets/... หรือ Drive URL)</label><input id="cat-pic" class="dungeon-input font-num" value="${escapeAttr(prefill?.pic_url || '')}" /></div>
          </div>
        `;
      } else {
        formHtml = `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div><label>รหัสอาชีพ</label><input id="cat-code" class="dungeon-input font-num" value="${escapeAttr(prefill?.code || '')}" ${prefill ? 'readonly' : ''} /></div>
            <div><label>ชื่อตำแหน่ง</label><input id="cat-name" class="dungeon-input" value="${escapeAttr(prefill?.name || '')}" /></div>
            <div><label>สายอาชีพ</label><input id="cat-cat" class="dungeon-input" value="${escapeAttr(prefill?.category || 'สายเทคโนโลยี')}" /></div>
            <div><label>เงินเดือน (MTB)</label><input type="number" id="cat-sal" class="dungeon-input font-num" value="${prefill?.salary ?? 3000}" /></div>
            <div><label>ต้องการความรู้</label><input type="number" id="cat-rk" class="dungeon-input font-num" value="${prefill?.req_knowledge ?? 10}" /></div>
            <div><label>ต้องการเครดิต</label><input type="number" id="cat-rc" class="dungeon-input font-num" value="${prefill?.req_credit ?? 10}" /></div>
            <div><label>ค่าดำเนินการ (MTB)</label><input type="number" id="cat-rm" class="dungeon-input font-num" value="${prefill?.req_money ?? 500}" /></div>
            <div><label>โอกาสสำเร็จ (%)</label><input type="number" id="cat-ch" class="dungeon-input font-num" value="${prefill?.upgrade_chance ?? 100}" /></div>
            <div style="grid-column:1/-1;"><label>โบนัสบำนาญ/กองทุน</label><input id="cat-bon" class="dungeon-input" value="${escapeAttr(prefill?.bonus_type || '')}" /></div>
            <div style="grid-column:1/-1;"><label>ลิงก์รูปภาพ (/assets/... หรือ Drive URL)</label><input id="cat-pic" class="dungeon-input font-num" value="${escapeAttr(prefill?.pic_url || '')}" /></div>
          </div>
        `;
      }

      const res = await Swal.fire({
        title: `${prefill ? 'แก้ไข' : 'เพิ่มใหม่'}: ${curCat === 'shop_items' ? 'สินค้าสหกรณ์' : (curCat === 'businesses' ? 'ธุรกิจ' : 'สายอาชีพ')}`,
        html: formHtml,
        width: 'min(94vw, 560px)',
        showCancelButton: true,
        confirmButtonText: 'บันทึก',
        preConfirm: () => {
          const code = document.getElementById('cat-code').value.trim();
          const name = document.getElementById('cat-name').value.trim();
          if (!code || !name) { Swal.showValidationMessage('กรอกรหัสและชื่อให้ครบ'); return false; }
          if (curCat === 'shop_items') {
            return {
              code, name,
              price: Number(document.getElementById('cat-price').value) || 0,
              max_qty: Number(document.getElementById('cat-max').value) || 1,
              stat_energy: Number(document.getElementById('cat-se').value) || 0,
              stat_knowledge: Number(document.getElementById('cat-sk').value) || 0,
              stat_happiness: Number(document.getElementById('cat-sh').value) || 0,
              stat_credit: Number(document.getElementById('cat-sc').value) || 0,
              special_effect: document.getElementById('cat-eff').value.trim(),
              pic_url: document.getElementById('cat-pic').value.trim(),
              is_open: prefill?.is_open ?? true
            };
          }
          if (curCat === 'businesses') {
            return {
              code, name,
              price: Number(document.getElementById('cat-price').value) || 0,
              weekly_income: Number(document.getElementById('cat-inc').value) || 0,
              max_branches: Number(document.getElementById('cat-maxb').value) || 1,
              map_zone: document.getElementById('cat-zone').value.trim(),
              description: document.getElementById('cat-desc').value.trim(),
              pic_url: document.getElementById('cat-pic').value.trim()
            };
          }
          return {
            code, name,
            category: document.getElementById('cat-cat').value.trim(),
            salary: Number(document.getElementById('cat-sal').value) || 0,
            req_knowledge: Number(document.getElementById('cat-rk').value) || 0,
            req_credit: Number(document.getElementById('cat-rc').value) || 0,
            req_money: Number(document.getElementById('cat-rm').value) || 0,
            upgrade_chance: Number(document.getElementById('cat-ch').value) || 100,
            bonus_type: document.getElementById('cat-bon').value.trim(),
            pic_url: document.getElementById('cat-pic').value.trim(),
            tax_energy: prefill?.tax_energy ?? 0,
            tax_knowledge: prefill?.tax_knowledge ?? 0,
            tax_happiness: prefill?.tax_happiness ?? 0,
            tax_credit: prefill?.tax_credit ?? 0,
            tax_money: prefill?.tax_money ?? 0
          };
        }
      });

      if (res.isConfirmed) {
        const { error } = await supabase.from(curCat).upsert(res.value, { onConflict: 'code' });
        if (error) await Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
        else {
          await adminLogAction('UPSERT_CATALOG', `${curCat}:${res.value.code}`, `${prefill ? 'แก้ไข' : 'เพิ่ม'} ${res.value.name}`);
          await Swal.fire({ icon: 'success', title: 'บันทึกสำเร็จ', timer: 1100, showConfirmButton: false });
        }
      }
      return openCatalogManagerModal(curCat);
    };

    const renderCatalogModalBody = () => {
      const rows = dataMap[curCat] || [];
      const listHtml = rows.map((r) => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border-radius:10px; background:rgba(7,10,16,0.7); border:1px solid var(--border-subtle); font-size:0.78rem;">
          <div>
            <b style="color:#fff;">[${escapeHtml(r.code)}] ${escapeHtml(r.name)}</b>
            <div class="font-num" style="color:var(--text-secondary); font-size:0.72rem;">
              ${curCat === 'shop_items' ? `ราคา ${fmt(r.price)} MTB | สูงสุด ${Number(r.max_qty)} | ${r.is_open ? 'เปิดขาย' : 'ปิดขาย'}` :
                (curCat === 'businesses' ? `ราคา ${fmt(r.price)} MTB | รายได้ +${fmt(r.weekly_income)}/wk | สูงสุด ${Number(r.max_branches)} สาขา` :
                `เงินเดือน ${fmt(r.salary)} MTB | โอกาส ${Number(r.upgrade_chance)}%`)}
            </div>
          </div>
          <div style="display:flex; gap:5px; flex-shrink:0; flex-wrap:wrap;">
            ${curCat === 'shop_items' ? `<button type="button" class="btn-ghost" style="padding:4px 8px; font-size:0.72rem;" data-cat-toggle="${escapeAttr(r.code)}">${r.is_open ? 'ปิดขาย' : 'เปิดขาย'}</button>` : ''}
            <button type="button" class="btn-arcane" style="padding:4px 8px; font-size:0.72rem;" data-cat-edit="${escapeAttr(r.code)}">แก้ไข</button>
            <button type="button" class="btn-danger-outline" style="padding:4px 8px; font-size:0.72rem;" data-cat-del="${escapeAttr(r.code)}">ลบ</button>
          </div>
        </div>
      `).join('') || '<p style="color:var(--text-muted); text-align:center;">ไม่มีข้อมูล</p>';

      return `
        <div style="display:flex; gap:6px; margin-bottom:10px; justify-content:center; flex-wrap:wrap;">
          <button type="button" class="${curCat === 'shop_items' ? 'btn-arcane' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-cat-tab="shop_items">สินค้าสหกรณ์ (${dataMap.shop_items.length})</button>
          <button type="button" class="${curCat === 'businesses' ? 'btn-gold' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-cat-tab="businesses">ธุรกิจ (${dataMap.businesses.length})</button>
          <button type="button" class="${curCat === 'careers' ? 'btn-violet' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-cat-tab="careers">สายอาชีพ (${dataMap.careers.length})</button>
          <button type="button" class="btn-gold" style="padding:6px 12px; font-size:0.78rem;" id="btn-adm-cat-add">+ เพิ่มรายการใหม่</button>
        </div>
        <div style="max-height:48vh; overflow-y:auto; display:grid; gap:6px; text-align:left;" id="adm-cat-list">${listHtml}</div>
      `;
    };

    const bindModalActions = () => {
      document.querySelectorAll('[data-cat-tab]').forEach((b) => {
        b.onclick = () => {
          curCat = b.dataset.catTab;
          Swal.getHtmlContainer().innerHTML = renderCatalogModalBody();
          bindModalActions();
        };
      });
      document.getElementById('btn-adm-cat-add').onclick = () => openItemForm(null);
      document.querySelectorAll('[data-cat-edit]').forEach((b) => {
        b.onclick = () => {
          const item = dataMap[curCat].find((x) => x.code === b.dataset.catEdit);
          if (item) openItemForm(item);
        };
      });
      document.querySelectorAll('[data-cat-toggle]').forEach((b) => {
        b.onclick = async () => {
          const item = dataMap.shop_items.find((x) => x.code === b.dataset.catToggle);
          if (!item) return;
          const nextOpen = !item.is_open;
          const { error } = await supabase.from('shop_items').update({ is_open: nextOpen }).eq('code', item.code);
          if (error) return Swal.showValidationMessage(`อัปเดตไม่สำเร็จ: ${error.message}`);
          item.is_open = nextOpen;
          adminLogAction('TOGGLE_SHOP_ITEM', item.code, `เปลี่ยนสถานะขายเป็น ${nextOpen}`);
          Swal.getHtmlContainer().innerHTML = renderCatalogModalBody();
          bindModalActions();
        };
      });
      document.querySelectorAll('[data-cat-del]').forEach((b) => {
        b.onclick = async () => {
          const code = b.dataset.catDel;
          const item = dataMap[curCat].find((x) => x.code === code);
          const conf = await Swal.fire({
            icon: 'warning',
            title: `ยืนยันลบ [${code}] ${item?.name || ''}?`,
            text: 'หากมีนักเรียนถือครองหรือเคยซื้อรายการนี้อยู่ อาจลบไม่ได้เพื่อรักษาประวัติ',
            showCancelButton: true,
            confirmButtonText: 'ยืนยันลบ'
          });
          if (conf.isConfirmed) {
            const { error } = await supabase.from(curCat).delete().eq('code', code);
            if (error) {
              await Swal.fire('ลบไม่สำเร็จ', `มีนักเรียนใช้งานข้อมูลนี้อยู่หรือติดสิทธิ์ฐานข้อมูล: ${error.message}`, 'error');
            } else {
              await adminLogAction('DELETE_CATALOG', `${curCat}:${code}`, `ลบ ${item?.name || code}`);
              await Swal.fire({ icon: 'success', title: 'ลบเรียบร้อย', timer: 1000, showConfirmButton: false });
            }
          }
          return openCatalogManagerModal(curCat);
        };
      });
    };

    await Swal.fire({
      title: 'จัดการข้อมูลระบบ (เพิ่ม / แก้ไข / เปิด-ปิดขาย / ลบ)',
      html: renderCatalogModalBody(),
      customClass: { popup: 'swal-wide' },
      confirmButtonText: 'ปิด',
      didOpen: bindModalActions
    });
  };

  document.getElementById('btn-adm-catalog-mgr').onclick = () => openCatalogManagerModal('shop_items');

  const openFateAndEventsManagerModal = async (initialTab = 'fate_cards') => {
    let fateData;
    try {
      fateData = await withLoader(() => adminGetFateAndEventsBundle());
    } catch (err) {
      return Swal.fire('โหลดข้อมูลไม่สำเร็จ', err.message, 'error');
    }

    let curTab = initialTab;
    const fmtEff = (o) => {
      const p = [];
      if (Number(o.money)) p.push(`${Number(o.money) > 0 ? '+' : ''}${fmt(o.money)} MTB`);
      if (Number(o.energy)) p.push(`พลังงาน ${Number(o.energy) > 0 ? '+' : ''}${o.energy}`);
      if (Number(o.knowledge)) p.push(`ความรู้ ${Number(o.knowledge) > 0 ? '+' : ''}${o.knowledge}`);
      if (Number(o.happiness)) p.push(`ความสุข ${Number(o.happiness) > 0 ? '+' : ''}${o.happiness}`);
      if (Number(o.credit)) p.push(`เครดิต ${Number(o.credit) > 0 ? '+' : ''}${o.credit}`);
      if (Number(o.luck)) p.push(`โชค ${Number(o.luck) > 0 ? '+' : ''}${o.luck}`);
      return p.join(' · ') || 'ไม่มีผลต่อค่าสถานะ';
    };

    const openEditorForm = async (prefill = null) => {
      const isFate = curTab === 'fate_cards';
      const res = await Swal.fire({
        title: `${prefill ? 'แก้ไข' : 'เพิ่มใหม่'}: ${isFate ? 'ไพ่โชคชะตา' : 'เหตุการณ์โลก'}`,
        width: 'min(94vw, 560px)',
        html: `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div style="grid-column:1/-1;">
              <label>${isFate ? 'ชื่อไพ่โชคชะตา' : 'ชื่อเหตุการณ์โลก'}</label>
              <input type="text" id="fe-title" class="dungeon-input" value="${escapeAttr(isFate ? (prefill?.name || '') : (prefill?.title || ''))}" />
            </div>
            ${!isFate ? `
              <div style="grid-column:1/-1;">
                <label>คำอธิบายเหตุการณ์</label>
                <textarea id="fe-desc" class="dungeon-input" rows="2">${escapeHtml(prefill?.description || '')}</textarea>
              </div>
            ` : ''}
            <div><label>เงินสด (MTB)</label><input type="number" id="fe-m" class="dungeon-input font-num" value="${prefill?.money ?? 0}" /></div>
            <div><label>พลังงาน</label><input type="number" id="fe-e" class="dungeon-input font-num" value="${prefill?.energy ?? 0}" /></div>
            <div><label>ความรู้</label><input type="number" id="fe-k" class="dungeon-input font-num" value="${prefill?.knowledge ?? 0}" /></div>
            <div><label>ความสุข</label><input type="number" id="fe-h" class="dungeon-input font-num" value="${prefill?.happiness ?? 0}" /></div>
            <div><label>เครดิต</label><input type="number" id="fe-c" class="dungeon-input font-num" value="${prefill?.credit ?? 0}" /></div>
            <div><label>โชค</label><input type="number" id="fe-l" class="dungeon-input font-num" value="${prefill?.luck ?? 0}" /></div>
            <div style="grid-column:1/-1;">
              <label style="color:#fcd34d;">ลิงก์รูปด้านหน้าการ์ด (URL หรือ Google Drive)</label>
              <input type="text" id="fe-front" class="dungeon-input font-num" value="${escapeAttr(prefill?.pic_front || '')}" placeholder="https://..." />
            </div>
            <div style="grid-column:1/-1;">
              <label style="color:#2dd4bf;">ลิงก์รูปด้านหลังการ์ด (URL หรือ Google Drive)</label>
              <input type="text" id="fe-back" class="dungeon-input font-num" value="${escapeAttr(prefill?.pic_back || '')}" placeholder="https://..." />
            </div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'บันทึก',
        confirmButtonColor: '#2dd4bf',
        preConfirm: () => {
          const titleVal = document.getElementById('fe-title').value.trim();
          if (!titleVal) {
            Swal.showValidationMessage(isFate ? 'กรุณากรอกชื่อไพ่โชคชะตา' : 'กรุณากรอกชื่อเหตุการณ์โลก');
            return false;
          }
          const obj = {
            pic_front: document.getElementById('fe-front').value.trim(),
            pic_back: document.getElementById('fe-back').value.trim(),
            money: Number(document.getElementById('fe-m').value) || 0,
            energy: Number(document.getElementById('fe-e').value) || 0,
            knowledge: Number(document.getElementById('fe-k').value) || 0,
            happiness: Number(document.getElementById('fe-h').value) || 0,
            credit: Number(document.getElementById('fe-c').value) || 0,
            luck: Number(document.getElementById('fe-l').value) || 0
          };
          if (isFate) return { ...obj, name: titleVal };
          return {
            ...obj,
            title: titleVal,
            description: document.getElementById('fe-desc').value.trim() || '-'
          };
        }
      });

      if (res.isConfirmed) {
        try {
          await withLoader(async () => {
            if (isFate) await adminSaveFateCard(res.value, prefill?.id || null);
            else await adminSaveGlobalEvent(res.value, prefill?.id || null);
          });
          await Swal.fire({ icon: 'success', title: 'บันทึกเรียบร้อย!', timer: 1000, showConfirmButton: false });
          if (!isFate) reloadAdmin();
        } catch (err) {
          await Swal.fire('บันทึกไม่สำเร็จ', err.message, 'error');
        }
      }
      return openFateAndEventsManagerModal(curTab);
    };

    const renderBody = () => {
      const isFate = curTab === 'fate_cards';
      const rows = isFate ? fateData.fateCards : fateData.globalEvents;
      const usedCount = fateData.globalEvents.filter((x) => x.is_used).length;

      const listHtml = rows.map((row) => {
        const titleTxt = isFate ? row.name : row.title;
        const thumbUrl = normalizeEvPicUrl(row.pic_front || row.pic_back);
        const thumbFb = getEvFallbackUrl(row.pic_front || row.pic_back);
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 10px; border-radius:10px; background:rgba(7,10,16,0.72); border:1px solid ${!isFate && row.is_used ? 'rgba(239,68,68,0.35)' : 'var(--border-subtle)'}; font-size:0.78rem;">
            <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
              <div style="width:42px; height:58px; border-radius:7px; overflow:hidden; flex-shrink:0; background:#0f172a; border:1px solid var(--border-subtle); display:flex; align-items:center; justify-content:center; color:var(--arcane-gold-light);">
                ${thumbUrl
                  ? `<img src="${escapeAttr(thumbUrl)}" data-fb="${escapeAttr(thumbFb)}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />`
                  : iconHtml(isFate ? 'sparkles' : 'globe', 18)}
              </div>
              <div style="min-width:0; flex:1;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <b style="color:#fff;">${escapeHtml(titleTxt)}</b>
                  ${!isFate ? `<span class="badge-arcane ${row.is_used ? 'badge-danger' : 'badge-cyan'}" style="font-size:0.64rem;">${row.is_used ? 'สุ่มใช้แล้ว' : 'ยังไม่ถูกสุ่ม'}</span>` : ''}
                </div>
                ${!isFate && row.description ? `<div style="font-size:0.71rem; color:var(--text-secondary); margin-top:2px;">${escapeHtml(row.description)}</div>` : ''}
                <div class="font-num" style="font-size:0.71rem; color:var(--arcane-gold-light); margin-top:2px;">${escapeHtml(fmtEff(row))}</div>
              </div>
            </div>
            <div style="display:flex; gap:5px; flex-shrink:0; flex-wrap:wrap;">
              ${!isFate && row.is_used ? `<button type="button" class="btn-gold" style="padding:4px 8px; font-size:0.7rem;" data-fe-reset="${escapeAttr(row.id)}">รีเซ็ตใช้ใหม่</button>` : ''}
              <button type="button" class="btn-arcane" style="padding:4px 8px; font-size:0.72rem;" data-fe-edit="${escapeAttr(row.id)}">แก้ไข</button>
              <button type="button" class="btn-danger-outline" style="padding:4px 8px; font-size:0.72rem;" data-fe-del="${escapeAttr(row.id)}">ลบ</button>
            </div>
          </div>
        `;
      }).join('') || '<p style="color:var(--text-muted); text-align:center; padding:18px;">ยังไม่มีข้อมูลในหมวดนี้</p>';

      return `
        <div style="display:flex; gap:6px; margin-bottom:10px; justify-content:center; flex-wrap:wrap;">
          <button type="button" class="${curTab === 'fate_cards' ? 'btn-gold' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-fe-tab="fate_cards">ไพ่โชคชะตา (${fateData.fateCards.length})</button>
          <button type="button" class="${curTab === 'global_events' ? 'btn-violet' : 'btn-ghost'}" style="padding:6px 12px; font-size:0.78rem;" data-fe-tab="global_events">เหตุการณ์โลก (${fateData.globalEvents.length})</button>
          <button type="button" class="btn-arcane" style="padding:6px 12px; font-size:0.78rem;" id="btn-fe-add">+ เพิ่มรายการใหม่</button>
          ${!isFate && usedCount > 0 ? `<button type="button" class="btn-ghost" style="padding:6px 12px; font-size:0.78rem; border-color:#f59e0b; color:#fcd34d;" id="btn-fe-reset-all">รีเซ็ตที่ใช้แล้วทั้งหมด (${usedCount})</button>` : ''}
        </div>
        <div style="max-height:50vh; overflow-y:auto; display:grid; gap:7px; text-align:left;">${listHtml}</div>
      `;
    };

    const bindActions = () => {
      refreshIcons();
      document.querySelectorAll('[data-fe-tab]').forEach((b) => {
        b.onclick = () => {
          curTab = b.dataset.feTab;
          Swal.getHtmlContainer().innerHTML = renderBody();
          bindActions();
        };
      });
      document.getElementById('btn-fe-add').onclick = () => openEditorForm(null);
      document.getElementById('btn-fe-reset-all')?.addEventListener('click', async () => {
        const c = await Swal.fire({
          icon: 'question',
          title: 'รีเซ็ตเหตุการณ์โลกที่ใช้แล้วทั้งหมด?',
          text: 'เหตุการณ์ทั้งหมดจะกลับมาอยู่ในกองให้สุ่มใหม่ได้อีกครั้ง',
          showCancelButton: true,
          confirmButtonText: 'ยืนยันรีเซ็ตทั้งหมด'
        });
        if (c.isConfirmed) {
          await adminResetGlobalEventUsage(null);
          reloadAdmin();
        }
        openFateAndEventsManagerModal(curTab);
      });
      document.querySelectorAll('[data-fe-reset]').forEach((b) => {
        b.onclick = async () => {
          const item = fateData.globalEvents.find((x) => String(x.id) === b.dataset.feReset);
          await adminResetGlobalEventUsage(b.dataset.feReset, item?.title || '');
          reloadAdmin();
          openFateAndEventsManagerModal(curTab);
        };
      });
      document.querySelectorAll('[data-fe-edit]').forEach((b) => {
        b.onclick = () => {
          const pool = curTab === 'fate_cards' ? fateData.fateCards : fateData.globalEvents;
          const item = pool.find((x) => String(x.id) === b.dataset.feEdit);
          if (item) openEditorForm(item);
        };
      });
      document.querySelectorAll('[data-fe-del]').forEach((b) => {
        b.onclick = async () => {
          const isFate = curTab === 'fate_cards';
          const pool = isFate ? fateData.fateCards : fateData.globalEvents;
          const item = pool.find((x) => String(x.id) === b.dataset.feDel);
          const nameTxt = isFate ? item?.name : item?.title;
          const conf = await Swal.fire({
            icon: 'warning',
            title: `ยืนยันลบ "${nameTxt || ''}"?`,
            showCancelButton: true,
            confirmButtonText: 'ยืนยันลบ'
          });
          if (conf.isConfirmed) {
            try {
              if (isFate) await adminDeleteFateCard(b.dataset.feDel, nameTxt);
              else {
                await adminDeleteGlobalEvent(b.dataset.feDel, nameTxt);
                reloadAdmin();
              }
              await Swal.fire({ icon: 'success', title: 'ลบเรียบร้อย', timer: 900, showConfirmButton: false });
            } catch (err) {
              await Swal.fire('ลบไม่สำเร็จ', err.message, 'error');
            }
          }
          openFateAndEventsManagerModal(curTab);
        };
      });
    };

    await Swal.fire({
      title: 'จัดการไพ่โชคชะตา & เหตุการณ์โลก',
      html: renderBody(),
      customClass: { popup: 'swal-wide' },
      confirmButtonText: 'ปิด',
      didOpen: bindActions
    });
  };

  document.getElementById('btn-adm-fate-ev-mgr').onclick = () => openFateAndEventsManagerModal('fate_cards');

  document.getElementById('btn-post-news').onclick = async () => {
    const title = document.getElementById('nw-title').value.trim();
    if (!title) return Swal.fire('แจ้งเตือน', 'กรอกหัวข้อข่าวก่อน', 'warning');
    await runAdminCall(() => adminPostNews({
      title,
      amount_display: document.getElementById('nw-amt').value.trim(),
      unit: document.getElementById('nw-unit').value.trim(),
      detail: document.getElementById('nw-det').value.trim()
    }), reloadAdmin);
  };

  containerEl.querySelectorAll('[data-del-news]').forEach((b) => {
    b.onclick = () => runAdminCall(() => adminDeleteNews(b.dataset.delNews), reloadAdmin);
  });

  document.getElementById('btn-rand-stocks-now').onclick = () => runAdminCall(() => adminRandomizeStocks(), reloadAdmin);

  containerEl.querySelectorAll('[data-edit-stk]').forEach((b) => {
    b.onclick = async () => {
      const r = await Swal.fire({ title: `ตั้งราคาใหม่: ${b.dataset.editStk}`, input: 'number', inputValue: b.dataset.price, inputAttributes: { step: 'any' }, showCancelButton: true });
      if (r.isConfirmed) await runAdminCall(() => adminManualStockPrice(b.dataset.editStk, r.value), reloadAdmin);
    };
  });

  document.getElementById('btn-adm-global-ev').onclick = async () => {
    if (bundle.availableEvents.length === 0) return Swal.fire('ใช้ครบแล้ว', 'ไม่มีเหตุการณ์โลกที่ยังไม่เคยใช้อีกแล้ว', 'info');
    const shuffled = [...bundle.availableEvents].sort(() => Math.random() - 0.5);
    const defaultBackRaw = bundle.availableEvents.find((e) => e.pic_back)?.pic_back || '';

    const cardsHtml = shuffled.map((ev) => {
      const rawBack = ev.pic_back || defaultBackRaw;
      const backUrl = normalizeEvPicUrl(rawBack);
      const backFb = getEvFallbackUrl(rawBack);
      return `
        <button class="global-event-card-btn" data-pick-ev="${escapeAttr(ev.id)}">
          ${backUrl
            ? `<img src="${escapeAttr(backUrl)}" data-fallback="${escapeAttr(backFb)}" alt="Global Event Card" referrerpolicy="no-referrer" loading="lazy"
                    style="width:100%; height:100%; object-fit:cover; display:block;"
                    onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
               <span style="display:none; flex-direction:column; align-items:center; justify-content:center; gap:6px; padding:10px; text-align:center;">${iconHtml('globe', 28)}<span class="font-display" style="font-size:0.75rem;">GLOBAL EVENT</span></span>`
            : `<span style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; padding:10px; text-align:center;">${iconHtml('globe', 28)}<span class="font-display" style="font-size:0.75rem;">GLOBAL EVENT</span></span>`}
        </button>
      `;
    }).join('');

    await Swal.fire({
      title: `สุ่มเหตุการณ์โลก (เหลือ ${shuffled.length} ใบ — ส่งผลทุกคนทันที!)`,
      html: `<div class="global-event-board">${cardsHtml}</div>`,
      customClass: { popup: 'swal-events-wide' },
      showConfirmButton: false,
      showCloseButton: true,
      didOpen: () => {
        refreshIcons();
        document.querySelectorAll('[data-pick-ev]').forEach((btn) => {
          btn.onclick = async () => {
            Swal.close();
            try {
              const ev = await withLoader(() => adminApplyGlobalEvent(btn.dataset.pickEv));
              const frontUrl = normalizeEvPicUrl(ev.pic_front);
              const frontFb = getEvFallbackUrl(ev.pic_front);
              const fmtSigned = (v, prefix = '') => `${Number(v) > 0 ? '+' : ''}${prefix}${Number(v || 0).toLocaleString('en-US')}`;
              const clr = (v) => (Number(v) > 0 ? '#10b981' : (Number(v) < 0 ? '#ef4444' : '#94a3b8'));

              await Swal.fire({
                title: `EVENT: ${ev.title}`,
                html: `
                  ${frontUrl
                    ? `<img src="${escapeAttr(frontUrl)}" data-fallback="${escapeAttr(frontFb)}" alt="${escapeAttr(ev.title || '')}" referrerpolicy="no-referrer"
                            class="global-event-reveal-img"
                            onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';}" />`
                    : ''}
                  <div style="font-size:0.9rem; color:#e2e8f0; margin-bottom:12px; line-height:1.5;">${escapeHtml(ev.description)}</div>
                  <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap:8px; text-align:left;" class="font-num">
                    <div class="stat-tile"><span>เงินสด</span><b style="color:${clr(ev.money)};">${fmtSigned(ev.money)} MTB</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#f59e0b;">${iconHtml('zap', 13)}</span> พลังงาน</span><b style="color:${clr(ev.energy)};">${fmtSigned(ev.energy)}</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#38bdf8;">${iconHtml('book-open', 13)}</span> ความรู้</span><b style="color:${clr(ev.knowledge)};">${fmtSigned(ev.knowledge)}</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#10b981;">${iconHtml('smile', 13)}</span> ความสุข</span><b style="color:${clr(ev.happiness)};">${fmtSigned(ev.happiness)}</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#a78bfa;">${iconHtml('briefcase', 13)}</span> เครดิต</span><b style="color:${clr(ev.credit)};">${fmtSigned(ev.credit)}</b></div>
                    <div class="stat-tile"><span style="display:inline-flex;align-items:center;gap:4px;"><span style="color:#2dd4bf;">${iconHtml('clover', 13)}</span> โชค</span><b style="color:${clr(ev.luck)};">${fmtSigned(ev.luck)}</b></div>
                  </div>
                `,
                confirmButtonText: 'รับทราบเหตุการณ์โลก',
                confirmButtonColor: '#8b5cf6',
                didOpen: () => refreshIcons()
              });
              reloadAdmin();
            } catch (err) {
              Swal.fire('ผิดพลาด', err.message, 'error');
            }
          };
        });
      }
    });
  };
}

export async function renderAdminLottoTab(containerEl, bundle, reloadAdmin) {
  if (!Array.isArray(bundle.lottoPeriods)) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดข้อมูลงวดสลากกินแบ่งห้องเรียน...</p></div>`;
    const guardEl = containerEl.firstElementChild;
    try {
      const periods = await adminGetLottoPeriods();
      if (!guardEl || !document.body.contains(guardEl)) return;
      bundle.lottoPeriods = periods;
    } catch (err) {
      if (guardEl && document.body.contains(guardEl)) {
        containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">โหลดข้อมูลกองสลากไม่สำเร็จ: ${escapeHtml(err.message)}</p></div>`;
      }
      return;
    }
  }

  const closedOrOpen = bundle.lottoPeriods.filter((p) => p.status !== 'ประกาศผลแล้ว');

  containerEl.innerHTML = `
    <div class="dungeon-panel tavern-ornate fade-in">
      <div class="tavern-lotto-hero tavern-ornate" style="margin-bottom:16px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <div class="lotto-hero-emblem">
            <img src="/ui/lotto-ticket.png" alt="Lottery"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
            <span style="display:none; color:#fef08a;">${iconHtml('ticket', 26)}</span>
          </div>
          <div>
            <h3 style="color:#fef08a; margin:0;">กองสลากกินแบ่งห้องเรียน</h3>
            <div style="font-size:0.76rem; color:#e9d5ff;">เปิดงวดใหม่, ตั้งเวลาปิดขายอัตโนมัติ และประกาศผลรางวัล</div>
          </div>
        </div>
        <span class="badge-arcane badge-gold font-num">งวดรอผล ${closedOrOpen.length} งวด</span>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:12px; margin-bottom:18px;">
        <div style="background:rgba(7,10,16,0.65); padding:14px; border-radius:12px; border:1px solid var(--border-arcane);">
          <b style="color:var(--spore-cyan);">1. เปิดขายงวดใหม่ (ตั้งเวลาปิดอัตโนมัติได้)</b>
          <div style="display:grid; gap:8px; margin-top:8px;">
            <input type="text" id="lt-new-period" class="dungeon-input font-num" placeholder="ชื่องวด เช่น งวดที่ 1 (16/12)" />
            <div>
              <label style="font-size:0.74rem; color:var(--text-secondary); display:block; margin-bottom:5px;">วัน-เวลาปิดรับซื้ออัตโนมัติ (ไม่บังคับ):</label>
              <input type="hidden" id="lt-close-at" value="" />
              <button type="button" id="btn-lt-picker-toggle" class="lt-picker-trigger">
                <span style="display:flex; align-items:center; gap:8px; min-width:0;">
                  <span style="color:var(--spore-cyan); flex-shrink:0;">${iconHtml('calendar-clock', 16)}</span>
                  <span id="lt-close-preview" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">ไม่ตั้งเวลา (กดปิดด้วยตนเอง)</span>
                </span>
                <span style="color:var(--arcane-gold-light); flex-shrink:0;">${iconHtml('chevron-down', 15)}</span>
              </button>

              <div id="lt-picker-popover" class="lt-picker-popover" style="display:none;">
                <div class="lt-cal-header">
                  <button type="button" class="btn-ghost" id="lt-cal-prev" style="padding:4px 9px;">${iconHtml('chevron-left', 14)}</button>
                  <span id="lt-cal-month-label"></span>
                  <button type="button" class="btn-ghost" id="lt-cal-next" style="padding:4px 9px;">${iconHtml('chevron-right', 14)}</button>
                </div>
                <div class="lt-cal-weekdays"><span>อา</span><span>จ</span><span>อ</span><span>พ</span><span>พฤ</span><span>ศ</span><span>ส</span></div>
                <div class="lt-cal-days" id="lt-cal-days"></div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px;">
                  <div>
                    <label style="font-size:0.7rem; color:var(--text-secondary);">ชั่วโมง</label>
                    <select id="lt-pick-hr" class="dungeon-input font-num" style="padding:6px 10px;">
                      ${Array.from({ length: 24 }, (_, h) => `<option value="${String(h).padStart(2, '0')}" ${h === 15 ? 'selected' : ''}>${String(h).padStart(2, '0')} น.</option>`).join('')}
                    </select>
                  </div>
                  <div>
                    <label style="font-size:0.7rem; color:var(--text-secondary);">นาที</label>
                    <select id="lt-pick-min" class="dungeon-input font-num" style="padding:6px 10px;">
                      ${['00', '15', '30', '45'].map((m) => `<option value="${m}">${m} นาที</option>`).join('')}
                    </select>
                  </div>
                </div>

                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:10px;">
                  <button type="button" class="btn-ghost" style="padding:4px 9px; font-size:0.72rem;" data-lt-preset="today16">วันนี้ 16:00</button>
                  <button type="button" class="btn-ghost" style="padding:4px 9px; font-size:0.72rem;" data-lt-preset="tomorrow16">พรุ่งนี้ 16:00</button>
                  <button type="button" class="btn-ghost" style="padding:4px 9px; font-size:0.72rem;" data-lt-preset="fri15">ศุกร์ 15:00</button>
                  <button type="button" class="btn-danger-outline" style="padding:4px 9px; font-size:0.72rem;" data-lt-preset="clear">ล้างเวลา</button>
                </div>
              </div>
            </div>
            <button class="btn-arcane" id="btn-lt-open" style="width:100%;">เปิดขายงวดนี้</button>
          </div>
          ${bundle.lottoPeriods.filter((p) => p.status !== 'ประกาศผลแล้ว').length > 0 ? `
            <div style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--border-subtle); font-size:0.74rem; color:#cbd5e1; display:grid; gap:4px;">
              ${bundle.lottoPeriods.filter((p) => p.status !== 'ประกาศผลแล้ว').map((p) =>
                `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                  <span>• <b>${escapeHtml(p.period_code)}</b> [${escapeHtml(p.status)}] ${p.close_at ? `<span style="color:#fcd34d;">(${new Date(p.close_at).toLocaleString('th-TH')})</span>` : ''}</span>
                  <button type="button" class="btn-danger-outline" style="padding:2px 7px; font-size:0.68rem;" data-del-lotto="${escapeAttr(p.id)}">ลบงวด</button>
                </div>`
              ).join('')}
            </div>
          ` : ''}
        </div>

        <div style="background:rgba(7,10,16,0.65); padding:14px; border-radius:12px; border:1px solid rgba(239,68,68,0.35);">
          <b style="color:#fca5a5;">2. ปิดรับการซื้อหวย</b>
          <p style="font-size:0.75rem; color:var(--text-secondary); margin:4px 0 8px;">เปลี่ยนงวดที่ "เปิดขาย" ทั้งหมดเป็น "ปิดขาย"</p>
          <button class="btn-danger-outline" id="btn-lt-close" style="width:100%;">ปิดการขายงวดปัจจุบัน</button>
        </div>
      </div>

      <div class="adm-lotto-draw-board">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <b style="color:var(--arcane-gold-light); display:inline-flex; align-items:center; gap:6px;">
            ${iconHtml('sparkles', 16)} 3. ออกรางวัล &amp; โอนเงินรางวัลอัตโนมัติ (หักภาษี 0.5%)
          </b>
          <span class="badge-arcane badge-cyan font-num">โอนตรงเข้าเงินสดผู้ถูกรางวัล</span>
        </div>
        <select id="lt-ann-period" class="dungeon-input font-num" style="margin:6px 0 12px;">
          ${closedOrOpen.map((p) => `<option value="${escapeAttr(p.period_code)}">${escapeHtml(p.period_code)} (${escapeHtml(p.status)})</option>`).join('') || '<option value="">ไม่มีงวดที่รอประกาศผล</option>'}
        </select>
        <div class="adm-lotto-inputs-grid">
          <div class="adm-lotto-slot is-p1">
            <label>รางวัลที่ 1 (6 หลัก)</label>
            <input type="text" id="lt-p1" class="dungeon-input font-num" maxlength="6" placeholder="000000" />
          </div>
          <div class="adm-lotto-slot is-p2">
            <label>เลขท้าย 2 ตัว</label>
            <input type="text" id="lt-p2" class="dungeon-input font-num" maxlength="2" placeholder="00" />
          </div>
          <div class="adm-lotto-slot">
            <label>เลขหน้า 3 ตัว (1)</label>
            <input type="text" id="lt-f1" class="dungeon-input font-num" maxlength="3" placeholder="000" />
          </div>
          <div class="adm-lotto-slot">
            <label>เลขหน้า 3 ตัว (2)</label>
            <input type="text" id="lt-f2" class="dungeon-input font-num" maxlength="3" placeholder="000" />
          </div>
          <div class="adm-lotto-slot">
            <label>เลขท้าย 3 ตัว (1)</label>
            <input type="text" id="lt-b1" class="dungeon-input font-num" maxlength="3" placeholder="000" />
          </div>
          <div class="adm-lotto-slot">
            <label>เลขท้าย 3 ตัว (2)</label>
            <input type="text" id="lt-b2" class="dungeon-input font-num" maxlength="3" placeholder="000" />
          </div>
        </div>
        <button class="btn-tavern-gold" id="btn-lt-announce" style="width:100%; margin-top:12px;">
          ${iconHtml('award', 17)} ประกาศผลและจ่ายรางวัลเลย!
        </button>
      </div>
    </div>
  `;
  refreshIcons();

  const ltCloseInp = document.getElementById('lt-close-at');
  const ltClosePrev = document.getElementById('lt-close-preview');
  const ltPopover = document.getElementById('lt-picker-popover');
  const ltToggle = document.getElementById('btn-lt-picker-toggle');
  const ltHr = document.getElementById('lt-pick-hr');
  const ltMin = document.getElementById('lt-pick-min');

  const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const todayDate = new Date();
  let viewYear = todayDate.getFullYear();
  let viewMonth = todayDate.getMonth();
  let pickedDate = null;

  const toLocalInpVal = (d) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const syncPickedToInput = () => {
    if (!pickedDate) {
      ltCloseInp.value = '';
      ltClosePrev.textContent = 'ไม่ตั้งเวลา (กดปิดด้วยตนเอง)';
      ltClosePrev.style.color = '#94a3b8';
      return;
    }
    const d = new Date(pickedDate.getFullYear(), pickedDate.getMonth(), pickedDate.getDate(), Number(ltHr.value), Number(ltMin.value), 0);
    ltCloseInp.value = toLocalInpVal(d);
    ltClosePrev.textContent = 'ปิดรับ: ' + d.toLocaleString('th-TH', {
      weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    }) + ' น.';
    ltClosePrev.style.color = '#fcd34d';
  };

  const renderCalendar = () => {
    document.getElementById('lt-cal-month-label').textContent = `${thaiMonths[viewMonth]} ${viewYear + 543}`;
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysEl = document.getElementById('lt-cal-days');
    let html = '';
    for (let i = 0; i < firstDow; i++) html += `<button type="button" class="lt-cal-day is-empty" disabled></button>`;
    for (let day = 1; day <= totalDays; day++) {
      const isToday = viewYear === todayDate.getFullYear() && viewMonth === todayDate.getMonth() && day === todayDate.getDate();
      const isSel = pickedDate && viewYear === pickedDate.getFullYear() && viewMonth === pickedDate.getMonth() && day === pickedDate.getDate();
      html += `<button type="button" class="lt-cal-day ${isToday ? 'is-today' : ''} ${isSel ? 'is-selected' : ''}" data-pick-day="${day}">${day}</button>`;
    }
    daysEl.innerHTML = html;
    daysEl.querySelectorAll('[data-pick-day]').forEach((b) => {
      b.onclick = () => {
        pickedDate = new Date(viewYear, viewMonth, Number(b.dataset.pickDay));
        syncPickedToInput();
        renderCalendar();
      };
    });
  };

  ltToggle.onclick = () => {
    const show = ltPopover.style.display === 'none';
    ltPopover.style.display = show ? 'block' : 'none';
    if (show) renderCalendar();
  };
  document.getElementById('lt-cal-prev').onclick = () => {
    viewMonth--;
    if (viewMonth < 0) { viewMonth = 11; viewYear--; }
    renderCalendar();
  };
  document.getElementById('lt-cal-next').onclick = () => {
    viewMonth++;
    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    renderCalendar();
  };
  ltHr.onchange = () => { if (!pickedDate) pickedDate = new Date(); syncPickedToInput(); renderCalendar(); };
  ltMin.onchange = () => { if (!pickedDate) pickedDate = new Date(); syncPickedToInput(); renderCalendar(); };

  containerEl.querySelectorAll('[data-lt-preset]').forEach((b) => {
    b.onclick = () => {
      const mode = b.dataset.ltPreset;
      const now = new Date();
      if (mode === 'clear') {
        pickedDate = null;
      } else {
        if (mode === 'tomorrow16') now.setDate(now.getDate() + 1);
        if (mode === 'fri15') {
          const diff = (5 - now.getDay() + 7) % 7 || 7;
          now.setDate(now.getDate() + diff);
        }
        pickedDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        viewYear = pickedDate.getFullYear();
        viewMonth = pickedDate.getMonth();
        ltHr.value = mode === 'fri15' ? '15' : '16';
        ltMin.value = '00';
      }
      syncPickedToInput();
      renderCalendar();
    };
  });

  syncPickedToInput();

  document.getElementById('btn-lt-open').onclick = () => {
    const p = document.getElementById('lt-new-period').value.trim();
    const closeAt = ltCloseInp.value;
    if (!p) return Swal.fire('แจ้งเตือน', 'ระบุชื่องวดก่อน', 'warning');
    runAdminCall(() => adminCreateLottoPeriod(p, closeAt || null), reloadAdmin);
  };
  document.getElementById('btn-lt-close').onclick = () => runAdminCall(() => adminCloseLottoSales(), reloadAdmin);
  containerEl.querySelectorAll('[data-del-lotto]').forEach((b) => {
    b.onclick = async () => {
      const c = await Swal.fire({
        icon: 'warning',
        title: 'ยืนยันลบงวดสลากนี้?',
        text: 'หากมีนักเรียนซื้อสลากในงวดนี้ไปแล้ว ระบบจะคืนเงิน 80 MTB/ใบ ให้อัตโนมัติ',
        showCancelButton: true,
        confirmButtonText: 'ยืนยันลบ & คืนเงิน'
      });
      if (c.isConfirmed) await runAdminCall(() => adminDeleteLottoPeriod(b.dataset.delLotto), reloadAdmin);
    };
  });
  document.getElementById('btn-lt-announce').onclick = () => {
    const payload = {
      period: document.getElementById('lt-ann-period').value,
      p1: document.getElementById('lt-p1').value.trim(),
      p2: document.getElementById('lt-p2').value.trim(),
      p3f1: document.getElementById('lt-f1').value.trim(),
      p3f2: document.getElementById('lt-f2').value.trim(),
      p3b1: document.getElementById('lt-b1').value.trim(),
      p3b2: document.getElementById('lt-b2').value.trim()
    };
    if (!payload.period || payload.p1.length !== 6 || payload.p2.length !== 2) return Swal.fire('ข้อมูลไม่ครบ', 'กรอกเลขรางวัลให้ครบหลักครับ', 'warning');
    runAdminCall(() => adminAnnounceLotto(payload), reloadAdmin);
  };
}