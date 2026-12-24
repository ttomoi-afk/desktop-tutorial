// engine.js — ルール本体。画面にも通信にも触れない。
//   newGame(設定) で状態を作り、act(状態, 行動) で進める。
//   状態は保存・送信できる単純なデータ。乱数も状態の中にあるので、同じ設定に同じ行動を
//   同じ順で与えれば、どの端末でも必ず同じ結果になる（オンライン対戦はこの性質に頼っている）。
// 金額の単位は万円。

import { BOARD, CITY_IDS, DEEDS, deedsAt, distancesFrom, idOf } from './map.js';

// ルールや盤面を変えて、途中の部屋と計算が合わなくなるときは必ず上げる
export const VERSION = 2;

export const RULES = {
  startCash: 10000,
  startAt: idOf['大阪・梅田'],
  handMax: 8,
  grant: (year) => 30000 + 10000 * (year - 1),        // 目的地の到着金
  plus: [1000, 5000], minus: [1000, 5000],
  yearScale: (year) => 1 + 0.5 * (year - 1),          // 年ごとの金額の伸び
  sellRate: 0.8,                                      // 借金の穴埋めで手放すときの値段
  goalNear: 8, goalFar: 26,                           // 目的地: 全員から8駅以上、平均26駅以内
  bigAfter: 3, bigChance: 0.12, bigTurns: [3, 5],     // 妨害キャラの変身
  stock: 4,                                           // カード売り場に並ぶ枚数
};

// weight はカードマスでの出やすさ。dice は移動カード（サイコロの代わりに使う）
export const CARDS = {
  d2:    { name: '快速きっぷ',       price: 3000,  weight: 6, dice: 2, text: 'サイコロを2個振る' },
  d3:    { name: '急行きっぷ',       price: 8000,  weight: 4, dice: 3, text: 'サイコロを3個振る' },
  d4:    { name: '超特急きっぷ',     price: 20000, weight: 2, dice: 4, text: 'サイコロを4個振る' },
  warp:  { name: 'おまかせ便',       price: 5000,  weight: 3, move: true, text: 'どこかの物件駅へ飛ぶ' },
  pick:  { name: 'ねらい目サイコロ', price: 10000, weight: 3, move: true, needs: 'number', text: '1〜6の好きな目で進む' },
  guard: { name: 'お守り',           price: 10000, weight: 2, passive: true, text: '持っていると、大スカンピンの悪さを1回防ぐ' },
  half:  { name: '半額クーポン',     price: 8000,  weight: 2, text: '次に買う物件のうち、いちばん高い1件が半額になる' },
  slow:  { name: 'のろのろ運転',     price: 6000,  weight: 3, needs: 'player', text: '相手1人の次のサイコロが、どれも1〜3になる' },
  block: { name: '通行止め',         price: 6000,  weight: 2, text: '今いる駅を、自分の次の番まで、ほかの人が通れなくする' },
  swap:  { name: 'カード交換会',     price: 8000,  weight: 1, needs: 'player', text: '相手1人と手持ちのカードをすべて入れ替える' },
};
const DECK = Object.keys(CARDS).flatMap((c) => Array(CARDS[c].weight).fill(c));

export const seasonOf = (month) => (month >= 6 && month <= 8 ? 'summer' : month === 12 || month <= 2 ? 'winter' : 'other');
const SEASON = { summer: { plus: 2, minus: 0.5 }, winter: { plus: 0.5, minus: 2 }, other: { plus: 1, minus: 1 } };

// ── 乱数（mulberry32。種は s.rng に入っている）
function rand(s) {
  s.rng = (s.rng + 0x6D2B79F5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (s, a, b) => a + Math.floor(rand(s) * (b - a + 1));
const pick = (s, list) => list[Math.floor(rand(s) * list.length)];

// ── 状態を読むだけの関数
export const deedsOf = (s, p) => DEEDS.filter((d) => s.owner[d.id] === p);
export const isMonopoly = (s, at) => { const o = s.owner[deedsAt[at][0]]; return o >= 0 && deedsAt[at].every((id) => s.owner[id] === o); };
export const assetsOf = (s, p) => s.players[p].cash + deedsOf(s, p).reduce((a, d) => a + d.price, 0);
export const incomeOf = (s, p) => deedsOf(s, p).reduce((a, d) => a + Math.round(d.price * d.rate / 100) * (isMonopoly(s, d.at) ? 2 : 1), 0);
export const ranking = (s) => s.players.map((_, i) => i).sort((a, b) => assetsOf(s, b) - assetsOf(s, a) || a - b);
export const goalDistance = (s, p) => distancesFrom(s.goal)[s.players[p].at];
export const humans = (s) => s.players.filter((p) => !p.cpu).length;
const blockedFor = (s, p) => new Set(s.blocks.filter((b) => b.by !== p).map((b) => b.at));

// 次に進める隣の駅。その場での折り返しは、ほかに行き先がないとき（終点など）だけ
function ways(blocked, at, from) {
  const open = BOARD[at].next.filter((x) => !blocked.has(x)), ahead = open.filter((x) => x !== from);
  return ahead.length ? ahead : open;
}
export const nextSteps = (s, p, path) => ways(blockedFor(s, p), path[path.length - 1], path[path.length - 2] ?? -1);
// 妨害キャラが付いている人が、いまほかの人のいる駅 → その人の席
function rivalsAt(s, p) {
  const here = new Map();
  if (s.pest?.on === p) s.players.forEach((q, i) => { if (i !== p && !here.has(q.at)) here.set(q.at, i); });
  return here;
}
const metOn = (here, path) => { const at = path.slice(1).find((x) => here.has(x)); return at == null ? -1 : here.get(at); };

// n マスちょうど進んで止まれる駅と、そこまでの道。path はすでに歩いた道（省略時は今いる駅から）。
// 妨害キャラが付いている人は、だれかとすれ違える道を優先する。
export function destinations(s, p, n, path = [s.players[p].at]) {
  const blocked = blockedFor(s, p), here = rivalsAt(s, p);
  let states = [{ at: path[path.length - 1], from: path[path.length - 2] ?? -1, met: metOn(here, path), prev: null }];
  for (let i = 0; i < n; i++) {
    const next = new Map();
    for (const st of states) {
      for (const to of ways(blocked, st.at, st.from)) {
        const met = st.met >= 0 ? st.met : here.get(to) ?? -1;
        const key = (to * 1000 + st.at) * 8 + met + 1;
        if (!next.has(key)) next.set(key, { at: to, from: st.at, met, prev: st });
      }
    }
    if (!next.size) break;
    states = [...next.values()];
  }
  const ends = new Map();
  for (const st of states) if (!ends.has(st.at) || (ends.get(st.at).met < 0 && st.met >= 0)) ends.set(st.at, st);
  return ends;
}
// 自分で歩いた道が正しいか。正しければ、すれ違った相手（いなければ -1）、だめなら null
function walked(s, p, path) {
  if (!Array.isArray(path) || path[0] !== s.players[p].at || path.length > s.steps + 1) return null;
  for (let i = 1; i < path.length; i++) if (!nextSteps(s, p, path.slice(0, i)).includes(path[i])) return null;
  if (path.length <= s.steps && nextSteps(s, p, path).length) return null;   // まだ進める
  return metOn(rivalsAt(s, p), path);
}
export function pathTo(st) { const path = []; for (let x = st; x; x = x.prev) path.unshift(x.at); return path; }

// ── 新しいゲーム  players: [{ name, color, cpu: 0(人)|1|2|3 }]
export function newGame({ seed, years, players }) {
  const s = {
    v: VERSION, rng: seed | 0, years, year: 1, month: 4, turn: 0, count: 0,
    step: 'act', used: false, steps: 0, stock: [],
    players: players.map((p) => ({ name: p.name, color: p.color, cpu: p.cpu || 0, at: RULES.startAt, cash: RULES.startCash, cards: [], slow: false, half: false })),
    owner: Array(DEEDS.length).fill(-1), goal: -1, pest: null, blocks: [], history: [],
  };
  newGoal(s, []);
  return s;
}

function newGoal(s, ev) {
  const dist = (id) => s.players.map((p) => distancesFrom(id)[p.at]);
  const ok = (near, far) => CITY_IDS.filter((id) => {
    const d = dist(id);
    return id !== s.goal && Math.min(...d) >= near && d.reduce((a, b) => a + b, 0) / d.length <= far;
  });
  let list = ok(RULES.goalNear, RULES.goalFar);
  if (!list.length) list = ok(3, Infinity);
  if (!list.length) list = CITY_IDS.filter((id) => id !== s.goal);
  s.goal = pick(s, list);
  ev.push({ k: 'goal', at: s.goal });
}

const giveCard = (s, p, c) => { const hand = s.players[p].cards; if (hand.length >= RULES.handMax) return false; hand.push(c); return true; };

function land(s, ev) {
  const p = s.turn, me = s.players[p], cell = BOARD[me.at], scale = RULES.yearScale(s.year);
  if (me.at === s.goal) {
    const amount = RULES.grant(s.year);
    me.cash += amount;
    ev.push({ k: 'arrive', p, at: me.at, amount });
    if (s.players.length > 1) {
      const dist = distancesFrom(s.goal);
      const far = s.players.map((_, i) => i).filter((i) => i !== p)
        .sort((a, b) => dist[s.players[b].at] - dist[s.players[a].at] || assetsOf(s, b) - assetsOf(s, a) || a - b)[0];
      s.pest = { age: 0, big: 0, ...s.pest, on: far };
      ev.push({ k: 'pestOn', p: far, big: s.pest.big > 0 });
    }
    newGoal(s, ev);
  }
  if (cell.kind === 'plus' || cell.kind === 'minus') {
    const amount = Math.round(int(s, ...RULES[cell.kind]) * SEASON[seasonOf(s.month)][cell.kind] * scale / 100) * 100;
    me.cash += cell.kind === 'plus' ? amount : -amount;
    ev.push({ k: cell.kind, p, amount });
  }
  if (cell.kind === 'card') {
    const card = pick(s, DECK);
    ev.push({ k: 'card', p, card, full: !giveCard(s, p, card) });
  }
  if (cell.kind === 'city' && deedsAt[me.at].some((id) => s.owner[id] < 0)) { s.step = 'city'; return; }
  if (cell.kind === 'shop') {
    s.stock = [];
    const kinds = Object.keys(CARDS);
    while (s.stock.length < RULES.stock) { const c = pick(s, kinds); if (!s.stock.includes(c)) s.stock.push(c); }
    s.step = 'shop';
    return;
  }
  endTurn(s, ev);
}

function mischief(s, ev) {
  const p = s.turn, me = s.players[p], pest = s.pest, big = pest.big > 0, scale = RULES.yearScale(s.year);
  const mine = deedsOf(s, p).map((d) => d.id), r = rand(s);
  const say = (what, more) => ev.push({ k: 'pest', p, big, what, ...more });
  const lose = (lo, hi) => { const amount = Math.round(int(s, lo, hi) * scale / 100) * 100; me.cash -= amount; say('cash', { amount }); };
  if (big && me.cards.includes('guard')) {
    me.cards.splice(me.cards.indexOf('guard'), 1); say('guard');
  } else if (big) {
    if (r < 0.5) lose(10000, 30000);
    else if (r < 0.8 && mine.length) {
      const gone = [];
      for (let i = 0; i < 2 && mine.length; i++) gone.push(mine.splice(int(s, 0, mine.length - 1), 1)[0]);
      gone.forEach((id) => { s.owner[id] = -1; });
      say('deeds', { ids: gone });
    } else if (me.cards.length) { say('hand', { count: me.cards.length }); me.cards = []; } else say('none');
  } else if (r < 0.4) lose(1000, 5000);
  else if (r < 0.6 && mine.length) {
    const id = pick(s, mine), amount = Math.round(DEEDS[id].price / 2);
    s.owner[id] = -1; me.cash += amount; say('sell', { ids: [id], amount });
  } else if (r >= 0.6 && r < 0.8 && me.cards.length) say('card', { card: me.cards.splice(int(s, 0, me.cards.length - 1), 1)[0] });
  else say('none');

  pest.age++;
  if (big) { pest.big--; if (!pest.big) { pest.age = 0; ev.push({ k: 'pestCalm', p }); } }
  else if (pest.age > RULES.bigAfter && rand(s) < RULES.bigChance) { pest.big = int(s, ...RULES.bigTurns); ev.push({ k: 'pestBig', p }); }
}

function endTurn(s, ev) {
  const p = s.turn, me = s.players[p];
  if (s.pest?.on === p) mischief(s, ev);
  if (me.cash < 0) {
    const ids = [];
    for (const d of deedsOf(s, p).sort((a, b) => a.price - b.price || a.id - b.id)) {
      if (me.cash >= 0) break;
      s.owner[d.id] = -1; me.cash += Math.round(d.price * RULES.sellRate); ids.push(d.id);
    }
    ev.push({ k: 'debt', p, ids, left: Math.min(0, me.cash) });
  }
  s.step = 'act'; s.used = false; s.steps = 0; s.stock = []; s.count++;
  s.turn = (p + 1) % s.players.length;
  if (s.turn === 0) {
    if (s.month === 3) settle(s, ev);
    if (s.step === 'over') return;
    s.month = (s.month % 12) + 1;
    ev.push({ k: 'month', month: s.month, year: s.year });
  }
  s.blocks = s.blocks.filter((b) => b.by !== s.turn);
}

function settle(s, ev) {
  const income = s.players.map((_, p) => incomeOf(s, p));
  s.players.forEach((q, p) => { q.cash += income[p]; });
  const assets = s.players.map((_, p) => assetsOf(s, p)), order = ranking(s), last = s.year === s.years;
  s.history.push(assets);
  ev.push({ k: 'settle', year: s.year, income, assets, order });
  if (last) { s.step = 'over'; ev.push({ k: 'over', order }); return; }
  const saved = [];
  s.players.forEach((q, p) => { if (q.cash < 0) { q.cash = 0; saved.push(p); } });
  const tail = s.players.length > 1 ? order[order.length - 1] : -1;
  const gift = tail >= 0 && giveCard(s, tail, 'd3') ? tail : -1;
  if (saved.length || gift >= 0) ev.push({ k: 'relief', saved, gift });
  s.year++;
}

function roll(s, ev, count) {
  const me = s.players[s.turn], max = me.slow ? 3 : 6;
  const dice = Array.from({ length: count }, () => int(s, 1, max));
  me.slow = false;
  s.steps = dice.reduce((a, b) => a + b, 0);
  s.step = 'move';
  ev.push({ k: 'roll', p: s.turn, dice, slow: max === 3 });
}

// 行動を1つ適用する。起きたことの一覧を返す。できない行動なら null（状態は変わらない）。
//   { t:'roll' } { t:'card', c, to? } { t:'move', path } { t:'buy', ids } { t:'shopBuy', c } { t:'shopSell', c } { t:'end' }
//   { t:'cpu', p } 席をコンピューターに任せる  { t:'human', p, cpu:0 } 人が席に戻る
// p は席の番号、x は行動した人が付ける乱数（次の目を先読みできないようにする）。
export function act(s, a) {
  if (!a || s.step === 'over') return null;
  const ev = [];
  const mix = () => { if (Number.isInteger(a.x)) s.rng = Math.imul(s.rng ^ a.x, 0x9E3779B1) | 0; };
  if (a.t === 'cpu' || a.t === 'human') {
    const q = s.players[a.p];
    if (!q || !!q.cpu === (a.t === 'cpu')) return null;
    if (a.t === 'cpu' && humans(s) < 2) return null;  // 人がいなくなると最後まで進んでしまう
    q.cpu = a.t === 'cpu' ? 2 : 0;
    ev.push({ k: 'seat', p: a.p, cpu: q.cpu });
    return ev;
  }
  if (a.p !== s.turn) return null;
  const p = s.turn, me = s.players[p];
  switch (`${s.step}:${a.t}`) {
    case 'act:roll': mix(); roll(s, ev, 1); return ev;
    case 'act:card': {
      const card = CARDS[a.c], at = me.cards.indexOf(a.c);
      if (!card || at < 0 || card.passive || s.used) return null;
      if (card.needs === 'number' && !(Number.isInteger(a.to) && a.to >= 1 && a.to <= 6)) return null;
      if (card.needs === 'player' && !(s.players[a.to] && a.to !== p)) return null;
      if (a.c === 'half' && me.half) return null;
      mix();
      me.cards.splice(at, 1); s.used = true;
      ev.push({ k: 'use', p, card: a.c, to: a.to ?? null });
      if (card.dice) roll(s, ev, card.dice);
      else if (a.c === 'pick') { s.steps = me.slow ? Math.min(3, a.to) : a.to; me.slow = false; s.step = 'move'; ev.push({ k: 'roll', p, dice: [s.steps] }); }
      else if (a.c === 'warp') { me.at = pick(s, CITY_IDS.filter((id) => id !== me.at)); ev.push({ k: 'warp', p, at: me.at }); land(s, ev); }
      else if (a.c === 'half') me.half = true;
      else if (a.c === 'slow') s.players[a.to].slow = true;
      else if (a.c === 'block') s.blocks.push({ at: me.at, by: p });
      else if (a.c === 'swap') { const q = s.players[a.to]; [me.cards, q.cards] = [q.cards, me.cards]; }
      return ev;
    }
    case 'move:move': {
      // 人は歩いた道（path）を、コンピューターは行き先（to）だけを送る
      const end = a.path ? null : destinations(s, p, s.steps).get(a.to);
      const path = a.path || (end && pathTo(end)), met = a.path ? walked(s, p, a.path) : end?.met;
      if (!path || met == null) return null;
      mix();
      me.at = path[path.length - 1];
      ev.push({ k: 'move', p, path: [...path] });
      if (met >= 0) { s.pest.on = met; ev.push({ k: 'pestMove', from: p, p: met, big: s.pest.big > 0 }); }
      land(s, ev);
      return ev;
    }
    case 'city:buy': {
      const ids = [...new Set(Array.isArray(a.ids) ? a.ids : [])];
      if (!ids.length || ids.some((id) => !deedsAt[me.at].includes(id) || s.owner[id] >= 0)) return null;
      const cost = costOf(s, p, ids);
      if (cost > me.cash) return null;
      mix();
      me.cash -= cost; me.half = false;
      ids.forEach((id) => { s.owner[id] = p; });
      ev.push({ k: 'buy', p, ids, cost, monopoly: isMonopoly(s, me.at) });
      endTurn(s, ev);
      return ev;
    }
    case 'shop:shopBuy': {
      if (!s.stock.includes(a.c) || CARDS[a.c].price > me.cash || !giveCard(s, p, a.c)) return null;
      me.cash -= CARDS[a.c].price; s.stock.splice(s.stock.indexOf(a.c), 1);
      ev.push({ k: 'shopBuy', p, card: a.c });
      return ev;
    }
    case 'shop:shopSell': {
      const at = me.cards.indexOf(a.c);
      if (at < 0) return null;
      me.cards.splice(at, 1); me.cash += CARDS[a.c].price / 2;
      ev.push({ k: 'shopSell', p, card: a.c });
      return ev;
    }
    case 'city:end': case 'shop:end': mix(); endTurn(s, ev); return ev;
    default: return null;
  }
}

// まとめて買うときの値段。半額クーポンがあれば、いちばん高い1件だけ半額
export function costOf(s, p, ids) {
  const prices = ids.map((id) => DEEDS[id].price);
  return prices.reduce((a, b) => a + b, 0) - (s.players[p].half && prices.length ? Math.floor(Math.max(...prices) / 2) : 0);
}

// ── コンピューターの判断。状態だけから決まるので、どの端末で計算しても同じ手になる
const SKILL = [0, 0.6, 0.85, 1];
export function cpuAction(s) {
  const p = s.turn, me = s.players[p], level = me.cpu || 2;
  const dice = { rng: s.rng ^ 0x5bd1e995 }, sharp = () => rand(dice) < SKILL[level];
  const others = s.players.map((_, i) => i).filter((i) => i !== p);
  const has = (c) => me.cards.includes(c);
  if (s.step === 'act') {
    const d = goalDistance(s, p);
    if (!s.used && sharp()) {
      if (has('pick') && d <= 6) for (let n = 1; n <= 6; n++) if (destinations(s, p, n).has(s.goal)) return { t: 'card', p, c: 'pick', to: n };
      if (has('warp') && d > 26) return { t: 'card', p, c: 'warp' };
      for (const [c, min] of [['d4', 11], ['d3', 8], ['d2', 5]]) if (has(c) && d >= min) return { t: 'card', p, c };
      if (has('slow') && others.length) {
        const rival = others.reduce((a, b) => (goalDistance(s, b) < goalDistance(s, a) ? b : a));
        if (goalDistance(s, rival) < d) return { t: 'card', p, c: 'slow', to: rival };
      }
      if (has('swap') && others.length) {
        const rich = others.reduce((a, b) => (s.players[b].cards.length > s.players[a].cards.length ? b : a));
        if (s.players[rich].cards.length > me.cards.length + 1) return { t: 'card', p, c: 'swap', to: rich };
      }
      if (has('half') && !me.half && me.cash > 15000) return { t: 'card', p, c: 'half' };
      if (has('block') && others.some((i) => distancesFrom(me.at)[s.players[i].at] <= 6)) return { t: 'card', p, c: 'block' };
    }
    return { t: 'roll', p };
  }
  if (s.step === 'move') {
    const ends = destinations(s, p, s.steps);
    if (!sharp()) return { t: 'move', p, to: [...ends.keys()][Math.floor(rand(dice) * ends.size)] };
    const dist = distancesFrom(s.goal), mood = { city: -0.8, card: -0.8, plus: -0.6, shop: -0.4, minus: 1 };
    let best = -1, score = Infinity;
    for (const [at, end] of ends) {
      const v = at === s.goal ? -100 : dist[at] + mood[BOARD[at].kind] - (end.met >= 0 ? 8 : 0);
      if (v < score) { score = v; best = at; }
    }
    return { t: 'move', p, to: best };
  }
  if (s.step === 'city') {
    const free = deedsAt[me.at].filter((id) => s.owner[id] < 0).sort((a, b) => (level === 1 ? DEEDS[b].price - DEEDS[a].price : DEEDS[b].rate - DEEDS[a].rate) || a - b);
    const ids = [];
    for (const id of free) if (costOf(s, p, [...ids, id]) <= me.cash * 0.9) ids.push(id);
    return ids.length ? { t: 'buy', p, ids } : { t: 'end', p };
  }
  if (s.step === 'shop') {
    const want = ['d4', 'pick', 'd3', 'guard', 'd2'].find((c) => s.stock.includes(c) && CARDS[c].price < me.cash * 0.3);
    if (want && me.cards.length < RULES.handMax) return { t: 'shopBuy', p, c: want };
    return { t: 'end', p };
  }
  return null;
}
