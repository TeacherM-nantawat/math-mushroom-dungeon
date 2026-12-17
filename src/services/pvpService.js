import { supabase } from '../lib/supabaseClient.js';

export async function fetchServerTimeOffsetMs() {
  try {
    const t0 = Date.now();
    const { data, error } = await supabase.rpc('rpc_get_server_time');
    const t1 = Date.now();
    if (error || !data?.server_now) return 0;
    const serverMs = new Date(data.server_now).getTime();
    if (!Number.isFinite(serverMs)) return 0;
    return serverMs - Math.round((t0 + t1) / 2);
  } catch (e) {
    return 0;
  }
}

export async function cleanupIdlePvpRooms(waitMinutes = 15, playMinutes = 25) {
  try {
    await supabase.rpc('rpc_tcg_pvp_cleanup_idle_rooms', {
      p_wait_minutes: waitMinutes,
      p_play_minutes: playMinutes
    });
  } catch (e) {}
}

export async function fetchWaitingRooms() {
  await cleanupIdlePvpRooms();
  const { data, error } = await supabase
    .from('tcg_duel_rooms')
    .select('id, room_code, host_id, game_state, created_at, is_private, is_locked')
    .eq('status', 'waiting')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchMyActiveRoom(userId) {
  await cleanupIdlePvpRooms();
  const { data, error } = await supabase
    .from('tcg_duel_rooms')
    .select('*')
    .in('status', ['waiting', 'playing'])
    .or(`host_id.eq.${userId},guest_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchRoomById(roomId) {
  const { data, error } = await supabase
    .from('tcg_duel_rooms')
    .select('*')
    .eq('id', roomId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchPvpBalances(userId) {
  const [tpRes, rpgRes] = await Promise.all([
    supabase.from('tcg_player_profiles').select('game_coins').eq('user_id', userId).maybeSingle(),
    supabase.from('student_rpg_stats').select('energy').eq('user_id', userId).maybeSingle()
  ]);
  return {
    mtc: Number(tpRes.data?.game_coins || 0),
    energy: Number(rpgRes.data?.energy || 0)
  };
}

export async function createPvpRoom({ isPrivate = false, passcode = '' } = {}) {
  const { data, error } = await supabase.rpc('rpc_tcg_pvp_create_room_paid');
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);

  if (isPrivate || String(passcode || '').trim()) {
    const { data: lockRes, error: lockErr } = await supabase.rpc('rpc_tcg_pvp_set_room_lock', {
      p_room_id: data.room_id,
      p_is_private: Boolean(isPrivate),
      p_passcode: String(passcode || '').trim()
    });
    if (lockErr || lockRes?.status === 'error') {
      console.warn('ตั้งค่าล็อกห้องไม่สำเร็จ:', lockErr?.message || lockRes?.message);
    }
  }
  return data;
}

export async function cancelPvpRoom(roomId) {
  const { data, error } = await supabase.rpc('rpc_tcg_pvp_cancel_room_paid', { p_room_id: roomId });
  if (error) throw new Error(error.message);
  return data;
}

export async function joinPvpRoom(roomCode, passcode = '') {
  const cleanCode = String(roomCode || '').trim().toUpperCase();
  const cleanPass = String(passcode || '').trim();
  const { data, error } = await supabase.rpc('rpc_tcg_pvp_join_room_locked', {
    p_room_code: cleanCode,
    p_passcode: cleanPass
  });
  if (error) {
    if (!cleanPass && String(error.message || '').includes('rpc_tcg_pvp_join_room_locked')) {
      const fb = await supabase.rpc('rpc_tcg_pvp_join_room_paid', { p_room_code: cleanCode });
      if (fb.error) throw new Error(fb.error.message);
      if (fb.data.status !== 'success') throw new Error(fb.data.message);
      return fb.data;
    }
    throw new Error(error.message);
  }
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function sendPvpAction(roomId, action, payload = {}) {
  const { data, error } = await supabase.rpc('rpc_tcg_pvp_action', {
    p_room_id: roomId,
    p_action: action,
    p_payload: payload
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function claimPvpAfkVictory(roomId) {
  const { data, error } = await supabase.rpc('rpc_tcg_pvp_claim_afk', {
    p_room_id: roomId
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export function subscribePvpRoom(roomId, onUpdate, onDelete) {
  const channel = supabase
    .channel(`pvp_room_${roomId}_${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'tcg_duel_rooms', filter: `id=eq.${roomId}` },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          if (onDelete) onDelete();
        } else if (payload.new) {
          onUpdate(payload.new);
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export function subscribeLobbyRooms(onChange) {
  const channel = supabase
    .channel(`pvp_lobby_${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'tcg_duel_rooms' },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export function subscribePvpFx(roomId, handlers = {}) {
  const channel = supabase
    .channel(`pvp_fx_${roomId}`, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'fx_hello' }, ({ payload }) => handlers.onHello?.(payload))
    .on('broadcast', { event: 'coin_start' }, ({ payload }) => handlers.onCoinStart?.(payload))
    .on('broadcast', { event: 'dice_start' }, ({ payload }) => handlers.onDiceStart?.(payload))
    .on('broadcast', { event: 'dice_result' }, ({ payload }) => handlers.onDiceResult?.(payload))
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        handlers.onSubscribed?.();
      }
    });

  return {
    send: (event, payload = {}) => {
      try {
        channel.send({ type: 'broadcast', event, payload });
      } catch (e) {}
    },
    unsubscribe: () => {
      supabase.removeChannel(channel);
    }
  };
}