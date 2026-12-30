// cpu.js — コンピューターの判断。状態だけから決まるので、どの端末で計算しても同じ手になる
import { BOARD, DEEDS, deedsAt, distancesFrom } from './map.js';
import { COMPANIES } from './rails.js';
import { CARDS, FORMS, RULES, assetsOf, costOf, destinations, fixCost, fixable, forSale, goalDistance, grabCost, grabbable, offers, phaseOf, priceOf, railCost, railEarn, railWorth, railgrabs, railsOf, raisable, rand, seasonOf, targetable, whyNot } from './engine.js';

const SKILL = [0, 0.6, 0.85, 1];
const CURSE = { normal: 8, chibi: 1, big: 20, storm: 14, thief: 8, snooze: 6, king: 30, fuku: -10 };   // 貧乏神の姿ごとの、いやがる強さ
const WANT = ['f4', 'd6', 'f3', 'pick12', 'd4', 'pick', 'tour', 'bullet', 'gold', 'off7', 'd3', 'f2', 'steal', 'near', 'away', 'guard', 'insure', 'shield', 'd2'];   // 売り場で買いたい順

export function cpuAction(s) {
  const p = s.turn, me = s.players[p], level = me.cpu || 2;
  const dice = { rng: s.rng ^ 0x5bd1e995 }, sharp = () => rand(dice) < SKILL[level];
  const others = s.players.map((_, i) => i).filter((i) => i !== p);
  if (s.step === 'act') { const card = sharp() && (manage(s, p) || cpuCard(s, p, others)); return card ? { t: 'card', ...card, p } : { t: 'roll', p }; }
  if (s.step === 'steal') { const hand = s.players[s.aim].cards.filter((c) => c !== 'bill'); return { t: 'take', p, c: hand.reduce((a, b) => (CARDS[b].price > CARDS[a].price ? b : a)) }; }
  if (s.step === 'move') {
    const ends = destinations(s, p, s.steps);
    if (!sharp()) return { t: 'move', p, to: [...ends.keys()][Math.floor(rand(dice) * ends.size)] };
    const dist = distancesFrom(s.goal), mood = { city: -0.8, card: -0.8, plus: -0.6, shop: -0.4, minus: 1 };
    // 寄り道したい駅: いま独占できるモンスターのすみか、買える鉄道会社の本社、増資できる自分の駅
    const pull = (at) => {
      if (BOARD[at].kind !== 'city') return 0;
      const rest = deedsAt[at].filter((id) => s.owner[id] !== p), free = rest.every((id) => s.owner[id] < 0), firm = forSale(s, at);
      if (s.wild.some((w) => w.at === at) && rest.length && free) { const cost = costOf(s, p, rest); if (cost <= me.cash) return 12; if (cost <= me.cash * 1.6) return 5; }
      if (firm >= 0 && COMPANIES[firm].price <= me.cash * 0.8) return 12;
      if (rest.length && free && costOf(s, p, rest) <= me.cash * 0.6) return 1.5;
      return raisable(s, p, at).some((id) => DEEDS[id].price > me.cash * 0.1 && DEEDS[id].price <= me.cash * 0.6) ? 3 : 0;
    };
    let best = -1, score = Infinity;
    for (const [at, end] of ends) {
      const curse = (end.on === p) - (s.pest?.on === p);    // 1: 貧乏神を連れてきてしまう  -1: 押し付けられる
      const v = at === s.goal ? -100 : dist[at] + mood[BOARD[at].kind] + (curse && curse * CURSE[s.pest.form]) - pull(at);
      if (v < score) { score = v; best = at; }
    }
    return { t: 'move', p, to: best };
  }
  if (s.step === 'city') {
    const firm = forSale(s, me.at);
    if (firm >= 0 && COMPANIES[firm].price <= me.cash * 0.85) return { t: 'railBuy', p };
    const gather = (list, limit) => { const ids = []; for (const id of list) if (costOf(s, p, [...ids, id]) <= limit) ids.push(id); return ids; };
    const free = deedsAt[me.at].filter((id) => s.owner[id] < 0).sort((a, b) => (level === 1 ? DEEDS[b].price - DEEDS[a].price : DEEDS[b].rate - DEEDS[a].rate) || a - b);
    const ids = gather(free, me.cash * (s.wild.some((w) => w.at === me.at) ? 1 : 0.9));   // すみかの駅では、手元のお金を全部使ってでも集める
    if (ids.length) return { t: 'buy', p, ids };
    const up = gather(raisable(s, p).sort((a, b) => DEEDS[b].rate - DEEDS[a].rate || a - b), me.cash * 0.6);
    return up.length ? { t: 'raise', p, ids: up } : { t: 'end', p };
  }
  if (s.step === 'shop') {
    if (me.cards.includes('bill')) return { t: 'shopSell', p, c: 'bill' };
    const want = WANT.find((c) => s.stock.includes(c) && priceOf(s, c) < me.cash * 0.3);
    if (want && me.cards.length < RULES.handMax) return { t: 'shopBuy', p, c: want };
    return { t: 'end', p };
  }
  return null;
}
// 鉄道会社の経営: 余裕があれば投資し、人気が高ければ運賃を上げ、下がったら戻す
function manage(s, p) {
  const me = s.players[p];
  for (const c of railsOf(s, p)) {
    const r = s.rails[c];
    if (r.lv < RULES.rail.levels && r.up !== s.year && railCost(c) <= me.cash * 0.35) return { t: 'rail', c, do: 'up' };
    const v = r.love >= 85 ? 2 : r.love <= 50 ? 0 : r.fare;
    if (v !== r.fare && r.fared !== s.year) return { t: 'rail', c, do: 'fare', v };
  }
  return null;
}
// 使うカードを選ぶ。使わないなら null
function cpuCard(s, p, others) {
  const me = s.players[p], d = goalDistance(s, p), dist = distancesFrom(s.goal), can = (c) => me.cards.includes(c) && !whyNot(s, p, c);
  const most = (f, c) => others.filter((q) => !c || targetable(s, p, c, q)).reduce((a, b) => (a == null || f(b) > f(a) ? b : a), null);
  const lead = most((q) => assetsOf(s, q)), close = most((q) => -goalDistance(s, q)), rd = close == null ? 99 : goalDistance(s, close);
  const held = s.pest?.on === p, bad = held && !['chibi', 'fuku'].includes(s.pest.form);
  for (const [c, max] of [['pick', 6], ['pick12', 12]]) if (can(c) && !me.pace && d <= max) for (let n = d; n <= max; n++) if (destinations(s, p, n).has(s.goal)) return { c, to: n };
  if (bad) {
    if (can('away')) return { c: 'away', to: lead };
    if (can('chase')) return { c: 'chase', to: lead };
    if (can('gather')) return { c: 'gather' };
    if (can('exile')) return { c: 'exile' };
    if (FORMS[s.pest.form].strong && can('manju')) return { c: 'manju' };
    if (can('bell') && s.pest.form !== 'snooze') return { c: 'bell' };
    if (can('manju')) return { c: 'manju' };
  }
  if (can('bill')) return { c: 'bill', to: most((q) => assetsOf(s, q), 'bill') };
  if (can('sleep')) return { c: 'sleep' };
  if (can('jam')) return { c: 'jam' };
  if (can('present')) return { c: 'present' };
  if (can('snack')) return { c: 'snack' };
  if (rd <= 7 && rd < d - 3) {                          // 先に着かれそう
    if (can('trade')) return { c: 'trade', to: close };
    for (const c of ['regoal', 'far', 'crawl', 'slow', 'seal']) if (can(c)) return c === 'regoal' ? { c } : { c, to: close };
  }
  if (can('grab')) { const id = grabbable(s, p).filter((x) => grabCost(s, x) <= me.cash).sort((a, b) => DEEDS[b].price - DEEDS[a].price || a - b)[0]; return { c: 'grab', to: id }; }
  if (can('railgrab')) { const id = railgrabs(s, p).filter((x) => railWorth(s, x) <= me.cash).sort((a, b) => railEarn(s, b) - railEarn(s, a) || a - b)[0]; return { c: 'railgrab', to: id }; }
  if (can('reform')) { const id = fixable(s, p).filter((x) => fixCost(x) <= me.cash * 0.6).sort((a, b) => DEEDS[b].price - DEEDS[a].price || a - b)[0]; if (id != null && DEEDS[id].price > priceOf(s, 'reform') * 2) return { c: 'reform', to: id }; }
  if (can('strike')) return { c: 'strike', to: most((q) => railsOf(s, q).reduce((a, c) => a + railEarn(s, c), 0), 'strike') };
  if (can('bonus')) return { c: 'bonus' };
  if (can('fes')) return { c: 'fes' };
  const rich = most((q) => s.players[q].cash);
  if (can('purse') && s.players[rich].cash > me.cash + 20000) return { c: 'purse', to: rich };
  if (can('split') && s.players.reduce((a, q) => a + q.cash, 0) / s.players.length > me.cash + 8000) return { c: 'split' };
  if (can('double') && me.cash < 20000 && me.cash > 0) return { c: 'double' };
  if (can('feed') && s.pest.on === lead) return { c: 'feed' };
  if (can('near') && d > 10) return { c: 'near' };
  if (can('scout') && me.cash > 80000 && d > 10) return { c: 'scout' };
  for (const c of ['tour', 'bullet', 'home']) if (can(c)) { const best = offers(s, c).reduce((a, b) => (dist[b] < dist[a] ? b : a)); if (dist[best] < d - 8) return { c, to: best }; }
  if (can('middle') && d >= 16) return { c: 'middle' };
  if (can('warp') && d > 24) return { c: 'warp' };
  const full = me.cards.length >= RULES.handMax - 1;
  if (!full) for (const [c, min] of [['d6', 18], ['f4', 9], ['d4', 11], ['f3', 8], ['d3', 8], ['f2', 5], ['d2', 5]]) if (can(c) && d >= min) return { c };
  const hand = most((q) => s.players[q].cards.length, 'steal');
  if (can('steal') && s.players[hand].cards.length > 1) return { c: 'steal', to: hand };
  if (can('smash') && others.reduce((a, q) => a + s.players[q].cards.length, 0) > 3) return { c: 'smash' };
  if (can('swap') && s.players[hand ?? lead].cards.length > me.cards.length + 1) return { c: 'swap', to: hand ?? lead };
  if (can('pack') && me.cards.length <= RULES.handMax - 2) return { c: 'pack' };
  if (can('dup')) { const c = ['f4', 'f3', 'd6', 'pick12', 'd4', 'steal', 'd3', 'pick', 'f2', 'd2'].find((x) => me.cards.includes(x)); if (c) return { c: 'dup', to: c }; }
  if (can('gamble')) return { c: 'gamble' };
  for (const [c, min] of [['gold', 60000], ['off7', 40000], ['half', 15000], ['off3', 5000]]) if (can(c) && me.cash > min) return { c };
  if (can('safe') && seasonOf(s.month) === 'winter') return { c: 'safe' };
  if (can('seal') && s.players[lead].cards.length > 2) return { c: 'seal', to: lead };
  if (can('shopgo') && me.cash > 30000 && me.cards.length < 4) return { c: 'shopgo' };
  if (can('again') && me.cash > 30000 && deedsAt[me.at]?.some((id) => s.owner[id] < 0 && DEEDS[id].price < me.cash * 0.6)) return { c: 'again' };
  if (can('block') && others.some((i) => distancesFrom(me.at)[s.players[i].at] <= 6)) return { c: 'block' };
  if (full) for (const c of ['f4', 'd6', 'f3', 'd4', 'd3', 'f2', 'd2', 'slow', 'crawl', 'far', 'bell']) if (can(c)) return CARDS[c].needs ? { c, to: close } : { c };
  return null;
}
