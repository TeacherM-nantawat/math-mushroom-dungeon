import { supabase } from '../../lib/supabaseClient.js';
import { runSpotlightTour, findVisibleElement } from '../../lib/spotlightTour.js';

const REAL_TOUR_PREFIX = 'wcmath_onboard_real_v2_';
const TCG_TOUR_PREFIX = 'wcmath_onboard_tcg_v2_';

function hasSeenOnboarding(profile, key) {
  if (profile?.onboarding_flags && profile.onboarding_flags[key] === true) return true;
  const prefix = key === 'real_v1' ? REAL_TOUR_PREFIX : TCG_TOUR_PREFIX;
  try {
    return localStorage.getItem(`${prefix}${profile?.id}`) === '1';
  } catch (e) {
    return false;
  }
}

async function markOnboardingSeen(profile, key) {
  if (!profile?.id) return;
  const prefix = key === 'real_v1' ? REAL_TOUR_PREFIX : TCG_TOUR_PREFIX;
  try {
    localStorage.setItem(`${prefix}${profile.id}`, '1');
  } catch (e) {}
  profile.onboarding_flags = { ...(profile.onboarding_flags || {}), [key]: true };
  try {
    await supabase.rpc('rpc_mark_onboarding_seen', { p_key: key });
  } catch (e) {}
}

export async function openRealWorldTourModal(profile, showAcademic = true) {
  const safeName = String(profile?.full_name || 'นักผจญภัย').replace(/[<>&"']/g, '');

  // หากกำลังอยู่แท็บอื่น ให้สลับกลับมาหน้าแรกก่อนเพื่อให้แสงส่องตรงจุด
  if (!findVisibleElement('.tavern-stats-radar-grid')) {
    const homeBtn = findVisibleElement('[data-stutab="home"]');
    if (homeBtn) {
      homeBtn.click();
      await new Promise((r) => setTimeout(r, 260));
    }
  }

  return new Promise((resolve) => {
    const steps = [
      {
        selector: null,
        icon: 'sparkles',
        color: '#2dd4bf',
        title: 'ยินดีต้อนรับสู่ห้องเรียนคณิตศาสตร์!',
        bodyHtml: `
          สวัสดี <b>${safeName}</b>! เว็บไซต์นี้จำลองชีวิตและการบริหารเงินด้วย <b>แมตบาท (MTB)</b> ควบคู่กับการเรียนคณิตศาสตร์<br>
          <span style="color:#fcd34d;">เดี๋ยวแสงสีทองจะพาทัวร์ปุ่มสำคัญทีละจุดแบบสั้นๆ นะครับ!</span>
        `
      },
      {
        selector: '.tavern-stats-radar-grid',
        icon: 'activity',
        color: '#38bdf8',
        title: 'ค่าพลัง 5 ด้าน & กราฟโปรไฟล์',
        bodyHtml: `
          ดูค่าสถานะทั้ง 5 ด้าน (<b>พลังงาน, ความรู้, ความสุข, เครดิต, โชค</b>) ได้ตรงนี้<br>
          • <b>พลังงาน</b> ใช้ทำกิจกรรมต่าง ๆ และมี <b>พอยต์อัปเกรด</b> ไว้เพิ่มพลังหรือแลกเป็นเงินสดได้!
        `,
        skipIfMissing: true
      },
      ...(showAcademic ? [{
        selector: '#btn-bento-quests',
        icon: 'scroll-text',
        color: '#f87171',
        title: 'ภารกิจส่งงาน & คะแนนเรียน',
        bodyHtml: `
          แตะตรงนี้เพื่อดูคะแนนสอบ เกรด และถ่ายรูปใบงาน/PDF ส่งจากมือถือได้ทันที (ระบบย่อขนาดรูปให้อัตโนมัติ)
        `,
        skipIfMissing: true
      }] : []),
      {
        selector: '#btn-bento-checkin',
        icon: 'calendar-check',
        color: '#34d399',
        title: 'เช็คอินรายวัน 30 วัน',
        bodyHtml: `
          เข้ามารับของรางวัลฟรีทุกวัน สะสมครบ 30 วันรับแจ็กพอตใหญ่ <b>15,000 MTB + โชค + พอยต์</b>!
        `,
        skipIfMissing: true
      },
      {
        selector: '#btn-bento-town',
        icon: 'building-2',
        color: '#fcd34d',
        title: 'อาชีพ, ธนาคาร, หุ้น & เมืองธุรกิจ',
        bodyHtml: `
          หาเงินได้จากการสมัครงาน เลื่อนขั้น ฝากเงินกินดอกเบี้ย เทรดหุ้น 8 ตัว (พุธ/อาทิตย์) และเปิดธุรกิจรับรายได้ทุก <b>วันศุกร์ 17:00 น.</b>
        `,
        skipIfMissing: true
      },
      {
        selector: '#quick-fab-toggle',
        icon: 'compass',
        color: '#a78bfa',
        title: 'เมนูด่วน (มุมขวาล่าง)',
        bodyHtml: `
          รวมประวัติกิจกรรมย้อนหลัง 3 เดือน, ปุ่มเปิดแสงสอนใช้งานซ้ำ และปุ่มติดตั้งเว็บลงหน้าจอมือถือ
        `,
        skipIfMissing: true
      },
      {
        selector: '[data-stutab="tcg"]',
        icon: 'swords',
        color: '#fcd34d',
        title: 'ประตูสู่ Math World (โลกเกมการ์ด)',
        bodyHtml: `
          เมื่ออยากพักผ่อน กดเข้าโลกเกมการ์ดคณิตศาสตร์ตรงนี้ได้เลย! <b>เล่นชนะรับ +1 ความสุขในโลกจริง</b> (สูงสุดวันละ 2 ครั้ง)
        `,
        nextLabel: 'เข้าใจแล้ว เริ่มใช้งานเลย!',
        skipIfMissing: true
      }
    ];

    runSpotlightTour(steps, {
      onFinish: () => resolve(true),
      onSkip: () => resolve(false)
    });
  });
}

export async function openTcgTourModal({ onStartTutorial = null } = {}) {
  return new Promise((resolve) => {
    const steps = [
      {
        selector: null,
        icon: 'sparkles',
        color: '#fcd34d',
        title: 'ยินดีต้อนรับเข้าสู่ Math World & Math TCG!',
        bodyHtml: `
          โลกเกมการ์ดคณิตศาสตร์ที่ใช้เงิน <b>แมตคอย (MTC)</b><br>
          เดี๋ยวแสงนำทางจะพาดูเมนูหลัก และมี <b>ด่านฝึกหัดพาเล่นจริง (ฟรี 0 Stamina)</b> ให้ลองกดเล่นด้วยครับ!
        `
      },
      {
        selector: '[data-tcgtab="class"]',
        icon: 'shield',
        color: '#fcd34d',
        title: 'ตัวละคร, ค่าพลังลับ, คลาส & 3 สกิล',
        bodyHtml: `
          • เลเวลอัปได้ <b>+3 Stat Points</b> ไว้อัป <code>ATK / DEF / INT / LUK</code> เพื่อค้นพบคลาสและสกิลลับ!<br>
          • เลือกพกสกิลลงดันเจี้ยนได้สูงสุด <b>3 สกิล</b> (ไม่นำไปคิดใน PvP เพื่อความยุติธรรม)
        `,
        skipIfMissing: true
      },
      {
        selector: '#btn-mw-hub-shop',
        icon: 'store',
        color: '#2dd4bf',
        title: 'ร้านค้าไอเทม & เติมเงิน MTC',
        bodyHtml: `
          ซื้อบัตรเปลี่ยนสกิล, ใบสลับคลาส, คัมภีร์รีเซ็ตแต้ม, น้ำยา +Stamina และเครื่องรางล่าบอสได้ตรงนี้ (เติม MTB ➔ MTC ได้ที่มุมบนขวา)
        `,
        skipIfMissing: true
      },
      {
        selector: '[data-tcgtab="tcg_hall"]',
        icon: 'package-open',
        color: '#38bdf8',
        title: 'โถงการ์ด: เปิดซอง · ตลาด · จัดเด็ค 40 ใบ',
        bodyHtml: `
          เปิดซองลุ้นการ์ดแรร์ ซื้อ–ขายการ์ดกับเพื่อน หรือจัดเด็ค <b>Domain 1 ใบ + การ์ดหลัก 40 ใบ</b>
        `,
        skipIfMissing: true
      },
      {
        selector: '[data-tcgtab="dungeon"]',
        icon: 'castle',
        color: '#c084fc',
        title: 'Story (ดันเจี้ยน PvE) & ด่านฝึกหัดพาเล่นจริง',
        bodyHtml: `
          พร้อมลองลงสนามจริงไหม? กดปุ่ม <b>"ลองเล่นด่านฝึกหัด!"</b> ด้านล่าง ระบบจะเปิดแสงจับมือพาเล่นทีละขั้นตอนแบบฟรี ๆ เลย!
        `,
        nextLabel: 'ไว้เล่นเองทีหลัง',
        extraBtn: typeof onStartTutorial === 'function' ? {
          label: 'ลองเล่นด่านฝึกหัด (พาเล่นจริง!)',
          className: 'btn-gold',
          onClick: () => onStartTutorial()
        } : null,
        skipIfMissing: true
      }
    ];

    runSpotlightTour(steps, {
      onFinish: () => resolve(true),
      onSkip: () => resolve(false)
    });
  });
}

export async function maybeShowRealWorldOnboarding(profile, showAcademic = true) {
  if (!profile?.id) return;
  if (hasSeenOnboarding(profile, 'real_v1')) return;
  await markOnboardingSeen(profile, 'real_v1');
  await openRealWorldTourModal(profile, showAcademic);
}

export async function maybeShowTcgOnboarding(profile, opts = {}) {
  if (!profile?.id) return;
  if (hasSeenOnboarding(profile, 'tcg_v1')) return;
  await markOnboardingSeen(profile, 'tcg_v1');
  await openTcgTourModal(opts);
}