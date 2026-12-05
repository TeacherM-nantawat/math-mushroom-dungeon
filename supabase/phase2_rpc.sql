-- ============================================================================
-- MATH DUNGEON RPG - PHASE 2: SECURE RPCs, 8 STOCKS, AUTO-SCHEDULES
-- ============================================================================

-- 1. เพิ่มข้อมูลตั้งต้น: ตลาดหุ้น 8 ตัว (ในประเทศ, ต่างประเทศ, กองทุน, คริปโต)
INSERT INTO public.stocks (symbol, name, market_type, sector, risk_level, current_price, prev_price, volatility_min, volatility_max)
VALUES
  ('TH-PTTM', 'บมจ. ปิโตรแมท ไทย', 'TH', 'พลังงานไทย', 'ต่ำ', 150.00, 150.00, -4.00, 5.00),
  ('TH-CABB', 'บมจ. แคลคูลัส แบงก์กิ้ง', 'TH', 'ธนาคารไทย', 'ต่ำ', 220.00, 220.00, -5.00, 6.00),
  ('TH-AERO', 'บมจ. สปอร์การบินไทย', 'TH', 'ขนส่ง-ท่องเที่ยว', 'กลาง', 85.00, 85.00, -9.00, 11.00),
  ('FD-MUSH', 'กองทุน MUSH-SET50 ETF', 'FUND', 'กองทุนดัชนี', 'ต่ำ', 100.00, 100.00, -3.00, 4.00),
  ('GL-LAGR', 'Lagrange BioHealth AG', 'GLOBAL', 'การแพทย์ยุโรป', 'กลาง', 340.00, 340.00, -8.00, 10.00),
  ('GL-EULR', 'Euler Quantum AI Corp.', 'GLOBAL', 'เทคโนโลยีสหรัฐฯ', 'สูง', 480.00, 480.00, -15.00, 18.00),
  ('GL-GAUS', 'Gauss SemiConductor Ltd.', 'GLOBAL', 'เซมิคอนดักเตอร์', 'สูง', 620.00, 620.00, -14.00, 17.00),
  ('CR-PRIM', 'PrimeCoin Protocol', 'CRYPTO', 'สินทรัพย์ดิจิทัล', 'ผันผวนสูงมาก', 1250.00, 1250.00, -28.00, 35.00)
ON CONFLICT (symbol) DO NOTHING;

-- บันทึกประวัติราคาหุ้นตั้งต้น (ถ้ายังไม่มี)
INSERT INTO public.stock_price_history (symbol, price)
SELECT s.symbol, s.current_price FROM public.stocks s
WHERE NOT EXISTS (SELECT 1 FROM public.stock_price_history h WHERE h.symbol = s.symbol);

-- 2. เพิ่มสิทธิ์ให้ผู้ใช้ที่ล็อกอินอ่านรายชื่อพื้นฐานเพื่อนในห้องได้ (สำหรับโอนเงิน / ค้ำประกัน / จัดอันดับ)
DROP POLICY IF EXISTS "Authenticated read basic directory" ON public.profiles;
CREATE POLICY "Authenticated read basic directory" ON public.profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated read all rpg for leaderboard" ON public.student_rpg_stats;
CREATE POLICY "Authenticated read all rpg for leaderboard" ON public.student_rpg_stats
  FOR SELECT TO authenticated USING (true);

-- 3. Helper: อัปเดตมูลค่าพอร์ตหุ้นของนักเรียนทุกคนให้ตรงราคาปัจจุบัน
CREATE OR REPLACE FUNCTION public.recalculate_all_invest_values()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.student_rpg_stats r
  SET invest_value = COALESCE((
    SELECT SUM(h.shares * s.current_price)
    FROM public.student_stock_holdings h
    JOIN public.stocks s ON s.symbol = h.symbol
    WHERE h.user_id = r.user_id AND h.shares > 0.0001
  ), 0),
  updated_at = NOW();
END;
$$;

-- 4. RPC: อัปเกรดสเตตัสด้วยพอยต์ หรือ แลกเป็นเงินสด (1 แต้ม = 1,000 ฿)
CREATE OR REPLACE FUNCTION public.rpc_upgrade_stats(
  p_e INTEGER DEFAULT 0,
  p_k INTEGER DEFAULT 0,
  p_h INTEGER DEFAULT 0,
  p_c INTEGER DEFAULT 0,
  p_l INTEGER DEFAULT 0,
  p_money_pts INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pts INTEGER;
  v_total INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_e < 0 OR p_k < 0 OR p_h < 0 OR p_c < 0 OR p_l < 0 OR p_money_pts < 0 THEN
    RETURN jsonb_build_object('status','error','message','ห้ามระบุจำนวนติดลบ');
  END IF;

  v_total := p_e + p_k + p_h + p_c + p_l + p_money_pts;
  IF v_total <= 0 THEN RETURN jsonb_build_object('status','error','message','กรุณาระบุพอยต์อย่างน้อย 1 ช่อง'); END IF;

  SELECT available_points INTO v_pts FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_pts < v_total THEN
    RETURN jsonb_build_object('status','error','message','พอยต์สเตตัสของคุณไม่เพียงพอ');
  END IF;

  UPDATE public.student_rpg_stats
  SET available_points = available_points - v_total,
      energy = energy + p_e,
      knowledge = knowledge + p_k,
      happiness = happiness + p_h,
      credit = credit + p_c,
      luck = luck + p_l,
      cash = cash + (p_money_pts * 1000),
      updated_at = NOW()
  WHERE user_id = v_uid;

  IF (p_e + p_k + p_h + p_c + p_l) > 0 THEN
    INSERT INTO public.activity_logs (user_id, category, amount, detail)
    VALUES (v_uid, 'สเตตัส', (p_e + p_k + p_h + p_c + p_l), format('อัปเกรดสเตตัส (พลังงาน+%s ความรู้+%s ความสุข+%s เครดิต+%s โชค+%s)', p_e, p_k, p_h, p_c, p_l));
  END IF;

  IF p_money_pts > 0 THEN
    INSERT INTO public.activity_logs (user_id, category, amount, detail)
    VALUES (v_uid, 'การเงิน', p_money_pts * 1000, format('แลกพอยต์สเตตัส %s แต้ม เป็นเงินสด', p_money_pts));
  END IF;

  RETURN jsonb_build_object('status','success','message','อัปเกรดสถานะเรียบร้อยแล้ว!');
END;
$$;

-- 5. RPC: ฟื้นฟูสถานะติดลบอัตโนมัติ (ใช้พอยต์ก่อน ตามด้วยเงินสด)
CREATE OR REPLACE FUNCTION public.rpc_heal_negative_stats()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.student_rpg_stats%ROWTYPE;
  v_def_e INTEGER; v_def_k INTEGER; v_def_h INTEGER; v_def_c INTEGER;
  v_pts INTEGER; v_cash NUMERIC;
  v_pe INTEGER := 0; v_pk INTEGER := 0; v_ph INTEGER := 0; v_pc INTEGER := 0;
  v_ce INTEGER := 0; v_ck INTEGER := 0; v_ch INTEGER := 0; v_cc INTEGER := 0;
  v_pts_used INTEGER := 0; v_money_paid NUMERIC := 0;
  v_rem INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_row FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  v_def_e := CASE WHEN v_row.energy < 0 THEN CEIL(ABS(v_row.energy))::INTEGER ELSE 0 END;
  v_def_k := CASE WHEN v_row.knowledge < 0 THEN CEIL(ABS(v_row.knowledge))::INTEGER ELSE 0 END;
  v_def_h := CASE WHEN v_row.happiness < 0 THEN CEIL(ABS(v_row.happiness))::INTEGER ELSE 0 END;
  v_def_c := CASE WHEN v_row.credit < 0 THEN CEIL(ABS(v_row.credit))::INTEGER ELSE 0 END;

  IF (v_def_e + v_def_k + v_def_h + v_def_c) = 0 THEN
    RETURN jsonb_build_object('status','ok','needed',false);
  END IF;

  v_pts := GREATEST(v_row.available_points, 0);
  v_cash := GREATEST(v_row.cash, 0);

  -- เฟส 1: ใช้พอยต์จ่ายก่อน (เน้นค่าที่แพงอย่าง K/C ก่อน)
  v_pk := LEAST(v_def_k, v_pts); v_pts := v_pts - v_pk; v_def_k := v_def_k - v_pk;
  v_pc := LEAST(v_def_c, v_pts); v_pts := v_pts - v_pc; v_def_c := v_def_c - v_pc;
  v_pe := LEAST(v_def_e, v_pts); v_pts := v_pts - v_pe; v_def_e := v_def_e - v_pe;
  v_ph := LEAST(v_def_h, v_pts); v_pts := v_pts - v_ph; v_def_h := v_def_h - v_ph;
  v_pts_used := v_pk + v_pc + v_pe + v_ph;

  -- เฟส 2: ใช้เงินสด (E/H = 1500, K/C = 3000)
  v_ce := LEAST(v_def_e, FLOOR(v_cash / 1500)::INTEGER); v_cash := v_cash - (v_ce * 1500); v_def_e := v_def_e - v_ce;
  v_ch := LEAST(v_def_h, FLOOR(v_cash / 1500)::INTEGER); v_cash := v_cash - (v_ch * 1500); v_def_h := v_def_h - v_ch;
  v_ck := LEAST(v_def_k, FLOOR(v_cash / 3000)::INTEGER); v_cash := v_cash - (v_ck * 3000); v_def_k := v_def_k - v_ck;
  v_cc := LEAST(v_def_c, FLOOR(v_cash / 3000)::INTEGER); v_cash := v_cash - (v_cc * 3000); v_def_c := v_def_c - v_cc;
  v_money_paid := (v_ce + v_ch) * 1500 + (v_ck + v_cc) * 3000;

  UPDATE public.student_rpg_stats
  SET available_points = available_points - v_pts_used,
      cash = cash - v_money_paid,
      energy = energy + v_pe + v_ce,
      knowledge = knowledge + v_pk + v_ck,
      happiness = happiness + v_ph + v_ch,
      credit = credit + v_pc + v_cc,
      updated_at = NOW()
  WHERE user_id = v_uid;

  IF v_money_paid > 0 THEN
    INSERT INTO public.activity_logs (user_id, category, amount, detail)
    VALUES (v_uid, 'การเงิน', -v_money_paid, 'จ่ายค่ารักษาฟื้นฟูสเตตัสติดลบอัตโนมัติ');
  END IF;

  v_rem := v_def_e + v_def_k + v_def_h + v_def_c;
  RETURN jsonb_build_object(
    'status', 'success',
    'needed', true,
    'fully_healed', (v_rem = 0),
    'pts_used', v_pts_used,
    'money_paid', v_money_paid,
    'remaining_deficit', v_rem
  );
END;
$$;

-- 6. RPC: สมัคร / เลื่อนขั้นสายอาชีพ (หักพลังงานเพิ่มขึ้นตามระดับขั้นอาชีพ!)
CREATE OR REPLACE FUNCTION public.rpc_career_action(
  p_type TEXT,
  p_career_code TEXT,
  p_pension_pct INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_job public.careers%ROWTYPE;
  v_tier INTEGER := 1;
  v_energy_cost INTEGER := 5;
  v_final_chance NUMERIC;
  v_roll NUMERIC;
  v_success BOOLEAN := TRUE;
  v_pension_deduct NUMERIC := 0;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_job FROM public.careers WHERE code = p_career_code;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบข้อมูลอาชีพนี้'); END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;

  -- ดึงระดับขั้นจากตัวเลขท้ายรหัสอาชีพ เช่น TECH02 -> ขั้น 2
  v_tier := COALESCE(NULLIF(regexp_replace(v_job.code, '\D', '', 'g'), '')::INTEGER, 1);
  -- การใช้พลังงานเพิ่มขึ้นเรื่อยๆ ตามระดับขั้น: ขั้น 1 = 5, ขั้น 2 = 8, ขั้น 3 = 12, ขั้น 4+ = 16
  v_energy_cost := CASE
    WHEN v_tier <= 1 THEN 5
    WHEN v_tier = 2 THEN 8
    WHEN v_tier = 3 THEN 12
    ELSE 12 + ((v_tier - 3) * 4)
  END;

  IF v_stu.knowledge < v_job.req_knowledge OR v_stu.credit < v_job.req_credit OR v_stu.cash < v_job.req_money THEN
    RETURN jsonb_build_object('status','error','message','คุณสมบัติ (ความรู้/เครดิต/เงินสด) ไม่ถึงเกณฑ์');
  END IF;

  IF v_stu.energy < v_energy_cost THEN
    RETURN jsonb_build_object('status','error','message', format('พลังงานไม่เพียงพอ (ต้องใช้ %s พลังงาน)', v_energy_cost));
  END IF;

  IF p_type = 'upgrade' THEN
    v_final_chance := ROUND(LEAST(95.00, v_job.upgrade_chance + LEAST(25.00, GREATEST(0, v_stu.luck) * 0.2))::NUMERIC, 2);
    v_roll := ROUND((random() * 100)::NUMERIC, 2);
    v_success := (v_roll <= v_final_chance);
  ELSE
    v_final_chance := 100.00;
    v_roll := 0.00;
    v_success := TRUE;
  END IF;

  IF v_success AND (v_job.bonus_type LIKE '%บำนาญ%' OR v_job.bonus_type LIKE '%กองทุน%') AND v_job.bonus_type NOT LIKE '%ไม่มี%' THEN
    v_pension_deduct := ROUND((v_job.salary * LEAST(30, GREATEST(3, p_pension_pct))) / 100.0, 2);
  END IF;

  -- หักเงินลงทุน + หักพลังงาน
  UPDATE public.student_rpg_stats
  SET cash = cash - v_job.req_money,
      energy = energy - v_energy_cost,
      career_code = CASE WHEN v_success THEN v_job.code ELSE career_code END,
      career_name = CASE WHEN v_success THEN v_job.name ELSE career_name END,
      salary = CASE WHEN v_success THEN v_job.salary ELSE salary END,
      expenses = CASE WHEN v_success THEN v_job.tax_money ELSE expenses END,
      deduct_pension = CASE WHEN v_success THEN -ABS(v_pension_deduct) ELSE deduct_pension END,
      updated_at = NOW()
  WHERE user_id = v_uid;

  IF v_job.req_money > 0 THEN
    INSERT INTO public.activity_logs (user_id, category, amount, detail)
    VALUES (v_uid, 'การเงิน', -v_job.req_money, CASE WHEN p_type='upgrade' THEN 'ค่าดำเนินการเลื่อนขั้น: '||v_job.name ELSE 'สมัครอาชีพ: '||v_job.name END);
  END IF;

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'พลังงาน', -v_energy_cost, format('ดำเนินการสายอาชีพขั้น %s: %s', v_tier, v_job.name));

  RETURN jsonb_build_object(
    'status', 'success',
    'success', v_success,
    'energy_used', v_energy_cost,
    'final_chance', v_final_chance,
    'roll', v_roll,
    'pension_deduct', v_pension_deduct,
    'job', to_jsonb(v_job),
    'message', CASE WHEN v_success THEN 'ยินดีด้วย! คุณได้รับตำแหน่ง ' || v_job.name ELSE 'เสียใจด้วย! การเลื่อนขั้นไม่สำเร็จ' END
  );
END;
$$;

-- 7. RPC: ธนาคาร (ฝาก / ถอน - ฝากประจำแบบเดียวทั้งหมด ไม่มี 10/15/20 และใช้พลังงานอย่างเหมาะสม)
CREATE OR REPLACE FUNCTION public.rpc_bank_transaction(
  p_action TEXT, -- 'deposit' | 'withdraw'
  p_type TEXT,   -- 'saving' | 'fixed'
  p_amount NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_week INTEGER;
  v_energy_cost INTEGER := 1;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RETURN jsonb_build_object('status','error','message','จำนวนเงินไม่ถูกต้อง'); END IF;

  SELECT current_week INTO v_week FROM public.system_settings WHERE id = 1;
  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;

  IF v_stu.energy < v_energy_cost THEN
    RETURN jsonb_build_object('status','error','message','พลังงานไม่เพียงพอ (ต้องใช้ 1 พลังงาน)');
  END IF;

  IF p_action = 'deposit' THEN
    IF v_stu.cash < p_amount THEN RETURN jsonb_build_object('status','error','message','เงินสดไม่เพียงพอ'); END IF;

    IF p_type = 'saving' THEN
      UPDATE public.student_rpg_stats SET cash = cash - p_amount, bank_saving = bank_saving + p_amount, energy = energy - v_energy_cost, updated_at = NOW() WHERE user_id = v_uid;
      INSERT INTO public.bank_transactions (user_id, tx_type, amount, detail) VALUES (v_uid, 'ฝากออมทรัพย์', p_amount, 'ฝากเข้าบัญชีออมทรัพย์');
    ELSE
      -- ฝากประจำแบบเดียว (เก็บสะสมใน bank_fixed และตั้งเป็นยอดหักออมอัตโนมัติรายสัปดาห์)
      UPDATE public.student_rpg_stats SET cash = cash - p_amount, bank_fixed = bank_fixed + p_amount, deduct_fixed = -ABS(p_amount), energy = energy - v_energy_cost, updated_at = NOW() WHERE user_id = v_uid;
      INSERT INTO public.bank_transactions (user_id, tx_type, amount, detail) VALUES (v_uid, 'ฝากประจำ', p_amount, 'ฝากประจำ (และตั้งยอดหักอัตโนมัติรายสัปดาห์)');
    END IF;
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', -p_amount, 'ฝากเงินธนาคาร (' || p_type || ')');

  ELSIF p_action = 'withdraw' THEN
    IF p_type = 'saving' THEN
      IF v_stu.bank_saving < p_amount THEN RETURN jsonb_build_object('status','error','message','ยอดเงินออมทรัพย์ไม่เพียงพอ'); END IF;
      UPDATE public.student_rpg_stats SET cash = cash + p_amount, bank_saving = bank_saving - p_amount, energy = energy - v_energy_cost, updated_at = NOW() WHERE user_id = v_uid;
      INSERT INTO public.bank_transactions (user_id, tx_type, amount, detail) VALUES (v_uid, 'ถอนออมทรัพย์', -p_amount, 'ถอนเงินออมทรัพย์');
    ELSE
      -- กฎฝากประจำแบบเดียว: ถอนได้เมื่อสัปดาห์ที่ 12 เป็นต้นไป (ป้องกันถอนก่อนครบสัญญา)
      IF v_week < 12 THEN
        RETURN jsonb_build_object('status','error','message', format('บัญชีฝากประจำจะปลดล็อกให้ถอนได้ในสัปดาห์ที่ 12 (ปัจจุบันสัปดาห์ที่ %s)', v_week));
      END IF;
      IF v_stu.bank_fixed < p_amount THEN RETURN jsonb_build_object('status','error','message','ยอดเงินฝากประจำไม่เพียงพอ'); END IF;
      UPDATE public.student_rpg_stats SET cash = cash + p_amount, bank_fixed = bank_fixed - p_amount, energy = energy - v_energy_cost, updated_at = NOW() WHERE user_id = v_uid;
      INSERT INTO public.bank_transactions (user_id, tx_type, amount, detail) VALUES (v_uid, 'ถอนประจำ', -p_amount, 'ถอนเงินฝากประจำ');
    END IF;
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', p_amount, 'ถอนเงินธนาคาร (' || p_type || ')');
  ELSE
    RETURN jsonb_build_object('status','error','message','ประเภทรายการไม่ถูกต้อง');
  END IF;

  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -v_energy_cost, 'ทำธุรกรรมธนาคาร');
  RETURN jsonb_build_object('status','success','message','ทำรายการธนาคารสำเร็จ!');
END;
$$;

-- 8. RPC: โอนเงินให้เพื่อน/ครู (ค่าธรรมเนียม 2% เข้ากองทุน + ใช้ 2 พลังงาน)
CREATE OR REPLACE FUNCTION public.rpc_transfer_money(
  p_receiver_id UUID, -- NULL หากโอนให้กองทุนกลางครู
  p_amount NUMERIC,
  p_source TEXT       -- 'cash' | 'saving'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_sender public.student_rpg_stats%ROWTYPE;
  v_rec_name TEXT := 'กองทุนห้องเรียน (ครูผู้สอน)';
  v_fee NUMERIC;
  v_total NUMERIC;
  v_energy_cost INTEGER := 2;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RETURN jsonb_build_object('status','error','message','จำนวนเงินไม่ถูกต้อง'); END IF;
  IF p_receiver_id = v_uid THEN RETURN jsonb_build_object('status','error','message','ไม่สามารถโอนเงินให้ตนเองได้'); END IF;

  v_fee := CEIL(p_amount * 0.02);
  v_total := p_amount + v_fee;

  SELECT * INTO v_sender FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_sender.energy < v_energy_cost THEN
    RETURN jsonb_build_object('status','error','message','พลังงานไม่เพียงพอ (ต้องใช้ 2 พลังงาน)');
  END IF;

  IF p_source = 'cash' THEN
    IF v_sender.cash < v_total THEN RETURN jsonb_build_object('status','error','message','เงินสดไม่พอรวมค่าธรรมเนียม'); END IF;
    UPDATE public.student_rpg_stats SET cash = cash - v_total, energy = energy - v_energy_cost, updated_at = NOW() WHERE user_id = v_uid;
  ELSIF p_source = 'saving' THEN
    IF v_sender.bank_saving < v_total THEN RETURN jsonb_build_object('status','error','message','เงินฝากออมทรัพย์ไม่พอรวมค่าธรรมเนียม'); END IF;
    UPDATE public.student_rpg_stats SET bank_saving = bank_saving - v_total, energy = energy - v_energy_cost, updated_at = NOW() WHERE user_id = v_uid;
    INSERT INTO public.bank_transactions (user_id, tx_type, amount, detail) VALUES (v_uid, 'โอนออก', -v_total, 'โอนเงินจากออมทรัพย์ (รวมค่าธรรมเนียม)');
  ELSE
    RETURN jsonb_build_object('status','error','message','บัญชีต้นทางไม่ถูกต้อง');
  END IF;

  IF p_receiver_id IS NOT NULL THEN
    SELECT full_name INTO v_rec_name FROM public.profiles WHERE id = p_receiver_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบผู้รับโอน'); END IF;

    IF p_source = 'cash' THEN
      UPDATE public.student_rpg_stats SET cash = cash + p_amount, updated_at = NOW() WHERE user_id = p_receiver_id;
    ELSE
      UPDATE public.student_rpg_stats SET bank_saving = bank_saving + p_amount, updated_at = NOW() WHERE user_id = p_receiver_id;
      INSERT INTO public.bank_transactions (user_id, tx_type, amount, detail) VALUES (p_receiver_id, 'รับโอน', p_amount, 'รับเงินโอนเข้าบัญชีออมทรัพย์');
    END IF;
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (p_receiver_id, 'การเงิน', p_amount, 'รับเงินโอนจากเพื่อน');
  END IF;

  -- นำค่าธรรมเนียม 2% เข้ากองทุนสวัสดิการห้องเรียน
  UPDATE public.system_settings SET welfare_fund = welfare_fund + v_fee, updated_at = NOW() WHERE id = 1;
  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', -v_total, 'โอนเงินให้: ' || v_rec_name || ' (ค่าธรรมเนียม ฿' || v_fee || ')');
  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -v_energy_cost, 'โอนเงินให้: ' || v_rec_name);

  RETURN jsonb_build_object('status','success','message', format('โอนเงิน ฿%s สำเร็จ (หักรวมค่าธรรมเนียม ฿%s)', p_amount, v_total));
END;
$$;

-- 9. RPC: กู้เงิน, ผู้ค้ำประกัน, และชำระหนี้
CREATE OR REPLACE FUNCTION public.rpc_request_loan(p_guarantor_id UUID, p_amount NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_ref TEXT;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_amount <= 0 OR p_guarantor_id IS NULL OR p_guarantor_id = v_uid THEN
    RETURN jsonb_build_object('status','error','message','ข้อมูลผู้ค้ำหรือจำนวนเงินไม่ถูกต้อง');
  END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.energy < 3 THEN RETURN jsonb_build_object('status','error','message','พลังงานไม่พอ (ต้องใช้ 3 พลังงาน)'); END IF;

  v_ref := 'LN-' || upper(substr(md5(random()::text), 1, 6));
  UPDATE public.student_rpg_stats SET energy = energy - 3, updated_at = NOW() WHERE user_id = v_uid;

  INSERT INTO public.loans (ref_code, borrower_id, guarantor_id, amount, status)
  VALUES (v_ref, v_uid, p_guarantor_id, p_amount, 'รอผู้ค้ำอนุมัติ');

  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -3, 'ยื่นเรื่องขอกู้เงิน ' || v_ref);
  RETURN jsonb_build_object('status','success','message','ส่งคำขอกู้ ' || v_ref || ' เรียบร้อย กรุณารอผู้ค้ำอนุมัติ');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_guarantor_loan_action(p_loan_id UUID, p_approve BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  UPDATE public.loans
  SET status = CASE WHEN p_approve THEN 'รอธนาคารอนุมัติ' ELSE 'ผู้ค้ำไม่อนุมัติ' END
  WHERE id = p_loan_id AND guarantor_id = v_uid AND status = 'รอผู้ค้ำอนุมัติ';

  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบคำขอค้ำประกันนี้'); END IF;
  RETURN jsonb_build_object('status','success','message', CASE WHEN p_approve THEN 'อนุมัติค้ำประกันแล้ว รอครูตรวจสอบ' ELSE 'ปฏิเสธคำขอค้ำประกันแล้ว' END);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_pay_debt(p_amount NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_pay NUMERIC;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RETURN jsonb_build_object('status','error','message','จำนวนเงินไม่ถูกต้อง'); END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.debt <= 0 THEN RETURN jsonb_build_object('status','error','message','คุณไม่มีหนี้สินค้างชำระ'); END IF;
  IF v_stu.cash < p_amount THEN RETURN jsonb_build_object('status','error','message','เงินสดไม่เพียงพอ'); END IF;

  v_pay := LEAST(p_amount, v_stu.debt);
  UPDATE public.student_rpg_stats
  SET cash = cash - v_pay,
      debt = debt - v_pay,
      energy = energy - 1,
      updated_at = NOW()
  WHERE user_id = v_uid;

  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', -v_pay, 'ชำระหนี้ธนาคาร');
  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -1, 'ทำรายการชำระหนี้');
  RETURN jsonb_build_object('status','success','message', format('ชำระหนี้จำนวน ฿%s สำเร็จ', v_pay));
END;
$$;

-- 10. RPC: ซื้อ-ขายหุ้น 8 ตัว (คำนวณต้นทุนเฉลี่ย + ภาษีกำไร 5% เข้ากองทุน + 2 พลังงาน)
CREATE OR REPLACE FUNCTION public.rpc_trade_stock(
  p_symbol TEXT,
  p_action TEXT, -- 'buy' | 'sell'
  p_shares NUMERIC DEFAULT 0,
  p_money NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_stk public.stocks%ROWTYPE;
  v_hold public.student_stock_holdings%ROWTYPE;
  v_shares NUMERIC;
  v_money NUMERIC;
  v_avg_cost NUMERIC := 0;
  v_profit NUMERIC := 0;
  v_tax NUMERIC := 0;
  v_net_cash NUMERIC := 0;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_stk FROM public.stocks WHERE symbol = p_symbol FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบสินทรัพย์นี้ในตลาด'); END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.energy < 2 THEN RETURN jsonb_build_object('status','error','message','พลังงานไม่พอ (ต้องใช้ 2 พลังงาน)'); END IF;

  IF p_action = 'buy' THEN
    IF p_shares > 0 THEN
      v_shares := ROUND(p_shares, 6);
      v_money := ROUND(v_shares * v_stk.current_price, 2);
    ELSIF p_money > 0 THEN
      v_money := ROUND(p_money, 2);
      v_shares := ROUND(v_money / v_stk.current_price, 6);
    ELSE
      RETURN jsonb_build_object('status','error','message','ระบุจำนวนไม่ถูกต้อง');
    END IF;

    IF v_money <= 0 OR v_shares <= 0 THEN RETURN jsonb_build_object('status','error','message','ยอดซื้อต้องมากกว่า 0'); END IF;
    IF v_stu.cash < v_money THEN RETURN jsonb_build_object('status','error','message','เงินสดไม่เพียงพอ'); END IF;

    INSERT INTO public.student_stock_holdings (user_id, symbol, shares, principal)
    VALUES (v_uid, p_symbol, v_shares, v_money)
    ON CONFLICT (user_id, symbol) DO UPDATE
    SET shares = student_stock_holdings.shares + EXCLUDED.shares,
        principal = student_stock_holdings.principal + EXCLUDED.principal;

    UPDATE public.student_rpg_stats SET cash = cash - v_money, energy = energy - 2, updated_at = NOW() WHERE user_id = v_uid;
    PERFORM public.recalculate_all_invest_values();

    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', -v_money, format('ซื้อหุ้น %s (%s หน่วย)', v_stk.name, v_shares));
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -2, 'เทรดซื้อหุ้น ' || p_symbol);

    RETURN jsonb_build_object('status','success','message', format('ซื้อ %s จำนวน %s หน่วย สำเร็จ!', v_stk.name, v_shares));

  ELSIF p_action = 'sell' THEN
    SELECT * INTO v_hold FROM public.student_stock_holdings WHERE user_id = v_uid AND symbol = p_symbol FOR UPDATE;
    IF NOT FOUND OR v_hold.shares < p_shares OR p_shares <= 0 THEN
      RETURN jsonb_build_object('status','error','message','จำนวนหน่วยลงทุนไม่พอขาย');
    END IF;

    v_shares := ROUND(p_shares, 6);
    v_money := ROUND(v_shares * v_stk.current_price, 2);
    v_avg_cost := CASE WHEN v_hold.shares > 0 THEN v_hold.principal / v_hold.shares ELSE 0 END;
    v_profit := v_money - (v_shares * v_avg_cost);

    IF v_profit > 0 THEN
      v_tax := ROUND(v_profit * 0.05, 2);
      UPDATE public.system_settings SET welfare_fund = welfare_fund + v_tax, updated_at = NOW() WHERE id = 1;
    END IF;
    v_net_cash := v_money - v_tax;

    UPDATE public.student_stock_holdings
    SET shares = CASE WHEN (shares - v_shares) <= 0.0001 THEN 0 ELSE shares - v_shares END,
        principal = CASE WHEN (shares - v_shares) <= 0.0001 THEN 0 ELSE GREATEST(0, principal - (v_shares * v_avg_cost)) END
    WHERE user_id = v_uid AND symbol = p_symbol;

    UPDATE public.student_rpg_stats SET cash = cash + v_net_cash, energy = energy - 2, updated_at = NOW() WHERE user_id = v_uid;
    PERFORM public.recalculate_all_invest_values();

    INSERT INTO public.activity_logs (user_id, category, amount, detail)
    VALUES (v_uid, 'การเงิน', v_net_cash, format('ขายหุ้น %s (%s หน่วย)%s', v_stk.name, v_shares, CASE WHEN v_tax > 0 THEN ' หักภาษีกำไร 5%' ELSE '' END));
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -2, 'เทรดขายหุ้น ' || p_symbol);

    RETURN jsonb_build_object('status','success','message', CASE WHEN v_tax > 0 THEN format('ขายสำเร็จ! รับเงินสุทธิ ฿%s (หักภาษีกำไร 5%% = ฿%s)', v_net_cash, v_tax) ELSE format('ขายสำเร็จ! รับเงิน ฿%s', v_net_cash) END);
  END IF;

  RETURN jsonb_build_object('status','error','message','คำสั่งไม่ถูกต้อง');
END;
$$;

-- 11. RPC: สุ่มปรับราคาหุ้น 8 ตัว (อัตโนมัติทุกวันพุธ & วันอาทิตย์ หรือครูกดสุ่มเอง)
CREATE OR REPLACE FUNCTION public.rpc_randomize_stocks(p_manual BOOLEAN DEFAULT FALSE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now_th TIMESTAMP := NOW() AT TIME ZONE 'Asia/Bangkok';
  v_dow INTEGER := EXTRACT(DOW FROM v_now_th); -- 0=อาทิตย์, 3=พุธ
  v_last_th DATE;
  v_rec RECORD;
  v_pct NUMERIC;
  v_new_price NUMERIC;
BEGIN
  IF p_manual AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('status','error','message','เฉพาะครูผู้สอนเท่านั้นที่กดสุ่มด้วยตนเองได้');
  END IF;

  -- ป้องกันการทำงานซ้ำซ้อนพร้อมกัน
  PERFORM pg_advisory_xact_lock(9001);

  IF NOT p_manual THEN
    IF v_dow NOT IN (0, 3) THEN
      RETURN jsonb_build_object('status','skipped','message','ยังไม่ใช่วันพุธหรือวันอาทิตย์');
    END IF;
    SELECT (last_stock_update AT TIME ZONE 'Asia/Bangkok')::DATE INTO v_last_th FROM public.system_settings WHERE id = 1;
    IF v_last_th IS NOT NULL AND v_last_th = v_now_th::DATE THEN
      RETURN jsonb_build_object('status','skipped','message','สุ่มราคาหุ้นของวันนี้ไปแล้ว');
    END IF;
  END IF;

  FOR v_rec IN SELECT * FROM public.stocks LOOP
    v_pct := v_rec.volatility_min + (random() * (v_rec.volatility_max - v_rec.volatility_min));
    v_new_price := GREATEST(5.00, ROUND(v_rec.current_price * (1 + v_pct / 100.0), 2));

    UPDATE public.stocks
    SET prev_price = current_price,
        current_price = v_new_price,
        updated_at = NOW()
    WHERE symbol = v_rec.symbol;

    INSERT INTO public.stock_price_history (symbol, price) VALUES (v_rec.symbol, v_new_price);
  END LOOP;

  UPDATE public.system_settings SET last_stock_update = NOW(), updated_at = NOW() WHERE id = 1;
  PERFORM public.recalculate_all_invest_values();

  RETURN jsonb_build_object('status','success','message','ปรับราคาตลาดหุ้นทั้ง 8 ตัวเรียบร้อยแล้ว!');
END;
$$;

-- 12. RPC: ซื้อ-ขายธุรกิจส่วนตัว (รองรับระบุจำนวนสาขา p_qty: ซื้อ 3 พลังงาน/สาขา, เซ้งคืน 80% 1 พลังงาน/สาขา)
DROP FUNCTION IF EXISTS public.rpc_trade_business(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_trade_business(TEXT, TEXT, INTEGER);

CREATE OR REPLACE FUNCTION public.rpc_trade_business(
  p_code TEXT,
  p_action TEXT,
  p_qty INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_biz public.businesses%ROWTYPE;
  v_owned INTEGER := 0;
  v_qty INTEGER := GREATEST(1, COALESCE(p_qty, 1));
  v_total_price NUMERIC;
  v_sell_price NUMERIC;
  v_energy_cost INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_qty IS NULL OR p_qty < 1 THEN RETURN jsonb_build_object('status','error','message','จำนวนสาขาต้องมากกว่า 0'); END IF;

  SELECT * INTO v_biz FROM public.businesses WHERE code = p_code;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบข้อมูลธุรกิจ'); END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  SELECT COALESCE(branches, 0) INTO v_owned FROM public.student_businesses WHERE user_id = v_uid AND business_code = p_code;

  IF p_action = 'buy' THEN
    v_energy_cost := 3 * v_qty;
    v_total_price := v_biz.price * v_qty;
    IF v_stu.energy < v_energy_cost THEN
      RETURN jsonb_build_object('status','error','message', format('พลังงานไม่พอ (ต้องใช้ %s พลังงาน)', v_energy_cost));
    END IF;
    IF (v_owned + v_qty) > v_biz.max_branches THEN
      RETURN jsonb_build_object('status','error','message', format('เกินโควต้า (ลงทุนได้อีก %s สาขา)', GREATEST(0, v_biz.max_branches - v_owned)));
    END IF;
    IF v_stu.cash < v_total_price THEN
      RETURN jsonb_build_object('status','error','message','เงินสดไม่เพียงพอ');
    END IF;

    INSERT INTO public.student_businesses (user_id, business_code, branches)
    VALUES (v_uid, p_code, v_qty)
    ON CONFLICT (user_id, business_code) DO UPDATE SET branches = student_businesses.branches + v_qty;

    UPDATE public.student_rpg_stats SET cash = cash - v_total_price, energy = energy - v_energy_cost, updated_at = NOW() WHERE user_id = v_uid;
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', -v_total_price, format('ลงทุนธุรกิจ: %s x%s สาขา', v_biz.name, v_qty));
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -v_energy_cost, format('ลงทุนธุรกิจ %s x%s สาขา', v_biz.name, v_qty));

    RETURN jsonb_build_object('status','success','message', format('เป็นเจ้าของ %s จำนวน %s สาขา สำเร็จ!', v_biz.name, v_qty));

  ELSIF p_action = 'sell' THEN
    v_energy_cost := 1 * v_qty;
    IF v_stu.energy < v_energy_cost THEN
      RETURN jsonb_build_object('status','error','message', format('พลังงานไม่พอ (ต้องใช้ %s พลังงาน)', v_energy_cost));
    END IF;
    IF v_owned < v_qty THEN
      RETURN jsonb_build_object('status','error','message', format('คุณมีสาขาของธุรกิจนี้เพียง %s สาขา', v_owned));
    END IF;

    v_sell_price := FLOOR(v_biz.price * 0.80) * v_qty;
    UPDATE public.student_businesses SET branches = branches - v_qty WHERE user_id = v_uid AND business_code = p_code;
    UPDATE public.student_rpg_stats SET cash = cash + v_sell_price, energy = energy - v_energy_cost, updated_at = NOW() WHERE user_id = v_uid;

    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', v_sell_price, format('เซ้งธุรกิจ %s สาขา: %s', v_qty, v_biz.name));
    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -v_energy_cost, format('เซ้งธุรกิจ %s x%s สาขา', v_biz.name, v_qty));

    RETURN jsonb_build_object('status','success','message', format('เซ้ง %s สาขาสำเร็จ ได้รับเงินคืน ฿%s', v_qty, v_sell_price));
  END IF;

  RETURN jsonb_build_object('status','error','message','คำสั่งไม่ถูกต้อง');
END;
$$;

-- 13. RPC: ร้านค้าสหกรณ์ (ตรวจเงินและโควต้าบน Server 100%)
CREATE OR REPLACE FUNCTION public.rpc_buy_shop_item(p_code TEXT, p_qty INTEGER DEFAULT 1)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_item public.shop_items%ROWTYPE;
  v_bought INTEGER := 0;
  v_total NUMERIC;
  v_base_chance NUMERIC;
  v_final_chance NUMERIC;
  v_luck_win BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_qty <= 0 THEN RETURN jsonb_build_object('status','error','message','จำนวนไม่ถูกต้อง'); END IF;

  SELECT * INTO v_item FROM public.shop_items WHERE code = p_code AND is_open = TRUE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบสินค้านี้ หรือปิดจำหน่ายแล้ว'); END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  SELECT COALESCE(SUM(qty), 0) INTO v_bought FROM public.shop_purchases WHERE user_id = v_uid AND item_code = p_code;

  IF (v_bought + p_qty) > v_item.max_qty THEN
    RETURN jsonb_build_object('status','error','message', format('เกินโควต้า (ซื้อได้อีก %s ชิ้น)', GREATEST(0, v_item.max_qty - v_bought)));
  END IF;

  v_total := v_item.price * p_qty;
  IF v_stu.cash < v_total THEN RETURN jsonb_build_object('status','error','message','เงินสดไม่เพียงพอ'); END IF;

  INSERT INTO public.shop_purchases (user_id, item_code, qty) VALUES (v_uid, p_code, p_qty);

  IF v_item.special_effect LIKE 'โชค%' THEN
    v_base_chance := COALESCE(NULLIF(regexp_replace(v_item.special_effect, '\D', '', 'g'), '')::NUMERIC, 20);
    v_final_chance := LEAST(100, v_base_chance + (v_stu.luck / 2.0));
    v_luck_win := (random() * 100) <= v_final_chance;

    UPDATE public.student_rpg_stats
    SET cash = cash - v_total,
        luck = luck + CASE WHEN v_luck_win THEN p_qty ELSE 0 END,
        updated_at = NOW()
    WHERE user_id = v_uid;

    INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', -v_total, 'ซื้อไอเท็มเสี่ยงดวง: ' || v_item.name);
    IF v_luck_win THEN
      INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'สเตตัส', p_qty, 'ได้รับโชคจาก ' || v_item.name);
    END IF;

    RETURN jsonb_build_object('status','success','is_luck_item',true,'luck_win',v_luck_win,'chance',v_final_chance,
      'message', CASE WHEN v_luck_win THEN format('ยินดีด้วย! คุณได้รับ โชค +%s', p_qty) ELSE 'เสียใจด้วย! รอบนี้ไม่ได้รับโชค' END);
  END IF;

  UPDATE public.student_rpg_stats
  SET cash = cash - v_total,
      energy = energy + (v_item.stat_energy * p_qty),
      knowledge = knowledge + (v_item.stat_knowledge * p_qty),
      happiness = happiness + (v_item.stat_happiness * p_qty),
      credit = credit + (v_item.stat_credit * p_qty),
      updated_at = NOW()
  WHERE user_id = v_uid;

  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', -v_total, format('ซื้อสินค้าสหกรณ์: %s x%s', v_item.name, p_qty));
  RETURN jsonb_build_object('status','success','is_luck_item',false,'message', format('ซื้อ %s x%s สำเร็จ! (฿%s)', v_item.name, p_qty, v_total));
END;
$$;

-- 14. RPC: สุ่มไพ่โชคชะตารายสัปดาห์ & ซื้อหวย
CREATE OR REPLACE FUNCTION public.rpc_draw_fate_card()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_card public.fate_cards%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.fate_status = 'สุ่มแล้ว' THEN
    RETURN jsonb_build_object('status','error','message','คุณได้เปิดไพ่โชคชะตาของสัปดาห์นี้ไปแล้ว');
  END IF;

  SELECT * INTO v_card FROM public.fate_cards ORDER BY random() LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ยังไม่มีการ์ดเสี่ยงดวงในระบบ (ให้ครูนำเข้า CSV ก่อน)'); END IF;

  UPDATE public.student_rpg_stats
  SET fate_status = 'สุ่มแล้ว',
      cash = cash + v_card.money,
      energy = energy + v_card.energy,
      knowledge = knowledge + v_card.knowledge,
      happiness = happiness + v_card.happiness,
      credit = credit + v_card.credit,
      luck = luck + v_card.luck,
      updated_at = NOW()
  WHERE user_id = v_uid;

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'ระบบ', v_card.money, 'เปิดไพ่โชคชะตา: ' || v_card.name);

  RETURN jsonb_build_object('status','success','card', to_jsonb(v_card));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_buy_lotto_cart(p_items JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_item JSONB;
  v_qty INTEGER;
  v_total_qty INTEGER := 0;
  v_total_cost NUMERIC := 0;
  v_energy_cost INTEGER := 1;
  v_period_ok BOOLEAN;
  i INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE((v_item->>'qty')::INTEGER, 1);
    IF v_qty < 1 OR length(COALESCE(v_item->>'number','')) <> 6 THEN
      RETURN jsonb_build_object('status','error','message','เลขสลากต้องมี 6 หลัก');
    END IF;
    SELECT EXISTS(SELECT 1 FROM public.lotto_periods WHERE period_code = v_item->>'period' AND status = 'เปิดขาย') INTO v_period_ok;
    IF NOT v_period_ok THEN
      RETURN jsonb_build_object('status','error','message','งวดสลากปิดขายแล้ว');
    END IF;
    v_total_qty := v_total_qty + v_qty;
  END LOOP;

  IF v_total_qty <= 0 THEN RETURN jsonb_build_object('status','error','message','ตะกร้าว่างเปล่า'); END IF;
  v_total_cost := v_total_qty * 2500;
  v_energy_cost := CASE WHEN v_total_qty > 3 THEN 3 ELSE 1 END;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.cash < v_total_cost THEN RETURN jsonb_build_object('status','error','message','เงินสดไม่เพียงพอ'); END IF;
  IF v_stu.energy < v_energy_cost THEN RETURN jsonb_build_object('status','error','message', format('พลังงานไม่พอ (ใช้ %s พลังงาน)', v_energy_cost)); END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'qty')::INTEGER;
    FOR i IN 1..v_qty LOOP
      INSERT INTO public.lotto_tickets (user_id, period_code, ticket_number) VALUES (v_uid, v_item->>'period', v_item->>'number');
    END LOOP;
  END LOOP;

  UPDATE public.student_rpg_stats SET cash = cash - v_total_cost, energy = energy - v_energy_cost, updated_at = NOW() WHERE user_id = v_uid;
  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', -v_total_cost, format('ซื้อสลากกินแบ่ง %s ใบ', v_total_qty));
  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -v_energy_cost, format('ซื้อสลากกินแบ่ง %s ใบ', v_total_qty));

  RETURN jsonb_build_object('status','success','message', format('ซื้อสลากสำเร็จ %s ใบ (฿%s)', v_total_qty, v_total_cost));
END;
$$;

-- 15. RPC: เช็คอินรายวัน 30 วัน (รางวัลโฉมใหม่สมดุลเข้ากับระบบ)
CREATE OR REPLACE FUNCTION public.rpc_daily_checkin()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_chk public.daily_checkins%ROWTYPE;
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Bangkok')::DATE;
  v_next_day INTEGER;
  v_cash NUMERIC := 0;
  v_e INTEGER := 0; v_k INTEGER := 0; v_h INTEGER := 0; v_c INTEGER := 0; v_l INTEGER := 0;
  v_pts INTEGER := 0;
  v_reward_text TEXT;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  INSERT INTO public.daily_checkins (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_chk FROM public.daily_checkins WHERE user_id = v_uid FOR UPDATE;

  IF v_chk.last_checkin_date = v_today THEN
    RETURN jsonb_build_object('status','error','message','วันนี้คุณรับรางวัลเช็คอินไปแล้ว กลับมาใหม่พรุ่งนี้นะ!');
  END IF;

  v_next_day := CASE WHEN v_chk.current_day >= 30 THEN 1 ELSE v_chk.current_day + 1 END;

  -- รางวัลเช็คอินปรับปรุงใหม่ (เงินสด + สเตตัส + พอยต์อัปเกรดในวันสำคัญ!)
  IF v_next_day IN (1, 8, 12, 18, 24) THEN v_cash := 800 + (v_next_day * 100); v_reward_text := format('เงินสด ฿%s', v_cash);
  ELSIF v_next_day IN (2, 9, 16, 23) THEN v_e := 3 + (v_next_day / 8); v_reward_text := format('พลังงาน +%s', v_e);
  ELSIF v_next_day IN (3, 11, 19, 26) THEN v_h := 3 + (v_next_day / 9); v_reward_text := format('ความสุข +%s', v_h);
  ELSIF v_next_day IN (4, 13, 21, 28) THEN v_k := 3 + (v_next_day / 9); v_reward_text := format('ความรู้ +%s', v_k);
  ELSIF v_next_day IN (6, 14, 22, 29) THEN v_c := 3 + (v_next_day / 9); v_reward_text := format('ความน่าเชื่อถือ +%s', v_c);
  ELSIF v_next_day IN (7, 17, 27) THEN v_l := 3 + (v_next_day / 10); v_reward_text := format('โชค +%s', v_l);
  ELSIF v_next_day IN (5, 10, 15, 20, 25) THEN v_cash := v_next_day * 250; v_pts := 1; v_reward_text := format('เงินสด ฿%s + พอยต์สเตตัส +1', v_cash);
  ELSIF v_next_day = 30 THEN v_cash := 15000; v_l := 5; v_pts := 3; v_reward_text := 'แจ็กพอตวันที่ 30: เงินสด ฿15,000 + โชค +5 + พอยต์ +3';
  END IF;

  UPDATE public.daily_checkins SET current_day = v_next_day, last_checkin_date = v_today WHERE user_id = v_uid;

  UPDATE public.student_rpg_stats
  SET cash = cash + v_cash,
      energy = energy + v_e,
      knowledge = knowledge + v_k,
      happiness = happiness + v_h,
      credit = credit + v_c,
      luck = luck + v_l,
      available_points = available_points + v_pts,
      updated_at = NOW()
  WHERE user_id = v_uid;

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'ระบบ', v_cash, format('เช็คอินวันที่ %s: ได้รับ %s', v_next_day, v_reward_text));

  RETURN jsonb_build_object('status','success','day',v_next_day,'reward_text',v_reward_text,'message', format('เช็คอินวันที่ %s สำเร็จ! ได้รับ %s', v_next_day, v_reward_text));
END;
$$;

-- 16. RPC: ซื้อคู่มือนักเรียน & สวมใส่ฉายา
CREATE OR REPLACE FUNCTION public.rpc_buy_manual()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.has_manual THEN RETURN jsonb_build_object('status','success','message','คุณมีคู่มืออยู่แล้ว'); END IF;
  IF v_stu.cash < 500 THEN RETURN jsonb_build_object('status','error','message','เงินสดไม่พอ ฿500'); END IF;

  UPDATE public.student_rpg_stats SET cash = cash - 500, has_manual = TRUE, updated_at = NOW() WHERE user_id = v_uid;
  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'ร้านค้า', -500, 'ซื้อคู่มือนักเรียน Dungeon Guide');
  RETURN jsonb_build_object('status','success','message','ปลดล็อกคู่มือ Dungeon Guide สำเร็จ!');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_sync_and_equip_title(p_equip_title TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_score public.academic_scores%ROWTYPE;
  v_unlocked TEXT[];
  v_has_apt BOOLEAN;
  v_biz_count INTEGER;
  v_passed_hw INTEGER;
  v_passed_spec INTEGER;
  v_total_shares NUMERIC;
  v_crypto_shares NUMERIC;
  v_stock_profit NUMERIC;
  v_lotto_cnt INTEGER;
  v_shop_cnt INTEGER;
  v_gua_cnt INTEGER;
  v_tf_sum NUMERIC;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  SELECT * INTO v_score FROM public.academic_scores WHERE user_id = v_uid;

  SELECT ARRAY(SELECT jsonb_array_elements_text(v_stu.unlocked_titles)) INTO v_unlocked;

  -- เช็คฉายาเฉพาะระบบที่เปิดใช้งานใน v1.0.0
  SELECT EXISTS(SELECT 1 FROM public.student_businesses WHERE user_id = v_uid AND business_code = 'BZ10' AND branches > 0) INTO v_has_apt;
  SELECT COALESCE(SUM(branches), 0) INTO v_biz_count FROM public.student_businesses WHERE user_id = v_uid;
  SELECT COUNT(*) INTO v_passed_hw FROM public.assignment_submissions WHERE user_id = v_uid AND is_special = FALSE AND status = 'ผ่านแล้ว';
  SELECT COUNT(*) INTO v_passed_spec FROM public.assignment_submissions WHERE user_id = v_uid AND is_special = TRUE AND status = 'ผ่านแล้ว';
  SELECT COALESCE(SUM(shares), 0) INTO v_total_shares FROM public.student_stock_holdings WHERE user_id = v_uid;
  SELECT COALESCE(SUM(shares), 0) INTO v_crypto_shares FROM public.student_stock_holdings WHERE user_id = v_uid AND symbol = 'CR-PRIM';
  SELECT COALESCE(SUM((h.shares * s.current_price) - h.principal), 0) INTO v_stock_profit
    FROM public.student_stock_holdings h JOIN public.stocks s ON s.symbol = h.symbol WHERE h.user_id = v_uid AND h.shares > 0.0001;
  SELECT COUNT(*) INTO v_lotto_cnt FROM public.lotto_tickets WHERE user_id = v_uid;
  SELECT COALESCE(SUM(qty), 0) INTO v_shop_cnt FROM public.shop_purchases WHERE user_id = v_uid;
  SELECT COUNT(*) INTO v_gua_cnt FROM public.loans WHERE guarantor_id = v_uid;
  SELECT COALESCE(SUM(ABS(amount)), 0) INTO v_tf_sum FROM public.activity_logs WHERE user_id = v_uid AND detail LIKE 'โอนเงินให้:%';

  -- เงื่อนไขฉายาปกติ (คัดกรองแล้ว)
  IF v_stu.net_worth >= 100000 AND NOT ('A01' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A01'); END IF;
  IF v_stu.net_worth >= 1000000 AND NOT ('A02' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A02'); END IF;
  IF v_has_apt AND NOT ('A03' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A03'); END IF;
  IF v_stu.knowledge >= 50 AND NOT ('A04' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A04'); END IF;
  IF v_stu.luck >= 50 AND NOT ('A05' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A05'); END IF;
  IF v_stu.credit >= 50 AND NOT ('A06' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A06'); END IF;
  IF v_stu.happiness >= 50 AND NOT ('A07' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A07'); END IF;
  IF v_stock_profit <= -10000 AND NOT ('A08' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A08'); END IF;
  IF v_stock_profit >= 100000 AND NOT ('A09' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A09'); END IF;
  IF COALESCE(v_score.total_score, 0) >= 80 AND NOT ('A10' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A10'); END IF;
  IF v_stu.knowledge >= 100 AND NOT ('A11' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A11'); END IF;
  IF v_stu.happiness >= 100 AND NOT ('A12' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A12'); END IF;
  IF v_biz_count >= 3 AND NOT ('A14' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A14'); END IF;
  IF v_passed_hw >= 5 AND NOT ('A15' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A15'); END IF;
  IF v_stu.bank_fixed >= 50000 AND NOT ('A16' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A16'); END IF;
  IF COALESCE(NULLIF(regexp_replace(v_stu.career_code, '\D', '', 'g'), '')::INTEGER, 1) >= 2 AND NOT ('A18' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A18'); END IF;
  IF v_stu.net_worth >= 500000 AND NOT ('A19' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'A19'); END IF;

  -- เงื่อนไขฉายาลับและมหาตำนาน (คัดกรองแล้ว)
  IF v_stu.cash <= -50000 AND NOT ('H01' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H01'); END IF;
  IF v_tf_sum >= 50000 AND NOT ('H02' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H02'); END IF;
  IF v_total_shares >= 100 AND NOT ('H03' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H03'); END IF;
  IF v_stu.energy <= -20 AND NOT ('H04' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H04'); END IF;
  IF v_lotto_cnt >= 100 AND NOT ('H05' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H05'); END IF;
  IF v_shop_cnt >= 30 AND NOT ('H06' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H06'); END IF;
  IF v_gua_cnt >= 3 AND NOT ('H07' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H07'); END IF;
  IF v_biz_count >= 10 AND NOT ('H08' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H08'); END IF;
  IF v_passed_spec >= 10 AND NOT ('H09' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H09'); END IF;
  IF v_stu.luck >= 100 AND v_stu.happiness >= 100 AND NOT ('H10' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H10'); END IF;
  IF v_stu.debt >= 1000000 AND NOT ('H13' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H13'); END IF;
  IF v_stu.energy <= 0 AND v_stu.knowledge <= 0 AND v_stu.happiness <= 0 AND v_stu.credit <= 0 AND NOT ('H14' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H14'); END IF;
  IF v_stock_profit <= -30000 AND NOT ('H18' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H18'); END IF;
  IF v_crypto_shares >= 50 AND NOT ('H20' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'H20'); END IF;

  IF v_stu.luck >= 1000 AND NOT ('S01' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'S01'); END IF;
  IF v_stu.energy >= 1000 AND v_stu.knowledge >= 1000 AND v_stu.happiness >= 1000 AND v_stu.credit >= 1000 AND NOT ('S02' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'S02'); END IF;
  IF v_stock_profit >= 10000000 AND NOT ('S06' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'S06'); END IF;
  IF v_stu.net_worth >= 10000000 AND NOT ('S07' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'S07'); END IF;
  IF v_stu.bank_fixed >= 10000000 AND NOT ('S09' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'S09'); END IF;
  IF v_tf_sum >= 1000000 AND NOT ('S11' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'S11'); END IF;
  IF v_lotto_cnt >= 1000 AND NOT ('S12' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'S12'); END IF;
  IF (v_passed_hw + v_passed_spec) >= 100 AND NOT ('S15' = ANY(v_unlocked)) THEN v_unlocked := array_append(v_unlocked, 'S15'); END IF;

  UPDATE public.student_rpg_stats
  SET unlocked_titles = to_jsonb(COALESCE(v_unlocked, ARRAY[]::TEXT[])),
      equipped_title = COALESCE(NULLIF(TRIM(p_equip_title), ''), equipped_title),
      updated_at = NOW()
  WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'status', 'success',
    'unlocked_ids', to_jsonb(COALESCE(v_unlocked, ARRAY[]::TEXT[])),
    'custom_titles', v_stu.custom_titles,
    'equipped', COALESCE(NULLIF(TRIM(p_equip_title), ''), v_stu.equipped_title)
  );
END;
$$;

-- ============================================================================
-- ADMIN RPCs & AUTO WEEKLY SETTLEMENT (ทุกวันศุกร์ 17:00 น.)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_admin_grant_status(
  p_user_ids UUID[],
  p_money NUMERIC DEFAULT 0,
  p_e NUMERIC DEFAULT 0,
  p_k NUMERIC DEFAULT 0,
  p_h NUMERIC DEFAULT 0,
  p_c NUMERIC DEFAULT 0,
  p_l NUMERIC DEFAULT 0,
  p_points INTEGER DEFAULT 0,
  p_detail TEXT DEFAULT 'ครูผู้สอนมอบให้'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;

  FOREACH v_uid IN ARRAY p_user_ids LOOP
    UPDATE public.student_rpg_stats
    SET cash = cash + p_money,
        energy = energy + p_e,
        knowledge = knowledge + p_k,
        happiness = happiness + p_h,
        credit = credit + p_c,
        luck = luck + p_l,
        available_points = available_points + p_points,
        updated_at = NOW()
    WHERE user_id = v_uid;

    IF p_money <> 0 THEN INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'การเงิน', p_money, p_detail); END IF;
    IF p_points <> 0 THEN INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'สเตตัส', p_points, 'รับพอยต์สเตตัส: ' || p_detail); END IF;
    IF (p_e <> 0 OR p_k <> 0 OR p_h <> 0 OR p_c <> 0 OR p_l <> 0) THEN
      INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'สเตตัส', 0, p_detail);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('status','success','message', format('ดำเนินการให้ %s คน สำเร็จ!', array_length(p_user_ids, 1)));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_grant_custom_title(
  p_user_id UUID,
  p_title_name TEXT,
  p_desc TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_title JSONB;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;

  v_new_title := jsonb_build_object(
    'id', 'CUST_' || upper(substr(md5(random()::text), 1, 6)),
    'name', TRIM(p_title_name),
    'desc', COALESCE(NULLIF(TRIM(p_desc), ''), 'ฉายาพิเศษจากครูผู้สอน'),
    'rewardCash', 50000
  );

  UPDATE public.student_rpg_stats
  SET custom_titles = custom_titles || jsonb_build_array(v_new_title),
      updated_at = NOW()
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object('status','success','message','มอบฉายาพิเศษสำเร็จ!');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_process_loan(p_loan_id UUID, p_approve BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_loan public.loans%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;

  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id FOR UPDATE;
  IF NOT FOUND OR v_loan.status <> 'รอธนาคารอนุมัติ' THEN
    RETURN jsonb_build_object('status','error','message','ไม่พบรายการกู้ที่รออนุมัติ');
  END IF;

  UPDATE public.loans SET status = CASE WHEN p_approve THEN 'ธนาคารอนุมัติ' ELSE 'ธนาคารไม่อนุมัติ' END WHERE id = p_loan_id;

  IF p_approve THEN
    UPDATE public.student_rpg_stats
    SET cash = cash + v_loan.amount,
        debt = debt + v_loan.amount,
        updated_at = NOW()
    WHERE user_id = v_loan.borrower_id;

    INSERT INTO public.activity_logs (user_id, category, amount, detail)
    VALUES (v_loan.borrower_id, 'การเงิน', v_loan.amount, 'รับเงินกู้ธนาคาร (' || v_loan.ref_code || ')');
  END IF;

  RETURN jsonb_build_object('status','success','message', CASE WHEN p_approve THEN 'อนุมัติจ่ายเงินกู้แล้ว' ELSE 'ปฏิเสธคำขอกู้แล้ว' END);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_apply_global_event(p_event_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ev public.global_events%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;

  SELECT * INTO v_ev FROM public.global_events WHERE id = p_event_id AND is_used = FALSE FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','เหตุการณ์นี้ถูกใช้ไปแล้วหรือไม่พบข้อมูล'); END IF;

  UPDATE public.global_events SET is_used = TRUE, used_at = NOW() WHERE id = p_event_id;

  UPDATE public.student_rpg_stats r
  SET cash = cash + v_ev.money,
      energy = energy + v_ev.energy,
      knowledge = knowledge + v_ev.knowledge,
      happiness = happiness + v_ev.happiness,
      credit = credit + v_ev.credit,
      luck = luck + v_ev.luck,
      updated_at = NOW()
  FROM public.profiles p
  WHERE r.user_id = p.id AND p.role = 'student';

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  SELECT p.id, 'ระบบ', v_ev.money, 'เหตุการณ์โลก: ' || v_ev.title
  FROM public.profiles p WHERE p.role = 'student';

  RETURN jsonb_build_object('status','success','event', to_jsonb(v_ev));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_distribute_welfare(
  p_money NUMERIC DEFAULT 0,
  p_e NUMERIC DEFAULT 0,
  p_k NUMERIC DEFAULT 0,
  p_h NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;

  UPDATE public.system_settings SET welfare_fund = 0, updated_at = NOW() WHERE id = 1;

  UPDATE public.student_rpg_stats r
  SET cash = cash + p_money,
      energy = energy + p_e,
      knowledge = knowledge + p_k,
      happiness = happiness + p_h,
      updated_at = NOW()
  FROM public.profiles p WHERE r.user_id = p.id AND p.role = 'student';

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  SELECT p.id, 'การเงิน', p_money, 'สวัสดิการกองทุนห้องเรียน' FROM public.profiles p WHERE p.role = 'student';

  RETURN jsonb_build_object('status','success','message','ปลดล็อกและแจกสวัสดิการให้นักเรียนทุกคนเรียบร้อย!');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_grade_submissions(
  p_sub_ids UUID[],
  p_is_pass BOOLEAN,
  p_comment TEXT,
  p_points INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub public.assignment_submissions%ROWTYPE;
  v_id UUID;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;

  FOREACH v_id IN ARRAY p_sub_ids LOOP
    SELECT * INTO v_sub FROM public.assignment_submissions WHERE id = v_id FOR UPDATE;
    IF FOUND AND v_sub.status = 'รอตรวจ' THEN
      UPDATE public.assignment_submissions
      SET status = CASE WHEN p_is_pass THEN 'ผ่านแล้ว' ELSE 'ส่งใหม่' END,
          comment = COALESCE(p_comment, ''),
          points_awarded = CASE WHEN p_is_pass AND v_sub.is_special THEN GREATEST(0, p_points) ELSE 0 END
      WHERE id = v_id;

      IF p_is_pass AND v_sub.is_special AND p_points > 0 THEN
        UPDATE public.student_rpg_stats SET available_points = available_points + p_points, updated_at = NOW() WHERE user_id = v_sub.user_id;
        INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_sub.user_id, 'สเตตัส', p_points, 'ผ่านงานพิเศษ (+' || p_points || ' พอยต์)');
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('status','success','message','บันทึกผลการตรวจเรียบร้อยแล้ว');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_announce_lotto(
  p_period TEXT,
  p_p1 TEXT,
  p_p2 TEXT,
  p_p3f1 TEXT,
  p_p3f2 TEXT,
  p_p3b1 TEXT,
  p_p3b2 TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_near1 TEXT; v_near2 TEXT;
  v_t RECORD;
  v_won NUMERIC;
  v_net_won NUMERIC;
  v_texts TEXT[];
  v_won_cnt INTEGER := 0;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;

  v_near1 := lpad((GREATEST(0, p_p1::INTEGER - 1))::TEXT, 6, '0');
  v_near2 := lpad((p_p1::INTEGER + 1)::TEXT, 6, '0');

  UPDATE public.lotto_periods
  SET status = 'ประกาศผลแล้ว', prize_1 = p_p1, prize_2 = p_p2, prize_3f1 = p_p3f1, prize_3f2 = p_p3f2, prize_3b1 = p_p3b1, prize_3b2 = p_p3b2
  WHERE period_code = p_period;

  FOR v_t IN SELECT * FROM public.lotto_tickets WHERE period_code = p_period AND status = 'รอประกาศผล' LOOP
    v_won := 0; v_texts := ARRAY[]::TEXT[];
    IF v_t.ticket_number = p_p1 THEN v_won := v_won + 10000000; v_texts := array_append(v_texts, 'รางวัลที่ 1');
    ELSIF v_t.ticket_number IN (v_near1, v_near2) THEN v_won := v_won + 500000; v_texts := array_append(v_texts, 'ใกล้เคียงรางวัลที่ 1'); END IF;
    IF right(v_t.ticket_number, 2) = p_p2 THEN v_won := v_won + 200000; v_texts := array_append(v_texts, 'ท้าย 2 ตัว'); END IF;
    IF left(v_t.ticket_number, 3) IN (p_p3f1, p_p3f2) THEN v_won := v_won + 400000; v_texts := array_append(v_texts, 'หน้า 3 ตัว'); END IF;
    IF right(v_t.ticket_number, 3) IN (p_p3b1, p_p3b2) THEN v_won := v_won + 400000; v_texts := array_append(v_texts, 'ท้าย 3 ตัว'); END IF;

    IF v_won > 0 THEN
      v_net_won := ROUND(v_won * 0.995, 2); -- หักภาษี 0.5%
      v_won_cnt := v_won_cnt + 1;
      UPDATE public.lotto_tickets SET status = 'ถูก ' || array_to_string(v_texts, ', '), payout = v_net_won WHERE id = v_t.id;
      UPDATE public.student_rpg_stats SET cash = cash + v_net_won, updated_at = NOW() WHERE user_id = v_t.user_id;
      INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_t.user_id, 'การเงิน', v_net_won, format('ถูกรางวัลสลากงวด %s (%s)', p_period, array_to_string(v_texts, ', ')));
    ELSE
      UPDATE public.lotto_tickets SET status = 'ไม่ถูกรางวัล' WHERE id = v_t.id;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('status','success','message', format('ประกาศผลเรียบร้อย! พบผู้ถูกรางวัล %s ใบ', v_won_cnt));
END;
$$;

-- 17. RPC: ประมวลผลสรุปรายสัปดาห์อัตโนมัติ (รันทุกวันศุกร์ 17:00 น. หรือกด Manual)
CREATE OR REPLACE FUNCTION public.rpc_run_weekly_settlement(p_force_manual BOOLEAN DEFAULT FALSE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now_th TIMESTAMP := NOW() AT TIME ZONE 'Asia/Bangkok';
  v_last_th TIMESTAMP;
  v_last_friday_1700 TIMESTAMP;
  v_cur_week INTEGER;
  v_rec RECORD;
  v_job public.careers%ROWTYPE;
  v_passive NUMERIC;
  v_salary_net NUMERIC;
  v_fixed_amt NUMERIC;
  v_debt_pay NUMERIC;
  v_pen_amt NUMERIC;
  v_interest_saving NUMERIC;
  v_interest_fixed NUMERIC;
  v_debt_interest NUMERIC;
  v_total_tax_pool NUMERIC := 0;
  v_rank_counter INTEGER := 1;
  v_r RECORD;
BEGIN
  IF p_force_manual AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('status','error','message','Admin Only');
  END IF;

  PERFORM pg_advisory_xact_lock(9002);

  SELECT current_week, (last_weekly_settlement AT TIME ZONE 'Asia/Bangkok')
  INTO v_cur_week, v_last_th
  FROM public.system_settings WHERE id = 1;

  IF NOT p_force_manual THEN
    -- หาวันศุกร์ 17:00 น. ล่าสุดที่ผ่านมา (DOW=5 คือศุกร์)
    v_last_friday_1700 := date_trunc('week', v_now_th) + INTERVAL '4 days 17 hours';
    IF v_now_th < v_last_friday_1700 THEN
      v_last_friday_1700 := v_last_friday_1700 - INTERVAL '7 days';
    END IF;
    IF v_last_th IS NOT NULL AND v_last_th >= v_last_friday_1700 THEN
      RETURN jsonb_build_object('status','skipped','message','สรุปสัปดาห์รอบศุกร์ 17:00 น. นี้ไปแล้ว');
    END IF;
  END IF;

  FOR v_rec IN
    SELECT r.*, p.full_name FROM public.student_rpg_stats r
    JOIN public.profiles p ON p.id = r.user_id
    WHERE p.role = 'student' AND p.status = 'active'
  LOOP
    -- ดึงภาษีสถานะของอาชีพปัจจุบัน
    SELECT * INTO v_job FROM public.careers WHERE code = v_rec.career_code;
    -- รายได้ Passive จากธุรกิจส่วนตัว
    SELECT COALESCE(SUM(sb.branches * b.weekly_income), 0) INTO v_passive
    FROM public.student_businesses sb JOIN public.businesses b ON b.code = sb.business_code
    WHERE sb.user_id = v_rec.user_id;

    v_salary_net := COALESCE(v_rec.salary, 0) + COALESCE(v_rec.expenses, 0); -- expenses เก็บค่าติดลบ
    v_total_tax_pool := v_total_tax_pool + ABS(COALESCE(v_rec.expenses, 0));

    -- ดอกเบี้ยธนาคาร (ออมทรัพย์ 1.5%, ฝากประจำ 4%) และดอกเบี้ยเงินกู้ (7%)
    v_interest_saving := ROUND(GREATEST(0, v_rec.bank_saving) * 0.015, 2);
    v_interest_fixed := ROUND(GREATEST(0, v_rec.bank_fixed) * 0.04, 2);
    v_debt_interest := ROUND(GREATEST(0, v_rec.debt) * 0.07, 2);

    v_fixed_amt := ABS(COALESCE(v_rec.deduct_fixed, 0));
    v_debt_pay := LEAST(GREATEST(0, v_rec.debt + v_debt_interest), ABS(COALESCE(v_rec.deduct_debt, 0)));
    v_pen_amt := ABS(COALESCE(v_rec.deduct_pension, 0));

    UPDATE public.student_rpg_stats
    SET cash = cash + v_salary_net + v_passive - v_fixed_amt - v_debt_pay - v_pen_amt,
        bank_saving = bank_saving + v_interest_saving,
        bank_fixed = bank_fixed + v_fixed_amt + v_interest_fixed,
        debt = GREATEST(0, debt + v_debt_interest - v_debt_pay),
        pension_total = pension_total + v_pen_amt,
        energy = energy + 10 + COALESCE(v_job.tax_energy, 0),
        knowledge = knowledge + COALESCE(v_job.tax_knowledge, 0),
        happiness = happiness + COALESCE(v_job.tax_happiness, 0),
        credit = credit + COALESCE(v_job.tax_credit, 0),
        fate_status = 'ยังไม่สุ่ม',
        updated_at = NOW()
    WHERE user_id = v_rec.user_id;

    IF v_salary_net <> 0 THEN
      INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_rec.user_id, 'การเงิน', v_salary_net, format('เงินเดือนหลังหักค่าใช้จ่าย (สัปดาห์ที่ %s)', v_cur_week));
    END IF;
    IF v_passive > 0 THEN
      INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_rec.user_id, 'การเงิน', v_passive, format('รายได้ธุรกิจส่วนตัว (สัปดาห์ที่ %s)', v_cur_week));
    END IF;
  END LOOP;

  -- จัดอันดับรายสัปดาห์ตาม Net Worth และบันทึกประวัติ
  FOR v_r IN
    SELECT r.*, p.role FROM public.student_rpg_stats r
    JOIN public.profiles p ON p.id = r.user_id
    WHERE p.role = 'student'
    ORDER BY r.net_worth DESC
  LOOP
    UPDATE public.student_rpg_stats SET weekly_rank = v_rank_counter WHERE user_id = v_r.user_id;
    INSERT INTO public.weekly_history (
      user_id, week_num, career_name, net_worth, cash, bank, debt, invest,
      energy, knowledge, happiness, credit, luck, rank_num
    ) VALUES (
      v_r.user_id, v_cur_week, v_r.career_name, v_r.net_worth, v_r.cash, (v_r.bank_saving + v_r.bank_fixed),
      v_r.debt, v_r.invest_value, v_r.energy, v_r.knowledge, v_r.happiness, v_r.credit, v_r.luck, v_rank_counter
    );
    v_rank_counter := v_rank_counter + 1;
  END LOOP;

  -- ล้างประวัติซื้อไอเท็มชั่วคราว (คงเหลือเฉพาะที่ต้องเก็บถาวรถ้ามี)
  DELETE FROM public.shop_purchases;

  -- อัปเดตกองทุน + เลื่อนสัปดาห์ +1
  UPDATE public.system_settings
  SET welfare_fund = welfare_fund + v_total_tax_pool,
      current_week = current_week + 1,
      last_weekly_settlement = NOW(),
      updated_at = NOW()
  WHERE id = 1;

  RETURN jsonb_build_object('status','success','message', format('สรุปสัปดาห์ที่ %s และโอนเงินเข้าบัญชีนักเรียนทุกคนสำเร็จ! (เลื่อนเป็นสัปดาห์ที่ %s)', v_cur_week, v_cur_week + 1));
END;
$$;

-- 18. RPC: ตรวจสอบและรันงานอัตโนมัติ (จับรอบ พุธ/อาทิตย์ สุ่มหุ้น และ ศุกร์ 17:00 น. โอนเงิน)
CREATE OR REPLACE FUNCTION public.rpc_check_auto_schedules()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stk JSONB;
  v_wk JSONB;
BEGIN
  v_stk := public.rpc_randomize_stocks(FALSE);
  v_wk := public.rpc_run_weekly_settlement(FALSE);
  RETURN jsonb_build_object('stocks', v_stk, 'weekly', v_wk);
END;
$$;

-- มอบสิทธิ์ให้ผู้ใช้ที่ล็อกอินเรียกใช้ RPC ทั้งหมดได้
GRANT EXECUTE ON FUNCTION public.recalculate_all_invest_values() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_upgrade_stats(INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_heal_negative_stats() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_career_action(TEXT, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_bank_transaction(TEXT, TEXT, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_transfer_money(UUID, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_request_loan(UUID, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_guarantor_loan_action(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pay_debt(NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_trade_stock(TEXT, TEXT, NUMERIC, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_randomize_stocks(BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_trade_business(TEXT, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_buy_shop_item(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_draw_fate_card() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_buy_lotto_cart(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_daily_checkin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_buy_manual() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_sync_and_equip_title(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_grant_status(UUID[], NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_grant_custom_title(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_process_loan(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_apply_global_event(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_distribute_welfare(NUMERIC, NUMERIC, NUMERIC, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_grade_submissions(UUID[], BOOLEAN, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_announce_lotto(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_run_weekly_settlement(BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_check_auto_schedules() TO authenticated;

-- (ทางเลือกเสริม) ตั้งเวลา pg_cron บนเซิร์ฟเวอร์ Supabase อัตโนมัติ (พุธ/อาทิตย์ 00:05 น. และ ศุกร์ 17:00 น. เวลาไทย)
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule('auto_stocks_wed_sun', '5 17 * * 2,6', 'SELECT public.rpc_randomize_stocks(false);');
  PERFORM cron.schedule('auto_weekly_fri_1700', '0 10 * * 5', 'SELECT public.rpc_run_weekly_settlement(false);');
EXCEPTION WHEN OTHERS THEN
  -- กรณีโปรเจกต์ Free Tier ยังไม่ได้เปิด pg_cron ระบบจะทำงานผ่าน rpc_check_auto_schedules() อัตโนมัติแทน 100%
  NULL;
END $$;