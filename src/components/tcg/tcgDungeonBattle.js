import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { startDungeonRun, finishDungeonRun, recordTcgMatch } from '../../services/tcgService.js';
import { CARD_BACK_IMAGE_URL, normalizeCardArtUrl, getCardArtFallbackUrl, openInteractivePackModal } from './tcgPackOpener.js';

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

function renderCardBackHtml(extraClass = '') {
  const backUrl = normalizeCardArtUrl(CARD_BACK_IMAGE_URL);
  const backFb = getCardArtFallbackUrl(CARD_BACK_IMAGE_URL);
  return `
    <div class="real-card-back ${extraClass}">
      ${backUrl
        ? `<img src="${backUrl}" data-fb="${backFb}" referrerpolicy="no-referrer" alt="Card Back"
                onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
           <div class="card-back-css-fallback" style="display:none;">${iconHtml('compass', 16)}</div>`
        : `<div class="card-back-css-fallback">${iconHtml('compass', 16)}</div>`}
    </div>
  `;
}

function renderCardArtHtml(card, iconSize = 22) {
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

function renderBossPortraitHtml(dungeon) {
  const rawBossArt = dungeon?.boss_art_url || dungeon?.pic_url || dungeon?.art_url || '';
  const artUrl = normalizeCardArtUrl(rawBossArt);
  const artFb = getCardArtFallbackUrl(rawBossArt);
  const bossIcon = Number(dungeon?.floor) >= 8 ? 'crown' : (Number(dungeon?.floor) >= 4 ? 'flame' : 'skull');
  return `
    <div class="arena-avatar-ring tcg-color-${dungeon?.boss_color || 'Red'}">
      ${artUrl
        ? `<img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" alt="${String(dungeon?.boss_name || 'Boss').replace(/"/g, '&quot;')}"
                onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
           <div class="battle-art-fallback boss-emblem-fallback" style="display:none;">${iconHtml(bossIcon, 24)}</div>`
        : `<div class="battle-art-fallback boss-emblem-fallback">${iconHtml(bossIcon, 24)}</div>`}
      <span class="arena-lv-badge is-boss font-num">F.${dungeon?.floor || 1}</span>
    </div>
  `;
}

function openTcgCardInspect(card) {
  if (!card) return;
  const isUnitOrDomain = card.card_type === 'Unit' || card.card_type === 'Domain Character';
  const curAtk = card.curAtk ?? card.atk ?? 0;
  const curHp = card.curHp ?? card.hp ?? 0;
  Swal.fire({
    html: `
      <div class="tcg-card-frame tcg-color-${card.color} rarity-glow-${card.rarity || 'R'}" style="max-width:295px; margin:0 auto; text-align:left;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="tcg-rarity-badge tcg-rarity-${card.rarity || 'C'}">${card.rarity || 'C'}</span>
          ${card.card_type !== 'Domain Character' ? `<span class="tcg-mana-orb">${card.mana_cost}</span>` : `<span class="badge-arcane badge-gold" style="font-size:0.65rem;">DOMAIN</span>`}
        </div>
        <div class="inspect-art-box">${renderCardArtHtml(card, 40)}</div>
        <div>
          <b style="color:#fff; font-size:0.98rem;">${card.name}</b>
          <div style="font-size:0.72rem; color:var(--text-secondary);">${card.card_type} &bull; ${card.color}</div>
        </div>
        ${isUnitOrDomain ? `
          <div class="font-num" style="display:flex; justify-content:space-between; background:rgba(7,10,16,0.85); padding:6px 12px; border-radius:8px; font-size:0.84rem;">
            <span style="color:#f59e0b;">ATK <b>${curAtk}</b></span>
            <span style="color:#10b981;">HP <b>${curHp}</b></span>
          </div>
        ` : `<div style="font-size:0.74rem; color:#38bdf8;">${card.spell_timing || card.card_type}</div>`}
        <div style="font-size:0.78rem; color:var(--text-secondary); line-height:1.45;">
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

function openBossInspectModal(dungeon, G) {
  const rawBossArt = dungeon?.boss_art_url || dungeon?.pic_url || dungeon?.art_url || '';
  const artUrl = normalizeCardArtUrl(rawBossArt);
  const artFb = getCardArtFallbackUrl(rawBossArt);
  const bossIcon = Number(dungeon?.floor) >= 8 ? 'crown' : (Number(dungeon?.floor) >= 4 ? 'flame' : 'skull');
  Swal.fire({
    html: `
      <div class="tcg-card-frame tcg-color-${dungeon?.boss_color || 'Red'}" style="max-width:305px; margin:0 auto; text-align:left;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="badge-arcane badge-danger font-num">BOSS FLOOR ${dungeon.floor}</span>
          <span class="badge-arcane badge-violet">${dungeon.difficulty}</span>
        </div>
        <div class="inspect-art-box">
          ${artUrl
            ? `<img src="${artUrl}" data-fb="${artFb}" referrerpolicy="no-referrer" alt="${dungeon.boss_name}"
                    onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
               <div class="battle-art-fallback boss-emblem-fallback" style="display:none;">${iconHtml(bossIcon, 46)}</div>`
            : `<div class="battle-art-fallback boss-emblem-fallback">${iconHtml(bossIcon, 46)}</div>`}
        </div>
        <div>
          <b style="color:#fff; font-size:1.05rem;">${G.b.name}</b>
          <div style="font-size:0.74rem; color:var(--text-secondary);">${dungeon.name} &bull; ธาตุ ${dungeon.boss_color}</div>
        </div>
        <div class="font-num" style="display:grid; grid-template-columns:1fr 1fr; gap:6px; background:rgba(7,10,16,0.85); padding:8px 10px; border-radius:10px; font-size:0.82rem;">
          <div>ATK: <b style="color:#f59e0b;">${G.b.atk}</b></div>
          <div>HP: <b style="color:#ef4444;">${G.b.hp}/${G.b.maxHp}</b></div>
          <div>การ์ดบนมือ: <b style="color:#38bdf8;">${G.b.hand.length}</b></div>
          <div>เด็คคงเหลือ: <b style="color:#2dd4bf;">${G.b.deck.length}</b></div>
        </div>
        <div style="font-size:0.76rem; color:var(--text-secondary); line-height:1.4;">
          บอสจะอัญเชิญ Unit สายสี <b>${dungeon.boss_color}</b> ลงสนามทุกเทิร์นและโจมตีใส่ Unit หรือ Domain ของคุณทีละตัว
        </div>
      </div>
    `,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => refreshIcons()
  });
}

export function renderTcgDungeonPane(containerEl, { bundle, rpg, profile, onReload }) {
  const { dungeons, tcgProfile, decks, cardMap, allCards, playerClass } = bundle;
  const activeDeck = decks.find((d) => d.id === tcgProfile.active_deck_id) || decks[0] || null;
  const playerDisplayName = profile?.full_name || 'ผู้เล่น';
  const curStamina = Number(tcgProfile.game_stamina ?? 20);

  const renderTowerList = () => {
    const hasDeck = activeDeck && activeDeck.is_valid;
    containerEl.innerHTML = `
      <div class="fade-in">
        <div class="dungeon-panel" style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:14px 18px;">
          <div>
            <h3 style="color:var(--arcane-gold-light); font-size:1rem; display:flex; align-items:center; gap:8px;">
              ${iconHtml('castle', 18)} ดันเจี้ยนคณิตศาสตร์ (Dungeon PvE)
            </h3>
            <p style="font-size:0.78rem; color:var(--text-secondary);">
              ปลดล็อกถึง: <b style="color:var(--spore-cyan);">ชั้นที่ ${tcgProfile.dungeon_floor}/10</b> &bull; ใช้ <b>4 Stamina</b> (+1 พลังงานโลกจริงหากมี) &bull; จบแมตช์ฟื้น <b>+2 ความสุข</b> (2 ครั้ง/วัน)
            </p>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;" class="font-num">
            <span class="badge-arcane badge-gold">Stamina: ${curStamina}/20</span>
            <span class="badge-arcane badge-cyan">คลาส: ${tcgProfile.class_selected && playerClass ? playerClass.name : 'ยังไม่เลือก'}</span>
          </div>
        </div>

        ${!hasDeck ? `
          <div class="dungeon-panel" style="border-color:rgba(239,68,68,0.45); color:#fca5a5; text-align:center; margin-bottom:14px;">
            กรุณารับ Starter Deck ฟรี หรือจัดเด็ค 40 ใบให้เรียบร้อยก่อนเข้าสู่ดันเจี้ยนครับ
          </div>
        ` : ''}

        <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(235px, 1fr)); gap:10px;">
          ${dungeons.map((d) => {
            const unlocked = d.floor <= tcgProfile.dungeon_floor;
            const canFight = unlocked && hasDeck && curStamina >= 4;
            return `
              <div class="dungeon-panel tcg-color-${d.boss_color}" style="padding:14px; opacity:${unlocked ? 1 : 0.5};">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                  <span class="badge-arcane badge-gold font-num">FLOOR ${d.floor}</span>
                  <span class="badge-arcane badge-violet">${d.difficulty}</span>
                </div>
                <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                  ${renderBossPortraitHtml(d)}
                  <div style="min-width:0; flex:1;">
                    <h4 style="color:#fff; font-size:0.9rem; line-height:1.2;">${d.name}</h4>
                    <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:2px;">บอส: <b style="color:#fca5a5;">${d.boss_name}</b></div>
                    <div class="font-num" style="font-size:0.72rem; margin-top:2px;">
                      <span style="color:#f59e0b;">ATK ${d.boss_atk}</span> &bull; <span style="color:#10b981;">HP ${d.boss_hp}</span>
                    </div>
                  </div>
                </div>
                <div class="font-num" style="font-size:0.72rem; color:#10b981; margin-bottom:8px;">
                  รางวัล: +${Number(d.reward_cash).toLocaleString()} MTC | +${d.reward_exp} EXP | +${d.reward_packs * 2} การ์ด
                </div>
                <button class="${canFight ? 'btn-arcane' : 'btn-ghost'}" style="width:100%; padding:7px; font-size:0.78rem;" ${!canFight ? 'disabled' : ''} data-fight-floor="${d.floor}">
                  ${unlocked ? (hasDeck ? (curStamina >= 4 ? `ท้าทายบอส (4 Stamina)` : 'Stamina ไม่พอ') : 'ต้องจัดเด็ค 40 ใบ') : 'ยังไม่ปลดล็อก'}
                </button>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
    refreshIcons();

    containerEl.querySelectorAll('[data-fight-floor]').forEach((btn) => {
      btn.onclick = async () => {
        const floor = Number(btn.dataset.fightFloor);
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await startDungeonRun(floor);
          document.getElementById('global-loader').style.display = 'none';
          launchPveBattle(res.run_id, res.dungeon);
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('เข้าดันเจี้ยนไม่ได้', err.message, 'error');
        }
      };
    });
  };

  const launchPveBattle = async (runId, dungeon) => {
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

    const bossPool = allCards.filter((c) => c.card_type === 'Unit' && (dungeon.boss_color === 'Multicolor' || c.color === dungeon.boss_color));
    let bDeck = [];
    for (let i = 0; i < 40; i++) {
      const pick = bossPool[i % Math.max(1, bossPool.length)] || allCards.find((c) => c.card_type === 'Unit');
      bDeck.push({ ...pick, uid: `boss_${i}` });
    }
    bDeck = shuffle(bDeck);

    const G = {
      turn: 1,
      firstPlayer: Math.random() < 0.5 ? 'player' : 'boss',
      activeSide: 'player',
      phase: 'Mulligan', // Mulligan -> Draw -> Main -> Battle -> BossTurn
      selectedAttacker: null,
      pendingSpell: null, // { handIdx, card, targetSide: 'ally'|'enemy', isUnitSummon?: boolean }
      lastDrawnUid: null,
      isLogOpen: false,
      anim: {
        bannerText: '',
        bossSummonedIdx: -1,
        attackerKey: '',
        hitFlashKey: '',
        dmgKey: '',
        dmgText: '',
        isDrawingFly: false,
        reactionPrompt: '',
        reactionResolve: null
      },
      logs: [
        'เตรียมเข้าสู่สนามประลอง! สุ่มสิทธิ์เริ่มก่อนเรียบร้อย',
        ...(tcgProfile.class_selected && playerClass ? [`เปิดใช้งานคลาส ${playerClass.name}: ${playerClass.pve_summary}`] : [])
      ],
      p: {
        hp: Number(pDomain.hp) + (tcgProfile.class_selected ? Number(playerClass?.bonus_hp || 0) : 0),
        maxHp: Number(pDomain.hp) + (tcgProfile.class_selected ? Number(playerClass?.bonus_hp || 0) : 0),
        atk: Number(pDomain.atk) + (tcgProfile.class_selected ? Number(playerClass?.bonus_atk || 0) : 0),
        domain: pDomain, domainAttacked: false, marks: 0,
        mana: tcgProfile.class_selected ? Number(playerClass?.bonus_start_mana || 0) : 0,
        deck: pDeck, hand: pDeck.splice(0, 5), field: [], fieldCard: null, graveyard: []
      },
      b: {
        hp: Number(dungeon.boss_hp), maxHp: Number(dungeon.boss_hp), atk: Number(dungeon.boss_atk),
        name: dungeon.boss_name, mana: 0, deck: bDeck, hand: bDeck.splice(0, 5), field: [], fieldCard: null
      },
      ended: false
    };

    const addLog = (msg) => {
      G.logs.unshift(`[T${G.turn}] ${msg}`);
      if (G.logs.length > 30) G.logs.pop();
    };

    // ช่วง Mulligan: การ์ดจริงเด้งขึ้นเมื่อเลือก
    const pickedMulligan = new Set();
    const mRes = await Swal.fire({
      title: 'ช่วงเตรียมเกม (Mulligan)',
      width: 'min(95vw, 760px)',
      html: `
        <p style="font-size:0.82rem; margin-bottom:10px;">
          ผู้ได้สิทธิ์เริ่มก่อน: <b style="color:${G.firstPlayer === 'player' ? '#2dd4bf' : '#ef4444'};">${G.firstPlayer === 'player' ? 'คุณ' : dungeon.boss_name}</b> &bull;
          แตะการ์ดที่ต้องการเปลี่ยนให้เด้งขึ้น (หากเปลี่ยนจะสลับสิทธิ์เริ่มก่อน)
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
      const idxs = [...pickedMulligan].sort((a, b) => b - a);
      idxs.forEach((i) => { G.p.deck.push(G.p.hand.splice(i, 1)[0]); });
      G.p.deck = shuffle(G.p.deck);
      for (let k = 0; k < idxs.length; k++) {
        if (G.p.deck.length > 0) G.p.hand.push(G.p.deck.shift());
      }
      G.firstPlayer = G.firstPlayer === 'player' ? 'boss' : 'player';
      addLog(`Mulligan เปลี่ยน ${idxs.length} ใบและสับกองใหม่ (เริ่มก่อน: ${G.firstPlayer === 'player' ? 'คุณ' : G.b.name})`);
    }

    const endGame = async (won, reason) => {
      if (G.ended) return;
      G.ended = true;
      if (G.anim.reactionResolve) G.anim.reactionResolve('pass');
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const fin = await finishDungeonRun(runId, won);
        const victoryType = won
          ? (String(reason).includes('Domain') ? 'Domain Victory' : 'Combat Victory')
          : (String(reason).includes('ยอมแพ้') ? 'ยอมแพ้' : 'พ่ายแพ้');
        await recordTcgMatch({
          userId: profile.id,
          mode: 'PVE',
          opponentName: G.b.name,
          stageLabel: `ชั้นที่ ${dungeon.floor}: ${dungeon.name}`,
          result: won ? 'win' : 'loss',
          victoryType,
          turns: G.turn,
          myHpLeft: Math.max(0, G.p.hp),
          oppHpLeft: Math.max(0, G.b.hp),
          myMarks: G.p.marks,
          rewardCash: won ? (fin.reward_cash || 0) : 0,
          rewardExp: won ? (fin.reward_exp || 0) : 0,
          logs: G.logs
        });
        document.getElementById('global-loader').style.display = 'none';
        const rewardCards = won
          ? (fin.reward_cards || []).map((rc) => {
              if (!rc) return null;
              if (typeof rc === 'string') return cardMap[rc] || allCards.find((x) => x.card_code === rc) || null;
              const base = cardMap[rc.id] || cardMap[rc.card_id] || allCards.find((x) => x.card_code && x.card_code === rc.card_code);
              return base ? { ...base, ...rc } : (rc.name ? rc : null);
            }).filter(Boolean)
          : [];

        const relaxTxt = Number(fin.relax_bonus || 0) > 0
          ? `<div style="margin-top:6px; color:#5eead4;">พักผ่อนคลายเครียด: <b>+${fin.relax_bonus} ความสุขในโลกจริง!</b></div>`
          : '';
        if (won) {
          await Swal.fire({
            icon: 'success',
            title: 'ชัยชนะในดันเจี้ยน!',
            html: `<p style="margin-bottom:10px;">${reason}</p>
              <div style="background:rgba(16,185,129,0.12); border:1px solid #10b981; padding:12px; border-radius:10px;" class="font-num">
                แมตคอยรางวัล: <b>+${Number(fin.reward_mtc ?? fin.reward_cash ?? 0).toLocaleString()} MTC</b><br>
                TCG EXP: <b>+${fin.reward_exp}</b> (Lv.${fin.new_level})<br>
                โบนัสการ์ด: <b>${rewardCards.length || fin.reward_cards?.length || 0} ใบ</b>
                ${relaxTxt}
              </div>`,
            confirmButtonText: rewardCards.length > 0 ? 'ดูหน้าการ์ดรางวัลเลย!' : 'ตกลง',
            confirmButtonColor: '#2dd4bf'
          });
          if (rewardCards.length > 0) {
            openInteractivePackModal(rewardCards, 1, onReload, {
              initialStage: 'summary',
              title: `การ์ดรางวัลชนะบอส: ${G.b.name} (${rewardCards.length} ใบ)`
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
      if (side === 'player' && isExtra && grantMark && G.p.domain.effect_type === 'domain_mark_spell') {
        G.p.marks = Math.min(6, G.p.marks + 1);
        addLog('Probabilix Effect: จั่วการ์ดเพิ่ม รับ +1 Domain Mark!');
      }
    };

    // จั่วการ์ดเมื่อคลิกที่กองเด็คตอนเริ่มเทิร์น (Draw Phase)
    const performPlayerDraw = async () => {
      if (G.phase !== 'Draw' || G.ended) return;
      G.anim.isDrawingFly = true;
      renderBoard();
      await sleep(430);
      if (G.ended) return;
      G.anim.isDrawingFly = false;
      drawCard('player', 1, false);
      G.phase = 'Main';
      addLog(`จั่วการ์ดเข้าสู่ Main Phase (Mana ${G.p.mana}/15)`);
      renderBoard();
      setTimeout(() => { G.lastDrawnUid = null; }, 1200);
    };

    const startPlayerTurn = () => {
      G.activeSide = 'player';
      G.pendingSpell = null;
      G.selectedAttacker = null;
      const manaAdd = Math.min(10, G.turn);
      const fieldManaBonus = G.p.fieldCard?.effect_type === 'field_mana_boost' ? 1 : 0;
      G.p.mana = Math.min(15, G.p.mana + manaAdd + fieldManaBonus);
      G.p.domainAttacked = false;
      G.p.field.forEach((u) => { u.summonedThisTurn = false; u.attacked = false; });

      if (G.turn === 1 && G.firstPlayer === 'boss' && tcgProfile.class_selected && playerClass?.extra_draw_second) {
        drawCard('player', 1, false);
        addLog(`${playerClass.name}: เริ่มหลังจั่วเพิ่ม +1 ใบ!`);
      }
      const skipT1Draw = G.turn === 1 && G.firstPlayer === 'player';
      if (skipT1Draw || G.p.deck.length === 0) {
        G.phase = 'Main';
        addLog(`เทิร์นของคุณ (รอบ ${G.turn}) | Mana +${manaAdd + fieldManaBonus} (${G.p.mana}/15)${skipT1Draw ? ' [รอบ 1 ไม่จั่ว]' : ''}`);
      } else {
        G.phase = 'Draw';
        addLog(`เทิร์นของคุณ (รอบ ${G.turn}) — แตะกองเด็คเพื่อจั่วการ์ด!`);
      }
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

    // ฝั่งบอสเล่นทีละขั้นตอน + เปิดช่วงร่าย Instant สวนกลับก่อนบอสโจมตี
    const runBossTurn = async () => {
      if (G.ended) return;
      G.activeSide = 'boss';
      G.phase = 'BossTurn';
      G.pendingSpell = null;
      G.selectedAttacker = null;
      const manaAdd = Math.min(10, G.turn);
      G.b.mana = Math.min(15, G.b.mana + manaAdd);
      G.b.field.forEach((u) => { u.summonedThisTurn = false; u.attacked = false; });

      // ขั้นที่ 1: บอสจั่วการ์ด
      const skipT1Draw = G.turn === 1 && G.firstPlayer === 'boss';
      if (!skipT1Draw && G.b.deck.length > 0) {
        G.anim.bannerText = `${G.b.name} กำลังจั่วการ์ด...`;
        renderBoard();
        await sleep(950);
        if (G.ended) return;
        drawCard('boss', 1, false);
        addLog(`${G.b.name} จั่วการ์ด 1 ใบ`);
      }

      // ขั้นที่ 2: บอสอัญเชิญ Unit ทีละใบ
      G.b.hand.sort((a, b) => a.mana_cost - b.mana_cost);
      while (G.b.hand.length > 0 && G.b.field.length < 5 && G.b.hand[0].mana_cost <= G.b.mana) {
        if (G.ended) return;
        const u = G.b.hand.shift();
        G.b.mana -= u.mana_cost;
        G.b.field.push({ ...u, curHp: Number(u.hp), curAtk: Number(u.atk), summonedThisTurn: true, attacked: false });
        G.anim.bossSummonedIdx = G.b.field.length - 1;
        G.anim.bannerText = `${G.b.name} อัญเชิญ ${u.name}! (${u.atk}/${u.hp})`;
        addLog(`${G.b.name} อัญเชิญ ${u.name} (${u.atk}/${u.hp})`);
        renderBoard();
        await sleep(1250);
        G.anim.bossSummonedIdx = -1;
      }

      // ขั้นที่ 3: บอสโจมตีทีละตัว
      const canBossAttack = !(G.turn === 1 && G.firstPlayer === 'boss');
      if (canBossAttack) {
        for (let bIdx = 0; bIdx < G.b.field.length; bIdx++) {
          if (G.ended) return;
          const u = G.b.field[bIdx];
          if (!u || u.summonedThisTurn || u.attacked) continue;
          u.attacked = true;

          G.anim.attackerKey = `b_u_${bIdx}`;
          G.anim.bannerText = `${u.name} กำลังเล็งเป้าหมายโจมตี...`;
          renderBoard();
          await sleep(850);
          if (G.ended) return;

          await maybeRunInstantReaction(`${u.name} (${u.curAtk} ATK) กำลังจะโจมตี!`);
          if (G.ended) return;
          if (u.curHp <= 0) {
            addLog(`${u.name} ถูกทำลายด้วยเวท Instant ก่อนโจมตี!`);
            G.anim.attackerKey = '';
            continue;
          }

          if (G.p.field.length > 0 && Math.random() < 0.45) {
            const tIdx = Math.floor(Math.random() * G.p.field.length);
            const pu = G.p.field[tIdx];
            pu.curHp -= u.curAtk;
            u.curHp -= pu.curAtk;
            G.anim.hitFlashKey = `p_u_${tIdx}`;
            G.anim.dmgKey = `p_u_${tIdx}`;
            G.anim.dmgText = `-${u.curAtk}`;
            G.anim.bannerText = `${u.name} ปะทะ ${pu.name}! (-${u.curAtk} / -${pu.curAtk})`;
            addLog(`${u.name} ปะทะ ${pu.name} (-${u.curAtk} / -${pu.curAtk})`);
            if (pu.curHp > 0 && G.p.domain.effect_type === 'domain_mark_survive') {
              G.p.marks = Math.min(6, G.p.marks + 1);
              addLog(`Geometra Effect: ${pu.name} รอดชีวิตจากการป้องกัน รับ +1 Domain Mark!`);
            }
            renderBoard();
            await sleep(1200);
            if (G.p.marks >= 6 && !G.ended) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
          } else {
            G.p.hp -= u.curAtk;
            G.anim.hitFlashKey = 'p_dom';
            G.anim.dmgKey = 'p_dom';
            G.anim.dmgText = `-${u.curAtk} HP`;
            G.anim.bannerText = `${u.name} โจมตีคุณ -${u.curAtk} HP!`;
            addLog(`${u.name} โจมตีคุณ -${u.curAtk} HP!`);
            renderBoard();
            await sleep(1200);
          }

          G.anim.attackerKey = '';
          G.anim.hitFlashKey = '';
          G.anim.dmgKey = '';
          G.anim.dmgText = '';

          const deadP = G.p.field.filter((x) => x.curHp <= 0);
          deadP.forEach((x) => G.p.graveyard.push(x));
          G.p.field = G.p.field.filter((x) => x.curHp > 0);

          if (G.p.hp <= 0) return await endGame(false, `${G.b.name} ลด HP ของคุณเหลือ 0`);
        }

        G.b.field = G.b.field.filter((u) => u.curHp > 0);

        if (G.ended) return;
        G.anim.attackerKey = 'boss_dom';
        G.anim.bannerText = `${G.b.name} เตรียมโจมตีตรง!`;
        renderBoard();
        await sleep(850);
        if (G.ended) return;

        await maybeRunInstantReaction(`${G.b.name} กำลังจะโจมตีตรง (-${G.b.atk} HP)!`);
        if (G.ended) return;

        G.p.hp -= G.b.atk;
        G.anim.hitFlashKey = 'p_dom';
        G.anim.dmgKey = 'p_dom';
        G.anim.dmgText = `-${G.b.atk} HP`;
        G.anim.bannerText = `${G.b.name} โจมตีใส่คุณ -${G.b.atk} HP!`;
        addLog(`${G.b.name} โจมตีตรงใส่คุณ -${G.b.atk} HP!`);
        renderBoard();
        await sleep(1200);

        G.anim.attackerKey = '';
        G.anim.hitFlashKey = '';
        G.anim.dmgKey = '';
        G.anim.dmgText = '';
      }

      G.anim.bannerText = 'จบเทิร์นของบอส — เตรียมเข้าสู่เทิร์นของคุณ!';
      renderBoard();
      await sleep(700);
      G.anim.bannerText = '';
      if (G.ended) return;
      if (G.p.hp <= 0) return await endGame(false, `${G.b.name} ลด HP ของคุณเหลือ 0`);
      if (G.firstPlayer === 'player') G.turn += 1;
      startPlayerTurn();
    };

    const endPlayerTurn = async () => {
      if (G.phase === 'BossTurn' || G.ended) return;
      if (G.phase === 'Draw') {
        return Swal.fire('ยังไม่ได้จั่วการ์ด', 'กรุณาคลิกที่กองเด็คด้านซ้ายเพื่อจั่วการ์ดก่อนครับ', 'info');
      }
      if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
      while (G.p.hand.length > 7) {
        const dropped = G.p.hand.pop();
        G.p.graveyard.push(dropped);
        addLog(`มือเกิน 7 ใบ: ทิ้ง ${dropped.name} ลงสุสาน`);
      }
      if (G.firstPlayer === 'boss') G.turn += 1;
      await runBossTurn();
    };

    // ยืนยันใช้ Spell / สกิล Unit ที่ต้องเลือกเป้าหมายยูนิต
    const resolvePendingSpellTarget = async (targetIdx) => {
      const ps = G.pendingSpell;
      if (!ps) return;
      const { handIdx, card, targetSide, isUnitSummon } = ps;
      const d = card.effect_data || {};

      G.p.mana -= card.mana_cost;
      G.p.hand.splice(handIdx, 1);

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
        G.p.field.push(unit);
        const dmgVal = d.damage || 2;
        if (targetSide === 'enemy' && G.b.field[targetIdx]) {
          const targetName = G.b.field[targetIdx].name;
          G.b.field[targetIdx].curHp -= dmgVal;
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
          addLog(`ลง Unit: ${card.name} ยิง ${targetName} -${dmgVal} HP!`);
        }
      } else {
        G.p.graveyard.push(card);
        const eff = card.effect_type;
        if (eff === 'buff_unit_atk' && G.p.field[targetIdx]) {
          const val = d.atk || 3;
          G.p.field[targetIdx].curAtk += val;
          addLog(`ร่าย Spell: ${card.name} เพิ่มให้ ${G.p.field[targetIdx].name} +${val} ATK!`);
        } else if (eff === 'buff_unit_hp' && G.p.field[targetIdx]) {
          const val = d.hp || 4;
          G.p.field[targetIdx].curHp += val;
          addLog(`ร่าย Spell: ${card.name} เพิ่มให้ ${G.p.field[targetIdx].name} +${val} HP!`);
          if (G.p.domain.effect_type === 'domain_mark_survive') {
            G.p.marks = Math.min(6, G.p.marks + 1);
            addLog('Geometra Effect: เพิ่ม HP ให้ Unit รับ +1 Domain Mark!');
          }
        } else if (eff === 'damage_enemy_unit' && G.b.field[targetIdx]) {
          const val = (d.damage || 4) + (tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0);
          const targetName = G.b.field[targetIdx].name;
          G.b.field[targetIdx].curHp -= val;
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
          addLog(`ร่าย Spell: ${card.name} โจมตี ${targetName} -${val} HP!`);
        }
        if (G.p.domain.effect_type === 'domain_mark_spell' && !eff.startsWith('add_domain_mark')) {
          G.p.marks = Math.min(6, G.p.marks + 1);
        }
      }

      const wasReaction = Boolean(ps.isReaction);
      G.pendingSpell = null;
      if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
      if (wasReaction && G.anim.reactionResolve) {
        G.anim.reactionResolve('cast');
        return;
      }
      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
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

        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        G.p.graveyard.push(card);

        if (eff === 'draw') drawCard('player', d.count || 2, true, false);
        else if (eff === 'gain_mana') G.p.mana = Math.min(15, G.p.mana + (d.mana || 3));
        else if (eff === 'direct_damage_enemy') G.b.hp -= ((d.damage || 5) + (tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0));
        else if (eff === 'heal_domain') G.p.hp = Math.min(G.p.maxHp, G.p.hp + (d.heal || 5) + (tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0));
        else if (eff === 'buff_all_atk') G.p.field.forEach((u) => { u.curAtk += (d.atk || 2); });
        else if (eff === 'buff_all_hp') {
          G.p.field.forEach((u) => { u.curHp += (d.hp || 3); });
          if (G.p.field.length > 0 && G.p.domain.effect_type === 'domain_mark_survive') {
            G.p.marks = Math.min(6, G.p.marks + 1);
            addLog('Geometra Effect: เพิ่ม HP ให้ Unit รับ +1 Domain Mark!');
          }
        } else if (eff === 'heal_all_units') {
          G.p.field.forEach((u) => { u.curHp += (d.heal || 3); });
          if (G.p.field.length > 0 && G.p.domain.effect_type === 'domain_mark_survive') {
            G.p.marks = Math.min(6, G.p.marks + 1);
            addLog('Geometra Effect: ฟื้นฟู HP ให้ Unit รับ +1 Domain Mark!');
          }
        } else if (eff === 'damage_all_enemy_units') {
          G.b.field.forEach((u) => { u.curHp -= (d.damage || 3); });
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
        } else if (eff === 'add_domain_mark_and_buff') {
          G.p.marks = Math.min(6, G.p.marks + (d.marks || 1));
          G.p.atk += (d.atk || 2);
        } else if (eff === 'add_domain_mark_and_heal') {
          G.p.marks = Math.min(6, G.p.marks + (d.marks || 1));
          G.p.hp = Math.min(G.p.maxHp, G.p.hp + (d.heal || 6));
        } else if (eff === 'add_domain_mark_and_draw') {
          G.p.marks = Math.min(6, G.p.marks + (d.marks || 1));
          drawCard('player', d.count || 2, true, false);
        }

        if (G.p.domain.effect_type === 'domain_mark_spell' && !eff.startsWith('add_domain_mark')) {
          G.p.marks = Math.min(6, G.p.marks + 1);
        }
        addLog(`ร่าย Instant สวนกลับ: ${card.name}!`);
        if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
        if (G.anim.reactionResolve) G.anim.reactionResolve('cast');
        return;
      }

      if (G.phase === 'Draw') return Swal.fire('ช่วงจั่วการ์ด', 'คลิกที่กองเด็คด้านซ้ายเพื่อจั่วการ์ดก่อนครับ!', 'info');
      if (G.phase !== 'Main') return Swal.fire('ไม่ใช่ Main Phase', 'ลงการ์ดได้เฉพาะช่วง Main Phase ครับ', 'info');
      if (card.mana_cost > G.p.mana) return Swal.fire('Mana ไม่พอ', `ต้องใช้ ${card.mana_cost} Mana`, 'warning');

      if (card.card_type === 'Unit') {
        if (G.p.field.length >= 5) return Swal.fire('สนามเต็ม', 'ลง Unit ได้สูงสุด 5 ใบ', 'warning');
        if (card.effect_type === 'damage_enemy_unit' && G.b.field.length > 0) {
          G.pendingSpell = { handIdx, card, targetSide: 'enemy', isUnitSummon: true };
          renderBoard();
          return;
        }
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
        if (card.effect_type === 'direct_damage_enemy') G.b.hp -= (card.effect_data?.damage || 2);
        if (card.effect_type === 'add_domain_mark') G.p.marks = Math.min(6, G.p.marks + 1);
        if (card.effect_type === 'draw') drawCard('player', card.effect_data?.count || 1, true);
        if (card.effect_type === 'gain_mana') G.p.mana = Math.min(15, G.p.mana + (card.effect_data?.mana || 1));
        if (card.effect_type === 'heal_domain') G.p.hp = Math.min(G.p.maxHp, G.p.hp + (card.effect_data?.heal || 3));
        if (card.effect_type === 'heal_all_units') {
          G.p.field.forEach((u) => { u.curHp += (card.effect_data?.heal || 2); });
          if (G.p.field.length > 0 && G.p.domain.effect_type === 'domain_mark_survive') {
            G.p.marks = Math.min(6, G.p.marks + 1);
            addLog('Geometra Effect: ฟื้นฟู HP ให้ Unit รับ +1 Domain Mark!');
          }
        }
        if (card.effect_type === 'damage_all_enemy_units') {
          G.b.field.forEach((u) => { u.curHp -= (card.effect_data?.damage || 2); });
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
        }
        G.p.field.push(unit);
        addLog(`ลง Unit: ${card.name} (${unit.curAtk}/${unit.curHp})`);
      } else if (card.card_type === 'Field') {
        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        if (G.p.fieldCard) G.p.graveyard.push(G.p.fieldCard);
        G.p.fieldCard = card;
        addLog(`เปิดใช้งาน Field: ${card.name}`);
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

        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        G.p.graveyard.push(card);

        if (eff === 'draw') drawCard('player', d.count || 2, true, false);
        else if (eff === 'gain_mana') G.p.mana = Math.min(15, G.p.mana + (d.mana || 3));
        else if (eff === 'direct_damage_enemy') G.b.hp -= ((d.damage || 5) + (tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0));
        else if (eff === 'heal_domain') G.p.hp = Math.min(G.p.maxHp, G.p.hp + (d.heal || 5) + (tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0));
        else if (eff === 'buff_all_atk') G.p.field.forEach((u) => { u.curAtk += (d.atk || 2); });
        else if (eff === 'buff_all_hp') {
          G.p.field.forEach((u) => { u.curHp += (d.hp || 3); });
          if (G.p.field.length > 0 && G.p.domain.effect_type === 'domain_mark_survive') {
            G.p.marks = Math.min(6, G.p.marks + 1);
            addLog('Geometra Effect: เพิ่ม HP ให้ Unit รับ +1 Domain Mark!');
          }
        } else if (eff === 'heal_all_units') {
          G.p.field.forEach((u) => { u.curHp += (d.heal || 3); });
          if (G.p.field.length > 0 && G.p.domain.effect_type === 'domain_mark_survive') {
            G.p.marks = Math.min(6, G.p.marks + 1);
            addLog('Geometra Effect: ฟื้นฟู HP ให้ Unit รับ +1 Domain Mark!');
          }
        } else if (eff === 'damage_all_enemy_units') {
          G.b.field.forEach((u) => { u.curHp -= (d.damage || 3); });
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
        } else if (eff === 'add_domain_mark_and_buff') {
          G.p.marks = Math.min(6, G.p.marks + (d.marks || 1));
          G.p.atk += (d.atk || 2);
        } else if (eff === 'add_domain_mark_and_heal') {
          G.p.marks = Math.min(6, G.p.marks + (d.marks || 1));
          G.p.hp = Math.min(G.p.maxHp, G.p.hp + (d.heal || 6));
        } else if (eff === 'add_domain_mark_and_draw') {
          G.p.marks = Math.min(6, G.p.marks + (d.marks || 1));
          drawCard('player', d.count || 2, true, false);
        }

        if (G.p.domain.effect_type === 'domain_mark_spell' && !eff.startsWith('add_domain_mark')) {
          G.p.marks = Math.min(6, G.p.marks + 1);
        }
        addLog(`ร่าย Spell: ${card.name}`);
      }

      if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      renderBoard();
    };

    const resolveAttack = async (targetType, targetIdx = 0) => {
      const atkObj = G.selectedAttacker;
      if (!atkObj) return;
      const dmg = atkObj.type === 'domain' ? G.p.atk : G.p.field[atkObj.idx].curAtk;
      const atkName = atkObj.type === 'domain' ? G.p.domain.name : G.p.field[atkObj.idx].name;

      if (atkObj.type === 'domain') G.p.domainAttacked = true;
      else G.p.field[atkObj.idx].attacked = true;

      if (targetType === 'boss') {
        G.b.hp -= dmg;
        addLog(`${atkName} โจมตี ${G.b.name} -${dmg} HP!`);
      } else {
        const enemyUnit = G.b.field[targetIdx];
        enemyUnit.curHp -= dmg;
        if (atkObj.type === 'unit') {
          const myUnit = G.p.field[atkObj.idx];
          myUnit.curHp -= enemyUnit.curAtk;
          addLog(`${myUnit.name} ปะทะ ${enemyUnit.name} (-${dmg} / -${enemyUnit.curAtk})`);
          if (myUnit.curHp > 0 && G.p.domain.effect_type === 'domain_mark_survive') {
            G.p.marks = Math.min(6, G.p.marks + 1);
            addLog('Geometra Effect: Unit รอดชีวิต รับ +1 Domain Mark!');
          }
          if (myUnit.curHp <= 0) G.p.graveyard.push(myUnit);
        }
      }

      if (dmg >= 5 && G.p.domain.effect_type === 'domain_mark_damage') {
        G.p.marks = Math.min(6, G.p.marks + 1);
        addLog('Arithos Effect: ดาเมจ >= 5 รับ +1 Domain Mark!');
      }

      G.p.field = G.p.field.filter((u) => u.curHp > 0);
      G.b.field = G.b.field.filter((u) => u.curHp > 0);
      G.selectedAttacker = null;

      if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      renderBoard();
    };

    const renderBoard = () => {
      const canAttackPhase = G.phase === 'Battle' && !(G.turn === 1 && G.firstPlayer === 'player');
      const bossHpPct = Math.max(0, Math.min(100, (G.b.hp / (G.b.maxHp || 1)) * 100));
      const pHpPct = Math.max(0, Math.min(100, (G.p.hp / (G.p.maxHp || 1)) * 100));
      const manaPct = Math.max(0, Math.min(100, (G.p.mana / 15) * 100));
      const bossHandCnt = Math.min(7, G.b.hand.length);
      const midIdx = (G.p.hand.length - 1) / 2;

      let phaseTitle = G.phase === 'Draw' ? 'Draw Phase' : (G.phase === 'Main' ? 'Main Phase' : (G.phase === 'Battle' ? 'Battle Phase' : 'เทิร์นของบอส'));
      let phaseSub = 'กรุณารอสักครู่...';
      if (G.phase === 'Draw') phaseSub = 'คลิกกองเด็คเพื่อจั่วการ์ด';
      else if (G.pendingSpell) phaseSub = `เลือก Unit เป้าหมายสำหรับ ${G.pendingSpell.card.name}`;
      else if (G.selectedAttacker) phaseSub = 'เลือกเป้าหมายการโจมตี (ฝั่งบอส)';
      else if (G.phase === 'Main') phaseSub = 'ลงการ์ดบนมือ หรือกดเข้า Battle';
      else if (G.phase === 'Battle') phaseSub = canAttackPhase ? 'แตะการ์ดที่มีดาบ แล้วเลือกเป้าหมาย' : 'รอบ 1 คนเริ่มก่อนยังตีไม่ได้';
      else if (G.anim.bannerText) phaseSub = G.anim.bannerText;

      const renderUnitSlot = (u, i, isBossSide) => {
        if (!u) return `<div class="arena-slot-empty"><span>ว่าง</span></div>`;
        const descSnippet = u.description && u.description !== '-' ? u.description : '';
        if (isBossSide) {
          const isAtkTarget = Boolean(G.selectedAttacker);
          const isSpellTarget = G.pendingSpell?.targetSide === 'enemy';
          const isSummonNew = G.anim.bossSummonedIdx === i;
          const isBossAtk = G.anim.attackerKey === `b_u_${i}`;
          return `
            <div class="arena-unit-card tcg-color-${u.color} ${isAtkTarget || isSpellTarget ? 'is-targetable' : ''} ${isSummonNew ? 'is-just-summoned' : ''} ${isBossAtk ? 'is-boss-attacking' : ''}" data-hit-boss-unit="${i}">
              <button type="button" class="card-inspect-btn" data-inspect-boss-u="${i}" title="ดูการ์ด">${iconHtml('eye', 11)}</button>
              ${isAtkTarget ? `<span class="unit-action-badge is-target">${iconHtml('crosshair', 11)} เป้าหมาย</span>` : ''}
              ${isSpellTarget ? `<span class="unit-action-badge is-spell">${iconHtml('wand-sparkles', 11)} เลือกเป้า</span>` : ''}
              <span class="arena-card-cost font-num">${u.mana_cost}</span>
              <div class="arena-unit-art">${renderCardArtHtml(u, 20)}</div>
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
        const isSel = G.selectedAttacker?.type === 'unit' && G.selectedAttacker.idx === i;
        const isSpellAlly = G.pendingSpell?.targetSide === 'ally';
        const isHit = G.anim.hitFlashKey === `p_u_${i}`;
        const hasDmg = G.anim.dmgKey === `p_u_${i}`;
        return `
          <div class="arena-unit-card tcg-color-${u.color} ${ready ? 'is-ready' : ''} ${isSel ? 'is-selected' : ''} ${isSpellAlly ? 'is-spell-target' : ''} ${isHit ? 'is-hit-flash' : ''}" data-atk-unit="${i}">
            <button type="button" class="card-inspect-btn" data-inspect-my-u="${i}" title="ดูการ์ด">${iconHtml('eye', 11)}</button>
            ${ready && !G.selectedAttacker ? `<span class="unit-action-badge is-sword">${iconHtml('swords', 11)} โจมตี</span>` : ''}
            ${isSpellAlly ? `<span class="unit-action-badge is-spell">${iconHtml('sparkles', 11)} เลือกเป้า</span>` : ''}
            ${hasDmg ? `<span class="dmg-pop-float font-num">${G.anim.dmgText}</span>` : ''}
            <span class="arena-card-cost font-num">${u.mana_cost}</span>
            <div class="arena-unit-art">${renderCardArtHtml(u, 20)}</div>
            <div class="arena-unit-name">${u.name}</div>
            ${descSnippet ? `<div class="arena-unit-desc">${descSnippet}</div>` : ''}
            <div class="arena-unit-stats font-num">
              <span class="st-atk">${iconHtml('swords', 10)}${u.curAtk}</span>
              <span class="st-hp">${iconHtml('heart', 10)}${u.curHp}</span>
            </div>
          </div>
        `;
      };

      const isBossTargetable = Boolean(G.selectedAttacker);
      const isPlayerDomHit = G.anim.hitFlashKey === 'p_dom';
      const hasPlayerDomDmg = G.anim.dmgKey === 'p_dom';

      containerEl.innerHTML = `
        <div class="arena-landscape-board fade-in">
          <!-- แถบประวัติฝั่งซ้าย -->
          <aside class="arena-left-log-drawer ${G.isLogOpen ? 'open' : ''}" id="pve-left-log-drawer">
            <div class="left-log-head">
              <b>${iconHtml('history', 15)} ประวัติ & ผลการเล่น</b>
              <button type="button" class="btn-ghost" style="padding:4px 8px;" id="btn-close-pve-log">${iconHtml('x', 14)}</button>
            </div>
            <div class="left-log-body">
              ${G.logs.map((l, idx) => `<div class="left-log-item ${idx === 0 ? 'is-latest' : ''}">${l}</div>`).join('')}
            </div>
          </aside>

          <!-- แอนิเมชันการ์ดลอยเข้ามือตอนจั่ว -->
          ${G.anim.isDrawingFly ? `<div class="draw-fly-card">${renderCardBackHtml('is-fly')}</div>` : ''}

          <!-- แถวบน -->
          <div class="arena-top-hud">
            <div class="arena-hud-box is-player ${isPlayerDomHit ? 'is-hit-flash' : ''}">
              ${hasPlayerDomDmg ? `<span class="dmg-pop-float font-num">${G.anim.dmgText}</span>` : ''}
              <div class="arena-avatar-ring tcg-color-${G.p.domain.color}" data-inspect-my-dom="1" style="cursor:pointer;" title="แตะเพื่อดู Domain เต็มใบ">
                ${renderCardArtHtml(G.p.domain, 22)}
                <span class="arena-lv-badge font-num">Lv.${tcgProfile.tcg_level}</span>
              </div>
              <div class="arena-hud-meta">
                <div class="arena-hud-name">${playerDisplayName} <span style="color:var(--arcane-gold-light);">(${G.p.domain.name})</span></div>
                <div class="arena-hp-bar">
                  <div class="arena-hp-fill is-blue" style="width:${pHpPct}%;"></div>
                  <span class="font-num">${Math.max(0, G.p.hp)} / ${G.p.maxHp}</span>
                </div>
                <div class="arena-mark-line font-num">${iconHtml('sparkles', 12)} Domain Mark <b>${G.p.marks} / 6</b> &bull; รอบ ${G.turn}</div>
              </div>
            </div>

            <!-- มือบอสใช้หลังการ์ดจริง ขยายใหญ่ขึ้น -->
            <div class="opp-mini-hand-fan" title="การ์ดบนมือบอส (${G.b.hand.length} ใบ)">
              ${Array.from({ length: bossHandCnt }, (_, k) => `<span class="opp-mini-back" style="--oi:${k - (bossHandCnt - 1) / 2};">${renderCardBackHtml()}</span>`).join('')}
            </div>

            <!-- ฝั่งบอส (จิ้มดูข้อมูลบอสได้เมื่อไม่เล็งเป้า หรือกดปุ่มตา) -->
            <div class="arena-top-right-wrap">
              <div class="arena-hud-box is-boss ${isBossTargetable ? 'is-targetable' : ''} ${G.anim.attackerKey === 'boss_dom' ? 'is-boss-attacking' : ''}" id="boss-target-box" style="cursor:pointer; position:relative;" title="${isBossTargetable ? 'แตะเพื่อโจมตีบอส' : 'แตะเพื่อดูข้อมูลบอส'}">
                ${isBossTargetable ? `<span class="unit-action-badge is-target" style="top:-9px; left:12px;">${iconHtml('crosshair', 11)} เป้าหมาย</span>` : ''}
                <div class="arena-hud-meta" style="text-align:right;">
                  <div class="arena-hud-name" style="display:flex; align-items:center; justify-content:flex-end; gap:6px;">
                    <button type="button" class="card-inspect-btn is-inline-eye" id="btn-inspect-boss-info" title="ดูข้อมูลบอส">${iconHtml('eye', 11)}</button>
                    <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${G.b.name}</span>
                  </div>
                  <div class="arena-hp-bar">
                    <div class="arena-hp-fill is-red" style="width:${bossHpPct}%;"></div>
                    <span class="font-num">${Math.max(0, G.b.hp)} / ${G.b.maxHp}</span>
                  </div>
                  <div class="arena-mark-line font-num" style="justify-content:flex-end; color:#fca5a5;">
                    ATK <b>${G.b.atk}</b> &bull; เด็ค ${G.b.deck.length}
                  </div>
                </div>
                ${renderBossPortraitHtml(dungeon)}
              </div>
              <button type="button" class="btn-danger-outline" id="btn-surrender" style="padding:7px 10px;" title="ยอมแพ้">${iconHtml('flag', 14)}</button>
            </div>
          </div>

          ${G.pendingSpell ? `
            <div class="spell-target-banner">
              ${iconHtml('wand-sparkles', 16)}
              <span>กำลังใช้ <b>${G.pendingSpell.card.name}</b> — คลิกเลือก Unit เป้าหมายที่มีกรอบสีม่วงบนกระดาน!</span>
              <button type="button" class="btn-ghost" style="padding:3px 10px; font-size:0.74rem;" id="btn-cancel-spell">ยกเลิก</button>
            </div>
          ` : (G.anim.reactionPrompt ? `
            <div class="reaction-banner">
              ${iconHtml('zap', 16)}
              <span><b>จังหวะสวนกลับ (Instant)!</b> ${G.anim.reactionPrompt} — แตะเวทสีม่วงบนมือเพื่อร่าย หรือ</span>
              <button type="button" class="btn-gold" style="padding:4px 12px; font-size:0.74rem;" id="btn-pass-reaction">ปล่อยผ่าน</button>
            </div>
          ` : (G.phase === 'BossTurn' && G.anim.bannerText ? `
            <div class="boss-turn-banner">${iconHtml('flame', 15)} <span>${G.anim.bannerText}</span></div>
          ` : ''))}

          <!-- พื้นที่กลาง -->
          <div class="arena-center-stage">
            <div class="arena-side-left">
              <div class="arena-phase-banner ${G.selectedAttacker || G.pendingSpell ? 'is-targeting' : ''} ${G.phase === 'Draw' ? 'is-draw-alert' : ''}">
                <div class="phase-title">${iconHtml(G.phase === 'Battle' ? 'swords' : (G.phase === 'Draw' ? 'layers' : 'wand-sparkles'), 14)} ${phaseTitle}</div>
                <div class="phase-sub">${phaseSub}</div>
              </div>

              <!-- กองเด็คใช้หลังการ์ดจริง + คลิกเพื่อจั่วการ์ดตอน Draw Phase -->
              <div class="arena-piles-col font-num">
                <button type="button" class="arena-deck-pile-btn ${G.phase === 'Draw' ? 'is-draw-ready' : ''}" id="btn-deck-draw" title="${G.phase === 'Draw' ? 'แตะเพื่อจั่วการ์ด!' : `เด็คคงเหลือ ${G.p.deck.length} ใบ`}">
                  ${G.phase === 'Draw' ? `<span class="draw-tap-pill">จั่ว!</span>` : ''}
                  <div class="pile-card-stack-real">${renderCardBackHtml()}</div>
                  <span>เด็ค <b>${G.p.deck.length}</b></span>
                </button>
                <div class="arena-pile-box">
                  <span style="color:#94a3b8;">${iconHtml('skull', 16)}</span>
                  <span>สุสาน <b>${G.p.graveyard.length}</b></span>
                </div>
              </div>

              <button type="button" class="arena-left-log-btn ${G.isLogOpen ? 'active' : ''}" id="btn-toggle-pve-log">
                ${iconHtml('history', 14)}
                <span>ประวัติ (${G.logs.length})</span>
              </button>
            </div>

            <div class="arena-battle-mat">
              <div class="arena-mat-row is-opp-mat">
                <div class="arena-units-5">
                  ${Array.from({ length: 5 }, (_, i) => renderUnitSlot(G.b.field[i], i, true)).join('')}
                </div>
                <div class="arena-field-slot">
                  <span class="field-slot-tag">Field</span>
                  ${G.b.fieldCard ? `<div class="arena-field-card">${renderCardArtHtml(G.b.fieldCard, 16)}</div>` : `<span class="field-slot-empty">ว่าง</span>`}
                </div>
              </div>

              <div class="arena-mat-row is-my-mat">
                <div class="arena-units-5">
                  ${Array.from({ length: 5 }, (_, i) => renderUnitSlot(G.p.field[i], i, false)).join('')}
                </div>
                <div class="arena-field-slot ${G.p.fieldCard ? 'has-card' : ''}" id="btn-inspect-p-field" style="cursor:${G.p.fieldCard ? 'pointer' : 'default'};">
                  <span class="field-slot-tag">Field</span>
                  ${G.p.fieldCard ? `<div class="arena-field-card">${renderCardArtHtml(G.p.fieldCard, 16)}</div>` : `<span class="field-slot-empty">ว่าง</span>`}
                </div>
              </div>
            </div>

            <div class="arena-side-right">
              ${G.selectedAttacker ? `
                <button type="button" class="btn-ghost arena-theme-btn" id="btn-cancel-atk">
                  ${iconHtml('rotate-ccw', 15)} <span>ยกเลิกเป้า</span>
                </button>
              ` : ''}
              ${G.phase === 'Draw' ? `
                <button type="button" class="btn-arcane arena-theme-btn" id="btn-side-draw">
                  ${iconHtml('layers', 15)} <span>จั่วการ์ด</span>
                </button>
              ` : ''}
              ${G.phase === 'Main' && !G.pendingSpell ? `
                <button type="button" class="btn-arcane arena-theme-btn" id="btn-to-battle">
                  ${iconHtml('swords', 15)} <span>เข้า Battle</span>
                </button>
              ` : ''}
              ${(G.phase === 'Main' || G.phase === 'Battle') && !G.pendingSpell ? `
                <button type="button" class="btn-gold arena-theme-btn" id="btn-end-turn">
                  ${iconHtml('skip-forward', 15)} <span>จบเทิร์น</span>
                </button>
              ` : ''}
            </div>
          </div>

          <!-- แถวล่าง -->
          <div class="arena-bottom-hud">
            <div class="arena-bottom-left-col">
              <div class="arena-mana-widget font-num">
                <div class="mana-widget-top">
                  <span class="mana-gem-badge">${iconHtml('gem', 14)} MANA</span>
                  <strong class="mana-big-num">${G.p.mana}<span>/15</span></strong>
                </div>
                <div class="mana-bar-track"><div class="mana-bar-fill" style="width:${manaPct}%;"></div></div>
              </div>

              <div class="arena-hud-box is-player-bottom ${canAttackPhase && !G.p.domainAttacked ? 'is-ready' : ''} ${G.selectedAttacker?.type === 'domain' ? 'is-selected' : ''}" id="player-domain-atk" style="position:relative;">
                ${canAttackPhase && !G.p.domainAttacked && !G.selectedAttacker ? `<span class="unit-action-badge is-sword" style="top:-9px; right:8px;">${iconHtml('swords', 11)} โจมตี</span>` : ''}
                <div class="arena-avatar-ring tcg-color-${G.p.domain.color}" data-inspect-my-dom="1" style="cursor:pointer;" title="แตะเพื่อดู Domain เต็มใบ">
                  ${renderCardArtHtml(G.p.domain, 20)}
                  <span class="arena-lv-badge font-num">ATK ${G.p.atk}</span>
                </div>
                <div class="arena-hud-meta">
                  <div class="arena-hud-name">${G.p.domain.name}</div>
                  <div style="font-size:0.65rem; color:${canAttackPhase && !G.p.domainAttacked ? '#fcd34d' : '#94a3b8'};">
                    ${canAttackPhase && !G.p.domainAttacked ? 'แตะสั่ง Domain โจมตี' : 'Domain Character'}
                  </div>
                </div>
              </div>
            </div>

            <div class="arena-hand-fan-wrap">
              <div class="battle-hand-fan is-compact">
                ${G.p.hand.map((c, idx) => {
                  const offset = idx - midIdx;
                  const angle = (offset * 3.8).toFixed(2);
                  const lift = (Math.abs(offset) * 3.2).toFixed(1);
                  const isInstantReady = G.phase === 'BossTurn' && Boolean(G.anim.reactionPrompt) && !G.pendingSpell && isInstantSpellPlayable(c);
                  const playable = (G.phase === 'Main' && c.mana_cost <= G.p.mana && !G.pendingSpell) || isInstantReady;
                  const isNewlyDrawn = G.lastDrawnUid && c.uid === G.lastDrawnUid;
                  const cardDesc = c.description && c.description !== '-' ? c.description : (c.spell_timing || c.card_type);
                  return `
                    <div class="battle-hand-fan-card tcg-color-${c.color} ${isInstantReady ? 'is-instant-playable' : (playable ? 'is-playable' : 'is-dimmed')} ${isNewlyDrawn ? 'is-newly-drawn' : ''}"
                         style="--fan-angle:${angle}deg; --fan-lift:${lift}px;"
                         data-play-hand="${idx}">
                      <button type="button" class="card-inspect-btn" data-inspect-hand="${idx}" title="ดูรายละเอียดเต็ม">${iconHtml('eye', 11)}</button>
                      <div class="hand-fan-head">
                        <span class="tcg-mana-orb">${c.mana_cost}</span>
                        <span class="hand-fan-title">${c.name}</span>
                      </div>
                      <div class="hand-fan-art">${renderCardArtHtml(c, 22)}</div>
                      <div class="hand-fan-desc">${cardDesc}</div>
                      <div class="font-num hand-fan-sub">
                        ${c.card_type === 'Unit' ? `<span style="color:#fcd34d;">ATK ${c.atk}</span> · <span style="color:#6ee7b7;">HP ${c.hp}</span>` : `<span>${c.spell_timing || c.card_type}</span>`}
                      </div>
                    </div>
                  `;
                }).join('') || '<div style="color:var(--text-muted); font-size:0.8rem;">ไม่มีการ์ดบนมือ</div>'}
              </div>
            </div>

            <div class="arena-hand-counter font-num" title="การ์ดบนมือ / สูงสุด 7">
              ${iconHtml('layers', 18)}
              <b>${G.p.hand.length}/7</b>
            </div>
          </div>
        </div>
      `;
      refreshIcons();

      const drawerEl = document.getElementById('pve-left-log-drawer');
      const logBtnEl = document.getElementById('btn-toggle-pve-log');
      const syncLogDrawer = (open) => {
        G.isLogOpen = open;
        drawerEl?.classList.toggle('open', open);
        logBtnEl?.classList.toggle('active', open);
      };
      logBtnEl.onclick = () => syncLogDrawer(!G.isLogOpen);
      document.getElementById('btn-close-pve-log').onclick = () => syncLogDrawer(false);

      if (G.phase === 'Draw') {
        document.getElementById('btn-deck-draw').onclick = performPlayerDraw;
        document.getElementById('btn-side-draw')?.addEventListener('click', performPlayerDraw);
      }

      if (document.getElementById('btn-cancel-spell')) {
        document.getElementById('btn-cancel-spell').onclick = () => { G.pendingSpell = null; renderBoard(); };
      }

      if (document.getElementById('btn-cancel-atk')) {
        document.getElementById('btn-cancel-atk').onclick = () => { G.selectedAttacker = null; renderBoard(); };
      }

      if (document.getElementById('btn-to-battle')) {
        document.getElementById('btn-to-battle').onclick = () => {
          if (G.turn === 1 && G.firstPlayer === 'player') {
            return Swal.fire('กติการอบที่ 1', 'ผู้เล่นคนแรกไม่สามารถโจมตีในเทิร์นที่ 1 ได้ กรุณากดจบเทิร์นครับ', 'info');
          }
          G.phase = 'Battle';
          renderBoard();
        };
      }

      document.getElementById('btn-end-turn')?.addEventListener('click', endPlayerTurn);
      document.getElementById('btn-surrender').onclick = async () => {
        const c = await Swal.fire({ icon: 'warning', title: 'ยอมแพ้การต่อสู้นี้?', showCancelButton: true });
        if (c.isConfirmed) await endGame(false, 'คุณกดยอมแพ้');
      };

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
      document.getElementById('btn-inspect-boss-info').onclick = (e) => {
        e.stopPropagation();
        openBossInspectModal(dungeon, G);
      };
      if (G.p.fieldCard) {
        document.getElementById('btn-inspect-p-field')?.addEventListener('click', (e) => {
          e.stopPropagation();
          openTcgCardInspect(G.p.fieldCard);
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

      // เลือกเป้าหมายให้ Spell หรือ Unit ที่รอเลือกเป้า
      if (G.pendingSpell) {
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
          document.getElementById('player-domain-atk').onclick = () => { G.selectedAttacker = { type: 'domain', idx: -1 }; renderBoard(); };
        }
      }

      if (G.selectedAttacker) {
        document.getElementById('boss-target-box').onclick = () => resolveAttack('boss');
        containerEl.querySelectorAll('[data-hit-boss-unit]').forEach((el) => {
          el.onclick = () => resolveAttack('unit', Number(el.dataset.hitBossUnit));
        });
      } else {
        document.getElementById('boss-target-box').onclick = () => openBossInspectModal(dungeon, G);
      }
    };

    if (G.firstPlayer === 'boss') await runBossTurn();
    else startPlayerTurn();
  };

  renderTowerList();
}