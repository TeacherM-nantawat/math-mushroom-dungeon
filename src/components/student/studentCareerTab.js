import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getAllCareers, executeCareerAction } from '../../services/rpgService.js';

// สามารถใส่ลิงก์รูปวงล้อของครูเองตรงนี้ได้เลย (รองรับลิงก์ Google Drive)
// 1) รูปตรงดุมกลางวงล้อ (ถ้าปล่อยว่างจะแสดงรูปตัวละครอาชีพใหม่ที่กำลังลุ้นอัตโนมัติ)
export const WHEEL_CENTER_IMAGE_URL = '';
// 2) รูปกรอบวงล้อโปร่งใส (PNG) ซ้อนขอบด้านนอก (ถ้าไม่ใช้ปล่อยว่างไว้)
export const WHEEL_FRAME_IMAGE_URL = '';

const fmtPct = (n) => Number(n || 0).toFixed(2);

function normalizeCareerPicUrl(url) {
  if (!url) return '';
  const clean = String(url).trim();
  const match = clean.match(/\/d\/([a-zA-Z0-9_-]+)/) || clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if ((clean.includes('drive.google.com') || clean.includes('lh3.google.com')) && match && match[1]) {
    return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w600`;
  }
  return clean;
}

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
      const luckBonus = Math.round(Math.min(25, Math.max(0, Number(rpg.luck || 0)) * 0.2) * 100) / 100;
      const chance = isNew ? 100 : Math.round(Math.min(95, Number(job.upgrade_chance) + luckBonus) * 100) / 100;
      const jobImg = normalizeCareerPicUrl(job.pic_url);

      return `
        <div class="dungeon-panel" style="margin-bottom:14px; padding:16px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:12px;">
              <div class="career-thumb-box">
                ${jobImg
                  ? `<img src="${jobImg}" alt="${job.name}" referrerpolicy="no-referrer" loading="lazy"
                          style="width:100%; height:100%; object-fit:cover; display:block;"
                          onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                     <div style="display:none; width:100%; height:100%; align-items:center; justify-content:center; color:var(--text-muted);">${iconHtml('briefcase', 24)}</div>`
                  : `<div style="display:flex; width:100%; height:100%; align-items:center; justify-content:center; color:var(--text-muted);">${iconHtml('briefcase', 24)}</div>`}
              </div>
              <div>
                <span class="badge-arcane badge-violet font-num">${job.code} &bull; ขั้นที่ ${tier}</span>
                <h4 style="font-size:1.08rem; color:#fff; margin:6px 0 2px;">${job.name}</h4>
                <div class="font-num" style="font-size:0.85rem; color:var(--spore-cyan);">
                  รายได้: <b>${Number(job.salary).toLocaleString()} MTB</b> / สัปดาห์
                  ${!isNew ? ` &bull; โอกาสสำเร็จ: <b style="color:var(--arcane-gold-light);">${fmtPct(chance)}%</b>` : ''}
                </div>
                <div style="margin-top:5px;">${formatCareerBonusBadge(job.bonus_type)}</div>
              </div>
            </div>
            <span class="badge-arcane badge-gold font-num">${iconHtml('zap', 13)} ใช้ ${eCost} พลังงาน</span>
          </div>

          <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; margin:12px 0; font-size:0.78rem;" class="font-num">
            <div class="req-pill ${okK ? 'ok' : 'fail'}">ความรู้ ${job.req_knowledge}</div>
            <div class="req-pill ${okC ? 'ok' : 'fail'}">เครดิต ${job.req_credit}</div>
            <div class="req-pill ${okM ? 'ok' : 'fail'}">เงิน ${Number(job.req_money).toLocaleString()} MTB</div>
          </div>

          <button class="${canDo ? 'btn-arcane' : 'btn-ghost'}" style="width:100%;" ${!canDo ? 'disabled' : ''}
            data-career-act="${isNew ? 'new' : 'upgrade'}" data-code="${job.code}" data-name="${job.name}"
            data-salary="${job.salary}" data-money="${job.req_money}" data-chance="${chance}"
            data-basechance="${job.upgrade_chance}" data-luckbonus="${luckBonus}" data-luck="${rpg.luck || 0}"
            data-pic="${jobImg}" data-curname="${rpg.career_name || ''}" data-cursalary="${rpg.salary || 0}"
            data-ecost="${eCost}" data-bonus="${job.bonus_type || ''}">
            ${isNew ? 'สมัครรับตำแหน่งนี้' : 'ยื่นเรื่องเลื่อนขั้น (หมุนวงล้อ)'}
          </button>
        </div>
      `;
    };

    containerEl.innerHTML = `
      <div class="fade-in">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; flex-wrap:wrap; gap:10px;">
          <h3 style="font-size:1.05rem; color:var(--spore-cyan); display:flex; align-items:center; gap:8px;">
            ${iconHtml('briefcase', 18)} ศูนย์สายอาชีพนักผจญภัย
          </h3>
          <button class="btn-ghost" id="btn-career-flowchart">${iconHtml('git-branch', 15)} ดูผังสายอาชีพ (Flowchart)</button>
        </div>

        ${hasJob ? (() => {
          const curJobImg = normalizeCareerPicUrl(careers.find((c) => c.code === curCode)?.pic_url);
          return `
            <div class="dungeon-panel dungeon-panel-gold" style="text-align:center; margin-bottom:18px;">
              ${curJobImg ? `
                <div style="width:94px; height:94px; margin:0 auto 10px; border-radius:18px; overflow:hidden; border:2px solid var(--arcane-gold); box-shadow:var(--glow-gold); background:#0f1623;">
                  <img src="${curJobImg}" alt="${rpg.career_name}" referrerpolicy="no-referrer" style="width:100%; height:100%; object-fit:cover; display:block;"
                       onerror="this.parentElement.style.display='none';" />
                </div>
              ` : ''}
              <div style="font-size:0.75rem; color:var(--text-secondary); letter-spacing:1.5px; text-transform:uppercase;">Current Position</div>
              <h2 style="font-size:1.5rem; color:#fff; margin:6px 0;">${rpg.career_name}</h2>
              <div class="badge-arcane badge-cyan font-num" style="font-size:0.95rem; padding:6px 16px;">
                รายได้: ${Number(rpg.salary || 0).toLocaleString()} MTB / สัปดาห์ &bull; รหัส ${curCode}
              </div>
            </div>
            <h4 style="color:var(--arcane-gold-light); margin-bottom:10px; font-size:0.95rem;">โอกาสเลื่อนขั้นถัดไป (ใช้พลังงานสูงขึ้นตามระดับขั้น)</h4>
            ${nextCareers.length > 0 ? nextCareers.map((j) => renderJobCard(j, false)).join('') : '<div class="dungeon-panel" style="text-align:center; color:var(--arcane-gold-light);">คุณไปถึงจุดสูงสุดของสายอาชีพนี้แล้ว!</div>'}
            <button class="btn-ghost" id="btn-switch-new-career" style="width:100%; margin-top:8px;">เริ่มต้นสายอาชีพอื่นใหม่ (ขั้นที่ 1)</button>
          `;
        })() : `
          <h4 style="color:var(--text-secondary); margin-bottom:10px; font-size:0.92rem;">เลือกสายอาชีพเริ่มต้น (ขั้นที่ 1)</h4>
          ${starterCareers.length > 0 ? starterCareers.map((j) => renderJobCard(j, true)).join('') : '<div class="dungeon-panel" style="text-align:center; color:var(--text-muted);">ยังไม่มีข้อมูลอาชีพในระบบ (ครูสามารถนำเข้าผ่าน CSV ได้)</div>'}
        `}
      </div>
    `;

    refreshIcons();

    document.getElementById('btn-career-flowchart').onclick = () => openCareerFlowchartModal(careers);

    const switchBtn = document.getElementById('btn-switch-new-career');
    if (switchBtn) {
      switchBtn.onclick = () => {
        Swal.fire({
          title: 'เลือกสายอาชีพใหม่ (ขั้นที่ 1)',
          html: `<div style="max-height:55vh; overflow-y:auto; text-align:left;">${starterCareers.map((j) => renderJobCard(j, true)).join('')}</div>`,
          showConfirmButton: false,
          showCloseButton: true,
          customClass: { popup: 'swal-wide' },
          didOpen: () => bindCareerButtons(Swal.getHtmlContainer(), onReload)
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

              statusEl.innerHTML = '<span style="color:#38bdf8;">ลุ้นระทึก! วงล้อกำลังชะลอความเร็ว...</span>';

              setTimeout(() => {
                needleEl.classList.remove('is-ticking');
                const won = Boolean(res.success);
                const jobInfo = res.job || {};

                statusEl.innerHTML = `
                  ผลการสุ่ม: <b style="color:${won ? '#10b981' : '#ef4444'}; font-size:0.98rem;">${fmtPct(serverRoll)}</b>
                  <span style="color:var(--text-muted);"> / เกณฑ์สำเร็จ ${fmtPct(serverChance)}%</span>
                `;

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
                        <div class="stat-tile" style="padding:7px;"><span>ภาษีสถานะ/สัปดาห์</span><b style="color:#cbd5e1; font-size:0.8rem; display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap; justify-content:center;"><span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#f59e0b;">${iconHtml('zap', 12)}</span>${jobInfo.tax_energy ?? 0}</span><span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#38bdf8;">${iconHtml('brain', 12)}</span>${jobInfo.tax_knowledge ?? 0}</span><span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#10b981;">${iconHtml('smile', 12)}</span>${jobInfo.tax_happiness ?? 0}</span><span style="display:inline-flex;align-items:center;gap:2px;"><span style="color:#a78bfa;">${iconHtml('briefcase', 12)}</span>${jobInfo.tax_credit ?? 0}</span></b></div>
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

function openCareerFlowchartModal(careers) {
  const map = {};
  careers.forEach((c) => { map[c.code] = c; });
  const roots = careers.filter((c) => c.code.endsWith('01')).map((c) => c.code);

  const buildNode = (code) => {
    const c = map[code];
    if (!c) return '';
    const imgSrc = normalizeCareerPicUrl(c.pic_url);
    const card = `
      <div style="width:225px; flex-shrink:0; background:rgba(7,10,16,0.88); border:1px solid var(--border-arcane); border-radius:14px; padding:12px; text-align:left;">
        <div style="width:100%; aspect-ratio:1/1; border-radius:10px; overflow:hidden; margin-bottom:8px; background:rgba(15,22,35,0.85); border:1px solid var(--border-subtle);">
          ${imgSrc
            ? `<img src="${imgSrc}" alt="${c.name}" referrerpolicy="no-referrer" loading="lazy"
                    style="width:100%; height:100%; object-fit:cover; display:block;"
                    onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
               <div style="display:none; width:100%; height:100%; align-items:center; justify-content:center; color:var(--text-muted);">${iconHtml('briefcase', 30)}</div>`
            : `<div style="display:flex; width:100%; height:100%; align-items:center; justify-content:center; color:var(--text-muted);">${iconHtml('briefcase', 30)}</div>`}
        </div>
        <span class="badge-arcane badge-violet font-num">${c.code}</span>
        <div style="font-weight:700; color:#fff; margin:6px 0 4px; font-size:0.92rem;">${c.name}</div>
        <div class="font-num" style="font-size:0.78rem; color:var(--spore-cyan);">รายได้: ${Number(c.salary).toLocaleString()} MTB</div>
        <div style="margin:5px 0;">${formatCareerBonusBadge(c.bonus_type)}</div>
        <div class="font-num" style="font-size:0.72rem; color:var(--text-secondary); margin-top:4px;">เงื่อนไข: ความรู้ ${c.req_knowledge} | เครดิต ${c.req_credit} | ${Number(c.req_money).toLocaleString()} MTB</div>
        <div class="font-num" style="font-size:0.72rem; color:#fca5a5; margin-top:4px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          <span>ภาษี/สัปดาห์:</span>
          <span style="display:inline-flex; align-items:center; gap:2px;"><span style="color:#f59e0b;">${iconHtml('zap', 12)}</span>${c.tax_energy}</span>
          <span style="display:inline-flex; align-items:center; gap:2px;"><span style="color:#38bdf8;">${iconHtml('brain', 12)}</span>${c.tax_knowledge}</span>
          <span style="display:inline-flex; align-items:center; gap:2px;"><span style="color:#10b981;">${iconHtml('smile', 12)}</span>${c.tax_happiness}</span>
          <span>${Number(c.tax_money).toLocaleString()} MTB</span>
        </div>
      </div>
    `;
    let nxt = [];
    if (code === 'TE03') {
      if (map['TE04']) nxt.push('TE04');
      if (map['AM04']) nxt.push('AM04');
    } else {
      const prefix = code.replace(/\d+$/, '');
      const num = parseInt(code.match(/\d+$/)[0], 10) + 1;
      const nCode = prefix + String(num).padStart(2, '0');
      if (map[nCode]) nxt.push(nCode);
    }

    if (nxt.length === 1) return card + `<div style="color:#f59e0b; padding:0 8px;">${iconHtml('arrow-right', 18)}</div>` + buildNode(nxt[0]);
    if (nxt.length > 1) return card + `<div style="color:#f59e0b; padding:0 8px;">${iconHtml('arrow-right', 18)}</div><div style="display:flex; flex-direction:column; gap:10px;">${nxt.map((n) => `<div style="display:flex; align-items:center;">${buildNode(n)}</div>`).join('')}</div>`;
    return card;
  };

  const html = `
    <div style="max-height:68vh; overflow-y:auto; text-align:left; padding-right:6px;">
      ${roots.map((r) => `
        <div style="margin-bottom:18px;">
          <div style="font-size:0.88rem; font-weight:700; color:var(--arcane-gold-light); margin-bottom:8px; border-bottom:1px solid var(--border-subtle); padding-bottom:4px;">สายงาน: ${map[r].category}</div>
          <div style="overflow-x:auto; padding-bottom:8px;"><div style="display:inline-flex; align-items:center;">${buildNode(r)}</div></div>
        </div>
      `).join('')}
    </div>
  `;

  Swal.fire({
    title: 'ผังเส้นทางสายอาชีพ (Career Flowchart)',
    html: html || 'ยังไม่มีข้อมูลสายอาชีพ',
    showConfirmButton: false,
    showCloseButton: true,
    customClass: { popup: 'swal-wide' },
    didOpen: () => refreshIcons()
  });
}