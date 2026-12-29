// simulate.mjs — コンピューター同士の自動対戦。`node tetsudo/simulate.mjs [試合数]`
// 金額や妨害の強さがゲームとして成り立つかを、本番と同じ engine.js で確かめる。
import { newGame, act, assetsOf, railsOf, deedsOf } from './engine.js';
import { cpuAction } from './cpu.js';

function play(seed, years, cpus) {
  const s = newGame({ seed: seed * 7919, years, players: cpus.map((cpu, i) => ({ name: `P${i}`, color: '#000', cpu })) });
  const n = { arrive: 0, big: 0, used: 0, debt: 0, turns: 0, monopoly: 0, join: 0, acts: 0, minCash: 0 };
  while (s.step !== 'over') {
    const ev = act(s, cpuAction(s));
    if (!ev) throw new Error(`コンピューターの手が無効: seed ${seed} step ${s.step}`);
    n.acts++;
    for (const e of ev) {
      if (e.k === 'arrive') n.arrive++;
      if (e.k === 'pest' && (e.form === 'big' || e.form === 'storm')) n.big++;
      if (e.k === 'use') n.used++;
      if (e.k === 'debt') n.debt++;
      if (e.k === 'join') n.join++;
      if (e.k === 'buy' && e.monopoly) n.monopoly++;
    }
  }
  n.turns = s.count;
  const final = cpus.map((_, p) => assetsOf(s, p));
  return { ...n, final, history: s.history };
}
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, oku = (v) => (v / 10000).toFixed(1) + '億', pct = (v) => (100 * v).toFixed(0) + '%';
const top = (a) => a.indexOf(Math.max(...a));

function report(label, games, years, cpus) {
  const rs = Array.from({ length: games }, (_, i) => play(i + 1, years, cpus));
  const sorted = rs.map((r) => [...r.final].sort((a, b) => b - a)), last = cpus.length - 1;
  console.log(`■ ${label}\n  到着 ${(avg(rs.map((r) => r.arrive)) / years).toFixed(1)}回/年  1位 ${oku(avg(sorted.map((x) => x[0])))} … 最下位 ${oku(avg(sorted.map((x) => x[last])))}` +
    `  最下位が借金で終了 ${pct(avg(sorted.map((x) => +(x[last] < 0))))}  大貧乏神・つむじ風の手番 ${pct(avg(rs.map((r) => r.big / r.turns)))}  カードを使う手番 ${pct(avg(rs.map((r) => r.used / r.turns)))}  借金で物件を売る手番 ${pct(avg(rs.map((r) => r.debt / r.turns)))}  独占 ${avg(rs.map((r) => r.monopoly)).toFixed(1)}回` +
    `\n  モンスターが仲間になる ${avg(rs.map((r) => r.join)).toFixed(1)}回/試合  席ごとの勝率 ${cpus.map((_, k) => pct(avg(rs.map((r) => +(top(r.final) === k))))).join(' / ')}` +
    (years > 1 ? `  最終年に首位交代 ${pct(avg(rs.map((r) => +(top(r.history[years - 2]) !== top(r.final)))))}` : ''));
}

const n = Number(process.argv[2]) || 300;
report('1年・普通4人', n, 1, [2, 2, 2, 2]);
report('3年・普通4人', n, 3, [2, 2, 2, 2]);
report('5年・普通4人', n, 5, [2, 2, 2, 2]);
report('20年・普通4人', Math.ceil(n / 10), 20, [2, 2, 2, 2]);
report('3年・普通2人', n, 3, [2, 2]);
report('3年・強い1人 対 弱い3人', n, 3, [3, 1, 1, 1]);
