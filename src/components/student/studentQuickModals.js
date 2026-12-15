import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { normalizeDriveImageUrl, getDriveFallbackUrl } from '../../lib/driveUtils.js';
import { isAppInstalled, promptAddToHomeScreen } from '../../lib/pwaInstall.js';
import { prepareUploadPayload } from '../../lib/imageUtils.js';
import { escapeHtml } from '../../lib/sanitize.js';
import { playSfx } from '../../lib/soundFx.js';
import { openRealWorldTourModal } from './onboardingGuide.js';
import {
  performDailyCheckin,
  getShopBundle,
  buyShopItem,
  getActivityLogs,
  buyStudentManual,
  getSpecialSubmissions,
  submitAssignmentToDriveAndDb,
  healNegativeStats
} from '../../services/rpgService.js';

export function mountQuickActionFab({ profile, rpg, checkin, onReload }) {
  const existing = document.getElementById('quick-fab-root');
  if (existing) existing.remove();

  const wrap = document.createElement('div');
  wrap.id = 'quick-fab-root';
  wrap.className = 'quick-fab-root';
  wrap.innerHTML = `
    <div id="quick-fab-drawer" class="quick-fab-drawer">
      <button class="quick-fab-item fab-color-checkin" data-qact="checkin" data-label="เช็คอินรายวัน" aria-label="เช็คอินรายวัน">${iconHtml('calendar-check', 20)}</button>
      <button class="quick-fab-item fab-color-shop" data-qact="shop" data-label="ร้านค้าสหกรณ์" aria-label="ร้านค้าสหกรณ์">${iconHtml('store', 20)}</button>
      <button class="quick-fab-item fab-color-special" data-qact="special" data-label="ส่งงานพิเศษ" aria-label="ส่งงานพิเศษ">${iconHtml('star', 20)}</button>
      <button class="quick-fab-item fab-color-history" data-qact="history" data-label="ประวัติกิจกรรม" aria-label="ประวัติกิจกรรม">${iconHtml('history', 20)}</button>
      <button class="quick-fab-item fab-color-history" data-qact="tour" data-label="สอนใช้งานทีละขั้น" aria-label="สอนใช้งานทีละขั้น">${iconHtml('compass', 20)}</button>
      <button class="quick-fab-item fab-color-guide" data-qact="guide" data-label="คู่มือนักเรียน" aria-label="คู่มือนักเรียน">${iconHtml('book-open', 20)}</button>
      ${!isAppInstalled() ? `<button class="quick-fab-item fab-color-install" data-qact="install" data-label="เพิ่มลงหน้าจอหลัก" aria-label="เพิ่มลงหน้าจอหลัก">${iconHtml('smartphone', 20)}</button>` : ''}
    </div>
    <button id="quick-fab-toggle" class="quick-fab-main" title="เมนูด่วน">
      ${iconHtml('sparkles', 22)}
    </button>
  `;
  document.body.appendChild(wrap);
  refreshIcons();

  const drawer = document.getElementById('quick-fab-drawer');
  const toggleBtn = document.getElementById('quick-fab-toggle');
  toggleBtn.onclick = () => {
    const isOpen = drawer.classList.toggle('open');
    toggleBtn.classList.toggle('is-open', isOpen);
  };

  wrap.querySelectorAll('[data-qact]').forEach((btn) => {
    btn.onclick = () => {
      drawer.classList.remove('open');
      toggleBtn.classList.remove('is-open');
      const act = btn.dataset.qact;
      if (act === 'checkin') openCheckinModal(checkin, onReload);
      if (act === 'shop') openShopModal(profile, rpg, onReload);
      if (act === 'special') openSpecialWorkModal(profile, onReload);
      if (act === 'history') openHistoryModal(profile);
      if (act === 'tour') openRealWorldTourModal(profile, profile?.use_academic !== false);
      if (act === 'guide') openDungeonManualModal(rpg, onReload);
      if (act === 'install') promptAddToHomeScreen();
    };
  });
}

// 1. ระบบตรวจสอบสถานะติดลบอัตโนมัติ
export async function checkAndHealNegativeStats(onReload) {
  try {
    const res = await healNegativeStats();
    if (!res || !res.needed) return;

    if (res.fully_healed) {
      await Swal.fire({
        icon: 'warning',
        title: 'แจ้งเตือนสถานะติดลบ!',
        html: `ระบบได้หัก <b>พอยต์ (${res.pts_used})</b> และ <b>เงินสด (${Number(res.money_paid).toLocaleString()} MTB)</b> เพื่อรักษาสถานะให้กลับมาปกติเรียบร้อยแล้ว`,
        confirmButtonColor: '#2dd4bf'
      });
      onReload();
    } else {
      await Swal.fire({
        icon: 'error',
        title: 'เงินและพอยต์ไม่พอรักษา!',
        html: `ระบบดึงพอยต์ (${res.pts_used}) และเงินสด (${Number(res.money_paid).toLocaleString()} MTB) ไปแล้ว แต่สถานะยังติดลบอยู่ <b>${res.remaining_deficit} หน่วย</b><br>กรุณาส่งงานพิเศษผ่านเมนูด่วนเพื่อรับพอยต์มาฟื้นฟูครับ`,
        confirmButtonColor: '#ef4444'
      });
    }
  } catch (e) {
    console.warn('Negative check:', e.message);
  }
}

// 2. เช็คอินรายวัน 30 วัน (โฉมใหม่)
export async function openCheckinModal(checkin, onReload) {
  const curDay = checkin?.current_day || 0;
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const canCheck = checkin?.last_checkin_date !== todayStr;

  const getIcon = (d) => {
    if (d === 30) return 'crown';
    if (d % 5 === 0) return 'sparkles';
    if ([1, 8, 12, 18, 24].includes(d)) return 'coins';
    if ([2, 9, 16, 23].includes(d)) return 'zap';
    if ([3, 11, 19, 26].includes(d)) return 'smile';
    if ([4, 13, 21, 28].includes(d)) return 'brain';
    if ([6, 14, 22, 29].includes(d)) return 'briefcase';
    return 'clover';
  };

  let gridHtml = '<div style="display:grid; grid-template-columns: repeat(5, 1fr); gap:8px; max-height:46vh; overflow-y:auto; padding:4px;">';
  for (let d = 1; d <= 30; d++) {
    const done = d <= curDay;
    const active = canCheck && d === (curDay >= 30 ? 1 : curDay + 1);
    gridHtml += `
      <div style="padding:8px 4px; border-radius:10px; border:1px solid ${active ? '#f59e0b' : (done ? '#10b981' : 'var(--border-subtle)')}; background:${done ? 'rgba(16,185,129,0.12)' : (active ? 'rgba(245,158,11,0.16)' : 'rgba(7,10,16,0.65)')}; text-align:center;">
        <div class="font-num" style="font-size:0.78rem; font-weight:700; color:${active ? '#fcd34d' : '#fff'};">${d}</div>
        <div style="color:${done ? '#10b981' : (active ? '#fcd34d' : '#94a3b8')}; margin-top:3px;">${iconHtml(done ? 'check-circle-2' : getIcon(d), 16)}</div>
      </div>
    `;
  }
  gridHtml += '</div>';

  const r = await Swal.fire({
    title: 'เช็คอินรายวัน 30 วัน',
    html: `
      <p style="font-size:0.8rem; margin-bottom:10px;">วันที่ 5, 10, 15, 20, 25 แจกเงินสด + พอยต์สเตตัส! วันที่ 30 แจกแจ็กพอต 15,000 MTB + โชค +5 + พอยต์ +3</p>
      ${gridHtml}
    `,
    showCancelButton: true,
    showConfirmButton: canCheck,
    confirmButtonText: `รับรางวัลวันที่ ${curDay >= 30 ? 1 : curDay + 1}`,
    cancelButtonText: 'ปิด',
    confirmButtonColor: '#8b5cf6',
    didOpen: () => refreshIcons()
  });

  if (!r.isConfirmed) return;
  document.getElementById('global-loader').style.display = 'flex';
  try {
    const res = await performDailyCheckin();
    document.getElementById('global-loader').style.display = 'none';
    playSfx('coin');
    await Swal.fire('เช็คอินสำเร็จ', res.message, 'success');
    onReload();
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ไม่สามารถเช็คอินได้', err.message, 'error');
  }
}

const normalizeShopPicUrl = (url) => normalizeDriveImageUrl(url, 400);
const getShopFallbackUrl = (url) => getDriveFallbackUrl(url, 400);

// 3. ร้านค้าสหกรณ์
export async function openShopModal(profile, rpg, onReload) {
  document.getElementById('global-loader').style.display = 'flex';
  try {
    const items = await getShopBundle(profile.id);
    document.getElementById('global-loader').style.display = 'none';

    const formatStatTag = (label, val) => {
      const n = Number(val || 0);
      if (!n) return '';
      return `${label}${n > 0 ? '+' : ''}${n} `;
    };

    const itemsHtml = items.map((it) => {
      const canBuy = it.remains > 0 && Number(rpg.cash) >= Number(it.price);
      const imgUrl = normalizeShopPicUrl(it.pic_url);
      const fbUrl = getShopFallbackUrl(it.pic_url);
      const safeName = String(it.name || '').replace(/"/g, '&quot;');
      const fallbackIcon = String(it.special_effect || '').includes('โชค') ? 'sparkles' : 'shopping-bag';

      return `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; background:rgba(7,10,16,0.7); border:1px solid var(--border-subtle); border-radius:12px; padding:10px 12px; margin-bottom:10px; text-align:left;">
          <div style="width:56px; height:56px; border-radius:12px; overflow:hidden; flex-shrink:0; border:1.5px solid var(--border-arcane); background:#0f1623; display:flex; align-items:center; justify-content:center; color:var(--spore-cyan);">
            ${imgUrl
              ? `<img src="${imgUrl}" data-fallback="${fbUrl}" alt="${safeName}" referrerpolicy="no-referrer" loading="lazy"
                      style="width:100%; height:100%; object-fit:cover; display:block;"
                      onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                 <span style="display:none; width:100%; height:100%; align-items:center; justify-content:center;">${iconHtml(fallbackIcon, 24)}</span>`
              : iconHtml(fallbackIcon, 24)}
          </div>
          <div style="flex:1; min-width:0;">
            <b style="color:#fff;">${it.name}</b> <span class="badge-arcane badge-cyan font-num">เหลือ ${it.remains}/${it.max_qty}</span>
            <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:4px;">
              ${formatStatTag('พลังงาน', it.stat_energy)}${formatStatTag('ความรู้', it.stat_knowledge)}${formatStatTag('ความสุข', it.stat_happiness)}${formatStatTag('เครดิต', it.stat_credit)}
              ${it.special_effect ? `<span style="color:#fcd34d;">[${it.special_effect}]</span>` : ''}
            </div>
          </div>
          <div style="text-align:right; flex-shrink:0;">
            <div class="font-num" style="color:var(--arcane-gold-light); font-weight:700; margin-bottom:4px;">${Number(it.price).toLocaleString()} MTB</div>
            <button class="btn-arcane" style="padding:6px 12px; font-size:0.78rem;" ${!canBuy ? 'disabled' : ''}
              data-buy-item="${it.code}" data-name="${safeName}" data-price="${it.price}" data-rem="${it.remains}"
              data-pic="${imgUrl}" data-fb="${fbUrl}">ซื้อ</button>
          </div>
        </div>
      `;
    }).join('');

    await Swal.fire({
      title: 'ร้านค้าสหกรณ์ดันเจี้ยน',
      html: `
        <div style="margin-bottom:12px; font-size:0.88rem;">เงินสดของคุณ: <b class="font-num" style="color:var(--spore-cyan);">${Number(rpg.cash).toLocaleString()} MTB</b></div>
        <div style="max-height:52vh; overflow-y:auto; padding-right:4px;">${itemsHtml || '<p style="color:var(--text-muted);">ยังไม่มีสินค้าในร้านค้า (ครูสามารถนำเข้าผ่าน CSV ได้)</p>'}</div>
      `,
      showConfirmButton: false,
      showCloseButton: true,
      customClass: { popup: 'swal-wide' },
      didOpen: () => {
        refreshIcons();
        document.querySelectorAll('[data-buy-item]').forEach((btn) => {
          btn.onclick = async () => {
            const { buyItem, name, price, rem, pic, fb } = {
              buyItem: btn.dataset.buyItem,
              name: btn.dataset.name,
              price: Number(btn.dataset.price),
              rem: Number(btn.dataset.rem),
              pic: btn.dataset.pic || '',
              fb: btn.dataset.fb || ''
            };

            const qRes = await Swal.fire({
              title: `ซื้อ ${name}`,
              html: `
                <div style="text-align:center;">
                  ${pic
                    ? `<img src="${pic}" data-fallback="${fb}" referrerpolicy="no-referrer" alt="${name}"
                            style="width:88px; height:88px; object-fit:cover; border-radius:14px; border:2px solid var(--border-gold); margin:0 auto 10px; display:block;"
                            onerror="if(!this.dataset.fb && this.dataset.fallback){this.dataset.fb='1';this.src=this.dataset.fallback;}else{this.style.display='none';}" />`
                    : ''}
                  <div style="font-size:0.84rem; margin-bottom:10px;">
                    ราคาชิ้นละ <b class="font-num" style="color:var(--arcane-gold-light);">${price.toLocaleString()} MTB</b> &bull; ซื้อได้อีก <b class="font-num" style="color:var(--spore-cyan);">${rem}</b> ชิ้น
                  </div>
                  <div style="max-width:220px; margin:0 auto;">
                    <input type="number" id="shop-buy-qty" class="dungeon-input font-num" value="1" min="1" max="${rem}" />
                  </div>
                  <div id="shop-buy-preview" class="font-num" style="font-size:0.84rem; margin-top:10px; min-height:22px;"></div>
                </div>
              `,
              showCancelButton: true,
              confirmButtonText: 'ยืนยันสั่งซื้อ',
              cancelButtonText: 'ยกเลิก',
              confirmButtonColor: '#2dd4bf',
              didOpen: () => {
                const qtyInp = document.getElementById('shop-buy-qty');
                const prevEl = document.getElementById('shop-buy-preview');
                const confirmBtn = Swal.getConfirmButton();
                const updatePrev = () => {
                  const q = Math.floor(Number(qtyInp.value) || 0);
                  const total = q * price;
                  const okQty = q >= 1 && q <= rem;
                  const okCash = Number(rpg.cash) >= total;
                  if (!okQty) {
                    prevEl.innerHTML = `<span style="color:#ef4444;">ระบุจำนวนระหว่าง 1 ถึง ${rem} ชิ้น</span>`;
                  } else if (!okCash) {
                    prevEl.innerHTML = `รวม <b style="color:#ef4444;">${total.toLocaleString()} MTB</b> (เงินสดไม่เพียงพอ)`;
                  } else {
                    prevEl.innerHTML = `รวมจ่าย: <b style="color:#10b981;">${total.toLocaleString()} MTB</b>`;
                  }
                  confirmBtn.disabled = !(okQty && okCash);
                };
                qtyInp.addEventListener('input', updatePrev);
                qtyInp.addEventListener('change', updatePrev);
                updatePrev();
              },
              preConfirm: () => {
                const q = Math.floor(Number(document.getElementById('shop-buy-qty').value) || 0);
                if (q < 1 || q > rem) {
                  Swal.showValidationMessage(`กรุณาระบุจำนวนตั้งแต่ 1 ถึง ${rem} ชิ้น`);
                  return false;
                }
                if (q * price > Number(rpg.cash)) {
                  Swal.showValidationMessage('เงินสดไม่เพียงพอ');
                  return false;
                }
                return q;
              }
            });

            if (!qRes.isConfirmed) return;
            document.getElementById('global-loader').style.display = 'flex';
            try {
              const out = await buyShopItem(buyItem, Number(qRes.value));
              document.getElementById('global-loader').style.display = 'none';
              playSfx(out.luck_win === false ? 'defeat' : 'coin');
              await Swal.fire(out.luck_win === false ? 'พลาดโอกาส' : 'สำเร็จ', out.message, out.luck_win === false ? 'info' : 'success');
              onReload();
            } catch (err) {
              document.getElementById('global-loader').style.display = 'none';
              Swal.fire('ไม่สำเร็จ', err.message, 'error');
            }
          };
        });
      }
    });
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ผิดพลาด', err.message, 'error');
  }
}

// 4. งานพิเศษ
export async function openSpecialWorkModal(profile, onReload) {
  const act = await Swal.fire({
    title: 'จัดการงานพิเศษ (รับพอยต์สเตตัส)',
    showDenyButton: true,
    showCancelButton: true,
    confirmButtonText: 'ส่งงานพิเศษใหม่',
    denyButtonText: 'ดูสถานะงานที่ส่งแล้ว',
    cancelButtonText: 'ปิด',
    confirmButtonColor: '#2dd4bf',
    denyButtonColor: '#8b5cf6'
  });

  if (act.isConfirmed) {
    const fRes = await Swal.fire({
      title: 'อัปโหลดงานพิเศษ (Google Drive)',
      html: `<input type="file" id="swal-spec-file" class="dungeon-input" accept="image/*,application/pdf" /><div style="font-size:0.75rem; color:#2dd4bf; margin-top:8px;">รูปภาพจากมือถือจะถูกย่อขนาดอัตโนมัติ (PDF ไม่เกิน 3MB)</div>`,
      showCancelButton: true,
      confirmButtonText: 'ส่งงาน',
      preConfirm: () => {
        const f = document.getElementById('swal-spec-file').files[0];
        if (!f) { Swal.showValidationMessage('กรุณาเลือกไฟล์'); return false; }
        if (!f.type.startsWith('image/') && f.size > 3 * 1024 * 1024) {
          Swal.showValidationMessage('ขนาดไฟล์ PDF เกิน 3MB');
          return false;
        }
        return f;
      }
    });
    if (!fRes.isConfirmed) return;

    document.getElementById('global-loader').style.display = 'flex';
    try {
      const payload = await prepareUploadPayload(fRes.value, 1400, 0.82);
      await submitAssignmentToDriveAndDb({
        userId: profile.id,
        memberId: profile.member_id,
        assignmentId: null,
        taskCode: 'SPECIAL',
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        base64Data: payload.base64Data,
        isSpecial: true
      });
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire('ส่งสำเร็จ', 'ส่งงานพิเศษเรียบร้อย รอคุณครูตรวจครับ', 'success');
      onReload();
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
      Swal.fire('ผิดพลาด', err.message, 'error');
    }
  } else if (act.isDenied) {
    const list = await getSpecialSubmissions(profile.id);
    const html = list.length === 0
      ? '<p style="color:var(--text-muted);">ยังไม่มีประวัติส่งงานพิเศษ</p>'
      : list.map((s) => `
          <div style="text-align:left; padding:10px; border-bottom:1px solid var(--border-subtle); font-size:0.84rem;">
            <div style="display:flex; justify-content:space-between;">
              <b>${new Date(s.submitted_at).toLocaleDateString('th-TH')}</b>
              <span class="badge-arcane ${s.status === 'ผ่านแล้ว' ? 'badge-cyan' : 'badge-gold'}">${s.status} ${s.points_awarded ? `(+${s.points_awarded} พอยต์)` : ''}</span>
            </div>
            <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:4px;">${escapeHtml(s.comment || '-')}</div>
          </div>
        `).join('');
    Swal.fire({ title: 'สถานะงานพิเศษของฉัน', html: `<div style="max-height:48vh; overflow-y:auto;">${html}</div>` });
  }
}

// 5. ประวัติกิจกรรม (ย้อนหลัง 3 เดือน + แยกชัดเจน: โดยรวม / การเงิน / พลังงาน / สถานะ RPG / Math TCG)
export async function openHistoryModal(profile) {
  document.getElementById('global-loader').style.display = 'flex';
  try {
    const logs = await getActivityLogs(profile.id);
    document.getElementById('global-loader').style.display = 'none';

    const analyzeLog = (l) => {
      const cat = String(l.category || '').toLowerCase();
      const det = String(l.detail || '').toLowerCase();
      const absAmt = Math.abs(Number(l.amount || 0));

      const explicitMoneyCat =
        cat.includes('เงิน') || cat.includes('ธนาคาร') || cat.includes('โอน') || cat.includes('ฝาก') ||
        cat.includes('ถอน') || cat.includes('กู้') || cat.includes('หนี้') || cat.includes('หุ้น') ||
        cat.includes('ลงทุน') || cat.includes('ธุรกิจ') || cat.includes('หวย') || cat.includes('สลาก') ||
        cat.includes('ร้านค้า') || cat.includes('สหกรณ์') || cat.includes('ภาษี') || cat.includes('สวัสดิการ') ||
        cat.includes('บำนาญ') || cat.includes('ตลาด');

      const explicitEnergyCat = cat.includes('พลังงาน') || cat.includes('energy');

      const explicitStatCat =
        cat.includes('ความรู้') || cat.includes('ความสุข') || cat.includes('ความน่าเชื่อถือ') ||
        cat.includes('เครดิต') || cat.includes('โชค') || cat.includes('สถานะ') ||
        cat.includes('สเตตัส') || cat.includes('พอยต์') || cat.includes('อัปเกรด');

      const mentionsRpgStat =
        det.includes('ความรู้') || det.includes('ความสุข') || det.includes('ความน่าเชื่อถือ') ||
        det.includes('เครดิต') || det.includes('โชค') || det.includes('พอยต์');

      const isTcg =
        cat.includes('tcg') ||
        cat.includes('math world') ||
        det.includes('tcg') ||
        det.includes('math world') ||
        det.includes('mtc') ||
        det.includes('คลาส') ||
        det.includes('ดันเจี้ยน') ||
        det.includes('การ์ด') ||
        det.includes('ซองการ์ด') ||
        det.includes('pvp') ||
        det.includes('เด็ค') ||
        det.includes('บอส');

      const isMtcEntry =
        !explicitMoneyCat && (
          det.includes('mtc') ||
          (cat.includes('math world') && !det.includes('mtb')) ||
          (cat.includes('tcg') && !det.includes('mtb') && !det.includes('฿'))
        );

      let unitType = 'other';
      if (l._forcedType === 'energy') {
        unitType = 'energy';
      } else if (l._forcedType === 'stat') {
        unitType = 'stat';
      } else if (explicitEnergyCat || (!explicitMoneyCat && !explicitStatCat && det.includes('พลังงาน') && absAmt <= 100)) {
        unitType = 'energy';
      } else if (
        explicitStatCat ||
        (!explicitMoneyCat && mentionsRpgStat && !det.includes('฿') && !det.includes('บาท') && !det.includes('mtb') && !det.includes('mtc') && absAmt < 200)
      ) {
        unitType = 'stat';
      } else if (isMtcEntry) {
        unitType = 'mtc';
      } else if (explicitMoneyCat || det.includes('mtb') || det.includes('฿') || det.includes('บาท') || absAmt >= 50) {
        unitType = 'money';
      }

      return {
        unitType,
        isMoney: unitType === 'money',
        isMtc: unitType === 'mtc',
        isEnergy: unitType === 'energy',
        isRpgStat: unitType === 'stat',
        isTcg
      };
    };

    const formatCompactAmt = (val, unitType) => {
      const n = Number(val || 0);
      if (n === 0) return '0';
      const abs = Math.abs(n);
      const sign = n > 0 ? '+' : '-';

      if (unitType === 'energy') return `${sign}${abs.toLocaleString('en-US')} พลังงาน`;

      let numTxt = '';
      if (abs >= 1e9) numTxt = `${(abs / 1e9).toFixed(2).replace(/\.?0+$/, '')}B`;
      else if (abs >= 1e6) numTxt = `${(abs / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
      else if (abs >= 1e3) numTxt = `${(abs / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
      else numTxt = abs.toLocaleString('en-US');

      if (unitType === 'money') return `${sign}${numTxt} MTB`;
      if (unitType === 'mtc') return `${sign}${numTxt} MTC`;
      return `${sign}${numTxt}`;
    };

    const formatShortDate = (iso) =>
      new Date(iso).toLocaleString('th-TH', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });

    const filters = [
      { key: 'all', label: 'โดยรวม', match: () => true },
      { key: 'money', label: 'การเงิน (MTB)', match: (m) => m.isMoney },
      { key: 'energy', label: 'พลังงาน', match: (m) => m.isEnergy },
      { key: 'rpg', label: 'สถานะ RPG', match: (m) => m.isRpgStat },
      { key: 'tcg', label: 'Math World / TCG', match: (m) => m.isTcg }
    ];

    const annotatedLogs = logs.map((l) => ({ ...l, _meta: analyzeLog(l) }));
    let activeFilter = 'all';

    const buildFilterTabsHtml = () =>
      filters.map((f) => {
        const cnt = annotatedLogs.filter((l) => f.match(l._meta)).length;
        return `<button type="button" class="log-filter-pill ${activeFilter === f.key ? 'active' : ''}" data-log-filter="${f.key}">${f.label} <span class="font-num">(${cnt})</span></button>`;
      }).join('');

    const buildRowsHtml = () => {
      const fObj = filters.find((x) => x.key === activeFilter) || filters[0];
      const filtered = annotatedLogs.filter((l) => fObj.match(l._meta));
      if (filtered.length === 0) {
        return `<div style="text-align:center; padding:26px 12px; color:var(--text-muted); font-size:0.84rem;">ไม่มีประวัติกิจกรรมในหมวดนี้ (ช่วง 3 เดือนล่าสุด)</div>`;
      }
      return filtered.map((l) => {
        const amt = Number(l.amount || 0);
        const m = l._meta;
        const badgeCls = m.isEnergy ? 'badge-gold' : (m.isTcg ? 'badge-violet' : (m.isMoney || m.isRpgStat ? 'badge-cyan' : 'badge-violet'));
        const suffix = m.isMoney ? ' MTB' : (m.isMtc ? ' MTC' : (m.isEnergy ? ' พลังงาน' : ''));
        const fullExact = `${amt > 0 ? '+' : ''}${amt.toLocaleString('en-US')}${suffix}`;
        const compactTxt = formatCompactAmt(amt, m.unitType);
        return `
          <div class="activity-log-item">
            <div class="activity-log-main">
              <div class="activity-log-meta">
                <span class="badge-arcane ${badgeCls} log-cat-badge">${escapeHtml(l.category)}</span>
                <span class="font-num log-time-text">${formatShortDate(l.created_at)}</span>
              </div>
              <div class="log-detail-text">${escapeHtml(l.detail)}</div>
            </div>
            <div class="font-num log-amount-val ${amt > 0 ? 'is-pos' : (amt < 0 ? 'is-neg' : 'is-zero')}" title="ยอดเต็ม: ${fullExact}">
              ${compactTxt}
            </div>
          </div>
        `;
      }).join('');
    };

    Swal.fire({
      title: 'บันทึกประวัติกิจกรรม',
      width: 'min(95vw, 720px)',
      customClass: { popup: 'swal-history-modal' },
      html: `
        <div style="text-align:left; width:100%; max-width:100%; min-width:0;">
          <div style="font-size:0.72rem; color:var(--text-secondary); text-align:center; margin-bottom:10px;">
            แสดงข้อมูลย้อนหลัง 3 เดือนล่าสุด (ระบบตัดข้อมูลเก่ากว่า 3 เดือนอัตโนมัติ)
          </div>
          <div id="log-filter-bar" class="log-filter-bar">${buildFilterTabsHtml()}</div>
          <div id="log-list-scroll" class="activity-log-list">${buildRowsHtml()}</div>
        </div>
      `,
      showConfirmButton: false,
      showCloseButton: true,
      didOpen: () => {
        const barEl = document.getElementById('log-filter-bar');
        const listEl = document.getElementById('log-list-scroll');
        const bindTabs = () => {
          barEl.querySelectorAll('[data-log-filter]').forEach((btn) => {
            btn.onclick = () => {
              activeFilter = btn.dataset.logFilter;
              barEl.innerHTML = buildFilterTabsHtml();
              listEl.innerHTML = buildRowsHtml();
              bindTabs();
              barEl.querySelector(`[data-log-filter="${activeFilter}"]`)?.scrollIntoView({
                behavior: 'smooth',
                inline: 'center',
                block: 'nearest'
              });
            };
          });
        };
        bindTabs();
      }
    });
  } catch (err) {
    document.getElementById('global-loader').style.display = 'none';
    Swal.fire('ผิดพลาด', err.message, 'error');
  }
}

// 6. คู่มือนักเรียนฉบับสมบูรณ์ (อัปเดตครอบคลุมทุกระบบใน v1.0.0+)
export async function openDungeonManualModal(rpg, onReload) {
  if (!rpg.has_manual) {
    const buy = await Swal.fire({
      title: 'คู่มือนักผจญภัย (Dungeon Guide)',
      html: `
        <p style="font-size:0.88rem; line-height:1.6;">
          ปลดล็อกคัมภีร์ประจำดันเจี้ยนเห็ดคณิตศาสตร์ฉบับสมบูรณ์ รวมกติกาธนาคาร, ตลาดหุ้น 8 ตัว, แผนที่ธุรกิจ, การตัดรอบศุกร์ 17:00 น., สถานะติดลบ และกติกา Math World & Math TCG<br>
          <b style="color:#fcd34d;">ซื้อครั้งเดียว อ่านได้ตลอดไป (ราคา 500 MTB)</b>
        </p>
      `,
      showCancelButton: true,
      confirmButtonText: 'จ่าย 500 MTB เพื่อปลดล็อก',
      confirmButtonColor: '#10b981'
    });
    if (!buy.isConfirmed) return;
    document.getElementById('global-loader').style.display = 'flex';
    try {
      await buyStudentManual();
      document.getElementById('global-loader').style.display = 'none';
      playSfx('coin');
      onReload();
    } catch (err) {
      document.getElementById('global-loader').style.display = 'none';
      return Swal.fire('ซื้อไม่สำเร็จ', err.message, 'error');
    }
  }

  const sec = (color, title, body) => `
    <div style="background:rgba(7,10,16,0.72); border:1px solid ${color}44; border-left:3px solid ${color}; border-radius:12px; padding:10px 12px; margin-bottom:9px;">
      <h4 style="color:${color}; font-size:0.88rem; margin-bottom:4px;">${title}</h4>
      <div style="color:#e2e8f0; font-size:0.8rem; line-height:1.58;">${body}</div>
    </div>
  `;

  Swal.fire({
    title: 'คัมภีร์นักผจญภัย Math Mushroom Dungeon',
    html: `
      <div style="text-align:left; max-height:62vh; overflow-y:auto; padding-right:6px;">
        ${sec('#2dd4bf', '1. บัญชี ความปลอดภัย (2FA PIN) & การแจ้งเตือน', `
          &bull; เข้าสู่ระบบด้วยอีเมล + รหัสผ่าน และยืนยัน <b>PIN 6 หลัก</b><br>
          &bull; สามารถติ๊ก <b>"จำเครื่องส่วนตัว 12 ชม."</b> เฉพาะมือถือ/คอมพ์ส่วนตัว (ห้ามติ๊กบนคอมพ์ห้องเรียน)<br>
          &bull; แก้ชื่อเล่น/ชื่อภาษาอังกฤษ/รหัสผ่าน/PIN ได้ที่ปุ่มบนหน้าโปรไฟล์ และกดรูปกระดิ่งเพื่อเปิด <b>แจ้งเตือนขึ้นหน้าจอ</b>
        `)}

        ${sec('#38bdf8', '2. ผลการเรียน งานสั่ง งานพิเศษ & พอยต์สเตตัส', `
          &bull; ส่งงานผ่านแท็บ <b>ผลการเรียน</b> (รูปภาพจะถูกย่อขนาดอัตโนมัติก่อนส่งเข้า Google Drive)<br>
          &bull; <b>งานพิเศษ</b> และ <b>เช็คอินรายวัน 30 วัน</b> ช่วยหา <b>พอยต์อัปเกรด</b> (1 พอยต์ = +1 สถานะ หรือแลกเงิน <b>1,000 MTB</b>)<br>
          &bull; <b>ระวังสถานะติดลบ!</b> หากพลังงานหรือค่าใดติดลบ ระบบจะดึงพอยต์และเงินสดมารักษาอัตโนมัติ
        `)}

        ${sec('#fcd34d', '3. ระบบตัดรอบอัตโนมัติทุกวันศุกร์ 17:00 น.', `
          &bull; โอนเงินเดือนอาชีพ + รายได้ธุรกิจส่วนตัว (Passive Income)<br>
          &bull; หักฝากประจำอัตโนมัติ, ค่างวดหนี้สิน, กองทุนบำนาญ และภาษีอาชีพ<br>
          &bull; คำนวณดอกเบี้ย (ออมทรัพย์ +1.5%, ฝากประจำ +4%, หนี้สิน +7%) ฟื้นพลังงาน +10 และรีเซ็ตสิทธิ์ไพ่โชคชะตา
        `)}

        ${sec('#a78bfa', '4. สายอาชีพ & วงล้อเลื่อนขั้น', `
          &bull; ดูเส้นทางได้จากปุ่ม <b>ผังสายอาชีพ (Flowchart)</b><br>
          &bull; ใช้พลังงานต่อครั้งตามระดับขั้น: ขั้น 1 = <b>5</b>, ขั้น 2 = <b>8</b>, ขั้น 3 = <b>12</b>, ขั้น 4+ = <b>16+ พลังงาน</b><br>
          &bull; ค่า <b>โชค (Luck)</b> ยิ่งสูง ยิ่งเพิ่ม % โอกาสหมุนวงล้อเลื่อนขั้นสำเร็จ
        `)}

        ${sec('#60a5fa', '5. ธนาคารกลาง & กองทุนสวัสดิการห้องเรียน', `
          &bull; <b>ฝาก/ถอน:</b> 1 พลังงาน (ฝากประจำดอกเบี้ยสูง 4% ปลดล็อกถอนสัปดาห์ที่ 12)<br>
          &bull; <b>โอนเงิน:</b> 2 พลังงาน + ค่าธรรมเนียม 2% เข้ากองทุนห้องเรียน<br>
          &bull; <b>ขอกู้เงิน:</b> 3 พลังงาน (เลือกผ่อน 2–12 สัปดาห์ ดอกเบี้ย 7%/wk ต้องให้เพื่อนกดค้ำประกัน + ครูอนุมัติ)
        `)}

        ${sec('#10b981', '6. ตลาดหุ้น 8 ตัว, แผนที่ธุรกิจ & เสี่ยงโชค', `
          &bull; <b>ตลาดหุ้น 8 ตัว:</b> ราคาปรับอัตโนมัติทุก <b>วันพุธ & วันอาทิตย์</b> มีกราฟแท่งเทียนให้วิเคราะห์ เทรดใช้ 2 พลังงาน (ขายกำไรหักภาษี 5% เข้ากองทุน)<br>
          &bull; <b>แผนที่เมืองธุรกิจ:</b> เดินดู 4 โซน ใส่ตะกร้าลงทุนหลายสาขาพร้อมกันได้ (ซื้อใช้ 3 พลังงาน/สาขา, เซ้งคืนได้ 80% ใช้ 1 พลังงาน)<br>
          &bull; <b>เสี่ยงโชค:</b> เปิดไพ่โชคชะตาฟรีสัปดาห์ละ 1 ใบ และซื้อสลากห้องเรียนใบละ 80 MTB (หักภาษีรางวัล 0.5%)
        `)}

        ${sec('#f472b6', '7. โลกเกม Math World & Math TCG (+ความสุขโลกจริง)', `
          &bull; แยกสกุลเงินเป็น <b>แมตคอย (MTC)</b> เติมจาก MTB ได้ (ต้องเหลือเงินสด ≥ 500 MTB และหนี้ ≤ 10,000 MTB)<br>
          &bull; เลือก <b>คลาสตัวละคร</b> (มีผลเฉพาะ PvE & ร้านค้า, ไม่มีผลใน PvP), สะสม Stamina 20/วัน, จัดเด็ค 40 ใบ + Domain 1 ใบ<br>
          &bull; เล่นชนะในดันเจี้ยนหรือ PvP ได้รับ <b>+1 ความสุขในโลกจริง</b> (สูงสุดวันละ 2 ครั้ง) และเปิด–ปิดเสียงประกอบได้ที่มุมขวาบน!
        `)}
      </div>
    `,
    customClass: { popup: 'swal-wide' },
    confirmButtonText: 'เข้าใจแล้ว!',
    confirmButtonColor: '#2dd4bf'
  });
}