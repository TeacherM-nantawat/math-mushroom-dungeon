import Chart from 'chart.js/auto';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { escapeHtml, escapeAttr } from '../../lib/sanitize.js';
import { getLeaderboardBundle } from '../../services/rpgService.js';

let rankChartInst = null;

const TROPHY_SVG = `
  <svg viewBox="0 0 64 64" class="rank-hero-trophy-svg" aria-hidden="true">
    <defs>
      <linearGradient id="trGold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fef9c3"/>
        <stop offset="48%" stop-color="#f59e0b"/>
        <stop offset="100%" stop-color="#92400e"/>
      </linearGradient>
    </defs>
    <path d="M18 14 H46 V26 C46 35 40 42 32 42 C24 42 18 35 18 26 Z" fill="url(#trGold)" stroke="#fef08a" stroke-width="1.6"/>
    <path d="M18 17 H10 C10 26 13 30 18 30" fill="none" stroke="url(#trGold)" stroke-width="3" stroke-linecap="round"/>
    <path d="M46 17 H54 C54 26 51 30 46 30" fill="none" stroke="url(#trGold)" stroke-width="3" stroke-linecap="round"/>
    <rect x="29" y="42" width="6" height="8" fill="url(#trGold)"/>
    <rect x="21" y="50" width="22" height="5" rx="2" fill="url(#trGold)" stroke="#fef08a" stroke-width="1.2"/>
    <polygon points="32,19 34.2,24 39.5,24.5 35.4,28 36.6,33.2 32,30.4 27.4,33.2 28.6,28 24.5,24.5 29.8,24" fill="#78350f" opacity="0.55"/>
  </svg>
`;

export async function renderStudentRankTab(containerEl, { profile, onSwitchTab = null }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  let selectedScope = 'all';
  let activeCat = 'all';

  const renderRankBadgeHtml = (rankNum, isPodium = false) => {
    const r = Number(rankNum);
    if (r >= 1 && r <= 3) {
      const medalCls = r === 1 ? 'r1' : (r === 2 ? 'r2' : 'r3');
      const podiumExtra = isPodium ? 'rank-podium-medal' : '';
      return `
        <span class="rank-medal-slot ${isPodium ? 'is-podium' : ''} is-r${r}">
          <img src="/ui/rank-${r}.png" alt="อันดับ ${r}" class="rank-medal-img"
               onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
          <span class="tavern-rank-medal ${medalCls} ${podiumExtra}" style="display:none;">${r}</span>
        </span>
      `;
    }
    return `<span class="tavern-rank-medal rn">${r}</span>`;
  };

  const loadAndRenderScope = async (scopeClass = 'all', showGlobalLoader = false) => {
    const loader = document.getElementById('global-loader');
    if (showGlobalLoader && loader) loader.style.display = 'flex';
    else if (!showGlobalLoader) {
      containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังจัดอันดับหอเกียรติยศ...</p></div>`;
    }

    try {
      const lb = await getLeaderboardBundle(scopeClass);
      if (showGlobalLoader && loader) loader.style.display = 'none';
      selectedScope = scopeClass;

      const defaultClasses = ['ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6'];
      const serverClasses = Array.isArray(lb.classes) && lb.classes.length > 0 ? lb.classes : defaultClasses;
      const classOptions = [...new Set([
        ...serverClasses,
        ...(profile?.class_name ? [profile.class_name] : [])
      ])];

      const catMeta = [
        { key: 'netWorth', shortName: 'Net Worth', data: lb.netWorth || { top5: [], myRank: '-', myVal: 0 } },
        { key: 'bank', shortName: 'เงินฝาก', data: lb.bank || { top5: [], myRank: '-', myVal: 0 } },
        { key: 'invest', shortName: 'นักลงทุน', data: lb.invest || { top5: [], myRank: '-', myVal: 0 } },
        { key: 'knowledge', shortName: 'ความรู้', data: lb.knowledge || { top5: [], myRank: '-', myVal: 0 } },
        { key: 'happiness', shortName: 'ความสุข', data: lb.happiness || { top5: [], myRank: '-', myVal: 0 } },
        { key: 'credit', shortName: 'เครดิต', data: lb.credit || { top5: [], myRank: '-', myVal: 0 } },
        { key: 'luck', shortName: 'โชค', data: lb.luck || { top5: [], myRank: '-', myVal: 0 } }
      ];

      const isMyScope = selectedScope === 'all' || selectedScope === profile?.class_name;
      const rankedCats = isMyScope ? catMeta.filter((c) => Number(c.data?.myRank) > 0) : [];
      const bestCat = [...rankedCats].sort((a, b) => Number(a.data.myRank) - Number(b.data.myRank))[0] || null;
      const top5Count = rankedCats.filter((c) => Number(c.data.myRank) <= 5).length;

      const buildMyFooter = (dataObj, suffix = '') => {
        const top5 = Array.isArray(dataObj?.top5) ? dataObj.top5 : [];
        const myRankNum = Number(dataObj?.myRank || 0);
        const myValNum = Number(dataObj?.myVal || 0);
        const fifthVal = top5.length >= 5 ? Number(top5[4]?.val || 0) : null;
        const showGap = isMyScope && fifthVal !== null && (myRankNum === 0 || myRankNum > 5) && fifthVal > myValNum;
        const gapAmt = showGap ? Math.ceil(fifthVal - myValNum) : 0;
        const isTop3 = isMyScope && myRankNum > 0 && myRankNum <= 3;

        return `
          <div class="rank-my-plaque ${isTop3 ? 'is-top3' : ''} font-num">
            <div style="min-width:0;">
              <div style="font-size:0.78rem; color:#fef08a; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span>${selectedScope === 'all' ? 'อันดับรวมของคุณ' : `อันดับใน ${escapeHtml(selectedScope)}`}:
                  <b style="color:#fff; font-size:1rem;">${isMyScope && myRankNum > 0 ? `#${myRankNum}` : '-'}</b>
                </span>
                ${isTop3 ? `<span class="badge-arcane badge-gold" style="font-size:0.62rem; padding:1px 7px;">TOP 3!</span>` : ''}
                ${!isMyScope ? `<span class="badge-arcane badge-violet" style="font-size:0.6rem; padding:1px 7px;">ต่างระดับชั้น</span>` : ''}
              </div>
              ${showGap ? `<div class="rank-gap-hint">อีก <b>${fmt(gapAmt)}${suffix}</b> จะติด Top 5</div>` : ''}
            </div>
            <b style="color:#5eead4; font-size:0.95rem; white-space:nowrap;">${fmt(myValNum)}${suffix}</b>
          </div>
        `;
      };

      const buildPodiumHeroCard = (title, dataObj, suffix = ' MTB', cat = 'money') => {
        const top5 = Array.isArray(dataObj?.top5) ? dataObj.top5 : [];
        const slots = [
          { idx: 1, rank: 2, cls: 'is-p2' },
          { idx: 0, rank: 1, cls: 'is-p1' },
          { idx: 2, rank: 3, cls: 'is-p3' }
        ];

        const podiumColsHtml = slots.map((sl) => {
          const s = top5[sl.idx];
          if (!s) {
            return `
              <div class="rank-podium-col ${sl.cls} is-empty">
                <div class="rank-podium-pedestal font-num">
                  <span>${sl.rank}</span>
                  <small>รอผู้ท้าชิง</small>
                </div>
              </div>
            `;
          }
          return `
            <div class="rank-podium-col ${sl.cls}">
              ${sl.rank === 1 ? `<div class="rank-podium-crown">${iconHtml('crown', 20)}</div>` : ''}
              ${renderRankBadgeHtml(sl.rank, true)}
              <div class="rank-podium-name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</div>
              <div class="rank-podium-cls">${escapeHtml(s.classLabel)}</div>
              <div class="rank-podium-val font-num">${fmt(s.val)}${suffix}</div>
              <div class="rank-podium-pedestal font-num">
                <span>#${sl.rank}</span>
              </div>
            </div>
          `;
        }).join('');

        const restRowsHtml = top5.slice(3, 5).map((s, idx) => `
          <div class="rank-runner-row">
            ${renderRankBadgeHtml(idx + 4, false)}
            <div style="flex:1; min-width:0;">
              <b style="color:#f8fafc; font-size:0.84rem; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(s.name)}</b>
              <span style="font-size:0.7rem; color:var(--text-secondary);">${escapeHtml(s.classLabel)}</span>
            </div>
            <b class="font-num" style="color:#34d399; font-size:0.86rem; white-space:nowrap;">${fmt(s.val)}${suffix}</b>
          </div>
        `).join('');

        return `
          <div class="dungeon-panel tavern-panel-gold tavern-ornate rank-podium-card" data-rank-cat="${cat}">
            <span class="rank-card-watermark" style="color:#10b981;" aria-hidden="true">${iconHtml('gem', 92)}</span>
            <div class="rank-card-head">
              <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                <span class="rank-icon-socket" style="color:#34d399; border-color:rgba(52,211,153,0.5); background:rgba(16,185,129,0.14);">${iconHtml('gem', 19)}</span>
                <div style="min-width:0;">
                  <h4 style="font-size:1rem; color:#fef08a; margin:0; line-height:1.2;">${title}</h4>
                  <span style="font-size:0.7rem; color:#cbd5e1;">${selectedScope === 'all' ? 'แท่นเกียรติยศรวมทุกระดับชั้น' : `แท่นเกียรติยศเฉพาะระดับชั้น ${escapeHtml(selectedScope)}`}</span>
                </div>
              </div>
              <span class="badge-arcane badge-gold font-num">${selectedScope === 'all' ? 'ALL CLASSES' : escapeHtml(selectedScope)}</span>
            </div>

            <div class="rank-podium-stage">
              <div class="rank-podium-rays" aria-hidden="true"></div>
              ${podiumColsHtml}
            </div>

            ${restRowsHtml ? `<div class="rank-runners-grid">${restRowsHtml}</div>` : ''}
            ${buildMyFooter(dataObj, suffix)}
          </div>
        `;
      };

      const buildCard = (title, iconName, color, dataObj, suffix = '', cat = 'all') => {
        const top5 = Array.isArray(dataObj?.top5) ? dataObj.top5 : [];
        const maxVal = Math.max(1, ...top5.map((x) => Math.max(0, Number(x.val || 0))));

        const rows = top5.length === 0
          ? '<p style="font-size:0.8rem; color:var(--text-muted); text-align:center; padding:18px 0;">ยังไม่มีข้อมูลในระดับชั้นนี้</p>'
          : top5.map((s, i) => {
              const tierCls = i === 0 ? 'is-r1' : (i === 1 ? 'is-r2' : (i === 2 ? 'is-r3' : ''));
              const pct = Math.max(8, Math.min(100, Math.round((Math.max(0, Number(s.val || 0)) / maxVal) * 100)));
              return `
                <div class="rank-row-item ${tierCls}">
                  <div class="rank-row-top">
                    ${renderRankBadgeHtml(i + 1, false)}
                    <div style="flex:1; min-width:0;">
                      <div class="rank-row-name">${escapeHtml(s.name)}</div>
                      <div class="rank-row-cls">${escapeHtml(s.classLabel)}</div>
                    </div>
                    <div class="font-num rank-row-val" style="color:${color};">${fmt(s.val)}${suffix}</div>
                  </div>
                  <div class="rank-rel-bar"><span style="width:${pct}%; background:${color};"></span></div>
                </div>
              `;
            }).join('');

        return `
          <div class="dungeon-panel tavern-ornate rank-cat-card" data-rank-cat="${cat}" style="--rc-accent:${color};">
            <span class="rank-card-watermark" style="color:${color};" aria-hidden="true">${iconHtml(iconName, 74)}</span>
            <div class="rank-card-head">
              <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                <span class="rank-icon-socket" style="color:${color}; border-color:${color}66; background:${color}1f;">${iconHtml(iconName, 18)}</span>
                <h4 style="font-size:0.92rem; color:#fef08a; margin:0; line-height:1.25;">${title}</h4>
              </div>
            </div>
            <div class="rank-rows-list">${rows}</div>
            ${buildMyFooter(dataObj, suffix)}
          </div>
        `;
      };

      const hist = Array.isArray(lb.rankHistory) ? lb.rankHistory : [];
      let bestHistRank = null;
      let trendBadgeHtml = '';
      if (hist.length > 0) {
        bestHistRank = Math.min(...hist.map((h) => Number(h.rank_num || 999)));
        const latestR = Number(hist[hist.length - 1].rank_num || 0);
        const prevR = hist.length >= 2 ? Number(hist[hist.length - 2].rank_num || latestR) : latestR;
        const delta = prevR - latestR;
        if (delta > 0) trendBadgeHtml = `<span class="badge-arcane badge-cyan font-num">${iconHtml('trending-up', 12)} ขึ้น +${delta} อันดับ</span>`;
        else if (delta < 0) trendBadgeHtml = `<span class="badge-arcane badge-danger font-num">${iconHtml('trending-down', 12)} ลง ${Math.abs(delta)} อันดับ</span>`;
        else trendBadgeHtml = `<span class="badge-arcane badge-gold font-num">คงที่ (#${latestR})</span>`;
      }

      const scopeTitle = selectedScope === 'all' ? 'รวมทุกระดับชั้น' : `ระดับชั้น ${selectedScope}`;

      containerEl.innerHTML = `
        <div class="fade-in">
          <!-- แบนเนอร์ Hall of Fame & สรุปอันดับของคุณ -->
          <div class="dungeon-panel tavern-panel-gold tavern-ornate rank-hero-banner">
            <div class="rank-hero-left">
              <div class="rank-hero-crest">
                <img src="/ui/rank-trophy.png" alt="Hall of Fame"
                     onerror="this.style.display='none'; this.nextElementSibling.style.display='block';" />
                <span style="display:none;">${TROPHY_SVG}</span>
              </div>
              <div style="min-width:0;">
                <span class="badge-arcane badge-gold font-num" style="margin-bottom:4px;">HALL OF FAME &bull; ${escapeHtml(scopeTitle)}</span>
                <h3 style="color:#fef9c3; font-size:1.15rem; margin:0 0 2px;">หอเกียรติยศแห่งดันเจี้ยน</h3>
                <p style="font-size:0.76rem; color:#d6c3a5; margin:0;">จัดอันดับความมั่งคั่งและค่าพลังประจำสัปดาห์</p>
              </div>
            </div>

            <div class="rank-hero-stats font-num">
              <div class="rank-hero-stat">
                <span>Net Worth</span>
                <b style="color:#fcd34d;">#${isMyScope && lb.netWorth?.myRank ? lb.netWorth.myRank : '-'}</b>
              </div>
              <div class="rank-hero-stat">
                <span>เด่นสุดของคุณ</span>
                <b style="color:#5eead4;">${bestCat ? `${bestCat.shortName} #${bestCat.data.myRank}` : '-'}</b>
              </div>
              <div class="rank-hero-stat">
                <span>ติด Top 5</span>
                <b style="color:#c4b5fd;">${isMyScope ? `${top5Count} / 7 หมวด` : '-'}</b>
              </div>
            </div>
          </div>

          <!-- แถบสลับดูแบบ รวม / แยกตามระดับชั้น + แถบหมวดหมู่ -->
          <div class="rank-controls-row">
            <div class="rank-scope-bar">
              <button type="button" class="rank-scope-pill ${selectedScope === 'all' ? 'active' : ''}" data-lb-scope="all">
                ${iconHtml('globe', 13)} รวมทุกระดับชั้น
              </button>
              ${classOptions.map((cls) => `
                <button type="button" class="rank-scope-pill ${selectedScope === cls ? 'active' : ''}" data-lb-scope="${escapeAttr(cls)}">
                  ${escapeHtml(cls)}${cls === profile?.class_name ? ' <small>(ฉัน)</small>' : ''}
                </button>
              `).join('')}
            </div>

            <div class="rank-filter-bar">
              <div class="deck-pill-group">
                <button type="button" class="deck-filter-pill ${activeCat === 'all' ? 'active' : ''}" data-lb-filter="all">ทั้งหมด (7)</button>
                <button type="button" class="deck-filter-pill ${activeCat === 'money' ? 'active' : ''}" data-lb-filter="money">หมวดการเงิน (3)</button>
                <button type="button" class="deck-filter-pill ${activeCat === 'stat' ? 'active' : ''}" data-lb-filter="stat">หมวดค่าพลัง (4)</button>
              </div>
            </div>
          </div>

          <div class="rank-cards-grid ${activeCat === 'money' ? 'is-money-mode' : (activeCat === 'stat' ? 'is-stat-mode' : '')}" id="rank-cards-grid">
            ${buildPodiumHeroCard('มหาเศรษฐี Net Worth (อันดับความมั่งคั่งรวม)', lb.netWorth, ' MTB', 'money')}
            ${buildCard('1. เศรษฐีเงินฝากธนาคาร', 'landmark', '#38bdf8', lb.bank, ' MTB', 'money')}
            ${buildCard('2. นักลงทุนมือทอง', 'trending-up', '#ec4899', lb.invest, ' MTB', 'money')}
            ${buildCard('3. อัจฉริยะประจำห้อง (ความรู้)', 'book-open', '#60a5fa', lb.knowledge, '', 'stat')}
            ${buildCard('4. ผู้เปี่ยมสุข (ความสุข)', 'smile', '#fcd34d', lb.happiness, '', 'stat')}
            ${buildCard('5. ผู้ทรงอิทธิพล (เครดิต)', 'briefcase', '#a78bfa', lb.credit, '', 'stat')}
            ${buildCard('6. ลูกรักโชคชะตา (โชค)', 'clover', '#2dd4bf', lb.luck, '', 'stat')}
          </div>

          <!-- การ์ดสลากกาชาโชคดี (ทางลัดสู่หน้าเสี่ยงโชค) -->
          <div class="tavern-lotto-hero tavern-ornate" style="margin-top:16px;">
            <div style="display:flex; align-items:center; gap:12px; min-width:210px; flex:1;">
              <div class="lotto-hero-emblem">
                <img src="/ui/lotto-ticket.png" alt="Lottery"
                     onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';" />
                <span style="display:none; color:#fef08a;">${iconHtml('ticket', 26)}</span>
              </div>
              <div>
                <b style="color:#fef08a; font-size:1rem; display:flex; align-items:center; gap:6px;">
                  สลากกาชาโชคดี &amp; ไพ่โชคชะตา
                </b>
                <div style="font-size:0.78rem; color:#e9d5ff; margin-top:2px;">เสี่ยงโชคเปิดไพ่ฟรีประจำสัปดาห์ หรือซื้อสลากลุ้นรางวัลใหญ่ 80 MTB!</div>
              </div>
            </div>
            <button type="button" class="btn-tavern-gold" id="btn-rank-go-luck" style="padding:9px 20px; font-size:0.84rem;">
              ${iconHtml('sparkles', 15)} ไปเสี่ยงโชคเลย!
            </button>
          </div>

          <!-- กราฟพัฒนาการอันดับรายสัปดาห์ -->
          <div class="dungeon-panel tavern-ornate" style="margin-top:16px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
              <h4 style="font-size:0.95rem; color:var(--arcane-gold-light); margin:0; display:flex; align-items:center; gap:8px;">
                ${iconHtml('line-chart', 18)} ประวัติอันดับพัฒนาการรายสัปดาห์ (${escapeHtml(scopeTitle)})
              </h4>
              ${hist.length > 0 ? `
                <div style="display:flex; gap:6px; flex-wrap:wrap;" class="font-num">
                  <span class="badge-arcane badge-gold">ดีที่สุด: #${bestHistRank}</span>
                  ${trendBadgeHtml}
                </div>
              ` : ''}
            </div>
            ${hist.length > 0
              ? `<div style="height:230px; position:relative;"><canvas id="stuPersonalRankChart"></canvas></div>`
              : `<div class="rank-chart-empty">
                   ${iconHtml('line-chart', 32)}
                   <b>ยังไม่มีประวัติอันดับรายสัปดาห์</b>
                   <span>ระบบจะบันทึกสถิติอันดับให้โดยอัตโนมัติหลังจบสัปดาห์ (วันศุกร์ 17:00 น.)</span>
                 </div>`}
          </div>
        </div>
      `;

      refreshIcons();

      const gridEl = document.getElementById('rank-cards-grid');
      const applyCatFilter = () => {
        if (gridEl) {
          gridEl.classList.toggle('is-money-mode', activeCat === 'money');
          gridEl.classList.toggle('is-stat-mode', activeCat === 'stat');
        }
        containerEl.querySelectorAll('[data-rank-cat]').forEach((card) => {
          card.style.display = (activeCat === 'all' || card.dataset.rankCat === activeCat) ? '' : 'none';
        });
      };
      applyCatFilter();

      containerEl.querySelectorAll('[data-lb-filter]').forEach((btn) => {
        btn.onclick = () => {
          activeCat = btn.dataset.lbFilter;
          containerEl.querySelectorAll('[data-lb-filter]').forEach((b) => b.classList.toggle('active', b.dataset.lbFilter === activeCat));
          applyCatFilter();
        };
      });

      containerEl.querySelectorAll('[data-lb-scope]').forEach((btn) => {
        btn.onclick = () => {
          const nextScope = btn.dataset.lbScope;
          if (nextScope === selectedScope) return;
          loadAndRenderScope(nextScope, true);
        };
      });

      document.getElementById('btn-rank-go-luck')?.addEventListener('click', () => {
        if (typeof onSwitchTab === 'function') onSwitchTab('luck');
        else document.querySelector('[data-stutab="luck"]')?.click();
      });

      if (hist.length > 0) {
        if (rankChartInst) rankChartInst.destroy();
        const cv = document.getElementById('stuPersonalRankChart');
        const ctx = cv.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, 0, 220);
        grad.addColorStop(0, 'rgba(245, 158, 11, 0.38)');
        grad.addColorStop(1, 'rgba(245, 158, 11, 0.0)');

        rankChartInst = new Chart(cv, {
          type: 'line',
          data: {
            labels: hist.map((h) => `Week ${h.week_num}`),
            datasets: [{
              label: 'อันดับของคุณ',
              data: hist.map((h) => h.rank_num),
              borderColor: '#fcd34d',
              backgroundColor: grad,
              borderWidth: 3,
              pointBackgroundColor: '#fef08a',
              pointBorderColor: '#b45309',
              pointBorderWidth: 2,
              pointRadius: 5,
              pointHoverRadius: 7,
              tension: 0.3,
              fill: true
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: { reverse: true, ticks: { stepSize: 1, precision: 0, color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.06)' } },
              x: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.06)' } }
            },
            plugins: { legend: { display: false } }
          }
        });
      }
    } catch (err) {
      if (showGlobalLoader && loader) loader.style.display = 'none';
      containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${escapeHtml(err.message)}</p></div>`;
    }
  };

  await loadAndRenderScope('all', false);
}