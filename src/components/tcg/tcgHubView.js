import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { onSessionReset } from '../../services/authService.js';
import { getTcgBundle, getActivePveRun, setMathWorldCharacterName, claimStarterDeck, getTcgMatchHistory, claimTcgLevelReward, topupMathCoins } from '../../services/tcgService.js';
import { renderTcgGachaPane, renderTcgDeckAndVaultPane } from './tcgDeckAndShop.js';
import { renderTcgDungeonPane } from './tcgDungeonBattle.js';
import { renderTcgPvpPane } from './tcgPvpArena.js';
import { renderTcgMarketPane } from './tcgMarketView.js';
import { renderMathWorldClassPane } from './mathWorldClassView.js';
import { openInteractivePackModal, normalizeCardArtUrl, getCardArtFallbackUrl } from './tcgPackOpener.js';
import { escapeHtml } from '../../lib/sanitize.js';
import { isSfxMuted, toggleSfxMuted, syncAllSfxButtons } from '../../lib/soundFx.js';
import { maybeShowTcgOnboarding, openTcgTourModal } from '../student/onboardingGuide.js';

let activeTcgSubTab = 'hub';
onSessionReset(() => { activeTcgSubTab = 'hub'; });

const TCG_LEVEL_MILESTONES = [
  { level: 2, title: 'นักดวลฝึกหัด', rewardText: '2,000 MTC + การ์ดสุ่ม UC ขึ้นไป 3 ใบ' },
  { level: 3, title: 'ผู้ท้าชิงแห่งโถง', rewardText: '3,500 MTC + พอยต์สเตตัสโลกจริง +2' },
  { level: 5, title: 'นักวางแผนตัวจริง', rewardText: '6,000 MTC + ค่าโชค +2 + การ์ดสุ่ม R ขึ้นไป 5 ใบ' },
  { level: 7, title: 'จอมเวทคณิตศาสตร์', rewardText: '10,000 MTC + พอยต์สเตตัส +3 + การ์ด SR ขึ้นไป 2 ใบ' },
  { level: 10, title: 'ปรมาจารย์สำรับ', rewardText: '20,000 MTC + เครดิต +5 + การ์ด SR ขึ้นไป 5 ใบ' },
  { level: 15, title: 'ตำนานแห่งดันเจี้ยน', rewardText: '35,000 MTC + พอยต์สเตตัส +5 + การ์ด UR 2 ใบ' },
  { level: 20, title: 'ราชันย์ Math World', rewardText: '50,000 MTC + ความสุข +10 + การ์ด UR 5 ใบ' }
];

const TOPUP_PACKAGES = [
  { mtb: 500, mtc: 500, bonusLabel: 'แพ็กเกจเริ่มต้น' },
  { mtb: 1000, mtc: 1050, bonusLabel: 'โบนัส +5%' },
  { mtb: 2500, mtc: 2750, bonusLabel: 'โบนัส +10%' },
  { mtb: 5000, mtc: 5750, bonusLabel: 'โบนัส +15% สุดคุ้ม!' }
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
  containerEl.innerHTML = `<div class="tcg-immersive-shell"><div class="dungeon-panel" style="margin:auto;"><p style="color:var(--text-secondary);">กำลังเข้าสู่ Math World...</p></div></div>`;

  try {
    const [bundle, activePveRes] = await Promise.all([
      getTcgBundle(profile.id),
      getActivePveRun().catch(() => null)
    ]);
    const activePveRun = activePveRes?.run || null;
    const activePveDun = activePveRes?.dungeon || null;
    const { tcgProfile, decks, cardMap, allCards, playerClass } = bundle;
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
    const heroRawUrl = (tcgProfile.class_selected && playerClass?.pic_url) ? playerClass.pic_url : activeDomain?.art_url;
    const domArtUrl = normalizeCardArtUrl(heroRawUrl);
    const domArtFb = getCardArtFallbackUrl(heroRawUrl);

    containerEl.innerHTML = `
      <div class="tcg-immersive-shell fade-in" id="tcg-immersive-shell">
        <div class="tcg-lobby-bg-decor" aria-hidden="true"></div>
        <div id="tcg-sub-viewport" class="tcg-shell-inner"></div>
      </div>
    `;

    const subView = document.getElementById('tcg-sub-viewport');

    const openTopupModal = async () => {
      const cash = Number(rpg.cash || 0);
      const debt = Number(rpg.debt || 0);
      const isFirst = !tcgProfile.first_topup_claimed;

      const cardsHtml = TOPUP_PACKAGES.map((pk) => {
        const firstExtra = isFirst ? Math.round(pk.mtb * 0.2) : 0;
        const totalMtc = pk.mtc + firstExtra;
        const okCash = cash - pk.mtb >= 500;
        const okDebt = debt <= 10000;
        const canBuy = okCash && okDebt;
        return `
          <div style="background:rgba(7,10,16,0.78); border:1.5px solid ${canBuy ? 'var(--border-gold)' : 'var(--border-subtle)'}; border-radius:14px; padding:12px; display:flex; flex-direction:column; gap:6px; text-align:center;">
            <span class="badge-arcane badge-gold font-num" style="align-self:center; font-size:0.68rem;">${pk.bonusLabel}</span>
            <div class="font-num" style="font-size:1.25rem; font-weight:800; color:var(--spore-cyan);">${fmt(totalMtc)} MTC</div>
            ${firstExtra > 0 ? `<div class="font-num" style="font-size:0.68rem; color:#fcd34d;">(รวมโบนัสเติมครั้งแรก +${fmt(firstExtra)} MTC!)</div>` : ''}
            <button type="button" class="${canBuy ? 'btn-gold' : 'btn-ghost'}" style="width:100%; padding:8px; font-size:0.8rem; margin-top:auto;" ${!canBuy ? 'disabled' : ''} data-topup-amt="${pk.mtb}">
              เติม ${fmt(pk.mtb)} MTB
            </button>
          </div>
        `;
      }).join('');

      await Swal.fire({
        title: 'เติมเงินเข้า Math World (MTB ➔ MTC)',
        width: 'min(94vw, 640px)',
        html: `
          <div style="text-align:left; font-size:0.8rem;">
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; background:rgba(15,22,35,0.9); padding:10px 12px; border-radius:12px; border:1px solid var(--border-arcane); margin-bottom:10px;" class="font-num">
              <span>เงินสดโลกจริง: <b style="color:#fcd34d;">${fmt(cash)} MTB</b></span>
              <span>เงินในเกม: <b style="color:#2dd4bf;">${fmt(tcgProfile.game_coins)} MTC</b></span>
              <span>หนี้โลกจริง: <b style="color:${debt > 10000 ? '#ef4444' : '#cbd5e1'};">${fmt(debt)} MTB</b></span>
            </div>
            <div style="background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.35); border-radius:10px; padding:8px 12px; margin-bottom:12px; font-size:0.74rem; color:#fde047; line-height:1.5;">
              <b>กฎป้องกันล้มละลาย (Top-up Guardrail):</b> เงินไหลทางเดียว (MTB ➔ MTC) &bull; ต้องมีเงินสดคงเหลือหลังเติมอย่างน้อย <b>500 MTB</b> &bull; หนี้สินต้องไม่เกิน <b>10,000 MTB</b> &bull; จำกัดสูงสุด <b>10,000 MTB / สัปดาห์</b>
            </div>
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap:10px;">
              ${cardsHtml}
            </div>
          </div>
        `,
        showConfirmButton: false,
        showCloseButton: true,
        didOpen: () => {
          document.querySelectorAll('[data-topup-amt]').forEach((b) => {
            b.onclick = async () => {
              const amt = Number(b.dataset.topupAmt);
              Swal.close();
              document.getElementById('global-loader').style.display = 'flex';
              try {
                const res = await topupMathCoins(amt);
                document.getElementById('global-loader').style.display = 'none';
                await Swal.fire('เติมเงินสำเร็จ!', res.message, 'success');
                onReload();
              } catch (err) {
                document.getElementById('global-loader').style.display = 'none';
                Swal.fire('เติมเงินไม่สำเร็จ', err.message, 'error');
              }
            };
          });
        }
      });
    };

    const openTcgGuideModal = () => {
      Swal.fire({
        title: 'คู่มือฉบับสมบูรณ์ Math World & Math TCG',
        width: 'min(94vw, 720px)',
        html: `
          <div style="text-align:left; font-size:0.82rem; line-height:1.65; max-height:60vh; overflow-y:auto; padding-right:6px; display:grid; gap:8px;">
            <div style="background:rgba(7,10,16,0.72); border-left:3px solid #fcd34d; padding:9px 12px; border-radius:10px;">
              <b style="color:#fcd34d;">1. สกุลเงิน 2 โลก (MTB &rarr; MTC) &amp; กฎกันล้มละลาย:</b><br>
              โลกจริงใช้ <b>MTB</b> ส่วนในเกมใช้ <b>แมตคอย (MTC)</b> เติมเข้าเกมได้ (โอนกลับไม่ได้) โดยต้องเหลือเงินสดโลกจริง ≥ 500 MTB, หนี้ ≤ 10,000 MTB, จำกัดสูงสุด 10,000 MTB/สัปดาห์ (เติมครั้งแรกได้โบนัส +20%)
            </div>
            <div style="background:rgba(7,10,16,0.72); border-left:3px solid #2dd4bf; padding:9px 12px; border-radius:10px;">
              <b style="color:#2dd4bf;">2. คลาสตัวละคร (4 สาย 8 คลาส):</b><br>
              เลือกคลาสเริ่มต้น Tier 1 ฟรีครั้งแรก และอัปขั้น Tier 2 เมื่อสาขานั้นถึง <b>Lv.5</b> คลาสช่วยเพิ่มโบนัสในดันเจี้ยน PvE, ดรอปเงิน/EXP และส่วนลดเปิดซอง <i>(ในโหมด PvP ไม่นำบัฟคลาสมาคิดเพื่อความยุติธรรม)</i>
            </div>
            <div style="background:rgba(7,10,16,0.72); border-left:3px solid #38bdf8; padding:9px 12px; border-radius:10px;">
              <b style="color:#38bdf8;">3. การจัดเด็ค 40 ใบ &amp; การ์ดบอส:</b><br>
              เด็คมาตรฐานประกอบด้วย <b>Domain Character 1 ใบ + Main Deck 40 ใบ</b> (ชื่อเดียวกันใส่ได้สูงสุด 3 ใบ และสีต้องตรงกับ Domain) เปิดซอง 5 ใบการันตีระดับ R+ ใบที่ 5 และซื้อขายการ์ดกับเพื่อนในตลาดได้
            </div>
            <div style="background:rgba(7,10,16,0.72); border-left:3px solid #c084fc; padding:9px 12px; border-radius:10px;">
              <b style="color:#c084fc;">4. วิธีเล่น Math TCG &amp; เงื่อนไขชนะ 2 แบบ:</b><br>
              &bull; <b>เริ่มเกม:</b> ทอยเหรียญหาคนเริ่มก่อน &rarr; Mulligan เปลี่ยนมือ (คนที่เริ่มก่อนห้ามตีในรอบที่ 1)<br>
              &bull; <b>แต่ละเทิร์น:</b> Draw Phase (<u>แตะกองเด็คซ้ายเพื่อจั่ว</u>) &rarr; Main Phase (ลง Unit/Spell/Field) &rarr; Battle Phase (แตะการ์ดขอบทองแล้วจิ้มเป้าหมาย) &rarr; จบเทิร์น (มือเกิน 7 ใบต้องทิ้ง)<br>
              &bull; <b>เวท Instant:</b> หากเหลือ Mana พอ สามารถร่ายสวนกลับในช่วงเทิร์นคู่ต่อสู้ได้<br>
              &bull; <b>วิธีชนะ:</b> ลด HP คู่แข่งเหลือ 0 (<b>Combat Victory</b>) หรือสะสมครบ <b>6 Domain Marks</b> (<b>Domain Victory</b>)
            </div>
            <div style="background:rgba(7,10,16,0.72); border-left:3px solid #10b981; padding:9px 12px; border-radius:10px;">
              <b style="color:#10b981;">5. Stamina, PvP &amp; รางวัลความสุขโลกจริง:</b><br>
              &bull; เข้าดันเจี้ยน PvE ใช้ <b>4 Stamina</b> (รีเซ็ต 20/20 ทุกวัน) เซฟเกมค้างไว้กลับมาเล่นต่อได้ และบอสมีโอกาสดรอปการ์ด Domain ประจำชั้น<br>
              &bull; ห้อง PvP ใช้ค่าเข้า 1,000 MTC + 2 พลังงาน (คืนเงินหากยกเลิกก่อนเริ่ม) มีนาฬิกาจับ 90 วิ/ตา และระบบปิดห้องค้างอัตโนมัติ<br>
              &bull; เล่นชนะรับ <b>+1 ความสุขในโลกจริง</b> (สูงสุดวันละ 2 ครั้ง)
            </div>
          </div>
        `,
        showDenyButton: true,
        confirmButtonText: 'เข้าใจแล้ว',
        denyButtonText: 'เปิดสอนเล่นทีละขั้น (Tour)',
        confirmButtonColor: '#2dd4bf',
        denyButtonColor: '#8b5cf6'
      }).then((res) => {
        if (res.isDenied) openTcgTourModal();
      });
    };

    const openLevelRewardsModal = async () => {
      const rowsHtml = TCG_LEVEL_MILESTONES.map((m) => {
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
        title: `รางวัลความสำเร็จเลเวล Math World (Lv.${tcgProfile.tcg_level})`,
        width: 'min(94vw, 620px)',
        html: `<div style="max-height:56vh; overflow-y:auto; padding-right:4px;">${rowsHtml}</div>`,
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
                    html: `${res.message}<div style="margin-top:8px; color:#fcd34d; font-size:0.84rem;">ได้รับการ์ดโบนัส <b>${fullCards.length} ใบ</b>!</div>`,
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
          if (list.length === 0) return '<div style="text-align:center; color:var(--text-muted); padding:24px;">ยังไม่มีประวัติการแข่งขันในหมวดนี้</div>';
          return list.map((m) => {
            const isWin = m.result === 'win';
            const logsArr = Array.isArray(m.logs_json) ? m.logs_json : [];
            return `
              <div style="background:rgba(7,10,16,0.72); border:1.5px solid ${isWin ? 'rgba(16,185,129,0.4)' : 'rgba(239,68,68,0.4)'}; border-radius:12px; padding:10px 12px; margin-bottom:8px; text-align:left;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="badge-arcane ${isWin ? 'badge-cyan' : 'badge-danger'}">${isWin ? 'ชนะ' : 'แพ้'}</span>
                    <span class="badge-arcane ${m.mode === 'PVP' ? 'badge-violet' : 'badge-gold'} font-num">${escapeHtml(m.mode)}</span>
                    <b style="color:#fff; font-size:0.86rem;">vs ${escapeHtml(m.opponent_name)}</b>
                    ${m.stage_label ? `<span style="font-size:0.72rem; color:var(--text-secondary);">(${escapeHtml(m.stage_label)})</span>` : ''}
                  </div>
                  <span class="font-num" style="font-size:0.7rem; color:var(--text-muted);">${new Date(m.created_at).toLocaleString('th-TH')}</span>
                </div>
                <div class="font-num" style="display:flex; gap:12px; flex-wrap:wrap; font-size:0.74rem; color:#cbd5e1; margin-top:6px;">
                  <span>รูปแบบ: <b style="color:#fde047;">${escapeHtml(m.victory_type || '-')}</b></span>
                  <span>รอบ: <b>${Number(m.turns)}</b></span>
                  <span>HP เหลือ: <b style="color:#2dd4bf;">เรา ${Number(m.my_hp_left)}</b> / <b style="color:#fca5a5;">คู่แข่ง ${Number(m.opp_hp_left)}</b></span>
                  ${(Number(m.reward_cash) > 0 || Number(m.reward_exp) > 0) ? `<span style="color:#10b981;">รางวัล: +${fmt(m.reward_cash)} MTC / +${m.reward_exp} EXP</span>` : ''}
                </div>
                ${logsArr.length > 0 ? `
                  <details style="margin-top:6px; font-size:0.72rem;">
                    <summary style="cursor:pointer; color:var(--spore-cyan);">ดูบันทึกการต่อสู้ (${logsArr.length} เหตุการณ์)</summary>
                    <div style="margin-top:5px; max-height:110px; overflow-y:auto; background:rgba(0,0,0,0.45); padding:6px 8px; border-radius:8px; color:var(--text-secondary); line-height:1.4;">
                      ${logsArr.map((lg) => `<div>${escapeHtml(lg)}</div>`).join('')}
                    </div>
                  </details>
                ` : ''}
              </div>
            `;
          }).join('');
        };

        await Swal.fire({
          title: 'ประวัติการแข่งขัน & สถิติ Math TCG',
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
            <div id="mh-list-container" style="max-height:46vh; overflow-y:auto; padding-right:4px;">${buildListHtml(filterMode)}</div>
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

    const renderTopbarHtml = () => `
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
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <b style="color:#fff; font-size:0.86rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(tcgProfile.character_name || profile.english_name || profile.full_name)}</b>
              <button type="button" id="btn-mw-edit-charname" class="btn-ghost" style="padding:2px 7px; font-size:0.66rem;" title="ตั้งชื่อตัวละครใน Math World">
                ${iconHtml('pencil', 11)} ตั้งชื่อ
              </button>
              <span class="badge-arcane badge-gold font-num" style="font-size:0.65rem; padding:2px 7px;">Lv.${tcgProfile.tcg_level}</span>
              <span class="badge-arcane badge-cyan" style="font-size:0.65rem; padding:2px 7px;">
                ${tcgProfile.class_selected && playerClass ? playerClass.name : 'ยังไม่เลือกคลาส'}
              </span>
            </div>
            <div class="tcg-lobby-exp-row font-num">
              <span>EXP ${tcgProfile.tcg_exp}/${expNeed}</span>
              <div class="tcg-lobby-exp-bar"><div style="width:${expPct}%;"></div></div>
            </div>
          </div>
        </div>

        <div class="tcg-lobby-res-group font-num">
          <div class="tcg-res-chip" style="border-color:rgba(45,212,191,0.55);" title="เงินใน Math World (แมตคอย)">
            <span style="color:#2dd4bf;">${iconHtml('coins', 15)}</span>
            <b>${fmt(tcgProfile.game_coins)} MTC</b>
            <button type="button" id="btn-mw-topup" class="btn-gold" style="padding:2px 8px; font-size:0.68rem; margin-left:4px;">+ เติมเงิน</button>
          </div>
          <div class="tcg-res-chip" title="Stamina ในเกม (รีเฟรช 20/20 ทุกวัน)">
            <span style="color:#f59e0b;">${iconHtml('flame', 15)}</span>
            <b>${tcgProfile.game_stamina ?? 20}/20</b>
          </div>
          <div class="tcg-res-chip" title="เงินสดโลกจริง">
            <span style="color:#fcd34d;">${iconHtml('wallet', 14)}</span>
            <b>${fmt(rpg.cash)} MTB</b>
          </div>
          <div class="tcg-res-chip" title="ความสุขในโลกจริง">
            <span style="color:#10b981;">${iconHtml('smile', 14)}</span>
            <b>${rpg.happiness ?? 0}</b>
          </div>
          <button type="button" class="${unclaimedCount > 0 ? 'btn-gold' : 'btn-ghost'}" id="btn-tcg-level-rewards" style="padding:5px 10px; font-size:0.74rem;">
            ${iconHtml('gift', 14)} <span>รางวัลเลเวล</span>
            ${unclaimedCount > 0 ? `<span class="adm-side-badge badge-danger font-num" style="background:#ef4444; color:#fff; margin-left:4px;">${unclaimedCount}</span>` : ''}
          </button>
          <button type="button" class="btn-ghost" id="btn-tcg-match-history" style="padding:5px 10px; font-size:0.74rem;">
            ${iconHtml('history', 14)} <span>ประวัติ</span>
          </button>
          <button type="button" class="btn-ghost tcg-top-icon-btn" id="btn-tcg-sfx" data-sfx-toggle="1" title="เปิด/ปิดเสียงเอฟเฟกต์" style="padding:5px 9px;">${iconHtml(isSfxMuted() ? 'volume-x' : 'volume-2', 14)}</button>
          <button type="button" class="btn-ghost tcg-top-icon-btn" id="btn-tcg-fullscreen" title="เต็มจอ">${iconHtml('maximize-2', 14)}</button>
          <button type="button" class="btn-danger-outline tcg-top-icon-btn" id="btn-tcg-exit-home" style="padding:5px 11px;">
            ${iconHtml('log-out', 14)} <span>กลับโลกจริง</span>
          </button>
        </div>
      </div>
    `;

    const bindTopbar = () => {
      document.getElementById('btn-mw-edit-charname').onclick = async () => {
        const r = await Swal.fire({
          title: 'ตั้งชื่อตัวละครใน Math World',
          input: 'text',
          inputValue: tcgProfile.character_name || '',
          inputPlaceholder: 'เช่น ArcaneKnight, น้องเห็ดผู้พิชิต (สูงสุด 24 ตัวอักษร)',
          inputAttributes: { maxlength: 24 },
          showCancelButton: true,
          confirmButtonText: 'บันทึกชื่อตัวละคร',
          confirmButtonColor: '#2dd4bf'
        });
        if (!r.isConfirmed) return;
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await setMathWorldCharacterName(r.value);
          tcgProfile.character_name = res.character_name;
          document.getElementById('global-loader').style.display = 'none';
          await Swal.fire({ icon: 'success', title: 'บันทึกชื่อตัวละครแล้ว!', text: res.character_name || 'ใช้ชื่อจริงเริ่มต้น', timer: 1300, showConfirmButton: false });
          onReload();
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('ผิดพลาด', err.message, 'error');
        }
      };
      document.getElementById('btn-mw-topup').onclick = openTopupModal;
      document.getElementById('btn-tcg-level-rewards').onclick = openLevelRewardsModal;
      document.getElementById('btn-tcg-match-history').onclick = openMatchHistoryModal;
      const tcgSfxBtn = document.getElementById('btn-tcg-sfx');
      if (tcgSfxBtn) {
        tcgSfxBtn.onclick = () => {
          const muted = toggleSfxMuted();
          tcgSfxBtn.innerHTML = iconHtml(muted ? 'volume-x' : 'volume-2', 14);
          refreshIcons();
          syncAllSfxButtons();
        };
        syncAllSfxButtons();
      }
      document.getElementById('btn-tcg-fullscreen').onclick = requestLandscapeFullscreen;
      document.getElementById('btn-tcg-exit-home').onclick = () => {
        exitLandscapeFullscreen();
        if (onExitTcg) onExitTcg();
      };
    };

    const renderLobbyHub = () => {
      subView.innerHTML = `
        <div class="tcg-game-lobby fade-in">
          ${renderTopbarHtml()}

          ${activePveRun && activePveDun ? `
            <div class="tcg-starter-strip" style="border-color:#2dd4bf; background:linear-gradient(135deg, rgba(45,212,191,0.18), rgba(15,22,35,0.92));">
              <div style="font-size:0.82rem;">
                <b style="color:#2dd4bf;">พบดันเจี้ยนที่เล่นค้างอยู่!</b> (ชั้น ${activePveDun.floor}: ${activePveDun.boss_name} &bull; รอบ ${activePveRun.game_state?.turn || 1})
              </div>
              <button type="button" class="btn-arcane" style="padding:6px 14px; font-size:0.78rem;" data-tcgtab="dungeon">เข้าหน้าดันเจี้ยนเพื่อเล่นต่อ</button>
            </div>
          ` : ''}

          ${!tcgProfile.class_selected ? `
            <div class="tcg-starter-strip">
              <div style="font-size:0.82rem;">
                <b style="color:#fde047;">ยินดีต้อนรับสู่ Math World!</b> กดเลือก <b>คลาสตัวละคร (Class)</b> เริ่มต้นของคุณฟรี 1 ครั้ง เพื่อรับบัฟพิเศษ!
              </div>
              <button type="button" class="btn-gold" style="padding:6px 14px; font-size:0.78rem;" id="btn-quick-pick-class">เลือกคลาสเลย!</button>
            </div>
          ` : ''}

          <div class="tavern-mw-hub-grid">
            <!-- ฝั่งซ้าย: ตราประทับสถานะ 4 ด้าน + ปุ่มคลาส/ประวัติ -->
            <div class="tcg-lobby-menu-col" style="gap:10px;">
              <div class="tcg-lobby-logo-head" style="justify-content:flex-start;">
                <span class="font-display tcg-logo-word" style="font-size:clamp(1.3rem, 2.5vw, 2rem);">MATH WORLD</span>
                <span class="badge-arcane badge-gold font-num" style="font-size:0.66rem;">ARCANE REALM</span>
              </div>

              <div class="tavern-mw-crest-list">
                <button type="button" class="tavern-mw-crest-item" data-tcgtab="class">
                  <div class="tavern-mw-crest-diamond" style="color:#fcd34d;">${iconHtml('shield', 18)}</div>
                  <div style="flex:1; min-width:0;">
                    <div style="font-size:0.7rem; color:#fcd34d; font-weight:700;">คลาสตัวละคร (แตะเพื่อเปลี่ยน/อัปขั้น)</div>
                    <b style="font-size:0.88rem; color:#fff;">${tcgProfile.class_selected && playerClass ? `${playerClass.name} (Lv.${tcgProfile.tcg_level})` : 'ยังไม่ได้เลือกคลาส (ฟรี!)'}</b>
                  </div>
                  <span style="color:#fcd34d;">${iconHtml('chevron-right', 16)}</span>
                </button>

                <button type="button" class="tavern-mw-crest-item" data-tcgtab="deck">
                  <div class="tavern-mw-crest-diamond" style="color:#38bdf8; border-color:#38bdf8;">${iconHtml('layers', 18)}</div>
                  <div style="flex:1; min-width:0;">
                    <div style="font-size:0.7rem; color:#7dd3fc; font-weight:700;">เด็คที่ใช้งานอยู่ (40 ใบ + Domain)</div>
                    <b style="font-size:0.86rem; color:#fff;">${activeDeck ? escapeHtml(activeDeck.deck_name) : 'ยังไม่มีเด็ค (กดจัดเด็ค)'}</b>
                  </div>
                  <span style="color:#7dd3fc;">${iconHtml('chevron-right', 16)}</span>
                </button>

                <button type="button" class="tavern-mw-crest-item" data-tcgtab="dungeon">
                  <div class="tavern-mw-crest-diamond" style="color:#fca5a5; border-color:#f87171;">${iconHtml('castle', 18)}</div>
                  <div style="flex:1; min-width:0;">
                    <div style="font-size:0.7rem; color:#fca5a5; font-weight:700;">ความคืบหน้าดันเจี้ยน PvE</div>
                    <b class="font-num" style="font-size:0.86rem; color:#fff;">ปลดล็อกถึงชั้นที่ ${tcgProfile.dungeon_floor} / 10</b>
                  </div>
                  <span style="color:#fca5a5;">${iconHtml('chevron-right', 16)}</span>
                </button>

                <button type="button" class="tavern-mw-crest-item" id="btn-tcg-wl-card">
                  <div class="tavern-mw-crest-diamond" style="color:#34d399; border-color:#34d399;">${iconHtml('trophy', 18)}</div>
                  <div style="flex:1; min-width:0;">
                    <div style="font-size:0.7rem; color:#6ee7b7; font-weight:700;">สถิติการต่อสู้ (แตะดูประวัติ)</div>
                    <b class="font-num" style="font-size:0.86rem;"><span style="color:#34d399;">ชนะ ${tcgProfile.wins}</span> &bull; <span style="color:#f87171;">แพ้ ${tcgProfile.losses}</span></b>
                  </div>
                  <span style="color:#6ee7b7;">${iconHtml('chevron-right', 16)}</span>
                </button>
              </div>

              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" class="btn-arcane" id="btn-tcg-open-tour" style="flex:1; padding:7px 12px; font-size:0.78rem;">
                  ${iconHtml('compass', 15)} สอนเล่นทีละขั้น
                </button>
                <button type="button" class="btn-ghost" id="btn-tcg-open-guide" style="flex:1; padding:7px 12px; font-size:0.78rem;">
                  ${iconHtml('book-open', 15)} คู่มือกติกา
                </button>
              </div>
            </div>

            <!-- ฝั่งขวา: ฮีโร่กรอบทอง + 3 โหมดการเล่นเด่นด้านล่าง -->
            <div class="tcg-lobby-hero-col" style="gap:10px;">
              <div class="tcg-hero-showcase ${activeDomain ? `tcg-color-${activeDomain.color}` : ''}" style="max-width:clamp(220px, 26vw, 390px); height:clamp(165px, 37vh, 330px);">
                ${domArtUrl
                  ? `<img src="${domArtUrl}" data-fb="${domArtFb}" referrerpolicy="no-referrer" alt="${activeDomain?.name || 'Domain'}" class="tcg-hero-art-img"
                          onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}else{this.style.display='none';}" />`
                  : `<div class="tcg-hero-placeholder">${iconHtml('crown', 56)}<span>${tcgProfile.class_selected && playerClass ? playerClass.name : 'Math World Hero'}</span></div>`}
                <div class="tcg-hero-title-tag">
                  <span class="badge-arcane badge-gold" style="background:rgba(20,13,8,0.88);">${tcgProfile.class_selected && playerClass ? `${playerClass.name} (Tier ${playerClass.tier})` : tcgProfile.title_tcg}</span>
                </div>
              </div>

              <div class="tavern-mw-modes-3">
                <button type="button" class="tavern-mw-mode-btn is-story" data-tcgtab="dungeon">
                  <span style="color:#bae6fd;">${iconHtml('castle', 22)}</span>
                  <b>Story</b>
                  <span>ดันเจี้ยน PvE</span>
                </button>
                <button type="button" class="tavern-mw-mode-btn is-arena" data-tcgtab="pvp">
                  <span style="color:#fecaca;">${iconHtml('swords', 22)}</span>
                  <b>Arena</b>
                  <span>ประลอง PvP 1v1</span>
                </button>
                <button type="button" class="tavern-mw-mode-btn is-hall" data-tcgtab="tcg_hall">
                  <span style="color:#fef08a;">${iconHtml('package-open', 22)}</span>
                  <b>Hall</b>
                  <span>จัดเด็ค · ซอง · ตลาด</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      `;
      refreshIcons();
      bindTopbar();

      document.getElementById('btn-tcg-wl-card').onclick = openMatchHistoryModal;
      document.getElementById('btn-tcg-open-tour').onclick = openTcgTourModal;
      document.getElementById('btn-tcg-open-guide').onclick = openTcgGuideModal;
      document.getElementById('btn-quick-pick-class')?.addEventListener('click', () => switchSub('class'));
      subView.querySelectorAll('[data-tcgtab]').forEach((b) => {
        b.onclick = () => switchSub(b.dataset.tcgtab);
      });
    };

    const renderTcgHall = () => {
      subView.innerHTML = `
        <div class="tcg-game-lobby fade-in">
          ${renderTopbarHtml()}

          <div class="tcg-submode-bar">
            <button type="button" class="btn-ghost" id="btn-hall-back-mw" style="padding:6px 14px; font-size:0.8rem;">
              ${iconHtml('arrow-left', 15)} กลับหน้าหลัก Math World
            </button>
            <b style="color:var(--arcane-gold-light); font-size:0.95rem;">โถงเกมการ์ด Math TCG (Core Set 1.0)</b>
            <button type="button" class="btn-ghost" id="btn-hall-guide" style="padding:6px 12px; font-size:0.78rem;">
              ${iconHtml('book-open', 14)} กติกา
            </button>
          </div>

          ${activePveRun && activePveDun ? `
            <div class="tcg-starter-strip" style="border-color:#2dd4bf; background:linear-gradient(135deg, rgba(45,212,191,0.18), rgba(15,22,35,0.92));">
              <div style="font-size:0.82rem;">
                <b style="color:#2dd4bf;">พบดันเจี้ยนที่เล่นค้างอยู่!</b> (ชั้น ${activePveDun.floor}: ${activePveDun.boss_name} &bull; รอบ ${activePveRun.game_state?.turn || 1})
              </div>
              <button type="button" class="btn-arcane" style="padding:6px 14px; font-size:0.78rem;" data-tcgtab="dungeon">เข้าหน้าดันเจี้ยนเพื่อเล่นต่อ</button>
            </div>
          ` : ''}

          ${!tcgProfile.starter_claimed ? `
            <div class="tcg-starter-strip">
              <div style="font-size:0.82rem;"><b style="color:#fde047;">รับ Starter Deck ฟรี 1 ชุด (40 ใบ + Domain)!</b> เลือกสายคณิตศาสตร์:</div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="btn-gold" style="padding:5px 12px; font-size:0.74rem;" data-claim-starter="Yellow">เหลือง (Algebra)</button>
                <button type="button" class="btn-danger-outline" style="padding:5px 12px; font-size:0.74rem; background:rgba(239,68,68,0.22); color:#fff;" data-claim-starter="Red">แดง (Geometry)</button>
                <button type="button" class="btn-arcane" style="padding:5px 12px; font-size:0.74rem;" data-claim-starter="Blue">น้ำเงิน (Stat/Prob)</button>
              </div>
            </div>
          ` : ''}

          <div class="tcg-lobby-btn-grid" style="max-width:980px; width:100%; margin:auto;">
            <button type="button" class="tcg-menu-card card-crimson" data-tcgtab="dungeon">
              <div class="tcg-menu-icon">${iconHtml('castle', 24)}</div>
              <div class="tcg-menu-text"><b>ดันเจี้ยน (Dungeon PvE)</b><span>ด่านปัจจุบัน: ชั้น ${tcgProfile.dungeon_floor}/10 (4 Stamina)</span></div>
            </button>
            <button type="button" class="tcg-menu-card card-violet" data-tcgtab="pvp">
              <div class="tcg-menu-icon">${iconHtml('trophy', 24)}</div>
              <div class="tcg-menu-text"><b>ห้องท้าดวล (PvP)</b><span>ใช้เด็คตีกันตรงๆ (ไม่มีผลคลาส)</span></div>
            </button>
            <button type="button" class="tcg-menu-card card-gold" data-tcgtab="market">
              <div class="tcg-menu-icon">${iconHtml('store', 24)}</div>
              <div class="tcg-menu-text"><b>ซื้อขายการ์ด (MTC)</b><span>ตั้งราคาขาย & ซื้อจากผู้เล่น</span></div>
            </button>
            <button type="button" class="tcg-menu-card card-emerald" data-tcgtab="gacha">
              <div class="tcg-menu-icon">${iconHtml('package-open', 24)}</div>
              <div class="tcg-menu-text"><b>สุ่มซองการ์ด (MTC)</b><span>เปิดแพ็ค Core Set 1.0</span></div>
            </button>
            <button type="button" class="tcg-menu-card card-azure" data-tcgtab="deck" style="grid-column:1 / -1;">
              <div class="tcg-menu-icon">${iconHtml('layers', 24)}</div>
              <div class="tcg-menu-text"><b>จัดเด็ค 40 ใบ & คลังการ์ด</b><span>จัดสำรับและตรวจสอบการ์ดทั้งหมดที่มี</span></div>
            </button>
          </div>
        </div>
      `;
      refreshIcons();
      bindTopbar();

      document.getElementById('btn-hall-back-mw').onclick = () => switchSub('hub');
      document.getElementById('btn-hall-guide').onclick = openTcgGuideModal;
      subView.querySelectorAll('[data-tcgtab]').forEach((b) => {
        b.onclick = () => switchSub(b.dataset.tcgtab);
      });

      subView.querySelectorAll('[data-claim-starter]').forEach((btn) => {
        btn.onclick = async () => {
          const color = btn.dataset.claimStarter;
          const conf = await Swal.fire({
            title: `รับ Starter Deck สี${color}?`,
            text: 'ได้รับ Domain Character 1 ใบ + Main Deck 40 ใบฟรี (เลือกได้ 1 ครั้ง)',
            showCancelButton: true,
            confirmButtonText: 'รับเด็คนี้เลย!',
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

    const renderSubModeShell = (title, backTarget, mountFn) => {
      subView.innerHTML = `
        <div class="tcg-submode-wrap fade-in">
          <div class="tcg-submode-bar">
            <button type="button" class="btn-ghost" id="btn-back-tcg-hub" style="padding:6px 14px; font-size:0.8rem;">
              ${iconHtml('arrow-left', 15)} ${backTarget === 'hub' ? 'กลับ Math World' : 'กลับโถง Math TCG'}
            </button>
            <b style="color:var(--arcane-gold-light); font-size:0.9rem;">${title}</b>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn-ghost" id="btn-sub-sfx" data-sfx-toggle="1" style="padding:6px 10px;" title="เปิด/ปิดเสียง">${iconHtml(isSfxMuted() ? 'volume-x' : 'volume-2', 14)}</button>
              <button type="button" class="btn-ghost" id="btn-sub-fullscreen" style="padding:6px 10px;" title="เต็มจอ">${iconHtml('maximize-2', 14)}</button>
              <button type="button" class="btn-danger-outline" id="btn-sub-exit-home" style="padding:6px 10px; font-size:0.75rem;">กลับโลกจริง</button>
            </div>
          </div>
          <div id="tcg-submode-body"></div>
        </div>
      `;
      refreshIcons();
      document.getElementById('btn-back-tcg-hub').onclick = () => switchSub(backTarget);
      const subSfxBtn = document.getElementById('btn-sub-sfx');
      if (subSfxBtn) {
        subSfxBtn.onclick = () => {
          const muted = toggleSfxMuted();
          subSfxBtn.innerHTML = iconHtml(muted ? 'volume-x' : 'volume-2', 14);
          refreshIcons();
          syncAllSfxButtons();
        };
        syncAllSfxButtons();
      }
      document.getElementById('btn-sub-fullscreen').onclick = requestLandscapeFullscreen;
      document.getElementById('btn-sub-exit-home').onclick = () => {
        exitLandscapeFullscreen();
        if (onExitTcg) onExitTcg();
      };
      mountFn(document.getElementById('tcg-submode-body'));
    };

    const switchSub = (t) => {
      activeTcgSubTab = t;
      if (t !== 'dungeon' && t !== 'pvp') {
        document.body.classList.remove('tcg-in-battle');
      }
      if (t === 'hub') renderLobbyHub();
      else if (t === 'tcg_hall') renderTcgHall();
      else if (t === 'class') renderSubModeShell('คลาสตัวละคร Math World', 'hub', (el) => renderMathWorldClassPane(el, { bundle, onReload }));
      else if (t === 'gacha') renderSubModeShell('สุ่มซองการ์ด Core Set 1.0', 'tcg_hall', (el) => renderTcgGachaPane(el, { rpg, tcgProfile, classInfo: playerClass, onReload }));
      else if (t === 'deck') renderSubModeShell('จัดเด็ค 40 ใบ & คลังการ์ด', 'tcg_hall', (el) => renderTcgDeckAndVaultPane(el, { profile, bundle, onReload }));
      else if (t === 'market') renderSubModeShell('ตลาดซื้อขายการ์ด (MTC)', 'tcg_hall', (el) => renderTcgMarketPane(el, { profile, bundle, rpg, onReload }));
      else if (t === 'dungeon') renderSubModeShell('ดันเจี้ยน (Dungeon) PVE', 'tcg_hall', (el) => renderTcgDungeonPane(el, { bundle, rpg, profile, onReload }));
      else if (t === 'pvp') renderSubModeShell('ห้องท้าดวล PvP 1v1', 'tcg_hall', (el) => renderTcgPvpPane(el, { profile, bundle, onReload }));
    };

    switchSub(activeTcgSubTab);
    if (activeTcgSubTab === 'hub') {
      setTimeout(() => {
        if (!Swal.isVisible()) maybeShowTcgOnboarding(profile);
      }, 350);
    }
  } catch (err) {
    containerEl.innerHTML = `<div class="tcg-immersive-shell"><div class="dungeon-panel" style="margin:auto;"><p style="color:#ef4444;">Error: ${err.message}</p></div></div>`;
  }
}