import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { normalizeDriveImageUrl, getDriveFallbackUrl } from '../../lib/driveUtils.js';
import { selectMathWorldClass } from '../../services/tcgService.js';

export function renderMathWorldClassPane(containerEl, { bundle, onReload }) {
  const { tcgProfile, classes = [], classMap = {} } = bundle;
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const curClass = classMap[tcgProfile.class_code] || classes[0] || null;
  const myLv = Number(tcgProfile.tcg_level || 1);
  const classProgress = tcgProfile.class_progress || {};
  const groups = ['SWORD', 'MAGE', 'MERCHANT', 'RANGER'];

  const getBranchLevel = (grp) => {
    if (tcgProfile.class_selected && curClass?.base_group === grp) return myLv;
    const saved = classProgress[grp];
    return saved && saved.level ? Number(saved.level) : 1;
  };

  const renderTierCard = (c, prereqClass = null) => {
    if (!c) return '';
    const tierNum = Number(c.tier || 1);
    const reqLv = Number(c.req_level || 1);
    const branchLv = getBranchLevel(c.base_group);
    const isCurrent = tcgProfile.class_selected && tcgProfile.class_code === c.code;
    const lvOk = branchLv >= reqLv;

    // Tier 2 เลื่อนขั้นได้เฉพาะสายเดียวกับ Tier 1 ที่ถืออยู่เท่านั้น
    const branchOk = tierNum === 1 || (tcgProfile.class_selected && curClass?.base_group === c.base_group);
    const isAlreadySurpassed = tcgProfile.class_selected && curClass?.base_group === c.base_group && Number(curClass?.tier || 1) > tierNum;

    const isFreeFirst = !tcgProfile.class_selected && tierNum === 1;
    const cost = isFreeFirst ? 0 : Number(c.upgrade_cost || 200);
    const enoughMtc = Number(tcgProfile.game_coins || 0) >= cost;

    // คลาสที่ยังอัปไม่ได้ (ติดเงื่อนไขสาย หรือ เลเวลไม่ถึง) -> แสดงเป็นเงา
    const isSilhouette = !isCurrent && !isAlreadySurpassed && (!branchOk || !lvOk);
    const canPick = !isCurrent && !isAlreadySurpassed && branchOk && lvOk && enoughMtc;
    const prereqName = prereqClass?.name || `คลาส Tier 1 สาย ${c.base_group}`;

    let btnLabel = '';
    let lockReason = '';
    if (isCurrent) {
      btnLabel = 'คลาสที่ใช้งานอยู่';
    } else if (isAlreadySurpassed) {
      btnLabel = 'ผ่านขั้นนี้แล้ว (อยู่ขั้นสูงกว่า)';
    } else if (!branchOk) {
      lockReason = `ต้องเป็นสาย "${prereqName}" ก่อน` + (!lvOk ? ` (และ Lv.${reqLv}+)` : '');
      btnLabel = `ต้องใช้สาย ${prereqName}`;
    } else if (!lvOk) {
      lockReason = `ต้องการ Lv.${reqLv}+ (ปัจจุบัน Lv.${myLv})`;
      btnLabel = `ปลดล็อกที่ Lv.${reqLv}`;
    } else if (isFreeFirst) {
      btnLabel = 'เลือกคลาสเริ่มต้น (ฟรี!)';
    } else if (!enoughMtc) {
      btnLabel = `MTC ไม่พอ (ใช้ ${fmt(cost)} MTC)`;
    } else if (tierNum >= 2) {
      btnLabel = `เลื่อนขั้นคลาส (${fmt(cost)} MTC)`;
    } else {
      btnLabel = `เปลี่ยนเป็นคลาสนี้ (${fmt(cost)} MTC)`;
    }

    const picUrl = normalizeDriveImageUrl(c.pic_url, 600);
    const picFb = getDriveFallbackUrl(c.pic_url, 600);
    const safeName = String(c.name || '').replace(/"/g, '&quot;');

    return `
      <div class="mw-class-card ${isCurrent ? 'is-active' : ''} ${isSilhouette ? 'is-locked-shadow' : ''}" style="border-color:${isCurrent ? c.accent_color : 'var(--border-subtle)'};">
        <div class="mw-class-portrait-box ${isSilhouette ? 'is-silhouette' : ''}" style="border-color:${isSilhouette ? 'rgba(148,163,184,0.28)' : `${c.accent_color}66`}; ${picUrl && !isSilhouette ? 'cursor:zoom-in;' : ''}"
             ${picUrl && !isSilhouette ? `data-zoom-class-img="${picUrl}" data-zoom-class-fb="${picFb}" data-zoom-class-name="${safeName}" title="คลิกเพื่อดูรูปคลาสขนาดใหญ่"` : ''}>
          ${picUrl
            ? `<img src="${picUrl}" data-fb="${picFb}" alt="${isSilhouette ? 'คลาสที่ยังไม่ปลดล็อก' : safeName}" referrerpolicy="no-referrer" loading="lazy"
                    onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
               <div class="mw-class-portrait-fallback" style="display:none; background:radial-gradient(circle, ${c.accent_color}33, rgba(7,10,16,0.95)); color:${c.accent_color};">${iconHtml(c.icon_name || 'swords', 46)}</div>`
            : `<div class="mw-class-portrait-fallback" style="background:radial-gradient(circle, ${c.accent_color}33, rgba(7,10,16,0.95)); color:${c.accent_color};">${iconHtml(c.icon_name || 'swords', 46)}</div>`}
          ${isSilhouette ? `
            <div class="mw-class-lock-overlay">
              <span style="color:#fcd34d;">${iconHtml('lock', 26)}</span>
              <span class="mw-class-lock-pill">${lockReason}</span>
            </div>
          ` : ''}
          <span class="badge-arcane ${tierNum >= 2 ? 'badge-gold' : 'badge-cyan'} font-num mw-class-tier-badge">Tier ${c.tier} &bull; Lv.${reqLv}+</span>
          ${isCurrent ? `<span class="badge-arcane badge-cyan mw-class-active-badge">${iconHtml('check', 12)} ใช้อยู่</span>` : ''}
        </div>

        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-top:10px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <div class="mw-class-icon" style="background:${c.accent_color}22; color:${c.accent_color}; border-color:${c.accent_color}66;">
              ${iconHtml(c.icon_name || 'swords', 22)}
            </div>
            <div>
              <b style="color:#fff; font-size:0.98rem;">${c.name}</b>
              <div class="font-num" style="font-size:0.72rem; color:${lvOk ? '#5eead4' : '#fca5a5'};">
                ${c.title_en} &bull; ต้องการ Lv.${reqLv}+
                ${tierNum === 1 ? ` &bull; <span style="color:#fde047;">สายนี้: Lv.${branchLv}</span>` : ''}
              </div>
              ${tierNum >= 2 ? `<div style="font-size:0.68rem; color:#fcd34d;">เลื่อนขั้นจาก: ${prereqName}</div>` : ''}
            </div>
          </div>
        </div>

        <p style="font-size:0.78rem; color:#cbd5e1; line-height:1.45; margin:8px 0;">${c.description}</p>

        <div style="display:grid; gap:5px; margin-bottom:10px; font-size:0.74rem;">
          <div style="background:rgba(45,212,191,0.08); border:1px solid rgba(45,212,191,0.25); padding:5px 9px; border-radius:8px; color:#5eead4;">
            <b>ผลในดันเจี้ยน PvE:</b> ${c.pve_summary}
          </div>
          <div style="background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.25); padding:5px 9px; border-radius:8px; color:#fde047;">
            <b>ผลเศรษฐกิจ / EXP:</b> ${c.econ_summary}
          </div>
        </div>

        <button type="button" class="${isCurrent ? 'btn-ghost' : (canPick ? (Number(c.tier) === 2 ? 'btn-gold' : 'btn-arcane') : 'btn-ghost')}"
                style="width:100%; padding:8px 12px; font-size:0.8rem;" ${!canPick ? 'disabled' : ''} data-pick-class="${c.code}" data-class-name="${c.name}" data-cost="${cost}" data-branch-lv="${branchLv}">
          ${btnLabel}
        </button>
      </div>
    `;
  };

  containerEl.innerHTML = `
    <div class="fade-in" style="display:grid; gap:14px;">
      <div class="dungeon-panel dungeon-panel-gold" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <h3 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:8px;">
            ${iconHtml('shield', 20)} คลาสตัวละคร Math World (Class & Status)
          </h3>
          <p style="font-size:0.8rem; color:var(--text-secondary); margin-top:3px;">
            เลเวลของคุณ: <b class="font-num" style="color:var(--arcane-gold-light);">Lv.${myLv}</b>
            &bull; คลาสปัจจุบัน: <b style="color:#fff;">${tcgProfile.class_selected && curClass ? curClass.name : 'ยังไม่ได้เลือก (เลือก Tier 1 ฟรีครั้งแรก!)'}</b>
            &bull; เงินในเกม: <b class="font-num" style="color:var(--spore-cyan);">${fmt(tcgProfile.game_coins)} MTC</b>
          </p>
        </div>
        <span class="badge-arcane badge-violet" style="font-size:0.74rem; padding:6px 12px;">
          ${iconHtml('info', 14)} ในโหมด PvP ใช้เด็คสู้กันตรงๆ (ไม่นำบัฟคลาสมาคิด)
        </span>
      </div>

      <div class="mw-class-groups-grid">
        ${groups.map((grp) => {
          const t1 = classes.find((x) => x.base_group === grp && Number(x.tier) === 1);
          const t2 = classes.find((x) => x.base_group === grp && Number(x.tier) === 2);
          const isBranchSelected = Boolean(tcgProfile.class_selected && curClass?.base_group === grp);
          return `
            <div class="dungeon-panel" style="padding:14px; display:grid; gap:10px; align-self:start;">
              ${renderTierCard(t1, null)}
              ${isBranchSelected && t2 ? `
                <div style="text-align:center; color:var(--arcane-gold-light); font-size:0.74rem; display:flex; align-items:center; justify-content:center; gap:6px;">
                  ${iconHtml('arrow-down', 14)} เลื่อนขั้นจาก ${t1?.name || 'Tier 1'} เมื่อถึง Lv.${t2?.req_level || 5}
                </div>
                ${renderTierCard(t2, t1)}
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
  refreshIcons();

  containerEl.querySelectorAll('[data-zoom-class-img]').forEach((el) => {
    el.onclick = () => {
      Swal.fire({
        title: el.dataset.zoomClassName,
        html: `<img src="${el.dataset.zoomClassImg}" data-fb="${el.dataset.zoomClassFb || ''}" referrerpolicy="no-referrer" style="width:100%; max-width:380px; aspect-ratio:1/1; object-fit:cover; border-radius:16px; border:2px solid var(--border-gold);" onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}" />`,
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
      const cost = Number(btn.dataset.cost || 0);
      const targetLv = Number(btn.dataset.branchLv || 1);
      const conf = await Swal.fire({
        title: `ยืนยันเลือกคลาส: ${name}?`,
        html: `${cost === 0 ? 'เลือกคลาสเริ่มต้นครั้งแรก ฟรี 0 MTC!' : `หักแมตคอยจำนวน <b>${fmt(cost)} MTC</b>`}<br><span style="font-size:0.82rem; color:#fcd34d;">เลเวลของสายนี้จะอยู่ที่ <b>Lv.${targetLv}</b> (เลเวลสายเดิมถูกบันทึกไว้ให้)</span>`,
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
}