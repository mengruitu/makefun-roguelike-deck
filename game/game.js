(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = 1280;
  const H = 720;
  const TAU = Math.PI * 2;

  const palette = {
    ink: '#0d0b0a',
    charcoal: '#171311',
    stone: '#28201b',
    stone2: '#3a2b22',
    ember: '#f26a2e',
    flame: '#ffb13b',
    gold: '#ffd477',
    cream: '#f5e1bd',
    muted: '#a99077',
    red: '#9b2f2c',
    green: '#72955a',
    blue: '#6d8fa0',
    card: '#2b201a',
    cardEdge: '#8c5a36'
  };

  const CARD_LIBRARY = {
    strike: { id: 'strike', name: 'Coalbrand', cost: 1, type: 'attack', damage: 7, icon: 'blade', text: 'Deal 7 damage.' },
    guard: { id: 'guard', name: 'Hearthguard', cost: 1, type: 'skill', block: 6, icon: 'shield', text: 'Gain 6 Block.' },
    bolt: { id: 'bolt', name: 'Ember Bolt', cost: 1, type: 'attack', damage: 5, draw: 1, icon: 'spark', text: 'Deal 5 damage. Draw 1.' },
    mend: { id: 'mend', name: 'Kindled Mend', cost: 2, type: 'skill', heal: 7, icon: 'heart', text: 'Heal 7 HP.' },
    flare: { id: 'flare', name: 'Flare Arc', cost: 2, type: 'attack', damage: 13, icon: 'flare', text: 'Deal 13 damage.' },
    bastion: { id: 'bastion', name: 'Ash Bastion', cost: 2, type: 'skill', block: 12, icon: 'shield', text: 'Gain 12 Block.' },
    stoke: { id: 'stoke', name: 'Stoke the Core', cost: 1, type: 'skill', strength: 2, icon: 'swirl', text: 'Gain 2 Emberpower.' },
    scorch: { id: 'scorch', name: 'Scorchstep', cost: 0, type: 'attack', damage: 3, block: 3, icon: 'spark', text: 'Deal 3 damage. Gain 3 Block.' },
    lantern: { id: 'lantern', name: 'Lantern Rite', cost: 1, type: 'skill', draw: 2, icon: 'lantern', text: 'Draw 2 cards.' },
    inferno: { id: 'inferno', name: 'Falling Sun', cost: 3, type: 'attack', damage: 22, icon: 'flare', text: 'Deal 22 damage.' }
  };

  const ROOMS = [
    { type: 'fight', label: 'Ash Hall' },
    { type: 'fight', label: 'Cinder Walk' },
    { type: 'elite', label: 'Iron Choir' },
    { type: 'fight', label: 'Ember Gallery' },
    { type: 'rest', label: 'Lantern Niche' },
    { type: 'fight', label: 'Soot Vault' },
    { type: 'fight', label: 'Bellows Stair' },
    { type: 'boss', label: 'Furnace Crown' }
  ];

  let uid = 1;
  let rngState = 0x6d2b79f5;
  let mouse = { x: -100, y: -100 };
  let state = 'title';
  let run = null;
  let combat = null;
  let rewardChoices = [];
  let hoverCard = -1;
  let particles = [];
  let banner = '';
  let bannerLife = 0;
  let shake = 0;
  let lastTime = performance.now();

  function rnd() {
    rngState += 0x6d2b79f5;
    let t = rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function card(id, upgraded = false) {
    return { ...CARD_LIBRARY[id], uid: uid++, upgraded };
  }

  function effective(c, key) {
    const base = c[key] || 0;
    if (!c.upgraded) return base;
    if (key === 'damage') return base + 3;
    if (key === 'block') return base + 3;
    if (key === 'heal') return base + 3;
    if (key === 'strength') return base + 1;
    return base;
  }

  function newRun() {
    rngState = 0x6d2b79f5;
    uid = 1;
    run = {
      maxHp: 72,
      hp: 72,
      block: 0,
      strength: 0,
      roomIndex: 0,
      cleared: 0,
      turns: 0,
      deck: [card('strike'), card('strike'), card('strike'), card('strike'), card('guard'), card('guard'), card('guard'), card('bolt'), card('bolt'), card('mend')]
    };
    combat = null;
    particles = [];
  }

  function shuffled(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function makeEnemy(kind, x, y) {
    const specs = {
      imp: { name: 'Ash Imp', hp: 30, pattern: [{ kind: 'attack', value: 7 }, { kind: 'buff', value: 2 }, { kind: 'attack', value: 9 }] },
      hound: { name: 'Cinder Hound', hp: 42, pattern: [{ kind: 'attack', value: 10 }, { kind: 'defend', value: 7 }, { kind: 'attack', value: 12 }] },
      sentinel: { name: 'Kiln Sentinel', hp: 68, pattern: [{ kind: 'defend', value: 10 }, { kind: 'attack', value: 15 }, { kind: 'buff', value: 3 }, { kind: 'attack', value: 18 }] },
      golem: { name: 'Furnace Golem', hp: 150, pattern: [{ kind: 'attack', value: 16 }, { kind: 'defend', value: 12 }, { kind: 'buff', value: 4 }, { kind: 'attack', value: 22 }, { kind: 'attack', value: 12 }] }
    };
    const s = specs[kind];
    return { kind, name: s.name, hp: s.hp, maxHp: s.hp, block: 0, power: 0, pattern: s.pattern, step: 0, x, y, dead: false };
  }

  function setupCombat(type) {
    let enemies;
    if (type === 'boss') {
      enemies = [makeEnemy('golem', 900, 280)];
    } else if (type === 'elite') {
      enemies = [makeEnemy('sentinel', 880, 285), makeEnemy('imp', 1075, 310)];
    } else if (run.roomIndex % 3 === 1) {
      enemies = [makeEnemy('hound', 870, 300), makeEnemy('imp', 1065, 305)];
    } else {
      enemies = [makeEnemy('imp', 900, 305), makeEnemy('imp', 1070, 315)];
    }
    combat = {
      draw: shuffled(run.deck),
      discard: [],
      hand: [],
      energy: 3,
      maxEnergy: 3,
      enemies,
      selected: 0,
      turn: 1,
      resolving: false
    };
    run.block = 0;
    drawCards(5);
    state = 'combat';
    say('Your flame, your turn');
  }

  function drawCards(n) {
    if (!combat) return;
    for (let i = 0; i < n; i++) {
      if (!combat.draw.length) {
        if (!combat.discard.length) return;
        combat.draw = shuffled(combat.discard);
        combat.discard = [];
      }
      if (combat.hand.length < 8) combat.hand.push(combat.draw.pop());
    }
  }

  function say(text) {
    banner = text;
    bannerLife = 1.5;
  }

  function spawnBurst(x, y, count = 14) {
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU;
      const s = 35 + rnd() * 90;
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, life: .45 + rnd() * .55, r: 2 + rnd() * 3 });
    }
  }

  function selectedEnemy() {
    if (!combat) return null;
    let e = combat.enemies[combat.selected];
    if (!e || e.dead) {
      const idx = combat.enemies.findIndex(v => !v.dead);
      combat.selected = Math.max(0, idx);
      e = combat.enemies[combat.selected];
    }
    return e;
  }

  function playCard(index) {
    if (!combat || combat.resolving) return;
    const c = combat.hand[index];
    if (!c || c.cost > combat.energy) {
      say('Not enough energy');
      return;
    }
    const target = selectedEnemy();
    if (c.type === 'attack' && !target) return;
    combat.energy -= c.cost;
    if (c.damage) {
      const raw = effective(c, 'damage') + run.strength;
      let dmg = raw;
      if (target.block) {
        const absorbed = Math.min(target.block, dmg);
        target.block -= absorbed;
        dmg -= absorbed;
      }
      target.hp -= dmg;
      spawnBurst(target.x, target.y - 45, 16);
      shake = 8;
      say(`${c.name} · ${raw} damage`);
      if (target.hp <= 0) {
        target.hp = 0;
        target.dead = true;
        spawnBurst(target.x, target.y, 30);
      }
    }
    if (c.block) run.block += effective(c, 'block');
    if (c.heal) run.hp = Math.min(run.maxHp, run.hp + effective(c, 'heal'));
    if (c.strength) run.strength += effective(c, 'strength');
    if (c.draw) drawCards(c.draw);
    combat.discard.push(c);
    combat.hand.splice(index, 1);
    if (combat.enemies.every(e => e.dead)) winCombat();
  }

  function endTurn() {
    if (!combat || combat.resolving) return;
    combat.resolving = true;
    combat.discard.push(...combat.hand);
    combat.hand = [];
    for (const e of combat.enemies) {
      if (e.dead) continue;
      const intent = e.pattern[e.step % e.pattern.length];
      if (intent.kind === 'attack') {
        let dmg = intent.value + e.power;
        const absorbed = Math.min(run.block, dmg);
        run.block -= absorbed;
        dmg -= absorbed;
        run.hp -= dmg;
        if (dmg) {
          spawnBurst(260, 318, 16);
          shake = 12;
        }
      } else if (intent.kind === 'defend') {
        e.block += intent.value;
      } else {
        e.power += intent.value;
      }
      e.step++;
    }
    run.hp = Math.max(0, run.hp);
    run.turns++;
    if (run.hp <= 0) {
      state = 'defeat';
      combat = null;
      return;
    }
    run.block = 0;
    combat.energy = combat.maxEnergy;
    combat.turn++;
    drawCards(5);
    combat.resolving = false;
    say(`Turn ${combat.turn}`);
  }

  function winCombat() {
    const wasBoss = ROOMS[run.roomIndex].type === 'boss';
    run.cleared = Math.max(run.cleared, run.roomIndex + 1);
    if (wasBoss) {
      state = 'victory';
      combat = null;
      return;
    }
    const pool = ['flare', 'bastion', 'stoke', 'scorch', 'lantern', 'inferno', 'bolt', 'guard'];
    rewardChoices = shuffled(pool).slice(0, 3).map(id => card(id));
    state = 'reward';
    combat = null;
  }

  function finishReward(chosen) {
    if (chosen) run.deck.push(chosen);
    run.roomIndex++;
    state = 'map';
  }

  function enterRoom(index) {
    if (index !== run.roomIndex) return;
    const room = ROOMS[index];
    if (room.type === 'rest') {
      state = 'rest';
      return;
    }
    setupCombat(room.type);
  }

  function finishRest(mode, cardIndex = -1) {
    if (mode === 'heal') {
      run.hp = Math.min(run.maxHp, run.hp + Math.ceil(run.maxHp * .3));
    } else if (mode === 'upgrade' && run.deck[cardIndex]) {
      run.deck[cardIndex].upgraded = true;
    } else {
      return;
    }
    run.cleared = Math.max(run.cleared, run.roomIndex + 1);
    run.roomIndex++;
    state = 'map';
  }

  function roundedRect(x, y, w, h, r, fill, stroke, lw = 1) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.lineWidth = lw;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function text(str, x, y, size = 18, color = palette.cream, align = 'left', weight = '400') {
    ctx.save();
    ctx.font = `${weight} ${size}px Georgia, serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  function drawBackdrop() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#090807');
    g.addColorStop(.58, '#17110e');
    g.addColorStop(1, '#24140d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = .2;
    for (let i = 0; i < 9; i++) {
      const x = 35 + i * 160;
      ctx.fillStyle = i % 2 ? '#241c18' : '#302119';
      ctx.fillRect(x, 0, 90, 420);
    }
    ctx.restore();
    drawArch(160, 120, 300, 390);
    drawArch(830, 105, 330, 405);
    drawTowerRibs();
    const glow = ctx.createRadialGradient(640, 550, 0, 640, 550, 480);
    glow.addColorStop(0, 'rgba(242,106,46,.15)');
    glow.addColorStop(1, 'rgba(242,106,46,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 100, W, 620);
    ctx.fillStyle = '#211610';
    ctx.fillRect(0, 440, W, 280);
    ctx.fillStyle = '#3b281d';
    ctx.fillRect(0, 441, W, 3);
    for (let i = 0; i < 34; i++) {
      const x = (i * 173 + 77) % W;
      const y = 470 + ((i * 97) % 210);
      const r = 1 + (i % 3);
      ctx.fillStyle = i % 2 ? '#a44925' : '#e07a32';
      ctx.globalAlpha = .18 + (i % 4) * .05;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawTowerRibs() {
    ctx.save();
    ctx.globalAlpha = .58;
    ctx.strokeStyle = '#493326';
    ctx.lineWidth = 5;
    for (let i = 0; i < 6; i++) {
      const y = 135 + i * 48;
      ctx.beginPath();
      ctx.moveTo(462, y);
      ctx.lineTo(820, y - 16);
      ctx.stroke();
      ctx.fillStyle = i % 2 ? '#36251b' : '#443023';
      ctx.beginPath();
      ctx.moveTo(462, y - 2);
      ctx.lineTo(820, y - 18);
      ctx.lineTo(820, y - 11);
      ctx.lineTo(462, y + 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,162,68,.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(481, 149);
    ctx.lineTo(801, 136);
    ctx.stroke();
    ctx.restore();
  }

  function drawArch(x, y, w, h) {
    ctx.save();
    ctx.fillStyle = '#090807';
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + w * .47);
    ctx.arc(x + w / 2, y + w * .47, w / 2, Math.PI, 0);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2b211c';
    ctx.lineWidth = 18;
    ctx.stroke();
    ctx.restore();
  }

  function drawLantern(x, y, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const glow = ctx.createRadialGradient(0, 2, 4, 0, 2, 56);
    glow.addColorStop(0, 'rgba(255,202,87,.75)');
    glow.addColorStop(1, 'rgba(255,122,42,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-60, -60, 120, 120);
    ctx.strokeStyle = '#815137';
    ctx.lineWidth = 4;
    ctx.strokeRect(-16, -22, 32, 45);
    ctx.fillStyle = '#ffb13b';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.quadraticCurveTo(14, 5, 0, 15);
    ctx.quadraticCurveTo(-12, 4, 0, -11);
    ctx.fill();
    ctx.restore();
  }

  function drawKeeper(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#0a0909';
    ctx.beginPath();
    ctx.moveTo(-70, 95);
    ctx.quadraticCurveTo(-54, -35, 0, -95);
    ctx.quadraticCurveTo(55, -35, 74, 95);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2b2421';
    ctx.beginPath();
    ctx.arc(0, -48, 49, Math.PI, 0);
    ctx.lineTo(39, -6);
    ctx.quadraticCurveTo(0, 14, -39, -6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#130f0e';
    ctx.beginPath();
    ctx.ellipse(0, -38, 26, 18, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = palette.flame;
    ctx.beginPath();
    ctx.arc(-8, -39, 2.5, 0, TAU);
    ctx.arc(8, -39, 2.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#3c2b22';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(22, 12);
    ctx.lineTo(58, 52);
    ctx.stroke();
    drawLantern(70, 63, .72);
    ctx.restore();
  }

  function drawImp(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = '#15100f';
    ctx.beginPath();
    ctx.ellipse(0, 5, 44, 64, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-30, -42); ctx.lineTo(-48, -88); ctx.lineTo(-10, -61);
    ctx.moveTo(30, -42); ctx.lineTo(48, -88); ctx.lineTo(10, -61);
    ctx.fill();
    ctx.strokeStyle = '#6f3526';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-23, 49); ctx.lineTo(-38, 76); ctx.moveTo(23, 49); ctx.lineTo(38, 76); ctx.stroke();
    ctx.fillStyle = palette.ember;
    ctx.beginPath(); ctx.arc(-15, -18, 5, 0, TAU); ctx.arc(15, -18, 5, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#c55429';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-20, 13); ctx.quadraticCurveTo(0, 28, 20, 13); ctx.stroke();
    ctx.restore();
  }

  function drawHound(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = '#1a1210';
    ctx.beginPath(); ctx.ellipse(-2, 22, 70, 38, -.08, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(34, -1); ctx.lineTo(72, -46); ctx.lineTo(84, 3); ctx.lineTo(62, 29); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7d3a24'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(-42, 48); ctx.lineTo(-55, 80); ctx.moveTo(26, 48); ctx.lineTo(18, 80); ctx.stroke();
    ctx.strokeStyle = '#b94c28'; ctx.lineWidth = 4;
    for (let i = -45; i < 30; i += 22) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 8, -17); ctx.stroke(); }
    ctx.fillStyle = palette.flame; ctx.beginPath(); ctx.arc(65, -14, 5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawSentinel(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = '#251d19';
    roundedRect(-55, -72, 110, 145, 26, '#251d19', '#6b4935', 6);
    ctx.fillStyle = '#111'; roundedRect(-34, -45, 68, 42, 10, '#111');
    ctx.fillStyle = palette.ember;
    for (let i = -20; i <= 20; i += 20) { ctx.beginPath(); ctx.arc(i, -24, 4, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = '#8a5334'; ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(-42, 60); ctx.lineTo(-52, 92); ctx.moveTo(42, 60); ctx.lineTo(52, 92); ctx.stroke();
    ctx.restore();
  }

  function drawGolem(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = '#31251f';
    roundedRect(-82, -98, 164, 205, 34, '#31251f', '#74472f', 8);
    ctx.fillStyle = '#111'; roundedRect(-55, -60, 110, 60, 14, '#111');
    const core = ctx.createRadialGradient(0, 40, 2, 0, 40, 45);
    core.addColorStop(0, '#fff1a2'); core.addColorStop(.35, '#ff9d33'); core.addColorStop(1, '#6c271a');
    ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 40, 42, 0, TAU); ctx.fill();
    ctx.fillStyle = palette.flame;
    ctx.beginPath(); ctx.arc(-29, -30, 7, 0, TAU); ctx.arc(29, -30, 7, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#bb7440'; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-46, -77); ctx.lineTo(0, -90); ctx.lineTo(46, -77);
    ctx.moveTo(-50, 18); ctx.lineTo(-28, 8); ctx.lineTo(-12, 20);
    ctx.moveTo(50, 18); ctx.lineTo(28, 8); ctx.lineTo(12, 20);
    ctx.stroke();
    ctx.fillStyle = '#cf7b3c';
    for (const rivetX of [-66, 66]) {
      for (const rivetY of [-55, 50]) {
        ctx.beginPath(); ctx.arc(rivetX, rivetY, 4, 0, TAU); ctx.fill();
      }
    }
    ctx.strokeStyle = '#825039'; ctx.lineWidth = 18;
    ctx.beginPath(); ctx.moveTo(-75, -20); ctx.lineTo(-112, 62); ctx.moveTo(75, -20); ctx.lineTo(112, 62); ctx.stroke();
    ctx.restore();
  }

  function drawEnemy(e, selected) {
    if (e.dead) return;
    if (selected) {
      ctx.save();
      ctx.strokeStyle = palette.gold;
      ctx.globalAlpha = .5;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + 78, e.kind === 'golem' ? 110 : 78, 18, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (e.kind === 'imp') drawImp(e);
    else if (e.kind === 'hound') drawHound(e);
    else if (e.kind === 'sentinel') drawSentinel(e);
    else drawGolem(e);
    const width = e.kind === 'golem' ? 190 : 145;
    drawHealthBar(e.x - width / 2, e.y + 102, width, 12, e.hp, e.maxHp, e.name, e.block);
    drawIntent(e, e.x, e.y - (e.kind === 'golem' ? 145 : 118));
  }

  function drawHealthBar(x, y, w, h, hp, maxHp, name, block = 0) {
    text(name, x + w / 2, y - 17, 15, palette.cream, 'center', '700');
    roundedRect(x, y, w, h, 6, '#100d0c', '#4a352a');
    const fill = Math.max(0, (w - 2) * hp / maxHp);
    if (fill > 0) roundedRect(x + 1, y + 1, fill, h - 2, 5, '#a94432');
    text(`${hp}/${maxHp}`, x + w / 2, y + h / 2, 11, '#fff0db', 'center', '700');
    if (block > 0) {
      shieldIcon(x + w + 18, y + h / 2, 13, palette.blue);
      text(String(block), x + w + 37, y + h / 2, 13, '#b8d4df', 'center', '700');
    }
  }

  function shieldIcon(x, y, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s, -s * .55); ctx.lineTo(s * .78, s * .5); ctx.lineTo(0, s); ctx.lineTo(-s * .78, s * .5); ctx.lineTo(-s, -s * .55); ctx.closePath(); ctx.fill(); ctx.restore();
  }

  function swordIcon(x, y, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-.65); ctx.fillStyle = color;
    ctx.fillRect(-2, -s, 4, s * 1.45); ctx.fillRect(-8, s * .22, 16, 3); ctx.beginPath(); ctx.moveTo(0, -s - 7); ctx.lineTo(5, -s + 1); ctx.lineTo(-5, -s + 1); ctx.fill(); ctx.restore();
  }

  function swirlIcon(x, y, s, color) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath();
    for (let i = 0; i < 34; i++) {
      const a = i * .35; const r = i * s / 40; const px = x + Math.cos(a) * r; const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke(); ctx.restore();
  }

  function drawIntent(e, x, y) {
    const intent = e.pattern[e.step % e.pattern.length];
    roundedRect(x - 32, y - 26, 64, 52, 18, 'rgba(15,12,10,.9)', '#805438', 2);
    if (intent.kind === 'attack') {
      swordIcon(x - 10, y, 13, palette.ember);
      text(String(intent.value + e.power), x + 15, y, 16, palette.gold, 'center', '700');
    } else if (intent.kind === 'defend') {
      shieldIcon(x - 10, y, 12, palette.blue);
      text(String(intent.value), x + 15, y, 16, '#b8d4df', 'center', '700');
    } else {
      swirlIcon(x - 9, y, 15, palette.flame);
      text(`+${intent.value}`, x + 16, y, 15, palette.gold, 'center', '700');
    }
  }

  function drawTopHUD() {
    roundedRect(28, 24, 290, 68, 14, 'rgba(12,10,9,.84)', '#573a2a', 2);
    text('EMBER-KEEPER', 48, 44, 13, palette.muted, 'left', '700');
    drawHealthBar(48, 65, 205, 13, run.hp, run.maxHp, '', run.block);
    text(`Room ${Math.min(run.roomIndex + 1, ROOMS.length)}/${ROOMS.length}`, 338, 44, 15, palette.muted);
    if (combat) {
      roundedRect(28, 110, 118, 56, 14, '#25190f', '#88502c', 2);
      text('ENERGY', 47, 127, 11, palette.muted, 'left', '700');
      text(`${combat.energy}/${combat.maxEnergy}`, 86, 148, 22, palette.gold, 'center', '700');
      roundedRect(161, 110, 184, 56, 14, 'rgba(12,10,9,.8)', '#4c372c');
      text(`Draw ${combat.draw.length}`, 176, 132, 14, palette.cream);
      text(`Discard ${combat.discard.length}`, 176, 151, 14, palette.muted);
    }
  }

  function cardLayout(index, count, baseY = 555) {
    const gap = Math.min(150, 690 / Math.max(1, count - 1));
    const start = W / 2 - gap * (count - 1) / 2;
    const x = start + index * gap;
    const center = (count - 1) / 2;
    const dy = Math.abs(index - center) * 8;
    const angle = (index - center) * .035;
    return { x, y: baseY + dy, angle, w: 142, h: 196 };
  }

  function drawCard(c, cx, cy, angle = 0, scale = 1, selected = false) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    const w = 142, h = 196;
    ctx.shadowColor = selected ? 'rgba(255,177,59,.65)' : 'rgba(0,0,0,.55)';
    ctx.shadowBlur = selected ? 24 : 12;
    ctx.shadowOffsetY = 7;
    roundedRect(-w / 2, -h / 2, w, h, 15, c.upgraded ? '#352319' : palette.card, selected ? palette.gold : palette.cardEdge, selected ? 3 : 2);
    ctx.shadowColor = 'transparent';
    roundedRect(-w / 2 + 8, -h / 2 + 42, w - 16, 76, 10, '#17110e', '#4b3326');
    drawCardIcon(c.icon, 0, -18);
    ctx.fillStyle = '#15100d'; ctx.beginPath(); ctx.arc(-w / 2 + 18, -h / 2 + 18, 16, 0, TAU); ctx.fill();
    ctx.strokeStyle = palette.gold; ctx.lineWidth = 2; ctx.stroke();
    text(String(c.cost), -w / 2 + 18, -h / 2 + 18, 17, palette.gold, 'center', '700');
    text(c.name + (c.upgraded ? '+' : ''), 0, -h / 2 + 23, 14, palette.cream, 'center', '700');
    const rule = c.upgraded ? upgradedText(c) : c.text;
    wrapText(rule, 0, h / 2 - 47, 118, 15, 13, palette.cream);
    text(c.type.toUpperCase(), 0, h / 2 - 15, 10, c.type === 'attack' ? '#dc8a55' : '#96b4b9', 'center', '700');
    ctx.restore();
  }

  function upgradedText(c) {
    if (c.damage && c.block) return `Deal ${effective(c, 'damage')} damage. Gain ${effective(c, 'block')} Block.`;
    if (c.damage && c.draw) return `Deal ${effective(c, 'damage')} damage. Draw ${c.draw}.`;
    if (c.damage) return `Deal ${effective(c, 'damage')} damage.`;
    if (c.block) return `Gain ${effective(c, 'block')} Block.`;
    if (c.heal) return `Heal ${effective(c, 'heal')} HP.`;
    if (c.strength) return `Gain ${effective(c, 'strength')} Emberpower.`;
    return c.text;
  }

  function wrapText(str, x, y, width, lineHeight, size, color) {
    ctx.save();
    ctx.font = `400 ${size}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = color;
    const words = str.split(' '); let line = ''; const lines = [];
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > width && line) { lines.push(line); line = word; } else line = test;
    }
    if (line) lines.push(line);
    lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, x, y + i * lineHeight));
    ctx.restore();
  }

  function drawCardIcon(icon, x, y) {
    ctx.save(); ctx.translate(x, y);
    if (icon === 'shield') shieldIcon(0, 0, 22, '#6d8fa0');
    else if (icon === 'swirl') swirlIcon(0, 0, 27, palette.flame);
    else if (icon === 'heart') {
      ctx.fillStyle = '#bd4b3f'; ctx.beginPath(); ctx.moveTo(0, 19); ctx.bezierCurveTo(-34, -4, -25, -30, 0, -13); ctx.bezierCurveTo(25, -30, 34, -4, 0, 19); ctx.fill();
    } else if (icon === 'lantern') drawLantern(0, 0, .42);
    else if (icon === 'blade') swordIcon(0, 0, 26, '#d58b55');
    else {
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 29); g.addColorStop(0, '#fff1a2'); g.addColorStop(.3, '#ffad36'); g.addColorStop(1, 'rgba(215,72,32,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.fill();
      ctx.fillStyle = palette.ember; ctx.beginPath(); ctx.moveTo(0, -25); ctx.quadraticCurveTo(27, 2, 0, 26); ctx.quadraticCurveTo(-23, 3, 0, -25); ctx.fill();
    }
    ctx.restore();
  }

  function drawCombat() {
    drawBackdrop();
    drawKeeper(255, 330);
    combat.enemies.forEach((e, i) => drawEnemy(e, i === combat.selected));
    drawTopHUD();
    text(`EMBERPOWER +${run.strength}`, 51, 187, 12, run.strength ? palette.flame : palette.muted, 'left', '700');
    hoverCard = -1;
    combat.hand.forEach((c, i) => {
      const p = cardLayout(i, combat.hand.length);
      const hit = Math.abs(mouse.x - p.x) < p.w / 2 && mouse.y > p.y - p.h / 2 && mouse.y < p.y + p.h / 2;
      if (hit) hoverCard = i;
    });
    combat.hand.forEach((c, i) => {
      const p = cardLayout(i, combat.hand.length);
      const hover = i === hoverCard;
      drawCard(c, p.x, p.y - (hover ? 28 : 0), p.angle, hover ? 1.06 : 1, hover);
    });
    roundedRect(1100, 619, 142, 54, 14, '#3a1e15', '#b56135', 2);
    text('END TURN', 1171, 639, 15, palette.gold, 'center', '700');
    text('SPACE / E', 1171, 658, 10, palette.muted, 'center');
  }

  function drawTitle() {
    drawBackdrop();
    drawKeeper(320, 382);
    drawLantern(720, 390, 1.25);
    ctx.save(); ctx.globalAlpha = .35; drawGolem({ x: 1030, y: 345 }); ctx.restore();
    const g = ctx.createLinearGradient(500, 0, 1050, 0);
    g.addColorStop(0, '#fff0c1'); g.addColorStop(.45, '#ffb74a'); g.addColorStop(1, '#d25a2d');
    ctx.fillStyle = g; ctx.font = '700 82px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText('EMBERFALL', 735, 205);
    ctx.font = '700 53px Georgia, serif'; ctx.fillText('DECK', 735, 265);
    text('climb the burning tower, one card at a time', 735, 313, 21, palette.cream, 'center');
    roundedRect(515, 355, 440, 125, 16, 'rgba(12,10,9,.74)', '#62412e', 2);
    text('Click cards to play · Click enemies to target', 735, 385, 16, palette.muted, 'center');
    text('End Turn with button, Space, or E', 735, 414, 16, palette.muted, 'center');
    text('Choose rooms · build your deck · defeat the Furnace Golem', 735, 443, 14, palette.muted, 'center');
    roundedRect(575, 515, 320, 66, 18, '#3a1e15', '#bd6838', 3);
    text('CLICK OR PRESS ENTER TO START', 735, 548, 16, palette.gold, 'center', '700');
  }

  function nodePos(i) {
    const y = 610 - i * 70;
    const x = 640 + Math.sin(i * 1.8) * 110;
    return { x, y };
  }

  function drawRoomIcon(type, x, y, color) {
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 3;
    if (type === 'fight') swordIcon(x, y, 13, color);
    else if (type === 'elite') { shieldIcon(x, y, 14, color); ctx.fillStyle = palette.flame; ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill(); }
    else if (type === 'rest') drawLantern(x, y, .35);
    else { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const r = i % 2 ? 10 : 20; const px = x + Math.cos(a) * r; const py = y + Math.sin(a) * r; if (!i) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }

  function drawMap() {
    drawBackdrop();
    ctx.fillStyle = 'rgba(5,4,4,.54)'; ctx.fillRect(0, 0, W, H);
    text('THE BURNING TOWER', 640, 58, 38, palette.gold, 'center', '700');
    text('Choose the next chamber', 640, 92, 16, palette.muted, 'center');
    for (let i = 0; i < ROOMS.length - 1; i++) {
      const a = nodePos(i), b = nodePos(i + 1);
      ctx.strokeStyle = i < run.cleared ? '#8f653c' : '#3c3029'; ctx.lineWidth = 5; ctx.setLineDash([8, 10]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    }
    ROOMS.forEach((room, i) => {
      const p = nodePos(i);
      const cleared = i < run.cleared;
      const current = i === run.roomIndex;
      const fill = cleared ? '#2d211a' : current ? '#4a2818' : '#171311';
      const edge = cleared ? '#8f704a' : current ? palette.flame : '#49382e';
      if (current) {
        ctx.save(); ctx.globalAlpha = .28; ctx.fillStyle = palette.ember; ctx.beginPath(); ctx.arc(p.x, p.y, 42, 0, TAU); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = fill; ctx.strokeStyle = edge; ctx.lineWidth = current ? 4 : 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 28, 0, TAU); ctx.fill(); ctx.stroke();
      drawRoomIcon(room.type, p.x, p.y, cleared ? '#8e7d69' : current ? palette.gold : '#655145');
      const side = p.x < 640 ? 1 : -1;
      text(room.label, p.x + side * 45, p.y - 8, 15, current ? palette.cream : palette.muted, side > 0 ? 'left' : 'right', current ? '700' : '400');
      text(room.type.toUpperCase(), p.x + side * 45, p.y + 12, 10, edge, side > 0 ? 'left' : 'right', '700');
      if (cleared) text('CLEARED', p.x, p.y + 43, 9, '#887969', 'center', '700');
    });
    roundedRect(38, 46, 220, 88, 14, 'rgba(12,10,9,.8)', '#563b2c');
    text(`HP ${run.hp}/${run.maxHp}`, 58, 72, 18, palette.cream, 'left', '700');
    text(`${run.deck.length} cards in deck`, 58, 101, 14, palette.muted);
    text(`${run.cleared}/${ROOMS.length} rooms cleared`, 58, 121, 13, palette.muted);
    text('Fight', 1020, 555, 13, palette.muted); swordIcon(992, 555, 11, palette.ember);
    text('Elite', 1020, 584, 13, palette.muted); shieldIcon(992, 584, 11, palette.gold);
    text('Rest', 1020, 613, 13, palette.muted); drawLantern(992, 613, .24);
  }

  function drawReward() {
    drawBackdrop();
    ctx.fillStyle = 'rgba(8,6,5,.72)'; ctx.fillRect(0, 0, W, H);
    text('CHOOSE A CARD', 640, 112, 42, palette.gold, 'center', '700');
    text('Carry one new ember upward', 640, 151, 17, palette.muted, 'center');
    rewardChoices.forEach((c, i) => drawCard(c, 410 + i * 230, 355, 0, 1.22, false));
    roundedRect(545, 578, 190, 50, 14, '#1c1612', '#5f493b');
    text('SKIP REWARD', 640, 603, 14, palette.muted, 'center', '700');
  }

  function drawRest() {
    drawBackdrop();
    ctx.fillStyle = 'rgba(8,6,5,.56)'; ctx.fillRect(0, 0, W, H);
    drawLantern(640, 174, 1.25);
    text('LANTERN NICHE', 640, 280, 38, palette.gold, 'center', '700');
    text('Rest beside a flame that remembers the old keepers.', 640, 316, 16, palette.muted, 'center');
    roundedRect(235, 365, 300, 84, 18, '#302018', '#9d5b34', 2);
    text('RESTORE', 385, 389, 15, palette.gold, 'center', '700');
    text(`Heal ${Math.ceil(run.maxHp * .3)} HP`, 385, 420, 20, palette.cream, 'center');
    text('OR UPGRADE A CARD', 810, 382, 15, palette.gold, 'center', '700');
    const choices = run.deck.slice(0, 5);
    choices.forEach((c, i) => {
      const x = 620 + i * 105;
      roundedRect(x, 410, 92, 118, 12, c.upgraded ? '#22201c' : '#2b201a', c.upgraded ? '#4a4439' : '#8c5a36');
      text(c.name.split(' ')[0] + (c.upgraded ? '+' : ''), x + 46, 445, 11, c.upgraded ? '#716c62' : palette.cream, 'center', '700');
      drawCardIcon(c.icon, x + 46, 480);
      text(c.upgraded ? 'DONE' : 'UPGRADE', x + 46, 513, 9, c.upgraded ? '#716c62' : palette.gold, 'center', '700');
    });
  }

  function drawEnd(victory) {
    drawBackdrop();
    ctx.fillStyle = 'rgba(7,5,4,.63)'; ctx.fillRect(0, 0, W, H);
    drawLantern(640, 205, victory ? 1.5 : .85);
    text(victory ? 'THE CROWN COOLS' : 'YOUR EMBER FADES', 640, 332, 46, victory ? palette.gold : '#c86b55', 'center', '700');
    text(victory ? 'The Furnace Golem falls silent.' : `The tower keeps room ${run.roomIndex + 1}.`, 640, 377, 18, palette.cream, 'center');
    if (victory) {
      text(`${run.cleared} rooms cleared   ·   ${run.turns} turns   ·   ${run.deck.length} cards`, 640, 420, 16, palette.muted, 'center');
    }
    roundedRect(535, 500, 210, 62, 16, '#3a1e15', '#af6038', 2);
    text('PLAY AGAIN', 640, 531, 17, palette.gold, 'center', '700');
  }

  function drawParticles(dt) {
    for (const p of particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 55 * dt;
    }
    particles = particles.filter(p => p.life > 0);
    for (const p of particles) {
      ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = palette.flame; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function render(now) {
    const dt = Math.min(.033, (now - lastTime) / 1000);
    lastTime = now;
    ctx.save();
    if (shake > .1) {
      ctx.translate((rnd() - .5) * shake, (rnd() - .5) * shake);
      shake *= .84;
    }
    if (state === 'title') drawTitle();
    else if (state === 'map') drawMap();
    else if (state === 'combat') drawCombat();
    else if (state === 'reward') drawReward();
    else if (state === 'rest') drawRest();
    else if (state === 'victory') drawEnd(true);
    else if (state === 'defeat') drawEnd(false);
    drawParticles(dt);
    if (bannerLife > 0 && state === 'combat') {
      bannerLife -= dt;
      ctx.globalAlpha = Math.min(1, bannerLife * 2);
      roundedRect(490, 190, 300, 42, 16, 'rgba(10,8,7,.82)', '#67432e');
      text(banner, 640, 211, 15, palette.gold, 'center', '700');
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    requestAnimationFrame(render);
  }

  function pointerPosition(ev) {
    const rect = canvas.getBoundingClientRect();
    return { x: (ev.clientX - rect.left) * W / rect.width, y: (ev.clientY - rect.top) * H / rect.height };
  }

  function hit(x, y, rx, ry, rw, rh) {
    return x >= rx && x <= rx + rw && y >= ry && y <= ry + rh;
  }

  canvas.addEventListener('mousemove', ev => { mouse = pointerPosition(ev); });
  canvas.addEventListener('mouseleave', () => { mouse = { x: -100, y: -100 }; });
  canvas.addEventListener('click', ev => {
    const p = pointerPosition(ev);
    if (state === 'title') {
      newRun(); state = 'map'; return;
    }
    if (state === 'map') {
      const pos = nodePos(run.roomIndex);
      if (Math.hypot(p.x - pos.x, p.y - pos.y) < 48) enterRoom(run.roomIndex);
      return;
    }
    if (state === 'combat') {
      for (let i = 0; i < combat.enemies.length; i++) {
        const e = combat.enemies[i];
        if (!e.dead && Math.hypot(p.x - e.x, p.y - e.y) < (e.kind === 'golem' ? 125 : 95)) { combat.selected = i; return; }
      }
      if (hit(p.x, p.y, 1100, 619, 142, 54)) { endTurn(); return; }
      if (hoverCard >= 0) { playCard(hoverCard); return; }
    }
    if (state === 'reward') {
      for (let i = 0; i < rewardChoices.length; i++) if (hit(p.x, p.y, 325 + i * 230, 235, 170, 240)) { finishReward(rewardChoices[i]); return; }
      if (hit(p.x, p.y, 545, 578, 190, 50)) finishReward(null);
      return;
    }
    if (state === 'rest') {
      if (hit(p.x, p.y, 235, 365, 300, 84)) { finishRest('heal'); return; }
      for (let i = 0; i < Math.min(5, run.deck.length); i++) {
        if (hit(p.x, p.y, 620 + i * 105, 410, 92, 118) && !run.deck[i].upgraded) { finishRest('upgrade', i); return; }
      }
    }
    if (state === 'victory' || state === 'defeat') {
      if (hit(p.x, p.y, 535, 500, 210, 62)) { newRun(); state = 'map'; }
    }
  });

  window.addEventListener('keydown', ev => {
    if (state === 'title' && ev.key === 'Enter') { newRun(); state = 'map'; }
    if (state === 'combat' && (ev.code === 'Space' || ev.key.toLowerCase() === 'e')) { ev.preventDefault(); endTurn(); }
  });

  function setupShot(shot) {
    newRun();
    if (shot === 'start') { state = 'title'; return; }
    if (shot === 'map') {
      run.roomIndex = 3; run.cleared = 3; run.hp = 51; run.deck.push(card('flare'), card('stoke'));
      state = 'map'; return;
    }
    if (shot === 'reward') {
      run.roomIndex = 2; run.cleared = 3; run.hp = 48;
      rewardChoices = [card('flare'), card('stoke'), card('bastion')];
      state = 'reward'; return;
    }
    if (shot === 'combat') {
      run.roomIndex = 3; run.cleared = 3; run.hp = 55; run.block = 6; run.strength = 1;
      combat = {
        draw: [card('guard'), card('strike'), card('mend')],
        discard: [card('strike'), card('guard')],
        hand: [card('strike'), card('guard'), card('bolt'), card('flare'), card('stoke')],
        energy: 2,
        maxEnergy: 3,
        enemies: [makeEnemy('hound', 850, 302), makeEnemy('imp', 1060, 310)],
        selected: 0,
        turn: 4,
        resolving: false
      };
      combat.enemies[0].hp = 27; combat.enemies[0].step = 2;
      combat.enemies[1].hp = 19; combat.enemies[1].step = 1;
      state = 'combat';
    }
  }

  const shot = new URLSearchParams(location.search).get('shot');
  if (shot) setupShot(shot);
  requestAnimationFrame(render);
})();
