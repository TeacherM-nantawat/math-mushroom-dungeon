-- ============================================================================
-- MATH TCG (CORE SET 1.0) - PHASE 4: REAL-TIME PVP DUEL ENGINE
-- ============================================================================

-- 1. เปิดใช้งาน Supabase Realtime บนตารางห้องดวล tcg_duel_rooms
ALTER TABLE public.tcg_duel_rooms REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tcg_duel_rooms;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

-- 2. Helper: สร้างเด็ค 40 ใบที่สับเรียบร้อย + Domain Character จาก active_deck_id
CREATE OR REPLACE FUNCTION public._tcg_build_shuffled_deck(p_deck_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deck public.tcg_decks%ROWTYPE;
  v_dom public.tcg_cards%ROWTYPE;
  v_item JSONB;
  v_card public.tcg_cards%ROWTYPE;
  v_arr JSONB[] := ARRAY[]::JSONB[];
  v_shuffled JSONB;
  k INTEGER;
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

-- 3. Helper: จ่ายรางวัลและบันทึกสถิติเมื่อจบเกม PvP
CREATE OR REPLACE FUNCTION public._tcg_finalize_pvp_match(
  p_room_id UUID,
  p_winner_id UUID,
  p_loser_id UUID,
  p_state JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prof public.tcg_player_profiles%ROWTYPE;
  v_exp INTEGER;
  v_lvl INTEGER;
  v_need INTEGER;
BEGIN
  UPDATE public.tcg_duel_rooms
  SET status = 'finished',
      winner_id = p_winner_id,
      game_state = p_state,
      updated_at = NOW()
  WHERE id = p_room_id;

  -- ผู้ชนะ: +฿2,500 และ +100 TCG EXP
  IF p_winner_id IS NOT NULL THEN
    SELECT * INTO v_prof FROM public.tcg_player_profiles WHERE user_id = p_winner_id FOR UPDATE;
    v_lvl := COALESCE(v_prof.tcg_level, 1);
    v_exp := COALESCE(v_prof.tcg_exp, 0) + 100;
    v_need := v_lvl * 100;
    WHILE v_exp >= v_need LOOP
      v_exp := v_exp - v_need;
      v_lvl := v_lvl + 1;
      v_need := v_lvl * 100;
    END LOOP;

    UPDATE public.tcg_player_profiles SET wins = wins + 1, tcg_level = v_lvl, tcg_exp = v_exp WHERE user_id = p_winner_id;
    UPDATE public.student_rpg_stats SET cash = cash + 2500, updated_at = NOW() WHERE user_id = p_winner_id;
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (p_winner_id, 'TCG', 2500, 'ชนะการดวล PvP Math TCG (+100 EXP)');
  END IF;

  -- ผู้แพ้: +฿500 และ +30 TCG EXP (ปลอบใจในการเข้าร่วม)
  IF p_loser_id IS NOT NULL THEN
    SELECT * INTO v_prof FROM public.tcg_player_profiles WHERE user_id = p_loser_id FOR UPDATE;
    v_lvl := COALESCE(v_prof.tcg_level, 1);
    v_exp := COALESCE(v_prof.tcg_exp, 0) + 30;
    v_need := v_lvl * 100;
    WHILE v_exp >= v_need LOOP
      v_exp := v_exp - v_need;
      v_lvl := v_lvl + 1;
      v_need := v_lvl * 100;
    END LOOP;

    UPDATE public.tcg_player_profiles SET losses = losses + 1, tcg_level = v_lvl, tcg_exp = v_exp WHERE user_id = p_loser_id;
    UPDATE public.student_rpg_stats SET cash = cash + 500, updated_at = NOW() WHERE user_id = p_loser_id;
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (p_loser_id, 'TCG', 500, 'เข้าร่วมดวล PvP Math TCG (+30 EXP)');
  END IF;
END;
$$;

-- 4. RPC: สร้างห้องดวล PvP (ต้องมีเด็ค 40 ใบที่ถูกต้อง)
CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_create_room()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_tprof public.tcg_player_profiles%ROWTYPE;
  v_stu_name TEXT;
  v_code TEXT;
  v_room_id UUID;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_tprof FROM public.tcg_player_profiles WHERE user_id = v_uid;
  IF v_tprof.active_deck_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.tcg_decks WHERE id = v_tprof.active_deck_id AND is_valid = TRUE) THEN
    RETURN jsonb_build_object('status','error','message','กรุณาจัดเด็ค 40 ใบ (หรือรับ Starter Deck) ก่อนสร้างห้องดวล');
  END IF;

  SELECT full_name INTO v_stu_name FROM public.profiles WHERE id = v_uid;
  v_code := 'DUEL-' || upper(substr(md5(random()::text), 1, 4));

  -- ปิดห้องเก่าที่ยังค้างอยู่ของผู้เล่นคนนี้
  DELETE FROM public.tcg_duel_rooms WHERE host_id = v_uid AND status = 'waiting';

  INSERT INTO public.tcg_duel_rooms (room_code, host_id, status, game_state)
  VALUES (
    v_code,
    v_uid,
    'waiting',
    jsonb_build_object('hostName', COALESCE(v_stu_name, 'Player 1'), 'logs', jsonb_build_array('สร้างห้อง ' || v_code || ' รอคู่ต่อสู้เข้าร่วม...'))
  )
  RETURNING id INTO v_room_id;

  RETURN jsonb_build_object('status','success','room_id',v_room_id,'room_code',v_code);
END;
$$;

-- 5. RPC: ยกเลิกห้องที่รออยู่
CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_cancel_room(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.tcg_duel_rooms WHERE id = p_room_id AND host_id = auth.uid() AND status = 'waiting';
  RETURN jsonb_build_object('status','success');
END;
$$;

-- 6. RPC: เข้าร่วมห้องดวลด้วย Room Code (แจกไพ่เริ่มต้น + สุ่มผู้เริ่มก่อน + เข้าสู่ช่วง Mulligan)
CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_join_room(p_room_code TEXT)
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
  v_host_name TEXT;
  v_guest_name TEXT;
  v_h_built JSONB;
  v_g_built JSONB;
  v_h_deck JSONB; v_h_hand JSONB;
  v_g_deck JSONB; v_g_hand JSONB;
  v_first TEXT;
  v_state JSONB;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_room FROM public.tcg_duel_rooms WHERE room_code = upper(TRIM(p_room_code)) AND status = 'waiting' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบห้องดวลนี้ หรือห้องเริ่มเกมไปแล้ว'); END IF;
  IF v_room.host_id = v_uid THEN RETURN jsonb_build_object('status','error','message','ไม่สามารถดวลกับตัวเองได้'); END IF;

  SELECT * INTO v_guest_prof FROM public.tcg_player_profiles WHERE user_id = v_uid;
  IF v_guest_prof.active_deck_id IS NULL THEN
    RETURN jsonb_build_object('status','error','message','กรุณาจัดเด็ค 40 ใบ (หรือรับ Starter Deck) ก่อนเข้าร่วมดวล');
  END IF;

  SELECT * INTO v_host_prof FROM public.tcg_player_profiles WHERE user_id = v_room.host_id;
  SELECT full_name INTO v_host_name FROM public.profiles WHERE id = v_room.host_id;
  SELECT full_name INTO v_guest_name FROM public.profiles WHERE id = v_uid;

  v_h_built := public._tcg_build_shuffled_deck(v_host_prof.active_deck_id);
  v_g_built := public._tcg_build_shuffled_deck(v_guest_prof.active_deck_id);
  IF v_h_built IS NULL OR v_g_built IS NULL THEN
    RETURN jsonb_build_object('status','error','message','เด็คของฝ่ายใดฝ่ายหนึ่งยังไม่ครบ 40 ใบ');
  END IF;

  -- จั่วเริ่มต้น 5 ใบ
  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_h_hand FROM (SELECT e FROM jsonb_array_elements(v_h_built->'deck') WITH ORDINALITY AS t(e, o) WHERE o <= 5) s;
  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_h_deck FROM (SELECT e FROM jsonb_array_elements(v_h_built->'deck') WITH ORDINALITY AS t(e, o) WHERE o > 5) s;

  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_g_hand FROM (SELECT e FROM jsonb_array_elements(v_g_built->'deck') WITH ORDINALITY AS t(e, o) WHERE o <= 5) s;
  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_g_deck FROM (SELECT e FROM jsonb_array_elements(v_g_built->'deck') WITH ORDINALITY AS t(e, o) WHERE o > 5) s;

  v_first := CASE WHEN random() < 0.5 THEN 'host' ELSE 'guest' END;

  v_state := jsonb_build_object(
    'turn', 1,
    'initialFirst', v_first,
    'firstPlayer', v_first,
    'activeSide', v_first,
    'phase', 'mulligan',
    'mulliganDone', jsonb_build_object('host', false, 'guest', false),
    'mulliganWanted', jsonb_build_object('host', false, 'guest', false),
    'logs', jsonb_build_array('จับคู่สำเร็จ! สุ่มผู้ได้สิทธิ์เริ่มก่อน: ' || CASE WHEN v_first='host' THEN v_host_name ELSE v_guest_name END || ' (กำลังทำ Mulligan)'),
    'players', jsonb_build_object(
      'host', jsonb_build_object(
        'uid', v_room.host_id, 'name', v_host_name,
        'domain', v_h_built->'domain',
        'hp', (v_h_built->'domain'->>'hp')::INT, 'maxHp', (v_h_built->'domain'->>'hp')::INT,
        'atk', (v_h_built->'domain'->>'atk')::INT, 'domainAttacked', false,
        'marks', 0, 'mana', 0, 'deck', v_h_deck, 'hand', v_h_hand,
        'field', '[]'::jsonb, 'fieldCard', NULL, 'graveyard', '[]'::jsonb
      ),
      'guest', jsonb_build_object(
        'uid', v_uid, 'name', v_guest_name,
        'domain', v_g_built->'domain',
        'hp', (v_g_built->'domain'->>'hp')::INT, 'maxHp', (v_g_built->'domain'->>'hp')::INT,
        'atk', (v_g_built->'domain'->>'atk')::INT, 'domainAttacked', false,
        'marks', 0, 'mana', 0, 'deck', v_g_deck, 'hand', v_g_hand,
        'field', '[]'::jsonb, 'fieldCard', NULL, 'graveyard', '[]'::jsonb
      )
    )
  );

  UPDATE public.tcg_duel_rooms
  SET guest_id = v_uid, status = 'playing', game_state = v_state, updated_at = NOW()
  WHERE id = v_room.id;

  RETURN jsonb_build_object('status','success','room_id',v_room.id);
END;
$$;

-- 7. RPC: ดำเนินการทุกคำสั่งระหว่างการดวล PvP (Mulligan / Play / Battle / End Turn / Surrender)
CREATE OR REPLACE FUNCTION public.rpc_tcg_pvp_action(
  p_room_id UUID,
  p_action TEXT,
  p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.tcg_duel_rooms%ROWTYPE;
  v_st JSONB;
  v_me TEXT;
  v_opp TEXT;
  v_p JSONB;
  v_e JSONB;
  v_logs JSONB;
  v_turn INT;
  v_first TEXT;
  v_phase TEXT;
  v_hand JSONB;
  v_deck JSONB;
  v_field JSONB;
  v_efield JSONB;
  v_gy JSONB;
  v_card JSONB;
  v_idx INT;
  v_tidx INT;
  v_arr JSONB[];
  v_shuf JSONB;
  v_mul_idxs INT[];
  v_keep_hand JSONB;
  v_draw_cnt INT;
  v_mana INT;
  v_mana_add INT;
  v_unit JSONB;
  v_eunit JSONB;
  v_dmg INT;
  v_edmg INT;
  v_eff TEXT;
  v_ed JSONB;
  v_dom_eff TEXT;
  v_marks INT;
  v_disc_idxs INT[];
  v_next_side TEXT;
  v_next_turn INT;
  v_i INT;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_room FROM public.tcg_duel_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.status <> 'playing' THEN
    RETURN jsonb_build_object('status','error','message','ห้องนี้ไม่ได้กำลังเล่นอยู่');
  END IF;

  IF v_uid = v_room.host_id THEN v_me := 'host'; v_opp := 'guest';
  ELSIF v_uid = v_room.guest_id THEN v_me := 'guest'; v_opp := 'host';
  ELSE RETURN jsonb_build_object('status','error','message','คุณไม่ได้อยู่ในห้องนี้');
  END IF;

  v_st := v_room.game_state;
  v_turn := (v_st->>'turn')::INT;
  v_first := v_st->>'firstPlayer';
  v_phase := v_st->>'phase';
  v_logs := v_st->'logs';
  v_p := v_st->'players'->v_me;
  v_e := v_st->'players'->v_opp;

  -- ยอมแพ้
  IF p_action = 'surrender' THEN
    v_logs := jsonb_build_array(format('[T%s] %s ขอยอมแพ้!', v_turn, v_p->>'name')) || v_logs;
    v_st := jsonb_set(v_st, '{logs}', v_logs);
    PERFORM public._tcg_finalize_pvp_match(p_room_id, (v_e->>'uid')::UUID, v_uid, v_st);
    RETURN jsonb_build_object('status','success','finished',true);
  END IF;

  -- ช่วง Mulligan
  IF p_action = 'mulligan' THEN
    IF v_phase <> 'mulligan' OR (v_st->'mulliganDone'->>v_me)::BOOLEAN THEN
      RETURN jsonb_build_object('status','error','message','ไม่สามารถทำ Mulligan ได้');
    END IF;

    SELECT ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_payload->'indices','[]'::jsonb))::INT) INTO v_mul_idxs;
    v_hand := v_p->'hand';
    v_deck := v_p->'deck';

    IF array_length(v_mul_idxs, 1) > 0 THEN
      -- นำการ์ดที่เลือกกลับเข้าเด็ค แล้วสับใหม่ จั่วเท่าเดิม
      SELECT ARRAY(
        SELECT elem FROM jsonb_array_elements(v_deck) AS elem
        UNION ALL
        SELECT elem FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord) WHERE (ord - 1)::INT = ANY(v_mul_idxs)
      ) INTO v_arr;
      SELECT COALESCE(jsonb_agg(x ORDER BY random()), '[]'::jsonb) INTO v_shuf FROM unnest(v_arr) AS x;

      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_keep_hand
      FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord)
      WHERE NOT ((ord - 1)::INT = ANY(v_mul_idxs));

      v_draw_cnt := LEAST(array_length(v_mul_idxs, 1), jsonb_array_length(v_shuf));
      SELECT v_keep_hand || COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_hand
      FROM (SELECT elem FROM jsonb_array_elements(v_shuf) WITH ORDINALITY AS t(elem, ord) WHERE ord <= v_draw_cnt) s;

      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_deck
      FROM (SELECT elem FROM jsonb_array_elements(v_shuf) WITH ORDINALITY AS t(elem, ord) WHERE ord > v_draw_cnt) s;

      v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{deck}', v_deck);
      v_st := jsonb_set(v_st, ARRAY['mulliganWanted', v_me], 'true'::jsonb);
      v_logs := jsonb_build_array(format('%s เปลี่ยนการ์ด Mulligan %s ใบ', v_p->>'name', v_draw_cnt)) || v_logs;
    ELSE
      v_logs := jsonb_build_array(format('%s เก็บการ์ดมือเริ่มต้น', v_p->>'name')) || v_logs;
    END IF;

    v_st := jsonb_set(v_st, ARRAY['players', v_me], v_p);
    v_st := jsonb_set(v_st, ARRAY['mulliganDone', v_me], 'true'::jsonb);

    -- หากทำ Mulligan ครบทั้งคู่แล้ว ให้กำหนดผู้เริ่มก่อนตามกติกา 1.5 และเริ่มรอบ 1
    IF (v_st->'mulliganDone'->>'host')::BOOLEAN AND (v_st->'mulliganDone'->>'guest')::BOOLEAN THEN
      IF (v_st->'mulliganWanted'->>'host')::BOOLEAN AND NOT (v_st->'mulliganWanted'->>'guest')::BOOLEAN THEN
        v_first := 'guest';
      ELSIF (v_st->'mulliganWanted'->>'guest')::BOOLEAN AND NOT (v_st->'mulliganWanted'->>'host')::BOOLEAN THEN
        v_first := 'host';
      ELSIF (v_st->'mulliganWanted'->>'host')::BOOLEAN AND (v_st->'mulliganWanted'->>'guest')::BOOLEAN THEN
        v_first := CASE WHEN (v_st->>'initialFirst') = 'host' THEN 'guest' ELSE 'host' END;
      ELSE
        v_first := v_st->>'initialFirst';
      END IF;

      -- ผู้เริ่มก่อนรอบที่ 1 ได้ +1 Mana และไม่จั่วการ์ด
      v_st := jsonb_set(v_st, '{firstPlayer}', to_jsonb(v_first));
      v_st := jsonb_set(v_st, '{activeSide}', to_jsonb(v_first));
      v_st := jsonb_set(v_st, '{phase}', '"Main"'::jsonb);
      v_st := jsonb_set(v_st, ARRAY['players', v_first, 'mana'], '1'::jsonb);
      v_logs := jsonb_build_array(format('เริ่มรอบที่ 1! %s ได้เริ่มก่อน (+1 Mana, รอบแรกไม่จั่วและไม่โจมตี)', v_st->'players'->v_first->>'name')) || v_logs;
    END IF;

    v_st := jsonb_set(v_st, '{logs}', v_logs);
    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  -- ตรวจว่าเป็นเทิร์นของตัวเองหรือไม่
  IF (v_st->>'activeSide') <> v_me THEN
    RETURN jsonb_build_object('status','error','message','ยังไม่ถึงเทิร์นของคุณ');
  END IF;

  -- ลงการ์ดใน Main Phase
  IF p_action = 'play_card' THEN
    IF v_phase <> 'Main' THEN RETURN jsonb_build_object('status','error','message','ลงการ์ดได้เฉพาะช่วง Main Phase'); END IF;
    v_idx := (p_payload->>'hand_idx')::INT;
    v_hand := v_p->'hand';
    v_card := v_hand->v_idx;
    IF v_card IS NULL THEN RETURN jsonb_build_object('status','error','message','ไม่พบการ์ดบนมือ'); END IF;

    v_mana := (v_p->>'mana')::INT;
    IF (v_card->>'mana_cost')::INT > v_mana THEN
      RETURN jsonb_build_object('status','error','message','Mana ไม่เพียงพอ');
    END IF;

    v_mana := v_mana - (v_card->>'mana_cost')::INT;
    SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_hand FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord) WHERE (ord - 1)::INT <> v_idx;
    v_p := jsonb_set(jsonb_set(v_p, '{mana}', to_jsonb(v_mana)), '{hand}', v_hand);

    v_deck := v_p->'deck';
    v_field := v_p->'field';
    v_efield := v_e->'field';
    v_gy := v_p->'graveyard';
    v_eff := COALESCE(v_card->>'effect_type', 'none');
    v_ed := COALESCE(v_card->'effect_data', '{}'::jsonb);
    v_dom_eff := COALESCE(v_p->'domain'->>'effect_type', '');
    v_marks := (v_p->>'marks')::INT;

    IF (v_card->>'card_type') = 'Unit' THEN
      IF jsonb_array_length(v_field) >= 5 THEN RETURN jsonb_build_object('status','error','message','สนาม Unit เต็ม 5 ช่องแล้ว'); END IF;
      v_unit := v_card || jsonb_build_object(
        'curAtk', (v_card->>'atk')::INT + CASE WHEN (v_p->'fieldCard'->>'effect_type')='field_atk_boost' THEN 1 ELSE 0 END + CASE WHEN v_eff='buff_self_atk' THEN COALESCE((v_ed->>'atk')::INT,1) ELSE 0 END,
        'curHp', (v_card->>'hp')::INT + CASE WHEN (v_p->'fieldCard'->>'effect_type')='field_hp_boost' THEN 2 ELSE 0 END,
        'summonedThisTurn', true,
        'attacked', false
      );
      v_field := v_field || jsonb_build_array(v_unit);
      v_p := jsonb_set(v_p, '{field}', v_field);

      IF v_eff = 'direct_damage_enemy' THEN v_e := jsonb_set(v_e, '{hp}', to_jsonb((v_e->>'hp')::INT - COALESCE((v_ed->>'damage')::INT,2)));
      ELSIF v_eff = 'add_domain_mark' THEN v_marks := LEAST(6, v_marks + 1);
      ELSIF v_eff = 'gain_mana' THEN v_p := jsonb_set(v_p, '{mana}', to_jsonb(LEAST(15, (v_p->>'mana')::INT + COALESCE((v_ed->>'mana')::INT,1))));
      ELSIF v_eff = 'heal_domain' THEN v_p := jsonb_set(v_p, '{hp}', to_jsonb(LEAST((v_p->>'maxHp')::INT, (v_p->>'hp')::INT + COALESCE((v_ed->>'heal')::INT,3))));
      ELSIF v_eff = 'draw' THEN
        v_draw_cnt := LEAST(COALESCE((v_ed->>'count')::INT,1), jsonb_array_length(v_deck));
        IF v_draw_cnt > 0 THEN
          SELECT v_p->'hand' || COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_hand FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord <= v_draw_cnt) s;
          SELECT COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_deck FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord > v_draw_cnt) s;
          v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{deck}', v_deck);
          IF v_dom_eff = 'domain_mark_spell' THEN v_marks := LEAST(6, v_marks + 1); END IF;
        END IF;
      ELSIF v_eff = 'damage_enemy_unit' AND jsonb_array_length(v_efield) > 0 THEN
        v_eunit := jsonb_set(v_efield->0, '{curHp}', to_jsonb((v_efield->0->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT,2)));
        v_efield := jsonb_set(v_efield, '{0}', v_eunit);
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      ELSIF v_eff = 'damage_all_enemy_units' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT,2)))), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u;
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      END IF;

      v_logs := jsonb_build_array(format('[T%s] %s ลง Unit: %s', v_turn, v_p->>'name', v_card->>'name')) || v_logs;

    ELSIF (v_card->>'card_type') = 'Field' THEN
      IF (v_p->'fieldCard') IS NOT NULL AND (v_p->'fieldCard') <> 'null'::jsonb THEN
        v_gy := v_gy || jsonb_build_array(v_p->'fieldCard');
      END IF;
      v_p := jsonb_set(jsonb_set(v_p, '{fieldCard}', v_card), '{graveyard}', v_gy);
      v_logs := jsonb_build_array(format('[T%s] %s เปิด Field: %s', v_turn, v_p->>'name', v_card->>'name')) || v_logs;

    ELSIF (v_card->>'card_type') = 'Spell' THEN
      v_gy := v_gy || jsonb_build_array(v_card);
      v_p := jsonb_set(v_p, '{graveyard}', v_gy);

      IF v_eff = 'draw' OR v_eff = 'add_domain_mark_and_draw' THEN
        v_draw_cnt := LEAST(COALESCE((v_ed->>'count')::INT,2), jsonb_array_length(v_deck));
        IF v_draw_cnt > 0 THEN
          SELECT v_p->'hand' || COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_hand FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord <= v_draw_cnt) s;
          SELECT COALESCE(jsonb_agg(elem),'[]'::jsonb) INTO v_deck FROM (SELECT elem FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord > v_draw_cnt) s;
          v_p := jsonb_set(jsonb_set(v_p, '{hand}', v_hand), '{deck}', v_deck);
        END IF;
        IF v_eff = 'add_domain_mark_and_draw' THEN v_marks := LEAST(6, v_marks + 1); END IF;
      ELSIF v_eff = 'gain_mana' THEN v_p := jsonb_set(v_p, '{mana}', to_jsonb(LEAST(15, (v_p->>'mana')::INT + COALESCE((v_ed->>'mana')::INT,3))));
      ELSIF v_eff = 'direct_damage_enemy' THEN v_e := jsonb_set(v_e, '{hp}', to_jsonb((v_e->>'hp')::INT - COALESCE((v_ed->>'damage')::INT,5)));
      ELSIF v_eff = 'heal_domain' THEN v_p := jsonb_set(v_p, '{hp}', to_jsonb(LEAST((v_p->>'maxHp')::INT, (v_p->>'hp')::INT + COALESCE((v_ed->>'heal')::INT,5))));
      ELSIF v_eff = 'buff_all_atk' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curAtk}', to_jsonb((u->>'curAtk')::INT + COALESCE((v_ed->>'atk')::INT,2)))), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u;
        v_p := jsonb_set(v_p, '{field}', v_field);
      ELSIF v_eff = 'buff_all_hp' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT + COALESCE((v_ed->>'hp')::INT,3)))), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u;
        v_p := jsonb_set(v_p, '{field}', v_field);
      ELSIF v_eff = 'heal_all_units' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT + COALESCE((v_ed->>'heal')::INT,3)))), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u;
        v_p := jsonb_set(v_p, '{field}', v_field);
      ELSIF v_eff = 'buff_unit_atk' AND jsonb_array_length(v_field) > 0 THEN
        v_p := jsonb_set(v_p, '{field,0,curAtk}', to_jsonb((v_field->0->>'curAtk')::INT + COALESCE((v_ed->>'atk')::INT,3)));
      ELSIF v_eff = 'buff_unit_hp' AND jsonb_array_length(v_field) > 0 THEN
        v_p := jsonb_set(v_p, '{field,0,curHp}', to_jsonb((v_field->0->>'curHp')::INT + COALESCE((v_ed->>'hp')::INT,4)));
      ELSIF v_eff = 'damage_enemy_unit' AND jsonb_array_length(v_efield) > 0 THEN
        v_eunit := jsonb_set(v_efield->0, '{curHp}', to_jsonb((v_efield->0->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT,4)));
        v_efield := jsonb_set(v_efield, '{0}', v_eunit);
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      ELSIF v_eff = 'damage_all_enemy_units' THEN
        SELECT COALESCE(jsonb_agg(jsonb_set(u, '{curHp}', to_jsonb((u->>'curHp')::INT - COALESCE((v_ed->>'damage')::INT,3)))), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u;
        SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;
        v_e := jsonb_set(v_e, '{field}', v_efield);
      ELSIF v_eff = 'add_domain_mark_and_buff' THEN
        v_marks := LEAST(6, v_marks + 1);
        v_p := jsonb_set(v_p, '{atk}', to_jsonb((v_p->>'atk')::INT + COALESCE((v_ed->>'atk')::INT,2)));
      ELSIF v_eff = 'add_domain_mark_and_heal' THEN
        v_marks := LEAST(6, v_marks + 1);
        v_p := jsonb_set(v_p, '{hp}', to_jsonb(LEAST((v_p->>'maxHp')::INT, (v_p->>'hp')::INT + COALESCE((v_ed->>'heal')::INT,6))));
      END IF;

      IF v_dom_eff = 'domain_mark_spell' AND v_eff NOT LIKE 'add_domain_mark%' THEN
        v_marks := LEAST(6, v_marks + 1);
      END IF;
      v_logs := jsonb_build_array(format('[T%s] %s ร่าย Spell: %s', v_turn, v_p->>'name', v_card->>'name')) || v_logs;
    END IF;

    v_p := jsonb_set(v_p, '{marks}', to_jsonb(v_marks));
    v_st := jsonb_set(jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), ARRAY['players', v_opp], v_e), '{logs}', v_logs);

    IF (v_e->>'hp')::INT <= 0 THEN
      v_logs := jsonb_build_array(format('Combat Victory! %s ลด HP ฝ่ายตรงข้ามเหลือ 0!', v_p->>'name')) || v_logs;
      v_st := jsonb_set(v_st, '{logs}', v_logs);
      PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st);
      RETURN jsonb_build_object('status','success','finished',true);
    END IF;

    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  -- เข้าสู่ Battle Phase
  IF p_action = 'to_battle' THEN
    IF v_turn = 1 AND v_me = v_first THEN
      RETURN jsonb_build_object('status','error','message','ผู้เริ่มก่อนไม่สามารถโจมตีในรอบที่ 1 ได้');
    END IF;
    v_st := jsonb_set(v_st, '{phase}', '"Battle"'::jsonb);
    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  -- โจมตีใน Battle Phase
  IF p_action = 'attack' THEN
    IF v_phase <> 'Battle' THEN RETURN jsonb_build_object('status','error','message','ต้องเข้าสู่ Battle Phase ก่อน'); END IF;
    v_field := v_p->'field';
    v_efield := v_e->'field';
    v_dom_eff := COALESCE(v_p->'domain'->>'effect_type', '');
    v_marks := (v_p->>'marks')::INT;

    IF (p_payload->>'attacker_type') = 'domain' THEN
      IF (v_p->>'domainAttacked')::BOOLEAN THEN RETURN jsonb_build_object('status','error','message','Domain โจมตีไปแล้วในเทิร์นนี้'); END IF;
      v_dmg := (v_p->>'atk')::INT;
      v_p := jsonb_set(v_p, '{domainAttacked}', 'true'::jsonb);
    ELSE
      v_idx := (p_payload->>'attacker_idx')::INT;
      v_unit := v_field->v_idx;
      IF v_unit IS NULL OR (v_unit->>'summonedThisTurn')::BOOLEAN OR (v_unit->>'attacked')::BOOLEAN THEN
        RETURN jsonb_build_object('status','error','message','Unit นี้ยังไม่พร้อมโจมตี');
      END IF;
      v_dmg := (v_unit->>'curAtk')::INT;
      v_field := jsonb_set(v_field, ARRAY[v_idx::TEXT, 'attacked'], 'true'::jsonb);
    END IF;

    IF (p_payload->>'target_type') = 'domain' THEN
      v_e := jsonb_set(v_e, '{hp}', to_jsonb((v_e->>'hp')::INT - v_dmg));
      v_logs := jsonb_build_array(format('[T%s] %s โจมตี Domain %s -%s HP', v_turn, v_p->>'name', v_e->>'name', v_dmg)) || v_logs;
    ELSE
      v_tidx := (p_payload->>'target_idx')::INT;
      v_eunit := v_efield->v_tidx;
      IF v_eunit IS NULL THEN RETURN jsonb_build_object('status','error','message','ไม่พบเป้าหมาย Unit'); END IF;
      v_edmg := (v_eunit->>'curAtk')::INT;
      v_eunit := jsonb_set(v_eunit, '{curHp}', to_jsonb((v_eunit->>'curHp')::INT - v_dmg));
      v_efield := jsonb_set(v_efield, ARRAY[v_tidx::TEXT], v_eunit);

      IF (p_payload->>'attacker_type') = 'unit' THEN
        v_unit := jsonb_set(v_field->v_idx, '{curHp}', to_jsonb((v_field->v_idx->>'curHp')::INT - v_edmg));
        v_field := jsonb_set(v_field, ARRAY[v_idx::TEXT], v_unit);
        IF (v_unit->>'curHp')::INT > 0 AND v_dom_eff = 'domain_mark_survive' THEN v_marks := LEAST(6, v_marks + 1); END IF;
      END IF;
      v_logs := jsonb_build_array(format('[T%s] Unit ปะทะกัน (-%s / -%s)', v_turn, v_dmg, v_edmg)) || v_logs;
    END IF;

    IF v_dmg >= 5 AND v_dom_eff = 'domain_mark_damage' THEN v_marks := LEAST(6, v_marks + 1); END IF;

    SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_field FROM jsonb_array_elements(v_field) u WHERE (u->>'curHp')::INT > 0;
    SELECT COALESCE(jsonb_agg(u), '[]'::jsonb) INTO v_efield FROM jsonb_array_elements(v_efield) u WHERE (u->>'curHp')::INT > 0;

    v_p := jsonb_set(jsonb_set(v_p, '{field}', v_field), '{marks}', to_jsonb(v_marks));
    v_e := jsonb_set(v_e, '{field}', v_efield);
    v_st := jsonb_set(jsonb_set(jsonb_set(v_st, ARRAY['players', v_me], v_p), ARRAY['players', v_opp], v_e), '{logs}', v_logs);

    IF (v_e->>'hp')::INT <= 0 THEN
      v_logs := jsonb_build_array(format('Combat Victory! %s ชนะแล้ว!', v_p->>'name')) || v_logs;
      v_st := jsonb_set(v_st, '{logs}', v_logs);
      PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st);
      RETURN jsonb_build_object('status','success','finished',true);
    END IF;

    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  -- จบเทิร์น (เช็ค Domain Victory 6 Marks + Hand Limit 7 + สลับเทิร์น)
  IF p_action = 'end_turn' THEN
    IF (v_p->>'marks')::INT >= 6 THEN
      v_logs := jsonb_build_array(format('Domain Victory! %s สะสมครบ 6 Domain Marks!', v_p->>'name')) || v_logs;
      v_st := jsonb_set(v_st, '{logs}', v_logs);
      PERFORM public._tcg_finalize_pvp_match(p_room_id, v_uid, (v_e->>'uid')::UUID, v_st);
      RETURN jsonb_build_object('status','success','finished',true);
    END IF;

    SELECT ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_payload->'discard_indices','[]'::jsonb))::INT) INTO v_disc_idxs;
    v_hand := v_p->'hand';
    IF array_length(v_disc_idxs, 1) > 0 THEN
      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_hand
      FROM jsonb_array_elements(v_hand) WITH ORDINALITY AS t(elem, ord)
      WHERE NOT ((ord - 1)::INT = ANY(v_disc_idxs));
      v_p := jsonb_set(v_p, '{hand}', v_hand);
    END IF;

    IF jsonb_array_length(v_p->'hand') > 7 THEN
      RETURN jsonb_build_object('status','error','message','การ์ดบนมือเกิน 7 ใบ กรุณาเลือกทิ้งให้เหลือไม่เกิน 7 ใบ');
    END IF;

    v_next_side := v_opp;
    v_next_turn := CASE WHEN v_next_side = v_first THEN v_turn + 1 ELSE v_turn END;

    -- เตรียม Start/Mana/Draw Phase ของฝ่ายตรงข้าม
    v_mana_add := LEAST(10, v_next_turn) + CASE WHEN (v_e->'fieldCard'->>'effect_type')='field_mana_boost' THEN 1 ELSE 0 END;
    v_e := jsonb_set(v_e, '{mana}', to_jsonb(LEAST(15, (v_e->>'mana')::INT + v_mana_add)));
    v_e := jsonb_set(v_e, '{domainAttacked}', 'false'::jsonb);
    SELECT COALESCE(jsonb_agg(jsonb_set(jsonb_set(u, '{summonedThisTurn}', 'false'::jsonb), '{attacked}', 'false'::jsonb)), '[]'::jsonb)
      INTO v_efield FROM jsonb_array_elements(v_e->'field') u;
    v_e := jsonb_set(v_e, '{field}', v_efield);

    -- จั่ว 1 ใบ (หากเด็คไม่หมด)
    v_deck := v_e->'deck';
    IF jsonb_array_length(v_deck) > 0 THEN
      SELECT v_e->'hand' || jsonb_build_array(v_deck->0) INTO v_hand;
      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb) INTO v_deck FROM jsonb_array_elements(v_deck) WITH ORDINALITY AS t(elem, ord) WHERE ord > 1;
      v_e := jsonb_set(jsonb_set(v_e, '{hand}', v_hand), '{deck}', v_deck);
    END IF;

    v_logs := jsonb_build_array(format('[T%s] เข้าสู่เทิร์นของ %s (+%s Mana)', v_next_turn, v_e->>'name', v_mana_add)) || v_logs;
    v_st := jsonb_set(v_st, '{turn}', to_jsonb(v_next_turn));
    v_st := jsonb_set(v_st, '{activeSide}', to_jsonb(v_next_side));
    v_st := jsonb_set(v_st, '{phase}', '"Main"'::jsonb);
    v_st := jsonb_set(v_st, ARRAY['players', v_me], v_p);
    v_st := jsonb_set(v_st, ARRAY['players', v_opp], v_e);
    v_st := jsonb_set(v_st, '{logs}', v_logs);

    UPDATE public.tcg_duel_rooms SET game_state = v_st, updated_at = NOW() WHERE id = p_room_id;
    RETURN jsonb_build_object('status','success');
  END IF;

  RETURN jsonb_build_object('status','error','message','คำสั่งไม่ถูกต้อง');
END;
$$;

GRANT EXECUTE ON FUNCTION public._tcg_build_shuffled_deck(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public._tcg_finalize_pvp_match(UUID, UUID, UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_create_room() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_cancel_room(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_join_room(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pvp_action(UUID, TEXT, JSONB) TO authenticated;