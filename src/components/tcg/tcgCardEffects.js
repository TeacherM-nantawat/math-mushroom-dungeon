export function applyPlayerDomainEvent(G, evType, ctx = {}, addLog = () => {}) {
  const domEff = G.p.domain?.effect_type || '';
  if (!G.p.markCounts) G.p.markCounts = {};
  if (typeof G.p.turnMarks !== 'number') G.p.turnMarks = 0;

  const addMarkCapped = (key, n, maxPerKey, maxTotalTurn, msg) => {
    if (n <= 0 || G.p.marks >= 6) return;
    const usedKey = G.p.markCounts[key] || 0;
    if (usedKey >= maxPerKey) return;
    const remainTurn = maxTotalTurn - G.p.turnMarks;
    if (remainTurn <= 0) return;
    const actual = Math.min(n, remainTurn, 6 - G.p.marks);
    if (actual <= 0) return;

    G.p.markCounts[key] = usedKey + 1;
    G.p.turnMarks += actual;
    G.p.marks = Math.min(6, G.p.marks + actual);
    addLog(`${G.p.domain.name}: ${msg} (+${actual} Domain Mark)`);
  };

  if (evType === 'extra_draw') {
    if (domEff === 'domain_mark_spell') addMarkCapped('extra_draw', 1, 1, 2, 'จั่วการ์ดเพิ่มเติม');
    else if (domEff === 'domain_mark_boss_05' || domEff === 'domain_mark_boss_10') addMarkCapped('extra_draw', 1, 1, 3, 'จั่วการ์ดเพิ่มเติม');
  } else if (evType === 'summon_unit') {
    if (domEff === 'domain_mark_boss_01' && Number(ctx.cost) <= 2) {
      addMarkCapped('summon_low', 1, 1, 2, `อัญเชิญ Unit ค่าร่าย ${ctx.cost}`);
    }
  } else if (evType === 'play_field') {
    if (domEff === 'domain_mark_boss_06' && ctx.isNewFieldName !== false) {
      addMarkCapped('play_field', 2, 1, 3, 'เปิดใช้งาน Field ใหม่');
    }
  } else if (evType === 'cast_spell') {
    if (domEff === 'domain_mark_spell') {
      addMarkCapped('cast_spell', 1, 1, 2, 'ร่ายเวท Spell');
    } else if (domEff === 'domain_mark_boss_06' && ctx.isDamage) {
      addMarkCapped('cast_spell', 1, 1, 3, 'ร่ายเวทโจมตี');
    } else if (domEff === 'domain_mark_boss_09') {
      if (ctx.isInstant && (G.p.markCounts.cast_instant || 0) < 1) {
        addMarkCapped('cast_instant', 2, 1, 3, ctx.isReaction ? 'ร่าย Instant สวนกลับ' : 'ร่ายเวท Instant');
      } else {
        addMarkCapped('cast_spell', 1, 2, 3, 'ร่ายเวท Spell');
      }
    } else if (domEff === 'domain_mark_boss_10') {
      addMarkCapped('cast_spell', 1, 1, 3, 'ร่ายเวท Spell');
    }
  } else if (evType === 'hp_support') {
    if (domEff === 'domain_mark_survive') addMarkCapped('hp_support', 1, 1, 2, 'เสริม/ฟื้นฟูพลังชีวิต');
    else if (domEff === 'domain_mark_boss_04' || domEff === 'domain_mark_boss_10') addMarkCapped('hp_support', 1, 1, 3, 'เสริม/ฟื้นฟูพลังชีวิต');
  } else if (evType === 'attack_made') {
    if ((domEff === 'domain_mark_damage' || domEff === 'domain_mark_atk') && Number(ctx.dmg) >= 4) {
      addMarkCapped('dmg_hit', 1, 1, 2, `โจมตีแรง ${ctx.dmg} หน่วย`);
    } else if (domEff === 'domain_mark_boss_02' && Number(ctx.dmg) >= 5) {
      addMarkCapped('dmg_hit', 1, 1, 2, `โจมตีแรง ${ctx.dmg} หน่วย`);
    } else if (domEff === 'domain_mark_boss_07') {
      if (Number(ctx.dmg) >= 5) addMarkCapped('dmg_hit', 1, 1, 3, `โจมตีแรง ${ctx.dmg} หน่วย`);
      if (G.p.attacksThisTurn === 2) addMarkCapped('multi_atk_2', 1, 1, 3, 'โจมตีต่อเนื่องครบ 2 ครั้ง');
      if (G.p.attacksThisTurn === 3) addMarkCapped('multi_atk_3', 1, 1, 3, 'โจมตีต่อเนื่องครบ 3 ครั้ง');
    } else if (domEff === 'domain_mark_boss_10' && Number(ctx.dmg) >= 5) {
      addMarkCapped('dmg_hit', 1, 1, 3, `โจมตีแรง ${ctx.dmg} หน่วย`);
    }
  } else if (evType === 'kill_enemy_unit') {
    if (['domain_mark_damage', 'domain_mark_atk', 'domain_mark_boss_01'].includes(domEff)) {
      addMarkCapped('kill_unit', 1, 1, 2, 'ทำลาย Unit ศัตรู');
    }
  } else if (evType === 'unit_survive') {
    if (domEff === 'domain_mark_survive' || domEff === 'domain_mark_boss_03') {
      addMarkCapped('unit_survive', 1, 1, 2, 'Unit รอดชีวิตจากการต่อสู้');
    } else if (domEff === 'domain_mark_boss_08') {
      addMarkCapped('unit_survive', 1, 2, 3, 'Unit รอดชีวิตจากการต่อสู้');
    } else if (domEff === 'domain_mark_boss_10') {
      addMarkCapped('unit_survive', 1, 1, 3, 'Unit รอดชีวิตจากการต่อสู้');
    }
  } else if (evType === 'leave_main') {
    if (domEff === 'domain_mark_boss_02' && G.p.mana === 0) {
      G.p.zeroManaMarkDone = true;
      addMarkCapped('zero_mana', 1, 1, 2, 'ใช้ Mana เหลือ 0 พอดี');
    }
  } else if (evType === 'end_turn') {
    if (domEff === 'domain_mark_boss_03' && G.p.field.length >= 3) {
      addMarkCapped('end_turn', 1, 1, 2, 'มี Unit บนสนามครบ 3+ ตัว');
    }
    if (domEff === 'domain_mark_boss_04' && G.p.field.length >= 1 && G.p.field.length === G.b.field.length) {
      addMarkCapped('end_turn', 2, 1, 3, 'จำนวน Unit สมมาตรเท่าศัตรู');
    }
    if (domEff === 'domain_mark_boss_08' && G.p.hp >= 22 && !G.p.lostUnitThisTurn) {
      const pts = G.p.field.length >= 2 ? 2 : 1;
      addMarkCapped('end_turn', pts, 1, 3, G.p.field.length >= 2 ? 'ป้อมปราการ 4 มิติแข็งแกร่ง (HP≥22 & Unit≥2)' : 'ป้องกันป้อมปราการไร้ความสูญเสีย');
    }
    if (domEff === 'domain_mark_boss_10' && new Set(G.p.field.map((u) => u.color)).size >= 2) {
      addMarkCapped('end_turn', 1, 1, 3, 'มี Unit บนสนามตั้งแต่ 2 สีขึ้นไป');
    }
  }
}