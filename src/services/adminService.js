import { supabase } from '../lib/supabaseClient.js';

export async function getAdminFullBundle() {
  const [
    profilesRes,
    statsRes,
    scoresRes,
    settingsRes,
    loansRes,
    subRes
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('role', 'student').eq('is_test_account', false).order('student_sid', { ascending: true }),
    supabase.from('student_rpg_stats').select('*'),
    supabase.from('academic_scores').select('*'),
    supabase.from('system_settings').select('*').eq('id', 1).single(),
    supabase.from('loans').select('*').eq('status', 'รอธนาคารอนุมัติ').order('created_at', { ascending: true }),
    supabase.from('assignment_submissions').select('*').eq('status', 'รอตรวจ').order('submitted_at', { ascending: true })
  ]);

  const pendingSubRows = subRes.data || [];
  const subAssignIds = [...new Set(
    pendingSubRows.filter((s) => !s.is_special && s.assignment_id).map((s) => s.assignment_id)
  )];
  const assignRes = subAssignIds.length > 0
    ? await supabase.from('assignments').select('id, code, title').in('id', subAssignIds)
    : { data: [] };

  const profs = profilesRes.data || [];
  const statsMap = {};
  (statsRes.data || []).forEach((s) => { statsMap[s.user_id] = s; });

  const scoreMap = {};
  (scoresRes.data || []).forEach((sc) => { scoreMap[sc.user_id] = sc; });

  const profMap = {};
  profs.forEach((p) => { profMap[p.id] = p; });

  const assignMap = {};
  (assignRes.data || []).forEach((a) => { assignMap[a.id] = a; });

  const students = profs.map((p) => ({
    ...p,
    rpg: statsMap[p.id] || {},
    academic: scoreMap[p.id] || {}
  }));

  const pendingLoans = (loansRes.data || []).map((l) => ({
    ...l,
    borrowerName: profMap[l.borrower_id]?.full_name || '-',
    guarantorName: profMap[l.guarantor_id]?.full_name || '-'
  }));

  const pendingSubmissions = pendingSubRows.map((s) => ({
    ...s,
    studentName: profMap[s.user_id]?.full_name || '-',
    studentSid: profMap[s.user_id]?.student_sid || '-',
    className: profMap[s.user_id]?.class_name || '-',
    assignmentTitle: s.is_special ? 'งานพิเศษ (รับพอยต์สเตตัส)' : (assignMap[s.assignment_id]?.title || 'งานในชั้นเรียน'),
    assignmentCode: s.is_special ? 'SPECIAL' : (assignMap[s.assignment_id]?.code || '-')
  }));

  return {
    students,
    settings: settingsRes.data || { current_week: 1, welfare_fund: 0, welfare_goal: 500000 },
    pendingLoans,
    stocks: null,
    stockHistory: null,
    lottoPeriods: null,
    news: null,
    availableEvents: null,
    assignments: assignRes.data || [],
    pendingSubmissions,
    weeklyHistory: null
  };
}

export async function adminGetMarketBundle() {
  const [stocksRes, stockHistRes, newsRes, eventsRes] = await Promise.all([
    supabase.from('stocks').select('*').order('market_type', { ascending: true }).order('symbol', { ascending: true }),
    supabase.from('stock_price_history').select('*').order('recorded_at', { ascending: true }).limit(240),
    supabase.from('news_ticker').select('*').order('created_at', { ascending: false }),
    supabase.from('global_events').select('*').eq('is_used', false)
  ]);
  if (stocksRes.error) throw stocksRes.error;
  if (stockHistRes.error) throw stockHistRes.error;
  if (newsRes.error) throw newsRes.error;
  if (eventsRes.error) throw eventsRes.error;
  return {
    stocks: stocksRes.data || [],
    stockHistory: stockHistRes.data || [],
    news: newsRes.data || [],
    availableEvents: eventsRes.data || []
  };
}

export async function adminGetLottoPeriods() {
  try { await supabase.rpc('rpc_auto_close_lotto'); } catch (e) {}
  const { data, error } = await supabase
    .from('lotto_periods')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function adminGetWeeklyHistory() {
  const { data, error } = await supabase.from('weekly_history').select('*').order('week_num', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function adminUpdateWeek(newWeek) {
  const { error } = await supabase.from('system_settings').update({ current_week: Number(newWeek), updated_at: new Date().toISOString() }).eq('id', 1);
  if (error) throw error;
}

export async function adminUpdateTermAndYear(termNo, academicYear) {
  const { error } = await supabase
    .from('system_settings')
    .update({
      term_no: Number(termNo) || 1,
      academic_year: String(academicYear || '2569').trim(),
      updated_at: new Date().toISOString()
    })
    .eq('id', 1);
  if (error) throw error;
}

export async function adminPostNews({ title, amount_display, unit, detail }) {
  const { error } = await supabase.from('news_ticker').insert({ title, amount_display, unit, detail, is_active: true });
  if (error) throw error;
}

export async function adminDeleteNews(id) {
  const { error } = await supabase.from('news_ticker').delete().eq('id', id);
  if (error) throw error;
}

export async function adminGrantStatus({ userIds, money, energy, knowledge, happiness, credit, luck, points, detail }) {
  const { data, error } = await supabase.rpc('rpc_admin_grant_status', {
    p_user_ids: userIds,
    p_money: Number(money) || 0,
    p_e: Number(energy) || 0,
    p_k: Number(knowledge) || 0,
    p_h: Number(happiness) || 0,
    p_c: Number(credit) || 0,
    p_l: Number(luck) || 0,
    p_points: Number(points) || 0,
    p_detail: detail || 'ครูผู้สอนมอบให้'
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminGrantCustomTitle(userId, titleName, desc) {
  const { data, error } = await supabase.rpc('rpc_admin_grant_custom_title', {
    p_user_id: userId,
    p_title_name: titleName,
    p_desc: desc
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminDistributeWelfare({ money, energy, knowledge, happiness }) {
  const { data, error } = await supabase.rpc('rpc_admin_distribute_welfare', {
    p_money: Number(money) || 0,
    p_e: Number(energy) || 0,
    p_k: Number(knowledge) || 0,
    p_h: Number(happiness) || 0
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminProcessLoan(loanId, approve) {
  const { data, error } = await supabase.rpc('rpc_admin_process_loan', { p_loan_id: loanId, p_approve: approve });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminRandomizeStocks() {
  const { data, error } = await supabase.rpc('rpc_randomize_stocks', { p_manual: true });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminManualStockPrice(symbol, newPrice) {
  const { data: stk } = await supabase.from('stocks').select('current_price').eq('symbol', symbol).single();
  const { error } = await supabase
    .from('stocks')
    .update({ prev_price: stk?.current_price || newPrice, current_price: Number(newPrice), updated_at: new Date().toISOString() })
    .eq('symbol', symbol);
  if (error) throw error;

  await supabase.from('stock_price_history').insert({ symbol, price: Number(newPrice) });
  await supabase.rpc('recalculate_all_invest_values');
}

export async function adminApplyGlobalEvent(eventId) {
  const { data, error } = await supabase.rpc('rpc_admin_apply_global_event', { p_event_id: eventId });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data.event;
}

export async function adminCreateLottoPeriod(periodCode, closeAt = null) {
  const payload = {
    period_code: periodCode.trim(),
    status: 'เปิดขาย',
    close_at: closeAt ? new Date(closeAt).toISOString() : null
  };
  const { error } = await supabase.from('lotto_periods').insert(payload);
  if (error) throw error;
  await adminLogAction('CREATE_LOTTO_PERIOD', payload.period_code, 'เปิดงวดสลากกินแบ่งห้องเรียนใหม่');
}

export async function adminSetUseAcademic(userId, useAcademic) {
  const { data, error } = await supabase.rpc('rpc_admin_set_use_academic', {
    p_user_id: userId,
    p_use_academic: Boolean(useAcademic)
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminSetTestAccount(userId, isTestAccount) {
  const { data, error } = await supabase.rpc('rpc_admin_set_test_account', {
    p_user_id: userId,
    p_is_test: Boolean(isTestAccount)
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminCloseLottoSales() {
  const { error } = await supabase.from('lotto_periods').update({ status: 'ปิดขาย' }).eq('status', 'เปิดขาย');
  if (error) throw error;
}

export async function adminAnnounceLotto(payload) {
  const { data, error } = await supabase.rpc('rpc_admin_announce_lotto', {
    p_period: payload.period,
    p_p1: payload.p1,
    p_p2: payload.p2,
    p_p3f1: payload.p3f1,
    p_p3f2: payload.p3f2,
    p_p3b1: payload.p3b1,
    p_p3b2: payload.p3b2
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminCreateAssignment(className, code, title) {
  const { error } = await supabase.from('assignments').insert({ class_name: className, code: code.trim(), title: title.trim() });
  if (error) throw error;
}

export async function adminGetMissingTracking(className, room) {
  const [assignRes, studentsRes, passedRes] = await Promise.all([
    supabase.from('assignments').select('*').eq('class_name', className).order('created_at', { ascending: true }),
    supabase.from('profiles').select('id, student_sid, full_name, room, use_academic').eq('role', 'student').eq('is_test_account', false).eq('class_name', className),
    supabase.from('assignment_submissions').select('assignment_id, user_id').eq('is_special', false).eq('status', 'ผ่านแล้ว')
  ]);

  const students = (studentsRes.data || []).filter(
    (s) => s.use_academic !== false && (!room || room === 'all' || String(s.room).trim() === String(room).trim())
  );
  const passedSet = new Set((passedRes.data || []).map((p) => `${p.assignment_id}_${p.user_id}`));

  return (assignRes.data || []).map((a) => ({
    id: a.id,
    code: a.code,
    title: a.title,
    missing: students.filter((s) => !passedSet.has(`${a.id}_${s.id}`))
  }));
}

export async function adminGradeSubmissions(subIds, isPass, comment, points = 0) {
  const { data, error } = await supabase.rpc('rpc_admin_grade_submissions', {
    p_sub_ids: subIds,
    p_is_pass: isPass,
    p_comment: comment,
    p_points: Number(points) || 0
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminRunWeeklySettlement() {
  const { data, error } = await supabase.rpc('rpc_run_weekly_settlement', { p_force_manual: true });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminUpdateStudentProfile({ userId, fullName, className, room, studentSid }) {
  const { data, error } = await supabase.rpc('rpc_admin_update_student_profile', {
    p_user_id: userId,
    p_full_name: fullName,
    p_class_name: className,
    p_room: room,
    p_student_sid: studentSid
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminSetUserStatus(userId, status) {
  const { data, error } = await supabase.rpc('rpc_admin_set_user_status', {
    p_user_id: userId,
    p_status: status
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminLogAction(actionType, targetInfo = '', detail = '', payload = {}) {
  try {
    await supabase.rpc('rpc_admin_log_action', {
      p_action_type: actionType,
      p_target_info: targetInfo,
      p_detail: detail,
      p_payload: payload
    });
  } catch (e) {}
}

export async function adminGetAuditLogs(limit = 150) {
  const { data, error } = await supabase.rpc('rpc_admin_get_audit_logs', { p_limit: limit });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data.logs || [];
}

export async function adminUpdateAssignment(id, title, code) {
  const { error } = await supabase.from('assignments').update({ title: title.trim(), code: code.trim() }).eq('id', id);
  if (error) throw error;
  await adminLogAction('UPDATE_ASSIGNMENT', code.trim(), `แก้ไขงาน: ${title.trim()}`);
}

export async function adminDeleteAssignment(id) {
  const { error } = await supabase.from('assignments').delete().eq('id', id);
  if (error) throw error;
  await adminLogAction('DELETE_ASSIGNMENT', String(id), 'ลบรายการสั่งงาน');
}

export async function adminDeleteLottoPeriod(id) {
  const { data, error } = await supabase.rpc('rpc_admin_delete_lotto_period', { p_period_id: id });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminDeleteTcgCard(cardId) {
  const { data, error } = await supabase.rpc('rpc_admin_delete_tcg_card', { p_card_id: cardId });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminDeleteTcgDungeon(floor) {
  const { data, error } = await supabase.rpc('rpc_admin_delete_tcg_dungeon', { p_floor: Number(floor) });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminCloseTerm() {
  const { data, error } = await supabase.rpc('rpc_admin_close_term');
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminStartNewSeason({
  newYear,
  newTerm,
  promoteClasses,
  promoteM3ToGrad,
  resetAcademic,
  resetEconomy,
  resetEvents
}) {
  const { data, error } = await supabase.rpc('rpc_admin_start_new_season', {
    p_new_year: String(newYear || '2570'),
    p_new_term: Number(newTerm) || 1,
    p_promote_classes: Boolean(promoteClasses),
    p_promote_m3_to_grad: Boolean(promoteM3ToGrad),
    p_reset_academic: Boolean(resetAcademic),
    p_reset_economy: Boolean(resetEconomy),
    p_reset_events: Boolean(resetEvents)
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminGetAcademicArchives() {
  const { data, error } = await supabase
    .from('academic_archives')
    .select('*')
    .order('academic_year', { ascending: false })
    .order('term_no', { ascending: false })
    .order('final_rank', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function adminListActivePvpRooms() {
  try {
    await supabase.rpc('rpc_tcg_pvp_cleanup_idle_rooms', { p_wait_minutes: 15, p_play_minutes: 25 });
  } catch (e) {}
  const { data, error } = await supabase.rpc('rpc_admin_list_active_pvp_rooms');
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data.rooms || [];
}

export async function adminForceClosePvpRoom(roomId) {
  const { data, error } = await supabase.rpc('rpc_admin_force_close_pvp_room', { p_room_id: roomId });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  await adminLogAction('FORCE_CLOSE_PVP', String(roomId), data.message || 'บังคับปิดห้อง PvP');
  return data;
}

export async function adminGetFateAndEventsBundle() {
  const [fateRes, evRes] = await Promise.all([
    supabase.from('fate_cards').select('*').order('name', { ascending: true }),
    supabase.from('global_events').select('*').order('is_used', { ascending: true }).order('title', { ascending: true })
  ]);
  if (fateRes.error) throw fateRes.error;
  if (evRes.error) throw evRes.error;
  return {
    fateCards: fateRes.data || [],
    globalEvents: evRes.data || []
  };
}

export async function adminSaveFateCard(payload, id = null) {
  const clean = {
    name: String(payload.name || '').trim(),
    pic_front: String(payload.pic_front || '').trim(),
    pic_back: String(payload.pic_back || '').trim(),
    money: Number(payload.money) || 0,
    energy: Number(payload.energy) || 0,
    knowledge: Number(payload.knowledge) || 0,
    happiness: Number(payload.happiness) || 0,
    credit: Number(payload.credit) || 0,
    luck: Number(payload.luck) || 0
  };
  if (id) {
    const { error } = await supabase.from('fate_cards').update(clean).eq('id', id);
    if (error) throw error;
    await adminLogAction('UPDATE_FATE_CARD', clean.name, `แก้ไขไพ่โชคชะตา (${id})`);
  } else {
    const { error } = await supabase.from('fate_cards').insert(clean);
    if (error) throw error;
    await adminLogAction('CREATE_FATE_CARD', clean.name, 'เพิ่มไพ่โชคชะตาใหม่');
  }
}

export async function adminDeleteFateCard(id, name = '') {
  const { error } = await supabase.from('fate_cards').delete().eq('id', id);
  if (error) throw error;
  await adminLogAction('DELETE_FATE_CARD', name || String(id), 'ลบไพ่โชคชะตา');
}

export async function adminSaveGlobalEvent(payload, id = null) {
  const clean = {
    title: String(payload.title || '').trim(),
    description: String(payload.description || '').trim(),
    pic_front: String(payload.pic_front || '').trim(),
    pic_back: String(payload.pic_back || '').trim(),
    money: Number(payload.money) || 0,
    energy: Number(payload.energy) || 0,
    knowledge: Number(payload.knowledge) || 0,
    happiness: Number(payload.happiness) || 0,
    credit: Number(payload.credit) || 0,
    luck: Number(payload.luck) || 0
  };
  if (id) {
    const { error } = await supabase.from('global_events').update(clean).eq('id', id);
    if (error) throw error;
    await adminLogAction('UPDATE_GLOBAL_EVENT', clean.title, `แก้ไขเหตุการณ์โลก (${id})`);
  } else {
    const { error } = await supabase.from('global_events').insert({ ...clean, is_used: false, used_at: null });
    if (error) throw error;
    await adminLogAction('CREATE_GLOBAL_EVENT', clean.title, 'เพิ่มเหตุการณ์โลกใหม่');
  }
}

export async function adminDeleteGlobalEvent(id, title = '') {
  const { error } = await supabase.from('global_events').delete().eq('id', id);
  if (error) throw error;
  await adminLogAction('DELETE_GLOBAL_EVENT', title || String(id), 'ลบเหตุการณ์โลก');
}

export async function adminResetGlobalEventUsage(id = null, title = '') {
  if (id) {
    const { error } = await supabase.from('global_events').update({ is_used: false, used_at: null }).eq('id', id);
    if (error) throw error;
    await adminLogAction('RESET_GLOBAL_EVENT', title || String(id), 'รีเซ็ตเหตุการณ์โลกให้นำกลับมาสุ่มใหม่ได้');
  } else {
    const { error } = await supabase.from('global_events').update({ is_used: false, used_at: null }).eq('is_used', true);
    if (error) throw error;
    await adminLogAction('RESET_ALL_GLOBAL_EVENTS', 'ALL', 'รีเซ็ตเหตุการณ์โลกที่ใช้แล้วทั้งหมดให้สุ่มใหม่ได้');
  }
}

export async function adminUpdateAcademicScore({
  userId,
  studentName = '',
  midtermScore,
  midtermFull,
  finalScore,
  finalFull,
  specialScore,
  specialFull,
  totalScore,
  grade,
  alertMsg
}) {
  const payload = {
    user_id: userId,
    midterm_score: Number(midtermScore) || 0,
    midterm_full: Number(midtermFull) || 20,
    final_score: Number(finalScore) || 0,
    final_full: Number(finalFull) || 30,
    special_score: Number(specialScore) || 0,
    special_full: Number(specialFull) || 10,
    total_score: Number(totalScore) || 0,
    grade: String(grade || '-').trim() || '-',
    alert_msg: String(alertMsg || '').trim(),
    updated_at: new Date().toISOString()
  };

  const { error } = await supabase
    .from('academic_scores')
    .upsert(payload, { onConflict: 'user_id' });
  if (error) throw new Error(error.message);

  await adminLogAction(
    'UPDATE_ACADEMIC_SCORE',
    studentName || String(userId),
    `แก้ไขคะแนนรวม ${payload.total_score} | เกรด ${payload.grade} (กลางภาค ${payload.midterm_score}/${payload.midterm_full}, ปลายภาค ${payload.final_score}/${payload.final_full}, พิเศษ ${payload.special_score}/${payload.special_full})`
  );
  return { status: 'success', message: 'บันทึกคะแนนและเกรดเรียบร้อยแล้ว' };
}

// --- V1.1.0: สวิตช์ระบบ / แคมเปญเช็คอิน 7 วัน / เสกของเข้ากระเป๋านักเรียน ---
export async function adminGetV11Bundle() {
  const { data, error } = await supabase.rpc('rpc_admin_get_v1_1_bundle');
  if (error) throw new Error(error.message);
  if (data?.status !== 'success') throw new Error(data?.message || 'โหลดข้อมูลแคมเปญไม่สำเร็จ');
  return data;
}

export async function adminSetV11Mode(mode) {
  const { data, error } = await supabase.rpc('rpc_admin_set_v1_1_mode', { p_mode: mode });
  if (error) throw new Error(error.message);
  if (data?.status !== 'success') throw new Error(data?.message || 'เปลี่ยนโหมดไม่สำเร็จ');
  await adminLogAction('SET_V1_1_MODE', mode, `เปลี่ยนสถานะระบบ V 1.1.0 เป็น ${mode}`);
  return data;
}

export async function adminSaveCampaign(payload) {
  const { data, error } = await supabase.rpc('rpc_admin_save_campaign', {
    p_id: payload.id || null,
    p_title: payload.title,
    p_subtitle: payload.subtitle || '',
    p_theme_key: payload.theme_key || 'launch',
    p_start_at: new Date(payload.start_at).toISOString(),
    p_end_at: new Date(payload.end_at).toISOString(),
    p_is_active: Boolean(payload.is_active),
    p_rewards: payload.rewards || []
  });
  if (error) throw new Error(error.message);
  if (data?.status !== 'success') throw new Error(data?.message || 'บันทึกแคมเปญไม่สำเร็จ');
  await adminLogAction('SAVE_CHECKIN_CAMPAIGN', payload.title, `บันทึกแคมเปญเช็คอิน 7 วัน (${payload.is_active ? 'เปิด' : 'ปิด'})`);
  return data;
}

export async function adminDeleteCampaign(id, title = '') {
  const { data, error } = await supabase.rpc('rpc_admin_delete_campaign', { p_id: id });
  if (error) throw new Error(error.message);
  if (data?.status !== 'success') throw new Error(data?.message || 'ลบแคมเปญไม่สำเร็จ');
  await adminLogAction('DELETE_CHECKIN_CAMPAIGN', title || String(id), 'ลบแคมเปญเช็คอิน 7 วัน');
  return data;
}

export async function adminGrantBackpackGift({ userIds, grantType, packQty, giftTitle, giftMessage, giftPayload }) {
  const { data, error } = await supabase.rpc('rpc_admin_grant_backpack_gift', {
    p_user_ids: userIds,
    p_grant_type: grantType,
    p_pack_qty: Number(packQty) || 1,
    p_gift_title: giftTitle || 'ของขวัญจากคุณครู',
    p_gift_message: giftMessage || '',
    p_gift_payload: giftPayload || {}
  });
  if (error) throw new Error(error.message);
  if (data?.status !== 'success') throw new Error(data?.message || 'ส่งของเข้ากระเป๋าไม่สำเร็จ');
  await adminLogAction(
    'GRANT_BACKPACK_GIFT',
    `${userIds.length} คน`,
    grantType === 'standard_pack'
      ? `เสกซองการ์ดมาตรฐาน ×${packQty} ซองเข้ากระเป๋า (${giftMessage || '-'})`
      : `เสกกล่องของขวัญ "${giftTitle}" เข้ากระเป๋า`
  );
  return data;
}