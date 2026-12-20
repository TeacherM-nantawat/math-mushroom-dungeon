import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { sendPveCheckpoint, savePveBattleState, finishDungeonRun, claimBossDungeonDrops, recordPveActionStep, flushPveActionSteps, verifyPveVictoryOnServer } from '../../services/tcgService.js';
import {
  normalizeCardArtUrl, getCardArtFallbackUrl, openInteractivePackModal,
  renderTcgArtHtml as renderCardArtHtml,
  openTcgCardInspectModal as openTcgCardInspect
} from './tcgPackOpener.js';
import {
  openSharedGraveyardModal,
  promptSharedDiscardModal,
  promptSharedSacrificeModal,
  renderSharedDiceOverlayHtml,
  bindHandScrollControls,
  preloadTcgDeckImages,
  renderSharedArenaUnitSlotHtml,
  renderSharedArenaHandHtml,
  renderSharedArenaBoardHtml
} from './tcgBoardUtils.js';
import { applyPlayerDomainEvent, grantPlayerMarksCapped, TARGET_DOMAIN_MARKS } from './tcgCardEffects.js';
import { renderBossPortraitHtml, openBossInspectModal, renderDungeonTowerScreen } from './tcgDungeonSelect.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { playSfx, setBgmTrack } from '../../lib/soundFx.js';
import { showNewlyUnlockedPopup } from './mathWorldClassView.js';
import { getClassArtByGender, getNoviceArtByGender } from '../../services/tcgService.js';

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// ใส่ลิงก์รูปเหรียญเองได้เลย (รองรับ Google Drive หรือวางไฟล์ใน public เช่น /coin-heads.png) ถ้าปล่อยว่างจะใช้เหรียญไอคอนเริ่มต้น
export const COIN_HEADS_IMAGE_URL = '/coin-heads.png';
export const COIN_TAILS_IMAGE_URL = '/coin-tails.png';

const openGraveyardViewerModal = (myGrave = [], oppGrave = [], oppName = 'คู่ต่อสู้', initialTab = 'my') =>
  openSharedGraveyardModal(myGrave, oppGrave, oppName, initialTab, 'สุสานการ์ด (Graveyard)');

export function renderTcgDungeonPane(containerEl, { bundle, rpg, profile, onReload }) {
  const { dungeons, tcgProfile, decks, cardMap, allCards, playerClass, equippedSkills = [] } = bundle;
  const activeDeck = decks.find((d) => d.id === tcgProfile.active_deck_id) || decks[0] || null;
  const playerDisplayName = tcgProfile.character_name || profile?.english_name || profile?.full_name || 'ผู้เล่น';
  const curStamina = Number(tcgProfile.game_stamina ?? 20);

  const renderTowerList = () => renderDungeonTowerScreen(containerEl, {
    bundle,
    activeDeck,
    onStartBattle: launchPveBattle
  });

  const launchPveBattle = async (runId, dungeon, resumedState = null) => {
    document.body.classList.add('tcg-in-battle');
    setBgmTrack('battle');
    const shuffle = (arr) => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    const pDomain = { ...cardMap[activeDeck.domain_card_id] };
    let pDeck = [];
    (activeDeck.cards_json || []).forEach((it) => {
      const c = cardMap[it.card_id];
      if (c) for (let k = 0; k < it.qty; k++) pDeck.push({ ...c, uid: `${c.id}_${k}_${Math.random()}` });
    });
    pDeck = shuffle(pDeck);

    const cardByCode = {};
    allCards.forEach((c) => { cardByCode[c.card_code] = c; });

    let bDeck = [];
    const bossDeckCfg = Array.isArray(dungeon.boss_deck_config) ? dungeon.boss_deck_config : [];
    bossDeckCfg.forEach((entry, eIdx) => {
      const tpl = cardByCode[entry.card_code];
      const qty = Math.max(0, Number(entry.qty) || 0);
      if (tpl && qty > 0) {
        for (let k = 0; k < qty; k++) {
          bDeck.push({ ...tpl, uid: `boss_${eIdx}_${k}_${Math.random()}` });
        }
      }
    });

    if (bDeck.length === 0) {
      const bossPool = allCards.filter((c) => c.card_type === 'Unit' && (dungeon.boss_color === 'Multicolor' || c.color === dungeon.boss_color));
      for (let i = 0; i < 40; i++) {
        const pick = bossPool[i % Math.max(1, bossPool.length)] || allCards.find((c) => c.card_type === 'Unit');
        bDeck.push({ ...pick, uid: `boss_${i}` });
      }
    }
    bDeck = shuffle(bDeck);

    const clsActive = Boolean(tcgProfile.class_selected && playerClass && playerClass.is_stat_eligible !== false);
    const cb = clsActive ? (playerClass.class_bonus || {}) : {};
    const activeSkills = (Array.isArray(equippedSkills) ? equippedSkills : []).filter((s) => s && s.is_stat_eligible !== false);

    let skillStartHp = 0;
    let skillStartAtk = 0;
    let skillStartMana = 0;
    let skillStartShield = 0;
    activeSkills.forEach((sk) => {
      const ev = sk.effect_value || {};
      if (sk.effect_code === 'domain_max_hp') skillStartHp += Number(ev.hp || 3);
      else if (sk.effect_code === 'domain_hp_first_unit_hp') skillStartHp += Number(ev.domain_hp || 2);
      else if (sk.effect_code === 'tri_force_aura') {
        skillStartHp += Number(ev.hp || 2);
        skillStartMana += Number(ev.mana || 1);
      } else if (sk.effect_code === 'wisdom_treasury') skillStartHp += Number(ev.hp || 2);
      else if (sk.effect_code === 'harmony_of_math') {
        skillStartHp += Number(ev.hp || 2);
        skillStartMana += Number(ev.mana || 1);
      } else if (sk.effect_code === 'domain_atk') skillStartAtk += Number(ev.atk || 1);
      else if (sk.effect_code === 'turn1_mana') skillStartMana += Number(ev.mana || 1);
      else if (sk.effect_code === 'start_shield') skillStartShield += Number(ev.shield || 2);
    });

    const clsStartHp = clsActive ? Math.max(Number(playerClass?.bonus_hp || 0), Number(cb.domain_max_hp || 0)) : 0;
    const clsStartAtk = clsActive ? Number(playerClass?.bonus_atk || 0) : 0;
    const clsStartMana = clsActive ? Number(playerClass?.bonus_start_mana || 0) : 0;
    const clsStartShield = clsActive ? Number(cb.start_shield || 0) : 0;

    const G = {
      turn: 1,
      firstPlayer: Math.random() < 0.5 ? 'player' : 'boss',
      activeSide: 'player',
      phase: 'Mulligan', // Mulligan -> Draw -> Main -> Battle -> BossTurn
      selectedAttacker: null,
      pendingSpell: null, // { handIdx, card, targetSide: 'ally'|'enemy', isUnitSummon?: boolean }
      pendingSkill: null, // { skill, dmg }
      lastDrawnUid: null,
      isLogOpen: false,
      cb,
      skills: activeSkills,
      skillUsed: {},
      anim: {
        bannerText: '',
        bossSummonedIdx: -1,
        attackerKey: '',
        hitFlashKey: '',
        dmgKey: '',
        dmgText: '',
        isDrawingFly: false,
        reactionPrompt: '',
        reactionResolve: null,
        diceOverlay: null
      },
      logs: [
        'เตรียมเข้าสู่สนามประลอง! ทอยเหรียญตัดสินสิทธิ์เริ่มก่อนเรียบร้อย',
        ...(dungeon.boss_skill_name ? [`สกิลบอส: ${dungeon.boss_skill_name} — ${dungeon.boss_skill_desc}`] : []),
        ...(clsActive ? [`เปิดใช้งานคลาส ${playerClass.name}: ${playerClass.class_bonus_desc || playerClass.pve_summary}`] : []),
        ...(activeSkills.length > 0 ? [`สกิลที่พกมา (${activeSkills.length}/3): ${activeSkills.map((s) => s.name).join(', ')}`] : [])
      ],
      p: {
        hp: Number(pDomain.hp) + clsStartHp + skillStartHp,
        maxHp: Number(pDomain.hp) + clsStartHp + skillStartHp,
        atk: Number(pDomain.atk) + clsStartAtk + skillStartAtk,
        tempTurnAtk: 0,
        domain: pDomain, domainAttacked: false, marks: 0,
        turnMarks: 0, markCounts: {},
        attacksThisTurn: 0, zeroManaMarkDone: false, lostUnitThisTurn: false,
        firstUnitPlayed: false,
        firstSpellPlayed: false,
        firstDomainAtkDone: false,
        firstDirectHitReduced: false,
        tempShield: clsStartShield + skillStartShield,
        reactionShield: 0,
        mana: clsStartMana + skillStartMana,
        deck: pDeck, hand: pDeck.splice(0, 5), field: [], fieldCard: null, graveyard: []
      },
      b: {
        hp: Number(dungeon.boss_hp), maxHp: Number(dungeon.boss_hp), atk: Number(dungeon.boss_atk),
        name: dungeon.boss_name, mana: 0, deck: bDeck, hand: bDeck.splice(0, 5), field: [], fieldCard: null, graveyard: [],
        skillCode: dungeon.boss_skill_code || 'none',
        skillName: dungeon.boss_skill_name || '',
        skillDesc: dungeon.boss_skill_desc || '',
        splitUsed: false,
        furyStacks: 0
      },
      ended: false
    };

    if (resumedState && resumedState.p && resumedState.b) {
      G.turn = resumedState.turn || 1;
      G.firstPlayer = resumedState.firstPlayer || 'player';
      G.activeSide = resumedState.activeSide || 'player';
      G.phase = resumedState.phase || 'Main';
      G.logs = Array.isArray(resumedState.logs) ? resumedState.logs : G.logs;
      G.p = resumedState.p;
      G.b = resumedState.b;
      G.cb = resumedState.cb || cb;
      G.skills = Array.isArray(resumedState.skills) ? resumedState.skills : activeSkills;
      G.skillUsed = resumedState.skillUsed || {};
    }

    preloadTcgDeckImages(
      [pDomain, ...pDeck, ...G.p.hand, ...G.p.field, ...bDeck, ...G.b.hand, ...G.b.field],
      [dungeon.boss_art_url, '/ui/slime-token.png']
    );

    const persistPveState = () => {
      if (G.ended) return Promise.resolve();
      return savePveBattleState(
        runId,
        {
          turn: G.turn,
          firstPlayer: G.firstPlayer,
          activeSide: G.activeSide,
          phase: G.phase,
          logs: (G.logs || []).slice(0, 30),
          p: G.p,
          b: G.b,
          cb: G.cb,
          skills: G.skills,
          skillUsed: G.skillUsed
        },
        {
          turn: G.turn,
          playerHp: G.p.hp,
          bossHp: G.b.hp,
          playerMarks: G.p.marks
        }
      );
    };

    const isBattleAborted = () => G.ended || !document.body.contains(containerEl);

    const addLog = (msg) => {
      G.logs.unshift(`[T${G.turn}] ${msg}`);
      if (G.logs.length > 30) G.logs.pop();
    };

    if (!resumedState) {
      // ขั้นตอนทอยเหรียญตัดสินผู้เริ่มก่อน (Coin Toss)
      await Swal.fire({
      title: 'ทอยเหรียญตัดสินผู้เริ่มก่อน',
      width: 'min(92vw, 440px)',
      html: `
        <div class="coin-toss-stage">
          <p style="font-size:0.82rem; color:var(--text-secondary);">
            เลือกทายผลเหรียญ <b>หัว</b> หรือ <b>ก้อย</b> (ทายถูก = คุณได้เริ่มก่อน!)
          </p>
          <div class="coin-3d-wrap">
            <div id="pve-coin-disc" class="coin-3d-disc">
              <div class="coin-face coin-face-heads">
                ${COIN_HEADS_IMAGE_URL
                  ? `<img src="${normalizeCardArtUrl(COIN_HEADS_IMAGE_URL)}" data-fb="${getCardArtFallbackUrl(COIN_HEADS_IMAGE_URL)}" referrerpolicy="no-referrer" alt="หัว" class="coin-face-img" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                     <div style="display:none; flex-direction:column; align-items:center; gap:3px;">${iconHtml('crown', 32)}<span style="font-size:0.86rem;">หัว</span></div>`
                  : `${iconHtml('crown', 32)}<span style="font-size:0.86rem;">หัว</span>`}
              </div>
              <div class="coin-face coin-face-tails">
                ${COIN_TAILS_IMAGE_URL
                  ? `<img src="${normalizeCardArtUrl(COIN_TAILS_IMAGE_URL)}" data-fb="${getCardArtFallbackUrl(COIN_TAILS_IMAGE_URL)}" referrerpolicy="no-referrer" alt="ก้อย" class="coin-face-img" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                     <div style="display:none; flex-direction:column; align-items:center; gap:3px;">${iconHtml('skull', 32)}<span style="font-size:0.86rem;">ก้อย</span></div>`
                  : `${iconHtml('skull', 32)}<span style="font-size:0.86rem;">ก้อย</span>`}
              </div>
            </div>
          </div>
          <div id="pve-coin-status" style="font-size:0.86rem; font-weight:600; color:#fcd34d; min-height:24px;">
            เลือกด้านที่ต้องการทายด้านล่าง
          </div>
          <div class="coin-pick-row" id="pve-coin-buttons">
            <button type="button" class="btn-gold" data-coin-pick="heads" style="padding:10px;">
              ${iconHtml('crown', 16)} เลือก หัว
            </button>
            <button type="button" class="btn-danger-outline" data-coin-pick="tails" style="padding:10px; background:rgba(239,68,68,0.16); color:#fecaca;">
              ${iconHtml('skull', 16)} เลือก ก้อย
            </button>
          </div>
        </div>
      `,
      showConfirmButton: false,
      allowOutsideClick: false,
      allowEscapeKey: false,
      didOpen: () => {
        refreshIcons();
        const disc = document.getElementById('pve-coin-disc');
        const statusEl = document.getElementById('pve-coin-status');
        const btns = document.querySelectorAll('#pve-coin-buttons [data-coin-pick]');

        btns.forEach((btn) => {
          btn.onclick = async () => {
            const picked = btn.dataset.coinPick;
            btns.forEach((b) => { b.disabled = true; });
            const headsFace = disc.querySelector('.coin-face-heads');
            const tailsFace = disc.querySelector('.coin-face-tails');
            statusEl.innerHTML = `<span style="color:#38bdf8;">คุณเลือก "${picked === 'heads' ? 'หัว' : 'ก้อย'}" — กำลังทอยเหรียญ...</span>`;
            disc.classList.add('is-spinning');
            playSfx('coinToss');

            let showHeads = true;
            const flipTimer = setInterval(() => {
              showHeads = !showHeads;
              if (headsFace) headsFace.style.display = showHeads ? 'flex' : 'none';
              if (tailsFace) tailsFace.style.display = showHeads ? 'none' : 'flex';
            }, 110);

            await sleep(1100);
            clearInterval(flipTimer);
            playSfx('coinLand');
            const outcome = Math.random() < 0.5 ? 'heads' : 'tails';
            const playerWonToss = picked === outcome;
            G.firstPlayer = playerWonToss ? 'player' : 'boss';

            if (headsFace) headsFace.style.display = outcome === 'heads' ? 'flex' : 'none';
            if (tailsFace) tailsFace.style.display = outcome === 'tails' ? 'flex' : 'none';
            disc.classList.remove('is-spinning');
            disc.classList.add(outcome === 'heads' ? 'land-heads' : 'land-tails');

            const outTh = outcome === 'heads' ? 'หัว' : 'ก้อย';
            if (playerWonToss) {
              statusEl.innerHTML = `<span style="color:#10b981;">ออก "${outTh}"! ทายถูก — คุณได้สิทธิ์เริ่มก่อน!</span>`;
              G.logs.unshift(`[ทอยเหรียญ] ออก "${outTh}" — คุณทายถูก! ได้สิทธิ์เริ่มก่อน`);
            } else {
              statusEl.innerHTML = `<span style="color:#fca5a5;">ออก "${outTh}"! — ${G.b.name} ได้สิทธิ์เริ่มก่อน!</span>`;
              G.logs.unshift(`[ทอยเหรียญ] ออก "${outTh}" — ${G.b.name} ได้สิทธิ์เริ่มก่อน`);
            }

            await sleep(1300);
            Swal.close();
          };
        });
      }
    });

    // ช่วง Mulligan: การ์ดจริงเด้งขึ้นเมื่อเลือก
    const pickedMulligan = new Set();
    const mRes = await Swal.fire({
      title: 'ช่วงเตรียมเกม (Mulligan)',
      width: 'min(95vw, 760px)',
      html: `
        <p style="font-size:0.82rem; margin-bottom:10px;">
          ผู้ได้สิทธิ์เริ่มก่อน: <b style="color:${G.firstPlayer === 'player' ? '#2dd4bf' : '#ef4444'};">${G.firstPlayer === 'player' ? 'คุณ' : dungeon.boss_name}</b> &bull;
          แตะการ์ดที่ต้องการเปลี่ยนให้เด้งขึ้น (สิทธิ์เริ่มก่อนยึดตามผลทอยเหรียญ)
        </p>
        <div class="tcg-mulligan-grid" id="pve-mulligan-grid">
          ${G.p.hand.map((c, i) => `
            <button type="button" class="tcg-mulligan-card tcg-color-${c.color}" data-mul-card="${i}">
              <span class="mulligan-pick-pill">เปลี่ยนใบนี้</span>
              <div style="display:flex; justify-content:space-between; align-items:center; width:100%;">
                <span class="tcg-mana-orb" style="width:22px;height:22px;font-size:0.72rem;">${c.mana_cost}</span>
                <span class="tcg-rarity-badge tcg-rarity-${c.rarity}">${c.rarity}</span>
              </div>
              <div class="mulligan-art-box is-full-contain">${renderCardArtHtml(c, 22)}</div>
              <div style="font-weight:700; color:#fff; font-size:0.76rem; line-height:1.2;">${c.name}</div>
              <div class="font-num" style="font-size:0.66rem; color:var(--text-secondary);">
                ${c.card_type === 'Unit' ? `ATK ${c.atk} / HP ${c.hp}` : c.card_type}
              </div>
            </button>
          `).join('')}
        </div>
      `,
      showDenyButton: true,
      confirmButtonText: 'เก็บมือนี้ (เริ่มเลย!)',
      denyButtonText: 'เปลี่ยนการ์ดที่เลือก (0 ใบ)',
      confirmButtonColor: '#2dd4bf',
      denyButtonColor: '#f59e0b',
      allowOutsideClick: false,
      didOpen: () => {
        refreshIcons();
        const denyBtn = Swal.getDenyButton();
        denyBtn.disabled = true;
        document.querySelectorAll('#pve-mulligan-grid [data-mul-card]').forEach((el) => {
          el.onclick = () => {
            const idx = Number(el.dataset.mulCard);
            if (pickedMulligan.has(idx)) { pickedMulligan.delete(idx); el.classList.remove('is-picked'); }
            else { pickedMulligan.add(idx); el.classList.add('is-picked'); }
            denyBtn.disabled = pickedMulligan.size === 0;
            denyBtn.textContent = `เปลี่ยนการ์ดที่เลือก (${pickedMulligan.size} ใบ)`;
          };
        });
      }
    });

    if (mRes.isDenied && pickedMulligan.size > 0) {
        playSfx('shuffle');
        const idxs = [...pickedMulligan].sort((a, b) => b - a);
        idxs.forEach((i) => { G.p.deck.push(G.p.hand.splice(i, 1)[0]); });
        G.p.deck = shuffle(G.p.deck);
        for (let k = 0; k < idxs.length; k++) {
          if (G.p.deck.length > 0) G.p.hand.push(G.p.deck.shift());
        }
        addLog(`Mulligan เปลี่ยน ${idxs.length} ใบและสับกองใหม่ (เริ่มก่อน: ${G.firstPlayer === 'player' ? 'คุณ' : G.b.name})`);
      }
    }

    const endGame = async (won, reason) => {
      if (isBattleAborted()) {
        G.ended = true;
        return;
      }
      G.ended = true;
      document.body.classList.remove('tcg-in-battle');
      setBgmTrack('mathworld');
      if (G.anim.reactionResolve) G.anim.reactionResolve('pass');
      document.getElementById('global-loader').style.display = 'flex';
      try {
        await flushPveActionSteps();
        await savePveBattleState(
          runId,
          {
            turn: G.turn,
            firstPlayer: G.firstPlayer,
            activeSide: G.activeSide,
            phase: G.phase,
            logs: (G.logs || []).slice(0, 30),
            p: G.p,
            b: G.b,
            cb: G.cb,
            skills: G.skills,
            skillUsed: G.skillUsed
          },
          {
            turn: G.turn,
            playerHp: G.p.hp,
            bossHp: G.b.hp,
            playerMarks: G.p.marks
          }
        );
        await sendPveCheckpoint(runId, {
          turn: G.turn,
          playerHp: G.p.hp,
          bossHp: G.b.hp,
          playerMarks: G.p.marks
        });
        if (won) {
          await verifyPveVictoryOnServer(runId, {
            floor: dungeon.floor,
            turn: G.turn,
            playerHp: G.p.hp,
            bossHp: G.b.hp,
            playerMarks: G.p.marks
          });
        }
        const victoryType = won
          ? (String(reason).includes('Domain') ? 'Domain Victory' : 'Combat Victory')
          : (String(reason).includes('ยอมแพ้') ? 'ยอมแพ้' : 'พ่ายแพ้');
        const fin = await finishDungeonRun(runId, won, { victoryType, logs: G.logs });
        let bossDropRes = null;
        if (won) {
          try {
            bossDropRes = await claimBossDungeonDrops(runId, dungeon.floor);
          } catch (dropErr) {
            console.warn('Boss drop roll skipped:', dropErr.message);
          }
        }
        document.getElementById('global-loader').style.display = 'none';

        const resolveCardObj = (rc) => {
          if (!rc) return null;
          if (typeof rc === 'string') return cardMap[rc] || allCards.find((x) => x.card_code === rc) || null;
          const base = cardMap[rc.id] || cardMap[rc.card_id] || allCards.find((x) => x.card_code && x.card_code === rc.card_code);
          return base ? { ...base, ...rc } : (rc.name ? rc : null);
        };

        const baseRewardCards = won ? (fin.reward_cards || []).map(resolveCardObj).filter(Boolean) : [];
        const bossDeckDrops = won && bossDropRes ? (bossDropRes.deck_cards || []).map(resolveCardObj).filter(Boolean) : [];
        const bossDomainDrop = won && bossDropRes?.domain_card ? resolveCardObj(bossDropRes.domain_card) : null;
        const allRewardCards = [
          ...(bossDomainDrop ? [bossDomainDrop] : []),
          ...bossDeckDrops,
          ...baseRewardCards
        ];

        const relaxTxt = Number(fin.relax_bonus || 0) > 0
          ? `<div style="margin-top:6px; color:#5eead4;">พักผ่อนคลายเครียด: <b>+${fin.relax_bonus} ความสุขในโลกจริง!</b></div>`
          : '';
        const domainJackpotHtml = bossDomainDrop
          ? `<div style="margin-top:8px; padding:8px 10px; border-radius:10px; background:linear-gradient(135deg, rgba(245,158,11,0.28), rgba(236,72,153,0.22)); border:1.5px solid #fcd34d; color:#fef08a;">
               <b>JACKPOT! ดรอปการ์ดบอส DOMAIN!</b><br>
               <span>${bossDomainDrop.name} [${bossDomainDrop.rarity}] (ATK ${bossDomainDrop.atk} / HP ${bossDomainDrop.hp})</span>
             </div>`
          : '';
        const deckDropHtml = bossDeckDrops.length > 0
          ? `<div style="margin-top:6px; font-size:0.78rem; color:#fde047;">ดรอปจากเด็คบอส: <b>${bossDeckDrops.map((c) => `${c.name} (${c.rarity})`).join(', ')}</b></div>`
          : '';

        playSfx(won ? 'victory' : 'defeat');
        if (won) {
          const statPtsTxt = Number(fin.stat_points_gained || 0) > 0
            ? `<div style="margin-top:6px; color:#fcd34d;">เลเวลอัป! ได้รับ <b>+${fin.stat_points_gained} Stat Points</b></div>`
            : '';
          await Swal.fire({
            icon: 'success',
            title: bossDomainDrop ? 'ชัยชนะ & ดรอปแรร์บอส!' : 'ชัยชนะในดันเจี้ยน!',
            html: `<p style="margin-bottom:10px;">${reason}</p>
              <div style="background:rgba(16,185,129,0.12); border:1px solid #10b981; padding:12px; border-radius:10px;" class="font-num">
                แมตคอยรางวัล: <b>+${Number(fin.reward_mtc ?? fin.reward_cash ?? 0).toLocaleString()} MTC</b><br>
                TCG EXP: <b>+${fin.reward_exp}</b> (Lv.${fin.new_level})<br>
                รวมการ์ดที่ได้รับ: <b>${allRewardCards.length} ใบ</b>
                ${statPtsTxt}
                ${deckDropHtml}
                ${domainJackpotHtml}
                ${relaxTxt}
              </div>`,
            confirmButtonText: allRewardCards.length > 0 ? 'เปิดดูการ์ดทั้งหมดที่ได้รับ!' : 'ตกลง',
            confirmButtonColor: '#2dd4bf'
          });
          const hasUnlocks = (fin.newly_unlocked_classes?.length || 0) > 0 || (fin.newly_unlocked_skills?.length || 0) > 0;
          if (hasUnlocks) {
            await showNewlyUnlockedPopup({
              classes: fin.newly_unlocked_classes || [],
              skills: fin.newly_unlocked_skills || [],
              statPointsGained: Number(fin.stat_points_gained || 0),
              gender: bundle.rpgState?.character_gender || tcgProfile.character_gender || 'male'
            });
          }
          if (allRewardCards.length > 0) {
            openInteractivePackModal(allRewardCards, 1, onReload, {
              initialStage: 'summary',
              title: bossDomainDrop
                ? `JACKPOT! ของดรอปจากบอส ${G.b.name} (${allRewardCards.length} ใบ)`
                : `การ์ดรางวัลชนะบอส: ${G.b.name} (${allRewardCards.length} ใบ)`
            });
            return;
          }
        } else {
          await Swal.fire({
            icon: 'info',
            title: 'พ่ายแพ้!',
            html: `<p>${reason || fin.message}</p>${relaxTxt}`
          });
        }
        onReload();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('Error', err.message, 'error');
        renderTowerList();
      }
    };

    const triggerPlayerDomainEvent = (evType, ctx = {}) => applyPlayerDomainEvent(G, evType, ctx, addLog);

    const drawCard = (side, count = 1, isExtra = false, grantMark = true) => {
      const target = side === 'player' ? G.p : G.b;
      let lastAdded = null;
      for (let i = 0; i < count; i++) {
        if (target.deck.length > 0) {
          lastAdded = target.deck.shift();
          target.hand.push(lastAdded);
        }
      }
      if (side === 'player' && lastAdded) {
        G.lastDrawnUid = lastAdded.uid;
      }
      if (side === 'player' && isExtra && grantMark) {
        triggerPlayerDomainEvent('extra_draw');
      }
    };

    // จั่วการ์ดเมื่อคลิกที่กองเด็คตอนเริ่มเทิร์น (Draw Phase)
    const performPlayerDraw = async () => {
      if (G.phase !== 'Draw' || G.ended) return;
      playSfx('draw');
      G.anim.isDrawingFly = true;
      renderBoard();
      await sleep(430);
      if (isBattleAborted()) return;
      G.anim.isDrawingFly = false;
      drawCard('player', 1, false);
      G.phase = 'Main';
      addLog(`จั่วการ์ดเข้าสู่ Main Phase (Mana ${G.p.mana}/15)`);
      recordPveActionStep(runId, {
        floor: dungeon.floor, action: 'draw', turn: G.turn,
        player_hp: G.p.hp, boss_hp: G.b.hp, player_marks: G.p.marks, mana: G.p.mana
      });
      persistPveState();
      renderBoard();
      setTimeout(() => { G.lastDrawnUid = null; }, 1200);
    };

    const performPlayerOracleDiceRoll = async () => {
      if (G.phase !== 'Dice' || G.ended || G.anim.diceOverlay) return;
      playSfx('dice');
      const pipLayouts = {
        1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]
      };
      const buildPips = (v) => Array.from({ length: 9 }, (_, i) =>
        (pipLayouts[v] || [4]).includes(i) ? '<span class="dice-pip"></span>' : '<span></span>'
      ).join('');

      G.anim.diceOverlay = {
        rolling: true,
        value: 1,
        tone: '',
        title: `${G.p.domain.name} กำลังทอยลูกเต๋า...`,
        sub: 'ลุ้น 1-2 (+1 Mana) / 3-5 (+1 Mark) / 6 (+1 Mark & +1 Mana)!'
      };
      renderBoard();

      const rollTimer = setInterval(() => {
        const cube = document.getElementById('boss-dice-cube');
        if (cube) cube.innerHTML = buildPips(Math.floor(Math.random() * 6) + 1);
      }, 85);
      await sleep(1050);
      clearInterval(rollTimer);
      if (isBattleAborted()) return;

      const dice = Math.floor(Math.random() * 6) + 1;
      let tone = 'draw';
      let resultSub = '';
      if (dice === 6) {
        tone = 'heal';
        const added = grantPlayerMarksCapped(G, 1, `${G.p.domain.name}: ทอยเต๋าได้ [6]`, addLog);
        G.p.mana = Math.min(15, G.p.mana + 1);
        resultSub = added > 0 ? 'สุดยอด! ได้รับ +1 Mark และ +1 Mana!' : 'ได้โบนัส +1 Mana (เพดาน Mark เต็ม)!';
      } else if (dice >= 3) {
        tone = 'draw';
        const added = grantPlayerMarksCapped(G, 1, `${G.p.domain.name}: ทอยเต๋าได้ [${dice}]`, addLog);
        if (added > 0) {
          resultSub = 'เยี่ยม! ได้รับ +1 Domain Mark!';
        } else {
          G.p.mana = Math.min(15, G.p.mana + 1);
          resultSub = 'เพดาน Mark รอบนี้เต็ม — รับ +1 Mana แทน!';
          addLog(`${G.p.domain.name}: ทอยเต๋าได้ [${dice}] — รับ +1 Mana!`);
        }
      } else {
        tone = 'dmg';
        G.p.mana = Math.min(15, G.p.mana + 1);
        resultSub = 'ได้แต้มน้อย — รับโบนัส +1 Mana แทน!';
        addLog(`${G.p.domain.name}: ทอยเต๋าได้ [${dice}] — รับโบนัส +1 Mana!`);
      }

      G.anim.diceOverlay = {
        rolling: false,
        value: dice,
        tone,
        title: `ทอยได้แต้ม ${dice}!`,
        sub: resultSub
      };
      renderBoard();
      await sleep(1400);
      G.anim.diceOverlay = null;
      if (isBattleAborted()) return;

      if (G.p.marks >= TARGET_DOMAIN_MARKS) {
        return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
      }

      G.phase = G.p.deck.length === 0 ? 'Main' : 'Draw';
      persistPveState();
      renderBoard();
    };

    const hasSkill = (effectCode) => (G.skills || []).some((s) => s.effect_code === effectCode);
    const getSkillByEffect = (effectCode) => (G.skills || []).find((s) => s.effect_code === effectCode) || null;

    const applyFirstUnitBonuses = (unitObj) => {
      if (G.p.firstUnitPlayed) return;
      G.p.firstUnitPlayed = true;
      let addAtk = 0;
      let addHp = Number(G.cb?.first_unit_hp || 0);
      (G.skills || []).forEach((sk) => {
        const ev = sk.effect_value || {};
        if (sk.effect_code === 'first_unit_atk') addAtk += Number(ev.atk || 1);
        else if (sk.effect_code === 'plunder_gear') addAtk += Number(ev.unit_atk || 1);
        else if (sk.effect_code === 'domain_hp_first_unit_hp') addHp += Number(ev.unit_hp || 1);
      });
      if (addAtk > 0) unitObj.curAtk += addAtk;
      if (addHp > 0) unitObj.curHp += addHp;
      if (addAtk > 0 || addHp > 0) {
        addLog(`โบนัส Unit ตัวแรก: ${unitObj.name} ได้รับ ${addAtk > 0 ? `+${addAtk} ATK ` : ''}${addHp > 0 ? `+${addHp} HP` : ''}`);
      }
    };

    const getFirstSpellBonusPower = () => {
      if (G.p.firstSpellPlayed) return 0;
      const sk = getSkillByEffect('first_spell_power');
      return sk ? Number(sk.effect_value?.power || 1) : 0;
    };

    const triggerFirstSpellBonuses = () => {
      if (G.p.firstSpellPlayed) return;
      G.p.firstSpellPlayed = true;
      const clsHeal = Number(G.cb?.first_spell_heal_domain || 0);
      const clsMana = Number(G.cb?.first_spell_mana || 0);
      const clsBossDmg = Number(G.cb?.first_spell_boss_dmg || 0);
      const manaBlade = getSkillByEffect('first_spell_domain_atk_turn');

      if (clsHeal > 0) {
        G.p.hp = Math.min(G.p.maxHp, G.p.hp + clsHeal);
        addLog(`โบนัสคลาส (เวทแรก): ฟื้นฟู +${clsHeal} HP ให้ Domain`);
      }
      if (clsMana > 0) {
        G.p.mana = Math.min(15, G.p.mana + clsMana);
        addLog(`โบนัสคลาส (เวทแรก): ได้รับ +${clsMana} Mana`);
      }
      if (clsBossDmg > 0) {
        applyBossDamage(clsBossDmg, false);
        addLog(`โบนัสคลาส (เวทแรก): ยิง ${clsBossDmg} DMG ใส่บอสทันที!`);
      }
      if (manaBlade) {
        const addA = Number(manaBlade.effect_value?.atk || 1);
        G.p.tempTurnAtk = (G.p.tempTurnAtk || 0) + addA;
        addLog(`${manaBlade.name}: Domain ได้รับ +${addA} ATK ในเทิร์นนี้!`);
      }
    };

    const startPlayerTurn = () => {
      G.activeSide = 'player';
      G.pendingSpell = null;
      G.pendingSkill = null;
      G.selectedAttacker = null;
      const manaAdd = Math.min(10, G.turn);
      const fieldManaBonus = G.p.fieldCard?.effect_type === 'field_mana_boost' ? 1 : 0;
      G.p.mana = Math.min(15, G.p.mana + manaAdd + fieldManaBonus);
      G.p.tempTurnAtk = 0;
      G.p.domainAttacked = false;
      G.p.turnMarks = 0;
      G.p.markCounts = {};
      G.p.attacksThisTurn = 0;
      G.p.zeroManaMarkDone = false;
      G.p.lostUnitThisTurn = false;
      G.p.field.forEach((u) => { u.summonedThisTurn = false; u.attacked = false; });

      if (G.turn === 1 && G.firstPlayer === 'boss') {
        if ((clsActive && playerClass?.extra_draw_second) || Number(G.cb?.go_second_draw || 0) > 0) {
          drawCard('player', 1, false);
          addLog(`${playerClass?.name || 'คลาส'}: เริ่มหลังจั่วเพิ่ม +1 ใบ!`);
        }
        if (hasSkill('go_second_draw')) {
          drawCard('player', 1, false);
          addLog('Quick Footwork: เริ่มหลังเทิร์น 1 จั่วเพิ่ม +1 ใบ!');
        }
        const goSecondMana = Number(G.cb?.go_second_mana || 0);
        if (goSecondMana > 0) {
          G.p.mana = Math.min(15, G.p.mana + goSecondMana);
          addLog(`${playerClass?.name || 'คลาส'}: เริ่มหลังเทิร์น 1 ได้รับ +${goSecondMana} Mana!`);
        }
      }

      if (G.p.domain?.effect_type === 'domain_mark_boss_05' && G.p.marks < TARGET_DOMAIN_MARKS) {
        G.phase = 'Dice';
        addLog(`เทิร์นของคุณ (รอบ ${G.turn}) | Mana +${manaAdd + fieldManaBonus} (${G.p.mana}/15) — กดปุ่มทอยลูกเต๋าเทพพยากรณ์!`);
      } else {
        triggerPlayerDomainEvent('turn_start');
        if (G.p.deck.length === 0) {
          G.phase = 'Main';
          addLog(`เทิร์นของคุณ (รอบ ${G.turn}) | Mana +${manaAdd + fieldManaBonus} (${G.p.mana}/15)`);
        } else {
          G.phase = 'Draw';
          addLog(`เทิร์นของคุณ (รอบ ${G.turn}) | Mana +${manaAdd + fieldManaBonus} (${G.p.mana}/15) — แตะกองเด็คเพื่อจั่วการ์ด!`);
        }
      }
      persistPveState();
      renderBoard();
    };

    const isInstantSpellPlayable = (c) => {
      if (!c || c.card_type !== 'Spell') return false;
      const timing = String(c.spell_timing || '').toLowerCase();
      if (!timing.includes('instant') && !timing.includes('counter') && !timing.includes('quick')) return false;
      if (Number(c.mana_cost) > G.p.mana) return false;
      if ((c.effect_type === 'buff_unit_atk' || c.effect_type === 'buff_unit_hp') && G.p.field.length === 0) return false;
      if (c.effect_type === 'damage_enemy_unit' && G.b.field.length === 0) return false;
      return true;
    };

    const maybeRunInstantReaction = async (promptText) => {
      while (!G.ended && G.p.hand.some(isInstantSpellPlayable)) {
        const decision = await new Promise((resolve) => {
          G.anim.reactionPrompt = promptText;
          G.anim.reactionResolve = resolve;
          renderBoard();
        });
        G.anim.reactionPrompt = '';
        G.anim.reactionResolve = null;
        if (decision === 'pass' || G.ended) break;
      }
      if (G.b.hp <= 0 && !G.ended) {
        await endGame(true, `Combat Victory! โค่น ${G.b.name} ด้วยเวท Instant!`);
      }
    };

    const applyBossDamage = (rawDmg, isDirectAttack = false) => {
      let dmg = Math.max(0, Number(rawDmg) || 0);
      if (dmg > 0 && G.b.skillCode === 'skill_tesseract_armor') {
        dmg = Math.max(1, dmg - 1);
      }
      G.b.hp -= dmg;

      // สกิลบอสชั้น 1: แบ่งครึ่งเศษส่วน (1/2)
      if (G.b.skillCode === 'skill_fraction_split' && !G.b.splitUsed && G.b.hp > 0 && G.b.hp <= Math.ceil(G.b.maxHp / 2)) {
        G.b.splitUsed = true;
        G.b.hp = Math.min(G.b.maxHp, G.b.hp + 2);
        if (G.b.field.length < 5) {
          G.b.field.push({
            card_code: 'SLIME-TOKEN',
            name: 'ลูกสไลม์แบ่งส่วน (1/2)',
            card_type: 'Unit',
            color: 'Yellow',
            mana_cost: 1,
            atk: 2,
            hp: 2,
            curAtk: 2,
            curHp: 2,
            art_url: '/ui/slime-token.png',
            summonedThisTurn: true,
            attacked: false,
            description: 'ลูกสไลม์ที่แยกตัวออกมาจากสกิลบอส',
            uid: `slime_token_${Date.now()}`
          });
        }
        addLog('สกิลบอส [แบ่งครึ่งเศษส่วน]: ฟื้นฟู +2 HP และแยกลูกสไลม์ (2/2) ลงสนาม!');
      }

      // สกิลบอสชั้น 4: สะท้อนแกนสมมาตร
      if (isDirectAttack && G.b.skillCode === 'skill_mirror_reflect' && G.b.hp > 0) {
        G.p.hp -= 1;
        addLog('สกิลบอส [สะท้อนแกนสมมาตร]: สะท้อนความเสียหายใส่คุณ -1 HP!');
      }
      return dmg;
    };

    const applyPlayerDamage = (rawDmg, isDirectAttack = false) => {
      let dmg = Math.max(0, Number(rawDmg) || 0);

      if (isDirectAttack && dmg > 0 && !G.p.firstDirectHitReduced && hasSkill('first_direct_dmg_reduce')) {
        const skAegis = getSkillByEffect('first_direct_dmg_reduce');
        const red = Number(skAegis?.effect_value?.reduce || 2);
        const beforeD = dmg;
        dmg = Math.max(1, dmg - red);
        G.p.firstDirectHitReduced = true;
        addLog(`${skAegis?.name || 'Aegis Ward'}: ลดดาเมจตีตรงครั้งแรกจาก ${beforeD} เหลือ ${dmg}!`);
      }

      const tShield = Number(G.p.tempShield || 0);
      if (tShield > 0 && dmg > 0) {
        const blockedT = Math.min(tShield, dmg);
        G.p.tempShield = tShield - blockedT;
        dmg -= blockedT;
        addLog(`โล่ป้องกันชั่วคราวดูดซับดาเมจ -${blockedT} หน่วย!`);
      }

      const shield = Number(G.p.reactionShield || 0);
      if (shield > 0 && dmg > 0) {
        const blocked = Math.min(shield, dmg);
        G.p.reactionShield = shield - blocked;
        dmg -= blocked;
        addLog(`โล่เวท Instant ดูดซับความเสียหาย -${blocked} หน่วย!`);
      }
      if (dmg > 0) {
        G.p.hp -= dmg;
        if (isDirectAttack && dmg >= 4 && G.p.marks > 0) {
          G.p.marks = Math.max(0, G.p.marks - 1);
          addLog(`ถูกโจมตีตรงเข้า Domain แรง ${dmg} หน่วย! (-1 Domain Mark เหลือ ${G.p.marks}/${TARGET_DOMAIN_MARKS})`);
        }
      }
      return dmg;
    };

    const healPlayerReaction = (rawHeal) => {
      const amt = Math.max(0, Number(rawHeal) || 0);
      const room = Math.max(0, G.p.maxHp - G.p.hp);
      const directHeal = Math.min(room, amt);
      const overflow = amt - directHeal;
      G.p.hp += directHeal;
      if (overflow > 0) {
        G.p.reactionShield = (G.p.reactionShield || 0) + overflow;
      }
      return { directHeal, overflow };
    };

    // ฝั่งบอสเล่นทีละขั้นตอน + สกิลบอส + Field/Spell/Unit + เปิดช่วงร่าย Instant สวนกลับ
    const runBossTurn = async () => {
      if (isBattleAborted()) return;
      G.activeSide = 'boss';
      G.phase = 'BossTurn';
      G.pendingSpell = null;
      G.selectedAttacker = null;
      const fieldManaBonus = G.b.fieldCard?.effect_type === 'field_mana_boost' ? 1 : 0;
      const manaAdd = Math.min(10, G.turn) + fieldManaBonus;
      G.b.mana = Math.min(15, G.b.mana + manaAdd);
      G.b.field.forEach((u) => { u.summonedThisTurn = false; u.attacked = false; });

      if (G.turn === 1 && G.firstPlayer === 'boss') {
        G.anim.bannerText = `${G.b.name} ได้สิทธิ์เริ่มก่อน! (รอบที่ 1 ยังโจมตีไม่ได้)`;
        renderBoard();
        await sleep(1100);
      }

      // ขั้นที่ 0: สกิลบอสช่วงเริ่มเทิร์น
      if (G.b.skillCode === 'skill_balance_x' && G.turn % 2 === 0) {
        G.b.mana = Math.min(15, G.b.mana + 1);
        if (G.b.field.length > 0) {
          const weak = [...G.b.field].sort((a, b) => a.curAtk - b.curAtk)[0];
          weak.curAtk += 1;
          addLog(`สกิลบอส [ย้ายข้างสมการ]: +1 Mana และเสริม +1 ATK ให้ ${weak.name}`);
        } else {
          addLog('สกิลบอส [ย้ายข้างสมการ]: บอสได้รับ +1 Mana โบนัส');
        }
      } else if (G.b.skillCode === 'skill_dice_oracle') {
        const dice = Math.floor(Math.random() * 6) + 1;
        const pipLayouts = {
          1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]
        };
        const buildPips = (v) => Array.from({ length: 9 }, (_, i) =>
          (pipLayouts[v] || [4]).includes(i) ? '<span class="dice-pip"></span>' : '<span></span>'
        ).join('');

        playSfx('dice');
        G.anim.diceOverlay = { rolling: true, value: 1, tone: '', title: `${G.b.name} กำลังทอยลูกเต๋า...`, sub: 'ลุ้นผลพยากรณ์ 1 - 6' };
        renderBoard();
        const rollTimer = setInterval(() => {
          const cube = document.getElementById('boss-dice-cube');
          if (cube) cube.innerHTML = buildPips(Math.floor(Math.random() * 6) + 1);
        }, 85);
        await sleep(1050);
        clearInterval(rollTimer);
        if (isBattleAborted()) return;

        let tone = 'draw';
        let resultSub = '';
        if (dice <= 2) {
          tone = 'heal';
          G.b.hp = Math.min(G.b.maxHp, G.b.hp + 3);
          resultSub = 'บอสฟื้นฟู +3 HP!';
          G.anim.bannerText = `${G.b.name} ทอยเต๋าได้ [${dice}] — ฟื้นฟู +3 HP!`;
        } else if (dice <= 4) {
          tone = 'draw';
          drawCard('boss', 1, false);
          resultSub = 'บอสจั่วการ์ดเพิ่ม +1 ใบ!';
          G.anim.bannerText = `${G.b.name} ทอยเต๋าได้ [${dice}] — จั่วการ์ดเพิ่ม +1 ใบ!`;
        } else {
          tone = 'dmg';
          G.p.hp -= 2;
          G.anim.hitFlashKey = 'p_dom';
          G.anim.dmgKey = 'p_dom';
          G.anim.dmgText = '-2 HP';
          resultSub = 'ยิง Domain ของคุณ -2 HP!';
          G.anim.bannerText = `${G.b.name} ทอยเต๋าได้ [${dice}] — ยิงคุณ -2 HP!`;
        }
        G.anim.diceOverlay = { rolling: false, value: dice, tone, title: `ทอยได้แต้ม ${dice}!`, sub: resultSub };
        addLog(`สกิลบอส [ทอยเต๋าพยากรณ์]: ${G.anim.bannerText}`);
        renderBoard();
        await sleep(1450);
        G.anim.diceOverlay = null;
        G.anim.hitFlashKey = ''; G.anim.dmgKey = ''; G.anim.dmgText = '';
        if (G.p.hp <= 0) return await endGame(false, `${G.b.name} โค่นคุณด้วยลูกเต๋าพยากรณ์`);
      } else if (G.b.skillCode === 'skill_bell_curve' && G.turn % 3 === 0) {
        G.b.hp = Math.min(G.b.maxHp, G.b.hp + 2);
        G.p.field.forEach((u) => { u.curHp -= 2; });
        G.p.field.filter((x) => x.curHp <= 0).forEach((x) => G.p.graveyard.push(x));
        G.p.field = G.p.field.filter((x) => x.curHp > 0);
        G.anim.bannerText = `${G.b.name} ใช้ [คลื่นการแจกแจงปกติ] ยิง Unit คุณ -2 HP ทุกตัว!`;
        addLog('สกิลบอส [คลื่นการแจกแจงปกติ]: บอสฟื้น +2 HP และยิง Unit คุณทุกตัว -2 HP');
        renderBoard();
        await sleep(1000);
      } else if (G.b.skillCode === 'skill_factorial_fury' && G.turn % 2 === 0 && G.b.furyStacks < 4) {
        G.b.furyStacks += 1;
        G.b.atk += 1;
        G.anim.bannerText = `${G.b.name} คำรามแฟกทอเรียล! พลังโจมตีเพิ่มเป็น ${G.b.atk} ATK`;
        addLog(`สกิลบอส [คำรามแฟกทอเรียล n!]: บอสได้รับ +1 ATK ถาวร (รวม ${G.b.atk} ATK)`);
        renderBoard();
        await sleep(900);
      } else if (G.b.skillCode === 'skill_tesseract_armor' && G.turn >= 4 && G.b.field.length > 0) {
        G.b.field.forEach((u) => { u.curAtk += 1; u.curHp += 1; });
        addLog('สกิลบอส [กำแพงไฮเปอร์คิวบ์]: Unit ฝั่งบอสทุกตัวได้ +1/+1');
      } else if (G.b.skillCode === 'skill_bayes_curse') {
        if (G.p.mana > 0) G.p.mana -= 1;
        G.b.hp = Math.min(G.b.maxHp, G.b.hp + 1);
        if (G.b.hand.length < 3 && G.b.deck.length > 0) drawCard('boss', 1, false);
        addLog('สกิลบอส [ปรับความน่าจะเป็น]: ดูด -1 Mana คุณ และฟื้นฟู +1 HP');
      } else if (G.b.skillCode === 'skill_omega_overlord') {
        G.b.hp = Math.min(G.b.maxHp, G.b.hp + 2);
        G.b.field.forEach((u) => { u.curAtk += 1; });
        if (G.turn % 2 === 0) {
          G.p.hp -= 1;
          G.anim.hitFlashKey = 'p_dom';
          G.anim.dmgKey = 'p_dom';
          G.anim.dmgText = '-1 HP';
          G.anim.bannerText = `${G.b.name} ใช้ [กฎแห่งโอเมก้า] ฟื้น +2 HP และยิงคุณ -1 HP!`;
          addLog('สกิลบอส [กฎแห่งโอเมก้า]: บอสฟื้น +2 HP, Unit +1 ATK, คุณโดน -1 HP');
          renderBoard();
          await sleep(950);
          G.anim.hitFlashKey = ''; G.anim.dmgKey = ''; G.anim.dmgText = '';
          if (G.p.hp <= 0) return await endGame(false, `${G.b.name} โค่นคุณด้วยกฎแห่งโอเมก้า`);
        } else {
          addLog('สกิลบอส [กฎแห่งโอเมก้า]: บอสฟื้น +2 HP และเสริม Unit +1 ATK');
        }
      }

      // ขั้นที่ 1: บอสจั่วการ์ด
      if (G.b.deck.length > 0) {
        G.anim.bannerText = `${G.b.name} กำลังจั่วการ์ด...`;
        renderBoard();
        await sleep(850);
        if (isBattleAborted()) return;
        drawCard('boss', 1, false);
        addLog(`${G.b.name} จั่วการ์ด 1 ใบ`);
      }

      // ขั้นที่ 2A: บอสเปิดใช้งาน Field Card (ถ้ามีและ Mana พอ)
      const fIdx = G.b.hand.findIndex((c) => c.card_type === 'Field' && c.mana_cost <= G.b.mana && G.b.fieldCard?.card_code !== c.card_code);
      if (fIdx >= 0) {
        const fCard = G.b.hand.splice(fIdx, 1)[0];
        G.b.mana -= fCard.mana_cost;
        if (G.b.fieldCard) G.b.graveyard.push(G.b.fieldCard);
        G.b.fieldCard = fCard;
        if (fCard.effect_type === 'field_atk_boost') {
          const bAtk = Number(fCard.effect_data?.atk || 1);
          G.b.field.forEach((u) => { u.curAtk += bAtk; });
        } else if (fCard.effect_type === 'field_hp_boost') {
          const bHp = Number(fCard.effect_data?.hp || 3);
          G.b.field.forEach((u) => { u.curHp += bHp; });
        }
        G.anim.bannerText = `${G.b.name} เปิดใช้งาน Field: ${fCard.name}!`;
        addLog(`${G.b.name} เปิดใช้งาน Field: ${fCard.name}`);
        renderBoard();
        await sleep(950);
        if (isBattleAborted()) return;
      }

      const isHighFloorBoss = Number(dungeon.floor) >= 4 || ['ยาก', 'ยากมาก', 'บอสใหญ่'].includes(String(dungeon.difficulty || ''));
      const getPlayerEffectiveHp = () => Number(G.p.hp || 0) + Number(G.p.reactionShield || 0);
      const getBossDomainDirectDmg = () => (G.p.field.length > 0 ? Math.max(1, Math.ceil(G.b.atk * 0.5)) : G.b.atk);

      // ขั้นที่ 2B: บอสร่าย Spell ที่เข้าเงื่อนไข (สูงสุด 2 ใบต่อเทิร์น)
      let bossSpellsCast = 0;
      while (bossSpellsCast < 2 && !G.ended) {
        const playableSpells = G.b.hand
          .map((c, idx) => ({ c, idx }))
          .filter(({ c }) => {
            if (c.card_type !== 'Spell' || c.mana_cost > G.b.mana) return false;
            const ef = c.effect_type;
            if (ef === 'heal_domain') return G.b.hp < G.b.maxHp;
            if (ef === 'damage_enemy_unit' || ef === 'damage_all_enemy_units') return G.p.field.length > 0;
            if (ef === 'buff_unit_atk' || ef === 'buff_unit_hp' || ef === 'buff_all_atk' || ef === 'heal_all_units') return G.b.field.length > 0;
            return true;
          });
        let pickedSpellEntry = playableSpells[0];
        if (isHighFloorBoss && playableSpells.length > 1) {
          const effHp = getPlayerEffectiveHp();
          const lethalBurn = playableSpells.find(({ c }) => c.effect_type === 'direct_damage_enemy' && (c.effect_data?.damage || 3) >= effHp);
          if (lethalBurn) pickedSpellEntry = lethalBurn;
        }
        const sIdx = pickedSpellEntry ? pickedSpellEntry.idx : -1;
        if (sIdx < 0) break;
        const sp = G.b.hand.splice(sIdx, 1)[0];
        G.b.mana -= sp.mana_cost;
        G.b.graveyard.push(sp);
        bossSpellsCast += 1;
        const ed = sp.effect_data || {};
        const ef = sp.effect_type;

        if (ef === 'damage_enemy_unit' || ef === 'damage_all_enemy_units' || ef === 'direct_damage_enemy') {
          await maybeRunInstantReaction(`${G.b.name} กำลังจะร่ายเวท [${sp.name}]!`);
          if (isBattleAborted()) return;
        }

        if (ef === 'gain_mana') G.b.mana = Math.min(15, G.b.mana + (ed.mana || 3));
        else if (ef === 'draw') drawCard('boss', ed.count || 2, false);
        else if (ef === 'heal_domain') G.b.hp = Math.min(G.b.maxHp, G.b.hp + (ed.heal || 4));
        else if (ef === 'direct_damage_enemy') applyPlayerDamage(ed.damage || 3);
        else if (ef === 'buff_unit_atk' && G.b.field.length > 0) G.b.field[0].curAtk += (ed.atk || 2);
        else if (ef === 'buff_unit_hp' && G.b.field.length > 0) G.b.field[0].curHp += (ed.hp || 4);
        else if (ef === 'buff_all_atk') G.b.field.forEach((u) => { u.curAtk += (ed.atk || 2); });
        else if (ef === 'heal_all_units') G.b.field.forEach((u) => { u.curHp += (ed.heal || 2); });
        else if (ef === 'damage_enemy_unit' && G.p.field.length > 0) {
          G.p.field[0].curHp -= (ed.damage || 3);
          G.p.field.filter((x) => x.curHp <= 0).forEach((x) => G.p.graveyard.push(x));
          G.p.field = G.p.field.filter((x) => x.curHp > 0);
        } else if (ef === 'damage_all_enemy_units') {
          G.p.field.forEach((u) => { u.curHp -= (ed.damage || 3); });
          G.p.field.filter((x) => x.curHp <= 0).forEach((x) => G.p.graveyard.push(x));
          G.p.field = G.p.field.filter((x) => x.curHp > 0);
        }
        G.anim.bannerText = `${G.b.name} ร่ายเวท ${sp.name}!`;
        addLog(`${G.b.name} ร่ายเวท: ${sp.name}`);
        renderBoard();
        await sleep(1050);
        if (isBattleAborted()) return;
        if (G.p.hp <= 0) return await endGame(false, `${G.b.name} โค่นคุณด้วยเวท ${sp.name}`);
      }

      // ขั้นที่ 2C: บอสอัญเชิญ Unit ทีละใบ (พร้อมผล Field & สกิลปีทาโกรัส)
      while (!G.ended && G.b.field.length < 5) {
        const uIdx = G.b.hand
          .map((c, idx) => ({ c, idx }))
          .filter((x) => x.c.card_type === 'Unit' && x.c.mana_cost <= G.b.mana)
          .sort((a, b) => a.c.mana_cost - b.c.mana_cost)[0]?.idx;
        if (uIdx === undefined) break;

        const u = G.b.hand.splice(uIdx, 1)[0];
        G.b.mana -= u.mana_cost;

        const fAtk = G.b.fieldCard?.effect_type === 'field_atk_boost' ? Number(G.b.fieldCard.effect_data?.atk || 1) : 0;
        const fHp = G.b.fieldCard?.effect_type === 'field_hp_boost' ? Number(G.b.fieldCard.effect_data?.hp || 3) : 0;
        const skillHp = G.b.skillCode === 'skill_pythagoras_wall' ? 2 : 0;
        const unitObj = {
          ...u,
          curAtk: Number(u.atk) + fAtk + (u.effect_type === 'buff_self_atk' ? Number(u.effect_data?.atk || 1) : 0),
          curHp: Number(u.hp) + fHp + skillHp,
          summonedThisTurn: true,
          attacked: false
        };

        if (u.effect_type === 'direct_damage_enemy') G.p.hp -= Number(u.effect_data?.damage || 1);
        if (u.effect_type === 'heal_domain') G.b.hp = Math.min(G.b.maxHp, G.b.hp + Number(u.effect_data?.heal || 2));
        if (u.effect_type === 'draw') drawCard('boss', Number(u.effect_data?.count || 1), false);
        if (u.effect_type === 'heal_all_units') G.b.field.forEach((x) => { x.curHp += Number(u.effect_data?.heal || 2); });
        if (u.effect_type === 'damage_enemy_unit' && G.p.field.length > 0) {
          G.p.field[0].curHp -= Number(u.effect_data?.damage || 2);
          G.p.field.filter((x) => x.curHp <= 0).forEach((x) => G.p.graveyard.push(x));
          G.p.field = G.p.field.filter((x) => x.curHp > 0);
        }

        G.b.field.push(unitObj);
        G.anim.bossSummonedIdx = G.b.field.length - 1;
        G.anim.bannerText = `${G.b.name} อัญเชิญ ${u.name}! (${unitObj.curAtk}/${unitObj.curHp})`;
        addLog(`${G.b.name} อัญเชิญ ${u.name} (${unitObj.curAtk}/${unitObj.curHp})`);
        renderBoard();
        await sleep(1150);
        if (isBattleAborted()) return;
        G.anim.bossSummonedIdx = -1;
        if (G.p.hp <= 0) return await endGame(false, `${G.b.name} โค่นคุณด้วยพลังของ ${u.name}`);
      }

      // ขั้นที่ 3: บอสโจมตีทีละตัว
      const canBossAttack = !(G.turn === 1 && G.firstPlayer === 'boss');
      if (canBossAttack) {
        const actedBossUids = new Set();
        let lethalAnnounced = false;
        while (!G.ended) {
          const bIdx = G.b.field.findIndex((x) => x && !x.summonedThisTurn && !x.attacked && !actedBossUids.has(x.uid));
          if (bIdx < 0) break;
          const u = G.b.field[bIdx];
          actedBossUids.add(u.uid);
          u.attacked = true;

          G.anim.attackerKey = `b_u_${bIdx}`;
          G.anim.bannerText = `${u.name} กำลังเล็งเป้าหมายโจมตี...`;
          renderBoard();
          await sleep(850);
          if (isBattleAborted()) return;

          await maybeRunInstantReaction(`${u.name} (${u.curAtk} ATK) กำลังจะโจมตี!`);
          if (isBattleAborted()) return;
          if (u.curHp <= 0) {
            addLog(`${u.name} ถูกทำลายด้วยเวท Instant ก่อนโจมตี!`);
            G.anim.attackerKey = '';
            continue;
          }

          const remainingUnitsDmg = G.b.field.reduce((sum, x) => {
            if (!x || x.curHp <= 0) return sum;
            if (x.uid === u.uid) return sum + Number(x.curAtk || 0);
            if (!x.summonedThisTurn && !x.attacked && !actedBossUids.has(x.uid)) {
              return sum + Number(x.curAtk || 0);
            }
            return sum;
          }, 0);
          const totalPotentialDirectDmg = remainingUnitsDmg + getBossDomainDirectDmg();
          const isLethalUnitGoFace = isHighFloorBoss && totalPotentialDirectDmg >= getPlayerEffectiveHp();

          if (isLethalUnitGoFace && !lethalAnnounced) {
            lethalAnnounced = true;
            addLog(`[Lethal Check] ${G.b.name} คำนวณดาเมจรวม (${totalPotentialDirectDmg} หน่วย) เพียงพอปิดเกม — สั่งโจมตีตรงทันที!`);
          }

          if (!isLethalUnitGoFace && G.p.field.length > 0 && Math.random() < 0.65) {
            const tIdx = Math.floor(Math.random() * G.p.field.length);
            const pu = G.p.field[tIdx];
            pu.curHp -= u.curAtk;
            u.curHp -= pu.curAtk;
            G.anim.hitFlashKey = `p_u_${tIdx}`;
            G.anim.dmgKey = `p_u_${tIdx}`;
            G.anim.dmgText = `-${u.curAtk}`;
            G.anim.bannerText = `${u.name} ปะทะ ${pu.name}! (-${u.curAtk} / -${pu.curAtk})`;
            addLog(`${u.name} ปะทะ ${pu.name} (-${u.curAtk} / -${pu.curAtk})`);
            if (pu.curHp > 0) triggerPlayerDomainEvent('unit_survive');
            renderBoard();
            await sleep(1200);
            if (isBattleAborted()) return;
            if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
          } else {
            const dealt = applyPlayerDamage(u.curAtk, true);
            G.anim.hitFlashKey = 'p_dom';
            G.anim.dmgKey = 'p_dom';
            G.anim.dmgText = dealt > 0 ? `-${dealt} HP` : 'ป้องกัน!';
            G.anim.bannerText = dealt > 0 ? `${u.name} โจมตีคุณ -${dealt} HP!` : `${u.name} โจมตีแต่ถูกป้องกันได้ทั้งหมด!`;
            addLog(dealt > 0 ? `${u.name} โจมตีคุณ -${dealt} HP!` : `${u.name} โจมตีแต่ถูกโล่เวทป้องกันไว้!`);
            renderBoard();
            await sleep(1200);
            if (isBattleAborted()) return;
          }

          G.anim.attackerKey = '';
          G.anim.hitFlashKey = '';
          G.anim.dmgKey = '';
          G.anim.dmgText = '';

          const deadP = G.p.field.filter((x) => x.curHp <= 0);
          if (deadP.length > 0) G.p.lostUnitThisTurn = true;
          deadP.forEach((x) => G.p.graveyard.push(x));
          G.p.field = G.p.field.filter((x) => x.curHp > 0);

          if (G.p.hp <= 0) return await endGame(false, `${G.b.name} ลด HP ของคุณเหลือ 0`);
        }

        G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u)); G.b.field = G.b.field.filter((u) => u.curHp > 0);

        if (isBattleAborted()) return;
        G.anim.attackerKey = 'boss_dom';
        const incomingBossDmg = getBossDomainDirectDmg();
        const isBossDomainLethal = isHighFloorBoss && incomingBossDmg >= getPlayerEffectiveHp();
        if (isBossDomainLethal && !lethalAnnounced) {
          lethalAnnounced = true;
          addLog(`[Lethal Check] ${G.b.name} มีพลังโจมตีตรง (${incomingBossDmg}) พอปิดเกม — เล็งโจมตีตรงทันที!`);
        }
        const bossHitUnit = !isBossDomainLethal && G.p.field.length > 0 && Math.random() < 0.5;
        G.anim.bannerText = bossHitUnit
          ? `${G.b.name} เตรียมโจมตีเคลียร์ Unit หน้าบ้านของคุณ!`
          : `${G.b.name} เตรียมโจมตีตรง${isBossDomainLethal ? ' (ปิดเกม!)' : ''} (${G.p.field.length > 0 ? 'Unit ช่วยรับลดดาเมจ 50%' : 'ไร้ Unit ป้องกัน'})!`;
        renderBoard();
        await sleep(850);
        if (isBattleAborted()) return;

        await maybeRunInstantReaction(
          bossHitUnit && G.p.field.length > 0
            ? `${G.b.name} กำลังจะโจมตี Unit ของคุณ (-${G.b.atk} HP)!`
            : `${G.b.name} กำลังจะโจมตีตรง (-${incomingBossDmg} HP)!`
        );
        if (isBattleAborted()) return;

        const isBossDomainLethalNow = isHighFloorBoss && getBossDomainDirectDmg() >= getPlayerEffectiveHp();
        if (bossHitUnit && !isBossDomainLethalNow && G.p.field.length > 0) {
          const tIdx = Math.floor(Math.random() * G.p.field.length);
          const pu = G.p.field[tIdx];
          pu.curHp -= G.b.atk;
          G.anim.hitFlashKey = `p_u_${tIdx}`;
          G.anim.dmgKey = `p_u_${tIdx}`;
          G.anim.dmgText = `-${G.b.atk}`;
          G.anim.bannerText = `${G.b.name} โจมตีใส่ ${pu.name} -${G.b.atk} HP!`;
          addLog(`${G.b.name} โจมตีใส่ Unit ${pu.name} (-${G.b.atk} HP)`);
          if (pu.curHp > 0) triggerPlayerDomainEvent('unit_survive');
          renderBoard();
          await sleep(1200);
          if (isBattleAborted()) return;
          const deadByBoss = G.p.field.filter((x) => x.curHp <= 0);
          if (deadByBoss.length > 0) G.p.lostUnitThisTurn = true;
          deadByBoss.forEach((x) => G.p.graveyard.push(x));
          G.p.field = G.p.field.filter((x) => x.curHp > 0);
          if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
        } else {
          const finalBossDmg = G.p.field.length > 0 ? Math.max(1, Math.ceil(G.b.atk * 0.5)) : G.b.atk;
          const dealtBoss = applyPlayerDamage(finalBossDmg, G.p.field.length === 0);
          G.anim.hitFlashKey = 'p_dom';
          G.anim.dmgKey = 'p_dom';
          G.anim.dmgText = dealtBoss > 0 ? `-${dealtBoss} HP` : 'ป้องกัน!';
          G.anim.bannerText = dealtBoss > 0
            ? `${G.b.name} โจมตีใส่คุณ -${dealtBoss} HP!${G.p.field.length > 0 ? ' (Unit ช่วยรับครึ่งหนึ่ง)' : ''}`
            : `${G.b.name} โจมตีแต่ถูกป้องกันได้ทั้งหมด!`;
          addLog(dealtBoss > 0
            ? `${G.b.name} โจมตีใส่คุณ -${dealtBoss} HP!${G.p.field.length > 0 ? ' (มี Unit กันจึงลดดาเมจ 50%)' : ''}`
            : `${G.b.name} โจมตีแต่ถูกโล่เวทป้องกันไว้!`);
          renderBoard();
          await sleep(1200);
        }

        G.anim.attackerKey = '';
        G.anim.hitFlashKey = '';
        G.anim.dmgKey = '';
        G.anim.dmgText = '';
      }

      G.p.reactionShield = 0;
      G.anim.bannerText = 'จบเทิร์นของบอส — เตรียมเข้าสู่เทิร์นของคุณ!';
      renderBoard();
      await sleep(700);
      G.anim.bannerText = '';
      if (isBattleAborted()) return;
      if (G.p.hp <= 0) return await endGame(false, `${G.b.name} ลด HP ของคุณเหลือ 0`);
      if (G.firstPlayer === 'player') G.turn += 1;
      startPlayerTurn();
    };

    const endPlayerTurn = async () => {
      if (G.phase === 'BossTurn' || G.ended) return;
      if (G.phase === 'Dice') {
        return Swal.fire('ยังไม่ได้ทอยลูกเต๋า', 'กรุณากดปุ่มทอยลูกเต๋าเทพพยากรณ์ก่อนครับ', 'info');
      }
      if (G.phase === 'Draw') {
        return Swal.fire('ยังไม่ได้จั่วการ์ด', 'กรุณาคลิกที่กองเด็คด้านซ้ายเพื่อจั่วการ์ดก่อนครับ', 'info');
      }

      if (G.p.hand.length > 7) {
        const needDrop = G.p.hand.length - 7;
        const pickedIndices = await promptSharedDiscardModal(G.p.hand, needDrop, 'ทิ้งการ์ดที่เลือก');
        if (!pickedIndices) return;
        [...pickedIndices].sort((a, b) => b - a).forEach((idx) => {
          const dropped = G.p.hand.splice(idx, 1)[0];
          if (dropped) {
            G.p.graveyard.push(dropped);
            addLog(`มือเกิน 7 ใบ: เลือกทิ้ง ${dropped.name} ลงสุสาน`);
          }
        });
      }

      G.p.tempTurnAtk = 0;
      G.pendingSkill = null;
      triggerPlayerDomainEvent('leave_main');
      triggerPlayerDomainEvent('end_turn');
      recordPveActionStep(runId, {
        floor: dungeon.floor, action: 'end_turn', turn: G.turn,
        player_hp: G.p.hp, boss_hp: G.b.hp, player_marks: G.p.marks, mana: G.p.mana
      });
      if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
      if (G.firstPlayer === 'boss') G.turn += 1;
      G.phase = 'BossTurn';
      await persistPveState();
      await runBossTurn();
    };

    // ยืนยันใช้ Spell / สกิล Unit ที่ต้องเลือกเป้าหมายยูนิต
    const resolvePendingSpellTarget = async (targetIdx) => {
      const ps = G.pendingSpell;
      if (!ps) return;
      const { handIdx, card, targetSide, isUnitSummon, isReaction } = ps;
      const d = card.effect_data || {};

      G.p.mana -= card.mana_cost;
      G.p.hand.splice(handIdx, 1);
      playSfx(isUnitSummon ? 'cardPlay' : 'spell');

      if (isUnitSummon) {
        const clsUnitAtk = tcgProfile.class_selected ? Number(playerClass?.bonus_unit_atk || 0) : 0;
        const fieldAtk = (G.p.fieldCard?.effect_type === 'field_atk_boost' ? Number(G.p.fieldCard.effect_data?.atk || 1) : 0) + clsUnitAtk;
        const fieldHp = G.p.fieldCard?.effect_type === 'field_hp_boost' ? Number(G.p.fieldCard.effect_data?.hp || 3) : 0;
        const unit = {
          ...card,
          curAtk: Number(card.atk) + fieldAtk,
          curHp: Number(card.hp) + fieldHp,
          summonedThisTurn: true,
          attacked: false
        };
        applyFirstUnitBonuses(unit);
        G.p.field.push(unit);
        const dmgVal = d.damage || 2;
        const enemyUnit = G.b.field[targetIdx];
        if (enemyUnit) {
          enemyUnit.curHp -= dmgVal;
          if (enemyUnit.curHp <= 0) triggerPlayerDomainEvent('kill_enemy_unit');
          addLog(`ลง Unit: ${card.name} (${unit.curAtk}/${unit.curHp}) และยิง ${enemyUnit.name} -${dmgVal} HP!`);
        } else {
          addLog(`ลง Unit: ${card.name} (${unit.curAtk}/${unit.curHp})`);
        }
        G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u));
        G.b.field = G.b.field.filter((u) => u.curHp > 0);
        triggerPlayerDomainEvent('summon_unit', { cost: card.mana_cost });
      } else {
        G.p.graveyard.push(card);
        const eff = card.effect_type;
        if (targetSide === 'ally') {
          const allyUnit = G.p.field[targetIdx];
          if (allyUnit) {
            if (eff === 'buff_unit_atk') allyUnit.curAtk += (d.atk || 3);
            else if (eff === 'buff_unit_hp') {
              allyUnit.curHp += (d.hp || 4);
              triggerPlayerDomainEvent('hp_support');
            }
          }
        } else {
          const spBonus = (clsActive ? Number(playerClass?.bonus_spell_dmg || 0) : 0) + getFirstSpellBonusPower();
          const enemyUnit = G.b.field[targetIdx];
          if (enemyUnit) {
            enemyUnit.curHp -= ((d.damage || 4) + spBonus);
            if (enemyUnit.curHp <= 0) triggerPlayerDomainEvent('kill_enemy_unit');
          }
          G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u));
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
        }
        triggerFirstSpellBonuses();
        triggerPlayerDomainEvent('cast_spell', {
          isReaction: Boolean(isReaction),
          isInstant: Boolean(isReaction) || /instant|counter|quick/i.test(String(card.spell_timing || '')),
          isDamage: eff === 'damage_enemy_unit'
        });
        addLog(`${isReaction ? 'ร่าย Instant สวนกลับ' : 'ร่าย Spell'}: ${card.name}!`);
      }

      recordPveActionStep(runId, {
        floor: dungeon.floor, action: 'play_card', turn: G.turn,
        card_code: card.card_code, mana_cost: card.mana_cost,
        player_hp: G.p.hp, boss_hp: G.b.hp, player_marks: G.p.marks, mana: G.p.mana
      });
      G.pendingSpell = null;
      if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
      if (isReaction && G.anim.reactionResolve) {
        G.anim.reactionResolve('cast');
        return;
      }
      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      persistPveState();
      renderBoard();
    };

    const playHandCard = async (handIdx) => {
      const card = G.p.hand[handIdx];
      if (!card) return;

      // กรณีร่ายเวท Instant สวนกลับในเทิร์นบอส
      if (G.phase === 'BossTurn') {
        if (!G.anim.reactionPrompt) return;
        if (!isInstantSpellPlayable(card)) {
          return Swal.fire('ใช้ไม่ได้ตอนนี้', 'ในช่วงเทิร์นบอสใช้ได้เฉพาะเวท Spell ประเภท Instant และมี Mana พอเท่านั้นครับ', 'info');
        }
        const eff = card.effect_type;
        const d = card.effect_data || {};
        if (eff === 'buff_unit_atk' || eff === 'buff_unit_hp') {
          G.pendingSpell = { handIdx, card, targetSide: 'ally', isReaction: true };
          renderBoard();
          return;
        }
        if (eff === 'damage_enemy_unit') {
          G.pendingSpell = { handIdx, card, targetSide: 'enemy', isReaction: true };
          renderBoard();
          return;
        }

        playSfx('spell');
        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        G.p.graveyard.push(card);

        const spPowerReaction = (clsActive ? Number(playerClass?.bonus_spell_dmg || 0) : 0) + getFirstSpellBonusPower();
        if (eff === 'draw') drawCard('player', d.count || 2, true, false);
        else if (eff === 'gain_mana') G.p.mana = Math.min(15, G.p.mana + (d.mana || 3));
        else if (eff === 'direct_damage_enemy') applyBossDamage((d.damage || 5) + spPowerReaction, false);
        else if (eff === 'heal_domain') {
          healPlayerReaction((d.heal || 5) + spPowerReaction);
          triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'buff_all_atk') G.p.field.forEach((u) => { u.curAtk += (d.atk || 2); });
        else if (eff === 'buff_all_hp') {
          G.p.field.forEach((u) => { u.curHp += (d.hp || 3); });
          if (G.p.field.length > 0) triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'heal_all_units') {
          G.p.field.forEach((u) => { u.curHp += (d.heal || 3) + spPowerReaction; });
          if (G.p.field.length > 0) triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'damage_all_enemy_units') {
          const beforeB = G.b.field.length;
          G.b.field.forEach((u) => { u.curHp -= ((d.damage || 3) + spPowerReaction); });
          G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u)); G.b.field = G.b.field.filter((u) => u.curHp > 0);
          if (G.b.field.length < beforeB) triggerPlayerDomainEvent('kill_enemy_unit');
        } else if (eff === 'add_domain_mark_and_buff') {
          grantPlayerMarksCapped(G, d.marks || 1, `การ์ด ${card.name}`, addLog);
          G.p.atk += (d.atk || 2);
        } else if (eff === 'add_domain_mark_and_heal') {
          grantPlayerMarksCapped(G, d.marks || 1, `การ์ด ${card.name}`, addLog);
          healPlayerReaction(d.heal || 6);
        } else if (eff === 'add_domain_mark_and_draw') {
          grantPlayerMarksCapped(G, d.marks || 1, `การ์ด ${card.name}`, addLog);
          drawCard('player', d.count || 2, true, false);
        }

        triggerFirstSpellBonuses();
        if (!eff.startsWith('add_domain_mark')) {
          triggerPlayerDomainEvent('cast_spell', {
            isReaction: true,
            isInstant: true,
            isDamage: ['direct_damage_enemy', 'damage_enemy_unit', 'damage_all_enemy_units'].includes(eff)
          });
        }
        addLog(`ร่าย Instant สวนกลับ: ${card.name}!`);
        recordPveActionStep(runId, {
          floor: dungeon.floor, action: 'play_card', turn: G.turn,
          card_code: card.card_code, mana_cost: card.mana_cost,
          player_hp: G.p.hp, boss_hp: G.b.hp, player_marks: G.p.marks, mana: G.p.mana
        });
        if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
        if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
        if (G.anim.reactionResolve) G.anim.reactionResolve('cast');
        return;
      }

      if (G.phase === 'Draw') return Swal.fire('ช่วงจั่วการ์ด', 'คลิกที่กองเด็คด้านซ้ายเพื่อจั่วการ์ดก่อนครับ!', 'info');
      if (G.phase !== 'Main') return Swal.fire('ไม่ใช่ Main Phase', 'ลงการ์ดได้เฉพาะช่วง Main Phase ครับ', 'info');
      if (card.mana_cost > G.p.mana) return Swal.fire('Mana ไม่พอ', `ต้องใช้ ${card.mana_cost} Mana`, 'warning');

      if (card.card_type === 'Unit') {
        if (G.p.field.length >= 5) {
          const pickedSacIdx = await promptSharedSacrificeModal(G.p.field, card.name);
          if (pickedSacIdx === null) return;
          const removedUnit = G.p.field.splice(pickedSacIdx, 1)[0];
          if (removedUnit) {
            G.p.graveyard.push(removedUnit);
            addLog(`สับเปลี่ยนสนาม: ส่ง ${removedUnit.name} ลงสุสานเพื่อลง ${card.name}`);
          }
        }
        if (card.effect_type === 'damage_enemy_unit' && G.b.field.length > 0) {
          G.pendingSpell = { handIdx, card, targetSide: 'enemy', isUnitSummon: true };
          renderBoard();
          return;
        }
        playSfx('cardPlay');
        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        const clsUnitAtk = tcgProfile.class_selected ? Number(playerClass?.bonus_unit_atk || 0) : 0;
        const fieldAtk = (G.p.fieldCard?.effect_type === 'field_atk_boost' ? Number(G.p.fieldCard.effect_data?.atk || 1) : 0) + clsUnitAtk;
        const fieldHp = G.p.fieldCard?.effect_type === 'field_hp_boost' ? Number(G.p.fieldCard.effect_data?.hp || 3) : 0;
        const unit = {
          ...card,
          curAtk: Number(card.atk) + fieldAtk,
          curHp: Number(card.hp) + fieldHp,
          summonedThisTurn: true,
          attacked: false
        };
        if (card.effect_type === 'buff_self_atk') unit.curAtk += (card.effect_data?.atk || 1);
        if (card.effect_type === 'direct_damage_enemy') applyBossDamage(card.effect_data?.damage || 2, false);
        if (card.effect_type === 'add_domain_mark') grantPlayerMarksCapped(G, card.effect_data?.marks || 1, `Unit ${card.name}`, addLog);
        if (card.effect_type === 'draw') drawCard('player', card.effect_data?.count || 1, true);
        if (card.effect_type === 'gain_mana') G.p.mana = Math.min(15, G.p.mana + (card.effect_data?.mana || 1));
        if (card.effect_type === 'heal_domain') {
          G.p.hp = Math.min(G.p.maxHp, G.p.hp + (card.effect_data?.heal || 3));
          triggerPlayerDomainEvent('hp_support');
        }
        if (card.effect_type === 'heal_all_units') {
          G.p.field.forEach((u) => { u.curHp += (card.effect_data?.heal || 2); });
          if (G.p.field.length > 0) triggerPlayerDomainEvent('hp_support');
        }
        if (card.effect_type === 'damage_all_enemy_units') {
          const beforeB = G.b.field.length;
          G.b.field.forEach((u) => { u.curHp -= (card.effect_data?.damage || 2); });
          G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u)); G.b.field = G.b.field.filter((u) => u.curHp > 0);
          if (G.b.field.length < beforeB) triggerPlayerDomainEvent('kill_enemy_unit');
        }
        applyFirstUnitBonuses(unit);
        G.p.field.push(unit);
        addLog(`ลง Unit: ${card.name} (${unit.curAtk}/${unit.curHp})`);
        triggerPlayerDomainEvent('summon_unit', { cost: card.mana_cost });
      } else if (card.card_type === 'Field') {
        playSfx('cardPlay');
        const prevFieldName = G.p.fieldCard?.name || '';
        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        if (G.p.fieldCard) G.p.graveyard.push(G.p.fieldCard);
        G.p.fieldCard = card;
        addLog(`เปิดใช้งาน Field: ${card.name}`);
        triggerPlayerDomainEvent('play_field', { isNewFieldName: prevFieldName !== card.name });
      } else if (card.card_type === 'Spell') {
        const eff = card.effect_type;
        const d = card.effect_data || {};

        // ตรวจสอบ Spell ที่ต้องให้ผู้เล่นเลือกเป้าหมายยูนิต
        if (eff === 'buff_unit_atk' || eff === 'buff_unit_hp') {
          if (G.p.field.length === 0) return Swal.fire('ยังไม่มีเป้าหมาย', 'ต้องมี Unit ของคุณบนสนามอย่างน้อย 1 ตัวก่อนครับ', 'warning');
          G.pendingSpell = { handIdx, card, targetSide: 'ally' };
          renderBoard();
          return;
        }
        if (eff === 'damage_enemy_unit') {
          if (G.b.field.length === 0) return Swal.fire('ยังไม่มีเป้าหมาย', 'ไม่มี Unit ฝั่งบอสให้โจมตีครับ', 'warning');
          G.pendingSpell = { handIdx, card, targetSide: 'enemy' };
          renderBoard();
          return;
        }

        playSfx('spell');
        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        G.p.graveyard.push(card);

        const spPowerMain = (clsActive ? Number(playerClass?.bonus_spell_dmg || 0) : 0) + getFirstSpellBonusPower();
        if (eff === 'draw') drawCard('player', d.count || 2, true, false);
        else if (eff === 'gain_mana') G.p.mana = Math.min(15, G.p.mana + (d.mana || 3));
        else if (eff === 'direct_damage_enemy') applyBossDamage((d.damage || 5) + spPowerMain, false);
        else if (eff === 'heal_domain') {
          healPlayerReaction((d.heal || 5) + spPowerMain);
          triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'buff_all_atk') G.p.field.forEach((u) => { u.curAtk += (d.atk || 2); });
        else if (eff === 'buff_all_hp') {
          G.p.field.forEach((u) => { u.curHp += (d.hp || 3); });
          if (G.p.field.length > 0) triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'heal_all_units') {
          G.p.field.forEach((u) => { u.curHp += (d.heal || 3) + spPowerMain; });
          if (G.p.field.length > 0) triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'damage_all_enemy_units') {
          const beforeB = G.b.field.length;
          G.b.field.forEach((u) => { u.curHp -= ((d.damage || 3) + spPowerMain); });
          G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u)); G.b.field = G.b.field.filter((u) => u.curHp > 0);
          if (G.b.field.length < beforeB) triggerPlayerDomainEvent('kill_enemy_unit');
        } else if (eff === 'add_domain_mark_and_buff') {
          grantPlayerMarksCapped(G, d.marks || 1, `การ์ด ${card.name}`, addLog);
          G.p.atk += (d.atk || 2);
        } else if (eff === 'add_domain_mark_and_heal') {
          grantPlayerMarksCapped(G, d.marks || 1, `การ์ด ${card.name}`, addLog);
          healPlayerReaction(d.heal || 6);
        } else if (eff === 'add_domain_mark_and_draw') {
          grantPlayerMarksCapped(G, d.marks || 1, `การ์ด ${card.name}`, addLog);
          drawCard('player', d.count || 2, true, false);
        }

        triggerFirstSpellBonuses();
        if (!eff.startsWith('add_domain_mark')) {
          triggerPlayerDomainEvent('cast_spell', {
            isReaction: false,
            isInstant: /instant|counter|quick/i.test(String(card.spell_timing || '')),
            isDamage: ['direct_damage_enemy', 'damage_enemy_unit', 'damage_all_enemy_units'].includes(eff)
          });
        }
        addLog(`ร่าย Spell: ${card.name}`);
      }

      recordPveActionStep(runId, {
        floor: dungeon.floor, action: 'play_card', turn: G.turn,
        card_code: card.card_code, mana_cost: card.mana_cost,
        player_hp: G.p.hp, boss_hp: G.b.hp, player_marks: G.p.marks, mana: G.p.mana
      });
      if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      persistPveState();
      renderBoard();
    };

    const resolvePendingSkillTarget = async (targetIdx) => {
      const ps = G.pendingSkill;
      if (!ps) return;
      const { skill, dmg, healDomain } = ps;
      const enemyUnit = G.b.field[targetIdx];
      if (!enemyUnit) {
        G.pendingSkill = null;
        renderBoard();
        return;
      }

      playSfx('spell');
      G.skillUsed[skill.code] = true;
      enemyUnit.curHp -= dmg;
      if (enemyUnit.curHp <= 0) triggerPlayerDomainEvent('kill_enemy_unit');
      G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u));
      G.b.field = G.b.field.filter((u) => u.curHp > 0);

      if (healDomain > 0) {
        G.p.hp = Math.min(G.p.maxHp, G.p.hp + healDomain);
        triggerPlayerDomainEvent('hp_support');
      }

      addLog(`[สกิล] ${skill.name}: ยิง ${dmg} DMG ใส่ ${enemyUnit.name}${healDomain > 0 ? ` และฮีล Domain +${healDomain} HP` : ''}!`);
      G.pendingSkill = null;

      recordPveActionStep(runId, {
        floor: dungeon.floor, action: 'active_skill', turn: G.turn,
        card_code: skill.code, dmg,
        player_hp: G.p.hp, boss_hp: G.b.hp, player_marks: G.p.marks, mana: G.p.mana
      });
      if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      persistPveState();
      renderBoard();
    };

    const rollSkillDiceOverlay = async (title, sub) => {
      playSfx('dice');
      const pipLayouts = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
      const buildPips = (v) => Array.from({ length: 9 }, (_, i) =>
        (pipLayouts[v] || [4]).includes(i) ? '<span class="dice-pip"></span>' : '<span></span>'
      ).join('');
      G.anim.diceOverlay = { rolling: true, value: 1, tone: '', title, sub };
      renderBoard();
      const rollTimer = setInterval(() => {
        const cube = document.getElementById('boss-dice-cube');
        if (cube) cube.innerHTML = buildPips(Math.floor(Math.random() * 6) + 1);
      }, 80);
      await sleep(900);
      clearInterval(rollTimer);
      const dice = Math.floor(Math.random() * 6) + 1;
      G.anim.diceOverlay = {
        rolling: false,
        value: dice,
        tone: dice >= 4 ? 'heal' : 'draw',
        title: `ทอยได้แต้ม ${dice}!`,
        sub: dice >= 4 ? 'ออกแต้มสูง (4-6)!' : 'ออกแต้มต่ำ (1-3)!'
      };
      renderBoard();
      await sleep(1050);
      G.anim.diceOverlay = null;
      return dice;
    };

    const activateEquippedSkill = async (skillCode) => {
      if (G.phase !== 'Main' || G.ended || G.pendingSpell || G.pendingSkill || G.anim.diceOverlay) return;
      const sk = (G.skills || []).find((s) => s.code === skillCode && s.skill_type === 'active');
      if (!sk || G.skillUsed[sk.code]) return;

      const ev = sk.effect_value || {};
      const ec = sk.effect_code;

      // สกิลที่ต้องเลือกเป้าหมาย Unit ศัตรู
      if (['active_dmg_enemy_unit', 'active_unit_dmg_heal_domain', 'active_dice_dmg_unit'].includes(ec)) {
        if (G.b.field.length === 0) {
          return Swal.fire('ยังไม่มีเป้าหมาย', 'ฝั่งบอสต้องมี Unit บนสนามอย่างน้อย 1 ตัวก่อนครับ', 'info');
        }
        let dmg = Number(ev.dmg || 1);
        const healDomain = Number(ev.heal || 0);
        if (ec === 'active_dice_dmg_unit') {
          G.skillUsed[sk.code] = true;
          const dice = await rollSkillDiceOverlay(sk.name, 'ทอยเต๋า 1-6 (4-6 = ยิง 2 DMG | 1-3 = ยิง 1 DMG)');
          if (isBattleAborted()) return;
          dmg = dice >= 4 ? Number(ev.high_dmg || 2) : Number(ev.low_dmg || 1);
          addLog(`[สกิล] ${sk.name}: ทอยเต๋าได้ [${dice}] ➔ เตรียมยิง ${dmg} DMG!`);
        }
        G.pendingSkill = { skill: sk, dmg, healDomain };
        if (G.b.field.length === 1) {
          await resolvePendingSkillTarget(0);
        } else {
          renderBoard();
        }
        return;
      }

      if (ec === 'active_heal_all_units' && G.p.field.length === 0) {
        return Swal.fire('ยังไม่มีเป้าหมาย', 'คุณต้องมี Unit บนสนามอย่างน้อย 1 ตัวก่อนครับ', 'info');
      }

      playSfx('spell');
      G.skillUsed[sk.code] = true;
      let dmgDealt = 0;

      if (ec === 'active_gain_mana') {
        const m = Number(ev.mana || 1);
        G.p.mana = Math.min(15, G.p.mana + m);
        addLog(`[สกิล] ${sk.name}: ได้รับ +${m} Mana (${G.p.mana}/15)`);
      } else if (ec === 'active_heal_domain') {
        const h = Number(ev.heal || 3);
        G.p.hp = Math.min(G.p.maxHp, G.p.hp + h);
        triggerPlayerDomainEvent('hp_support');
        addLog(`[สกิล] ${sk.name}: ฟื้นฟู +${h} HP ให้ Domain`);
      } else if (ec === 'active_draw') {
        const dCnt = Number(ev.draw || 1);
        drawCard('player', dCnt, true);
        addLog(`[สกิล] ${sk.name}: จั่วการ์ดเพิ่ม +${dCnt} ใบ`);
      } else if (ec === 'active_boss_dmg_mana') {
        const d = Number(ev.dmg || 1);
        const m = Number(ev.mana || 1);
        dmgDealt = applyBossDamage(d, false);
        G.p.mana = Math.min(15, G.p.mana + m);
        addLog(`[สกิล] ${sk.name}: ยิง ${dmgDealt} DMG ใส่บอส และรับ +${m} Mana!`);
      } else if (ec === 'active_heal_all_units') {
        const h = Number(ev.heal || 2);
        G.p.field.forEach((u) => { u.curHp += h; });
        triggerPlayerDomainEvent('hp_support');
        addLog(`[สกิล] ${sk.name}: ฟื้นฟู +${h} HP ให้ Unit ฝ่ายเราทุกตัว`);
      } else if (ec === 'active_dice_mana') {
        const dice = await rollSkillDiceOverlay(sk.name, 'ทอยเต๋า 1-6 (4-6 = +2 Mana | 1-3 = +1 Mana)');
        if (isBattleAborted()) return;
        const m = dice >= 4 ? Number(ev.high_mana || 2) : Number(ev.low_mana || 1);
        G.p.mana = Math.min(15, G.p.mana + m);
        addLog(`[สกิล] ${sk.name}: ทอยได้ [${dice}] ได้รับ +${m} Mana!`);
      } else if (ec === 'active_draw_and_dmg_unit') {
        drawCard('player', Number(ev.draw || 1), true);
        if (G.b.field.length > 0) {
          G.pendingSkill = { skill: sk, dmg: Number(ev.dmg || 1), healDomain: 0 };
          if (G.b.field.length === 1) {
            await resolvePendingSkillTarget(0);
          } else {
            renderBoard();
          }
          return;
        }
        addLog(`[สกิล] ${sk.name}: จั่วการ์ด +1 ใบ`);
      } else if (ec === 'active_heal_domain_boss_dmg') {
        const h = Number(ev.heal || 2);
        const d = Number(ev.dmg || 1);
        G.p.hp = Math.min(G.p.maxHp, G.p.hp + h);
        triggerPlayerDomainEvent('hp_support');
        dmgDealt = applyBossDamage(d, false);
        addLog(`[สกิล] ${sk.name}: ฮีล Domain +${h} HP และยิง ${dmgDealt} DMG ใส่บอส!`);
      }

      recordPveActionStep(runId, {
        floor: dungeon.floor, action: 'active_skill', turn: G.turn,
        card_code: sk.code, dmg: dmgDealt,
        player_hp: G.p.hp, boss_hp: G.b.hp, player_marks: G.p.marks, mana: G.p.mana
      });
      if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      persistPveState();
      renderBoard();
    };

    const resolveAttack = async (targetType, targetIdx = 0) => {
      const atkObj = G.selectedAttacker;
      if (!atkObj) return;
      playSfx('attack');
      let dmg = atkObj.type === 'domain'
        ? (Number(G.p.atk || 0) + Number(G.p.tempTurnAtk || 0))
        : G.p.field[atkObj.idx].curAtk;
      const atkName = atkObj.type === 'domain' ? G.p.domain.name : G.p.field[atkObj.idx].name;

      if (atkObj.type === 'domain' && !G.p.firstDomainAtkDone) {
        G.p.firstDomainAtkDone = true;
        let firstBonus = Number(G.cb?.first_domain_atk_dmg || 0);
        const skEdge = getSkillByEffect('first_domain_atk_dmg');
        if (skEdge) firstBonus += Number(skEdge.effect_value?.dmg || 2);
        if (firstBonus > 0) {
          dmg += firstBonus;
          addLog(`โบนัสโจมตีครั้งแรกของ Domain: +${firstBonus} DMG!`);
        }
      }

      if (atkObj.type === 'domain') G.p.domainAttacked = true;
      else G.p.field[atkObj.idx].attacked = true;

      if (targetType === 'boss') {
        const dealt = applyBossDamage(dmg, true);
        addLog(`${atkName} โจมตี ${G.b.name} -${dealt} HP!`);
        if (G.p.hp <= 0) return await endGame(false, `${G.b.name} สะท้อนความเสียหายจนคุณพ่ายแพ้`);
      } else {
        const enemyUnit = G.b.field[targetIdx];
        enemyUnit.curHp -= dmg;
        if (atkObj.type === 'unit') {
          const myUnit = G.p.field[atkObj.idx];
          myUnit.curHp -= enemyUnit.curAtk;
          addLog(`${myUnit.name} ปะทะ ${enemyUnit.name} (-${dmg} / -${enemyUnit.curAtk})`);
          if (myUnit.curHp > 0) triggerPlayerDomainEvent('unit_survive');
          if (myUnit.curHp <= 0) {
            G.p.lostUnitThisTurn = true;
            G.p.graveyard.push(myUnit);
          }
        }
        if (enemyUnit.curHp <= 0) triggerPlayerDomainEvent('kill_enemy_unit');
      }

      G.p.attacksThisTurn = (G.p.attacksThisTurn || 0) + 1;
      triggerPlayerDomainEvent('attack_made', { dmg });

      G.p.field = G.p.field.filter((u) => u.curHp > 0);
      G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u)); G.b.field = G.b.field.filter((u) => u.curHp > 0);
      G.selectedAttacker = null;

      recordPveActionStep(runId, {
        floor: dungeon.floor, action: 'attack', turn: G.turn, dmg,
        player_hp: G.p.hp, boss_hp: G.b.hp, player_marks: G.p.marks, mana: G.p.mana
      });
      if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      persistPveState();
      renderBoard();
    };

    const renderBoard = () => {
      if (G.ended || !document.body.contains(containerEl)) return;
      const prevLogScroll = document.querySelector('#pve-left-log-drawer .left-log-body')?.scrollTop || 0;
      const prevHandScroll = document.getElementById('pve-hand-scroll')?.scrollLeft || 0;
      const canAttackPhase = G.phase === 'Battle' && !(G.turn === 1 && G.firstPlayer === 'player');
      const bossManaPct = Math.max(0, Math.min(100, (G.b.mana / 15) * 100));

      let phaseTitle = G.phase === 'Dice' ? 'ทอยลูกเต๋า' : (G.phase === 'Draw' ? 'Draw Phase' : (G.phase === 'Main' ? 'Main Phase' : (G.phase === 'Battle' ? 'Battle Phase' : 'เทิร์นของบอส')));
      let phaseSub = 'กรุณารอสักครู่...';
      if (G.phase === 'Dice') phaseSub = 'กดปุ่ม "ทอยลูกเต๋า" เพื่อลุ้น Mark';
      else if (G.phase === 'Draw') phaseSub = 'คลิกกองเด็คเพื่อจั่วการ์ด';
      else if (G.pendingSkill) phaseSub = `เลือก Unit ศัตรูเป้าหมายสำหรับสกิล ${G.pendingSkill.skill.name}`;
      else if (G.pendingSpell) phaseSub = `เลือก Unit เป้าหมายสำหรับ ${G.pendingSpell.card.name}`;
      else if (G.selectedAttacker) phaseSub = 'เลือกเป้าหมายการโจมตี (ฝั่งบอส)';
      else if (G.phase === 'Main') phaseSub = 'ลงการ์ด ใช้สกิล หรือกดเข้า Battle';
      else if (G.phase === 'Battle') phaseSub = canAttackPhase ? 'แตะการ์ดที่มีดาบ แล้วเลือกเป้าหมาย' : 'รอบ 1 คนเริ่มก่อนยังตีไม่ได้';
      else if (G.anim.bannerText) phaseSub = G.anim.bannerText;

      const renderUnitSlot = (u, i, isBossSide) => renderSharedArenaUnitSlotHtml(u, i, {
        isOppSide: isBossSide,
        isAtkTarget: Boolean(G.selectedAttacker),
        isSpellTarget: isBossSide ? (G.pendingSpell?.targetSide === 'enemy' || Boolean(G.pendingSkill)) : G.pendingSpell?.targetSide === 'ally',
        isSummonNew: isBossSide && G.anim.bossSummonedIdx === i,
        isOppAttacking: isBossSide && G.anim.attackerKey === `b_u_${i}`,
        ready: !isBossSide && canAttackPhase && !u?.summonedThisTurn && !u?.attacked,
        isSelected: !isBossSide && G.selectedAttacker?.type === 'unit' && G.selectedAttacker.idx === i,
        showSwordBadge: !isBossSide && canAttackPhase && !u?.summonedThisTurn && !u?.attacked && !G.selectedAttacker,
        isHit: !isBossSide && G.anim.hitFlashKey === `p_u_${i}`,
        hasDmg: !isBossSide && G.anim.dmgKey === `p_u_${i}`,
        dmgText: G.anim.dmgText || '',
        rootAttr: isBossSide ? 'data-hit-boss-unit' : 'data-atk-unit',
        inspectAttr: isBossSide ? 'data-inspect-boss-u' : 'data-inspect-my-u'
      });

      const bannerHtml = G.phase === 'Dice' && !G.anim.diceOverlay ? `
        <div class="reaction-banner" style="border-color:#fcd34d; background:linear-gradient(135deg, rgba(245,158,11,0.28), rgba(56,189,248,0.22));">
          ${iconHtml('dices', 17)}
          <span><b>สกิล ${escapeHtml(G.p.domain.name)}:</b> ทอยเต๋าเริ่มเทิร์น (1-2 = +1 Mana | 3-5 = +1 Mark | 6 = +1 Mark & +1 Mana)</span>
          <button type="button" class="btn-gold" style="padding:5px 14px; font-size:0.78rem;" id="btn-pve-banner-roll-dice">
            ${iconHtml('dices', 15)} ทอยลูกเต๋าเลย!
          </button>
        </div>
      ` : (G.pendingSkill ? `
        <div class="spell-target-banner">
          ${iconHtml('zap', 16)}
          <span>กำลังใช้สกิล <b>${escapeHtml(G.pendingSkill.skill.name)}</b> (ยิง ${G.pendingSkill.dmg} DMG) — คลิกเลือก Unit ศัตรูที่มีกรอบสีม่วง!</span>
          <button type="button" class="btn-ghost" style="padding:3px 10px; font-size:0.74rem;" id="btn-cancel-skill">ยกเลิก</button>
        </div>
      ` : (G.pendingSpell ? `
        <div class="spell-target-banner">
          ${iconHtml('wand-sparkles', 16)}
          <span>กำลังใช้ <b>${escapeHtml(G.pendingSpell.card.name)}</b> — คลิกเลือก Unit เป้าหมายที่มีกรอบสีม่วงบนกระดาน!</span>
          <button type="button" class="btn-ghost" style="padding:3px 10px; font-size:0.74rem;" id="btn-cancel-spell">ยกเลิก</button>
        </div>
      ` : (G.anim.reactionPrompt ? `
        <div class="reaction-banner">
          ${iconHtml('zap', 16)}
          <span><b>จังหวะสวนกลับ (Instant)!</b> ${escapeHtml(G.anim.reactionPrompt)} — แตะเวทสีม่วงบนมือเพื่อร่าย หรือ</span>
          <button type="button" class="btn-gold" style="padding:4px 12px; font-size:0.74rem;" id="btn-pass-reaction">ปล่อยผ่าน</button>
        </div>
      ` : (G.phase === 'BossTurn' && G.anim.bannerText ? `
        <div class="boss-turn-banner">${iconHtml('flame', 15)} <span>${escapeHtml(G.anim.bannerText)}</span></div>
      ` : ''))));

      const activeSkButtonsHtml = (G.skills || [])
        .filter((s) => s.skill_type === 'active')
        .map((s) => {
          const used = Boolean(G.skillUsed?.[s.code]);
          const canClick = !used && G.phase === 'Main' && !G.pendingSpell && !G.pendingSkill && !G.anim.diceOverlay;
          return `
            <button type="button" class="${canClick ? 'btn-gold' : 'btn-ghost'} arena-theme-btn"
                    style="padding:5px 8px; font-size:0.68rem; ${used ? 'opacity:0.45;' : ''}"
                    ${!canClick ? 'disabled' : ''} data-use-skill="${escapeAttr(s.code)}"
                    title="${escapeAttr(s.description)}">
              ${iconHtml('zap', 13)} <span>${escapeHtml(s.name)} ${used ? '(ใช้แล้ว)' : ''}</span>
            </button>
          `;
        }).join('');

      const sideRightHtml = `
        ${(clsActive || (G.skills || []).length > 0) ? `
          <button type="button" class="btn-ghost arena-theme-btn" id="btn-view-rpg-buffs" style="padding:4px 8px; font-size:0.68rem;" title="ดูบัฟคลาสและสกิลที่พกมา">
            ${iconHtml('shield', 13)} <span>บัฟ/สกิล (${(G.skills || []).length})</span>
          </button>
        ` : ''}
        ${activeSkButtonsHtml}
        ${G.selectedAttacker ? `
          <button type="button" class="btn-ghost arena-theme-btn" id="btn-cancel-atk">
            ${iconHtml('rotate-ccw', 15)} <span>ยกเลิกเป้า</span>
          </button>
        ` : ''}
        ${G.phase === 'Dice' ? `
          <button type="button" class="btn-gold arena-theme-btn" id="btn-side-roll-dice">
            ${iconHtml('dices', 15)} <span>ทอยลูกเต๋า</span>
          </button>
        ` : ''}
        ${G.phase === 'Draw' ? `
          <button type="button" class="btn-arcane arena-theme-btn" id="btn-side-draw">
            ${iconHtml('layers', 15)} <span>จั่วการ์ด</span>
          </button>
        ` : ''}
        ${G.phase === 'Main' && !G.pendingSpell && !G.pendingSkill ? `
          <button type="button" class="btn-arcane arena-theme-btn" id="btn-to-battle">
            ${iconHtml('swords', 15)} <span>เข้า Battle</span>
          </button>
        ` : ''}
        ${(G.phase === 'Main' || G.phase === 'Battle') && !G.pendingSpell && !G.pendingSkill ? `
          <button type="button" class="tavern-endturn-orb" id="btn-end-turn" title="จบเทิร์น">
            ${iconHtml('skip-forward', 16)}
            <span>END<br>TURN</span>
          </button>
        ` : ''}
      `;

      const handCardsHtml = renderSharedArenaHandHtml(G.p.hand, {
        canPlayNormal: G.phase === 'Main' && !G.pendingSpell,
        canPlayReaction: G.phase === 'BossTurn' && Boolean(G.anim.reactionPrompt) && !G.pendingSpell,
        dimWhenNotPlayable: true,
        mana: G.p.mana,
        isInstantPlayableFn: isInstantSpellPlayable,
        lastDrawnUid: G.lastDrawnUid,
        playAttr: 'data-play-hand',
        inspectAttr: 'data-inspect-hand'
      });

      const isBossTargetable = Boolean(G.selectedAttacker);
      containerEl.innerHTML = renderSharedArenaBoardHtml({
        logDrawerId: 'pve-left-log-drawer',
        closeLogBtnId: 'btn-close-pve-log',
        toggleLogBtnId: 'btn-toggle-pve-log',
        isLogOpen: G.isLogOpen,
        logs: G.logs,
        isDrawingFly: G.anim.isDrawingFly,
        diceOverlayHtml: renderSharedDiceOverlayHtml(G.anim.diceOverlay, 'boss-dice-cube'),
        player: {
          domain: G.p.domain,
          hp: G.p.hp,
          maxHp: G.p.maxHp,
          atk: Number(G.p.atk || 0) + Number(G.p.tempTurnAtk || 0),
          mana: G.p.mana,
          deckCount: G.p.deck.length,
          graveCount: G.p.graveyard.length,
          handCount: G.p.hand.length,
          headerHtml: `${escapeHtml(playerDisplayName)} <span style="color:var(--arcane-gold-light);">(${escapeHtml(G.p.domain.name)})</span>`,
          lvBadgeText: `Lv.${tcgProfile.tcg_level}`,
          markLineHtml: `${iconHtml('sparkles', 12)} Domain Mark <b>${G.p.marks} / ${TARGET_DOMAIN_MARKS}</b> &bull; รอบ ${G.turn}${(Number(G.p.tempShield || 0) + Number(G.p.reactionShield || 0)) > 0 ? ` &bull; <b style="color:#5eead4;">โล่ ${Number(G.p.tempShield || 0) + Number(G.p.reactionShield || 0)}</b>` : ''}`,
          isDomHit: G.anim.hitFlashKey === 'p_dom',
          hasDomDmg: G.anim.dmgKey === 'p_dom',
          dmgText: G.anim.dmgText || '',
          topInspectAttr: 'data-inspect-my-dom',
          bottomInspectAttr: 'data-inspect-my-dom',
          bottomDomId: 'player-domain-atk',
          canDomainAttack: canAttackPhase && !G.p.domainAttacked,
          isDomainSelected: G.selectedAttacker?.type === 'domain',
          isAnyAttackerSelected: Boolean(G.selectedAttacker)
        },
        opp: {
          handBackCount: G.b.hand.length,
          boxId: 'boss-target-box',
          isTargetable: isBossTargetable,
          isAttacking: G.anim.attackerKey === 'boss_dom',
          boxTitle: isBossTargetable ? 'แตะเพื่อโจมตีบอส' : 'แตะเพื่อดูข้อมูลบอส',
          headerHtml: `
            <button type="button" class="card-inspect-btn is-inline-eye" id="btn-inspect-boss-info" title="ดูข้อมูลบอส">${iconHtml('eye', 11)}</button>
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(G.b.name)}</span>
          `,
          hp: G.b.hp,
          maxHp: G.b.maxHp,
          extraBarHtml: `
            <div class="arena-boss-mana-bar" title="Mana ของบอส">
              <div class="arena-boss-mana-fill" style="width:${bossManaPct}%;"></div>
              <span class="font-num">${iconHtml('gem', 10)} MANA ${G.b.mana}/15</span>
            </div>
          `,
          metaLineHtml: `<span>ATK <b>${G.b.atk}</b> &bull; เด็ค ${G.b.deck.length}</span> <button type="button" class="arena-grave-chip" id="btn-pve-opp-grave" title="คลิกดูสุสานบอส">${iconHtml('skull', 10)} สุสาน ${G.b.graveyard.length}</button>`,
          avatarHtml: renderBossPortraitHtml(dungeon),
          surrenderBtnId: 'btn-surrender'
        },
        bannerHtml,
        phase: {
          bannerClass: `${G.selectedAttacker || G.pendingSpell ? 'is-targeting' : ''} ${G.phase === 'Draw' ? 'is-draw-alert' : ''}`,
          iconName: G.phase === 'Battle' ? 'swords' : (G.phase === 'Draw' ? 'layers' : 'wand-sparkles'),
          title: phaseTitle,
          sub: phaseSub,
          isDrawNow: G.phase === 'Draw' || G.phase === 'Dice',
          isMainNow: G.phase === 'Main',
          isBattleNow: G.phase === 'Battle'
        },
        deck: {
          btnId: 'btn-deck-draw',
          isDrawReady: G.phase === 'Draw',
          title: G.phase === 'Draw' ? 'แตะเพื่อจั่วการ์ด!' : `เด็คคงเหลือ ${G.p.deck.length} ใบ`
        },
        myGraveBtnId: 'btn-pve-my-grave',
        mat: {
          oppUnitsHtml: Array.from({ length: 5 }, (_, i) => renderUnitSlot(G.b.field[i], i, true)).join(''),
          oppFieldId: 'btn-inspect-b-field',
          oppFieldCard: G.b.fieldCard,
          myUnitsHtml: Array.from({ length: 5 }, (_, i) => renderUnitSlot(G.p.field[i], i, false)).join(''),
          myFieldId: 'btn-inspect-p-field',
          myFieldCard: G.p.fieldCard
        },
        sideRightHtml,
        hand: {
          leftBtnId: 'btn-pve-hand-left',
          scrollId: 'pve-hand-scroll',
          rightBtnId: 'btn-pve-hand-right',
          cardsHtml: handCardsHtml
        }
      });
      refreshIcons();

      containerEl.classList.add('arena-board-host');
      const pveLogBody = document.querySelector('#pve-left-log-drawer .left-log-body');
      if (pveLogBody && prevLogScroll > 0) pveLogBody.scrollTop = prevLogScroll;

      const pveHandEl = document.getElementById('pve-hand-scroll');
      if (pveHandEl && prevHandScroll > 0) pveHandEl.scrollLeft = prevHandScroll;
      bindHandScrollControls(
        pveHandEl,
        document.getElementById('btn-pve-hand-left'),
        document.getElementById('btn-pve-hand-right')
      );

      const drawerEl = document.getElementById('pve-left-log-drawer');
      const logBtnEl = document.getElementById('btn-toggle-pve-log');
      const syncLogDrawer = (open) => {
        G.isLogOpen = open;
        drawerEl?.classList.toggle('open', open);
        logBtnEl?.classList.toggle('active', open);
      };
      if (logBtnEl) logBtnEl.onclick = () => syncLogDrawer(!G.isLogOpen);
      const closeLogBtn = document.getElementById('btn-close-pve-log');
      if (closeLogBtn) closeLogBtn.onclick = () => syncLogDrawer(false);
      const myGraveBtn = document.getElementById('btn-pve-my-grave');
      if (myGraveBtn) myGraveBtn.onclick = () => openGraveyardViewerModal(G.p.graveyard, G.b.graveyard, G.b.name, 'my');
      const oppGraveBtn = document.getElementById('btn-pve-opp-grave');
      if (oppGraveBtn) {
        oppGraveBtn.onclick = (e) => {
          e.stopPropagation();
          openGraveyardViewerModal(G.p.graveyard, G.b.graveyard, G.b.name, 'opp');
        };
      }

      if (G.phase === 'Dice') {
        document.getElementById('btn-pve-banner-roll-dice')?.addEventListener('click', performPlayerOracleDiceRoll);
        document.getElementById('btn-side-roll-dice')?.addEventListener('click', performPlayerOracleDiceRoll);
      }

      if (G.phase === 'Draw') {
        const deckDrawBtn = document.getElementById('btn-deck-draw');
        if (deckDrawBtn) deckDrawBtn.onclick = performPlayerDraw;
        document.getElementById('btn-side-draw')?.addEventListener('click', performPlayerDraw);
      }

      document.getElementById('btn-view-rpg-buffs')?.addEventListener('click', () => {
        const curG = bundle.rpgState?.character_gender || tcgProfile.character_gender || 'male';
        const clsRawPic = clsActive ? getClassArtByGender(playerClass, curG) : getNoviceArtByGender(curG);
        const clsUrl = normalizeCardArtUrl(clsRawPic);
        const clsFb = getCardArtFallbackUrl(clsRawPic);
        const clsBlock = clsActive
          ? `<div style="background:rgba(245,158,11,0.12); border:1px solid #fcd34d; border-radius:10px; padding:8px 10px; margin-bottom:8px; text-align:left; display:flex; align-items:center; gap:10px;">
               ${clsUrl ? `<img src="${escapeAttr(clsUrl)}" data-fb="${escapeAttr(clsFb)}" referrerpolicy="no-referrer" style="width:46px; height:46px; border-radius:8px; object-fit:cover; flex-shrink:0;" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />` : ''}
               <div>
                 <b style="color:#fcd34d;">คลาส: ${escapeHtml(playerClass.name)}</b>
                 <div style="font-size:0.76rem; color:#fef08a; margin-top:2px;">${escapeHtml(playerClass.class_bonus_desc || playerClass.pve_summary || '-')}</div>
               </div>
             </div>`
          : `<div style="background:rgba(148,163,184,0.1); border:1px solid rgba(148,163,184,0.3); border-radius:10px; padding:8px 10px; margin-bottom:8px; text-align:left; display:flex; align-items:center; gap:10px;">
               ${clsUrl ? `<img src="${escapeAttr(clsUrl)}" data-fb="${escapeAttr(clsFb)}" referrerpolicy="no-referrer" style="width:44px; height:44px; border-radius:8px; object-fit:cover; flex-shrink:0;" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />` : ''}
               <div style="font-size:0.78rem; color:#e2e8f0;">คลาสปัจจุบัน: <b>Novice (นักผจญภัยฝึกหัด)</b></div>
             </div>`;
        const skBlock = (G.skills || []).length > 0
          ? (G.skills || []).map((s) => {
              const sUrl = normalizeCardArtUrl(s.pic_url);
              const sFb = getCardArtFallbackUrl(s.pic_url);
              return `
                <div style="background:rgba(45,212,191,0.1); border:1px solid rgba(45,212,191,0.35); border-radius:10px; padding:7px 10px; text-align:left; display:flex; align-items:center; gap:9px;">
                  ${sUrl ? `<img src="${escapeAttr(sUrl)}" data-fb="${escapeAttr(sFb)}" referrerpolicy="no-referrer" style="width:40px; height:40px; border-radius:8px; object-fit:cover; flex-shrink:0;" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />` : ''}
                  <div style="min-width:0; flex:1;">
                    <b style="color:#fff; font-size:0.82rem;">${escapeHtml(s.name)}</b>
                    <span class="badge-arcane ${s.skill_type === 'active' ? 'badge-gold' : 'badge-cyan'}" style="font-size:0.62rem; margin-left:6px;">
                      ${s.skill_type === 'active' ? (G.skillUsed?.[s.code] ? 'Active (ใช้แล้ว)' : 'Active (พร้อมใช้)') : 'Passive'}
                    </span>
                    <div style="font-size:0.73rem; color:#cbd5e1; margin-top:2px;">${escapeHtml(s.description)}</div>
                  </div>
                </div>
              `;
            }).join('')
          : '<div style="font-size:0.78rem; color:var(--text-muted);">ไม่ได้ติดตั้งสกิล</div>';
        Swal.fire({
          title: 'โบนัสคลาส & สกิลที่กำลังทำงาน',
          html: `${clsBlock}<div style="display:grid; gap:6px;">${skBlock}</div>`,
          confirmButtonText: 'ปิด',
          confirmButtonColor: '#2dd4bf'
        });
      });

      containerEl.querySelectorAll('[data-use-skill]').forEach((b) => {
        b.onclick = () => activateEquippedSkill(b.dataset.useSkill);
      });

      if (document.getElementById('btn-cancel-skill')) {
        document.getElementById('btn-cancel-skill').onclick = () => { G.pendingSkill = null; renderBoard(); };
      }

      if (document.getElementById('btn-cancel-spell')) {
        document.getElementById('btn-cancel-spell').onclick = () => { G.pendingSpell = null; renderBoard(); };
      }

      if (document.getElementById('btn-cancel-atk')) {
        document.getElementById('btn-cancel-atk').onclick = () => { G.selectedAttacker = null; renderBoard(); };
      }

      if (document.getElementById('btn-to-battle')) {
        document.getElementById('btn-to-battle').onclick = async () => {
          if (G.turn === 1 && G.firstPlayer === 'player') {
            return Swal.fire('กติการอบที่ 1', 'ผู้เล่นคนแรกไม่สามารถโจมตีในเทิร์นที่ 1 ได้ กรุณากดจบเทิร์นครับ', 'info');
          }
          triggerPlayerDomainEvent('leave_main');
        if (G.p.marks >= TARGET_DOMAIN_MARKS) return await endGame(true, `Domain Victory! สะสมครบ ${TARGET_DOMAIN_MARKS} Domain Marks!`);
        G.phase = 'Battle';
          renderBoard();
        };
      }

      document.getElementById('btn-end-turn')?.addEventListener('click', endPlayerTurn);
      const surrenderBtn = document.getElementById('btn-surrender');
      if (surrenderBtn) {
        surrenderBtn.onclick = async () => {
          const c = await Swal.fire({ icon: 'warning', title: 'ยอมแพ้การต่อสู้นี้?', showCancelButton: true });
          if (c.isConfirmed) await endGame(false, 'คุณกดยอมแพ้');
        };
      }

      // Inspect Handlers
      containerEl.querySelectorAll('[data-inspect-hand]').forEach((b) => {
        b.onclick = (e) => { e.stopPropagation(); openTcgCardInspect(G.p.hand[Number(b.dataset.inspectHand)]); };
      });
      containerEl.querySelectorAll('[data-inspect-my-u]').forEach((b) => {
        b.onclick = (e) => { e.stopPropagation(); openTcgCardInspect(G.p.field[Number(b.dataset.inspectMyU)]); };
      });
      containerEl.querySelectorAll('[data-inspect-boss-u]').forEach((b) => {
        b.onclick = (e) => { e.stopPropagation(); openTcgCardInspect(G.b.field[Number(b.dataset.inspectBossU)]); };
      });
      containerEl.querySelectorAll('[data-inspect-my-dom]').forEach((el) => {
        el.onclick = (e) => {
          e.stopPropagation();
          openTcgCardInspect({ ...G.p.domain, curAtk: G.p.atk, curHp: G.p.hp });
        };
      });
      const inspBossBtn = document.getElementById('btn-inspect-boss-info');
      if (inspBossBtn) {
        inspBossBtn.onclick = (e) => {
          e.stopPropagation();
          openBossInspectModal(dungeon, G, allCards);
        };
      }
      if (G.p.fieldCard) {
        document.getElementById('btn-inspect-p-field')?.addEventListener('click', (e) => {
          e.stopPropagation();
          openTcgCardInspect(G.p.fieldCard);
        });
      }
      if (G.b.fieldCard) {
        document.getElementById('btn-inspect-b-field')?.addEventListener('click', (e) => {
          e.stopPropagation();
          openTcgCardInspect(G.b.fieldCard);
        });
      }

      document.getElementById('btn-pass-reaction')?.addEventListener('click', () => {
        if (G.anim.reactionResolve) G.anim.reactionResolve('pass');
      });

      if (G.phase !== 'BossTurn' || G.anim.reactionPrompt) {
        containerEl.querySelectorAll('[data-play-hand]').forEach((el) => {
          el.onclick = () => playHandCard(Number(el.dataset.playHand));
        });
      }

      // เลือกเป้าหมายให้ Skill / Spell หรือ Unit ที่รอเลือกเป้า
      if (G.pendingSkill) {
        containerEl.querySelectorAll('[data-hit-boss-unit]').forEach((el) => {
          el.onclick = () => resolvePendingSkillTarget(Number(el.dataset.hitBossUnit));
        });
      } else if (G.pendingSpell) {
        if (G.pendingSpell.targetSide === 'ally') {
          containerEl.querySelectorAll('[data-atk-unit]').forEach((el) => {
            el.onclick = () => resolvePendingSpellTarget(Number(el.dataset.atkUnit));
          });
        } else {
          containerEl.querySelectorAll('[data-hit-boss-unit]').forEach((el) => {
            el.onclick = () => resolvePendingSpellTarget(Number(el.dataset.hitBossUnit));
          });
        }
      } else if (canAttackPhase) {
        containerEl.querySelectorAll('[data-atk-unit]').forEach((el) => {
          const i = Number(el.dataset.atkUnit);
          const u = G.p.field[i];
          if (u && !u.summonedThisTurn && !u.attacked) {
            el.onclick = () => { G.selectedAttacker = { type: 'unit', idx: i }; renderBoard(); };
          }
        });
        if (!G.p.domainAttacked) {
          const pDomAtk = document.getElementById('player-domain-atk');
          if (pDomAtk) pDomAtk.onclick = () => { G.selectedAttacker = { type: 'domain', idx: -1 }; renderBoard(); };
        }
      }

      const bossTargetBox = document.getElementById('boss-target-box');
      if (G.selectedAttacker) {
        if (bossTargetBox) bossTargetBox.onclick = () => resolveAttack('boss');
        containerEl.querySelectorAll('[data-hit-boss-unit]').forEach((el) => {
          el.onclick = () => resolveAttack('unit', Number(el.dataset.hitBossUnit));
        });
      } else {
        if (bossTargetBox) bossTargetBox.onclick = () => openBossInspectModal(dungeon, G, allCards);
      }
    };

    if (resumedState) {
      if (G.phase === 'BossTurn') await runBossTurn();
      else renderBoard();
    } else {
      await recordPveActionStep(runId, {
        floor: dungeon.floor, action: 'start', turn: 1,
        player_hp: G.p.hp, boss_hp: G.b.hp, player_marks: G.p.marks, mana: G.p.mana
      });
      await persistPveState();
      if (G.firstPlayer === 'boss') await runBossTurn();
      else startPlayerTurn();
    }
  };

  renderTowerList();
}