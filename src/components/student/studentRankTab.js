import Chart from 'chart.js/auto';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/sanitize.js';
import { getLeaderboardBundle } from '../../services/rpgService.js';

let rankChartInst = null;

export async function renderStudentRankTab(containerEl, { profile, onSwitchTab = null }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังจัดอันดับหอเกียรติยศ...</p></div>`;

  try {
    const lb = await getLeaderboardBundle(profile.id);
    let activeCat = 'all';

    const buildCard = (title, iconName, color, dataObj, suffix = '', cat = 'all') => {
      const rows = dataObj.top5.length === 0
        ? '<p style="font-size:0.8rem; color:var(--text-muted); text-align:center;">ยังไม่มีข้อมูล</p>'
        : dataObj.top5.map((s, i) => {
            const medalCls = i === 0 ? 'r1' : (i === 1 ? 'r2' : (i === 2 ? 'r3' : 'rn'));
            return `
              <div style="display:flex; align-items:center; gap:10px; padding:7px 0; border-bottom:1px dashed rgba(245,158,11,0.2);">
                <span class="tavern-rank-medal ${medalCls}">${i + 1}</span>
                <div style="flex:1; min-width:0;">
                  <div style="font-weight:600; color:#fff; font-size:0.88rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(s.name)}</div>
                  <div style="font-size:0.71rem; color:var(--text-secondary);">${escapeHtml(s.classLabel)}</div>
                </div>
                <div class="font-num" style="font-weight:700; color:${color}; white-space:nowrap;">${fmt(s.val)}${suffix}</div>
              </div>
            `;
          }).join('');

      return `
        <div class="dungeon-panel tavern-ornate" data-rank-cat="${cat}" style="margin-bottom:0; padding:16px;">
          <h4 style="font-size:0.95rem; color:#fef08a; margin-bottom:10px; display:flex; align-items:center; gap:8px; border-bottom:1px solid rgba(245,158,11,0.28); padding-bottom:8px;">
            <span style="color:${color};">${iconHtml(iconName, 18)}</span> ${title}
          </h4>
          ${rows}
          <div style="margin-top:10px; background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.4); border-radius:10px; padding:8px 12px; display:flex; justify-content:space-between; align-items:center; gap:8px;" class="font-num">
            <span style="font-size:0.8rem; color:#fef08a;">อันดับของคุณ: <b style="color:#fff; font-size:1rem;">#${dataObj.myRank}</b></span>
            <b style="color:#5eead4; white-space:nowrap;">${fmt(dataObj.myVal)}${suffix}</b>
          </div>
        </div>
      `;
    };

    containerEl.innerHTML = `
      <div class="fade-in">
        <!-- แถบเลือกหมวดหมู่ & ปุ่มลัดสลากโชคดี -->
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px;">
          <div class="deck-pill-group">
            <button type="button" class="deck-filter-pill active" data-lb-filter="all">ทั้งหมด (7)</button>
            <button type="button" class="deck-filter-pill" data-lb-filter="money">หมวดการเงิน (3)</button>
            <button type="button" class="deck-filter-pill" data-lb-filter="stat">หมวดค่าพลัง (4)</button>
          </div>
        </div>

        <div class="rank-cards-grid" id="rank-cards-grid">
          ${buildCard('1. เศรษฐีเงินฝากธนาคาร', 'landmark', '#38bdf8', lb.bank, ' MTB', 'money')}
          ${buildCard('2. นักลงทุนมือทอง', 'trending-up', '#ec4899', lb.invest, ' MTB', 'money')}
          ${buildCard('3. มหาเศรษฐี Net Worth', 'gem', '#10b981', lb.netWorth, ' MTB', 'money')}
          ${buildCard('4. อัจฉริยะประจำห้อง (ความรู้)', 'book-open', '#60a5fa', lb.knowledge, '', 'stat')}
          ${buildCard('5. ผู้เปี่ยมสุข (ความสุข)', 'smile', '#fcd34d', lb.happiness, '', 'stat')}
          ${buildCard('6. ผู้ทรงอิทธิพล (เครดิต)', 'briefcase', '#a78bfa', lb.credit, '', 'stat')}
          ${buildCard('7. ลูกรักโชคชะตา (โชค)', 'clover', '#2dd4bf', lb.luck, '', 'stat')}
        </div>

        <!-- การ์ดสลากกาชาโชคดี (ทางลัดสู่หน้าเสี่ยงโชค) -->
        <div class="tavern-lotto-hero tavern-ornate" style="margin-top:16px;">
          <div>
            <b style="color:#fef08a; font-size:1rem; display:flex; align-items:center; gap:6px;">
              ${iconHtml('ticket', 18)} สลากกาชาโชคดี &amp; ไพ่โชคชะตา
            </b>
            <div style="font-size:0.78rem; color:#e9d5ff; margin-top:2px;">เสี่ยงโชคเปิดไพ่ฟรีประจำสัปดาห์ หรือซื้อสลากลุ้นรางวัลใหญ่ ฿80 MTB!</div>
          </div>
          <button type="button" class="btn-tavern-gold" id="btn-rank-go-luck" style="padding:8px 18px; font-size:0.84rem;">
            ${iconHtml('sparkles', 15)} ไปเสี่ยงโชคเลย!
          </button>
        </div>

        <div class="dungeon-panel" style="margin-top:16px;">
          <h4 style="font-size:0.95rem; color:var(--arcane-gold-light); margin-bottom:10px; display:flex; align-items:center; gap:8px;">
            ${iconHtml('line-chart', 18)} ประวัติอันดับพัฒนาการรายสัปดาห์ของคุณ (อันดับ 1 อยู่ด้านบนสุด)
          </h4>
          <div style="height:220px; position:relative;"><canvas id="stuPersonalRankChart"></canvas></div>
        </div>
      </div>
    `;

    refreshIcons();

    containerEl.querySelectorAll('[data-lb-filter]').forEach((btn) => {
      btn.onclick = () => {
        activeCat = btn.dataset.lbFilter;
        containerEl.querySelectorAll('[data-lb-filter]').forEach((b) => b.classList.toggle('active', b.dataset.lbFilter === activeCat));
        containerEl.querySelectorAll('[data-rank-cat]').forEach((card) => {
          card.style.display = (activeCat === 'all' || card.dataset.rankCat === activeCat) ? '' : 'none';
        });
      };
    });

    document.getElementById('btn-rank-go-luck')?.addEventListener('click', () => {
      if (typeof onSwitchTab === 'function') onSwitchTab('luck');
      else document.querySelector('[data-stutab="luck"]')?.click();
    });

    if (lb.rankHistory && lb.rankHistory.length > 0) {
      if (rankChartInst) rankChartInst.destroy();
      rankChartInst = new Chart(document.getElementById('stuPersonalRankChart'), {
        type: 'line',
        data: {
          labels: lb.rankHistory.map((h) => `Week ${h.week_num}`),
          datasets: [{
            label: 'อันดับของคุณ',
            data: lb.rankHistory.map((h) => h.rank_num),
            borderColor: '#f59e0b',
            backgroundColor: 'rgba(245,158,11,0.12)',
            borderWidth: 3,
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
    containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:#ef4444;">Error: ${err.message}</p></div>`;
  }
}