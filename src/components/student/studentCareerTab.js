import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getAllCareers, executeCareerAction } from '../../services/rpgService.js';

function normalizeCareerPicUrl(url) {
  if (!url) return '';
  const clean = String(url).trim();
  const match = clean.match(/\/d\/([a-zA-Z0-9_-]+)/) || clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if ((clean.includes('drive.google.com') || clean.includes('lh3.google.com')) && match && match[1]) {
    return `https://lh3.googleusercontent.com/d/${match[1]}`;
  }
  return clean;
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
      const chance = isNew ? 100 : Math.min(100, Number(job.upgrade_chance) + Number(rpg.luck || 0) / 2);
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
                  รายได้: <b>฿${Number(job.salary).toLocaleString()}</b> / สัปดาห์
                  ${!isNew ? ` &bull; โอกาสสำเร็จ: <b style="color:var(--arcane-gold-light);">${chance.toFixed(1)}%</b>` : ''}
                </div>
              </div>
            </div>
            <span class="badge-arcane badge-gold font-num">${iconHtml('zap', 13)} ใช้ ${eCost} พลังงาน</span>
          </div>

          <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; margin:12px 0; font-size:0.78rem;" class="font-num">
            <div class="req-pill ${okK ? 'ok' : 'fail'}">ความรู้ ${job.req_knowledge}</div>
            <div class="req-pill ${okC ? 'ok' : 'fail'}">เครดิต ${job.req_credit}</div>
            <div class="req-pill ${okM ? 'ok' : 'fail'}">เงิน ฿${Number(job.req_money).toLocaleString()}</div>
          </div>

          <button class="${canDo ? 'btn-arcane' : 'btn-ghost'}" style="width:100%;" ${!canDo ? 'disabled' : ''}
            data-career-act="${isNew ? 'new' : 'upgrade'}" data-code="${job.code}" data-name="${job.name}"
            data-salary="${job.salary}" data-money="${job.req_money}" data-chance="${chance}"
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
                รายได้: ฿${Number(rpg.salary || 0).toLocaleString()} / สัปดาห์ &bull; รหัส ${curCode}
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

function bindCareerButtons(scopeEl, onReload) {
  scopeEl.querySelectorAll('[data-career-act]').forEach((btn) => {
    btn.onclick = () => {
      const d = btn.dataset;
      const hasPension = d.bonus.includes('บำนาญ') || d.bonus.includes('กองทุน');
      const pensionSelect = hasPension ? `
        <div style="margin-top:12px; text-align:left; background:rgba(7,10,16,0.6); padding:10px; border-radius:10px;">
          <label style="font-size:0.82rem; color:#fcd34d;">เลือกสัดส่วนหักสะสมบำนาญรายสัปดาห์ (%):</label>
          <select id="career-pension-pct" class="dungeon-input font-num" style="margin-top:6px;">
            ${Array.from({ length: 28 }, (_, i) => `<option value="${i + 3}">${i + 3}% (หัก ฿${Math.round((Number(d.salary) * (i + 3)) / 100).toLocaleString()}/สัปดาห์)</option>`).join('')}
          </select>
        </div>` : '';

      if (d.careerAct === 'new') {
        Swal.fire({
          title: `สมัครอาชีพ: ${d.name}`,
          html: `ค่าดำเนินการ: <b>฿${Number(d.money).toLocaleString()}</b> &bull; ใช้พลังงาน: <b style="color:#f59e0b;">${d.ecost}</b>${pensionSelect}`,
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
      } else {
        const deg = (Number(d.chance) / 100) * 360;
        Swal.fire({
          title: `เสี่ยงดวงเลื่อนขั้น: ${d.name}`,
          html: `
            <div style="font-size:0.85rem; margin-bottom:10px;">โอกาสสำเร็จ <b style="color:#10b981;">${Number(d.chance).toFixed(1)}%</b> &bull; ใช้พลังงาน <b style="color:#f59e0b;">${d.ecost}</b></div>
            <div class="wheel-wrap">
              <div class="wheel-needle"></div>
              <div id="career-wheel-disc" class="wheel-disc" style="background:conic-gradient(#10b981 0deg ${deg}deg, #ef4444 ${deg}deg 360deg);"></div>
            </div>
            ${pensionSelect}
          `,
          showCancelButton: true,
          confirmButtonText: 'หมุนวงล้อเลย!',
          confirmButtonColor: '#f59e0b',
          preConfirm: () => (hasPension ? Number(document.getElementById('career-pension-pct').value) : 0)
        }).then(async (r) => {
          if (!r.isConfirmed) return;
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const res = await executeCareerAction('upgrade', d.code, r.value);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire(res.success ? 'เลื่อนขั้นสำเร็จ!' : 'เลื่อนขั้นล้มเหลว', res.message, res.success ? 'success' : 'error');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ผิดพลาด', err.message, 'error');
          }
        });
      }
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
        <div class="font-num" style="font-size:0.78rem; color:var(--spore-cyan);">รายได้: ฿${Number(c.salary).toLocaleString()}</div>
        <div class="font-num" style="font-size:0.72rem; color:var(--text-secondary); margin-top:4px;">เงื่อนไข: ความรู้ ${c.req_knowledge} | เครดิต ${c.req_credit} | ฿${Number(c.req_money).toLocaleString()}</div>
        <div class="font-num" style="font-size:0.7rem; color:#fca5a5; margin-top:3px;">ภาษี/สัปดาห์: ⚡${c.tax_energy} 🧠${c.tax_knowledge} 😊${c.tax_happiness} ฿${Number(c.tax_money).toLocaleString()}</div>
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