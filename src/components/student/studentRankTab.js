import Chart from 'chart.js/auto';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/sanitize.js';
import { getLeaderboardBundle } from '../../services/rpgService.js';

let rankChartInst = null;

export async function renderStudentRankTab(containerEl, { profile }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  containerEl.innerHTML = `<div class="dungeon-panel"><p style="color:var(--text-secondary);">กำลังจัดอันดับหอเกียรติยศ...</p></div>`;

  try {
    const lb = await getLeaderboardBundle(profile.id);

    const buildCard = (title, iconName, color, dataObj, suffix = '') => {
      const rows = dataObj.top5.length === 0
        ? '<p style="font-size:0.8rem; color:var(--text-muted); text-align:center;">ยังไม่มีข้อมูล</p>'
        : dataObj.top5.map((s, i) => `
            <div style="display:flex; align-items:center; gap:10px; padding:8px 0; border-bottom:1px dashed var(--border-subtle);">
              <div class="font-num" style="width:28px; text-align:center; font-weight:700; color:${i === 0 ? '#fcd34d' : (i === 1 ? '#cbd5e1' : (i === 2 ? '#d97706' : '#64748b'))};">
                #${i + 1}
              </div>
              <div style="flex:1; min-width:0;">
                <div style="font-weight:600; color:#fff; font-size:0.88rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(s.name)}</div>
                <div style="font-size:0.72rem; color:var(--text-secondary);">${escapeHtml(s.classLabel)}</div>
              </div>
              <div class="font-num" style="font-weight:700; color:${color}; white-space:nowrap;">${fmt(s.val)}${suffix}</div>
            </div>
          `).join('');

      return `
        <div class="dungeon-panel" style="margin-bottom:14px; padding:16px;">
          <h4 style="font-size:0.95rem; color:#fff; margin-bottom:10px; display:flex; align-items:center; gap:8px; border-bottom:1px solid var(--border-subtle); padding-bottom:8px;">
            <span style="color:${color};">${iconHtml(iconName, 18)}</span> ${title}
          </h4>
          ${rows}
          <div style="margin-top:10px; background:rgba(45,212,191,0.1); border:1px solid var(--border-arcane); border-radius:10px; padding:8px 12px; display:flex; justify-content:space-between; align-items:center; gap:8px;" class="font-num">
            <span style="font-size:0.8rem;">อันดับของคุณ: <b style="color:var(--spore-cyan); font-size:1rem;">#${dataObj.myRank}</b></span>
            <b style="color:#fff; white-space:nowrap;">${fmt(dataObj.myVal)}${suffix}</b>
          </div>
        </div>
      `;
    };

    containerEl.innerHTML = `
      <div class="fade-in">
        <div class="rank-cards-grid">
          ${buildCard('1. เศรษฐีเงินฝากธนาคาร', 'landmark', '#38bdf8', lb.bank, ' MTB')}
          ${buildCard('2. นักลงทุนมือทอง', 'trending-up', '#ec4899', lb.invest, ' MTB')}
          ${buildCard('3. มหาเศรษฐีความมั่งคั่งสุทธิ (Net Worth)', 'gem', '#10b981', lb.netWorth, ' MTB')}
          ${buildCard('4. อัจฉริยะประจำห้อง (ความรู้)', 'brain', '#60a5fa', lb.knowledge)}
          ${buildCard('5. ผู้เปี่ยมสุข (ความสุข)', 'smile', '#fcd34d', lb.happiness)}
          ${buildCard('6. ผู้ทรงอิทธิพล (เครดิต)', 'briefcase', '#a78bfa', lb.credit)}
          ${buildCard('7. ลูกรักโชคชะตา (โชค)', 'clover', '#2dd4bf', lb.luck)}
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