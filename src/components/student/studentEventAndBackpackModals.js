import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { normalizeDriveImageUrl, getDriveFallbackUrl } from '../../lib/driveUtils.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { playSfx } from '../../lib/soundFx.js';
import {
  getStudentFabState,
  claimCampaignCheckin,
  openBackpackPacks,
  openBackpackGift
} from '../../services/rpgService.js';
import { openInteractivePackModal, PACK_COVER_IMAGE_URL } from '../tcg/tcgPackOpener.js';

const THEME_META = {
  launch: { badge: 'GRAND LAUNCH V1.1', accent: '#fcd34d', grad: 'linear-gradient(135deg, rgba(245,158,11,0.22), rgba(124,58,237,0.25))', icon: 'sparkles' },
  newyear: { badge: 'NEW YEAR FESTIVAL', accent: '#fde047', grad: 'linear-gradient(135deg, rgba(245,158,11,0.26), rgba(220,38,38,0.22))', icon: 'crown' },
  childrensday: { badge: "CHILDREN'S DAY", accent: '#2dd4bf', grad: 'linear-gradient(135deg, rgba(45,212,191,0.24), rgba(56,189,248,0.24))', icon: 'gift' },
  christmas: { badge: 'MERRY CHRISTMAS', accent: '#f87171', grad: 'linear-gradient(135deg, rgba(220,38,38,0.24), rgba(16,185,129,0.24))', icon: 'star' },
  custom: { badge: 'SPECIAL EVENT', accent: '#c084fc', grad: 'linear-gradient(135deg, rgba(139,92,246,0.26), rgba(245,158,11,0.2))', icon: 'star' }
};

function formatCountdown(endAtIso) {
  const diff = new Date(endAtIso).getTime() - Date.now();
  if (diff <= 0) return 'หมดเขตแล้ว';
  const days = Math.floor(diff / 86400000);
  const hrs = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (days > 0) return `เหลือ ${days} วัน ${hrs} ชม.`;
  return `เหลือ ${hrs} ชม. ${mins} นาที`;
}

function buildDayRewardChips(rw) {
  const chips = [];
  if (Number(rw.reward_mtb) > 0) chips.push(`<span class="ev-chip is-mtb">+${Number(rw.reward_mtb).toLocaleString()} MTB</span>`);
  if (Number(rw.reward_mtc) > 0) chips.push(`<span class="ev-chip is-mtc">+${Number(rw.reward_mtc).toLocaleString()} MTC</span>`);
  if (Number(rw.reward_pack_qty) > 0) chips.push(`<span class="ev-chip is-pack">ซองการ์ด ×${Number(rw.reward_pack_qty)}</span>`);
  if (Number(rw.reward_points) > 0) chips.push(`<span class="ev-chip is-pts">+${Number(rw.reward_points)} พอยต์</span>`);
  if (Number(rw.reward_tcg_exp) > 0) chips.push(`<span class="ev-chip is-exp">+${Number(rw.reward_tcg_exp)} TCG EXP</span>`);
  if (Number(rw.reward_stamina) > 0) chips.push(`<span class="ev-chip is-stam">+${Number(rw.reward_stamina)} Stamina</span>`);
  if (rw.reward_mw_item_code && Number(rw.reward_mw_item_qty) > 0) {
    const label = rw.reward_mw_item_code === '__RANDOM__' ? 'สุ่มไอเทม MW' : (rw.mw_item_name || rw.reward_mw_item_code);
    chips.push(`<span class="ev-chip is-item">${escapeHtml(label)} ×${Number(rw.reward_mw_item_qty)}</span>`);
  }
  const g = rw.reward_gift_box_json;
  if (g && g.title) {
    chips.push(`<span class="ev-chip is-gift">${escapeHtml(g.title)} ×1</span>`);
  }
  return chips.join('');
}

// ============================================================================
// 1) MODAL เช็คอินกิจกรรม 7 วัน (แสดงเฉพาะช่วงเวลาแคมเปญ)
// ============================================================================
export async function openEventCheckinModal({ fabState = null, onReload, onRefreshFab, onCelebrate } = {}) {
  document.getElementById('global-loader').style.display = 'flex';
  let state = fabState;
  try {
    state = await getStudentFabState();
    document.getElementById('global-loader').style.display = 'none';
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    return Swal.fire('ผิดพลาด', err.message, 'error');
  }

  const camp = state?.active_campaign;
  if (!state?.enabled || !camp) {
    if (onRefreshFab) onRefreshFab();
    return Swal.fire('หมดเขตรับรางวัลแล้ว', 'ขณะนี้ไม่มีกิจกรรมเช็คอิน 7 วันที่เปิดรับอยู่ครับ', 'info');
  }

  const theme = THEME_META[camp.theme_key] || THEME_META.launch;
  const claimed = Number(camp.days_claimed || 0);
  const maxDays = Number(camp.max_days || 7);
  const canClaim = Boolean(camp.can_claim_today) && claimed < maxDays;
  const targetDay = claimed + 1;
  const pct = Math.min(100, Math.round((claimed / maxDays) * 100));
  const rewards = Array.isArray(camp.rewards) ? camp.rewards : [];

  const cardsHtml = rewards.map((rw) => {
    const d = Number(rw.day_number);
    const isDone = d <= claimed;
    const isReady = canClaim && d === targetDay;
    const isGrand = d === 7;
    const hasPackOrGift = Number(rw.reward_pack_qty) > 0 || Boolean(rw.reward_gift_box_json?.title);
    return `
      <div class="ev7-day-card ${isDone ? 'is-done' : ''} ${isReady ? 'is-ready' : ''} ${isGrand ? 'is-grand' : ''}"
           ${isReady ? 'data-ev7-claim-card="1"' : ''}>
        ${isReady ? '<span class="ev7-ribbon">รับวันนี้!</span>' : ''}
        ${isDone ? `<span class="ev7-done-tick">${iconHtml('check', 11)}</span>` : ''}
        <div class="ev7-day-top">
          <span class="font-num ev7-day-num">วันที่ ${d}${isGrand ? ' · GRAND' : ''}</span>
          <span class="ev7-day-ico" style="color:${isDone ? '#10b981' : theme.accent};">
            ${hasPackOrGift ? iconHtml(rw.reward_gift_box_json?.title ? 'gift' : 'layers', 17) : iconHtml('sparkles', 17)}
          </span>
        </div>
        <div class="ev7-day-title">${escapeHtml(rw.reward_title || `รางวัลวันที่ ${d}`)}</div>
        <div class="ev7-chips-wrap">${buildDayRewardChips(rw)}</div>
      </div>
    `;
  }).join('');

  const r = await Swal.fire({
    title: escapeHtml(camp.title),
    width: 'min(95vw, 680px)',
    customClass: { popup: 'ev7-swal-popup' },
    html: `
      <div class="ev7-wrap">
        <div class="ev7-hero" style="background:${theme.grad}; border-color:${theme.accent}66;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <span class="badge-arcane badge-gold font-num" style="border-color:${theme.accent}; color:${theme.accent};">
              ${iconHtml(theme.icon, 13)} ${theme.badge}
            </span>
            <span class="ev7-timer font-num">
              ${iconHtml('clock', 13)} ${formatCountdown(camp.end_at)}
            </span>
          </div>
          ${camp.subtitle ? `<p class="ev7-subtitle">${escapeHtml(camp.subtitle)}</p>` : ''}
          <div class="ev7-progress-row">
            <span class="font-num">ความคืบหน้า: <b>${claimed} / ${maxDays} วัน</b></span>
            <span style="font-size:0.72rem; color:#cbd5e1;">รับครบ 7 วันภายในช่วงกิจกรรม (ไม่ต้องติดกัน)</span>
          </div>
          <div class="ev7-progress-track">
            <div class="ev7-progress-fill" style="width:${pct}%; background:linear-gradient(90deg, #2dd4bf, ${theme.accent});"></div>
          </div>
        </div>

        <div class="ev7-grid">${cardsHtml}</div>

        <div class="ev7-footer-note">
          ${iconHtml('package', 14)} ซองการ์ดและกล่องของขวัญที่ได้รับจะถูกเก็บไว้ใน <b>"กระเป๋าเก็บของ"</b> บนปุ่มรูปดาว (เปิดเมื่อไหร่ก็ได้!)
        </div>
      </div>
    `,
    showCancelButton: true,
    showConfirmButton: canClaim,
    confirmButtonText: `กดรับรางวัลวันที่ ${targetDay}!`,
    cancelButtonText: 'ปิด',
    confirmButtonColor: '#f59e0b',
    didOpen: () => {
      refreshIcons();
      document.querySelectorAll('[data-ev7-claim-card]').forEach((el) => {
        el.onclick = () => Swal.clickConfirm();
      });
    }
  });

  if (!r.isConfirmed) return;

  document.getElementById('global-loader').style.display = 'flex';
  try {
    const out = await claimCampaignCheckin(camp.id);
    document.getElementById('global-loader').style.display = 'none';
    playSfx('coin');
    if (targetDay === 7) setTimeout(() => playSfx('victory'), 150);
    if (onCelebrate) onCelebrate(targetDay === 7);

    const lvMsg = out.leveled_to ? `<div style="margin-top:8px; color:#fcd34d;"><b>TCG Level Up! ➔ Lv.${out.leveled_to}</b> (+3 Stat Points)</div>` : '';
    await Swal.fire({
      icon: 'success',
      title: `เช็คอินกิจกรรมวันที่ ${out.day} สำเร็จ!`,
      html: `<div style="font-size:0.9rem; line-height:1.55;">${escapeHtml(out.message)}${lvMsg}</div>`,
      confirmButtonText: 'เยี่ยมเลย!',
      confirmButtonColor: '#2dd4bf'
    });

    if (onRefreshFab) await onRefreshFab();
    if (onReload) onReload();
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('รับรางวัลไม่สำเร็จ', err.message, 'error');
  }
}

// ============================================================================
// 2) MODAL กระเป๋าเก็บของ (Backpack: ซองการ์ด + กล่องของขวัญ + ไอเทม Math World)
// ============================================================================
export async function openBackpackModal({ initialTab = 'all', onReload, onRefreshFab, onCelebrate } = {}) {
  document.getElementById('global-loader').style.display = 'flex';
  let state;
  try {
    state = await getStudentFabState();
    document.getElementById('global-loader').style.display = 'none';
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    return Swal.fire('ผิดพลาด', err.message, 'error');
  }

  if (!state?.enabled) {
    return Swal.fire('ยังไม่เปิดใช้งาน', 'ระบบกระเป๋าเก็บของยังไม่เปิดใช้งานในขณะนี้', 'info');
  }

  let activeTab = initialTab;
  const bpItems = Array.isArray(state.backpack_items) ? state.backpack_items : [];
  const mwItems = Array.isArray(state.mw_items) ? state.mw_items : [];
  const stdPack = bpItems.find((x) => x.item_type === 'standard_pack');
  const packQty = Number(stdPack?.quantity || 0);
  const giftBoxes = bpItems.filter((x) => x.item_type === 'gift_box' && Number(x.quantity) > 0);
  const totalMwQty = mwItems.reduce((s, x) => s + Number(x.quantity || 0), 0);

  const renderPackCard = () => {
    if (packQty <= 0) return '';
    const batchQty = Math.min(5, packQty);
    return `
      <div class="bp-card is-pack">
        <div class="bp-art-box">
          <img src="${PACK_COVER_IMAGE_URL}" alt="Math TCG Standard Pack"
               onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
          <div class="bp-art-fallback" style="display:none;">${iconHtml('layers', 28)}</div>
          <span class="bp-qty-pill font-num">×${packQty}</span>
        </div>
        <div class="bp-card-body">
          <div class="bp-card-head">
            <b>ซองการ์ดมาตรฐาน Math TCG</b>
            <span class="badge-arcane badge-gold font-num" style="font-size:0.64rem;">5 ใบ/ซอง</span>
          </div>
          <p class="bp-card-desc">เรตสุ่มและโบนัสค่าโชคเดียวกับร้านค้าการ์ด กดเปิดเพื่อตัดซองลุ้นการ์ดได้ทุกเมื่อ!</p>
          ${stdPack?.source_label ? `<div class="bp-source-tag">ล่าสุด: ${escapeHtml(stdPack.source_label)}</div>` : ''}
          <div class="bp-card-actions">
            <button type="button" class="btn-gold" data-bp-open-pack="1" style="padding:7px 12px; font-size:0.78rem;">
              ${iconHtml('scissors', 14)} เปิด 1 ซอง
            </button>
            ${packQty > 1 ? `
              <button type="button" class="btn-arcane" data-bp-open-pack="${batchQty}" style="padding:7px 12px; font-size:0.78rem;">
                ${iconHtml('sparkles', 14)} เปิด ${batchQty} ซอง
              </button>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  };

  const renderGiftCards = () => giftBoxes.map((gb) => {
    const p = gb.payload_json || {};
    const preview = [];
    if (Number(p.mtb) > 0) preview.push(`+${Number(p.mtb).toLocaleString()} MTB`);
    if (Number(p.mtb_max) > Number(p.mtb_min || 0)) preview.push(`ลุ้น ${Number(p.mtb_min || 0).toLocaleString()}–${Number(p.mtb_max).toLocaleString()} MTB`);
    if (Number(p.mtc) > 0) preview.push(`+${Number(p.mtc).toLocaleString()} MTC`);
    if (Number(p.mtc_max) > Number(p.mtc_min || 0)) preview.push(`ลุ้น ${Number(p.mtc_min || 0).toLocaleString()}–${Number(p.mtc_max).toLocaleString()} MTC`);
    if (Number(p.pack_qty) > 0) preview.push(`ซองการ์ด ×${Number(p.pack_qty)}`);
    if (Number(p.points) > 0) preview.push(`+${Number(p.points)} พอยต์`);
    if (Number(p.tcg_exp) > 0) preview.push(`+${Number(p.tcg_exp)} TCG EXP`);
    if (Number(p.stamina) > 0) preview.push(`+${Number(p.stamina)} Stamina`);
    if (p.mw_item_code && Number(p.mw_item_qty) > 0) preview.push(`ไอเทม Math World ×${Number(p.mw_item_qty)}`);

    return `
      <div class="bp-card is-gift">
        <div class="bp-art-box is-chest">
          <img src="/ui/chest-closed.png" alt="Gift Box"
               onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
          <div class="bp-art-fallback" style="display:none; color:#fcd34d;">${iconHtml('gift', 28)}</div>
          <span class="bp-qty-pill font-num">×${Number(gb.quantity)}</span>
        </div>
        <div class="bp-card-body">
          <div class="bp-card-head">
            <b>${escapeHtml(gb.title)}</b>
            <span class="badge-arcane badge-violet font-num" style="font-size:0.64rem;">ของขวัญ</span>
          </div>
          <p class="bp-card-desc">${escapeHtml(gb.description || 'กดเปิดเพื่อรับรางวัลพิเศษ!')}</p>
          ${preview.length > 0 ? `<div class="bp-preview-line font-num">ข้างใน: ${escapeHtml(preview.join(' · '))}</div>` : ''}
          ${gb.source_label ? `<div class="bp-source-tag">จาก: ${escapeHtml(gb.source_label)}</div>` : ''}
          <div class="bp-card-actions">
            <button type="button" class="btn-tavern-gold" data-bp-open-gift="${escapeAttr(gb.id)}" style="padding:7px 14px; font-size:0.78rem;">
              ${iconHtml('gift', 14)} เปิดกล่องเลย!
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  const renderMwItemCards = () => mwItems.map((it) => {
    const u = normalizeDriveImageUrl(it.pic_url, 300, true);
    const fb = getDriveFallbackUrl(it.pic_url, 300);
    return `
      <div class="bp-card is-mw">
        <div class="bp-art-box is-mw-item">
          ${u
            ? `<img src="${escapeAttr(u)}" data-fb="${escapeAttr(fb)}" referrerpolicy="no-referrer" alt="${escapeAttr(it.name)}"
                    onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
               <div class="bp-art-fallback" style="display:none; color:#5eead4;">${iconHtml(it.icon_name || 'package', 24)}</div>`
            : `<div class="bp-art-fallback" style="color:#5eead4;">${iconHtml(it.icon_name || 'package', 24)}</div>`}
          <span class="bp-qty-pill font-num">×${Number(it.quantity)}</span>
        </div>
        <div class="bp-card-body">
          <div class="bp-card-head">
            <b>${escapeHtml(it.name)}</b>
            <span class="badge-arcane badge-cyan font-num" style="font-size:0.64rem;">Math World</span>
          </div>
          <p class="bp-card-desc">${escapeHtml(it.description || '-')}</p>
          <div class="bp-source-tag" style="color:#5eead4;">ใช้งานได้ที่แท็บ Math World &gt; คลาส &amp; สกิลลับ</div>
        </div>
      </div>
    `;
  }).join('');

  const buildTabsHtml = () => {
    const tabs = [
      { key: 'all', label: `ทั้งหมด (${packQty + giftBoxes.length + totalMwQty})` },
      { key: 'packs', label: `ซองการ์ด (${packQty})` },
      { key: 'gifts', label: `กล่องของขวัญ (${giftBoxes.length})` },
      { key: 'mw', label: `ไอเทม Math World (${totalMwQty})` }
    ];
    return tabs.map((t) =>
      `<button type="button" class="log-filter-pill ${activeTab === t.key ? 'active' : ''}" data-bp-tab="${t.key}">${t.label}</button>`
    ).join('');
  };

  const buildBodyHtml = () => {
    const parts = [];
    if (activeTab === 'all' || activeTab === 'packs') parts.push(renderPackCard());
    if (activeTab === 'all' || activeTab === 'gifts') parts.push(renderGiftCards());
    if (activeTab === 'all' || activeTab === 'mw') parts.push(renderMwItemCards());
    const joined = parts.filter(Boolean).join('');
    if (!joined) {
      return `
        <div class="bp-empty-state">
          ${iconHtml('package', 34)}
          <b>กระเป๋าในหมวดนี้ยังว่างอยู่</b>
          <span>รับซองการ์ดและกล่องของขวัญได้จากกิจกรรมเช็คอิน 7 วัน หรือรางวัลจากคุณครู</span>
        </div>
      `;
    }
    return `<div class="bp-cards-list">${joined}</div>`;
  };

  await Swal.fire({
    title: 'กระเป๋าเก็บของ (Backpack)',
    width: 'min(95vw, 680px)',
    customClass: { popup: 'swal-history-modal' },
    html: `
      <div style="text-align:left; width:100%; min-width:0;">
        <div style="font-size:0.75rem; color:var(--text-secondary); text-align:center; margin-bottom:10px;">
          เก็บซองการ์ดที่ยังไม่เปิด กล่องของขวัญจากเทศกาล/คุณครู และไอเทม Math World ไว้ในที่เดียว
        </div>
        <div id="bp-tabs-bar" class="log-filter-bar">${buildTabsHtml()}</div>
        <div id="bp-items-scroll" style="max-height:56vh; overflow-y:auto; padding-right:3px;">${buildBodyHtml()}</div>
      </div>
    `,
    showConfirmButton: false,
    showCloseButton: true,
    didOpen: () => {
      const bindInside = () => {
        refreshIcons();
        const bar = document.getElementById('bp-tabs-bar');
        const list = document.getElementById('bp-items-scroll');

        bar?.querySelectorAll('[data-bp-tab]').forEach((b) => {
          b.onclick = () => {
            activeTab = b.dataset.bpTab;
            bar.innerHTML = buildTabsHtml();
            list.innerHTML = buildBodyHtml();
            bindInside();
          };
        });

        list?.querySelectorAll('[data-bp-open-pack]').forEach((b) => {
          b.onclick = async () => {
            const qty = Number(b.dataset.bpOpenPack || 1);
            document.getElementById('global-loader').style.display = 'flex';
            try {
              const out = await openBackpackPacks(qty);
              document.getElementById('global-loader').style.display = 'none';
              Swal.close();
              openInteractivePackModal(
                out.cards || [],
                out.packs_opened || qty,
                async () => {
                  if (onRefreshFab) await onRefreshFab();
                  if (onReload) onReload();
                },
                {
                  title: `เปิดซองจากกระเป๋า (${out.packs_opened} ซอง · ${(out.cards || []).length} ใบ)`,
                  closeLabel: 'เก็บเข้าคลังการ์ด'
                }
              );
            } catch (err) {
              document.getElementById('global-loader').style.display = 'none';
              Swal.fire('เปิดซองไม่สำเร็จ', err.message, 'error');
            }
          };
        });

        list?.querySelectorAll('[data-bp-open-gift]').forEach((b) => {
          b.onclick = async () => {
            const id = b.dataset.bpOpenGift;
            document.getElementById('global-loader').style.display = 'flex';
            try {
              const out = await openBackpackGift(id);
              document.getElementById('global-loader').style.display = 'none';
              playSfx('coin');
              setTimeout(() => playSfx('victory'), 140);
              if (onCelebrate) onCelebrate(true);
              const lvMsg = out.leveled_to ? `<div style="margin-top:8px; color:#fcd34d;"><b>TCG Level Up! ➔ Lv.${out.leveled_to}</b> (+3 Stat Points)</div>` : '';
              const packHint = Number(out.pack_qty) > 0 ? `<div style="margin-top:6px; font-size:0.78rem; color:#5eead4;">*ซองการ์ดถูกเก็บในกระเป๋าแล้ว สามารถกดเปิดต่อได้ทันที!</div>` : '';
              await Swal.fire({
                icon: 'success',
                title: `เปิด ${out.title} สำเร็จ!`,
                html: `<div style="font-size:0.9rem; line-height:1.55;">${escapeHtml(out.summary)}${lvMsg}${packHint}</div>`,
                confirmButtonText: 'รับทราบ!',
                confirmButtonColor: '#2dd4bf'
              });
              if (onRefreshFab) await onRefreshFab();
              if (onReload) onReload();
              openBackpackModal({ initialTab: activeTab, onReload, onRefreshFab, onCelebrate });
            } catch (err) {
              document.getElementById('global-loader').style.display = 'none';
              Swal.fire('เปิดกล่องไม่สำเร็จ', err.message, 'error');
            }
          };
        });
      };
      bindInside();
    }
  });
}