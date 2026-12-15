import { supabase } from '../lib/supabaseClient.js';

export async function getTcgBundle(userId) {
  try { await supabase.rpc('rpc_mw_refresh_stamina'); } catch (e) {}

  let [profRes, cardsRes, ownRes, decksRes, dunRes, clsRes] = await Promise.all([
    supabase.from('tcg_player_profiles').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('tcg_cards').select('*').order('color', { ascending: true }).order('card_type', { ascending: true }).order('mana_cost', { ascending: true }),
    supabase.from('tcg_user_cards').select('*').eq('user_id', userId).gt('quantity', 0),
    supabase.from('tcg_decks').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    supabase.from('tcg_dungeons').select('*').order('floor', { ascending: true }),
    supabase.from('math_world_classes').select('*').order('tier', { ascending: true }).order('base_group', { ascending: true })
  ]);

  let tcgProfile = profRes.data;
  if (!tcgProfile) {
    const { data: created } = await supabase.from('tcg_player_profiles').insert({ user_id: userId, game_coins: 1000, game_stamina: 20 }).select().single();
    tcgProfile = created || {
      user_id: userId, tcg_level: 1, tcg_exp: 0, title_tcg: 'ผู้ถือสำรับฝึกหัด',
      wins: 0, losses: 0, dungeon_floor: 1, active_deck_id: null, starter_claimed: false,
      game_coins: 1000, class_code: 'SWORD_1', class_selected: false, game_stamina: 20,
      weekly_topup_spent: 0, weekly_topup_week: 1, first_topup_claimed: false
    };
  }

  const allCards = cardsRes.data || [];
  const cardMap = {};
  allCards.forEach((c) => { cardMap[c.id] = c; });

  const ownedMap = {};
  (ownRes.data || []).forEach((o) => { ownedMap[o.card_id] = o.quantity; });

  const classes = clsRes.data || [];
  const classMap = {};
  classes.forEach((cl) => { classMap[cl.code] = cl; });
  const playerClass = classMap[tcgProfile.class_code] || classes[0] || null;

  return {
    tcgProfile,
    allCards,
    cardMap,
    ownedMap,
    decks: decksRes.data || [],
    dungeons: dunRes.data || [],
    classes,
    classMap,
    playerClass
  };
}

export async function setMathWorldCharacterName(name) {
  const { data, error } = await supabase.rpc('rpc_mw_set_character_name', { p_name: name });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function selectMathWorldClass(classCode) {
  const { data, error } = await supabase.rpc('rpc_mw_select_class', { p_class_code: classCode });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function topupMathCoins(packAmount) {
  const { data, error } = await supabase.rpc('rpc_mw_topup_mtc', { p_pack_amount: Number(packAmount) });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function claimPvpMatchReward(roomId) {
  const { data, error } = await supabase.rpc('rpc_mw_claim_pvp_match_reward', { p_room_id: roomId });
  if (error) throw new Error(error.message);
  return data;
}

export async function claimStarterDeck(color) {
  const { data, error } = await supabase.rpc('rpc_tcg_claim_starter', { p_color: color });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function openCardPacks(packs) {
  const { data, error } = await supabase.rpc('rpc_tcg_open_packs', { p_packs: packs });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function saveTcgDeck({ deckId = null, deckName, domainCardId, cardsJson }) {
  const { data, error } = await supabase.rpc('rpc_tcg_save_deck', {
    p_deck_id: deckId,
    p_deck_name: deckName,
    p_domain_card_id: domainCardId,
    p_cards_json: cardsJson
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function setActiveDeck(userId, deckId) {
  const { error } = await supabase
    .from('tcg_player_profiles')
    .update({ active_deck_id: deckId })
    .eq('user_id', userId);
  if (error) throw error;
}

export async function sellExcessCards() {
  const { data, error } = await supabase.rpc('rpc_tcg_sell_cards', {
    p_sell_all_excess: true,
    p_card_id: null,
    p_qty: 0
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function sellSingleCard(cardId, qty = 1) {
  const { data, error } = await supabase.rpc('rpc_tcg_sell_cards', {
    p_sell_all_excess: false,
    p_card_id: cardId,
    p_qty: qty
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function startDungeonRun(floor) {
  const { data, error } = await supabase.rpc('rpc_tcg_start_dungeon', { p_floor: floor });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function sendPveCheckpoint(runId, { turn, playerHp, bossHp, playerMarks }) {
  try {
    await supabase.rpc('rpc_tcg_pve_checkpoint', {
      p_run_id: runId,
      p_turn: Number(turn) || 1,
      p_player_hp: Number(playerHp) || 0,
      p_boss_hp: Number(bossHp) || 0,
      p_player_marks: Number(playerMarks) || 0
    });
  } catch (e) {}
}

export async function savePveBattleState(runId, stateObj, { turn, playerHp, bossHp, playerMarks }) {
  try {
    const { data, error } = await supabase.rpc('rpc_tcg_pve_save_state', {
      p_run_id: runId,
      p_state: stateObj,
      p_turn: Number(turn) || 1,
      p_player_hp: Number(playerHp) || 0,
      p_boss_hp: Number(bossHp) || 0,
      p_player_marks: Number(playerMarks) || 0
    });
    if (error) console.warn('[PvE Save Error]:', error.message);
    else if (data?.status === 'error') console.warn('[PvE Save Rejected]:', data.message);
    return data;
  } catch (e) {
    console.warn('[PvE Save Exception]:', e.message);
    return null;
  }
}

export async function getActivePveRun() {
  const { data, error } = await supabase.rpc('rpc_tcg_pve_get_active_run');
  if (error) {
    console.warn('[PvE GetActiveRun Error]:', error.message);
    throw new Error(error.message);
  }
  return data;
}

export async function recordPveActionStep(runId, step = {}) {
  try {
    await supabase.rpc('rpc_tcg_pve_record_step', {
      p_run_id: String(runId),
      p_floor: Number(step.floor) || 1,
      p_action_type: String(step.action || 'step'),
      p_turn_num: Number(step.turn) || 1,
      p_card_code: step.card_code || null,
      p_client_mana_cost: Number(step.mana_cost) || 0,
      p_dmg_dealt: Number(step.dmg) || 0,
      p_player_hp: Number(step.player_hp) || 0,
      p_boss_hp: Number(step.boss_hp) || 0,
      p_player_marks: Number(step.player_marks) || 0,
      p_mana_left: Number(step.mana) || 0
    });
  } catch (e) {
    console.warn('[PvE Ledger Record]:', e.message);
  }
}

export async function verifyPveVictoryOnServer(runId, { floor, turn, playerHp, bossHp, playerMarks }) {
  const { data, error } = await supabase.rpc('rpc_tcg_pve_verify_victory', {
    p_run_id: String(runId),
    p_floor: Number(floor) || 1,
    p_turn_num: Number(turn) || 1,
    p_player_hp: Number(playerHp) || 0,
    p_boss_hp: Number(bossHp) || 0,
    p_player_marks: Number(playerMarks) || 0
  });
  if (error) throw new Error(error.message);
  if (data?.status !== 'success') throw new Error(data?.message || 'การตรวจสอบผลการต่อสู้ไม่ผ่านเกณฑ์เซิร์ฟเวอร์');
  return data;
}

export async function finishDungeonRun(runId, won) {
  const { data, error } = await supabase.rpc('rpc_tcg_finish_dungeon', { p_run_id: runId, p_won: won });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function claimBossDungeonDrops(runId, floor) {
  const { data, error } = await supabase.rpc('rpc_tcg_claim_boss_drop', {
    p_run_id: String(runId),
    p_floor: Number(floor)
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminSaveTcgCard(card) {
  const { error } = await supabase.from('tcg_cards').upsert(card, { onConflict: 'card_code' });
  if (error) throw error;
}

export async function adminSaveTcgDungeon(dungeon) {
  const { error } = await supabase.from('tcg_dungeons').upsert(dungeon, { onConflict: 'floor' });
  if (error) throw error;
}

export async function adminSaveMathWorldClass(clsRow) {
  const { error } = await supabase.from('math_world_classes').upsert(clsRow, { onConflict: 'code' });
  if (error) throw error;
}

export async function adminGrantTcgReward({ userIds, cardId, qty, exp }) {
  const { data, error } = await supabase.rpc('rpc_admin_grant_tcg', {
    p_user_ids: userIds,
    p_card_id: cardId || null,
    p_qty: Number(qty) || 0,
    p_exp: Number(exp) || 0
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

// --- ประวัติการแข่งขัน & รางวัลเลเวล TCG ---
export async function recordTcgMatch({ userId, mode, opponentName, stageLabel, result, victoryType, turns, myHpLeft, oppHpLeft, myMarks, rewardCash = 0, rewardExp = 0, logs = [] }) {
  try {
    await supabase.from('tcg_match_history').insert({
      user_id: userId,
      mode,
      opponent_name: opponentName || '-',
      stage_label: stageLabel || '',
      result,
      victory_type: victoryType || '',
      turns: Number(turns) || 1,
      my_hp_left: Number(myHpLeft) || 0,
      opp_hp_left: Number(oppHpLeft) || 0,
      my_marks: Number(myMarks) || 0,
      reward_cash: Number(rewardCash) || 0,
      reward_exp: Number(rewardExp) || 0,
      logs_json: (logs || []).slice(0, 30)
    });
  } catch (e) {
    console.warn('Match history save skipped:', e.message);
  }
}

export async function getTcgMatchHistory(userId) {
  const { data, error } = await supabase
    .from('tcg_match_history')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data || [];
}

export async function claimTcgLevelReward(level) {
  const { data, error } = await supabase.rpc('rpc_tcg_claim_level_reward', { p_level: Number(level) });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

// --- ตลาดซื้อขายการ์ดระหว่างผู้เล่น ---
export async function getMarketListings() {
  const { data, error } = await supabase
    .from('tcg_market_listings')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function listCardOnMarket(cardId, qty, pricePerCard) {
  const { data, error } = await supabase.rpc('rpc_tcg_market_list', {
    p_card_id: cardId,
    p_qty: Number(qty),
    p_price: Number(pricePerCard)
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function cancelMarketListing(listingId) {
  const { data, error } = await supabase.rpc('rpc_tcg_market_cancel', { p_listing_id: listingId });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function buyMarketListing(listingId, buyQty = null) {
  const { data, error } = await supabase.rpc('rpc_tcg_market_buy', {
    p_listing_id: listingId,
    p_buy_qty: buyQty ? Number(buyQty) : null
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}