import { supabase } from '../lib/supabaseClient.js';

export async function getTcgBundle(userId) {
  let [profRes, cardsRes, ownRes, decksRes, dunRes] = await Promise.all([
    supabase.from('tcg_player_profiles').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('tcg_cards').select('*').order('color', { ascending: true }).order('card_type', { ascending: true }).order('mana_cost', { ascending: true }),
    supabase.from('tcg_user_cards').select('*').eq('user_id', userId).gt('quantity', 0),
    supabase.from('tcg_decks').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    supabase.from('tcg_dungeons').select('*').order('floor', { ascending: true })
  ]);

  let tcgProfile = profRes.data;
  if (!tcgProfile) {
    const { data: created } = await supabase.from('tcg_player_profiles').insert({ user_id: userId }).select().single();
    tcgProfile = created || { user_id: userId, tcg_level: 1, tcg_exp: 0, title_tcg: 'ผู้ถือสำรับฝึกหัด', wins: 0, losses: 0, dungeon_floor: 1, active_deck_id: null, starter_claimed: false };
  }

  const allCards = cardsRes.data || [];
  const cardMap = {};
  allCards.forEach((c) => { cardMap[c.id] = c; });

  const ownedMap = {};
  (ownRes.data || []).forEach((o) => { ownedMap[o.card_id] = o.quantity; });

  return {
    tcgProfile,
    allCards,
    cardMap,
    ownedMap,
    decks: decksRes.data || [],
    dungeons: dunRes.data || []
  };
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

export async function finishDungeonRun(runId, won) {
  const { data, error } = await supabase.rpc('rpc_tcg_finish_dungeon', { p_run_id: runId, p_won: won });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function adminSaveTcgCard(card) {
  const { error } = await supabase.from('tcg_cards').upsert(card, { onConflict: 'card_code' });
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