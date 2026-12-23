import { supabase } from '../lib/supabaseClient.js';

export async function getBankBundle(userId) {
  const [settingsRes, txRes, loansRes, peersRes] = await Promise.all([
    supabase.from('system_settings').select('*').eq('id', 1).single(),
    supabase.from('bank_transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
    supabase.from('loans').select('*').or(`borrower_id.eq.${userId},guarantor_id.eq.${userId}`).order('created_at', { ascending: false }),
    supabase.from('profiles').select('id, member_id, full_name, class_name, room').eq('role', 'student').eq('is_test_account', false).neq('id', userId).order('full_name')
  ]);

  const peers = peersRes.data || [];
  const nameMap = {};
  peers.forEach((p) => { nameMap[p.id] = p.full_name; });

  const allLoans = loansRes.data || [];
  const myLoans = allLoans
    .filter((l) => l.borrower_id === userId)
    .map((l) => ({ ...l, guarantorName: nameMap[l.guarantor_id] || 'เพื่อนร่วมห้อง' }));

  const requestsToMe = allLoans
    .filter((l) => l.guarantor_id === userId && l.status === 'รอผู้ค้ำอนุมัติ')
    .map((l) => ({ ...l, borrowerName: nameMap[l.borrower_id] || 'เพื่อนร่วมห้อง' }));

  return {
    week: settingsRes.data?.current_week || 1,
    welfareFund: Number(settingsRes.data?.welfare_fund || 0),
    welfareGoal: Number(settingsRes.data?.welfare_goal || 500000),
    transactions: txRes.data || [],
    myLoans,
    requestsToMe,
    peers
  };
}

export async function doBankTx(action, type, amount) {
  const { data, error } = await supabase.rpc('rpc_bank_transaction', {
    p_action: action,
    p_type: type,
    p_amount: Number(amount)
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function doTransferMoney(receiverId, amount, source) {
  const { data, error } = await supabase.rpc('rpc_transfer_money', {
    p_receiver_id: receiverId || null,
    p_amount: Number(amount),
    p_source: source
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function doRequestLoan(guarantorId, amount, termWeeks = 4) {
  const { data, error } = await supabase.rpc('rpc_request_loan', {
    p_guarantor_id: guarantorId,
    p_amount: Number(amount),
    p_term_weeks: Number(termWeeks) || 4
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function doGuarantorAction(loanId, approve) {
  const { data, error } = await supabase.rpc('rpc_guarantor_loan_action', {
    p_loan_id: loanId,
    p_approve: approve
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function doPayDebt(amount) {
  const { data, error } = await supabase.rpc('rpc_pay_debt', {
    p_amount: Number(amount)
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

// --- ตลาดหุ้น 8 ตัว & ธุรกิจส่วนตัว ---
export async function getInvestBundle(userId) {
  const [stocksRes, histRes, holdRes, bizRes, myBizRes] = await Promise.all([
    supabase.from('stocks').select('*').order('market_type', { ascending: true }).order('symbol', { ascending: true }),
    supabase.from('stock_price_history').select('*').order('recorded_at', { ascending: true }).limit(240),
    supabase.from('student_stock_holdings').select('*').eq('user_id', userId).gt('shares', 0.0001),
    supabase.from('businesses').select('*').order('price', { ascending: true }),
    supabase.from('student_businesses').select('*').eq('user_id', userId).gt('branches', 0)
  ]);

  const holdingsMap = {};
  (holdRes.data || []).forEach((h) => { holdingsMap[h.symbol] = h; });

  const myBizMap = {};
  (myBizRes.data || []).forEach((b) => { myBizMap[b.business_code] = b.branches; });

  return {
    stocks: stocksRes.data || [],
    stockHistory: histRes.data || [],
    holdings: holdingsMap,
    businesses: bizRes.data || [],
    myBusinesses: myBizMap
  };
}

export async function doTradeStock({ symbol, action, shares = 0, money = 0 }) {
  const { data, error } = await supabase.rpc('rpc_trade_stock', {
    p_symbol: symbol,
    p_action: action,
    p_shares: Number(shares) || 0,
    p_money: Number(money) || 0
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function doTradeBusiness(code, action, qty = 1) {
  const { data, error } = await supabase.rpc('rpc_trade_business', {
    p_code: code,
    p_action: action,
    p_qty: Number(qty) || 1
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

// --- ไพ่โชคชะตา & หวย ---
export async function getFateCardsList() {
  const { data, error } = await supabase.from('fate_cards').select('id, pic_back');
  if (error) throw error;
  return data || [];
}

export async function drawWeeklyFateCard() {
  const { data, error } = await supabase.rpc('rpc_draw_fate_card');
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data.card;
}

export async function getLottoBundle(userId) {
  try { await supabase.rpc('rpc_auto_close_lotto'); } catch (e) {}
  const [periodsRes, ticketsRes] = await Promise.all([
    supabase.from('lotto_periods').select('*').order('created_at', { ascending: false }),
    supabase.from('lotto_tickets').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(25)
  ]);
  return {
    periods: periodsRes.data || [],
    tickets: ticketsRes.data || []
  };
}

export async function buyLottoCart(items) {
  const { data, error } = await supabase.rpc('rpc_buy_lotto_cart', { p_items: items });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}