// engine.js — ルール本体。画面にも通信にも触れない。
//   newGame(設定) で状態を作り、act(状態, 行動) で進める。
//   状態は保存・送信できる単純なデータ。乱数も状態の中にあるので、同じ設定に同じ行動を
//   同じ順で与えれば、どの端末でも必ず同じ結果になる（オンライン対戦はこの性質に頼っている）。
// 金額の単位は万円。

import { CARDS } from './cards.js';
import { BOARD, CITY_IDS, DEEDS, deedsAt, distancesFrom, idOf } from './map.js';

export { CARDS };

// ルールや盤面を変えて、途中の部屋と計算が合わなくなるときは必ず上げる
export const VERSION = 5;

export const RULES = {
  startCash: 10000,
  startAt: idOf['大阪・梅田'],
  handMax: 8,
  grant: (year) => 30000 + 10000 * (year - 1),        // 目的地の到着金
  plus: [1000, 5000], minus: [1000, 5000],
  yearScale: (year) => 1 + 0.5 * (year - 1),          // 年ごとの金額の伸び
  sellRate: 0.8,                                      // 借金の穴埋めで手放すときの値段
  goalNear: 8, goalFar: 26,                           // 目的地: 全員から8マス以上、平均26マス以内
  formAfter: 3, formChance: 0.18, formTurns: [3, 5],  // 貧乏神の変身
  stormReach: 8,                                      // つむじ風が届くマス数
  stock: 5,                                           // カード売り場に並ぶ枚数
  bill: 1000,                                         // 請求書1枚が毎月取る金額
};

const DECK = Object.keys(CARDS).flatMap((c) => Array(CARDS[c].weight).fill(c));
const GOODS = Object.keys(CARDS).filter((c) => CARDS[c].price > 0), RIDES = GOODS.filter((c) => CARDS[c].dice);

// 貧乏神の姿。weight は変身先の選ばれやすさ
export const FORMS = {
  normal: { name: '貧乏神' },
  chibi:  { name: 'ちび貧乏神', weight: 3 },
  big:    { name: '大貧乏神', weight: 5 },
  storm:  { name: 'つむじ風の貧乏神', weight: 3 },
};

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

// 次に進める隣のマス。折り返しはできないので、行き止まりでは空になる
const ways = (blocked, at, from) => BOARD[at].next.filter((x) => x !== from && !blocked.has(x));
// at から（from へは戻らずに）n マスのうち、実際に進めるマス数。行き止まりで足りないときは n より小さくなる
function reach(blocked, at, from, n) {
  let now = [[at, from]];
  for (let i = 0; i < n; i++) {
    const next = new Map();
    for (const [at, from] of now) for (const to of ways(blocked, at, from)) next.set(to * 1000 + at, [to, at]);
    if (!next.size) return i;
    now = [...next.values()];
  }
  return n;
}
export const nextSteps = (s, p, path) => ways(blockedFor(s, p), path[path.length - 1], path[path.length - 2] ?? -1);
// 次に進める向きを、残りのマス数をちょうど使い切れるか で分ける。shut: [マス, そこから先も含めて進めるマス数（0 は通行止め）]
export function choices(s, p, path) {
  const blocked = blockedFor(s, p), here = path[path.length - 1], left = s.steps - path.length + 1, open = [], shut = [];
  if (left > 0) for (const to of BOARD[here].next) {
    if (to === path[path.length - 2]) continue;
    const n = blocked.has(to) ? 0 : 1 + reach(blocked, to, here, left - 1);
    if (n === left) open.push(to); else shut.push([to, n]);
  }
  return { open, shut };
}
// 通行止めになっているマス → 止めた人の席
export const blockedAt = (s, id) => s.blocks.find((b) => b.at === id)?.by ?? -1;
// 貧乏神が付いている人が、いまほかの人のいる駅 → その人の席
function rivalsAt(s, p) {
  const here = new Map();
  if (s.pest?.on === p) for (let k = 1; k < s.players.length; k++) { const i = (p + k) % s.players.length, q = s.players[i]; if (!here.has(q.at)) here.set(q.at, i); }
  return here;
}
const metOn = (here, path) => { const at = path.slice(1).find((x) => here.has(x)); return at == null ? -1 : here.get(at); };

// n マスちょうど進んで止まれるマスと、そこまでの道。足りない道（行き止まり）は入らない。
// path はすでに歩いた道（省略時は今いるマスから）。
// 貧乏神が付いている人は、だれかとすれ違える道を優先する。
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
    states = [...next.values()];
  }
  const ends = new Map();
  for (const st of states) if (!ends.has(st.at) || (ends.get(st.at).met < 0 && st.met >= 0)) ends.set(st.at, st);
  return ends;
}
// 自分で歩いた道が正しいか。正しければ、すれ違った相手（いなければ -1）、だめなら null
function walked(s, p, path) {
  if (!Array.isArray(path) || path[0] !== s.players[p].at || path.length !== s.steps + 1) return null;
  for (let i = 1; i < path.length; i++) if (!nextSteps(s, p, path.slice(0, i)).includes(path[i])) return null;
  return metOn(rivalsAt(s, p), path);
}
export function pathTo(st) { const path = []; for (let x = st; x; x = x.prev) path.unshift(x.at); return path; }

// ── 新しいゲーム  players: [{ name, color, cpu: 0(人)|1|2|3 }]
export function newGame({ seed, years, players }) {
  const s = {
    v: VERSION, rng: seed | 0, years, year: 1, month: 4, turn: 0, count: 0,
    step: 'act', used: false, steps: 0, stock: [],
    players: players.map((p) => ({ name: p.name, color: p.color, cpu: p.cpu || 0, at: RULES.startAt, cash: RULES.startCash, cards: [], pace: null, sale: 0, rest: 0, sealed: 0, safe: 0 })),
    owner: Array(DEEDS.length).fill(-1), goal: -1, pest: null, aim: -1, blocks: [], history: [],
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

const spend = (q, c) => { const i = q.cards.indexOf(c); if (i < 0) return false; q.cards.splice(i, 1); return true; };
const giveCard = (s, p, c) => { const hand = s.players[p].cards; if (hand.length >= RULES.handMax) return false; hand.push(c); return true; };

// 貧乏神を from から to へ移す
function passPest(s, ev, from, to) { s.pest.on = to; ev.push({ k: 'pestMove', from, p: to, form: s.pest.form }); }
function fly(s, ev, p, at) { s.players[p].at = at; ev.push({ k: 'fly', p, at }); }

function land(s, ev) {
  const p = s.turn, me = s.players[p], cell = BOARD[me.at], scale = RULES.yearScale(s.year);
  if (me.at === s.goal) {
    const base = RULES.grant(s.year), twice = spend(me, 'twice'), amount = base * (twice ? 2 : 1);
    me.cash += amount;
    ev.push({ k: 'arrive', p, at: me.at, amount, twice });
    s.players.forEach((q, i) => { if (i !== p && spend(q, 'share')) { q.cash += base; ev.push({ k: 'share', p: i, amount: base }); } });
    if (s.players.length > 1) {
      const dist = distancesFrom(s.goal);
      const far = s.players.map((_, i) => i).filter((i) => i !== p)
        .sort((a, b) => dist[s.players[b].at] - dist[s.players[a].at] || assetsOf(s, b) - assetsOf(s, a) || a - b)[0];
      s.pest = { age: 0, form: 'normal', left: 0, ...s.pest, on: far };
      ev.push({ k: 'pestOn', p: far, form: s.pest.form });
    }
    newGoal(s, ev);
  }
  const lucky = cell.kind === 'minus' && me.safe > 0;
  if (!lucky && (cell.kind === 'plus' || cell.kind === 'minus')) {
    const amount = Math.round(int(s, ...RULES[cell.kind]) * SEASON[seasonOf(s.month)][cell.kind] * scale / 100) * 100;
    me.cash += cell.kind === 'plus' ? amount : -amount;
    ev.push({ k: cell.kind, p, amount });
  }
  if (cell.kind === 'card' || lucky) {
    const card = pick(s, DECK);
    ev.push({ k: 'card', p, card, full: !giveCard(s, p, card) });
  }
  if (cell.kind === 'city' && deedsAt[me.at].some((id) => s.owner[id] < 0)) { s.step = 'city'; return; }
  if (cell.kind === 'shop') {
    s.stock = [];
    s.stock.push(pick(s, RIDES));                       // 進むカードは必ず1つ並ぶ
    while (s.stock.length < RULES.stock) { const c = pick(s, GOODS); if (!s.stock.includes(c)) s.stock.push(c); }
    s.step = 'shop';
    return;
  }
  endTurn(s, ev);
}

// 貧乏神の悪さ。姿ごとの [悪さ, 出やすさ, いま起こせるか] から1つ選ぶ
function mischief(s, ev) {
  const p = s.turn, me = s.players[p], pest = s.pest, form = pest.form, scale = RULES.yearScale(s.year);
  const mine = deedsOf(s, p).map((d) => d.id), others = s.players.map((_, i) => i).filter((i) => i !== p), room = me.cards.length < RULES.handMax;
  const say = (what, more) => ev.push({ k: 'pest', p, form, what, ...more });
  const lose = (amount) => { const a = Math.round(amount * scale / 100) * 100; me.cash -= a; return a; };
  const near = distancesFrom(me.at), blown = DEEDS.filter((d) => s.owner[d.id] >= 0 && near[d.at] <= RULES.stormReach).map((d) => d.id);
  const fancy = DEEDS.filter((d) => s.owner[d.id] < 0 && d.price <= 3000).map((d) => d.id);
  const menu = {
    normal: [['cash', 24, 1], ['sell', 13, mine.length], ['card', 12, me.cards.length], ['peddle', 12, room], ['deed', 6, fancy.length], ['lazy', 10, !me.pace], ['back', 10, 1], ['sneeze', 6, others.length], ['none', 7, 1]],
    chibi: [['pocket', 7, 1], ['find', 3, room]],
    big: [['dice', 40, 1], ['deeds', 25, mine.length], ['hand', 18, me.cards.length > 1], ['bills', 17, 1]],
    storm: [['storm', 1, blown.length], ['calm', 0.0001, 1]],
  }[form].filter((x) => x[2]);
  let r = rand(s) * menu.reduce((a, x) => a + x[1], 0), what = menu[0][0];
  for (const [name, w] of menu) { what = name; if ((r -= w) < 0) break; }
  if ((form === 'big' || form === 'storm') && spend(me, 'guard')) say('guard');
  else if (what === 'cash') say(what, { amount: lose(int(s, 1000, 5000)) });
  else if (what === 'pocket') say(what, { amount: lose(int(s, 100, 500)) });
  else if (what === 'sell') { const id = pick(s, mine), amount = Math.round(DEEDS[id].price / 2); s.owner[id] = -1; me.cash += amount; say(what, { ids: [id], amount }); }
  else if (what === 'card') say(what, { card: me.cards.splice(int(s, 0, me.cards.length - 1), 1)[0] });
  else if (what === 'peddle') { const card = pick(s, DECK.filter((c) => CARDS[c].price <= 5000)), amount = CARDS[card].price * 2; me.cards.push(card); me.cash -= amount; say(what, { card, amount }); }
  else if (what === 'deed') { const id = pick(s, fancy), amount = DEEDS[id].price * 3; s.owner[id] = p; me.cash -= amount; say(what, { ids: [id], amount }); }
  else if (what === 'lazy') { me.pace = { max: 2, left: 1 }; say(what); }
  else if (what === 'back') {
    const dist = distancesFrom(s.goal), shut = blockedFor(s, p), path = [me.at], n = int(s, 1, 6);
    while (path.length <= n) { const on = BOARD[path.at(-1)].next.filter((x) => dist[x] > dist[path.at(-1)] && !shut.has(x)); if (!on.length) break; path.push(pick(s, on)); }
    say(path.length > 1 ? 'back' : 'none', { path }); me.at = path.at(-1);
  } else if (what === 'sneeze') { const q = pick(s, others), dist = distancesFrom(s.goal); say(what, { q }); fly(s, ev, q, pick(s, BOARD.filter((b) => dist[b.id] >= 2 && dist[b.id] <= 5).map((b) => b.id))); }
  else if (what === 'find') { const card = pick(s, DECK); me.cards.push(card); say(what, { card }); }
  else if (what === 'dice') { const dice = Array.from({ length: 5 }, () => int(s, 1, 6)); say(what, { dice, amount: lose(1000 * dice.reduce((a, b) => a + b)) }); }
  else if (what === 'deeds') { const ids = take(s, mine, 2); ids.forEach((id) => { s.owner[id] = -1; }); say(what, { ids }); }
  else if (what === 'hand') { say(what, { count: me.cards.length }); me.cards = []; }
  else if (what === 'bills') { for (let i = 0; i < 3; i++) { if (me.cards.length >= RULES.handMax) me.cards.splice(int(s, 0, me.cards.length - 1), 1); me.cards.push('bill'); } say(what); }
  else if (what === 'storm') { const ids = take(s, blown, 3), hit = [...new Set(ids.map((id) => s.owner[id]))]; ids.forEach((id) => { s.owner[id] = -1; }); say(what, { ids, hit }); }
  else say(what);

  pest.age++;
  if (form !== 'normal') { if (!--pest.left) { pest.form = 'normal'; pest.age = 0; ev.push({ k: 'pestCalm', p, form }); } }
  else if (pest.age > RULES.formAfter && rand(s) < RULES.formChance) transform(s, ev, pick(s, Object.keys(FORMS).flatMap((f) => Array(FORMS[f].weight || 0).fill(f))));
}
const take = (s, list, n) => { const rest = [...list], out = []; while (out.length < n && rest.length) out.push(rest.splice(int(s, 0, rest.length - 1), 1)[0]); return out; };
function transform(s, ev, form) { s.pest.form = form; s.pest.left = int(s, ...RULES.formTurns); ev.push({ k: 'pestForm', p: s.pest.on, form }); }

function endTurn(s, ev) {
  const p = s.turn, me = s.players[p];
  if (s.pest?.on === p) mischief(s, ev);
  const bills = me.cards.filter((c) => c === 'bill').length;
  if (bills) { const amount = Math.round(bills * RULES.bill * RULES.yearScale(s.year)); me.cash -= amount; ev.push({ k: 'bill', p, count: bills, amount }); }
  if (me.cash < 0) {
    const ids = [];
    for (const d of deedsOf(s, p).sort((a, b) => a.price - b.price || a.id - b.id)) {
      if (me.cash >= 0) break;
      s.owner[d.id] = -1; me.cash += Math.round(d.price * RULES.sellRate); ids.push(d.id);
    }
    ev.push({ k: 'debt', p, ids, left: Math.min(0, me.cash) });
  }
  if (me.sealed) me.sealed--;
  if (me.safe) me.safe--;
  s.step = 'act'; s.used = false; s.steps = 0; s.stock = []; s.aim = -1;
  for (;;) {                                            // 次の人へ。休みの人は飛ばす
    s.count++; s.turn = (s.turn + 1) % s.players.length;
    if (s.turn === 0) {
      if (s.month === 3) settle(s, ev);
      if (s.step === 'over') return;
      s.month = (s.month % 12) + 1;
      ev.push({ k: 'month', month: s.month, year: s.year });
    }
    s.blocks = s.blocks.filter((b) => b.by !== s.turn);
    const next = s.players[s.turn];
    if (!next.rest) return;
    next.rest--; ev.push({ k: 'rest', p: s.turn });
  }
}

function settle(s, ev) {
  const income = s.players.map((_, p) => incomeOf(s, p));
  s.players.forEach((q, p) => { q.cash += income[p]; q.cards = q.cards.filter((c) => c !== 'bill'); });   // 請求書は決算で片付く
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

// のろのろ・とことこなどの遅れを1回分使い、上限を返す（0 は「1マスだけ」、99 は遅れなし）
function pace(me) { const q = me.pace; if (!q) return 99; if (!--q.left) me.pace = null; return q.max; }
function roll(s, ev, count) {
  const cap = pace(s.players[s.turn]), max = Math.min(6, cap || 6);
  const dice = Array.from({ length: count }, () => int(s, 1, max));
  start(s, ev, dice, cap ? dice.reduce((a, b) => a + b, 0) : 1, !cap);
}
// 進む番にする。only: 目に関係なく1マスだけ  cut: 通行止めのせいで、出た目より少ないマス数しか進めない
function start(s, ev, dice, n, only = false) {
  // 出た目の分だけ進める道は必ずある。足りないのは、通行止めで閉じ込められたときだけ
  s.steps = reach(blockedFor(s, s.turn), s.players[s.turn].at, -1, n); s.step = 'move';
  ev.push({ k: 'roll', p: s.turn, dice, only, cut: s.steps < n ? s.steps : null });
}

// ── カード
// えらべる便の行き先。局面だけから決まるので、使う前に画面で見せられる
export function offers(s) {
  const dice = { rng: s.rng ^ 0x3C6EF372 }, list = CITY_IDS.filter((id) => id !== s.goal && id !== s.players[s.turn].at);
  return take(dice, list, 4);
}
// 物件ゆずって: 買い取れる物件
export const grabbable = (s, p) => (deedsAt[s.players[p].at] || []).filter((id) => s.owner[id] >= 0 && s.owner[id] !== p && !isMonopoly(s, DEEDS[id].at));
export const grabCost = (id) => DEEDS[id].price / 2;
// カードを使う相手として選べるか
export const targetable = (s, p, c, q) => q !== p && !!s.players[q] && (c !== 'steal' || s.players[q].cards.some((x) => x !== 'bill')) && (c !== 'bill' || s.players[q].cards.length < RULES.handMax);
// 今使えない理由。使えるなら ''
export function whyNot(s, p, c) {
  const me = s.players[p], card = CARDS[c], sale = { half: 50, gold: 90 }[c];
  if (card.passive) return '持っているだけで効きます';
  if (s.used) return 'この番はもう使いました';
  if (me.sealed) return 'カードおあずけ中です';
  if (sale && me.sale >= sale) return '割引はもう付いています';
  if (c === 'grab' && !grabbable(s, p).some((id) => grabCost(id) <= me.cash)) return grabbable(s, p).length ? 'お金が足りません' : 'ほかの人の物件がある駅で使えます';
  if (c === 'dup' && !me.cards.some((x) => x !== 'dup' && x !== 'bill')) return 'ふやせるカードがありません';
  if (c === 'away' && s.pest?.on !== p) return '貧乏神が付いているときに使えます';
  if (c === 'away' && (s.pest.form === 'big' || s.pest.form === 'storm')) return `${FORMS[s.pest.form].name}には効きません`;
  if (c === 'feed' && (!s.pest || s.pest.on === p)) return 'ほかの人に貧乏神が付いているときに使えます';
  if (c === 'feed' && s.pest.form === 'big') return 'もう大貧乏神です';
  if (card.needs === 'player' && !s.players.some((_, q) => targetable(s, p, c, q))) return '使える相手がいません';
  return '';
}
// カードの効果を受ける相手の席。自分だけに効くカードは空
function aimOf(s, p, c, to) {
  if (CARDS[c].needs === 'player') return [to];
  if (c === 'grab') return [s.owner[to]];
  if (c === 'feed') return [s.pest.on];
  return ['sleep', 'smash', 'gather', 'split'].includes(c) ? s.players.map((_, i) => i).filter((i) => i !== p) : [];
}
function playCard(s, ev, c, to) {
  const p = s.turn, me = s.players[p], card = CARDS[c], n = s.players.length, others = Array.from({ length: n - 1 }, (_, k) => (p + 1 + k) % n);
  const need = { number: () => Number.isInteger(to) && to >= 1 && to <= 6, player: () => targetable(s, p, c, to), city: () => offers(s).includes(to), deed: () => grabbable(s, p).includes(to) && grabCost(to) <= me.cash, own: () => to !== 'dup' && to !== 'bill' && me.cards.includes(to) }[card.needs];
  if (need && !need()) return false;
  const open = card.needs === 'city' ? to : null;
  return () => {
    // 身代わり地蔵: 自分に使われた attack のカードを1回だけ防ぐ
    const hits = (q) => { if (!spend(s.players[q], 'shield')) return true; ev.push({ k: 'shield', p: q, by: p }); return false; };
    const q = s.players[to], dist = distancesFrom(s.goal);
    // 状態だけが変わるカードの結果。who: 効果を受けた人の席
    const set = (...who) => { if (who.length) ev.push({ k: 'set', card: c, p, who, at: me.at }); };
    if (card.free && rand(s) >= 1 / 3) me.cards.push(c);
    else if (card.free) ev.push({ k: 'worn', p, card: c });
    if (card.dice) return roll(s, ev, card.dice);
    switch (c) {
      case 'pick': { const cap = pace(me), n = cap ? Math.min(cap, to) : 1; return start(s, ev, [n], n); }
      case 'warp': fly(s, ev, p, pick(s, CITY_IDS.filter((id) => id !== me.at && id !== s.goal))); return land(s, ev);
      case 'tour': fly(s, ev, p, open); return land(s, ev);
      case 'near': fly(s, ev, p, pick(s, BOARD.filter((b) => dist[b.id] >= 3 && dist[b.id] <= 8).map((b) => b.id))); return land(s, ev);
      case 'shopgo': { const from = distancesFrom(me.at); fly(s, ev, p, BOARD.filter((b) => b.kind === 'shop' && b.id !== me.at).sort((a, b) => from[a.id] - from[b.id] || a.id - b.id)[0].id); return land(s, ev); }
      case 'chase': fly(s, ev, p, q.at); if (s.pest?.on === p) passPest(s, ev, p, to); return land(s, ev);
      case 'again': return land(s, ev);
      case 'trade': if (hits(to)) { const at = me.at; fly(s, ev, p, q.at); fly(s, ev, to, at); } return;
      case 'slow': if (hits(to)) { q.pace = { max: 3, left: 1 }; set(to); } return;
      case 'crawl': if (hits(to)) { q.pace = { max: 0, left: 2 }; set(to); } return;
      case 'far': if (hits(to)) { const line = [...dist].sort((a, b) => b - a)[Math.floor(BOARD.length / 4)]; fly(s, ev, to, pick(s, BOARD.filter((b) => dist[b.id] >= line).map((b) => b.id))); } return;
      case 'sleep': { const who = others.filter(hits); for (const i of who) s.players[i].rest++; return set(...who); }
      case 'block': s.blocks.push({ at: me.at, by: p }); return set(p);
      case 'gather': for (const i of others) if (s.players[i].at !== me.at) fly(s, ev, i, me.at); if (s.pest?.on === p) passPest(s, ev, p, others[0]); return;
      case 'steal': if (hits(to)) { s.step = 'steal'; s.aim = to; } return;
      case 'smash': for (const i of others) if (s.players[i].cards.length && hits(i)) { const lost = take(s, s.players[i].cards.map((_, k) => k), 2).sort((a, b) => b - a).map((k) => s.players[i].cards.splice(k, 1)[0]); if (lost.length) ev.push({ k: 'lost', p: i, cards: lost }); } return;
      case 'swap': if (hits(to)) { [me.cards, q.cards] = [q.cards, me.cards]; set(to, p); } return;
      case 'seal': if (hits(to)) { q.sealed = 2; set(to); } return;
      case 'half': me.sale = 50; return set(p);
      case 'gold': me.sale = 90; return set(p);
      case 'grab': { const from = s.owner[to], cost = grabCost(to); if (hits(from)) { me.cash -= cost; s.players[from].cash += cost; s.owner[to] = p; ev.push({ k: 'grab', p, from, ids: [to], cost, monopoly: isMonopoly(s, me.at) }); } return; }
      case 'split': { const amount = Math.floor(s.players.reduce((a, x) => a + x.cash, 0) / n); s.players.forEach((x) => { x.cash = amount; }); ev.push({ k: 'split', p, amount }); return; }
      case 'purse': if (hits(to)) { [me.cash, q.cash] = [q.cash, me.cash]; ev.push({ k: 'purse', p, q: to }); } return;
      case 'gamble': { const won = rand(s) < 0.25, amount = won ? Math.round(20000 * RULES.yearScale(s.year)) : 0; me.cash += amount; ev.push({ k: 'gamble', p, amount }); return; }
      case 'dup': me.cards.push(to); ev.push({ k: 'dup', p, card: to }); return;
      case 'pack': { const got = []; for (let i = 0; i < 3; i++) { const x = pick(s, DECK); if (giveCard(s, p, x)) got.push(x); } ev.push({ k: 'pack', p, cards: got }); return; }
      case 'regoal': newGoal(s, ev); return;
      case 'safe': me.safe = 3; return set(p);
      case 'away': if (hits(to)) passPest(s, ev, p, to); return;
      case 'feed': if (hits(s.pest.on)) transform(s, ev, 'big'); return;
      case 'bill': if (hits(to)) { q.cards.push('bill'); set(to); }
    }
  };
}

// 行動を1つ適用する。起きたことの一覧を返す。できない行動なら null（状態は変わらない）。
//   { t:'roll' } { t:'card', c, to? } { t:'take', c } { t:'drop', c } { t:'move', path } { t:'buy', ids } { t:'shopBuy', c } { t:'shopSell', c } { t:'end' }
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
      if (!CARDS[a.c] || !me.cards.includes(a.c) || whyNot(s, p, a.c)) return null;
      const use = playCard(s, ev, a.c, a.to);
      if (!use) return null;
      mix();
      spend(me, a.c); s.used = true;
      ev.push({ k: 'use', p, card: a.c, to: a.to ?? null, aim: aimOf(s, p, a.c, a.to) });
      use();
      return ev;
    }
    case 'act:drop':                                    // 手札を空ける。番も使用枚数も使わない
      if (a.c === 'bill' || !spend(me, a.c)) return null;
      ev.push({ k: 'drop', p, card: a.c });
      return ev;
    case 'steal:take': {
      const q = s.players[s.aim];
      if (a.c === 'bill' || !spend(q, a.c)) return null;
      mix();
      me.cards.push(a.c); ev.push({ k: 'take', p, from: s.aim, card: a.c });
      s.step = 'act'; s.aim = -1;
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
      if (met >= 0) passPest(s, ev, p, met);
      land(s, ev);
      return ev;
    }
    case 'city:buy': {
      const ids = [...new Set(Array.isArray(a.ids) ? a.ids : [])];
      if (!ids.length || ids.some((id) => !deedsAt[me.at].includes(id) || s.owner[id] >= 0)) return null;
      const cost = costOf(s, p, ids);
      if (cost > me.cash) return null;
      mix();
      me.cash -= cost; me.sale = 0;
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

// まとめて買うときの値段。クーポンがあれば、いちばん高い1件だけ割引
export function costOf(s, p, ids) {
  const prices = ids.map((id) => DEEDS[id].price);
  return prices.reduce((a, b) => a + b, 0) - (prices.length ? Math.floor(Math.max(...prices) * s.players[p].sale / 100) : 0);
}

// ── コンピューターの判断。状態だけから決まるので、どの端末で計算しても同じ手になる
const SKILL = [0, 0.6, 0.85, 1];
export function cpuAction(s) {
  const p = s.turn, me = s.players[p], level = me.cpu || 2;
  const dice = { rng: s.rng ^ 0x5bd1e995 }, sharp = () => rand(dice) < SKILL[level];
  const others = s.players.map((_, i) => i).filter((i) => i !== p);
  if (s.step === 'act') { const card = sharp() && cpuCard(s, p, others); return card ? { t: 'card', p, ...card } : { t: 'roll', p }; }
  if (s.step === 'steal') { const hand = s.players[s.aim].cards.filter((c) => c !== 'bill'); return { t: 'take', p, c: hand.reduce((a, b) => (CARDS[b].price > CARDS[a].price ? b : a)) }; }
  if (s.step === 'move') {
    const ends = destinations(s, p, s.steps);
    if (!sharp()) return { t: 'move', p, to: [...ends.keys()][Math.floor(rand(dice) * ends.size)] };
    const dist = distancesFrom(s.goal), mood = { city: -0.8, card: -0.8, plus: -0.6, shop: -0.4, minus: 1 };
    let best = -1, score = Infinity;
    for (const [at, end] of ends) {
      const v = at === s.goal ? -100 : dist[at] + mood[BOARD[at].kind] - (end.met >= 0 ? { normal: 8, chibi: 1, big: 20, storm: 14 }[s.pest.form] : 0);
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
    if (me.cards.includes('bill')) return { t: 'shopSell', p, c: 'bill' };
    const want = ['f3', 'd4', 'pick', 'tour', 'd3', 'f2', 'steal', 'away', 'guard', 'shield', 'd2'].find((c) => s.stock.includes(c) && CARDS[c].price < me.cash * 0.3);
    if (want && me.cards.length < RULES.handMax) return { t: 'shopBuy', p, c: want };
    return { t: 'end', p };
  }
  return null;
}
// 使うカードを選ぶ。使わないなら null
function cpuCard(s, p, others) {
  const me = s.players[p], d = goalDistance(s, p), dist = distancesFrom(s.goal), can = (c) => me.cards.includes(c) && !whyNot(s, p, c);
  const most = (f, c) => others.filter((q) => !c || targetable(s, p, c, q)).reduce((a, b) => (a == null || f(b) > f(a) ? b : a), null);
  const lead = most((q) => assetsOf(s, q)), close = most((q) => -goalDistance(s, q)), rd = close == null ? 99 : goalDistance(s, close);
  if (can('pick')) for (let n = 1; n <= 6; n++) if (!me.pace && destinations(s, p, n).has(s.goal)) return { c: 'pick', to: n };
  if (s.pest?.on === p && s.pest.form !== 'chibi') {
    if (can('away')) return { c: 'away', to: lead };
    if (can('chase')) return { c: 'chase', to: lead };
    if (can('gather')) return { c: 'gather' };
  }
  if (can('bill')) return { c: 'bill', to: most((q) => assetsOf(s, q), 'bill') };
  if (can('sleep')) return { c: 'sleep' };
  if (rd <= 7 && rd < d - 3) {                          // 先に着かれそう
    if (can('trade')) return { c: 'trade', to: close };
    for (const c of ['regoal', 'far', 'crawl', 'slow', 'seal']) if (can(c)) return c === 'regoal' ? { c } : { c, to: close };
  }
  if (can('grab')) { const id = grabbable(s, p).filter((x) => grabCost(x) <= me.cash).sort((a, b) => DEEDS[b].price - DEEDS[a].price || a - b)[0]; return { c: 'grab', to: id }; }
  const rich = most((q) => s.players[q].cash);
  if (can('purse') && s.players[rich].cash > me.cash + 20000) return { c: 'purse', to: rich };
  if (can('split') && s.players.reduce((a, q) => a + q.cash, 0) / s.players.length > me.cash + 8000) return { c: 'split' };
  if (can('feed') && s.pest.on === lead) return { c: 'feed' };
  if (can('near') && d > 10) return { c: 'near' };
  if (can('tour')) { const best = offers(s).reduce((a, b) => (dist[b] < dist[a] ? b : a)); if (dist[best] < d - 8) return { c: 'tour', to: best }; }
  if (can('warp') && d > 24) return { c: 'warp' };
  const full = me.cards.length >= RULES.handMax - 1;
  if (!full) for (const [c, min] of [['d4', 11], ['f3', 8], ['d3', 8], ['f2', 5], ['d2', 5]]) if (can(c) && d >= min) return { c };
  const hand = most((q) => s.players[q].cards.length, 'steal');
  if (can('steal') && s.players[hand].cards.length > 1) return { c: 'steal', to: hand };
  if (can('smash') && others.reduce((a, q) => a + s.players[q].cards.length, 0) > 3) return { c: 'smash' };
  if (can('swap') && s.players[hand ?? lead].cards.length > me.cards.length + 1) return { c: 'swap', to: hand ?? lead };
  if (can('pack') && me.cards.length <= RULES.handMax - 2) return { c: 'pack' };
  if (can('dup')) { const c = ['f3', 'd4', 'steal', 'd3', 'pick', 'f2', 'd2'].find((x) => me.cards.includes(x)); if (c) return { c: 'dup', to: c }; }
  if (can('gamble')) return { c: 'gamble' };
  if (can('gold') && me.cash > 60000) return { c: 'gold' };
  if (can('half') && me.cash > 15000) return { c: 'half' };
  if (can('safe') && seasonOf(s.month) === 'winter') return { c: 'safe' };
  if (can('seal') && s.players[lead].cards.length > 2) return { c: 'seal', to: lead };
  if (can('shopgo') && me.cash > 30000 && me.cards.length < 4) return { c: 'shopgo' };
  if (can('again') && me.cash > 30000 && deedsAt[me.at]?.some((id) => s.owner[id] < 0 && DEEDS[id].price < me.cash * 0.6)) return { c: 'again' };
  if (can('block') && others.some((i) => distancesFrom(me.at)[s.players[i].at] <= 6)) return { c: 'block' };
  if (full) for (const c of ['f3', 'd4', 'd3', 'f2', 'd2', 'slow', 'crawl', 'far']) if (can(c)) return CARDS[c].needs ? { c, to: close } : { c };
  return null;
}
