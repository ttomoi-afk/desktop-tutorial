// engine.js — ルール本体。画面にも通信にも触れない。
//   newGame(設定) で状態を作り、act(状態, 行動) で進める。
//   状態は保存・送信できる単純なデータ。乱数も状態の中にあるので、同じ設定に同じ行動を
//   同じ順で与えれば、どの端末でも必ず同じ結果になる（オンライン対戦はこの性質に頼っている）。
// 金額の単位は万円。

import { CARDS } from './cards.js';
import { BOARD, CITY_IDS, DEEDS, LINES, deedsAt, distancesFrom, idOf, regionOf } from './map.js';
import { COMPANIES, companiesBetween, officeAt } from './rails.js';

export { CARDS };

// ルールや盤面を変えて、途中の部屋と計算が合わなくなるときは必ず上げる
export const VERSION = 8;
export const OLDEST = 8;                              // この番号の対戦までは、続きから遊べる

// 11年目からは、大きくなった資産に合わせて、金額の伸びを速くする
const boost = (year) => (year > 10 ? 1 + 0.006 * (year - 10) * (year - 10) : 1);
export const RULES = {
  startCash: 10000,
  startAt: idOf['大阪・梅田'],
  handMax: 8,
  grant: (year) => (30000 + 10000 * (year - 1)) * boost(year),   // 目的地の到着金
  plus: [1000, 5000], minus: [1000, 5000],
  yearScale: (year) => (1 + 0.5 * (year - 1)) * boost(year),     // 年ごとの金額の伸び
  sellRate: 0.8,                                      // 借金の穴埋めで手放すときの値段
  goalNear: 8, goalFar: (s) => 26 + (s.years > 3 ? Math.min(14, s.year - 1) : 0),   // 目的地: 全員から8マス以上、平均26マス以内。長い対戦では、年ごとに遠くも選ばれる
  formAfter: 3, formChance: 0.18, formTurns: [3, 5],  // 貧乏神の変身
  stormReach: 8,                                      // つむじ風が届くマス数
  stock: 5,                                           // カード売り場に並ぶ枚数
  bill: 1000,                                         // 請求書1枚が毎月取る金額
  worn: 0.1,                                          // フリーパスが、使うたびになくなる確率
  find: [500, 1500],                                  // タコボンが毎月拾ってくる金額
  lift: 3,                                            // 増資は1件につき3回まで
  // 鉄道会社。rate: 1年の収入（値打ちに対する%） up: 投資1回で値打ちが増える割合 fares: 運賃（安い・ふつう・高い）の倍率
  rail: { rate: 8, up: 0.5, levels: 5, love: 60, fares: [0.8, 1, 1.3], drift: 12, toll: 100 },
  happen: 0.35,                                       // 毎月、できごとが起こる確率
};

// ── 対戦の時期。0: 序盤 1: 中盤 2: 後半。長い対戦でも、中盤は遅くとも4年目、後半は11年目に始まる
export const gates = (years) => [0, Math.min(36, years * 3), Math.min(120, years * 6)];
export const monthsOf = (s) => (s.year - 1) * 12 + (s.month + 8) % 12;      // 始まってから何か月たったか（1年目の4月が0）
export const phaseOf = (s) => { const g = gates(s.years), m = monthsOf(s); return m >= g[2] ? 2 : m >= g[1] ? 1 : 0; };
// 時期ごとの山札。後半は、弱い「進む」カードが出にくくなる
const ALL = Object.keys(CARDS), WEAK = ['d2', 'off3', 'warp'];
const DECKS = [0, 1, 2].map((n) => ALL.filter((c) => (CARDS[c].from || 0) <= n).flatMap((c) => Array(CARDS[c].weight * (n ? 2 : 1) >> (n === 2 && WEAK.includes(c) ? 1 : 0)).fill(c)));
const GOODS = [0, 1, 2].map((n) => ALL.filter((c) => CARDS[c].price > 0 && (CARDS[c].from || 0) <= n)), RIDES = GOODS.map((l) => l.filter((c) => CARDS[c].dice));
// カードの今の値段。年ごとに上がり、大売り出しの月は半額
const listPrice = (s, c) => Math.round(CARDS[c].price * (1 + 0.25 * (s.year - 1)) * boost(s.year) / 100) * 100;
export const priceOf = (s, c) => listPrice(s, c) / (s.bargain ? 2 : 1);
export const sellOf = (s, c) => listPrice(s, c) / 2;

// 貧乏神の姿。weight は変身先の選ばれやすさ、from は現れはじめる時期、strong は「貧乏神のお引っ越し」が効かない姿
export const FORMS = {
  normal: { name: '貧乏神' },
  chibi:  { name: 'ちび貧乏神', weight: 4 },
  big:    { name: '大貧乏神', weight: 5, strong: true },
  storm:  { name: 'つむじ風の貧乏神', weight: 3, strong: true },
  thief:  { name: 'どろぼう貧乏神', weight: 3 },
  snooze: { name: 'いねむり貧乏神', weight: 2 },
  king:   { name: '貧乏大王', weight: 3, from: 2, strong: true },
  fuku:   { name: '福の神', weight: 2 },
};

// 味方になるモンスター。別々の地域の物件駅にすみつき、その駅を独占している人の味方になる。
// power: レベル1〜3の強さ  text: 効果（{} に強さが入る）
export const ALLIES = {
  tako:    { name: 'タコボン', power: [1, 2, 3], show: ['500〜1,500万円', '1,000〜3,000万円', '1,500〜4,500万円'], text: '毎月、{}を拾ってくる（1年ごとに増える）' },
  tora:    { name: 'トラバン', power: [0.5, 0.65, 0.8], text: '貧乏神の悪さを、{}の確率で追い払う' },
  kame:    { name: 'コバンガメ', power: [1.5, 1.65, 1.8], text: '決算の物件の収益が{}になる' },
  kitsune: { name: 'フダギツネ', power: [1 / 3, 0.45, 0.6], text: '毎月、{}の確率でカードを拾ってくる' },
  ryu:     { name: 'ヨドリュウ', power: [2, 2.5, 3], text: 'プラスのマスのお金が{}、マイナスのマスで失うお金が半分になる' },
  oni:     { name: 'ドンガラ', power: [1 / 3, 0.5, 0.65], text: '{}の確率で、サイコロが1個ふえる' },
  iwa:     { name: 'イシガキン', power: [0.5, 0.65, 0.8], text: 'ほかの人が自分に使ったカードを、{}の確率で防ぐ' },
  buta:    { name: 'ホクホクブタ', power: [1.5, 1.75, 2], text: '目的地に着いたときの到着金が{}になる' },
  sika:    { name: 'オジギジカ', power: [0.1, 0.15, 0.2], show: ['1割引', '1割5分引き', '2割引'], text: '物件を買う・増資するとき、いつも{}になる' },
  namazu:  { name: 'ビワナマズ', power: [1.3, 1.5, 1.7], text: '自分の鉄道会社の収入が{}になり、ほかの人の会社に運賃を払わなくてよい' },
  tengu:   { name: 'カゼテング', power: [0.5, 0.65, 0.8], text: 'だれかが目的地に着いて貧乏神が付くとき、{}の確率でほかの人へそらす' },
  kujira:  { name: 'シオフキクジラ', power: [0.2, 0.3, 0.4], text: 'ほかの人が目的地に着いたとき、到着金の{}を自分ももらえる' },
  tanuki:  { name: 'バケダヌキ', power: [0.15, 0.22, 0.3], text: '使ったカードが、{}の確率でなくならない' },
};
const shown = (a, lv) => a.show?.[lv - 1] ?? (a.power[lv - 1] >= 1 ? `${a.power[lv - 1]}倍` : `${Math.round(a.power[lv - 1] * 100)}%`);
export const allyText = (who, lv = 1) => ALLIES[who].text.replace('{}', shown(ALLIES[who], lv));
// すみかの数と、選ばれる駅の広さ。cost: その駅の物件を全部買う値段  far: 大阪・梅田からのマス数
export const densOf = (years) => (years <= 3 ? { n: 4, cost: [25000, 60000], far: 22 } : years <= 5 ? { n: 6, cost: [40000, 150000], far: 32 } : years <= 10 ? { n: 8, cost: [50000, 200000], far: 40 } : { n: 10, cost: [80000, 400000], far: 99 });
export const growOf = (years) => [Math.min(24, years * 4), Math.min(72, years * 8)];   // 味方になって何か月でレベル2・3になるか

export const seasonOf = (month) => (month >= 6 && month <= 8 ? 'summer' : month === 12 || month <= 2 ? 'winter' : 'other');
const SEASON = { summer: { plus: 2, minus: 0.5 }, winter: { plus: 0.5, minus: 2 }, other: { plus: 1, minus: 1 } };

// ── 乱数（mulberry32。種は s.rng に入っている）
export function rand(s) {
  s.rng = (s.rng + 0x6D2B79F5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (s, a, b) => a + Math.floor(rand(s) * (b - a + 1));
const pick = (s, list) => list[Math.floor(rand(s) * list.length)];

// ── 状態を読むだけの関数
export const deedsOf = (s, p) => DEEDS.filter((d) => s.owner[d.id] === p);
export const isFarm = (id) => DEEDS[id].type === '農';  // 畑や果樹園など。貧乏神にも台風にも借金にも取られない
export const isMonopoly = (s, at) => { const o = s.owner[deedsAt[at][0]]; return o >= 0 && deedsAt[at].every((id) => s.owner[id] === o); };
export const monopolyBy = (s, at) => (deedsAt[at] && isMonopoly(s, at) ? s.owner[deedsAt[at][0]] : -1);
export const worthOf = (s, id) => DEEDS[id].price * (1 + s.lift[id]);        // 物件の今の値打ち（増資1回ごとに、もとの値段の分だけ増える）
export const earnOf = (s, id) => Math.round(DEEDS[id].price * DEEDS[id].rate / 100) * (1 + s.lift[id]) * (isMonopoly(s, DEEDS[id].at) ? 2 : 1);   // 1年の収益
export const allyLevel = (s, p, who) => s.wild.find((w) => w.by === p && w.who === who)?.lv || 0;
export const hasAlly = (s, p, who) => allyLevel(s, p, who) > 0;
const power = (s, p, who) => ALLIES[who].power[allyLevel(s, p, who) - 1] ?? 0;

// 鉄道会社
export const railsOf = (s, p) => COMPANIES.filter((c) => s.rails[c.id].by === p).map((c) => c.id);
export const railWorth = (s, c) => COMPANIES[c].price * (1 + RULES.rail.up * s.rails[c].lv);
export const railCost = (c) => COMPANIES[c].price * RULES.rail.up;                       // 投資1回の値段
export const railEarn = (s, c) => Math.round(railWorth(s, c) * RULES.rail.rate / 100 * (0.5 + s.rails[c].love / 100) * RULES.rail.fares[s.rails[c].fare]);
export const forSale = (s, at) => { const c = officeAt[at]; return c != null && s.rails[c].by < 0 ? c : -1; };   // その駅で買える会社

export const assetsOf = (s, p) => s.players[p].cash + deedsOf(s, p).reduce((a, d) => a + worthOf(s, d.id), 0) + railsOf(s, p).reduce((a, c) => a + railWorth(s, c), 0);
export const deedIncome = (s, p) => Math.round(deedsOf(s, p).reduce((a, d) => a + earnOf(s, d.id), 0) * (power(s, p, 'kame') || 1));
export const railIncome = (s, p) => Math.round(railsOf(s, p).reduce((a, c) => a + railEarn(s, c), 0) * (power(s, p, 'namazu') || 1));
export const incomeOf = (s, p) => deedIncome(s, p) + railIncome(s, p);
// 今いる駅で増資できる、自分の物件
export const raisable = (s, p, at = s.players[p].at) => (monopolyBy(s, at) === p && !s.raised ? deedsAt[at].filter((id) => s.lift[id] < RULES.lift) : []);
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
    for (const [at, from] of now) for (const to of ways(blocked, at, from)) next.set(to * 4096 + at, [to, at]);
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
// 動く人のほかの、いるマス → 席の一覧（次に番が来る順）
function peers(s, p) {
  const here = new Map();
  for (let k = 1; k < s.players.length; k++) { const i = (p + k) % s.players.length, at = s.players[i].at; here.set(at, [...(here.get(at) || []), i]); }
  return here;
}
// p がだれかのいるマスを通ったあと、貧乏神がだれに付いているか。
// p に付いていればその人へ移り、その人に付いていれば p が連れていく
const carried = (on, p, seats) => (!seats || on < 0 ? on : on === p ? seats[0] : seats.includes(on) ? p : on);
// 道を順に歩いたときの、貧乏神の受け渡し [[だれから, だれへ]…]
export function escorts(s, p, path) {
  const here = peers(s, p), out = [];
  let on = s.pest?.on ?? -1;
  for (const at of path.slice(1)) { const to = carried(on, p, here.get(at)); if (to !== on) out.push([on, to]); on = to; }
  return out;
}

// n マスちょうど進んで止まれるマスと、そこまでの道。足りない道（行き止まり）は入らない。
// path はすでに歩いた道（省略時は今いるマスから）。
// 同じマスへ行く道がいくつもあれば、貧乏神が自分に付かない道を選ぶ（on: 着いたときに貧乏神が付いている人）
export function destinations(s, p, n, path = [s.players[p].at]) {
  const blocked = blockedFor(s, p), here = peers(s, p);
  let states = [{ at: path[path.length - 1], from: path[path.length - 2] ?? -1, on: escorts(s, p, path).at(-1)?.[1] ?? s.pest?.on ?? -1, prev: null }];
  for (let i = 0; i < n; i++) {
    const next = new Map();
    for (const st of states) {
      for (const to of ways(blocked, st.at, st.from)) {
        const on = carried(st.on, p, here.get(to)), key = (to * 4096 + st.at) * 8 + on + 1;
        if (!next.has(key)) next.set(key, { at: to, from: st.at, on, prev: st });
      }
    }
    states = [...next.values()];
  }
  const ends = new Map(), nice = s.pest?.form === 'fuku';   // 福の神なら、付いてくる道を選ぶ
  for (const st of states) if (!ends.has(st.at) || ((ends.get(st.at).on === p) !== nice && (st.on === p) === nice)) ends.set(st.at, st);
  return ends;
}
// 自分で歩いた道が正しいか
function walked(s, p, path) {
  if (!Array.isArray(path) || path[0] !== s.players[p].at || path.length !== s.steps + 1) return false;
  for (let i = 1; i < path.length; i++) if (!nextSteps(s, p, path.slice(0, i)).includes(path[i])) return false;
  return true;
}
export function pathTo(st) { const path = []; for (let x = st; x; x = x.prev) path.unshift(x.at); return path; }

// ── 新しいゲーム  players: [{ name, color, cpu: 0(人)|1|2|3 }]
export function newGame({ seed, years, players, v = VERSION }) {
  const s = {
    v, rng: seed | 0, years, year: 1, month: 4, turn: 0, count: 0,
    step: 'act', used: false, steps: 0, stock: [],
    players: players.map((p) => ({ name: p.name, color: p.color, cpu: p.cpu || 0, at: RULES.startAt, cash: RULES.startCash, cards: [], pace: null, sale: 0, rest: 0, sealed: 0, safe: 0, calm: 0, goals: 0, haunted: 0, used: 0 })),   // goals から後ろは、エンディングの表彰に使う回数
    owner: Array(DEEDS.length).fill(-1), lift: Array(DEEDS.length).fill(0), raised: false,   // lift: 増資した回数  raised: この番に増資したか
    rails: COMPANIES.map(() => ({ by: -1, lv: 0, fare: 1, love: RULES.rail.love, up: 0, fared: 0 })),   // up, fared: 投資・運賃の変更をした年
    goal: -1, pest: null, aim: -1, blocks: [], history: [], wild: [],   // history: 決算ごとの総資産
    trend: 1, bargain: false,                           // trend: 次の決算の収益の倍率（好景気・不景気）  bargain: カード大売り出しの月
  };
  newGoal(s, []);
  settleWild(s);
  return s;
}

// モンスターのすみかを決める。地域が重ならないように、中くらいの広さの駅から選ぶ
function settleWild(s) {
  const { n, cost: [low, high], far } = densOf(s.years), near = distancesFrom(RULES.startAt), cost = (id) => deedsAt[id].reduce((a, d) => a + DEEDS[d].price, 0);
  const homes = CITY_IDS.filter((id) => deedsAt[id].length >= 3 && cost(id) >= low && cost(id) <= high && near[id] <= far);
  const areas = take(s, [...new Set(homes.map((id) => regionOf[id]))], n), who = take(s, Object.keys(ALLIES), n);
  s.wild = areas.map((area, i) => ({ at: pick(s, homes.filter((id) => regionOf[id] === area)), who: who[i], by: -1, lv: 1, age: 0 }));   // by: 味方にしている人の席  age: 味方になってからの月数
}
// 独占の移り変わりに合わせて、モンスターが味方になる・すみかへ帰る
function tame(s, ev) {
  for (const w of s.wild) {
    const by = monopolyBy(s, w.at);
    if (by === w.by) continue;
    if (w.by >= 0) ev.push({ k: 'stray', p: w.by, who: w.who, at: w.at });
    if (by >= 0) ev.push({ k: 'join', p: by, who: w.who, at: w.at });
    w.by = by; w.lv = 1; w.age = 0;
  }
}
// 味方のモンスターが、時間とともに育つ
const grown = (s, ev, w) => { w.lv++; w.age = Math.max(w.age, growOf(s.years)[w.lv - 2]); ev.push({ k: 'grow', p: w.by, who: w.who, lv: w.lv }); };
function raiseAllies(s, ev) { for (const w of s.wild) if (w.by >= 0) { w.age++; if (w.lv < 3 && w.age >= growOf(s.years)[w.lv - 1]) grown(s, ev, w); } }

function newGoal(s, ev) {
  const dist = (id) => s.players.map((p) => distancesFrom(id)[p.at]);
  const ok = (near, far) => CITY_IDS.filter((id) => {
    const d = dist(id);
    return id !== s.goal && Math.min(...d) >= near && d.reduce((a, b) => a + b, 0) / d.length <= far;
  });
  let list = ok(RULES.goalNear, RULES.goalFar(s));
  if (!list.length) list = ok(3, Infinity);
  if (!list.length) list = CITY_IDS.filter((id) => id !== s.goal);
  s.goal = pick(s, list);
  ev.push({ k: 'goal', at: s.goal });
}

const spend = (q, c) => { const i = q.cards.indexOf(c); if (i < 0) return false; q.cards.splice(i, 1); return true; };
const giveCard = (s, p, c) => { const hand = s.players[p].cards; if (hand.length >= RULES.handMax) return false; hand.push(c); return true; };

const drawCard = (s) => pick(s, DECKS[phaseOf(s)]);
// 物件をなくす。増資してあれば、1段下がるだけですむ。なくなったら true
function wreck(s, id) { if (s.lift[id] > 0) { s.lift[id]--; return false; } s.owner[id] = -1; return true; }
const sum = (list) => list.reduce((a, b) => a + b, 0), round = (v) => Math.round(v / 100) * 100;

// 貧乏神を from から to へ移す
function passPest(s, ev, from, to) { s.pest.on = to; ev.push({ k: 'pestMove', from, p: to, form: s.pest.form }); }
function fly(s, ev, p, at) { s.players[p].at = at; ev.push({ k: 'fly', p, at }); }

function land(s, ev) {
  const p = s.turn, me = s.players[p], cell = BOARD[me.at], scale = RULES.yearScale(s.year);
  if (me.at === s.goal) {
    const base = round(RULES.grant(s.year)), twice = spend(me, 'twice'), ally = power(s, p, 'buta'), amount = Math.round(base * (twice ? 2 : 1) * (ally || 1));
    me.cash += amount; me.goals++;
    ev.push({ k: 'arrive', p, at: me.at, amount, twice, ally: ally ? 'buta' : '' });
    s.players.forEach((q, i) => {
      if (i !== p && spend(q, 'share')) { q.cash += base; ev.push({ k: 'share', p: i, amount: base }); }
      if (i !== p && hasAlly(s, i, 'kujira')) { const part = Math.round(base * power(s, i, 'kujira')); q.cash += part; ev.push({ k: 'ally', p: i, who: 'kujira', amount: part }); }
    });
    if (s.players.length > 1) {
      const dist = distancesFrom(s.goal);
      const line = s.players.map((_, i) => i).filter((i) => i !== p).sort((a, b) => dist[s.players[b].at] - dist[s.players[a].at] || assetsOf(s, b) - assetsOf(s, a) || a - b);
      let far = line[0];
      if (hasAlly(s, far, 'tengu') && rand(s) < power(s, far, 'tengu')) { ev.push({ k: 'ally', p: far, who: 'tengu' }); far = line[1] ?? -1; }
      if (far < 0) s.pest = null; else { s.pest = { age: 0, form: 'normal', left: 0, ...s.pest, on: far }; ev.push({ k: 'pestOn', p: far, form: s.pest.form }); }
    }
    newGoal(s, ev);
  }
  const lucky = cell.kind === 'minus' && me.safe > 0;
  if (!lucky && (cell.kind === 'plus' || cell.kind === 'minus')) {
    const ally = power(s, p, 'ryu'), amount = round(int(s, ...RULES[cell.kind]) * SEASON[seasonOf(s.month)][cell.kind] * (ally ? { plus: ally, minus: 0.5 }[cell.kind] : 1) * scale);
    me.cash += cell.kind === 'plus' ? amount : -amount;
    ev.push({ k: cell.kind, p, amount, ally: ally ? 'ryu' : '' });
  }
  if (cell.kind === 'card' || lucky) {
    const card = drawCard(s);
    ev.push({ k: 'card', p, card, full: !giveCard(s, p, card) });
  }
  if (cell.kind === 'city' && (deedsAt[me.at].some((id) => s.owner[id] < 0) || raisable(s, p).length || forSale(s, me.at) >= 0)) { s.step = 'city'; return; }
  if (cell.kind === 'shop') {
    s.stock = [];
    s.stock.push(pick(s, RIDES[phaseOf(s)]));                       // 進むカードは必ず1つ並ぶ
    while (s.stock.length < RULES.stock) { const c = pick(s, GOODS[phaseOf(s)]); if (!s.stock.includes(c)) s.stock.push(c); }
    s.step = 'shop';
    return;
  }
  endTurn(s, ev);
}

// 貧乏神の悪さ。姿ごとの [悪さ, 出やすさ, いま起こせるか] から1つ選ぶ
function mischief(s, ev) {
  const p = s.turn, me = s.players[p], pest = s.pest, form = pest.form, scale = RULES.yearScale(s.year);
  const mine = deedsOf(s, p).map((d) => d.id).filter((id) => !isFarm(id)), others = s.players.map((_, i) => i).filter((i) => i !== p), room = me.cards.length < RULES.handMax, rails = railsOf(s, p);
  const say = (what, more) => ev.push({ k: 'pest', p, form, what, ...more });
  const lose = (amount) => { const a = round(amount * scale); me.cash -= a; return a; };
  // 物件をなくす悪さ。保険があれば1回だけ防ぐ。ids: なくなった物件  cut: 増資が1段下がっただけの物件
  const ruin = (what, ids) => { const safe = s.players.map((q, i) => i).filter((i) => ids.some((id) => s.owner[id] === i) && spend(s.players[i], 'insure')), hit = ids.filter((id) => !safe.includes(s.owner[id])), who = [...new Set(hit.map((id) => s.owner[id]))], cut = []; const gone = hit.filter((id) => wreck(s, id) || !cut.push(id)); say(what, { ids: gone, cut, hit: who, safe }); };
  const near = distancesFrom(me.at), blown = DEEDS.filter((d) => s.owner[d.id] >= 0 && !isFarm(d.id) && near[d.at] <= RULES.stormReach).map((d) => d.id);
  const fancy = DEEDS.filter((d) => s.owner[d.id] < 0 && d.price <= 3000).map((d) => d.id), gifts = DEEDS.filter((d) => s.owner[d.id] < 0 && d.price <= 8000).map((d) => d.id);
  const menu = {
    normal: [['cash', 24, 1], ['sell', 13, mine.length], ['card', 12, me.cards.length], ['peddle', 12, room], ['deed', 6, fancy.length], ['lazy', 10, !me.pace], ['back', 10, 1], ['sneeze', 6, others.length], ['none', 7, 1]],
    chibi: [['pocket', 7, 1], ['find', 3, room]],
    big: [['dice', 40, 1], ['deeds', 25, mine.length], ['hand', 18, me.cards.length > 1], ['bills', 17, 1]],
    storm: [['storm', 1, blown.length], ['calm', 0.0001, 1]],
    thief: [['rob', 50, others.length], ['robcard', 30, others.length && me.cards.some((c) => c !== 'bill')], ['none', 20, 1]],
    snooze: [['zzz', 1, 1]],
    king: [['dice', 40, 1], ['deeds', 25, mine.length], ['hand', 12, me.cards.length > 1], ['bills', 10, 1], ['rail', 25, rails.length]],
    fuku: [['bless', 50, 1], ['find', 30, room], ['blessdeed', 20, gifts.length]],
  }[form].filter((x) => x[2]);
  let r = rand(s) * menu.reduce((a, x) => a + x[1], 0), what = menu[0][0];
  for (const [name, w] of menu) { what = name; if ((r -= w) < 0) break; }
  const good = form === 'fuku', king = form === 'king';
  if (!good) me.haunted++;
  if (me.calm && !good) say('bell');
  else if (!good && form !== 'snooze' && hasAlly(s, p, 'tora') && rand(s) < power(s, p, 'tora')) say('chased', { who: 'tora' });
  else if ((FORMS[form].strong || form === 'thief') && spend(me, 'guard')) say('guard');
  else if (what === 'cash') say(what, { amount: lose(int(s, 1000, 5000)) });
  else if (what === 'pocket') say(what, { amount: lose(int(s, 100, 500)) });
  else if (what === 'sell') { const id = pick(s, mine); if (spend(me, 'insure')) say(what, { ids: [], cut: [], safe: [p], amount: 0 }); else { const amount = Math.round(DEEDS[id].price / 2), gone = wreck(s, id); me.cash += amount; say(what, { ids: gone ? [id] : [], cut: gone ? [] : [id], safe: [], amount }); } }
  else if (what === 'card') say(what, { card: me.cards.splice(int(s, 0, me.cards.length - 1), 1)[0] });
  else if (what === 'peddle') { const card = pick(s, DECKS[0].filter((c) => CARDS[c].price <= 5000)), amount = listPrice(s, card) * 2; me.cards.push(card); me.cash -= amount; say(what, { card, amount }); }
  else if (what === 'deed') { const id = pick(s, fancy), amount = DEEDS[id].price * 3; s.owner[id] = p; me.cash -= amount; say(what, { ids: [id], amount }); }
  else if (what === 'lazy') { me.pace = { max: 2, left: 1 }; say(what); }
  else if (what === 'back') {
    const dist = distancesFrom(s.goal), shut = blockedFor(s, p), path = [me.at], n = int(s, 1, 6);
    while (path.length <= n) { const on = BOARD[path.at(-1)].next.filter((x) => dist[x] > dist[path.at(-1)] && !shut.has(x)); if (!on.length) break; path.push(pick(s, on)); }
    say(path.length > 1 ? 'back' : 'none', { path }); me.at = path.at(-1);
  } else if (what === 'sneeze') { const q = pick(s, others), dist = distancesFrom(s.goal); say(what, { q }); fly(s, ev, q, pick(s, BOARD.filter((b) => dist[b.id] >= 2 && dist[b.id] <= 5).map((b) => b.id))); }
  else if (what === 'find') { const card = drawCard(s); me.cards.push(card); say(what, { card }); }
  else if (what === 'dice') { const dice = Array.from({ length: king ? 8 : 5 }, () => int(s, 1, 6)); say(what, { dice, amount: lose(1000 * sum(dice)) }); }
  else if (what === 'deeds') ruin(what, take(s, mine, king ? 3 : 2));
  else if (what === 'hand') { say(what, { count: me.cards.length }); me.cards = []; }
  else if (what === 'bills') { for (let i = 0; i < 3; i++) { if (me.cards.length >= RULES.handMax) me.cards.splice(int(s, 0, me.cards.length - 1), 1); me.cards.push('bill'); } say(what); }
  else if (what === 'storm') ruin(what, take(s, blown, 3));
  else if (what === 'rob') { const amount = lose(int(s, 2000, 6000)), part = Math.floor(amount / others.length); others.forEach((q) => { s.players[q].cash += part; }); say(what, { amount, part }); }
  else if (what === 'robcard') { const card = pick(s, me.cards.filter((c) => c !== 'bill')), q = pick(s, others); spend(me, card); const got = giveCard(s, q, card); say(what, { card, q: got ? q : -1 }); }
  else if (what === 'rail') { rails.forEach((c) => { s.rails[c].love = Math.max(10, s.rails[c].love - 30); }); say(what, { rails }); }
  else if (what === 'bless') { const amount = round(int(s, 2000, 6000) * scale); me.cash += amount; say(what, { amount }); }
  else if (what === 'blessdeed') { const id = pick(s, gifts); s.owner[id] = p; say(what, { ids: [id] }); }
  else say(what);

  pest.age++;
  if (form === 'normal') { if (pest.age > RULES.formAfter && rand(s) < RULES.formChance) transform(s, ev, pick(s, Object.keys(FORMS).flatMap((f) => Array((FORMS[f].from || 0) <= phaseOf(s) ? FORMS[f].weight || 0 : 0).fill(f)))); }
  else if (!--pest.left) { if (form === 'snooze') transform(s, ev, 'big'); else { pest.form = 'normal'; pest.age = 0; ev.push({ k: 'pestCalm', p, form }); } }   // いねむりから覚めると、大貧乏神になる
}
const take = (s, list, n) => { const rest = [...list], out = []; while (out.length < n && rest.length) out.push(rest.splice(int(s, 0, rest.length - 1), 1)[0]); return out; };
function transform(s, ev, form) { s.pest.form = form; s.pest.left = int(s, ...RULES.formTurns); ev.push({ k: 'pestForm', p: s.pest.on, form }); }

function endTurn(s, ev) {
  const p = s.turn, me = s.players[p];
  if (hasAlly(s, p, 'tako')) { const amount = round(int(s, ...RULES.find) * power(s, p, 'tako') * RULES.yearScale(s.year)); me.cash += amount; ev.push({ k: 'ally', p, who: 'tako', amount }); }
  if (hasAlly(s, p, 'kitsune') && rand(s) < power(s, p, 'kitsune')) { const card = drawCard(s); if (giveCard(s, p, card)) ev.push({ k: 'ally', p, who: 'kitsune', card }); }
  if (s.pest?.on === p) { mischief(s, ev); tame(s, ev); }
  const bills = me.cards.filter((c) => c === 'bill').length;
  if (bills) { const amount = Math.round(bills * RULES.bill * RULES.yearScale(s.year)); me.cash -= amount; ev.push({ k: 'bill', p, count: bills, amount }); }
  if (me.cash < 0) {                                    // 借金は、安い物件から売って返す。物件がなくなったら鉄道会社も手放す
    const ids = [], rails = [];
    for (const d of deedsOf(s, p).filter((x) => !isFarm(x.id)).sort((a, b) => worthOf(s, a.id) - worthOf(s, b.id) || a.id - b.id)) {
      if (me.cash >= 0) break;
      me.cash += Math.round(worthOf(s, d.id) * RULES.sellRate); s.owner[d.id] = -1; s.lift[d.id] = 0; ids.push(d.id);
    }
    for (const c of railsOf(s, p)) { if (me.cash >= 0) break; me.cash += letGo(s, c); rails.push(c); }
    ev.push({ k: 'debt', p, ids, rails, left: Math.min(0, me.cash) }); tame(s, ev);
  }
  if (me.sealed) me.sealed--;
  if (me.safe) me.safe--;
  if (me.calm) me.calm--;
  s.step = 'act'; s.used = false; s.raised = false; s.steps = 0; s.stock = []; s.aim = -1;
  for (;;) {                                            // 次の人へ。休みの人は飛ばす
    s.count++; s.turn = (s.turn + 1) % s.players.length;
    if (s.turn === 0) {
      if (s.month === 3) settle(s, ev);
      if (s.step === 'over') return;
      s.month = (s.month % 12) + 1;
      ev.push({ k: 'month', month: s.month, year: s.year });
      if (gates(s.years).indexOf(monthsOf(s)) > 0) ev.push({ k: 'phase', phase: phaseOf(s) });
      raiseAllies(s, ev); happening(s, ev);
    }
    s.blocks = s.blocks.filter((b) => b.by !== s.turn);
    const next = s.players[s.turn];
    if (!next.rest) return;
    next.rest--; ev.push({ k: 'rest', p: s.turn });
  }
}

// 会社を手放して、値打ちの8割を受け取る
function letGo(s, c) { const back = Math.round(railWorth(s, c) * RULES.sellRate); Object.assign(s.rails[c], { by: -1, lv: 0, fare: 1, love: RULES.rail.love, up: 0, fared: 0 }); return back; }

function settle(s, ev) {
  const deeds = s.players.map((_, p) => Math.round(deedIncome(s, p) * s.trend)), rails = s.players.map((_, p) => Math.round(railIncome(s, p) * s.trend)), income = deeds.map((v, p) => v + rails[p]);
  s.players.forEach((q, p) => { q.cash += income[p]; q.cards = q.cards.filter((c) => c !== 'bill'); });   // 請求書は決算で片付く
  const assets = s.players.map((_, p) => assetsOf(s, p)), order = ranking(s), last = s.year === s.years, scale = RULES.yearScale(s.year);
  s.history.push(assets);
  ev.push({ k: 'settle', year: s.year, income, deeds, rails, trend: s.trend, assets, order, count: s.players.map((_, p) => deedsOf(s, p).length), firms: s.players.map((_, p) => railsOf(s, p).length) });
  if (last) { s.step = 'over'; ev.push({ k: 'over', order }); return; }
  s.trend = 1;
  // 運賃が安いと人気が上がり、高いと下がる。ふつうなら、もとの人気へ少しずつ戻る
  for (const r of s.rails) if (r.by >= 0) r.love = Math.min(100, Math.max(10, r.love + [RULES.rail.drift, Math.sign(RULES.rail.love - r.love) * Math.min(4, Math.abs(RULES.rail.love - r.love)), -RULES.rail.drift][r.fare]));
  const saved = [];
  s.players.forEach((q, p) => { if (q.cash < 0) { q.cash = 0; saved.push(p); } });
  const tail = s.players.length > 1 ? order[order.length - 1] : -1, card = ['d3', 'd4', 'd6'][phaseOf(s)];
  const gift = tail >= 0 && giveCard(s, tail, card) ? tail : -1, aid = tail >= 0 && assets[tail] < assets[order[0]] * 0.4 ? round(10000 * scale) : 0;   // 1位の4割に届かない最下位には、応援のお金も出る
  if (aid) s.players[tail].cash += aid;
  if (saved.length || gift >= 0 || aid) ev.push({ k: 'relief', saved, gift, card, aid, tail });
  // 10年ごとの節目のお祝い
  if (s.year % 10 === 0) {
    const amount = round(20000 * scale), best = (f) => { const v = s.players.map((q, p) => f(q, p)), top = Math.max(...v); return top > 0 ? v.indexOf(top) : -1; };
    const awards = [['goals', best((q) => q.goals)], ['deeds', best((_, p) => deedsOf(s, p).length)], ['rails', best((_, p) => railsOf(s, p).length)], ['haunted', best((q) => q.haunted)]].filter(([, p]) => p >= 0).map(([what, p]) => ({ what, p, amount }));
    for (const a of awards) s.players[a.p].cash += amount;
    ev.push({ k: 'decade', year: s.year, awards });
  }
  s.year++;
}

// 毎月のはじめに、ときどき起こるできごと。gains: 席ごとの、増えた（減った）お金
function happening(s, ev) {
  s.bargain = false;
  if (monthsOf(s) < 2 || rand(s) >= RULES.happen) return;
  const scale = RULES.yearScale(s.year), m = s.month, owned = DEEDS.filter((d) => s.owner[d.id] >= 0), all = s.players.map((_, i) => i);
  const areas = [...new Set(owned.map((d) => regionOf[d.at]))], sort = (t) => owned.filter((d) => d.type === t), order = ranking(s), tail = order[order.length - 1];
  const menu = [
    ['fes', 20, areas.length], ['trip', 10, sort('観').length], ['crop', 14, (m === 5 || m >= 9 && m <= 11) && sort('農').length], ['catch', 10, sort('漁').length],
    ['typhoon', 14, m >= 8 && m <= 10 && areas.length], ['snow', 14, m <= 2], ['boom', 7, s.trend === 1 && m >= 4 && m <= 12], ['slump', 6, s.trend === 1 && m >= 4 && m <= 12],
    ['ticket', 8, 1], ['sale', 10, 1], ['railfes', 9, s.rails.some((r) => r.by >= 0)], ['aid', 9, all.length > 1 && assetsOf(s, tail) < assetsOf(s, order[0]) * 0.5],
  ].filter((x) => x[2]);
  let r = rand(s) * menu.reduce((a, x) => a + x[1], 0), what = menu[0][0];
  for (const [name, w] of menu) { what = name; if ((r -= w) < 0) break; }
  const tell = (more) => ev.push({ k: 'event', what, month: m, ...more });
  const share = (list, rate, more) => { const gains = all.map((p) => round(sum(list.filter((d) => s.owner[d.id] === p).map((d) => earnOf(s, d.id))) * rate)); gains.forEach((v, p) => { s.players[p].cash += v; }); tell({ gains, ...more }); };
  if (what === 'fes') { const area = pick(s, areas); share(owned.filter((d) => regionOf[d.at] === area), 1, { area }); }
  else if (what === 'trip') share(sort('観'), 0.5);
  else if (what === 'crop') share(sort('農'), 1);
  else if (what === 'catch') share(sort('漁'), 1);
  else if (what === 'typhoon') {                        // 畑と果樹園は無事
    const area = pick(s, areas), hit = owned.filter((d) => regionOf[d.at] === area && !isFarm(d.id));
    const cost = all.map((p) => round(sum(hit.filter((d) => s.owner[d.id] === p).map((d) => worthOf(s, d.id))) * 0.04)), safe = all.filter((p) => cost[p] > 0 && spend(s.players[p], 'insure'));
    const gains = cost.map((v, p) => (safe.includes(p) ? 0 : -v)); gains.forEach((v, p) => { s.players[p].cash += v; }); tell({ area, gains, safe });
  } else if (what === 'snow') { for (const q of s.players) if (!q.pace) q.pace = { max: 3, left: 1 }; tell(); }
  else if (what === 'boom' || what === 'slump') { s.trend = what === 'boom' ? 1.5 : 0.7; tell(); }
  else if (what === 'ticket') { const card = ['d2', 'd3', 'd4'][phaseOf(s)]; tell({ card, got: all.filter((p) => giveCard(s, p, card)) }); }
  else if (what === 'sale') { s.bargain = true; tell(); }
  else if (what === 'railfes') { for (const x of s.rails) if (x.by >= 0) x.love = Math.min(100, x.love + 15); tell(); }
  else if (what === 'aid') { const amount = round(5000 * scale), card = drawCard(s); s.players[tail].cash += amount; tell({ p: tail, amount, card: giveCard(s, tail, card) ? card : '' }); }
}

// のろのろ・とことこなどの遅れを1回分使い、上限を返す（0 は「1マスだけ」、99 は遅れなし）
function pace(me) { const q = me.pace; if (!q) return 99; if (!--q.left) me.pace = null; return q.max; }
function roll(s, ev, count) {
  const cap = pace(s.players[s.turn]), max = Math.min(6, cap || 6), ally = !!cap && hasAlly(s, s.turn, 'oni') && rand(s) < power(s, s.turn, 'oni');
  const dice = Array.from({ length: count + ally }, () => int(s, 1, max));
  start(s, ev, dice, cap ? dice.reduce((a, b) => a + b, 0) : 1, !cap, ally ? 'oni' : '');
}
// 進む番にする。only: 目に関係なく1マスだけ  cut: 通行止めのせいで、出た目より少ないマス数しか進めない
function start(s, ev, dice, n, only = false, ally = '') {
  // 出た目の分だけ進める道は必ずある。足りないのは、通行止めで閉じ込められたときだけ
  s.steps = reach(blockedFor(s, s.turn), s.players[s.turn].at, -1, n); s.step = 'move';
  ev.push({ k: 'roll', p: s.turn, dice, only, cut: s.steps < n ? s.steps : null, ally });
}

// ── カード
// 行き先を選ぶカードの行き先。局面だけから決まるので、使う前に画面で見せられる
const EXPRESS = LINES.find((l) => l[0] === '新幹線')[2].split(' ').map((n) => idOf[n]);
export function offers(s, c = 'tour') {
  const p = s.turn, ok = (id) => id !== s.goal && id !== s.players[p].at, dice = { rng: s.rng ^ 0x3C6EF372 };
  if (c === 'bullet') return EXPRESS.filter(ok);
  return take(dice, (c === 'home' ? [...new Set(deedsOf(s, p).map((d) => d.at))] : CITY_IDS).filter(ok), 4);
}
// まんなか便: 目的地までの最短の道の、ちょうど真ん中のマス
function halfway(s, p) { const at = s.players[p].at, to = distancesFrom(s.goal), from = distancesFrom(at), all = to[at], half = Math.floor(all / 2); return BOARD.filter((b) => to[b.id] === half && from[b.id] === all - half).map((b) => b.id); }
// モンスターさがし便: まだだれの味方でもないモンスターの、いちばん近いすみか
function nearestDen(s, p) { const from = distancesFrom(s.players[p].at); return s.wild.filter((w) => w.by < 0 && w.at !== s.players[p].at && w.at !== s.goal).sort((a, b) => from[a.at] - from[b.at] || a.at - b.at)[0]?.at ?? -1; }
// 物件ゆずって: 買い取れる物件
export const grabbable = (s, p) => (deedsAt[s.players[p].at] || []).filter((id) => s.owner[id] >= 0 && s.owner[id] !== p && !isMonopoly(s, DEEDS[id].at));
export const grabCost = (s, id) => worthOf(s, id) / 2;
// リフォーム券: 増資できる自分の物件
export const fixable = (s, p) => (deedsAt[s.players[p].at] || []).filter((id) => s.owner[id] === p && s.lift[id] < RULES.lift);
export const fixCost = (id) => DEEDS[id].price / 2;
// 会社ゆずって: 買い取れる会社
export const railgrabs = (s, p) => COMPANIES.filter((c) => s.rails[c.id].by >= 0 && s.rails[c.id].by !== p).map((c) => c.id);
const choicesFor = (s, p, c) => ({ grab: grabbable(s, p).filter((id) => grabCost(s, id) <= s.players[p].cash), reform: fixable(s, p).filter((id) => fixCost(id) <= s.players[p].cash), railgrab: railgrabs(s, p).filter((x) => railWorth(s, x) <= s.players[p].cash) }[c]);
// カードを使う相手として選べるか
export const targetable = (s, p, c, q) => q !== p && !!s.players[q] && (c !== 'steal' || s.players[q].cards.some((x) => x !== 'bill')) && (c !== 'bill' || s.players[q].cards.length < RULES.handMax) && (c !== 'strike' || railsOf(s, q).length > 0);
// 今使えない理由。使えるなら ''
export function whyNot(s, p, c) {
  const me = s.players[p], card = CARDS[c], { sale } = card, foe = s.pest && s.pest.on !== p, held = s.pest?.on === p;
  if (card.passive) return '持っているだけで効きます';
  if (s.used) return 'この番はもう使いました';
  if (me.sealed) return 'カードおあずけ中です';
  if (sale && me.sale >= sale) return '割引はもう付いています';
  if (c === 'grab' && !choicesFor(s, p, c).length) return grabbable(s, p).length ? 'お金が足りません' : 'ほかの人の物件がある駅で使えます';
  if (c === 'reform' && !choicesFor(s, p, c).length) return fixable(s, p).length ? 'お金が足りません' : '増資できる自分の物件がある駅で使えます';
  if (c === 'railgrab' && !choicesFor(s, p, c).length) return railgrabs(s, p).length ? 'お金が足りません' : 'ほかの人が鉄道会社を持っているときに使えます';
  if (c === 'dup' && !me.cards.some((x) => x !== 'dup' && x !== 'bill')) return 'ふやせるカードがありません';
  if (c === 'home' && !offers(s, c).length) return '自分の物件がある駅が、ほかにありません';
  if (c === 'middle' && distancesFrom(s.goal)[me.at] < 4) return '目的地は、もうすぐ近くです';
  if (c === 'scout' && nearestDen(s, p) < 0) return 'さがせるモンスターがいません';
  if (c === 'snack' && !s.wild.some((w) => w.by === p && w.lv < 3)) return '育てられる味方のモンスターがいません';
  if (c === 'fes' && !deedsOf(s, p).some((d) => regionOf[d.at] === regionOf[me.at])) return 'この地域に自分の物件がありません';
  if (c === 'bonus' && !deedsOf(s, p).length) return '自分の物件がありません';
  if (c === 'double' && me.cash <= 0) return '所持金がありません';
  if (['away', 'bell', 'manju'].includes(c) && !held) return '貧乏神が付いているときに使えます';
  if (c === 'away' && FORMS[s.pest.form].strong) return `${FORMS[s.pest.form].name}には効きません`;
  if (['away', 'bell', 'manju'].includes(c) && s.pest.form === 'fuku') return '今は福の神です';
  if (c === 'bell' && me.calm) return 'もう鈴が効いています';
  if (c === 'manju' && s.pest.form === 'chibi') return 'もうちび貧乏神です';
  if (c === 'feed' && !foe) return 'ほかの人に貧乏神が付いているときに使えます';
  if (c === 'feed' && ['big', 'king'].includes(s.pest.form)) return `もう${FORMS[s.pest.form].name}です`;
  if (c === 'exile' && !s.pest) return '今は貧乏神がいません';
  if (card.needs === 'player' && !s.players.some((_, q) => targetable(s, p, c, q))) return '使える相手がいません';
  return '';
}
// カードの効果を受ける相手の席。自分だけに効くカードは空
function aimOf(s, p, c, to) {
  if (CARDS[c].needs === 'player') return [to];
  if (c === 'grab') return [s.owner[to]];
  if (c === 'railgrab') return [s.rails[to].by];
  if (c === 'feed') return [s.pest.on];
  return ['sleep', 'smash', 'gather', 'split', 'jam', 'present'].includes(c) ? s.players.map((_, i) => i).filter((i) => i !== p) : [];
}
function playCard(s, ev, c, to) {
  const p = s.turn, me = s.players[p], card = CARDS[c], n = s.players.length, others = Array.from({ length: n - 1 }, (_, k) => (p + 1 + k) % n);
  const need = { number: () => Number.isInteger(to) && to >= 1 && to <= card.max, player: () => targetable(s, p, c, to), city: () => offers(s, c).includes(to), deed: () => choicesFor(s, p, c).includes(to), rail: () => choicesFor(s, p, c).includes(to), own: () => to !== 'dup' && to !== 'bill' && me.cards.includes(to) }[card.needs];
  if (need && !need()) return false;
  const open = card.needs === 'city' ? to : null;
  return () => {
    // 身代わり地蔵: 自分に使われた attack のカードを1回だけ防ぐ
    const hits = (q) => {
      if (spend(s.players[q], 'shield')) ev.push({ k: 'shield', p: q, by: p });
      else if (hasAlly(s, q, 'iwa') && rand(s) < power(s, q, 'iwa')) ev.push({ k: 'shield', p: q, by: p, who: 'iwa' });
      else return true;
      return false;
    };
    const q = s.players[to], dist = distancesFrom(s.goal);
    // 状態だけが変わるカードの結果。who: 効果を受けた人の席
    const set = (...who) => { if (who.length) ev.push({ k: 'set', card: c, p, who, at: me.at }); };
    if (card.free && rand(s) >= RULES.worn) me.cards.push(c);
    else if (card.free) ev.push({ k: 'worn', p, card: c });
    else if (c !== 'bill' && hasAlly(s, p, 'tanuki') && rand(s) < power(s, p, 'tanuki')) { me.cards.push(c); ev.push({ k: 'ally', p, who: 'tanuki', card: c }); }
    if (card.dice) return roll(s, ev, card.dice);
    switch (c) {
      case 'middle': fly(s, ev, p, pick(s, halfway(s, p))); return land(s, ev);
      case 'scout': fly(s, ev, p, nearestDen(s, p)); return land(s, ev);
      case 'pick': case 'pick12': { const cap = pace(me), n = cap ? Math.min(cap, to) : 1; return start(s, ev, [n], n); }
      case 'warp': fly(s, ev, p, pick(s, CITY_IDS.filter((id) => id !== me.at && id !== s.goal))); return land(s, ev);
      case 'tour': case 'home': case 'bullet': fly(s, ev, p, open); return land(s, ev);
      case 'near': fly(s, ev, p, pick(s, BOARD.filter((b) => dist[b.id] >= 3 && dist[b.id] <= 8).map((b) => b.id))); return land(s, ev);
      case 'shopgo': { const from = distancesFrom(me.at); fly(s, ev, p, BOARD.filter((b) => b.kind === 'shop' && b.id !== me.at).sort((a, b) => from[a.id] - from[b.id] || a.id - b.id)[0].id); return land(s, ev); }
      case 'chase': fly(s, ev, p, q.at); if (s.pest?.on === p) passPest(s, ev, p, to); else if (s.pest?.on === to) passPest(s, ev, to, p); return land(s, ev);
      case 'again': return land(s, ev);
      case 'trade': if (hits(to)) { const at = me.at; fly(s, ev, p, q.at); fly(s, ev, to, at); } return;
      case 'slow': if (hits(to)) { q.pace = { max: 3, left: 1 }; set(to); } return;
      case 'crawl': if (hits(to)) { q.pace = { max: 0, left: 2 }; set(to); } return;
      case 'far': if (hits(to)) { const line = [...dist].sort((a, b) => b - a)[Math.floor(BOARD.length / 4)]; fly(s, ev, to, pick(s, BOARD.filter((b) => dist[b.id] >= line).map((b) => b.id))); } return;
      case 'sleep': { const who = others.filter(hits); for (const i of who) s.players[i].rest++; return set(...who); }
      case 'jam': { const who = others.filter(hits); for (const i of who) s.players[i].pace = { max: 3, left: 1 }; return set(...who); }
      case 'strike': if (hits(to)) { for (const x of railsOf(s, to)) s.rails[x].love = Math.max(10, s.rails[x].love - 30); set(to); } return;
      case 'block': s.blocks.push({ at: me.at, by: p }); return set(p);
      case 'gather': for (const i of others) if (s.players[i].at !== me.at) fly(s, ev, i, me.at); if (s.pest?.on === p) passPest(s, ev, p, others[0]); return;
      case 'steal': if (hits(to)) { s.step = 'steal'; s.aim = to; } return;
      case 'smash': for (const i of others) if (s.players[i].cards.length && hits(i)) { const lost = take(s, s.players[i].cards.map((_, k) => k), 2).sort((a, b) => b - a).map((k) => s.players[i].cards.splice(k, 1)[0]); if (lost.length) ev.push({ k: 'lost', p: i, cards: lost }); } return;
      case 'swap': if (hits(to)) { [me.cards, q.cards] = [q.cards, me.cards]; set(to, p); } return;
      case 'seal': if (hits(to)) { q.sealed = 2; set(to); } return;
      case 'off3': case 'half': case 'off7': case 'gold': me.sale = card.sale; return set(p);
      case 'reform': me.cash -= fixCost(to); s.lift[to]++; ev.push({ k: 'raise', p, ids: [to], cost: fixCost(to) }); return;
      case 'grab': { const from = s.owner[to], cost = grabCost(s, to); if (hits(from)) { me.cash -= cost; s.players[from].cash += cost; s.owner[to] = p; ev.push({ k: 'grab', p, from, ids: [to], cost, monopoly: isMonopoly(s, me.at) }); tame(s, ev); } return; }
      case 'split': { const amount = Math.floor(s.players.reduce((a, x) => a + x.cash, 0) / n); s.players.forEach((x) => { x.cash = amount; }); ev.push({ k: 'split', p, amount }); return; }
      case 'purse': if (hits(to)) { [me.cash, q.cash] = [q.cash, me.cash]; ev.push({ k: 'purse', p, q: to }); } return;
      case 'present': { let amount = 0; const each = round(2000 * RULES.yearScale(s.year)), who = others.filter(hits); for (const i of who) { s.players[i].cash -= each; amount += each; } me.cash += amount; ev.push({ k: 'present', p, who, each, amount }); return; }
      case 'fes': case 'bonus': { const list = deedsOf(s, p).filter((d) => c === 'bonus' || regionOf[d.at] === regionOf[me.at]), amount = round(sum(list.map((d) => earnOf(s, d.id))) * (c === 'fes' ? 1 : 0.5)); me.cash += amount; ev.push({ k: 'extra', p, card: c, amount, area: c === 'fes' ? regionOf[me.at] : '' }); return; }
      case 'double': { const won = rand(s) < 0.5, amount = won ? Math.min(me.cash, round(100000 * RULES.yearScale(s.year))) : -Math.ceil(me.cash / 2); me.cash += amount; ev.push({ k: 'double', p, amount }); return; }
      case 'railgrab': { const from = s.rails[to].by, cost = railWorth(s, to); if (hits(from)) { me.cash -= cost; s.players[from].cash += cost; s.rails[to].by = p; ev.push({ k: 'railGrab', p, from, c: to, cost }); } return; }
      case 'gamble': { const won = rand(s) < 0.25, amount = won ? Math.round(20000 * RULES.yearScale(s.year)) : 0; me.cash += amount; ev.push({ k: 'gamble', p, amount }); return; }
      case 'dup': me.cards.push(to); ev.push({ k: 'dup', p, card: to }); return;
      case 'pack': { const got = []; for (let i = 0; i < 3; i++) { const x = drawCard(s); if (giveCard(s, p, x)) got.push(x); } ev.push({ k: 'pack', p, cards: got }); return; }
      case 'regoal': newGoal(s, ev); return;
      case 'safe': me.safe = 3; return set(p);
      case 'snack': grown(s, ev, s.wild.filter((w) => w.by === p && w.lv < 3).sort((a, b) => a.lv - b.lv || b.age - a.age || a.at - b.at)[0]); return;
      case 'bell': me.calm = 3; return set(p);
      case 'manju': return transform(s, ev, 'chibi');
      case 'exile': ev.push({ k: 'pestGone', from: s.pest.on, form: s.pest.form }); s.pest = null; return;
      case 'away': if (hits(to)) passPest(s, ev, p, to); return;
      case 'feed': if (hits(s.pest.on)) transform(s, ev, 'big'); return;
      case 'bill': if (hits(to)) { q.cards.push('bill'); set(to); }
    }
  };
}

// 行動を1つ適用する。起きたことの一覧を返す。できない行動なら null（状態は変わらない）。
//   { t:'roll' } { t:'card', c, to? } { t:'take', c } { t:'drop', c } { t:'move', path } { t:'buy', ids } { t:'raise', ids } { t:'railBuy' } { t:'rail', c, do:'up'|'fare'|'sell', v? } { t:'shopBuy', c } { t:'shopSell', c } { t:'end' }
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
      spend(me, a.c); s.used = true; me.used++;
      ev.push({ k: 'use', p, card: a.c, to: a.to ?? null, aim: aimOf(s, p, a.c, a.to) });
      use();
      return ev;
    }
    case 'act:rail': {                                  // 自分の鉄道会社の経営。番は使わない
      const r = s.rails[a.c];
      if (!r || r.by !== p) return null;
      if (a.do === 'up') { const cost = railCost(a.c); if (r.lv >= RULES.rail.levels || r.up === s.year || cost > me.cash) return null; me.cash -= cost; r.lv++; r.up = s.year; r.love = Math.min(100, r.love + 8); ev.push({ k: 'railUp', p, c: a.c, lv: r.lv, cost }); return ev; }
      if (a.do === 'fare') { if (![0, 1, 2].includes(a.v) || a.v === r.fare || r.fared === s.year) return null; r.fare = a.v; r.fared = s.year; ev.push({ k: 'railFare', p, c: a.c, fare: a.v }); return ev; }
      if (a.do === 'sell') { const amount = letGo(s, a.c); me.cash += amount; ev.push({ k: 'railSell', p, c: a.c, amount }); return ev; }
      return null;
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
      const path = a.path || (end && pathTo(end));
      if (!path || (a.path && !walked(s, p, path))) return null;
      const passed = escorts(s, p, path);
      mix();
      me.at = path[path.length - 1];
      ev.push({ k: 'move', p, path: [...path] });
      for (const [from, to] of passed) passPest(s, ev, from, to);
      payTolls(s, ev, p, path);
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
      ev.push({ k: 'buy', p, ids, cost, monopoly: isMonopoly(s, me.at) }); tame(s, ev);
      return leave(s, ev);
    }
    case 'city:raise': {                                // 独占している駅の物件を、1件につき1段ずつ育てる
      const ids = [...new Set(Array.isArray(a.ids) ? a.ids : [])], list = raisable(s, p), cost = costOf(s, p, ids);
      if (!ids.length || ids.some((id) => !list.includes(id)) || cost > me.cash) return null;
      mix();
      me.cash -= cost; me.sale = 0; s.raised = true;
      ids.forEach((id) => { s.lift[id]++; });
      ev.push({ k: 'raise', p, ids, cost });
      return leave(s, ev);
    }
    case 'city:railBuy': {
      const c = forSale(s, me.at);
      if (c < 0 || COMPANIES[c].price > me.cash) return null;
      mix();
      me.cash -= COMPANIES[c].price; Object.assign(s.rails[c], { by: p, up: 0, fared: 0 });
      ev.push({ k: 'railBuy', p, c, cost: COMPANIES[c].price });
      return leave(s, ev, true);
    }
    case 'shop:shopBuy': {
      if (!s.stock.includes(a.c) || priceOf(s, a.c) > me.cash || !giveCard(s, p, a.c)) return null;
      me.cash -= priceOf(s, a.c); s.stock.splice(s.stock.indexOf(a.c), 1);
      ev.push({ k: 'shopBuy', p, card: a.c });
      return ev;
    }
    case 'shop:shopSell': {
      const at = me.cards.indexOf(a.c);
      if (at < 0) return null;
      me.cards.splice(at, 1); me.cash += sellOf(s, a.c);
      ev.push({ k: 'shopSell', p, card: a.c });
      return ev;
    }
    case 'city:end': case 'shop:end': mix(); endTurn(s, ev); return ev;
    default: return null;
  }
}

// 駅での用事がまだできるなら続け、なければ番を終える
function leave(s, ev, more = false) {                // more: まだ買っていない物件も見る
  const p = s.turn, me = s.players[p], c = forSale(s, me.at), can = (ids) => ids.some((id) => costOf(s, p, [id]) <= me.cash);
  if (!can(raisable(s, p)) && !(c >= 0 && COMPANIES[c].price <= me.cash) && !(more && can(deedsAt[me.at].filter((id) => s.owner[id] < 0)))) endTurn(s, ev);
  return ev;
}
// ほかの人の会社の線路をサイコロで進んだときの運賃 [[席, 金額]…]。どれか1つでも自分の会社か、だれのものでもない会社が通る区間はただ
export function tollsOf(s, p, path) {
  if (hasAlly(s, p, 'namazu')) return [];
  const due = {};
  for (let i = 1; i < path.length; i++) {
    const list = companiesBetween(path[i - 1], path[i]);
    if (!list.length || list.some((c) => s.rails[c].by < 0 || s.rails[c].by === p)) continue;
    const c = list.reduce((a, b) => (s.rails[b].fare < s.rails[a].fare ? b : a)), by = s.rails[c].by;
    due[by] = (due[by] || 0) + RULES.rail.toll * RULES.rail.fares[s.rails[c].fare] * RULES.yearScale(s.year);
  }
  return Object.entries(due).map(([q, v]) => [Number(q), Math.round(v)]);
}
function payTolls(s, ev, p, path) {
  const to = tollsOf(s, p, path);
  if (!to.length) return;
  for (const [q, v] of to) { s.players[p].cash -= v; s.players[q].cash += v; }
  ev.push({ k: 'toll', p, to, amount: sum(to.map((x) => x[1])) });
}

// まとめて買う（増資する）ときの値段。クーポンがあれば、いちばん高い1件だけ割引。オジギジカがいれば全体が割引
export function costOf(s, p, ids) {
  const prices = ids.map((id) => DEEDS[id].price), off = prices.length ? Math.floor(Math.max(...prices) * s.players[p].sale / 100) : 0;
  return Math.round((sum(prices) - off) * (1 - power(s, p, 'sika')));
}
