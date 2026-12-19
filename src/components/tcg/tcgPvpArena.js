import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { onSessionReset } from '../../services/authService.js';
import {
  fetchServerTimeOffsetMs, fetchWaitingRooms, fetchMyActiveRoom, fetchRoomById, fetchPvpBalances,
  createPvpRoom, cancelPvpRoom, joinPvpRoom, sendPvpAction, claimPvpAfkVictory,
  subscribePvpRoom, subscribeLobbyRooms, subscribePvpFx
} from '../../services/pvpService.js';
import {
  openSharedGraveyardModal,
  promptSharedDiscardModal,
  promptSharedSacrificeModal,
  renderSharedDiceOverlayHtml,
  bindHandScrollControls,
  preloadTcgDeckImages
} from './tcgBoardUtils.js';

const PVP_ENTRY_MTC = 1000;
const PVP_ENTRY_ENERGY = 2;
import {
  renderTcgCardBackHtml as renderPvpCardBackHtml,
  renderTcgArtHtml as renderPvpArtHtml,
  openTcgCardInspectModal,
  normalizeCardArtUrl,
  getCardArtFallbackUrl
} from './tcgPackOpener.js';
import { COIN_HEADS_IMAGE_URL, COIN_TAILS_IMAGE_URL } from './tcgDungeonBattle.js';
import { claimPvpMatchReward } from '../../services/tcgService.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { copyTextSafe } from '../../lib/clipboardUtils.js';
import { withLoader } from '../../lib/uiHelpers.js';
import { playSfx, setBgmTrack } from '../../lib/soundFx.js';

let activeRoomUnsub = null;
let activeLobbyUnsub = null;
let activeFxUnsub = null;
let activeRoomPoller = null;
let activeTurnTimerInterval = null;
let activeSessionTimerCleanup = null;
const savedPvpMatchIds = new Set();

const openPvpCardInspect = (card) => openTcgCardInspectModal(card, '265px');

const openPvpGraveyardModal = (myGrave = [], oppGrave = [], oppName = 'คู่ต่อสู้', initialTab = 'my') =>
  openSharedGraveyardModal(myGrave, oppGrave, oppName, initialTab, 'สุสานการ์ด PvP (Graveyard)');

function cleanupSubscriptions() {
  if (activeRoomUnsub) { activeRoomUnsub(); activeRoomUnsub = null; }
  if (activeLobbyUnsub) { activeLobbyUnsub(); activeLobbyUnsub = null; }
  if (activeFxUnsub) { activeFxUnsub(); activeFxUnsub = null; }
  if (activeRoomPoller) { clearInterval(activeRoomPoller); activeRoomPoller = null; }
  if (activeTurnTimerInterval) { clearInterval(activeTurnTimerInterval); activeTurnTimerInterval = null; }
  if (activeSessionTimerCleanup) { activeSessionTimerCleanup(); activeSessionTimerCleanup = null; }
}

onSessionReset(() => {
  cleanupSubscriptions();
  savedPvpMatchIds.clear();
});

export async function renderTcgPvpPane(containerEl, { profile, bundle, onReload }) {
  cleanupSubscriptions();
  const { tcgProfile, decks } = bundle;
  const activeDeck = decks.find((d) => d.id === tcgProfile.active_deck_id) || decks[0] || null;
  const hasValidDeck = Boolean(activeDeck && activeDeck.is_valid);
  let sessionNonce = 0;
  let currentMode = 'init'; // 'init' | 'lobby' | 'joining' | 'room'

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
    document.body.classList.remove('tcg-in-battle');
    setBgmTrack('mathworld');
    currentMode = 'lobby';
    const myNonce = ++sessionNonce;
    cleanupSubscriptions();
    if (!document.body.contains(containerEl)) return;

    const [waitingRooms, balances] = await Promise.all([
      fetchWaitingRooms(),
      fetchPvpBalances(profile.id)
    ]);
    if (myNonce !== sessionNonce || currentMode !== 'lobby' || !document.body.contains(containerEl)) return;

    const myMtc = Number(balances.mtc || 0);
    const myEnergy = Number(balances.energy || 0);
    const enoughMtc = myMtc >= PVP_ENTRY_MTC;
    const enoughEnergy = myEnergy >= PVP_ENTRY_ENERGY;
    const canEnterPvp = hasValidDeck && enoughMtc && enoughEnergy;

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
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px; font-size:0.76rem;" class="font-num">
              <span class="badge-arcane badge-gold">ค่าสร้าง/เข้าห้อง: ${PVP_ENTRY_MTC.toLocaleString()} MTC + ${PVP_ENTRY_ENERGY} พลังงาน (คืนเต็มจำนวนหากยกเลิกก่อนเริ่ม)</span>
              <span class="badge-arcane ${enoughMtc ? 'badge-cyan' : 'badge-danger'}">ของคุณ: ${myMtc.toLocaleString()} MTC</span>
              <span class="badge-arcane ${enoughEnergy ? 'badge-cyan' : 'badge-danger'}">พลังงาน: ${myEnergy}</span>
            </div>
          </div>
          <button class="btn-gold" id="btn-pvp-create" ${!canEnterPvp ? 'disabled' : ''}>
            ${iconHtml('plus-circle', 16)} สร้างห้องท้าดวล (${PVP_ENTRY_MTC.toLocaleString()} MTC · ${PVP_ENTRY_ENERGY}⚡)
          </button>
        </div>

        ${!hasValidDeck ? `
          <div class="dungeon-panel" style="border-color:rgba(239,68,68,0.45); color:#fca5a5; text-align:center;">
            กรุณารับ Starter Deck ฟรี หรือจัดเด็ค 40 ใบให้เรียบร้อยก่อนเข้าดวล PvP ครับ
          </div>
        ` : (!canEnterPvp ? `
          <div class="dungeon-panel" style="border-color:rgba(245,158,11,0.45); color:#fde047; text-align:center;">
            ${!enoughMtc ? `แมตคอยไม่พอ (ต้องมีอย่างน้อย ${PVP_ENTRY_MTC.toLocaleString()} MTC)` : `พลังงานไม่พอ (ต้องมีอย่างน้อย ${PVP_ENTRY_ENERGY} พลังงาน)`}
          </div>
        ` : '')}

        <div class="dungeon-panel">
          <h4 style="color:var(--spore-cyan); margin-bottom:10px;">เข้าร่วมด้วยรหัสห้อง / ห้องส่วนตัว (Room Code)</h4>
          <div style="display:flex; gap:8px; flex-wrap:wrap; max-width:560px;">
            <input type="text" id="pvp-join-code" class="dungeon-input font-num" placeholder="รหัสห้อง เช่น DUEL-A1B2" style="flex:1.4; min-width:160px; text-transform:uppercase;" />
            <input type="password" id="pvp-join-pass" class="dungeon-input font-num" placeholder="รหัสผ่านห้อง (ถ้ามี)" style="flex:1; min-width:140px;" />
            <button class="btn-arcane" id="btn-pvp-join-code" style="flex-shrink:0;" ${!canEnterPvp ? 'disabled' : ''}>เข้าร่วม</button>
          </div>
        </div>

        <div class="dungeon-panel">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h4 style="color:#fff;">ห้องที่เปิดรอคู่ต่อสู้ขณะนี้ (${waitingRooms.filter((r) => !r.is_private || r.host_id === profile.id).length})</h4>
            <span class="badge-arcane badge-cyan">Live Sync</span>
          </div>
          <div style="display:grid; gap:10px;">
            ${(() => {
              const visibleRooms = waitingRooms.filter((r) => !r.is_private || r.host_id === profile.id);
              if (visibleRooms.length === 0) {
                return '<p style="text-align:center; color:var(--text-muted); padding:16px;">ยังไม่มีห้องสาธารณะที่เปิดรอ กด "สร้างห้องท้าดวล" ด้านบนได้เลย!</p>';
              }
              return visibleRooms.map((r) => `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:rgba(7,10,16,0.65); border:1px solid ${r.is_locked ? 'rgba(245,158,11,0.45)' : 'var(--border-arcane)'}; border-radius:12px; padding:12px 14px;">
                  <div>
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                      <b class="font-num" style="color:var(--arcane-gold-light); font-size:1rem;">${r.room_code}</b>
                      ${r.is_locked ? `<span class="badge-arcane badge-gold" style="font-size:0.65rem;">${iconHtml('lock', 11)} ล็อกรหัสผ่าน</span>` : ''}
                      ${r.is_private ? `<span class="badge-arcane badge-violet" style="font-size:0.65rem;">ห้องส่วนตัว</span>` : ''}
                    </div>
                    <div style="font-size:0.78rem; color:var(--text-secondary);">ผู้สร้างห้อง: <b>${escapeHtml(r.game_state?.hostName || 'นักผจญภัย')}</b></div>
                  </div>
                  <button class="btn-arcane" style="padding:7px 14px; font-size:0.8rem;" ${!canEnterPvp || r.host_id === profile.id ? 'disabled' : ''} data-join-code="${r.room_code}" data-locked="${Boolean(r.is_locked)}">
                    ${r.host_id === profile.id ? 'ห้องของคุณ' : (r.is_locked ? `${iconHtml('key-round', 13)} ใส่รหัสเพื่อท้าดวล` : `ท้าดวลเลย! (${PVP_ENTRY_MTC.toLocaleString()} MTC · ${PVP_ENTRY_ENERGY}⚡)`)}
                  </button>
                </div>
              `).join('');
            })()}
          </div>
        </div>
      </div>
    `;
    refreshIcons();

    activeLobbyUnsub = subscribeLobbyRooms(() => {
      if (currentMode !== 'lobby') return;
      if (document.body.contains(containerEl)) renderLobby();
      else cleanupSubscriptions();
    });

    document.getElementById('btn-pvp-create').onclick = async () => {
      const conf = await Swal.fire({
        title: 'สร้างห้องท้าดวล PvP',
        width: 'min(94vw, 460px)',
        html: `
          <div style="text-align:left; font-size:0.82rem; display:grid; gap:10px;">
            <div style="text-align:center;">
              ใช้ค่าสร้างห้อง <b style="color:#2dd4bf;">${PVP_ENTRY_MTC.toLocaleString()} MTC</b> และ <b style="color:#f59e0b;">${PVP_ENTRY_ENERGY} พลังงาน</b><br>
              <span style="font-size:0.74rem; color:#94a3b8;">(หากยกเลิกห้องก่อนมีคู่ต่อสู้เข้ามา ระบบจะคืนให้ครบ 100%)</span>
            </div>
            <label style="display:flex; align-items:center; gap:8px; background:rgba(7,10,16,0.7); padding:9px 12px; border-radius:10px; border:1px solid var(--border-arcane); cursor:pointer;">
              <input type="checkbox" id="pvp-create-private" style="width:17px; height:17px; accent-color:#8b5cf6;" />
              <span><b>สร้างเป็นห้องส่วนตัว</b> (ซ่อนจากล็อบบี้ ส่ง Room Code ให้เพื่อนเข้า)</span>
            </label>
            <div>
              <label style="color:var(--arcane-gold-light); display:block; margin-bottom:4px;">ตั้งรหัสผ่านเข้าห้อง (ไม่บังคับ — เว้นว่างได้)</label>
              <input type="text" id="pvp-create-pass" class="dungeon-input font-num" maxlength="16" placeholder="เช่น 1234 หรือ FRIEND" />
            </div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'ยืนยันสร้างห้อง',
        confirmButtonColor: '#f59e0b',
        preConfirm: () => ({
          isPrivate: document.getElementById('pvp-create-private').checked,
          passcode: document.getElementById('pvp-create-pass').value.trim()
        })
      });
      if (!conf.isConfirmed) return;

      currentMode = 'joining';
      ++sessionNonce;
      cleanupSubscriptions();
      try {
        const room = await withLoader(async () => {
          const res = await createPvpRoom(conf.value);
          return await fetchRoomById(res.room_id);
        });
        if (room) enterRoomSession(room);
        else await renderLobby();
      } catch (err) {
        await Swal.fire('สร้างห้องไม่สำเร็จ', err.message, 'error');
        renderLobby();
      }
    };

    const doJoin = async (code, presetPass = '', needsPassPrompt = false) => {
      if (!code) return Swal.fire('แจ้งเตือน', 'กรุณากรอกรหัสห้อง', 'warning');
      const conf = await Swal.fire({
        title: `เข้าร่วมดวลห้อง ${code.toUpperCase()}`,
        html: `
          <div style="font-size:0.84rem; display:grid; gap:10px;">
            <div>ใช้ค่าเข้าร่วม <b style="color:#2dd4bf;">${PVP_ENTRY_MTC.toLocaleString()} MTC</b> และ <b style="color:#f59e0b;">${PVP_ENTRY_ENERGY} พลังงาน</b></div>
            ${needsPassPrompt ? `
              <div style="text-align:left;">
                <label style="font-size:0.78rem; color:#fcd34d; display:block; margin-bottom:4px;">ห้องนี้ตั้งรหัสผ่านไว้ กรุณากรอกรหัสผ่าน:</label>
                <input type="password" id="pvp-modal-pass" class="dungeon-input font-num" placeholder="รหัสผ่านห้อง..." value="${escapeAttr(presetPass)}" />
              </div>
            ` : `<input type="hidden" id="pvp-modal-pass" value="${escapeAttr(presetPass)}" />`}
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'ยืนยันเข้าร่วมดวล!',
        confirmButtonColor: '#2dd4bf',
        preConfirm: () => {
          const passVal = document.getElementById('pvp-modal-pass')?.value?.trim() || '';
          if (needsPassPrompt && !passVal) {
            Swal.showValidationMessage('กรุณากรอกรหัสผ่านเข้าห้อง');
            return false;
          }
          return passVal;
        }
      });
      if (!conf.isConfirmed) return;

      currentMode = 'joining';
      ++sessionNonce;
      cleanupSubscriptions();
      try {
        const room = await withLoader(async () => {
          const res = await joinPvpRoom(code, conf.value);
          return await fetchRoomById(res.room_id);
        });
        if (room) enterRoomSession(room);
        else await renderLobby();
      } catch (err) {
        await Swal.fire('เข้าห้องไม่สำเร็จ', err.message, 'error');
        renderLobby();
      }
    };

    document.getElementById('btn-pvp-join-code').onclick = () => doJoin(
      document.getElementById('pvp-join-code').value.trim(),
      document.getElementById('pvp-join-pass').value.trim(),
      false
    );
    containerEl.querySelectorAll('[data-join-code]').forEach((b) => {
      b.onclick = () => doJoin(b.dataset.joinCode, '', b.dataset.locked === 'true');
    });
  }

  // ==========================================================================
  // จัดการ Session ห้องดวล Real-time (Waiting -> Coin Toss -> Mulligan -> Playing -> Finished)
  // ==========================================================================
  function enterRoomSession(initialRoom) {
    currentMode = 'room';
    const myRoomNonce = ++sessionNonce;
    cleanupSubscriptions();
    const isSessionStale = () => myRoomNonce !== sessionNonce || currentMode !== 'room' || !document.body.contains(containerEl);
    let currentRoom = initialRoom;
    let selectedAttacker = null; // { type: 'domain'|'unit', idx }
    let pendingSpell = null; // { handIdx, card, targetSide: 'ally'|'enemy', isUnitSummon?: boolean, sacrificeIdx?: number }
    let pvpDiceOverlay = null;
    let isRollingPvpDice = false;
    let pendingFinishedRoom = null;
    let mulliganSelected = new Set();
    let isLogOpen = false;
    let serverClockOffsetMs = 0;
    const getServerNowMs = () => Date.now() + serverClockOffsetMs;

    fetchServerTimeOffsetMs().then((offset) => {
      serverClockOffsetMs = offset;
    });

    const pHost = initialRoom.game_state?.players?.host;
    const pGuest = initialRoom.game_state?.players?.guest;
    preloadTcgDeckImages([
      pHost?.domain, ...(pHost?.deck || []), ...(pHost?.hand || []), ...(pHost?.field || []),
      pGuest?.domain, ...(pGuest?.deck || []), ...(pGuest?.hand || []), ...(pGuest?.field || [])
    ]);

    const coinStorageKey = `pvp_coin_done_${initialRoom.id}`;
    let coinState = {
      status: sessionStorage.getItem(coinStorageKey) === '1' ? 'done' : 'choosing', // 'choosing' | 'spinning' | 'landed' | 'done'
      picked: null,
      outcome: null,
      chooserName: '',
      firstPlayerName: '',
      spinFace: 'heads',
      showSkipBtn: false
    };
    let lastCoinPayload = null;
    let coinFlipTimer = null;
    let coinWaitTimer = null;
    let oppDiceRollTimer = null;
    let fxChannel = null;
    activeSessionTimerCleanup = () => {
      if (coinFlipTimer) { clearInterval(coinFlipTimer); coinFlipTimer = null; }
      if (coinWaitTimer) { clearTimeout(coinWaitTimer); coinWaitTimer = null; }
      if (oppDiceRollTimer) { clearInterval(oppDiceRollTimer); oppDiceRollTimer = null; }
    };

    const pipLayouts = {
      1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]
    };
    const buildDicePips = (v) => Array.from({ length: 9 }, (_, i) =>
      (pipLayouts[v] || [4]).includes(i) ? '<span class="dice-pip"></span>' : '<span></span>'
    ).join('');

    const runCoinAnimation = (payload) => {
      if (coinState.status === 'done') return;
      if (coinWaitTimer) { clearTimeout(coinWaitTimer); coinWaitTimer = null; }
      if (coinFlipTimer) { clearInterval(coinFlipTimer); coinFlipTimer = null; }

      playSfx('coinToss');
      coinState = {
        status: 'spinning',
        picked: payload.picked,
        outcome: payload.outcome,
        chooserName: payload.chooserName,
        firstPlayerName: payload.firstPlayerName,
        spinFace: 'heads',
        showSkipBtn: false
      };
      renderRoomState(currentRoom);

      coinFlipTimer = setInterval(() => {
        coinState.spinFace = coinState.spinFace === 'heads' ? 'tails' : 'heads';
        const disc = document.getElementById('pvp-coin-disc');
        if (disc) {
          const h = disc.querySelector('.coin-face-heads');
          const t = disc.querySelector('.coin-face-tails');
          if (h) h.style.display = coinState.spinFace === 'heads' ? 'flex' : 'none';
          if (t) t.style.display = coinState.spinFace === 'heads' ? 'none' : 'flex';
        }
      }, 110);

      setTimeout(() => {
        if (coinFlipTimer) { clearInterval(coinFlipTimer); coinFlipTimer = null; }
        if (isSessionStale()) return;
        playSfx('coinLand');
        coinState.status = 'landed';
        renderRoomState(currentRoom);

        setTimeout(() => {
          if (isSessionStale()) return;
          sessionStorage.setItem(coinStorageKey, '1');
          coinState.status = 'done';
          renderRoomState(currentRoom);
        }, 1450);
      }, 1150);
    };

    fxChannel = subscribePvpFx(initialRoom.id, {
      onSubscribed: () => {
        const myRoleNow = currentRoom.host_id === profile.id ? 'host' : 'guest';
        fxChannel?.send('fx_hello', { role: myRoleNow });
      },
      onHello: () => {
        if (lastCoinPayload) {
          fxChannel?.send('coin_start', lastCoinPayload);
        }
      },
      onCoinStart: (payload) => {
        if (!payload || coinState.status === 'spinning' || coinState.status === 'landed' || coinState.status === 'done') return;
        runCoinAnimation(payload);
      },
      onDiceStart: (payload) => {
        if (!payload || isRollingPvpDice) return;
        isRollingPvpDice = true;
        playSfx('dice');
        pendingFinishedRoom = null;
        if (oppDiceRollTimer) clearInterval(oppDiceRollTimer);
        pvpDiceOverlay = {
          rolling: true,
          value: 1,
          tone: '',
          title: `${payload.rollerName || 'คู่ต่อสู้'} กำลังทอยลูกเต๋า...`,
          sub: 'ลุ้น 1-2 (+1 Mana) / 3-5 (+1 Mark) / 6 (+1 Mark & +1 Mana)!'
        };
        renderRoomState(currentRoom);
        oppDiceRollTimer = setInterval(() => {
          const cube = document.getElementById('pvp-dice-cube');
          if (cube) cube.innerHTML = buildDicePips(Math.floor(Math.random() * 6) + 1);
        }, 85);
      },
      onDiceResult: (payload) => {
        if (!payload) return;
        if (oppDiceRollTimer) { clearInterval(oppDiceRollTimer); oppDiceRollTimer = null; }
        isRollingPvpDice = true;
        const diceVal = Number(payload.dice || 1);
        const addMarks = Number(payload.added_marks || 0);
        pvpDiceOverlay = {
          rolling: false,
          value: diceVal,
          tone: addMarks >= 2 ? 'heal' : (addMarks === 1 ? 'draw' : 'dmg'),
          title: `${payload.rollerName || 'คู่ต่อสู้'} ทอยได้แต้ม ${diceVal}!`,
          sub: addMarks > 0 ? `ได้รับ +${addMarks} Domain Mark!` : 'ได้แต้มน้อย — รับโบนัส +1 Mana แทน!'
        };
        renderRoomState(currentRoom);
        setTimeout(async () => {
          pvpDiceOverlay = null;
          isRollingPvpDice = false;
          if (isSessionStale()) return;
          if (pendingFinishedRoom) {
            const finRoom = pendingFinishedRoom;
            pendingFinishedRoom = null;
            renderRoomState(finRoom);
          } else {
            const latest = await fetchRoomById(currentRoom.id).catch(() => null);
            if (latest) renderRoomState(latest);
            else renderRoomState(currentRoom);
          }
        }, 1400);
      }
    });

    const renderRoomState = async (room) => {
      if (isSessionStale()) {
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
            <div style="display:flex; justify-content:center; gap:6px; flex-wrap:wrap; margin-top:6px;">
              ${room.is_private ? `<span class="badge-arcane badge-violet">${iconHtml('eye-off', 12)} ห้องส่วนตัว (ซ่อนจากล็อบบี้)</span>` : ''}
              ${room.is_locked ? `<span class="badge-arcane badge-gold">${iconHtml('lock', 12)} ล็อกรหัสผ่านแล้ว</span>` : ''}
            </div>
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

        document.getElementById('btn-copy-room-code').onclick = async () => {
          try {
            await copyTextSafe(room.room_code);
            Swal.fire({ icon: 'success', title: 'คัดลอกรหัสห้องแล้ว', text: room.room_code, timer: 1200, showConfirmButton: false });
          } catch (err) {
            Swal.fire('คัดลอกไม่สำเร็จ', err.message, 'warning');
          }
        };
        document.getElementById('btn-cancel-pvp-room').onclick = async () => {
          const res = await cancelPvpRoom(room.id);
          if (res?.refunded) {
            await Swal.fire({ icon: 'info', title: 'ยกเลิกห้องแล้ว', text: res.message, timer: 1600, showConfirmButton: false });
          }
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
        document.body.classList.remove('tcg-in-battle');
        setBgmTrack('mathworld');
        cleanupSubscriptions();
        const iWon = room.winner_id === profile.id;
        playSfx(iWon ? 'victory' : 'defeat');
        let relaxBonus = 0;
        if (!savedPvpMatchIds.has(room.id) && room.game_state?.players) {
          savedPvpMatchIds.add(room.id);
          try {
            const pvpRes = await claimPvpMatchReward(room.id);
            relaxBonus = Number(pvpRes?.relax_bonus || 0);
          } catch (e) {}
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

      // 3A. ช่วงทอยเหรียญหาผู้เริ่มก่อน (ทั้ง 2 ฝั่ง) + Mulligan
      if (st.phase === 'mulligan') {
        const myDone = st.mulliganDone[myRole];
        if ((st.mulliganDone.host || st.mulliganDone.guest) && coinState.status !== 'done') {
          sessionStorage.setItem(coinStorageKey, '1');
          coinState.status = 'done';
        }

        const firstRole = st.initialFirst || st.firstPlayer || 'host';
        const firstPlayerName = st.players[firstRole]?.name || 'ผู้เล่น 1';

        if (coinState.status === 'choosing' && myRole === 'host' && !coinWaitTimer) {
          fxChannel?.send('fx_hello', { role: myRole });
          coinWaitTimer = setTimeout(() => {
            if (coinState.status === 'choosing' && currentMode === 'room') {
              coinState.showSkipBtn = true;
              renderRoomState(currentRoom);
            }
          }, 12000);
        }

        const showCoinModal = coinState.status !== 'done';
        const coinHeadsUrl = normalizeCardArtUrl(COIN_HEADS_IMAGE_URL);
        const coinHeadsFb = getCardArtFallbackUrl(COIN_HEADS_IMAGE_URL);
        const coinTailsUrl = normalizeCardArtUrl(COIN_TAILS_IMAGE_URL);
        const coinTailsFb = getCardArtFallbackUrl(COIN_TAILS_IMAGE_URL);

        const activeFace = coinState.status === 'landed' ? coinState.outcome : coinState.spinFace;
        const coinDiscCls = coinState.status === 'spinning'
          ? 'is-spinning'
          : (coinState.status === 'landed' ? (coinState.outcome === 'heads' ? 'land-heads' : 'land-tails') : 'is-waiting');

        let coinStatusHtml = '';
        if (coinState.status === 'choosing') {
          coinStatusHtml = myRole === 'guest'
            ? `<span style="color:#fcd34d;">เลือกทาย <b>หัว</b> หรือ <b>ก้อย</b> (ทายถูก = ได้สิทธิ์เริ่มก่อน!)</span>`
            : `<span style="color:#38bdf8;">กำลังรอ <b>${escapeHtml(opp.name)}</b> เลือกทาย หัว / ก้อย...</span>`;
        } else if (coinState.status === 'spinning') {
          const pickTh = coinState.picked === 'heads' ? 'หัว' : 'ก้อย';
          coinStatusHtml = `<span style="color:#38bdf8;"><b>${escapeHtml(coinState.chooserName)}</b> เลือก "${pickTh}" — กำลังทอยเหรียญ...</span>`;
        } else if (coinState.status === 'landed') {
          const outTh = coinState.outcome === 'heads' ? 'หัว' : 'ก้อย';
          const iStartFirst = firstRole === myRole;
          coinStatusHtml = `<span style="color:${iStartFirst ? '#10b981' : '#fcd34d'};">ออก "${outTh}"! <b>${escapeHtml(coinState.firstPlayerName || firstPlayerName)}</b> ได้สิทธิ์เริ่มก่อน!</span>`;
        }

        const coinOverlayHtml = showCoinModal ? `
          <div class="pvp-coin-overlay fade-in">
            <div class="dungeon-panel pvp-coin-card">
              <h3 style="color:var(--arcane-gold-light); margin-bottom:6px;">ทอยเหรียญตัดสินผู้เริ่มก่อน</h3>
              <div class="coin-toss-stage">
                <p style="font-size:0.8rem; color:var(--text-secondary);">
                  ${escapeHtml(me.name)} <b style="color:#f59e0b;">VS</b> ${escapeHtml(opp.name)}
                </p>
                <div class="coin-3d-wrap">
                  <div id="pvp-coin-disc" class="coin-3d-disc ${coinDiscCls}">
                    <div class="coin-face coin-face-heads" style="display:${activeFace === 'heads' ? 'flex' : 'none'};">
                      ${coinHeadsUrl
                        ? `<img src="${coinHeadsUrl}" data-fb="${coinHeadsFb}" referrerpolicy="no-referrer" alt="หัว" class="coin-face-img" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                           <div style="display:none; flex-direction:column; align-items:center; gap:3px;">${iconHtml('crown', 32)}<span style="font-size:0.86rem;">หัว</span></div>`
                        : `${iconHtml('crown', 32)}<span style="font-size:0.86rem;">หัว</span>`}
                    </div>
                    <div class="coin-face coin-face-tails" style="display:${activeFace === 'tails' ? 'flex' : 'none'};">
                      ${coinTailsUrl
                        ? `<img src="${coinTailsUrl}" data-fb="${coinTailsFb}" referrerpolicy="no-referrer" alt="ก้อย" class="coin-face-img" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                           <div style="display:none; flex-direction:column; align-items:center; gap:3px;">${iconHtml('skull', 32)}<span style="font-size:0.86rem;">ก้อย</span></div>`
                        : `${iconHtml('skull', 32)}<span style="font-size:0.86rem;">ก้อย</span>`}
                    </div>
                  </div>
                </div>
                <div style="font-size:0.86rem; font-weight:600; min-height:24px;">${coinStatusHtml}</div>
                ${coinState.status === 'choosing' && myRole === 'guest' ? `
                  <div class="coin-pick-row">
                    <button type="button" class="btn-gold" data-pvp-coin-pick="heads" style="padding:10px;">
                      ${iconHtml('crown', 16)} เลือก หัว
                    </button>
                    <button type="button" class="btn-danger-outline" data-pvp-coin-pick="tails" style="padding:10px; background:rgba(239,68,68,0.16); color:#fecaca;">
                      ${iconHtml('skull', 16)} เลือก ก้อย
                    </button>
                  </div>
                ` : (coinState.status === 'choosing' && coinState.showSkipBtn ? `
                  <button type="button" class="btn-ghost" id="btn-pvp-coin-fallback" style="padding:7px 14px; font-size:0.78rem;">
                    แสดงผลสุ่มผู้เริ่มก่อนเลย (${firstPlayerName})
                  </button>
                ` : '')}
              </div>
            </div>
          </div>
        ` : '';

        containerEl.innerHTML = `
          ${coinOverlayHtml}
          <div class="dungeon-panel fade-in" style="text-align:center;">
            <h3 style="color:var(--arcane-gold-light); margin-bottom:6px;">ช่วงเตรียมเกม (Mulligan)</h3>
            <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:14px;">
              สุ่มผู้ได้สิทธิ์เริ่มก่อน: <b style="color:#2dd4bf;">${escapeHtml(firstPlayerName)}</b><br>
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
            ` : `
              <div class="arcane-spinner" style="margin:12px auto;"></div>
              <button type="button" class="btn-gold" id="btn-mul-claim-afk" style="margin-top:10px; display:${(getServerNowMs() - new Date(room.updated_at || getServerNowMs()).getTime()) >= 90000 ? 'inline-flex' : 'none'};">
                ${iconHtml('trophy', 15)} ชนะบาย (คู่ต่อสู้ไม่ตอบสนองเกิน 90 วินาที)
              </button>
            `}
          </div>
        `;
        refreshIcons();

        if (showCoinModal) {
          containerEl.querySelectorAll('[data-pvp-coin-pick]').forEach((btn) => {
            btn.onclick = () => {
              if (coinState.status !== 'choosing') return;
              const picked = btn.dataset.pvpCoinPick;
              const guestWinsToss = firstRole === myRole;
              const outcome = guestWinsToss ? picked : (picked === 'heads' ? 'tails' : 'heads');
              const payload = {
                picked,
                outcome,
                firstPlayer: firstRole,
                chooserName: me.name,
                firstPlayerName
              };
              lastCoinPayload = payload;
              fxChannel?.send('coin_start', payload);
              runCoinAnimation(payload);
            };
          });
          document.getElementById('btn-pvp-coin-fallback')?.addEventListener('click', () => {
            runCoinAnimation({
              picked: 'heads',
              outcome: firstRole === 'guest' ? 'heads' : 'tails',
              firstPlayer: firstRole,
              chooserName: opp.name,
              firstPlayerName
            });
          });
        }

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
        } else {
          if (activeTurnTimerInterval) clearInterval(activeTurnTimerInterval);
          activeTurnTimerInterval = setInterval(() => {
            const btn = document.getElementById('btn-mul-claim-afk');
            if (!btn) { clearInterval(activeTurnTimerInterval); return; }
            if ((getServerNowMs() - new Date(currentRoom.updated_at || getServerNowMs()).getTime()) >= 90000) {
              btn.style.display = 'inline-flex';
            }
          }, 1000);
          document.getElementById('btn-mul-claim-afk')?.addEventListener('click', async () => {
            try { await claimPvpAfkVictory(currentRoom.id); }
            catch (err) { Swal.fire('แจ้งเตือน', err.message, 'warning'); }
          });
        }
        return;
      }

      // 3B. สนามต่อสู้จริง (Landscape Game Board)
      document.body.classList.add('tcg-in-battle');
      setBgmTrack('battle');
      const prevHandScroll = document.getElementById('pvp-hand-scroll')?.scrollLeft || 0;
      const prevLogScroll = document.querySelector('#pvp-left-log-drawer .left-log-body')?.scrollTop || 0;
      const isMyTurn = st.activeSide === myRole;
      const hasPendingReaction = Boolean(st.pendingReaction && st.reactionSide);
      const isMyReaction = hasPendingReaction && st.reactionSide === myRole;
      const isInstantPlayablePvp = (c) => {
        if (!c || c.card_type !== 'Spell') return false;
        const t = String(c.spell_timing || '').toLowerCase();
        if (!t.includes('instant') && !t.includes('counter') && !t.includes('quick')) return false;
        if (Number(c.mana_cost) > Number(me.mana || 0)) return false;
        if ((c.effect_type === 'buff_unit_atk' || c.effect_type === 'buff_unit_hp') && me.field.length === 0) return false;
        if (c.effect_type === 'damage_enemy_unit' && opp.field.length === 0) return false;
        return true;
      };

      if ((!isMyTurn && !isMyReaction) || (isMyTurn && st.phase !== 'Main' && !isMyReaction)) pendingSpell = null;
      const canAttackPhase = isMyTurn && !hasPendingReaction && st.phase === 'Battle' && !(st.turn === 1 && st.firstPlayer === myRole);
      const elapsedSec = Math.max(0, Math.floor((getServerNowMs() - new Date(room.updated_at || getServerNowMs()).getTime()) / 1000));
      const remTurnSec = Math.max(0, 90 - elapsedSec);
      const canClaimAfkNow = elapsedSec >= 90 && (
        (hasPendingReaction && !isMyReaction) ||
        (!hasPendingReaction && !isMyTurn)
      );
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
              <span class="arena-card-cost font-num">${Number(u.mana_cost || 0)}</span>
              <div class="arena-unit-art">${renderPvpArtHtml(u, 20)}</div>
              <div class="arena-unit-name">${escapeHtml(u.name)}</div>
              ${descSnippet ? `<div class="arena-unit-desc">${escapeHtml(descSnippet)}</div><span class="unit-skill-pip" title="${escapeAttr(descSnippet)}">${iconHtml('sparkles', 9)}</span>` : ''}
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
            ${descSnippet ? `<div class="arena-unit-desc">${descSnippet}</div><span class="unit-skill-pip" title="${descSnippet.replace(/"/g, '&quot;')}">${iconHtml('sparkles', 9)}</span>` : ''}
            <div class="arena-unit-stats font-num">
              <span class="st-atk">${iconHtml('swords', 10)}${u.curAtk}</span>
              <span class="st-hp">${iconHtml('heart', 10)}${u.curHp}</span>
            </div>
          </div>
        `;
      };

      const diceOverlayHtml = renderSharedDiceOverlayHtml(pvpDiceOverlay, 'pvp-dice-cube');

      containerEl.innerHTML = `
        <div class="arena-landscape-board tavern-arena-tabletop fade-in">
          ${diceOverlayHtml}
          <!-- แถบประวัติและผลของการเล่นฝั่งซ้าย -->
          <aside class="arena-left-log-drawer ${isLogOpen ? 'open' : ''}" id="pvp-left-log-drawer">
            <div class="left-log-head">
              <b>${iconHtml('history', 15)} ประวัติ & ผลการเล่น</b>
              <button type="button" class="btn-ghost" style="padding:4px 8px;" id="btn-close-pvp-log">${iconHtml('x', 14)}</button>
            </div>
            <div class="left-log-body">
              ${logsArr.map((l, idx) => `<div class="left-log-item ${idx === 0 ? 'is-latest' : ''}">${escapeHtml(l)}</div>`).join('')}
            </div>
          </aside>

          <div class="arena-top-hud">
            <div class="arena-hud-box is-player">
              <div class="arena-avatar-ring tcg-color-${me.domain.color}" data-pvp-inspect-my-dom="1" style="cursor:pointer;">
                ${renderPvpArtHtml(me.domain, 22)}
                <span class="arena-lv-badge font-num">YOU</span>
              </div>
              <div class="arena-hud-meta">
                <div class="arena-hud-name">${escapeHtml(me.name)}</div>
                <div class="arena-hp-bar">
                  <div class="arena-hp-fill is-blue" style="width:${myHpPct}%;"></div>
                  <span class="font-num">${Math.max(0, me.hp)} / ${me.maxHp}</span>
                </div>
                <div class="arena-mark-line font-num">
                  ${iconHtml('sparkles', 12)} Mark <b>${me.marks}/7</b> &bull; รอบ ${st.turn} &bull;
                  <span id="pvp-turn-timer-badge" style="color:${remTurnSec <= 15 ? '#ef4444' : '#fcd34d'}; font-weight:700;">⏱ <b id="pvp-turn-timer-val">${remTurnSec}</b>s</span>
                </div>
              </div>
            </div>

            <div class="opp-mini-hand-fan" title="การ์ดบนมือคู่ต่อสู้ (${opp.hand.length} ใบ)">
              ${Array.from({ length: oppHandCnt }, (_, k) => `<span class="opp-mini-back" style="--oi:${k - (oppHandCnt - 1) / 2};">${renderPvpCardBackHtml()}</span>`).join('')}
            </div>

            <div class="arena-top-right-wrap">
              <div class="arena-hud-box is-boss ${selectedAttacker ? 'is-targetable' : ''}" id="pvp-opp-domain" style="position:relative; cursor:pointer;" title="${selectedAttacker ? 'แตะเพื่อโจมตี Domain คู่ต่อสู้' : 'แตะเพื่อดูข้อมูลคู่ต่อสู้'}">
                ${selectedAttacker ? `<span class="unit-action-badge is-target" style="top:-9px; left:12px;">${iconHtml('crosshair', 11)} เป้าหมาย</span>` : ''}
                <div class="arena-hud-meta" style="text-align:right;">
                  <div class="arena-hud-name" style="justify-content:flex-end;">${escapeHtml(opp.name)}</div>
                  <div class="arena-hp-bar">
                    <div class="arena-hp-fill is-red" style="width:${oppHpPct}%;"></div>
                    <span class="font-num">${Math.max(0, opp.hp)} / ${opp.maxHp}</span>
                  </div>
                  <div class="arena-mark-line font-num" style="justify-content:flex-end; color:#fca5a5;">
                    <span>Mark <b>${opp.marks}/7</b> &bull; ATK <b>${opp.atk}</b></span> <button type="button" class="arena-grave-chip" id="btn-pvp-opp-grave">${iconHtml('skull', 10)} สุสาน ${(opp.graveyard || []).length}</button>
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
              <span><b>สกิล ${me.domain.name}:</b> ทอยเต๋าเริ่มเทิร์น (1-2 = +1 Mana | 3-5 = +1 Mark | 6 = +1 Mark & +1 Mana)</span>
              <button type="button" class="btn-gold" style="padding:5px 14px; font-size:0.78rem;" id="btn-pvp-banner-roll-dice">
                ${iconHtml('dices', 15)} ทอยลูกเต๋าเลย!
              </button>
            </div>
          ` : (pendingSpell ? `
            <div class="spell-target-banner">
              ${iconHtml('wand-sparkles', 16)}
              <span>กำลังใช้ <b>${escapeHtml(pendingSpell.card.name)}</b> — คลิกเลือก Unit เป้าหมายที่มีกรอบสีม่วงบนกระดาน!</span>
              <button type="button" class="btn-ghost" style="padding:3px 10px; font-size:0.74rem;" id="btn-pvp-cancel-spell">ยกเลิก</button>
            </div>
          ` : (isMyReaction ? `
            <div class="reaction-banner">
              ${iconHtml('zap', 16)}
              <span><b>จังหวะสวนกลับ (Instant)!</b> ${st.pendingReaction.prompt || 'คู่ต่อสู้กำลังโจมตี'} — แตะเวทสีม่วงบนมือเพื่อร่าย หรือ</span>
              <button type="button" class="btn-gold" style="padding:4px 12px; font-size:0.74rem;" id="btn-pvp-pass-reaction">ปล่อยผ่าน</button>
            </div>
          ` : (hasPendingReaction ? `
            <div class="boss-turn-banner" style="border-color:#c084fc; color:#f3e8ff;">
              ${iconHtml('clock', 15)} <span>กำลังรอ <b>${escapeHtml(opp.name)}</b> ตัดสินใจร่ายเวท Instant สวนกลับ...</span>
            </div>
          ` : '')))}

          <div class="arena-center-stage">
            <div class="arena-side-left">
              <div class="arena-phase-banner ${isMyTurn ? (selectedAttacker || pendingSpell ? 'is-targeting' : (st.phase === 'Draw' ? 'is-draw-alert' : '')) : 'is-waiting'}">
                <div class="phase-title">${iconHtml(isMyTurn ? (st.phase === 'Draw' ? 'layers' : (st.phase === 'Battle' ? 'swords' : 'wand-sparkles')) : 'clock', 14)} ${phaseTitle}</div>
                <div class="tavern-phase-pills">
                  <span class="tavern-phase-pill ${isMyTurn && (st.phase === 'Draw' || st.phase === 'Dice') ? 'is-now' : ''}">Draw</span>
                  <span class="tavern-phase-pill ${isMyTurn && st.phase === 'Main' ? 'is-now' : ''}">Main</span>
                  <span class="tavern-phase-pill ${isMyTurn && st.phase === 'Battle' ? 'is-now' : ''}">Battle</span>
                </div>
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
              ${isMyTurn && !hasPendingReaction && st.phase === 'Dice' ? `
                <button type="button" class="btn-gold arena-theme-btn" id="btn-pvp-side-roll-dice">
                  ${iconHtml('dices', 15)} <span>ทอยลูกเต๋า</span>
                </button>
              ` : ''}
              ${isMyTurn && !hasPendingReaction && st.phase === 'Draw' ? `
                <button type="button" class="btn-arcane arena-theme-btn" id="pvp-side-draw">
                  ${iconHtml('layers', 15)} <span>จั่วการ์ด</span>
                </button>
              ` : ''}
              ${isMyTurn && !hasPendingReaction && st.phase === 'Main' && !pendingSpell ? `
                <button type="button" class="btn-arcane arena-theme-btn" id="pvp-to-battle">
                  ${iconHtml('swords', 15)} <span>เข้า Battle</span>
                </button>
              ` : ''}
              ${isMyTurn && !hasPendingReaction && (st.phase === 'Main' || st.phase === 'Battle') && !pendingSpell ? `
                <button type="button" class="tavern-endturn-orb" id="pvp-end-turn" title="จบเทิร์น">
                  ${iconHtml('skip-forward', 16)}
                  <span>END<br>TURN</span>
                </button>
              ` : ''}
              ${(!isMyTurn || (hasPendingReaction && !isMyReaction)) ? `
                <div class="badge-arcane badge-violet" style="padding:8px 10px; justify-content:center;">รอ ${escapeHtml(opp.name)}...</div>
                <button type="button" class="btn-gold arena-theme-btn" id="btn-pvp-claim-afk" style="display:${canClaimAfkNow ? 'inline-flex' : 'none'}; font-size:0.7rem !important;">
                  ${iconHtml('trophy', 14)} <span>ชนะบาย (AFK)</span>
                </button>
              ` : ''}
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
                  const rawAngle = me.hand.length > 7 ? offset * 1.1 : offset * 2.1;
                  const angle = Math.max(-7, Math.min(7, rawAngle)).toFixed(2);
                  const lift = Math.min(8, Math.abs(offset) * 1.6).toFixed(1);
                  const instantReady = isMyReaction && !pendingSpell && isInstantPlayablePvp(c);
                  const playable = (isMyTurn && !hasPendingReaction && st.phase === 'Main' && !pendingSpell && c.mana_cost <= me.mana) || instantReady;
                  const cardDesc = c.description && c.description !== '-' ? c.description : (c.spell_timing || c.card_type);
                  return `
                    <div class="battle-hand-fan-card tcg-color-${c.color} ${instantReady ? 'is-instant-playable' : (playable ? 'is-playable' : ((isMyTurn && st.phase === 'Main') || isMyReaction ? 'is-dimmed' : ''))}"
                         style="--fan-angle:${angle}deg; --fan-lift:${lift}px;"
                         data-pvp-play="${idx}">
                      <button type="button" class="card-inspect-btn" data-pvp-inspect-hand="${idx}" title="ดูรายละเอียดเต็ม">${iconHtml('eye', 11)}</button>
                      <div class="hand-fan-head">
                        <span class="tcg-mana-orb">${Number(c.mana_cost || 0)}</span>
                        <span class="hand-fan-title">${escapeHtml(c.name)}</span>
                      </div>
                      <div class="hand-fan-art">${renderPvpArtHtml(c, 22)}</div>
                      <div class="hand-fan-desc">${escapeHtml(cardDesc)}</div>
                      <div class="font-num hand-fan-sub">
                        ${c.card_type === 'Unit' ? `<span style="color:#fcd34d;">ATK ${Number(c.atk || 0)}</span> · <span style="color:#6ee7b7;">HP ${Number(c.hp || 0)}</span>` : `<span>${escapeHtml(c.spell_timing || c.card_type)}</span>`}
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

      containerEl.classList.add('arena-board-host');
      const pvpLogBody = document.querySelector('#pvp-left-log-drawer .left-log-body');
      if (pvpLogBody && prevLogScroll > 0) pvpLogBody.scrollTop = prevLogScroll;

      const pvpHandEl = document.getElementById('pvp-hand-scroll');
      if (pvpHandEl && prevHandScroll > 0) pvpHandEl.scrollLeft = prevHandScroll;

      if (activeTurnTimerInterval) clearInterval(activeTurnTimerInterval);
      activeTurnTimerInterval = setInterval(() => {
        if (currentMode !== 'room' || !document.body.contains(containerEl)) {
          clearInterval(activeTurnTimerInterval);
          return;
        }
        const secPassed = Math.max(0, Math.floor((getServerNowMs() - new Date(currentRoom.updated_at || getServerNowMs()).getTime()) / 1000));
        const left = Math.max(0, 90 - secPassed);
        const valEl = document.getElementById('pvp-turn-timer-val');
        const badgeEl = document.getElementById('pvp-turn-timer-badge');
        const afkBtn = document.getElementById('btn-pvp-claim-afk');
        if (valEl) valEl.textContent = String(left);
        if (badgeEl) badgeEl.style.color = left <= 15 ? '#ef4444' : '#fcd34d';
        if (afkBtn && left === 0) afkBtn.style.display = 'inline-flex';
      }, 1000);

      document.getElementById('btn-pvp-claim-afk')?.addEventListener('click', async () => {
        try { await claimPvpAfkVictory(currentRoom.id); }
        catch (err) { Swal.fire('แจ้งเตือน', err.message, 'warning'); }
      });

      document.getElementById('btn-pvp-pass-reaction')?.addEventListener('click', () => {
        runPvpMove('react_pass');
      });

      bindHandScrollControls(
        pvpHandEl,
        document.getElementById('btn-pvp-hand-left'),
        document.getElementById('btn-pvp-hand-right')
      );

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

          fxChannel?.send('dice_start', {
            rollerRole: myRole,
            rollerName: me.name,
            domainName: me.domain.name
          });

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
            if (cube) cube.innerHTML = buildDicePips(Math.floor(Math.random() * 6) + 1);
          }, 85);

          try {
            const [res] = await Promise.all([
              sendPvpAction(currentRoom.id, 'roll_dice'),
              new Promise((r) => setTimeout(r, 950))
            ]);
            clearInterval(rollTimer);
            const diceVal = Number(res?.dice || 1);
            const addMarks = Number(res?.added_marks || 0);

            fxChannel?.send('dice_result', {
              rollerRole: myRole,
              rollerName: me.name,
              dice: diceVal,
              added_marks: addMarks
            });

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
            const droppedIdx = await promptSharedDiscardModal(me.hand, needDrop, 'ทิ้งการ์ดและจบเทิร์น');
            if (!droppedIdx) return;
            await runPvpMove('end_turn', { discard_indices: droppedIdx });
          } else {
            await runPvpMove('end_turn', { discard_indices: [] });
          }
        };
      }

      if (isMyReaction && !pendingSpell) {
        containerEl.querySelectorAll('[data-pvp-play]').forEach((el) => {
          el.onclick = () => {
            const handIdx = Number(el.dataset.pvpPlay);
            const card = me.hand[handIdx];
            if (!card) return;
            if (!isInstantPlayablePvp(card)) {
              return Swal.fire('ใช้ไม่ได้ตอนนี้', 'ช่วงสวนกลับใช้ได้เฉพาะเวท Instant ที่มี Mana พอและมีเป้าหมายครบเท่านั้น', 'info');
            }
            const eff = card.effect_type;
            if (eff === 'buff_unit_atk' || eff === 'buff_unit_hp') {
              pendingSpell = { handIdx, card, targetSide: 'ally', isReaction: true };
              return renderRoomState(currentRoom);
            }
            if (eff === 'damage_enemy_unit') {
              pendingSpell = { handIdx, card, targetSide: 'enemy', isReaction: true };
              return renderRoomState(currentRoom);
            }
            return runPvpMove('react_cast', { hand_idx: handIdx });
          };
        });
      } else if (isMyTurn && !hasPendingReaction && st.phase === 'Main' && !pendingSpell) {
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
                sacrificeIdx = await promptSharedSacrificeModal(me.field, card.name);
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
              if (ps.isReaction) {
                runPvpMove('react_cast', { hand_idx: ps.handIdx, target_idx: Number(el.dataset.pvpAtk) });
              } else {
                runPvpMove('play_card', { hand_idx: ps.handIdx, target_idx: Number(el.dataset.pvpAtk), sacrifice_idx: ps.sacrificeIdx ?? null });
              }
            };
          });
        } else {
          containerEl.querySelectorAll('[data-pvp-hit]').forEach((el) => {
            el.onclick = () => {
              const ps = pendingSpell;
              pendingSpell = null;
              if (ps.isReaction) {
                runPvpMove('react_cast', { hand_idx: ps.handIdx, target_idx: Number(el.dataset.pvpHit) });
              } else {
                runPvpMove('play_card', { hand_idx: ps.handIdx, target_idx: Number(el.dataset.pvpHit), sacrifice_idx: ps.sacrificeIdx ?? null });
              }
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

    let isSendingMove = false;
    const runPvpMove = async (action, payload = {}) => {
      if (isSendingMove) return;
      isSendingMove = true;
      try {
        if (action === 'draw_card') playSfx('draw');
        else if (action === 'attack') playSfx('attack');
        else if (action === 'roll_dice') playSfx('dice');
        else if (action === 'mulligan' && payload?.indices?.length > 0) playSfx('shuffle');
        else if (action === 'play_card') playSfx('cardPlay');
        else if (action === 'react_cast') playSfx('spell');
        const beforeUpdated = currentRoom.updated_at;
        await sendPvpAction(currentRoom.id, action, payload);
        if (currentMode === 'room' && document.body.contains(containerEl) && currentRoom.updated_at === beforeUpdated) {
          const latest = await fetchRoomById(currentRoom.id).catch(() => null);
          if (latest && (latest.updated_at !== currentRoom.updated_at || latest.status !== currentRoom.status)) {
            renderRoomState(latest);
          }
        }
      } catch (err) {
        Swal.fire('ไม่สามารถทำรายการได้', err.message, 'warning');
      } finally {
        isSendingMove = false;
      }
    };

    const roomSubCleanup = subscribePvpRoom(
      initialRoom.id,
      (updatedRoom) => {
        if (isRollingPvpDice) {
          currentRoom = updatedRoom;
          if (updatedRoom.status === 'finished') pendingFinishedRoom = updatedRoom;
          return;
        }
        renderRoomState(updatedRoom);
      },
      () => {
        cleanupSubscriptions();
        Swal.fire('ห้องถูกปิดแล้ว', 'ผู้สร้างห้องยกเลิกการดวล', 'info');
        renderLobby();
      }
    );

    activeRoomUnsub = () => {
      roomSubCleanup();
      fxChannel?.unsubscribe();
    };

    activeRoomPoller = setInterval(async () => {
      if (currentMode !== 'room' || !document.body.contains(containerEl)) {
        cleanupSubscriptions();
        return;
      }
      if (isRollingPvpDice || coinState.status === 'spinning' || coinState.status === 'landed') return;

      const stNow = currentRoom.game_state || {};
      const myRoleNow = currentRoom.host_id === profile.id ? 'host' : 'guest';
      const needPoll =
        currentRoom.status === 'waiting' ||
        stNow.phase === 'mulligan' ||
        stNow.activeSide !== myRoleNow ||
        Boolean(stNow.pendingReaction && stNow.reactionSide !== myRoleNow);
      if (!needPoll) return;

      try {
        const latest = await fetchRoomById(currentRoom.id);
        if (!latest) {
          cleanupSubscriptions();
          Swal.fire('ห้องถูกปิดแล้ว', 'ผู้สร้างห้องยกเลิกการดวล', 'info');
          renderLobby();
          return;
        }
        if (latest.updated_at !== currentRoom.updated_at || latest.status !== currentRoom.status) {
          renderRoomState(latest);
        }
      } catch (e) {}
    }, 2000);

    renderRoomState(initialRoom);
  }
}