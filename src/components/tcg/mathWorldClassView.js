import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { selectMathWorldClass } from '../../services/tcgService.js';

export function renderMathWorldClassPane(containerEl, { bundle, onReload }) {
  const { tcgProfile, classes = [], classMap = {} } = bundle;
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const curClass = classMap[tcgProfile.class_code] || classes[0] || null;
  const groups = ['SWORD', 'MAGE', 'MERCHANT', 'RANGER'];

  const renderTierCard = (c) => {
    if (!c) return '';
    const isCurrent = tcgProfile.class_selected && tcgProfile.class_code === c.code;
    const lvOk = Number(tcgProfile.tcg_level || 1) >= Number(c.req_level || 1);
    const isFreeFirst = !tcgProfile.class_selected && Number(c.tier) === 1;
    const cost = isFreeFirst ? 0 : Number(c.upgrade_cost || 200);
    const enoughMtc = Number(tcgProfile.game_coins || 0) >= cost;
    const canPick = !isCurrent && lvOk && enoughMtc;

    let btnLabel = '';
    if (isCurrent) btnLabel = 'คลาสที่ใช้งานอยู่';
    else if (!lvOk) btnLabel = `ปลดล็อกที่ Lv.${c.req_level}`;
    else if (isFreeFirst) btnLabel = 'เลือกคลาสเริ่มต้น (ฟรี!)';
    else if (Number(c.tier) === 2) btnLabel = `อัปขั้นคลาส (${fmt(cost)} MTC)`;
    else btnLabel = `เปลี่ยนเป็นคลาสนี้ (${fmt(cost)} MTC)`;

    return `
      <div class="mw-class-card ${isCurrent ? 'is-active' : ''}" style="border-color:${isCurrent ? c.accent_color : 'var(--border-subtle)'};">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <div class="mw-class-icon" style="background:${c.accent_color}22; color:${c.accent_color}; border-color:${c.accent_color}66;">
              ${iconHtml(c.icon_name || 'swords', 22)}
            </div>
            <div>
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <b style="color:#fff; font-size:0.98rem;">${c.name}</b>
                <span class="badge-arcane ${Number(c.tier) === 2 ? 'badge-gold' : 'badge-cyan'} font-num">Tier ${c.tier}</span>
              </div>
              <div class="font-num" style="font-size:0.72rem; color:var(--text-secondary);">${c.title_en} &bull; ต้องการ Lv.${c.req_level}+</div>
            </div>
          </div>
          ${isCurrent ? `<span class="badge-arcane badge-cyan">${iconHtml('check', 13)} ใช้อยู่</span>` : ''}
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
                style="width:100%; padding:8px 12px; font-size:0.8rem;" ${!canPick ? 'disabled' : ''} data-pick-class="${c.code}" data-class-name="${c.name}" data-cost="${cost}">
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
            คลาสปัจจุบัน: <b style="color:#fff;">${tcgProfile.class_selected && curClass ? curClass.name : 'ยังไม่ได้เลือก (เลือก Tier 1 ฟรีครั้งแรก!)'}</b>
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
          return `
            <div class="dungeon-panel" style="padding:14px; display:grid; gap:10px;">
              ${renderTierCard(t1)}
              <div style="text-align:center; color:var(--arcane-gold-light); font-size:0.74rem; display:flex; align-items:center; justify-content:center; gap:6px;">
                ${iconHtml('arrow-down', 14)} พัฒนาขั้นสูงเมื่อตัวละครถึง Lv.5
              </div>
              ${renderTierCard(t2)}
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
  refreshIcons();

  containerEl.querySelectorAll('[data-pick-class]').forEach((btn) => {
    btn.onclick = async () => {
      const code = btn.dataset.pickClass;
      const name = btn.dataset.className;
      const cost = Number(btn.dataset.cost || 0);
      const conf = await Swal.fire({
        title: `ยืนยันเลือกคลาส: ${name}?`,
        text: cost === 0 ? 'เลือกคลาสเริ่มต้นครั้งแรก ฟรี 0 MTC!' : `หักแมตคอยจำนวน ${fmt(cost)} MTC`,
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