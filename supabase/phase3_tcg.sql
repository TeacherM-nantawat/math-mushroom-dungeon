-- ============================================================================
-- MATH TCG (CORE SET 1.0) - CARDS SEED, 10 DUNGEONS & SECURE RPCs
-- ============================================================================

-- 1. เพิ่มคอลัมน์รับ Starter Deck ฟรี (1 ครั้งต่อผู้เล่น) และตารางบันทึกการลงดันเจี้ยน PVE
ALTER TABLE public.tcg_player_profiles
  ADD COLUMN IF NOT EXISTS starter_claimed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.tcg_dungeon_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  floor INTEGER NOT NULL REFERENCES public.tcg_dungeons(floor) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'playing' CHECK (status IN ('playing', 'won', 'lost')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

ALTER TABLE public.tcg_dungeon_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own or admin dungeon runs" ON public.tcg_dungeon_runs;
CREATE POLICY "Own or admin dungeon runs" ON public.tcg_dungeon_runs
  FOR ALL USING (auth.uid() = user_id OR public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tcg_dungeon_runs TO authenticated;

-- ============================================================================
-- 2. SEED การ์ด CORE SET 1.0 (48 ใบ: เหลือง 16, แดง 16, น้ำเงิน 16)
--    แต่ละสีมี 1 Domain + 15 Main Deck Cards (ใส่ซ้ำได้สูงสุด 3 ใบ = จัดเด็ค 40 ใบได้จริง!)
-- ============================================================================

INSERT INTO public.tcg_cards
  (card_code, name, card_type, color, math_domain, rarity, mana_cost, atk, hp, spell_timing, effect_type, effect_data, domain_victory_text, description, sell_price)
VALUES
  -- ================= สีเหลือง: NUMBER & ALGEBRA (เน้น ATK สูง เร่งเกม) =================
  ('DM-Y01', 'Arithos, Sovereign of Primes', 'Domain Character', 'Yellow', 'Number & Algebra', 'UR', 0, 3, 30, '', 'domain_mark_damage', '{"target_marks":6}', 'สะสมครบ 6 Domain Marks (ได้ 1 Mark ทุกครั้งที่ฝ่ายเราสร้างความเสียหาย >= 5 ในการโจมตีครั้งเดียว)', 'เจ้าผู้ครองจำนวนเฉพาะ พลังโจมตีรุนแรงและปิดเกมไว', 2000),
  ('UN-Y01', 'Prime Scout (2)', 'Unit', 'Yellow', 'Number & Algebra', 'C', 1, 2, 2, '', 'none', '{}', '', 'นักรบจำนวนเฉพาะตัวแรก ลงสนามเร็ว', 50),
  ('UN-Y02', 'Odd Striker (3)', 'Unit', 'Yellow', 'Number & Algebra', 'C', 2, 3, 2, '', 'none', '{}', '', 'นักรบเลขคี่ เน้นโจมตีแลกหมัด', 50),
  ('UN-Y03', 'Linear Duelist', 'Unit', 'Yellow', 'Number & Algebra', 'C', 2, 2, 4, '', 'none', '{}', '', 'นักสู้สมการเชิงเส้น สมดุลและมั่นคง', 50),
  ('UN-Y04', 'Exponent Lancer', 'Unit', 'Yellow', 'Number & Algebra', 'UC', 3, 4, 3, '', 'none', '{}', '', 'อัศวินเลขยกกำลัง พลังโจมตีพุ่งทะยาน', 120),
  ('UN-Y05', 'Quadratic Berserker', 'Unit', 'Yellow', 'Number & Algebra', 'UC', 4, 5, 4, '', 'none', '{}', '', 'นักรบพาราโบลา ตีแรงเกินต้าน', 120),
  ('UN-Y06', 'Absolute Vanguard', 'Unit', 'Yellow', 'Number & Algebra', 'R', 4, 4, 5, '', 'buff_self_atk', '{"atk":1}', '', 'เมื่อเข้าสู่สนาม เพิ่มพลังโจมตี +1 ทันที', 300),
  ('UN-Y07', 'Factorial Knight', 'Unit', 'Yellow', 'Number & Algebra', 'R', 5, 6, 4, '', 'none', '{}', '', 'อัศวิน n! โจมตีหนักหน่วงระดับทวีคูณ', 300),
  ('UN-Y08', 'Golden Ratio Assassin', 'Unit', 'Yellow', 'Number & Algebra', 'SR', 6, 7, 5, '', 'direct_damage_enemy', '{"damage":2}', '', 'เมื่อลงสนาม ยิงความเสียหายใส่ Domain ศัตรู 2 หน่วย', 800),
  ('UN-Y09', 'Infinity Apex Colossus', 'Unit', 'Yellow', 'Number & Algebra', 'UR', 8, 9, 7, '', 'add_domain_mark', '{"marks":1}', '', 'เมื่อลงสนาม ได้รับ +1 Domain Mark ทันที', 2000),
  ('SP-Y01', 'Double Coefficient (x2)', 'Spell', 'Yellow', 'Number & Algebra', 'C', 2, 0, 0, 'Instant', 'buff_unit_atk', '{"atk":3}', '', 'เพิ่ม ATK +3 ให้ Unit เป้าหมายของฝ่ายเรา', 50),
  ('SP-Y02', 'Algebraic Strike', 'Spell', 'Yellow', 'Number & Algebra', 'C', 2, 0, 0, 'Instant', 'damage_enemy_unit', '{"damage":4}', '', 'สร้างความเสียหาย 4 หน่วยแก่ Unit ฝ่ายตรงข้าม', 50),
  ('SP-Y03', 'Power of Squared', 'Spell', 'Yellow', 'Number & Algebra', 'UC', 3, 0, 0, 'Instant', 'buff_all_atk', '{"atk":2}', '', 'เพิ่ม ATK +2 ให้ Unit ฝ่ายเราทุกตัวบนสนาม', 120),
  ('SP-Y04', 'Prime Burst', 'Spell', 'Yellow', 'Number & Algebra', 'R', 4, 0, 0, 'Instant', 'direct_damage_enemy', '{"damage":5}', '', 'ยิงความเสียหาย 5 หน่วยใส่ Domain ฝ่ายตรงข้ามโดยตรง', 300),
  ('SP-Y05', 'Axiom Overdrive', 'Spell', 'Yellow', 'Number & Algebra', 'SR', 5, 0, 0, 'Instant', 'add_domain_mark_and_buff', '{"marks":1,"atk":2}', '', 'เพิ่ม +1 Domain Mark และเพิ่ม ATK +2 ให้ Domain ของเรา', 800),
  ('FD-Y01', 'Arena of Arithmetic', 'Field', 'Yellow', 'Number & Algebra', 'R', 3, 0, 0, 'Continuous', 'field_atk_boost', '{"atk":1}', '', 'Unit สีเหลืองฝ่ายเราบนสนามทุกตัวได้ ATK +1', 300),

  -- ================= สีแดง: GEOMETRY (เน้น HP สูง ป้องกันแกร่ง) =================
  ('DM-R01', 'Geometra, Bastion of Polyhedra', 'Domain Character', 'Red', 'Geometry', 'UR', 0, 2, 35, '', 'domain_mark_survive', '{"target_marks":6}', 'สะสมครบ 6 Domain Marks (ได้ 1 Mark ทุกครั้งที่ Unit ฝ่ายเรารอดชีวิตหลังจบการต่อสู้หรือเพิ่ม HP)', 'ผู้พิทักษ์เรขาคณิต กำแพงชีวิตสูงตระหง่าน', 2000),
  ('UN-R01', 'Point Sentinel', 'Unit', 'Red', 'Geometry', 'C', 1, 1, 4, '', 'none', '{}', '', 'ผู้เฝ้ายามจุดพิกัด ทนทานเกินราคา', 50),
  ('UN-R02', 'Triangle Shieldbearer', 'Unit', 'Red', 'Geometry', 'C', 2, 2, 5, '', 'none', '{}', '', 'โครงสร้างสามเหลี่ยมสุดแกร่ง', 50),
  ('UN-R03', 'Vector Pikeman', 'Unit', 'Red', 'Geometry', 'C', 2, 3, 4, '', 'none', '{}', '', 'พลหอกเวกเตอร์ รุกและรับสมดุล', 50),
  ('UN-R04', 'Square Fortress', 'Unit', 'Red', 'Geometry', 'UC', 3, 2, 7, '', 'none', '{}', '', 'ป้อมปราการสี่เหลี่ยมจัตุรัส HP สูงมาก', 120),
  ('UN-R05', 'Pythagoras Golem', 'Unit', 'Red', 'Geometry', 'UC', 4, 3, 8, '', 'none', '{}', '', 'โกเล็มสามเหลี่ยมมุมฉาก ยากจะโค่นล้ม', 120),
  ('UN-R06', 'Hexagon Guardian', 'Unit', 'Red', 'Geometry', 'R', 4, 4, 7, '', 'heal_domain', '{"heal":3}', '', 'เมื่อลงสนาม ฟื้นฟู HP ให้ Domain ฝ่ายเรา +3', 300),
  ('UN-R07', 'Dodecahedron Titan', 'Unit', 'Red', 'Geometry', 'R', 5, 4, 9, '', 'none', '{}', '', 'ไททันสิบสองหน้า แข็งแกร่งดุจหินผา', 300),
  ('UN-R08', 'Euclid Archon', 'Unit', 'Red', 'Geometry', 'SR', 6, 5, 10, '', 'heal_all_units', '{"heal":2}', '', 'เมื่อลงสนาม ฟื้นฟู HP +2 ให้ Unit ฝ่ายเราทุกตัว', 800),
  ('UN-R09', 'Tesseract Citadel', 'Unit', 'Red', 'Geometry', 'UR', 8, 6, 12, '', 'add_domain_mark', '{"marks":1}', '', 'เมื่อลงสนาม ได้รับ +1 Domain Mark ทันที', 2000),
  ('SP-R01', 'Congruent Armor', 'Spell', 'Red', 'Geometry', 'C', 2, 0, 0, 'Instant', 'buff_unit_hp', '{"hp":4}', '', 'เพิ่ม HP +4 ให้ Unit เป้าหมายของฝ่ายเรา', 50),
  ('SP-R02', 'Perpendicular Parry', 'Spell', 'Red', 'Geometry', 'C', 2, 0, 0, 'Instant', 'heal_domain', '{"heal":5}', '', 'ฟื้นฟู HP +5 ให้ Domain Character ของเรา', 50),
  ('SP-R03', 'Symmetry Restoration', 'Spell', 'Red', 'Geometry', 'UC', 3, 0, 0, 'Instant', 'heal_all_units', '{"heal":3}', '', 'ฟื้นฟู HP +3 ให้ Unit ฝ่ายเราทุกตัว', 120),
  ('SP-R04', 'Area Expansion', 'Spell', 'Red', 'Geometry', 'R', 4, 0, 0, 'Instant', 'buff_all_hp', '{"hp":3}', '', 'เพิ่ม HP +3 ให้ Unit ฝ่ายเราทุกตัวบนสนาม', 300),
  ('SP-R05', 'Sacred Proportion', 'Spell', 'Red', 'Geometry', 'SR', 5, 0, 0, 'Instant', 'add_domain_mark_and_heal', '{"marks":1,"heal":6}', '', 'เพิ่ม +1 Domain Mark และฟื้นฟู HP Domain +6', 800),
  ('FD-R01', 'Citadel of Euclid', 'Field', 'Red', 'Geometry', 'R', 3, 0, 0, 'Continuous', 'field_hp_boost', '{"hp":2}', '', 'Unit สีแดงฝ่ายเราทุกตัวที่ลงสนามได้รับ HP +2', 300),

  -- ================= สีน้ำเงิน: STATISTICS & PROBABILITY (เน้น Spell จั่ว คุมสนาม) =================
  ('DM-B01', 'Probabilix, Oracle of Variance', 'Domain Character', 'Blue', 'Statistics & Probability', 'UR', 0, 2, 28, '', 'domain_mark_spell', '{"target_marks":6}', 'สะสมครบ 6 Domain Marks (ได้ 1 Mark ทุกครั้งที่ร่าย Spell หรือจั่วการ์ดเพิ่มนอก Draw Phase)', 'นักพยากรณ์ความน่าจะเป็น ผู้ควบคุมจังหวะและมือการ์ด', 2000),
  ('UN-B01', 'Sample Space Sprite', 'Unit', 'Blue', 'Statistics & Probability', 'C', 1, 1, 2, '', 'draw', '{"count":1}', '', 'เมื่อลงสนาม จั่วการ์ด 1 ใบ', 50),
  ('UN-B02', 'Median Researcher', 'Unit', 'Blue', 'Statistics & Probability', 'C', 2, 2, 3, '', 'none', '{}', '', 'นักวิจัยค่ามัธยฐาน คล่องตัว', 50),
  ('UN-B03', 'Coin Flip Trickster', 'Unit', 'Blue', 'Statistics & Probability', 'C', 2, 2, 2, '', 'gain_mana', '{"mana":1}', '', 'เมื่อลงสนาม ฟื้นฟู +1 Mana ทันที', 50),
  ('UN-B04', 'Bell Curve Mage', 'Unit', 'Blue', 'Statistics & Probability', 'UC', 3, 2, 4, '', 'draw', '{"count":1}', '', 'จอมเวทโค้งปกติ ลงสนามแล้วจั่วการ์ด 1 ใบ', 120),
  ('UN-B05', 'Variance Weaver', 'Unit', 'Blue', 'Statistics & Probability', 'UC', 4, 3, 4, '', 'damage_enemy_unit', '{"damage":2}', '', 'เมื่อลงสนาม สร้างความเสียหาย 2 หน่วยใส่ Unit ศัตรู', 120),
  ('UN-B06', 'Bayes Strategist', 'Unit', 'Blue', 'Statistics & Probability', 'R', 4, 3, 5, '', 'draw', '{"count":2}', '', 'นักยุทธศาสตร์เบย์ ลงสนามจั่วการ์ด 2 ใบ', 300),
  ('UN-B07', 'Poisson Sentinel', 'Unit', 'Blue', 'Statistics & Probability', 'R', 5, 4, 5, '', 'none', '{}', '', 'ผู้พิทักษ์การแจกแจงปัวซง', 300),
  ('UN-B08', 'Markov Oracle', 'Unit', 'Blue', 'Statistics & Probability', 'SR', 6, 4, 6, '', 'damage_all_enemy_units', '{"damage":2}', '', 'เมื่อลงสนาม สร้างความเสียหาย 2 หน่วยใส่ Unit ศัตรูทุกตัว', 800),
  ('UN-B09', 'Grand Theorem Sphinx', 'Unit', 'Blue', 'Statistics & Probability', 'UR', 7, 5, 6, '', 'add_domain_mark', '{"marks":1}', '', 'เมื่อลงสนาม ได้รับ +1 Domain Mark ทันที', 2000),
  ('SP-B01', 'Sample Draw', 'Spell', 'Blue', 'Statistics & Probability', 'C', 2, 0, 0, 'Instant', 'draw', '{"count":2}', '', 'จั่วการ์ด 2 ใบทันที', 50),
  ('SP-B02', 'Outlier Elimination', 'Spell', 'Blue', 'Statistics & Probability', 'C', 3, 0, 0, 'Instant', 'damage_enemy_unit', '{"damage":4}', '', 'กำจัดค่าผิดปกติ: ยิง 4 ดาเมจใส่ Unit ศัตรู', 50),
  ('SP-B03', 'Mana Distribution', 'Spell', 'Blue', 'Statistics & Probability', 'UC', 1, 0, 0, 'Instant', 'gain_mana', '{"mana":3}', '', 'จ่าย 1 Mana เพื่อรับ Mana เพิ่ม +3 ทันที', 120),
  ('SP-B04', 'Chi-Square Tempest', 'Spell', 'Blue', 'Statistics & Probability', 'R', 5, 0, 0, 'Instant', 'damage_all_enemy_units', '{"damage":3}', '', 'สร้างความเสียหาย 3 หน่วยใส่ Unit ฝ่ายตรงข้ามทุกตัว', 300),
  ('SP-B05', 'Law of Large Numbers', 'Spell', 'Blue', 'Statistics & Probability', 'SR', 4, 0, 0, 'Instant', 'add_domain_mark_and_draw', '{"marks":1,"count":2}', '', 'เพิ่ม +1 Domain Mark และจั่วการ์ด 2 ใบ', 800),
  ('FD-B01', 'Observatory of Gauss', 'Field', 'Blue', 'Statistics & Probability', 'R', 3, 0, 0, 'Continuous', 'field_mana_boost', '{"mana":1}', '', 'ได้รับ Mana เพิ่มพิเศษ +1 ตอนเริ่มเทิร์น', 300)
ON CONFLICT (card_code) DO NOTHING;

-- ============================================================================
-- 3. SEED ดันเจี้ยนไต่ระดับ 10 ชั้น (PVE Farming)
-- ============================================================================
INSERT INTO public.tcg_dungeons (floor, name, boss_name, boss_color, boss_hp, boss_atk, difficulty, reward_cash, reward_exp, reward_packs)
VALUES
  (1, 'ชั้นที่ 1: โพรงเห็ดฝึกหัด', 'สไลม์เศษส่วน', 'Yellow', 18, 2, 'ง่ายมาก', 1000, 40, 1),
  (2, 'ชั้นที่ 2: สะพานเลขคณิต', 'ก็อบลินสมการ', 'Yellow', 22, 2, 'ง่าย', 1500, 60, 1),
  (3, 'ชั้นที่ 3: ป้อมปราการสามเหลี่ยม', 'โกเล็มปีทาโกรัส', 'Red', 28, 2, 'ปานกลาง', 2200, 90, 1),
  (4, 'ชั้นที่ 4: ห้องกระจกสมมาตร', 'อัศวินทรงกลม', 'Red', 32, 3, 'ปานกลาง', 3000, 120, 2),
  (5, 'ชั้นที่ 5: หอคอยความน่าจะเป็น', 'นักพยากรณ์ลูกเต๋า', 'Blue', 30, 3, 'ท้าทาย', 4000, 160, 2),
  (6, 'ชั้นที่ 6: วังวนโค้งปกติ', 'จอมเวทเกาส์เซียน', 'Blue', 35, 3, 'ท้าทาย', 5200, 200, 2),
  (7, 'ชั้นที่ 7: วิหารแฟกทอเรียล', 'มังกรทวีคูณ', 'Yellow', 40, 4, 'ยาก', 7000, 260, 3),
  (8, 'ชั้นที่ 8: ปราสาทเทสเซอแรคต์', 'ราชาสี่มิติ', 'Red', 48, 4, 'ยาก', 9000, 340, 3),
  (9, 'ชั้นที่ 9: เขตแดนทฤษฎีบทเบย์', 'สฟิงซ์สถิติ', 'Blue', 52, 5, 'ยากมาก', 12000, 450, 4),
  (10, 'ชั้นที่ 10: บัลลังก์จอมราชันย์เห็ดคณิตศาสตร์', 'Arith-Omega Overlord', 'Multicolor', 65, 6, 'บอสใหญ่', 20000, 700, 5)
ON CONFLICT (floor) DO NOTHING;

-- ============================================================================
-- 4. RPCs ฝั่งผู้เล่นและฝั่งครู สำหรับ MATH TCG
-- ============================================================================

-- 4.1 รับ Starter Deck ฟรี 1 ครั้ง (เลือกสี Yellow, Red, หรือ Blue ได้ 1 ชุดครบ 40 ใบ + 1 Domain)
CREATE OR REPLACE FUNCTION public.rpc_tcg_claim_starter(p_color TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof public.tcg_player_profiles%ROWTYPE;
  v_domain public.tcg_cards%ROWTYPE;
  v_c RECORD;
  v_deck_cards JSONB := '[]'::jsonb;
  v_count INTEGER := 0;
  v_add INTEGER;
  v_deck_id UUID;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_color NOT IN ('Yellow', 'Red', 'Blue') THEN
    RETURN jsonb_build_object('status','error','message','กรุณาเลือกสีเริ่มต้น (Yellow, Red หรือ Blue)');
  END IF;

  INSERT INTO public.tcg_player_profiles (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_prof FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;

  IF v_prof.starter_claimed THEN
    RETURN jsonb_build_object('status','error','message','คุณรับ Starter Deck ฟรีไปแล้ว');
  END IF;

  SELECT * INTO v_domain FROM public.tcg_cards WHERE color = p_color AND card_type = 'Domain Character' LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบ Domain Character สีนี้'); END IF;

  -- มอบ Domain Character 1 ใบ
  INSERT INTO public.tcg_user_cards (user_id, card_id, quantity)
  VALUES (v_uid, v_domain.id, 1)
  ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + 1;

  -- มอบการ์ด Main Deck 40 ใบพอดี (3 ใบสำหรับ C/UC/R, 2 ใบสำหรับ SR, 1 ใบสำหรับ UR จนครบ 40)
  FOR v_c IN
    SELECT * FROM public.tcg_cards
    WHERE color = p_color AND card_type <> 'Domain Character'
    ORDER BY mana_cost ASC, rarity ASC
  LOOP
    EXIT WHEN v_count >= 40;
    v_add := CASE WHEN v_c.rarity IN ('C','UC','R') THEN 3 WHEN v_c.rarity = 'SR' THEN 2 ELSE 1 END;
    IF (v_count + v_add) > 40 THEN v_add := 40 - v_count; END IF;

    INSERT INTO public.tcg_user_cards (user_id, card_id, quantity)
    VALUES (v_uid, v_c.id, v_add)
    ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + v_add;

    v_deck_cards := v_deck_cards || jsonb_build_array(jsonb_build_object('card_id', v_c.id, 'qty', v_add));
    v_count := v_count + v_add;
  END LOOP;

  -- สร้าง Starter Deck 40 ใบให้พร้อมใช้งานทันที
  INSERT INTO public.tcg_decks (user_id, deck_name, domain_card_id, cards_json, is_valid)
  VALUES (v_uid, 'Starter Deck (' || p_color || ')', v_domain.id, v_deck_cards, TRUE)
  RETURNING id INTO v_deck_id;

  UPDATE public.tcg_player_profiles
  SET starter_claimed = TRUE, active_deck_id = v_deck_id
  WHERE user_id = v_uid;

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'TCG', 0, 'รับ Starter Deck สี ' || p_color || ' (40 ใบ + Domain)');

  RETURN jsonb_build_object('status','success','message','รับ Starter Deck สำเร็จ! พร้อมจัดเด็คและลงดันเจี้ยนแล้ว');
END;
$$;

-- 4.2 สุ่มเปิดซองการ์ด (1 ซอง = 5 ใบ = ฿1,000 | 5 ซอง = 25 ใบ = ฿4,500)
CREATE OR REPLACE FUNCTION public.rpc_tcg_open_packs(p_packs INTEGER DEFAULT 1)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_cost NUMERIC;
  v_luck_bonus NUMERIC;
  v_pulled JSONB := '[]'::jsonb;
  v_card public.tcg_cards%ROWTYPE;
  v_rar TEXT;
  v_rng NUMERIC;
  p INTEGER;
  c INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_packs NOT IN (1, 5) THEN RETURN jsonb_build_object('status','error','message','เลือกเปิดได้ครั้งละ 1 หรือ 5 ซอง'); END IF;

  v_cost := CASE WHEN p_packs = 5 THEN 4500 ELSE 1000 END;
  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.cash < v_cost THEN RETURN jsonb_build_object('status','error','message','เงินสดไม่เพียงพอ'); END IF;

  v_luck_bonus := LEAST(5.0, GREATEST(0, v_stu.luck / 40.0));

  FOR p IN 1..p_packs LOOP
    FOR c IN 1..5 LOOP
      v_rng := random() * 100;
      IF c = 5 THEN
        -- การ์ดใบที่ 5 การันตี R ขึ้นไป
        IF v_rng <= (3.0 + v_luck_bonus) THEN v_rar := 'UR';
        ELSIF v_rng <= (18.0 + v_luck_bonus * 2) THEN v_rar := 'SR';
        ELSE v_rar := 'R';
        END IF;
      ELSE
        IF v_rng <= (0.4 + v_luck_bonus * 0.2) THEN v_rar := 'UR';
        ELSIF v_rng <= (2.5 + v_luck_bonus * 0.8) THEN v_rar := 'SR';
        ELSIF v_rng <= 12.0 THEN v_rar := 'R';
        ELSIF v_rng <= 42.0 THEN v_rar := 'UC';
        ELSE v_rar := 'C';
        END IF;
      END IF;

      SELECT * INTO v_card FROM public.tcg_cards WHERE rarity = v_rar ORDER BY random() LIMIT 1;
      IF NOT FOUND THEN SELECT * INTO v_card FROM public.tcg_cards ORDER BY random() LIMIT 1; END IF;

      INSERT INTO public.tcg_user_cards (user_id, card_id, quantity)
      VALUES (v_uid, v_card.id, 1)
      ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + 1;

      v_pulled := v_pulled || jsonb_build_array(to_jsonb(v_card));
    END LOOP;
  END LOOP;

  UPDATE public.student_rpg_stats SET cash = cash - v_cost, updated_at = NOW() WHERE user_id = v_uid;
  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'TCG', -v_cost, format('เปิดซองการ์ด Math TCG จำนวน %s ซอง (%s ใบ)', p_packs, p_packs * 5));

  RETURN jsonb_build_object('status','success','cards',v_pulled,'message', format('เปิดซองสำเร็จ! ได้รับการ์ด %s ใบ', p_packs * 5));
END;
$$;

-- 4.3 บันทึกเด็ค 40 ใบ (ตรวจ Color Identity + ซ้ำไม่เกิน 3 ใบ + มีการ์ดจริง)
CREATE OR REPLACE FUNCTION public.rpc_tcg_save_deck(
  p_deck_id UUID,
  p_deck_name TEXT,
  p_domain_card_id UUID,
  p_cards_json JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_dom public.tcg_cards%ROWTYPE;
  v_own_dom INTEGER := 0;
  v_item JSONB;
  v_card public.tcg_cards%ROWTYPE;
  v_own_qty INTEGER;
  v_req_qty INTEGER;
  v_total INTEGER := 0;
  v_out_id UUID;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_dom FROM public.tcg_cards WHERE id = p_domain_card_id AND card_type = 'Domain Character';
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','กรุณาเลือก Domain Character 1 ใบ'); END IF;

  SELECT COALESCE(quantity, 0) INTO v_own_dom FROM public.tcg_user_cards WHERE user_id = v_uid AND card_id = p_domain_card_id;
  IF v_own_dom < 1 THEN RETURN jsonb_build_object('status','error','message','คุณยังไม่มีการ์ด Domain Character ใบนี้'); END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_cards_json) LOOP
    v_req_qty := COALESCE((v_item->>'qty')::INTEGER, 0);
    IF v_req_qty < 1 OR v_req_qty > 3 THEN
      RETURN jsonb_build_object('status','error','message','การ์ดแต่ละชื่อใส่ซ้ำได้สูงสุด 3 ใบเท่านั้น');
    END IF;

    SELECT * INTO v_card FROM public.tcg_cards WHERE id = (v_item->>'card_id')::UUID AND card_type <> 'Domain Character';
    IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','พบการ์ดไม่ถูกต้องในเด็ค'); END IF;

    IF v_dom.color <> 'Multicolor' AND v_card.color <> v_dom.color THEN
      RETURN jsonb_build_object('status','error','message', format('การ์ด %s (%s) ไม่อยู่ใน Color Identity ของ %s', v_card.name, v_card.color, v_dom.color));
    END IF;

    SELECT COALESCE(quantity, 0) INTO v_own_qty FROM public.tcg_user_cards WHERE user_id = v_uid AND card_id = v_card.id;
    IF v_own_qty < v_req_qty THEN
      RETURN jsonb_build_object('status','error','message', format('คุณมีการ์ด %s ไม่พอ (%s/%s)', v_card.name, v_own_qty, v_req_qty));
    END IF;

    v_total := v_total + v_req_qty;
  END LOOP;

  IF v_total <> 40 THEN
    RETURN jsonb_build_object('status','error','message', format('Main Deck ต้องมี 40 ใบพอดี (ตอนนี้มี %s ใบ)', v_total));
  END IF;

  IF p_deck_id IS NOT NULL THEN
    UPDATE public.tcg_decks
    SET deck_name = COALESCE(NULLIF(TRIM(p_deck_name), ''), 'My Math Deck'),
        domain_card_id = p_domain_card_id,
        cards_json = p_cards_json,
        is_valid = TRUE,
        updated_at = NOW()
    WHERE id = p_deck_id AND user_id = v_uid
    RETURNING id INTO v_out_id;
  END IF;

  IF v_out_id IS NULL THEN
    INSERT INTO public.tcg_decks (user_id, deck_name, domain_card_id, cards_json, is_valid)
    VALUES (v_uid, COALESCE(NULLIF(TRIM(p_deck_name), ''), 'My Math Deck'), p_domain_card_id, p_cards_json, TRUE)
    RETURNING id INTO v_out_id;
  END IF;

  UPDATE public.tcg_player_profiles SET active_deck_id = v_out_id WHERE user_id = v_uid;

  RETURN jsonb_build_object('status','success','deck_id',v_out_id,'message','บันทึกเด็ค 40 ใบ และตั้งเป็นเด็คหลักเรียบร้อย!');
END;
$$;

-- 4.4 ขายการ์ดส่วนเกิน (ขายรายใบ หรือ ขายส่วนเกินทั้งหมดเก็บไว้ไม่เกิน 3 ใบ/ชื่อ)
CREATE OR REPLACE FUNCTION public.rpc_tcg_sell_cards(
  p_sell_all_excess BOOLEAN DEFAULT FALSE,
  p_card_id UUID DEFAULT NULL,
  p_qty INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rec RECORD;
  v_keep INTEGER;
  v_sell_qty INTEGER;
  v_total_cash NUMERIC := 0;
  v_total_sold INTEGER := 0;
  v_card public.tcg_cards%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  IF p_sell_all_excess THEN
    FOR v_rec IN
      SELECT uc.card_id, uc.quantity, c.card_type, c.sell_price
      FROM public.tcg_user_cards uc
      JOIN public.tcg_cards c ON c.id = uc.card_id
      WHERE uc.user_id = v_uid
      FOR UPDATE OF uc
    LOOP
      v_keep := CASE WHEN v_rec.card_type = 'Domain Character' THEN 1 ELSE 3 END;
      IF v_rec.quantity > v_keep THEN
        v_sell_qty := v_rec.quantity - v_keep;
        UPDATE public.tcg_user_cards SET quantity = v_keep WHERE user_id = v_uid AND card_id = v_rec.card_id;
        v_total_cash := v_total_cash + (v_sell_qty * v_rec.sell_price);
        v_total_sold := v_total_sold + v_sell_qty;
      END IF;
    END LOOP;

    IF v_total_sold = 0 THEN
      RETURN jsonb_build_object('status','error','message','ไม่มีการ์ดส่วนเกินที่ขายได้ (ระบบเก็บไว้ให้ชื่อละ 3 ใบ และ Domain 1 ใบ)');
    END IF;
  ELSE
    IF p_card_id IS NULL OR p_qty <= 0 THEN
      RETURN jsonb_build_object('status','error','message','ข้อมูลไม่ถูกต้อง');
    END IF;
    SELECT * INTO v_card FROM public.tcg_cards WHERE id = p_card_id;
    SELECT quantity INTO v_sell_qty FROM public.tcg_user_cards WHERE user_id = v_uid AND card_id = p_card_id FOR UPDATE;
    IF COALESCE(v_sell_qty, 0) < p_qty THEN
      RETURN jsonb_build_object('status','error','message','จำนวนการ์ดในคลังไม่เพียงพอ');
    END IF;
    UPDATE public.tcg_user_cards SET quantity = quantity - p_qty WHERE user_id = v_uid AND card_id = p_card_id;
    v_total_sold := p_qty;
    v_total_cash := p_qty * COALESCE(v_card.sell_price, 50);
  END IF;

  UPDATE public.student_rpg_stats SET cash = cash + v_total_cash, updated_at = NOW() WHERE user_id = v_uid;
  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'TCG', v_total_cash, format('ขายการ์ด Math TCG จำนวน %s ใบ', v_total_sold));

  RETURN jsonb_build_object('status','success','cash_gained',v_total_cash,'sold_count',v_total_sold,
    'message', format('ขายการ์ด %s ใบสำเร็จ! ได้รับเงินสด ฿%s', v_total_sold, v_total_cash));
END;
$$;

-- 4.5 เริ่มและจบดันเจี้ยน PVE (หัก 2 พลังงาน, จ่ายเงิน + TCG EXP + การ์ดรางวัลเมื่อชนะ)
CREATE OR REPLACE FUNCTION public.rpc_tcg_start_dungeon(p_floor INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_tprof public.tcg_player_profiles%ROWTYPE;
  v_dun public.tcg_dungeons%ROWTYPE;
  v_run_id UUID;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_dun FROM public.tcg_dungeons WHERE floor = p_floor;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบชั้นดันเจี้ยนนี้'); END IF;

  SELECT * INTO v_tprof FROM public.tcg_player_profiles WHERE user_id = v_uid;
  IF v_tprof.active_deck_id IS NULL THEN
    RETURN jsonb_build_object('status','error','message','กรุณารับ Starter Deck หรือจัดเด็ค 40 ใบก่อนลงดันเจี้ยน');
  END IF;
  IF p_floor > v_tprof.dungeon_floor THEN
    RETURN jsonb_build_object('status','error','message', format('ต้องผ่านชั้นที่ %s ก่อนจึงจะปลดล็อกชั้นนี้', v_tprof.dungeon_floor));
  END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  IF v_stu.energy < 2 THEN
    RETURN jsonb_build_object('status','error','message','พลังงานไม่เพียงพอ (ท้าทายดันเจี้ยนใช้ 2 พลังงาน)');
  END IF;

  UPDATE public.student_rpg_stats SET energy = energy - 2, updated_at = NOW() WHERE user_id = v_uid;
  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'พลังงาน', -2, 'ท้าทายดันเจี้ยนชั้น ' || p_floor);

  INSERT INTO public.tcg_dungeon_runs (user_id, floor, status) VALUES (v_uid, p_floor, 'playing') RETURNING id INTO v_run_id;

  RETURN jsonb_build_object('status','success','run_id',v_run_id,'dungeon',to_jsonb(v_dun));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_finish_dungeon(p_run_id UUID, p_won BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_run public.tcg_dungeon_runs%ROWTYPE;
  v_dun public.tcg_dungeons%ROWTYPE;
  v_tprof public.tcg_player_profiles%ROWTYPE;
  v_new_exp INTEGER;
  v_new_lvl INTEGER;
  v_need_exp INTEGER;
  v_reward_cards JSONB := '[]'::jsonb;
  v_card public.tcg_cards%ROWTYPE;
  i INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;

  SELECT * INTO v_run FROM public.tcg_dungeon_runs WHERE id = p_run_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_run.status <> 'playing' THEN
    RETURN jsonb_build_object('status','error','message','ไม่พบรอบการต่อสู้หรือจบรอบไปแล้ว');
  END IF;

  UPDATE public.tcg_dungeon_runs SET status = CASE WHEN p_won THEN 'won' ELSE 'lost' END, finished_at = NOW() WHERE id = p_run_id;

  IF NOT p_won THEN
    UPDATE public.tcg_player_profiles SET losses = losses + 1 WHERE user_id = v_uid;
    RETURN jsonb_build_object('status','success','won',false,'message','พ่ายแพ้ในดันเจี้ยน ลองปรับเด็คแล้วท้าทายใหม่นะ!');
  END IF;

  SELECT * INTO v_dun FROM public.tcg_dungeons WHERE floor = v_run.floor;
  SELECT * INTO v_tprof FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;

  -- คำนวณ TCG Level Up (ใช้ EXP = level * 100)
  v_new_lvl := v_tprof.tcg_level;
  v_new_exp := v_tprof.tcg_exp + v_dun.reward_exp;
  v_need_exp := v_new_lvl * 100;
  WHILE v_new_exp >= v_need_exp LOOP
    v_new_exp := v_new_exp - v_need_exp;
    v_new_lvl := v_new_lvl + 1;
    v_need_exp := v_new_lvl * 100;
  END LOOP;

  UPDATE public.tcg_player_profiles
  SET wins = wins + 1,
      tcg_level = v_new_lvl,
      tcg_exp = v_new_exp,
      dungeon_floor = GREATEST(dungeon_floor, LEAST(10, v_run.floor + 1))
  WHERE user_id = v_uid;

  UPDATE public.student_rpg_stats SET cash = cash + v_dun.reward_cash, updated_at = NOW() WHERE user_id = v_uid;

  -- สุ่มแจกการ์ดรางวัลตามจำนวน reward_packs (1 pack = 2 ใบโบนัส)
  FOR i IN 1..(v_dun.reward_packs * 2) LOOP
    SELECT * INTO v_card FROM public.tcg_cards WHERE card_type <> 'Domain Character' ORDER BY random() LIMIT 1;
    INSERT INTO public.tcg_user_cards (user_id, card_id, quantity)
    VALUES (v_uid, v_card.id, 1)
    ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + 1;
    v_reward_cards := v_reward_cards || jsonb_build_array(to_jsonb(v_card));
  END LOOP;

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'TCG', v_dun.reward_cash, format('พิชิตดันเจี้ยนชั้น %s (%s) รับ EXP +%s และการ์ด %s ใบ', v_run.floor, v_dun.boss_name, v_dun.reward_exp, v_dun.reward_packs * 2));

  RETURN jsonb_build_object(
    'status', 'success',
    'won', true,
    'reward_cash', v_dun.reward_cash,
    'reward_exp', v_dun.reward_exp,
    'new_level', v_new_lvl,
    'reward_cards', v_reward_cards
  );
END;
$$;

-- 4.6 Admin RPC: ครูแจกการ์ดหรือ TCG EXP ให้นักเรียน
CREATE OR REPLACE FUNCTION public.rpc_admin_grant_tcg(
  p_user_ids UUID[],
  p_card_id UUID DEFAULT NULL,
  p_qty INTEGER DEFAULT 1,
  p_exp INTEGER DEFAULT 0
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
    IF p_card_id IS NOT NULL AND p_qty > 0 THEN
      INSERT INTO public.tcg_user_cards (user_id, card_id, quantity)
      VALUES (v_uid, p_card_id, p_qty)
      ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + p_qty;
    END IF;
    IF p_exp > 0 THEN
      UPDATE public.tcg_player_profiles SET tcg_exp = tcg_exp + p_exp WHERE user_id = v_uid;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('status','success','message','มอบรางวัล Math TCG ให้นักเรียนเรียบร้อย!');
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_tcg_claim_starter(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_open_packs(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_save_deck(UUID, TEXT, UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_sell_cards(BOOLEAN, UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_start_dungeon(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_finish_dungeon(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_grant_tcg(UUID[], UUID, INTEGER, INTEGER) TO authenticated;