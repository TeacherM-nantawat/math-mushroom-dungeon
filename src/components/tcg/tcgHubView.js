import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getTcgBundle, claimStarterDeck, getTcgMatchHistory, claimTcgLevelReward } from '../../services/tcgService.js';
import { renderTcgGachaPane, renderTcgDeckAndVaultPane } from './tcgDeckAndShop.js';
import { renderTcgDungeonPane } from './tcgDungeonBattle.js';
import { renderTcgPvpPane } from './tcgPvpArena.js';
import { renderTcgMarketPane } from './tcgMarketView.js';
import { openInteractivePackModal, normalizeCardArtUrl, getCardArtFallbackUrl } from './tcgPackOpener.js';

let activeTcgSubTab = 'hub';

const TCG_LEVEL_MILESTONES = [
  { level: 2, title: 'นักดวลฝึกหัด', rewardText: '฿2,000 + การ์ดสุ่ม UC ขึ้นไป 3 ใบ' },
  { level: 3, title: 'ผู้ท้าชิงแห่งโถง', rewardText: '฿3,500 + พอยต์สเตตัสห้องเรียน +2' },
  { level: 5, title: 'นักวางแผนตัวจริง', rewardText: '฿6,000 + ค่าโชค +2 + การ์ดสุ่ม R ขึ้นไป 5 ใบ' },
  { level: 7, title: 'จอมเวทคณิตศาสตร์', rewardText: '฿10,000 + พอยต์สเตตัส +3 + การ์ด SR ขึ้นไป 2 ใบ' },
  { level: 10, title: 'ปรมาจารย์สำรับ', rewardText: '฿20,000 + เครดิต +5 + การ์ด SR ขึ้นไป 5 ใบ' },
  { level: 15, title: 'ตำนานแห่งดันเจี้ยน', rewardText: '฿35,000 + พอยต์สเตตัส +5 + การ์ด UR 2 ใบ' },
  { level: 20, title: 'ราชันย์ Math TCG', rewardText: '฿50,000 + ความสุข +10 + การ์ด UR 5 ใบ' }
];

async function requestLandscapeFullscreen() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape').catch(() => {});
    }
  } catch (e) {}
}

function exitLandscapeFullscreen() {
  try {
    if (screen.orientation && screen.orientation.unlock) {
      screen.orientation.unlock();
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch (e) {}
}

export async function renderMathTcgModule(containerEl, { profile, rpg, onReload, onExitTcg }) {
  containerEl.innerHTML = `<div class="tcg-immersive-shell"><div class="dungeon-panel" style="margin:auto;"><p style="color:var(--text-secondary);">กำลังเข้าสู่ Math TCG Arena...</p></div></div>`;

  try {
    const bundle = await getTcgBundle(profile.id);
    const { tcgProfile, decks, cardMap, allCards } = bundle;
    const activeDeck = decks.find((d) => d.id === tcgProfile.active_deck_id) || decks[0] || null;
    const activeDomain = activeDeck ? cardMap[activeDeck.domain_card_id] : null;
    const expNeed = tcgProfile.tcg_level * 100;
    const expPct = Math.min(100, Math.round((tcgProfile.tcg_exp / expNeed) * 100));
    const fmt = (n) => Number(n || 0).toLocaleString('en-US');

    const claimedLevels = Array.isArray(tcgProfile.claimed_level_rewards) ? tcgProfile.claimed_level_rewards.map(Number) : [];
    const unclaimedCount = TCG_LEVEL_MILESTONES.filter((m) => Number(tcgProfile.tcg_level) >= m.level && !claimedLevels.includes(m.level)).length;

    const rawAv = String(profile.profile_pic_url || '').trim();
    const avUrl = normalizeCardArtUrl(rawAv);
    const avFb = getCardArtFallbackUrl(rawAv);

    const domArtUrl = normalizeCardArtUrl(activeDomain?.art_url);
    const domArtFb = getCardArtFallbackUrl(activeDomain?.art_url);

    containerEl.innerHTML = `
      <div class="tcg-immersive-shell fade-in" id="tcg-immersive-shell">
        <div class="tcg-lobby-bg-decor" aria-hidden="true"></div>
        <div id="tcg-sub-viewport" class="tcg-shell-inner"></div>
      </div>
    `;

    const subView = document.getElementById('tcg-sub-viewport');

    const openTcgGuideModal = () => {
      Swal.fire({
        title: 'คู่มือและกติกา Math TCG (Core Set 1.0)',
        width: 'min(94vw, 680px)',
        html: `
          <div style="text-align:left; font-size:0.82rem; line-height:1.65; max-height:60vh; overflow-y:auto; padding-right:6px;">
            <p><b style="color:#fcd34d;">1. การจัดเด็ค:</b> ใช้ Domain Character 1 ใบ (กำหนดสีหลัก) + การ์ด 40 ใบพอดี (ซ้ำไม่เกิน 3 ใบ/ชื่อ)</p>
            <p><b style="color:#2dd4bf;">2. เริ่มเกม (Mulligan):</b> สุ่มผู้เริ่มก่อน จั่ว 5 ใบ เลือกเปลี่ยนการ์ดได้ 1 ครั้ง (หากเปลี่ยนจะสลับสิทธิ์เริ่มก่อน)</p>
            <p><b style="color:#38bdf8;">3. จั่วการ์ด & Mana:</b> คลิกที่กองเด็คตอนเริ่มเทิร์นเพื่อจั่วการ์ด • ได้รับ Mana เพิ่มตามรอบ (สูงสุด 15) • ช่วง <b>Main</b> ลงการ์ด • ช่วง <b>Battle</b> กดไอคอนดาบโจมตี</p>
            <p><b style="color:#c4b5fd;">4. เวท Instant สวนกลับ:</b> หากเก็บ Mana ไว้และมี Spell ประเภท <b>Instant</b> บนมือ สามารถร่ายสวนกลับในช่วงเทิร์นบอสได้ทันที!</p>
            <p><b style="color:#10b981;">5. ซื้อขายการ์ด & รางวัลเลเวล:</b> นำการ์ดที่เปิดได้มาตั้งราคาขายให้เพื่อนในตลาดการ์ด และรับรางวัลโบนัสทุกครั้งที่เลเวล TCG เพิ่มขึ้น!</p>
          </div>
        `,
        confirmButtonText: 'เข้าใจแล้ว',
        confirmButtonColor: '#2dd4bf'
      });
    };

    const openLevelRewardsModal = async () => {
      const renderRows = () => TCG_LEVEL_MILESTONES.map((m) => {
        const isClaimed = claimedLevels.includes(m.level);
        const canClaim = Number(tcgProfile.tcg_level) >= m.level && !isClaimed;
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 12px; border-radius:12px; background:rgba(7,10,16,0.72); border:1.5px solid ${canClaim ? '#f59e0b' : (isClaimed ? 'rgba(16,185,129,0.35)' : 'var(--border-subtle)')}; margin-bottom:8px; text-align:left;">
            <div>
              <div style="display:flex; align-items:center; gap:6px;">
                <span class="badge-arcane ${canClaim ? 'badge-gold' : (isClaimed ? 'badge-cyan' : 'badge-violet')} font-num">LV.${m.level}</span>
                <b style="color:#fff; font-size:0.86rem;">${m.title}</b>
              </div>
              <div style="font-size:0.75rem; color:${canClaim ? '#fde047' : 'var(--text-secondary)'}; margin-top:3px;">${m.rewardText}</div>
            </div>
            <div style="flex-shrink:0;">
              ${isClaimed
                ? `<span class="badge-arcane badge-cyan">${iconHtml('check', 13)} รับแล้ว</span>`
                : (canClaim
                  ? `<button type="button" class="btn-gold" style="padding:6px 12px; font-size:0.76rem;" data-claim-lv="${m.level}">รับรางวัล!</button>`
                  : `<span style="font-size:0.72rem; color:var(--text-muted);">ยังไม่ถึง</span>`)}
            </div>
          </div>
        `;
      }).join('');

      await Swal.fire({
        title: `รางวัลความสำเร็จเลเวล TCG (ปัจจุบัน Lv.${tcgProfile.tcg_level})`,
        width: 'min(94vw, 620px)',
        html: `<div style="max-height:56vh; overflow-y:auto; padding-right:4px;">${renderRows()}</div>`,
        showConfirmButton: false,
        showCloseButton: true,
        didOpen: () => {
          refreshIcons();
          document.querySelectorAll('[data-claim-lv]').forEach((b) => {
            b.onclick = async () => {
              const lv = Number(b.dataset.claimLv);
              Swal.close();
              document.getElementById('global-loader').style.display = 'flex';
              try {
                const res = await claimTcgLevelReward(lv);
                document.getElementById('global-loader').style.display = 'none';
                const fullCards = (res.awarded_cards || []).map((c) => {
                  if (!c) return null;
                  if (typeof c === 'string') return cardMap[c] || allCards.find((x) => x.card_code === c) || null;
                  const base = cardMap[c.id] || cardMap[c.card_id] || allCards.find((x) => x.card_code && x.card_code === c.card_code);
                  return base ? { ...base, ...c } : (c.name ? c : null);
                }).filter(Boolean);

                if (fullCards.length > 0) {
                  await Swal.fire({
                    icon: 'success',
                    title: 'รับรางวัลสำเร็จ!',
                    html: `${res.message}<div style="margin-top:8px; color:#fcd34d; font-size:0.84rem;">ได้รับการ์ดโบนัส <b>${fullCards.length} ใบ</b>! กดปุ่มด้านล่างเพื่อดูหน้าการ์ด</div>`,
                    confirmButtonText: 'ดูหน้าการ์ดที่ได้รับ!',
                    confirmButtonColor: '#f59e0b'
                  });
                  openInteractivePackModal(fullCards, 1, onReload, {
                    initialStage: 'summary',
                    title: `การ์ดรางวัลเลเวล ${lv} (${fullCards.length} ใบ)`
                  });
                } else {
                  await Swal.fire({ icon: 'success', title: 'รับรางวัลสำเร็จ!', text: res.message, confirmButtonColor: '#2dd4bf' });
                  onReload();
                }
              } catch (err) {
                document.getElementById('global-loader').style.display = 'none';
                Swal.fire('ผิดพลาด', err.message, 'error');
              }
            };
          });
        }
      });
    };

    const openMatchHistoryModal = async () => {
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const rows = await getTcgMatchHistory(profile.id);
        document.getElementById('global-loader').style.display = 'none';

        const totalPlayed = Math.max(rows.length, Number(tcgProfile.wins || 0) + Number(tcgProfile.losses || 0));
        const wins = Math.max(Number(tcgProfile.wins || 0), rows.filter((r) => r.result === 'win').length);
        const losses = Math.max(Number(tcgProfile.losses || 0), rows.filter((r) => r.result === 'loss').length);
        const winRate = totalPlayed > 0 ? Math.round((wins / totalPlayed) * 100) : 0;

        const pveWins = rows.filter((r) => r.mode === 'PVE' && r.result === 'win').length;
        const pveLoss = rows.filter((r) => r.mode === 'PVE' && r.result === 'loss').length;
        const pvpWins = rows.filter((r) => r.mode === 'PVP' && r.result === 'win').length;
        const pvpLoss = rows.filter((r) => r.mode === 'PVP' && r.result === 'loss').length;

        let filterMode = 'ALL';

        const buildListHtml = (modeFilter) => {
          const list = rows.filter((r) => modeFilter === 'ALL' || r.mode === modeFilter);
          if (list.length === 0) {
            return '<div style="text-align:center; color:var(--text-muted); padding:24px;">ยังไม่มีประวัติการแข่งขันในหมวดนี้</div>';
          }
          return list.map((m) => {
            const isWin = m.result === 'win';
            const logsArr = Array.isArray(m.logs_json) ? m.logs_json : [];
            return `
              <div style="background:rgba(7,10,16,0.72); border:1.5px solid ${isWin ? 'rgba(16,185,129,0.4)' : 'rgba(239,68,68,0.4)'}; border-radius:12px; padding:10px 12px; margin-bottom:8px; text-align:left;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="badge-arcane ${isWin ? 'badge-cyan' : 'badge-danger'}">${isWin ? 'ชนะ' : 'แพ้'}</span>
                    <span class="badge-arcane ${m.mode === 'PVP' ? 'badge-violet' : 'badge-gold'} font-num">${m.mode}</span>
                    <b style="color:#fff; font-size:0.86rem;">vs ${m.opponent_name}</b>
                    ${m.stage_label ? `<span style="font-size:0.72rem; color:var(--text-secondary);">(${m.stage_label})</span>` : ''}
                  </div>
                  <span class="font-num" style="font-size:0.7rem; color:var(--text-muted);">${new Date(m.created_at).toLocaleString('th-TH')}</span>
                </div>
                <div class="font-num" style="display:flex; gap:12px; flex-wrap:wrap; font-size:0.74rem; color:#cbd5e1; margin-top:6px;">
                  <span>รูปแบบ: <b style="color:#fde047;">${m.victory_type || '-'}</b></span>
                  <span>จำนวนรอบ: <b>${m.turns}</b></span>
                  <span>HP เหลือ: <b style="color:#2dd4bf;">เรา ${m.my_hp_left}</b> / <b style="color:#fca5a5;">คู่แข่ง ${m.opp_hp_left}</b></span>
                  <span>Marks: <b>${m.my_marks}/6</b></span>
                  ${(Number(m.reward_cash) > 0 || Number(m.reward_exp) > 0) ? `<span style="color:#10b981;">รางวัล: +฿${fmt(m.reward_cash)} / +${m.reward_exp} EXP</span>` : ''}
                </div>
                ${logsArr.length > 0 ? `
                  <details style="margin-top:6px; font-size:0.72rem;">
                    <summary style="cursor:pointer; color:var(--spore-cyan);">ดูบันทึกการต่อสู้ (${logsArr.length} เหตุการณ์)</summary>
                    <div style="margin-top:5px; max-height:110px; overflow-y:auto; background:rgba(0,0,0,0.45); padding:6px 8px; border-radius:8px; color:var(--text-secondary); line-height:1.4;">
                      ${logsArr.map((lg) => `<div>${lg}</div>`).join('')}
                    </div>
                  </details>
                ` : ''}
              </div>
            `;
          }).join('');
        };

        await Swal.fire({
          title: 'ประวัติการแข่งขัน & สถิติแพ้-ชนะอย่างละเอียด',
          width: 'min(95vw, 760px)',
          html: `
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(115px, 1fr)); gap:8px; margin-bottom:12px;" class="font-num">
              <div class="stat-tile" style="padding:8px;"><span class="stat-name">แข่งทั้งหมด</span><strong>${totalPlayed}</strong></div>
              <div class="stat-tile" style="padding:8px;"><span class="stat-name">ชนะ / แพ้</span><strong><span style="color:#10b981;">${wins}</span> / <span style="color:#ef4444;">${losses}</span></strong></div>
              <div class="stat-tile" style="padding:8px;"><span class="stat-name">Win Rate</span><strong style="color:#2dd4bf;">${winRate}%</strong></div>
              <div class="stat-tile" style="padding:8px;"><span class="stat-name">PVE (W-L)</span><strong style="color:#fcd34d;">${pveWins} - ${pveLoss}</strong></div>
              <div class="stat-tile" style="padding:8px;"><span class="stat-name">PvP (W-L)</span><strong style="color:#c4b5fd;">${pvpWins} - ${pvpLoss}</strong></div>
            </div>
            <div style="display:flex; justify-content:center; gap:6px; margin-bottom:10px;">
              <button type="button" class="deck-filter-pill active" data-mh-filter="ALL">ทั้งหมด</button>
              <button type="button" class="deck-filter-pill" data-mh-filter="PVE">ดันเจี้ยน PVE</button>
              <button type="button" class="deck-filter-pill" data-mh-filter="PVP">ดวล PvP</button>
            </div>
            <div id="mh-list-container" style="max-height:46vh; overflow-y:auto; padding-right:4px;">
              ${buildListHtml(filterMode)}
            </div>
          `,
          confirmButtonText: 'ปิด',
          confirmButtonColor: '#2dd4bf',
          didOpen: () => {
            document.querySelectorAll('[data-mh-filter]').forEach((b) => {
              b.onclick = () => {
                filterMode = b.dataset.mhFilter;
                document.querySelectorAll('[data-mh-filter]').forEach((x) => x.classList.toggle('active', x.dataset.mhFilter === filterMode));
                document.getElementById('mh-list-container').innerHTML = buildListHtml(filterMode);
              };
            });
          }
        });
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('ผิดพลาด', err.message, 'error');
      }
    };

    const renderLobbyHub = () => {
      subView.innerHTML = `
        <div class="tcg-game-lobby fade-in">
          <!-- แถบบนแบบ Game Lobby -->
          <div class="tcg-lobby-topbar">
            <div class="tcg-lobby-player-pill">
              <div class="tcg-lobby-avatar">
                ${avUrl
                  ? `<img src="${avUrl}" data-fb="${avFb}" referrerpolicy="no-referrer" alt="${profile.full_name}"
                          onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}" />
                     <span style="display:none;">${iconHtml('user', 20)}</span>`
                  : iconHtml('user', 20)}
              </div>
              <div style="min-width:0;">
                <div style="display:flex; align-items:center; gap:6px;">
                  <b style="color:#fff; font-size:0.86rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${profile.full_name}</b>
                  <span class="badge-arcane badge-gold font-num" style="font-size:0.65rem; padding:2px 7px;">Lv.${tcgProfile.tcg_level}</span>
                </div>
                <div class="tcg-lobby-exp-row font-num">
                  <span>EXP ${tcgProfile.tcg_exp}/${expNeed}</span>
                  <div class="tcg-lobby-exp-bar"><div style="width:${expPct}%;"></div></div>
                </div>
              </div>
            </div>

            <div class="tcg-lobby-res-group font-num">
              <div class="tcg-res-chip" title="เงินสดในห้องเรียน">
                <span style="color:#fcd34d;">${iconHtml('coins', 15)}</span>
                <b>฿${fmt(rpg.cash)}</b>
              </div>
              <div class="tcg-res-chip" title="พลังงาน">
                <span style="color:#f59e0b;">${iconHtml('zap', 15)}</span>
                <b>${rpg.energy}</b>
              </div>
              <div class="tcg-res-chip" title="โชค">
                <span style="color:#2dd4bf;">${iconHtml('clover', 15)}</span>
                <b>${rpg.luck}</b>
              </div>
              <button type="button" class="${unclaimedCount > 0 ? 'btn-gold' : 'btn-ghost'}" id="btn-tcg-level-rewards" style="padding:5px 11px; font-size:0.75rem; position:relative;">
                ${iconHtml('gift', 14)} <span>รางวัลเลเวล</span>
                ${unclaimedCount > 0 ? `<span class="adm-side-badge badge-danger font-num" style="background:#ef4444; color:#fff; margin-left:4px;">${unclaimedCount}</span>` : ''}
              </button>
              <button type="button" class="btn-ghost" id="btn-tcg-match-history" style="padding:5px 11px; font-size:0.75rem;">
                ${iconHtml('history', 14)} <span>ประวัติแข่ง</span>
              </button>
              <button type="button" class="btn-ghost tcg-top-icon-btn" id="btn-tcg-fullscreen" title="เต็มจอแนวนอน">${iconHtml('maximize-2', 15)}</button>
              <button type="button" class="btn-danger-outline tcg-top-icon-btn" id="btn-tcg-exit-home" style="padding:6px 12px;">
                ${iconHtml('log-out', 14)} <span>กลับห้องเรียน</span>
              </button>
            </div>
          </div>

          ${!tcgProfile.starter_claimed ? `
            <div class="tcg-starter-strip">
              <div style="font-size:0.82rem;">
                <b style="color:#fde047;">รับ Starter Deck ฟรี 1 ชุด (40 ใบ + Domain)!</b> เลือกสายคณิตศาสตร์ที่ชอบ:
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="btn-gold" style="padding:5px 12px; font-size:0.74rem;" data-claim-starter="Yellow">เหลือง (Algebra)</button>
                <button type="button" class="btn-danger-outline" style="padding:5px 12px; font-size:0.74rem; background:rgba(239,68,68,0.22); color:#fff;" data-claim-starter="Red">แดง (Geometry)</button>
                <button type="button" class="btn-arcane" style="padding:5px 12px; font-size:0.74rem;" data-claim-starter="Blue">น้ำเงิน (Stat/Prob)</button>
              </div>
            </div>
          ` : ''}

          <!-- พื้นที่หลักซ้าย (ตัวละคร Domain + สถิติ) & ขวา (เมนูเกม 6 ปุ่ม) -->
          <div class="tcg-lobby-main-grid">
            <div class="tcg-lobby-hero-col">
              <div class="tcg-hero-showcase ${activeDomain ? `tcg-color-${activeDomain.color}` : ''}">
                ${domArtUrl
                  ? `<img src="${domArtUrl}" data-fb="${domArtFb}" referrerpolicy="no-referrer" alt="${activeDomain?.name || 'Domain'}" class="tcg-hero-art-img"
                          onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />`
                  : `<div class="tcg-hero-placeholder">${iconHtml('crown', 56)}<span>ยังไม่มี Domain Character</span></div>`}
                <div class="tcg-hero-title-tag">
                  <span class="badge-arcane badge-violet">${tcgProfile.title_tcg}</span>
                </div>
              </div>

              <div class="tcg-lobby-info-box">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                  <b style="color:#fde047; font-size:0.8rem;">ข้อมูลผู้เล่น</b>
                  <span class="font-num" style="font-size:0.72rem; color:#2dd4bf;">เด็ค: ${activeDeck ? activeDeck.deck_name : 'ยังไม่พร้อม'}</span>
                </div>
                <div class="font-num tcg-info-stats-row">
                  <div>
                    <div>Domain: <b>${activeDomain ? activeDomain.math_domain : '-'}</b></div>
                    <div>HP: <b style="color:#10b981;">${activeDomain ? activeDomain.hp : 0}</b> &bull; ATK: <b style="color:#f59e0b;">${activeDomain ? activeDomain.atk : 0}</b></div>
                  </div>
                  <button type="button" class="tcg-info-wl-badge" id="btn-tcg-wl-card" style="cursor:pointer; border:1px solid var(--border-arcane);" title="คลิกเพื่อดูประวัติการแพ้ชนะทั้งหมด">
                    <span>ชนะ/แพ้ (ดูประวัติ)</span>
                    <b><span style="color:#10b981;">${tcgProfile.wins}</span> / <span style="color:#ef4444;">${tcgProfile.losses}</span></b>
                  </button>
                </div>
              </div>
            </div>

            <div class="tcg-lobby-menu-col">
              <div class="tcg-lobby-logo-head">
                <span class="font-display tcg-logo-word">MATH TCG</span>
                <span class="badge-arcane badge-gold font-num" style="font-size:0.68rem;">CORE SET 1.0</span>
              </div>

              <div class="tcg-lobby-btn-grid">
                <button type="button" class="tcg-menu-card card-crimson" data-tcgtab="dungeon">
                  <div class="tcg-menu-icon">${iconHtml('castle', 24)}</div>
                  <div class="tcg-menu-text"><b>ดันเจี้ยน (Dungeon)</b><span>ด่านปัจจุบัน: ชั้น ${tcgProfile.dungeon_floor}/10</span></div>
                </button>
                <button type="button" class="tcg-menu-card card-violet" data-tcgtab="pvp">
                  <div class="tcg-menu-icon">${iconHtml('trophy', 24)}</div>
                  <div class="tcg-menu-text"><b>ห้องท้าดวล (PvP)</b><span>สร้างห้อง / เข้าห้อง 1v1</span></div>
                </button>
                <button type="button" class="tcg-menu-card card-gold" data-tcgtab="market">
                  <div class="tcg-menu-icon">${iconHtml('store', 24)}</div>
                  <div class="tcg-menu-text"><b>ซื้อขายการ์ด</b><span>ตั้งราคาขาย & ซื้อจากผู้เล่น</span></div>
                </button>
                <button type="button" class="tcg-menu-card card-emerald" data-tcgtab="gacha">
                  <div class="tcg-menu-icon">${iconHtml('package-open', 24)}</div>
                  <div class="tcg-menu-text"><b>สุ่มซองการ์ด</b><span>เปิดแพ็ค Core Set</span></div>
                </button>
                <button type="button" class="tcg-menu-card card-azure" data-tcgtab="deck">
                  <div class="tcg-menu-icon">${iconHtml('layers', 24)}</div>
                  <div class="tcg-menu-text"><b>จัดเด็ค 40 ใบ</b><span>จัดสำรับและดูคลังการ์ด</span></div>
                </button>
                <button type="button" class="tcg-menu-card card-purple" id="btn-tcg-open-guide">
                  <div class="tcg-menu-icon">${iconHtml('book-open', 24)}</div>
                  <div class="tcg-menu-text"><b>คู่มือเกม</b><span>กติกาและวิธีเล่น</span></div>
                </button>
              </div>
            </div>
          </div>
        </div>
      `;
      refreshIcons();

      document.getElementById('btn-tcg-level-rewards').onclick = openLevelRewardsModal;
      document.getElementById('btn-tcg-match-history').onclick = openMatchHistoryModal;
      document.getElementById('btn-tcg-wl-card').onclick = openMatchHistoryModal;
      document.getElementById('btn-tcg-fullscreen').onclick = requestLandscapeFullscreen;
      document.getElementById('btn-tcg-exit-home').onclick = () => {
        exitLandscapeFullscreen();
        if (onExitTcg) onExitTcg();
      };
      document.getElementById('btn-tcg-open-guide').onclick = openTcgGuideModal;

      subView.querySelectorAll('[data-tcgtab]').forEach((b) => {
        b.onclick = () => {
          switchSub(b.dataset.tcgtab);
        };
      });

      const starterInfoMap = {
        Yellow: {
          thName: 'สีเหลือง (Number & Algebra)',
          domain: 'Arithos, Sovereign of Primes (ATK 3 / HP 30)',
          style: 'สายบุกเร็ว ตีหนัก ปิดเกมไว (Aggro / Burst)',
          detail: 'เน้น Unit พลังโจมตีสูงและเวทเร่งดาเมจ + ยิงหน้าศัตรูโดยตรง สะสม Domain Mark ทุกครั้งที่โจมตีทำดาเมจ >= 5 ในครั้งเดียว',
          accent: '#fcd34d'
        },
        Red: {
          thName: 'สีแดง (Geometry)',
          domain: 'Geometra, Bastion of Polyhedra (ATK 2 / HP 35)',
          style: 'สายตั้งรับ ถึกทน ยื้อเกมเก่ง (Tank / Sustain)',
          detail: 'เน้น Unit เลือดเยอะและเวทฟื้นฟู HP ทั้งสนามและ Domain ตายยากมาก เหมาะกับการคุมสนามและไต่ดันเจี้ยน',
          accent: '#fca5a5'
        },
        Blue: {
          thName: 'สีน้ำเงิน (Statistics & Probability)',
          domain: 'Probabilix, Oracle of Variance (ATK 2 / HP 28)',
          style: 'สายจั่วไว คุมจังหวะ ปั่น Mark ชนะทางลัด (Control / Combo)',
          detail: 'เน้นจั่วการ์ด เร่ง Mana และเวทกวาด Unit ศัตรู สะสม Domain Mark จากการร่าย Spell หรือจั่วการ์ดเพิ่ม (HP น้อย ต้องวางแผนป้องกัน)',
          accent: '#7dd3fc'
        }
      };

      subView.querySelectorAll('[data-claim-starter]').forEach((btn) => {
        btn.onclick = async () => {
          const color = btn.dataset.claimStarter;
          const info = starterInfoMap[color];
          const conf = await Swal.fire({
            title: `Starter Deck ${info.thName}`,
            html: `
              <div style="text-align:left; font-size:0.84rem; line-height:1.6; background:rgba(7,10,16,0.72); border:1px solid var(--border-arcane); border-radius:12px; padding:12px 14px;">
                <div><b style="color:${info.accent};">Domain หลัก:</b> ${info.domain}</div>
                <div style="margin-top:4px;"><b style="color:#2dd4bf;">รูปแบบการเล่น:</b> ${info.style}</div>
                <div style="margin-top:4px; color:#cbd5e1;">${info.detail}</div>
                <div style="margin-top:8px; font-size:0.76rem; color:#fde047;">* ได้รับ Domain Character 1 ใบ + Main Deck 40 ใบฟรี (เลือกได้เพียง 1 ครั้ง)</div>
              </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'เลือกเด็คสีนี้เลย!',
            cancelButtonText: 'ขอดูสีอื่นก่อน',
            confirmButtonColor: '#2dd4bf'
          });
          if (!conf.isConfirmed) return;
          document.getElementById('global-loader').style.display = 'flex';
          try {
            const res = await claimStarterDeck(color);
            document.getElementById('global-loader').style.display = 'none';
            await Swal.fire('สำเร็จ!', res.message, 'success');
            onReload();
          } catch (err) {
            document.getElementById('global-loader').style.display = 'none';
            Swal.fire('ผิดพลาด', err.message, 'error');
          }
        };
      });
    };

    const renderSubModeShell = (title, mountFn) => {
      subView.innerHTML = `
        <div class="tcg-submode-wrap fade-in">
          <div class="tcg-submode-bar">
            <button type="button" class="btn-ghost" id="btn-back-tcg-hub" style="padding:6px 14px; font-size:0.8rem;">
              ${iconHtml('arrow-left', 15)} กลับหน้า Lobby TCG
            </button>
            <b style="color:var(--arcane-gold-light); font-size:0.9rem;">${title}</b>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn-ghost" id="btn-sub-fullscreen" style="padding:6px 10px;" title="เต็มจอแนวนอน">${iconHtml('maximize-2', 14)}</button>
              <button type="button" class="btn-danger-outline" id="btn-sub-exit-home" style="padding:6px 10px; font-size:0.75rem;">กลับห้องเรียน</button>
            </div>
          </div>
          <div id="tcg-submode-body"></div>
        </div>
      `;
      refreshIcons();
      document.getElementById('btn-back-tcg-hub').onclick = () => switchSub('hub');
      document.getElementById('btn-sub-fullscreen').onclick = requestLandscapeFullscreen;
      document.getElementById('btn-sub-exit-home').onclick = () => {
        exitLandscapeFullscreen();
        if (onExitTcg) onExitTcg();
      };
      mountFn(document.getElementById('tcg-submode-body'));
    };

    const switchSub = (t) => {
      activeTcgSubTab = t;
      if (t === 'hub') renderLobbyHub();
      else if (t === 'gacha') renderSubModeShell('สุ่มซองการ์ด Core Set 1.0', (el) => renderTcgGachaPane(el, { rpg, onReload }));
      else if (t === 'deck') renderSubModeShell('จัดเด็ค 40 ใบ & คลังการ์ด', (el) => renderTcgDeckAndVaultPane(el, { profile, bundle, onReload }));
      else if (t === 'market') renderSubModeShell('ตลาดซื้อขายการ์ดระหว่างผู้เล่น', (el) => renderTcgMarketPane(el, { profile, bundle, rpg, onReload }));
      else if (t === 'dungeon') renderSubModeShell('ดันเจี้ยน (Dungeon) PVE', (el) => renderTcgDungeonPane(el, { bundle, rpg, profile, onReload }));
      else if (t === 'pvp') renderSubModeShell('ห้องท้าดวล PvP 1v1', (el) => renderTcgPvpPane(el, { profile, bundle, onReload }));
    };

    switchSub(activeTcgSubTab);
  } catch (err) {
    containerEl.innerHTML = `<div class="tcg-immersive-shell"><div class="dungeon-panel" style="margin:auto;"><p style="color:#ef4444;">Error: ${err.message}</p></div></div>`;
  }
}