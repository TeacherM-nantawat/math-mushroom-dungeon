import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import {
  fetchWaitingRooms, fetchMyActiveRoom, fetchRoomById,
  createPvpRoom, cancelPvpRoom, joinPvpRoom, sendPvpAction,
  subscribePvpRoom, subscribeLobbyRooms
} from '../../services/pvpService.js';
import { CARD_BACK_IMAGE_URL, normalizeCardArtUrl, getCardArtFallbackUrl } from './tcgPackOpener.js';
import { recordTcgMatch, claimPvpMatchReward } from '../../services/tcgService.js';

let activeRoomUnsub = null;
let activeLobbyUnsub = null;
const savedPvpMatchIds = new Set();

function cleanupSubscriptions() {
  if (activeRoomUnsub) { activeRoomUnsub(); activeRoomUnsub = null; }
  if (activeLobbyUnsub) { activeLobbyUnsub(); activeLobbyUnsub = null; }
}

function renderPvpCardBackHtml() {
  const backUrl = normalizeCardArtUrl(CARD_BACK_IMAGE_URL);
  const backFb = getCardArtFallbackUrl(CARD_BACK_IMAGE_URL);
  return `
    <div class="real-card-back">
      ${backUrl
        ? `<img src="${backUrl}" data-fb="${backFb}" referrerpolicy="no-referrer" alt="Card Back"
                onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
           <div class="card-back-css-fallback" style="display:none;">${iconHtml('compass', 16)}</div>`
        : `<div class="card-back-css-fallback">${iconHtml('compass', 16)}</div>`}
    </div>
  `;
}

function renderPvpArtHtml(card, iconSize = 22) {
  const artUrl = normalizeCardArtUrl(card?.art_url);
  const artFb = getCardArtFallbackUrl(card?.art_url);
  const fallbackIcon = card?.card_type === 'Domain Character' ? 'crown' : (card?.card_type === 'Unit' ? 'shield' : 'wand-sparkles');
  if (!artUrl) {
    return `<div class="battle-art-fallback">${iconHtml(fallbackIcon, iconSize)}</div>`;
  }
  return `
    <img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" alt="${String(card.name || '').replace(/"/g, '&quot;')}" loading="lazy"
         onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
    <div class="battle-art-fallback" style="display:none;">${iconHtml(fallbackIcon, iconSize)}</div>
  `;
}

function openPvpCardInspect(card) {
  if (!card) return;
  const isUnitOrDomain = card.card_type === 'Unit' || card.card_type === 'Domain Character';
  const curAtk = card.curAtk ?? card.atk ?? 0;
  const curHp = card.curHp ?? card.hp ?? 0;
  Swal.fire({
    html: `
      <div class="tcg-card-frame tcg-color-${card.color} rarity-glow-${card.rarity || 'R'}" style="max-width:265px; margin:0 auto; text-align:left;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="tcg-rarity-badge tcg-rarity-${card.rarity || 'C'}">${card.rarity || 'C'}</span>
          ${card.card_type !== 'Domain Character' ? `<span class="tcg-mana-orb">${card.mana_cost}</span>` : `<span class="badge-arcane badge-gold" style="font-size:0.65rem;">DOMAIN</span>`}
        </div>
        <div class="inspect-art-box">${renderPvpArtHtml(card, 40)}</div>
        <div>
          <b style="color:#fff; font-size:0.95rem;">${card.name}</b>
          <div style="font-size:0.7rem; color:var(--text-secondary);">${card.card_type} &bull; ${card.color}</div>
        </div>
        ${isUnitOrDomain ? `
          <div class="font-num" style="display:flex; justify-content:space-between; background:rgba(7,10,16,0.85); padding:5px 10px; border-radius:8px; font-size:0.82rem;">
            <span style="color:#f59e0b;">ATK <b>${curAtk}</b></span>
            <span style="color:#10b981;">HP <b>${curHp}</b></span>
          </div>
        ` : `<div style="font-size:0.72rem; color:#38bdf8;">${card.spell_timing || card.card_type}</div>`}
        <div style="font-size:0.76rem; color:var(--text-secondary); line-height:1.4;">
          ${card.domain_victory_text ? `<b style="color:#fcd34d;">Domain Victory:</b> ${card.domain_victory_text}` : (card.description || '-')}
        </div>
      </div>
    `,
    showConfirmButton: true,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => refreshIcons()
  });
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
              ใช้เด็คสู้กันตรงๆ (ไม่มีบัฟคลาส) &bull; ผู้ชนะรับ <b>+2,500 MTC & +100 EXP</b> | ผู้แพ้รับ <b>+500 MTC & +30 EXP</b> (+2 ความสุข)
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

      // 2. จบเกมแล้ว -> รับ MTC + ความสุข + บันทึกประวัติ
      if (room.status === 'finished') {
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
      const canAttackPhase = isMyTurn && st.phase === 'Battle' && !(st.turn === 1 && st.firstPlayer === myRole);
      const oppHpPct = Math.max(0, Math.min(100, (opp.hp / (opp.maxHp || 1)) * 100));
      const myHpPct = Math.max(0, Math.min(100, (me.hp / (me.maxHp || 1)) * 100));
      const manaPct = Math.max(0, Math.min(100, (me.mana / 15) * 100));
      const oppHandCnt = Math.min(7, opp.hand.length);
      const midIdx = (me.hand.length - 1) / 2;
      const logsArr = st.logs || [];

      const phaseTitle = isMyTurn ? `${st.phase} Phase` : `รอเทิร์น ${opp.name}`;
      const phaseSub = isMyTurn
        ? (selectedAttacker ? 'เลือกเป้าหมายฝั่งตรงข้ามเพื่อโจมตี' : (st.phase === 'Main' ? 'เลือกการ์ดลงสนาม หรือกดเข้า Battle' : (canAttackPhase ? 'แตะการ์ดขอบทองแล้วแตะเป้าหมาย' : 'รอบ 1 คนเริ่มก่อนยังไม่สามารถตีได้')))
        : `รอบที่ ${st.turn} • กรุณารอคู่ต่อสู้`;

      const renderPvpUnitSlot = (u, i, isOppSide) => {
        if (!u) return `<div class="arena-slot-empty"><span>ว่าง</span></div>`;
        const descSnippet = u.description && u.description !== '-' ? u.description : '';
        if (isOppSide) {
          const isTarget = Boolean(selectedAttacker);
          return `
            <div class="arena-unit-card tcg-color-${u.color} ${isTarget ? 'is-targetable' : ''}" data-pvp-hit="${i}">
              <button type="button" class="card-inspect-btn" data-pvp-inspect-opp-u="${i}" title="ดูการ์ด">${iconHtml('eye', 11)}</button>
              ${isTarget ? `<span class="unit-action-badge is-target">${iconHtml('crosshair', 11)} เป้าหมาย</span>` : ''}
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
        return `
          <div class="arena-unit-card tcg-color-${u.color} ${ready ? 'is-ready' : ''} ${isSel ? 'is-selected' : ''}" data-pvp-atk="${i}">
            <button type="button" class="card-inspect-btn" data-pvp-inspect-my-u="${i}" title="ดูการ์ด">${iconHtml('eye', 11)}</button>
            ${ready && !selectedAttacker ? `<span class="unit-action-badge is-sword">${iconHtml('swords', 11)} โจมตี</span>` : ''}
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

      containerEl.innerHTML = `
        <div class="arena-landscape-board fade-in">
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
                    Mark <b>${opp.marks}/6</b> &bull; ATK <b>${opp.atk}</b>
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

          <div class="arena-center-stage">
            <div class="arena-side-left">
              <div class="arena-phase-banner ${isMyTurn ? (selectedAttacker ? 'is-targeting' : '') : 'is-waiting'}">
                <div class="phase-title">${iconHtml(isMyTurn ? 'swords' : 'clock', 14)} ${phaseTitle}</div>
                <div class="phase-sub">${phaseSub}</div>
              </div>
              <div class="arena-piles-col font-num">
                <div class="arena-deck-pile-btn">
                  <div class="pile-card-stack-real">${renderPvpCardBackHtml()}</div>
                  <span>เด็ค <b>${me.deck.length}</b></span>
                </div>
                <div class="arena-pile-box">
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
              ${isMyTurn && st.phase === 'Main' ? `
                <button type="button" class="btn-arcane arena-theme-btn" id="pvp-to-battle">
                  ${iconHtml('swords', 15)} <span>เข้า Battle</span>
                </button>
              ` : ''}
              ${isMyTurn ? `
                <button type="button" class="btn-gold arena-theme-btn" id="pvp-end-turn">
                  ${iconHtml('skip-forward', 15)} <span>จบเทิร์น</span>
                </button>
              ` : `<div class="badge-arcane badge-violet" style="padding:8px 10px;">รอคู่ต่อสู้...</div>`}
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
              <div class="battle-hand-fan is-compact">
                ${me.hand.map((c, idx) => {
                  const offset = idx - midIdx;
                  const angle = (offset * 3.8).toFixed(2);
                  const lift = (Math.abs(offset) * 3.2).toFixed(1);
                  const playable = isMyTurn && st.phase === 'Main' && c.mana_cost <= me.mana;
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
            </div>

            <div class="arena-hand-counter font-num">
              ${iconHtml('layers', 18)}
              <b>${me.hand.length}/7</b>
            </div>
          </div>
        </div>
      `;
      refreshIcons();

      const drawerEl = document.getElementById('pvp-left-log-drawer');
      const logBtnEl = document.getElementById('btn-toggle-pvp-log');
      const syncLogDrawer = (open) => {
        isLogOpen = open;
        drawerEl?.classList.toggle('open', open);
        logBtnEl?.classList.toggle('active', open);
      };
      logBtnEl.onclick = () => syncLogDrawer(!isLogOpen);
      document.getElementById('btn-close-pvp-log').onclick = () => syncLogDrawer(false);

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
      if (document.getElementById('pvp-cancel-atk')) {
        document.getElementById('pvp-cancel-atk').onclick = () => { selectedAttacker = null; renderRoomState(currentRoom); };
      }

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