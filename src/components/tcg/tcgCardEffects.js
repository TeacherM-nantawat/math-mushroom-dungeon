export const TARGET_DOMAIN_MARKS = 7;

export function getTurnMarkCap(turnNum = 1) {
  return Number(turnNum || 1) <= 2 ? 1 : 2;
}

export function grantPlayerMarksCapped(G, rawAmount, sourceMsg, addLog = () => {}, countKey = null) {
  if (!G?.p) return 0;
  if (!G.p.markCounts) G.p.markCounts = {};
  if (typeof G.p.turnMarks !== 'number') G.p.turnMarks = 0;

  if (G.p.marks >= TARGET_DOMAIN_MARKS) return 0;
  const turnCap = getTurnMarkCap(G.turn);
  const remainTurn = turnCap - G.p.turnMarks;
  if (remainTurn <= 0) return 0;

  const actual = Math.min(Math.max(0, Number(rawAmount) || 0), remainTurn, TARGET_DOMAIN_MARKS - G.p.marks);
  if (actual <= 0) return 0;

  if (countKey) G.p.markCounts[countKey] = (G.p.markCounts[countKey] || 0) + 1;
  G.p.turnMarks += actual;
  G.p.marks = Math.min(TARGET_DOMAIN_MARKS, G.p.marks + actual);
  addLog(`${sourceMsg} (+${actual} Domain Mark [${G.p.marks}/${TARGET_DOMAIN_MARKS}])`);
  return actual;
}

export function applyPlayerDomainEvent(G, evType, ctx = {}, addLog = () => {}) {
  const domEff = G.p.domain?.effect_type || '';
  if (!G.p.markCounts) G.p.markCounts = {};
  if (typeof G.p.turnMarks !== 'number') G.p.turnMarks = 0;

  const addMarkCapped = (key, maxPerKey, msg) => {
    const usedKey = G.p.markCounts[key] || 0;
    if (usedKey >= maxPerKey) return 0;
    return grantPlayerMarksCapped(G, 1, `${G.p.domain.name}: ${msg}`, addLog, key);
  };

  if (evType === 'extra_draw') {
    if (domEff === 'domain_mark_boss_05') {
      addMarkCapped('extra_draw', 1, 'จั่วการ์ดเพิ่มเติม');
    }
  } else if (evType === 'summon_unit') {
    if (domEff === 'domain_mark_boss_01' && Number(ctx.cost) <= 2) {
      addMarkCapped('summon_low', 1, `อัญเชิญ Unit ค่าร่าย ${ctx.cost}`);
    }
  } else if (evType === 'play_field') {
    // domain_mark_boss_06 ย้ายไปตรวจการมี Field อยู่บนสนามตอน end_turn แทน
  } else if (evType === 'cast_spell') {
    if (domEff === 'domain_mark_spell') {
      addMarkCapped('cast_spell', 1, 'ร่ายเวท Spell');
    } else if (domEff === 'domain_mark_boss_06' && ctx.isDamage) {
      addMarkCapped('cast_spell', 1, 'ร่ายเวทโจมตี');
    } else if (domEff === 'domain_mark_boss_09') {
      if (ctx.isReaction) {
        addMarkCapped('cast_instant', 1, 'ร่าย Instant สวนกลับ');
      } else {
        addMarkCapped('cast_spell', 1, 'ร่ายเวท Spell');
      }
    }
  } else if (evType === 'hp_support') {
    if (['domain_mark_survive', 'domain_mark_boss_04'].includes(domEff)) {
      addMarkCapped('hp_support', 1, 'เสริม/ฟื้นฟูพลังชีวิต');
    }
  } else if (evType === 'overheal_red') {
    if (['domain_mark_survive', 'domain_mark_boss_03', 'domain_mark_boss_04', 'domain_mark_boss_08'].includes(domEff) && Number(ctx.overheal || 0) >= 2) {
      addMarkCapped('overheal_red', 1, `ป้อมปราการ Overheal +${ctx.overheal} หน่วย`);
    }
  } else if (evType === 'attack_made') {
    if ((domEff === 'domain_mark_damage' || domEff === 'domain_mark_atk') && Number(ctx.dmg) >= 4) {
      addMarkCapped('dmg_hit', 1, `โจมตีแรง ${ctx.dmg} หน่วย`);
    } else if (domEff === 'domain_mark_boss_02' && Number(ctx.dmg) >= 5) {
      addMarkCapped('dmg_hit', 1, `โจมตีแรง ${ctx.dmg} หน่วย`);
    } else if (domEff === 'domain_mark_boss_07') {
      if (Number(ctx.dmg) >= 5) addMarkCapped('dmg_hit', 1, `โจมตีแรง ${ctx.dmg} หน่วย`);
      if (G.p.attacksThisTurn === 2) addMarkCapped('multi_atk_2', 1, 'โจมตีต่อเนื่องครบ 2 ครั้ง');
    } else if (domEff === 'domain_mark_boss_10' && Number(ctx.dmg) >= 5) {
      addMarkCapped('dmg_hit', 1, `โจมตีแรง ${ctx.dmg} หน่วย`);
    }
  } else if (evType === 'kill_enemy_unit') {
    if (['domain_mark_damage', 'domain_mark_atk', 'domain_mark_boss_01'].includes(domEff)) {
      addMarkCapped('kill_unit', 1, 'ทำลาย Unit ศัตรู');
    }
  } else if (evType === 'unit_survive') {
    if (['domain_mark_survive', 'domain_mark_boss_03', 'domain_mark_boss_08', 'domain_mark_boss_10'].includes(domEff)) {
      addMarkCapped('unit_survive', 1, 'Unit รอดชีวิตจากการต่อสู้');
    }
  } else if (evType === 'leave_main') {
    if (domEff === 'domain_mark_boss_02' && G.p.mana <= 1) {
      G.p.zeroManaMarkDone = true;
      addMarkCapped('zero_mana', 1, 'ใช้ Mana เหลือ ≤1');
    }
  } else if (evType === 'end_turn') {
    if (domEff === 'domain_mark_spell' && G.p.hand.length > (Array.isArray(G.b?.hand) ? G.b.hand.length : 0)) {
      addMarkCapped('end_turn', 1, 'มีการ์ดบนมือมากกว่าคู่แข่ง');
    }
    if (domEff === 'domain_mark_boss_03' && G.p.field.length >= 2) {
      addMarkCapped('end_turn', 1, 'มี Unit บนสนามครบ 2+ ตัว');
    }
    if (domEff === 'domain_mark_boss_04' && G.p.field.length >= 1 && G.p.field.length >= (Array.isArray(G.b?.field) ? G.b.field.length : 0)) {
      addMarkCapped('end_turn', 1, 'มี Unit บนสนามมากกว่าหรือเท่ากับคู่แข่ง');
    }
    if (domEff === 'domain_mark_boss_06' && Boolean(G.p.fieldCard)) {
      addMarkCapped('end_turn', 1, 'มี Field เปิดใช้งานอยู่บนสนาม');
    }
    if (domEff === 'domain_mark_boss_08' && G.p.hp >= 15 && !G.p.lostUnitThisTurn) {
      addMarkCapped('end_turn', 1, 'ป้องกันป้อมปราการไร้ความสูญเสีย (HP≥15)');
    }
    if (domEff === 'domain_mark_boss_10' && new Set(G.p.field.map((u) => u.color)).size >= 2) {
      addMarkCapped('end_turn', 1, 'มี Unit บนสนามตั้งแต่ 2 สีขึ้นไป');
    }
  }
}