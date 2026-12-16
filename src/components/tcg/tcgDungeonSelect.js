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

export async function renderDungeonTowerScreen(containerEl, { bundle, activeDeck, onStartBattle }) {
  const { dungeons, tcgProfile, playerClass } = bundle;
  const curStamina = Number(tcgProfile.game_stamina ?? 20);

  document.body.classList.remove('tcg-in-battle');
  const hasDeck = activeDeck && activeDeck.is_valid;
  const activeRunData = await getActivePveRun().catch((err) => {
    console.warn('โหลดรอบดันเจี้ยนค้างไม่สำเร็จ:', err.message);
    return null;
  });
  const savedRun = activeRunData?.run || null;
  const savedDun = activeRunData?.dungeon || null;

  containerEl.innerHTML = `
    <div class="fade-in">
      <div class="dungeon-panel" style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:14px 18px;">
        <div>
          <h3 style="color:var(--arcane-gold-light); font-size:1rem; display:flex; align-items:center; gap:8px;">
            ${iconHtml('castle', 18)} ดันเจี้ยนคณิตศาสตร์ (Dungeon PvE)
          </h3>
          <p style="font-size:0.78rem; color:var(--text-secondary);">
            ปลดล็อกถึง: <b style="color:var(--spore-cyan);">ชั้นที่ ${Number(tcgProfile.dungeon_floor)}/10</b> &bull; ใช้ <b>4 Stamina</b> (+1 พลังงานโลกจริงหากมี) &bull; ชนะบอสฟื้น <b>+1 ความสุข</b> (2 ครั้ง/วัน)
          </p>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;" class="font-num">
          <span class="badge-arcane badge-gold">Stamina: ${curStamina}/20</span>
          <span class="badge-arcane badge-cyan">คลาส: ${tcgProfile.class_selected && playerClass ? escapeHtml(playerClass.name) : 'ยังไม่เลือก'}</span>
        </div>
      </div>

      ${savedRun && savedDun ? `
        <div class="dungeon-panel dungeon-panel-gold pve-resume-banner" style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <b style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:6px;">
              ${iconHtml('rotate-ccw', 16)} พบการต่อสู้ดันเจี้ยนค้างอยู่! (ชั้นที่ ${Number(savedDun.floor)}: ${escapeHtml(savedDun.boss_name)})
            </b>
            <div class="font-num" style="font-size:0.76rem; color:#cbd5e1; margin-top:2px;">
              รอบที่ ${savedRun.game_state?.turn || 1} &bull; HP เรา ${savedRun.game_state?.p?.hp ?? '-'} / บอส ${savedRun.game_state?.b?.hp ?? '-'} &bull; Mark ${savedRun.game_state?.p?.marks ?? 0}/6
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
        <div class="dungeon-panel" style="border-color:rgba(239,68,68,0.45); color:#fca5a5; text-align:center; margin-bottom:14px;">
          กรุณารับ Starter Deck ฟรี หรือจัดเด็ค 40 ใบให้เรียบร้อยก่อนเข้าสู่ดันเจี้ยนครับ
        </div>
      ` : ''}

      <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(235px, 1fr)); gap:10px;">
        ${dungeons.map((d) => {
          const unlocked = d.floor <= tcgProfile.dungeon_floor;
          const canFight = unlocked && hasDeck && curStamina >= 4;
          return `
            <div class="dungeon-panel tcg-color-${escapeAttr(d.boss_color)}" style="padding:14px; opacity:${unlocked ? 1 : 0.5};">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span class="badge-arcane badge-gold font-num">FLOOR ${Number(d.floor)}</span>
                <span class="badge-arcane badge-violet">${escapeHtml(d.difficulty)}</span>
              </div>
              <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                ${renderBossPortraitHtml(d)}
                <div style="min-width:0; flex:1;">
                  <h4 style="color:#fff; font-size:0.9rem; line-height:1.2;">${escapeHtml(d.name)}</h4>
                  <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:2px;">บอส: <b style="color:#fca5a5;">${escapeHtml(d.boss_name)}</b></div>
                  <div class="font-num" style="font-size:0.72rem; margin-top:2px;">
                    <span style="color:#f59e0b;">ATK ${Number(d.boss_atk)}</span> &bull; <span style="color:#10b981;">HP ${Number(d.boss_hp)}</span>
                  </div>
                </div>
              </div>
              ${d.boss_skill_name ? `
                <div style="background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.28); border-radius:8px; padding:5px 8px; margin-bottom:6px; font-size:0.7rem; line-height:1.35;">
                  <b style="color:#fcd34d;">สกิล: ${escapeHtml(d.boss_skill_name)}</b>
                  <div style="color:#cbd5e1;">${escapeHtml(d.boss_skill_desc || '')}</div>
                </div>
              ` : ''}
              <div class="font-num" style="font-size:0.72rem; color:#10b981; margin-bottom:4px;">
                รางวัล: +${Number(d.reward_cash).toLocaleString()} MTC | +${Number(d.reward_exp)} EXP | +${Number(d.reward_packs) * 2} การ์ด
              </div>
              <div class="font-num" style="font-size:0.68rem; color:#fde047; margin-bottom:8px;">
                ดรอปเด็คบอส (การันตี 1) + ลุ้น Domain (${(BOSS_DROP_META_BY_FLOOR[d.floor]?.domainRarity || 'R')} ${(BOSS_DROP_META_BY_FLOOR[d.floor]?.ratePct || '1.5%')})
              </div>
              <button class="${canFight ? 'btn-arcane' : 'btn-ghost'}" style="width:100%; padding:7px; font-size:0.78rem;" ${!canFight ? 'disabled' : ''} data-fight-floor="${Number(d.floor)}">
                ${unlocked ? (hasDeck ? (curStamina >= 4 ? `ท้าทายบอส (4 Stamina)` : 'Stamina ไม่พอ') : 'ต้องจัดเด็ค 40 ใบ') : 'ยังไม่ปลดล็อก'}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
  refreshIcons();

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
}