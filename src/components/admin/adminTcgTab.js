import Swal from 'sweetalert2';
import { supabase } from '../../lib/supabaseClient.js';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { adminSaveTcgCard, adminSaveTcgDungeon, adminSaveMathWorldClass, adminGrantTcgReward } from '../../services/tcgService.js';
import { adminListActivePvpRooms, adminForceClosePvpRoom, adminDeleteTcgCard, adminDeleteTcgDungeon } from '../../services/adminService.js';
import { renderCardMiniHtml } from '../tcg/tcgDeckAndShop.js';
import { normalizeCardArtUrl, getCardArtFallbackUrl } from '../tcg/tcgPackOpener.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';

export async function renderAdminTcgTab(containerEl, bundle, reloadAdmin) {
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังโหลดข้อมูลระบบ Math TCG...</p></div>`;

  try {
    const [cardsRes, profsRes, dunRes, clsRes, activePvpRooms] = await Promise.all([
      supabase.from('tcg_cards').select('*').order('color', { ascending: true }).order('mana_cost', { ascending: true }),
      supabase.from('tcg_player_profiles').select('*').order('tcg_level', { ascending: false }).order('wins', { ascending: false }),
      supabase.from('tcg_dungeons').select('*').order('floor', { ascending: true }),
      supabase.from('math_world_classes').select('*').order('base_group', { ascending: true }).order('tier', { ascending: true }),
      adminListActivePvpRooms().catch(() => [])
    ]);

    const cards = cardsRes.data || [];
    const tcgProfs = profsRes.data || [];
    const dungeons = dunRes.data || [];
    const mwClasses = clsRes.data || [];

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
            <button class="btn-violet" id="btn-adm-sandbox-tcg">${iconHtml('flame', 15)} โหมดทดลอง: Stamina & 10 ด่าน</button>
            <button class="btn-arcane" id="btn-adm-grant-tcg">${iconHtml('gift', 15)} แจกการ์ด / TCG EXP ให้นักเรียน</button>
            <button class="btn-gold" id="btn-adm-add-card">${iconHtml('plus-circle', 15)} เพิ่ม / แก้ไขการ์ด</button>
          </div>
        </div>

        <!-- จัดการห้อง PvP ที่กำลังเปิด/ค้างอยู่ -->
        <div class="dungeon-panel" style="border-color:rgba(239,68,68,0.35);">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <h4 style="color:#fca5a5; display:flex; align-items:center; gap:8px;">
              ${iconHtml('radio', 18)} ห้อง PvP ที่กำลังเปิด / ค้างอยู่ (${activePvpRooms.length})
            </h4>
            <span style="font-size:0.74rem; color:var(--text-secondary);">กดปิดห้องเพื่อปลดล็อกนักเรียนที่ค้าง และคืนค่าเข้า 1,000 MTC + 2 พลังงาน</span>
          </div>
          <div style="display:grid; gap:8px;">
            ${activePvpRooms.length === 0 ? '<p style="color:var(--text-muted); font-size:0.82rem;">ไม่มีห้อง PvP ที่ค้างอยู่ขณะนี้</p>' :
              activePvpRooms.map((rm) => `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:rgba(7,10,16,0.7); border:1px solid var(--border-subtle); border-radius:10px; padding:10px 12px;">
                  <div>
                    <b class="font-num" style="color:var(--arcane-gold-light);">${escapeHtml(rm.room_code)}</b>
                    <span class="badge-arcane ${rm.status === 'playing' ? 'badge-danger' : 'badge-cyan'}" style="margin-left:6px;">${escapeHtml(rm.status)}</span>
                    <div style="font-size:0.78rem; color:#cbd5e1; margin-top:2px;">
                      ${escapeHtml(rm.host_name)} ${rm.guest_id ? `VS ${escapeHtml(rm.guest_name)} (รอบ ${Number(rm.turn)} · ${escapeHtml(rm.phase)})` : '(กำลังรอคู่ต่อสู้)'}
                    </div>
                  </div>
                  <button type="button" class="btn-danger-outline" data-force-close-pvp="${escapeAttr(rm.id)}" data-code="${escapeAttr(rm.room_code)}">
                    ${iconHtml('x-circle', 14)} บังคับปิดห้อง & คืนเงิน
                  </button>
                </div>
              `).join('')}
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
                      <td><b>${escapeHtml(st.full_name)}</b> <span class="font-num" style="font-size:0.74rem; color:var(--text-secondary);">(${escapeHtml(st.class_name)})</span></td>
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

        <!-- คลังคลาสตัวละคร Math World (8 คลาส — คลิกเพื่อใส่รูป) -->
        <div class="dungeon-panel">
          <h4 style="color:var(--spore-cyan); margin-bottom:12px; display:flex; align-items:center; gap:8px;">
            ${iconHtml('shield', 18)} คลังคลาสตัวละคร Math World (${mwClasses.length} คลาส — คลิกเพื่อใส่รูปคลาส)
          </h4>
          <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(195px, 1fr)); gap:10px; max-height:360px; overflow-y:auto; padding:2px;">
            ${mwClasses.map((cl) => {
              const cUrl = normalizeCardArtUrl(cl.pic_url);
              const cFb = getCardArtFallbackUrl(cl.pic_url);
              return `
                <div class="tcg-card-frame" style="padding:10px; gap:6px; border-color:${cl.accent_color || 'var(--border-subtle)'};">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span class="badge-arcane ${Number(cl.tier) === 2 ? 'badge-gold' : 'badge-cyan'} font-num">Tier ${cl.tier}</span>
                    <span class="font-num" style="font-size:0.68rem; color:var(--text-muted);">${cl.code}</span>
                  </div>
                  <div class="tcg-art-box" style="aspect-ratio:1/1;">
                    ${cUrl
                      ? `<img src="${cUrl}" data-fb="${cFb}" referrerpolicy="no-referrer" alt="${cl.name}"
                              onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                         <div class="tcg-art-empty" style="display:none;">${iconHtml(cl.icon_name || 'shield', 26)}<span>ไม่มีรูป</span></div>`
                      : `<div class="tcg-art-empty">${iconHtml(cl.icon_name || 'shield', 26)}<span>ยังไม่มีรูปคลาส</span></div>`}
                  </div>
                  <b style="color:#fff; font-size:0.84rem;">${cl.name}</b>
                  <button class="btn-ghost" style="padding:4px 8px; font-size:0.72rem; width:100%;" data-adm-edit-cls="${cl.code}">ใส่รูป / แก้ไขคลาส</button>
                </div>
              `;
            }).join('') || '<p style="color:var(--text-muted);">ยังไม่มีข้อมูลคลาส</p>'}
          </div>
        </div>

        <!-- คลังบอสดันเจี้ยน 10 ชั้น -->
        <div class="dungeon-panel">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
            <h4 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:8px;">
              ${iconHtml('skull', 18)} คลังบอสดันเจี้ยน (${dungeons.length} ชั้น — คลิกเพื่อใส่รูปบอส)
            </h4>
            <button class="btn-arcane" style="padding:6px 12px; font-size:0.78rem;" id="btn-adm-add-dungeon">${iconHtml('plus', 14)} เพิ่ม / แก้ไขชั้นดันเจี้ยน</button>
          </div>
          <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(215px, 1fr)); gap:10px; max-height:360px; overflow-y:auto; padding:2px;">
            ${dungeons.map((d) => {
              const bUrl = normalizeCardArtUrl(d.boss_art_url);
              const bFb = getCardArtFallbackUrl(d.boss_art_url);
              return `
                <div class="tcg-card-frame tcg-color-${d.boss_color}" style="padding:10px; gap:6px;">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span class="badge-arcane badge-gold font-num">FLOOR ${d.floor}</span>
                    <span class="badge-arcane badge-violet" style="font-size:0.66rem;">${d.difficulty}</span>
                  </div>
                  <div class="tcg-art-box" style="aspect-ratio:1/1;">
                    ${bUrl
                      ? `<img src="${bUrl}" data-fb="${bFb}" referrerpolicy="no-referrer" alt="${d.boss_name}"
                              onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                         <div class="tcg-art-empty" style="display:none;">${iconHtml('skull', 26)}<span>ไม่มีรูป</span></div>`
                      : `<div class="tcg-art-empty">${iconHtml('skull', 26)}<span>ยังไม่มีรูปบอส</span></div>`}
                  </div>
                  <div>
                    <b style="color:#fff; font-size:0.86rem;">${d.boss_name}</b>
                    <div style="font-size:0.7rem; color:var(--text-secondary);">${d.name}</div>
                  </div>
                  <div class="font-num" style="display:flex; justify-content:space-between; font-size:0.74rem;">
                    <span style="color:#f59e0b;">ATK ${d.boss_atk}</span>
                    <span style="color:#10b981;">HP ${d.boss_hp}</span>
                  </div>
                  <button class="btn-ghost" style="padding:4px 8px; font-size:0.72rem; width:100%;" data-adm-edit-dun="${d.floor}">ใส่รูป / แก้ไขบอส</button>
                </div>
              `;
            }).join('') || '<p style="color:var(--text-muted);">ยังไม่มีชั้นดันเจี้ยน</p>'}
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
    document.getElementById('btn-adm-sandbox-tcg').onclick = async () => {
      const stuOpts = `<option value="__ALL__">ทุกคน (${bundle.students.length} คน)</option>` +
        bundle.students.map((s) => `<option value="${s.id}">${s.member_id} - ${s.full_name}</option>`).join('');

      const r = await Swal.fire({
        title: 'โหมดทดลอง Math TCG (Stamina & ด่าน)',
        width: 'min(94vw, 520px)',
        html: `
          <div class="tcg-modal-form-single">
            <div><label>บัญชีเป้าหมาย:</label><select id="sb-stu" class="dungeon-input">${stuOpts}</select></div>
            <div class="tcg-modal-form-2col">
              <div><label>ตั้งค่า Stamina:</label><input type="number" id="sb-stam" class="dungeon-input font-num" value="999" min="0" /></div>
              <div><label>ปลดล็อกถึงชั้น (1-10):</label><input type="number" id="sb-floor" class="dungeon-input font-num" value="10" min="1" max="10" /></div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn-ghost" id="btn-sb-preset-test" style="padding:5px 10px; font-size:0.74rem;">ค่าทดลอง (999 Stamina / 10 ด่าน)</button>
              <button type="button" class="btn-danger-outline" id="btn-sb-preset-real" style="padding:5px 10px; font-size:0.74rem;">รีเซ็ตใช้งานจริง (20 Stamina / ด่าน 1)</button>
            </div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'อัปเดตทันที',
        confirmButtonColor: '#8b5cf6',
        didOpen: () => {
          document.getElementById('btn-sb-preset-test').onclick = () => {
            document.getElementById('sb-stam').value = '999';
            document.getElementById('sb-floor').value = '10';
          };
          document.getElementById('btn-sb-preset-real').onclick = () => {
            document.getElementById('sb-stam').value = '20';
            document.getElementById('sb-floor').value = '1';
          };
        },
        preConfirm: () => {
          const target = document.getElementById('sb-stu').value;
          const userIds = target === '__ALL__' ? bundle.students.map((s) => s.id) : [target];
          return {
            userIds,
            stamina: Number(document.getElementById('sb-stam').value) || 20,
            floor: Number(document.getElementById('sb-floor').value) || 1
          };
        }
      });
      if (!r.isConfirmed) return;
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const { data, error } = await supabase.rpc('rpc_admin_tcg_sandbox_boost', {
          p_user_ids: r.value.userIds,
          p_stamina: r.value.stamina,
          p_floor: r.value.floor
        });
        document.getElementById('global-loader').style.display = 'none';
        if (error) throw new Error(error.message);
        if (data?.status !== 'success') throw new Error(data?.message || 'อัปเดตไม่สำเร็จ');
        await Swal.fire('สำเร็จ', data.message, 'success');
        reloadAdmin();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('ผิดพลาด', err.message, 'error');
      }
    };

    document.getElementById('btn-adm-grant-tcg').onclick = async () => {
      const stuOpts = `<option value="__ALL__">แจกนักเรียนทุกคน (${bundle.students.length} คน)</option>` +
        bundle.students.map((s) => `<option value="${s.id}">${s.member_id} - ${s.full_name}</option>`).join('');
      const cardOpts = `<option value="">-- ไม่แจกการ์ด (ให้เฉพาะ EXP) --</option>` +
        cards.map((c) => `<option value="${c.id}">[${c.card_code}] ${c.name} (${c.rarity})</option>`).join('');

      const r = await Swal.fire({
        title: 'มอบการ์ด / TCG EXP ให้นักเรียน',
        width: 'min(94vw, 560px)',
        html: `
          <div class="tcg-modal-form-single">
            <div><label>ผู้รับรางวัล:</label><select id="gt-stu" class="dungeon-input">${stuOpts}</select></div>
            <div><label>เลือกการ์ดที่ต้องการมอบ:</label><select id="gt-card" class="dungeon-input">${cardOpts}</select></div>
            <div class="tcg-modal-form-2col">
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
        width: 'min(94vw, 580px)',
        html: `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div><label>รหัสการ์ด (เช่น UN-Y10)</label><input type="text" id="ac-code" class="dungeon-input font-num" value="${prefill?.card_code || ''}" ${prefill ? 'readonly' : ''} /></div>
            <div><label>ชื่อการ์ด</label><input type="text" id="ac-name" class="dungeon-input" value="${prefill?.name || ''}" /></div>
            <div><label>ประเภท</label><select id="ac-type" class="dungeon-input">${['Unit', 'Spell', 'Field', 'Domain Character'].map((t) => `<option ${prefill?.card_type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
            <div><label>สี</label><select id="ac-color" class="dungeon-input">${['Yellow', 'Red', 'Blue', 'White', 'Multicolor'].map((cl) => `<option ${prefill?.color === cl ? 'selected' : ''}>${cl}</option>`).join('')}</select></div>
            <div><label>ความแรร์</label><select id="ac-rar" class="dungeon-input">${['C', 'UC', 'R', 'SR', 'UR'].map((rr) => `<option ${(!prefill && rr === 'C') || prefill?.rarity === rr ? 'selected' : ''}>${rr}</option>`).join('')}</select></div>
            <div><label>Mana Cost</label><input type="number" id="ac-mana" class="dungeon-input font-num" value="${prefill?.mana_cost ?? 2}" /></div>
            <div><label>ATK</label><input type="number" id="ac-atk" class="dungeon-input font-num" value="${prefill?.atk ?? 3}" /></div>
            <div><label>HP</label><input type="number" id="ac-hp" class="dungeon-input font-num" value="${prefill?.hp ?? 3}" /></div>
            <div style="grid-column:1/-1;"><label style="color:#10b981;">ราคาขายคืนส่วนกลาง (MTC)</label><input type="number" id="ac-sell" class="dungeon-input font-num" min="0" value="${prefill?.sell_price ?? 100}" /></div>
            <div style="grid-column:1/-1;"><label style="color:#fcd34d;">ลิงก์รูปภาพการ์ด (URL หรือ ลิงก์ Google Drive ทั้ง 2 แบบ)</label><input type="text" id="ac-art" class="dungeon-input font-num" value="${prefill?.art_url || ''}" placeholder="https://..." /></div>
            <div style="grid-column:1/-1;"><label>คำอธิบายการ์ด</label><input type="text" id="ac-desc" class="dungeon-input" value="${prefill?.description || ''}" /></div>
          </div>
        `,
        showCancelButton: true,
        showDenyButton: Boolean(prefill),
        denyButtonText: 'ลบการ์ดนี้',
        denyButtonColor: '#ef4444',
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
      if (r.isDenied && prefill) {
        const conf = await Swal.fire({
          icon: 'warning',
          title: `ยืนยันลบการ์ด ${prefill.card_code}?`,
          text: `ต้องการลบ "${prefill.name}" ออกจากฐานข้อมูลอย่างถาวรหรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'ยืนยันลบการ์ด'
        });
        if (!conf.isConfirmed) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await adminDeleteTcgCard(prefill.id);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('ลบแล้ว', res.message, 'success');
          return reloadAdmin();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          return Swal.fire('ลบไม่สำเร็จ', err.message, 'error');
        }
      }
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

    const openDungeonEditorModal = async (prefill = null) => {
      const skillOpts = [
        { c: 'none', n: 'ไม่มีสกิลพิเศษ' },
        { c: 'skill_fraction_split', n: 'แบ่งครึ่งเศษส่วน (1/2)' },
        { c: 'skill_balance_x', n: 'ย้ายข้างสมการ' },
        { c: 'skill_pythagoras_wall', n: 'เกราะด้านตรงข้ามมุมฉาก' },
        { c: 'skill_mirror_reflect', n: 'สะท้อนแกนสมมาตร' },
        { c: 'skill_dice_oracle', n: 'ทอยเต๋าพยากรณ์ (1-6)' },
        { c: 'skill_bell_curve', n: 'คลื่นการแจกแจงปกติ' },
        { c: 'skill_factorial_fury', n: 'คำรามแฟกทอเรียล n!' },
        { c: 'skill_tesseract_armor', n: 'กำแพงไฮเปอร์คิวบ์ 4 มิติ' },
        { c: 'skill_bayes_curse', n: 'ปรับความน่าจะเป็นตามเงื่อนไข' },
        { c: 'skill_omega_overlord', n: 'กฎแห่งโอเมก้า (รวมสามศาสตร์)' }
      ];
      const r = await Swal.fire({
        title: prefill ? `แก้ไขบอสชั้นที่ ${prefill.floor}` : 'เพิ่มชั้นดันเจี้ยนใหม่',
        width: 'min(94vw, 620px)',
        html: `
          <div class="tcg-modal-form-2col" style="font-size:0.78rem;">
            <div><label>ชั้นที่ (Floor)</label><input type="number" id="ad-floor" class="dungeon-input font-num" value="${prefill?.floor ?? (dungeons.length + 1)}" ${prefill ? 'readonly' : ''} /></div>
            <div><label>ระดับความยาก</label><select id="ad-diff" class="dungeon-input">${['ง่าย', 'ปานกลาง', 'ยาก', 'ยากมาก', 'บอสใหญ่'].map((df) => `<option ${prefill?.difficulty === df ? 'selected' : ''}>${df}</option>`).join('')}</select></div>
            <div style="grid-column:1/-1;"><label>ชื่อดันเจี้ยน</label><input type="text" id="ad-name" class="dungeon-input" value="${prefill?.name || ''}" /></div>
            <div><label>ชื่อบอส</label><input type="text" id="ad-boss" class="dungeon-input" value="${prefill?.boss_name || ''}" /></div>
            <div><label>ธาตุ / สีของบอส</label><select id="ad-color" class="dungeon-input">${['Yellow', 'Red', 'Blue', 'Multicolor'].map((cl) => `<option ${prefill?.boss_color === cl ? 'selected' : ''}>${cl}</option>`).join('')}</select></div>
            <div><label>ATK บอส</label><input type="number" id="ad-atk" class="dungeon-input font-num" value="${prefill?.boss_atk ?? 3}" /></div>
            <div><label>HP บอส</label><input type="number" id="ad-hp" class="dungeon-input font-num" value="${prefill?.boss_hp ?? 30}" /></div>
            <div><label>รางวัลแมตคอย (MTC)</label><input type="number" id="ad-cash" class="dungeon-input font-num" value="${prefill?.reward_cash ?? 1000}" /></div>
            <div><label>รางวัล TCG EXP</label><input type="number" id="ad-exp" class="dungeon-input font-num" value="${prefill?.reward_exp ?? 50}" /></div>
            <div><label>จำนวนซองการ์ดโบนัส</label><input type="number" id="ad-packs" class="dungeon-input font-num" value="${prefill?.reward_packs ?? 1}" /></div>
            <div><label style="color:#2dd4bf;">การ์ด Domain Drop (รหัส)</label><input type="text" id="ad-domcode" class="dungeon-input font-num" value="${prefill?.boss_domain_card_code || ''}" placeholder="เช่น DM-BS01" /></div>
            <div><label style="color:#fcd34d;">กลไกสกิลบอส</label><select id="ad-skillcode" class="dungeon-input">${skillOpts.map((s) => `<option value="${s.c}" ${prefill?.boss_skill_code === s.c ? 'selected' : ''}>${s.n}</option>`).join('')}</select></div>
            <div><label>ชื่อสกิลบอส</label><input type="text" id="ad-skillname" class="dungeon-input" value="${prefill?.boss_skill_name || ''}" /></div>
            <div style="grid-column:1/-1;"><label>คำอธิบายสกิลบอส</label><input type="text" id="ad-skilldesc" class="dungeon-input" value="${prefill?.boss_skill_desc || ''}" /></div>
            <div style="grid-column:1/-1;"><label style="color:#fcd34d;">ลิงก์รูปภาพบอส (URL หรือ Google Drive)</label><input type="text" id="ad-art" class="dungeon-input font-num" value="${prefill?.boss_art_url || ''}" placeholder="https://..." /></div>
          </div>
        `,
        showCancelButton: true,
        showDenyButton: Boolean(prefill),
        denyButtonText: 'ลบชั้นดันเจี้ยนนี้',
        denyButtonColor: '#ef4444',
        confirmButtonText: 'บันทึกบอส',
        preConfirm: () => {
          const boss_name = document.getElementById('ad-boss').value.trim();
          const name = document.getElementById('ad-name').value.trim();
          if (!boss_name || !name) { Swal.showValidationMessage('กรอกชื่อดันเจี้ยนและชื่อบอสให้ครบ'); return false; }
          return {
            floor: Number(document.getElementById('ad-floor').value) || 1,
            name,
            boss_name,
            boss_color: document.getElementById('ad-color').value,
            difficulty: document.getElementById('ad-diff').value,
            boss_atk: Number(document.getElementById('ad-atk').value) || 2,
            boss_hp: Number(document.getElementById('ad-hp').value) || 20,
            reward_cash: Number(document.getElementById('ad-cash').value) || 1000,
            reward_exp: Number(document.getElementById('ad-exp').value) || 50,
            reward_packs: Number(document.getElementById('ad-packs').value) || 1,
            boss_art_url: document.getElementById('ad-art').value.trim(),
            boss_domain_card_code: document.getElementById('ad-domcode').value.trim(),
            boss_skill_code: document.getElementById('ad-skillcode').value,
            boss_skill_name: document.getElementById('ad-skillname').value.trim(),
            boss_skill_desc: document.getElementById('ad-skilldesc').value.trim(),
            boss_deck_config: prefill?.boss_deck_config || []
          };
        }
      });
      if (r.isDenied && prefill) {
        const conf = await Swal.fire({
          icon: 'warning',
          title: `ยืนยันลบชั้นที่ ${prefill.floor}?`,
          text: `ต้องการลบ "${prefill.name}" (${prefill.boss_name}) ใช่หรือไม่?`,
          showCancelButton: true,
          confirmButtonText: 'ยืนยันลบชั้นนี้'
        });
        if (!conf.isConfirmed) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await adminDeleteTcgDungeon(prefill.floor);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('ลบแล้ว', res.message, 'success');
          return reloadAdmin();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          return Swal.fire('ลบไม่สำเร็จ', err.message, 'error');
        }
      }
      if (!r.isConfirmed) return;
      document.getElementById('global-loader').style.display = 'flex';
      try {
        await adminSaveTcgDungeon(r.value);
        document.getElementById('global-loader').style.display = 'none';
        await Swal.fire('สำเร็จ', 'บันทึกข้อมูลบอสดันเจี้ยนแล้ว', 'success');
        reloadAdmin();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('ผิดพลาด', err.message, 'error');
      }
    };

    containerEl.querySelectorAll('[data-adm-edit-cls]').forEach((b) => {
      b.onclick = async () => {
        const cl = mwClasses.find((x) => x.code === b.dataset.admEditCls);
        if (!cl) return;
        const r = await Swal.fire({
          title: `แก้ไขคลาส: ${cl.name} (${cl.code})`,
          width: 'min(94vw, 540px)',
          html: `
            <div class="tcg-modal-form-single" style="font-size:0.8rem;">
              <div><label>ชื่อคลาส</label><input type="text" id="acls-name" class="dungeon-input" value="${cl.name || ''}" /></div>
              <div><label style="color:#fcd34d;">ลิงก์รูปภาพคลาส (URL หรือ Google Drive)</label><input type="text" id="acls-pic" class="dungeon-input font-num" value="${cl.pic_url || ''}" placeholder="https://drive.google.com/..." /></div>
              <div><label>คำอธิบายคลาส</label><input type="text" id="acls-desc" class="dungeon-input" value="${cl.description || ''}" /></div>
            </div>
          `,
          showCancelButton: true,
          confirmButtonText: 'บันทึกคลาส',
          confirmButtonColor: '#2dd4bf',
          preConfirm: () => ({
            ...cl,
            name: document.getElementById('acls-name').value.trim() || cl.name,
            pic_url: document.getElementById('acls-pic').value.trim(),
            description: document.getElementById('acls-desc').value.trim() || cl.description
          })
        });
        if (!r.isConfirmed) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          await adminSaveMathWorldClass(r.value);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('สำเร็จ', 'บันทึกรูปและข้อมูลคลาสแล้ว', 'success');
          reloadAdmin();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ผิดพลาด', err.message, 'error');
        }
      };
    });

    containerEl.querySelectorAll('[data-force-close-pvp]').forEach((b) => {
      b.onclick = async () => {
        const c = await Swal.fire({
          icon: 'warning',
          title: `บังคับปิดห้อง ${b.dataset.code}?`,
          text: 'ระบบจะลบห้องและคืนค่าเข้าห้อง (1,000 MTC + 2 พลังงาน) ให้นักเรียนที่เกี่ยวข้อง',
          showCancelButton: true,
          confirmButtonText: 'ยืนยันปิดห้อง'
        });
        if (!c.isConfirmed) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await adminForceClosePvpRoom(b.dataset.forceClosePvp);
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire('สำเร็จ', res.message, 'success');
          reloadAdmin();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ผิดพลาด', err.message, 'error');
        }
      };
    });

    document.getElementById('btn-adm-add-dungeon').onclick = () => openDungeonEditorModal(null);
    containerEl.querySelectorAll('[data-adm-edit-dun]').forEach((b) => {
      b.onclick = () => openDungeonEditorModal(dungeons.find((x) => String(x.floor) === b.dataset.admEditDun));
    });

    document.getElementById('btn-adm-add-card').onclick = () => openCardEditorModal(null);
    containerEl.querySelectorAll('[data-adm-edit-card]').forEach((b) => {
      b.onclick = () => openCardEditorModal(cards.find((x) => x.id === b.dataset.admEditCard));
    });
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}