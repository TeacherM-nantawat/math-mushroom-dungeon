import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { startDungeonRun, finishDungeonRun, getActivePveRun } from '../../services/tcgService.js';
import { normalizeCardArtUrl, getCardArtFallbackUrl } from './tcgPackOpener.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { withLoader } from '../../lib/uiHelpers.js';

export const BOSS_DROP_META_BY_FLOOR = {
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

export function renderBossPortraitHtml(dungeon) {
  const rawBossArt = dungeon?.boss_art_url || dungeon?.pic_url || dungeon?.art_url || '';
  const artUrl = normalizeCardArtUrl(rawBossArt);
  const artFb = getCardArtFallbackUrl(rawBossArt);
  const bossIcon = Number(dungeon?.floor) >= 8 ? 'crown' : (Number(dungeon?.floor) >= 4 ? 'flame' : 'skull');
  return `
    <div class="arena-avatar-ring tcg-color-${escapeAttr(dungeon?.boss_color || 'Red')}">
      ${artUrl
        ? `<img src="${escapeAttr(artUrl)}" data-fb="${escapeAttr(artFb)}" referrerpolicy="no-referrer" alt="${escapeAttr(dungeon?.boss_name || 'Boss')}"
                onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
           <div class="battle-art-fallback boss-emblem-fallback" style="display:none;">${iconHtml(bossIcon, 24)}</div>`
        : `<div class="battle-art-fallback boss-emblem-fallback">${iconHtml(bossIcon, 24)}</div>`}
      <span class="arena-lv-badge is-boss font-num">F.${Number(dungeon?.floor || 1)}</span>
    </div>
  `;
}

export function openBossInspectModal(dungeon, G, allCards = []) {
  const rawBossArt = dungeon?.boss_art_url || dungeon?.pic_url || dungeon?.art_url || '';
  const artUrl = normalizeCardArtUrl(rawBossArt);
  const artFb = getCardArtFallbackUrl(rawBossArt);
  const bossIcon = Number(dungeon?.floor) >= 8 ? 'crown' : (Number(dungeon?.floor) >= 4 ? 'flame' : 'skull');
  const dropMeta = BOSS_DROP_META_BY_FLOOR[Number(dungeon?.floor)] || { domainCode: dungeon?.boss_domain_card_code || '', domainRarity: 'R', ratePct: '1.5%' };
  const domCard = allCards.find((c) => c.card_code === (dungeon?.boss_domain_card_code || dropMeta.domainCode));
  const deckList = Array.isArray(dungeon?.boss_deck_config) ? dungeon.boss_deck_config : [];
  const deckBadges = deckList.map((it) => {
    const cc = allCards.find((c) => c.card_code === it.card_code);
    return cc ? `<span class="badge-arcane badge-cyan" style="font-size:0.65rem;">${escapeHtml(cc.name)} (${escapeHtml(cc.rarity)})</span>` : '';
  }).filter(Boolean).join(' ');

  Swal.fire({
    html: `
      <div class="tcg-card-frame tcg-color-${escapeAttr(dungeon?.boss_color || 'Red')}" style="max-width:340px; margin:0 auto; text-align:left;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="badge-arcane badge-danger font-num">BOSS FLOOR ${Number(dungeon.floor)}</span>
          <span class="badge-arcane badge-violet">${escapeHtml(dungeon.difficulty)}</span>
        </div>
        <div class="inspect-art-box is-square-full">
          ${artUrl
            ? `<img src="${escapeAttr(artUrl)}" data-fb="${escapeAttr(artFb)}" referrerpolicy="no-referrer" alt="${escapeAttr(dungeon.boss_name)}"
                    onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
               <div class="battle-art-fallback boss-emblem-fallback" style="display:none;">${iconHtml(bossIcon, 46)}</div>`
            : `<div class="battle-art-fallback boss-emblem-fallback">${iconHtml(bossIcon, 46)}</div>`}
        </div>
        <div>
          <b style="color:#fff; font-size:1.05rem;">${escapeHtml(G.b.name)}</b>
          <div style="font-size:0.74rem; color:var(--text-secondary);">${escapeHtml(dungeon.name)} &bull; ธาตุ ${escapeHtml(dungeon.boss_color)}</div>
        </div>
        <div class="font-num" style="display:grid; grid-template-columns:1fr 1fr; gap:6px; background:rgba(7,10,16,0.85); padding:8px 10px; border-radius:10px; font-size:0.82rem;">
          <div>ATK: <b style="color:#f59e0b;">${Number(G.b.atk)}</b></div>
          <div>HP: <b style="color:#ef4444;">${Number(G.b.hp)}/${Number(G.b.maxHp)}</b></div>
          <div>Mana: <b style="color:#38bdf8;">${Number(G.b.mana)}/15</b></div>
          <div>การ์ดบนมือ: <b style="color:#c4b5fd;">${G.b.hand.length}</b></div>
          <div>เด็คคงเหลือ: <b style="color:#2dd4bf;">${G.b.deck.length}</b></div>
          <div>Field: <b style="color:#fcd34d;">${G.b.fieldCard ? escapeHtml(G.b.fieldCard.name) : 'ไม่มี'}</b></div>
        </div>
        <div style="background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.35); border-radius:10px; padding:8px 10px; font-size:0.74rem; line-height:1.45;">
          <b style="color:#fcd34d;">สกิลบอส: ${escapeHtml(G.b.skillName || 'พลังบอสประจำชั้น')}</b>
          <div style="color:#e2e8f0; margin-top:2px;">${escapeHtml(G.b.skillDesc || `อัญเชิญการ์ดสายสี ${dungeon.boss_color} ลงสนาม`)}</div>
        </div>
        <div style="font-size:0.72rem; color:var(--text-secondary); line-height:1.45;">
          <div style="margin-bottom:4px;"><b>การ์ดในเด็คบอส (มีโอกาสดรอป):</b></div>
          <div style="display:flex; gap:4px; flex-wrap:wrap; margin-bottom:6px;">${deckBadges || `สายสี ${escapeHtml(dungeon.boss_color)}`}</div>
          <div style="color:#fde047;">
            <b>แรร์ดรอป Domain:</b> ${domCard ? `${escapeHtml(domCard.name)} (${escapeHtml(domCard.rarity)} | ATK ${Number(domCard.atk)}/HP ${Number(domCard.hp)})` : escapeHtml(dropMeta.domainCode)} (โอกาส ${escapeHtml(dropMeta.ratePct)})
          </div>
        </div>
      </div>
    `,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#2dd4bf',
    didOpen: () => refreshIcons()
  });
}

export async function renderDungeonTowerScreen(containerEl, { bundle, activeDeck, onStartBattle, onStartTutorial = null }) {
  const { dungeons = [], tcgProfile, playerClass } = bundle;
  const curStamina = Number(tcgProfile.game_stamina ?? 20);

  document.body.classList.remove('tcg-in-battle');
  const hasDeck = activeDeck && activeDeck.is_valid;
  const activeRunData = await getActivePveRun().catch((err) => {
    console.warn('โหลดรอบดันเจี้ยนค้างไม่สำเร็จ:', err.message);
    return null;
  });
  const savedRun = activeRunData?.run || null;
  const savedDun = activeRunData?.dungeon || null;

  const sortedDungeons = [...dungeons].sort((a, b) => Number(a.floor) - Number(b.floor));
  const maxFloor = Math.max(10, ...sortedDungeons.map((d) => Number(d.floor || 1)));
  const unlockedFloor = Number(tcgProfile.dungeon_floor || 1);
  const frontierDungeon =
    sortedDungeons.find((d) => Number(d.floor) === unlockedFloor) ||
    sortedDungeons.filter((d) => Number(d.floor) <= unlockedFloor).pop() ||
    sortedDungeons[0] ||
    null;

  // แบ่งบทละ 10 ชั้นอัตโนมัติ (รองรับ 20, 30, 50+ ชั้นในอนาคต!)
  const chapterNums = [...new Set(sortedDungeons.map((d) => Math.floor((Number(d.floor) - 1) / 10)))];
  if (chapterNums.length === 0) chapterNums.push(0);
  let activeChapter = Math.floor((Math.max(1, unlockedFloor) - 1) / 10);
  if (!chapterNums.includes(activeChapter)) activeChapter = chapterNums[0];
  let filterMode = 'all'; // 'all' | 'unlocked' | 'locked'
  let searchQ = '';

  const renderView = () => {
    const frontierReady = frontierDungeon && hasDeck && curStamina >= 4;
    const filteredList = sortedDungeons.filter((d) => {
      const fl = Number(d.floor);
      const ch = Math.floor((fl - 1) / 10);
      if (!searchQ.trim() && chapterNums.length > 1 && ch !== activeChapter) return false;
      if (filterMode === 'unlocked' && fl > unlockedFloor) return false;
      if (filterMode === 'locked' && fl <= unlockedFloor) return false;
      if (searchQ.trim()) {
        const q = searchQ.trim().toLowerCase();
        const hit = String(fl).includes(q) ||
          String(d.name || '').toLowerCase().includes(q) ||
          String(d.boss_name || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    containerEl.innerHTML = `
      <div class="fade-in dun-tower-wrap">
        <!-- แถบสถานะหอคอยดันเจี้ยน -->
        <div class="dungeon-panel tavern-ornate dun-top-summary">
          <div>
            <h3 style="color:var(--arcane-gold-light); font-size:1.04rem; display:flex; align-items:center; gap:8px;">
              ${iconHtml('castle', 19)} หอคอยดันเจี้ยนคณิตศาสตร์ (Dungeon PvE)
            </h3>
            <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:2px;">
              ปลดล็อกถึง: <b style="color:var(--spore-cyan);">ชั้นที่ ${unlockedFloor}/${maxFloor}</b> &bull; ใช้ <b>4 Stamina</b> &bull; ชนะบอสฟื้น <b>+1 ความสุข</b> (2 ครั้ง/วัน)
            </p>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;" class="font-num">
            <span class="badge-arcane badge-gold">${iconHtml('flame', 13)} Stamina ${curStamina}/20</span>
            <span class="badge-arcane badge-cyan">คลาส: ${tcgProfile.class_selected && playerClass ? escapeHtml(playerClass.name) : 'Novice'}</span>
            ${bundle.rpgState?.drop_charm_active ? `<span class="badge-arcane badge-violet">${iconHtml('sparkles', 13)} เครื่องรางล่าบอส +2%</span>` : ''}
            ${typeof onStartTutorial === 'function' ? `<button type="button" class="btn-arcane" id="btn-dun-start-tutorial" style="padding:5px 11px; font-size:0.74rem;">${iconHtml('compass', 13)} ฝึกซ้อม (พาเล่นจริง)</button>` : ''}
          </div>
        </div>

        ${savedRun && savedDun ? `
          <div class="dungeon-panel dungeon-panel-gold pve-resume-banner" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <b style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:6px;">
                ${iconHtml('rotate-ccw', 16)} พบการต่อสู้ดันเจี้ยนค้างอยู่! (ชั้นที่ ${Number(savedDun.floor)}: ${escapeHtml(savedDun.boss_name)})
              </b>
              <div class="font-num" style="font-size:0.76rem; color:#cbd5e1; margin-top:2px;">
                รอบที่ ${savedRun.game_state?.turn || 1} &bull; HP เรา ${savedRun.game_state?.p?.hp ?? '-'} / บอส ${savedRun.game_state?.b?.hp ?? '-'} &bull; Mark ${savedRun.game_state?.p?.marks ?? 0}/7
              </div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn-gold" id="btn-pve-resume-run" style="padding:7px 14px; font-size:0.8rem;">
                ${iconHtml('play', 14)} เล่นต่อจากเดิม
              </button>
              <button type="button" class="btn-danger-outline" id="btn-pve-abandon-run" style="padding:7px 12px; font-size:0.78rem;">
                ยอมแพ้รอบนี้
              </button>
            </div>
          </div>
        ` : ''}

        ${!hasDeck ? `
          <div class="dungeon-panel" style="border-color:rgba(239,68,68,0.45); color:#fca5a5; text-align:center;">
            กรุณารับ Starter Deck ฟรี หรือจัดเด็ค 40 ใบให้เรียบร้อยก่อนเข้าสู่ดันเจี้ยนครับ
          </div>
        ` : ''}

        <!-- แบนเนอร์บอสด่านล่าสุด (Spotlight Frontier Boss) -->
        ${frontierDungeon ? `
          <div class="dun-frontier-hero tcg-color-${escapeAttr(frontierDungeon.boss_color)}">
            <div class="dun-frontier-left">
              ${renderBossPortraitHtml(frontierDungeon)}
              <div style="min-width:0; flex:1;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:3px;">
                  <span class="badge-arcane badge-gold font-num">ด่านท้าทายล่าสุด • FLOOR ${Number(frontierDungeon.floor)}</span>
                  <span class="badge-arcane badge-violet">${escapeHtml(frontierDungeon.difficulty)}</span>
                </div>
                <h4 style="color:#fef9c3; font-size:1.02rem; line-height:1.2;">${escapeHtml(frontierDungeon.name)} — <span style="color:#fca5a5;">${escapeHtml(frontierDungeon.boss_name)}</span></h4>
                <div class="font-num" style="font-size:0.76rem; color:#cbd5e1; margin-top:3px;">
                  ATK <b style="color:#f59e0b;">${Number(frontierDungeon.boss_atk)}</b> &bull; HP <b style="color:#10b981;">${Number(frontierDungeon.boss_hp)}</b> &bull;
                  รางวัล <b style="color:#5eead4;">+${Number(frontierDungeon.reward_cash).toLocaleString()} MTC</b> / +${Number(frontierDungeon.reward_exp)} EXP
                </div>
              </div>
            </div>
            <button type="button" class="${frontierReady ? 'btn-gold' : 'btn-ghost'} dun-frontier-btn" ${!frontierReady ? 'disabled' : ''} data-fight-floor="${Number(frontierDungeon.floor)}">
              ${iconHtml('swords', 16)} ${hasDeck ? (curStamina >= 4 ? `ท้าทายชั้น ${Number(frontierDungeon.floor)} เลย!` : 'Stamina ไม่พอ') : 'ต้องจัดเด็ค 40 ใบ'}
            </button>
          </div>
        ` : ''}

        <!-- แถบเลือกบท (Chapter 10 ชั้น) + ค้นหา & กรอง -->
        <div class="dungeon-panel dun-toolbar">
          <div class="dun-chapter-pills">
            ${chapterNums.map((ch) => {
              const sFl = ch * 10 + 1;
              const eFl = (ch + 1) * 10;
              return `
                <button type="button" class="deck-filter-pill ${activeChapter === ch ? 'active' : ''}" data-dun-ch="${ch}">
                  บทที่ ${ch + 1} (ชั้น ${sFl}-${eFl})
                </button>
              `;
            }).join('')}
          </div>
          <div class="dun-filter-controls">
            <input type="text" id="dun-search-inp" class="dungeon-input" style="padding:6px 11px; font-size:0.78rem; min-width:140px; flex:1;" placeholder="ค้นหาชั้น / ชื่อบอส..." value="${escapeAttr(searchQ)}" />
            <div class="deck-pill-group">
              <button type="button" class="deck-filter-pill ${filterMode === 'all' ? 'active' : ''}" data-dun-flt="all">ทั้งหมด</button>
              <button type="button" class="deck-filter-pill ${filterMode === 'unlocked' ? 'active' : ''}" data-dun-flt="unlocked">ปลดล็อก</button>
              <button type="button" class="deck-filter-pill ${filterMode === 'locked' ? 'active' : ''}" data-dun-flt="locked">ล็อก</button>
            </div>
          </div>
        </div>

        <!-- รายการชั้นดันเจี้ยน -->
        <div class="dun-floors-grid" id="dun-floors-grid">
          ${filteredList.map((d) => {
            const fl = Number(d.floor);
            const unlocked = fl <= unlockedFloor;
            const isCleared = fl < unlockedFloor;
            const isFrontier = fl === unlockedFloor;
            const canFight = unlocked && hasDeck && curStamina >= 4;
            const dropMeta = BOSS_DROP_META_BY_FLOOR[fl] || { domainRarity: d.boss_domain_card_code ? 'UR' : 'SR', ratePct: '1.5%' };

            return `
              <div class="dun-floor-card tcg-color-${escapeAttr(d.boss_color)} ${isCleared ? 'is-cleared' : (isFrontier ? 'is-frontier' : 'is-locked')}">
                <div class="dun-floor-head">
                  <span class="badge-arcane ${isFrontier ? 'badge-gold' : (isCleared ? 'badge-cyan' : 'badge-violet')} font-num">FLOOR ${fl}</span>
                  <div style="display:flex; gap:4px; align-items:center;">
                    ${isCleared ? `<span class="dun-state-tag is-pass">${iconHtml('check', 11)} ผ่านแล้ว</span>` : ''}
                    ${isFrontier ? `<span class="dun-state-tag is-next">ด่านถัดไป!</span>` : ''}
                    ${!unlocked ? `<span class="dun-state-tag is-lock">${iconHtml('lock', 11)} ล็อก</span>` : ''}
                    <span class="badge-arcane badge-violet" style="font-size:0.64rem;">${escapeHtml(d.difficulty)}</span>
                  </div>
                </div>

                <div style="display:flex; align-items:center; gap:10px;">
                  ${renderBossPortraitHtml(d)}
                  <div style="min-width:0; flex:1;">
                    <h4 style="color:#fff; font-size:0.88rem; line-height:1.2;">${escapeHtml(d.name)}</h4>
                    <div style="font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">บอส: <b style="color:#fca5a5;">${escapeHtml(d.boss_name)}</b></div>
                    <div class="font-num" style="font-size:0.72rem; margin-top:2px;">
                      <span style="color:#f59e0b;">ATK ${Number(d.boss_atk)}</span> &bull; <span style="color:#10b981;">HP ${Number(d.boss_hp)}</span>
                    </div>
                  </div>
                </div>

                ${d.boss_skill_name ? `
                  <div class="dun-skill-box">
                    <b style="color:#fcd34d;">สกิล: ${escapeHtml(d.boss_skill_name)}</b>
                    <div>${escapeHtml(d.boss_skill_desc || '')}</div>
                  </div>
                ` : ''}

                <div class="font-num" style="font-size:0.71rem; color:#10b981; margin-top:auto;">
                  รางวัล: +${Number(d.reward_cash).toLocaleString()} MTC | +${Number(d.reward_exp)} EXP | +${Number(d.reward_packs) * 2} การ์ด
                </div>
                <div class="font-num" style="font-size:0.67rem; color:#fde047;">
                  ดรอปเด็คบอส + ลุ้น Domain (${escapeHtml(dropMeta.domainRarity)} ${escapeHtml(dropMeta.ratePct)})
                </div>

                <button class="${canFight ? (isFrontier ? 'btn-gold' : 'btn-arcane') : 'btn-ghost'}" style="width:100%; padding:7px; font-size:0.78rem;" ${!canFight ? 'disabled' : ''} data-fight-floor="${fl}">
                  ${unlocked ? (hasDeck ? (curStamina >= 4 ? (isCleared ? 'ท้าทายซ้ำ (4 Stamina)' : 'ท้าทายบอส (4 Stamina)') : 'Stamina ไม่พอ') : 'ต้องจัดเด็ค 40 ใบ') : `ผ่านชั้น ${fl - 1} เพื่อปลดล็อก`}
                </button>
              </div>
            `;
          }).join('') || '<p style="grid-column:1/-1; text-align:center; color:var(--text-muted); padding:24px;">ไม่พบชั้นดันเจี้ยนตามเงื่อนไขที่กรอง</p>'}
        </div>
      </div>
    `;
    refreshIcons();

    document.getElementById('btn-dun-start-tutorial')?.addEventListener('click', () => {
      if (typeof onStartTutorial === 'function') onStartTutorial();
    });

    document.getElementById('btn-pve-resume-run')?.addEventListener('click', () => {
      if (savedRun && savedDun) onStartBattle(savedRun.id, savedDun, savedRun.game_state);
    });

    document.getElementById('btn-pve-abandon-run')?.addEventListener('click', async () => {
      const c = await Swal.fire({ icon: 'warning', title: 'ยอมแพ้รอบที่ค้างอยู่นี้?', showCancelButton: true });
      if (!c.isConfirmed || !savedRun) return;
      try {
        await withLoader(() => finishDungeonRun(savedRun.id, false).catch(async () => {
          const { supabase } = await import('../../lib/supabaseClient.js');
          await supabase.rpc('rpc_tcg_pve_abandon_run', { p_run_id: savedRun.id });
        }));
        renderDungeonTowerScreen(containerEl, { bundle, activeDeck, onStartBattle });
      } catch (err) {
        Swal.fire('ผิดพลาด', err.message, 'error');
      }
    });

    containerEl.querySelectorAll('[data-dun-ch]').forEach((b) => {
      b.onclick = () => { activeChapter = Number(b.dataset.dunCh); renderView(); };
    });
    containerEl.querySelectorAll('[data-dun-flt]').forEach((b) => {
      b.onclick = () => { filterMode = b.dataset.dunFlt; renderView(); };
    });
    const sInp = document.getElementById('dun-search-inp');
    if (sInp) {
      sInp.oninput = (e) => {
        searchQ = e.target.value;
        const pos = e.target.selectionStart || 0;
        renderView();
        const nextInp = document.getElementById('dun-search-inp');
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(pos, pos); } catch (er) {}
        }
      };
    }

    containerEl.querySelectorAll('[data-fight-floor]').forEach((btn) => {
      btn.onclick = async () => {
        const floor = Number(btn.dataset.fightFloor);
        try {
          const res = await withLoader(() => startDungeonRun(floor));
          onStartBattle(res.run_id, res.dungeon, null);
        } catch (err) {
          Swal.fire('เข้าดันเจี้ยนไม่ได้', err.message, 'error');
        }
      };
    });
  };

  renderView();
}