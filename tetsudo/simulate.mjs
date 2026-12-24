// simulate.mjs — 設計したルールの自動対戦。`node tetsudo/simulate.mjs [試合数]` で実行。
// README.md の数値（資金・援助金・妨害の強さ）がゲームとして成り立つかを確かめるためのもの。
// 季節イベントと妨害カードは入れていない。金額の単位は万円。
import { CITIES, buildBoard, distancesFrom } from './map.js';

export const RULES = {
  startCash: 10000,
  handMax: 8,
  grant: (year) => 30000 + 10000 * (year - 1),        // 目的地の到着金
  plus: [1000, 5000], minus: [1000, 5000],            // マス1回の増減（季節・年で変わる）
  yearScale: (year) => 1 + 0.5 * (year - 1),
  season: { summer: { plus: 2, minus: 0.5 }, winter: { plus: 0.5, minus: 2 }, other: { plus: 1, minus: 1 } },
  sellRate: 0.8,                                      // 借金の穴埋めで手放すときの値段
  exactStop: true,                                    // 目的地はちょうどの目でだけ到着
  relief: true,                                       // 決算で借金を帳消しにし、最下位に移動カードを1枚配る
  pest: true, bigChance: 0.12, bigAfter: 3, bigTurns: [3, 5],
  cards: { d2: { dice: 2, price: 3000 }, d3: { dice: 3, price: 8000 }, d4: { dice: 4, price: 20000 }, warp: { price: 5000 }, guard: { price: 10000 } },
  cardWeights: ['d2', 'd2', 'd2', 'd3', 'd3', 'd4', 'warp', 'warp', 'guard'],
};

const board = buildBoard();
const cityIds = board.filter((c) => c.kind === 'city').map((c) => c.id);
const dist = board.map((c) => distancesFrom(board, c.id));
const tokyo = board.find((c) => c.city === '東京').id;

function rng(seed) {                                   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function play({ years, seed, skills = [1, 1, 1, 1], rules = RULES }) {
  const R = rules, rand = rng(seed);
  const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const deeds = [];
  for (const id of cityIds) for (const [name, price, rate] of CITIES[board[id].city].props) deeds.push({ at: id, name, price, rate, owner: -1 });
  const ps = skills.map((skill, i) => ({ i, skill, at: tokyo, cash: R.startCash, cards: [] }));
  const log = { arrivals: 0, arrivalTurns: [], bigTurns: 0, pestTurns: 0, debtTurns: 0, turns: 0, monopolies: 0, leaders: [], buys: 0 };
  let goal, pest = null, since = 0;

  const newGoal = () => { const far = cityIds.filter((id) => id !== goal && Math.min(...ps.map((p) => dist[p.at][id])) >= 8); goal = pick(far.length ? far : cityIds.filter((id) => id !== goal)); };
  const owned = (p) => deeds.filter((d) => d.owner === p.i);
  const assets = (p) => p.cash + owned(p).reduce((a, d) => a + d.price, 0);
  const monopoly = (p, at) => deeds.every((d) => d.at !== at || d.owner === p.i);
  const giveCard = (p, c) => { if (p.cards.length < R.handMax) p.cards.push(c); };
  const settleDebt = (p) => {
    for (const d of owned(p).sort((a, b) => a.price - b.price)) { if (p.cash >= 0) break; d.owner = -1; p.cash += Math.round(d.price * R.sellRate); }
  };

  // ちょうど n マス進む道をすべてたどり、止まる場所と「最初にすれ違った相手」を返す
  const walk = (p, n) => {
    let states = new Map([[`${p.at}:-1:-1`, [p.at, -1, -1]]]);
    const ends = [];
    for (let s = 1; s <= n; s++) {
      const next = new Map();
      for (const [at, from, met] of states.values()) for (const to of board[at].next) {
        if (to === from) continue;
        const hit = met >= 0 ? met : ps.findIndex((q) => q.i !== p.i && q.at === to);
        if (!R.exactStop && to === goal) { ends.push([to, hit]); continue; }
        next.set(`${to}:${at}:${hit}`, [to, at, hit]);
      }
      states = next;
    }
    for (const [at, , met] of states.values()) ends.push([at, met]);
    return ends;
  };

  const useCard = (p) => {
    const d = dist[p.at][goal];
    const has = (c) => p.cards.includes(c);
    const use = (c) => p.cards.splice(p.cards.indexOf(c), 1);
    if (p.skill < 1 && rand() > p.skill) return 1;
    if (d > 26 && has('warp')) { use('warp'); p.at = pick(cityIds); return 0; }
    for (const [c, min] of [['d4', 11], ['d3', 8], ['d2', 5]]) if (d >= min && has(c)) { use(c); return R.cards[c].dice; }
    return 1;
  };

  const chooseEnd = (p, ends) => {
    if (rand() > p.skill) return pick(ends);
    const value = ([at, met]) => {
      if (at === goal) return -100;
      const k = board[at].kind;
      const mood = { city: -0.8, card: -0.8, plus: -0.6, shop: -0.4, minus: 1 }[k];
      return dist[at][goal] + mood - (pest?.on === p.i && met >= 0 ? 8 : 0);
    };
    return ends.reduce((best, e) => (value(e) < value(best) ? e : best));
  };

  const buy = (p) => {
    const free = deeds.filter((d) => d.at === p.at && d.owner < 0).sort((a, b) => (p.skill < 1 ? b.price - a.price : b.rate - a.rate));
    for (const d of free) if (d.price <= p.cash * 0.9) { d.owner = p.i; p.cash -= d.price; log.buys++; if (monopoly(p, p.at)) log.monopolies++; }
  };

  const mischief = (p, scale) => {
    if (p.cards.includes('guard') && pest.big > 0) { p.cards.splice(p.cards.indexOf('guard'), 1); return; }
    const mine = owned(p), r = rand();
    if (pest.big > 0) {
      if (r < 0.5) p.cash -= Math.round(int(10000, 30000) * scale);
      else if (r < 0.8) for (let k = 0; k < 2 && mine.length; k++) mine.splice(int(0, mine.length - 1), 1)[0].owner = -1;
      else p.cards = [];
    } else if (r < 0.4) p.cash -= Math.round(int(1000, 5000) * scale);
    else if (r < 0.6 && mine.length) { const d = pick(mine); d.owner = -1; p.cash += Math.round(d.price / 2); }
    else if (r < 0.8 && p.cards.length) p.cards.splice(int(0, p.cards.length - 1), 1);
  };

  newGoal();
  for (let year = 1; year <= years; year++) {
    for (let m = 0; m < 12; m++) {
      const month = ((m + 3) % 12) + 1;
      const sea = R.season[month >= 6 && month <= 8 ? 'summer' : month === 12 || month <= 2 ? 'winter' : 'other'];
      const scale = R.yearScale(year);
      since++;
      for (const p of ps) {
        log.turns++;
        const dice = useCard(p);
        let arrived = p.at === goal;
        if (dice) {
          let n = 0; for (let k = 0; k < dice; k++) n += int(1, 6);
          const [at, met] = chooseEnd(p, walk(p, n));
          p.at = at; arrived = at === goal;
          if (pest?.on === p.i && met >= 0) pest.on = met;
        }
        const cell = board[p.at];
        if (arrived) {
          p.cash += R.grant(year);
          log.arrivals++; log.arrivalTurns.push(since); since = 0;
          if (R.pest) {
            const far = ps.filter((q) => q !== p).sort((a, b) => dist[b.at][goal] - dist[a.at][goal] || assets(b) - assets(a))[0];
            pest = { age: 0, big: 0, ...pest, on: far.i };   // 変身までの月数と変身中かどうかは引き継ぐ
          }
          newGoal();
        }
        if (cell.kind === 'city') buy(p);
        if (cell.kind === 'plus') p.cash += Math.round(int(...R.plus) * sea.plus * scale);
        if (cell.kind === 'minus') p.cash -= Math.round(int(...R.minus) * sea.minus * scale);
        if (cell.kind === 'card') giveCard(p, pick(R.cardWeights));
        if (cell.kind === 'shop') for (const c of ['d4', 'd3', 'd2']) if (R.cards[c].price < p.cash * 0.3 && p.cards.length < R.handMax) { p.cash -= R.cards[c].price; giveCard(p, c); }
        if (pest?.on === p.i) {
          log.pestTurns++; pest.age++;
          if (pest.big > 0) { log.bigTurns++; mischief(p, scale); pest.big--; if (!pest.big) pest.age = 0; }
          else { mischief(p, scale); if (pest.age > R.bigAfter && rand() < R.bigChance) pest.big = int(...R.bigTurns); }
        }
        settleDebt(p);
        if (p.cash < 0) log.debtTurns++;
      }
    }
    for (const d of deeds) if (d.owner >= 0) ps[d.owner].cash += Math.round(d.price * d.rate / 100 * (monopoly(ps[d.owner], d.at) ? 2 : 1));
    const rank = [...ps].sort((a, b) => assets(b) - assets(a));
    log.leaders.push(rank[0].i);
    if (R.relief && year < years) { for (const p of ps) p.cash = Math.max(0, p.cash); giveCard(rank[3], 'd3'); }
  }
  return { ...log, final: ps.map(assets) };
}

const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const oku = (v) => (v / 10000).toFixed(1) + '億';

function report(label, games, opts) {
  const rs = Array.from({ length: games }, (_, i) => play({ seed: i + 1, ...opts }));
  const sorted = rs.map((r) => [...r.final].sort((a, b) => b - a));
  const winner = (r) => r.final.indexOf(Math.max(...r.final));
  const y = opts.years;
  console.log(`${label}\n  到着 ${(avg(rs.map((r) => r.arrivals)) / y).toFixed(1)}回/年（平均${avg(rs.flatMap((r) => r.arrivalTurns)).toFixed(1)}か月ごと）` +
    `  最終資産 1位 ${oku(avg(sorted.map((s) => s[0])))} … 4位 ${oku(avg(sorted.map((s) => s[3])))}  4位が借金 ${(100 * avg(sorted.map((s) => +(s[3] < 0)))).toFixed(0)}%` +
    `\n  借金中の手番 ${(100 * avg(rs.map((r) => r.debtTurns / r.turns))).toFixed(0)}%  変身中の手番 ${(100 * avg(rs.map((r) => r.bigTurns / r.turns))).toFixed(0)}%  独占 ${avg(rs.map((r) => r.monopolies)).toFixed(1)}回` +
    (y > 1 ? `  最終年に首位が交代 ${(100 * avg(rs.map((r) => +(r.leaders[y - 2] !== winner(r))))).toFixed(0)}%` : '') +
    (opts.seats ? `  手番順ごとの勝率 ${[0, 1, 2, 3].map((k) => (100 * avg(rs.map((r) => +(winner(r) === k)))).toFixed(0) + '%').join(' / ')}` : '') +
    (opts.skills ? `  1番手(上手い役)の勝率 ${(100 * avg(rs.map((r) => +(winner(r) === 0)))).toFixed(0)}%` : ''));
}

if (process.argv[1]?.endsWith('simulate.mjs')) {
  const n = Number(process.argv[2]) || 1000;
  for (const years of [1, 3, 5, 10]) report(`■ ${years}年`, n, { years, seats: true });
  report('■ 5年・妨害キャラなし', n, { years: 5, rules: { ...RULES, pest: false } });
  report('■ 5年・決算の救済なし', n, { years: 5, rules: { ...RULES, relief: false } });
  report('■ 5年・目的地は通過でも到着', n, { years: 5, rules: { ...RULES, exactStop: false } });
  report('■ 5年・上手い1人 対 雑な3人', n, { years: 5, skills: [1, 0.6, 0.6, 0.6] });
  report('■ 5年・上手い1人 対 雑な3人・決算の救済なし', n, { years: 5, skills: [1, 0.6, 0.6, 0.6], rules: { ...RULES, relief: false } });
}
