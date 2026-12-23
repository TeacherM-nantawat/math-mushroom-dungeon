import Papa from 'papaparse';
import { supabase } from '../lib/supabaseClient.js';

export const CSV_TEMPLATES = {
  students_accounts: {
    label: '1. นักเรียนและบัญชีผู้ใช้ (ลงทะเบียน + เงินเริ่มต้น)',
    filename: 'sample_students_accounts.csv',
    headers: ['email', 'password', 'student_sid', 'full_name', 'class_name', 'room', 'initial_cash'],
    sampleRows: [
      ['somchai.k@school.ac.th', 'Math1234!', '00101', 'นายสมชาย ใจกล้า', 'ม.5', '5/1', '5000'],
      ['suda.m@school.ac.th', 'Math5678!', '00102', 'นางสาวสุดา มานะดี', 'ม.6', '6/2', '5000']
    ]
  },
  academic_scores: {
    label: '2. คะแนนผลการเรียน (Academic Scores)',
    filename: 'sample_academic_scores.csv',
    headers: ['email', 'midterm_score', 'midterm_full', 'final_score', 'final_full', 'special_score', 'special_full', 'total_score', 'grade', 'alert_msg'],
    sampleRows: [
      ['somchai.k@school.ac.th', '18', '20', '26', '30', '8', '10', '85.5', '4', 'ยอดเยี่ยมมาก!'],
      ['suda.m@school.ac.th', '12', '20', '15', '30', '5', '10', '52.0', '1', 'ระวังงานค้างส่ง']
    ]
  },
  careers: {
    label: '3. สายอาชีพ (Careers)',
    filename: 'sample_careers.csv',
    headers: ['code', 'name', 'category', 'pic_url', 'salary', 'req_knowledge', 'req_credit', 'req_money', 'upgrade_chance', 'tax_energy', 'tax_knowledge', 'tax_happiness', 'tax_credit', 'tax_money', 'bonus_type'],
    sampleRows: [
      ['TECH01', 'นักคำนวณฝึกหัด', 'สายเทคโนโลยี', '', '3000', '10', '10', '500', '100', '-2', '0', '0', '0', '-300', ''],
      ['TECH02', 'วิศวกรข้อมูล', 'สายเทคโนโลยี', '', '7500', '35', '30', '3000', '70', '-4', '0', '-1', '0', '-750', 'กองทุนสะสม 10%']
    ]
  },
  stocks: {
    label: '4. ตลาดหุ้น 8 ตัว (Stocks)',
    filename: 'sample_stocks.csv',
    headers: ['symbol', 'name', 'market_type', 'sector', 'risk_level', 'current_price', 'prev_price', 'volatility_min', 'volatility_max'],
    sampleRows: [
      ['SET-PYTH', 'บมจ. ปีทาโกรัส โครงสร้างไทย', 'TH', 'อสังหาริมทรัพย์', 'ต่ำ', '120', '120', '-4', '5'],
      ['US-EULER', 'Euler Quantum AI Corp.', 'GLOBAL', 'เทคโนโลยีสหรัฐฯ', 'สูง', '450', '450', '-12', '15'],
      ['CRY-PRIME', 'PrimeCoin Protocol', 'CRYPTO', 'สินทรัพย์ดิจิทัล', 'ผันผวนสูงมาก', '1200', '1200', '-25', '30']
    ]
  },
  businesses: {
    label: '5. ธุรกิจส่วนตัว (Businesses)',
    filename: 'sample_businesses.csv',
    headers: ['code', 'name', 'pic_url', 'price', 'weekly_income', 'description', 'max_branches'],
    exportHeaders: ['code', 'name', 'pic_url', 'price', 'weekly_income', 'description', 'max_branches', 'map_zone', 'pos_x', 'pos_y'],
    sampleRows: [
      ['BZ01', 'ซุ้มชาเห็ดเรืองแสง', '', '8000', '1200', 'เครื่องดื่มฟื้นฟูพลังประจำดันเจี้ยน', '5', 'ตลาดเริ่มต้น', '16', '22'],
      ['BZ10', 'อพาร์ทเม้นท์ให้เช่า', '', '85000', '12000', 'อสังหาริมทรัพย์ระดับสูง', '3', 'ย่านอสังหาฯ ทองคำ', '78', '78']
    ]
  },
  shop_items: {
    label: '6. สินค้าสหกรณ์ (Shop Items)',
    filename: 'sample_shop_items.csv',
    headers: ['code', 'name', 'pic_url', 'price', 'max_qty', 'stat_energy', 'stat_knowledge', 'stat_happiness', 'stat_credit', 'special_effect', 'is_open'],
    sampleRows: [
      ['POTION01', 'น้ำยาเห็ดฟื้นฟูกาย', '', '450', '5', '5', '0', '2', '0', '', 'true'],
      ['CHARM01', 'เครื่องรางลุ้นโชค', '', '1200', '3', '0', '0', '0', '0', 'โชค25', 'true']
    ]
  },
  fate_cards: {
    label: '7. การ์ดเสี่ยงดวงรายสัปดาห์ (Fate Cards)',
    filename: 'sample_fate_cards.csv',
    headers: ['name', 'pic_front', 'pic_back', 'money', 'energy', 'knowledge', 'happiness', 'credit', 'luck'],
    sampleRows: [
      ['พรแห่งเห็ดทองคำ (โชคดี)', '', '', '3500', '3', '2', '2', '1', '2'],
      ['หลงทางในเขาวงกต (โชคร้าย)', '', '', '-1500', '-4', '0', '-2', '0', '0']
    ]
  },
  global_events: {
    label: '8. เหตุการณ์โลก (Global Events)',
    filename: 'sample_global_events.csv',
    headers: ['title', 'description', 'pic_front', 'pic_back', 'money', 'energy', 'knowledge', 'happiness', 'credit', 'luck'],
    sampleRows: [
      ['ยุคทองแห่งสปอร์คณิตศาสตร์', 'เศรษฐกิจดันเจี้ยนบูม นักผจญภัยทุกคนได้รับปันผล', '', '', '5000', '2', '2', '3', '2', '1'],
      ['พายุสปอร์พิษพัดถล่ม', 'ค่ารักษาพยาบาลพุ่งสูงขึ้นทั้งอาณาจักร', '', '', '-3000', '-5', '0', '-3', '0', '0']
    ]
  },
  tcg_cards: {
    label: '9. การ์ด Math TCG (Core Set 1.0)',
    filename: 'sample_tcg_cards.csv',
    headers: ['card_code', 'name', 'card_type', 'color', 'math_domain', 'rarity', 'mana_cost', 'atk', 'hp', 'spell_timing', 'effect_type', 'effect_data', 'domain_victory_text', 'description', 'art_url', 'sell_price'],
    sampleRows: [
      ['DM-Y01', 'Arithos, Sovereign of Primes', 'Domain Character', 'Yellow', 'Number & Algebra', 'UR', '0', '3', '30', '', 'domain_mark_atk', '{"target_marks":6}', 'สะสมครบ 6 Domain Marks จากการสร้างความเสียหายส่วนเกินหรือเร่ง ATK', 'ตัวละครหลักสีเหลืองสายโจมตีเร็ว', '', '0'],
      ['UN-Y01', 'หุ่นรบเลขคณิต', 'Unit', 'Yellow', 'Number & Algebra', 'C', '2', '3', '3', '', 'none', '{}', '', 'นักรบพื้นฐานสายจำนวน', '', '50'],
      ['SP-B01', 'สมการความน่าจะเป็น', 'Spell', 'Blue', 'Statistics & Probability', 'R', '3', '0', '0', 'Instant', 'draw', '{"count":2}', '', 'จั่วการ์ด 2 ใบ', '', '150']
    ]
  },
  tcg_dungeons: {
    label: '10. ดันเจี้ยนไต่ระดับ (Math TCG Dungeons)',
    filename: 'sample_tcg_dungeons.csv',
    headers: ['floor', 'name', 'boss_name', 'boss_color', 'boss_hp', 'boss_atk', 'difficulty', 'reward_cash', 'reward_exp', 'reward_packs'],
    exportHeaders: ['floor', 'name', 'boss_name', 'boss_color', 'boss_hp', 'boss_atk', 'difficulty', 'reward_cash', 'reward_exp', 'reward_packs', 'boss_art_url'],
    sampleRows: [
      ['1', 'ชั้นที่ 1: โถงเห็ดเลขคณิต', 'สไลม์เศษส่วน', 'Yellow', '20', '2', 'ง่าย', '1000', '50', '1', ''],
      ['2', 'ชั้นที่ 2: วิหารเรขาคณิต', 'โกเล็มพีระมิด', 'Red', '35', '3', 'ปานกลาง', '2500', '120', '2', '']
    ]
  },
  math_world_classes: {
    label: '11. คลาสตัวละคร Math World (Classes & Portraits)',
    filename: 'sample_math_world_classes.csv',
    headers: ['code', 'name', 'title_en', 'base_group', 'tier', 'req_level', 'upgrade_cost', 'icon_name', 'accent_color', 'description', 'pve_summary', 'econ_summary', 'pic_url'],
    exportHeaders: ['code', 'name', 'title_en', 'base_group', 'tier', 'req_level', 'upgrade_cost', 'icon_name', 'accent_color', 'description', 'pve_summary', 'econ_summary', 'pic_url', 'bonus_hp', 'bonus_atk', 'bonus_start_mana', 'bonus_unit_atk', 'bonus_spell_dmg', 'bonus_mtc_pct', 'bonus_exp_pct', 'bonus_luck_pct', 'pack_discount_pct', 'extra_draw_second'],
    sampleRows: [
      ['SWORD_1', 'นักดาบฝึกหัด', 'Blade Initiate', 'SWORD', '1', '1', '0', 'swords', '#f59e0b', 'นักรบสายบุกตะลุย', '+5 HP เริ่มต้น', '+10% MTC ดันเจี้ยน', '', '5', '1', '0', '0', '0', '10', '0', '0', '0', 'false'],
      ['MAGE_1', 'นักเวทสมการ', 'Arcane Calculator', 'MAGE', '1', '1', '0', 'wand-sparkles', '#8b5cf6', 'ผู้ร่ายเวทคำนวณ', '+1 Mana เริ่มต้น', '+10% EXP ดันเจี้ยน', '', '0', '0', '1', '0', '1', '0', '10', '0', '0', 'false']
    ]
  },
  assignments: {
    label: '12. รายการสั่งงานประจำชั้นเรียน (Assignments)',
    filename: 'sample_assignments.csv',
    headers: ['class_name', 'code', 'title'],
    sampleRows: [
      ['ม.5', 'HW1.1', 'แบบฝึกหัดเรื่องฟังก์ชัน'],
      ['ม.5', 'HW1.2', 'แบบฝึกหัดเรื่องเลขยกกำลัง']
    ]
  },
  news_ticker: {
    label: '13. ประกาศข่าวสารหน้าแรก (News Ticker)',
    filename: 'sample_news_ticker.csv',
    headers: ['title', 'amount_display', 'unit', 'detail', 'is_active'],
    sampleRows: [
      ['ค่าครองชีพสัปดาห์นี้', '500', 'MTB/สัปดาห์', 'เตรียมเงินสดให้พร้อมก่อนวันศุกร์ 17:00 น.', 'true']
    ]
  }
};

export function downloadSampleCsv(templateKey) {
  const tpl = CSV_TEMPLATES[templateKey];
  if (!tpl) throw new Error('ไม่พบแม่แบบ CSV ที่เลือก');

  const csvString = Papa.unparse({
    fields: tpl.exportHeaders || tpl.headers,
    data: tpl.sampleRows
  });

  const blob = new Blob(['\uFEFF' + csvString], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = tpl.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseCsvFile(file, templateKey) {
  return new Promise((resolve, reject) => {
    const tpl = CSV_TEMPLATES[templateKey];
    if (!tpl) return reject(new Error('ไม่พบแม่แบบตาราง'));

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (!results.data || results.data.length === 0) {
          return reject(new Error('ไม่พบข้อมูลในไฟล์ CSV'));
        }
        const fileHeaders = results.meta.fields || [];
        const missingCols = tpl.headers.filter((h) => !fileHeaders.includes(h));
        if (missingCols.length > 0) {
          return reject(new Error(`คอลัมน์ไม่ครบตามแม่แบบ ขาด: ${missingCols.join(', ')}`));
        }
        resolve(results.data);
      },
      error: (err) => reject(err)
    });
  });
}

export async function importCsvRowsToSupabase(templateKey, rows, onProgress) {
  let successCount = 0;
  const errors = [];

  if (templateKey === 'students_accounts') {
    const CHUNK_SIZE = 20;
    const prepared = rows.map((r, i) => {
      const cls = String(r.class_name || 'ม.5').trim();
      const rawAcad = r.use_academic !== undefined ? String(r.use_academic).trim().toLowerCase() : '';
      return {
        row_num: i + 2,
        email: String(r.email || '').trim().toLowerCase(),
        password: String(r.password || '').trim(),
        student_sid: String(r.student_sid || '').trim(),
        full_name: String(r.full_name || '').trim(),
        class_name: cls,
        room: String(r.room || '').trim(),
        initial_cash: Number(r.initial_cash) || 5000,
        use_academic: rawAcad === '' ? cls !== 'อื่น ๆ' : rawAcad !== 'false'
      };
    });

    for (let start = 0; start < prepared.length; start += CHUNK_SIZE) {
      const batch = prepared.slice(start, start + CHUNK_SIZE);
      try {
        const { data, error: fnErr } = await supabase.functions.invoke('admin-bulk-create-students', {
          body: { students: batch }
        });
        if (fnErr) {
          throw new Error(fnErr.message || 'ไม่สามารถเรียก Edge Function admin-bulk-create-students');
        }
        if (data?.status !== 'success') {
          throw new Error(data?.message || 'สร้างบัญชีฝั่งเซิร์ฟเวอร์ไม่สำเร็จ');
        }
        successCount += Number(data.successCount || 0);
        if (Array.isArray(data.errors) && data.errors.length > 0) {
          errors.push(...data.errors);
        }
      } catch (e) {
        errors.push(`ชุดข้อมูลแถว ${start + 2}–${start + batch.length + 1}: ${e.message}`);
      }
      if (onProgress) onProgress(Math.min(start + CHUNK_SIZE, prepared.length), prepared.length);
    }
    return { successCount, errors };
  }

  if (templateKey === 'academic_scores') {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const { data: prof } = await supabase
          .from('profiles')
          .select('id')
          .eq('email', String(r.email || '').trim().toLowerCase())
          .single();
        if (!prof) throw new Error('ไม่พบผู้ใช้อีเมลนี้ในระบบ');

        const { error } = await supabase.from('academic_scores').upsert({
          user_id: prof.id,
          midterm_score: Number(r.midterm_score) || 0,
          midterm_full: Number(r.midterm_full) || 20,
          final_score: Number(r.final_score) || 0,
          final_full: Number(r.final_full) || 30,
          special_score: Number(r.special_score) || 0,
          special_full: Number(r.special_full) || 10,
          total_score: Number(r.total_score) || 0,
          grade: String(r.grade || '-').trim(),
          alert_msg: String(r.alert_msg || '').trim(),
          updated_at: new Date().toISOString()
        });
        if (error) throw error;
        successCount++;
      } catch (e) {
        errors.push(`แถว ${i + 2} (${r.email}): ${e.message}`);
      }
      if (onProgress) onProgress(i + 1, rows.length);
    }
    return { successCount, errors };
  }

  const cleanRows = rows.map((r, idx) => {
    try {
      if (templateKey === 'careers') {
        return {
          code: r.code.trim(), name: r.name.trim(), category: r.category.trim(), pic_url: r.pic_url || '',
          salary: Number(r.salary) || 0, req_knowledge: Number(r.req_knowledge) || 0,
          req_credit: Number(r.req_credit) || 0, req_money: Number(r.req_money) || 0,
          upgrade_chance: Number(r.upgrade_chance) || 100, tax_energy: Number(r.tax_energy) || 0,
          tax_knowledge: Number(r.tax_knowledge) || 0, tax_happiness: Number(r.tax_happiness) || 0,
          tax_credit: Number(r.tax_credit) || 0, tax_money: Number(r.tax_money) || 0, bonus_type: r.bonus_type || ''
        };
      }
      if (templateKey === 'stocks') {
        return {
          symbol: r.symbol.trim(), name: r.name.trim(), market_type: r.market_type.trim(),
          sector: r.sector.trim(), risk_level: r.risk_level.trim(),
          current_price: Number(r.current_price) || 100, prev_price: Number(r.prev_price) || 100,
          volatility_min: Number(r.volatility_min) || -5, volatility_max: Number(r.volatility_max) || 5
        };
      }
      if (templateKey === 'businesses') {
        const row = {
          code: r.code.trim(), name: r.name.trim(), pic_url: r.pic_url || '',
          price: Number(r.price) || 0, weekly_income: Number(r.weekly_income) || 0,
          description: r.description || '', max_branches: Number(r.max_branches) || 3
        };
        if (r.map_zone !== undefined && String(r.map_zone).trim() !== '') row.map_zone = String(r.map_zone).trim();
        if (r.pos_x !== undefined && String(r.pos_x).trim() !== '') row.pos_x = Number(r.pos_x);
        if (r.pos_y !== undefined && String(r.pos_y).trim() !== '') row.pos_y = Number(r.pos_y);
        return row;
      }
      if (templateKey === 'shop_items') {
        return {
          code: r.code.trim(), name: r.name.trim(), pic_url: r.pic_url || '',
          price: Number(r.price) || 0, max_qty: Number(r.max_qty) || 5,
          stat_energy: Number(r.stat_energy) || 0, stat_knowledge: Number(r.stat_knowledge) || 0,
          stat_happiness: Number(r.stat_happiness) || 0, stat_credit: Number(r.stat_credit) || 0,
          special_effect: r.special_effect || '', is_open: String(r.is_open).toLowerCase() !== 'false'
        };
      }
      if (templateKey === 'fate_cards') {
        return {
          name: r.name.trim(), pic_front: r.pic_front || '', pic_back: r.pic_back || '',
          money: Number(r.money) || 0, energy: Number(r.energy) || 0,
          knowledge: Number(r.knowledge) || 0, happiness: Number(r.happiness) || 0,
          credit: Number(r.credit) || 0, luck: Number(r.luck) || 0
        };
      }
      if (templateKey === 'global_events') {
        return {
          title: r.title.trim(), description: r.description.trim(),
          pic_front: r.pic_front || '', pic_back: r.pic_back || '',
          money: Number(r.money) || 0, energy: Number(r.energy) || 0,
          knowledge: Number(r.knowledge) || 0, happiness: Number(r.happiness) || 0,
          credit: Number(r.credit) || 0, luck: Number(r.luck) || 0
        };
      }
      if (templateKey === 'tcg_cards') {
        return {
          card_code: r.card_code.trim(), name: r.name.trim(), card_type: r.card_type.trim(),
          color: r.color.trim(), math_domain: r.math_domain.trim(), rarity: r.rarity.trim(),
          mana_cost: Number(r.mana_cost) || 0, atk: Number(r.atk) || 0, hp: Number(r.hp) || 0,
          spell_timing: r.spell_timing || '', effect_type: r.effect_type || 'none',
          effect_data: r.effect_data ? JSON.parse(r.effect_data) : {},
          domain_victory_text: r.domain_victory_text || '', description: r.description || '',
          art_url: r.art_url || '', sell_price: Number(r.sell_price) || 50
        };
      }
      if (templateKey === 'tcg_dungeons') {
        const row = {
          floor: Number(r.floor), name: r.name.trim(), boss_name: r.boss_name.trim(),
          boss_color: r.boss_color.trim(), boss_hp: Number(r.boss_hp) || 20,
          boss_atk: Number(r.boss_atk) || 2, difficulty: r.difficulty.trim(),
          reward_cash: Number(r.reward_cash) || 1000, reward_exp: Number(r.reward_exp) || 50,
          reward_packs: Number(r.reward_packs) || 1,
          boss_art_url: r.boss_art_url ? String(r.boss_art_url).trim() : ''
        };
        if (r.boss_skill_code) row.boss_skill_code = String(r.boss_skill_code).trim();
        if (r.boss_skill_name) row.boss_skill_name = String(r.boss_skill_name).trim();
        if (r.boss_skill_desc) row.boss_skill_desc = String(r.boss_skill_desc).trim();
        if (r.boss_domain_card_code) row.boss_domain_card_code = String(r.boss_domain_card_code).trim();
        if (r.boss_deck_config) row.boss_deck_config = JSON.parse(r.boss_deck_config);
        return row;
      }
      if (templateKey === 'math_world_classes') {
        const row = {
          code: String(r.code || '').trim(),
          name: String(r.name || '').trim(),
          title_en: String(r.title_en || '').trim(),
          base_group: String(r.base_group || '').trim().toUpperCase(),
          tier: Number(r.tier) || 1,
          req_level: Number(r.req_level) || 1,
          upgrade_cost: Number(r.upgrade_cost) || 0,
          icon_name: String(r.icon_name || 'swords').trim(),
          accent_color: String(r.accent_color || '#2dd4bf').trim(),
          description: String(r.description || '').trim(),
          pve_summary: String(r.pve_summary || '').trim(),
          econ_summary: String(r.econ_summary || '').trim(),
          pic_url: String(r.pic_url || '').trim()
        };
        ['bonus_hp', 'bonus_atk', 'bonus_start_mana', 'bonus_unit_atk', 'bonus_spell_dmg', 'bonus_mtc_pct', 'bonus_exp_pct', 'bonus_luck_pct', 'pack_discount_pct'].forEach((col) => {
          if (r[col] !== undefined && String(r[col]).trim() !== '') row[col] = Number(r[col]);
        });
        if (r.extra_draw_second !== undefined && String(r.extra_draw_second).trim() !== '') {
          row.extra_draw_second = String(r.extra_draw_second).trim().toLowerCase() === 'true';
        }
        return row;
      }
      if (templateKey === 'assignments') {
        return {
          class_name: String(r.class_name || 'ม.5').trim(),
          code: String(r.code || '').trim(),
          title: String(r.title || '').trim()
        };
      }
      if (templateKey === 'news_ticker') {
        return {
          title: String(r.title || '').trim(),
          amount_display: String(r.amount_display || '').trim(),
          unit: String(r.unit || '').trim(),
          detail: String(r.detail || '').trim(),
          is_active: String(r.is_active).toLowerCase() !== 'false'
        };
      }
    } catch (parseErr) {
      errors.push(`แถว ${idx + 2}: รูปแบบ JSON/ตัวเลขไม่ถูกต้อง (${parseErr.message})`);
      return null;
    }
    return null;
  }).filter(Boolean);

  if (cleanRows.length > 0) {
    const conflictKey = {
      careers: 'code',
      stocks: 'symbol',
      businesses: 'code',
      shop_items: 'code',
      tcg_cards: 'card_code',
      tcg_dungeons: 'floor',
      math_world_classes: 'code'
    }[templateKey];

    const query = conflictKey
      ? supabase.from(templateKey).upsert(cleanRows, { onConflict: conflictKey })
      : supabase.from(templateKey).insert(cleanRows);

    const { error } = await query;
    if (error) {
      errors.push(`Supabase Error: ${error.message}`);
    } else {
      successCount = cleanRows.length;
    }
  }
  if (onProgress) onProgress(rows.length, rows.length);

  return { successCount, errors };
}

function triggerCsvDownload(filename, headers, rows) {
  const csvString = Papa.unparse({
    fields: headers,
    data: rows.map((r) => headers.map((h) => {
      const v = r[h];
      if (v === null || v === undefined) return '';
      if (typeof v === 'object') return JSON.stringify(v);
      return v;
    }))
  });
  const blob = new Blob(['\uFEFF' + csvString], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportDataToCsv(exportKey) {
  const dateTag = new Date().toISOString().slice(0, 10);

  if (exportKey === 'students_summary') {
    const [pRes, sRes, aRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('role', 'student').eq('is_test_account', false).order('class_name').order('student_sid'),
      supabase.from('student_rpg_stats').select('*'),
      supabase.from('academic_scores').select('*')
    ]);
    if (pRes.error) throw pRes.error;
    const sMap = {}; (sRes.data || []).forEach((s) => { sMap[s.user_id] = s; });
    const aMap = {}; (aRes.data || []).forEach((a) => { aMap[a.user_id] = a; });
    const headers = [
      'member_id', 'student_sid', 'full_name', 'nickname', 'class_name', 'room', 'email', 'status',
      'midterm_score', 'final_score', 'special_score', 'total_score', 'grade',
      'career_name', 'cash', 'bank_saving', 'bank_fixed', 'invest_value', 'debt', 'pension_total', 'net_worth',
      'energy', 'knowledge', 'happiness', 'credit', 'luck', 'available_points', 'equipped_title'
    ];
    const rows = (pRes.data || []).map((p) => {
      const s = sMap[p.id] || {};
      const a = aMap[p.id] || {};
      return {
        member_id: p.member_id, student_sid: p.student_sid, full_name: p.full_name, nickname: p.nickname || '',
        class_name: p.class_name, room: p.room || '', email: p.email, status: p.status || 'active',
        midterm_score: a.midterm_score ?? 0, final_score: a.final_score ?? 0, special_score: a.special_score ?? 0,
        total_score: a.total_score ?? 0, grade: a.grade || '-',
        career_name: s.career_name || '-', cash: s.cash ?? 0, bank_saving: s.bank_saving ?? 0, bank_fixed: s.bank_fixed ?? 0,
        invest_value: s.invest_value ?? 0, debt: s.debt ?? 0, pension_total: s.pension_total ?? 0, net_worth: s.net_worth ?? 0,
        energy: s.energy ?? 0, knowledge: s.knowledge ?? 0, happiness: s.happiness ?? 0, credit: s.credit ?? 0,
        luck: s.luck ?? 0, available_points: s.available_points ?? 0, equipped_title: s.equipped_title || ''
      };
    });
    triggerCsvDownload(`students_summary_${dateTag}.csv`, headers, rows);
    return rows.length;
  }

  if (exportKey === 'academic_archives') {
    const { data, error } = await supabase
      .from('academic_archives')
      .select('*')
      .order('academic_year', { ascending: false })
      .order('term_no', { ascending: false })
      .order('final_rank', { ascending: true });
    if (error) throw error;
    const headers = [
      'academic_year', 'term_no', 'final_rank', 'member_id', 'student_sid', 'full_name',
      'class_name', 'room', 'final_week', 'total_score', 'grade', 'cash', 'bank_total',
      'invest_value', 'debt', 'net_worth', 'career_name', 'equipped_title', 'tcg_level', 'tcg_wins', 'tcg_losses'
    ];
    triggerCsvDownload(`academic_archives_${dateTag}.csv`, headers, data || []);
    return (data || []).length;
  }

  if (exportKey === 'students_accounts') {
    const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    const headers = ['member_id', 'email', 'student_sid', 'full_name', 'nickname', 'class_name', 'room', 'role', 'status', 'use_academic'];
    triggerCsvDownload(`profiles_accounts_${dateTag}.csv`, headers, data || []);
    return (data || []).length;
  }

  if (exportKey === 'academic_scores') {
    const [pRes, aRes] = await Promise.all([
      supabase.from('profiles').select('id, email, full_name, class_name').eq('role', 'student').eq('is_test_account', false),
      supabase.from('academic_scores').select('*')
    ]);
    if (pRes.error) throw pRes.error;
    const aMap = {}; (aRes.data || []).forEach((a) => { aMap[a.user_id] = a; });
    const headers = ['email', 'midterm_score', 'midterm_full', 'final_score', 'final_full', 'special_score', 'special_full', 'total_score', 'grade', 'alert_msg'];
    const rows = (pRes.data || []).map((p) => {
      const sc = aMap[p.id] || {};
      return {
        email: p.email,
        midterm_score: sc.midterm_score ?? 0, midterm_full: sc.midterm_full ?? 20,
        final_score: sc.final_score ?? 0, final_full: sc.final_full ?? 30,
        special_score: sc.special_score ?? 0, special_full: sc.special_full ?? 10,
        total_score: sc.total_score ?? 0, grade: sc.grade || '-', alert_msg: sc.alert_msg || ''
      };
    });
    triggerCsvDownload(`academic_scores_${dateTag}.csv`, headers, rows);
    return rows.length;
  }

  const tpl = CSV_TEMPLATES[exportKey];
  if (!tpl) throw new Error('ไม่พบตารางที่ต้องการ Export');
  const { data, error } = await supabase.from(exportKey).select('*');
  if (error) throw error;
  const headers = tpl.exportHeaders || tpl.headers;
  triggerCsvDownload(`export_${exportKey}_${dateTag}.csv`, headers, data || []);
  return (data || []).length;
}