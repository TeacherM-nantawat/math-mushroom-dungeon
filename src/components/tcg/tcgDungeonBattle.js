import Swal from 'sweetalert2';
import { iconHtml, refreshIcons } from '../../lib/icons.js';
import { startDungeonRun, finishDungeonRun } from '../../services/tcgService.js';

export function renderTcgDungeonPane(containerEl, { bundle, rpg, onReload }) {
  const { dungeons, tcgProfile, decks, cardMap, allCards } = bundle;
  const activeDeck = decks.find((d) => d.id === tcgProfile.active_deck_id) || decks[0] || null;

  const renderTowerList = () => {
    const hasDeck = activeDeck && activeDeck.is_valid;
    containerEl.innerHTML = `
      <div class="fade-in">
        <div class="dungeon-panel" style="margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="color:var(--arcane-gold-light); display:flex; align-items:center; gap:8px;">
              ${iconHtml('castle', 20)} หอคอยดันเจี้ยนคณิตศาสตร์ (10 ชั้น)
            </h3>
            <p style="font-size:0.8rem; color:var(--text-secondary);">
              ปลดล็อกถึง: <b style="color:var(--spore-cyan);">ชั้นที่ ${tcgProfile.dungeon_floor}/10</b> &bull; ใช้ 2 พลังงานต่อการท้าทาย
            </p>
          </div>
          <span class="badge-arcane badge-cyan font-num">พลังงานของคุณ: ${rpg.energy}</span>
        </div>

        ${!hasDeck ? `
          <div class="dungeon-panel" style="border-color:rgba(239,68,68,0.45); color:#fca5a5; text-align:center;">
            กรุณารับ Starter Deck ฟรี หรือจัดเด็ค 40 ใบให้เรียบร้อยก่อนเข้าสู่ดันเจี้ยนครับ
          </div>
        ` : ''}

        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:12px;">
          ${dungeons.map((d) => {
            const unlocked = d.floor <= tcgProfile.dungeon_floor;
            const canFight = unlocked && hasDeck && Number(rpg.energy) >= 2;
            return `
              <div class="dungeon-panel tcg-color-${d.boss_color}" style="opacity:${unlocked ? 1 : 0.5};">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                  <span class="badge-arcane badge-gold font-num">FLOOR ${d.floor}</span>
                  <span class="badge-arcane badge-violet">${d.difficulty}</span>
                </div>
                <h4 style="color:#fff; font-size:0.98rem;">${d.name}</h4>
                <div style="font-size:0.8rem; color:var(--text-secondary); margin:4px 0 8px;">
                  บอส: <b style="color:#fca5a5;">${d.boss_name}</b> (ATK ${d.boss_atk} / HP ${d.boss_hp})
                </div>
                <div class="font-num" style="font-size:0.76rem; color:#10b981; margin-bottom:10px;">
                  รางวัล: +฿${Number(d.reward_cash).toLocaleString()} | +${d.reward_exp} EXP | +${d.reward_packs * 2} การ์ด
                </div>
                <button class="${canFight ? 'btn-arcane' : 'btn-ghost'}" style="width:100%; padding:8px; font-size:0.82rem;" ${!canFight ? 'disabled' : ''} data-fight-floor="${d.floor}">
                  ${unlocked ? (hasDeck ? `เข้าท้าทายบอส (2${iconHtml('zap', 13)})` : 'ต้องจัดเด็ค 40 ใบก่อน') : 'ยังไม่ปลดล็อก'}
                </button>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
    refreshIcons();

    containerEl.querySelectorAll('[data-fight-floor]').forEach((btn) => {
      btn.onclick = async () => {
        const floor = Number(btn.dataset.fightFloor);
        document.getElementById('global-loader').style.display = 'flex';
        try {
          const res = await startDungeonRun(floor);
          document.getElementById('global-loader').style.display = 'none';
          launchPveBattle(res.run_id, res.dungeon);
        } catch (err) {
          document.getElementById('global-loader').style.display = 'none';
          Swal.fire('เข้าดันเจี้ยนไม่ได้', err.message, 'error');
        }
      };
    });
  };

  // ==========================================================================
  // CORE SET 1.0 BATTLE SIMULATOR (6 Phases, Mana 0-15, Mulligan, Domain Mark)
  // ==========================================================================
  const launchPveBattle = async (runId, dungeon) => {
    const shuffle = (arr) => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    const pDomain = { ...cardMap[activeDeck.domain_card_id] };
    let pDeck = [];
    (activeDeck.cards_json || []).forEach((it) => {
      const c = cardMap[it.card_id];
      if (c) for (let k = 0; k < it.qty; k++) pDeck.push({ ...c, uid: `${c.id}_${k}_${Math.random()}` });
    });
    pDeck = shuffle(pDeck);

    // เด็คของบอส (สุ่ม Unit ตามสีบอส)
    const bossPool = allCards.filter((c) => c.card_type === 'Unit' && (dungeon.boss_color === 'Multicolor' || c.color === dungeon.boss_color));
    let bDeck = [];
    for (let i = 0; i < 40; i++) {
      const pick = bossPool[i % Math.max(1, bossPool.length)] || allCards.find((c) => c.card_type === 'Unit');
      bDeck.push({ ...pick, uid: `boss_${i}` });
    }
    bDeck = shuffle(bDeck);

    const G = {
      turn: 1,
      firstPlayer: Math.random() < 0.5 ? 'player' : 'boss',
      activeSide: 'player',
      phase: 'Mulligan', // Mulligan -> Main -> Battle
      selectedAttacker: null, // { type: 'domain' | 'unit', idx }
      logs: ['เตรียมเข้าสู่สนามประลอง! สุ่มสิทธิ์เริ่มก่อนเรียบร้อย'],
      p: {
        hp: Number(pDomain.hp), maxHp: Number(pDomain.hp), atk: Number(pDomain.atk),
        domain: pDomain, domainAttacked: false, marks: 0, mana: 0,
        deck: pDeck, hand: pDeck.splice(0, 5), field: [], fieldCard: null, graveyard: []
      },
      b: {
        hp: Number(dungeon.boss_hp), maxHp: Number(dungeon.boss_hp), atk: Number(dungeon.boss_atk),
        name: dungeon.boss_name, mana: 0, deck: bDeck, hand: bDeck.splice(0, 5), field: []
      },
      ended: false
    };

    const addLog = (msg) => {
      G.logs.unshift(`[T${G.turn}] ${msg}`);
      if (G.logs.length > 25) G.logs.pop();
    };

    // ทำ Mulligan (เลือกเปลี่ยนการ์ดเริ่มต้นได้ 1 ครั้ง แต่เสียสิทธิ์เริ่มก่อน)
    const mRes = await Swal.fire({
      title: 'ช่วงเตรียมเกม (Mulligan)',
      html: `
        <p style="font-size:0.84rem; margin-bottom:10px;">
          ผู้ได้สิทธิ์เริ่มก่อน: <b style="color:${G.firstPlayer === 'player' ? '#2dd4bf' : '#ef4444'};">${G.firstPlayer === 'player' ? 'คุณ' : dungeon.boss_name}</b><br>
          ติ๊กเลือกการ์ดที่ต้องการเปลี่ยน (หากเปลี่ยน จะเสียสิทธิ์เริ่มก่อนให้อีกฝ่าย)
        </p>
        <div style="display:grid; gap:6px; text-align:left; max-height:42vh; overflow-y:auto;">
          ${G.p.hand.map((c, i) => `
            <label style="display:flex; align-items:center; gap:8px; background:rgba(7,10,16,0.7); padding:8px; border-radius:8px; font-size:0.82rem;">
              <input type="checkbox" class="mul-chk" value="${i}" />
              <span class="tcg-mana-orb" style="width:22px;height:22px;font-size:0.72rem;">${c.mana_cost}</span>
              <span><b>${c.name}</b> (${c.card_type})</span>
            </label>
          `).join('')}
        </div>
      `,
      showDenyButton: true,
      confirmButtonText: 'ไม่เปลี่ยน (เก็บมือนี้)',
      denyButtonText: 'เปลี่ยนการ์ดที่เลือก (สลับคนเริ่ม)',
      confirmButtonColor: '#2dd4bf',
      denyButtonColor: '#f59e0b',
      allowOutsideClick: false
    });

    if (mRes.isDenied) {
      const idxs = [...document.querySelectorAll('.mul-chk:checked')].map((x) => Number(x.value)).sort((a, b) => b - a);
      if (idxs.length > 0) {
        idxs.forEach((i) => { G.p.deck.push(G.p.hand.splice(i, 1)[0]); });
        G.p.deck = shuffle(G.p.deck);
        for (let k = 0; k < idxs.length; k++) {
          if (G.p.deck.length > 0) G.p.hand.push(G.p.deck.shift());
        }
        G.firstPlayer = G.firstPlayer === 'player' ? 'boss' : 'player';
        addLog(`คุณทำ Mulligan เปลี่ยน ${idxs.length} ใบ (สิทธิ์เริ่มก่อนเป็นของ ${G.firstPlayer === 'player' ? 'คุณ' : G.b.name})`);
      }
    }

    const endGame = async (won, reason) => {
      if (G.ended) return;
      G.ended = true;
      document.getElementById('global-loader').style.display = 'flex';
      try {
        const fin = await finishDungeonRun(runId, won);
        document.getElementById('global-loader').style.display = 'none';
        if (won) {
          await Swal.fire({
            icon: 'success',
            title: 'ชัยชนะในดันเจี้ยน!',
            html: `
              <p style="margin-bottom:10px;">${reason}</p>
              <div style="background:rgba(16,185,129,0.12); border:1px solid #10b981; padding:12px; border-radius:10px;" class="font-num">
                เงินรางวัล: <b>+฿${Number(fin.reward_cash).toLocaleString()}</b><br>
                TCG EXP: <b>+${fin.reward_exp}</b> (Lv.${fin.new_level})<br>
                ได้รับโบนัสการ์ด: <b>${fin.reward_cards?.length || 0} ใบ</b>
              </div>
            `,
            confirmButtonColor: '#2dd4bf'
          });
        } else {
          await Swal.fire({ icon: 'error', title: 'พ่ายแพ้!', text: reason || fin.message });
        }
        onReload();
      } catch (err) {
        document.getElementById('global-loader').style.display = 'none';
        Swal.fire('Error', err.message, 'error');
        renderTowerList();
      }
    };

    const drawCard = (side, count = 1, isExtra = false) => {
      const target = side === 'player' ? G.p : G.b;
      for (let i = 0; i < count; i++) {
        if (target.deck.length > 0) target.hand.push(target.deck.shift());
      }
      if (side === 'player' && isExtra && G.p.domain.effect_type === 'domain_mark_spell') {
        G.p.marks = Math.min(6, G.p.marks + 1);
        addLog('Probabilix Effect: จั่วการ์ดเพิ่ม รับ +1 Domain Mark!');
      }
    };

    const startPlayerTurn = () => {
      G.activeSide = 'player';
      const manaAdd = Math.min(10, G.turn);
      const fieldManaBonus = G.p.fieldCard?.effect_type === 'field_mana_boost' ? 1 : 0;
      G.p.mana = Math.min(15, G.p.mana + manaAdd + fieldManaBonus);
      G.p.domainAttacked = false;
      G.p.field.forEach((u) => { u.summonedThisTurn = false; u.attacked = false; });

      const skipT1Draw = G.turn === 1 && G.firstPlayer === 'player';
      if (!skipT1Draw) drawCard('player', 1, false);
      G.phase = 'Main';
      addLog(`เทิร์นของคุณ (รอบ ${G.turn}) | Mana +${manaAdd + fieldManaBonus} (รวม ${G.p.mana}/15)`);
      renderBoard();
    };

    const runBossTurn = async () => {
      G.activeSide = 'boss';
      G.phase = 'BossTurn';
      const manaAdd = Math.min(10, G.turn);
      G.b.mana = Math.min(15, G.b.mana + manaAdd);
      G.b.field.forEach((u) => { u.summonedThisTurn = false; u.attacked = false; });

      const skipT1Draw = G.turn === 1 && G.firstPlayer === 'boss';
      if (!skipT1Draw) drawCard('boss', 1, false);

      // บอสลง Unit จากมือ
      G.b.hand.sort((a, b) => a.mana_cost - b.mana_cost);
      while (G.b.hand.length > 0 && G.b.field.length < 5 && G.b.hand[0].mana_cost <= G.b.mana) {
        const u = G.b.hand.shift();
        G.b.mana -= u.mana_cost;
        G.b.field.push({ ...u, curHp: Number(u.hp), curAtk: Number(u.atk), summonedThisTurn: true, attacked: false });
        addLog(`${G.b.name} อัญเชิญ ${u.name} (${u.atk}/${u.hp})`);
      }

      // บอสโจมตี (ยกเว้นรอบที่ 1 ของผู้เริ่มก่อน)
      const canBossAttack = !(G.turn === 1 && G.firstPlayer === 'boss');
      if (canBossAttack) {
        for (const u of G.b.field) {
          if (!u.summonedThisTurn && !u.attacked) {
            u.attacked = true;
            if (G.p.field.length > 0 && Math.random() < 0.45) {
              const tIdx = Math.floor(Math.random() * G.p.field.length);
              const pu = G.p.field[tIdx];
              pu.curHp -= u.curAtk;
              u.curHp -= pu.curAtk;
              addLog(`${u.name} ปะทะ ${pu.name}!`);
              if (pu.curHp <= 0) G.p.field.splice(tIdx, 1);
            } else {
              G.p.hp -= u.curAtk;
              addLog(`${u.name} โจมตีคุณ -${u.curAtk} HP!`);
            }
          }
        }
        G.b.field = G.b.field.filter((u) => u.curHp > 0);
        G.p.hp -= G.b.atk;
        addLog(`${G.b.name} โจมตีตรงใส่คุณ -${G.b.atk} HP!`);
      }

      if (G.p.hp <= 0) return await endGame(false, `${G.b.name} ลด HP ของคุณเหลือ 0`);
      if (G.firstPlayer === 'player') G.turn += 1;
      startPlayerTurn();
    };

    const endPlayerTurn = async () => {
      // End Phase: เช็ค Domain Victory (6 Marks)
      if (G.p.marks >= 6) return await endGame(true, 'Domain Victory! สะสมครบ 6 Domain Marks!');
      // Hand Limit 7
      while (G.p.hand.length > 7) {
        const dropped = G.p.hand.pop();
        G.p.graveyard.push(dropped);
        addLog(`มือเกิน 7 ใบ: ทิ้ง ${dropped.name} ลง Graveyard`);
      }
      if (G.firstPlayer === 'boss') G.turn += 1;
      await runBossTurn();
    };

    const playHandCard = async (handIdx) => {
      if (G.phase !== 'Main') return Swal.fire('ไม่ใช่ Main Phase', 'ลงการ์ดได้เฉพาะช่วง Main Phase ครับ', 'info');
      const card = G.p.hand[handIdx];
      if (!card) return;
      if (card.mana_cost > G.p.mana) return Swal.fire('Mana ไม่พอ', `ต้องใช้ ${card.mana_cost} Mana`, 'warning');

      if (card.card_type === 'Unit') {
        if (G.p.field.length >= 5) return Swal.fire('สนามเต็ม', 'ลง Unit ได้สูงสุด 5 ใบ', 'warning');
        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        const fieldAtk = G.p.fieldCard?.effect_type === 'field_atk_boost' ? 1 : 0;
        const fieldHp = G.p.fieldCard?.effect_type === 'field_hp_boost' ? 2 : 0;
        const unit = {
          ...card,
          curAtk: Number(card.atk) + fieldAtk,
          curHp: Number(card.hp) + fieldHp,
          summonedThisTurn: true,
          attacked: false
        };
        if (card.effect_type === 'buff_self_atk') unit.curAtk += (card.effect_data?.atk || 1);
        if (card.effect_type === 'direct_damage_enemy') G.b.hp -= (card.effect_data?.damage || 2);
        if (card.effect_type === 'add_domain_mark') G.p.marks = Math.min(6, G.p.marks + 1);
        if (card.effect_type === 'draw') drawCard('player', card.effect_data?.count || 1, true);
        if (card.effect_type === 'gain_mana') G.p.mana = Math.min(15, G.p.mana + (card.effect_data?.mana || 1));
        if (card.effect_type === 'heal_domain') G.p.hp = Math.min(G.p.maxHp, G.p.hp + (card.effect_data?.heal || 3));
        if (card.effect_type === 'heal_all_units') G.p.field.forEach((u) => { u.curHp += (card.effect_data?.heal || 2); });
        if (card.effect_type === 'damage_enemy_unit' && G.b.field.length > 0) {
          G.b.field[0].curHp -= (card.effect_data?.damage || 2);
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
        }
        if (card.effect_type === 'damage_all_enemy_units') {
          G.b.field.forEach((u) => { u.curHp -= (card.effect_data?.damage || 2); });
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
        }
        G.p.field.push(unit);
        addLog(`ลง Unit: ${card.name} (${unit.curAtk}/${unit.curHp})`);
      } else if (card.card_type === 'Field') {
        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        if (G.p.fieldCard) G.p.graveyard.push(G.p.fieldCard);
        G.p.fieldCard = card;
        addLog(`เปิดใช้งาน Field: ${card.name}`);
      } else if (card.card_type === 'Spell') {
        G.p.mana -= card.mana_cost;
        G.p.hand.splice(handIdx, 1);
        G.p.graveyard.push(card);

        const eff = card.effect_type;
        const d = card.effect_data || {};
        if (eff === 'draw') drawCard('player', d.count || 2, true);
        else if (eff === 'gain_mana') G.p.mana = Math.min(15, G.p.mana + (d.mana || 3));
        else if (eff === 'direct_damage_enemy') G.b.hp -= (d.damage || 5);
        else if (eff === 'heal_domain') G.p.hp = Math.min(G.p.maxHp, G.p.hp + (d.heal || 5));
        else if (eff === 'buff_all_atk') G.p.field.forEach((u) => { u.curAtk += (d.atk || 2); });
        else if (eff === 'buff_all_hp') G.p.field.forEach((u) => { u.curHp += (d.hp || 3); });
        else if (eff === 'heal_all_units') G.p.field.forEach((u) => { u.curHp += (d.heal || 3); });
        else if (eff === 'buff_unit_atk' && G.p.field.length > 0) G.p.field[0].curAtk += (d.atk || 3);
        else if (eff === 'buff_unit_hp' && G.p.field.length > 0) G.p.field[0].curHp += (d.hp || 4);
        else if (eff === 'damage_enemy_unit' && G.b.field.length > 0) {
          G.b.field[0].curHp -= (d.damage || 4);
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
        } else if (eff === 'damage_all_enemy_units') {
          G.b.field.forEach((u) => { u.curHp -= (d.damage || 3); });
          G.b.field = G.b.field.filter((u) => u.curHp > 0);
        } else if (eff === 'add_domain_mark_and_buff') {
          G.p.marks = Math.min(6, G.p.marks + (d.marks || 1));
          G.p.atk += (d.atk || 2);
        } else if (eff === 'add_domain_mark_and_heal') {
          G.p.marks = Math.min(6, G.p.marks + (d.marks || 1));
          G.p.hp = Math.min(G.p.maxHp, G.p.hp + (d.heal || 6));
        } else if (eff === 'add_domain_mark_and_draw') {
          G.p.marks = Math.min(6, G.p.marks + (d.marks || 1));
          drawCard('player', d.count || 2, true);
        }

        if (G.p.domain.effect_type === 'domain_mark_spell' && !eff.startsWith('add_domain_mark')) {
          G.p.marks = Math.min(6, G.p.marks + 1);
        }
        addLog(`ร่าย Spell: ${card.name}`);
      }

      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      renderBoard();
    };

    const resolveAttack = async (targetType, targetIdx = 0) => {
      const atkObj = G.selectedAttacker;
      if (!atkObj) return;
      const dmg = atkObj.type === 'domain' ? G.p.atk : G.p.field[atkObj.idx].curAtk;
      const atkName = atkObj.type === 'domain' ? G.p.domain.name : G.p.field[atkObj.idx].name;

      if (atkObj.type === 'domain') G.p.domainAttacked = true;
      else G.p.field[atkObj.idx].attacked = true;

      if (targetType === 'boss') {
        G.b.hp -= dmg;
        addLog(`${atkName} โจมตี ${G.b.name} -${dmg} HP!`);
      } else {
        const enemyUnit = G.b.field[targetIdx];
        enemyUnit.curHp -= dmg;
        if (atkObj.type === 'unit') {
          const myUnit = G.p.field[atkObj.idx];
          myUnit.curHp -= enemyUnit.curAtk;
          addLog(`${myUnit.name} ปะทะ ${enemyUnit.name} (-${dmg} / -${enemyUnit.curAtk})`);
          if (myUnit.curHp > 0 && G.p.domain.effect_type === 'domain_mark_survive') {
            G.p.marks = Math.min(6, G.p.marks + 1);
            addLog('Geometra Effect: Unit รอดชีวิต รับ +1 Domain Mark!');
          }
        }
      }

      if (dmg >= 5 && G.p.domain.effect_type === 'domain_mark_damage') {
        G.p.marks = Math.min(6, G.p.marks + 1);
        addLog('Arithos Effect: ดาเมจ >= 5 รับ +1 Domain Mark!');
      }

      G.p.field = G.p.field.filter((u) => u.curHp > 0);
      G.b.field = G.b.field.filter((u) => u.curHp > 0);
      G.selectedAttacker = null;

      if (G.b.hp <= 0) return await endGame(true, `Combat Victory! โค่น ${G.b.name} สำเร็จ!`);
      renderBoard();
    };

    const renderBoard = () => {
      const canAttackPhase = G.phase === 'Battle' && !(G.turn === 1 && G.firstPlayer === 'player');
      containerEl.innerHTML = `
        <div class="tcg-battle-arena fade-in">
          <!-- HUD & Phases -->
          <div class="battle-hud-bar">
            <div class="font-num" style="font-size:0.82rem;">
              <b style="color:var(--arcane-gold-light);">รอบที่ ${G.turn}</b> &bull;
              Mana: <b style="color:#38bdf8;">${G.p.mana}/15</b> &bull;
              Domain Mark: <b style="color:#2dd4bf;">${G.p.marks}/6</b>
            </div>
            <div class="battle-phase-pills">
              <span class="battle-phase-pill">Start/Mana/Draw</span>
              <span class="battle-phase-pill ${G.phase === 'Main' ? 'active' : ''}">Main</span>
              <span class="battle-phase-pill ${G.phase === 'Battle' ? 'active' : ''}">Battle</span>
              <span class="battle-phase-pill">End</span>
            </div>
            <div style="display:flex; gap:6px;">
              ${G.phase === 'Main' ? `<button class="btn-gold" style="padding:6px 12px; font-size:0.78rem;" id="btn-to-battle">เข้าสู่ Battle</button>` : ''}
              <button class="btn-arcane" style="padding:6px 12px; font-size:0.78rem;" id="btn-end-turn">จบเทิร์น</button>
              <button class="btn-danger-outline" style="padding:6px 10px; font-size:0.75rem;" id="btn-surrender">ยอมแพ้</button>
            </div>
          </div>

          <!-- ฝั่งบอส -->
          <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(239,68,68,0.1); border:1.5px solid ${G.selectedAttacker ? '#ef4444' : 'rgba(239,68,68,0.35)'}; border-radius:14px; padding:10px 14px; cursor:${G.selectedAttacker ? 'crosshair' : 'default'};" id="boss-target-box">
            <div>
              <span class="badge-arcane badge-danger">BOSS FLOOR ${dungeon.floor}</span>
              <b style="color:#fff; margin-left:6px;">${G.b.name}</b>
              ${G.selectedAttacker ? '<span style="color:#fca5a5; font-size:0.75rem; margin-left:8px;">[คลิกเพื่อโจมตีบอส!]</span>' : ''}
            </div>
            <div class="font-num" style="font-size:0.9rem;">
              <span style="color:#f59e0b;">ATK ${G.b.atk}</span> &bull; <span style="color:#10b981;">HP <b>${G.b.hp}/${G.b.maxHp}</b></span>
            </div>
          </div>

          <!-- สนาม Unit ฝั่งบอส (5 ช่อง) -->
          <div class="battle-field-grid">
            ${Array.from({ length: 5 }, (_, i) => {
              const u = G.b.field[i];
              if (!u) return `<div class="battle-unit-slot">ว่าง</div>`;
              return `
                <div class="battle-unit-slot occupied ${G.selectedAttacker ? 'targetable' : ''}" data-hit-boss-unit="${i}">
                  <b style="color:#fca5a5;">${u.name}</b>
                  <div class="font-num" style="display:flex; justify-content:space-between;"><span>ATK ${u.curAtk}</span><span>HP ${u.curHp}</span></div>
                </div>
              `;
            }).join('')}
          </div>

          <!-- สนาม Unit ฝั่งผู้เล่น (5 ช่อง) -->
          <div class="battle-field-grid">
            ${Array.from({ length: 5 }, (_, i) => {
              const u = G.p.field[i];
              if (!u) return `<div class="battle-unit-slot">ช่อง Unit ${i + 1}</div>`;
              const ready = canAttackPhase && !u.summonedThisTurn && !u.attacked;
              const isSel = G.selectedAttacker?.type === 'unit' && G.selectedAttacker.idx === i;
              return `
                <div class="battle-unit-slot occupied ${ready ? 'ready-atk' : ''}" style="${isSel ? 'outline:2px solid #2dd4bf;' : ''}" data-atk-unit="${i}">
                  <b style="color:#fff;">${u.name}</b>
                  <div style="font-size:0.65rem; color:${u.summonedThisTurn ? '#94a3b8' : (u.attacked ? '#64748b' : '#fcd34d')};">
                    ${u.summonedThisTurn ? 'เพิ่งลงสนาม' : (u.attacked ? 'โจมตีแล้ว' : 'พร้อมโจมตี')}
                  </div>
                  <div class="font-num" style="display:flex; justify-content:space-between;"><span>ATK ${u.curAtk}</span><span>HP ${u.curHp}</span></div>
                </div>
              `;
            }).join('')}
          </div>

          <!-- ข้อมูล Domain ผู้เล่น + Field -->
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:rgba(45,212,191,0.1); border:1.5px solid ${canAttackPhase && !G.p.domainAttacked ? '#f59e0b' : 'var(--border-arcane)'}; border-radius:14px; padding:10px 14px; cursor:${canAttackPhase && !G.p.domainAttacked ? 'pointer' : 'default'};" id="player-domain-atk">
            <div>
              <b style="color:#fff;">${G.p.domain.name}</b>
              <span class="badge-arcane badge-cyan font-num" style="margin-left:6px;">เด็คเหลือ ${G.p.deck.length}</span>
              ${G.p.fieldCard ? `<span class="badge-arcane badge-violet" style="margin-left:4px;">Field: ${G.p.fieldCard.name}</span>` : ''}
            </div>
            <div class="font-num" style="font-size:0.9rem;">
              <span style="color:#f59e0b;">ATK ${G.p.atk}</span> &bull; <span style="color:#10b981;">HP <b>${G.p.hp}/${G.p.maxHp}</b></span>
            </div>
          </div>

          <!-- การ์ดบนมือ -->
          <div>
            <div style="font-size:0.76rem; color:var(--text-secondary);">การ์ดบนมือ (${G.p.hand.length}/7) — คลิกเพื่อลงสนามใน Main Phase</div>
            <div class="battle-hand-scroll">
              ${G.p.hand.map((c, idx) => `
                <div class="battle-hand-card tcg-color-${c.color}" data-play-hand="${idx}">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span class="tcg-mana-orb">${c.mana_cost}</span>
                    <span style="font-size:0.65rem; color:var(--text-secondary);">${c.card_type}</span>
                  </div>
                  <b style="color:#fff; font-size:0.78rem; line-height:1.2;">${c.name}</b>
                  <div style="font-size:0.68rem; color:var(--text-secondary);">${c.card_type === 'Unit' ? `ATK ${c.atk} / HP ${c.hp}` : c.description}</div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Battle Log -->
          <div class="battle-log-box">${G.logs.map((l) => `<div>${l}</div>`).join('')}</div>
        </div>
      `;
      refreshIcons();

      if (document.getElementById('btn-to-battle')) {
        document.getElementById('btn-to-battle').onclick = () => {
          if (G.turn === 1 && G.firstPlayer === 'player') {
            return Swal.fire('กติการอบที่ 1', 'ผู้เล่นคนแรกไม่สามารถโจมตีในเทิร์นที่ 1 ได้ กรุณากดจบเทิร์นครับ', 'info');
          }
          G.phase = 'Battle';
          renderBoard();
        };
      }

      document.getElementById('btn-end-turn').onclick = endPlayerTurn;
      document.getElementById('btn-surrender').onclick = async () => {
        const c = await Swal.fire({ icon: 'warning', title: 'ยอมแพ้การต่อสู้นี้?', showCancelButton: true });
        if (c.isConfirmed) await endGame(false, 'คุณกดยอมแพ้');
      };

      containerEl.querySelectorAll('[data-play-hand]').forEach((el) => {
        el.onclick = () => playHandCard(Number(el.dataset.playHand));
      });

      if (canAttackPhase) {
        containerEl.querySelectorAll('[data-atk-unit]').forEach((el) => {
          const i = Number(el.dataset.atkUnit);
          const u = G.p.field[i];
          if (u && !u.summonedThisTurn && !u.attacked) {
            el.onclick = () => { G.selectedAttacker = { type: 'unit', idx: i }; renderBoard(); };
          }
        });
        if (!G.p.domainAttacked) {
          document.getElementById('player-domain-atk').onclick = () => { G.selectedAttacker = { type: 'domain', idx: -1 }; renderBoard(); };
        }
      }

      if (G.selectedAttacker) {
        document.getElementById('boss-target-box').onclick = () => resolveAttack('boss');
        containerEl.querySelectorAll('[data-hit-boss-unit]').forEach((el) => {
          el.onclick = () => resolveAttack('unit', Number(el.dataset.hitBossUnit));
        });
      }
    };

    if (G.firstPlayer === 'boss') await runBossTurn();
    else startPlayerTurn();
  };

  renderTowerList();
}