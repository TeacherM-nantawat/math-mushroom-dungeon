import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getAllCareers, executeCareerAction } from '../../services/rpgService.js';
import { normalizeDriveImageUrl } from '../../lib/driveUtils.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { playSfx } from '../../lib/soundFx.js';

// สามารถใส่ลิงก์รูปวงล้อของครูเองตรงนี้ได้เลย (รองรับลิงก์ Google Drive)
// 1) รูปตรงดุมกลางวงล้อ (ถ้าปล่อยว่างจะแสดงรูปตัวละครอาชีพใหม่ที่กำลังลุ้นอัตโนมัติ)
export const WHEEL_CENTER_IMAGE_URL = '';
// 2) รูปกรอบวงล้อโปร่งใส (PNG) ซ้อนขอบด้านนอก (ถ้าไม่ใช้ปล่อยว่างไว้)
export const WHEEL_FRAME_IMAGE_URL = '';

const fmtPct = (n) => Number(n || 0).toFixed(2);
const normalizeCareerPicUrl = (url) => normalizeDriveImageUrl(url, 600, true);

function formatCareerBonusBadge(bonusType) {
  const b = String(bonusType || '').trim();
  if (!b || b.includes('ไม่มี')) {
    return `<span class="badge-arcane badge-danger" style="font-size:0.68rem; padding:3px 8px;">${iconHtml('ban', 12)} ไม่มีบำนาญ / กองทุน</span>`;
  }
  if (b.includes('บำนาญ')) {
    return `<span class="badge-arcane badge-gold" style="font-size:0.68rem; padding:3px 8px;">${iconHtml('shield-check', 12)} มีบำนาญ (${b})</span>`;
  }
  return `<span class="badge-arcane badge-cyan" style="font-size:0.68rem; padding:3px 8px;">${iconHtml('piggy-bank', 12)} มีกองทุน (${b})</span>`;
}

export async function renderStudentCareerTab(containerEl, { rpg, onReload }) {
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดข้อมูลสายอาชีพ...</p></div>`;
  try {
    const careers = await getAllCareers();
    const curCode = rpg.career_code || '';
    const hasJob = curCode !== '' && rpg.career_name !== 'นักเดินทางฝึกหัด' && rpg.career_name !== 'ว่างงาน';

    const getTier = (code) => {
      const m = String(code).match(/\d+/);
      return m ? parseInt(m[0], 10) : 1;
    };
    const getEnergyCost = (tier) => (tier <= 1 ? 5 : tier === 2 ? 8 : tier === 3 ? 12 : 12 + (tier - 3) * 4);

    const luckBonusGlobal = Math.round(Math.min(25, Math.max(0, Number(rpg.luck || 0)) * 0.2) * 100) / 100;
    const starterCareers = careers.filter((c) => c.code.endsWith('01'));
    let nextCareers = [];
    if (hasJob) {
      if (curCode === 'TE03') {
        nextCareers = careers.filter((c) => c.code === 'TE04' || c.code === 'AM04');
      } else {
        const prefix = curCode.replace(/\d+$/, '');
        const nextNum = String(getTier(curCode) + 1).padStart(2, '0');
        nextCareers = careers.filter((c) => c.code === prefix + nextNum);
      }
    }

    const renderJobCard = (job, isNew) => {
      const tier = getTier(job.code);
      const eCost = getEnergyCost(tier);
      const okK = Number(rpg.knowledge) >= Number(job.req_knowledge);
      const okC = Number(rpg.credit) >= Number(job.req_credit);
      const okM = Number(rpg.cash) >= Number(job.req_money);
      const okE = Number(rpg.energy) >= eCost;
      const canDo = okK && okC && okM && okE;
      const luckBonus = luckBonusGlobal;
      const baseChance = Number(job.upgrade_chance || 0);
      const chance = isNew ? 100 : Math.round(Math.min(95, baseChance + luckBonus) * 100) / 100;
      const baseBarPct = Math.min(100, Math.max(0, baseChance));
      const luckBarPct = Math.min(100 - baseBarPct, Math.max(0, chance - baseBarPct));
      const jobImg = normalizeCareerPicUrl(job.pic_url);

      return `
        <div class="dungeon-panel tavern-ornate career-job-card ${canDo ? 'is-ready' : 'is-locked'}">
          <div class="career-card-top">
            <div class="career-thumb-frame">
              ${jobImg
                ? `<img src="${escapeAttr(jobImg)}" alt="${escapeAttr(job.name)}" referrerpolicy="no-referrer" loading="lazy"
                        style="width:100%; height:100%; object-fit:cover; display:block;"
                        onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                   <div class="career-thumb-fallback" style="display:none;">${iconHtml('briefcase', 28)}</div>`
                : `<div class="career-thumb-fallback">${iconHtml('briefcase', 28)}</div>`}
              <span class="career-tier-badge font-num">ขั้นที่ ${tier}</span>
            </div>

            <div style="flex:1; min-width:0;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                <span class="badge-arcane badge-violet font-num">${escapeHtml(job.code)}</span>
                <span class="badge-arcane ${okE ? 'badge-gold' : 'badge-danger'} font-num">${iconHtml('zap', 12)} ใช้ ${eCost} พลังงาน</span>
              </div>
              <h4 style="font-size:1.05rem; color:#fef9c3; line-height:1.25; margin-bottom:3px;">${escapeHtml(job.name)}</h4>
              <div class="font-num" style="font-size:0.84rem; color:#5eead4;">
                รายได้: <b>+${Number(job.salary).toLocaleString()} MTB</b> / สัปดาห์
              </div>
              <div style="margin-top:6px;">${formatCareerBonusBadge(job.bonus_type)}</div>
            </div>
          </div>

          ${!isNew ? `
            <div class="career-chance-box font-num">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; font-size:0.75rem; margin-bottom:5px;">
                <span style="color:#cbd5e1;">โอกาสเลื่อนขั้น: <b style="color:#10b981;">${fmtPct(baseChance)}%</b> ${luckBonus > 0 ? `<span style="color:#2dd4bf;">(+${fmtPct(luckBonus)}% โชค)</span>` : ''}</span>
                <b style="color:#fcd34d; font-size:0.84rem;">รวม ${fmtPct(chance)}%</b>
              </div>
              <div class="career-chance-bar">
                <span class="is-base" style="width:${baseBarPct}%;"></span>
                <span class="is-luck" style="width:${luckBarPct}%;"></span>
              </div>
            </div>
          ` : ''}

          <div class="career-req-grid font-num">
            <div class="req-pill ${okK ? 'ok' : 'fail'}">ความรู้ ${Number(rpg.knowledge || 0)}/${job.req_knowledge}</div>
            <div class="req-pill ${okC ? 'ok' : 'fail'}">เครดิต ${Number(rpg.credit || 0)}/${job.req_credit}</div>
            <div class="req-pill ${okM ? 'ok' : 'fail'}">เงิน ${Number(job.req_money).toLocaleString()}</div>
          </div>

          <div class="career-tax-strip font-num">
            <span style="color:#fca5a5; font-weight:600;">ภาษี/สัปดาห์:</span>
            <span style="display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap; color:#cbd5e1;">
              <span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#f59e0b;">${iconHtml('zap', 12)}</span>${job.tax_energy || 0}</span>
              <span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#38bdf8;">${iconHtml('book-open', 12)}</span>${job.tax_knowledge || 0}</span>
              <span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#10b981;">${iconHtml('smile', 12)}</span>${job.tax_happiness || 0}</span>
              <span style="color:#fca5a5;">${Number(job.tax_money || 0).toLocaleString()} MTB</span>
            </span>
          </div>

          <button class="${canDo ? (isNew ? 'btn-arcane' : 'btn-tavern-gold') : 'btn-ghost'}" style="width:100%; margin-top:auto;" ${!canDo ? 'disabled' : ''}
            data-career-act="${isNew ? 'new' : 'upgrade'}" data-code="${escapeAttr(job.code)}" data-name="${escapeAttr(job.name)}"
            data-salary="${job.salary}" data-money="${job.req_money}" data-chance="${chance}"
            data-basechance="${job.upgrade_chance}" data-luckbonus="${luckBonus}" data-luck="${rpg.luck || 0}"
            data-pic="${escapeAttr(jobImg)}" data-curname="${escapeAttr(rpg.career_name || '')}" data-cursalary="${rpg.salary || 0}"
            data-ecost="${eCost}" data-bonus="${escapeAttr(job.bonus_type || '')}">
            ${isNew ? `${iconHtml('briefcase', 16)} สมัครรับตำแหน่งนี้` : `${iconHtml('rotate-cw', 16)} ยื่นเรื่องเลื่อนขั้น (หมุนวงล้อ)`}
          </button>
        </div>
      `;
    };

    const curJobObj = careers.find((c) => c.code === curCode) || null;
    const curJobImg = normalizeCareerPicUrl(curJobObj?.pic_url);
    const curTier = getTier(curCode);
    const curNetSalary = Number(rpg.salary || 0) + Number(rpg.expenses || 0);

    containerEl.innerHTML = `
      <div class="fade-in">
        <div class="career-header-bar">
          <div>
            <h3 style="font-size:1.1rem; color:#fef08a; display:flex; align-items:center; gap:8px;">
              ${iconHtml('briefcase', 19)} ศูนย์สายอาชีพนักผจญภัย
            </h3>
            <div style="font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">
              เลือกสายงานและสะสมค่าสถานะเพื่อหมุนวงล้อเลื่อนขั้นระดับสูง
            </div>
          </div>
          <button class="btn-tavern-gold" id="btn-career-flowchart" style="padding:8px 16px; font-size:0.84rem;">
            ${iconHtml('git-branch', 15)} ดูผังสายอาชีพ (Flowchart)
          </button>
        </div>

        <!-- แถบสถานะสำคัญของนักผจญภัยในหน้าอาชีพ -->
        <div class="career-hud-strip font-num">
          <div class="career-hud-pill">
            <span style="color:#f59e0b;">${iconHtml('zap', 14)} พลังงาน</span>
            <b>${Number(rpg.energy || 0).toLocaleString()}</b>
          </div>
          <div class="career-hud-pill">
            <span style="color:#38bdf8;">${iconHtml('book-open', 14)} ความรู้</span>
            <b>${Number(rpg.knowledge || 0).toLocaleString()}</b>
          </div>
          <div class="career-hud-pill">
            <span style="color:#a78bfa;">${iconHtml('briefcase', 14)} เครดิต</span>
            <b>${Number(rpg.credit || 0).toLocaleString()}</b>
          </div>
          <div class="career-hud-pill">
            <span style="color:#2dd4bf;">${iconHtml('clover', 14)} โชค (วงล้อ)</span>
            <b>${Number(rpg.luck || 0)} <small style="color:#5eead4;">(+${fmtPct(luckBonusGlobal)}%)</small></b>
          </div>
          <div class="career-hud-pill">
            <span style="color:#fcd34d;">${iconHtml('coins', 14)} เงินสด</span>
            <b>${Number(rpg.cash || 0).toLocaleString()}</b>
          </div>
        </div>

        ${hasJob ? `
          <div class="dungeon-panel tavern-panel-gold tavern-ornate career-hero-card">
            <svg class="career-hero-watermark" viewBox="0 0 120 120" fill="none" aria-hidden="true">
              <circle cx="60" cy="60" r="52" stroke="#fcd34d" stroke-width="2" stroke-dasharray="6 4"/>
              <circle cx="60" cy="60" r="38" stroke="#2dd4bf" stroke-width="1.5"/>
              <path d="M60 16 L74 44 L104 48 L82 70 L88 100 L60 85 L32 100 L38 70 L16 48 L46 44 Z" stroke="#fcd34d" stroke-width="1.5"/>
            </svg>

            <div class="career-hero-grid">
              <div class="career-hero-portrait">
                ${curJobImg
                  ? `<img src="${escapeAttr(curJobImg)}" alt="${escapeAttr(rpg.career_name)}" referrerpolicy="no-referrer"
                          onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                     <div class="career-thumb-fallback" style="display:none; color:#fcd34d;">${iconHtml('crown', 34)}</div>`
                  : `<div class="career-thumb-fallback" style="color:#fcd34d;">${iconHtml('crown', 34)}</div>`}
                <span class="career-hero-tier-pill font-num">TIER ${curTier}</span>
              </div>

              <div class="career-hero-meta">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                  <span style="font-size:0.72rem; color:#fcd34d; letter-spacing:1.2px; font-weight:700;">CURRENT GUILD POSITION</span>
                  <span class="badge-arcane badge-cyan font-num">${escapeHtml(curCode)}</span>
                  ${curJobObj ? formatCareerBonusBadge(curJobObj.bonus_type) : ''}
                </div>
                <h2 style="font-size:clamp(1.25rem, 3vw, 1.65rem); color:#fef9c3; margin-bottom:10px;">${escapeHtml(rpg.career_name)}</h2>

                <div class="career-hero-stats font-num">
                  <div class="career-hero-stat-box">
                    <span>เงินเดือนฐาน</span>
                    <b style="color:#5eead4;">+${Number(rpg.salary || 0).toLocaleString()} MTB/wk</b>
                  </div>
                  <div class="career-hero-stat-box">
                    <span>ภาษีเงิน/สัปดาห์</span>
                    <b style="color:#fca5a5;">${Number(rpg.expenses || 0).toLocaleString()} MTB/wk</b>
                  </div>
                  <div class="career-hero-stat-box">
                    <span>รับสุทธิ/สัปดาห์</span>
                    <b style="color:#fcd34d;">${curNetSalary.toLocaleString()} MTB/wk</b>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <h4 style="color:var(--arcane-gold-light); margin-bottom:10px; font-size:0.95rem; display:flex; align-items:center; gap:6px;">
            ${iconHtml('sparkles', 16)} โอกาสเลื่อนขั้นถัดไป (ใช้พลังงานสูงขึ้นตามระดับขั้น)
          </h4>
          ${nextCareers.length > 0
            ? `<div class="career-cards-grid">${nextCareers.map((j) => renderJobCard(j, false)).join('')}</div>`
            : '<div class="dungeon-panel" style="text-align:center; color:var(--arcane-gold-light); margin-bottom:12px;">คุณไปถึงจุดสูงสุดของสายอาชีพนี้แล้ว!</div>'}
          <button class="btn-ghost" id="btn-switch-new-career" style="width:100%; margin-top:4px;">
            ${iconHtml('refresh-cw', 15)} เริ่มต้นสายอาชีพอื่นใหม่ (ขั้นที่ 1)
          </button>
        ` : `
          <h4 style="color:#fef08a; margin-bottom:10px; font-size:0.95rem; display:flex; align-items:center; gap:6px;">
            ${iconHtml('compass', 16)} เลือกสายอาชีพเริ่มต้น (ขั้นที่ 1)
          </h4>
          ${starterCareers.length > 0
            ? `<div class="career-cards-grid">${starterCareers.map((j) => renderJobCard(j, true)).join('')}</div>`
            : '<div class="dungeon-panel" style="text-align:center; color:var(--text-muted);">ยังไม่มีข้อมูลอาชีพในระบบ (ครูสามารถนำเข้าผ่าน CSV ได้)</div>'}
        `}
      </div>
    `;

    refreshIcons();

    document.getElementById('btn-career-flowchart').onclick = () => openCareerFlowchartModal(careers, rpg);

    const switchBtn = document.getElementById('btn-switch-new-career');
    if (switchBtn) {
      switchBtn.onclick = () => {
        Swal.fire({
          title: 'เลือกสายอาชีพใหม่ (ขั้นที่ 1)',
          html: `<div style="max-height:58vh; overflow-y:auto; text-align:left; padding:2px;"><div class="career-cards-grid">${starterCareers.map((j) => renderJobCard(j, true)).join('')}</div></div>`,
          showConfirmButton: false,
          showCloseButton: true,
          customClass: { popup: 'swal-wide' },
          didOpen: () => {
            refreshIcons();
            bindCareerButtons(Swal.getHtmlContainer(), onReload);
          }
        });
      };
    }

    bindCareerButtons(containerEl, onReload);
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}

function launchCelebrationFireworks() {
  document.getElementById('career-fireworks-canvas')?.remove();
  const canvas = document.createElement('canvas');
  canvas.id = 'career-fireworks-canvas';
  canvas.style.cssText = 'position:fixed; inset:0; width:100vw; height:100vh; pointer-events:none; z-index:999999;';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  const colors = ['#fcd34d', '#2dd4bf', '#10b981', '#a78bfa', '#f472b6', '#38bdf8'];
  const particles = [];

  const spawnBurst = (cx, cy, count = 48) => {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const speed = 2.5 + Math.random() * 6.5;
      particles.push({
        x: cx, y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        alpha: 1,
        decay: 0.012 + Math.random() * 0.012,
        radius: 2.2 + Math.random() * 2.8,
        color: colors[Math.floor(Math.random() * colors.length)]
      });
    }
  };

  const w = canvas.width;
  const h = canvas.height;
  spawnBurst(w * 0.5, h * 0.35, 65);
  setTimeout(() => spawnBurst(w * 0.25, h * 0.28, 50), 260);
  setTimeout(() => spawnBurst(w * 0.75, h * 0.28, 50), 520);
  setTimeout(() => spawnBurst(w * 0.38, h * 0.48, 45), 880);
  setTimeout(() => spawnBurst(w * 0.62, h * 0.45, 45), 1150);

  let rafId = null;
  const tick = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.09; // แรงโน้มถ่วง
      p.vx *= 0.985;
      p.alpha -= p.decay;
      if (p.alpha <= 0) {
        particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (particles.length > 0) rafId = requestAnimationFrame(tick);
    else canvas.remove();
  };
  rafId = requestAnimationFrame(tick);
  setTimeout(() => { if (rafId) cancelAnimationFrame(rafId); canvas.remove(); }, 4500);
}

function bindCareerButtons(scopeEl, onReload) {
  scopeEl.querySelectorAll('[data-career-act]').forEach((btn) => {
    btn.onclick = () => {
      const d = btn.dataset;
      const hasPension = (d.bonus.includes('บำนาญ') || d.bonus.includes('กองทุน')) && !d.bonus.includes('ไม่มี');
      const pensionSelect = hasPension ? `
        <div id="wheel-pension-box" style="margin-top:12px; text-align:left; background:rgba(7,10,16,0.65); padding:10px 12px; border-radius:12px; border:1px solid var(--border-subtle);">
          <label style="font-size:0.8rem; color:#fcd34d; display:block;">เลือกสัดส่วนหักสะสมบำนาญรายสัปดาห์ (%):</label>
          <select id="career-pension-pct" class="dungeon-input font-num" style="margin-top:6px;">
            ${Array.from({ length: 28 }, (_, i) => `<option value="${i + 3}">${i + 3}% (หัก ${Math.round((Number(d.salary) * (i + 3)) / 100).toLocaleString()} MTB/สัปดาห์)</option>`).join('')}
          </select>
        </div>` : '';

      if (d.careerAct === 'new') {
        Swal.fire({
          title: `สมัครอาชีพ: ${d.name}`,
          html: `ค่าดำเนินการ: <b>${Number(d.money).toLocaleString()} MTB</b> &bull; ใช้พลังงาน: <b style="color:#f59e0b;">${d.ecost}</b>${pensionSelect}`,
          showCancelButton: true,
          confirmButtonText: 'ยืนยันสมัคร',
          confirmButtonColor: '#2dd4bf',
          preConfirm: () => (hasPension ? Number(document.getElementById('career-pension-pct').value) : 0)
        }).then(async (r) => {
          if (!r.isConfirmed) return;
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const res = await executeCareerAction('new', d.code, r.value);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('สำเร็จ', res.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ไม่สำเร็จ', err.message, 'error');
          }
        });
        return;
      }

      // โหมดหมุนวงล้อเลื่อนขั้น (แสดงทศนิยม 2 ตำแหน่ง + อนิเมชั่นหมุนตามผลจริง + พลุ/การ์ดผลลัพธ์)
      const chanceNum = Number(d.chance);
      const baseNum = Number(d.basechance || d.chance);
      const luckBonusNum = Number(d.luckbonus || 0);
      const failPctNum = Math.max(0, 100 - chanceNum);
      const deg = (chanceNum / 100) * 360;

      const hubImg = normalizeCareerPicUrl(WHEEL_CENTER_IMAGE_URL) || d.pic || '';
      const frameImg = normalizeCareerPicUrl(WHEEL_FRAME_IMAGE_URL);

      Swal.fire({
        title: `เสี่ยงดวงเลื่อนขั้น: ${d.name}`,
        html: `
          <div id="wheel-modal-inner">
            <div style="background:rgba(7,10,16,0.7); border:1px solid var(--border-subtle); border-radius:12px; padding:10px 12px; margin-bottom:12px; font-size:0.82rem;" class="font-num">
              <div style="display:flex; align-items:center; justify-content:center; gap:5px; flex-wrap:wrap;">โอกาสพื้นฐาน <b>${fmtPct(baseNum)}%</b> + โบนัสโชค (<span style="color:#2dd4bf; display:inline-flex; align-items:center; gap:3px;">${iconHtml('clover', 13)} ${d.luck}</span>) <b style="color:#2dd4bf;">+${fmtPct(luckBonusNum)}%</b></div>
              <div style="margin-top:4px; font-size:0.92rem;">
                <span style="color:#10b981;">สำเร็จ: <b>${fmtPct(chanceNum)}%</b></span>
                <span style="color:var(--text-muted); margin:0 6px;">|</span>
                <span style="color:#ef4444;">พลาด: <b>${fmtPct(failPctNum)}%</b></span>
              </div>
              <div style="margin-top:4px; font-size:0.76rem; color:var(--text-secondary); display:flex; align-items:center; justify-content:center; gap:6px; flex-wrap:wrap;">
                <span>ค่าดำเนินการ: <b style="color:#fcd34d;">${Number(d.money).toLocaleString()} MTB</b></span>
                <span>&bull;</span>
                <span style="display:inline-flex; align-items:center; gap:3px;">ใช้พลังงาน: <b style="color:#f59e0b; display:inline-flex; align-items:center; gap:2px;">${d.ecost} ${iconHtml('zap', 13)}</b></span>
              </div>
            </div>

            <div class="wheel-wrap" id="career-wheel-wrap">
              <div class="wheel-needle" id="career-wheel-needle"></div>
              <div class="wheel-outer-rim">
                <div id="career-wheel-disc" class="wheel-disc"
                     style="background:conic-gradient(#10b981 0deg ${deg}deg, #ef4444 ${deg}deg 360deg);">
                  <div class="wheel-boundary-line" style="transform:rotate(0deg);"></div>
                  <div class="wheel-boundary-line" style="transform:rotate(${deg}deg);"></div>
                </div>
                ${frameImg ? `<img src="${frameImg}" class="wheel-frame-overlay" referrerpolicy="no-referrer" alt="" />` : ''}
                <div class="wheel-center-hub">
                  ${hubImg
                    ? `<img src="${hubImg}" referrerpolicy="no-referrer" alt="${d.name}" style="width:100%;height:100%;object-fit:cover;display:block;" onerror="this.style.display='none';" />`
                    : `<span style="color:#fcd34d;">${iconHtml('sparkles', 22)}</span>`}
                </div>
              </div>
            </div>

            <div id="wheel-live-status" class="font-num" style="font-size:0.84rem; color:var(--text-secondary); min-height:22px; margin-top:6px;">
              กดปุ่มด้านล่างเพื่อหมุนวงล้อลุ้นเลื่อนขั้น!
            </div>

            ${pensionSelect}

            <div id="wheel-result-card" style="display:none; margin-top:12px;"></div>

            <div id="wheel-actions-bar" style="display:flex; justify-content:center; gap:10px; margin-top:14px; flex-wrap:wrap;">
              <button type="button" class="btn-gold" id="btn-spin-wheel-now" style="min-width:170px;">
                ${iconHtml('rotate-cw', 16)} หมุนวงล้อเลย!
              </button>
              <button type="button" class="btn-ghost" id="btn-spin-wheel-cancel">ยกเลิก</button>
            </div>
          </div>
        `,
        showConfirmButton: false,
        showCancelButton: false,
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => {
          refreshIcons();
          const spinBtn = document.getElementById('btn-spin-wheel-now');
          const cancelBtn = document.getElementById('btn-spin-wheel-cancel');
          const discEl = document.getElementById('career-wheel-disc');
          const needleEl = document.getElementById('career-wheel-needle');
          const statusEl = document.getElementById('wheel-live-status');
          const resCardEl = document.getElementById('wheel-result-card');
          const pensionBox = document.getElementById('wheel-pension-box');
          const actionsBar = document.getElementById('wheel-actions-bar');

          cancelBtn.onclick = () => Swal.close();

          spinBtn.onclick = async () => {
            const pPct = hasPension ? Number(document.getElementById('career-pension-pct').value) : 0;
            spinBtn.disabled = true;
            cancelBtn.disabled = true;
            spinBtn.innerHTML = `${iconHtml('loader-2', 16)} กำลังหมุนวงล้อ...`;
            refreshIcons();
            if (pensionBox) { pensionBox.style.pointerEvents = 'none'; pensionBox.style.opacity = '0.55'; }
            statusEl.innerHTML = '<span style="color:#fcd34d;">กำลังส่งคำสั่งและหมุนวงล้อเสี่ยงดวง...</span>';

            try {
              const res = await executeCareerAction('upgrade', d.code, pPct);
              const serverChance = Number(res.final_chance ?? chanceNum);
              const serverRoll = Number(res.roll ?? (res.success ? serverChance * 0.5 : Math.min(99.5, serverChance + 10)));
              const actualDeg = (serverChance / 100) * 360;

              // คำนวณมุมที่เข็ม (12 นาฬิกา) ต้องชี้ไปที่ตำแหน่ง roll เป๊ะๆ (ทศนิยมจริง)
              let targetPointDeg = (serverRoll / 100) * 360;
              if (Math.abs(targetPointDeg - actualDeg) < 0.6) {
                targetPointDeg = res.success ? Math.max(0.5, actualDeg - 0.8) : Math.min(359.5, actualDeg + 0.8);
              }
              if (targetPointDeg < 0.5 && res.success) targetPointDeg = 0.8;

              const totalSpinDeg = (360 * 7) + (360 - targetPointDeg);

              discEl.style.background = `conic-gradient(#10b981 0deg ${actualDeg}deg, #ef4444 ${actualDeg}deg 360deg)`;
              needleEl.classList.add('is-ticking');
              discEl.style.transition = 'transform 4.2s cubic-bezier(0.10, 0.88, 0.16, 1)';
              void discEl.offsetWidth;
              discEl.style.transform = `rotate(${totalSpinDeg}deg)`;

              [80, 170, 270, 380, 500, 640, 800, 980, 1180, 1410, 1680, 1990, 2350, 2760, 3230, 3760].forEach((ms) => {
                setTimeout(() => { if (document.body.contains(discEl)) playSfx('wheelTick'); }, ms);
              });

              statusEl.innerHTML = '<span style="color:#38bdf8;">ลุ้นระทึก! วงล้อกำลังชะลอความเร็ว...</span>';

              setTimeout(() => {
                needleEl.classList.remove('is-ticking');
                const won = Boolean(res.success);
                const jobInfo = res.job || {};

                statusEl.innerHTML = `
                  ผลการสุ่ม: <b style="color:${won ? '#10b981' : '#ef4444'}; font-size:0.98rem;">${fmtPct(serverRoll)}</b>
                  <span style="color:var(--text-muted);"> / เกณฑ์สำเร็จ ${fmtPct(serverChance)}%</span>
                `;

                playSfx(won ? 'victory' : 'defeat');
                if (won) {
                  launchCelebrationFireworks();
                  const newSalary = Number(jobInfo.salary ?? d.salary);
                  const newTaxMoney = Number(jobInfo.tax_money ?? 0);
                  const netWeekly = newSalary + newTaxMoney;
                  const newImg = normalizeCareerPicUrl(jobInfo.pic_url) || d.pic;

                  resCardEl.innerHTML = `
                    <div class="career-result-win fade-in">
                      <div style="display:flex; align-items:center; justify-content:center; gap:8px; color:#fcd34d; font-size:1.1rem; font-weight:700; margin-bottom:10px;">
                        ${iconHtml('trophy', 22)} เลื่อนขั้นสำเร็จ! ยินดีด้วย!
                      </div>
                      <div style="display:flex; align-items:center; gap:12px; text-align:left; background:rgba(7,10,16,0.72); padding:10px; border-radius:12px; border:1px solid rgba(16,185,129,0.35);">
                        ${newImg ? `<img src="${newImg}" referrerpolicy="no-referrer" style="width:62px;height:62px;border-radius:12px;object-fit:cover;border:2px solid #fcd34d;flex-shrink:0;" onerror="this.style.display='none';" />` : ''}
                        <div style="flex:1;">
                          <span class="badge-arcane badge-gold font-num">${jobInfo.code || d.code}</span>
                          <div style="font-weight:700; color:#fff; font-size:0.98rem; margin-top:2px;">${jobInfo.name || d.name}</div>
                          <div class="font-num" style="font-size:0.78rem; color:#10b981;">เงินเดือนใหม่: <b>${newSalary.toLocaleString()} MTB</b>/สัปดาห์</div>
                        </div>
                      </div>
                      <div class="font-num" style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-top:10px; font-size:0.76rem; text-align:left;">
                        <div class="stat-tile" style="padding:7px;"><span>รับสุทธิ/สัปดาห์</span><b style="color:#2dd4bf; font-size:0.9rem;">${netWeekly.toLocaleString()} MTB</b></div>
                        <div class="stat-tile" style="padding:7px;"><span>ภาษีสถานะ/สัปดาห์</span><b style="color:#cbd5e1; font-size:0.8rem; display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap; justify-content:center;"><span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#f59e0b;">${iconHtml('zap', 12)}</span>${jobInfo.tax_energy ?? 0}</span><span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#38bdf8;">${iconHtml('book-open', 12)}</span>${jobInfo.tax_knowledge ?? 0}</span><span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#10b981;">${iconHtml('smile', 12)}</span>${jobInfo.tax_happiness ?? 0}</span><span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#a78bfa;">${iconHtml('briefcase', 12)}</span>${jobInfo.tax_credit ?? 0}</span></b></div>
                      </div>
                      ${Number(res.pension_deduct || 0) > 0 ? `<div class="font-num" style="margin-top:6px; font-size:0.76rem; color:#fcd34d;">สะสมบำนาญ/กองทุน: ${Number(res.pension_deduct).toLocaleString()} MTB/สัปดาห์</div>` : ''}
                    </div>
                  `;
                } else {
                  document.getElementById('career-wheel-wrap').classList.add('career-fail-shake');
                  resCardEl.innerHTML = `
                    <div class="career-result-lose fade-in">
                      <div style="display:flex; align-items:center; justify-content:center; gap:8px; color:#fca5a5; font-size:1.08rem; font-weight:700; margin-bottom:8px;">
                        ${iconHtml('cloud-lightning', 22)} เลื่อนขั้นไม่สำเร็จ! พลาดเป้าไปนิดเดียว
                      </div>
                      <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:10px;">
                        ตัวเลขสุ่มได้ <b style="color:#ef4444;" class="font-num">${fmtPct(serverRoll)}</b> เกินขอบเขต <b style="color:#10b981;" class="font-num">${fmtPct(serverChance)}%</b>
                      </div>
                      <div class="font-num" style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:0.78rem; text-align:left;">
                        <div class="stat-tile" style="padding:8px; border-color:rgba(239,68,68,0.35);">
                          <span>เสียค่าดำเนินการ</span>
                          <b style="color:#ef4444; font-size:0.95rem;">-${Number(d.money).toLocaleString()} MTB</b>
                        </div>
                        <div class="stat-tile" style="padding:8px; border-color:rgba(239,68,68,0.35);">
                          <span>เสียพลังงาน</span>
                          <b style="color:#f59e0b; font-size:0.95rem; display:inline-flex; align-items:center; gap:3px;">-${d.ecost} ${iconHtml('zap', 14)}</b>
                        </div>
                      </div>
                      <div style="margin-top:10px; background:rgba(7,10,16,0.7); padding:8px 10px; border-radius:10px; font-size:0.78rem; color:var(--text-secondary);">
                        ตำแหน่งปัจจุบันยังคงเดิม: <b style="color:#fff;">${d.curname || '-'}</b> (${Number(d.cursalary || 0).toLocaleString()} MTB/สัปดาห์)<br>
                        <span style="color:#fcd34d;">แนะนำ: เพิ่มค่าโชค (Luck) เพื่อดันโอกาสสำเร็จก่อนลองใหม่อีกครั้ง!</span>
                      </div>
                    </div>
                  `;
                }

                resCardEl.style.display = 'block';
                if (pensionBox) pensionBox.style.display = 'none';
                actionsBar.innerHTML = `
                  <button type="button" class="${won ? 'btn-arcane' : 'btn-danger-outline'}" id="btn-wheel-done" style="min-width:180px; padding:10px 20px; font-size:0.92rem;">
                    ${iconHtml('check', 16)} ${won ? 'รับตำแหน่งใหม่เลย!' : 'รับทราบ (กลับหน้าอาชีพ)'}
                  </button>
                `;
                refreshIcons();
                document.getElementById('btn-wheel-done').onclick = () => {
                  Swal.close();
                  onReload();
                };
              }, 4350);
            } catch (err) {
              spinBtn.disabled = false;
              cancelBtn.disabled = false;
              spinBtn.innerHTML = `${iconHtml('rotate-cw', 16)} หมุนวงล้อเลย!`;
              if (pensionBox) { pensionBox.style.pointerEvents = ''; pensionBox.style.opacity = '1'; }
              statusEl.innerHTML = `<span style="color:#ef4444;">ผิดพลาด: ${err.message}</span>`;
              refreshIcons();
            }
          };
        }
      });
    };
  });
}

function openCareerFlowchartModal(careers, rpg = {}) {
  const map = {};
  careers.forEach((c) => { map[c.code] = c; });
  const roots = careers.filter((c) => c.code.endsWith('01')).map((c) => c.code);

  const curCode = rpg?.career_code || '';
  const hasJob = curCode !== '' && rpg?.career_name !== 'นักเดินทางฝึกหัด' && rpg?.career_name !== 'ว่างงาน';
  const getTier = (code) => {
    const m = String(code).match(/\d+/);
    return m ? parseInt(m[0], 10) : 1;
  };
  const getEnergyCost = (tier) => (tier <= 1 ? 5 : tier === 2 ? 8 : tier === 3 ? 12 : 12 + (tier - 3) * 4);

  const getNextCodes = (code) => {
    const arr = [];
    if (code === 'TE03') {
      if (map['TE04']) arr.push('TE04');
      if (map['AM04']) arr.push('AM04');
    } else {
      const prefix = code.replace(/\d+$/, '');
      const mNum = code.match(/\d+$/);
      const num = (mNum ? parseInt(mNum[0], 10) : 1) + 1;
      const nCode = prefix + String(num).padStart(2, '0');
      if (map[nCode]) arr.push(nCode);
    }
    return arr;
  };

  const nextCodesSet = new Set(hasJob ? getNextCodes(curCode) : roots);
  const categories = ['ทั้งหมด', ...new Set(roots.map((r) => map[r]?.category).filter(Boolean))];

  const buildNode = (code) => {
    const c = map[code];
    if (!c) return '';
    const imgSrc = normalizeCareerPicUrl(c.pic_url);
    const tier = getTier(code);
    const eCost = getEnergyCost(tier);
    const isCur = hasJob && code === curCode;
    const isNext = nextCodesSet.has(code);
    const netMoney = Number(c.salary || 0) + Number(c.tax_money || 0);
    const okK = Number(rpg?.knowledge || 0) >= Number(c.req_knowledge || 0);
    const okC = Number(rpg?.credit || 0) >= Number(c.req_credit || 0);
    const okM = Number(rpg?.cash || 0) >= Number(c.req_money || 0);

    const card = `
      <div class="career-flow-node ${isCur ? 'is-current' : (isNext ? 'is-next' : '')}">
        ${isCur
          ? `<span class="career-flow-pin is-cur">${iconHtml('crown', 11)} ตำแหน่งของคุณ</span>`
          : (isNext ? `<span class="career-flow-pin is-next">${iconHtml('sparkles', 11)} ขั้นถัดไป</span>` : '')}

        <div class="career-flow-head">
          <div class="career-flow-thumb">
            ${imgSrc
              ? `<img src="${escapeAttr(imgSrc)}" alt="${escapeAttr(c.name)}" referrerpolicy="no-referrer" loading="lazy"
                      onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                 <div class="career-thumb-fallback" style="display:none;">${iconHtml('briefcase', 20)}</div>`
              : `<div class="career-thumb-fallback">${iconHtml('briefcase', 20)}</div>`}
          </div>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-bottom:2px;">
              <span class="badge-arcane badge-violet font-num" style="padding:2px 7px; font-size:0.66rem;">${escapeHtml(c.code)}</span>
              <span class="font-num" style="font-size:0.68rem; color:#fcd34d; font-weight:700;">ขั้น ${tier}</span>
            </div>
            <div style="font-weight:700; color:#fef9c3; font-size:0.88rem; line-height:1.25;">${escapeHtml(c.name)}</div>
          </div>
        </div>

        <div class="career-flow-metrics font-num">
          <div><span>เงินเดือน</span><b style="color:#5eead4;">+${Number(c.salary).toLocaleString()}</b></div>
          <div><span>สุทธิ/wk</span><b style="color:#fcd34d;">${netMoney.toLocaleString()}</b></div>
          <div><span>โอกาส/พลัง</span><b>${tier <= 1 ? '100%' : `${c.upgrade_chance}%`} · ${eCost}⚡</b></div>
        </div>

        <div style="margin:2px 0;">${formatCareerBonusBadge(c.bonus_type)}</div>

        <div class="career-flow-reqs font-num">
          <span class="${okK ? 'is-ok' : 'is-no'}">ความรู้ ${c.req_knowledge}</span>
          <span class="${okC ? 'is-ok' : 'is-no'}">เครดิต ${c.req_credit}</span>
          <span class="${okM ? 'is-ok' : 'is-no'}">เงิน ${Number(c.req_money).toLocaleString()}</span>
        </div>

        <div class="font-num career-flow-tax">
          <span>ภาษี:</span>
          <span style="color:#f59e0b;">⚡${c.tax_energy}</span>
          <span style="color:#38bdf8;">📖${c.tax_knowledge}</span>
          <span style="color:#10b981;">😊${c.tax_happiness}</span>
          <span style="color:#fca5a5;">${Number(c.tax_money).toLocaleString()} MTB</span>
        </div>
      </div>
    `;

    const nxt = getNextCodes(code);
    if (nxt.length === 1) {
      return card + `<div class="career-flow-arrow">${iconHtml('arrow-right', 18)}</div>` + buildNode(nxt[0]);
    }
    if (nxt.length > 1) {
      return card + `
        <div class="career-flow-branch-stem" aria-hidden="true"></div>
        <div class="career-flow-branch-wrap">
          ${nxt.map((n) => `<div class="career-flow-branch-item"><span class="career-flow-branch-tip" aria-hidden="true"></span>${buildNode(n)}</div>`).join('')}
        </div>
      `;
    }
    return card;
  };

  const html = roots.length === 0
    ? '<p style="color:var(--text-muted); padding:20px;">ยังไม่มีข้อมูลสายอาชีพ</p>'
    : `
      <div class="career-flow-modal-body">
        <div class="career-flow-toolbar">
          <div class="career-flow-filters" id="career-flow-filters">
            ${categories.map((cat, idx) => `
              <button type="button" class="deck-filter-pill ${idx === 0 ? 'active' : ''}" data-flow-cat="${escapeAttr(cat)}">${escapeHtml(cat)}</button>
            `).join('')}
          </div>
          <div class="career-flow-legend">
            ${hasJob ? `<span class="badge-arcane badge-gold" style="font-size:0.68rem;">${iconHtml('crown', 11)} ตำแหน่งของคุณ</span>` : ''}
            <span class="badge-arcane badge-cyan" style="font-size:0.68rem;">${iconHtml('sparkles', 11)} ขั้นถัดไป</span>
            <span style="font-size:0.7rem; color:var(--text-muted);">* เลื่อนซ้าย-ขวาได้</span>
          </div>
        </div>

        <div style="max-height:64vh; overflow-y:auto; padding-right:4px;" id="career-flow-list">
          ${roots.map((r) => `
            <div class="career-flow-lane" data-flow-lane="${escapeAttr(map[r].category)}">
              <div class="career-flow-lane-title">
                ${iconHtml('compass', 15)} สายงาน: ${escapeHtml(map[r].category)}
              </div>
              <div class="career-flow-scroll">
                <div style="display:inline-flex; align-items:center; padding:6px 2px;">${buildNode(r)}</div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

  Swal.fire({
    title: 'ผังเส้นทางสายอาชีพ<br><span style="font-size:0.82rem; font-weight:500; color:#cbd5e1;">(Career Flowchart)</span>',
    width: 'min(96vw, 1180px)',
    customClass: { popup: 'swal-flowchart-modal' },
    html,
    showConfirmButton: false,
    showCloseButton: true,
    didOpen: () => {
      refreshIcons();
      const filtersEl = document.getElementById('career-flow-filters');
      if (filtersEl) {
        filtersEl.scrollLeft = 0;
        filtersEl.addEventListener('wheel', (e) => {
          if (filtersEl.scrollWidth > filtersEl.clientWidth && Math.abs(e.deltaY) > 0) {
            e.preventDefault();
            filtersEl.scrollLeft += e.deltaY;
          }
        }, { passive: false });
      }
      document.querySelectorAll('#career-flow-filters [data-flow-cat]').forEach((btn) => {
        btn.onclick = () => {
          const picked = btn.dataset.flowCat;
          document.querySelectorAll('#career-flow-filters [data-flow-cat]').forEach((b) => b.classList.toggle('active', b === btn));
          document.querySelectorAll('#career-flow-list [data-flow-lane]').forEach((lane) => {
            lane.style.display = (picked === 'ทั้งหมด' || lane.dataset.flowLane === picked) ? 'block' : 'none';
          });
          btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        };
      });
      const curNode = document.querySelector('.career-flow-node.is-current');
      const curScroll = curNode?.closest('.career-flow-scroll');
      if (curNode && curScroll) {
        const nRect = curNode.getBoundingClientRect();
        const sRect = curScroll.getBoundingClientRect();
        curScroll.scrollLeft += (nRect.left - sRect.left) - (curScroll.clientWidth - nRect.width) / 2;
      }
    }
  });
}