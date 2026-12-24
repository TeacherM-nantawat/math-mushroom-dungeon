-- ============================================================================
-- PHASE 5: V1.1.0 FEATURE FLAG + REUSABLE 7-DAY EVENT CHECKIN + BACKPACK
-- ============================================================================

-- 1) สวิตช์เปิด-ปิด V1.1.0 บน system_settings ('off' | 'test' | 'live')
ALTER TABLE public.system_settings
  ADD COLUMN IF NOT EXISTS v1_1_mode TEXT NOT NULL DEFAULT 'off';

-- 2) ตารางแคมเปญเช็คอิน 7 วันตามช่วงเวลา
CREATE TABLE IF NOT EXISTS public.checkin_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  theme_key TEXT NOT NULL DEFAULT 'launch',
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  max_days INTEGER NOT NULL DEFAULT 7,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3) ตารางของรางวัลทั้ง 7 วันของแต่ละแคมเปญ
CREATE TABLE IF NOT EXISTS public.checkin_campaign_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.checkin_campaigns(id) ON DELETE CASCADE,
  day_number INTEGER NOT NULL CHECK (day_number BETWEEN 1 AND 7),
  reward_title TEXT NOT NULL DEFAULT '',
  reward_mtb NUMERIC NOT NULL DEFAULT 0,
  reward_mtc NUMERIC NOT NULL DEFAULT 0,
  reward_points INTEGER NOT NULL DEFAULT 0,
  reward_tcg_exp INTEGER NOT NULL DEFAULT 0,
  reward_stamina INTEGER NOT NULL DEFAULT 0,
  reward_pack_qty INTEGER NOT NULL DEFAULT 0,
  reward_mw_item_code TEXT DEFAULT NULL,
  reward_mw_item_qty INTEGER NOT NULL DEFAULT 0,
  reward_gift_box_json JSONB DEFAULT NULL,
  UNIQUE (campaign_id, day_number)
);

-- 4) ตารางเก็บความคืบหน้าการเช็คอินแยกตาม (campaign_id, user_id)
CREATE TABLE IF NOT EXISTS public.student_campaign_progress (
  campaign_id UUID NOT NULL REFERENCES public.checkin_campaigns(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  days_claimed INTEGER NOT NULL DEFAULT 0,
  last_claimed_date DATE DEFAULT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (campaign_id, user_id)
);

-- 5) ตารางกระเป๋าเก็บของนักเรียน (ซองการ์ดมาตรฐาน + กล่องของขวัญ)
CREATE TABLE IF NOT EXISTS public.student_backpack_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('standard_pack', 'gift_box')),
  stack_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  source_label TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, item_type, stack_key)
);

CREATE INDEX IF NOT EXISTS idx_backpack_user ON public.student_backpack_items(user_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_active_time ON public.checkin_campaigns(is_active, start_at, end_at);

-- 6) ฟังก์ชันตรวจสิทธิ์การมองเห็น V1.1.0 ของผู้ใช้
CREATE OR REPLACE FUNCTION public._v1_1_allowed_for_user(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_mode TEXT := 'off';
BEGIN
  IF p_uid IS NULL THEN RETURN FALSE; END IF;
  SELECT COALESCE(v1_1_mode, 'off') INTO v_mode FROM public.system_settings WHERE id = 1;
  IF v_mode = 'live' THEN
    RETURN TRUE;
  ELSIF v_mode = 'test' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = p_uid AND (role = 'admin' OR is_test_account = true)
    );
  END IF;
  RETURN FALSE;
END;
$function$;

-- 7) เปิด RLS และตั้งค่าสิทธิ์อ่าน (การแก้ไขทั้งหมดผ่าน RPC เท่านั้น)
ALTER TABLE public.checkin_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkin_campaign_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_campaign_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_backpack_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_camp_select ON public.checkin_campaigns;
CREATE POLICY p_camp_select ON public.checkin_campaigns
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR (is_active = true AND NOW() BETWEEN start_at AND end_at AND public._v1_1_allowed_for_user(auth.uid()))
  );

DROP POLICY IF EXISTS p_camp_rw_select ON public.checkin_campaign_rewards;
CREATE POLICY p_camp_rw_select ON public.checkin_campaign_rewards
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.checkin_campaigns c
      WHERE c.id = campaign_id
        AND c.is_active = true
        AND NOW() BETWEEN c.start_at AND c.end_at
        AND public._v1_1_allowed_for_user(auth.uid())
    )
  );

DROP POLICY IF EXISTS p_camp_prog_select ON public.student_campaign_progress;
CREATE POLICY p_camp_prog_select ON public.student_campaign_progress
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS p_backpack_select ON public.student_backpack_items;
CREATE POLICY p_backpack_select ON public.student_backpack_items
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- 8) ฟังก์ชันภายในสำหรับแจกของรางวัลจากเช็คอิน / กล่องของขวัญ (อิงสูตรเดียวกับระบบเดิม 100%)
CREATE OR REPLACE FUNCTION public._grant_v1_1_reward_bundle(
  p_uid UUID,
  p_mtb NUMERIC DEFAULT 0,
  p_mtc NUMERIC DEFAULT 0,
  p_points INTEGER DEFAULT 0,
  p_tcg_exp INTEGER DEFAULT 0,
  p_stamina INTEGER DEFAULT 0,
  p_pack_qty INTEGER DEFAULT 0,
  p_mw_item_code TEXT DEFAULT NULL,
  p_mw_item_qty INTEGER DEFAULT 0,
  p_source_label TEXT DEFAULT 'กิจกรรมพิเศษ'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_prof public.tcg_player_profiles%ROWTYPE;
  v_pts_gained INTEGER := 0;
  v_leveled_to INTEGER := NULL;
  v_item_code TEXT := NULL;
  v_item_name TEXT := NULL;
  v_parts TEXT[] := ARRAY[]::TEXT[];
BEGIN
  -- 8.1 ฝั่งโลกจริง (MTB / พอยต์สเตตัส)
  IF COALESCE(p_mtb, 0) > 0 OR COALESCE(p_points, 0) > 0 THEN
    UPDATE public.student_rpg_stats
    SET cash = cash + COALESCE(p_mtb, 0),
        available_points = available_points + COALESCE(p_points, 0),
        updated_at = NOW()
    WHERE user_id = p_uid;

    IF COALESCE(p_mtb, 0) > 0 THEN
      v_parts := array_append(v_parts, format('+%s MTB', TRIM(TO_CHAR(p_mtb, 'FM999,999,990'))));
      INSERT INTO public.activity_logs (user_id, category, amount, detail)
      VALUES (p_uid, 'การเงิน', p_mtb, p_source_label || format(': +%s MTB', p_mtb));
    END IF;

    IF COALESCE(p_points, 0) > 0 THEN
      v_parts := array_append(v_parts, format('+%s พอยต์สเตตัส', p_points));
      INSERT INTO public.activity_logs (user_id, category, amount, detail)
      VALUES (p_uid, 'สเตตัส', p_points, 'รับพอยต์สเตตัส: ' || p_source_label);
    END IF;
  END IF;

  -- 8.2 ฝั่ง Math World / TCG (MTC / TCG EXP / Stamina)
  IF COALESCE(p_mtc, 0) > 0 OR COALESCE(p_tcg_exp, 0) > 0 OR COALESCE(p_stamina, 0) > 0 THEN
    INSERT INTO public.tcg_player_profiles (user_id, game_coins, game_stamina)
    VALUES (p_uid, 1000, 20)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_prof FROM public.tcg_player_profiles WHERE user_id = p_uid FOR UPDATE;

    v_prof.game_coins := COALESCE(v_prof.game_coins, 0) + COALESCE(p_mtc, 0);
    v_prof.game_stamina := COALESCE(v_prof.game_stamina, 0) + COALESCE(p_stamina, 0);
    v_prof.tcg_exp := COALESCE(v_prof.tcg_exp, 0) + COALESCE(p_tcg_exp, 0);
    v_prof.tcg_level := COALESCE(v_prof.tcg_level, 1);

    IF COALESCE(p_tcg_exp, 0) > 0 THEN
      WHILE v_prof.tcg_exp >= v_prof.tcg_level * 100 LOOP
        v_prof.tcg_exp := v_prof.tcg_exp - (v_prof.tcg_level * 100);
        v_prof.tcg_level := v_prof.tcg_level + 1;
        v_leveled_to := v_prof.tcg_level;
        IF v_prof.tcg_level <= 20 THEN
          v_pts_gained := v_pts_gained + 3;
        END IF;
      END LOOP;
    END IF;

    UPDATE public.tcg_player_profiles
    SET game_coins = v_prof.game_coins,
        game_stamina = v_prof.game_stamina,
        tcg_exp = v_prof.tcg_exp,
        tcg_level = v_prof.tcg_level,
        stat_points = COALESCE(stat_points, 0) + v_pts_gained
    WHERE user_id = p_uid;

    IF v_pts_gained > 0 THEN
      PERFORM public.rpc_mw_check_unlocks_internal(p_uid);
    END IF;

    IF COALESCE(p_mtc, 0) > 0 THEN
      v_parts := array_append(v_parts, format('+%s MTC', TRIM(TO_CHAR(p_mtc, 'FM999,999,990'))));
      INSERT INTO public.activity_logs (user_id, category, amount, detail)
      VALUES (p_uid, 'TCG', p_mtc, p_source_label || format(': +%s MTC', p_mtc));
    END IF;
    IF COALESCE(p_tcg_exp, 0) > 0 THEN
      v_parts := array_append(v_parts, format('+%s TCG EXP', p_tcg_exp));
      INSERT INTO public.activity_logs (user_id, category, amount, detail)
      VALUES (p_uid, 'TCG', 0, p_source_label || format(': +%s TCG EXP', p_tcg_exp));
    END IF;
    IF COALESCE(p_stamina, 0) > 0 THEN
      v_parts := array_append(v_parts, format('+%s Stamina', p_stamina));
    END IF;
  END IF;

  -- 8.3 ซองการ์ดมาตรฐาน ➔ ส่งเข้ากระเป๋าเก็บของ
  IF COALESCE(p_pack_qty, 0) > 0 THEN
    INSERT INTO public.student_backpack_items (
      user_id, item_type, stack_key, title, description, source_label, quantity, payload_json
    )
    VALUES (
      p_uid,
      'standard_pack',
      'standard_pack',
      'ซองการ์ดมาตรฐาน Math TCG',
      'ซองการ์ดมาตรฐาน 5 ใบ (เรตสุ่มและโบนัสโชคเดียวกับร้านการ์ด) เก็บไว้เปิดเวลาไหนก็ได้',
      p_source_label,
      p_pack_qty,
      '{}'::jsonb
    )
    ON CONFLICT (user_id, item_type, stack_key) DO UPDATE
      SET quantity = student_backpack_items.quantity + EXCLUDED.quantity,
          source_label = EXCLUDED.source_label,
          updated_at = NOW();

    v_parts := array_append(v_parts, format('ซองการ์ดมาตรฐาน ×%s (เข้ากระเป๋า)', p_pack_qty));
    INSERT INTO public.activity_logs (user_id, category, amount, detail)
    VALUES (p_uid, 'TCG', 0, p_source_label || format(': รับซองการ์ด ×%s เข้ากระเป๋า', p_pack_qty));
  END IF;

  -- 8.4 ไอเทม Math World (ระบุรหัส หรือ '__RANDOM__' เพื่อสุ่ม 1 ชิ้นจาก mw_items)
  IF COALESCE(NULLIF(TRIM(p_mw_item_code), ''), '') <> '' AND COALESCE(p_mw_item_qty, 0) > 0 THEN
    IF TRIM(p_mw_item_code) = '__RANDOM__' THEN
      SELECT code, name INTO v_item_code, v_item_name FROM public.mw_items ORDER BY random() LIMIT 1;
    ELSE
      SELECT code, name INTO v_item_code, v_item_name FROM public.mw_items WHERE code = TRIM(p_mw_item_code) LIMIT 1;
    END IF;

    IF v_item_code IS NOT NULL THEN
      UPDATE public.mw_user_items
      SET quantity = quantity + p_mw_item_qty
      WHERE user_id = p_uid AND item_code = v_item_code;
      IF NOT FOUND THEN
        INSERT INTO public.mw_user_items (user_id, item_code, quantity)
        VALUES (p_uid, v_item_code, p_mw_item_qty);
      END IF;

      v_parts := array_append(v_parts, format('ไอเทม %s ×%s', COALESCE(v_item_name, v_item_code), p_mw_item_qty));
      INSERT INTO public.activity_logs (user_id, category, amount, detail)
      VALUES (p_uid, 'TCG', 0, p_source_label || format(': ได้รับ %s ×%s', COALESCE(v_item_name, v_item_code), p_mw_item_qty));
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'parts', to_jsonb(v_parts),
    'summary', array_to_string(v_parts, ' · '),
    'leveled_to', v_leveled_to,
    'stat_points_gained', v_pts_gained,
    'mw_item_name', v_item_name
  );
END;
$function$;

-- 9) RPC โหลดสถานะปุ่มลอยรูปดาวของนักเรียน (แคมเปญที่ Active + กระเป๋าเก็บของ + ไอเทม MW)
CREATE OR REPLACE FUNCTION public.rpc_get_student_fab_state()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_enabled BOOLEAN;
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Bangkok')::DATE;
  v_camp RECORD;
  v_rewards JSONB := '[]'::jsonb;
  v_days_claimed INTEGER := 0;
  v_last_date DATE := NULL;
  v_can_claim BOOLEAN := FALSE;
  v_backpack JSONB := '[]'::jsonb;
  v_mw_items JSONB := '[]'::jsonb;
  v_pack_count INTEGER := 0;
  v_gift_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'Unauthorized');
  END IF;

  v_enabled := public._v1_1_allowed_for_user(v_uid);
  IF NOT v_enabled THEN
    RETURN jsonb_build_object(
      'status', 'success',
      'enabled', false,
      'active_campaign', NULL,
      'backpack_items', '[]'::jsonb,
      'mw_items', '[]'::jsonb,
      'pack_count', 0,
      'gift_count', 0,
      'can_claim_today', false,
      'badge_count', 0
    );
  END IF;

  SELECT * INTO v_camp
  FROM public.checkin_campaigns
  WHERE is_active = true
    AND NOW() BETWEEN start_at AND end_at
  ORDER BY start_at DESC, created_at DESC
  LIMIT 1;

  IF FOUND THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'day_number', r.day_number,
        'reward_title', r.reward_title,
        'reward_mtb', r.reward_mtb,
        'reward_mtc', r.reward_mtc,
        'reward_points', r.reward_points,
        'reward_tcg_exp', r.reward_tcg_exp,
        'reward_stamina', r.reward_stamina,
        'reward_pack_qty', r.reward_pack_qty,
        'reward_mw_item_code', r.reward_mw_item_code,
        'reward_mw_item_qty', r.reward_mw_item_qty,
        'reward_gift_box_json', r.reward_gift_box_json,
        'mw_item_name', mi.name
      ) ORDER BY r.day_number ASC
    ), '[]'::jsonb)
    INTO v_rewards
    FROM public.checkin_campaign_rewards r
    LEFT JOIN public.mw_items mi ON mi.code = r.reward_mw_item_code
    WHERE r.campaign_id = v_camp.id;

    SELECT days_claimed, last_claimed_date INTO v_days_claimed, v_last_date
    FROM public.student_campaign_progress
    WHERE campaign_id = v_camp.id AND user_id = v_uid;

    v_days_claimed := COALESCE(v_days_claimed, 0);
    v_can_claim := (v_days_claimed < COALESCE(v_camp.max_days, 7))
                   AND (v_last_date IS NULL OR v_last_date < v_today);
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(b) ORDER BY (b.item_type = 'standard_pack') DESC, b.created_at DESC), '[]'::jsonb)
  INTO v_backpack
  FROM public.student_backpack_items b
  WHERE b.user_id = v_uid AND b.quantity > 0;

  SELECT
    COALESCE(SUM(CASE WHEN item_type = 'standard_pack' THEN quantity ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN item_type = 'gift_box' THEN quantity ELSE 0 END), 0)
  INTO v_pack_count, v_gift_count
  FROM public.student_backpack_items
  WHERE user_id = v_uid AND quantity > 0;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'code', mi.code,
      'name', mi.name,
      'description', mi.description,
      'pic_url', mi.pic_url,
      'icon_name', mi.icon_name,
      'quantity', ui.quantity
    ) ORDER BY mi.sort_order ASC
  ), '[]'::jsonb)
  INTO v_mw_items
  FROM public.mw_user_items ui
  JOIN public.mw_items mi ON mi.code = ui.item_code
  WHERE ui.user_id = v_uid AND ui.quantity > 0;

  RETURN jsonb_build_object(
    'status', 'success',
    'enabled', true,
    'server_now', NOW(),
    'today_bkk', v_today,
    'active_campaign', CASE WHEN v_camp.id IS NOT NULL THEN jsonb_build_object(
      'id', v_camp.id,
      'title', v_camp.title,
      'subtitle', v_camp.subtitle,
      'theme_key', v_camp.theme_key,
      'start_at', v_camp.start_at,
      'end_at', v_camp.end_at,
      'max_days', v_camp.max_days,
      'days_claimed', v_days_claimed,
      'last_claimed_date', v_last_date,
      'can_claim_today', v_can_claim,
      'rewards', v_rewards
    ) ELSE NULL END,
    'backpack_items', v_backpack,
    'mw_items', v_mw_items,
    'pack_count', v_pack_count,
    'gift_count', v_gift_count,
    'can_claim_today', v_can_claim,
    'badge_count', (CASE WHEN v_can_claim THEN 1 ELSE 0 END) + v_pack_count + v_gift_count
  );
END;
$function$;

-- 10) RPC กดรับรางวัลเช็คอินกิจกรรม 7 วัน
CREATE OR REPLACE FUNCTION public.rpc_claim_campaign_checkin(p_campaign_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Bangkok')::DATE;
  v_camp public.checkin_campaigns%ROWTYPE;
  v_prog public.student_campaign_progress%ROWTYPE;
  v_rw public.checkin_campaign_rewards%ROWTYPE;
  v_next_day INTEGER;
  v_res JSONB := '{}'::jsonb;
  v_gift JSONB;
  v_msg_parts TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status', 'error', 'message', 'ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF NOT public._v1_1_allowed_for_user(v_uid) THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'ระบบนี้ยังไม่เปิดใช้งาน');
  END IF;

  SELECT * INTO v_camp FROM public.checkin_campaigns WHERE id = p_campaign_id;
  IF NOT FOUND OR NOT v_camp.is_active OR NOW() < v_camp.start_at OR NOW() > v_camp.end_at THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'กิจกรรมเช็คอินนี้หมดเขตหรือปิดรับแล้ว');
  END IF;

  INSERT INTO public.student_campaign_progress (campaign_id, user_id, days_claimed, last_claimed_date)
  VALUES (p_campaign_id, v_uid, 0, NULL)
  ON CONFLICT (campaign_id, user_id) DO NOTHING;

  SELECT * INTO v_prog
  FROM public.student_campaign_progress
  WHERE campaign_id = p_campaign_id AND user_id = v_uid
  FOR UPDATE;

  IF v_prog.days_claimed >= COALESCE(v_camp.max_days, 7) THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'คุณรับรางวัลแคมเปญนี้ครบทั้ง 7 วันแล้ว!');
  END IF;

  IF v_prog.last_claimed_date = v_today THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'วันนี้คุณรับรางวัลไปแล้ว กลับมาใหม่พรุ่งนี้นะครับ!');
  END IF;

  v_next_day := v_prog.days_claimed + 1;

  SELECT * INTO v_rw
  FROM public.checkin_campaign_rewards
  WHERE campaign_id = p_campaign_id AND day_number = v_next_day;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'ไม่พบข้อมูลรางวัลของวันที่ ' || v_next_day);
  END IF;

  v_res := public._grant_v1_1_reward_bundle(
    v_uid,
    v_rw.reward_mtb,
    v_rw.reward_mtc,
    v_rw.reward_points,
    v_rw.reward_tcg_exp,
    v_rw.reward_stamina,
    v_rw.reward_pack_qty,
    v_rw.reward_mw_item_code,
    v_rw.reward_mw_item_qty,
    format('%s (วันที่ %s)', v_camp.title, v_next_day)
  );

  IF COALESCE((v_res->>'summary'), '') <> '' THEN
    v_msg_parts := array_append(v_msg_parts, v_res->>'summary');
  END IF;

  -- หากวันนี้มีกล่องของขวัญ ➔ ส่งเข้ากระเป๋าเก็บของ
  v_gift := v_rw.reward_gift_box_json;
  IF v_gift IS NOT NULL AND v_gift <> '{}'::jsonb AND COALESCE(NULLIF(TRIM(v_gift->>'title'), ''), '') <> '' THEN
    INSERT INTO public.student_backpack_items (
      user_id, item_type, stack_key, title, description, source_label, quantity, payload_json
    )
    VALUES (
      v_uid,
      'gift_box',
      'camp_' || p_campaign_id::text || '_d' || v_next_day::text,
      v_gift->>'title',
      COALESCE(v_gift->>'description', 'กดเปิดเพื่อรับรางวัลพิเศษ!'),
      format('%s (วันที่ %s)', v_camp.title, v_next_day),
      1,
      v_gift
    )
    ON CONFLICT (user_id, item_type, stack_key) DO UPDATE
      SET quantity = student_backpack_items.quantity + 1,
          updated_at = NOW();

    v_msg_parts := array_append(v_msg_parts, format('%s ×1 (เข้ากระเป๋า)', v_gift->>'title'));
    INSERT INTO public.activity_logs (user_id, category, amount, detail)
    VALUES (p_uid, 'TCG', 0, format('%s (วันที่ %s): รับ %s เข้ากระเป๋า', v_camp.title, v_next_day, v_gift->>'title'));
  END IF;

  UPDATE public.student_campaign_progress
  SET days_claimed = v_next_day,
      last_claimed_date = v_today,
      updated_at = NOW()
  WHERE campaign_id = p_campaign_id AND user_id = v_uid;

  RETURN jsonb_build_object(
    'status', 'success',
    'day', v_next_day,
    'leveled_to', v_res->'leveled_to',
    'message', format('รับรางวัลวันที่ %s สำเร็จ! %s', v_next_day, array_to_string(v_msg_parts, ' · '))
  );
END;
$function$;

-- 11) RPC เปิดซองการ์ดมาตรฐานจากกระเป๋า (ใช้เรตสุ่มและโบนัสเดียวกับ rpc_tcg_open_packs 100%)
CREATE OR REPLACE FUNCTION public.rpc_backpack_open_pack(p_qty INTEGER DEFAULT 1)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_bp public.student_backpack_items%ROWTYPE;
  v_rpg public.student_rpg_stats%ROWTYPE;
  v_bonuses JSONB;
  v_drop_pct NUMERIC := 0;
  v_luck_bonus NUMERIC := 0;
  v_drawn JSONB := '[]'::jsonb;
  v_card RECORD;
  v_rar TEXT;
  v_roll NUMERIC;
  v_rem INTEGER := 0;
  i INTEGER;
  j INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status', 'error', 'message', 'Unauthorized'); END IF;
  IF NOT public._v1_1_allowed_for_user(v_uid) THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'ระบบกระเป๋ายังไม่เปิดใช้งาน');
  END IF;
  IF p_qty IS NULL OR p_qty < 1 OR p_qty > 5 THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'เปิดได้ครั้งละ 1 ถึง 5 ซอง');
  END IF;

  SELECT * INTO v_bp
  FROM public.student_backpack_items
  WHERE user_id = v_uid AND item_type = 'standard_pack' AND stack_key = 'standard_pack'
  FOR UPDATE;

  IF NOT FOUND OR v_bp.quantity < p_qty THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'ซองการ์ดในกระเป๋าไม่พอ');
  END IF;

  v_rem := v_bp.quantity - p_qty;
  IF v_rem <= 0 THEN
    DELETE FROM public.student_backpack_items WHERE id = v_bp.id;
  ELSE
    UPDATE public.student_backpack_items SET quantity = v_rem, updated_at = NOW() WHERE id = v_bp.id;
  END IF;

  INSERT INTO public.tcg_player_profiles (user_id, game_coins, game_stamina)
  VALUES (v_uid, 1000, 20)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_rpg FROM public.student_rpg_stats WHERE user_id = v_uid;
  v_bonuses := public._mw_get_player_bonuses(v_uid);
  v_drop_pct := COALESCE((v_bonuses->>'drop_bonus_pct')::NUMERIC, 0);
  v_luck_bonus := LEAST(20, GREATEST(0, COALESCE(v_rpg.luck, 0)) * 0.1 + v_drop_pct);

  FOR i IN 1..p_qty LOOP
    FOR j IN 1..5 LOOP
      v_roll := random() * 100;
      IF j = 5 THEN
        IF v_roll < (3 + v_luck_bonus * 0.35) THEN v_rar := 'UR';
        ELSIF v_roll < (18 + v_luck_bonus * 0.85) THEN v_rar := 'SR';
        ELSE v_rar := 'R'; END IF;
      ELSE
        IF v_roll < (0.4 + v_luck_bonus * 0.08) THEN v_rar := 'UR';
        ELSIF v_roll < (2.5 + v_luck_bonus * 0.25) THEN v_rar := 'SR';
        ELSIF v_roll < (12.0 + v_luck_bonus * 0.55) THEN v_rar := 'R';
        ELSIF v_roll < 42.0 THEN v_rar := 'UC';
        ELSE v_rar := 'C'; END IF;
      END IF;
      SELECT * INTO v_card FROM public.tcg_cards WHERE rarity = v_rar AND card_code NOT LIKE 'DM-BS%' ORDER BY random() LIMIT 1;
      IF NOT FOUND THEN SELECT * INTO v_card FROM public.tcg_cards WHERE card_code NOT LIKE 'DM-BS%' ORDER BY random() LIMIT 1; END IF;
      UPDATE public.tcg_user_cards SET quantity = quantity + 1 WHERE user_id = v_uid AND card_id = v_card.id;
      IF NOT FOUND THEN INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, v_card.id, 1); END IF;
      v_drawn := v_drawn || jsonb_build_array(to_jsonb(v_card));
    END LOOP;
  END LOOP;

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'TCG', 0, format('เปิดซองการ์ดจากกระเป๋า %s ซอง (%s ใบ)', p_qty, p_qty * 5));

  RETURN jsonb_build_object(
    'status', 'success',
    'message', format('เปิดซองการ์ด %s ซองสำเร็จ!', p_qty),
    'packs_opened', p_qty,
    'remaining_packs', v_rem,
    'cards', v_drawn
  );
END;
$function$;

-- 12) RPC เปิดกล่องของขวัญจากกระเป๋า
CREATE OR REPLACE FUNCTION public.rpc_backpack_open_gift(p_backpack_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_bp public.student_backpack_items%ROWTYPE;
  v_p JSONB;
  v_mtb NUMERIC := 0;
  v_mtb_min NUMERIC := 0;
  v_mtb_max NUMERIC := 0;
  v_mtc NUMERIC := 0;
  v_mtc_min NUMERIC := 0;
  v_mtc_max NUMERIC := 0;
  v_res JSONB;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status', 'error', 'message', 'Unauthorized'); END IF;
  IF NOT public._v1_1_allowed_for_user(v_uid) THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'ระบบกระเป๋ายังไม่เปิดใช้งาน');
  END IF;

  SELECT * INTO v_bp
  FROM public.student_backpack_items
  WHERE id = p_backpack_id AND user_id = v_uid AND item_type = 'gift_box'
  FOR UPDATE;

  IF NOT FOUND OR v_bp.quantity < 1 THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'ไม่พบกล่องของขวัญนี้ในกระเป๋า');
  END IF;

  IF v_bp.quantity <= 1 THEN
    DELETE FROM public.student_backpack_items WHERE id = v_bp.id;
  ELSE
    UPDATE public.student_backpack_items SET quantity = quantity - 1, updated_at = NOW() WHERE id = v_bp.id;
  END IF;

  v_p := COALESCE(v_bp.payload_json, '{}'::jsonb);
  v_mtb := COALESCE((v_p->>'mtb')::NUMERIC, 0);
  v_mtb_min := COALESCE((v_p->>'mtb_min')::NUMERIC, 0);
  v_mtb_max := COALESCE((v_p->>'mtb_max')::NUMERIC, 0);
  IF v_mtb_max > v_mtb_min THEN
    v_mtb := v_mtb + FLOOR(v_mtb_min + random() * (v_mtb_max - v_mtb_min + 1));
  ELSIF v_mtb_min > 0 AND v_mtb = 0 THEN
    v_mtb := v_mtb_min;
  END IF;

  v_mtc := COALESCE((v_p->>'mtc')::NUMERIC, 0);
  v_mtc_min := COALESCE((v_p->>'mtc_min')::NUMERIC, 0);
  v_mtc_max := COALESCE((v_p->>'mtc_max')::NUMERIC, 0);
  IF v_mtc_max > v_mtc_min THEN
    v_mtc := v_mtc + FLOOR(v_mtc_min + random() * (v_mtc_max - v_mtc_min + 1));
  ELSIF v_mtc_min > 0 AND v_mtc = 0 THEN
    v_mtc := v_mtc_min;
  END IF;

  v_res := public._grant_v1_1_reward_bundle(
    v_uid,
    v_mtb,
    v_mtc,
    COALESCE((v_p->>'points')::INTEGER, 0),
    COALESCE((v_p->>'tcg_exp')::INTEGER, 0),
    COALESCE((v_p->>'stamina')::INTEGER, 0),
    COALESCE((v_p->>'pack_qty')::INTEGER, 0),
    v_p->>'mw_item_code',
    COALESCE((v_p->>'mw_item_qty')::INTEGER, 0),
    'เปิด ' || v_bp.title
  );

  RETURN jsonb_build_object(
    'status', 'success',
    'title', v_bp.title,
    'summary', COALESCE(v_res->>'summary', 'เปิดกล่องสำเร็จ!'),
    'leveled_to', v_res->'leveled_to',
    'pack_qty', COALESCE((v_p->>'pack_qty')::INTEGER, 0)
  );
END;
$function$;

-- 13) RPC ฝั่ง Admin: โหลดข้อมูลแคมเปญ & สวิตช์ V1.1.0
CREATE OR REPLACE FUNCTION public.rpc_admin_get_v1_1_bundle()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_mode TEXT := 'off';
  v_camps JSONB := '[]'::jsonb;
  v_items JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status', 'error', 'message', 'Admin Only'); END IF;

  SELECT COALESCE(v1_1_mode, 'off') INTO v_mode FROM public.system_settings WHERE id = 1;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'title', c.title,
      'subtitle', c.subtitle,
      'theme_key', c.theme_key,
      'start_at', c.start_at,
      'end_at', c.end_at,
      'max_days', c.max_days,
      'is_active', c.is_active,
      'created_at', c.created_at,
      'claim_users', (SELECT COUNT(*) FROM public.student_campaign_progress p WHERE p.campaign_id = c.id AND p.days_claimed > 0),
      'rewards', (
        SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.day_number ASC), '[]'::jsonb)
        FROM public.checkin_campaign_rewards r WHERE r.campaign_id = c.id
      )
    ) ORDER BY c.created_at DESC
  ), '[]'::jsonb)
  INTO v_camps
  FROM public.checkin_campaigns c;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('code', code, 'name', name) ORDER BY sort_order ASC), '[]'::jsonb)
  INTO v_items
  FROM public.mw_items;

  RETURN jsonb_build_object(
    'status', 'success',
    'v1_1_mode', v_mode,
    'campaigns', v_camps,
    'mw_items', v_items
  );
END;
$function$;

-- 14) RPC ฝั่ง Admin: เปลี่ยนสถานะ V1.1.0 ('off' | 'test' | 'live')
CREATE OR REPLACE FUNCTION public.rpc_admin_set_v1_1_mode(p_mode TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status', 'error', 'message', 'Admin Only'); END IF;
  IF p_mode NOT IN ('off', 'test', 'live') THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'โหมดไม่ถูกต้อง');
  END IF;

  UPDATE public.system_settings
  SET v1_1_mode = p_mode, updated_at = NOW()
  WHERE id = 1;

  RETURN jsonb_build_object('status', 'success', 'v1_1_mode', p_mode, 'message', 'อัปเดตสถานะ V 1.1.0 เป็น "' || p_mode || '" เรียบร้อยแล้ว');
END;
$function$;

-- 15) RPC ฝั่ง Admin: สร้าง/แก้ไขแคมเปญเช็คอิน 7 วัน
CREATE OR REPLACE FUNCTION public.rpc_admin_save_campaign(
  p_id UUID DEFAULT NULL,
  p_title TEXT DEFAULT '',
  p_subtitle TEXT DEFAULT '',
  p_theme_key TEXT DEFAULT 'launch',
  p_start_at TIMESTAMPTZ DEFAULT NOW(),
  p_end_at TIMESTAMPTZ DEFAULT NOW() + INTERVAL '15 days',
  p_is_active BOOLEAN DEFAULT true,
  p_rewards JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_camp_id UUID := p_id;
  v_el JSONB;
  v_day INTEGER;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status', 'error', 'message', 'Admin Only'); END IF;
  IF TRIM(COALESCE(p_title, '')) = '' THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'กรุณากรอกชื่อกิจกรรม');
  END IF;
  IF p_end_at <= p_start_at THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'วันสิ้นสุดต้องมากกว่าวันเริ่มต้น');
  END IF;

  IF v_camp_id IS NULL THEN
    INSERT INTO public.checkin_campaigns (title, subtitle, theme_key, start_at, end_at, is_active, created_by)
    VALUES (TRIM(p_title), COALESCE(TRIM(p_subtitle), ''), COALESCE(NULLIF(TRIM(p_theme_key), ''), 'launch'), p_start_at, p_end_at, COALESCE(p_is_active, true), auth.uid())
    RETURNING id INTO v_camp_id;
  ELSE
    UPDATE public.checkin_campaigns
    SET title = TRIM(p_title),
        subtitle = COALESCE(TRIM(p_subtitle), ''),
        theme_key = COALESCE(NULLIF(TRIM(p_theme_key), ''), 'launch'),
        start_at = p_start_at,
        end_at = p_end_at,
        is_active = COALESCE(p_is_active, true),
        updated_at = NOW()
    WHERE id = v_camp_id;
  END IF;

  FOR v_el IN SELECT * FROM jsonb_array_elements(COALESCE(p_rewards, '[]'::jsonb)) LOOP
    v_day := COALESCE((v_el->>'day_number')::INTEGER, 0);
    IF v_day BETWEEN 1 AND 7 THEN
      INSERT INTO public.checkin_campaign_rewards (
        campaign_id, day_number, reward_title,
        reward_mtb, reward_mtc, reward_points, reward_tcg_exp, reward_stamina,
        reward_pack_qty, reward_mw_item_code, reward_mw_item_qty, reward_gift_box_json
      )
      VALUES (
        v_camp_id, v_day, COALESCE(v_el->>'reward_title', 'รางวัลวันที่ ' || v_day),
        COALESCE((v_el->>'reward_mtb')::NUMERIC, 0),
        COALESCE((v_el->>'reward_mtc')::NUMERIC, 0),
        COALESCE((v_el->>'reward_points')::INTEGER, 0),
        COALESCE((v_el->>'reward_tcg_exp')::INTEGER, 0),
        COALESCE((v_el->>'reward_stamina')::INTEGER, 0),
        COALESCE((v_el->>'reward_pack_qty')::INTEGER, 0),
        NULLIF(TRIM(COALESCE(v_el->>'reward_mw_item_code', '')), ''),
        COALESCE((v_el->>'reward_mw_item_qty')::INTEGER, 0),
        v_el->'reward_gift_box_json'
      )
      ON CONFLICT (campaign_id, day_number) DO UPDATE SET
        reward_title = EXCLUDED.reward_title,
        reward_mtb = EXCLUDED.reward_mtb,
        reward_mtc = EXCLUDED.reward_mtc,
        reward_points = EXCLUDED.reward_points,
        reward_tcg_exp = EXCLUDED.reward_tcg_exp,
        reward_stamina = EXCLUDED.reward_stamina,
        reward_pack_qty = EXCLUDED.reward_pack_qty,
        reward_mw_item_code = EXCLUDED.reward_mw_item_code,
        reward_mw_item_qty = EXCLUDED.reward_mw_item_qty,
        reward_gift_box_json = EXCLUDED.reward_gift_box_json;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('status', 'success', 'campaign_id', v_camp_id, 'message', 'บันทึกแคมเปญ "' || TRIM(p_title) || '" เรียบร้อยแล้ว!');
END;
$function$;

-- 16) RPC ฝั่ง Admin: ลบแคมเปญ
CREATE OR REPLACE FUNCTION public.rpc_admin_delete_campaign(p_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status', 'error', 'message', 'Admin Only'); END IF;
  DELETE FROM public.checkin_campaigns WHERE id = p_id;
  RETURN jsonb_build_object('status', 'success', 'message', 'ลบแคมเปญเรียบร้อยแล้ว');
END;
$function$;

-- 17) RPC ฝั่ง Admin: เสกซองการ์ด / กล่องของขวัญเข้ากระเป๋านักเรียน
CREATE OR REPLACE FUNCTION public.rpc_admin_grant_backpack_gift(
  p_user_ids UUID[],
  p_grant_type TEXT DEFAULT 'standard_pack',
  p_pack_qty INTEGER DEFAULT 1,
  p_gift_title TEXT DEFAULT 'ของขวัญจากคุณครู',
  p_gift_message TEXT DEFAULT 'ตั้งใจเรียนและสนุกกับการผจญภัยนะ!',
  p_gift_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID;
  v_cnt INTEGER := COALESCE(array_length(p_user_ids, 1), 0);
  v_notif_title TEXT;
  v_notif_body TEXT;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status', 'error', 'message', 'Admin Only'); END IF;
  IF v_cnt = 0 THEN RETURN jsonb_build_object('status', 'error', 'message', 'กรุณาเลือกนักเรียนอย่างน้อย 1 คน'); END IF;

  IF p_grant_type = 'standard_pack' THEN
    IF COALESCE(p_pack_qty, 0) < 1 THEN
      RETURN jsonb_build_object('status', 'error', 'message', 'จำนวนซองต้องอย่างน้อย 1 ซอง');
    END IF;
    v_notif_title := 'ได้รับซองการ์ดเข้ากระเป๋าเก็บของ!';
    v_notif_body := format('คุณครูส่ง "ซองการ์ดมาตรฐาน ×%s ซอง" เข้ากระเป๋าให้คุณ (%s)', p_pack_qty, COALESCE(NULLIF(TRIM(p_gift_message), ''), 'เปิดดูได้ที่ปุ่มดาว > กระเป๋าเก็บของ'));

    FOREACH v_uid IN ARRAY p_user_ids LOOP
      INSERT INTO public.student_backpack_items (
        user_id, item_type, stack_key, title, description, source_label, quantity, payload_json
      )
      VALUES (
        v_uid,
        'standard_pack',
        'standard_pack',
        'ซองการ์ดมาตรฐาน Math TCG',
        'ซองการ์ดมาตรฐาน 5 ใบ (เรตสุ่มและโบนัสโชคเดียวกับร้านการ์ด) เก็บไว้เปิดเวลาไหนก็ได้',
        COALESCE(NULLIF(TRIM(p_gift_message), ''), 'ของขวัญจากคุณครู'),
        p_pack_qty,
        '{}'::jsonb
      )
      ON CONFLICT (user_id, item_type, stack_key) DO UPDATE
        SET quantity = student_backpack_items.quantity + EXCLUDED.quantity,
            source_label = EXCLUDED.source_label,
            updated_at = NOW();

      INSERT INTO public.activity_logs (user_id, category, amount, detail)
      VALUES (v_uid, 'TCG', 0, format('ครูมอบซองการ์ดมาตรฐาน ×%s เข้ากระเป๋า (%s)', p_pack_qty, COALESCE(NULLIF(TRIM(p_gift_message), ''), '-')));

      INSERT INTO public.user_notifications (user_id, title, body, category)
      VALUES (v_uid, v_notif_title, v_notif_body, 'info');
    END LOOP;
  ELSE
    v_notif_title := 'ได้รับกล่องของขวัญเข้ากระเป๋าเก็บของ!';
    v_notif_body := format('คุณครูส่ง "%s" เข้ากระเป๋าให้คุณ: %s', COALESCE(NULLIF(TRIM(p_gift_title), ''), 'กล่องของขวัญจากคุณครู'), COALESCE(NULLIF(TRIM(p_gift_message), ''), 'กดเปิดรับได้ที่ปุ่มดาว > กระเป๋าเก็บของ'));

    FOREACH v_uid IN ARRAY p_user_ids LOOP
      INSERT INTO public.student_backpack_items (
        user_id, item_type, stack_key, title, description, source_label, quantity, payload_json
      )
      VALUES (
        v_uid,
        'gift_box',
        'admin_gift_' || gen_random_uuid()::text,
        COALESCE(NULLIF(TRIM(p_gift_title), ''), 'กล่องของขวัญจากคุณครู'),
        COALESCE(NULLIF(TRIM(p_gift_message), ''), 'กดเปิดเพื่อรับรางวัลพิเศษ!'),
        'ของขวัญจากคุณครู',
        1,
        COALESCE(p_gift_payload, '{}'::jsonb)
      );

      INSERT INTO public.activity_logs (user_id, category, amount, detail)
      VALUES (v_uid, 'TCG', 0, format('ครูมอบ "%s" เข้ากระเป๋า', COALESCE(NULLIF(TRIM(p_gift_title), ''), 'กล่องของขวัญจากคุณครู')));

      INSERT INTO public.user_notifications (user_id, title, body, category)
      VALUES (v_uid, v_notif_title, v_notif_body, 'info');
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'status', 'success',
    'message', format('ส่งของเข้ากระเป๋าให้นักเรียน %s คน เรียบร้อยแล้ว!', v_cnt)
  );
END;
$function$;