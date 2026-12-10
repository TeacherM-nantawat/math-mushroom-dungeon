import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  fetchWaitingRooms, fetchMyActiveRoom, fetchRoomById,
  createPvpRoom, cancelPvpRoom, joinPvpRoom, sendPvpAction,
  subscribePvpRoom, subscribeLobbyRooms
} from '../../services/pvpService.js';
import { normalizeCardArtUrl, getCardArtFallbackUrl } from './tcgPackOpener.js';

let activeRoomUnsub = null;
let activeLobbyUnsub = null;

function cleanupSubscriptions() {
  if (activeRoomUnsub) { activeRoomUnsub(); activeRoomUnsub = null; }
  if (activeLobbyUnsub) { activeLobbyUnsub(); activeLobbyUnsub = null; }
}

export async function renderTcgPvpPane(containerEl, { profile, bundle, onReload }) {
  cleanupSubscriptions();
  const { tcgProfile, decks } = bundle;
  const activeDeck = decks.find((d) => d.id === tcgProfile.active_deck_id) || decks[0] || null;
  const hasValidDeck = Boolean(activeDeck && activeDeck.is_valid);

  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังเชื่อมต่อสนามประลอง PvP Real-time...</p></div>`;

  try {
    const existingRoom = await fetchMyActiveRoom(profile.id);
    if (existingRoom) {
      enterRoomSession(existingRoom);
    } else {
      await renderLobby();
    }
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }

  // ==========================================================================
  // หน้าล็อบบี้: สร้างห้อง / กรอก Room Code / เลือกห้องที่เปิดรอ
  // ==========================================================================
  async function renderLobby() {
    cleanupSubscriptions();
    if (!document.body.contains(containerEl)) return;

    const waitingRooms = await fetchWaitingRooms();

    containerEl.innerHTML = `
      <div class="fade-in" style="display:grid; gap:16px;">
        <div class="dungeon-panel dungeon-panel-gold" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <h3 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:8px;">
              ${iconHtml('swords', 20)} สนามประลองท้าดวล PvP (1v1 Real-time)
            </h3>
            <p style="font-size:0.8rem; color:var(--text-secondary);">
              ผู้ชนะรับ <b>+฿2,500 & +100 TCG EXP</b> | ผู้แพ้รับปลอบใจ <b>+฿500 & +30 TCG EXP</b>
            </p>
          </div>
          <button class="btn-gold" id="btn-pvp-create" ${!hasValidDeck ? 'disabled' : ''}>
            ${iconHtml('plus-circle', 16)} สร้างห้องท้าดวล
          </button>
        </div>

        ${!hasValidDeck ? `
          <div class="dungeon-panel" style="border-color:rgba(239,68,68,0.45); color:#fca5a5; text-align:center;">
            กรุณารับ Starter Deck ฟรี หรือจัดเด็ค 40 ใบให้เรียบร้อยก่อนเข้าดวล PvP ครับ
          </div>
        ` : ''}

        <div class="dungeon-panel">
          <h4 style="color:var(--spore-cyan); margin-bottom:10px;">เข้าร่วมด้วยรหัสห้อง (Room Code)</h4>
          <div style="display:flex; gap:10px; max-width:420px;">
            <input type="text" id="pvp-join-code" class="dungeon-input font-num" placeholder="เช่น DUEL-A1B2" style="text-transform:uppercase;" />
            <button class="btn-arcane" id="btn-pvp-join-code" style="flex-shrink:0;" ${!hasValidDeck ? 'disabled' : ''}>เข้าร่วม</button>
          </div>
        </div>

        <div class="dungeon-panel">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h4 style="color:#fff;">ห้องที่เปิดรอคู่ต่อสู้ขณะนี้ (${waitingRooms.length})</h4>
            <span class="badge-arcane badge-cyan">Live Sync</span>
          </div>
          <div style="display:grid; gap:10px;">
            ${waitingRooms.length === 0 ? '<p style="text-align:center; color:var(--text-muted); padding:16px;">ยังไม่มีห้องที่เปิดรอ กด "สร้างห้องท้าดวล" ด้านบนได้เลย!</p>' :
              waitingRooms.map((r) => `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:rgba(7,10,16,0.65); border:1px solid var(--border-arcane); border-radius:12px; padding:12px 14px;">
                  <div>
                    <b class="font-num" style="color:var(--arcane-gold-light); font-size:1rem;">${r.room_code}</b>
                    <div style="font-size:0.78rem; color:var(--text-secondary);">ผู้สร้างห้อง: <b>${r.game_state?.hostName || 'นักผจญภัย'}</b></div>
                  </div>
                  <button class="btn-arcane" style="padding:7px 14px; font-size:0.8rem;" ${!hasValidDeck || r.host_id === profile.id ? 'disabled' : ''} data-join-code="${r.room_code}">
                    ${r.host_id === profile.id ? 'ห้องของคุณ' : 'ท้าดวลเลย!'}
                  </button>
                </div>
              `).join('')}
          </div>
        </div>
      </div>
    `;
    refreshIcons();

    activeLobbyUnsub = subscribeLobbyRooms(() => {
      if (document.body.contains(containerEl)) renderLobby();
      else cleanupSubscriptions();
    });

    document.getElementById('btn-pvp-create').onclick = async () => {
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const res = await createPvpRoom();
        const room = await fetchRoomById(res.room_id);
        document.getElementById('global-loader').style.display = 'none';
        if (room) enterRoomSession(room);
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('สร้างห้องไม่สำเร็จ', err.message, 'error');
      }
    };

    const doJoin = async (code) => {
      if (!code) return Swal.fire('แจ้งเตือน', 'กรุณากรอกรหัสห้อง', 'warning');
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const res = await joinPvpRoom(code);
        const room = await fetchRoomById(res.room_id);
        document.getElementById('global-loader').style.display = 'none';
        if (room) enterRoomSession(room);
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('เข้าห้องไม่สำเร็จ', err.message, 'error');
      }
    };

    document.getElementById('btn-pvp-join-code').onclick = () => doJoin(document.getElementById('pvp-join-code').value.trim());
    containerEl.querySelectorAll('[data-join-code]').forEach((b) => {
      b.onclick = () => doJoin(b.dataset.joinCode);
    });
  }

  // ==========================================================================
  // จัดการ Session ห้องดวล Real-time (Waiting -> Mulligan -> Playing -> Finished)
  // ==========================================================================
  function enterRoomSession(initialRoom) {
    cleanupSubscriptions();
    let currentRoom = initialRoom;
    let selectedAttacker = null; // { type: 'domain'|'unit', idx }
    let mulliganSelected = new Set();

    const renderRoomState = async (room) => {
      if (!document.body.contains(containerEl)) {
        cleanupSubscriptions();
        return;
      }
      currentRoom = room;

      // 1. ห้องกำลังรอคู่ต่อสู้
      if (room.status === 'waiting') {
        containerEl.innerHTML = `
          <div class="dungeon-panel dungeon-panel-gold fade-in" style="text-align:center; padding:34px 20px;">
            <div style="color:var(--spore-cyan); margin-bottom:8px;">${iconHtml('radio', 36)}</div>
            <h3 style="color:#fff;">กำลังรอคู่ต่อสู้เข้าร่วมห้อง...</h3>
            <div class="pvp-room-code-box">${room.room_code}</div>
            <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:16px;">
              ส่งรหัสห้องนี้ให้เพื่อนกรอกเข้าร่วม (หน้าจอจะเริ่มต่อสู้ให้อัตโนมัติทันทีที่เพื่อนเข้ามา)
            </p>
            <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap;">
              <button class="btn-arcane" id="btn-copy-room-code">${iconHtml('copy', 15)} คัดลอกรหัสห้อง</button>
              <button class="btn-danger-outline" id="btn-cancel-pvp-room">${iconHtml('x', 15)} ยกเลิกและปิดห้อง</button>
            </div>
          </div>
        `;
        refreshIcons();

        document.getElementById('btn-copy-room-code').onclick = () => {
          navigator.clipboard.writeText(room.room_code);
          Swal.fire({ icon: 'success', title: 'คัดลอกรหัสห้องแล้ว', text: room.room_code, timer: 1200, showConfirmButton: false });
        };
        document.getElementById('btn-cancel-pvp-room').onclick = async () => {
          await cancelPvpRoom(room.id);
          renderLobby();
        };
        return;
      }

      // 2. จบเกมแล้ว -> แสดงผลลัพธ์และรางวัล
      if (room.status === 'finished') {
        cleanupSubscriptions();
        const iWon = room.winner_id === profile.id;
        await Swal.fire({
          icon: iWon ? 'success' : 'info',
          title: iWon ? 'ชัยชนะในการดวล PvP!' : 'จบการดวล PvP',
          html: iWon
            ? `<p>คุณเอาชนะคู่ต่อสู้สำเร็จ!</p><div style="margin-top:10px; color:#10b981; font-weight:700;">ได้รับ +฿2,500 และ +100 TCG EXP</div>`
            : `<p>คุณพ่ายแพ้ในการดวลครั้งนี้</p><div style="margin-top:10px; color:#fcd34d; font-weight:700;">ได้รับรางวัลปลอบใจ +฿500 และ +30 TCG EXP</div>`,
          confirmButtonText: 'กลับสู่ล็อบบี้',
          confirmButtonColor: '#2dd4bf'
        });
        onReload();
        return;
      }

      // 3. กำลังเล่นอยู่ (Mulligan / Main / Battle)
      const st = room.game_state;
      const myRole = room.host_id === profile.id ? 'host' : 'guest';
      const oppRole = myRole === 'host' ? 'guest' : 'host';
      const me = st.players[myRole];
      const opp = st.players[oppRole];

      // 3A. ช่วง Mulligan
      if (st.phase === 'mulligan') {
        const myDone = st.mulliganDone[myRole];
        containerEl.innerHTML = `
          <div class="dungeon-panel fade-in" style="text-align:center;">
            <h3 style="color:var(--arcane-gold-light); margin-bottom:6px;">ช่วงเตรียมเกม (Mulligan)</h3>
            <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:14px;">
              สุ่มผู้ได้สิทธิ์เริ่มก่อน: <b style="color:#2dd4bf;">${st.players[st.initialFirst].name}</b><br>
              ${myDone ? 'คุณเลือกเสร็จแล้ว กำลังรอคู่ต่อสู้ตัดสินใจ...' : 'คลิกเลือกการ์ดที่ต้องการสับเปลี่ยน (หากเปลี่ยน จะเสียสิทธิ์เริ่มก่อนให้อีกฝ่าย)'}
            </p>
            <div class="tcg-cards-grid" style="margin-bottom:16px; text-align:left;">
              ${me.hand.map((c, idx) => {
                const picked = mulliganSelected.has(idx);
                return `
                  <div class="tcg-card-frame tcg-color-${c.color}" style="cursor:${myDone ? 'default' : 'pointer'}; outline:${picked ? '3px solid #f59e0b' : 'none'};" data-mul-idx="${idx}">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      <span class="tcg-mana-orb">${c.mana_cost}</span>
                      ${picked ? '<span class="badge-arcane badge-gold">เลือกเปลี่ยน</span>' : ''}
                    </div>
                    <b style="color:#fff; font-size:0.84rem;">${c.name}</b>
                    <div style="font-size:0.72rem; color:var(--text-secondary);">${c.card_type} ${c.card_type === 'Unit' ? `(${c.atk}/${c.hp})` : ''}</div>
                  </div>
                `;
              }).join('')}
            </div>
            ${!myDone ? `
              <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap;">
                <button class="btn-arcane" id="btn-mul-keep">เก็บมือนี้ (ไม่เปลี่ยน)</button>
                <button class="btn-gold" id="btn-mul-swap" ${mulliganSelected.size === 0 ? 'disabled' : ''}>เปลี่ยน ${mulliganSelected.size} ใบที่เลือก</button>
              </div>
            ` : '<div class="arcane-spinner" style="margin:12px auto;"></div>'}
          </div>
        `;
        refreshIcons();

        if (!myDone) {
          containerEl.querySelectorAll('[data-mul-idx]').forEach((el) => {
            el.onclick = () => {
              const i = Number(el.dataset.mulIdx);
              if (mulliganSelected.has(i)) mulliganSelected.delete(i);
              else mulliganSelected.add(i);
              renderRoomState(currentRoom);
            };
          });
          document.getElementById('btn-mul-keep').onclick = () => runPvpMove('mulligan', { indices: [] });
          document.getElementById('btn-mul-swap').onclick = () => runPvpMove('mulligan', { indices: [...mulliganSelected] });
        }
        return;
      }

      // 3B. สนามต่อสู้จริง (Main / Battle Phase)
      const isMyTurn = st.activeSide === myRole;
      const canAttackPhase = isMyTurn && st.phase === 'Battle' && !(st.turn === 1 && st.firstPlayer === myRole);

      containerEl.innerHTML = `
        <div class="tcg-battle-arena fade-in">
          <div class="pvp-turn-banner ${isMyTurn ? 'pvp-turn-mine' : 'pvp-turn-opp'}">
            ${isMyTurn ? '<span class="pvp-pulse-dot"></span> ถึงเทิร์นของคุณแล้ว!' : `กำลังรอเทิร์นของ ${opp.name}...`}
            <span class="font-num">&bull; รอบที่ ${st.turn} &bull; ${st.phase} Phase</span>
          </div>

          <div class="battle-hud-bar">
            <div class="font-num" style="font-size:0.82rem;">
              Mana: <b style="color:#38bdf8;">${me.mana}/15</b> &bull;
              Domain Marks: <b style="color:#2dd4bf;">${me.marks}/6</b> &bull;
              <span style="color:var(--text-secondary);">คู่ต่อสู้ Marks: ${opp.marks}/6</span>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${isMyTurn && st.phase === 'Main' ? `<button class="btn-gold" style="padding:6px 12px; font-size:0.78rem;" id="pvp-to-battle">เข้าสู่ Battle</button>` : ''}
              ${isMyTurn ? `<button class="btn-arcane" style="padding:6px 12px; font-size:0.78rem;" id="pvp-end-turn">จบเทิร์น</button>` : ''}
              <button class="btn-danger-outline" style="padding:6px 10px; font-size:0.75rem;" id="pvp-surrender">ยอมแพ้</button>
            </div>
          </div>

          <!-- ฝั่งคู่ต่อสู้ -->
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:rgba(239,68,68,0.1); border:1.5px solid ${selectedAttacker ? '#ef4444' : 'rgba(239,68,68,0.35)'}; border-radius:14px; padding:10px 14px; cursor:${selectedAttacker ? 'crosshair' : 'default'};" id="pvp-opp-domain">
            <div>
              <b style="color:#fff;">${opp.name}</b> <span style="font-size:0.75rem; color:var(--text-secondary);">(${opp.domain.name})</span>
              <span class="badge-arcane badge-violet font-num" style="margin-left:6px;">มือ ${opp.hand.length} | เด็ค ${opp.deck.length}</span>
              ${opp.fieldCard ? `<span class="badge-arcane badge-gold" style="margin-left:4px;">Field: ${opp.fieldCard.name}</span>` : ''}
            </div>
            <div class="font-num" style="font-size:0.9rem;">
              <span style="color:#f59e0b;">ATK ${opp.atk}</span> &bull; <span style="color:#10b981;">HP <b>${opp.hp}/${opp.maxHp}</b></span>
            </div>
          </div>

          <!-- สนาม Unit คู่ต่อสู้ -->
          <div class="battle-field-grid">
            ${Array.from({ length: 5 }, (_, i) => {
              const u = opp.field[i];
              if (!u) return `<div class="battle-unit-slot">ว่าง</div>`;
              return `
                <div class="battle-unit-slot occupied ${selectedAttacker ? 'targetable' : ''}" data-pvp-hit="${i}">
                  <b style="color:#fca5a5;">${u.name}</b>
                  <div class="font-num" style="display:flex; justify-content:space-between;"><span>ATK ${u.curAtk}</span><span>HP ${u.curHp}</span></div>
                </div>
              `;
            }).join('')}
          </div>

          <!-- สนาม Unit ของเรา -->
          <div class="battle-field-grid">
            ${Array.from({ length: 5 }, (_, i) => {
              const u = me.field[i];
              if (!u) return `<div class="battle-unit-slot">ช่อง Unit ${i + 1}</div>`;
              const ready = canAttackPhase && !u.summonedThisTurn && !u.attacked;
              const isSel = selectedAttacker?.type === 'unit' && selectedAttacker.idx === i;
              return `
                <div class="battle-unit-slot occupied ${ready ? 'ready-atk' : ''}" style="${isSel ? 'outline:2px solid #2dd4bf;' : ''}" data-pvp-atk="${i}">
                  <b style="color:#fff;">${u.name}</b>
                  <div style="font-size:0.65rem; color:${u.summonedThisTurn ? '#94a3b8' : (u.attacked ? '#64748b' : '#fcd34d')};">
                    ${u.summonedThisTurn ? 'เพิ่งลงสนาม' : (u.attacked ? 'โจมตีแล้ว' : 'พร้อมโจมตี')}
                  </div>
                  <div class="font-num" style="display:flex; justify-content:space-between;"><span>ATK ${u.curAtk}</span><span>HP ${u.curHp}</span></div>
                </div>
              `;
            }).join('')}
          </div>

          <!-- Domain ของเรา -->
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:rgba(45,212,191,0.1); border:1.5px solid ${canAttackPhase && !me.domainAttacked ? '#f59e0b' : 'var(--border-arcane)'}; border-radius:14px; padding:10px 14px; cursor:${canAttackPhase && !me.domainAttacked ? 'pointer' : 'default'};" id="pvp-my-domain">
            <div>
              <b style="color:#fff;">${me.name}</b> <span style="font-size:0.75rem; color:var(--text-secondary);">(${me.domain.name})</span>
              <span class="badge-arcane badge-cyan font-num" style="margin-left:6px;">เด็คเหลือ ${me.deck.length}</span>
              ${me.fieldCard ? `<span class="badge-arcane badge-violet" style="margin-left:4px;">Field: ${me.fieldCard.name}</span>` : ''}
            </div>
            <div class="font-num" style="font-size:0.9rem;">
              <span style="color:#f59e0b;">ATK ${me.atk}</span> &bull; <span style="color:#10b981;">HP <b>${me.hp}/${me.maxHp}</b></span>
            </div>
          </div>

          <!-- การ์ดบนมือ -->
          <div>
            <div style="font-size:0.76rem; color:var(--text-secondary);">การ์ดบนมือ (${me.hand.length}/7) ${isMyTurn && st.phase === 'Main' ? '— คลิกการ์ดเพื่อลงสนาม' : ''}</div>
            <div class="battle-hand-scroll">
              ${me.hand.map((c, idx) => {
                const art = normalizeCardArtUrl(c.art_url);
                const artFb = getCardArtFallbackUrl(c.art_url);
                return `
                  <div class="battle-hand-card tcg-color-${c.color}" data-pvp-play="${idx}">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      <span class="tcg-mana-orb">${c.mana_cost}</span>
                      <span style="font-size:0.65rem; color:var(--text-secondary);">${c.card_type}</span>
                    </div>
                    ${art ? `<img src="${art}" data-fb="${artFb}" referrerpolicy="no-referrer" style="width:100%; height:56px; object-fit:cover; border-radius:6px;" onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />` : ''}
                    <b style="color:#fff; font-size:0.78rem; line-height:1.2;">${c.name}</b>
                    <div style="font-size:0.68rem; color:var(--text-secondary);">${c.card_type === 'Unit' ? `ATK ${c.atk} / HP ${c.hp}` : c.description}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="battle-log-box">${(st.logs || []).map((l) => `<div>${l}</div>`).join('')}</div>
        </div>
      `;
      refreshIcons();

      // Bind Actions
      document.getElementById('pvp-surrender').onclick = async () => {
        const c = await Swal.fire({ icon: 'warning', title: 'ยอมแพ้การดวล PvP?', showCancelButton: true });
        if (c.isConfirmed) await runPvpMove('surrender');
      };

      if (document.getElementById('pvp-to-battle')) {
        document.getElementById('pvp-to-battle').onclick = () => runPvpMove('to_battle');
      }

      if (document.getElementById('pvp-end-turn')) {
        document.getElementById('pvp-end-turn').onclick = async () => {
          if (me.hand.length > 7) {
            const needDrop = me.hand.length - 7;
            const dRes = await Swal.fire({
              title: `การ์ดบนมือเกิน 7 ใบ (ต้องทิ้ง ${needDrop} ใบ)`,
              html: `<div style="display:grid; gap:6px; text-align:left; max-height:40vh; overflow-y:auto;">
                ${me.hand.map((c, i) => `<label style="display:flex; gap:8px; padding:6px; background:rgba(7,10,16,0.7); border-radius:8px; font-size:0.82rem;"><input type="checkbox" class="disc-chk" value="${i}" /> ${c.name}</label>`).join('')}
              </div>`,
              showCancelButton: true,
              confirmButtonText: 'ทิ้งการ์ดและจบเทิร์น',
              preConfirm: () => {
                const picked = [...document.querySelectorAll('.disc-chk:checked')].map((x) => Number(x.value));
                if (picked.length < needDrop) { Swal.showValidationMessage(`ต้องเลือกทิ้งอย่างน้อย ${needDrop} ใบ`); return false; }
                return picked;
              }
            });
            if (!dRes.isConfirmed) return;
            await runPvpMove('end_turn', { discard_indices: dRes.value });
          } else {
            await runPvpMove('end_turn', { discard_indices: [] });
          }
        };
      }

      if (isMyTurn && st.phase === 'Main') {
        containerEl.querySelectorAll('[data-pvp-play]').forEach((el) => {
          el.onclick = () => runPvpMove('play_card', { hand_idx: Number(el.dataset.pvpPlay) });
        });
      }

      if (canAttackPhase) {
        containerEl.querySelectorAll('[data-pvp-atk]').forEach((el) => {
          const i = Number(el.dataset.pvpAtk);
          const u = me.field[i];
          if (u && !u.summonedThisTurn && !u.attacked) {
            el.onclick = () => { selectedAttacker = { type: 'unit', idx: i }; renderRoomState(currentRoom); };
          }
        });
        if (!me.domainAttacked) {
          document.getElementById('pvp-my-domain').onclick = () => { selectedAttacker = { type: 'domain', idx: -1 }; renderRoomState(currentRoom); };
        }
      }

      if (selectedAttacker) {
        document.getElementById('pvp-opp-domain').onclick = () => {
          const atk = selectedAttacker; selectedAttacker = null;
          runPvpMove('attack', { attacker_type: atk.type, attacker_idx: atk.idx, target_type: 'domain', target_idx: 0 });
        };
        containerEl.querySelectorAll('[data-pvp-hit]').forEach((el) => {
          el.onclick = () => {
            const atk = selectedAttacker; selectedAttacker = null;
            runPvpMove('attack', { attacker_type: atk.type, attacker_idx: atk.idx, target_type: 'unit', target_idx: Number(el.dataset.pvpHit) });
          };
        });
      }
    };

    const runPvpMove = async (action, payload = {}) => {
      try {
        await sendPvpAction(currentRoom.id, action, payload);
      } catch (err) {
        Swal.fire('ไม่สามารถทำรายการได้', err.message, 'warning');
      }
    };

    activeRoomUnsub = subscribePvpRoom(
      initialRoom.id,
      (updatedRoom) => renderRoomState(updatedRoom),
      () => {
        Swal.fire('ห้องถูกปิดแล้ว', 'ผู้สร้างห้องยกเลิกการดวล', 'info');
        renderLobby();
      }
    );

    renderRoomState(initialRoom);
  }
}