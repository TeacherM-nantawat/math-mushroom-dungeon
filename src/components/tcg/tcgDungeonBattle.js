import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { startDungeonRun, finishDungeonRun, claimBossDungeonDrops, recordTcgMatch } from '../../services/tcgService.js';
import {
  normalizeCardArtUrl, getCardArtFallbackUrl, openInteractivePackModal,
  renderTcgCardBackHtml as renderCardBackHtml,
  renderTcgArtHtml as renderCardArtHtml,
  openTcgCardInspectModal as openTcgCardInspect
} from './tcgPackOpener.js';

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// ใส่ลิงก์รูปเหรียญเองได้เลย (รองรับ Google Drive หรือวางไฟล์ใน public เช่น /coin-heads.png) ถ้าปล่อยว่างจะใช้เหรียญไอคอนเริ่มต้น
export const COIN_HEADS_IMAGE_URL = '/coin-heads.png';
export const COIN_TAILS_IMAGE_URL = '/coin-tails.png';

const BOSS_DROP_META_BY_FLOOR = {
  1: { domainCode: 'DM-BS01', domainRarity: 'R', ratePct: '3.0%' },
  2: { domainCode: 'DM-BS02', domainRarity: 'R', ratePct: '3.0%' },
  3: { domainCode: 'DM-BS03', domainRarity: 'R', ratePct: '3.0%' },
  4: { domainCode: 'DM-BS04', domainRarity: 'SR', ratePct: '1.5%' },
  5: { domainCode: 'DM-BS05', domainRarity: 'SR', ratePct: '1.5%' },
  6: { domainCode: 'DM-BS06', domainRarity: 'SR', ratePct: '1.5%' },
  7: { domainCode: 'DM-BS07', domainRarity: 'SR', ratePct: '1.5%' },
  8: { domainCode: 'DM-BS08', domainRarity: 'UR', ratePct: '0.8%' },
  9: { domainCode: 'DM-BS09', domainRarity: 'UR', ratePct: '0.8%' },
  10: { domainCode: 'DM-BS10', domainRarity: 'UR', ratePct: '0.6%' }
};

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

function openBossInspectModal(dungeon, G, allCards = []) {
  const rawBossArt = dungeon?.boss_art_url || dungeon?.pic_url || dungeon?.art_url || '';
  const artUrl = normalizeCardArtUrl(rawBossArt);
  const artFb = getCardArtFallbackUrl(rawBossArt);
  const bossIcon = Number(dungeon?.floor) >= 8 ? 'crown' : (Number(dungeon?.floor) >= 4 ? 'flame' : 'skull');
  const dropMeta = BOSS_DROP_META_BY_FLOOR[Number(dungeon?.floor)] || { domainCode: dungeon?.boss_domain_card_code || '', domainRarity: 'R', ratePct: '1.5%' };
  const domCard = allCards.find((c) => c.card_code === (dungeon?.boss_domain_card_code || dropMeta.domainCode));
  const deckList = Array.isArray(dungeon?.boss_deck_config) ? dungeon.boss_deck_config : [];
  const deckBadges = deckList.map((it) => {
    const cc = allCards.find((c) => c.card_code === it.card_code);
    return cc ? `<span class="badge-arcane badge-cyan" style="font-size:0.65rem;">${cc.name} (${cc.rarity})</span>` : '';
  }).filter(Boolean).join(' ');

  Swal.fire({
    html: `
      <div class="tcg-card-frame tcg-color-${dungeon?.boss_color || 'Red'}" style="max-width:340px; margin:0 auto; text-align:left;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="badge-arcane badge-danger font-num">BOSS FLOOR ${dungeon.floor}</span>
          <span class="badge-arcane badge-violet">${dungeon.difficulty}</span>
        </div>
        <div class="inspect-art-box is-square-full">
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
          <div>Mana: <b style="color:#38bdf8;">${G.b.mana}/15</b></div>
          <div>การ์ดบนมือ: <b style="color:#c4b5fd;">${G.b.hand.length}</b></div>
          <div>เด็คคงเหลือ: <b style="color:#2dd4bf;">${G.b.deck.length}</b></div>
          <div>Field: <b style="color:#fcd34d;">${G.b.fieldCard ? G.b.fieldCard.name : 'ไม่มี'}</b></div>
        </div>
        <div style="background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.35); border-radius:10px; padding:8px 10px; font-size:0.74rem; line-height:1.45;">
          <b style="color:#fcd34d;">สกิลบอส: ${G.b.skillName || 'พลังบอสประจำชั้น'}</b>
          <div style="color:#e2e8f0; margin-top:2px;">${G.b.skillDesc || `อัญเชิญการ์ดสายสี ${dungeon.boss_color} ลงสนาม`}</div>
        </div>
        <div style="font-size:0.72rem; color:var(--text-secondary); line-height:1.45;">
          <div style="margin-bottom:4px;"><b>การ์ดในเด็คบอส (มีโอกาสดรอป):</b></div>
          <div style="display:flex; gap:4px; flex-wrap:wrap; margin-bottom:6px;">${deckBadges || `สายสี ${dungeon.boss_color}`}</div>
          <div style="color:#fde047;">
            <b>แรร์ดรอป Domain:</b> ${domCard ? `${domCard.name} (${domCard.rarity} | ATK ${domCard.atk}/HP ${domCard.hp})` : dropMeta.domainCode} (โอกาส ${dropMeta.ratePct})
          </div>
        </div>
      </div>
    `,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => refreshIcons()
  });
}

function openGraveyardViewerModal(myGrave = [], oppGrave = [], oppName = 'คู่ต่อสู้', initialTab = 'my') {
  let activeTab = initialTab;
  const renderList = (list) => {
    if (!list || list.length === 0) {
      return '<div style="grid-column:1/-1; text-align:center; padding:28px; color:var(--text-muted); font-size:0.84rem;">ยังไม่มีการ์ดในสุสานฝั่งนี้</div>';
    }
    return [...list].reverse().map((c, idx) => `
      <button type="button" class="grave-mini-card tcg-color-${c.color || 'Yellow'}" data-grave-idx="${list.length - 1 - idx}">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="tcg-mana-orb" style="width:18px;height:18px;font-size:0.66rem;">${c.mana_cost ?? 0}</span>
          <span style="font-size:0.62rem; color:var(--text-secondary);">${c.card_type}</span>
        </div>
        <div class="grave-mini-art">${renderCardArtHtml(c, 18)}</div>
        <div style="font-size:0.74rem; font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.name}</div>
        <div class="font-num" style="font-size:0.64rem; color:var(--text-secondary);">
          ${c.card_type === 'Unit' ? `ATK ${c.atk} / HP ${c.hp}` : (c.spell_timing || c.card_type)}
        </div>
      </button>
    `).join('');
  };

  Swal.fire({
    title: 'สุสานการ์ด (Graveyard)',
    width: 'min(94vw, 680px)',
    html: `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
        <button type="button" id="gv-tab-my" class="${activeTab === 'my' ? 'btn-arcane' : 'btn-ghost'}" style="padding:7px; font-size:0.8rem;">สุสานของเรา (${myGrave.length})</button>
        <button type="button" id="gv-tab-opp" class="${activeTab === 'opp' ? 'btn-gold' : 'btn-ghost'}" style="padding:7px; font-size:0.8rem;">สุสาน ${oppName} (${oppGrave.length})</button>
      </div>
      <div id="gv-grid" class="grave-viewer-grid">${renderList(activeTab === 'my' ? myGrave : oppGrave)}</div>
    `,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => {
      const bindCards = () => {
        refreshIcons();
        const curList = activeTab === 'my' ? myGrave : oppGrave;
        document.querySelectorAll('#gv-grid [data-grave-idx]').forEach((el) => {
          el.onclick = () => openTcgCardInspect(curList[Number(el.dataset.graveIdx)]);
        });
      };
      const switchTab = (t) => {
        activeTab = t;
        document.getElementById('gv-tab-my').className = t === 'my' ? 'btn-arcane' : 'btn-ghost';
        document.getElementById('gv-tab-opp').className = t === 'opp' ? 'btn-gold' : 'btn-ghost';
        document.getElementById('gv-grid').innerHTML = renderList(t === 'my' ? myGrave : oppGrave);
        bindCards();
      };
      document.getElementById('gv-tab-my').onclick = () => switchTab('my');
      document.getElementById('gv-tab-opp').onclick = () => switchTab('opp');
      bindCards();
    }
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
              ปลดล็อกถึง: <b style="color:var(--spore-cyan);">ชั้นที่ ${tcgProfile.dungeon_floor}/10</b> &bull; ใช้ <b>4 Stamina</b> (+1 พลังงานโลกจริงหากมี) &bull; ชนะบอสฟื้น <b>+1 ความสุข</b> (2 ครั้ง/วัน)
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
                ${d.boss_skill_name ? `
                  <div style="background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.28); border-radius:8px; padding:5px 8px; margin-bottom:6px; font-size:0.7rem; line-height:1.35;">
                    <b style="color:#fcd34d;">สกิล: ${d.boss_skill_name}</b>
                    <div style="color:#cbd5e1;">${d.boss_skill_desc || ''}</div>
                  </div>
                ` : ''}
                <div class="font-num" style="font-size:0.72rem; color:#10b981; margin-bottom:4px;">
                  รางวัล: +${Number(d.reward_cash).toLocaleString()} MTC | +${d.reward_exp} EXP | +${d.reward_packs * 2} การ์ด
                </div>
                <div class="font-num" style="font-size:0.68rem; color:#fde047; margin-bottom:8px;">
                  ดรอปเด็คบอส (การันตี 1) + ลุ้น Domain (${(BOSS_DROP_META_BY_FLOOR[d.floor]?.domainRarity || 'R')} ${(BOSS_DROP_META_BY_FLOOR[d.floor]?.ratePct || '1.5%')})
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
        reactionResolve: null,
        diceOverlay: null
      },
      logs: [
        'เตรียมเข้าสู่สนามประลอง! ทอยเหรียญตัดสินสิทธิ์เริ่มก่อนเรียบร้อย',
        ...(dungeon.boss_skill_name ? [`สกิลบอส: ${dungeon.boss_skill_name} — ${dungeon.boss_skill_desc}`] : []),
        ...(tcgProfile.class_selected && playerClass ? [`เปิดใช้งานคลาส ${playerClass.name}: ${playerClass.pve_summary}`] : [])
      ],
      p: {
        hp: Number(pDomain.hp) + (tcgProfile.class_selected ? Number(playerClass?.bonus_hp || 0) : 0),
        maxHp: Number(pDomain.hp) + (tcgProfile.class_selected ? Number(playerClass?.bonus_hp || 0) : 0),
        atk: Number(pDomain.atk) + (tcgProfile.class_selected ? Number(playerClass?.bonus_atk || 0) : 0),
        domain: pDomain, domainAttacked: false, marks: 0,
        turnMarks: 0, markCounts: {},
        attacksThisTurn: 0, zeroManaMarkDone: false, lostUnitThisTurn: false,
        mana: tcgProfile.class_selected ? Number(playerClass?.bonus_start_mana || 0) : 0,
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

    const addLog = (msg) => {
      G.logs.unshift(`[T${G.turn}] ${msg}`);
      if (G.logs.length > 30) G.logs.pop();
    };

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

            let showHeads = true;
            const flipTimer = setInterval(() => {
              showHeads = !showHeads;
              if (headsFace) headsFace.style.display = showHeads ? 'flex' : 'none';
              if (tailsFace) tailsFace.style.display = showHeads ? 'none' : 'flex';
            }, 110);

            await sleep(1100);
            clearInterval(flipTimer);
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
        let bossDropRes = null;
        if (won) {
          try {
            bossDropRes = await claimBossDungeonDrops(runId, dungeon.floor);
          } catch (dropErr) {
            console.warn('Boss drop roll skipped:', dropErr.message);
          }
        }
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

        if (won) {
          await Swal.fire({
            icon: 'success',
            title: bossDomainDrop ? 'ชัยชนะ & ดรอปแรร์บอส!' : 'ชัยชนะในดันเจี้ยน!',
            html: `<p style="margin-bottom:10px;">${reason}</p>
              <div style="background:rgba(16,185,129,0.12); border:1px solid #10b981; padding:12px; border-radius:10px;" class="font-num">
                แมตคอยรางวัล: <b>+${Number(fin.reward_mtc ?? fin.reward_cash ?? 0).toLocaleString()} MTC</b><br>
                TCG EXP: <b>+${fin.reward_exp}</b> (Lv.${fin.new_level})<br>
                รวมการ์ดที่ได้รับ: <b>${allRewardCards.length} ใบ</b>
                ${deckDropHtml}
                ${domainJackpotHtml}
                ${relaxTxt}
              </div>`,
            confirmButtonText: allRewardCards.length > 0 ? 'เปิดดูการ์ดทั้งหมดที่ได้รับ!' : 'ตกลง',
            confirmButtonColor: '#2dd4bf'
          });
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

    const triggerPlayerDomainEvent = (evType, ctx = {}) => {
      const domEff = G.p.domain?.effect_type || '';
      if (!G.p.markCounts) G.p.markCounts = {};
      if (typeof G.p.turnMarks !== 'number') G.p.turnMarks = 0;

      const addMarkCapped = (key, n, maxPerKey, maxTotalTurn, msg) => {
        if (n <= 0 || G.p.marks >= 6) return;
        const usedKey = G.p.markCounts[key] || 0;
        if (usedKey >= maxPerKey) return;
        const remainTurn = maxTotalTurn - G.p.turnMarks;
        if (remainTurn <= 0) return;
        const actual = Math.min(n, remainTurn, 6 - G.p.marks);
        if (actual <= 0) return;

        G.p.markCounts[key] = usedKey + 1;
        G.p.turnMarks += actual;
        G.p.marks = Math.min(6, G.p.marks + actual);
        addLog(`${G.p.domain.name}: ${msg} (+${actual} Domain Mark)`);
      };

      if (evType === 'extra_draw') {
        if (domEff === 'domain_mark_spell') addMarkCapped('extra_draw', 1, 1, 2, 'จั่วการ์ดเพิ่มเติม');
        else if (domEff === 'domain_mark_boss_05' || domEff === 'domain_mark_boss_10') addMarkCapped('extra_draw', 1, 1, 3, 'จั่วการ์ดเพิ่มเติม');
      } else if (evType === 'summon_unit') {
        if (domEff === 'domain_mark_boss_01' && Number(ctx.cost) <= 2) {
          addMarkCapped('summon_low', 1, 1, 2, `อัญเชิญ Unit ค่าร่าย ${ctx.cost}`);
        }
      } else if (evType === 'play_field') {
        if (domEff === 'domain_mark_boss_06' && ctx.isNewFieldName !== false) {
          addMarkCapped('play_field', 2, 1, 3, 'เปิดใช้งาน Field ใหม่');
        }
      } else if (evType === 'cast_spell') {
        if (domEff === 'domain_mark_spell') {
          addMarkCapped('cast_spell', 1, 1, 2, 'ร่ายเวท Spell');
        } else if (domEff === 'domain_mark_boss_06' && ctx.isDamage) {
          addMarkCapped('cast_spell', 1, 1, 3, 'ร่ายเวทโจมตี');
        } else if (domEff === 'domain_mark_boss_09') {
          if (ctx.isInstant && (G.p.markCounts.cast_instant || 0) < 1) {
            addMarkCapped('cast_instant', 2, 1, 3, ctx.isReaction ? 'ร่าย Instant สวนกลับ' : 'ร่ายเวท Instant');
          } else {
            addMarkCapped('cast_spell', 1, 2, 3, 'ร่ายเวท Spell');
          }
        } else if (domEff === 'domain_mark_boss_10') {
          addMarkCapped('cast_spell', 1, 1, 3, 'ร่ายเวท Spell');
        }
      } else if (evType === 'hp_support') {
        if (domEff === 'domain_mark_survive') addMarkCapped('hp_support', 1, 1, 2, 'เสริม/ฟื้นฟูพลังชีวิต');
        else if (domEff === 'domain_mark_boss_04' || domEff === 'domain_mark_boss_10') addMarkCapped('hp_support', 1, 1, 3, 'เสริม/ฟื้นฟูพลังชีวิต');
      } else if (evType === 'attack_made') {
        if ((domEff === 'domain_mark_damage' || domEff === 'domain_mark_atk') && Number(ctx.dmg) >= 4) {
          addMarkCapped('dmg_hit', 1, 1, 2, `โจมตีแรง ${ctx.dmg} หน่วย`);
        } else if (domEff === 'domain_mark_boss_02' && Number(ctx.dmg) >= 5) {
          addMarkCapped('dmg_hit', 1, 1, 2, `โจมตีแรง ${ctx.dmg} หน่วย`);
        } else if (domEff === 'domain_mark_boss_07') {
          if (Number(ctx.dmg) >= 5) addMarkCapped('dmg_hit', 1, 1, 3, `โจมตีแรง ${ctx.dmg} หน่วย`);
          if (G.p.attacksThisTurn === 2) addMarkCapped('multi_atk_2', 1, 1, 3, 'โจมตีต่อเนื่องครบ 2 ครั้ง');
          if (G.p.attacksThisTurn === 3) addMarkCapped('multi_atk_3', 1, 1, 3, 'โจมตีต่อเนื่องครบ 3 ครั้ง');
        } else if (domEff === 'domain_mark_boss_10' && Number(ctx.dmg) >= 5) {
          addMarkCapped('dmg_hit', 1, 1, 3, `โจมตีแรง ${ctx.dmg} หน่วย`);
        }
      } else if (evType === 'kill_enemy_unit') {
        if (['domain_mark_damage', 'domain_mark_atk', 'domain_mark_boss_01'].includes(domEff)) {
          addMarkCapped('kill_unit', 1, 1, 2, 'ทำลาย Unit ศัตรู');
        }
      } else if (evType === 'unit_survive') {
        if (domEff === 'domain_mark_survive' || domEff === 'domain_mark_boss_03') {
          addMarkCapped('unit_survive', 1, 1, 2, 'Unit รอดชีวิตจากการต่อสู้');
        } else if (domEff === 'domain_mark_boss_08') {
          addMarkCapped('unit_survive', 1, 2, 3, 'Unit รอดชีวิตจากการต่อสู้');
        } else if (domEff === 'domain_mark_boss_10') {
          addMarkCapped('unit_survive', 1, 1, 3, 'Unit รอดชีวิตจากการต่อสู้');
        }
      } else if (evType === 'leave_main') {
        if (domEff === 'domain_mark_boss_02' && G.p.mana === 0) {
          G.p.zeroManaMarkDone = true;
          addMarkCapped('zero_mana', 1, 1, 2, 'ใช้ Mana เหลือ 0 พอดี');
        }
      } else if (evType === 'end_turn') {
        if (domEff === 'domain_mark_boss_03' && G.p.field.length >= 3) {
          addMarkCapped('end_turn', 1, 1, 2, 'มี Unit บนสนามครบ 3+ ตัว');
        }
        if (domEff === 'domain_mark_boss_04' && G.p.field.length >= 1 && G.p.field.length === G.b.field.length) {
          addMarkCapped('end_turn', 2, 1, 3, 'จำนวน Unit สมมาตรเท่าศัตรู');
        }
        if (domEff === 'domain_mark_boss_08' && G.p.hp >= 22 && !G.p.lostUnitThisTurn) {
          const pts = G.p.field.length >= 2 ? 2 : 1;
          addMarkCapped('end_turn', pts, 1, 3, G.p.field.length >= 2 ? 'ป้อมปราการ 4 มิติแข็งแกร่ง (HP≥22 & Unit≥2)' : 'ป้องกันป้อมปราการไร้ความสูญเสีย');
        }
        if (domEff === 'domain_mark_boss_10' && new Set(G.p.field.map((u) => u.color)).size >= 2) {
          addMarkCapped('end_turn', 1, 1, 3, 'มี Unit บนสนามตั้งแต่ 2 สีขึ้นไป');
        }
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
      if (side === 'player' && isExtra && grantMark) {
        triggerPlayerDomainEvent('extra_draw');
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

    const performPlayerOracleDiceRoll = async () => {
      if (G.phase !== 'Dice' || G.ended || G.anim.diceOverlay) return;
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
        sub: 'ลุ้น 1-2 (+1 Mana) / 3-5 (+1 Mark) / 6 (+2 Marks)!'
      };
      renderBoard();

      const rollTimer = setInterval(() => {
        const cube = document.getElementById('boss-dice-cube');
        if (cube) cube.innerHTML = buildPips(Math.floor(Math.random() * 6) + 1);
      }, 85);
      await sleep(1050);
      clearInterval(rollTimer);
      if (G.ended) return;

      const dice = Math.floor(Math.random() * 6) + 1;
      let tone = 'draw';
      let add = 0;
      let resultSub = '';
      if (dice === 6) {
        tone = 'heal';
        add = Math.min(2, 6 - G.p.marks);
        resultSub = 'สุดยอด! ได้รับ +2 Domain Marks!';
      } else if (dice >= 3) {
        tone = 'draw';
        add = Math.min(1, 6 - G.p.marks);
        resultSub = 'เยี่ยม! ได้รับ +1 Domain Mark!';
      } else {
        tone = 'dmg';
        add = 0;
        G.p.mana = Math.min(15, G.p.mana + 1);
        resultSub = 'ได้แต้มน้อย — รับโบนัส +1 Mana แทน!';
      }

      if (add > 0) {
        G.p.turnMarks = (G.p.turnMarks || 0) + add;
        G.p.marks = Math.min(6, G.p.marks + add);
        addLog(`${G.p.domain.name}: ทอยเต๋าได้ [${dice}]! (+${add} Domain Mark)`);
      } else {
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
      if (G.ended) return;

      if (G.p.marks >= 6) {
        return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
      }

      G.phase = G.p.deck.length === 0 ? 'Main' : 'Draw';
      renderBoard();
    };

    const startPlayerTurn = () => {
      G.activeSide = 'player';
      G.pendingSpell = null;
      G.selectedAttacker = null;
      const manaAdd = Math.min(10, G.turn);
      const fieldManaBonus = G.p.fieldCard?.effect_type === 'field_mana_boost' ? 1 : 0;
      G.p.mana = Math.min(15, G.p.mana + manaAdd + fieldManaBonus);
      G.p.domainAttacked = false;
      G.p.turnMarks = 0;
      G.p.markCounts = {};
      G.p.attacksThisTurn = 0;
      G.p.zeroManaMarkDone = false;
      G.p.lostUnitThisTurn = false;
      G.p.field.forEach((u) => { u.summonedThisTurn = false; u.attacked = false; });

      if (G.turn === 1 && G.firstPlayer === 'boss' && tcgProfile.class_selected && playerClass?.extra_draw_second) {
        drawCard('player', 1, false);
        addLog(`${playerClass.name}: เริ่มหลังจั่วเพิ่ม +1 ใบ!`);
      }

      if (G.p.domain?.effect_type === 'domain_mark_boss_05' && G.p.marks < 6) {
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

    // ฝั่งบอสเล่นทีละขั้นตอน + สกิลบอส + Field/Spell/Unit + เปิดช่วงร่าย Instant สวนกลับ
    const runBossTurn = async () => {
      if (G.ended) return;
      G.activeSide = 'boss';
      G.phase = 'BossTurn';
      G.pendingSpell = null;
      G.selectedAttacker = null;
      const fieldManaBonus = G.b.fieldCard?.effect_type === 'field_mana_boost' ? 1 : 0;
      const manaAdd = Math.min(10, G.turn) + fieldManaBonus;
      G.b.mana = Math.min(15, G.b.mana + manaAdd);
      G.b.field.forEach((u) => { u.summonedThisTurn = false; u.attacked = false; });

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

        G.anim.diceOverlay = { rolling: true, value: 1, tone: '', title: `${G.b.name} กำลังทอยลูกเต๋า...`, sub: 'ลุ้นผลพยากรณ์ 1 - 6' };
        renderBoard();
        const rollTimer = setInterval(() => {
          const cube = document.getElementById('boss-dice-cube');
          if (cube) cube.innerHTML = buildPips(Math.floor(Math.random() * 6) + 1);
        }, 85);
        await sleep(1050);
        clearInterval(rollTimer);
        if (G.ended) return;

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
        G.b.hp = Math.min(G.b.maxHp, G.b.hp + 2);
        if (G.b.hand.length < 3 && G.b.deck.length > 0) drawCard('boss', 1, false);
        addLog('สกิลบอส [ปรับความน่าจะเป็น]: ดูด -1 Mana คุณ และฟื้นฟู +2 HP');
      } else if (G.b.skillCode === 'skill_omega_overlord') {
        G.b.hp = Math.min(G.b.maxHp, G.b.hp + 3);
        G.b.field.forEach((u) => { u.curAtk += 1; });
        G.p.hp -= 2;
        G.anim.hitFlashKey = 'p_dom';
        G.anim.dmgKey = 'p_dom';
        G.anim.dmgText = '-2 HP';
        G.anim.bannerText = `${G.b.name} ใช้ [กฎแห่งโอเมก้า] ฟื้น +3 HP และยิงคุณ -2 HP!`;
        addLog('สกิลบอส [กฎแห่งโอเมก้า]: บอสฟื้น +3 HP, Unit +1 ATK, คุณโดน -2 HP');
        renderBoard();
        await sleep(950);
        G.anim.hitFlashKey = ''; G.anim.dmgKey = ''; G.anim.dmgText = '';
        if (G.p.hp <= 0) return await endGame(false, `${G.b.name} โค่นคุณด้วยกฎแห่งโอเมก้า`);
      }

      // ขั้นที่ 1: บอสจั่วการ์ด
      if (G.b.deck.length > 0) {
        G.anim.bannerText = `${G.b.name} กำลังจั่วการ์ด...`;
        renderBoard();
        await sleep(850);
        if (G.ended) return;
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
      }

      // ขั้นที่ 2B: บอสร่าย Spell ที่เข้าเงื่อนไข (สูงสุด 2 ใบต่อเทิร์น)
      let bossSpellsCast = 0;
      while (bossSpellsCast < 2 && !G.ended) {
        const sIdx = G.b.hand.findIndex((c) => {
          if (c.card_type !== 'Spell' || c.mana_cost > G.b.mana) return false;
          const ef = c.effect_type;
          if (ef === 'heal_domain') return G.b.hp < G.b.maxHp;
          if (ef === 'damage_enemy_unit' || ef === 'damage_all_enemy_units') return G.p.field.length > 0;
          if (ef === 'buff_unit_atk' || ef === 'buff_unit_hp' || ef === 'buff_all_atk' || ef === 'heal_all_units') return G.b.field.length > 0;
          return true;
        });
        if (sIdx < 0) break;
        const sp = G.b.hand.splice(sIdx, 1)[0];
        G.b.mana -= sp.mana_cost;
        G.b.graveyard.push(sp);
        bossSpellsCast += 1;
        const ed = sp.effect_data || {};
        const ef = sp.effect_type;

        if (ef === 'damage_enemy_unit' || ef === 'damage_all_enemy_units' || ef === 'direct_damage_enemy') {
          await maybeRunInstantReaction(`${G.b.name} กำลังจะร่ายเวท [${sp.name}]!`);
          if (G.ended) return;
        }

        if (ef === 'gain_mana') G.b.mana = Math.min(15, G.b.mana + (ed.mana || 3));
        else if (ef === 'draw') drawCard('boss', ed.count || 2, false);
        else if (ef === 'heal_domain') G.b.hp = Math.min(G.b.maxHp, G.b.hp + (ed.heal || 4));
        else if (ef === 'direct_damage_enemy') G.p.hp -= (ed.damage || 3);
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
        G.anim.bossSummonedIdx = -1;
        if (G.p.hp <= 0) return await endGame(false, `${G.b.name} โค่นคุณด้วยพลังของ ${u.name}`);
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
            if (pu.curHp > 0) triggerPlayerDomainEvent('unit_survive');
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
          if (deadP.length > 0) G.p.lostUnitThisTurn = true;
          deadP.forEach((x) => G.p.graveyard.push(x));
          G.p.field = G.p.field.filter((x) => x.curHp > 0);

          if (G.p.hp <= 0) return await endGame(false, `${G.b.name} ลด HP ของคุณเหลือ 0`);
        }

        G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u)); G.b.field = G.b.field.filter((u) => u.curHp > 0);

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
      if (G.phase === 'Dice') {
        return Swal.fire('ยังไม่ได้ทอยลูกเต๋า', 'กรุณากดปุ่มทอยลูกเต๋าเทพพยากรณ์ก่อนครับ', 'info');
      }
      if (G.phase === 'Draw') {
        return Swal.fire('ยังไม่ได้จั่วการ์ด', 'กรุณาคลิกที่กองเด็คด้านซ้ายเพื่อจั่วการ์ดก่อนครับ', 'info');
      }

      if (G.p.hand.length > 7) {
        const needDrop = G.p.hand.length - 7;
        const pickedDrop = new Set();
        const dRes = await Swal.fire({
          title: `การ์ดบนมือเกิน 7 ใบ (ต้องทิ้ง ${needDrop} ใบ)`,
          width: 'min(95vw, 720px)',
          html: `
            <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:10px;">
              แตะเลือกการ์ดที่ต้องการทิ้งลงสุสานให้ครบ <b style="color:#fcd34d;">${needDrop} ใบ</b> (<span id="pve-drop-cnt" class="font-num">0/${needDrop}</span>)
            </p>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(120px, 1fr)); gap:8px; max-height:48vh; overflow-y:auto; padding:4px;" id="pve-discard-grid">
              ${G.p.hand.map((c, idx) => `
                <button type="button" class="tcg-mulligan-card tcg-color-${c.color}" data-drop-idx="${idx}" style="margin:0;">
                  <span class="mulligan-pick-pill" style="background:linear-gradient(135deg,#f87171,#dc2626); color:#fff;">ทิ้งใบนี้</span>
                  <div style="display:flex; justify-content:space-between; align-items:center; width:100%;">
                    <span class="tcg-mana-orb" style="width:20px;height:20px;font-size:0.68rem;">${c.mana_cost}</span>
                    <span class="tcg-rarity-badge tcg-rarity-${c.rarity || 'C'}">${c.rarity || 'C'}</span>
                  </div>
                  <div class="mulligan-art-box is-full-contain">${renderCardArtHtml(c, 20)}</div>
                  <div style="font-weight:700; color:#fff; font-size:0.74rem; line-height:1.2;">${c.name}</div>
                  <div class="font-num" style="font-size:0.64rem; color:var(--text-secondary);">
                    ${c.card_type === 'Unit' ? `ATK ${c.atk} / HP ${c.hp}` : (c.spell_timing || c.card_type)}
                  </div>
                </button>
              `).join('')}
            </div>
          `,
          showCancelButton: true,
          confirmButtonText: `ทิ้งการ์ดที่เลือก (0/${needDrop})`,
          cancelButtonText: 'ยกเลิก (กลับไปเล่นต่อ)',
          confirmButtonColor: '#ef4444',
          didOpen: () => {
            refreshIcons();
            const okBtn = Swal.getConfirmButton();
            const cntEl = document.getElementById('pve-drop-cnt');
            okBtn.disabled = true;
            document.querySelectorAll('#pve-discard-grid [data-drop-idx]').forEach((el) => {
              el.onclick = () => {
                const idx = Number(el.dataset.dropIdx);
                if (pickedDrop.has(idx)) {
                  pickedDrop.delete(idx);
                  el.classList.remove('is-picked');
                } else if (pickedDrop.size < needDrop) {
                  pickedDrop.add(idx);
                  el.classList.add('is-picked');
                }
                if (cntEl) cntEl.textContent = `${pickedDrop.size}/${needDrop}`;
                okBtn.disabled = pickedDrop.size !== needDrop;
                okBtn.textContent = `ทิ้งการ์ดที่เลือก (${pickedDrop.size}/${needDrop})`;
              };
            });
          },
          preConfirm: () => {
            if (pickedDrop.size !== needDrop) {
              Swal.showValidationMessage(`กรุณาเลือกให้ครบ ${needDrop} ใบ`);
              return false;
            }
            return [...pickedDrop].sort((a, b) => b - a);
          }
        });
        if (!dRes.isConfirmed || !dRes.value) return;
        dRes.value.forEach((idx) => {
          const dropped = G.p.hand.splice(idx, 1)[0];
          if (dropped) {
            G.p.graveyard.push(dropped);
            addLog(`มือเกิน 7 ใบ: เลือกทิ้ง ${dropped.name} ลงสุสาน`);
          }
        });
      }

      triggerPlayerDomainEvent('leave_main');
      triggerPlayerDomainEvent('end_turn');
      if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
      if (G.firstPlayer === 'boss') G.turn += 1;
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
          const spBonus = tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0;
          const enemyUnit = G.b.field[targetIdx];
          if (enemyUnit) {
            enemyUnit.curHp -= ((d.damage || 4) + spBonus);
            if (enemyUnit.curHp <= 0) triggerPlayerDomainEvent('kill_enemy_unit');
          }
          G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u));
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
        }
        triggerPlayerDomainEvent('cast_spell', {
          isReaction: Boolean(isReaction),
          isInstant: Boolean(isReaction) || /instant|counter|quick/i.test(String(card.spell_timing || '')),
          isDamage: eff === 'damage_enemy_unit'
        });
        addLog(`${isReaction ? 'ร่าย Instant สวนกลับ' : 'ร่าย Spell'}: ${card.name}!`);
      }

      G.pendingSpell = null;
      if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
      if (isReaction && G.anim.reactionResolve) {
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
        else if (eff === 'direct_damage_enemy') applyBossDamage((d.damage || 5) + (tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0), false);
        else if (eff === 'heal_domain') {
          G.p.hp = Math.min(G.p.maxHp, G.p.hp + (d.heal || 5) + (tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0));
          triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'buff_all_atk') G.p.field.forEach((u) => { u.curAtk += (d.atk || 2); });
        else if (eff === 'buff_all_hp') {
          G.p.field.forEach((u) => { u.curHp += (d.hp || 3); });
          if (G.p.field.length > 0) triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'heal_all_units') {
          G.p.field.forEach((u) => { u.curHp += (d.heal || 3); });
          if (G.p.field.length > 0) triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'damage_all_enemy_units') {
          const spBonus = tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0;
          const beforeB = G.b.field.length;
          G.b.field.forEach((u) => { u.curHp -= ((d.damage || 3) + spBonus); });
          G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u)); G.b.field = G.b.field.filter((u) => u.curHp > 0);
          if (G.b.field.length < beforeB) triggerPlayerDomainEvent('kill_enemy_unit');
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

        if (!eff.startsWith('add_domain_mark')) {
          triggerPlayerDomainEvent('cast_spell', {
            isReaction: true,
            isInstant: true,
            isDamage: ['direct_damage_enemy', 'damage_enemy_unit', 'damage_all_enemy_units'].includes(eff)
          });
        }
        addLog(`ร่าย Instant สวนกลับ: ${card.name}!`);
        if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
        if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
        if (G.anim.reactionResolve) G.anim.reactionResolve('cast');
        return;
      }

      if (G.phase === 'Draw') return Swal.fire('ช่วงจั่วการ์ด', 'คลิกที่กองเด็คด้านซ้ายเพื่อจั่วการ์ดก่อนครับ!', 'info');
      if (G.phase !== 'Main') return Swal.fire('ไม่ใช่ Main Phase', 'ลงการ์ดได้เฉพาะช่วง Main Phase ครับ', 'info');
      if (card.mana_cost > G.p.mana) return Swal.fire('Mana ไม่พอ', `ต้องใช้ ${card.mana_cost} Mana`, 'warning');

      if (card.card_type === 'Unit') {
        if (G.p.field.length >= 5) {
          let pickedSacIdx = null;
          await Swal.fire({
            title: 'สนามเต็ม (5/5) — เลือก Unit ส่งลงสุสาน',
            width: 'min(95vw, 680px)',
            html: `
              <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:10px;">
                เลือก Unit บนสนามของคุณ 1 ใบเพื่อส่งลงสุสาน เปิดพื้นที่อัญเชิญ <b style="color:#2dd4bf;">${card.name}</b>
              </p>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(112px, 1fr)); gap:8px;" id="pve-sac-grid">
                ${G.p.field.map((u, idx) => `
                  <button type="button" class="grave-mini-card tcg-color-${u.color}" data-sac-idx="${idx}" style="align-items:stretch;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      <span class="tcg-mana-orb" style="width:18px;height:18px;font-size:0.66rem;">${u.mana_cost}</span>
                      <span style="font-size:0.62rem; color:#fca5a5;">ส่งลงสุสาน</span>
                    </div>
                    <div class="grave-mini-art">${renderCardArtHtml(u, 18)}</div>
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
              document.querySelectorAll('#pve-sac-grid [data-sac-idx]').forEach((b) => {
                b.onclick = () => {
                  pickedSacIdx = Number(b.dataset.sacIdx);
                  Swal.close();
                };
              });
            }
          });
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
        if (card.effect_type === 'add_domain_mark') G.p.marks = Math.min(6, G.p.marks + 1);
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
        G.p.field.push(unit);
        addLog(`ลง Unit: ${card.name} (${unit.curAtk}/${unit.curHp})`);
        triggerPlayerDomainEvent('summon_unit', { cost: card.mana_cost });
      } else if (card.card_type === 'Field') {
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

        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        G.p.graveyard.push(card);

        if (eff === 'draw') drawCard('player', d.count || 2, true, false);
        else if (eff === 'gain_mana') G.p.mana = Math.min(15, G.p.mana + (d.mana || 3));
        else if (eff === 'direct_damage_enemy') applyBossDamage((d.damage || 5) + (tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0), false);
        else if (eff === 'heal_domain') {
          G.p.hp = Math.min(G.p.maxHp, G.p.hp + (d.heal || 5) + (tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0));
          triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'buff_all_atk') G.p.field.forEach((u) => { u.curAtk += (d.atk || 2); });
        else if (eff === 'buff_all_hp') {
          G.p.field.forEach((u) => { u.curHp += (d.hp || 3); });
          if (G.p.field.length > 0) triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'heal_all_units') {
          G.p.field.forEach((u) => { u.curHp += (d.heal || 3); });
          if (G.p.field.length > 0) triggerPlayerDomainEvent('hp_support');
        } else if (eff === 'damage_all_enemy_units') {
          const spBonus = tcgProfile.class_selected ? Number(playerClass?.bonus_spell_dmg || 0) : 0;
          const beforeB = G.b.field.length;
          G.b.field.forEach((u) => { u.curHp -= ((d.damage || 3) + spBonus); });
          G.b.field.filter((u) => u.curHp <= 0).forEach((u) => G.b.graveyard.push(u)); G.b.field = G.b.field.filter((u) => u.curHp > 0);
          if (G.b.field.length < beforeB) triggerPlayerDomainEvent('kill_enemy_unit');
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

        if (!eff.startsWith('add_domain_mark')) {
          triggerPlayerDomainEvent('cast_spell', {
            isReaction: false,
            isInstant: /instant|counter|quick/i.test(String(card.spell_timing || '')),
            isDamage: ['direct_damage_enemy', 'damage_enemy_unit', 'damage_all_enemy_units'].includes(eff)
          });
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

      if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      renderBoard();
    };

    const renderBoard = () => {
      const canAttackPhase = G.phase === 'Battle' && !(G.turn === 1 && G.firstPlayer === 'player');
      const bossHpPct = Math.max(0, Math.min(100, (G.b.hp / (G.b.maxHp || 1)) * 100));
      const bossManaPct = Math.max(0, Math.min(100, (G.b.mana / 15) * 100));
      const pHpPct = Math.max(0, Math.min(100, (G.p.hp / (G.p.maxHp || 1)) * 100));
      const manaPct = Math.max(0, Math.min(100, (G.p.mana / 15) * 100));
      const bossHandCnt = Math.min(7, G.b.hand.length);
      const midIdx = (G.p.hand.length - 1) / 2;

      let phaseTitle = G.phase === 'Dice' ? 'ทอยลูกเต๋า' : (G.phase === 'Draw' ? 'Draw Phase' : (G.phase === 'Main' ? 'Main Phase' : (G.phase === 'Battle' ? 'Battle Phase' : 'เทิร์นของบอส')));
      let phaseSub = 'กรุณารอสักครู่...';
      if (G.phase === 'Dice') phaseSub = 'กดปุ่ม "ทอยลูกเต๋า" เพื่อลุ้น Mark';
      else if (G.phase === 'Draw') phaseSub = 'คลิกกองเด็คเพื่อจั่วการ์ด';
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
          ${G.anim.diceOverlay ? (() => {
            const d = G.anim.diceOverlay;
            const pipsMap = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
            const pipsHtml = Array.from({ length: 9 }, (_, i) => (pipsMap[d.value] || [4]).includes(i) ? '<span class="dice-pip"></span>' : '<span></span>').join('');
            return `
              <div class="boss-dice-backdrop">
                <div id="boss-dice-cube" class="boss-dice-cube ${d.rolling ? 'is-rolling' : 'is-landed'} ${d.tone ? `tone-${d.tone}` : ''}">${pipsHtml}</div>
                <div class="boss-dice-banner">
                  <div style="font-weight:700; color:#fff; font-size:0.95rem;">${d.title}</div>
                  <div style="font-size:0.78rem; color:${d.tone === 'dmg' ? '#fca5a5' : (d.tone === 'heal' ? '#6ee7b7' : '#7dd3fc')};">${d.sub}</div>
                </div>
              </div>
            `;
          })() : ''}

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
                  <div class="arena-boss-mana-bar" title="Mana ของบอส">
                    <div class="arena-boss-mana-fill" style="width:${bossManaPct}%;"></div>
                    <span class="font-num">${iconHtml('gem', 10)} MANA ${G.b.mana}/15</span>
                  </div>
                  <div class="arena-mark-line font-num" style="justify-content:flex-end; color:#fca5a5;">
                    <span>ATK <b>${G.b.atk}</b> &bull; เด็ค ${G.b.deck.length}</span> <button type="button" class="arena-grave-chip" id="btn-pve-opp-grave" title="คลิกดูสุสานบอส">${iconHtml('skull', 10)} สุสาน ${G.b.graveyard.length}</button>
                  </div>
                </div>
                ${renderBossPortraitHtml(dungeon)}
              </div>
              <button type="button" class="btn-danger-outline" id="btn-surrender" style="padding:7px 10px;" title="ยอมแพ้">${iconHtml('flag', 14)}</button>
            </div>
          </div>

          ${G.phase === 'Dice' && !G.anim.diceOverlay ? `
            <div class="reaction-banner" style="border-color:#fcd34d; background:linear-gradient(135deg, rgba(245,158,11,0.28), rgba(56,189,248,0.22));">
              ${iconHtml('dices', 17)}
              <span><b>สกิล ${G.p.domain.name}:</b> ทอยเต๋าเริ่มเทิร์น (1-2 = +1 Mana | 3-5 = +1 Mark | 6 = +2 Marks)</span>
              <button type="button" class="btn-gold" style="padding:5px 14px; font-size:0.78rem;" id="btn-pve-banner-roll-dice">
                ${iconHtml('dices', 15)} ทอยลูกเต๋าเลย!
              </button>
            </div>
          ` : (G.pendingSpell ? `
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
          ` : '')))}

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
                <div class="arena-pile-box is-clickable" id="btn-pve-my-grave" title="คลิกดูสุสานการ์ด">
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
                <div class="arena-field-slot ${G.b.fieldCard ? 'has-card' : ''}" id="btn-inspect-b-field" style="cursor:${G.b.fieldCard ? 'pointer' : 'default'};">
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
              <button type="button" class="hand-scroll-btn is-left" id="btn-pve-hand-left" aria-label="เลื่อนซ้าย" style="display:none;">${iconHtml('chevron-left', 16)}</button>
              <div class="battle-hand-fan is-compact" id="pve-hand-scroll">
                ${G.p.hand.map((c, idx) => {
                  const offset = idx - midIdx;
                  const rawAngle = G.p.hand.length > 7 ? offset * 1.1 : offset * 2.1;
                  const angle = Math.max(-7, Math.min(7, rawAngle)).toFixed(2);
                  const lift = Math.min(8, Math.abs(offset) * 1.6).toFixed(1);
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
              <button type="button" class="hand-scroll-btn is-right" id="btn-pve-hand-right" aria-label="เลื่อนขวา" style="display:none;">${iconHtml('chevron-right', 16)}</button>
            </div>

            <div class="arena-hand-counter font-num" title="การ์ดบนมือ / สูงสุด 7">
              ${iconHtml('layers', 18)}
              <b>${G.p.hand.length}/7</b>
            </div>
          </div>
        </div>
      `;
      refreshIcons();

      const pveHandEl = document.getElementById('pve-hand-scroll');
      const pveLeftBtn = document.getElementById('btn-pve-hand-left');
      const pveRightBtn = document.getElementById('btn-pve-hand-right');
      if (pveHandEl && pveLeftBtn && pveRightBtn) {
        const syncHandArrows = () => {
          const hasOverflow = pveHandEl.scrollWidth > pveHandEl.clientWidth + 6;
          pveLeftBtn.style.display = hasOverflow && pveHandEl.scrollLeft > 4 ? 'flex' : 'none';
          pveRightBtn.style.display = hasOverflow && pveHandEl.scrollLeft < (pveHandEl.scrollWidth - pveHandEl.clientWidth - 4) ? 'flex' : 'none';
        };
        pveHandEl.addEventListener('wheel', (e) => {
          if (pveHandEl.scrollWidth > pveHandEl.clientWidth + 6 && Math.abs(e.deltaY) > 0) {
            e.preventDefault();
            pveHandEl.scrollLeft += e.deltaY;
          }
        }, { passive: false });
        pveHandEl.addEventListener('scroll', syncHandArrows);
        pveLeftBtn.onclick = () => pveHandEl.scrollBy({ left: -240, behavior: 'smooth' });
        pveRightBtn.onclick = () => pveHandEl.scrollBy({ left: 240, behavior: 'smooth' });
        setTimeout(syncHandArrows, 40);
      }

      const drawerEl = document.getElementById('pve-left-log-drawer');
      const logBtnEl = document.getElementById('btn-toggle-pve-log');
      const syncLogDrawer = (open) => {
        G.isLogOpen = open;
        drawerEl?.classList.toggle('open', open);
        logBtnEl?.classList.toggle('active', open);
      };
      logBtnEl.onclick = () => syncLogDrawer(!G.isLogOpen);
      document.getElementById('btn-close-pve-log').onclick = () => syncLogDrawer(false);
document.getElementById('btn-pve-my-grave').onclick = () => openGraveyardViewerModal(G.p.graveyard, G.b.graveyard, G.b.name, 'my');
document.getElementById('btn-pve-opp-grave').onclick = (e) => {
  e.stopPropagation();
  openGraveyardViewerModal(G.p.graveyard, G.b.graveyard, G.b.name, 'opp');
};

      if (G.phase === 'Dice') {
        document.getElementById('btn-pve-banner-roll-dice')?.addEventListener('click', performPlayerOracleDiceRoll);
        document.getElementById('btn-side-roll-dice')?.addEventListener('click', performPlayerOracleDiceRoll);
      }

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
        document.getElementById('btn-to-battle').onclick = async () => {
          if (G.turn === 1 && G.firstPlayer === 'player') {
            return Swal.fire('กติการอบที่ 1', 'ผู้เล่นคนแรกไม่สามารถโจมตีในเทิร์นที่ 1 ได้ กรุณากดจบเทิร์นครับ', 'info');
          }
          triggerPlayerDomainEvent('leave_main');
        if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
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
        openBossInspectModal(dungeon, G, allCards);
      };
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
        document.getElementById('boss-target-box').onclick = () => openBossInspectModal(dungeon, G, allCards);
      }
    };

    if (G.firstPlayer === 'boss') await runBossTurn();
    else startPlayerTurn();
  };

  renderTowerList();
}