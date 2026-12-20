import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { normalizeDriveImageUrl, getDriveFallbackUrl } from '../../lib/driveUtils.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import {
  selectMathWorldClass,
  allocateMwStats,
  equipMwSkill,
  buyMwItem,
  useMwItem,
  setMathWorldGender,
  getClassArtByGender,
  getNoviceArtByGender
} from '../../services/tcgService.js';

const fmt = (n) => Number(n || 0).toLocaleString('en-US');

function ensureMwRpgStyles() {
  if (document.getElementById('mw-rpg-responsive-styles')) return;
  const style = document.createElement('style');
  style.id = 'mw-rpg-responsive-styles';
  style.textContent = `
    .mw-rpg-page {
      width: 100%;
      max-width: 1200px;
      margin: 0 auto;
      display: grid;
      gap: 14px;
    }
    .mw-rpg-top-card {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
    }
    .mw-rpg-top-profile {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      flex: 1 1 280px;
    }
    .mw-rpg-top-avatar {
      width: clamp(54px, 11vw, 72px);
      height: clamp(54px, 11vw, 72px);
      border-radius: 12px;
      overflow: hidden;
      flex-shrink: 0;
      border: 1.5px solid var(--border-gold);
      background: rgba(7, 10, 16, 0.9);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .mw-rpg-top-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: top center;
      display: block;
    }
    .mw-rpg-top-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
    }
    .mw-stats-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    .mw-slots-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
    }
    .mw-classes-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 245px), 1fr));
      gap: 14px;
      align-items: stretch;
    }
    .mw-cls-card-item {
      width: 100%;
      max-width: 320px;
      justify-self: start;
      background: rgba(10, 15, 26, 0.88);
      border: 1.5px solid var(--border-subtle);
      border-radius: 16px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      transition: transform 0.18s ease, box-shadow 0.18s ease;
    }
    .mw-cls-card-item.is-active {
      box-shadow: 0 0 22px rgba(45, 212, 191, 0.18);
    }
    .mw-cls-art-box {
      position: relative;
      width: 100%;
      aspect-ratio: 1 / 1;
      border-radius: 12px;
      overflow: hidden;
      border: 1.5px solid var(--border-subtle);
      background: rgba(7, 10, 16, 0.95);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .mw-cls-art-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: top center;
      display: block;
    }
    .mw-cls-badge-tl {
      position: absolute;
      top: 8px;
      left: 8px;
      z-index: 2;
    }
    .mw-cls-badge-tr {
      position: absolute;
      top: 8px;
      right: 8px;
      z-index: 2;
    }
    .mw-skills-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
      gap: 10px;
    }
    .mw-skill-vault-card {
      width: 100%;
      max-width: 380px;
      justify-self: start;
      padding: 11px 12px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
    }
    .mw-novice-banner {
      grid-column: 1 / -1;
      max-width: 560px;
      width: 100%;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px;
      padding: 16px;
      color: var(--text-secondary);
      font-size: 0.82rem;
      background: rgba(7, 10, 16, 0.65);
      border: 1px solid var(--border-subtle);
      border-radius: 14px;
    }
    @media (max-width: 900px) {
      .mw-stats-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .mw-slots-grid {
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
      }
    }
    @media (max-width: 600px) {
      .mw-rpg-top-actions {
        width: 100%;
      }
      .mw-rpg-top-actions > button {
        flex: 1 1 auto;
      }
      .mw-cls-card-item,
      .mw-skill-vault-card {
        max-width: 100%;
      }
    }
    @media (max-width: 360px) {
      .mw-stats-grid {
        grid-template-columns: 1fr;
      }
    }
  `;
  document.head.appendChild(style);
}

function renderSkillArtThumbHtml(sk, sizeCss = '48px') {
  const picUrl = normalizeDriveImageUrl(sk?.pic_url, 300);
  const picFb = getDriveFallbackUrl(sk?.pic_url, 300);
  const isAct = sk?.skill_type === 'active';
  const fallbackIcon = isAct ? 'zap' : 'sparkles';
  const fallbackColor = isAct ? '#fcd34d' : '#5eead4';
  return `
    <div style="width:${sizeCss}; height:${sizeCss}; flex-shrink:0; border-radius:10px; overflow:hidden; border:1px solid ${isAct ? 'rgba(245,158,11,0.55)' : 'rgba(45,212,191,0.45)'}; background:rgba(7,10,16,0.9); display:flex; align-items:center; justify-content:center;">
      ${picUrl
        ? `<img src="${escapeAttr(picUrl)}" data-fb="${escapeAttr(picFb)}" referrerpolicy="no-referrer" alt="${escapeAttr(sk?.name || 'Skill')}"
                style="width:100%; height:100%; object-fit:cover; display:block;"
                onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
           <div style="display:none; width:100%; height:100%; align-items:center; justify-content:center; color:${fallbackColor};">${iconHtml(fallbackIcon, 22)}</div>`
        : `<div style="display:flex; width:100%; height:100%; align-items:center; justify-content:center; color:${fallbackColor};">${iconHtml(fallbackIcon, 22)}</div>`}
    </div>
  `;
}

export async function showNewlyUnlockedPopup({ classes = [], skills = [], statPointsGained = 0, gender = 'male' } = {}) {
  const hasCls = Array.isArray(classes) && classes.length > 0;
  const hasSk = Array.isArray(skills) && skills.length > 0;
  if (!hasCls && !hasSk) return;

  const clsHtml = hasCls ? `
    <div style="margin-top:10px; text-align:left;">
      <div style="font-size:0.8rem; color:#fcd34d; font-weight:700; margin-bottom:6px;">
        ค้นพบคลาสใหม่ (${classes.length} คลาส)!
      </div>
      <div style="display:grid; gap:8px;">
        ${classes.map((c) => {
          const rawPic = getClassArtByGender(c, gender);
          const picUrl = normalizeDriveImageUrl(rawPic, 400);
          const picFb = getDriveFallbackUrl(rawPic, 400);
          const accent = escapeAttr(c.accent_color || '#fcd34d');
          return `
            <div style="background:rgba(245,158,11,0.14); border:1.5px solid ${accent}; border-radius:12px; padding:10px; display:flex; flex-wrap:wrap; align-items:center; gap:12px;">
              <div style="width:clamp(68px, 18vw, 88px); aspect-ratio:1/1; flex-shrink:0; border-radius:12px; overflow:hidden; border:1.5px solid ${accent}; background:radial-gradient(circle, ${accent}33, rgba(7,10,16,0.95)); display:flex; align-items:center; justify-content:center;">
                ${picUrl
                  ? `<img src="${escapeAttr(picUrl)}" data-fb="${escapeAttr(picFb)}" referrerpolicy="no-referrer" alt="${escapeAttr(c.name)}"
                          style="width:100%; height:100%; object-fit:cover; object-position:top center; display:block;"
                          onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                     <div style="display:none; width:100%; height:100%; align-items:center; justify-content:center; color:${accent};">${iconHtml(c.icon_name || 'shield', 32)}</div>`
                  : `<div style="display:flex; width:100%; height:100%; align-items:center; justify-content:center; color:${accent};">${iconHtml(c.icon_name || 'shield', 32)}</div>`}
              </div>
              <div style="flex:1; min-width:170px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                  <b style="color:#fff; font-size:0.95rem;">${escapeHtml(c.name)}</b>
                  <span class="badge-arcane badge-gold font-num">Tier ${Number(c.tier || 1)}</span>
                </div>
                <div style="font-size:0.74rem; color:#fef08a; margin-top:4px; line-height:1.4;">
                  <b>โบนัสคลาส:</b> ${escapeHtml(c.class_bonus_desc || c.pve_summary || '-')}
                </div>
                ${c.description ? `<div style="font-size:0.71rem; color:#cbd5e1; margin-top:3px; line-height:1.35;">${escapeHtml(c.description)}</div>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const skHtml = hasSk ? `
    <div style="margin-top:12px; text-align:left;">
      <div style="font-size:0.8rem; color:#5eead4; font-weight:700; margin-bottom:6px;">
        ค้นพบสกิลลับใหม่ (${skills.length} สกิล)!
      </div>
      <div style="display:grid; gap:8px;">
        ${skills.map((s) => `
          <div style="background:rgba(45,212,191,0.12); border:1.5px solid rgba(45,212,191,0.45); border-radius:12px; padding:10px; display:flex; flex-wrap:wrap; align-items:center; gap:10px;">
            ${renderSkillArtThumbHtml(s, 'clamp(54px, 15vw, 68px)')}
            <div style="flex:1; min-width:160px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                <b style="color:#fff; font-size:0.88rem;">${escapeHtml(s.name)}</b>
                <span class="badge-arcane ${s.skill_type === 'active' ? 'badge-gold' : 'badge-cyan'} font-num">
                  ${s.skill_type === 'active' ? 'Active (1/ด่าน)' : 'Passive'}
                </span>
              </div>
              ${s.branch_label ? `<div style="font-size:0.68rem; color:#fcd34d; margin-top:2px;">${escapeHtml(s.branch_label)}</div>` : ''}
              <div style="font-size:0.74rem; color:#cbd5e1; margin-top:3px; line-height:1.4;">${escapeHtml(s.description)}</div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  ` : '';

  await Swal.fire({
    icon: 'success',
    title: 'ค้นพบพลังลับใหม่ใน Math World!',
    width: 'min(95vw, 560px)',
    html: `
      <div style="max-height:60vh; overflow-y:auto; padding-right:2px;">
        ${statPointsGained > 0 ? `<div style="color:#fcd34d; font-size:0.84rem; margin-bottom:6px;">เลเวลอัป! ได้รับ <b>+${statPointsGained} Stat Points</b></div>` : ''}
        ${clsHtml}
        ${skHtml}
      </div>
      <p style="font-size:0.74rem; color:var(--text-secondary); margin-top:10px;">
        เข้าไปสวมใส่คลาสหรือติดตั้งลงช่อง 3 สกิลได้ที่หน้า <b>ตัวละคร, คลาส &amp; สกิล</b>
      </p>
    `,
    confirmButtonText: 'ยอดเยี่ยม!',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => refreshIcons()
  });
}

export async function openMwItemShopModal({ bundle, onReload }) {
  const { tcgProfile, rpgState } = bundle;
  const inventory = rpgState?.inventory || [];
  const coins = Number(tcgProfile.game_coins || 0);
  const elixirUsed = Number(rpgState?.elixir_used_today || 0);
  const dropCharmActive = Boolean(rpgState?.drop_charm_active);

  const itemsHtml = inventory.map((it) => {
    const isUsable = ['MW_STAT_RESET', 'MW_STAMINA_ELIXIR', 'MW_DROP_CHARM'].includes(it.code);
    const canBuy = coins >= Number(it.price_mtc || 0);
    const canUse = Number(it.quantity || 0) > 0 && (
      (it.code === 'MW_STAMINA_ELIXIR' && elixirUsed < 3) ||
      (it.code === 'MW_DROP_CHARM' && !dropCharmActive) ||
      it.code === 'MW_STAT_RESET'
    );
    let extraNote = '';
    if (it.code === 'MW_STAMINA_ELIXIR') extraNote = `วันนี้ใช้ไปแล้ว ${elixirUsed}/3 ขวด`;
    if (it.code === 'MW_DROP_CHARM' && dropCharmActive) extraNote = 'กำลังเปิดใช้งานอยู่ (รอรอบดันเจี้ยนถัดไป)';

    const itemPicUrl = normalizeDriveImageUrl(it.pic_url, 300);
    const itemPicFb = getDriveFallbackUrl(it.pic_url, 300);

    return `
      <div style="background:rgba(7,10,16,0.82); border:1px solid var(--border-subtle); border-radius:12px; padding:11px 12px; display:grid; gap:7px; text-align:left;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <div style="display:flex; align-items:center; gap:10px; min-width:190px; flex:1;">
            <div style="width:52px; height:52px; flex-shrink:0; border-radius:10px; overflow:hidden; border:1px solid rgba(245,158,11,0.45); background:rgba(15,22,35,0.92); display:flex; align-items:center; justify-content:center;">
              ${itemPicUrl
                ? `<img src="${escapeAttr(itemPicUrl)}" data-fb="${escapeAttr(itemPicFb)}" referrerpolicy="no-referrer" alt="${escapeAttr(it.name)}"
                        style="width:100%; height:100%; object-fit:cover; display:block;"
                        onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                   <span style="display:none; color:#fcd34d;">${iconHtml(it.icon_name || 'package', 22)}</span>`
                : `<span style="color:#fcd34d;">${iconHtml(it.icon_name || 'package', 22)}</span>`}
            </div>
            <div style="min-width:0; flex:1;">
              <b style="color:#fff; font-size:0.88rem;">${escapeHtml(it.name)}</b>
              <span class="badge-arcane badge-cyan font-num" style="margin-left:6px; font-size:0.66rem;">มี ${Number(it.quantity || 0)}</span>
            </div>
          </div>
          <span class="font-num" style="color:#2dd4bf; font-weight:700; font-size:0.86rem;">${fmt(it.price_mtc)} MTC</span>
        </div>
        <div style="font-size:0.74rem; color:#cbd5e1; line-height:1.4;">${escapeHtml(it.description)}</div>
        ${extraNote ? `<div class="font-num" style="font-size:0.7rem; color:#fcd34d;">${extraNote}</div>` : ''}
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:2px;">
          <button type="button" class="${canBuy ? 'btn-gold' : 'btn-ghost'}" style="padding:5px 11px; font-size:0.74rem;" ${!canBuy ? 'disabled' : ''} data-shop-buy="${escapeAttr(it.code)}" data-shop-qty="1">
            ซื้อ 1 (${fmt(it.price_mtc)} MTC)
          </button>
          ${it.code === 'MW_SKILL_TICKET' || it.code === 'MW_STAMINA_ELIXIR' ? `
            <button type="button" class="btn-ghost" style="padding:5px 10px; font-size:0.74rem;" ${coins < Number(it.price_mtc) * 3 ? 'disabled' : ''} data-shop-buy="${escapeAttr(it.code)}" data-shop-qty="3">
              ซื้อ x3
            </button>
          ` : ''}
          ${isUsable ? `
            <button type="button" class="${canUse ? 'btn-arcane' : 'btn-ghost'}" style="padding:5px 11px; font-size:0.74rem; margin-left:auto;" ${!canUse ? 'disabled' : ''} data-shop-use="${escapeAttr(it.code)}">
              กดใช้งานทันที
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');

  await Swal.fire({
    title: 'ร้านค้าไอเทม Math World',
    width: 'min(95vw, 640px)',
    html: `
      <div style="display:grid; gap:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:rgba(15,22,35,0.92); padding:9px 12px; border-radius:10px; border:1px solid var(--border-gold);" class="font-num">
          <span style="font-size:0.8rem; color:#cbd5e1;">แมตคอยคงเหลือ: <b style="color:#2dd4bf;">${fmt(coins)} MTC</b></span>
          <span style="font-size:0.76rem; color:#fcd34d;">Stamina: <b>${tcgProfile.game_stamina ?? 20}/20</b></span>
        </div>
        <div style="display:grid; gap:8px; max-height:56vh; overflow-y:auto; padding-right:2px;">
          ${itemsHtml}
        </div>
      </div>
    `,
    showConfirmButton: false,
    showCloseButton: true,
    didOpen: () => {
      refreshIcons();
      document.querySelectorAll('[data-shop-buy]').forEach((btn) => {
        btn.onclick = async () => {
          const code = btn.dataset.shopBuy;
          const qty = Number(btn.dataset.shopQty || 1);
          Swal.close();
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const res = await buyMwItem(code, qty);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('ซื้อสำเร็จ!', res.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ซื้อไม่สำเร็จ', err.message, 'error');
          }
        };
      });

      document.querySelectorAll('[data-shop-use]').forEach((btn) => {
        btn.onclick = async () => {
          const code = btn.dataset.shopUse;
          if (code === 'MW_STAT_RESET') {
            const c = await Swal.fire({
              icon: 'warning',
              title: 'ยืนยันใช้คัมภีร์รีเซ็ตสเตตัส?',
              text: 'แต้ม ATK/DEF/INT/LUK ทั้งหมดจะถูกคืนเป็นพอยต์ และระบบจะล้างช่อง 3 สกิลกับคลาสที่สวมใส่ออก (ประวัติการค้นพบยังอยู่ครบ)',
              showCancelButton: true,
              confirmButtonText: 'ยืนยันรีเซ็ตแต้ม',
              confirmButtonColor: '#ef4444'
            });
            if (!c.isConfirmed) return;
          }
          Swal.close();
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const res = await useMwItem(code);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('ใช้งานสำเร็จ!', res.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ไม่สำเร็จ', err.message, 'error');
          }
        };
      });
    }
  });
}

export function renderMathWorldClassPane(containerEl, { bundle, onReload }) {
  ensureMwRpgStyles();
  const { tcgProfile, classes = [], playerClass, rpgState, skillMap = {} } = bundle;
  const curGender = rpgState?.character_gender || tcgProfile.character_gender || 'male';
  const stats = rpgState?.stats || { atk: 0, def: 0, int: 0, luk: 0, points: 0 };
  const discoveredSkills = rpgState?.discovered_skills || [];
  const equippedCodes = Array.isArray(rpgState?.equipped_skills) ? rpgState.equipped_skills : [null, null, null];
  const inventory = rpgState?.inventory || [];
  const getItemQty = (code) => Number(inventory.find((x) => x.code === code)?.quantity || 0);

  const ticketQty = getItemQty('MW_SKILL_TICKET');
  const scrollQty = getItemQty('MW_CLASS_SCROLL');
  const resetQty = getItemQty('MW_STAT_RESET');
  const myLv = Number(tcgProfile.tcg_level || 1);

  const pending = { atk: 0, def: 0, int: 0, luk: 0 };

  const statDefs = [
    { key: 'atk', label: 'ATK (โจมตี)', icon: 'swords', color: '#f87171', hint: 'สายดาบ / โจมตี' },
    { key: 'def', label: 'DEF (ป้องกัน)', icon: 'shield', color: '#34d399', hint: 'สายเกราะ / พ่อค้า' },
    { key: 'int', label: 'INT (เวทมนตร์)', icon: 'wand-sparkles', color: '#60a5fa', hint: 'สายเวท / มานา' },
    { key: 'luk', label: 'LUK (โชคลาภ)', icon: 'clover', color: '#fcd34d', hint: 'สายดวง / ฟาร์ม' }
  ];

  const renderMain = () => {
    const usedPending = pending.atk + pending.def + pending.int + pending.luk;
    const remainPts = Math.max(0, Number(stats.points || 0) - usedPending);
    const totalAllocated = Number(stats.atk || 0) + Number(stats.def || 0) + Number(stats.int || 0) + Number(stats.luk || 0);

    const activeRawPic = tcgProfile.class_selected && playerClass
      ? getClassArtByGender(playerClass, curGender)
      : getNoviceArtByGender(curGender);
    const activePicUrl = normalizeDriveImageUrl(activeRawPic, 300);
    const activePicFb = getDriveFallbackUrl(activeRawPic, 300);

    const slotsHtml = [0, 1, 2].map((slotIdx) => {
      const skCode = equippedCodes[slotIdx];
      const sk = skCode ? skillMap[skCode] : null;
      if (!sk) {
        return `
          <div class="dungeon-panel" style="padding:12px; border:1.5px dashed rgba(45,212,191,0.45); display:flex; flex-direction:column; justify-content:space-between; gap:8px; min-height:142px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="badge-arcane badge-cyan font-num">ช่องสกิล ${slotIdx + 1}</span>
              <span class="font-num" style="font-size:0.7rem; color:#5eead4;">ใส่ครั้งแรกฟรี!</span>
            </div>
            <div style="text-align:center; color:var(--text-muted); font-size:0.8rem; margin:auto 0;">
              ยังว่างอยู่
            </div>
            <button type="button" class="btn-arcane" style="width:100%; padding:7px 10px; font-size:0.76rem;" data-pick-slot="${slotIdx}">
              ${iconHtml('plus', 14)} เลือกสกิลใส่ช่องนี้
            </button>
          </div>
        `;
      }

      const eligible = Boolean(sk.is_stat_eligible);
      return `
        <div class="dungeon-panel ${eligible ? 'dungeon-panel-gold' : ''}" style="padding:12px; display:flex; flex-direction:column; justify-content:space-between; gap:8px; min-height:142px; ${!eligible ? 'border-color:rgba(239,68,68,0.55);' : ''}">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
              <span class="badge-arcane badge-gold font-num">ช่อง ${slotIdx + 1}</span>
              <span class="badge-arcane ${sk.skill_type === 'active' ? 'badge-violet' : 'badge-cyan'} font-num" style="font-size:0.64rem;">
                ${sk.skill_type === 'active' ? 'Active (1/ด่าน)' : 'Passive'}
              </span>
            </div>
            <div style="display:flex; align-items:center; gap:10px; margin-top:8px;">
              ${renderSkillArtThumbHtml(sk, '48px')}
              <div style="min-width:0; flex:1;">
                <b style="color:#fff; font-size:0.88rem; display:block; line-height:1.25;">${escapeHtml(sk.name)}</b>
                <div style="font-size:0.68rem; color:#fcd34d; margin-top:2px;">${escapeHtml(sk.branch_label || '')}</div>
              </div>
            </div>
            <p style="font-size:0.74rem; color:#cbd5e1; line-height:1.45; margin-top:6px;">${escapeHtml(sk.description)}</p>
            ${!eligible ? `<div style="font-size:0.7rem; color:#fca5a5; margin-top:4px;">* Stat ปัจจุบันไม่ถึงเกณฑ์ สกิลนี้ไม่ทำงาน</div>` : ''}
          </div>
          <div style="display:grid; grid-template-columns:1fr auto; gap:6px; margin-top:auto;">
            <button type="button" class="btn-ghost" style="padding:6px 8px; font-size:0.73rem;" data-pick-slot="${slotIdx}">
              ${iconHtml('repeat', 13)} เปลี่ยนสกิล
            </button>
            <button type="button" class="btn-danger-outline" style="padding:6px 9px; font-size:0.73rem;" data-clear-slot="${slotIdx}" title="ถอดสกิล (ใช้บัตรเปลี่ยนสกิล 1 ใบ)">
              ${iconHtml('x', 13)}
            </button>
          </div>
        </div>
      `;
    }).join('');

    const noviceRaw = getNoviceArtByGender(curGender);
    const noviceUrl = normalizeDriveImageUrl(noviceRaw, 400);
    const noviceFb = getDriveFallbackUrl(noviceRaw, 400);

    const classesHtml = classes.length === 0
      ? `<div class="mw-novice-banner">
           <div style="width:86px; aspect-ratio:1/1; border-radius:14px; overflow:hidden; border:1.5px solid rgba(148,163,184,0.45); background:rgba(15,22,35,0.9); display:flex; align-items:center; justify-content:center; flex-shrink:0;">
             ${noviceUrl
               ? `<img src="${escapeAttr(noviceUrl)}" data-fb="${escapeAttr(noviceFb)}" referrerpolicy="no-referrer" alt="Novice" style="width:100%; height:100%; object-fit:cover; object-position:top center; display:block;" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                  <span style="display:none; color:#94a3b8;">${iconHtml('user', 34)}</span>`
               : `<span style="color:#94a3b8;">${iconHtml('user', 34)}</span>`}
           </div>
           <div style="flex:1; min-width:190px; text-align:left;">
             <b style="color:#fff; font-size:0.95rem;">Novice (นักผจญภัยฝึกหัด)</b>
             <div style="margin-top:4px; line-height:1.45;">สะสมเลเวลและอัปค่าพลังด้านบนเพื่อค้นพบคลาสและสกิลลับแรกของคุณ!</div>
           </div>
         </div>`
      : classes.map((c) => {
          const isCurrent = Boolean(tcgProfile.class_selected && tcgProfile.class_code === c.code);
          const eligible = Boolean(c.is_stat_eligible);
          const isFreeSwitch = !tcgProfile.class_selected || !playerClass || (playerClass.base_group === c.base_group && Number(c.tier) > Number(playerClass.tier));
          const rawClsPic = getClassArtByGender(c, curGender);
          const picUrl = normalizeDriveImageUrl(rawClsPic, 600);
          const picFb = getDriveFallbackUrl(rawClsPic, 600);
          const safeName = escapeAttr(c.name || '');
          const accent = escapeAttr(c.accent_color || '#2dd4bf');

          let btnLabel = 'กำลังสวมใส่';
          if (!isCurrent) {
            if (!eligible) btnLabel = 'Stat ปัจจุบันยังไม่ถึงเกณฑ์';
            else if (isFreeSwitch) btnLabel = 'สวมใส่คลาสนี้ (ฟรี!)';
            else btnLabel = 'สลับคลาส (ใช้ใบสลับ 1 ใบ)';
          }

          return `
            <div class="mw-cls-card-item ${isCurrent ? 'is-active' : ''}" style="border-color:${isCurrent ? accent : 'var(--border-subtle)'}; ${!eligible && !isCurrent ? 'opacity:0.78;' : ''}">
              <div class="mw-cls-art-box" style="border-color:${accent}66; ${picUrl ? 'cursor:zoom-in;' : ''}"
                   ${picUrl ? `data-zoom-class-img="${escapeAttr(picUrl)}" data-zoom-class-fb="${escapeAttr(picFb)}" data-zoom-class-name="${safeName}" title="คลิกเพื่อดูรูปคลาสขนาดใหญ่"` : ''}>
                ${picUrl
                  ? `<img src="${escapeAttr(picUrl)}" data-fb="${escapeAttr(picFb)}" alt="${safeName}" referrerpolicy="no-referrer" loading="lazy"
                          onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                     <div style="display:none; width:100%; height:100%; align-items:center; justify-content:center; background:radial-gradient(circle, ${accent}33, rgba(7,10,16,0.95)); color:${accent};">${iconHtml(c.icon_name || 'swords', 48)}</div>`
                  : `<div style="display:flex; width:100%; height:100%; align-items:center; justify-content:center; background:radial-gradient(circle, ${accent}33, rgba(7,10,16,0.95)); color:${accent};">${iconHtml(c.icon_name || 'swords', 48)}</div>`}
                <span class="badge-arcane ${Number(c.tier) >= 2 ? 'badge-gold' : 'badge-cyan'} font-num mw-cls-badge-tl">Tier ${Number(c.tier || 1)}</span>
                ${isCurrent ? `<span class="badge-arcane badge-cyan mw-cls-badge-tr">${iconHtml('check', 12)} ใช้อยู่</span>` : ''}
              </div>

              <div style="display:flex; align-items:center; gap:9px; margin-top:2px;">
                <div style="width:34px; height:34px; border-radius:9px; flex-shrink:0; display:flex; align-items:center; justify-content:center; background:${accent}22; color:${accent}; border:1px solid ${accent}66;">
                  ${iconHtml(c.icon_name || 'swords', 18)}
                </div>
                <div style="min-width:0; flex:1;">
                  <b style="color:#fff; font-size:0.95rem; display:block; line-height:1.2;">${escapeHtml(c.name)}</b>
                  <div class="font-num" style="font-size:0.69rem; color:${eligible ? '#5eead4' : '#fca5a5'}; margin-top:2px;">
                    ${escapeHtml(c.title_en || '')} &bull; ${eligible ? 'Stat ถึงเกณฑ์แล้ว' : 'Stat ยังไม่ถึงเกณฑ์'}
                  </div>
                </div>
              </div>

              <p style="font-size:0.75rem; color:#cbd5e1; line-height:1.42; margin:0;">${escapeHtml(c.description || '')}</p>

              <div style="background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.28); padding:6px 9px; border-radius:8px; font-size:0.72rem; color:#fde047; line-height:1.4;">
                <b>โบนัสคลาส:</b> ${escapeHtml(c.class_bonus_desc || c.pve_summary || '-')}
              </div>

              <button type="button" class="${isCurrent ? 'btn-ghost' : (eligible ? (isFreeSwitch ? 'btn-gold' : 'btn-arcane') : 'btn-ghost')}"
                      style="width:100%; padding:8px 10px; font-size:0.78rem; margin-top:auto;" ${isCurrent || !eligible ? 'disabled' : ''}
                      data-pick-class="${escapeAttr(c.code)}" data-class-name="${safeName}" data-is-free="${isFreeSwitch ? '1' : '0'}">
                ${btnLabel}
              </button>
            </div>
          `;
        }).join('');

    const skillsHtml = discoveredSkills.length === 0
      ? `<div style="grid-column:1/-1; text-align:center; padding:18px; color:var(--text-secondary); font-size:0.82rem; background:rgba(7,10,16,0.55); border-radius:12px;">
           ยังไม่ค้นพบสกิลลับ &mdash; อัปแต้ม Stat เพื่อปลดล็อกสกิลแรกของคุณ!
         </div>`
      : discoveredSkills.map((sk) => {
          const slotUsed = equippedCodes.findIndex((x) => x === sk.code);
          const eligible = Boolean(sk.is_stat_eligible);
          return `
            <div class="dungeon-panel mw-skill-vault-card" style="border-color:${slotUsed >= 0 ? 'rgba(245,158,11,0.6)' : (eligible ? 'var(--border-subtle)' : 'rgba(239,68,68,0.45)')};">
              <div>
                <div style="display:flex; align-items:center; gap:10px;">
                  ${renderSkillArtThumbHtml(sk, '50px')}
                  <div style="min-width:0; flex:1;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:5px; flex-wrap:wrap;">
                      <b style="color:#fff; font-size:0.86rem; line-height:1.25;">${escapeHtml(sk.name)}</b>
                      <span class="badge-arcane ${sk.skill_type === 'active' ? 'badge-gold' : 'badge-cyan'} font-num" style="font-size:0.62rem;">
                        ${sk.skill_type === 'active' ? 'Active (1/ด่าน)' : 'Passive'}
                      </span>
                    </div>
                    <div style="font-size:0.68rem; color:#fcd34d; margin-top:2px;">${escapeHtml(sk.branch_label || '')}</div>
                  </div>
                </div>
                <p style="font-size:0.74rem; color:#cbd5e1; line-height:1.42; margin-top:7px;">${escapeHtml(sk.description)}</p>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.71rem; padding-top:4px; border-top:1px solid rgba(255,255,255,0.06);">
                ${slotUsed >= 0
                  ? `<span style="color:#fcd34d; font-weight:700;">ติดตั้งอยู่ในช่อง ${slotUsed + 1}</span>`
                  : (eligible
                    ? `<span style="color:#5eead4;">พร้อมใช้งาน</span>`
                    : `<span style="color:#fca5a5;">ล็อก: Stat ปัจจุบันไม่ถึงเกณฑ์</span>`)}
              </div>
            </div>
          `;
        }).join('');

    containerEl.innerHTML = `
      <div class="mw-rpg-page fade-in">
        <!-- แถบหัวข้อสถานะปัจจุบัน + เพศ + ร้านค้า -->
        <div class="dungeon-panel dungeon-panel-gold mw-rpg-top-card">
          <div class="mw-rpg-top-profile">
            <div class="mw-rpg-top-avatar">
              ${activePicUrl
                ? `<img src="${escapeAttr(activePicUrl)}" data-fb="${escapeAttr(activePicFb)}" referrerpolicy="no-referrer" alt="Hero"
                        onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                   <span style="display:none; color:#fcd34d;">${iconHtml('shield', 28)}</span>`
                : `<span style="color:#fcd34d;">${iconHtml('shield', 28)}</span>`}
            </div>
            <div style="min-width:0; flex:1;">
              <h3 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:7px; font-size:clamp(0.95rem, 2.2vw, 1.12rem); flex-wrap:wrap;">
                <span>ตัวละคร, คลาส &amp; สกิลลับ</span>
              </h3>
              <p style="font-size:0.79rem; color:var(--text-secondary); margin-top:3px; line-height:1.45;">
                เลเวล: <b class="font-num" style="color:var(--arcane-gold-light);">Lv.${myLv}</b>
                &bull; คลาส: <b style="color:#fff;">${tcgProfile.class_selected && playerClass ? escapeHtml(playerClass.name) : 'Novice'}</b>
                &bull; เงิน: <b class="font-num" style="color:var(--spore-cyan);">${fmt(tcgProfile.game_coins)} MTC</b>
              </p>
              ${tcgProfile.class_selected && playerClass?.class_bonus_desc ? `
                <div style="font-size:0.73rem; color:#fde047; margin-top:3px; line-height:1.35;">
                  <b>โบนัสคลาส:</b> ${escapeHtml(playerClass.class_bonus_desc)}
                </div>
              ` : ''}
            </div>
          </div>

          <div class="mw-rpg-top-actions">
            <div style="display:inline-flex; align-items:center; gap:4px; background:rgba(7,10,16,0.78); border:1px solid var(--border-subtle); border-radius:10px; padding:3px 5px;">
              <span style="font-size:0.72rem; color:var(--text-secondary); padding:0 4px;">เพศ:</span>
              <button type="button" class="${curGender !== 'female' ? 'btn-arcane' : 'btn-ghost'}" style="padding:4px 10px; font-size:0.72rem;" data-pick-gender="male">ชาย</button>
              <button type="button" class="${curGender === 'female' ? 'btn-gold' : 'btn-ghost'}" style="padding:4px 10px; font-size:0.72rem;" data-pick-gender="female">หญิง</button>
            </div>
            <button type="button" class="btn-gold" id="btn-mw-open-shop" style="padding:7px 13px; font-size:0.78rem;">
              ${iconHtml('store', 15)} ร้านค้าไอเทม Math World
            </button>
            <button type="button" class="btn-danger-outline" id="btn-mw-reset-stats" style="padding:7px 12px; font-size:0.76rem;" ${totalAllocated <= 0 ? 'disabled' : ''}>
              ${iconHtml('rotate-ccw', 14)} รีเซ็ตแต้ม ${resetQty > 0 ? `(${resetQty})` : '(2,500 MTC)'}
            </button>
          </div>
        </div>

        <!-- ส่วนที่ 1: ค่าพลัง & การอัปเกรด -->
        <div class="dungeon-panel" style="display:grid; gap:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div>
              <h4 style="color:var(--spore-cyan); display:flex; align-items:center; gap:7px;">
                ${iconHtml('sparkles', 17)} ค่าพลัง (Stat Points)
              </h4>
              <p style="font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">
                * ใช้เป็น <b>รหัสผ่านปลดล็อกสายคลาสและสกิลลับเท่านั้น</b> (ไม่บวกพลังตรงๆ ในสนาม และไม่ใช้ใน PvP)
              </p>
            </div>
            <span class="badge-arcane ${remainPts > 0 ? 'badge-gold' : 'badge-cyan'} font-num" style="font-size:0.84rem; padding:6px 12px;">
              แต้มคงเหลือ: <b>${remainPts}</b> พอยต์
            </span>
          </div>

          <div class="mw-stats-grid">
            ${statDefs.map((sd) => {
              const baseVal = Number(stats[sd.key] || 0);
              const addVal = Number(pending[sd.key] || 0);
              return `
                <div style="background:rgba(7,10,16,0.78); border:1px solid ${addVal > 0 ? sd.color : 'var(--border-subtle)'}; border-radius:12px; padding:10px 12px; display:flex; flex-direction:column; gap:8px;">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span style="color:${sd.color}; font-weight:700; font-size:0.82rem; display:flex; align-items:center; gap:5px;">
                      ${iconHtml(sd.icon, 15)} ${sd.label}
                    </span>
                  </div>
                  <div class="font-num" style="display:flex; align-items:baseline; justify-content:space-between; gap:4px;">
                    <span style="font-size:1.35rem; font-weight:800; color:#fff;">${baseVal + addVal}</span>
                    ${addVal > 0 ? `<span style="font-size:0.74rem; color:#fcd34d;">(${baseVal} +${addVal})</span>` : `<span style="font-size:0.68rem; color:var(--text-muted);">${sd.hint}</span>`}
                  </div>
                  <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
                    <button type="button" class="btn-ghost" style="padding:5px 8px; font-size:0.86rem;" ${addVal <= 0 ? 'disabled' : ''} data-stat-dec="${sd.key}">-</button>
                    <button type="button" class="btn-arcane" style="padding:5px 8px; font-size:0.86rem;" ${remainPts <= 0 ? 'disabled' : ''} data-stat-inc="${sd.key}">+</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <div style="display:flex; justify-content:flex-end; align-items:center; gap:8px; flex-wrap:wrap;">
            ${usedPending > 0 ? `
              <button type="button" class="btn-ghost" id="btn-stat-clear" style="padding:7px 14px; font-size:0.78rem;">ล้างค่าที่เลือก</button>
              <button type="button" class="btn-gold" id="btn-stat-confirm" style="padding:8px 18px; font-size:0.82rem;">
                ${iconHtml('check', 15)} ยืนยันอัป ${usedPending} แต้ม
              </button>
            ` : `<span style="font-size:0.74rem; color:var(--text-muted);">เลเวลอัปทุกครั้งจะได้รับ +3 Stat Points (Lv.1–20 รวม 57 แต้ม)</span>`}
          </div>
        </div>

        <!-- ส่วนที่ 2: ช่องติดตั้งสกิลลงดันเจี้ยน (3 ช่อง) -->
        <div class="dungeon-panel" style="display:grid; gap:10px;">
          <div>
            <h4 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:7px;">
              ${iconHtml('zap', 17)} ช่องสกิลลงดันเจี้ยน (พกได้สูงสุด 3 สกิล)
            </h4>
            <p style="font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">
              ช่องว่างใส่ครั้งแรก <b>ฟรี!</b> &bull; เปลี่ยนหรือถอดสกิลที่มีอยู่ใช้ <b>บัตรเปลี่ยนสกิล 1 ใบ</b> (ในกระเป๋ามี: <b class="font-num" style="color:#5eead4;">${ticketQty} ใบ</b>)
            </p>
          </div>
          <div class="mw-slots-grid">
            ${slotsHtml}
          </div>
        </div>

        <!-- ส่วนที่ 3: คลังคลาส & สกิลที่ค้นพบ (Pure Mystery: ไม่มีตัวหารทั้งหมด) -->
        <div class="dungeon-panel" style="display:grid; gap:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <h4 style="color:#fff; display:flex; align-items:center; gap:7px;">
              ${iconHtml('crown', 17)} คลาสที่ค้นพบแล้ว: <span class="font-num" style="color:#fcd34d;">${classes.length} คลาส</span>
            </h4>
            <span class="font-num" style="font-size:0.74rem; color:var(--text-secondary);">ใบสลับคลาสในกระเป๋า: <b style="color:#5eead4;">${scrollQty} ใบ</b></span>
          </div>
          <div class="mw-classes-grid">
            ${classesHtml}
          </div>

          <hr style="border:none; border-top:1px solid var(--border-subtle); margin:4px 0;" />

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <h4 style="color:#fff; display:flex; align-items:center; gap:7px;">
              ${iconHtml('book-open', 17)} สกิลที่ค้นพบแล้ว: <span class="font-num" style="color:#5eead4;">${discoveredSkills.length} สกิล</span>
            </h4>
          </div>
          <div class="mw-skills-grid">
            ${skillsHtml}
          </div>

          <div style="text-align:center; font-size:0.76rem; color:#fcd34d; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.22); border-radius:10px; padding:8px 12px;">
            อัปเกรดค่าพลังหลากหลายสาย (เพียว &amp; ผสมหลายค่า) เพื่อค้นพบคลาสและสกิลลับใหม่ๆ!
          </div>
        </div>
      </div>
    `;
    refreshIcons();

    containerEl.querySelectorAll('[data-stat-inc]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.statInc;
        const curUsed = pending.atk + pending.def + pending.int + pending.luk;
        if (curUsed < Number(stats.points || 0)) {
          pending[k] += 1;
          renderMain();
        }
      };
    });
    containerEl.querySelectorAll('[data-stat-dec]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.statDec;
        if (pending[k] > 0) {
          pending[k] -= 1;
          renderMain();
        }
      };
    });
    document.getElementById('btn-stat-clear')?.addEventListener('click', () => {
      pending.atk = 0; pending.def = 0; pending.int = 0; pending.luk = 0;
      renderMain();
    });

    document.getElementById('btn-stat-confirm')?.addEventListener('click', async () => {
      const total = pending.atk + pending.def + pending.int + pending.luk;
      if (total <= 0) return;
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const res = await allocateMwStats(pending);
        document.getElementById('global-loader').style.display = 'none';
        const newCls = res.newly_unlocked_classes || [];
        const newSk = res.newly_unlocked_skills || [];
        if (newCls.length > 0 || newSk.length > 0) {
          await showNewlyUnlockedPopup({ classes: newCls, skills: newSk, gender: curGender });
        } else {
          await Swal.fire({ icon: 'success', title: 'อัปค่าพลังสำเร็จ!', text: res.message, timer: 1200, showConfirmButton: false });
        }
        onReload();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('ไม่สำเร็จ', err.message, 'error');
      }
    });

    containerEl.querySelectorAll('[data-pick-gender]').forEach((gBtn) => {
      gBtn.onclick = async () => {
        const targetG = gBtn.dataset.pickGender;
        if (targetG === curGender) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await setMathWorldGender(targetG);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire({ icon: 'success', title: res.message, timer: 1000, showConfirmButton: false });
          onReload();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ผิดพลาด', err.message, 'error');
        }
      };
    });

    document.getElementById('btn-mw-open-shop')?.addEventListener('click', () => openMwItemShopModal({ bundle, onReload }));

    document.getElementById('btn-mw-reset-stats')?.addEventListener('click', async () => {
      if (resetQty > 0) {
        const c = await Swal.fire({
          icon: 'warning',
          title: 'ใช้คัมภีร์รีเซ็ตสเตตัส 1 เล่ม?',
          text: 'ระบบจะคืนแต้ม ATK/DEF/INT/LUK ทั้งหมดกลับเป็นพอยต์ ล้างช่อง 3 สกิล และถอดคลาสกลับเป็น Novice (ประวัติการค้นพบยังอยู่ครบ)',
          showCancelButton: true,
          confirmButtonText: 'ยืนยันรีเซ็ตแต้ม',
          confirmButtonColor: '#ef4444'
        });
        if (!c.isConfirmed) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await useMwItem('MW_STAT_RESET');
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('รีเซ็ตสำเร็จ!', res.message, 'success');
          onReload();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ไม่สำเร็จ', err.message, 'error');
        }
      } else {
        const canBuy = Number(tcgProfile.game_coins || 0) >= 2500;
        const c = await Swal.fire({
          icon: 'question',
          title: 'ต้องการคัมภีร์รีเซ็ตสเตตัส (2,500 MTC)',
          text: canBuy
            ? 'คุณยังไม่มีคัมภีร์ในกระเป๋า ต้องการซื้อด้วย 2,500 MTC และใช้งานทันทีเลยไหม?'
            : 'แมตคอยไม่พอ (ต้องใช้ 2,500 MTC)',
          showCancelButton: true,
          showConfirmButton: canBuy,
          confirmButtonText: 'ซื้อ 2,500 MTC & รีเซ็ตเลย',
          confirmButtonColor: '#ef4444'
        });
        if (!c.isConfirmed) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          await buyMwItem('MW_STAT_RESET', 1);
          const res = await useMwItem('MW_STAT_RESET');
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('รีเซ็ตสำเร็จ!', res.message, 'success');
          onReload();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ไม่สำเร็จ', err.message, 'error');
        }
      }
    });

    containerEl.querySelectorAll('[data-clear-slot]').forEach((btn) => {
      btn.onclick = async () => {
        const slotIdx = Number(btn.dataset.clearSlot);
        const c = await Swal.fire({
          title: `ถอดสกิลออกจากช่อง ${slotIdx + 1}?`,
          text: ticketQty > 0 ? `ใช้บัตรเปลี่ยนสกิล 1 ใบ (คงเหลือ ${ticketQty} ใบ)` : 'คุณยังไม่มีบัตรเปลี่ยนสกิล (ราคา 500 MTC)',
          showCancelButton: true,
          confirmButtonText: ticketQty > 0 ? 'ยืนยันถอดสกิล' : 'ซื้อบัตร 500 MTC & ถอดสกิล',
          confirmButtonColor: '#ef4444'
        });
        if (!c.isConfirmed) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          if (ticketQty < 1) await buyMwItem('MW_SKILL_TICKET', 1);
          const res = await equipMwSkill(slotIdx, null);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('สำเร็จ!', res.message, 'success');
          onReload();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ไม่สำเร็จ', err.message, 'error');
        }
      };
    });

    containerEl.querySelectorAll('[data-pick-slot]').forEach((btn) => {
      btn.onclick = async () => {
        const slotIdx = Number(btn.dataset.pickSlot);
        const curCode = equippedCodes[slotIdx];
        const isSwap = Boolean(curCode);
        const otherCodes = equippedCodes.filter((_, idx) => idx !== slotIdx && Boolean(_));

        if (discoveredSkills.length === 0) {
          return Swal.fire('ยังไม่มีสกิลที่ค้นพบ', 'อัปเกรดค่าพลัง Stat ด้านบนเพื่อค้นพบสกิลลับก่อนครับ', 'info');
        }

        const listHtml = discoveredSkills.map((sk) => {
          const isHere = curCode === sk.code;
          const isElsewhere = otherCodes.includes(sk.code);
          const eligible = Boolean(sk.is_stat_eligible);
          const disabled = isHere || isElsewhere || !eligible;
          let statusTxt = isSwap ? 'เปลี่ยนใช้สกิลนี้ (-1 บัตร)' : 'ติดตั้งฟรี!';
          if (isHere) statusTxt = 'ใส่อยู่ในช่องนี้แล้ว';
          else if (isElsewhere) statusTxt = 'ใส่อยู่อีกช่องแล้ว';
          else if (!eligible) statusTxt = 'Stat ปัจจุบันไม่ถึงเกณฑ์';

          return `
            <div style="background:rgba(7,10,16,0.8); border:1px solid ${isHere ? '#fcd34d' : 'var(--border-subtle)'}; border-radius:10px; padding:9px 11px; text-align:left; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px;">
              <div style="display:flex; align-items:center; gap:9px; min-width:190px; flex:1;">
                ${renderSkillArtThumbHtml(sk, '44px')}
                <div style="min-width:0; flex:1;">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <b style="color:#fff; font-size:0.84rem;">${escapeHtml(sk.name)}</b>
                    <span class="badge-arcane ${sk.skill_type === 'active' ? 'badge-gold' : 'badge-cyan'} font-num" style="font-size:0.62rem;">
                      ${sk.skill_type === 'active' ? 'Active' : 'Passive'}
                    </span>
                  </div>
                  <div style="font-size:0.72rem; color:#cbd5e1; margin-top:2px;">${escapeHtml(sk.description)}</div>
                </div>
              </div>
              <button type="button" class="${disabled ? 'btn-ghost' : (isSwap ? 'btn-arcane' : 'btn-gold')}" style="padding:5px 10px; font-size:0.72rem; white-space:nowrap; margin-left:auto;" ${disabled ? 'disabled' : ''} data-choose-sk="${escapeAttr(sk.code)}">
                ${statusTxt}
              </button>
            </div>
          `;
        }).join('');

        await Swal.fire({
          title: `เลือกสกิลสำหรับช่อง ${slotIdx + 1}`,
          width: 'min(95vw, 560px)',
          html: `
            <div style="text-align:left; font-size:0.76rem; color:${isSwap ? '#fcd34d' : '#5eead4'}; margin-bottom:8px;">
              ${isSwap
                ? `ช่องนี้มีสกิลอยู่แล้ว: การเปลี่ยนใช้ <b>บัตรเปลี่ยนสกิล 1 ใบ</b> (ในกระเป๋ามี ${ticketQty} ใบ)`
                : 'ช่องนี้ยังว่างอยู่: กดใส่ครั้งแรก <b>ฟรี 0 MTC!</b>'}
            </div>
            <div style="display:grid; gap:7px; max-height:52vh; overflow-y:auto; padding-right:2px;">
              ${listHtml}
            </div>
          `,
          showConfirmButton: false,
          showCloseButton: true,
          didOpen: () => {
            refreshIcons();
            document.querySelectorAll('[data-choose-sk]').forEach((pickBtn) => {
              pickBtn.onclick = async () => {
                const chosenCode = pickBtn.dataset.chooseSk;
                Swal.close();
                if (isSwap && ticketQty < 1) {
                  const canBuy = Number(tcgProfile.game_coins || 0) >= 500;
                  const buyConf = await Swal.fire({
                    icon: 'question',
                    title: 'ต้องใช้บัตรเปลี่ยนสกิล 1 ใบ (500 MTC)',
                    text: canBuy ? 'คุณยังไม่มีบัตรเปลี่ยนสกิล ต้องการซื้อ 500 MTC และเปลี่ยนสกิลทันทีเลยไหม?' : 'แมตคอยไม่พอ (ต้องใช้ 500 MTC)',
                    showCancelButton: true,
                    showConfirmButton: canBuy,
                    confirmButtonText: 'ซื้อ 500 MTC & เปลี่ยนเลย',
                    confirmButtonColor: '#2dd4bf'
                  });
                  if (!buyConf.isConfirmed) return;
                }
                document.getElementById('global-loader').style.display = 'flex';
                try {
                  if (isSwap && ticketQty < 1) await buyMwItem('MW_SKILL_TICKET', 1);
                  const res = await equipMwSkill(slotIdx, chosenCode);
                  document.getElementById('global-loader').style.display = 'none';
                  await Swal.fire('สำเร็จ!', res.message, 'success');
                  onReload();
                } catch (err) {
                  document.getElementById('global-loader').style.display = 'none';
                  Swal.fire('ไม่สำเร็จ', err.message, 'error');
                }
              };
            });
          }
        });
      };
    });

    containerEl.querySelectorAll('[data-zoom-class-img]').forEach((el) => {
      el.onclick = () => {
        Swal.fire({
          title: el.dataset.zoomClassName,
          width: 'min(92vw, 440px)',
          html: `<img src="${el.dataset.zoomClassImg}" data-fb="${el.dataset.zoomClassFb || ''}" referrerpolicy="no-referrer" style="width:100%; max-width:360px; aspect-ratio:1/1; object-fit:cover; object-position:top center; border-radius:16px; border:2px solid var(--border-gold); margin:0 auto; display:block;" onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}" />`,
          showConfirmButton: true,
          confirmButtonText: 'ปิด',
          confirmButtonColor: '#2dd4bf'
        });
      };
    });

    containerEl.querySelectorAll('[data-pick-class]').forEach((btn) => {
      btn.onclick = async () => {
        const code = btn.dataset.pickClass;
        const name = btn.dataset.className;
        const isFree = btn.dataset.isFree === '1';

        if (!isFree && scrollQty < 1) {
          const canBuy = Number(tcgProfile.game_coins || 0) >= 800;
          const buyConf = await Swal.fire({
            icon: 'question',
            title: `สลับเป็นคลาส "${name}"`,
            text: canBuy
              ? 'ต้องใช้ใบสลับคลาส 1 ใบ (800 MTC) — ต้องการซื้อและสลับคลาสทันทีเลยไหม?'
              : 'คุณยังไม่มีใบสลับคลาส และแมตคอยไม่พอ (ต้องใช้ 800 MTC)',
            showCancelButton: true,
            showConfirmButton: canBuy,
            confirmButtonText: 'ซื้อ 800 MTC & สลับคลาสเลย',
            confirmButtonColor: '#2dd4bf'
          });
          if (!buyConf.isConfirmed) return;
          document.getElementById('global-loader').style.display = 'flex';
          try {
            await buyMwItem('MW_CLASS_SCROLL', 1);
            const res = await selectMathWorldClass(code);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('สำเร็จ!', res.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ไม่สำเร็จ', err.message, 'error');
          }
          return;
        }

        const conf = await Swal.fire({
          title: `ยืนยันสวมใส่คลาส: ${name}?`,
          html: isFree
            ? 'สวมใส่คลาสนี้ <b>ฟรี 0 MTC!</b>'
            : `ใช้ <b>ใบสลับคลาส 1 ใบ</b> (คงเหลือในกระเป๋า ${scrollQty} ใบ)`,
          showCancelButton: true,
          confirmButtonText: 'ยืนยันเปลี่ยนคลาส',
          confirmButtonColor: '#2dd4bf'
        });
        if (!conf.isConfirmed) return;

        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await selectMathWorldClass(code);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('สำเร็จ!', res.message, 'success');
          onReload();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ไม่สำเร็จ', err.message, 'error');
        }
      };
    });
  };

  renderMain();
}