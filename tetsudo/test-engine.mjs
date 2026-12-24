// test-engine.mjs — ルールの自己テスト。`node tetsudo/test-engine.mjs` で実行。
// 依存なし。失敗があれば終了コード1。
import { BOARD, CITY_IDS, DEEDS, LINES, deedsAt, distancesFrom, idOf } from './map.js';
import { CARDS, RULES, act, assetsOf, costOf, cpuAction, destinations, humans, incomeOf, isMonopoly, newGame, pathTo } from './engine.js';

let ok = 0, ng = 0;
const eq = (name, got, want) => { const a = JSON.stringify(got), b = JSON.stringify(want); if (a === b) ok++; else { ng++; console.error(`✗ ${name}\n   got : ${a}\n   want: ${b}`); } };
const yes = (name, cond) => { if (cond) ok++; else { ng++; console.error(`✗ ${name}`); } };
const game = (cpus = [0, 0], years = 1, seed = 1) => newGame({ seed, years, players: cpus.map((cpu, i) => ({ name: 'P' + i, color: '#000', cpu })) });
const at = (name) => idOf[name];
const names = (s, p, n) => [...destinations(s, p, n).keys()].map((i) => BOARD[i].name).sort();
const kinds = (ev) => ev.map((e) => e.k);
// いま居る駅・残り歩数を決めて「移動中」にする
const moving = (s, from, steps) => { s.players[s.turn].at = at(from); s.step = 'move'; s.steps = steps; return s; };

// ── 盤面
yes('全駅がつながっている', distancesFrom(0).every(Number.isFinite));
yes('路線の駅名はすべて登録済み', LINES.every(([, , l]) => l.split(' ').every((n) => n in idOf)));
yes('物件は物件駅にだけある', DEEDS.every((d) => BOARD[d.at].kind === 'city') && CITY_IDS.every((id) => deedsAt[id]?.length));
eq('夢洲の隣はコスモスクエア', BOARD[at('夢洲')].next.map((i) => BOARD[i].name), ['コスモスクエア']);
eq('中央線と阪神が九条で乗り換え', BOARD[at('九条')].lines.map((l) => LINES[l][0]).sort(), ['中央線', '阪神なんば線'].sort());

// ── 移動
{
  const s = game(); s.players[0].at = at('コスモスクエア');
  eq('1駅で行ける駅', names(s, 0, 1), ['トレードセンター前', '夢洲', '大阪港'].sort());
  yes('終点では引き返せる', names(s, 0, 2).includes('コスモスクエア'));
  s.players[0].at = at('弁天町');
  yes('途中の駅では引き返せない', !names(s, 0, 2).includes('弁天町'));
  const end = [...destinations(s, 0, 5).values()][0], path = pathTo(end);
  yes('道は隣り合う駅をたどる', path.length === 6 && path.every((x, i) => !i || BOARD[path[i - 1]].next.includes(x)));
  eq('行けない駅は無効', act(moving(s, '弁天町', 1), { t: 'move', p: 0, to: at('岸和田') }), null);
  s.blocks = [{ at: at('大阪港'), by: 1 }];
  yes('通行止めの駅は通れない', !names(Object.assign(s, {}), 0, 0).includes('大阪港') && (s.players[0].at = at('コスモスクエア'), !names(s, 0, 1).includes('大阪港')));
  s.blocks[0].by = 0; yes('自分の通行止めは通れる', names(s, 0, 1).includes('大阪港'));
}
// ── 1マスずつ歩いた道
{
  const ids = (...n) => n.map(at), go = (steps, path, more) => { const s = Object.assign(moving(game(), '弁天町', steps), more); return [act(s, { t: 'move', p: 0, path }), s]; };
  eq('歩いた道のとおりに進む', go(3, ids('弁天町', '朝潮橋', '大阪港', 'コスモスクエア'))[0][0].path, ids('弁天町', '朝潮橋', '大阪港', 'コスモスクエア'));
  eq('歩数が足りない道は無効', go(3, ids('弁天町', '朝潮橋', '大阪港'))[0], null);
  eq('進みすぎの道は無効', go(1, ids('弁天町', '朝潮橋', '大阪港'))[0], null);
  eq('途中で折り返す道は無効', go(2, ids('弁天町', '朝潮橋', '弁天町'))[0], null);
  eq('つながっていない道は無効', go(1, ids('弁天町', '堺'))[0], null);
  eq('別の駅から始まる道は無効', go(1, ids('大阪港', '朝潮橋'))[0], null);
  eq('こわれた道は無効', go(1, 'x')[0], null);
  eq('歩いた道でも、すれ違うとスカンピンが移る', go(2, ids('弁天町', '朝潮橋', '大阪港'), { pest: { on: 0, age: 0, big: 0 }, goal: at('岸和田'), players: [{ at: at('弁天町'), cash: 1, cards: [] }, { at: at('朝潮橋'), cash: 1, cards: [] }] })[1].pest.on, 1);
  const s = game(), full = destinations(moving(s, 'なんば', 5), 0, 5), p1 = ids('なんば', '日本橋'), rest = destinations(s, 0, 4, p1);
  yes('途中まで歩いたあとの行き先は、最初の行き先に含まれる', rest.size > 0 && rest.size < full.size && [...rest.keys()].every((k) => full.has(k)));
}
// ── 手番と無効な行動
{
  const s = game(), before = JSON.stringify(s);
  eq('ほかの人の番には動けない', act(s, { t: 'roll', p: 1 }), null);
  eq('持っていないカードは使えない', act(s, { t: 'card', p: 0, c: 'd4' }), null);
  eq('知らない行動は無効', act(s, { t: 'xxx', p: 0 }), null);
  eq('無効な行動では状態が変わらない', JSON.stringify(s), before);
  s.players[0].cards = ['half', 'd2', 'guard'];
  yes('補助カードのあとにサイコロを振れる', act(s, { t: 'card', p: 0, c: 'half' }) && s.step === 'act');
  eq('1回の番に2枚は使えない', act(s, { t: 'card', p: 0, c: 'd2' }), null);
  eq('お守りは自分から使えない', act(game(), { t: 'card', p: 0, c: 'guard' }), null);
  yes('サイコロは振れる', act(s, { t: 'roll', p: 0 }) && s.step === 'move' && s.steps >= 1 && s.steps <= 6);
}
// ── カード
{
  for (const [c, n] of [['d2', 2], ['d3', 3], ['d4', 4]]) { const s = game(); s.players[0].cards = [c]; const ev = act(s, { t: 'card', p: 0, c }); eq(`${CARDS[c].name}のサイコロの数`, ev.find((e) => e.k === 'roll').dice.length, n); }
  let s = game(); s.players[0].cards = ['pick']; act(s, { t: 'card', p: 0, c: 'pick', to: 4 }); eq('ねらい目サイコロ', s.steps, 4);
  s = game(); s.players[0].cards = ['pick']; eq('ねらい目は1〜6だけ', act(s, { t: 'card', p: 0, c: 'pick', to: 7 }), null);
  s = game(); s.players[0].cards = ['slow']; act(s, { t: 'card', p: 0, c: 'slow', to: 1 }); yes('のろのろ運転が相手に付く', s.players[1].slow);
  s.turn = 1; s.step = 'act'; for (let i = 0; i < 20; i++) { s.players[1].slow = true; s.step = 'act'; act(s, { t: 'roll', p: 1 }); if (s.steps > 3) yes('のろのろは3まで', false); } yes('のろのろは1回で切れる', !s.players[1].slow);
  s = game(); s.players[0].cards = ['swap', 'd2']; s.players[1].cards = ['d4']; act(s, { t: 'card', p: 0, c: 'swap', to: 1 }); eq('カード交換会', [s.players[0].cards, s.players[1].cards], [['d4'], ['d2']]);
  s = game(); s.players[0].cards = ['warp']; act(s, { t: 'card', p: 0, c: 'warp' }); yes('おまかせ便は物件駅へ', BOARD[s.players[0].at].kind === 'city' && s.players[0].at !== RULES.startAt);
}
// ── 目的地・妨害キャラ
{
  const s = moving(game([0, 0, 0]), 'コスモスクエア', 1);
  s.goal = at('大阪港'); s.players[1].at = at('夢洲'); s.players[2].at = at('岸和田');
  const cash = s.players[0].cash, ev = act(s, { t: 'move', p: 0, to: at('大阪港') });
  eq('到着金', s.players[0].cash - cash, 30000);
  eq('いちばん遠い人にスカンピン', s.pest.on, 2);
  yes('次の目的地が決まる', s.goal !== at('大阪港') && kinds(ev).includes('goal'));
  yes('次の目的地は全員から8駅以上', s.players.every((p) => distancesFrom(s.goal)[p.at] >= RULES.goalNear));
  eq('着いた駅の物件を買える', s.step, 'city');
}
{
  const s = moving(game([0, 0]), 'コスモスクエア', 2);
  s.goal = at('岸和田'); s.pest = { on: 0, age: 1, big: 0 }; s.players[1].at = at('大阪港');
  act(s, { t: 'move', p: 0, to: at('朝潮橋') });
  eq('すれ違うとスカンピンが移る', s.pest.on, 1);
  const t = moving(game([0, 0]), 'コスモスクエア', 2);
  t.goal = at('岸和田'); t.pest = { on: 1, age: 1, big: 0 }; t.players[1].at = at('大阪港');
  act(t, { t: 'move', p: 0, to: at('朝潮橋') });
  eq('付いていない人が追い越しても移らない', t.pest.on, 1);
}
{
  const s = game(); s.step = 'city'; s.players[0].at = at('なんば'); s.pest = { on: 0, age: 0, big: 2 }; s.players[0].cards = ['guard'];
  const cash = s.players[0].cash, ev = act(s, { t: 'end', p: 0 });
  yes('お守りで防ぐ', ev.some((e) => e.what === 'guard') && s.players[0].cash === cash && !s.players[0].cards.length);
}
// ── 物件・決算・借金
{
  const s = game(); s.players[0].at = at('高井田'); s.step = 'city'; s.players[0].cash = 200000; s.players[0].half = true;
  const ids = deedsAt[at('高井田')];
  eq('半額はいちばん高い1件', costOf(s, 0, ids), 30000 + 30000 + 40000);
  eq('ほかの駅の物件は買えない', act(s, { t: 'buy', p: 0, ids: [deedsAt[at('堺')][0]] }), null);
  yes('独占', act(s, { t: 'buy', p: 0, ids }).find((e) => e.k === 'buy').monopoly && isMonopoly(s, at('高井田')) && !s.players[0].half);
  eq('独占の収益は2倍', incomeOf(s, 0), 2 * (2700 + 2700 + 4800));
  eq('総資産は所持金と定価の合計', assetsOf(s, 0), 100000 + 140000);
  eq('持ち主がいる物件は買えない', act(Object.assign(s, { turn: 1, step: 'city' }, s.players[1].at = at('高井田')), { t: 'buy', p: 1, ids: [ids[0]] }), null);
}
{
  const s = game(); s.players[0].at = at('なんば'); s.step = 'city'; s.players[0].cash = -500;
  const [cheap] = deedsAt[at('高井田')]; s.owner[cheap] = 0;
  act(s, { t: 'end', p: 0 });
  eq('借金は物件を80%で売って返す', [s.players[0].cash, s.owner[cheap]], [-500 + 24000, -1]);
}
{
  const s = game([0, 0], 2); s.month = 3; s.turn = 1; s.step = 'city'; s.players[1].at = at('なんば'); s.players[1].cash = -9000;
  act(s, { t: 'end', p: 1 });
  eq('決算で借金は帳消し、最下位に急行きっぷ', [s.year, s.month, s.players[1].cash, s.players[1].cards], [2, 4, 0, ['d3']]);
  s.month = 3; s.turn = 1; s.step = 'city'; act(s, { t: 'end', p: 1 });
  eq('最終年の決算で終わる', [s.step, s.history.length, act(s, { t: 'roll', p: 0 })], ['over', 2, null]);
}
// ── 席の交代
{
  const s = game([0, 0]);
  yes('コンピューターに任せる', act(s, { t: 'cpu', p: 0 }) && s.players[0].cpu === 2);
  eq('最後の1人は任せられない', act(s, { t: 'cpu', p: 1 }), null);
  yes('席に戻る', act(s, { t: 'human', p: 0 }) && humans(s) === 2);
}
// ── オンライン対戦の前提: 同じ記録からは必ず同じ局面になり、数値もこわれない
for (let seed = 1; seed <= 12; seed++) {
  const cpus = [[0, 0], [0, 2, 0], [0, 1, 2, 3]][seed % 3], a = game(cpus, 3, seed), log = [];
  while (a.step !== 'over') {
    const move = cpuAction(a);
    if (!a.players[a.turn].cpu) { move.x = (seed * 1000003 + log.length * 7919) | 0; log.push(JSON.parse(JSON.stringify(move))); }
    if (!act(a, move)) { yes(`seed ${seed}: 手が有効`, false); break; }
    if (a.players.some((p) => !Number.isInteger(p.cash) || p.cards.length > RULES.handMax)) { yes(`seed ${seed}: 所持金は整数・手札は上限内`, false); break; }
  }
  const b = game(cpus, 3, seed); let i = 0;
  while (b.step !== 'over') if (!act(b, b.players[b.turn].cpu ? cpuAction(b) : log[i++])) break;
  eq(`seed ${seed}: 記録の再生で同じ結果`, b, a);
}
console.log(`${ok} 件成功 / ${ng} 件失敗`);
process.exit(ng ? 1 : 0);
