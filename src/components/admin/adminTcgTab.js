import Swal from 'sweetalert2';
import { supabase } from '../../lib/supabaseClient.js';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { adminSaveTcgCard, adminGrantTcgReward } from '../../services/tcgService.js';
import { renderCardMiniHtml } from '../tcg/tcgDeckAndShop.js';

export async function renderAdminTcgTab(containerEl, bundle, reloadAdmin) {
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดข้อมูลระบบ Math TCG...</p></div>`;

  try {
    const [cardsRes, profsRes, dunRes] = await Promise.all([
      supabase.from('tcg_cards').select('*').order('color', { ascending: true }).order('mana_cost', { ascending: true }),
      supabase.from('tcg_player_profiles').select('*').order('tcg_level', { ascending: false }).order('wins', { ascending: false }),
      supabase.from('tcg_dungeons').select('*').order('floor', { ascending: true })
    ]);

    const cards = cardsRes.data || [];
    const tcgProfs = profsRes.data || [];
    const dungeons = dunRes.data || [];

    const stuMap = {};
    bundle.students.forEach((s) => { stuMap[s.id] = s; });

    containerEl.innerHTML = `
      <div class="fade-in" style="display:grid; gap:16px;">
        <!-- เครื่องมือแจกการ์ด / EXP ให้นักเรียน -->
        <div class="dungeon-panel dungeon-panel-gold" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:8px;">
              ${iconHtml('swords', 20)} ศูนย์ควบคุม Math TCG (Core Set 1.0)
            </h3>
            <p style="font-size:0.8rem; color:var(--text-secondary);">
              การ์ดในระบบ: <b>${cards.length}</b> ใบ &bull; ดันเจี้ยน: <b>${dungeons.length}</b> ชั้น
            </p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn-arcane" id="btn-adm-grant-tcg">${iconHtml('gift', 15)} แจกการ์ด / TCG EXP ให้นักเรียน</button>
            <button class="btn-gold" id="btn-adm-add-card">${iconHtml('plus-circle', 15)} เพิ่ม / แก้ไขการ์ด</button>
          </div>
        </div>

        <!-- อันดับผู้เล่น Math TCG -->
        <div class="dungeon-panel">
          <h4 style="color:var(--spore-cyan); margin-bottom:10px;">สถิติผู้เล่น Math TCG</h4>
          <div style="overflow-x:auto; max-height:280px;">
            <table class="dungeon-table">
              <thead><tr><th>นักเรียน</th><th>TCG Level</th><th>EXP</th><th>ชนะ / แพ้</th><th>ดันเจี้ยนสูงสุด</th><th>Starter</th></tr></thead>
              <tbody>
                ${tcgProfs.filter((tp) => stuMap[tp.user_id]).map((tp) => {
                  const st = stuMap[tp.user_id];
                  return `
                    <tr>
                      <td><b>${st.full_name}</b> <span class="font-num" style="font-size:0.74rem; color:var(--text-secondary);">(${st.class_name})</span></td>
                      <td class="font-num"><span class="badge-arcane badge-gold">LV.${tp.tcg_level}</span></td>
                      <td class="font-num">${tp.tcg_exp}</td>
                      <td class="font-num"><b style="color:#10b981;">${tp.wins}</b> / <b style="color:#ef4444;">${tp.losses}</b></td>
                      <td class="font-num">ชั้น ${tp.dungeon_floor}/10</td>
                      <td>${tp.starter_claimed ? '<span class="badge-arcane badge-cyan">รับแล้ว</span>' : '<span style="color:var(--text-muted);">ยังไม่รับ</span>'}</td>
                    </tr>
                  `;
                }).join('') || '<tr><td colspan="6" style="text-align:center; padding:16px; color:var(--text-muted);">ยังไม่มีข้อมูลผู้เล่น</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <!-- รายการการ์ดทั้งหมด -->
        <div class="dungeon-panel">
          <h4 style="color:#fff; margin-bottom:12px;">คลังการ์ดทั้งหมดในฐานข้อมูล (${cards.length} ใบ — คลิกปุ่มเพื่อใส่ลิงก์รูปการ์ด)</h4>
          <div class="tcg-cards-grid" style="max-height:480px; overflow-y:auto; padding:4px;">
            ${cards.map((c) => renderCardMiniHtml(c, `
              <div style="border-top:1px solid var(--border-subtle); padding-top:6px; display:flex; justify-content:space-between; align-items:center; gap:4px; margin-top:auto;">
                <span class="font-num" style="font-size:0.7rem; color:var(--text-muted);">${c.card_code}</span>
                <button class="btn-ghost" style="padding:3px 8px; font-size:0.72rem;" data-adm-edit-card="${c.id}">ใส่รูป / แก้ไข</button>
              </div>
            `)).join('')}
          </div>
        </div>
      </div>
    `;
    refreshIcons();

    // ปุ่มแจกการ์ด / EXP
    document.getElementById('btn-adm-grant-tcg').onclick = async () => {
      const stuOpts = `<option value="__ALL__">แจกนักเรียนทุกคน (${bundle.students.length} คน)</option>` +
        bundle.students.map((s) => `<option value="${s.id}">${s.member_id} - ${s.full_name}</option>`).join('');
      const cardOpts = `<option value="">-- ไม่แจกการ์ด (ให้เฉพาะ EXP) --</option>` +
        cards.map((c) => `<option value="${c.id}">[${c.card_code}] ${c.name} (${c.rarity})</option>`).join('');

      const r = await Swal.fire({
        title: 'มอบการ์ด / TCG EXP ให้นักเรียน',
        html: `
          <div style="text-align:left; font-size:0.82rem; display:grid; gap:10px;">
            <div><label>ผู้รับรางวัล:</label><select id="gt-stu" class="dungeon-input">${stuOpts}</select></div>
            <div><label>เลือกการ์ดที่ต้องการมอบ:</label><select id="gt-card" class="dungeon-input">${cardOpts}</select></div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
              <div><label>จำนวนการ์ด (ใบ):</label><input type="number" id="gt-qty" class="dungeon-input font-num" value="1" min="0" /></div>
              <div><label>TCG EXP ที่เพิ่ม:</label><input type="number" id="gt-exp" class="dungeon-input font-num" value="0" min="0" /></div>
            </div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'มอบรางวัลเลย',
        confirmButtonColor: '#2dd4bf',
        preConfirm: () => {
          const target = document.getElementById('gt-stu').value;
          const userIds = target === '__ALL__' ? bundle.students.map((s) => s.id) : [target];
          return {
            userIds,
            cardId: document.getElementById('gt-card').value || null,
            qty: Number(document.getElementById('gt-qty').value) || 0,
            exp: Number(document.getElementById('gt-exp').value) || 0
          };
        }
      });
      if (!r.isConfirmed) return;
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const res = await adminGrantTcgReward(r.value);
        document.getElementById('global-loader').style.display = 'none';
        await Swal.fire('สำเร็จ', res.message, 'success');
        reloadAdmin();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('ผิดพลาด', err.message, 'error');
      }
    };

    const openCardEditorModal = async (prefill = null) => {
      const r = await Swal.fire({
        title: prefill ? `แก้ไขการ์ด: ${prefill.card_code}` : 'เพิ่มการ์ดใหม่',
        html: `
          <div style="text-align:left; font-size:0.78rem; display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <div><label>รหัสการ์ด (เช่น UN-Y10)</label><input type="text" id="ac-code" class="dungeon-input font-num" value="${prefill?.card_code || ''}" ${prefill ? 'readonly' : ''} /></div>
            <div><label>ชื่อการ์ด</label><input type="text" id="ac-name" class="dungeon-input" value="${prefill?.name || ''}" /></div>
            <div><label>ประเภท</label><select id="ac-type" class="dungeon-input">${['Unit', 'Spell', 'Field', 'Domain Character'].map((t) => `<option ${prefill?.card_type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
            <div><label>สี</label><select id="ac-color" class="dungeon-input">${['Yellow', 'Red', 'Blue', 'White'].map((cl) => `<option ${prefill?.color === cl ? 'selected' : ''}>${cl}</option>`).join('')}</select></div>
            <div><label>ความแรร์</label><select id="ac-rar" class="dungeon-input">${['C', 'UC', 'R', 'SR', 'UR'].map((rr) => `<option ${(!prefill && rr === 'C') || prefill?.rarity === rr ? 'selected' : ''}>${rr}</option>`).join('')}</select></div>
            <div><label>Mana Cost</label><input type="number" id="ac-mana" class="dungeon-input font-num" value="${prefill?.mana_cost ?? 2}" /></div>
            <div><label>ATK</label><input type="number" id="ac-atk" class="dungeon-input font-num" value="${prefill?.atk ?? 3}" /></div>
            <div><label>HP</label><input type="number" id="ac-hp" class="dungeon-input font-num" value="${prefill?.hp ?? 3}" /></div>
            <div style="grid-column:1/-1;"><label style="color:#10b981;">ราคาขายคืนส่วนกลาง (฿)</label><input type="number" id="ac-sell" class="dungeon-input font-num" min="0" value="${prefill?.sell_price ?? 100}" /></div>
            <div style="grid-column:1/-1;"><label style="color:#fcd34d;">ลิงก์รูปภาพการ์ด (URL หรือ ลิงก์ Google Drive ทั้ง 2 แบบ)</label><input type="text" id="ac-art" class="dungeon-input font-num" value="${prefill?.art_url || ''}" placeholder="https://..." /></div>
            <div style="grid-column:1/-1;"><label>คำอธิบายการ์ด</label><input type="text" id="ac-desc" class="dungeon-input" value="${prefill?.description || ''}" /></div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'บันทึกการ์ด',
        preConfirm: () => {
          const code = document.getElementById('ac-code').value.trim();
          const name = document.getElementById('ac-name').value.trim();
          if (!code || !name) { Swal.showValidationMessage('กรอกรหัสและชื่อการ์ด'); return false; }
          const color = document.getElementById('ac-color').value;
          const domainMap = { Yellow: 'Number & Algebra', Red: 'Geometry', Blue: 'Statistics & Probability', White: 'Calculus' };
          return {
            card_code: code,
            name,
            card_type: document.getElementById('ac-type').value,
            color,
            math_domain: domainMap[color] || 'General',
            rarity: document.getElementById('ac-rar').value,
            mana_cost: Number(document.getElementById('ac-mana').value) || 0,
            atk: Number(document.getElementById('ac-atk').value) || 0,
            hp: Number(document.getElementById('ac-hp').value) || 0,
            art_url: document.getElementById('ac-art').value.trim(),
            description: document.getElementById('ac-desc').value.trim() || '-',
            spell_timing: prefill?.spell_timing || '',
            effect_type: prefill?.effect_type || 'none',
            effect_data: prefill?.effect_data || {},
            domain_victory_text: prefill?.domain_victory_text || '',
            sell_price: Number(document.getElementById('ac-sell').value) || 0
          };
        }
      });
      if (!r.isConfirmed) return;
      document.getElementById('global-loader').style.display = 'flex';
      try {
        await adminSaveTcgCard(r.value);
        document.getElementById('global-loader').style.display = 'none';
        await Swal.fire('สำเร็จ', 'บันทึกการ์ดเข้าฐานข้อมูลแล้ว', 'success');
        reloadAdmin();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('ผิดพลาด', err.message, 'error');
      }
    };

    document.getElementById('btn-adm-add-card').onclick = () => openCardEditorModal(null);
    containerEl.querySelectorAll('[data-adm-edit-card]').forEach((b) => {
      b.onclick = () => openCardEditorModal(cards.find((x) => x.id === b.dataset.admEditCard));
    });
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}