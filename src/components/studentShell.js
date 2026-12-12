import { iconHtml, refreshIcons } from '../lib/icons.js';
import { setAmbientWorldMode } from '../main.js';
import { logoutUser } from '../services/authService.js';
import { checkAutoSchedules, getStudentDashboardBundle } from '../services/rpgService.js';
import { renderStudentHomeTab } from './student/studentHomeTab.js';
import { renderStudentAcademicTab } from './student/studentAcademicTab.js';
import { renderStudentCareerTab } from './student/studentCareerTab.js';
import { renderStudentFinanceTab } from './student/studentFinanceTab.js';
import { renderStudentInvestTab } from './student/studentInvestTab.js';
import { renderStudentLuckTab } from './student/studentLuckTab.js';
import { renderStudentRankTab } from './student/studentRankTab.js';
import { mountQuickActionFab, checkAndHealNegativeStats } from './student/studentQuickModals.js';
import { renderMathTcgModule } from './tcg/tcgHubView.js';

let activeStudentTab = 'home';
let negativeCheckedThisSession = false;

export async function renderStudentShell(rootEl, profile, onLogout) {
  // ตรวจรอบอัตโนมัติ (สุ่มหุ้น พุธ/อาทิตย์ และ สรุปสัปดาห์ ศุกร์ 17:00)
  await checkAutoSchedules();
  const bundle = await getStudentDashboardBundle(profile.id);
  const showAcademic = profile.use_academic !== false;
  if (!showAcademic && activeStudentTab === 'academic') activeStudentTab = 'home';

  rootEl.innerHTML = `
    <div class="app-container fade-in">
      <header class="dungeon-panel top-bar">
        <div style="display:flex; align-items:center; gap:12px;">
          <div style="width:48px; height:48px; border-radius:50%; overflow:hidden; border:2px solid var(--spore-cyan); background:#0f1623; display:flex; align-items:center; justify-content:center; color:var(--spore-cyan);">
            ${(() => {
              const raw = String(profile.profile_pic_url || '').trim();
              const m = raw.match(/\/d\/([a-zA-Z0-9_-]+)/) || raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
              const safeSrc = (m && (raw.includes('drive.google.com') || raw.includes('lh3.google')))
                ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w400`
                : raw;
              return safeSrc
                ? `<img src="${safeSrc}" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;"
                        onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                   <span style="display:none; align-items:center; justify-content:center;">${iconHtml('shield', 24)}</span>`
                : iconHtml('shield', 24);
            })()}
          </div>
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h2 style="font-size:1.1rem; color:#fff;">${profile.full_name}</h2>
              <span class="badge-arcane badge-cyan font-num">${profile.member_id}</span>
            </div>
            <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:2px;">
              ${profile.class_name} ${profile.room || ''} &bull; สัปดาห์ที่ <b class="font-num" style="color:var(--arcane-gold-light);">${bundle.settings.current_week}</b>
            </div>
          </div>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="btn-ghost" id="btn-stu-refresh" title="ซิงก์ข้อมูลล่าสุด">${iconHtml('refresh-cw', 15)}</button>
          <button class="btn-danger-outline" id="btn-student-logout">${iconHtml('log-out', 15)} ออก</button>
        </div>
      </header>

      <!-- Desktop/iPad Nav Pills -->
      <nav class="nav-pills-scroll desktop-nav-pills" id="student-nav-pills">
        <button class="nav-pill-btn" data-stutab="home">${iconHtml('home', 15)} หน้าแรก</button>
        ${showAcademic ? `<button class="nav-pill-btn" data-stutab="academic">${iconHtml('graduation-cap', 15)} ผลการเรียน</button>` : ''}
        <button class="nav-pill-btn" data-stutab="career">${iconHtml('briefcase', 15)} อาชีพ</button>
        <button class="nav-pill-btn" data-stutab="finance">${iconHtml('landmark', 15)} ธนาคาร</button>
        <button class="nav-pill-btn" data-stutab="invest">${iconHtml('trending-up', 15)} หุ้น & ธุรกิจ</button>
        <button class="nav-pill-btn" data-stutab="luck">${iconHtml('sparkles', 15)} เสี่ยงโชค</button>
        <button class="nav-pill-btn" data-stutab="rank">${iconHtml('trophy', 15)} จัดอันดับ</button>
        <button class="nav-pill-btn" data-stutab="tcg" style="border-color:rgba(245,158,11,0.45); color:var(--arcane-gold-light);">${iconHtml('gamepad-2', 15)} Math World</button>
      </nav>

      <!-- Main Tab Viewport -->
      <div id="student-tab-viewport"></div>

      </div>

    <!-- Mobile Sticky Bottom Navigation (อยู่นอก .app-container เพื่อให้ Fixed ค้างตลอดเวลา) -->
    <nav class="mobile-bottom-nav" id="student-mobile-nav">
      <button data-stutab="home">${iconHtml('home', 18)}<span>หน้าแรก</span></button>
      ${showAcademic ? `<button data-stutab="academic">${iconHtml('graduation-cap', 18)}<span>ผลเรียน</span></button>` : ''}
      <button data-stutab="career">${iconHtml('briefcase', 18)}<span>อาชีพ</span></button>
      <button data-stutab="finance">${iconHtml('landmark', 18)}<span>ธนาคาร</span></button>
      <button data-stutab="invest">${iconHtml('trending-up', 18)}<span>ลงทุน</span></button>
      <button data-stutab="luck">${iconHtml('sparkles', 18)}<span>เสี่ยงโชค</span></button>
      <button data-stutab="rank">${iconHtml('trophy', 18)}<span>อันดับ</span></button>
      <button data-stutab="tcg" style="color:var(--arcane-gold-light);">${iconHtml('gamepad-2', 18)}<span>Math World</span></button>
    </nav>
  `;

  refreshIcons();

  const reloadAll = () => renderStudentShell(rootEl, profile, onLogout);

  mountQuickActionFab({
    profile,
    rpg: bundle.rpg,
    checkin: bundle.checkin,
    onReload: reloadAll
  });

  document.getElementById('btn-stu-refresh').onclick = reloadAll;
  document.getElementById('btn-student-logout').onclick = async () => {
    document.body.classList.remove('tcg-immersive-mode');
    setAmbientWorldMode('real');
    document.getElementById('quick-fab-root')?.remove();
    negativeCheckedThisSession = false;
    await logoutUser();
    onLogout();
  };

  const viewport = document.getElementById('student-tab-viewport');

  const switchStuTab = (tabName) => {
    activeStudentTab = tabName;
    document.body.classList.toggle('tcg-immersive-mode', tabName === 'tcg');
    setAmbientWorldMode(tabName === 'tcg' ? 'mathworld' : 'real');
    document.querySelectorAll('[data-stutab]').forEach((b) => b.classList.toggle('active', b.dataset.stutab === tabName));
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (tabName === 'home') renderStudentHomeTab(viewport, { profile, rpg: bundle.rpg, news: bundle.news, latestEvents: bundle.latestEvents, stocks: bundle.stocks, onReload: reloadAll });
    else if (tabName === 'academic') renderStudentAcademicTab(viewport, { profile, scores: bundle.scores });
    else if (tabName === 'career') renderStudentCareerTab(viewport, { rpg: bundle.rpg, onReload: reloadAll });
    else if (tabName === 'finance') renderStudentFinanceTab(viewport, { profile, rpg: bundle.rpg, onReload: reloadAll });
    else if (tabName === 'invest') renderStudentInvestTab(viewport, { profile, rpg: bundle.rpg, onReload: reloadAll });
    else if (tabName === 'luck') renderStudentLuckTab(viewport, { profile, rpg: bundle.rpg, onReload: reloadAll });
    else if (tabName === 'rank') renderStudentRankTab(viewport, { profile });
    else if (tabName === 'tcg') {
      renderMathTcgModule(viewport, {
        profile,
        rpg: bundle.rpg,
        onReload: reloadAll,
        onExitTcg: () => switchStuTab('home')
      });
    }
  };

  document.querySelectorAll('[data-stutab]').forEach((btn) => {
    btn.onclick = () => switchStuTab(btn.dataset.stutab);
  });

  switchStuTab(activeStudentTab);

  if (!negativeCheckedThisSession) {
    negativeCheckedThisSession = true;
    setTimeout(() => checkAndHealNegativeStats(reloadAll), 600);
  }
}