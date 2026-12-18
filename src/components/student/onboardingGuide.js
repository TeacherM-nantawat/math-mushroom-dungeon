import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { playSfx } from '../../lib/soundFx.js';

const REAL_TOUR_PREFIX = 'wcmath_onboard_real_v1_';
const TCG_TOUR_PREFIX = 'wcmath_onboard_tcg_v1_';

function runStepModal({ title, steps }) {
  let idx = 0;

  const renderStepHtml = () => {
    const s = steps[idx];
    const dots = steps.map((_, i) =>
      `<span style="width:${i === idx ? '22px' : '8px'}; height:8px; border-radius:999px; background:${i === idx ? '#2dd4bf' : 'rgba(148,163,184,0.3)'}; transition:0.25s;"></span>`
    ).join('');

    return `
      <div style="text-align:left; font-size:0.84rem; line-height:1.6;">
        <div style="display:flex; align-items:center; gap:12px; background:rgba(7,10,16,0.75); border:1px solid ${s.color || 'var(--border-arcane)'}; border-radius:14px; padding:12px 14px; margin-bottom:12px;">
          <div style="width:46px; height:46px; border-radius:12px; background:${s.bg || 'rgba(45,212,191,0.16)'}; color:${s.color || '#2dd4bf'}; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
            ${iconHtml(s.icon || 'compass', 24)}
          </div>
          <div>
            <div class="font-num" style="font-size:0.7rem; color:${s.color || '#2dd4bf'}; font-weight:700;">ขั้นตอนที่ ${idx + 1} / ${steps.length}</div>
            <b style="font-size:1rem; color:#fff;">${s.heading}</b>
          </div>
        </div>

        <div style="background:rgba(15,22,35,0.7); border:1px solid var(--border-subtle); border-radius:12px; padding:12px 14px; color:#e2e8f0; min-height:110px;">
          ${s.bodyHtml}
        </div>

        <div style="display:flex; justify-content:center; gap:6px; margin:14px 0 10px;">${dots}</div>

        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn-ghost" id="ob-prev-btn" style="padding:7px 14px; font-size:0.8rem;" ${idx === 0 ? 'disabled' : ''}>
            ${iconHtml('arrow-left', 14)} ย้อนกลับ
          </button>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn-ghost" id="ob-skip-btn" style="padding:7px 12px; font-size:0.78rem;">ข้าม</button>
            <button type="button" class="${idx === steps.length - 1 ? 'btn-gold' : 'btn-arcane'}" id="ob-next-btn" style="padding:8px 18px; font-size:0.82rem;">
              ${idx === steps.length - 1 ? `${iconHtml('check', 15)} เข้าใจแล้ว เริ่มลุย!` : `ถัดไป ${iconHtml('arrow-right', 14)}`}
            </button>
          </div>
        </div>
      </div>
    `;
  };

  return Swal.fire({
    title,
    width: 'min(94vw, 560px)',
    html: `<div id="ob-tour-root">${renderStepHtml()}</div>`,
    showConfirmButton: false,
    allowOutsideClick: true,
    didOpen: () => {
      const root = document.getElementById('ob-tour-root');
      const bindStepBtns = () => {
        refreshIcons();
        document.getElementById('ob-prev-btn').onclick = () => {
          if (idx > 0) {
            idx--;
            playSfx('click');
            root.innerHTML = renderStepHtml();
            bindStepBtns();
          }
        };
        document.getElementById('ob-skip-btn').onclick = () => Swal.close();
        document.getElementById('ob-next-btn').onclick = () => {
          playSfx('click');
          if (idx < steps.length - 1) {
            idx++;
            root.innerHTML = renderStepHtml();
            bindStepBtns();
          } else {
            Swal.close();
          }
        };
      };
      bindStepBtns();
    }
  });
}

export async function openRealWorldTourModal(profile, showAcademic = true) {
  const steps = [
    {
      icon: 'sparkles',
      color: '#2dd4bf',
      bg: 'rgba(45,212,191,0.16)',
      heading: 'ยินดีต้อนรับสู่ Math Mushroom Dungeon!',
      bodyHtml: `
        <p style="margin-bottom:6px;">สวัสดี <b>${String(profile?.full_name || 'นักผจญภัย').replace(/[<>&"']/g, '')}</b>! ในโลกนี้คุณจะได้บริหารชีวิตและการเงินด้วยสกุลเงิน <b>แมตบาท (MTB)</b> ควบคู่กับการเรียนคณิตศาสตร์</p>
        <ul style="padding-left:18px; color:#cbd5e1; font-size:0.8rem;">
          <li><b>5 ค่าสถานะ:</b> พลังงาน (ใช้ทำกิจกรรม), ความรู้, ความสุข, เครดิต, โชค</li>
          <li><b>พอยต์อัปเกรด:</b> ใช้เพิ่มค่าสถานะ หรือแลกเป็นเงินสดได้ (1 พอยต์ = 1,000 MTB)</li>
          <li><b>แถบข่าวสารหน้าแรก:</b> แตะเพื่อดูประกาศจากครู เหตุการณ์โลก และราคาหุ้น 8 ตัว</li>
        </ul>
      `
    },
    ...(showAcademic ? [{
      icon: 'graduation-cap',
      color: '#38bdf8',
      bg: 'rgba(56,189,248,0.16)',
      heading: 'แท็บผลการเรียน & การส่งงาน',
      bodyHtml: `
        <p style="margin-bottom:6px;">ตรวจสอบคะแนนกลางภาค ปลายภาค คะแนนพิเศษ และเกรดปัจจุบันได้แบบเรียลไทม์</p>
        <ul style="padding-left:18px; color:#cbd5e1; font-size:0.8rem;">
          <li>อัปโหลดรูปถ่ายใบงานหรือ PDF จากมือถือได้ทันที (ระบบย่อขนาดให้อัตโนมัติ)</li>
          <li>หากต้องการฟื้นฟูสถานะหรือหาพอยต์เพิ่ม ให้ส่ง <b>งานพิเศษ</b> ผ่านปุ่มเมนูด่วนมุมขวาล่าง!</li>
        </ul>
      `
    }] : []),
    {
      icon: 'landmark',
      color: '#fcd34d',
      bg: 'rgba(245,158,11,0.16)',
      heading: 'สายอาชีพ, ธนาคาร, หุ้น & เมืองธุรกิจ',
      bodyHtml: `
        <ul style="padding-left:18px; color:#cbd5e1; font-size:0.8rem;">
          <li><b>สายอาชีพ:</b> สมัครงานและหมุนวงล้อเลื่อนขั้น (ค่าโชคช่วยเพิ่ม % สำเร็จ)</li>
          <li><b>ธนาคาร:</b> ออมทรัพย์ 1.5%/wk, ฝากประจำ 4%/wk, โอนเงิน และกู้เงิน (ต้องมีเพื่อนค้ำ)</li>
          <li><b>หุ้น 8 ตัว & เมืองธุรกิจ:</b> ราคาหุ้นปรับทุก <b>พุธ & อาทิตย์</b>, และเดินบนแผนที่เมืองซื้อธุรกิจรับรายได้ทุก <b>วันศุกร์ 17:00 น.</b></li>
        </ul>
      `
    },
    {
      icon: 'gamepad-2',
      color: '#a78bfa',
      bg: 'rgba(139,92,246,0.18)',
      heading: 'เมนูด่วน (FAB) & ประตูสู่ Math World',
      bodyHtml: `
        <ul style="padding-left:18px; color:#cbd5e1; font-size:0.8rem;">
          <li><b>ปุ่มประกายวิบวับมุมขวาล่าง:</b> รวมเมนูด่วน เช็คอินรายวัน 30 วัน, ร้านค้าสหกรณ์, งานพิเศษ, ประวัติ และคู่มือ</li>
          <li><b>แท็บ Math World:</b> โลกเกมการ์ดคณิตศาสตร์ เล่นคลายเครียด ชนะรับ <b>+1 ความสุขในโลกจริง</b> (วันละ 2 ครั้ง)</li>
          <li><b>ปุ่มเปิด/ปิดเสียง:</b> อยู่บนแถบด้านบน สามารถเปิด–ปิดเสียงเอฟเฟกต์ได้ตลอดเวลา</li>
        </ul>
      `
    }
  ];

  await runStepModal({ title: 'คู่มือเริ่มต้นใช้งาน (Quick Tour)', steps });
}

export async function openTcgTourModal() {
  const steps = [
    {
      icon: 'coins',
      color: '#fcd34d',
      bg: 'rgba(245,158,11,0.18)',
      heading: 'ก้าวที่ 1: สกุลเงิน MTC & เลือกคลาสตัวละคร',
      bodyHtml: `
        <ul style="padding-left:18px; color:#cbd5e1; font-size:0.8rem;">
          <li><b>แมตคอย (MTC):</b> เงินที่ใช้ใน Math World สามารถเติมจากเงินสดโลกจริง (MTB ➔ MTC) ได้ โดยมีกฎกันล้มละลาย (ต้องเหลือติดตัว ≥ 500 MTB)</li>
          <li><b>คลาสตัวละคร:</b> เลือก Tier 1 ฟรีครั้งแรก! มีผลเฉพาะในดันเจี้ยน PvE และร้านค้า <i>(ใน PvP ใช้เด็คสู้กันตรงๆ ไม่มีผลคลาส)</i></li>
        </ul>
      `
    },
    {
      icon: 'layers',
      color: '#2dd4bf',
      bg: 'rgba(45,212,191,0.16)',
      heading: 'ก้าวที่ 2: รับ Starter Deck & จัดเด็ค 40 ใบ',
      bodyHtml: `
        <ul style="padding-left:18px; color:#cbd5e1; font-size:0.8rem;">
          <li>เข้าเมนู <b>Math TCG</b> แล้วกดรับ <b>Starter Deck ฟรี</b> (เลือกสี เหลือง / แดง / น้ำเงิน)</li>
          <li>1 เด็คประกอบด้วย <b>Domain Character 1 ใบ</b> + <b>Main Deck 40 ใบ</b> (ชื่อเดียวกันใส่ได้สูงสุด 3 ใบ และสีต้องตรงกับ Domain)</li>
          <li>เปิดซองเพิ่มได้ในเมนูสุ่มซองการ์ด หรือซื้อ–ขายกับเพื่อนในตลาดการ์ด (MTC)</li>
        </ul>
      `
    },
    {
      icon: 'swords',
      color: '#38bdf8',
      bg: 'rgba(56,189,248,0.16)',
      heading: 'ก้าวที่ 3: ลำดับการเล่นใน 1 เทิร์น (Battle Flow)',
      bodyHtml: `
        <ol style="padding-left:18px; color:#cbd5e1; font-size:0.8rem;">
          <li><b>Draw Phase:</b> <u>แตะที่กองเด็คด้านซ้าย</u> เพื่อจั่วการ์ดเข้ามือ</li>
          <li><b>Main Phase:</b> แตะการ์ดที่มีกรอบสว่างเพื่ออัญเชิญ Unit / Field / Spell ตาม Mana ที่มี</li>
          <li><b>Battle Phase:</b> กดปุ่มเข้า Battle แล้วแตะ Unit ที่มีป้าย <b>โจมตี</b> จากนั้นจิ้มเป้าหมายฝั่งตรงข้าม <i>(รอบที่ 1 คนเริ่มก่อนยังตีไม่ได้)</i></li>
          <li><b>เวท Instant (สีม่วง):</b> ถ้าเก็บ Mana ไว้ จะร่ายสวนกลับในเทิร์นคู่ต่อสู้ได้ทันที!</li>
        </ol>
      `
    },
    {
      icon: 'trophy',
      color: '#c084fc',
      bg: 'rgba(168,85,247,0.18)',
      heading: 'ก้าวที่ 4: เงื่อนไขชนะ 2 แบบ & รางวัล',
      bodyHtml: `
        <ul style="padding-left:18px; color:#cbd5e1; font-size:0.8rem;">
          <li><b>Combat Victory:</b> ลด HP ของบอสหรือ Domain คู่แข่งให้เหลือ 0</li>
          <li><b>Domain Victory:</b> ทำตามเงื่อนไขเฉพาะตัวละคร Domain จนสะสมครบ <b>10 Domain Marks</b> ชนะทันที!</li>
          <li>ลงดันเจี้ยนใช้ <b>4 Stamina</b> (รีเซ็ต 20/20 ทุกวัน) — เล่นชนะได้ MTC, EXP, การ์ดดรอป และ <b>+1 ความสุขโลกจริง</b>!</li>
        </ul>
      `
    }
  ];

  await runStepModal({ title: 'สอนวิธีเล่น Math World & Math TCG', steps });
}

export async function maybeShowRealWorldOnboarding(profile, showAcademic = true) {
  if (!profile?.id) return;
  const key = `${REAL_TOUR_PREFIX}${profile.id}`;
  try {
    if (localStorage.getItem(key) === '1') return;
    localStorage.setItem(key, '1');
  } catch (e) {}
  await openRealWorldTourModal(profile, showAcademic);
}

export async function maybeShowTcgOnboarding(profile) {
  if (!profile?.id) return;
  const key = `${TCG_TOUR_PREFIX}${profile.id}`;
  try {
    if (localStorage.getItem(key) === '1') return;
    localStorage.setItem(key, '1');
  } catch (e) {}
  await openTcgTourModal();
}