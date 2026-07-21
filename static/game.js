/* =============================================================================
 *  АНТИХРУПКОСТЬ — симулятор устойчивости
 *  Чистый JS + Canvas. Вся игровая логика на клиенте.
 *
 *  Идея: выздоровление — это не умение жить, когда всё хорошо, а способность
 *  сохранить свою жизнь, когда всё внезапно становится плохо. Ты строишь сеть
 *  поддержки. Ты не знаешь, когда прилетит "чёрный лебедь". Ты можешь только
 *  заранее построить систему, которая выдержит удар — и держать резерв.
 * ========================================================================== */

'use strict';

const TAU = Math.PI * 2;

// ── Баланс (всё вынесено сюда, чтобы легко крутить) ──────────────────────────
const CFG = {
  dayPerSec: 2.4,          // сколько игровых дней проходит за секунду
  eventsToWin: 8,          // сколько кризисов надо пережить для победы
  centerMaxHp: 100,        // устойчивость "Трезвости" (центрального узла)

  incomeBase: 5.0,         // ресурса в день
  reserveMax: 60,          // стартовый потолок резерва (растёт от антихрупкости)

  gapStart: 22,            // дней до первого кризиса
  gapMin: 12,              // минимальный промежуток между кризисами
  gapShrink: 1.4,          // на сколько сокращается промежуток с каждым кризисом
  gapJitter: 5,            // случайный разброс промежутка (± дней)

  warnDays: 5,             // сколько "дней" длится тревога-предвестник перед волной
  wavePowerBase: 26,       // базовая сила волны
  wavePowerRamp: 8,        // +сила за каждый прошедший кризис
  waveSpeed: 210,          // px/сек — скорость фронта волны

  buildMinDist: 46,        // минимальная дистанция между узлами
  neglectDrain: 6,         // hp/день, которое теряют узлы при нехватке ресурса
  antifragileEff: 0.15,    // +15% эффективности узлу за пережитый кризис
};

// ── Типы узлов сети поддержки ────────────────────────────────────────────────
const NODE_TYPES = {
  routine: {
    key: 'routine', name: 'Рутина', cost: 14, upkeep: 0.35,
    absorb: 24, hp: 90, color: '#6b8cae',
    desc: 'Дешёвая базовая защита. Сон, спорт, режим дня.',
  },
  group: {
    key: 'group', name: 'Группа', cost: 22, upkeep: 0.6,
    absorb: 40, hp: 110, color: '#4caf8f',
    desc: 'Поглощает волну стресса. Главный щит фронта.',
  },
  aware: {
    key: 'aware', name: 'Самоосознание', cost: 26, upkeep: 0.5,
    absorb: 18, hp: 70, color: '#c9a24b', reduce: 0.12,
    desc: 'Снижает силу входящей волны на 12% (складывается).',
  },
  sponsor: {
    key: 'sponsor', name: 'Спонсор', cost: 32, upkeep: 0.8,
    absorb: 16, hp: 80, color: '#b06ab3', heal: 8, reserveGen: 0.9,
    desc: 'Лечит соседние узлы и производит резерв.',
  },
};

// ── События ("чёрные лебеди"). Не все плохие — но все нарушают равновесие. ────
const EVENTS = [
  { name: 'Умер близкий родственник', sev: 1.35 },
  { name: 'Уволили с работы', sev: 1.15 },
  { name: 'Она ушла', sev: 1.2 },
  { name: 'Развод', sev: 1.4 },
  { name: 'Поссорился с родителями', sev: 0.9 },
  { name: 'Заболел, слёг', sev: 0.85 },
  { name: 'Остался один дома', sev: 0.8 },
  { name: 'Получил крупную сумму денег', sev: 1.1 },  // "хорошее", но опасное
  { name: 'Старый друг: «давай увидимся»', sev: 1.0 },
  { name: 'Встретил бывшую компанию', sev: 1.3 },
  { name: 'Первый отпуск', sev: 1.05 },
  { name: 'Новый год', sev: 1.25 },
  { name: 'День рождения', sev: 1.1 },
];

// Тексты-искушения в долгий штиль (ловушка сверхуверенности)
const CALM_TAUNTS = [
  'Давно тихо. Может, хватит тратиться на Группу?',
  '«Я уже справился». Так ведь?',
  'Всё под контролем. Зачем этот резерв лежит без дела?',
  'Ты сильнее, чем был. Поддержка вроде уже не нужна…',
];

// =============================================================================
//  Состояние
// =============================================================================
let G = null;

const canvas = document.getElementById('field');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  W = rect.width;
  H = rect.height;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (G) G.center = { ...G.center, x: W / 2, y: H / 2 };
}
window.addEventListener('resize', resize);

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function toast(text, kind = 'info') {
  G.messages.unshift({ text, kind, t: 6 });
  if (G.messages.length > 5) G.messages.pop();
}

// =============================================================================
//  Новая игра
// =============================================================================
function newGame() {
  resize();
  G = {
    status: 'playing',
    day: 0,
    resource: 30,
    reserve: 20,
    reserveMax: CFG.reserveMax,
    reserveRate: 0.35,            // доля дохода в резерв
    income: CFG.incomeBase,

    center: { x: W / 2, y: H / 2, hp: CFG.centerMaxHp, maxhp: CFG.centerMaxHp },
    nodes: [],

    buildType: 'group',
    selected: null,

    wave: null,
    warn: null,                  // {name, sev, t} — предвестник
    eventsSurvived: 0,
    eventsTotal: 0,
    nextEventDay: CFG.gapStart,
    calmSince: 0,
    lastTaunt: -999,

    messages: [],
    particles: [],
    shake: 0,
  };
  toast('Строй сеть поддержки. Кризис придёт без предупреждения.', 'info');
  updateHud();
}

// =============================================================================
//  Постройка / выбор узлов
// =============================================================================
function tryBuildAt(x, y) {
  const t = NODE_TYPES[G.buildType];
  if (G.resource < t.cost) { toast('Не хватает ресурса', 'bad'); return; }
  if (dist(x, y, G.center.x, G.center.y) < 70) { toast('Слишком близко к центру', 'bad'); return; }
  for (const n of G.nodes) {
    if (dist(x, y, n.x, n.y) < CFG.buildMinDist) { toast('Слишком близко к другому узлу', 'bad'); return; }
  }
  G.resource -= t.cost;
  G.nodes.push({
    id: Math.random().toString(36).slice(2),
    type: t.key, x, y,
    hp: t.hp, maxhp: t.hp,
    absorb: t.absorb, eff: 1, on: true,
    scars: 0, born: G.day,
  });
  updateHud();
}

function nodeAt(x, y) {
  for (const n of G.nodes) if (dist(x, y, n.x, n.y) < 22) return n;
  return null;
}

// =============================================================================
//  Кризис: запуск волны
// =============================================================================
function scheduleNext() {
  const gap = Math.max(CFG.gapMin, CFG.gapStart - G.eventsTotal * CFG.gapShrink);
  G.nextEventDay = G.day + gap + (Math.random() * 2 - 1) * CFG.gapJitter;
}

function triggerWarning() {
  const ev = EVENTS[(Math.random() * EVENTS.length) | 0];
  G.warn = { name: ev.name, sev: ev.sev, t: CFG.warnDays };
  toast('⚠ ' + ev.name, 'warn');
  G.shake = 0.4;
}

function launchWave(ev) {
  // точка входа — случайная точка на краю поля
  const edge = Math.random() * TAU;
  const R = Math.max(W, H);
  const ox = G.center.x + Math.cos(edge) * R;
  const oy = G.center.y + Math.sin(edge) * R;

  // самоосознание глобально гасит часть силы ещё до удара
  let reduce = 0;
  for (const n of G.nodes) {
    if (n.on && n.hp > 0 && NODE_TYPES[n.type].reduce) reduce += NODE_TYPES[n.type].reduce * n.eff;
  }
  reduce = clamp(reduce, 0, 0.6);

  let power = (CFG.wavePowerBase + G.eventsTotal * CFG.wavePowerRamp) * ev.sev;
  power *= (1 - reduce);

  const order = G.nodes
    .filter(n => n.hp > 0)
    .map(n => ({ n, d: dist(ox, oy, n.x, n.y) }))
    .sort((a, b) => a.d - b.d);

  G.wave = {
    ox, oy, name: ev.name,
    power, maxPower: power,
    radius: 0,
    centerDist: dist(ox, oy, G.center.x, G.center.y),
    order, idx: 0,
    reduce,
  };
  G.eventsTotal++;
  G.calmSince = 0;
}

function resolveWaveHits() {
  const wv = G.wave;
  // узлы, до которых дошёл фронт
  while (wv.idx < wv.order.length && wv.order[wv.idx].d <= wv.radius) {
    const n = wv.order[wv.idx].n;
    wv.idx++;
    if (n.hp <= 0 || !n.on || wv.power <= 0) continue;

    let capacity = n.absorb * n.eff;
    const incoming = wv.power;

    // РЕЗЕРВ — финансовая подушка. Авто-расход на подкрепление узла под ударом.
    if (incoming > capacity && G.reserve > 0) {
      const need = incoming - capacity;
      const spend = Math.min(G.reserve, need);
      G.reserve -= spend;
      capacity += spend;
      if (spend > 1) toast('Резерв удержал: ' + nodeTypeName(n), 'info');
    }

    const absorbed = Math.min(wv.power, capacity);
    wv.power -= absorbed;

    // структурный урон узлу: чем сильнее перегруз, тем больнее
    const overload = Math.max(0, incoming - n.absorb * n.eff);
    n.hp -= 14 + overload * 0.9;
    spawnBurst(n.x, n.y, NODE_TYPES[n.type].color);
    if (n.hp <= 0) {
      n.hp = 0;
      toast(nodeTypeName(n) + ' разрушен', 'bad');
      spawnBurst(n.x, n.y, '#ff5252', 22);
    }
    G.shake = Math.max(G.shake, 0.35);
  }

  // фронт дошёл до центра
  if (wv.radius >= wv.centerDist) {
    if (wv.power > 0) {
      G.center.hp -= wv.power;
      G.shake = 0.9;
      spawnBurst(G.center.x, G.center.y, '#ff5252', 30);
    }
    endWave();
  }
}

function endWave() {
  const survivedHard = G.center.hp > 0;
  G.wave = null;
  if (!survivedHard || G.center.hp <= 0) {
    G.center.hp = Math.max(0, G.center.hp);
    G.status = 'lost';
    showEnd(false);
    return;
  }
  G.eventsSurvived++;

  // АНТИХРУПКОСТЬ: пережитый кризис делает систему сильнее.
  const alive = G.nodes.filter(n => n.hp > 0 && n.on);
  if (alive.length) {
    const lucky = alive[(Math.random() * alive.length) | 0];
    lucky.eff += CFG.antifragileEff;
    lucky.scars++;
    toast('Пережитый кризис усилил: ' + nodeTypeName(lucky) + ' (+15%)', 'good');
    spawnBurst(lucky.x, lucky.y, '#7CFFB2', 24);
  }
  // потолок резерва растёт — ты научился держать подушку больше
  G.reserveMax += 6;
  toast('Ты выстоял. Резерв стал глубже.', 'good');

  if (G.eventsSurvived >= CFG.eventsToWin) {
    G.status = 'won';
    showEnd(true);
    return;
  }
  scheduleNext();
  updateHud();
}

// =============================================================================
//  Частицы
// =============================================================================
function spawnBurst(x, y, color, n = 12) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = 40 + Math.random() * 120;
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.6, color });
  }
}

// =============================================================================
//  Обновление (dt в секундах)
// =============================================================================
function update(dt) {
  if (!G || G.status !== 'playing') return;
  const dday = dt * CFG.dayPerSec;
  G.day += dday;
  G.shake = Math.max(0, G.shake - dt * 2);

  // доход
  let income = CFG.incomeBase;
  let reserveGen = 0, healPool = 0;
  for (const n of G.nodes) {
    if (n.hp <= 0 || !n.on) continue;
    const t = NODE_TYPES[n.type];
    if (t.reserveGen) reserveGen += t.reserveGen * n.eff;
    if (t.heal) healPool += t.heal * n.eff;
  }
  G.income = income;
  const gained = income * dday;
  const toReserve = Math.min(gained * G.reserveRate, G.reserveMax - G.reserve);
  G.reserve = clamp(G.reserve + toReserve + reserveGen * dday, 0, G.reserveMax);
  G.resource += gained - toReserve;

  // upkeep
  let upkeep = 0;
  for (const n of G.nodes) if (n.hp > 0 && n.on) upkeep += NODE_TYPES[n.type].upkeep;
  G.resource -= upkeep * dday;

  const neglected = G.resource < 0;
  if (neglected) G.resource = 0;

  // регенерация / небрежение узлов
  for (const n of G.nodes) {
    if (n.hp <= 0) continue;
    if (neglected && n.on) {
      n.hp -= CFG.neglectDrain * dday;
      if (n.hp <= 0) { n.hp = 0; toast(nodeTypeName(n) + ' зачах без ресурса', 'bad'); }
    } else if (healPool > 0 && n.hp < n.maxhp) {
      // Спонсор лечит соседей
      for (const s of G.nodes) {
        if (s === n || s.hp <= 0 || !s.on || !NODE_TYPES[s.type].heal) continue;
        if (dist(n.x, n.y, s.x, s.y) < 150) { n.hp = Math.min(n.maxhp, n.hp + NODE_TYPES[s.type].heal * dday); break; }
      }
    }
  }
  if (neglected && !G._neglectWarned) { toast('Не хватает ресурса — сеть слабеет', 'bad'); G._neglectWarned = true; }
  if (!neglected) G._neglectWarned = false;

  // штиль → искушение (ловушка сверхуверенности)
  G.calmSince += dday;
  if (!G.wave && !G.warn && G.calmSince > 16 && G.day - G.lastTaunt > 14) {
    toast('💬 ' + CALM_TAUNTS[(Math.random() * CALM_TAUNTS.length) | 0], 'warn');
    G.lastTaunt = G.day;
  }

  // расписание кризисов
  if (!G.wave && !G.warn && G.day >= G.nextEventDay) triggerWarning();

  if (G.warn) {
    G.warn.t -= dday;
    if (G.warn.t <= 0) { const ev = { name: G.warn.name, sev: G.warn.sev }; G.warn = null; launchWave(ev); }
  }

  if (G.wave) {
    G.wave.radius += CFG.waveSpeed * dt;
    resolveWaveHits();
  }

  // частицы
  for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.t -= dt; }
  G.particles = G.particles.filter(p => p.t > 0);

  // сообщения
  for (const m of G.messages) m.t -= dt;
  G.messages = G.messages.filter(m => m.t > 0);

  updateHud();
}

// хелпер имени типа на узле
function nodeTypeName(n) { return NODE_TYPES[n.type].name; }

// =============================================================================
//  Рендер
// =============================================================================
function render() {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (G && G.shake > 0) {
    const s = G.shake * 8;
    ctx.translate((Math.random() * 2 - 1) * s, (Math.random() * 2 - 1) * s);
  }

  // фон-сетка
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  if (!G) { ctx.restore(); return; }

  // связи узел—центр
  for (const n of G.nodes) {
    if (n.hp <= 0) continue;
    ctx.strokeStyle = n.on ? 'rgba(255,255,255,0.08)' : 'rgba(255,80,80,0.12)';
    ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(G.center.x, G.center.y); ctx.stroke();
  }

  // волна
  if (G.wave) drawWave(G.wave);

  // предвестник — пульсирующее кольцо тревоги
  if (G.warn) {
    const p = 1 - G.warn.t / CFG.warnDays;
    ctx.strokeStyle = `rgba(255,170,60,${0.25 + 0.25 * Math.sin(G.day * 6)})`;
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, W - 12, H - 12);
  }

  // узлы
  for (const n of G.nodes) drawNode(n);

  // центр — "Трезвость"
  drawCenter();

  // частицы
  for (const p of G.particles) {
    ctx.globalAlpha = clamp(p.t / 0.6, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  // призрак постройки под курсором
  if (G.status === 'playing' && hover.on && !nodeAt(hover.x, hover.y)) {
    const t = NODE_TYPES[G.buildType];
    const ok = G.resource >= t.cost && dist(hover.x, hover.y, G.center.x, G.center.y) >= 70;
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = ok ? t.color : '#ff5252';
    ctx.beginPath(); ctx.arc(hover.x, hover.y, 14, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawWave(wv) {
  const grad = wv.power / wv.maxPower;
  ctx.save();
  ctx.strokeStyle = `rgba(255,${Math.round(120 * grad)},${Math.round(60 * grad)},0.9)`;
  ctx.lineWidth = 3 + 6 * grad;
  ctx.beginPath();
  ctx.arc(wv.ox, wv.oy, wv.radius, 0, TAU);
  ctx.stroke();
  // мягкое свечение позади фронта
  ctx.strokeStyle = `rgba(255,90,50,${0.15 * grad})`;
  ctx.lineWidth = 30;
  ctx.beginPath();
  ctx.arc(wv.ox, wv.oy, Math.max(0, wv.radius - 16), 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawNode(n) {
  const t = NODE_TYPES[n.type];
  const dead = n.hp <= 0;
  const r = 15;
  ctx.save();
  ctx.translate(n.x, n.y);

  if (dead) {
    ctx.strokeStyle = 'rgba(255,80,80,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(8, 8); ctx.moveTo(8, -8); ctx.lineTo(-8, 8); ctx.stroke();
    ctx.restore(); return;
  }

  // ореол если включён
  if (n.on) {
    ctx.fillStyle = t.color + '22';
    ctx.beginPath(); ctx.arc(0, 0, r + 8, 0, TAU); ctx.fill();
  }
  // тело
  ctx.fillStyle = n.on ? t.color : '#3a3f4a';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();

  // шрамы антихрупкости — золотые точки
  for (let i = 0; i < n.scars; i++) {
    const a = -Math.PI / 2 + i * 0.5;
    ctx.fillStyle = '#7CFFB2';
    ctx.beginPath(); ctx.arc(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5), 2.5, 0, TAU); ctx.fill();
  }

  // hp-кольцо
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r - 1, 0, TAU); ctx.stroke();
  ctx.strokeStyle = n.hp / n.maxhp > 0.35 ? '#dfe6ee' : '#ff7676';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, r - 1, -Math.PI / 2, -Math.PI / 2 + TAU * (n.hp / n.maxhp)); ctx.stroke();

  // выделение
  if (G.selected === n) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r + 11, 0, TAU); ctx.stroke();
  }
  if (!n.on) {
    ctx.fillStyle = '#ff8a8a'; ctx.font = 'bold 10px system-ui';
    ctx.textAlign = 'center'; ctx.fillText('OFF', 0, 3);
  }
  ctx.restore();
}

function drawCenter() {
  const c = G.center;
  const frac = c.hp / c.maxhp;
  ctx.save();
  ctx.translate(c.x, c.y);
  const pulse = 1 + 0.03 * Math.sin(G.day * 3);

  ctx.fillStyle = 'rgba(124,255,178,0.06)';
  ctx.beginPath(); ctx.arc(0, 0, 46 * pulse, 0, TAU); ctx.fill();

  ctx.fillStyle = frac > 0.5 ? '#1f6f52' : frac > 0.25 ? '#7a6a1f' : '#7a2020';
  ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.fill();

  // hp-дуга
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.stroke();
  ctx.strokeStyle = frac > 0.5 ? '#7CFFB2' : frac > 0.25 ? '#ffd166' : '#ff5c5c';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, 30, -Math.PI / 2, -Math.PI / 2 + TAU * frac); ctx.stroke();

  ctx.fillStyle = '#eaf2ee'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('ТРЕЗВОСТЬ', 0, 3);
  ctx.font = '11px system-ui';
  ctx.fillText(Math.ceil(c.hp) + '', 0, 18);
  ctx.restore();
}

// =============================================================================
//  HUD (HTML-оверлей)
// =============================================================================
const hud = {
  day: document.getElementById('hud-day'),
  res: document.getElementById('hud-res'),
  reserve: document.getElementById('hud-reserve'),
  reserveBar: document.getElementById('reserve-bar'),
  stability: document.getElementById('hud-stability'),
  stabilityBar: document.getElementById('stability-bar'),
  events: document.getElementById('hud-events'),
  income: document.getElementById('hud-income'),
  log: document.getElementById('log'),
  warn: document.getElementById('warn-banner'),
};

function updateHud() {
  if (!G) return;
  hud.day.textContent = 'День ' + Math.floor(G.day);
  hud.res.textContent = Math.floor(G.resource);
  hud.reserve.textContent = Math.floor(G.reserve) + ' / ' + Math.floor(G.reserveMax);
  hud.reserveBar.style.width = (100 * G.reserve / G.reserveMax) + '%';
  const frac = G.center.hp / G.center.maxhp;
  hud.stability.textContent = Math.ceil(G.center.hp);
  hud.stabilityBar.style.width = (100 * frac) + '%';
  hud.stabilityBar.style.background = frac > 0.5 ? '#7CFFB2' : frac > 0.25 ? '#ffd166' : '#ff5c5c';
  hud.events.textContent = G.eventsSurvived + ' / ' + CFG.eventsToWin;

  // upkeep для инфо
  let upkeep = 0;
  for (const n of G.nodes) if (n.hp > 0 && n.on) upkeep += NODE_TYPES[n.type].upkeep;
  hud.income.textContent = '+' + G.income.toFixed(1) + ' / −' + upkeep.toFixed(1);

  hud.log.innerHTML = G.messages.map(m => `<div class="log-line ${m.kind}">${m.text}</div>`).join('');

  if (G.warn) {
    hud.warn.style.display = 'block';
    hud.warn.textContent = '⚠ Надвигается: ' + G.warn.name;
  } else if (G.wave) {
    hud.warn.style.display = 'block';
    hud.warn.textContent = '🌊 ' + G.wave.name + ' — волна идёт';
  } else {
    hud.warn.style.display = 'none';
  }
}

// =============================================================================
//  Ввод
// =============================================================================
const hover = { x: 0, y: 0, on: false };

function canvasXY(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

canvas.addEventListener('mousemove', e => {
  const p = canvasXY(e); hover.x = p.x; hover.y = p.y; hover.on = true;
});
canvas.addEventListener('mouseleave', () => { hover.on = false; });

canvas.addEventListener('click', e => {
  if (!G || G.status !== 'playing') return;
  const p = canvasXY(e);
  const n = nodeAt(p.x, p.y);
  if (n) { G.selected = n; showNodePanel(n); return; }
  G.selected = null; showNodePanel(null);
  tryBuildAt(p.x, p.y);
});

// панель выбранного узла
const nodePanel = document.getElementById('node-panel');
function showNodePanel(n) {
  if (!n || n.hp <= 0) { nodePanel.style.display = 'none'; return; }
  const t = NODE_TYPES[n.type];
  nodePanel.style.display = 'block';
  nodePanel.innerHTML = `
    <div class="np-title" style="color:${t.color}">${t.name}${n.scars ? ' ✦'.repeat(n.scars) : ''}</div>
    <div class="np-row">Прочность: ${Math.ceil(n.hp)}/${n.maxhp}</div>
    <div class="np-row">Поглощение: ${(n.absorb * n.eff).toFixed(0)} ${n.eff > 1 ? `<span class="anti">(антихрупкость +${Math.round((n.eff-1)*100)}%)</span>` : ''}</div>
    <div class="np-row">Содержание: −${t.upkeep}/день</div>
    <button id="toggle-node" class="np-btn ${n.on ? 'on' : 'off'}">${n.on ? 'Отключить поддержку' : 'Включить'}</button>
  `;
  document.getElementById('toggle-node').onclick = () => {
    n.on = !n.on;
    if (!n.on) toast('Ты отключил ' + t.name + '. Экономия… пока не прилетит.', 'warn');
    showNodePanel(n); updateHud();
  };
}

// кнопки постройки
function buildBuildButtons() {
  const wrap = document.getElementById('build-buttons');
  wrap.innerHTML = '';
  for (const key of Object.keys(NODE_TYPES)) {
    const t = NODE_TYPES[key];
    const b = document.createElement('button');
    b.className = 'build-btn' + (G && G.buildType === key ? ' active' : '');
    b.dataset.key = key;
    b.innerHTML = `<span class="dot" style="background:${t.color}"></span>
      <span class="bn">${t.name}</span><span class="bc">${t.cost}</span>
      <span class="bd">${t.desc}</span>`;
    b.onclick = () => { G.buildType = key; buildBuildButtons(); };
    wrap.appendChild(b);
  }
}

// слайдер резерва
const reserveSlider = document.getElementById('reserve-slider');
const reserveVal = document.getElementById('reserve-rate-val');
reserveSlider.addEventListener('input', () => {
  if (!G) return;
  G.reserveRate = reserveSlider.value / 100;
  reserveVal.textContent = reserveSlider.value + '%';
});

// =============================================================================
//  Экраны
// =============================================================================
const overlay = document.getElementById('overlay');

function showIntro() {
  overlay.style.display = 'flex';
  overlay.innerHTML = `
    <div class="card">
      <h1>Антихрупкость</h1>
      <p class="sub">симулятор устойчивости</p>
      <p class="phil">«Выздоровление — это не умение жить, когда всё хорошо.
        Это способность сохранить свою жизнь, когда всё внезапно становится плохо.»</p>
      <ul class="rules">
        <li>Строй сеть поддержки: <b>Рутина</b>, <b>Группа</b>, <b>Самоосознание</b>, <b>Спонсор</b>.</li>
        <li>Часть дохода держи в <b>резерве</b> — в кризис он сам подкрепит узлы под ударом.</li>
        <li><b>Чёрный лебедь</b> приходит без предупреждения и бьёт волной стресса.</li>
        <li>Пережитый кризис делает узел <b>сильнее</b> навсегда (антихрупкость).</li>
        <li>Соблазн отключить поддержку в штиль — и есть главная ловушка.</li>
      </ul>
      <p class="goal">Цель: пережить <b>${CFG.eventsToWin}</b> кризисов, не дав Трезвости упасть до нуля.</p>
      <button class="big-btn" id="start-btn">Начать</button>
    </div>`;
  document.getElementById('start-btn').onclick = () => {
    overlay.style.display = 'none';
    newGame();
    buildBuildButtons();
  };
}

function showEnd(won) {
  overlay.style.display = 'flex';
  const title = won ? 'Устойчивая ремиссия' : 'Срыв';
  const body = won
    ? `Ты пережил ${CFG.eventsToWin} кризисов. Твоя сеть выдержала жизнь — а не тепличные условия.
       Именно это и есть цель: не безоблачное небо, а система, которая не разваливается при первом «чёрном лебеде».`
    : `Волна дошла до центра. «Я уже справился» — так это и происходит.
       Ты продержался ${G.eventsSurvived} из ${CFG.eventsToWin} кризисов и ${Math.floor(G.day)} дней.`;
  overlay.innerHTML = `
    <div class="card">
      <h1 class="${won ? 'win' : 'lose'}">${title}</h1>
      <p class="phil">${body}</p>
      <button class="big-btn" id="restart-btn">Заново</button>
    </div>`;
  document.getElementById('restart-btn').onclick = () => {
    overlay.style.display = 'none';
    newGame();
    buildBuildButtons();
    reserveSlider.value = 35; reserveVal.textContent = '35%';
  };
}

// =============================================================================
//  Главный цикл
// =============================================================================
let last = 0;
function loop(ts) {
  const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
  last = ts;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

resize();
showIntro();
requestAnimationFrame(loop);
