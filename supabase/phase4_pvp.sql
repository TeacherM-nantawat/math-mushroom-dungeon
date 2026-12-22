-- ============================================================================
-- MATH TCG - PHASE 4: REAL-TIME PVP DUEL ENGINE (V2 FULL FEATURED)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tcg_duel_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT UNIQUE NOT NULL,
  host_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  guest_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'playing', 'finished')),
  winner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  passcode_hash TEXT DEFAULT '',
  game_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  reward_claimed_uids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.tcg_duel_rooms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read duel rooms" ON public.tcg_duel_rooms;
CREATE POLICY "Read duel rooms" ON public.tcg_duel_rooms FOR SELECT TO authenticated
USING (status = 'waiting' OR auth.uid() = host_id OR auth.uid() = guest_id OR public.is_admin());

ALTER TABLE public.tcg_duel_rooms REPLICA IDENTITY FULL;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tcg_duel_rooms;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.rpc_get_server_time()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT jsonb_build_object('server_now', NOW()); $$;

CREATE OR REPLACE FUNCTION public._tcg_build_shuffled_deck(p_deck_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deck public.tcg_decks%ROWTYPE;
  v_dom public.tcg_cards%ROWTYPE;
  v_item JSONB; v_card public.tcg_cards%ROWTYPE;
  v_arr JSONB[] := ARRAY[]::JSONB[]; v_shuffled JSONB; k INTEGER;
BEGIN
  SELECT * INTO v_deck FROM public.tcg_decks WHERE id = p_deck_id AND is_valid = TRUE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO v_dom FROM public.tcg_cards WHERE id = v_deck.domain_card_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_deck.cards_json) LOOP
    SELECT * INTO v_card FROM public.tcg_cards WHERE id = (v_item->>'card_id')::UUID;
    IF FOUND THEN
      FOR k IN 1..(v_item->>'qty')::INTEGER LOOP
        v_arr := array_append(v_arr, to_jsonb(v_card) || jsonb_build_object('uid', gen_random_uuid()::TEXT));
      END LOOP;
    END IF;
  END LOOP;
  SELECT jsonb_agg(elem ORDER BY random()) INTO v_shuffled FROM unnest(v_arr) AS elem;
  RETURN jsonb_build_object('domain', to_jsonb(v_dom), 'deck', COALESCE(v_shuffled, '[]'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public._tcg_pvp_has_playable_instant(p_player JSONB, p_opp JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_c JSONB; v_mana INT := COALESCE((p_player->>'mana')::INT, 0);
  v_timing TEXT; v_eff TEXT;
  v_my_cnt INT := jsonb_array_length(COALESCE(p_player->'field', '[]'::jsonb));
  v_opp_cnt INT := jsonb_array_length(COALESCE(p_opp->'field', '[]'::jsonb));
BEGIN
  FOR v_c IN SELECT * FROM jsonb_array_elements(COALESCE(p_player->'hand', '[]'::jsonb)) LOOP
    IF (v_c->>'card_type') = 'Spell' AND COALESCE((v_c->>'mana_cost')::INT, 0) <= v_mana THEN
      v_timing := LOWER(COALESCE(v_c->>'spell_timing', ''));
      IF v_timing LIKE '%instant%' OR v_timing LIKE '%counter%' OR v_timing LIKE '%quick%' THEN
        v_eff := COALESCE(v_c->>'effect_type', 'none');
        IF (v_eff IN ('buff_unit_atk', 'buff_unit_hp') AND v_my_cnt = 0) OR (v_eff = 'damage_enemy_unit' AND v_opp_cnt = 0) THEN
          CONTINUE;
        END IF;
        RETURN TRUE;
      END IF;
    END IF;
  END LOOP;
  RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public._tcg_finalize_pvp_match(
  p_room_id UUID, p_winner_id UUID, p_loser_id UUID, p_state JSONB, p_victory_type TEXT DEFAULT 'Combat Victory'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_h JSONB := p_state->'players'->'host';
  v_g JSONB := p_state->'players'->'guest';
  v_turns INT := COALESCE((p_state->>'turn')::INT, 1);
  v_logs JSONB := COALESCE(p_state->'logs', '[]'::jsonb);
  v_w_hp INT; v_l_hp INT; v_w_name TEXT; v_l_name TEXT;
BEGIN
  UPDATE public.tcg_duel_rooms
  SET status = 'finished', winner_id = p_winner_id, game_state = p_state, updated_at = NOW()
  WHERE id = p_room_id;

  IF (v_h->>'uid')::UUID = p_winner_id THEN
    v_w_hp := COALESCE((v_h->>'hp')::INT, 0); v_w_name := COALESCE(v_h->>'name', 'Player 1');
    v_l_hp := COALESCE((v_g->>'hp')::INT, 0); v_l_name := COALESCE(v_g->>'name', 'Player 2');
  ELSE
    v_w_hp := COALESCE((v_g->>'hp')::INT, 0); v_w_name := COALESCE(v_g->>'name', 'Player 2');
    v_l_hp := COALESCE((v_h->>'hp')::INT, 0); v_l_name := COALESCE(v_h->>'name', 'Player 1');
  END IF;

  IF p_winner_id IS NOT NULL THEN
    INSERT INTO public.tcg_match_history (user_id, mode, result, opponent_name, stage_label, victory_type, turns, my_hp_left, opp_hp_left, reward_cash, reward_exp, logs_json, room_id)
    VALUES (p_winner_id, 'PVP', 'win', v_l_name, 'PvP 1v1 Arena', p_victory_type, v_turns, v_w_hp, v_l_hp, 2500, 100, v_logs, p_room_id);
  END IF;
  IF p_loser_id IS NOT NULL THEN
    INSERT INTO public.tcg_match_history (user_id, mode, result, opponent_name, stage_label, victory_type, turns, my_hp_left, opp_hp_left, reward_cash, reward_exp, logs_json, room_id)
    VALUES (p_loser_id, 'PVP', 'loss', v_w_name, 'PvP 1v1 Arena', p_victory_type, v_turns, v_l_hp, v_w_hp, 500, 30, v_logs, p_room_id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_cleanup_idle_rooms(p_wait_minutes INTEGER DEFAULT 15, p_play_minutes INTEGER DEFAULT 25)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_r public.tcg_duel_rooms%ROWTYPE;
BEGIN
  FOR v_r IN
    SELECT * FROM public.tcg_duel_rooms
    WHERE status = 'waiting' AND updated_at < NOW() - make_interval(mins => GREATEST(1, p_wait_minutes))
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.tcg_player_profiles SET game_coins = game_coins + 1000 WHERE user_id = v_r.host_id;
    UPDATE public.student_rpg_stats SET energy = energy + 2, updated_at = NOW() WHERE user_id = v_r.host_id;
    DELETE FROM public.tcg_duel_rooms WHERE id = v_r.id;
  END LOOP;

  FOR v_r IN
    SELECT * FROM public.tcg_duel_rooms
    WHERE status = 'playing' AND updated_at < NOW() - make_interval(mins => GREATEST(5, p_play_minutes))
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.tcg_player_profiles SET game_coins = game_coins + 1000 WHERE user_id IN (v_r.host_id, v_r.guest_id);
    UPDATE public.student_rpg_stats SET energy = energy + 2, updated_at = NOW() WHERE user_id IN (v_r.host_id, v_r.guest_id);
    DELETE FROM public.tcg_duel_rooms WHERE id = v_r.id;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_create_room_paid()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_tp public.tcg_player_profiles%ROWTYPE;
  v_stu public.student_rpg_stats%ROWTYPE;
  v_name TEXT; v_code TEXT; v_room_id UUID;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  PERFORM public.rpc_tcg_pvp_cleanup_idle_rooms();
  SELECT * INTO v_tp FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  IF v_tp.active_deck_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.tcg_decks WHERE id = v_tp.active_deck_id AND is_valid = TRUE) THEN
    RETURN jsonb_build_object('status','error','message','กรุณาจัดเด็ค 40 ใบก่อนสร้างห้องดวล');
  END IF;
  IF v_tp.game_coins < 1000 THEN RETURN jsonb_build_object('status','error','message','แมตคอยไม่พอ (ใช้ 1,000 MTC)'); END IF;
  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.energy < 2 THEN RETURN jsonb_build_object('status','error','message','พลังงานไม่พอ (ใช้ 2 พลังงาน)'); END IF;

  SELECT COALESCE(NULLIF(character_name,''), p.english_name, p.full_name) INTO v_name
  FROM public.profiles p LEFT JOIN public.tcg_player_profiles tp ON tp.user_id = p.id WHERE p.id = v_uid;

  UPDATE public.tcg_player_profiles SET game_coins = game_coins - 1000 WHERE user_id = v_uid;
  UPDATE public.student_rpg_stats SET energy = energy - 2, updated_at = NOW() WHERE user_id = v_uid;

  v_code := 'DUEL-' || upper(substr(md5(random()::text), 1, 4));
  INSERT INTO public.tcg_duel_rooms (room_code, host_id, status, game_state)
  VALUES (v_code, v_uid, 'waiting', jsonb_build_object('hostName', COALESCE(v_name,'Player 1'), 'logs', jsonb_build_array('สร้างห้อง ' || v_code || ' รอคู่ต่อสู้...')))
  RETURNING id INTO v_room_id;

  RETURN jsonb_build_object('status','success','room_id',v_room_id,'room_code',v_code);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_set_room_lock(p_room_id UUID, p_is_private BOOLEAN DEFAULT FALSE, p_passcode TEXT DEFAULT '')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_pass TEXT := TRIM(COALESCE(p_passcode, ''));
BEGIN
  UPDATE public.tcg_duel_rooms
  SET is_private = COALESCE(p_is_private, FALSE),
      is_locked = (v_pass <> ''),
      passcode_hash = CASE WHEN v_pass <> '' THEN crypt(v_pass, gen_salt('bf')) ELSE '' END,
      updated_at = NOW()
  WHERE id = p_room_id AND host_id = auth.uid() AND status = 'waiting';
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_cancel_room_paid(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_r public.tcg_duel_rooms%ROWTYPE;
BEGIN
  SELECT * INTO v_r FROM public.tcg_duel_rooms WHERE id = p_room_id AND host_id = auth.uid() AND status = 'waiting' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','success','refunded',false); END IF;
  DELETE FROM public.tcg_duel_rooms WHERE id = p_room_id;
  UPDATE public.tcg_player_profiles SET game_coins = game_coins + 1000 WHERE user_id = auth.uid();
  UPDATE public.student_rpg_stats SET energy = energy + 2, updated_at = NOW() WHERE user_id = auth.uid();
  RETURN jsonb_build_object('status','success','refunded',true,'message','ปิดห้องและคืน 1,000 MTC + 2 พลังงานเรียบร้อยแล้ว');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_join_room_locked(p_room_code TEXT, p_passcode TEXT DEFAULT '')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.tcg_duel_rooms%ROWTYPE;
  v_host_prof public.tcg_player_profiles%ROWTYPE;
  v_guest_prof public.tcg_player_profiles%ROWTYPE;
  v_stu public.student_rpg_stats%ROWTYPE;
  v_host_name TEXT; v_guest_name TEXT;
  v_h_built JSONB; v_g_built JSONB;
  v_h_deck JSONB; v_h_hand JSONB; v_g_deck JSONB; v_g_hand JSONB;
  v_first TEXT; v_state JSONB;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  SELECT * INTO v_room FROM public.tcg_duel_rooms WHERE room_code = upper(TRIM(p_room_code)) AND status = 'waiting' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบห้องดวลนี้ หรือห้องเริ่มเกมไปแล้ว'); END IF;
  IF v_room.host_id = v_uid THEN RETURN jsonb_build_object('status','error','message','ไม่สามารถดวลกับตัวเองได้'); END IF;
  IF v_room.is_locked AND v_room.passcode_hash <> crypt(TRIM(COALESCE(p_passcode,'')), v_room.passcode_hash) THEN
    RETURN jsonb_build_object('status','error','message','รหัสผ่านเข้าห้องไม่ถูกต้อง');
  END IF;

  SELECT * INTO v_guest_prof FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  IF v_guest_prof.active_deck_id IS NULL THEN RETURN jsonb_build_object('status','error','message','กรุณาจัดเด็ค 40 ใบก่อนเข้าร่วมดวล'); END IF;
  IF v_guest_prof.game_coins < 1000 THEN RETURN jsonb_build_object('status','error','message','แมตคอยไม่พอ (ใช้ 1,000 MTC)'); END IF;
  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.energy < 2 THEN RETURN jsonb_build_object('status','error','message','พลังงานไม่พอ (ใช้ 2 พลังงาน)'); END IF;

  SELECT * INTO v_host_prof FROM public.tcg_player_profiles WHERE user_id = v_room.host_id;
  SELECT COALESCE(NULLIF(v_host_prof.character_name,''), english_name, full_name) INTO v_host_name FROM public.profiles WHERE id = v_room.host_id;
  SELECT COALESCE(NULLIF(v_guest_prof.character_name,''), english_name, full_name) INTO v_guest_name FROM public.profiles WHERE id = v_uid;

  v_h_built := public._tcg_build_shuffled_deck(v_host_prof.active_deck_id);
  v_g_built := public._tcg_build_shuffled_deck(v_guest_prof.active_deck_id);
  IF v_h_built IS NULL OR v_g_built IS NULL THEN RETURN jsonb_build_object('status','error','message','เด็คของฝ่ายใดฝ่ายหนึ่งยังไม่ครบ 40 ใบ'); END IF;

  UPDATE public.tcg_player_profiles SET game_coins = game_coins - 1000 WHERE user_id = v_uid;
  UPDATE public.student_rpg_stats SET energy = energy - 2, updated_at = NOW() WHERE user_id = v_uid;

  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_h_hand FROM (SELECT e FROM jsonb_array_elements(v_h_built->'deck') WITH ORDINALITY AS t(e, o) WHERE o <= 5) s;
  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_h_deck FROM (SELECT e FROM jsonb_array_elements(v_h_built->'deck') WITH ORDINALITY AS t(e, o) WHERE o > 5) s;
  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_g_hand FROM (SELECT e FROM jsonb_array_elements(v_g_built->'deck') WITH ORDINALITY AS t(e, o) WHERE o <= 5) s;
  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_g_deck FROM (SELECT e FROM jsonb_array_elements(v_g_built->'deck') WITH ORDINALITY AS t(e, o) WHERE o > 5) s;

  v_first := CASE WHEN random() < 0.5 THEN 'host' ELSE 'guest' END;
  v_state := jsonb_build_object(
    'turn', 1, 'initialFirst', v_first, 'firstPlayer', v_first, 'activeSide', v_first, 'phase', 'mulligan',
    'mulliganDone', jsonb_build_object('host', false, 'guest', false),
    'mulliganWanted', jsonb_build_object('host', false, 'guest', false),
    'pendingReaction', NULL, 'reactionSide', NULL,
    'logs', jsonb_build_array('จับคู่สำเร็จ! ผู้ได้สิทธิ์เริ่มก่อน: ' || CASE WHEN v_first='host' THEN v_host_name ELSE v_guest_name END),
    'players', jsonb_build_object(
      'host', jsonb_build_object(
        'uid', v_room.host_id, 'name', v_host_name, 'domain', v_h_built->'domain',
        'hp', (v_h_built->'domain'->>'hp')::INT, 'maxHp', (v_h_built->'domain'->>'hp')::INT,
        'atk', (v_h_built->'domain'->>'atk')::INT, 'domainAttacked', false,
        'marks', 0, 'turnMarks', 0, 'redShield', 0, 'reactionShield', 0, 'lostUnitThisTurn', false, 'mana', 0,
        'deck', v_h_deck, 'hand', v_h_hand, 'field', '[]'::jsonb, 'fieldCard', NULL, 'graveyard', '[]'::jsonb
      ),
      'guest', jsonb_build_object(
        'uid', v_uid, 'name', v_guest_name, 'domain', v_g_built->'domain',
        'hp', (v_g_built->'domain'->>'hp')::INT, 'maxHp', (v_g_built->'domain'->>'hp')::INT,
        'atk', (v_g_built->'domain'->>'atk')::INT, 'domainAttacked', false,
        'marks', 0, 'turnMarks', 0, 'redShield', 0, 'reactionShield', 0, 'lostUnitThisTurn', false, 'mana', 0,
        'deck', v_g_deck, 'hand', v_g_hand, 'field', '[]'::jsonb, 'fieldCard', NULL, 'graveyard', '[]'::jsonb
      )
    )
  );

  UPDATE public.tcg_duel_rooms SET guest_id = v_uid, status = 'playing', game_state = v_state, updated_at = NOW() WHERE id = v_room.id;
  RETURN jsonb_build_object('status','success','room_id',v_room.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_join_room_paid(p_room_code TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$ BEGIN RETURN public.rpc_tcg_pvp_join_room_locked(p_room_code, ''); END; $$;

CREATE OR REPLACE FUNCTION public._tcg_pvp_grant_mark(p_player JSONB, p_turn INT, p_amount INT DEFAULT 1)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_cur INT := COALESCE((p_player->>'marks')::INT, 0);
  v_tmarks INT := COALESCE((p_player->>'turnMarks')::INT, 0);
  v_cap INT := CASE WHEN COALESCE(p_turn, 1) <= 2 THEN 1 ELSE 2 END;
  v_add INT;
BEGIN
  IF v_cur >= 7 OR v_tmarks >= v_cap THEN RETURN p_player; END IF;
  v_add := LEAST(GREATEST(0, p_amount), v_cap - v_tmarks, 7 - v_cur);
  IF v_add <= 0 THEN RETURN p_player; END IF;
  RETURN jsonb_set(jsonb_set(p_player, '{marks}', to_jsonb(v_cur + v_add)), '{turnMarks}', to_jsonb(v_tmarks + v_add));
END;
$$;

CREATE OR REPLACE FUNCTION public._tcg_pvp_heal_domain(p_player JSONB, p_raw_heal INT, p_turn INT, p_is_reaction BOOLEAN DEFAULT FALSE)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_hp INT := COALESCE((p_player->>'hp')::INT, 0);
  v_max INT := COALESCE((p_player->>'maxHp')::INT, 30);
  v_amt INT := GREATEST(0, COALESCE(p_raw_heal, 0));
  v_direct INT := LEAST(GREATEST(0, v_max - v_hp), v_amt);
  v_over INT := v_amt - v_direct;
  v_dom_eff TEXT := COALESCE(p_player->'domain'->>'effect_type', '');
  v_is_red BOOLEAN := (COALESCE(p_player->'domain'->>'color', '') = 'Red') OR (v_dom_eff IN ('domain_mark_survive','domain_mark_boss_03','domain_mark_boss_04','domain_mark_boss_08'));
  v_red_sh INT := COALESCE((p_player->>'redShield')::INT, 0);
  v_rx_sh INT := COALESCE((p_player->>'reactionShield')::INT, 0);
  v_gain_red INT := 0;
BEGIN
  p_player := jsonb_set(p_player, '{hp}', to_jsonb(v_hp + v_direct));
  IF v_over > 0 THEN
    IF v_is_red THEN
      v_gain_red := LEAST(5 - v_red_sh, v_over);
      IF v_gain_red > 0 THEN p_player := jsonb_set(p_player, '{redShield}', to_jsonb(v_red_sh + v_gain_red)); END IF;
      IF p_is_reaction AND v_over > v_gain_red THEN
        p_player := jsonb_set(p_player, '{reactionShield}', to_jsonb(v_rx_sh + (v_over - v_gain_red)));
      END IF;
      IF v_over >= 2 AND v_dom_eff IN ('domain_mark_survive','domain_mark_boss_03','domain_mark_boss_04','domain_mark_boss_08') THEN
        p_player := public._tcg_pvp_grant_mark(p_player, p_turn, 1);
      END IF;
    ELSIF p_is_reaction THEN
      p_player := jsonb_set(p_player, '{reactionShield}', to_jsonb(v_rx_sh + v_over));
    END IF;
  END IF;
  RETURN p_player;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_action(p_room_id UUID, p_action TEXT, p_payload JSONB DEFAULT '{}'::jsonb)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.tcg_duel_rooms%ROWTYPE;
  v_st JSONB; v_me TEXT; v_opp TEXT; v_p JSONB; v_e JSONB; v_logs JSONB;
  v_turn INT; v_first TEXT; v_phase TEXT;
  v_hand JSONB; v_deck JSONB; v_field JSONB; v_efield JSONB; v_gy JSONB;
  v_card JSONB; v_idx INT; v_tidx INT; v_sac_idx INT;
  v_arr JSONB[]; v_shuf JSONB; v_mul_idxs INT[]; v_keep_hand JSONB;
  v_draw_cnt INT; v_mana INT; v_mana_add INT; v_unit JSONB; v_eunit JSONB;
  v_dmg INT; v_edmg INT; v_eff TEXT; v_ed JSONB; v_dom_eff TEXT; v_opp_dom_eff TEXT;
  v_marks INT; v_before_marks INT; v_disc_idxs INT[]; v_next_side TEXT; v_next_turn INT;
  v_dice INT; v_add_marks INT := 0; v_rx JSONB;
  v_red_sh INT; v_rx_sh INT; v_blocked INT; v_timing TEXT;
  v_first_dom_eff TEXT; v_atk_uid TEXT; v_atk_alive BOOLEAN;
  v_distinct_colors INT;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  SELECT * INTO v_room FROM public.tcg_duel_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.status <> 'playing' THEN RETURN jsonb_build_object('status','error','message','ห้องนี้ไม่ได้กำลังเล่นอยู่'); END IF;

  IF v_uid = v_room.host_id THEN v_me := 'host'; v_opp := 'guest';
  ELSIF v_uid = v_room.guest_id THEN v_me := 'guest'; v_opp := 'host';
  ELSE RETURN jsonb_build_object('status','error','message','คุณไม่ได้อยู่ในห้องนี้'); END IF;

  v_st := v_room.game_state;
  v_turn := (v_st->>'turn')::INT;
  v_first := v_st->>'firstPlayer';
  v_phase := v_st->>'phase';
  v_logs := COALESCE(v_st->'logs', '[]'::jsonb);
  v_p := v_st->'players'->v_me;
  v_e := v_st->'players'->v_opp;

  IF p_action = 'surrender' THEN
    v_logs := jsonb_build_array(format('[T%s] %s ขอยอมแพ้!', v_turn, v_p->>'name')) || v_logs;
    v_st := jsonb_set(v_st, '{logs}', v_logs);
    PERFORM public._tcg_finalize_pvp_match(p_room_id, (v_e->>'uid')::UUID, v_uid, v_st, 'ยอมแพ้');
    RETURN jsonb_build_object('status','success','finished',true);
  END IF;

  IF p_action = 'mulligan' THEN
    IF v_phase <> 'mulligan' OR (v_st->'mulliganDone'->>v_me)::BOOLEAN THEN
      RETURN jsonb_build_object('status','error','message','ไม่สามารถทำ Mulligan ได้');
    END IF;
    SELECT ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_payload->'indices','[]'::jsonb))::INT) INTO v_mul_idxs;
    v_hand := v_p->'hand'; v_deck := v_p->'deck';
    IF array_length(v_mul_idxs, 1) > 0 THEN
      SELECT ARRAY(
        SELECT elem FROM jsonb_array_elements(v_deck) AS elem
        UNION ALL
        SELECT elem FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord) WHERE (ord - 1)::INT = ANY(v_mul_idxs)
      ) INTO v_arr;
      SELECT COALESCE(jsonb_agg(x ORDER BY random()), '[]'::jsonb) INTO v_shuf FROM unnest(v_arr) AS x;
      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_keep_hand FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord) WHERE NOT ((ord - 1)::INT = ANY(v_mul_idxs));
      v_draw_cnt := LEAST(array_length(v_mul_idxs, 1), jsonb_array_length(v_shuf));
      SELECT v_keep_hand || COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_hand FROM (SELECT elem FROM jsonb_array_elements(v_shuf) WITH ORDINALITY AS t(elem, ord) WHERE ord <= v_draw_cnt) s;
      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_deck FROM (SELECT elem FROM jsonb_array_elements(v_shuf) WITH ORDINALITY AS t(elem, ord) WHERE ord > v_draw_cnt) s;
      v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{deck}', v_deck);
      v_st := jsonb_set(v_st, ARRAY['mulliganWanted', v_me], 'true'::jsonb);
      v_logs := jsonb_build_array(format('%s เปลี่ยนการ์ด Mulligan %s ใบ', v_p->>'name', v_draw_cnt)) || v_logs;
    ELSE
      v_logs := jsonb_build_array(format('%s เก็บการ์ดมือเริ่มต้น', v_p->>'name')) || v_logs;
    END IF;
    v_st := jsonb_set(v_st, ARRAY['players', v_me], v_p);
    v_st := jsonb_set(v_st, ARRAY['mulliganDone', v_me], 'true'::jsonb);

    IF (v_st->'mulliganDone'->>'host')::BOOLEAN AND (v_st->'mulliganDone'->>'guest')::BOOLEAN THEN
      IF (v_st->'mulliganWanted'->>'host')::BOOLEAN AND NOT (v_st->'mulliganWanted'->>'guest')::BOOLEAN THEN v_first := 'guest';
      ELSIF (v_st->'mulliganWanted'->>'guest')::BOOLEAN AND NOT (v_st->'mulliganWanted'->>'host')::BOOLEAN THEN v_first := 'host';
      ELSIF (v_st->'mulliganWanted'->>'host')::BOOLEAN AND (v_st->'mulliganWanted'->>'guest')::BOOLEAN THEN v_first := CASE WHEN (v_st->>'initialFirst') = 'host' THEN 'guest' ELSE 'host' END;
      ELSE v_first := v_st->>'initialFirst'; END IF;

      v_first_dom_eff := COALESCE(v_st->'players'->v_first->'domain'->>'effect_type', '');
      v_st := jsonb_set(v_st, '{firstPlayer}', to_jsonb(v_first));
      v_st := jsonb_set(v_st, '{activeSide}', to_jsonb(v_first));
      v_st := jsonb_set(v_st, '{phase}', CASE WHEN v_first_dom_eff = 'domain_mark_boss_05' THEN '"Dice"'::jsonb ELSE '"Main"'::jsonb END);
      v_st := jsonb_set(v_st, ARRAY['players', v_first, 'mana'], '1'::jsonb);
      v_logs := jsonb_build_array(format('เริ่มรอบที่ 1! %s ได้เริ่มก่อน (+1 Mana)', v_st->'players'->v_first->>'name')) || v_logs;
    END IF;
    v_st := jsonb_set(v_st, '{logs}', v_logs);
    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  -- สวนกลับ Instant Reaction
  IF p_action IN ('react_pass', 'react_cast') THEN
    IF (v_st->>'reactionSide') <> v_me OR (v_st->'pendingReaction') IS NULL OR (v_st->'pendingReaction') = 'null'::jsonb THEN
      RETURN jsonb_build_object('status','error','message','ไม่ใช่จังหวะสวนกลับของคุณ');
    END IF;
    v_rx := v_st->'pendingReaction';

    IF p_action = 'react_cast' THEN
      v_idx := (p_payload->>'hand_idx')::INT;
      v_hand := v_p->'hand'; v_card := v_hand->v_idx;
      v_timing := LOWER(COALESCE(v_card->>'spell_timing', ''));
      IF v_card IS NULL OR (v_card->>'card_type') <> 'Spell' OR NOT (v_timing LIKE '%instant%' OR v_timing LIKE '%counter%' OR v_timing LIKE '%quick%') THEN
        RETURN jsonb_build_object('status','error','message','ช่วงสวนกลับใช้ได้เฉพาะเวท Instant เท่านั้น');
      END IF;
      IF COALESCE((v_card->>'mana_cost')::INT, 0) > COALESCE((v_p->>'mana')::INT, 0) THEN
        RETURN jsonb_build_object('status','error','message','Mana ไม่เพียงพอ');
      END IF;
      v_p := jsonb_set(v_p, '{mana}', to_jsonb((v_p->>'mana')::INT - (v_card->>'mana_cost')::INT));
      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_hand FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord) WHERE (ord - 1)::INT <> v_idx;
      v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{graveyard}', COALESCE(v_p->'graveyard','[]'::jsonb) || jsonb_build_array(v_card));
      v_eff := COALESCE(v_card->>'effect_type', 'none'); v_ed := COALESCE(v_card->'effect_data', '{}'::jsonb);
      v_field := v_p->'field'; v_efield := v_e->'field'; v_deck := v_p->'deck';
      v_dom_eff := COALESCE(v_p->'domain'->>'effect_type', '');

      IF v_eff = 'heal_domain' THEN
        v_p := public._tcg_pvp_heal_domain(v_p, COALESCE((v_ed->>'heal')::INT, 5), v_turn, TRUE);
        IF v_dom_eff IN ('domain_mark_survive','domain_mark_boss_04') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
      ELSIF v_eff = 'gain_mana' THEN
        v_p := jsonb_set(v_p, '{mana}', to_jsonb(LEAST(15, (v_p->>'mana')::INT + COALESCE((v_ed->>'mana')::INT, 3))));
      ELSIF v_eff = 'direct_damage_enemy' THEN
        v_e := jsonb_set(v_e, '{hp}', to_jsonb((v_e->>'hp')::INT - COALESCE((v_ed->>'damage')::INT, 5)));
      ELSIF v_eff = 'buff_unit_atk' AND jsonb_array_length(v_field) > 0 THEN
        v_tidx := LEAST(jsonb_array_length(v_field) - 1, GREATEST(0, COALESCE((p_payload->>'target_idx')::INT, 0)));
        v_p := jsonb_set(v_p, ARRAY['field', v_tidx::TEXT, 'curAtk'], to_jsonb((v_field->v_tidx->>'curAtk')::INT + COALESCE((v_ed->>'atk')::INT, 3)));
      ELSIF v_eff = 'buff_unit_hp' AND jsonb_array_length(v_field) > 0 THEN
        v_tidx := LEAST(jsonb_array_length(v_field) - 1, GREATEST(0, COALESCE((p_payload->>'target_idx')::INT, 0)));
        v_p := jsonb_set(v_p, ARRAY['field', v_tidx::TEXT, 'curHp'], to_jsonb((v_field->v_tidx->>'curHp')::INT + COALESCE((v_ed->>'hp')::INT, 4)));
        IF v_dom_eff IN ('domain_mark_survive','domain_mark_boss_04') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
      ELSIF v_eff = 'buff_all_atk' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curAtk}', to_jsonb((u->>'curAtk')::INT + COALESCE((v_ed->>'atk')::INT,2)))), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u;
        v_p := jsonb_set(v_p, '{field}', v_field);
      ELSIF v_eff IN ('buff_all_hp','heal_all_units') THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT + COALESCE((v_ed->>'hp')::INT, COALESCE((v_ed->>'heal')::INT,3))))), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u;
        v_p := jsonb_set(v_p, '{field}', v_field);
        IF jsonb_array_length(v_field) > 0 AND v_dom_eff IN ('domain_mark_survive','domain_mark_boss_04') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
      ELSIF v_eff = 'damage_enemy_unit' AND jsonb_array_length(v_efield) > 0 THEN
        v_tidx := LEAST(jsonb_array_length(v_efield) - 1, GREATEST(0, COALESCE((p_payload->>'target_idx')::INT, 0)));
        v_efield := jsonb_set(v_efield, ARRAY[v_tidx::TEXT, 'curHp'], to_jsonb((v_efield->v_tidx->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT, 4)));
        IF ((v_efield->v_tidx->>'curHp')::INT) <= 0 THEN
          v_e := jsonb_set(v_e, '{lostUnitThisTurn}', 'true'::jsonb);
          v_e := jsonb_set(v_e, '{graveyard}', COALESCE(v_e->'graveyard','[]'::jsonb) || jsonb_build_array(v_efield->v_tidx));
          IF v_dom_eff IN ('domain_mark_damage','domain_mark_atk','domain_mark_boss_01') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
        END IF;
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      ELSIF v_eff IN ('draw', 'add_domain_mark_and_draw') THEN
        v_draw_cnt := LEAST(COALESCE((v_ed->>'count')::INT,2), jsonb_array_length(v_deck));
        IF v_draw_cnt > 0 THEN
          SELECT v_p->'hand' || COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_hand FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord <= v_draw_cnt) s;
          SELECT COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_deck FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord > v_draw_cnt) s;
          v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{deck}', v_deck);
        END IF;
        IF v_eff = 'add_domain_mark_and_draw' THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, COALESCE((v_ed->>'marks')::INT, 1)); END IF;
      ELSIF v_eff = 'damage_all_enemy_units' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT,3)))), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u;
        IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT <= 0) THEN
          v_e := jsonb_set(v_e, '{lostUnitThisTurn}', 'true'::jsonb);
          IF v_dom_eff IN ('domain_mark_damage','domain_mark_atk','domain_mark_boss_01') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
        END IF;
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      ELSIF v_eff = 'add_domain_mark_and_buff' THEN
        v_p := public._tcg_pvp_grant_mark(v_p, v_turn, COALESCE((v_ed->>'marks')::INT, 1));
        v_p := jsonb_set(v_p, '{atk}', to_jsonb((v_p->>'atk')::INT + COALESCE((v_ed->>'atk')::INT, 2)));
      ELSIF v_eff = 'add_domain_mark_and_heal' THEN
        v_p := public._tcg_pvp_grant_mark(v_p, v_turn, COALESCE((v_ed->>'marks')::INT, 1));
        v_p := public._tcg_pvp_heal_domain(v_p, COALESCE((v_ed->>'heal')::INT, 6), v_turn, TRUE);
      END IF;

      IF v_eff NOT LIKE 'add_domain_mark%' THEN
        IF v_dom_eff IN ('domain_mark_spell', 'domain_mark_boss_09') THEN
          v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
        ELSIF v_dom_eff = 'domain_mark_boss_06' AND v_eff IN ('direct_damage_enemy','damage_enemy_unit','damage_all_enemy_units') THEN
          v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
        END IF;
      END IF;

      v_marks := COALESCE((v_p->>'marks')::INT, 0);
      v_logs := jsonb_build_array(format('[T%s] %s ร่าย Instant สวนกลับ: %s!', v_turn, v_p->>'name', v_card->>'name')) || v_logs;
      v_st := jsonb_set(jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), ARRAY['players', v_opp], v_e), '{logs}', v_logs);

      IF (v_e->>'hp')::INT <= 0 THEN
        PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st, 'Combat Victory');
        RETURN jsonb_build_object('status','success','finished',true);
      END IF;
      IF v_marks >= 7 THEN
        PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st, 'Domain Victory');
        RETURN jsonb_build_object('status','success','finished',true);
      END IF;

      IF public._tcg_pvp_has_playable_instant(v_p, v_e) THEN
        UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
        RETURN jsonb_build_object('status','success');
      END IF;
    END IF;

    v_st := jsonb_set(jsonb_set(v_st, '{pendingReaction}', 'null'::jsonb), '{reactionSide}', 'null'::jsonb);
    IF (v_rx->>'kind') = 'attack' THEN
      v_efield := v_e->'field';
      v_atk_uid := COALESCE(v_rx->>'attacker_uid', '');
      v_atk_alive := TRUE;
      IF (v_rx->>'attacker_type') = 'unit' THEN
        SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(v_efield) u WHERE (u->>'uid') = v_atk_uid AND (u->>'curHp')::INT > 0) INTO v_atk_alive;
      END IF;

      IF NOT v_atk_alive THEN
        v_logs := jsonb_build_array(format('[T%s] การโจมตีของ %s ถูกสกัดกั้น (Unit ถูกทำลายก่อนปะทะ!)', v_turn, v_e->>'name')) || v_logs;
        v_st := jsonb_set(v_st, '{logs}', v_logs);
        UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
        RETURN jsonb_build_object('status','success');
      END IF;

      v_dmg := (v_rx->>'dmg')::INT;
      v_opp_dom_eff := COALESCE(v_e->'domain'->>'effect_type', '');
      IF (v_rx->>'target_type') = 'domain' THEN
        v_red_sh := COALESCE((v_p->>'redShield')::INT, 0);
        v_blocked := LEAST(v_red_sh, v_dmg);
        v_dmg := GREATEST(0, v_dmg - v_blocked);
        v_p := jsonb_set(v_p, '{redShield}', to_jsonb(v_red_sh - v_blocked));

        v_rx_sh := COALESCE((v_p->>'reactionShield')::INT, 0);
        v_blocked := LEAST(v_rx_sh, v_dmg);
        v_dmg := GREATEST(0, v_dmg - v_blocked);
        v_p := jsonb_set(jsonb_set(v_p, '{reactionShield}', to_jsonb(v_rx_sh - v_blocked)), '{hp}', to_jsonb((v_p->>'hp')::INT - v_dmg));

        IF v_dmg >= 4 AND COALESCE((v_p->>'marks')::INT, 0) > 0 THEN
          v_p := jsonb_set(v_p, '{marks}', to_jsonb(GREATEST(0, (v_p->>'marks')::INT - 1)));
        END IF;
        v_logs := jsonb_build_array(format('[T%s] %s โจมตี Domain %s -%s HP', v_turn, v_e->>'name', v_p->>'name', v_dmg)) || v_logs;
      ELSE
        v_tidx := (v_rx->>'target_idx')::INT;
        v_field := v_p->'field';
        IF v_field->v_tidx IS NOT NULL THEN
          v_eunit := v_field->v_tidx;
          v_edmg := (v_eunit->>'curAtk')::INT;
          v_eunit := jsonb_set(v_eunit, '{curHp}', to_jsonb((v_eunit->>'curHp')::INT - v_dmg));
          v_field := jsonb_set(v_field, ARRAY[v_tidx::TEXT], v_eunit);
          IF (v_eunit->>'curHp')::INT <= 0 THEN
            v_p := jsonb_set(v_p, '{lostUnitThisTurn}', 'true'::jsonb);
            v_p := jsonb_set(v_p, '{graveyard}', COALESCE(v_p->'graveyard','[]'::jsonb) || jsonb_build_array(v_eunit));
            IF v_opp_dom_eff IN ('domain_mark_damage','domain_mark_atk','domain_mark_boss_01') THEN v_e := public._tcg_pvp_grant_mark(v_e, v_turn, 1); END IF;
          END IF;

          IF (v_rx->>'attacker_type') = 'unit' THEN
            SELECT (ord - 1)::INT INTO v_idx FROM jsonb_array_elements(v_efield) WITH ORDINALITY AS t(elem, ord) WHERE (elem->>'uid') = v_atk_uid LIMIT 1;
            IF v_idx IS NOT NULL THEN
              v_unit := jsonb_set(v_efield->v_idx, '{curHp}', to_jsonb((v_efield->v_idx->>'curHp')::INT - v_edmg));
              v_efield := jsonb_set(v_efield, ARRAY[v_idx::TEXT], v_unit);
              IF (v_unit->>'curHp')::INT > 0 AND v_opp_dom_eff IN ('domain_mark_survive','domain_mark_boss_03','domain_mark_boss_08','domain_mark_boss_10') THEN
                v_e := public._tcg_pvp_grant_mark(v_e, v_turn, 1);
              ELSIF (v_unit->>'curHp')::INT <= 0 THEN
                v_e := jsonb_set(v_e, '{lostUnitThisTurn}', 'true'::jsonb);
                v_e := jsonb_set(v_e, '{graveyard}', COALESCE(v_e->'graveyard','[]'::jsonb) || jsonb_build_array(v_unit));
              END IF;
            END IF;
          END IF;
          SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u WHERE (u->>'curHp')::INT > 0;
          SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
          v_p := jsonb_set(v_p, '{field}', v_field);
          v_e := jsonb_set(v_e, '{field}', v_efield);
          v_logs := jsonb_build_array(format('[T%s] Unit ปะทะกัน (-%s / -%s)', v_turn, v_dmg, v_edmg)) || v_logs;
        END IF;
      END IF;

      IF (v_opp_dom_eff IN ('domain_mark_damage','domain_mark_atk') AND v_dmg >= 4)
         OR (v_opp_dom_eff IN ('domain_mark_boss_02','domain_mark_boss_07','domain_mark_boss_10') AND v_dmg >= 5) THEN
        v_e := public._tcg_pvp_grant_mark(v_e, v_turn, 1);
      END IF;

      v_st := jsonb_set(jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), ARRAY['players', v_opp], v_e), '{logs}', v_logs);
      IF (v_p->>'hp')::INT <= 0 THEN
        PERFORM public._tcg_finalize_pvp_match(p_room_id, (v_e->>'uid')::UUID, v_uid, v_st, 'Combat Victory');
        RETURN jsonb_build_object('status','success','finished',true);
      END IF;
      IF COALESCE((v_e->>'marks')::INT, 0) >= 7 THEN
        PERFORM public._tcg_finalize_pvp_match(p_room_id, (v_e->>'uid')::UUID, v_uid, v_st, 'Domain Victory');
        RETURN jsonb_build_object('status','success','finished',true);
      END IF;
    END IF;
    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  IF (v_st->>'activeSide') <> v_me THEN
    RETURN jsonb_build_object('status','error','message','ยังไม่ถึงเทิร์นของคุณ');
  END IF;

  -- ทอยลูกเต๋า (DM-BS05): 1-3 = +1 Mana | 4-5 = +1 Mark | 6 = +1 Mark & +1 Mana
  IF p_action = 'roll_dice' THEN
    IF v_phase <> 'Dice' THEN RETURN jsonb_build_object('status','error','message','ไม่อยู่ในช่วงทอยลูกเต๋า'); END IF;
    v_dice := FLOOR(random() * 6)::INT + 1;
    v_before_marks := COALESCE((v_p->>'marks')::INT, 0);
    IF v_dice = 6 THEN
      v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
      v_p := jsonb_set(v_p, '{mana}', to_jsonb(LEAST(15, (v_p->>'mana')::INT + 1)));
    ELSIF v_dice >= 4 THEN
      v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
      IF COALESCE((v_p->>'marks')::INT, 0) = v_before_marks THEN
        v_p := jsonb_set(v_p, '{mana}', to_jsonb(LEAST(15, (v_p->>'mana')::INT + 1)));
      END IF;
    ELSE
      v_p := jsonb_set(v_p, '{mana}', to_jsonb(LEAST(15, (v_p->>'mana')::INT + 1)));
    END IF;
    v_add_marks := COALESCE((v_p->>'marks')::INT, 0) - v_before_marks;
    v_marks := COALESCE((v_p->>'marks')::INT, 0);

    v_logs := jsonb_build_array(format('[T%s] %s ทอยเต๋าได้ [%s] (+%s Mark)', v_turn, v_p->>'name', v_dice, v_add_marks)) || v_logs;
    v_phase := CASE WHEN (v_turn = 1 AND v_me = v_first) OR jsonb_array_length(v_p->'deck') = 0 THEN 'Main' ELSE 'Draw' END;
    v_st := jsonb_set(jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), '{phase}', to_jsonb(v_phase)), '{logs}', v_logs);
    IF v_marks >= 7 THEN
      PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st, 'Domain Victory');
      RETURN jsonb_build_object('status','success','dice',v_dice,'added_marks',v_add_marks,'finished',true);
    END IF;
    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success','dice',v_dice,'added_marks',v_add_marks);
  END IF;

  IF p_action = 'draw_card' THEN
    IF v_phase <> 'Draw' THEN RETURN jsonb_build_object('status','error','message','ไม่อยู่ในช่วงจั่วการ์ด'); END IF;
    v_deck := v_p->'deck';
    IF jsonb_array_length(v_deck) > 0 THEN
      SELECT v_p->'hand' || jsonb_build_array(v_deck->0) INTO v_hand;
      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_deck FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord > 1) s;
      v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{deck}', v_deck);
    END IF;
    v_logs := jsonb_build_array(format('[T%s] %s จั่วการ์ดเข้าสู่ Main Phase', v_turn, v_p->>'name')) || v_logs;
    v_st := jsonb_set(jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), '{phase}', '"Main"'::jsonb), '{logs}', v_logs);
    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  IF p_action = 'play_card' THEN
    IF v_phase <> 'Main' THEN RETURN jsonb_build_object('status','error','message','ลงการ์ดได้เฉพาะช่วง Main Phase'); END IF;
    v_idx := (p_payload->>'hand_idx')::INT;
    v_hand := v_p->'hand'; v_card := v_hand->v_idx;
    IF v_card IS NULL THEN RETURN jsonb_build_object('status','error','message','ไม่พบการ์ดบนมือ'); END IF;
    v_mana := (v_p->>'mana')::INT;
    IF (v_card->>'mana_cost')::INT > v_mana THEN RETURN jsonb_build_object('status','error','message','Mana ไม่เพียงพอ'); END IF;

    v_mana := v_mana - (v_card->>'mana_cost')::INT;
    SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_hand FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord) WHERE (ord - 1)::INT <> v_idx;
    v_p := jsonb_set(jsonb_set(v_p, '{mana}', to_jsonb(v_mana)), '{hand}', v_hand);

    v_deck := v_p->'deck'; v_field := v_p->'field'; v_efield := v_e->'field'; v_gy := v_p->'graveyard';
    v_eff := COALESCE(v_card->>'effect_type', 'none'); v_ed := COALESCE(v_card->'effect_data', '{}'::jsonb);
    v_dom_eff := COALESCE(v_p->'domain'->>'effect_type', '');

    IF (v_card->>'card_type') = 'Unit' THEN
      IF jsonb_array_length(v_field) >= 5 THEN
        v_sac_idx := (p_payload->>'sacrifice_idx')::INT;
        IF v_sac_idx IS NULL OR v_field->v_sac_idx IS NULL THEN RETURN jsonb_build_object('status','error','message','สนามเต็ม 5 ช่อง กรุณาเลือก Unit ส่งลงสุสาน'); END IF;
        v_gy := v_gy || jsonb_build_array(v_field->v_sac_idx);
        SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) WITH ORDINALITY AS t(elem, ord) WHERE (ord - 1)::INT <> v_sac_idx;
        v_p := jsonb_set(v_p, '{graveyard}', v_gy);
      END IF;
      v_unit := v_card || jsonb_build_object(
        'curAtk', (v_card->>'atk')::INT + CASE WHEN (v_p->'fieldCard'->>'effect_type')='field_atk_boost' THEN 1 ELSE 0 END + CASE WHEN v_eff='buff_self_atk' THEN COALESCE((v_ed->>'atk')::INT,1) ELSE 0 END,
        'curHp', (v_card->>'hp')::INT + CASE WHEN (v_p->'fieldCard'->>'effect_type')='field_hp_boost' THEN 2 ELSE 0 END,
        'summonedThisTurn', true, 'attacked', false
      );
      v_field := v_field || jsonb_build_array(v_unit);
      v_p := jsonb_set(v_p, '{field}', v_field);

      IF v_eff = 'direct_damage_enemy' THEN v_e := jsonb_set(v_e, '{hp}', to_jsonb((v_e->>'hp')::INT - COALESCE((v_ed->>'damage')::INT,2)));
      ELSIF v_eff = 'add_domain_mark' THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, COALESCE((v_ed->>'marks')::INT, 1));
      ELSIF v_eff = 'gain_mana' THEN v_p := jsonb_set(v_p, '{mana}', to_jsonb(LEAST(15, (v_p->>'mana')::INT + COALESCE((v_ed->>'mana')::INT,1))));
      ELSIF v_eff = 'heal_domain' THEN
        v_p := public._tcg_pvp_heal_domain(v_p, COALESCE((v_ed->>'heal')::INT, 3), v_turn, FALSE);
        IF v_dom_eff IN ('domain_mark_survive','domain_mark_boss_04') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
      ELSIF v_eff = 'heal_all_units' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT + COALESCE((v_ed->>'heal')::INT, 2)))), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_p->'field') u;
        v_p := jsonb_set(v_p, '{field}', v_field);
        IF jsonb_array_length(v_field) > 0 AND v_dom_eff IN ('domain_mark_survive','domain_mark_boss_04') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
      ELSIF v_eff = 'draw' THEN
        v_draw_cnt := LEAST(COALESCE((v_ed->>'count')::INT,1), jsonb_array_length(v_deck));
        IF v_draw_cnt > 0 THEN
          SELECT v_p->'hand' || COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_hand FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord <= v_draw_cnt) s;
          SELECT COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_deck FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord > v_draw_cnt) s;
          v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{deck}', v_deck);
          IF v_dom_eff = 'domain_mark_boss_05' THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
        END IF;
      ELSIF v_eff = 'damage_enemy_unit' AND jsonb_array_length(v_efield) > 0 THEN
        v_tidx := LEAST(jsonb_array_length(v_efield) - 1, GREATEST(0, COALESCE((p_payload->>'target_idx')::INT, 0)));
        v_efield := jsonb_set(v_efield, ARRAY[v_tidx::TEXT, 'curHp'], to_jsonb((v_efield->v_tidx->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT,2)));
        IF ((v_efield->v_tidx->>'curHp')::INT) <= 0 THEN
          v_e := jsonb_set(v_e, '{lostUnitThisTurn}', 'true'::jsonb);
          v_e := jsonb_set(v_e, '{graveyard}', COALESCE(v_e->'graveyard','[]'::jsonb) || jsonb_build_array(v_efield->v_tidx));
          IF v_dom_eff IN ('domain_mark_damage','domain_mark_atk','domain_mark_boss_01') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
        END IF;
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      ELSIF v_eff = 'damage_all_enemy_units' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT,2)))), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u;
        IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT <= 0) THEN
          v_e := jsonb_set(v_e, '{lostUnitThisTurn}', 'true'::jsonb);
          IF v_dom_eff IN ('domain_mark_damage','domain_mark_atk','domain_mark_boss_01') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
        END IF;
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      END IF;
      IF v_dom_eff = 'domain_mark_boss_01' AND (v_card->>'mana_cost')::INT <= 2 THEN
        v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
      END IF;
      v_logs := jsonb_build_array(format('[T%s] %s ลง Unit: %s', v_turn, v_p->>'name', v_card->>'name')) || v_logs;

    ELSIF (v_card->>'card_type') = 'Field' THEN
      IF (v_p->'fieldCard') IS NOT NULL AND (v_p->'fieldCard') <> 'null'::jsonb THEN v_gy := v_gy || jsonb_build_array(v_p->'fieldCard'); END IF;
      v_p := jsonb_set(jsonb_set(v_p, '{fieldCard}', v_card), '{graveyard}', v_gy);
      v_logs := jsonb_build_array(format('[T%s] %s เปิด Field: %s', v_turn, v_p->>'name', v_card->>'name')) || v_logs;

    ELSIF (v_card->>'card_type') = 'Spell' THEN
      v_gy := v_gy || jsonb_build_array(v_card); v_p := jsonb_set(v_p, '{graveyard}', v_gy);
      IF v_eff IN ('draw', 'add_domain_mark_and_draw') THEN
        v_draw_cnt := LEAST(COALESCE((v_ed->>'count')::INT,2), jsonb_array_length(v_deck));
        IF v_draw_cnt > 0 THEN
          SELECT v_p->'hand' || COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_hand FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord <= v_draw_cnt) s;
          SELECT COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_deck FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord > v_draw_cnt) s;
          v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{deck}', v_deck);
        END IF;
        IF v_eff = 'add_domain_mark_and_draw' THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, COALESCE((v_ed->>'marks')::INT, 1)); END IF;
      ELSIF v_eff = 'gain_mana' THEN v_p := jsonb_set(v_p, '{mana}', to_jsonb(LEAST(15, (v_p->>'mana')::INT + COALESCE((v_ed->>'mana')::INT,3))));
      ELSIF v_eff = 'direct_damage_enemy' THEN v_e := jsonb_set(v_e, '{hp}', to_jsonb((v_e->>'hp')::INT - COALESCE((v_ed->>'damage')::INT,5)));
      ELSIF v_eff = 'heal_domain' THEN
        v_p := public._tcg_pvp_heal_domain(v_p, COALESCE((v_ed->>'heal')::INT,5), v_turn, FALSE);
        IF v_dom_eff IN ('domain_mark_survive','domain_mark_boss_04') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
      ELSIF v_eff = 'buff_all_atk' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curAtk}', to_jsonb((u->>'curAtk')::INT + COALESCE((v_ed->>'atk')::INT,2)))), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u;
        v_p := jsonb_set(v_p, '{field}', v_field);
      ELSIF v_eff IN ('buff_all_hp','heal_all_units') THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT + COALESCE((v_ed->>'hp')::INT, COALESCE((v_ed->>'heal')::INT,3))))), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u;
        v_p := jsonb_set(v_p, '{field}', v_field);
        IF jsonb_array_length(v_field) > 0 AND v_dom_eff IN ('domain_mark_survive','domain_mark_boss_04') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
        IF COALESCE((v_ed->>'draw')::INT, 0) > 0 THEN
          v_draw_cnt := LEAST((v_ed->>'draw')::INT, jsonb_array_length(v_p->'deck'));
          IF v_draw_cnt > 0 THEN
            SELECT v_p->'hand' || COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_hand FROM (SELECT elem FROM jsonb_array_elements(v_p->'deck') WITH ORDINALITY AS t(elem, ord) WHERE ord <= v_draw_cnt) s;
            SELECT COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_deck FROM (SELECT elem FROM jsonb_array_elements(v_p->'deck') WITH ORDINALITY AS t(elem, ord) WHERE ord > v_draw_cnt) s;
            v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{deck}', v_deck);
          END IF;
        END IF;
      ELSIF v_eff = 'buff_unit_atk' AND jsonb_array_length(v_field) > 0 THEN
        v_tidx := LEAST(jsonb_array_length(v_field) - 1, GREATEST(0, COALESCE((p_payload->>'target_idx')::INT, 0)));
        v_p := jsonb_set(v_p, ARRAY['field', v_tidx::TEXT, 'curAtk'], to_jsonb((v_field->v_tidx->>'curAtk')::INT + COALESCE((v_ed->>'atk')::INT,3)));
      ELSIF v_eff = 'buff_unit_hp' AND jsonb_array_length(v_field) > 0 THEN
        v_tidx := LEAST(jsonb_array_length(v_field) - 1, GREATEST(0, COALESCE((p_payload->>'target_idx')::INT, 0)));
        v_p := jsonb_set(v_p, ARRAY['field', v_tidx::TEXT, 'curHp'], to_jsonb((v_field->v_tidx->>'curHp')::INT + COALESCE((v_ed->>'hp')::INT,4)));
        IF v_dom_eff IN ('domain_mark_survive','domain_mark_boss_04') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
      ELSIF v_eff = 'damage_enemy_unit' AND jsonb_array_length(v_efield) > 0 THEN
        v_tidx := LEAST(jsonb_array_length(v_efield) - 1, GREATEST(0, COALESCE((p_payload->>'target_idx')::INT, 0)));
        v_efield := jsonb_set(v_efield, ARRAY[v_tidx::TEXT, 'curHp'], to_jsonb((v_efield->v_tidx->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT,4)));
        IF ((v_efield->v_tidx->>'curHp')::INT) <= 0 THEN
          v_e := jsonb_set(v_e, '{lostUnitThisTurn}', 'true'::jsonb);
          v_e := jsonb_set(v_e, '{graveyard}', COALESCE(v_e->'graveyard','[]'::jsonb) || jsonb_build_array(v_efield->v_tidx));
          IF v_dom_eff IN ('domain_mark_damage','domain_mark_atk','domain_mark_boss_01') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
        END IF;
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      ELSIF v_eff = 'damage_all_enemy_units' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT,3)))), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u;
        IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT <= 0) THEN
          v_e := jsonb_set(v_e, '{lostUnitThisTurn}', 'true'::jsonb);
          IF v_dom_eff IN ('domain_mark_damage','domain_mark_atk','domain_mark_boss_01') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
        END IF;
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      ELSIF v_eff = 'add_domain_mark_and_buff' THEN
        v_p := public._tcg_pvp_grant_mark(v_p, v_turn, COALESCE((v_ed->>'marks')::INT, 1));
        v_p := jsonb_set(v_p, '{atk}', to_jsonb((v_p->>'atk')::INT + COALESCE((v_ed->>'atk')::INT,2)));
      ELSIF v_eff = 'add_domain_mark_and_heal' THEN
        v_p := public._tcg_pvp_grant_mark(v_p, v_turn, COALESCE((v_ed->>'marks')::INT, 1));
        v_p := public._tcg_pvp_heal_domain(v_p, COALESCE((v_ed->>'heal')::INT,6), v_turn, FALSE);
      END IF;

      IF v_eff NOT LIKE 'add_domain_mark%' THEN
        IF v_dom_eff IN ('domain_mark_spell','domain_mark_boss_09') THEN
          v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
        ELSIF v_dom_eff = 'domain_mark_boss_06' AND v_eff IN ('direct_damage_enemy','damage_enemy_unit','damage_all_enemy_units') THEN
          v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
        END IF;
      END IF;
      v_logs := jsonb_build_array(format('[T%s] %s ร่าย Spell: %s', v_turn, v_p->>'name', v_card->>'name')) || v_logs;
    END IF;

    v_marks := COALESCE((v_p->>'marks')::INT, 0);
    v_st := jsonb_set(jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), ARRAY['players', v_opp], v_e), '{logs}', v_logs);
    IF (v_e->>'hp')::INT <= 0 THEN
      PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st, 'Combat Victory');
      RETURN jsonb_build_object('status','success','finished',true);
    END IF;
    IF v_marks >= 7 THEN
      PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st, 'Domain Victory');
      RETURN jsonb_build_object('status','success','finished',true);
    END IF;
    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  IF p_action = 'to_battle' THEN
    IF v_turn = 1 AND v_me = v_first THEN RETURN jsonb_build_object('status','error','message','ผู้เริ่มก่อนไม่สามารถโจมตีในรอบที่ 1 ได้'); END IF;
    v_st := jsonb_set(v_st, '{phase}', '"Battle"'::jsonb);
    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  IF p_action = 'attack' THEN
    IF v_phase <> 'Battle' THEN RETURN jsonb_build_object('status','error','message','ต้องเข้าสู่ Battle Phase ก่อน'); END IF;
    v_field := v_p->'field'; v_efield := v_e->'field';
    v_dom_eff := COALESCE(v_p->'domain'->>'effect_type', '');

    IF (p_payload->>'attacker_type') = 'domain' THEN
      IF (v_p->>'domainAttacked')::BOOLEAN THEN RETURN jsonb_build_object('status','error','message','Domain โจมตีไปแล้ว'); END IF;
      v_dmg := (v_p->>'atk')::INT + CASE WHEN v_dom_eff = 'domain_mark_survive' AND (v_p->>'hp')::INT >= 25 THEN 1 ELSE 0 END;
      v_atk_uid := '';
      v_p := jsonb_set(v_p, '{domainAttacked}', 'true'::jsonb);
    ELSE
      v_idx := (p_payload->>'attacker_idx')::INT; v_unit := v_field->v_idx;
      IF v_unit IS NULL OR (v_unit->>'summonedThisTurn')::BOOLEAN OR (v_unit->>'attacked')::BOOLEAN THEN
        RETURN jsonb_build_object('status','error','message','Unit นี้ยังไม่พร้อมโจมตี');
      END IF;
      v_dmg := (v_unit->>'curAtk')::INT;
      v_atk_uid := COALESCE(v_unit->>'uid', '');
      v_field := jsonb_set(v_field, ARRAY[v_idx::TEXT, 'attacked'], 'true'::jsonb);
      v_p := jsonb_set(v_p, '{field}', v_field);
    END IF;

    IF public._tcg_pvp_has_playable_instant(v_e, v_p) THEN
      v_rx := jsonb_build_object(
        'kind', 'attack',
        'attacker_type', p_payload->>'attacker_type',
        'attacker_idx', COALESCE((p_payload->>'attacker_idx')::INT, -1),
        'attacker_uid', v_atk_uid,
        'target_type', p_payload->>'target_type',
        'target_idx', COALESCE((p_payload->>'target_idx')::INT, 0),
        'dmg', v_dmg,
        'prompt', format('%s กำลังโจมตี %s (-%s DMG)!', v_p->>'name', CASE WHEN (p_payload->>'target_type')='domain' THEN 'Domain' ELSE 'Unit' END, v_dmg)
      );
      v_st := jsonb_set(jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), '{pendingReaction}', v_rx), '{reactionSide}', to_jsonb(v_opp));
      UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
      RETURN jsonb_build_object('status','success');
    END IF;

    IF (p_payload->>'target_type') = 'domain' THEN
      v_red_sh := COALESCE((v_e->>'redShield')::INT, 0);
      v_blocked := LEAST(v_red_sh, v_dmg);
      v_dmg := GREATEST(0, v_dmg - v_blocked);
      v_e := jsonb_set(v_e, '{redShield}', to_jsonb(v_red_sh - v_blocked));

      v_rx_sh := COALESCE((v_e->>'reactionShield')::INT, 0);
      v_blocked := LEAST(v_rx_sh, v_dmg);
      v_dmg := GREATEST(0, v_dmg - v_blocked);
      v_e := jsonb_set(jsonb_set(v_e, '{reactionShield}', to_jsonb(v_rx_sh - v_blocked)), '{hp}', to_jsonb((v_e->>'hp')::INT - v_dmg));

      IF v_dmg >= 4 AND COALESCE((v_e->>'marks')::INT, 0) > 0 THEN
        v_e := jsonb_set(v_e, '{marks}', to_jsonb(GREATEST(0, (v_e->>'marks')::INT - 1)));
      END IF;
      v_logs := jsonb_build_array(format('[T%s] %s โจมตี Domain %s -%s HP', v_turn, v_p->>'name', v_e->>'name', v_dmg)) || v_logs;
    ELSE
      v_tidx := (p_payload->>'target_idx')::INT; v_eunit := v_efield->v_tidx;
      IF v_eunit IS NULL THEN RETURN jsonb_build_object('status','error','message','ไม่พบเป้าหมาย Unit'); END IF;
      v_edmg := (v_eunit->>'curAtk')::INT;
      v_eunit := jsonb_set(v_eunit, '{curHp}', to_jsonb((v_eunit->>'curHp')::INT - v_dmg));
      v_efield := jsonb_set(v_efield, ARRAY[v_tidx::TEXT], v_eunit);
      IF (v_eunit->>'curHp')::INT <= 0 THEN
        v_e := jsonb_set(v_e, '{lostUnitThisTurn}', 'true'::jsonb);
        v_e := jsonb_set(v_e, '{graveyard}', COALESCE(v_e->'graveyard','[]'::jsonb) || jsonb_build_array(v_eunit));
        IF v_dom_eff IN ('domain_mark_damage','domain_mark_atk','domain_mark_boss_01') THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
      END IF;
      IF (p_payload->>'attacker_type') = 'unit' THEN
        v_unit := jsonb_set(v_field->v_idx, '{curHp}', to_jsonb((v_field->v_idx->>'curHp')::INT - v_edmg));
        v_field := jsonb_set(v_field, ARRAY[v_idx::TEXT], v_unit);
        IF (v_unit->>'curHp')::INT > 0 AND v_dom_eff IN ('domain_mark_survive','domain_mark_boss_03','domain_mark_boss_08','domain_mark_boss_10') THEN
          v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
        ELSIF (v_unit->>'curHp')::INT <= 0 THEN
          v_p := jsonb_set(v_p, '{lostUnitThisTurn}', 'true'::jsonb);
          v_p := jsonb_set(v_p, '{graveyard}', COALESCE(v_p->'graveyard','[]'::jsonb) || jsonb_build_array(v_unit));
        END IF;
      END IF;
      v_logs := jsonb_build_array(format('[T%s] Unit ปะทะกัน (-%s / -%s)', v_turn, v_dmg, v_edmg)) || v_logs;
    END IF;

    IF (v_dom_eff IN ('domain_mark_damage','domain_mark_atk') AND v_dmg >= 4)
       OR (v_dom_eff IN ('domain_mark_boss_02','domain_mark_boss_07','domain_mark_boss_10') AND v_dmg >= 5) THEN
      v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
    END IF;

    SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u WHERE (u->>'curHp')::INT > 0;
    SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
    v_p := jsonb_set(v_p, '{field}', v_field);
    v_e := jsonb_set(v_e, '{field}', v_efield);
    v_marks := COALESCE((v_p->>'marks')::INT, 0);
    v_st := jsonb_set(jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), ARRAY['players', v_opp], v_e), '{logs}', v_logs);

    IF (v_e->>'hp')::INT <= 0 THEN
      PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st, 'Combat Victory');
      RETURN jsonb_build_object('status','success','finished',true);
    END IF;
    IF v_marks >= 7 THEN
      PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st, 'Domain Victory');
      RETURN jsonb_build_object('status','success','finished',true);
    END IF;
    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  IF p_action = 'end_turn' THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_payload->'discard_indices','[]'::jsonb))::INT) INTO v_disc_idxs;
    v_hand := v_p->'hand';
    IF array_length(v_disc_idxs, 1) > 0 THEN
      SELECT COALESCE(v_p->'graveyard','[]'::jsonb) || COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_gy
      FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord) WHERE (ord - 1)::INT = ANY(v_disc_idxs);
      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_hand
      FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord) WHERE NOT ((ord - 1)::INT = ANY(v_disc_idxs));
      v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{graveyard}', v_gy);
    END IF;
    IF jsonb_array_length(v_p->'hand') > 7 THEN
      RETURN jsonb_build_object('status','error','message','การ์ดบนมือเกิน 7 ใบ กรุณาเลือกทิ้ง');
    END IF;

    -- เงื่อนไขเก็บ Domain Mark ช่วง End Turn (ตรงกับ tcgCardEffects.js)
    v_dom_eff := COALESCE(v_p->'domain'->>'effect_type', '');
    IF v_dom_eff = 'domain_mark_spell' AND jsonb_array_length(v_p->'hand') > jsonb_array_length(v_e->'hand') THEN
      v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
    ELSIF v_dom_eff = 'domain_mark_boss_03' AND jsonb_array_length(v_p->'field') >= 2 THEN
      v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
    ELSIF v_dom_eff = 'domain_mark_boss_04' AND jsonb_array_length(v_p->'field') >= 1 AND jsonb_array_length(v_p->'field') >= jsonb_array_length(v_e->'field') THEN
      v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
    ELSIF v_dom_eff = 'domain_mark_boss_06' AND (v_p->'fieldCard') IS NOT NULL AND (v_p->'fieldCard') <> 'null'::jsonb THEN
      v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
    ELSIF v_dom_eff = 'domain_mark_boss_08' AND (v_p->>'hp')::INT >= 15 AND NOT COALESCE((v_p->>'lostUnitThisTurn')::BOOLEAN, FALSE) THEN
      v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1);
    ELSIF v_dom_eff = 'domain_mark_boss_10' THEN
      SELECT COUNT(DISTINCT u->>'color')::INT INTO v_distinct_colors FROM jsonb_array_elements(v_p->'field') u;
      IF COALESCE(v_distinct_colors, 0) >= 2 THEN v_p := public._tcg_pvp_grant_mark(v_p, v_turn, 1); END IF;
    END IF;

    IF COALESCE((v_p->>'marks')::INT, 0) >= 7 THEN
      v_logs := jsonb_build_array(format('Domain Victory! %s สะสมครบ 7 Domain Marks!', v_p->>'name')) || v_logs;
      v_st := jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), '{logs}', v_logs);
      PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st, 'Domain Victory');
      RETURN jsonb_build_object('status','success','finished',true);
    END IF;

    v_next_side := v_opp;
    v_next_turn := CASE WHEN v_next_side = v_first THEN v_turn + 1 ELSE v_turn END;
    v_mana_add := LEAST(10, v_next_turn) + CASE WHEN (v_e->'fieldCard'->>'effect_type')='field_mana_boost' THEN 1 ELSE 0 END;
    v_e := jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(
      v_e,
      '{mana}', to_jsonb(LEAST(15, (v_e->>'mana')::INT + v_mana_add))),
      '{domainAttacked}', 'false'::jsonb),
      '{reactionShield}', '0'::jsonb),
      '{turnMarks}', '0'::jsonb),
      '{lostUnitThisTurn}', 'false'::jsonb);

    SELECT COALESCE(jsonb_agg(jsonb_set(jsonb_set(u, '{summonedThisTurn}', 'false'::jsonb), '{attacked}', 'false'::jsonb)), '[]'::jsonb)
      INTO v_efield FROM jsonb_array_elements(v_e->'field') u;
    v_e := jsonb_set(v_e, '{field}', v_efield);

    v_phase := CASE
      WHEN COALESCE(v_e->'domain'->>'effect_type','') = 'domain_mark_boss_05' AND COALESCE((v_e->>'marks')::INT,0) < 7 THEN 'Dice'
      WHEN jsonb_array_length(v_e->'deck') > 0 THEN 'Draw'
      ELSE 'Main'
    END;

    v_logs := jsonb_build_array(format('[T%s] เข้าสู่เทิร์นของ %s (+%s Mana)', v_next_turn, v_e->>'name', v_mana_add)) || v_logs;
    v_st := jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(v_st, '{turn}', to_jsonb(v_next_turn)), '{activeSide}', to_jsonb(v_next_side)), '{phase}', to_jsonb(v_phase)), ARRAY['players', v_me], v_p), ARRAY['players', v_opp], v_e), '{logs}', v_logs);

    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  RETURN jsonb_build_object('status','error','message','คำสั่งไม่ถูกต้อง');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_claim_afk(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_r public.tcg_duel_rooms%ROWTYPE;
  v_me TEXT; v_opp TEXT; v_st JSONB;
BEGIN
  SELECT * INTO v_r FROM public.tcg_duel_rooms WHERE id = p_room_id AND status = 'playing' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบห้องนี้'); END IF;
  IF v_uid = v_r.host_id THEN v_me := 'host'; v_opp := 'guest';
  ELSIF v_uid = v_r.guest_id THEN v_me := 'guest'; v_opp := 'host';
  ELSE RETURN jsonb_build_object('status','error','message','คุณไม่ได้อยู่ในห้องนี้'); END IF;

  IF EXTRACT(EPOCH FROM (NOW() - v_r.updated_at)) < 90 THEN
    RETURN jsonb_build_object('status','error','message','ยังไม่ครบ 90 วินาที');
  END IF;
  v_st := v_r.game_state;
  PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_st->'players'->v_opp->>'uid')::UUID, v_st, 'ชนะบาย (AFK 90s)');
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_mw_claim_pvp_match_reward(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_r public.tcg_duel_rooms%ROWTYPE;
  v_claimed JSONB;
  v_won BOOLEAN; v_mtc NUMERIC; v_exp INTEGER;
  v_tp public.tcg_player_profiles%ROWTYPE;
  v_new_lvl INTEGER; v_new_exp INTEGER; v_need INTEGER;
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Bangkok')::DATE;
  v_relax INTEGER := 0; v_rcnt INTEGER := 0;
BEGIN
  SELECT * INTO v_r FROM public.tcg_duel_rooms WHERE id = p_room_id AND status = 'finished' FOR UPDATE;
  IF NOT FOUND OR (v_uid <> v_r.host_id AND v_uid <> v_r.guest_id) THEN
    RETURN jsonb_build_object('status','error','relax_bonus',0);
  END IF;
  v_claimed := COALESCE(v_r.reward_claimed_uids, '[]'::jsonb);
  IF v_claimed @> to_jsonb(v_uid::TEXT) THEN RETURN jsonb_build_object('status','success','relax_bonus',0); END IF;

  v_won := (v_r.winner_id = v_uid);
  v_mtc := CASE WHEN v_won THEN 2500 ELSE 500 END;
  v_exp := CASE WHEN v_won THEN 100 ELSE 30 END;

  SELECT * INTO v_tp FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  v_new_lvl := COALESCE(v_tp.tcg_level, 1);
  v_new_exp := COALESCE(v_tp.tcg_exp, 0) + v_exp;
  v_need := v_new_lvl * 100;
  WHILE v_new_exp >= v_need LOOP
    v_new_exp := v_new_exp - v_need; v_new_lvl := v_new_lvl + 1; v_need := v_new_lvl * 100;
  END LOOP;

  IF v_won THEN
    v_rcnt := CASE WHEN v_tp.relax_bonus_date = v_today THEN COALESCE(v_tp.relax_bonus_count, 0) ELSE 0 END;
    IF v_rcnt < 2 THEN
      v_relax := 1; v_rcnt := v_rcnt + 1;
      UPDATE public.student_rpg_stats SET happiness = happiness + 1, updated_at = NOW() WHERE user_id = v_uid;
    END IF;
  END IF;

  UPDATE public.tcg_player_profiles
  SET wins = wins + CASE WHEN v_won THEN 1 ELSE 0 END,
      losses = losses + CASE WHEN v_won THEN 0 ELSE 1 END,
      tcg_level = v_new_lvl, tcg_exp = v_new_exp,
      game_coins = game_coins + v_mtc,
      relax_bonus_count = CASE WHEN v_won THEN v_rcnt ELSE relax_bonus_count END,
      relax_bonus_date = CASE WHEN v_won THEN v_today ELSE relax_bonus_date END
  WHERE user_id = v_uid;

  UPDATE public.tcg_duel_rooms SET reward_claimed_uids = v_claimed || to_jsonb(v_uid::TEXT) WHERE id = p_room_id;
  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'TCG', v_mtc, CASE WHEN v_won THEN 'ชนะการดวล PvP (+2,500 MTC, +100 EXP)' ELSE 'เข้าร่วมดวล PvP (+500 MTC, +30 EXP)' END);
  RETURN jsonb_build_object('status','success','relax_bonus',v_relax);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_list_active_pvp_rooms()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_rooms JSONB;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', r.id, 'room_code', r.room_code, 'status', r.status, 'guest_id', r.guest_id,
    'host_name', COALESCE(r.game_state->'players'->'host'->>'name', r.game_state->>'hostName', 'Host'),
    'guest_name', COALESCE(r.game_state->'players'->'guest'->>'name', ''),
    'turn', COALESCE((r.game_state->>'turn')::INT, 1),
    'phase', COALESCE(r.game_state->>'phase', 'waiting')
  ) ORDER BY r.created_at DESC), '[]'::jsonb) INTO v_rooms
  FROM public.tcg_duel_rooms r WHERE r.status IN ('waiting', 'playing');
  RETURN jsonb_build_object('status','success','rooms',v_rooms);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_force_close_pvp_room(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_r public.tcg_duel_rooms%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  SELECT * INTO v_r FROM public.tcg_duel_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบห้องนี้'); END IF;
  IF v_r.status IN ('waiting', 'playing') THEN
    UPDATE public.tcg_player_profiles SET game_coins = game_coins + 1000 WHERE user_id = v_r.host_id OR user_id = v_r.guest_id;
    UPDATE public.student_rpg_stats SET energy = energy + 2, updated_at = NOW() WHERE user_id = v_r.host_id OR user_id = v_r.guest_id;
  END IF;
  DELETE FROM public.tcg_duel_rooms WHERE id = p_room_id;
  RETURN jsonb_build_object('status','success','message', format('ปิดห้อง %s และคืนเงิน/พลังงานเรียบร้อยแล้ว', v_r.room_code));
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_server_time() TO authenticated;
GRANT EXECUTE ON FUNCTION public._tcg_build_shuffled_deck(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public._tcg_finalize_pvp_match(UUID, UUID, UUID, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_cleanup_idle_rooms(INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_create_room_paid() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_set_room_lock(UUID, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_cancel_room_paid(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_join_room_locked(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_join_room_paid(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_action(UUID, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_claim_afk(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mw_claim_pvp_match_reward(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_list_active_pvp_rooms() TO authenticated;
GRANT EXECUTE ON FUNCTION public._tcg_pvp_grant_mark(JSONB, INT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public._tcg_pvp_heal_domain(JSONB, INT, INT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_force_close_pvp_room(UUID) TO authenticated;

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule('auto_stocks_wed_sun', '5 17 * * 2,6', 'SELECT public.rpc_randomize_stocks(false);');
  PERFORM cron.schedule('auto_weekly_fri_1700', '0 10 * * 5', 'SELECT public.rpc_run_weekly_settlement(false);');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;