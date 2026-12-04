import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { getTcgBundle, claimStarterDeck } from '../../services/tcgService.js';
import { renderTcgGachaPane, renderTcgDeckAndVaultPane, renderCardMiniHtml } from './tcgDeckAndShop.js';
import { renderTcgDungeonPane } from './tcgDungeonBattle.js';
import { renderTcgPvpPane } from './tcgPvpArena.js';

let activeTcgSubTab = 'hub';

export async function renderMathTcgModule(containerEl, { profile, rpg, onReload }) {
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังเข้าสู่ Math TCG Arena...</p></div>`;

  try {
    const bundle = await getTcgBundle(profile.id);
    const { tcgProfile, decks, cardMap } = bundle;
    const activeDeck = decks.find((d) => d.id === tcgProfile.active_deck_id) || decks[0] || null;
    const activeDomain = activeDeck ? cardMap[activeDeck.domain_card_id] : null;
    const expNeed = tcgProfile.tcg_level * 100;
    const expPct = Math.min(100, Math.round((tcgProfile.tcg_exp / expNeed) * 100));

    containerEl.innerHTML = `
      <div class="fade-in">
        <!-- แถบเมนูย่อยภายใน Math TCG -->
        <nav class="nav-pills-scroll" id="tcg-sub-nav" style="margin-bottom:16px;">
          <button class="nav-pill-btn" data-tcgtab="hub">${iconHtml('user-check', 15)} ตัวละคร & โปรไฟล์ TCG</button>
          <button class="nav-pill-btn" data-tcgtab="gacha">${iconHtml('package-open', 15)} สุ่มซองการ์ด</button>
          <button class="nav-pill-btn" data-tcgtab="deck">${iconHtml('layers', 15)} คลังการ์ด & จัดเด็ค (40)</button>
          <button class="nav-pill-btn" data-tcgtab="dungeon">${iconHtml('castle', 15)} ดันเจี้ยน PVE (10 ชั้น)</button>
          <button class="nav-pill-btn" data-tcgtab="pvp">${iconHtml('swords', 15)} ห้องท้าดวล PvP</button>
        </nav>

        <div id="tcg-sub-viewport"></div>
      </div>
    `;

    const subView = document.getElementById('tcg-sub-viewport');
    const navBtns = document.querySelectorAll('#tcg-sub-nav [data-tcgtab]');

    const renderHubPane = () => {
      subView.innerHTML = `
        <div class="fade-in" style="display:grid; gap:16px;">
          ${!tcgProfile.starter_claimed ? `
            <div class="dungeon-panel dungeon-panel-gold">
              <h3 style="color:var(--arcane-gold-light); margin-bottom:6px; display:flex; align-items:center; gap:8px;">
                ${iconHtml('gift', 20)} ยินดีต้อนรับสู่ Math TCG! เลือกรับ Starter Deck ฟรี 1 ชุด (40 ใบ + Domain)
              </h3>
              <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:14px;">เลือกสีตามแนวคิดคณิตศาสตร์ที่ชอบ (รับได้ 1 ครั้งต่อบัญชี และเปิดซองหาสีอื่นเพิ่มได้ตลอดเวลา)</p>
              <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap:10px;">
                <button class="dungeon-panel tcg-color-Yellow" style="text-align:left; cursor:pointer;" data-claim-starter="Yellow">
                  <b style="color:#fcd34d;">สีเหลือง — Number & Algebra</b>
                  <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:4px;">ATK สูง เร่งเกมไว สร้างความเสียหายต่อเนื่อง</div>
                </button>
                <button class="dungeon-panel tcg-color-Red" style="text-align:left; cursor:pointer;" data-claim-starter="Red">
                  <b style="color:#fca5a5;">สีแดง — Geometry</b>
                  <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:4px;">Unit แกร่ง HP สูง ป้องกันเหนียวแน่น</div>
                </button>
                <button class="dungeon-panel tcg-color-Blue" style="text-align:left; cursor:pointer;" data-claim-starter="Blue">
                  <b style="color:#7dd3fc;">สีน้ำเงิน — Statistics & Prob</b>
                  <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:4px;">Spell จั่วการ์ด คุมสนาม และคอมโบมานา</div>
                </button>
              </div>
            </div>
          ` : ''}

          <!-- การ์ดตัวละครและสถานะ RPG เชื่อมโยง Math TCG -->
          <div class="dungeon-panel" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap:18px; align-items:center;">
            <div>
              <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                <span class="badge-arcane badge-gold font-num">TCG LV.${tcgProfile.tcg_level}</span>
                <span class="badge-arcane badge-violet">${tcgProfile.title_tcg}</span>
              </div>
              <h3 style="color:#fff; font-size:1.25rem; margin-bottom:4px;">${profile.full_name}</h3>
              <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:10px;">
                เด็คหลักที่ใช้งาน: <b style="color:var(--spore-cyan);">${activeDeck ? activeDeck.deck_name : 'ยังไม่มีเด็คพร้อมเล่น'}</b>
              </div>

              <div style="font-size:0.75rem; color:var(--text-secondary); margin-bottom:4px;" class="font-num">
                TCG EXP: ${tcgProfile.tcg_exp} / ${expNeed} (${expPct}%)
              </div>
              <div style="width:100%; height:9px; background:rgba(7,10,16,0.8); border-radius:10px; overflow:hidden; margin-bottom:14px;">
                <div style="width:${expPct}%; height:100%; background:linear-gradient(90deg, #8b5cf6, #2dd4bf);"></div>
              </div>

              <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px;" class="font-num">
                <div class="stat-tile"><span class="stat-name">ชนะ (Win)</span><strong style="color:#10b981;">${tcgProfile.wins}</strong></div>
                <div class="stat-tile"><span class="stat-name">แพ้ (Loss)</span><strong style="color:#ef4444;">${tcgProfile.losses}</strong></div>
                <div class="stat-tile"><span class="stat-name">ดันเจี้ยน</span><strong style="color:#fcd34d;">ชั้น ${tcgProfile.dungeon_floor}/10</strong></div>
              </div>
            </div>

            <div>
              ${activeDomain
                ? renderCardMiniHtml(activeDomain)
                : `<div style="border:1.5px dashed var(--border-subtle); border-radius:14px; padding:26px; text-align:center; color:var(--text-muted);">ยังไม่ได้เลือก Domain Character</div>`}
            </div>
          </div>

          <!-- ข้อต่อเชื่อมชีวิตจริง x Math TCG -->
          <div class="dungeon-panel">
            <h4 style="color:var(--spore-cyan); margin-bottom:8px; display:flex; align-items:center; gap:6px;">
              ${iconHtml('link', 16)} การเชื่อมโยงสถานะ RPG ในห้องเรียนกับ Math TCG
            </h4>
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:10px; font-size:0.82rem; color:var(--text-secondary);">
              <div class="stat-tile" style="align-items:flex-start; padding:12px;">
                <b style="color:#f59e0b;">พลังงาน (Energy: ${rpg.energy})</b>
                <span>ใช้ลงท้าทายดันเจี้ยน PVE (2 พลังงาน/รอบ)</span>
              </div>
              <div class="stat-tile" style="align-items:flex-start; padding:12px;">
                <b style="color:#2dd4bf;">เงินสด (Cash: ฿${Number(rpg.cash).toLocaleString()})</b>
                <span>ใช้ซื้อซองสุ่มการ์ด และรับเงินรางวัลจากการขายการ์ด/พิชิตดันเจี้ยน</span>
              </div>
              <div class="stat-tile" style="align-items:flex-start; padding:12px;">
                <b style="color:#a78bfa;">โชค (Luck: ${rpg.luck})</b>
                <span>ช่วยเพิ่มโอกาสออกการ์ดระดับ SR และ UR ในการเปิดซองสุ่ม</span>
              </div>
            </div>
          </div>
        </div>
      `;
      refreshIcons();

      subView.querySelectorAll('[data-claim-starter]').forEach((btn) => {
        btn.onclick = async () => {
          const color = btn.dataset.claimStarter;
          const conf = await Swal.fire({
            title: `ยืนยันรับ Starter Deck สี ${color}?`,
            text: 'คุณจะได้รับ Domain Character 1 ใบ + การ์ด Main Deck 40 ใบฟรี (เลือกได้ 1 ครั้ง)',
            showCancelButton: true,
            confirmButtonText: 'รับเลย!',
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

    const switchSub = (t) => {
      activeTcgSubTab = t;
      navBtns.forEach((b) => b.classList.toggle('active', b.dataset.tcgtab === t));
      if (t === 'hub') renderHubPane();
      else if (t === 'gacha') renderTcgGachaPane(subView, { rpg, onReload });
      else if (t === 'deck') renderTcgDeckAndVaultPane(subView, { profile, bundle, onReload });
      else if (t === 'dungeon') renderTcgDungeonPane(subView, { bundle, rpg, onReload });
      else if (t === 'pvp') {
        renderTcgPvpPane(subView, { profile, bundle, onReload });
      }
    };

    navBtns.forEach((b) => { b.onclick = () => switchSub(b.dataset.tcgtab); });
    switchSub(activeTcgSubTab);
  } catch (err) {
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}