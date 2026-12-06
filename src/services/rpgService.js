import { supabase } from '../lib/supabaseClient.js';
import { uploadFileToDrive } from '../lib/gasBridge.js';

export async function checkAutoSchedules() {
  try {
    await supabase.rpc('rpc_check_auto_schedules');
  } catch (e) {
    console.warn('Auto schedule check skipped:', e.message);
  }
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
  const { data, error } = await supabase
    .from('activity_logs')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data || [];
}

// --- กระดานจัดอันดับ Top 5 + กราฟอันดับส่วนตัว ---
export async function getLeaderboardBundle(myUserId) {
  const [profilesRes, statsRes, rankHistRes] = await Promise.all([
    supabase.from('profiles').select('id, full_name, class_name, room, profile_pic_url, role').eq('role', 'student'),
    supabase.from('student_rpg_stats').select('user_id, bank_saving, bank_fixed, invest_value, net_worth, knowledge, happiness, credit, luck'),
    supabase.from('weekly_history').select('week_num, rank_num').eq('user_id', myUserId).order('week_num', { ascending: true })
  ]);

  const profMap = {};
  (profilesRes.data || []).forEach((p) => { profMap[p.id] = p; });

  const merged = (statsRes.data || [])
    .filter((s) => profMap[s.user_id])
    .map((s) => ({
      user_id: s.user_id,
      name: profMap[s.user_id].full_name,
      classLabel: `${profMap[s.user_id].class_name}${profMap[s.user_id].room ? '/' + profMap[s.user_id].room : ''}`,
      pic: profMap[s.user_id].profile_pic_url,
      bank: Number(s.bank_saving || 0) + Number(s.bank_fixed || 0),
      invest: Number(s.invest_value || 0),
      netWorth: Number(s.net_worth || 0),
      knowledge: Number(s.knowledge || 0),
      happiness: Number(s.happiness || 0),
      credit: Number(s.credit || 0),
      luck: Number(s.luck || 0)
    }));

  const buildTop = (key) => {
    const sorted = [...merged].sort((a, b) => b[key] - a[key]);
    const myIdx = sorted.findIndex((x) => x.user_id === myUserId);
    return {
      top5: sorted.slice(0, 5).map((x) => ({ name: x.name, classLabel: x.classLabel, pic: x.pic, val: x[key] })),
      myRank: myIdx >= 0 ? myIdx + 1 : '-',
      myVal: myIdx >= 0 ? sorted[myIdx][key] : 0
    };
  };

  return {
    bank: buildTop('bank'),
    invest: buildTop('invest'),
    netWorth: buildTop('netWorth'),
    knowledge: buildTop('knowledge'),
    happiness: buildTop('happiness'),
    credit: buildTop('credit'),
    luck: buildTop('luck'),
    rankHistory: rankHistRes.data || []
  };
}