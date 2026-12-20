-- ============================================================================
-- MATH WORLD & MATH TCG - PHASE 3: CLASSES, CARDS, 10 BOSSES, PVE & MARKET
-- ============================================================================

-- 1. ตาราง Math World & TCG
CREATE TABLE IF NOT EXISTS public.math_world_classes (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  title_en TEXT DEFAULT '',
  base_group TEXT NOT NULL,
  tier INTEGER NOT NULL DEFAULT 1,
  req_level INTEGER NOT NULL DEFAULT 1,
  upgrade_cost NUMERIC NOT NULL DEFAULT 0,
  icon_name TEXT DEFAULT 'swords',
  accent_color TEXT DEFAULT '#2dd4bf',
  description TEXT DEFAULT '',
  pve_summary TEXT DEFAULT '',
  econ_summary TEXT DEFAULT '',
  pic_url TEXT DEFAULT '',
  bonus_hp INTEGER NOT NULL DEFAULT 0,
  bonus_atk INTEGER NOT NULL DEFAULT 0,
  bonus_start_mana INTEGER NOT NULL DEFAULT 0,
  bonus_unit_atk INTEGER NOT NULL DEFAULT 0,
  bonus_spell_dmg INTEGER NOT NULL DEFAULT 0,
  bonus_mtc_pct NUMERIC NOT NULL DEFAULT 0,
  bonus_exp_pct NUMERIC NOT NULL DEFAULT 0,
  bonus_luck_pct NUMERIC NOT NULL DEFAULT 0,
  pack_discount_pct NUMERIC NOT NULL DEFAULT 0,
  extra_draw_second BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.tcg_player_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  character_name TEXT DEFAULT '',
  tcg_level INTEGER NOT NULL DEFAULT 1,
  tcg_exp INTEGER NOT NULL DEFAULT 0,
  title_tcg TEXT NOT NULL DEFAULT 'ผู้ถือสำรับฝึกหัด',
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  dungeon_floor INTEGER NOT NULL DEFAULT 1,
  active_deck_id UUID,
  starter_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  game_coins NUMERIC NOT NULL DEFAULT 1000,
  class_code TEXT DEFAULT 'SWORD_1',
  class_selected BOOLEAN NOT NULL DEFAULT FALSE,
  class_progress JSONB NOT NULL DEFAULT '{}'::jsonb,
  game_stamina INTEGER NOT NULL DEFAULT 20,
  stamina_last_reset DATE,
  weekly_topup_spent NUMERIC NOT NULL DEFAULT 0,
  weekly_topup_week INTEGER NOT NULL DEFAULT 1,
  first_topup_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  claimed_level_rewards JSONB NOT NULL DEFAULT '[]'::jsonb,
  relax_bonus_count INTEGER NOT NULL DEFAULT 0,
  relax_bonus_date DATE
);

CREATE TABLE IF NOT EXISTS public.tcg_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  card_type TEXT NOT NULL,
  color TEXT NOT NULL,
  math_domain TEXT DEFAULT 'General',
  rarity TEXT NOT NULL DEFAULT 'C',
  mana_cost INTEGER NOT NULL DEFAULT 0,
  atk INTEGER NOT NULL DEFAULT 0,
  hp INTEGER NOT NULL DEFAULT 0,
  spell_timing TEXT DEFAULT '',
  effect_type TEXT DEFAULT 'none',
  effect_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  domain_victory_text TEXT DEFAULT '',
  description TEXT DEFAULT '',
  art_url TEXT DEFAULT '',
  sell_price NUMERIC NOT NULL DEFAULT 50
);

CREATE TABLE IF NOT EXISTS public.tcg_user_cards (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  card_id UUID NOT NULL REFERENCES public.tcg_cards(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, card_id)
);

CREATE TABLE IF NOT EXISTS public.tcg_decks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  deck_name TEXT NOT NULL DEFAULT 'My Math Deck',
  domain_card_id UUID REFERENCES public.tcg_cards(id) ON DELETE SET NULL,
  cards_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_valid BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tcg_dungeons (
  floor INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  boss_name TEXT NOT NULL,
  boss_color TEXT NOT NULL,
  boss_hp INTEGER NOT NULL DEFAULT 20,
  boss_atk INTEGER NOT NULL DEFAULT 2,
  difficulty TEXT NOT NULL DEFAULT 'ง่าย',
  reward_cash NUMERIC NOT NULL DEFAULT 1000,
  reward_exp INTEGER NOT NULL DEFAULT 50,
  reward_packs INTEGER NOT NULL DEFAULT 1,
  boss_art_url TEXT DEFAULT '',
  boss_domain_card_code TEXT DEFAULT '',
  boss_skill_code TEXT DEFAULT 'none',
  boss_skill_name TEXT DEFAULT '',
  boss_skill_desc TEXT DEFAULT '',
  boss_deck_config JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS public.tcg_dungeon_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  floor INTEGER NOT NULL REFERENCES public.tcg_dungeons(floor) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'playing' CHECK (status IN ('playing', 'won', 'lost', 'abandoned')),
  game_state JSONB,
  current_turn INTEGER NOT NULL DEFAULT 1,
  last_player_hp INTEGER,
  last_boss_hp INTEGER,
  last_player_marks INTEGER NOT NULL DEFAULT 0,
  boss_drop_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.tcg_pve_action_steps (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id UUID NOT NULL REFERENCES public.tcg_dungeon_runs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  floor INTEGER NOT NULL,
  action_type TEXT NOT NULL,
  turn_num INTEGER NOT NULL DEFAULT 1,
  card_code TEXT,
  client_mana_cost INTEGER NOT NULL DEFAULT 0,
  dmg_dealt INTEGER NOT NULL DEFAULT 0,
  player_hp INTEGER NOT NULL DEFAULT 0,
  boss_hp INTEGER NOT NULL DEFAULT 0,
  player_marks INTEGER NOT NULL DEFAULT 0,
  mana_left INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tcg_match_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('PVE', 'PVP')),
  result TEXT NOT NULL CHECK (result IN ('win', 'loss')),
  opponent_name TEXT NOT NULL,
  stage_label TEXT DEFAULT '',
  victory_type TEXT DEFAULT '',
  turns INTEGER NOT NULL DEFAULT 1,
  my_hp_left INTEGER NOT NULL DEFAULT 0,
  opp_hp_left INTEGER NOT NULL DEFAULT 0,
  reward_cash NUMERIC NOT NULL DEFAULT 0,
  reward_exp INTEGER NOT NULL DEFAULT 0,
  logs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  room_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tcg_market_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  seller_name TEXT NOT NULL,
  buyer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  card_id UUID NOT NULL REFERENCES public.tcg_cards(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 1,
  price_per_card NUMERIC NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'sold', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS Policies (Phase 3)
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'math_world_classes','tcg_player_profiles','tcg_cards','tcg_user_cards',
    'tcg_decks','tcg_dungeons','tcg_dungeon_runs','tcg_pve_action_steps',
    'tcg_match_history','tcg_market_listings'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Read classes" ON public.math_world_classes;
CREATE POLICY "Read classes" ON public.math_world_classes FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admin write classes" ON public.math_world_classes;
CREATE POLICY "Admin write classes" ON public.math_world_classes FOR ALL TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Read tcg profiles" ON public.tcg_player_profiles;
CREATE POLICY "Read tcg profiles" ON public.tcg_player_profiles FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Own insert or update tcg profile" ON public.tcg_player_profiles;
CREATE POLICY "Own insert or update tcg profile" ON public.tcg_player_profiles FOR ALL TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Read tcg cards" ON public.tcg_cards;
CREATE POLICY "Read tcg cards" ON public.tcg_cards FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admin write tcg cards" ON public.tcg_cards;
CREATE POLICY "Admin write tcg cards" ON public.tcg_cards FOR ALL TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Own or admin user cards" ON public.tcg_user_cards;
CREATE POLICY "Own or admin user cards" ON public.tcg_user_cards FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Own or admin decks" ON public.tcg_decks;
CREATE POLICY "Own or admin decks" ON public.tcg_decks FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Read dungeons" ON public.tcg_dungeons;
CREATE POLICY "Read dungeons" ON public.tcg_dungeons FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admin write dungeons" ON public.tcg_dungeons;
CREATE POLICY "Admin write dungeons" ON public.tcg_dungeons FOR ALL TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Own or admin dungeon runs" ON public.tcg_dungeon_runs;
CREATE POLICY "Own or admin dungeon runs" ON public.tcg_dungeon_runs FOR ALL TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Own or admin pve steps" ON public.tcg_pve_action_steps;
CREATE POLICY "Own or admin pve steps" ON public.tcg_pve_action_steps FOR ALL TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Own or admin match history" ON public.tcg_match_history;
CREATE POLICY "Own or admin match history" ON public.tcg_match_history FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Read market listings" ON public.tcg_market_listings;
CREATE POLICY "Read market listings" ON public.tcg_market_listings FOR SELECT TO authenticated USING (true);

-- 2. SEED 8 คลาสตัวละคร Math World (4 สาย x 2 ขั้น)
INSERT INTO public.math_world_classes (code, name, title_en, base_group, tier, req_level, upgrade_cost, icon_name, accent_color, description, pve_summary, econ_summary, bonus_hp, bonus_atk, bonus_start_mana, bonus_unit_atk, bonus_spell_dmg, bonus_mtc_pct, bonus_exp_pct, bonus_luck_pct, pack_discount_pct, extra_draw_second)
VALUES
  ('SWORD_1', 'นักดาบฝึกหัด', 'Blade Initiate', 'SWORD', 1, 1, 200, 'swords', '#f59e0b', 'นักรบสายบุกทะลวง เสริมพลังชีวิตและพลังโจมตีพื้นฐาน', '+5 HP & +1 Domain ATK', '+10% MTC ดันเจี้ยน', 5, 1, 0, 0, 0, 10, 0, 0, 0, FALSE),
  ('SWORD_2', 'อัศวินสมการ', 'Algebra Knight', 'SWORD', 2, 5, 1500, 'crown', '#fbbf24', 'ยอดอัศวินผู้ปลดปล่อยพลังโจมตีให้ยูนิตทั้งสนาม', '+10 HP, +2 Domain ATK & +1 Unit ATK', '+20% MTC ดันเจี้ยน', 10, 2, 0, 1, 0, 20, 0, 0, 0, FALSE),
  ('MAGE_1', 'นักเวทสมการ', 'Arcane Calculator', 'MAGE', 1, 1, 200, 'wand-sparkles', '#8b5cf6', 'จอมเวทผู้เร่งมานาตั้งต้นและเพิ่มความรุนแรงเวทมนตร์', '+1 Start Mana & +1 Spell DMG', '+10% EXP ดันเจี้ยน', 0, 0, 1, 0, 1, 0, 10, 0, 0, FALSE),
  ('MAGE_2', 'จอมปราชญ์เวท', 'Grand Mathematician', 'MAGE', 2, 5, 1500, 'sparkles', '#c084fc', 'มหาปราชญ์ผู้ควบคุมพลังงานเวทและเร่ง EXP', '+2 Start Mana & +2 Spell DMG', '+25% EXP ดันเจี้ยน', 0, 0, 2, 0, 2, 0, 25, 0, 0, FALSE),
  ('MERCHANT_1', 'พ่อค้าเห็ด', 'Mushroom Merchant', 'MERCHANT', 1, 1, 200, 'coins', '#10b981', 'พ่อค้าหัวใส ลดราคาซองการ์ดและเพิ่มรายได้จากดันเจี้ยน', '+4 HP เริ่มต้น', 'ลดราคาซอง 10% & +15% MTC', 4, 0, 0, 0, 0, 15, 0, 0, 10, FALSE),
  ('MERCHANT_2', 'เจ้าสัวดันเจี้ยน', 'Dungeon Tycoon', 'MERCHANT', 2, 5, 1500, 'gem', '#34d399', 'มหาเศรษฐีแห่ง Math World ซื้อซองคุ้มสุดและรับทรัพย์ทวีคูณ', '+8 HP & +1 Start Mana', 'ลดราคาซอง 20% & +30% MTC', 8, 0, 1, 0, 0, 30, 0, 0, 20, FALSE),
  ('RANGER_1', 'นักสำรวจเลข', 'Number Ranger', 'RANGER', 1, 1, 200, 'compass', '#38bdf8', 'พรานจอมพเนจร หากเริ่มหลังจั่วเพิ่มและมีดวงเปิดซองสูง', '+1 เริ่มหลังจั่ว & +1 Unit ATK', '+5% โชคเปิดซอง', 0, 0, 0, 1, 0, 0, 0, 5, 0, TRUE),
  ('RANGER_2', 'เทพพยากรณ์', 'Probability Oracle', 'RANGER', 2, 5, 1500, 'clover', '#2dd4bf', 'ผู้มองเห็นความน่าจะเป็น โชคเปิดซองพุ่งสูงและคุมเกมเหนือชั้น', '+1 เริ่มหลังจั่ว, +1 Start Mana & +1 ATK', '+12% โชคเปิดซอง & +15% EXP', 0, 1, 1, 1, 0, 0, 15, 12, 0, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 3. SEED การ์ด CORE SET 1.0 (48 ใบ) + BOSS DOMAIN CARDS (10 ใบ)
INSERT INTO public.tcg_cards
  (card_code, name, card_type, color, math_domain, rarity, mana_cost, atk, hp, spell_timing, effect_type, effect_data, domain_victory_text, description, sell_price)
VALUES
  ('DM-Y01', 'Arithos, Sovereign of Primes', 'Domain Character', 'Yellow', 'Number & Algebra', 'UR', 0, 3, 30, '', 'domain_mark_damage', '{"target_marks":7}', 'สะสมครบ 7 Domain Marks (ได้ Mark เมื่อโจมตีแรง >= 4 หรือทำลาย Unit ศัตรู)', 'เจ้าผู้ครองจำนวนเฉพาะ พลังโจมตีรุนแรงและปิดเกมไว', 2000),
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

  ('DM-R01', 'Geometra, Bastion of Polyhedra', 'Domain Character', 'Red', 'Geometry', 'UR', 0, 2, 35, '', 'domain_mark_survive', '{"target_marks":7}', 'สะสมครบ 7 Domain Marks (ได้ Mark เมื่อ Unit รอดหลังสู้ หรือฟื้นฟู/เพิ่ม HP)', 'ผู้พิทักษ์เรขาคณิต กำแพงชีวิตสูงตระหง่าน', 2000),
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

  ('DM-B01', 'Probabilix, Oracle of Variance', 'Domain Character', 'Blue', 'Statistics & Probability', 'UR', 0, 2, 28, '', 'domain_mark_spell', '{"target_marks":7}', 'สะสมครบ 7 Domain Marks (ได้ Mark เมื่อร่าย Spell หรือจบเทิร์นมีไพ่มากกว่าคู่แข่ง)', 'นักพยากรณ์ความน่าจะเป็น ผู้ควบคุมจังหวะและมือการ์ด', 2000),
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
  ('FD-B01', 'Observatory of Gauss', 'Field', 'Blue', 'Statistics & Probability', 'R', 3, 0, 0, 'Continuous', 'field_mana_boost', '{"mana":1}', '', 'ได้รับ Mana เพิ่มพิเศษ +1 ตอนเริ่มเทิร์น', 300),

  -- BOSS DOMAIN DROPS (10 ใบประจำชั้นดันเจี้ยน)
  ('DM-BS01', 'Fraction Slime Lord', 'Domain Character', 'Yellow', 'Number & Algebra', 'R', 0, 2, 26, '', 'domain_mark_boss_01', '{"target_marks":7}', 'สะสมครบ 7 Marks (อัญเชิญ Unit ค่าร่าย<=2 หรือทำลาย Unit ศัตรู)', 'ราชาสไลม์เศษส่วน แยกตัวและบุกไว', 600),
  ('DM-BS02', 'Equa-Goblin Strategist', 'Domain Character', 'Yellow', 'Number & Algebra', 'R', 0, 3, 27, '', 'domain_mark_boss_02', '{"target_marks":7}', 'สะสมครบ 7 Marks (ตีแรง >= 5 หรือใช้ Mana เหลือ 0)', 'ก็อบลินสมการ จ้าวแห่งการคำนวณต้นทุน', 600),
  ('DM-BS03', 'Pythagoras Sentinel', 'Domain Character', 'Red', 'Geometry', 'R', 0, 2, 32, '', 'domain_mark_boss_03', '{"target_marks":7}', 'สะสมครบ 7 Marks (Unit รอดสู้ หรือจบเทิร์นมี Unit >= 3)', 'โกเล็มมุมฉาก ผู้สร้างปราการเรขาคณิต', 600),
  ('DM-BS04', 'Symmetry Paladin', 'Domain Character', 'Red', 'Geometry', 'SR', 0, 3, 33, '', 'domain_mark_boss_04', '{"target_marks":7}', 'สะสมครบ 7 Marks (ฟื้นฟู HP หรือจบเทิร์นมี Unit >= คู่แข่ง)', 'อัศวินทรงกลมแห่งสมมาตรสมบูรณ์', 1200),
  ('DM-BS05', 'Dice Oracle Seer', 'Domain Character', 'Blue', 'Statistics & Probability', 'SR', 0, 2, 28, '', 'domain_mark_boss_05', '{"target_marks":7}', 'สะสมครบ 7 Marks (ทอยเต๋าเริ่มเทิร์น 3-6 หรือจั่วการ์ดเพิ่ม)', 'ผู้หยั่งรู้แต้มลูกเต๋าแห่งโชคชะตา', 1200),
  ('DM-BS06', 'Gaussian Archmage', 'Domain Character', 'Blue', 'Statistics & Probability', 'SR', 0, 3, 29, '', 'domain_mark_boss_06', '{"target_marks":7}', 'สะสมครบ 7 Marks (ร่ายเวทโจมตี หรือจบเทิร์นมี Field)', 'จอมเวทระฆังคว่ำ ผู้ควบคุมสนาม', 1200),
  ('DM-BS07', 'Factorial Wyrm', 'Domain Character', 'Yellow', 'Number & Algebra', 'SR', 0, 4, 30, '', 'domain_mark_boss_07', '{"target_marks":7}', 'สะสมครบ 7 Marks (ตีแรง >= 5 หรือตีต่อเนื่อง 2-3 ครั้ง/เทิร์น)', 'มังกรทวีคูณ คำรามซัดไม่ยั้ง', 1200),
  ('DM-BS08', 'Tesseract Sovereign', 'Domain Character', 'Red', 'Geometry', 'UR', 0, 4, 36, '', 'domain_mark_boss_08', '{"target_marks":7}', 'สะสมครบ 7 Marks (Unit รอดสู้ หรือจบเทิร์น HP>=12 ไร้ความสูญเสีย)', 'ราชาสี่มิติ ป้อมปราการไร้รอยขีดข่วน', 2500),
  ('DM-BS09', 'Bayesian Sphinx', 'Domain Character', 'Blue', 'Statistics & Probability', 'UR', 0, 3, 31, '', 'domain_mark_boss_09', '{"target_marks":7}', 'สะสมครบ 7 Marks (ร่าย Spell หรือร่ายเวท Instant)', 'สฟิงซ์ผู้คำนวณความน่าจะเป็นตามเงื่อนไข', 2500),
  ('DM-BS10', 'Arith-Omega Overlord', 'Domain Character', 'Multicolor', 'General', 'UR', 0, 5, 38, '', 'domain_mark_boss_10', '{"target_marks":7}', 'สะสมครบ 7 Marks (ใช้ได้ทั้ง 3 สี! ตีแรง/จั่ว/รอด/จบเทิร์นมี>=2สี)', 'จอมราชันย์แห่ง Math World รวมทุกศาสตร์', 4000)
ON CONFLICT (card_code) DO NOTHING;

-- 4. SEED 10 ดันเจี้ยน (พร้อมสกิลบอส & การ์ด Domain Drop)
INSERT INTO public.tcg_dungeons (floor, name, boss_name, boss_color, boss_hp, boss_atk, difficulty, reward_cash, reward_exp, reward_packs, boss_domain_card_code, boss_skill_code, boss_skill_name, boss_skill_desc)
VALUES
  (1, 'ชั้นที่ 1: โพรงเห็ดฝึกหัด', 'สไลม์เศษส่วน', 'Yellow', 18, 2, 'ง่ายมาก', 1000, 40, 1, 'DM-BS01', 'skill_fraction_split', 'แบ่งครึ่งเศษส่วน (1/2)', 'เมื่อ HP เหลือ <= ครึ่งหนึ่ง ฟื้นฟู +2 HP และเรียกลูกสไลม์ (2/2)'),
  (2, 'ชั้นที่ 2: สะพานเลขคณิต', 'ก็อบลินสมการ', 'Yellow', 22, 2, 'ง่าย', 1500, 60, 1, 'DM-BS02', 'skill_balance_x', 'ย้ายข้างสมการ', 'ทุกเทิร์นคู่ บอสรับ +1 Mana และ +1 ATK ให้ยูนิตที่อ่อนสุด'),
  (3, 'ชั้นที่ 3: ป้อมปราการสามเหลี่ยม', 'โกเล็มปีทาโกรัส', 'Red', 28, 2, 'ปานกลาง', 2200, 90, 1, 'DM-BS03', 'skill_pythagoras_wall', 'เกราะด้านตรงข้ามมุมฉาก', 'ยูนิตฝั่งบอสทุกตัวที่อัญเชิญได้รับ +2 HP'),
  (4, 'ชั้นที่ 4: ห้องกระจกสมมาตร', 'อัศวินทรงกลม', 'Red', 32, 3, 'ยาก', 3000, 120, 2, 'DM-BS04', 'skill_mirror_reflect', 'สะท้อนแกนสมมาตร', 'เมื่อตีตรงใส่บอส ผู้เล่นสะท้อนรับความเสียหาย 1 หน่วย'),
  (5, 'ชั้นที่ 5: หอคอยความน่าจะเป็น', 'นักพยากรณ์ลูกเต๋า', 'Blue', 30, 3, 'ยาก', 4000, 160, 2, 'DM-BS05', 'skill_dice_oracle', 'ทอยเต๋าพยากรณ์ (1-6)', 'เริ่มเทิร์นบอสทอยเต๋า (1-2 ฮีล+3, 3-4 จั่ว+1, 5-6 ยิง-2)'),
  (6, 'ชั้นที่ 6: วังวนโค้งปกติ', 'จอมเวทเกาส์เซียน', 'Blue', 35, 3, 'ยาก', 5200, 200, 2, 'DM-BS06', 'skill_bell_curve', 'คลื่นการแจกแจงปกติ', 'ทุกๆ 3 เทิร์น บอสฟื้น +2 HP และยิงยูนิตผู้เล่นทุกตัว -2 HP'),
  (7, 'ชั้นที่ 7: วิหารแฟกทอเรียล', 'มังกรทวีคูณ', 'Yellow', 40, 4, 'ยากมาก', 7000, 260, 3, 'DM-BS07', 'skill_factorial_fury', 'คำรามแฟกทอเรียล n!', 'ทุกเทิร์นคู่ บอสได้รับ +1 ATK ถาวร (สูงสุด +4)'),
  (8, 'ชั้นที่ 8: ปราสาทเทสเซอแรคต์', 'ราชาสี่มิติ', 'Red', 48, 4, 'ยากมาก', 9000, 340, 3, 'DM-BS08', 'skill_tesseract_armor', 'กำแพงไฮเปอร์คิวบ์ 4 มิติ', 'ลดความเสียหายทุกครั้งที่บอสโดนโจมตีลง 1 หน่วย (ขั้นต่ำ 1)'),
  (9, 'ชั้นที่ 9: เขตแดนทฤษฎีบทเบย์', 'สฟิงซ์สถิติ', 'Blue', 52, 5, 'ยากมาก', 12000, 450, 4, 'DM-BS09', 'skill_bayes_curse', 'ปรับความน่าจะเป็นตามเงื่อนไข', 'ดูด -1 Mana ผู้เล่นและฟื้นฟู +1 HP ทุกเทิร์น'),
  (10, 'ชั้นที่ 10: บัลลังก์จอมราชันย์เห็ดคณิตศาสตร์', 'Arith-Omega Overlord', 'Multicolor', 65, 6, 'บอสใหญ่', 20000, 700, 5, 'DM-BS10', 'skill_omega_overlord', 'กฎแห่งโอเมก้า', 'ฟื้น +2 HP, เสริมยูนิต +1 ATK และเทิร์นคู่ยิงผู้เล่น -1 HP')
ON CONFLICT (floor) DO NOTHING;

-- 5. RPCs Math World (Stamina, Name, Class, Topup, Level Rewards)
CREATE OR REPLACE FUNCTION public.rpc_mw_refresh_stamina()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Bangkok')::DATE;
  v_prof public.tcg_player_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error'); END IF;
  INSERT INTO public.tcg_player_profiles (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_prof FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  IF v_prof.stamina_last_reset IS NULL OR v_prof.stamina_last_reset < v_today THEN
    UPDATE public.tcg_player_profiles
    SET game_stamina = GREATEST(game_stamina, 20), stamina_last_reset = v_today
    WHERE user_id = v_uid;
  END IF;
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_mw_set_character_name(p_name TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := LEFT(TRIM(COALESCE(p_name, '')), 24);
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','Unauthorized'); END IF;
  INSERT INTO public.tcg_player_profiles (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.tcg_player_profiles SET character_name = v_clean WHERE user_id = v_uid;
  RETURN jsonb_build_object('status','success','character_name',v_clean);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_mw_select_class(p_class_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof public.tcg_player_profiles%ROWTYPE;
  v_cls public.math_world_classes%ROWTYPE;
  v_old_cls public.math_world_classes%ROWTYPE;
  v_prog JSONB;
  v_target_lv INTEGER;
  v_cost NUMERIC;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','Unauthorized'); END IF;
  SELECT * INTO v_cls FROM public.math_world_classes WHERE code = p_class_code;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบคลาสนี้'); END IF;

  INSERT INTO public.tcg_player_profiles (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_prof FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  v_prog := COALESCE(v_prof.class_progress, '{}'::jsonb);

  IF v_prof.class_selected THEN
    SELECT * INTO v_old_cls FROM public.math_world_classes WHERE code = v_prof.class_code;
    IF FOUND THEN
      v_prog := jsonb_set(v_prog, ARRAY[v_old_cls.base_group], jsonb_build_object('level', v_prof.tcg_level, 'exp', v_prof.tcg_exp));
    END IF;
  END IF;

  IF v_cls.tier >= 2 THEN
    IF NOT v_prof.class_selected OR v_old_cls.base_group <> v_cls.base_group THEN
      RETURN jsonb_build_object('status','error','message','ต้องเลือกคลาส Tier 1 ในสายเดียวกันก่อนเลื่อนขั้น');
    END IF;
    v_target_lv := v_prof.tcg_level;
    IF v_target_lv < v_cls.req_level THEN
      RETURN jsonb_build_object('status','error','message', format('ต้องการ Lv.%s ขึ้นไป', v_cls.req_level));
    END IF;
  ELSE
    v_target_lv := COALESCE((v_prog->v_cls.base_group->>'level')::INTEGER, 1);
  END IF;

  v_cost := CASE WHEN NOT v_prof.class_selected AND v_cls.tier = 1 THEN 0 ELSE v_cls.upgrade_cost END;
  IF v_prof.game_coins < v_cost THEN
    RETURN jsonb_build_object('status','error','message', format('แมตคอยไม่พอ (ต้องใช้ %s MTC)', v_cost));
  END IF;

  UPDATE public.tcg_player_profiles
  SET game_coins = game_coins - v_cost,
      class_code = v_cls.code,
      class_selected = TRUE,
      class_progress = v_prog,
      tcg_level = v_target_lv,
      tcg_exp = CASE WHEN v_cls.tier >= 2 THEN tcg_exp ELSE COALESCE((v_prog->v_cls.base_group->>'exp')::INTEGER, 0) END
  WHERE user_id = v_uid;

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'Math World', -v_cost, format('เลือก/เปลี่ยนคลาสเป็น %s (-%s MTC)', v_cls.name, v_cost));
  RETURN jsonb_build_object('status','success','message', format('เปลี่ยนคลาสเป็น "%s" สำเร็จ!', v_cls.name));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_mw_topup_mtc(p_pack_amount NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_tp public.tcg_player_profiles%ROWTYPE;
  v_week INTEGER;
  v_spent NUMERIC;
  v_mtc NUMERIC;
  v_first_bonus NUMERIC := 0;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','Unauthorized'); END IF;
  IF p_pack_amount NOT IN (500, 1000, 2500, 5000) THEN
    RETURN jsonb_build_object('status','error','message','แพ็กเกจเติมเงินไม่ถูกต้อง');
  END IF;

  SELECT current_week INTO v_week FROM public.system_settings WHERE id = 1;
  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid FOR UPDATE;
  INSERT INTO public.tcg_player_profiles (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_tp FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;

  IF (v_stu.cash - p_pack_amount) < 500 THEN
    RETURN jsonb_build_object('status','error','message','กฎกันล้มละลาย: ต้องมีเงินสดคงเหลือหลังเติมอย่างน้อย 500 MTB');
  END IF;
  IF v_stu.debt > 10000 THEN
    RETURN jsonb_build_object('status','error','message','กฎกันล้มละลาย: หนี้สินโลกจริงต้องไม่เกิน 10,000 MTB');
  END IF;

  v_spent := CASE WHEN v_tp.weekly_topup_week = v_week THEN v_tp.weekly_topup_spent ELSE 0 END;
  IF (v_spent + p_pack_amount) > 10000 THEN
    RETURN jsonb_build_object('status','error','message', format('เกินลิมิตเติมเงิน 10,000 MTB/สัปดาห์ (เติมไปแล้ว %s MTB)', v_spent));
  END IF;

  v_mtc := CASE p_pack_amount WHEN 500 THEN 500 WHEN 1000 THEN 1050 WHEN 2500 THEN 2750 ELSE 5750 END;
  IF NOT v_tp.first_topup_claimed THEN
    v_first_bonus := ROUND(p_pack_amount * 0.20);
    v_mtc := v_mtc + v_first_bonus;
  END IF;

  UPDATE public.student_rpg_stats SET cash = cash - p_pack_amount, updated_at = NOW() WHERE user_id = v_uid;
  UPDATE public.tcg_player_profiles
  SET game_coins = game_coins + v_mtc,
      weekly_topup_spent = v_spent + p_pack_amount,
      weekly_topup_week = v_week,
      first_topup_claimed = TRUE
  WHERE user_id = v_uid;

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'การเงิน', -p_pack_amount, format('เติมเงินเข้า Math World %s MTB -> %s MTC', p_pack_amount, v_mtc));
  RETURN jsonb_build_object('status','success','message', format('เติมเงินสำเร็จ! ได้รับ %s MTC%s', v_mtc, CASE WHEN v_first_bonus > 0 THEN format(' (รวมโบนัสเติมครั้งแรก +%s MTC)', v_first_bonus) ELSE '' END));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_claim_level_reward(p_level INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_tp public.tcg_player_profiles%ROWTYPE;
  v_claimed JSONB;
  v_mtc NUMERIC := 0; v_pts INTEGER := 0; v_luck INTEGER := 0; v_credit INTEGER := 0; v_happy INTEGER := 0;
  v_card_rar TEXT := NULL; v_card_qty INTEGER := 0;
  v_awarded JSONB := '[]'::jsonb;
  v_card public.tcg_cards%ROWTYPE;
  i INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','Unauthorized'); END IF;
  SELECT * INTO v_tp FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  IF v_tp.tcg_level < p_level THEN RETURN jsonb_build_object('status','error','message','เลเวลของคุณยังไม่ถึงขั้นนี้'); END IF;
  v_claimed := COALESCE(v_tp.claimed_level_rewards, '[]'::jsonb);
  IF v_claimed @> to_jsonb(p_level) THEN RETURN jsonb_build_object('status','error','message','คุณรับรางวัลเลเวลนี้ไปแล้ว'); END IF;

  IF p_level = 2 THEN v_mtc := 2000; v_card_rar := 'UC'; v_card_qty := 3;
  ELSIF p_level = 3 THEN v_mtc := 3500; v_pts := 2;
  ELSIF p_level = 5 THEN v_mtc := 6000; v_luck := 2; v_card_rar := 'R'; v_card_qty := 5;
  ELSIF p_level = 7 THEN v_mtc := 10000; v_pts := 3; v_card_rar := 'SR'; v_card_qty := 2;
  ELSIF p_level = 10 THEN v_mtc := 20000; v_credit := 5; v_card_rar := 'SR'; v_card_qty := 5;
  ELSIF p_level = 15 THEN v_mtc := 35000; v_pts := 5; v_card_rar := 'UR'; v_card_qty := 2;
  ELSIF p_level = 20 THEN v_mtc := 50000; v_happy := 10; v_card_rar := 'UR'; v_card_qty := 5;
  ELSE RETURN jsonb_build_object('status','error','message','ไม่พบขั้นรางวัลนี้');
  END IF;

  IF v_card_qty > 0 AND v_card_rar IS NOT NULL THEN
    FOR i IN 1..v_card_qty LOOP
      SELECT * INTO v_card FROM public.tcg_cards WHERE rarity = v_card_rar AND card_type <> 'Domain Character' ORDER BY random() LIMIT 1;
      IF NOT FOUND THEN SELECT * INTO v_card FROM public.tcg_cards WHERE card_type <> 'Domain Character' ORDER BY random() LIMIT 1; END IF;
      INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, v_card.id, 1)
      ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + 1;
      v_awarded := v_awarded || jsonb_build_array(to_jsonb(v_card));
    END LOOP;
  END IF;

  UPDATE public.tcg_player_profiles
  SET game_coins = game_coins + v_mtc, claimed_level_rewards = v_claimed || to_jsonb(p_level)
  WHERE user_id = v_uid;

  IF (v_pts + v_luck + v_credit + v_happy) > 0 THEN
    UPDATE public.student_rpg_stats
    SET available_points = available_points + v_pts, luck = luck + v_luck, credit = credit + v_credit, happiness = happiness + v_happy, updated_at = NOW()
    WHERE user_id = v_uid;
  END IF;

  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'Math World', v_mtc, format('รับรางวัลเลเวล %s (+%s MTC)', p_level, v_mtc));
  RETURN jsonb_build_object('status','success','awarded_cards',v_awarded,'message', format('รับรางวัล Lv.%s สำเร็จ (+%s MTC)', p_level, v_mtc));
END;
$$;

-- 6. Starter Deck, Booster Packs (MTC), Save Deck, Sell Cards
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
  v_count INTEGER := 0; v_add INTEGER; v_deck_id UUID;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_color NOT IN ('Yellow', 'Red', 'Blue') THEN RETURN jsonb_build_object('status','error','message','กรุณาเลือกสีเริ่มต้น (Yellow, Red หรือ Blue)'); END IF;
  INSERT INTO public.tcg_player_profiles (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_prof FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  IF v_prof.starter_claimed THEN RETURN jsonb_build_object('status','error','message','คุณรับ Starter Deck ฟรีไปแล้ว'); END IF;

  SELECT * INTO v_domain FROM public.tcg_cards WHERE color = p_color AND card_type = 'Domain Character' LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบ Domain Character สีนี้'); END IF;

  INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, v_domain.id, 1)
  ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + 1;

  FOR v_c IN SELECT * FROM public.tcg_cards WHERE color = p_color AND card_type <> 'Domain Character' ORDER BY mana_cost ASC, rarity ASC LOOP
    EXIT WHEN v_count >= 40;
    v_add := CASE WHEN v_c.rarity IN ('C','UC','R') THEN 3 WHEN v_c.rarity = 'SR' THEN 2 ELSE 1 END;
    IF (v_count + v_add) > 40 THEN v_add := 40 - v_count; END IF;
    INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, v_c.id, v_add)
    ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + v_add;
    v_deck_cards := v_deck_cards || jsonb_build_array(jsonb_build_object('card_id', v_c.id, 'qty', v_add));
    v_count := v_count + v_add;
  END LOOP;

  INSERT INTO public.tcg_decks (user_id, deck_name, domain_card_id, cards_json, is_valid)
  VALUES (v_uid, 'Starter Deck (' || p_color || ')', v_domain.id, v_deck_cards, TRUE) RETURNING id INTO v_deck_id;
  UPDATE public.tcg_player_profiles SET starter_claimed = TRUE, active_deck_id = v_deck_id WHERE user_id = v_uid;
  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'TCG', 0, 'รับ Starter Deck สี ' || p_color || ' (40 ใบ + Domain)');
  RETURN jsonb_build_object('status','success','message','รับ Starter Deck สำเร็จ! พร้อมจัดเด็คและลงดันเจี้ยนแล้ว');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_open_packs(p_packs INTEGER DEFAULT 1)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stu public.student_rpg_stats%ROWTYPE;
  v_tp public.tcg_player_profiles%ROWTYPE;
  v_cls public.math_world_classes%ROWTYPE;
  v_base_cost NUMERIC; v_disc NUMERIC := 0; v_cost NUMERIC;
  v_luck_bonus NUMERIC := 0;
  v_pulled JSONB := '[]'::jsonb; v_card public.tcg_cards%ROWTYPE;
  v_rar TEXT; v_rng NUMERIC; p INTEGER; c INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_packs NOT IN (1, 5) THEN RETURN jsonb_build_object('status','error','message','เลือกเปิดได้ครั้งละ 1 หรือ 5 ซอง'); END IF;

  SELECT * INTO v_stu FROM public.student_rpg_stats WHERE user_id = v_uid;
  SELECT * INTO v_tp FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  IF v_tp.class_selected THEN
    SELECT * INTO v_cls FROM public.math_world_classes WHERE code = v_tp.class_code;
    v_disc := COALESCE(v_cls.pack_discount_pct, 0);
    v_luck_bonus := COALESCE(v_cls.bonus_luck_pct, 0);
  END IF;

  v_base_cost := CASE WHEN p_packs = 5 THEN 4500 ELSE 1000 END;
  v_cost := ROUND(v_base_cost * (1 - v_disc / 100.0));
  IF v_tp.game_coins < v_cost THEN RETURN jsonb_build_object('status','error','message', format('แมตคอยไม่พอ (ใช้ %s MTC)', v_cost)); END IF;

  v_luck_bonus := v_luck_bonus + LEAST(5.0, GREATEST(0, v_stu.luck / 40.0));

  FOR p IN 1..p_packs LOOP
    FOR c IN 1..5 LOOP
      v_rng := random() * 100;
      IF c = 5 THEN
        IF v_rng <= (3.0 + v_luck_bonus) THEN v_rar := 'UR';
        ELSIF v_rng <= (18.0 + v_luck_bonus * 2) THEN v_rar := 'SR';
        ELSE v_rar := 'R'; END IF;
      ELSE
        IF v_rng <= (0.4 + v_luck_bonus * 0.2) THEN v_rar := 'UR';
        ELSIF v_rng <= (2.5 + v_luck_bonus * 0.8) THEN v_rar := 'SR';
        ELSIF v_rng <= 12.0 THEN v_rar := 'R';
        ELSIF v_rng <= 42.0 THEN v_rar := 'UC';
        ELSE v_rar := 'C'; END IF;
      END IF;
      SELECT * INTO v_card FROM public.tcg_cards WHERE rarity = v_rar AND card_code NOT LIKE 'DM-BS%' ORDER BY random() LIMIT 1;
      IF NOT FOUND THEN SELECT * INTO v_card FROM public.tcg_cards WHERE card_code NOT LIKE 'DM-BS%' ORDER BY random() LIMIT 1; END IF;

      INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, v_card.id, 1)
      ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + 1;
      v_pulled := v_pulled || jsonb_build_array(to_jsonb(v_card));
    END LOOP;
  END LOOP;

  UPDATE public.tcg_player_profiles SET game_coins = game_coins - v_cost WHERE user_id = v_uid;
  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'TCG', -v_cost, format('เปิดซองการ์ด %s ซอง (-%s MTC)', p_packs, v_cost));
  RETURN jsonb_build_object('status','success','cards',v_pulled,'message', format('เปิดซองสำเร็จ! ได้รับการ์ด %s ใบ', p_packs * 5));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_save_deck(p_deck_id UUID, p_deck_name TEXT, p_domain_card_id UUID, p_cards_json JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_dom public.tcg_cards%ROWTYPE;
  v_own_dom INTEGER := 0;
  v_item JSONB; v_card public.tcg_cards%ROWTYPE;
  v_own_qty INTEGER; v_req_qty INTEGER; v_total INTEGER := 0; v_out_id UUID;
  v_name_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  SELECT * INTO v_dom FROM public.tcg_cards WHERE id = p_domain_card_id AND card_type = 'Domain Character';
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','กรุณาเลือก Domain Character 1 ใบ'); END IF;
  SELECT COALESCE(quantity, 0) INTO v_own_dom FROM public.tcg_user_cards WHERE user_id = v_uid AND card_id = p_domain_card_id;
  IF v_own_dom < 1 THEN RETURN jsonb_build_object('status','error','message','คุณยังไม่มีการ์ด Domain Character ใบนี้'); END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_cards_json) LOOP
    v_req_qty := COALESCE((v_item->>'qty')::INTEGER, 0);
    IF v_req_qty < 1 OR v_req_qty > 3 THEN RETURN jsonb_build_object('status','error','message','การ์ดแต่ละชื่อใส่ซ้ำได้สูงสุด 3 ใบเท่านั้น'); END IF;
    SELECT * INTO v_card FROM public.tcg_cards WHERE id = (v_item->>'card_id')::UUID AND card_type <> 'Domain Character';
    IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','พบการ์ดไม่ถูกต้องในเด็ค'); END IF;
    IF v_dom.color <> 'Multicolor' AND v_card.color <> v_dom.color THEN
      RETURN jsonb_build_object('status','error','message', format('การ์ด %s (%s) ไม่อยู่ใน Color Identity ของ %s', v_card.name, v_card.color, v_dom.color));
    END IF;
    SELECT COALESCE(quantity, 0) INTO v_own_qty FROM public.tcg_user_cards WHERE user_id = v_uid AND card_id = v_card.id;
    IF v_own_qty < v_req_qty THEN RETURN jsonb_build_object('status','error','message', format('คุณมีการ์ด %s ไม่พอ (%s/%s)', v_card.name, v_own_qty, v_req_qty)); END IF;
    v_total := v_total + v_req_qty;
  END LOOP;

  SELECT MAX(cnt) INTO v_name_count FROM (
    SELECT LOWER(TRIM(c.name)) AS nm, SUM((e->>'qty')::INTEGER) AS cnt
    FROM jsonb_array_elements(p_cards_json) e JOIN public.tcg_cards c ON c.id = (e->>'card_id')::UUID
    GROUP BY LOWER(TRIM(c.name))
  ) t;
  IF COALESCE(v_name_count, 0) > 3 THEN RETURN jsonb_build_object('status','error','message','การ์ดชื่อเดียวกันใส่ในเด็คได้สูงสุด 3 ใบ'); END IF;
  IF v_total <> 40 THEN RETURN jsonb_build_object('status','error','message', format('Main Deck ต้องมี 40 ใบพอดี (ตอนนี้มี %s ใบ)', v_total)); END IF;

  IF p_deck_id IS NOT NULL THEN
    UPDATE public.tcg_decks
    SET deck_name = COALESCE(NULLIF(TRIM(p_deck_name), ''), 'My Math Deck'),
        domain_card_id = p_domain_card_id, cards_json = p_cards_json, is_valid = TRUE, updated_at = NOW()
    WHERE id = p_deck_id AND user_id = v_uid RETURNING id INTO v_out_id;
  END IF;
  IF v_out_id IS NULL THEN
    INSERT INTO public.tcg_decks (user_id, deck_name, domain_card_id, cards_json, is_valid)
    VALUES (v_uid, COALESCE(NULLIF(TRIM(p_deck_name), ''), 'My Math Deck'), p_domain_card_id, p_cards_json, TRUE) RETURNING id INTO v_out_id;
  END IF;
  UPDATE public.tcg_player_profiles SET active_deck_id = v_out_id WHERE user_id = v_uid;
  RETURN jsonb_build_object('status','success','deck_id',v_out_id,'message','บันทึกเด็ค 40 ใบ และตั้งเป็นเด็คหลักเรียบร้อย!');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_sell_cards(p_sell_all_excess BOOLEAN DEFAULT FALSE, p_card_id UUID DEFAULT NULL, p_qty INTEGER DEFAULT 1)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rec RECORD; v_keep INTEGER; v_sell_qty INTEGER;
  v_total_mtc NUMERIC := 0; v_total_sold INTEGER := 0;
  v_card public.tcg_cards%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  IF p_sell_all_excess THEN
    FOR v_rec IN
      SELECT uc.card_id, uc.quantity, c.card_type, c.sell_price
      FROM public.tcg_user_cards uc JOIN public.tcg_cards c ON c.id = uc.card_id
      WHERE uc.user_id = v_uid FOR UPDATE OF uc
    LOOP
      v_keep := CASE WHEN v_rec.card_type = 'Domain Character' THEN 1 ELSE 3 END;
      IF v_rec.quantity > v_keep THEN
        v_sell_qty := v_rec.quantity - v_keep;
        UPDATE public.tcg_user_cards SET quantity = v_keep WHERE user_id = v_uid AND card_id = v_rec.card_id;
        v_total_mtc := v_total_mtc + (v_sell_qty * v_rec.sell_price);
        v_total_sold := v_total_sold + v_sell_qty;
      END IF;
    END LOOP;
    IF v_total_sold = 0 THEN RETURN jsonb_build_object('status','error','message','ไม่มีการ์ดส่วนเกินที่ขายได้'); END IF;
  ELSE
    IF p_card_id IS NULL OR p_qty <= 0 THEN RETURN jsonb_build_object('status','error','message','ข้อมูลไม่ถูกต้อง'); END IF;
    SELECT * INTO v_card FROM public.tcg_cards WHERE id = p_card_id;
    SELECT quantity INTO v_sell_qty FROM public.tcg_user_cards WHERE user_id = v_uid AND card_id = p_card_id FOR UPDATE;
    IF COALESCE(v_sell_qty, 0) < p_qty THEN RETURN jsonb_build_object('status','error','message','จำนวนการ์ดในคลังไม่เพียงพอ'); END IF;
    UPDATE public.tcg_user_cards SET quantity = quantity - p_qty WHERE user_id = v_uid AND card_id = p_card_id;
    v_total_sold := p_qty;
    v_total_mtc := p_qty * COALESCE(v_card.sell_price, 50);
  END IF;

  UPDATE public.tcg_player_profiles SET game_coins = game_coins + v_total_mtc WHERE user_id = v_uid;
  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'TCG', v_total_mtc, format('ขายการ์ดคืนร้านกลาง %s ใบ (+%s MTC)', v_total_sold, v_total_mtc));
  RETURN jsonb_build_object('status','success','cash_gained',v_total_mtc,'sold_count',v_total_sold,'message', format('ขายการ์ด %s ใบสำเร็จ! ได้รับ %s MTC', v_total_sold, v_total_mtc));
END;
$$;

-- 7. ดันเจี้ยน PvE (4 Stamina, Save/Resume, Anti-Cheat Ledger, Boss Drops, Real-World Happiness)
CREATE OR REPLACE FUNCTION public.rpc_tcg_start_dungeon(p_floor INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_tprof public.tcg_player_profiles%ROWTYPE;
  v_dun public.tcg_dungeons%ROWTYPE;
  v_run_id UUID;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  PERFORM public.rpc_mw_refresh_stamina();
  SELECT * INTO v_dun FROM public.tcg_dungeons WHERE floor = p_floor;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบชั้นดันเจี้ยนนี้'); END IF;
  SELECT * INTO v_tprof FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  IF v_tprof.active_deck_id IS NULL THEN RETURN jsonb_build_object('status','error','message','กรุณาจัดเด็ค 40 ใบก่อนลงดันเจี้ยน'); END IF;
  IF p_floor > v_tprof.dungeon_floor THEN RETURN jsonb_build_object('status','error','message', format('ต้องผ่านชั้นที่ %s ก่อน', v_tprof.dungeon_floor)); END IF;
  IF v_tprof.game_stamina < 4 THEN RETURN jsonb_build_object('status','error','message','Stamina ไม่เพียงพอ (ใช้ 4 Stamina)'); END IF;

  UPDATE public.tcg_dungeon_runs SET status = 'abandoned', finished_at = NOW() WHERE user_id = v_uid AND status = 'playing';
  UPDATE public.tcg_player_profiles SET game_stamina = game_stamina - 4 WHERE user_id = v_uid;
  INSERT INTO public.tcg_dungeon_runs (user_id, floor, status) VALUES (v_uid, p_floor, 'playing') RETURNING id INTO v_run_id;
  RETURN jsonb_build_object('status','success','run_id',v_run_id,'dungeon',to_jsonb(v_dun));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pve_get_active_run()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_run public.tcg_dungeon_runs%ROWTYPE;
  v_dun public.tcg_dungeons%ROWTYPE;
BEGIN
  SELECT * INTO v_run FROM public.tcg_dungeon_runs
  WHERE user_id = auth.uid() AND status = 'playing' AND game_state IS NOT NULL
  ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO v_dun FROM public.tcg_dungeons WHERE floor = v_run.floor;
  RETURN jsonb_build_object('run', to_jsonb(v_run), 'dungeon', to_jsonb(v_dun));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pve_save_state(
  p_run_id UUID, p_state JSONB, p_turn INTEGER, p_player_hp INTEGER, p_boss_hp INTEGER, p_player_marks INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.tcg_dungeon_runs
  SET game_state = p_state, current_turn = p_turn, last_player_hp = p_player_hp, last_boss_hp = p_boss_hp, last_player_marks = p_player_marks, updated_at = NOW()
  WHERE id = p_run_id AND user_id = auth.uid() AND status = 'playing';
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pve_checkpoint(p_run_id UUID, p_turn INTEGER, p_player_hp INTEGER, p_boss_hp INTEGER, p_player_marks INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.tcg_dungeon_runs
  SET current_turn = p_turn, last_player_hp = p_player_hp, last_boss_hp = p_boss_hp, last_player_marks = p_player_marks, updated_at = NOW()
  WHERE id = p_run_id AND user_id = auth.uid() AND status = 'playing';
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pve_record_step(
  p_run_id TEXT, p_floor INTEGER, p_action_type TEXT, p_turn_num INTEGER,
  p_card_code TEXT DEFAULT NULL, p_client_mana_cost INTEGER DEFAULT 0, p_dmg_dealt INTEGER DEFAULT 0,
  p_player_hp INTEGER DEFAULT 0, p_boss_hp INTEGER DEFAULT 0, p_player_marks INTEGER DEFAULT 0, p_mana_left INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.tcg_pve_action_steps (run_id, user_id, floor, action_type, turn_num, card_code, client_mana_cost, dmg_dealt, player_hp, boss_hp, player_marks, mana_left)
  VALUES (p_run_id::UUID, auth.uid(), p_floor, p_action_type, p_turn_num, p_card_code, p_client_mana_cost, p_dmg_dealt, p_player_hp, p_boss_hp, p_player_marks, p_mana_left);
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pve_verify_victory(
  p_run_id TEXT, p_floor INTEGER, p_turn_num INTEGER, p_player_hp INTEGER, p_boss_hp INTEGER, p_player_marks INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_run public.tcg_dungeon_runs%ROWTYPE;
BEGIN
  SELECT * INTO v_run FROM public.tcg_dungeon_runs WHERE id = p_run_id::UUID AND user_id = auth.uid();
  IF NOT FOUND OR v_run.status <> 'playing' THEN RETURN jsonb_build_object('status','error','message','ไม่พบสถานะการต่อสู้ที่กำลังเล่นอยู่'); END IF;
  IF p_boss_hp > 0 AND p_player_marks < 7 THEN RETURN jsonb_build_object('status','error','message','เงื่อนไขชัยชนะยังไม่ครบ'); END IF;
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_pve_abandon_run(p_run_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.tcg_dungeon_runs SET status = 'abandoned', finished_at = NOW() WHERE id = p_run_id AND user_id = auth.uid() AND status = 'playing';
  RETURN jsonb_build_object('status','success');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_finish_dungeon(p_run_id UUID, p_won BOOLEAN, p_victory_type TEXT DEFAULT NULL, p_logs JSONB DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_run public.tcg_dungeon_runs%ROWTYPE;
  v_dun public.tcg_dungeons%ROWTYPE;
  v_tp public.tcg_player_profiles%ROWTYPE;
  v_cls public.math_world_classes%ROWTYPE;
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Bangkok')::DATE;
  v_mtc_gain NUMERIC; v_exp_gain INTEGER;
  v_new_exp INTEGER; v_new_lvl INTEGER; v_need_exp INTEGER;
  v_prog JSONB;
  v_relax INTEGER := 0; v_cur_relax_cnt INTEGER := 0;
  v_reward_cards JSONB := '[]'::jsonb; v_card public.tcg_cards%ROWTYPE;
  v_max_floor INTEGER; i INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','ยังไม่ได้เข้าสู่ระบบ'); END IF;
  SELECT * INTO v_run FROM public.tcg_dungeon_runs WHERE id = p_run_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_run.status <> 'playing' THEN RETURN jsonb_build_object('status','error','message','ไม่พบรอบการต่อสู้หรือจบรอบไปแล้ว'); END IF;

  UPDATE public.tcg_dungeon_runs SET status = CASE WHEN p_won THEN 'won' ELSE 'lost' END, finished_at = NOW() WHERE id = p_run_id;
  SELECT * INTO v_dun FROM public.tcg_dungeons WHERE floor = v_run.floor;
  SELECT * INTO v_tp FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;

  IF NOT p_won THEN
    UPDATE public.tcg_player_profiles SET losses = losses + 1 WHERE user_id = v_uid;
    INSERT INTO public.tcg_match_history (user_id, mode, result, opponent_name, stage_label, victory_type, turns, my_hp_left, opp_hp_left, reward_cash, reward_exp, logs_json)
    VALUES (v_uid, 'PVE', 'loss', v_dun.boss_name, v_dun.name, COALESCE(p_victory_type,'พ่ายแพ้'), COALESCE(v_run.current_turn,1), COALESCE(v_run.last_player_hp,0), COALESCE(v_run.last_boss_hp,0), 0, 0, COALESCE(p_logs,'[]'::jsonb));
    RETURN jsonb_build_object('status','success','won',false,'relax_bonus',0,'message','พ่ายแพ้ในดันเจี้ยน ลองปรับเด็คแล้วท้าทายใหม่นะ!');
  END IF;

  v_mtc_gain := v_dun.reward_cash;
  v_exp_gain := v_dun.reward_exp;
  IF v_tp.class_selected THEN
    SELECT * INTO v_cls FROM public.math_world_classes WHERE code = v_tp.class_code;
    IF FOUND THEN
      v_mtc_gain := ROUND(v_mtc_gain * (1 + COALESCE(v_cls.bonus_mtc_pct, 0) / 100.0));
      v_exp_gain := ROUND(v_exp_gain * (1 + COALESCE(v_cls.bonus_exp_pct, 0) / 100.0));
    END IF;
  END IF;

  v_new_lvl := v_tp.tcg_level;
  v_new_exp := v_tp.tcg_exp + v_exp_gain;
  v_need_exp := v_new_lvl * 100;
  WHILE v_new_exp >= v_need_exp LOOP
    v_new_exp := v_new_exp - v_need_exp;
    v_new_lvl := v_new_lvl + 1;
    v_need_exp := v_new_lvl * 100;
  END LOOP;

  v_prog := COALESCE(v_tp.class_progress, '{}'::jsonb);
  IF v_tp.class_selected AND v_cls.base_group IS NOT NULL THEN
    v_prog := jsonb_set(v_prog, ARRAY[v_cls.base_group], jsonb_build_object('level', v_new_lvl, 'exp', v_new_exp));
  END IF;

  v_cur_relax_cnt := CASE WHEN v_tp.relax_bonus_date = v_today THEN COALESCE(v_tp.relax_bonus_count, 0) ELSE 0 END;
  IF v_cur_relax_cnt < 2 THEN
    v_relax := 1;
    v_cur_relax_cnt := v_cur_relax_cnt + 1;
    UPDATE public.student_rpg_stats SET happiness = happiness + 1, updated_at = NOW() WHERE user_id = v_uid;
  END IF;

  SELECT COALESCE(MAX(floor), 10) INTO v_max_floor FROM public.tcg_dungeons;
  UPDATE public.tcg_player_profiles
  SET wins = wins + 1, tcg_level = v_new_lvl, tcg_exp = v_new_exp, class_progress = v_prog,
      game_coins = game_coins + v_mtc_gain,
      dungeon_floor = GREATEST(dungeon_floor, LEAST(v_max_floor, v_run.floor + 1)),
      relax_bonus_count = v_cur_relax_cnt, relax_bonus_date = v_today
  WHERE user_id = v_uid;

  FOR i IN 1..(v_dun.reward_packs * 2) LOOP
    SELECT * INTO v_card FROM public.tcg_cards WHERE card_type <> 'Domain Character' AND card_code NOT LIKE 'DM-BS%' ORDER BY random() LIMIT 1;
    INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, v_card.id, 1)
    ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + 1;
    v_reward_cards := v_reward_cards || jsonb_build_array(to_jsonb(v_card));
  END LOOP;

  INSERT INTO public.tcg_match_history (user_id, mode, result, opponent_name, stage_label, victory_type, turns, my_hp_left, opp_hp_left, reward_cash, reward_exp, logs_json)
  VALUES (v_uid, 'PVE', 'win', v_dun.boss_name, v_dun.name, COALESCE(p_victory_type,'Combat Victory'), COALESCE(v_run.current_turn,1), COALESCE(v_run.last_player_hp,0), COALESCE(v_run.last_boss_hp,0), v_mtc_gain, v_exp_gain, COALESCE(p_logs,'[]'::jsonb));
  INSERT INTO public.activity_logs (user_id, category, amount, detail)
  VALUES (v_uid, 'TCG', v_mtc_gain, format('พิชิตดันเจี้ยนชั้น %s (%s) +%s MTC +%s EXP', v_run.floor, v_dun.boss_name, v_mtc_gain, v_exp_gain));

  RETURN jsonb_build_object('status','success','won',true,'reward_mtc',v_mtc_gain,'reward_cash',v_mtc_gain,'reward_exp',v_exp_gain,'new_level',v_new_lvl,'reward_cards',v_reward_cards,'relax_bonus',v_relax);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_claim_boss_drop(p_run_id TEXT, p_floor INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_run public.tcg_dungeon_runs%ROWTYPE;
  v_dun public.tcg_dungeons%ROWTYPE;
  v_dom public.tcg_cards%ROWTYPE;
  v_deck_card public.tcg_cards%ROWTYPE;
  v_deck_drops JSONB := '[]'::jsonb;
  v_dom_drop JSONB := NULL;
  v_dom_rate NUMERIC;
BEGIN
  SELECT * INTO v_run FROM public.tcg_dungeon_runs WHERE id = p_run_id::UUID AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_run.status <> 'won' OR v_run.boss_drop_claimed THEN
    RETURN jsonb_build_object('status','success','deck_cards','[]'::jsonb,'domain_card',NULL);
  END IF;
  UPDATE public.tcg_dungeon_runs SET boss_drop_claimed = TRUE WHERE id = v_run.id;
  SELECT * INTO v_dun FROM public.tcg_dungeons WHERE floor = p_floor;

  IF random() <= 0.45 THEN
    SELECT * INTO v_deck_card FROM public.tcg_cards
    WHERE card_type <> 'Domain Character' AND (v_dun.boss_color = 'Multicolor' OR color = v_dun.boss_color)
    ORDER BY random() LIMIT 1;
    IF FOUND THEN
      INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, v_deck_card.id, 1)
      ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + 1;
      v_deck_drops := jsonb_build_array(to_jsonb(v_deck_card));
    END IF;
  END IF;

  v_dom_rate := CASE WHEN p_floor <= 3 THEN 3.0 WHEN p_floor <= 7 THEN 1.5 WHEN p_floor <= 9 THEN 0.8 ELSE 0.6 END;
  IF COALESCE(v_dun.boss_domain_card_code, '') <> '' AND (random() * 100) <= v_dom_rate THEN
    SELECT * INTO v_dom FROM public.tcg_cards WHERE card_code = v_dun.boss_domain_card_code;
    IF FOUND THEN
      INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, v_dom.id, 1)
      ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + 1;
      v_dom_drop := to_jsonb(v_dom);
    END IF;
  END IF;

  RETURN jsonb_build_object('status','success','deck_cards',v_deck_drops,'domain_card',v_dom_drop);
END;
$$;

-- 8. ตลาดซื้อขายการ์ด P2P & Admin TCG Management
CREATE OR REPLACE FUNCTION public.rpc_tcg_market_list(p_card_id UUID, p_qty INTEGER, p_price NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_own INTEGER; v_name TEXT; v_cname TEXT;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','Unauthorized'); END IF;
  IF p_qty < 1 OR p_price < 10 THEN RETURN jsonb_build_object('status','error','message','จำนวนต้อง >= 1 และราคาต่อใบ >= 10 MTC'); END IF;
  SELECT quantity INTO v_own FROM public.tcg_user_cards WHERE user_id = v_uid AND card_id = p_card_id FOR UPDATE;
  IF COALESCE(v_own, 0) < p_qty THEN RETURN jsonb_build_object('status','error','message','การ์ดในคลังไม่พอตั้งขาย'); END IF;

  SELECT full_name INTO v_name FROM public.profiles WHERE id = v_uid;
  SELECT name INTO v_cname FROM public.tcg_cards WHERE id = p_card_id;
  UPDATE public.tcg_user_cards SET quantity = quantity - p_qty WHERE user_id = v_uid AND card_id = p_card_id;

  INSERT INTO public.tcg_market_listings (seller_id, seller_name, card_id, quantity, price_per_card, status)
  VALUES (v_uid, COALESCE(v_name,'ผู้เล่น'), p_card_id, p_qty, ROUND(p_price), 'active');
  RETURN jsonb_build_object('status','success','message', format('ลงขาย %s x%s ใบ (ใบละ %s MTC) แล้ว', COALESCE(v_cname,'การ์ด'), p_qty, ROUND(p_price)));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_market_cancel(p_listing_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_l public.tcg_market_listings%ROWTYPE;
BEGIN
  SELECT * INTO v_l FROM public.tcg_market_listings WHERE id = p_listing_id AND seller_id = auth.uid() AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','ไม่พบรายการขายนี้'); END IF;
  UPDATE public.tcg_market_listings SET status = 'cancelled', updated_at = NOW() WHERE id = p_listing_id;
  INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_l.seller_id, v_l.card_id, v_l.quantity)
  ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + v_l.quantity;
  RETURN jsonb_build_object('status','success','message','ยกเลิกการขายและคืนการ์ดเข้าคลังแล้ว');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tcg_market_buy(p_listing_id UUID, p_buy_qty INTEGER DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_l public.tcg_market_listings%ROWTYPE;
  v_tp public.tcg_player_profiles%ROWTYPE;
  v_qty INTEGER; v_cost NUMERIC; v_cname TEXT;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status','error','message','Unauthorized'); END IF;
  SELECT * INTO v_l FROM public.tcg_market_listings WHERE id = p_listing_id AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','error','message','รายการนี้ถูกซื้อไปแล้วหรือถูกยกเลิก'); END IF;
  IF v_l.seller_id = v_uid THEN RETURN jsonb_build_object('status','error','message','ไม่สามารถซื้อการ์ดของตนเองได้'); END IF;

  v_qty := COALESCE(p_buy_qty, v_l.quantity);
  IF v_qty < 1 OR v_qty > v_l.quantity THEN RETURN jsonb_build_object('status','error','message','จำนวนที่ซื้อไม่ถูกต้อง'); END IF;
  v_cost := v_qty * v_l.price_per_card;

  SELECT * INTO v_tp FROM public.tcg_player_profiles WHERE user_id = v_uid FOR UPDATE;
  IF v_tp.game_coins < v_cost THEN RETURN jsonb_build_object('status','error','message','แมตคอย (MTC) ไม่เพียงพอ'); END IF;

  UPDATE public.tcg_player_profiles SET game_coins = game_coins - v_cost WHERE user_id = v_uid;
  UPDATE public.tcg_player_profiles SET game_coins = game_coins + v_cost WHERE user_id = v_l.seller_id;
  INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, v_l.card_id, v_qty)
  ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + v_qty;

  IF v_qty = v_l.quantity THEN
    UPDATE public.tcg_market_listings SET status = 'sold', buyer_id = v_uid, updated_at = NOW() WHERE id = p_listing_id;
  ELSE
    UPDATE public.tcg_market_listings SET quantity = quantity - v_qty, updated_at = NOW() WHERE id = p_listing_id;
    INSERT INTO public.tcg_market_listings (seller_id, seller_name, buyer_id, card_id, quantity, price_per_card, status)
    VALUES (v_l.seller_id, v_l.seller_name, v_uid, v_l.card_id, v_qty, v_l.price_per_card, 'sold');
  END IF;

  SELECT name INTO v_cname FROM public.tcg_cards WHERE id = v_l.card_id;
  INSERT INTO public.user_notifications (user_id, title, body, category)
  VALUES (v_l.seller_id, 'ขายการ์ดในตลาดสำเร็จ!', format('ขาย %s x%s ใบ รับ %s MTC', COALESCE(v_cname,'การ์ด'), v_qty, v_cost), 'success');
  INSERT INTO public.activity_logs (user_id, category, amount, detail) VALUES (v_uid, 'TCG', -v_cost, format('ซื้อการ์ดตลาดกลาง: %s x%s ใบ (-%s MTC)', COALESCE(v_cname,'การ์ด'), v_qty, v_cost));
  RETURN jsonb_build_object('status','success','message', format('ซื้อ %s x%s ใบ สำเร็จ!', COALESCE(v_cname,'การ์ด'), v_qty));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_grant_tcg(p_user_ids UUID[], p_card_id UUID DEFAULT NULL, p_qty INTEGER DEFAULT 1, p_exp INTEGER DEFAULT 0)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_uid UUID;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  FOREACH v_uid IN ARRAY p_user_ids LOOP
    INSERT INTO public.tcg_player_profiles (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
    IF p_card_id IS NOT NULL AND p_qty > 0 THEN
      INSERT INTO public.tcg_user_cards (user_id, card_id, quantity) VALUES (v_uid, p_card_id, p_qty)
      ON CONFLICT (user_id, card_id) DO UPDATE SET quantity = tcg_user_cards.quantity + p_qty;
    END IF;
    IF p_exp > 0 THEN UPDATE public.tcg_player_profiles SET tcg_exp = tcg_exp + p_exp WHERE user_id = v_uid; END IF;
  END LOOP;
  RETURN jsonb_build_object('status','success','message','มอบรางวัล Math TCG ให้นักเรียนเรียบร้อย!');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_tcg_sandbox_boost(p_user_ids UUID[], p_stamina INTEGER DEFAULT 999, p_floor INTEGER DEFAULT 10)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_uid UUID;
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  FOREACH v_uid IN ARRAY p_user_ids LOOP
    INSERT INTO public.tcg_player_profiles (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
    UPDATE public.tcg_player_profiles SET game_stamina = p_stamina, dungeon_floor = p_floor WHERE user_id = v_uid;
  END LOOP;
  RETURN jsonb_build_object('status','success','message', format('ตั้งค่า Stamina=%s และปลดล็อกถึงชั้น %s เรียบร้อย!', p_stamina, p_floor));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_delete_tcg_card(p_card_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  DELETE FROM public.tcg_cards WHERE id = p_card_id;
  RETURN jsonb_build_object('status','success','message','ลบการ์ดออกจากระบบแล้ว');
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_delete_tcg_dungeon(p_floor INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RETURN jsonb_build_object('status','error','message','Admin Only'); END IF;
  DELETE FROM public.tcg_dungeons WHERE floor = p_floor;
  RETURN jsonb_build_object('status','success','message', format('ลบดันเจี้ยนชั้น %s แล้ว', p_floor));
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_mw_refresh_stamina() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mw_set_character_name(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mw_select_class(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mw_topup_mtc(NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_claim_level_reward(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_claim_starter(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_open_packs(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_save_deck(UUID, TEXT, UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_sell_cards(BOOLEAN, UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_start_dungeon(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pve_get_active_run() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pve_save_state(UUID, JSONB, INTEGER, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pve_checkpoint(UUID, INTEGER, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pve_record_step(TEXT, INTEGER, TEXT, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pve_verify_victory(TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_pve_abandon_run(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_finish_dungeon(UUID, BOOLEAN, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_claim_boss_drop(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_market_list(UUID, INTEGER, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_market_cancel(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tcg_market_buy(UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_grant_tcg(UUID[], UUID, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_tcg_sandbox_boost(UUID[], INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_delete_tcg_card(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_delete_tcg_dungeon(INTEGER) TO authenticated;