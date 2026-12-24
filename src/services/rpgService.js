import { supabase } from '../lib/supabaseClient.js';
import { uploadFileToDrive } from '../lib/gasBridge.js';

export async function checkAutoSchedules() {
  try {
    await supabase.rpc('rpc_check_auto_schedules');
  } catch (e) {
    console.warn('Auto schedule check skipped:', e.message);
  }
  try {
    await supabase.rpc('rpc_tcg_pvp_cleanup_idle_rooms', {
      p_wait_minutes: 15,
      p_play_minutes: 25
    });
  } catch (e) {}
}

export async function getStudentDashboardBundle(userId) {
  const [rpgRes, scoreRes, settingsRes, newsRes, checkinRes, eventsRes, stocksRes] = await Promise.all([
    supabase.from('student_rpg_stats').select('*').eq('user_id', userId).single(),
    supabase.from('academic_scores').select('*').eq('user_id', userId).single(),
    supabase.from('system_settings').select('*').eq('id', 1).single(),
    supabase.from('news_ticker').select('*').eq('is_active', true).order('created_at', { ascending: false }),
    supabase.from('daily_checkins').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('global_events').select('*').eq('is_used', true).order('used_at', { ascending: false }).limit(5),
    supabase.from('stocks').select('*').order('market_type', { ascending: true }).order('symbol', { ascending: true })
  ]);

  return {
    rpg: rpgRes.data || {},
    scores: scoreRes.data || {},
    settings: settingsRes.data || { current_week: 1, welfare_fund: 0, welfare_goal: 500000 },
    news: newsRes.data || [],
    latestEvents: eventsRes.data || [],
    stocks: stocksRes.data || [],
    checkin: checkinRes.data || { current_day: 0, last_checkin_date: null }
  };
}

export async function uploadStudentProfilePic(userId, memberId, base64Data, mimeType) {
  const driveRes = await uploadFileToDrive({
    base64Data,
    fileName: `${memberId}_profile`,
    mimeType,
    folderType: 'profile'
  });

  const { error } = await supabase
    .from('profiles')
    .update({ profile_pic_url: driveRes.directImageUrl, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw error;
  return driveRes.directImageUrl;
}

export async function upgradeStats(payload) {
  const { data, error } = await supabase.rpc('rpc_upgrade_stats', {
    p_e: payload.energy || 0,
    p_k: payload.knowledge || 0,
    p_h: payload.happiness || 0,
    p_c: payload.credit || 0,
    p_l: payload.luck || 0,
    p_money_pts: payload.moneyPts || 0
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function healNegativeStats() {
  const { data, error } = await supabase.rpc('rpc_heal_negative_stats');
  if (error) throw new Error(error.message);
  return data;
}

export async function syncAndEquipTitle(equipTitle = null) {
  const { data, error } = await supabase.rpc('rpc_sync_and_equip_title', {
    p_equip_title: equipTitle
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

// --- ระบบส่งงาน (ไฟล์เก็บลง Google Drive + บันทึกลิงก์และสถานะใน Supabase) ---
export async function getAssignmentsForStudent(userId, className) {
  const [assignRes, subRes] = await Promise.all([
    supabase.from('assignments').select('*').eq('class_name', className).order('created_at', { ascending: true }),
    supabase.from('assignment_submissions').select('*').eq('user_id', userId).eq('is_special', false).order('submitted_at', { ascending: false })
  ]);

  const assignments = assignRes.data || [];
  const subs = subRes.data || [];

  const missing = [];
  const pending = [];
  const passed = [];

  assignments.forEach((a) => {
    const myLatest = subs.find((s) => s.assignment_id === a.id);
    const status = myLatest ? myLatest.status : 'ยังไม่ส่ง';
    const item = {
      id: a.id,
      code: a.code,
      title: a.title,
      status,
      comment: myLatest?.comment || '',
      fileUrl: myLatest?.file_url || ''
    };
    if (status === 'ผ่านแล้ว') passed.push(item);
    else if (status === 'รอตรวจ') pending.push(item);
    else missing.push(item);
  });

  return { missing, pending, passed };
}

export async function getSpecialSubmissions(userId) {
  const { data, error } = await supabase
    .from('assignment_submissions')
    .select('*')
    .eq('user_id', userId)
    .eq('is_special', true)
    .order('submitted_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function submitAssignmentToDriveAndDb({ userId, memberId, assignmentId, taskCode, fileName, mimeType, base64Data, isSpecial = false }) {
  const driveRes = await uploadFileToDrive({
    base64Data,
    fileName: `${memberId}_${isSpecial ? 'SPECIAL' : taskCode}_${fileName}`,
    mimeType,
    folderType: isSpecial ? 'special' : 'work'
  });

  const { error } = await supabase.from('assignment_submissions').insert({
    assignment_id: isSpecial ? null : assignmentId,
    user_id: userId,
    is_special: isSpecial,
    file_url: driveRes.fileUrl,
    drive_file_id: driveRes.fileId,
    status: 'รอตรวจ'
  });
  if (error) throw error;
  return driveRes.fileUrl;
}

// --- ระบบสายอาชีพ ---
export async function getAllCareers() {
  const { data, error } = await supabase.from('careers').select('*').order('code', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function executeCareerAction(type, careerCode, pensionPct = 0) {
  const { data, error } = await supabase.rpc('rpc_career_action', {
    p_type: type,
    p_career_code: careerCode,
    p_pension_pct: pensionPct
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

// --- ร้านค้าสหกรณ์ ---
export async function getShopBundle(userId) {
  const [itemsRes, purchRes] = await Promise.all([
    supabase.from('shop_items').select('*').eq('is_open', true).order('price', { ascending: true }),
    supabase.from('shop_purchases').select('item_code, qty').eq('user_id', userId)
  ]);

  const boughtMap = {};
  (purchRes.data || []).forEach((p) => {
    boughtMap[p.item_code] = (boughtMap[p.item_code] || 0) + Number(p.qty || 0);
  });

  return (itemsRes.data || []).map((item) => {
    const bought = boughtMap[item.code] || 0;
    return { ...item, bought, remains: Math.max(0, item.max_qty - bought) };
  });
}

export async function buyShopItem(code, qty) {
  const { data, error } = await supabase.rpc('rpc_buy_shop_item', { p_code: code, p_qty: qty });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

// --- เช็คอิน / คู่มือ / ประวัติ ---
export async function performDailyCheckin() {
  const { data, error } = await supabase.rpc('rpc_daily_checkin');
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function buyStudentManual() {
  const { data, error } = await supabase.rpc('rpc_buy_manual');
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function getActivityLogs(userId) {
  const cutoffDate = new Date();
  cutoffDate.setMonth(cutoffDate.getMonth() - 3);
  const cutoffIso = cutoffDate.toISOString();

  // ลบประวัติที่เก่ากว่า 3 เดือนออกจากฐานข้อมูลเพื่อประหยัดแถว
  try {
    await supabase
      .from('activity_logs')
      .delete()
      .eq('user_id', userId)
      .lt('created_at', cutoffIso);
  } catch (e) {
    // ข้ามหากสิทธิ์ RLS ไม่เปิดให้ลบจากฝั่งไคลเอนต์
  }

  const [logsRes, shopRes, fateRes, eventsRes] = await Promise.all([
    supabase
      .from('activity_logs')
      .select('*')
      .eq('user_id', userId)
      .gte('created_at', cutoffIso)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase.from('shop_items').select('code, name, price, stat_energy, stat_knowledge, stat_happiness, stat_credit, special_effect'),
    supabase.from('fate_cards').select('name, energy, knowledge, happiness, credit, luck'),
    supabase.from('global_events').select('title, energy, knowledge, happiness, credit, luck')
  ]);

  if (logsRes.error) throw logsRes.error;
  const rawLogs = logsRes.data || [];
  const shopItems = [...(shopRes.data || [])].sort((a, b) => String(b.name || '').length - String(a.name || '').length);
  const fateCards = [...(fateRes.data || [])].sort((a, b) => String(b.name || '').length - String(a.name || '').length);
  const globalEvents = [...(eventsRes.data || [])].sort((a, b) => String(b.title || '').length - String(a.title || '').length);

  // เช็กว่าฐานข้อมูลมีแถวพลังงานหรือสถานะนี้อยู่แล้วในช่วงเวลาใกล้เคียงกันหรือไม่ (กันซ้ำ)
  const hasNearbyNative = (tsMs, kindKey) => rawLogs.some((r) => {
    const rMs = new Date(r.created_at).getTime();
    if (Math.abs(rMs - tsMs) > 10000) return false;
    const c = String(r.category || '').toLowerCase();
    if (kindKey === 'energy') return c.includes('พลังงาน') || c.includes('energy');
    if (kindKey === 'stat') {
      return c.includes('ความรู้') || c.includes('ความสุข') || c.includes('ความน่าเชื่อถือ') ||
        c.includes('เครดิต') || c.includes('โชค') || c.includes('สถานะ') || c.includes('สเตตัส') || c.includes('พอยต์');
    }
    return c.includes(kindKey);
  });

  const enriched = [];
  const pushStat = (base, suffix, category, amount, forcedType) => {
    const val = Number(amount || 0);
    if (!val) return;
    enriched.push({
      ...base,
      id: `${base.id || base.created_at}_${suffix}`,
      category,
      amount: val,
      _forcedType: forcedType
    });
  };

  rawLogs.forEach((l) => {
    enriched.push(l);

    const cat = String(l.category || '').toLowerCase();
    const det = String(l.detail || '');
    const detLow = det.toLowerCase();
    const tsMs = new Date(l.created_at).getTime();

    // ข้ามแถวที่เป็นพลังงานหรือสถานะ RPG แท้อยู่แล้ว
    if (cat.includes('พลังงาน') || cat.includes('energy') ||
        cat.includes('ความรู้') || cat.includes('ความสุข') ||
        cat.includes('ความน่าเชื่อถือ') || cat.includes('เครดิต') || cat.includes('โชค')) {
      return;
    }

    const skipEnergy = hasNearbyNative(tsMs, 'energy');
    const skipStat = hasNearbyNative(tsMs, 'stat');
    let handledByCatalog = false;

    // 1) ซื้อสินค้าจากร้านค้าสหกรณ์ (เช่น พลังงาน x10, ความสุข ฯลฯ)
    const isShopPurchase =
      cat.includes('ร้านค้า') || cat.includes('สหกรณ์') || cat.includes('สินค้า') ||
      (detLow.includes('ซื้อ') && !detLow.includes('หุ้น') && !detLow.includes('สลาก') &&
       !detLow.includes('ธุรกิจ') && !detLow.includes('การ์ด') && !detLow.includes('คู่มือ'));

    if (isShopPurchase) {
      const matchedItem = shopItems.find(
        (it) => detLow.includes(String(it.name || '').toLowerCase()) ||
                (it.code && detLow.includes(String(it.code).toLowerCase()))
      );
      if (matchedItem) {
        handledByCatalog = true;
        const cleanDet = detLow.replace(String(matchedItem.name || '').toLowerCase(), '').trim();
        const qtyMatch = cleanDet.match(/(?:x|×|\*)\s*(\d+)|(\d+)\s*(?:ชิ้น|อัน|ขวด|ใบ|ครั้ง)/i);
        let qty = qtyMatch ? Number(qtyMatch[1] || qtyMatch[2]) : 0;
        if (!qty && Number(matchedItem.price) > 0 && Math.abs(Number(l.amount || 0)) >= Number(matchedItem.price)) {
          qty = Math.max(1, Math.round(Math.abs(Number(l.amount)) / Number(matchedItem.price)));
        }
        if (!qty) qty = 1;

        if (!skipEnergy) pushStat(l, 'shop_e', 'พลังงาน', Number(matchedItem.stat_energy || 0) * qty, 'energy');
        if (!skipStat) {
          pushStat(l, 'shop_k', 'ความรู้', Number(matchedItem.stat_knowledge || 0) * qty, 'stat');
          pushStat(l, 'shop_h', 'ความสุข', Number(matchedItem.stat_happiness || 0) * qty, 'stat');
          pushStat(l, 'shop_c', 'ความน่าเชื่อถือ', Number(matchedItem.stat_credit || 0) * qty, 'stat');
        }
      }
    }

    // 2) เปิดไพ่โชคชะตา
    if (!handledByCatalog && detLow.includes('ไพ่โชคชะตา')) {
      const matchedCard = fateCards.find((fc) => detLow.includes(String(fc.name || '').toLowerCase()));
      if (matchedCard) {
        handledByCatalog = true;
        if (!skipEnergy) pushStat(l, 'fate_e', 'พลังงาน', matchedCard.energy, 'energy');
        if (!skipStat) {
          pushStat(l, 'fate_k', 'ความรู้', matchedCard.knowledge, 'stat');
          pushStat(l, 'fate_h', 'ความสุข', matchedCard.happiness, 'stat');
          pushStat(l, 'fate_c', 'ความน่าเชื่อถือ', matchedCard.credit, 'stat');
          pushStat(l, 'fate_l', 'โชค', matchedCard.luck, 'stat');
        }
      }
    }

    // 3) เหตุการณ์โลก
    if (!handledByCatalog && (detLow.includes('เหตุการณ์โลก') || cat.includes('เหตุการณ์'))) {
      const matchedEv = globalEvents.find((ev) => detLow.includes(String(ev.title || '').toLowerCase()));
      if (matchedEv) {
        handledByCatalog = true;
        if (!skipEnergy) pushStat(l, 'ev_e', 'พลังงาน', matchedEv.energy, 'energy');
        if (!skipStat) {
          pushStat(l, 'ev_k', 'ความรู้', matchedEv.knowledge, 'stat');
          pushStat(l, 'ev_h', 'ความสุข', matchedEv.happiness, 'stat');
          pushStat(l, 'ev_c', 'ความน่าเชื่อถือ', matchedEv.credit, 'stat');
          pushStat(l, 'ev_l', 'โชค', matchedEv.luck, 'stat');
        }
      }
    }

    // 4) ดึงค่าพลังงานและสเตตัสจากข้อความรายละเอียด (เช่น อัปเกรดสถานะ, เช็คอิน, ครูมอบให้)
    if (!handledByCatalog) {
      const statPatterns = [
        { key: 'e', catName: 'พลังงาน', type: 'energy', skip: skipEnergy, re: /พลังงาน\s*[:=]?\s*([+-]?\d+)/i },
        { key: 'k', catName: 'ความรู้', type: 'stat', skip: skipStat, re: /ความรู้\s*[:=]?\s*([+-]?\d+)/i },
        { key: 'h', catName: 'ความสุข', type: 'stat', skip: skipStat, re: /ความสุข\s*[:=]?\s*([+-]?\d+)/i },
        { key: 'c', catName: 'ความน่าเชื่อถือ', type: 'stat', skip: skipStat, re: /(?:ความน่าเชื่อถือ|เครดิต)\s*[:=]?\s*([+-]?\d+)/i },
        { key: 'l', catName: 'โชค', type: 'stat', skip: skipStat, re: /โชค\s*[:=]?\s*([+-]?\d+)/i }
      ];
      let foundFromText = false;
      statPatterns.forEach((sp) => {
        if (sp.skip) return;
        const m = det.match(sp.re);
        if (m && Number(m[1]) !== 0) {
          foundFromText = true;
          pushStat(l, `txt_${sp.key}`, sp.catName, Number(m[1]), sp.type);
        }
      });

      // 5) ค่าพลังงานมาตรฐานของธุรกรรมธนาคาร / หุ้น / ธุรกิจ / สลาก (ถ้ายังไม่มีแถวพลังงานแยก)
      if (!foundFromText && !skipEnergy) {
        if (detLow.includes('ฝากเงิน') || detLow.includes('ถอนเงิน') || detLow.includes('ชำระหนี้')) {
          pushStat(l, 'tx_e', 'พลังงาน', -1, 'energy');
        } else if (detLow.includes('โอนเงิน') && Number(l.amount || 0) < 0) {
          pushStat(l, 'tx_e', 'พลังงาน', -2, 'energy');
        } else if (detLow.includes('กู้เงิน') && Number(l.amount || 0) > 0) {
          pushStat(l, 'tx_e', 'พลังงาน', -3, 'energy');
        } else if (detLow.includes('ซื้อหุ้น') || detLow.includes('ขายหุ้น')) {
          pushStat(l, 'tx_e', 'พลังงาน', -2, 'energy');
        } else if (detLow.includes('ซื้อสลาก')) {
          const m = detLow.match(/(\d+)\s*ใบ/);
          const tQty = m ? Number(m[1]) : Math.max(1, Math.round(Math.abs(Number(l.amount || 0)) / 80));
          pushStat(l, 'tx_e', 'พลังงาน', tQty > 3 ? -3 : -1, 'energy');
        } else if (detLow.includes('ลงทุนธุรกิจ') || detLow.includes('เปิดธุรกิจ') || detLow.includes('ซื้อธุรกิจ')) {
          const m = detLow.match(/(\d+)\s*สาขา/);
          const bQty = m ? Number(m[1]) : 1;
          pushStat(l, 'tx_e', 'พลังงาน', -3 * bQty, 'energy');
        } else if (detLow.includes('เซ้งกิจการ') || detLow.includes('เซ้งธุรกิจ')) {
          const m = detLow.match(/(\d+)\s*สาขา/);
          const bQty = m ? Number(m[1]) : 1;
          pushStat(l, 'tx_e', 'พลังงาน', -1 * bQty, 'energy');
        }
      }
    }
  });

  enriched.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return enriched;
}

// --- กระดานจัดอันดับ Top 5 + กราฟอันดับส่วนตัว (รองรับดูรวม & แยกตามระดับชั้น) ---
export async function getLeaderboardBundle(className = 'all') {
  const cleanClass = String(className || 'all').trim() || 'all';
  const { data, error } = await supabase.rpc('rpc_get_leaderboard', { p_class_name: cleanClass });
  if (error) {
    if (cleanClass === 'all') {
      const fb = await supabase.rpc('rpc_get_leaderboard');
      if (!fb.error && fb.data?.status === 'success') return fb.data;
    }
    throw new Error(error.message);
  }
  if (data?.status !== 'success') throw new Error(data?.message || 'โหลดอันดับไม่สำเร็จ');
  return data;
}

// --- การแจ้งเตือน Real-time & ประวัติภาคเรียนเก่า ---
export async function getUserNotifications(userId) {
  const { data, error } = await supabase
    .from('user_notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) return [];
  return data || [];
}

export async function markNotificationsRead(ids = null) {
  try {
    await supabase.rpc('rpc_mark_notifications_read', { p_ids: ids });
  } catch (e) {}
}

export async function getMyAcademicArchives() {
  const { data, error } = await supabase.rpc('rpc_get_my_archives');
  if (error) throw new Error(error.message);
  return data?.archives || [];
}

// --- V1.1.0: แคมเปญเช็คอิน 7 วัน & กระเป๋าเก็บของ (บนปุ่มลอยรูปดาว) ---
export async function getStudentFabState() {
  const { data, error } = await supabase.rpc('rpc_get_student_fab_state');
  if (error) return { enabled: false, active_campaign: null, backpack_items: [], mw_items: [], badge_count: 0 };
  if (data?.status !== 'success') return { enabled: false, active_campaign: null, backpack_items: [], mw_items: [], badge_count: 0 };
  return data;
}

export async function claimCampaignCheckin(campaignId) {
  const { data, error } = await supabase.rpc('rpc_claim_campaign_checkin', { p_campaign_id: campaignId });
  if (error) throw new Error(error.message);
  if (data?.status !== 'success') throw new Error(data?.message || 'ไม่สามารถรับรางวัลเช็คอินได้');
  return data;
}

export async function openBackpackPacks(qty = 1) {
  const { data, error } = await supabase.rpc('rpc_backpack_open_pack', { p_qty: Number(qty) || 1 });
  if (error) throw new Error(error.message);
  if (data?.status !== 'success') throw new Error(data?.message || 'เปิดซองไม่สำเร็จ');
  return data;
}

export async function openBackpackGift(backpackId) {
  const { data, error } = await supabase.rpc('rpc_backpack_open_gift', { p_backpack_id: backpackId });
  if (error) throw new Error(error.message);
  if (data?.status !== 'success') throw new Error(data?.message || 'เปิดกล่องไม่สำเร็จ');
  return data;
}