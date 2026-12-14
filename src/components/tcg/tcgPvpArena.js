import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  fetchWaitingRooms, fetchMyActiveRoom, fetchRoomById,
  createPvpRoom, cancelPvpRoom, joinPvpRoom, sendPvpAction,
  subscribePvpRoom, subscribeLobbyRooms
} from '../../services/pvpService.js';
import {
  renderTcgCardBackHtml as renderPvpCardBackHtml,
  renderTcgArtHtml as renderPvpArtHtml,
  openTcgCardInspectModal
} from './tcgPackOpener.js';
import { recordTcgMatch, claimPvpMatchReward } from '../../services/tcgService.js';

let activeRoomUnsub = null;
let activeLobbyUnsub = null;
const savedPvpMatchIds = new Set();

const openPvpCardInspect = (card) => openTcgCardInspectModal(card, '265px');

function openPvpGraveyardModal(myGrave = [], oppGrave = [], oppName = 'คู่ต่อสู้', initialTab = 'my') {
  let activeTab = initialTab;
  const renderList = (list) => {
    if (!list || list.length === 0) {
      return '<div style="grid-column:1/-1; text-align:center; padding:28px; color:var(--text-muted); font-size:0.84rem;">ยังไม่มีการ์ดในสุสานฝั่งนี้</div>';
    }
    return [...list].reverse().map((c, idx) => `
      <button type="button" class="grave-mini-card tcg-color-${c.color || 'Yellow'}" data-pvp-grave-idx="${list.length - 1 - idx}">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="tcg-mana-orb" style="width:18px;height:18px;font-size:0.66rem;">${c.mana_cost ?? 0}</span>
          <span style="font-size:0.62rem; color:var(--text-secondary);">${c.card_type}</span>
        </div>
        <div class="grave-mini-art">${renderPvpArtHtml(c, 18)}</div>
        <div style="font-size:0.74rem; font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.name}</div>
        <div class="font-num" style="font-size:0.64rem; color:var(--text-secondary);">
          ${c.card_type === 'Unit' ? `ATK ${c.atk} / HP ${c.hp}` : (c.spell_timing || c.card_type)}
        </div>
      </button>
    `).join('');
  };

  Swal.fire({
    title: 'สุสานการ์ด PvP (Graveyard)',
    width: 'min(94vw, 680px)',
    html: `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
        <button type="button" id="pgv-tab-my" class="${activeTab === 'my' ? 'btn-arcane' : 'btn-ghost'}" style="padding:7px; font-size:0.8rem;">สุสานของเรา (${myGrave.length})</button>
        <button type="button" id="pgv-tab-opp" class="${activeTab === 'opp' ? 'btn-gold' : 'btn-ghost'}" style="padding:7px; font-size:0.8rem;">สุสาน ${oppName} (${oppGrave.length})</button>
      </div>
      <div id="pgv-grid" class="grave-viewer-grid">${renderList(activeTab === 'my' ? myGrave : oppGrave)}</div>
    `,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => {
      const bindCards = () => {
        refreshIcons();
        const curList = activeTab === 'my' ? myGrave : oppGrave;
        document.querySelectorAll('#pgv-grid [data-pvp-grave-idx]').forEach((el) => {
          el.onclick = () => openPvpCardInspect(curList[Number(el.dataset.pvpGraveIdx)]);
        });
      };
      const switchTab = (t) => {
        activeTab = t;
        document.getElementById('pgv-tab-my').className = t === 'my' ? 'btn-arcane' : 'btn-ghost';
        document.getElementById('pgv-tab-opp').className = t === 'opp' ? 'btn-gold' : 'btn-ghost';
        document.getElementById('pgv-grid').innerHTML = renderList(t === 'my' ? myGrave : oppGrave);
        bindCards();
      };
      document.getElementById('pgv-tab-my').onclick = () => switchTab('my');
      document.getElementById('pgv-tab-opp').onclick = () => switchTab('opp');
      bindCards();
    }
  });
}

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
              ใช้เด็คสู้กันตรงๆ (ไม่มีบัฟคลาส) &bull; ผู้ชนะรับ <b>+2,500 MTC & +100 EXP</b> (+1 ความสุข) | ผู้แพ้รับ <b>+500 MTC & +30 EXP</b>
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
    let pendingSpell = null; // { handIdx, card, targetSide: 'ally'|'enemy', isUnitSummon?: boolean, sacrificeIdx?: number }
    let pvpDiceOverlay = null;
    let isRollingPvpDice = false;
    let pendingFinishedRoom = null;
    let mulliganSelected = new Set();
    let isLogOpen = false;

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

      // 2. จบเกมแล้ว -> รับ MTC + ความสุข + บันทึกประวัติ (รอให้แอนิเมชันลูกเต๋าจบก่อนถ้ากำลังทอยอยู่)
      if (room.status === 'finished') {
        if (isRollingPvpDice) {
          pendingFinishedRoom = room;
          return;
        }
        cleanupSubscriptions();
        const iWon = room.winner_id === profile.id;
        let relaxBonus = 0;
        if (!savedPvpMatchIds.has(room.id) && room.game_state?.players) {
          savedPvpMatchIds.add(room.id);
          try {
            const pvpRes = await claimPvpMatchReward(room.id);
            relaxBonus = Number(pvpRes?.relax_bonus || 0);
          } catch (e) {}
          const stFin = room.game_state;
          const mRole = room.host_id === profile.id ? 'host' : 'guest';
          const oRole = mRole === 'host' ? 'guest' : 'host';
          const mData = stFin.players[mRole] || {};
          const oData = stFin.players[oRole] || {};
          await recordTcgMatch({
            userId: profile.id,
            mode: 'PVP',
            opponentName: oData.name || 'ผู้เล่นอื่น',
            stageLabel: `ห้อง ${room.room_code}`,
            result: iWon ? 'win' : 'loss',
            victoryType: (Number(mData.marks) >= 6 || Number(oData.marks) >= 6) ? 'Domain Victory' : 'Combat / Surrender',
            turns: stFin.turn || 1,
            myHpLeft: Math.max(0, Number(mData.hp || 0)),
            oppHpLeft: Math.max(0, Number(oData.hp || 0)),
            myMarks: Number(mData.marks || 0),
            rewardCash: iWon ? 2500 : 500,
            rewardExp: iWon ? 100 : 30,
            logs: stFin.logs || []
          });
        }
        const relaxTxt = relaxBonus > 0 ? `<div style="margin-top:6px; color:#5eead4;">พักผ่อนคลายเครียด: <b>+${relaxBonus} ความสุขในโลกจริง!</b></div>` : '';
        await Swal.fire({
          icon: iWon ? 'success' : 'info',
          title: iWon ? 'ชัยชนะในการดวล PvP!' : 'จบการดวล PvP',
          html: (iWon
            ? `<p>คุณเอาชนะคู่ต่อสู้สำเร็จ!</p><div style="margin-top:10px; color:#10b981; font-weight:700;">ได้รับ +2,500 MTC และ +100 EXP</div>`
            : `<p>คุณพ่ายแพ้ในการดวลครั้งนี้</p><div style="margin-top:10px; color:#fcd34d; font-weight:700;">ได้รับรางวัลปลอบใจ +500 MTC และ +30 EXP</div>`) + relaxTxt,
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

      // 3A. ช่วง Mulligan (แสดงการ์ดจริง เด้งขึ้นเมื่อเลือก)
      if (st.phase === 'mulligan') {
        const myDone = st.mulliganDone[myRole];
        containerEl.innerHTML = `
          <div class="dungeon-panel fade-in" style="text-align:center;">
            <h3 style="color:var(--arcane-gold-light); margin-bottom:6px;">ช่วงเตรียมเกม (Mulligan)</h3>
            <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:14px;">
              สุ่มผู้ได้สิทธิ์เริ่มก่อน: <b style="color:#2dd4bf;">${st.players[st.initialFirst].name}</b><br>
              ${myDone ? 'คุณเลือกเสร็จแล้ว กำลังรอคู่ต่อสู้ตัดสินใจ...' : 'แตะการ์ดที่ต้องการเปลี่ยนให้ลอยขึ้น (หากเปลี่ยน จะสลับสิทธิ์เริ่มก่อนให้อีกฝ่าย)'}
            </p>
            <div class="tcg-mulligan-grid" style="margin-bottom:16px;">
              ${me.hand.map((c, idx) => {
                const picked = mulliganSelected.has(idx);
                return `
                  <button type="button" class="tcg-mulligan-card tcg-color-${c.color} ${picked ? 'is-picked' : ''}" style="cursor:${myDone ? 'default' : 'pointer'};" data-mul-idx="${idx}">
                    <span class="mulligan-pick-pill">เปลี่ยนใบนี้</span>
                    <div style="display:flex; justify-content:space-between; align-items:center; width:100%;">
                      <span class="tcg-mana-orb" style="width:22px;height:22px;font-size:0.72rem;">${c.mana_cost}</span>
                      <span class="tcg-rarity-badge tcg-rarity-${c.rarity || 'C'}">${c.rarity || 'C'}</span>
                    </div>
                    <div class="mulligan-art-box">${renderPvpArtHtml(c, 22)}</div>
                    <div style="font-weight:700; color:#fff; font-size:0.76rem; line-height:1.2;">${c.name}</div>
                    <div class="font-num" style="font-size:0.66rem; color:var(--text-secondary);">
                      ${c.card_type === 'Unit' ? `ATK ${c.atk} / HP ${c.hp}` : c.card_type}
                    </div>
                  </button>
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

      // 3B. สนามต่อสู้จริง (Landscape Game Board)
      const isMyTurn = st.activeSide === myRole;
      if (!isMyTurn || st.phase !== 'Main') pendingSpell = null;
      const canAttackPhase = isMyTurn && st.phase === 'Battle' && !(st.turn === 1 && st.firstPlayer === myRole);
      const oppHpPct = Math.max(0, Math.min(100, (opp.hp / (opp.maxHp || 1)) * 100));
      const myHpPct = Math.max(0, Math.min(100, (me.hp / (me.maxHp || 1)) * 100));
      const manaPct = Math.max(0, Math.min(100, (me.mana / 15) * 100));
      const oppHandCnt = Math.min(7, opp.hand.length);
      const midIdx = (me.hand.length - 1) / 2;
      const logsArr = st.logs || [];

      const phaseTitle = isMyTurn ? (st.phase === 'Dice' ? 'ทอยลูกเต๋า' : `${st.phase} Phase`) : `รอเทิร์น ${opp.name}`;
      let phaseSub = `รอบที่ ${st.turn} • กรุณารอคู่ต่อสู้`;
      if (isMyTurn) {
        if (st.phase === 'Dice') phaseSub = 'กดปุ่ม "ทอยลูกเต๋า" เพื่อลุ้น Mark';
        else if (st.phase === 'Draw') phaseSub = 'คลิกกองเด็คเพื่อจั่วการ์ด';
        else if (pendingSpell) phaseSub = `เลือก Unit เป้าหมายสำหรับ ${pendingSpell.card.name}`;
        else if (selectedAttacker) phaseSub = 'เลือกเป้าหมายฝั่งตรงข้ามเพื่อโจมตี';
        else if (st.phase === 'Main') phaseSub = 'เลือกการ์ดลงสนาม หรือกดเข้า Battle';
        else phaseSub = canAttackPhase ? 'แตะการ์ดขอบทองแล้วแตะเป้าหมาย' : 'รอบ 1 คนเริ่มก่อนยังไม่สามารถตีได้';
      }

      const renderPvpUnitSlot = (u, i, isOppSide) => {
        if (!u) return `<div class="arena-slot-empty"><span>ว่าง</span></div>`;
        const descSnippet = u.description && u.description !== '-' ? u.description : '';
        if (isOppSide) {
          const isTarget = Boolean(selectedAttacker);
          const isSpellTarget = pendingSpell?.targetSide === 'enemy';
          return `
            <div class="arena-unit-card tcg-color-${u.color} ${isTarget || isSpellTarget ? 'is-targetable' : ''}" data-pvp-hit="${i}">
              <button type="button" class="card-inspect-btn" data-pvp-inspect-opp-u="${i}" title="ดูการ์ด">${iconHtml('eye', 11)}</button>
              ${isTarget ? `<span class="unit-action-badge is-target">${iconHtml('crosshair', 11)} เป้าหมาย</span>` : ''}
              ${isSpellTarget ? `<span class="unit-action-badge is-spell">${iconHtml('wand-sparkles', 11)} เลือกเป้า</span>` : ''}
              <span class="arena-card-cost font-num">${u.mana_cost}</span>
              <div class="arena-unit-art">${renderPvpArtHtml(u, 20)}</div>
              <div class="arena-unit-name">${u.name}</div>
              ${descSnippet ? `<div class="arena-unit-desc">${descSnippet}</div>` : ''}
              <div class="arena-unit-stats font-num">
                <span class="st-atk">${iconHtml('swords', 10)}${u.curAtk}</span>
                <span class="st-hp">${iconHtml('heart', 10)}${u.curHp}</span>
              </div>
            </div>
          `;
        }
        const ready = canAttackPhase && !u.summonedThisTurn && !u.attacked;
        const isSel = selectedAttacker?.type === 'unit' && selectedAttacker.idx === i;
        const isSpellAlly = pendingSpell?.targetSide === 'ally';
        return `
          <div class="arena-unit-card tcg-color-${u.color} ${ready ? 'is-ready' : ''} ${isSel ? 'is-selected' : ''} ${isSpellAlly ? 'is-spell-target' : ''}" data-pvp-atk="${i}">
            <button type="button" class="card-inspect-btn" data-pvp-inspect-my-u="${i}" title="ดูการ์ด">${iconHtml('eye', 11)}</button>
            ${ready && !selectedAttacker ? `<span class="unit-action-badge is-sword">${iconHtml('swords', 11)} โจมตี</span>` : ''}
            ${isSpellAlly ? `<span class="unit-action-badge is-spell">${iconHtml('sparkles', 11)} เลือกเป้า</span>` : ''}
            <span class="arena-card-cost font-num">${u.mana_cost}</span>
            <div class="arena-unit-art">${renderPvpArtHtml(u, 20)}</div>
            <div class="arena-unit-name">${u.name}</div>
            ${descSnippet ? `<div class="arena-unit-desc">${descSnippet}</div>` : ''}
            <div class="arena-unit-stats font-num">
              <span class="st-atk">${iconHtml('swords', 10)}${u.curAtk}</span>
              <span class="st-hp">${iconHtml('heart', 10)}${u.curHp}</span>
            </div>
          </div>
        `;
      };

      const diceOverlayHtml = pvpDiceOverlay ? (() => {
        const d = pvpDiceOverlay;
        const pipsMap = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
        const pipsHtml = Array.from({ length: 9 }, (_, i) => (pipsMap[d.value] || [4]).includes(i) ? '<span class="dice-pip"></span>' : '<span></span>').join('');
        return `
          <div class="boss-dice-backdrop">
            <div id="pvp-dice-cube" class="boss-dice-cube ${d.rolling ? 'is-rolling' : 'is-landed'} ${d.tone ? `tone-${d.tone}` : ''}">${pipsHtml}</div>
            <div class="boss-dice-banner">
              <div style="font-weight:700; color:#fff; font-size:0.95rem;">${d.title}</div>
              <div style="font-size:0.78rem; color:${d.tone === 'dmg' ? '#fca5a5' : (d.tone === 'heal' ? '#6ee7b7' : '#7dd3fc')};">${d.sub}</div>
            </div>
          </div>
        `;
      })() : '';

      containerEl.innerHTML = `
        <div class="arena-landscape-board fade-in">
          ${diceOverlayHtml}
          <!-- แถบประวัติและผลของการเล่นฝั่งซ้าย -->
          <aside class="arena-left-log-drawer ${isLogOpen ? 'open' : ''}" id="pvp-left-log-drawer">
            <div class="left-log-head">
              <b>${iconHtml('history', 15)} ประวัติ & ผลการเล่น</b>
              <button type="button" class="btn-ghost" style="padding:4px 8px;" id="btn-close-pvp-log">${iconHtml('x', 14)}</button>
            </div>
            <div class="left-log-body">
              ${logsArr.map((l, idx) => `<div class="left-log-item ${idx === 0 ? 'is-latest' : ''}">${l}</div>`).join('')}
            </div>
          </aside>

          <div class="arena-top-hud">
            <div class="arena-hud-box is-player">
              <div class="arena-avatar-ring tcg-color-${me.domain.color}" data-pvp-inspect-my-dom="1" style="cursor:pointer;">
                ${renderPvpArtHtml(me.domain, 22)}
                <span class="arena-lv-badge font-num">YOU</span>
              </div>
              <div class="arena-hud-meta">
                <div class="arena-hud-name">${me.name}</div>
                <div class="arena-hp-bar">
                  <div class="arena-hp-fill is-blue" style="width:${myHpPct}%;"></div>
                  <span class="font-num">${Math.max(0, me.hp)} / ${me.maxHp}</span>
                </div>
                <div class="arena-mark-line font-num">${iconHtml('sparkles', 12)} Domain Mark <b>${me.marks} / 6</b> &bull; รอบ ${st.turn}</div>
              </div>
            </div>

            <div class="opp-mini-hand-fan" title="การ์ดบนมือคู่ต่อสู้ (${opp.hand.length} ใบ)">
              ${Array.from({ length: oppHandCnt }, (_, k) => `<span class="opp-mini-back" style="--oi:${k - (oppHandCnt - 1) / 2};">${renderPvpCardBackHtml()}</span>`).join('')}
            </div>

            <div class="arena-top-right-wrap">
              <div class="arena-hud-box is-boss ${selectedAttacker ? 'is-targetable' : ''}" id="pvp-opp-domain" style="position:relative; cursor:pointer;" title="${selectedAttacker ? 'แตะเพื่อโจมตี Domain คู่ต่อสู้' : 'แตะเพื่อดูข้อมูลคู่ต่อสู้'}">
                ${selectedAttacker ? `<span class="unit-action-badge is-target" style="top:-9px; left:12px;">${iconHtml('crosshair', 11)} เป้าหมาย</span>` : ''}
                <div class="arena-hud-meta" style="text-align:right;">
                  <div class="arena-hud-name" style="justify-content:flex-end;">${opp.name}</div>
                  <div class="arena-hp-bar">
                    <div class="arena-hp-fill is-red" style="width:${oppHpPct}%;"></div>
                    <span class="font-num">${Math.max(0, opp.hp)} / ${opp.maxHp}</span>
                  </div>
                  <div class="arena-mark-line font-num" style="justify-content:flex-end; color:#fca5a5;">
                    <span>Mark <b>${opp.marks}/6</b> &bull; ATK <b>${opp.atk}</b></span> <button type="button" class="arena-grave-chip" id="btn-pvp-opp-grave">${iconHtml('skull', 10)} สุสาน ${(opp.graveyard || []).length}</button>
                  </div>
                </div>
                <div class="arena-avatar-ring tcg-color-${opp.domain.color}" data-pvp-inspect-opp-dom="1" style="cursor:pointer;">
                  ${renderPvpArtHtml(opp.domain, 22)}
                  <span class="arena-lv-badge is-boss font-num">OPP</span>
                </div>
              </div>
              <button type="button" class="btn-danger-outline" id="pvp-surrender" style="padding:7px 10px;" title="ยอมแพ้">${iconHtml('flag', 14)}</button>
            </div>
          </div>

          ${isMyTurn && st.phase === 'Dice' && !pvpDiceOverlay ? `
            <div class="reaction-banner" style="border-color:#fcd34d; background:linear-gradient(135deg, rgba(245,158,11,0.28), rgba(56,189,248,0.22));">
              ${iconHtml('dices', 17)}
              <span><b>สกิล ${me.domain.name}:</b> ทอยเต๋าเริ่มเทิร์น (1-2 = +1 Mana | 3-5 = +1 Mark | 6 = +2 Marks)</span>
              <button type="button" class="btn-gold" style="padding:5px 14px; font-size:0.78rem;" id="btn-pvp-banner-roll-dice">
                ${iconHtml('dices', 15)} ทอยลูกเต๋าเลย!
              </button>
            </div>
          ` : (pendingSpell ? `
            <div class="spell-target-banner">
              ${iconHtml('wand-sparkles', 16)}
              <span>กำลังใช้ <b>${pendingSpell.card.name}</b> — คลิกเลือก Unit เป้าหมายที่มีกรอบสีม่วงบนกระดาน!</span>
              <button type="button" class="btn-ghost" style="padding:3px 10px; font-size:0.74rem;" id="btn-pvp-cancel-spell">ยกเลิก</button>
            </div>
          ` : '')}

          <div class="arena-center-stage">
            <div class="arena-side-left">
              <div class="arena-phase-banner ${isMyTurn ? (selectedAttacker || pendingSpell ? 'is-targeting' : (st.phase === 'Draw' ? 'is-draw-alert' : '')) : 'is-waiting'}">
                <div class="phase-title">${iconHtml(isMyTurn ? (st.phase === 'Draw' ? 'layers' : (st.phase === 'Battle' ? 'swords' : 'wand-sparkles')) : 'clock', 14)} ${phaseTitle}</div>
                <div class="phase-sub">${phaseSub}</div>
              </div>
              <div class="arena-piles-col font-num">
                <button type="button" class="arena-deck-pile-btn ${isMyTurn && st.phase === 'Draw' ? 'is-draw-ready' : ''}" id="btn-pvp-deck-draw" title="${isMyTurn && st.phase === 'Draw' ? 'แตะเพื่อจั่วการ์ด!' : `เด็คคงเหลือ ${me.deck.length} ใบ`}">
                  ${isMyTurn && st.phase === 'Draw' ? `<span class="draw-tap-pill">จั่ว!</span>` : ''}
                  <div class="pile-card-stack-real">${renderPvpCardBackHtml()}</div>
                  <span>เด็ค <b>${me.deck.length}</b></span>
                </button>
                <div class="arena-pile-box is-clickable" id="btn-pvp-my-grave" title="คลิกดูสุสานการ์ด">
                  <span style="color:#94a3b8;">${iconHtml('skull', 16)}</span>
                  <span>สุสาน <b>${(me.graveyard || []).length}</b></span>
                </div>
              </div>
              <button type="button" class="arena-left-log-btn ${isLogOpen ? 'active' : ''}" id="btn-toggle-pvp-log">
                ${iconHtml('history', 14)}
                <span>ประวัติ (${logsArr.length})</span>
              </button>
            </div>

            <div class="arena-battle-mat">
              <div class="arena-mat-row is-opp-mat">
                <div class="arena-units-5">
                  ${Array.from({ length: 5 }, (_, i) => renderPvpUnitSlot(opp.field[i], i, true)).join('')}
                </div>
                <div class="arena-field-slot ${opp.fieldCard ? 'has-card' : ''}" id="btn-pvp-opp-field" style="cursor:${opp.fieldCard ? 'pointer' : 'default'};">
                  <span class="field-slot-tag">Field</span>
                  ${opp.fieldCard ? `<div class="arena-field-card">${renderPvpArtHtml(opp.fieldCard, 16)}</div>` : `<span class="field-slot-empty">ว่าง</span>`}
                </div>
              </div>

              <div class="arena-mat-row is-my-mat">
                <div class="arena-units-5">
                  ${Array.from({ length: 5 }, (_, i) => renderPvpUnitSlot(me.field[i], i, false)).join('')}
                </div>
                <div class="arena-field-slot ${me.fieldCard ? 'has-card' : ''}" id="btn-pvp-my-field" style="cursor:${me.fieldCard ? 'pointer' : 'default'};">
                  <span class="field-slot-tag">Field</span>
                  ${me.fieldCard ? `<div class="arena-field-card">${renderPvpArtHtml(me.fieldCard, 16)}</div>` : `<span class="field-slot-empty">ว่าง</span>`}
                </div>
              </div>
            </div>

            <div class="arena-side-right">
              ${selectedAttacker ? `
                <button type="button" class="btn-ghost arena-theme-btn" id="pvp-cancel-atk">
                  ${iconHtml('rotate-ccw', 15)} <span>ยกเลิกเป้า</span>
                </button>
              ` : ''}
              ${isMyTurn && st.phase === 'Dice' ? `
                <button type="button" class="btn-gold arena-theme-btn" id="btn-pvp-side-roll-dice">
                  ${iconHtml('dices', 15)} <span>ทอยลูกเต๋า</span>
                </button>
              ` : ''}
              ${isMyTurn && st.phase === 'Draw' ? `
                <button type="button" class="btn-arcane arena-theme-btn" id="pvp-side-draw">
                  ${iconHtml('layers', 15)} <span>จั่วการ์ด</span>
                </button>
              ` : ''}
              ${isMyTurn && st.phase === 'Main' && !pendingSpell ? `
                <button type="button" class="btn-arcane arena-theme-btn" id="pvp-to-battle">
                  ${iconHtml('swords', 15)} <span>เข้า Battle</span>
                </button>
              ` : ''}
              ${isMyTurn && (st.phase === 'Main' || st.phase === 'Battle') && !pendingSpell ? `
                <button type="button" class="btn-gold arena-theme-btn" id="pvp-end-turn">
                  ${iconHtml('skip-forward', 15)} <span>จบเทิร์น</span>
                </button>
              ` : (!isMyTurn ? `<div class="badge-arcane badge-violet" style="padding:8px 10px;">รอคู่ต่อสู้...</div>` : '')}
            </div>
          </div>

          <div class="arena-bottom-hud">
            <div class="arena-bottom-left-col">
              <div class="arena-mana-widget font-num">
                <div class="mana-widget-top">
                  <span class="mana-gem-badge">${iconHtml('gem', 14)} MANA</span>
                  <strong class="mana-big-num">${me.mana}<span>/15</span></strong>
                </div>
                <div class="mana-bar-track"><div class="mana-bar-fill" style="width:${manaPct}%;"></div></div>
              </div>

              <div class="arena-hud-box is-player-bottom ${canAttackPhase && !me.domainAttacked ? 'is-ready' : ''} ${selectedAttacker?.type === 'domain' ? 'is-selected' : ''}" id="pvp-my-domain">
                <div class="arena-avatar-ring tcg-color-${me.domain.color}">
                  ${renderPvpArtHtml(me.domain, 20)}
                  <span class="arena-lv-badge font-num">ATK ${me.atk}</span>
                </div>
                <div class="arena-hud-meta">
                  <div class="arena-hud-name">${me.domain.name}</div>
                  <div style="font-size:0.65rem; color:${canAttackPhase && !me.domainAttacked ? '#fcd34d' : '#94a3b8'};">
                    ${canAttackPhase && !me.domainAttacked ? 'แตะสั่ง Domain โจมตี' : 'Domain Character'}
                  </div>
                </div>
              </div>
            </div>

            <div class="arena-hand-fan-wrap">
              <button type="button" class="hand-scroll-btn is-left" id="btn-pvp-hand-left" aria-label="เลื่อนซ้าย" style="display:none;">${iconHtml('chevron-left', 16)}</button>
              <div class="battle-hand-fan is-compact" id="pvp-hand-scroll">
                ${me.hand.map((c, idx) => {
                  const offset = idx - midIdx;
                  const angle = (offset * 3.8).toFixed(2);
                  const lift = (Math.abs(offset) * 3.2).toFixed(1);
                  const playable = isMyTurn && st.phase === 'Main' && !pendingSpell && c.mana_cost <= me.mana;
                  const cardDesc = c.description && c.description !== '-' ? c.description : (c.spell_timing || c.card_type);
                  return `
                    <div class="battle-hand-fan-card tcg-color-${c.color} ${playable ? 'is-playable' : (isMyTurn && st.phase === 'Main' ? 'is-dimmed' : '')}"
                         style="--fan-angle:${angle}deg; --fan-lift:${lift}px;"
                         data-pvp-play="${idx}">
                      <button type="button" class="card-inspect-btn" data-pvp-inspect-hand="${idx}" title="ดูรายละเอียดเต็ม">${iconHtml('eye', 11)}</button>
                      <div class="hand-fan-head">
                        <span class="tcg-mana-orb">${c.mana_cost}</span>
                        <span class="hand-fan-title">${c.name}</span>
                      </div>
                      <div class="hand-fan-art">${renderPvpArtHtml(c, 22)}</div>
                      <div class="hand-fan-desc">${cardDesc}</div>
                      <div class="font-num hand-fan-sub">
                        ${c.card_type === 'Unit' ? `<span style="color:#fcd34d;">ATK ${c.atk}</span> · <span style="color:#6ee7b7;">HP ${c.hp}</span>` : `<span>${c.spell_timing || c.card_type}</span>`}
                      </div>
                    </div>
                  `;
                }).join('') || '<div style="color:var(--text-muted); font-size:0.8rem;">ไม่มีการ์ดบนมือ</div>'}
              </div>
              <button type="button" class="hand-scroll-btn is-right" id="btn-pvp-hand-right" aria-label="เลื่อนขวา" style="display:none;">${iconHtml('chevron-right', 16)}</button>
            </div>

            <div class="arena-hand-counter font-num">
              ${iconHtml('layers', 18)}
              <b>${me.hand.length}/7</b>
            </div>
          </div>
        </div>
      `;
      refreshIcons();

      const pvpHandEl = document.getElementById('pvp-hand-scroll');
      const pvpLeftBtn = document.getElementById('btn-pvp-hand-left');
      const pvpRightBtn = document.getElementById('btn-pvp-hand-right');
      if (pvpHandEl && pvpLeftBtn && pvpRightBtn) {
        const syncPvpHandArrows = () => {
          const hasOverflow = pvpHandEl.scrollWidth > pvpHandEl.clientWidth + 6;
          pvpLeftBtn.style.display = hasOverflow && pvpHandEl.scrollLeft > 4 ? 'flex' : 'none';
          pvpRightBtn.style.display = hasOverflow && pvpHandEl.scrollLeft < (pvpHandEl.scrollWidth - pvpHandEl.clientWidth - 4) ? 'flex' : 'none';
        };
        pvpHandEl.addEventListener('wheel', (e) => {
          if (pvpHandEl.scrollWidth > pvpHandEl.clientWidth + 6 && Math.abs(e.deltaY) > 0) {
            e.preventDefault();
            pvpHandEl.scrollLeft += e.deltaY;
          }
        }, { passive: false });
        pvpHandEl.addEventListener('scroll', syncPvpHandArrows);
        pvpLeftBtn.onclick = () => pvpHandEl.scrollBy({ left: -240, behavior: 'smooth' });
        pvpRightBtn.onclick = () => pvpHandEl.scrollBy({ left: 240, behavior: 'smooth' });
        setTimeout(syncPvpHandArrows, 40);
      }

      const drawerEl = document.getElementById('pvp-left-log-drawer');
      const logBtnEl = document.getElementById('btn-toggle-pvp-log');
      const syncLogDrawer = (open) => {
        isLogOpen = open;
        drawerEl?.classList.toggle('open', open);
        logBtnEl?.classList.toggle('active', open);
      };
      logBtnEl.onclick = () => syncLogDrawer(!isLogOpen);
      document.getElementById('btn-close-pvp-log').onclick = () => syncLogDrawer(false);
      document.getElementById('btn-pvp-my-grave').onclick = () => openPvpGraveyardModal(me.graveyard || [], opp.graveyard || [], opp.name, 'my');
      document.getElementById('btn-pvp-opp-grave').onclick = (e) => {
        e.stopPropagation();
        openPvpGraveyardModal(me.graveyard || [], opp.graveyard || [], opp.name, 'opp');
      };

      containerEl.querySelectorAll('[data-pvp-inspect-hand]').forEach((b) => {
        b.onclick = (e) => { e.stopPropagation(); openPvpCardInspect(me.hand[Number(b.dataset.pvpInspectHand)]); };
      });
      containerEl.querySelectorAll('[data-pvp-inspect-my-u]').forEach((b) => {
        b.onclick = (e) => { e.stopPropagation(); openPvpCardInspect(me.field[Number(b.dataset.pvpInspectMyU)]); };
      });
      containerEl.querySelectorAll('[data-pvp-inspect-opp-u]').forEach((b) => {
        b.onclick = (e) => { e.stopPropagation(); openPvpCardInspect(opp.field[Number(b.dataset.pvpInspectOppU)]); };
      });
      containerEl.querySelector('[data-pvp-inspect-my-dom]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        openPvpCardInspect({ ...me.domain, curAtk: me.atk, curHp: me.hp });
      });
      containerEl.querySelector('[data-pvp-inspect-opp-dom]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        openPvpCardInspect({ ...opp.domain, curAtk: opp.atk, curHp: opp.hp });
      });
      if (me.fieldCard) {
        document.getElementById('btn-pvp-my-field')?.addEventListener('click', (e) => { e.stopPropagation(); openPvpCardInspect(me.fieldCard); });
      }
      if (opp.fieldCard) {
        document.getElementById('btn-pvp-opp-field')?.addEventListener('click', (e) => { e.stopPropagation(); openPvpCardInspect(opp.fieldCard); });
      }
      if (isMyTurn && st.phase === 'Dice') {
        const triggerPvpDiceRoll = async () => {
          if (isRollingPvpDice) return;
          isRollingPvpDice = true;
          pendingFinishedRoom = null;
          const pipLayouts = {
            1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]
          };
          const buildPips = (v) => Array.from({ length: 9 }, (_, i) =>
            (pipLayouts[v] || [4]).includes(i) ? '<span class="dice-pip"></span>' : '<span></span>'
          ).join('');

          pvpDiceOverlay = {
            rolling: true,
            value: 1,
            tone: '',
            title: `${me.domain.name} กำลังทอยลูกเต๋า...`,
            sub: 'ลุ้น 1-2 (+1 Mana) / 3-5 (+1 Mark) / 6 (+2 Marks)!'
          };
          renderRoomState(currentRoom);

          const rollTimer = setInterval(() => {
            const cube = document.getElementById('pvp-dice-cube');
            if (cube) cube.innerHTML = buildPips(Math.floor(Math.random() * 6) + 1);
          }, 85);

          try {
            const [res] = await Promise.all([
              sendPvpAction(currentRoom.id, 'roll_dice'),
              new Promise((r) => setTimeout(r, 950))
            ]);
            clearInterval(rollTimer);
            const diceVal = Number(res?.dice || 1);
            const addMarks = Number(res?.added_marks || 0);
            pvpDiceOverlay = {
              rolling: false,
              value: diceVal,
              tone: addMarks >= 2 ? 'heal' : (addMarks === 1 ? 'draw' : 'dmg'),
              title: `ทอยได้แต้ม ${diceVal}!`,
              sub: addMarks > 0 ? `ได้รับ +${addMarks} Domain Mark!` : 'ได้แต้มน้อย — รับโบนัส +1 Mana แทน!'
            };
            renderRoomState(currentRoom);
            await new Promise((r) => setTimeout(r, 1350));
          } catch (err) {
            clearInterval(rollTimer);
            Swal.fire('ไม่สามารถทอยลูกเต๋าได้', err.message, 'warning');
          } finally {
            pvpDiceOverlay = null;
            isRollingPvpDice = false;
            if (pendingFinishedRoom) {
              const finRoom = pendingFinishedRoom;
              pendingFinishedRoom = null;
              renderRoomState(finRoom);
            } else {
              const latest = await fetchRoomById(currentRoom.id).catch(() => null);
              if (latest) renderRoomState(latest);
            }
          }
        };
        document.getElementById('btn-pvp-banner-roll-dice')?.addEventListener('click', triggerPvpDiceRoll);
        document.getElementById('btn-pvp-side-roll-dice')?.addEventListener('click', triggerPvpDiceRoll);
      }

      if (isMyTurn && st.phase === 'Draw') {
        document.getElementById('btn-pvp-deck-draw')?.addEventListener('click', () => runPvpMove('draw_card'));
        document.getElementById('pvp-side-draw')?.addEventListener('click', () => runPvpMove('draw_card'));
      }

      if (document.getElementById('btn-pvp-cancel-spell')) {
        document.getElementById('btn-pvp-cancel-spell').onclick = () => { pendingSpell = null; renderRoomState(currentRoom); };
      }

      if (document.getElementById('pvp-cancel-atk')) {
        document.getElementById('pvp-cancel-atk').onclick = () => { selectedAttacker = null; renderRoomState(currentRoom); };
      }

      document.getElementById('pvp-surrender').onclick = async () => {
        const c = await Swal.fire({ icon: 'warning', title: 'ยอมแพ้การดวล PvP?', showCancelButton: true });
        if (c.isConfirmed) await runPvpMove('surrender');
      };

      if (document.getElementById('pvp-to-battle')) {
        document.getElementById('pvp-to-battle').onclick = () => {
          if (st.turn === 1 && st.firstPlayer === myRole) {
            return Swal.fire('กติการอบที่ 1', 'ผู้เล่นคนแรกไม่สามารถโจมตีในเทิร์นที่ 1 ได้ กรุณากดจบเทิร์นครับ', 'info');
          }
          runPvpMove('to_battle');
        };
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

      if (isMyTurn && st.phase === 'Main' && !pendingSpell) {
        containerEl.querySelectorAll('[data-pvp-play]').forEach((el) => {
          el.onclick = async () => {
            const handIdx = Number(el.dataset.pvpPlay);
            const card = me.hand[handIdx];
            if (!card) return;
            if (Number(card.mana_cost) > Number(me.mana)) {
              return Swal.fire('Mana ไม่พอ', `ต้องใช้ ${card.mana_cost} Mana`, 'warning');
            }

            if (card.card_type === 'Unit') {
              let sacrificeIdx = null;
              if (me.field.length >= 5) {
                await Swal.fire({
                  title: 'สนามเต็ม (5/5) — เลือก Unit ส่งลงสุสาน',
                  width: 'min(95vw, 680px)',
                  html: `
                    <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:10px;">
                      เลือก Unit บนสนามของคุณ 1 ใบเพื่อส่งลงสุสาน เปิดพื้นที่อัญเชิญ <b style="color:#2dd4bf;">${card.name}</b>
                    </p>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(112px, 1fr)); gap:8px;" id="pvp-sac-grid">
                      ${me.field.map((u, idx) => `
                        <button type="button" class="grave-mini-card tcg-color-${u.color}" data-sac-idx="${idx}" style="align-items:stretch;">
                          <div style="display:flex; justify-content:space-between; align-items:center;">
                            <span class="tcg-mana-orb" style="width:18px;height:18px;font-size:0.66rem;">${u.mana_cost}</span>
                            <span style="font-size:0.62rem; color:#fca5a5;">ส่งลงสุสาน</span>
                          </div>
                          <div class="grave-mini-art">${renderPvpArtHtml(u, 18)}</div>
                          <div style="font-size:0.74rem; font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${u.name}</div>
                          <div class="font-num" style="font-size:0.68rem; color:#fcd34d; text-align:center;">ATK ${u.curAtk} / HP ${u.curHp}</div>
                        </button>
                      `).join('')}
                    </div>
                  `,
                  showConfirmButton: false,
                  showCancelButton: true,
                  cancelButtonText: 'ยกเลิก',
                  didOpen: () => {
                    refreshIcons();
                    document.querySelectorAll('#pvp-sac-grid [data-sac-idx]').forEach((b) => {
                      b.onclick = () => {
                        sacrificeIdx = Number(b.dataset.sacIdx);
                        Swal.close();
                      };
                    });
                  }
                });
                if (sacrificeIdx === null) return;
              }
              if (card.effect_type === 'damage_enemy_unit' && opp.field.length > 0) {
                pendingSpell = { handIdx, card, targetSide: 'enemy', isUnitSummon: true, sacrificeIdx };
                return renderRoomState(currentRoom);
              }
              return runPvpMove('play_card', { hand_idx: handIdx, sacrifice_idx: sacrificeIdx });
            }

            if (card.card_type === 'Spell') {
              const eff = card.effect_type;
              if (eff === 'buff_unit_atk' || eff === 'buff_unit_hp') {
                if (me.field.length === 0) return Swal.fire('ยังไม่มีเป้าหมาย', 'ต้องมี Unit ของคุณบนสนามอย่างน้อย 1 ตัวก่อนครับ', 'warning');
                pendingSpell = { handIdx, card, targetSide: 'ally' };
                return renderRoomState(currentRoom);
              }
              if (eff === 'damage_enemy_unit') {
                if (opp.field.length === 0) return Swal.fire('ยังไม่มีเป้าหมาย', 'ไม่มี Unit ฝั่งคู่ต่อสู้ให้โจมตีครับ', 'warning');
                pendingSpell = { handIdx, card, targetSide: 'enemy' };
                return renderRoomState(currentRoom);
              }
            }

            return runPvpMove('play_card', { hand_idx: handIdx });
          };
        });
      }

      if (pendingSpell) {
        if (pendingSpell.targetSide === 'ally') {
          containerEl.querySelectorAll('[data-pvp-atk]').forEach((el) => {
            el.onclick = () => {
              const ps = pendingSpell;
              pendingSpell = null;
              runPvpMove('play_card', { hand_idx: ps.handIdx, target_idx: Number(el.dataset.pvpAtk), sacrifice_idx: ps.sacrificeIdx ?? null });
            };
          });
        } else {
          containerEl.querySelectorAll('[data-pvp-hit]').forEach((el) => {
            el.onclick = () => {
              const ps = pendingSpell;
              pendingSpell = null;
              runPvpMove('play_card', { hand_idx: ps.handIdx, target_idx: Number(el.dataset.pvpHit), sacrifice_idx: ps.sacrificeIdx ?? null });
            };
          });
        }
      } else if (canAttackPhase) {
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
      } else {
        document.getElementById('pvp-opp-domain').onclick = () => openPvpCardInspect({ ...opp.domain, curAtk: opp.atk, curHp: opp.hp });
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