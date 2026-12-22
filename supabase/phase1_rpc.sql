-- ============================================================================
-- MATH MUSHROOM DUNGEON - PHASE 1: CORE SCHEMA, AUTH, 2FA PIN, ARCHIVES & ADMIN
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. ตารางข้อมูลหลัก (Core Tables)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  student_sid TEXT DEFAULT '',
  full_name TEXT NOT NULL,
  nickname TEXT DEFAULT '',
  english_name TEXT DEFAULT '',
  class_name TEXT DEFAULT 'ม.5',
  room TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  profile_pic_url TEXT DEFAULT '',
  has_pin BOOLEAN NOT NULL DEFAULT FALSE,
  pin_hash TEXT DEFAULT '',
  use_academic BOOLEAN NOT NULL DEFAULT TRUE,
  onboarding_flags JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_pin_secrets (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  pin_hash TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.registration_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provisional_member_id TEXT NOT NULL,
  email TEXT NOT NULL,
  student_sid TEXT DEFAULT '',
  full_name TEXT NOT NULL,
  class_name TEXT DEFAULT 'ม.5',
  room TEXT DEFAULT '',
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.password_reset_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT DEFAULT '',
  member_id TEXT DEFAULT '',
  full_name TEXT DEFAULT '',
  note TEXT DEFAULT '',
  matched_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS onboarding_flags JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.password_reset_requests ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.password_reset_requests ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

INSERT INTO public.user_pin_secrets (user_id, pin_hash)
SELECT id, pin_hash FROM public.profiles WHERE COALESCE(pin_hash, '') <> ''
ON CONFLICT (user_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash WHERE COALESCE(public.user_pin_secrets.pin_hash, '') = '';

UPDATE public.profiles SET pin_hash = '' WHERE COALESCE(pin_hash, '') <> '';

CREATE TABLE IF NOT EXISTS public.system_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  current_week INTEGER NOT NULL DEFAULT 1,
  welfare_fund NUMERIC NOT NULL DEFAULT 0,
  welfare_goal NUMERIC NOT NULL DEFAULT 500000,
  last_stock_update TIMESTAMPTZ,
  last_weekly_settlement TIMESTAMPTZ,
  term_no INTEGER NOT NULL DEFAULT 1,
  academic_year TEXT NOT NULL DEFAULT '2569',
  term_closed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.student_rpg_stats (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  cash NUMERIC NOT NULL DEFAULT 5000,
  bank_saving NUMERIC NOT NULL DEFAULT 0,
  bank_fixed NUMERIC NOT NULL DEFAULT 0,
  invest_value NUMERIC NOT NULL DEFAULT 0,
  debt NUMERIC NOT NULL DEFAULT 0,
  pension_total NUMERIC NOT NULL DEFAULT 0,
  net_worth NUMERIC GENERATED ALWAYS AS (cash + bank_saving + bank_fixed + invest_value - debt) STORED,
  deduct_fixed NUMERIC NOT NULL DEFAULT 0,
  deduct_debt NUMERIC NOT NULL DEFAULT 0,
  deduct_pension NUMERIC NOT NULL DEFAULT 0,
  energy NUMERIC NOT NULL DEFAULT 20,
  knowledge NUMERIC NOT NULL DEFAULT 10,
  happiness NUMERIC NOT NULL DEFAULT 10,
  credit NUMERIC NOT NULL DEFAULT 10,
  luck NUMERIC NOT NULL DEFAULT 10,
  available_points INTEGER NOT NULL DEFAULT 0,
  career_code TEXT DEFAULT '',
  career_name TEXT DEFAULT 'นักเดินทางฝึกหัด',
  salary NUMERIC NOT NULL DEFAULT 0,
  expenses NUMERIC NOT NULL DEFAULT 0,
  fate_status TEXT NOT NULL DEFAULT 'ยังไม่สุ่ม',
  weekly_rank INTEGER NOT NULL DEFAULT 0,
  has_manual BOOLEAN NOT NULL DEFAULT FALSE,
  equipped_title TEXT DEFAULT '',
  unlocked_titles JSONB NOT NULL DEFAULT '[]'::jsonb,
  custom_titles JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.academic_scores (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  midterm_score NUMERIC NOT NULL DEFAULT 0,
  midterm_full NUMERIC NOT NULL DEFAULT 20,
  final_score NUMERIC NOT NULL DEFAULT 0,
  final_full NUMERIC NOT NULL DEFAULT 30,
  special_score NUMERIC NOT NULL DEFAULT 0,
  special_full NUMERIC NOT NULL DEFAULT 10,
  total_score NUMERIC NOT NULL DEFAULT 0,
  grade TEXT NOT NULL DEFAULT '-',
  alert_msg TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.academic_archives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  academic_year TEXT NOT NULL,
  term_no INTEGER NOT NULL,
  final_rank INTEGER NOT NULL DEFAULT 0,
  member_id TEXT DEFAULT '',
  student_sid TEXT DEFAULT '',
  full_name TEXT NOT NULL,
  class_name TEXT DEFAULT '',
  room TEXT DEFAULT '',
  final_week INTEGER NOT NULL DEFAULT 1,
  total_score NUMERIC NOT NULL DEFAULT 0,
  grade TEXT DEFAULT '-',
  cash NUMERIC NOT NULL DEFAULT 0,
  bank_total NUMERIC NOT NULL DEFAULT 0,
  invest_value NUMERIC NOT NULL DEFAULT 0,
  debt NUMERIC NOT NULL DEFAULT 0,
  net_worth NUMERIC NOT NULL DEFAULT 0,
  career_name TEXT DEFAULT '',
  equipped_title TEXT DEFAULT '',
  tcg_level INTEGER NOT NULL DEFAULT 1,
  tcg_wins INTEGER NOT NULL DEFAULT 0,
  tcg_losses INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'info' CHECK (category IN ('info', 'success', 'warning', 'error')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint TEXT UNIQUE NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_name TEXT DEFAULT 'Admin',
  action_type TEXT NOT NULL,
  target_info TEXT DEFAULT '',
  detail TEXT DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- เปิด Realtime สำหรับการแจ้งเตือนและสถานะบัญชี
ALTER TABLE public.user_notifications REPLICA IDENTITY FULL;
ALTER TABLE public.profiles REPLICA IDENTITY FULL;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notifications;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Helper: เช็กสิทธิ์ครูผู้ดูแล
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- 3. Trigger สร้างข้อมูลเริ่มต้นอัตโนมัติเมื่อสร้าง Auth User ใหม่
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mid TEXT;
  v_meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_cls TEXT := COALESCE(NULLIF(TRIM(v_meta->>'class_name'), ''), 'ม.5');
BEGIN
  v_mid := COALESCE(
    NULLIF(TRIM(v_meta->>'member_id'), ''),
    'MSH-' || upper(substr(replace(NEW.id::TEXT, '-', ''), 1, 6))
  );

  INSERT INTO public.profiles (id, member_id, email, student_sid, full_name, class_name, room, role, use_academic)
  VALUES (
    NEW.id,
    v_mid,
    LOWER(COALESCE(NEW.email, '')),
    COALESCE(v_meta->>'student_sid', ''),
    COALESCE(NULLIF(TRIM(v_meta->>'full_name'), ''), split_part(COALESCE(NEW.email, 'Student'), '@', 1)),
    v_cls,
    COALESCE(v_meta->>'room', ''),
    COALESCE(NULLIF(TRIM(v_meta->>'role'), ''), 'student'),
    COALESCE((v_meta->>'use_academic')::BOOLEAN, v_cls <> 'อื่น ๆ')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.student_rpg_stats (user_id, cash)
  VALUES (NEW.id, COALESCE((v_meta->>'initial_cash')::NUMERIC, 5000))
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.academic_scores (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. RLS Policies (Phase 1)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_pin_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_rpg_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_archives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read basic directory" ON public.profiles;
CREATE POLICY "Authenticated read basic directory" ON public.profiles FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Own or admin update profile" ON public.profiles;
CREATE POLICY "Own or admin update profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Admin manage reg requests" ON public.registration_requests;
CREATE POLICY "Admin manage reg requests" ON public.registration_requests FOR ALL TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admin manage pwd requests" ON public.password_reset_requests;
CREATE POLICY "Admin manage pwd requests" ON public.password_reset_requests FOR ALL TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Read system settings" ON public.system_settings;
CREATE POLICY "Read system settings" ON public.system_settings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admin update system settings" ON public.system_settings;
CREATE POLICY "Admin update system settings" ON public.system_settings FOR UPDATE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Authenticated read all rpg for leaderboard" ON public.student_rpg_stats;
CREATE POLICY "Authenticated read all rpg for leaderboard" ON public.student_rpg_stats FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admin manage rpg stats" ON public.student_rpg_stats;
CREATE POLICY "Admin manage rpg stats" ON public.student_rpg_stats FOR ALL TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Own or admin read academic scores" ON public.academic_scores;
CREATE POLICY "Own or admin read academic scores" ON public.academic_scores FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());
DROP POLICY IF EXISTS "Admin upsert academic scores" ON public.academic_scores;
CREATE POLICY "Admin upsert academic scores" ON public.academic_scores FOR ALL TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Own or admin read archives" ON public.academic_archives;
CREATE POLICY "Own or admin read archives" ON public.academic_archives FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Own notifications" ON public.user_notifications;
CREATE POLICY "Own notifications" ON public.user_notifications FOR ALL TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Own push subscriptions" ON public.push_subscriptions FOR ALL TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admin read audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admin read audit logs" ON public.admin_audit_logs FOR ALL TO authenticated USING (public.is_admin());

-- 5. RPCs (Auth, 2FA PIN, Registration, Password Reset, Notifications, Audit, Term & Season)
CREATE OR REPLACE FUNCTION public.verify_or_set_pin(p_pin TEXT, p_action TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof public.profiles%ROWTYPE;
  v_hash TEXT := '';
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_pin IS NULL OR p_pin !~ '^\d{6}$' THEN
    RETURN jsonb_build_object('status','error','message','กรุณากรอก PIN เป็นตัวเลข 6 หลัก');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบข้อมูลผู้ใช้'); END IF;
  SELECT COALESCE(NULLIF(s.pin_hash, ''), v_prof.pin_hash, '') INTO v_hash
  FROM public.user_pin_secrets s WHERE s.user_id = v_uid;
  IF v_hash IS NULL THEN v_hash := COALESCE(v_prof.pin_hash, ''); END IF;

  IF p_action = 'set' THEN
    IF v_prof.has_pin THEN
      RETURN jsonb_build_object('status','error','message','บัญชีนี้ตั้งรหัส PIN ไว้แล้ว');
    END IF;
    INSERT INTO public.user_pin_secrets (user_id, pin_hash, updated_at)
    VALUES (v_uid, crypt(p_pin, gen_salt('bf')), NOW())
    ON CONFLICT (user_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, updated_at = NOW();
    UPDATE public.profiles SET pin_hash = '', has_pin = TRUE, updated_at = NOW() WHERE id = v_uid;
    RETURN jsonb_build_object('status','success','message','ตั้งรหัส PIN 6 หลักเรียบร้อยแล้ว');
  ELSIF p_action = 'verify' THEN
    IF NOT v_prof.has_pin OR v_hash = '' THEN
      RETURN jsonb_build_object('status','error','message','ยังไม่ได้ตั้งรหัส PIN');
    END IF;
    IF v_hash = crypt(p_pin, v_hash) THEN
      RETURN jsonb_build_object('status','success','message','ยืนยัน PIN สำเร็จ');
    END IF;
    RETURN jsonb_build_object('status','error','message','รหัส PIN 6 หลักไม่ถูกต้อง');
  END IF;
  RETURN jsonb_build_object('status','error','message','คำสั่งไม่ถูกต้อง');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_user_pin(p_target_uid UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  DELETE FROM public.user_pin_secrets WHERE user_id = p_target_uid;
  UPDATE public.profiles SET has_pin = FALSE, pin_hash = '', updated_at = NOW() WHERE id = p_target_uid;
  INSERT INTO public.admin_audit_logs (admin_id, action_type, target_info, detail)
  VALUES (auth.uid(), 'RESET_PIN', p_target_uid::TEXT, 'รีเซ็ต 2FA PIN ของนักเรียน');
  RETURN jsonb_build_object('status','success','message','รีเซ็ต PIN สำเร็จ นักเรียนจะต้องตั้ง PIN ใหม่ในการเข้าสู่ระบบครั้งถัดไป');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_own_identity(p_nickname TEXT, p_english_name TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_nick TEXT := LEFT(TRIM(COALESCE(p_nickname, '')), 40);
  v_eng TEXT := LEFT(TRIM(COALESCE(p_english_name, '')), 60);
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  UPDATE public.profiles SET nickname = v_nick, english_name = v_eng, updated_at = NOW() WHERE id = v_uid;
  RETURN jsonb_build_object('status','success','nickname',v_nick,'english_name',v_eng,'message','บันทึกชื่อเล่นและชื่อภาษาอังกฤษเรียบร้อยแล้ว!');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_change_own_pin(p_old_pin TEXT, p_new_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof public.profiles%ROWTYPE;
  v_hash TEXT := '';
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_new_pin IS NULL OR p_new_pin !~ '^\d{6}$' THEN
    RETURN jsonb_build_object('status','error','message','PIN ใหม่ต้องเป็นตัวเลข 6 หลัก');
  END IF;
  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid FOR UPDATE;
  SELECT COALESCE(NULLIF(s.pin_hash, ''), v_prof.pin_hash, '') INTO v_hash
  FROM public.user_pin_secrets s WHERE s.user_id = v_uid;
  IF v_hash IS NULL THEN v_hash := COALESCE(v_prof.pin_hash, ''); END IF;

  IF NOT v_prof.has_pin OR v_hash = '' OR v_hash <> crypt(COALESCE(p_old_pin, ''), v_hash) THEN
    RETURN jsonb_build_object('status','error','message','PIN เดิมไม่ถูกต้อง');
  END IF;
  INSERT INTO public.user_pin_secrets (user_id, pin_hash, updated_at)
  VALUES (v_uid, crypt(p_new_pin, gen_salt('bf')), NOW())
  ON CONFLICT (user_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, updated_at = NOW();
  UPDATE public.profiles SET pin_hash = '', updated_at = NOW() WHERE id = v_uid;
  RETURN jsonb_build_object('status','success','message','เปลี่ยนรหัส PIN 6 หลักเรียบร้อยแล้ว!');
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_registration_request(
  p_email TEXT, p_student_sid TEXT, p_full_name TEXT, p_class_name TEXT, p_room TEXT, p_note TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_prov_id TEXT;
  v_seq INTEGER;
  v_id UUID;
BEGIN
  IF v_email = '' OR TRIM(COALESCE(p_full_name, '')) = '' THEN
    RETURN jsonb_build_object('status','error','message','กรุณากรอกอีเมลและชื่อ-สกุลให้ครบ');
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE LOWER(email) = v_email) THEN
    RETURN jsonb_build_object('status','error','message','อีเมลนี้มีบัญชีในระบบแล้ว กรุณาเข้าสู่ระบบ');
  END IF;
  IF EXISTS (SELECT 1 FROM public.registration_requests WHERE LOWER(email) = v_email AND status = 'pending') THEN
    RETURN jsonb_build_object('status','error','message','อีเมลนี้ส่งคำขอไว้แล้ว กรุณารอคุณครูอนุมัติ');
  END IF;

  SELECT COUNT(*) + 1 INTO v_seq FROM public.profiles;
  LOOP
    v_prov_id := 'MSH-' || lpad(v_seq::TEXT, 4, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.profiles WHERE member_id = v_prov_id)
          AND NOT EXISTS (SELECT 1 FROM public.registration_requests WHERE provisional_member_id = v_prov_id);
    v_seq := v_seq + 1;
  END LOOP;

  INSERT INTO public.registration_requests (provisional_member_id, email, student_sid, full_name, class_name, room, note)
  VALUES (v_prov_id, v_email, TRIM(COALESCE(p_student_sid,'')), TRIM(p_full_name), TRIM(COALESCE(p_class_name,'ม.5')), TRIM(COALESCE(p_room,'')), TRIM(COALESCE(p_note,'')))
  RETURNING id INTO v_id;

  INSERT INTO public.user_notifications (user_id, title, body, category)
  SELECT id, 'มีคำขอสมัครสมาชิกใหม่', format('%s (%s) ขอเข้าร่วมกิจกรรม [%s]', TRIM(p_full_name), TRIM(COALESCE(p_class_name,'')), v_prov_id), 'info'
  FROM public.profiles WHERE role = 'admin';

  RETURN jsonb_build_object('status','success','id',v_id,'provisional_member_id',v_prov_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_submit_password_reset_request(
  p_email TEXT DEFAULT '', p_member_id TEXT DEFAULT '', p_full_name TEXT DEFAULT '', p_note TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_mid TEXT := UPPER(TRIM(COALESCE(p_member_id, '')));
  v_uid UUID;
  v_resolved_email TEXT;
  v_resolved_mid TEXT;
  v_resolved_name TEXT;
BEGIN
  IF v_email = '' AND v_mid = '' THEN
    RETURN jsonb_build_object('status','error','message','กรุณากรอกอีเมลหรือรหัสสมาชิกอย่างน้อย 1 ช่อง');
  END IF;

  SELECT id, email, member_id, full_name INTO v_uid, v_resolved_email, v_resolved_mid, v_resolved_name
  FROM public.profiles
  WHERE (v_email <> '' AND LOWER(email) = v_email)
     OR (v_mid <> '' AND UPPER(member_id) = v_mid)
  LIMIT 1;

  INSERT INTO public.password_reset_requests (email, member_id, full_name, note, matched_user_id, status)
  VALUES (
    COALESCE(NULLIF(v_email,''), v_resolved_email, ''),
    COALESCE(NULLIF(v_mid,''), v_resolved_mid, ''),
    COALESCE(NULLIF(TRIM(p_full_name),''), v_resolved_name, ''),
    TRIM(COALESCE(p_note,'')),
    v_uid,
    'pending'
  );

  INSERT INTO public.user_notifications (user_id, title, body, category)
  SELECT id, 'มีคำขอรีเซ็ตรหัสผ่าน', format('%s (%s) แจ้งลืมรหัสผ่าน', COALESCE(NULLIF(TRIM(p_full_name),''), v_resolved_name, 'นักเรียน'), COALESCE(NULLIF(v_mid,''), v_email)), 'warning'
  FROM public.profiles WHERE role = 'admin';

  RETURN jsonb_build_object('status','success','message','ส่งคำขอแจ้งลืมรหัสผ่านถึงคุณครูเรียบร้อยแล้ว กรุณารอคุณครูตั้งรหัสใหม่ให้ครับ');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_list_password_resets()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_rows JSONB;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  SELECT COALESCE(jsonb_agg(r ORDER BY r.created_at DESC), '[]'::jsonb) INTO v_rows
  FROM public.password_reset_requests r WHERE r.status = 'pending';
  RETURN jsonb_build_object('status','success','requests',v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_resolve_password_reset(p_request_id UUID, p_status TEXT DEFAULT 'resolved')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  UPDATE public.password_reset_requests SET status = COALESCE(NULLIF(p_status,''), 'resolved') WHERE id = p_request_id;
  RETURN jsonb_build_object('status','success','message','อัปเดตคำขอเรียบร้อยแล้ว');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_set_use_academic(p_user_id UUID, p_use_academic BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  UPDATE public.profiles SET use_academic = p_use_academic, updated_at = NOW() WHERE id = p_user_id;
  RETURN jsonb_build_object('status','success','message', CASE WHEN p_use_academic THEN 'เปิดใช้แท็บผลการเรียนแล้ว' ELSE 'ซ่อนแท็บผลการเรียน (โหมดทดลอง) แล้ว' END);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_update_student_profile(
  p_user_id UUID, p_full_name TEXT, p_class_name TEXT, p_room TEXT, p_student_sid TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  UPDATE public.profiles
  SET full_name = COALESCE(NULLIF(TRIM(p_full_name),''), full_name),
      class_name = COALESCE(NULLIF(TRIM(p_class_name),''), class_name),
      room = COALESCE(TRIM(p_room), room),
      student_sid = COALESCE(TRIM(p_student_sid), student_sid),
      updated_at = NOW()
  WHERE id = p_user_id;
  RETURN jsonb_build_object('status','success','message','บันทึกข้อมูลนักเรียนแล้ว');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_set_user_status(p_user_id UUID, p_status TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  IF p_status NOT IN ('active', 'suspended') THEN RETURN jsonb_build_object('status','error','message','สถานะไม่ถูกต้อง'); END IF;
  UPDATE public.profiles SET status = p_status, updated_at = NOW() WHERE id = p_user_id;
  RETURN jsonb_build_object('status','success','message', CASE WHEN p_status='suspended' THEN 'ระงับบัญชีแล้ว' ELSE 'ปลดระงับบัญชีแล้ว' END);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_log_action(
  p_action_type TEXT, p_target_info TEXT DEFAULT '', p_detail TEXT DEFAULT '', p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_aname TEXT;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  SELECT full_name INTO v_aname FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.admin_audit_logs (admin_id, admin_name, action_type, target_info, detail, payload)
  VALUES (auth.uid(), COALESCE(v_aname, 'Admin'), p_action_type, p_target_info, p_detail, COALESCE(p_payload, '{}'::jsonb));
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_get_audit_logs(p_limit INTEGER DEFAULT 150)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_logs JSONB;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  SELECT COALESCE(jsonb_agg(l ORDER BY l.created_at DESC), '[]'::jsonb) INTO v_logs
  FROM (SELECT * FROM public.admin_audit_logs ORDER BY created_at DESC LIMIT LEAST(500, GREATEST(1, COALESCE(p_limit, 150)))) l;
  RETURN jsonb_build_object('status','success','logs',v_logs);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_save_push_subscription(
  p_endpoint TEXT, p_p256dh TEXT, p_auth TEXT, p_user_agent TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','Unauthorized'); END IF;
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  VALUES (v_uid, p_endpoint, p_p256dh, p_auth, COALESCE(p_user_agent, ''))
  ON CONFLICT (endpoint) DO UPDATE
  SET user_id = v_uid, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent, updated_at = NOW();
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_mark_notifications_read(p_ids UUID[] DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error'); END IF;
  IF p_ids IS NULL THEN
    UPDATE public.user_notifications SET is_read = TRUE WHERE user_id = v_uid AND is_read = FALSE;
  ELSE
    UPDATE public.user_notifications SET is_read = TRUE WHERE user_id = v_uid AND id = ANY(p_ids);
  END IF;
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_get_my_archives()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_rows JSONB;
BEGIN
  SELECT COALESCE(jsonb_agg(a ORDER BY a.academic_year DESC, a.term_no DESC), '[]'::jsonb) INTO v_rows
  FROM public.academic_archives a WHERE a.user_id = auth.uid();
  RETURN jsonb_build_object('status','success','archives',v_rows);
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_or_set_pin(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_user_pin(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_update_own_identity(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_change_own_pin(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_registration_request(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_submit_password_reset_request(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_list_password_resets() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_resolve_password_reset(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_set_use_academic(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_update_student_profile(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_set_user_status(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_log_action(TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_get_audit_logs(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_save_push_subscription(TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mark_notifications_read(UUID[]) TO authenticated;
CREATE OR REPLACE FUNCTION public.rpc_mark_onboarding_seen(p_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := LEFT(TRIM(COALESCE(p_key, '')), 32);
BEGIN
  IF v_uid IS NULL OR v_clean = '' THEN RETURN jsonb_build_object('status','error'); END IF;
  UPDATE public.profiles
  SET onboarding_flags = COALESCE(onboarding_flags, '{}'::jsonb) || jsonb_build_object(v_clean, TRUE),
      updated_at = NOW()
  WHERE id = v_uid;
  RETURN jsonb_build_object('status','success');
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_my_archives() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mark_onboarding_seen(TEXT) TO authenticated;