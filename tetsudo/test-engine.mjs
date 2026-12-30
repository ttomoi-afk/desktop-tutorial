// test-engine.mjs — ルールの自己テスト。`node tetsudo/test-engine.mjs` で実行。
// 依存なし。失敗があれば終了コード1。
import { BOARD, CITY_IDS, DEEDS, HALTS, LINES, STATIONS, TRACKS, LINK, deedsAt, distancesFrom, headingOf, idOf, regionOf, stationAhead, wayOf } from './map.js';
import { GROUND, OBJECTS } from './land.js';
import { ALLIES, choices, CARDS, FORMS, RULES, act, allyText, assetsOf, costOf, densOf, destinations, escorts, forSale, gates, grabCost, growOf, hasAlly, humans, incomeOf, isFarm, isMonopoly, monthsOf, newGame, nextSteps, offers, pathTo, phaseOf, priceOf, railCost, railEarn, railIncome, railWorth, raisable, whyNot, worthOf } from './engine.js';
import { cpuAction } from './cpu.js';
import { COMPANIES, companiesBetween, officeAt, stopsOf } from './rails.js';
import { KINDS } from './cards.js';

let ok = 0, ng = 0;
const eq = (name, got, want) => { const a = JSON.stringify(got), b = JSON.stringify(want); if (a === b) ok++; else { ng++; console.error(`✗ ${name}\n   got : ${a}\n   want: ${b}`); } };
const yes = (name, cond) => { if (cond) ok++; else { ng++; console.error(`✗ ${name}`); } };
const deal = (cpus = [0, 0], years = 1, seed = 1) => newGame({ seed, years, players: cpus.map((cpu, i) => ({ name: 'P' + i, color: '#000', cpu })) });
const game = deal;
const at = (name) => idOf[name] ?? BOARD.find((s) => s.name === name).id;
const names = (s, p, n) => [...destinations(s, p, n).keys()].map((i) => BOARD[i].name).sort();
const kinds = (ev) => ev.map((e) => e.k);
// いま居る駅・残り歩数を決めて「移動中」にする
const moving = (s, from, steps) => { s.players[s.turn].at = at(from); s.step = 'move'; s.steps = steps; return s; };

// ── 盤面
yes('全駅がつながっている', distancesFrom(0).every(Number.isFinite));
yes('路線の駅名はすべて登録済み', LINES.every(([, , l]) => l.split(' ').every((n) => n in idOf)));
yes('物件は物件駅にだけある', DEEDS.every((d) => BOARD[d.at].kind === 'city') && CITY_IDS.every((id) => deedsAt[id]?.length));
eq('夢洲の隣はコスモスクエア', BOARD[at('夢洲')].next.map((i) => BOARD[i].name), ['コスモスクエア']);
{ // 途中のマス
  const halts = BOARD.filter((s) => s.halt), key = (a, b) => [a, b].sort((x, y) => x - y).join('-'), size = (s) => [s.x - s.w, s.x + s.w, s.y - s.h, s.y + s.h];
  yes('駅の数は変わらず、途中のマスはプラス・マイナス・カードだけ', BOARD.length === STATIONS.length + HALTS.length && halts.length === HALTS.length && halts.every((s) => ['plus', 'minus', 'card'].includes(s.kind)));
  yes('途中のマスは、前後の2マスとだけつながる', halts.every((s) => s.next.length === 2 && s.lines.length > 0));
  const spans = new Set(LINES.flatMap(([, , l]) => { const ids = l.split(' ').map((n) => idOf[n]); return ids.slice(1).map((b, i) => key(ids[i], b)); }));
  yes('途中のマスを飛ばすと、実際の駅の並びになる', BOARD.filter((s) => !s.halt).every((s) => s.next.every((n) => spans.has(key(s.id, stationAhead(s.id, n))))) && [...spans].every((k) => { const [a, b] = k.split('-').map(Number); return BOARD[a].next.some((n) => stationAhead(a, n) === b); }));
  yes('線路は両端のマスの縁から出ている', TRACKS.every((t) => [[t.a, 0], [t.b, -1]].every(([id, i]) => { const [x1, x2, y1, y2] = size(BOARD[id]), [x, y] = wayOf(t.a, t.b).at(i); return x >= x1 && x <= x2 && y >= y1 && y <= y2; })));
  yes('マスどうしは1マス以上あいている', BOARD.every((a, i) => BOARD.slice(i + 1).every((b) => Math.max(Math.abs(a.x - b.x) - a.w - b.w, Math.abs(a.y - b.y) - a.h - b.h) >= 2)));
  yes('地形と飾りの広さがそろい、マスは盤面の中にある', GROUND.every((l) => l.length === GROUND[0].length) && OBJECTS.length === GROUND.length && BOARD.every((s) => GROUND[s.y]?.[s.x]));
}
eq('中央線と阪神が九条で乗り換え', BOARD[at('九条')].lines.map((l) => LINES[l][0]).sort(), ['中央線', '阪神なんば線'].sort());

// ── 移動
{
  const s = game(); s.players[0].at = at('コスモスクエア');
  eq('1マスで行けるマス', names(s, 0, 1), ['コスモスクエア〜大阪港間', 'トレードセンター前', '夢洲'].sort());
  yes('途中のマスも1マスと数える', !names(s, 0, 1).includes('大阪港') && names(s, 0, 2).includes('大阪港'));
  yes('行き止まりでは折り返せない', !names(s, 0, 2).includes('コスモスクエア'));
  s.players[0].at = at('弁天町');
  yes('途中の駅では引き返せない', !names(s, 0, 2).includes('弁天町'));
  const end = [...destinations(s, 0, 5).values()][0], path = pathTo(end);
  yes('道は隣り合う駅をたどる', path.length === 6 && path.every((x, i) => !i || BOARD[path[i - 1]].next.includes(x)));
  eq('行けない駅は無効', act(moving(s, '弁天町', 1), { t: 'move', p: 0, to: at('岸和田') }), null);
  s.blocks = [{ at: at('大阪港'), by: 1 }];
  yes('通行止めの駅は通れない', !names(Object.assign(s, {}), 0, 0).includes('大阪港') && (s.players[0].at = at('コスモスクエア'), !names(s, 0, 2).includes('大阪港')));
  s.blocks[0].by = 0; yes('自分の通行止めは通れる', names(s, 0, 2).includes('大阪港'));
}
// ── 1マスずつ歩いた道
{
  const ids = (...n) => n.map(at), go = (steps, path, more) => { const s = Object.assign(moving(game(), '弁天町', steps), more); return [act(s, { t: 'move', p: 0, path }), s]; };
  eq('歩いた道のとおりに進む', go(4, ids('弁天町', '朝潮橋', '大阪港', 'コスモスクエア〜大阪港間', 'コスモスクエア'))[0][0].path, ids('弁天町', '朝潮橋', '大阪港', 'コスモスクエア〜大阪港間', 'コスモスクエア'));
  eq('途中のマスを飛ばす道は無効', go(3, ids('弁天町', '朝潮橋', '大阪港', 'コスモスクエア'))[0], null);
  eq('歩数が足りない道は無効', go(3, ids('弁天町', '朝潮橋', '大阪港'))[0], null);
  eq('進みすぎの道は無効', go(1, ids('弁天町', '朝潮橋', '大阪港'))[0], null);
  eq('途中で折り返す道は無効', go(2, ids('弁天町', '朝潮橋', '弁天町'))[0], null);
  { // 行き止まりまで足りる道だけ選べる。貴志まで4マスの 和歌山 から
    const from = '和歌山', far = distancesFrom(at('貴志'))[at(from)], s = moving(game(), from, far + 2), dead = [at(from)];
    while (dead.at(-1) !== at('貴志')) dead.push(nextSteps(s, 0, dead).find((x) => distancesFrom(at('貴志'))[x] < distancesFrom(at('貴志'))[dead.at(-1)]));
    eq('行き止まりでは、次に進めるマスがない', [dead.length - 1, nextSteps(s, 0, dead)], [far, []]);
    { const { open, shut } = choices(s, 0, dead.slice(0, 1)); eq('足りない向きは、選べない側に分かれる', [open.includes(dead[1]), shut, open.length], [false, [[dead[1], far]], BOARD[dead[0]].next.length - 1]); }
    eq('行き止まりへ入った道からは、止まれるマスがない', destinations(s, 0, 2, dead.slice()).size, 0);
    eq('マスが余ったまま、行き止まりには止まれない', act(structuredClone(s), { t: 'move', p: 0, path: dead }), null);
    eq('行き止まりで折り返した道は無効', act(structuredClone(s), { t: 'move', p: 0, path: [...dead, dead.at(-2), dead.at(-3)] }), null);
    const ends = destinations(s, 0, far + 2); yes('反対の向きには、ちょうど進める道がある', ends.size > 0 && [...ends.values()].every((e) => { const w = pathTo(e); return w.length === far + 3 && w.every((x, i) => i < 2 || x !== w[i - 2]); }));
    s.steps = far; eq('ちょうどなら、行き止まりにも止まれる', act(structuredClone(s), { t: 'move', p: 0, path: dead })[0].path, dead);
  }
  { // どのマスからでも、どの目でも、進める道が必ずある
    const s = game(); let short = 0; for (const b of BOARD) { s.players[0].at = b.id; for (const n of [1, 2, 3, 4, 5, 6, 12, 24]) if (!destinations(s, 0, n).size) short++; } eq('通行止めがなければ、どこからでもちょうど進める', short, 0);
  }
  { // 通行止めで行き止まり側に閉じ込められたら、進める所まで
    const s = game([0, 0], 1, 3), k = at('貴志'), next = BOARD[k].next[0], after = BOARD[next].next.find((x) => x !== k); s.players[0].at = k; s.blocks = [{ at: after, by: 1 }];
    let ev; do { ev = act(Object.assign(s, { step: 'act' }), { t: 'roll', p: 0 }); } while (ev[0].dice[0] < 2);
    eq('閉じ込められたら1マスだけ進む', [s.steps, ev[0].cut, [...destinations(s, 0, s.steps).keys()], act(s, { t: 'move', p: 0, path: [k, next] })?.[0].k], [1, 1, [next], 'move']);
    s.turn = 0; s.players[0].at = k; s.blocks = [{ at: next, by: 1 }]; s.step = 'act'; act(s, { t: 'roll', p: 0 }); eq('となりが通行止めなら、その場に止まる', [s.steps, act(s, { t: 'move', p: 0, path: [k] })?.[0].path], [0, [k]]);
  }
  eq('つながっていない道は無効', go(1, ids('弁天町', '堺'))[0], null);
  eq('別の駅から始まる道は無効', go(1, ids('大阪港', '朝潮橋'))[0], null);
  eq('こわれた道は無効', go(1, 'x')[0], null);
  eq('歩いた道でも、すれ違うと貧乏神が移る', go(2, ids('弁天町', '朝潮橋', '大阪港'), { pest: { on: 0, age: 0, form: 'normal', left: 0 }, goal: at('岸和田'), players: [{ at: at('弁天町'), cash: 1, cards: [] }, { at: at('朝潮橋'), cash: 1, cards: [] }] })[1].pest.on, 1);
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
  s = game(); s.players[0].cards = ['slow']; act(s, { t: 'card', p: 0, c: 'slow', to: 1 }); eq('のろのろ運転が相手に付く', s.players[1].pace, { max: 3, left: 1 });
  s.turn = 1; for (let i = 0; i < 20; i++) { s.players[1].pace = { max: 3, left: 1 }; s.step = 'act'; act(s, { t: 'roll', p: 1 }); if (s.steps > 3) yes('のろのろは3まで', false); } eq('のろのろは1回で切れる', s.players[1].pace, null);
  s = game(); s.players[0].cards = ['swap', 'd2']; s.players[1].cards = ['d4']; act(s, { t: 'card', p: 0, c: 'swap', to: 1 }); eq('カード交換会', [s.players[0].cards, s.players[1].cards], [['d4'], ['d2']]);
  s = game(); s.goal = at('岸和田'); s.players[0].cards = ['warp']; act(s, { t: 'card', p: 0, c: 'warp' }); yes('おまかせ便は物件駅へ', BOARD[s.players[0].at].kind === 'city' && s.players[0].at !== RULES.startAt);
}
// ── 増えたカード
{
  const use = (c, to, set) => { const s = game([0, 0, 0]); s.goal = at('岸和田'); s.players[0].cards = [c]; set?.(s); const ev = act(s, { t: 'card', p: 0, c, ...(to == null ? {} : { to }) }); return [s, ev, s.players]; };
  yes('カードの定義がそろっている', Object.values(CARDS).every((c) => c.name && c.text && KINDS[c.kind] && Number.isInteger(c.price) && Number.isInteger(c.weight)) && new Set(Object.values(CARDS).map((c) => c.name)).size === Object.keys(CARDS).length);
  const start = deal([0, 0, 0]); yes('最初のカードは0枚', start.players.every((p) => p.cards.length === 0));
  let kept = 0; for (let i = 0; i < 300; i++) { const s = deal([0, 0], 1, i); s.players[0].cards = ['f3']; act(s, { t: 'card', p: 0, c: 'f3', x: i * 7919 }); kept += s.players[0].cards.length; }
  yes(`フリーパスは10回に9回ほど残る（${kept}/300）`, kept > 255 && kept < 285);
  { const s = game(); s.players[0].cards = ['tour']; const list = offers(s); eq('えらべる便の行き先は、見ても変わらない', offers(s), list); yes('行き先は物件駅4つで、目的地は入らない', new Set(list).size === 4 && list.every((i) => BOARD[i].kind === 'city' && i !== s.goal)); eq('示されていない駅へは飛べない', act(s, { t: 'card', p: 0, c: 'tour', to: s.goal }), null); act(s, { t: 'card', p: 0, c: 'tour', to: list[2] }); eq('えらべる便で選んだ駅に着く', [s.players[0].at, s.step], [list[2], 'city']); }
  { const [s] = use('near'); const d = distancesFrom(at('岸和田'))[s.players[0].at]; yes('もうすぐ便は目的地まで3〜8マス', d >= 3 && d <= 8); }
  { const [s] = use('shopgo'); eq('売り場直行便', [BOARD[s.players[0].at].kind, s.step, s.stock.length], ['shop', 'shop', RULES.stock]); yes('売り場には進むカードが必ずある', s.stock.some((c) => CARDS[c].dice)); yes('請求書は売り場に並ばない', !s.stock.includes('bill')); }
  { const [s, ev] = use('chase', 2, (s) => { s.players[2].at = at('堺'); s.pest = { on: 0, age: 0, form: 'big', left: 3 }; }); eq('おいかけ便で大貧乏神を押し付ける', [ev.some((e) => e.k === 'fly' && e.at === at('堺')), s.pest.on, s.pest.form], [true, 2, 'big']); }
  { const [s, , p] = use('trade', 1, (s) => { s.players[1].at = at('堺'); }); eq('いれかわり乗車のあともサイコロを振れる', [p[0].at, p[1].at, s.step, s.turn], [at('堺'), RULES.startAt, 'act', 0]); }
  { const [s] = use('again', null, (s) => { s.players[0].at = at('なんば'); }); eq('もう1回停車', [s.step, s.players[0].at], ['city', at('なんば')]); }
  { const [s, , p] = use('crawl', 1); s.turn = 1; act(s, { t: 'roll', p: 1 }); eq('とことこ運転は1マスだけ', [s.steps, p[1].pace], [1, { max: 0, left: 1 }]); }
  { const [s, , p] = use('far', 1); const d = distancesFrom(s.goal); yes('遠まわり便は遠い4分の1の駅へ', d.filter((x) => x > d[p[1].at]).length <= BOARD.length / 4); }
  { // だれに何が起きたかを、全員の画面に見せるための出来事
    const of = (c, to, set) => use(c, to, set)[1].filter((e) => e.k === 'use' || e.k === 'set').map((e) => e.aim || e.who);
    for (const c of ['slow', 'crawl', 'seal', 'bill']) eq(`${c} は相手と結果が分かる`, of(c, 1), [[1], [1]]);
    eq('手札の入れ替えは2人に起きる', of('swap', 1), [[1], [1, 0]]);
    eq('自分に効くカードは相手なし', ['half', 'gold', 'safe', 'block'].map((c) => of(c, null)), Array(4).fill([[], [0]]));
    eq('終電のがしは、身代わり地蔵の人を除く', of('sleep', null, (s) => { s.players[1].cards = ['shield']; }), [[1, 2], [2]]);
    eq('防がれたら結果は出ない', of('slow', 1, (s) => { s.players[1].cards = ['shield']; }), [[1]]);
  }
  { const [s] = use('sleep'); s.step = 'city'; s.players[0].at = at('なんば'); const month = s.month, ev = act(s, { t: 'end', p: 0 }); eq('終電のがしで、もう一度自分の番', [s.turn, s.month, kinds(ev).filter((k) => k === 'rest').length, s.players[1].rest], [0, month + 1, 2, 0]); }
  { const [s, , p] = use('gather', null, (s) => { s.players[1].at = at('堺'); s.players[2].at = at('岸和田'); s.pest = { on: 0, age: 0, form: 'normal', left: 0 }; }); eq('全員集合。貧乏神は次の番の人へ', [p.map((q) => q.at === RULES.startAt), s.pest.on], [[true, true, true], 1]); }
  { const [s, , p] = use('steal', 1, (s) => { s.players[1].cards = ['d4', 'bill']; }); eq('カードを選ぶ番になる', [s.step, s.aim, act(s, { t: 'roll', p: 0 }), act(s, { t: 'take', p: 0, c: 'bill' })], ['steal', 1, null, null]); act(s, { t: 'take', p: 0, c: 'd4' }); eq('カードちょうだい', [p[0].cards, p[1].cards, s.step, s.used], [['d4'], ['bill'], 'act', true]); }
  { const [, , p] = use('smash', null, (s) => { s.players[1].cards = ['d2', 'd2', 'd2']; s.players[2].cards = ['d2']; }); eq('紙ふぶきは2枚まで', [p[1].cards.length, p[2].cards.length], [1, 0]); }
  { const [s, , p] = use('seal', 1, (s) => { s.players[1].cards = ['d2']; }); s.turn = 1; eq('カードおあずけ', [p[1].sealed, act(s, { t: 'card', p: 1, c: 'd2' })], [2, null]); s.step = 'shop'; act(s, { t: 'end', p: 1 }); eq('おあずけは番ごとに減る', p[1].sealed, 1); }
  { const [first, second] = deedsAt[at('高井田')], set = (s) => { s.players[0].at = at('高井田'); s.owner[first] = 1; s.players[0].cash = 90000; }; const [s, , p] = use('grab', first, set); eq('物件ゆずって', [s.owner[first], p[0].cash, p[1].cash], [0, 90000 - grabCost(s, first), RULES.startCash + grabCost(s, first)]); eq('だれも持っていない物件には使えない', use('grab', second, set)[1], null); eq('独占された駅では使えない', use('grab', first, (s) => { set(s); deedsAt[at('高井田')].forEach((id) => { s.owner[id] = 1; }); })[1], null); }
  { const [, , p] = use('split', null, (s) => { s.players[0].cash = -3000; s.players[1].cash = 30001; s.players[2].cash = 0; }); eq('みんなで割り勘', p.map((q) => q.cash), [9000, 9000, 9000]); }
  { const [, , p] = use('purse', 2, (s) => { s.players[0].cash = -500; }); eq('財布とりかえ', [p[0].cash, p[2].cash], [RULES.startCash, -500]); }
  { let won = 0; for (let i = 0; i < 400; i++) { const s = game([0, 0], 1, i); s.players[0].cards = ['gamble']; act(s, { t: 'card', p: 0, c: 'gamble', x: i * 7919 }); won += s.players[0].cash > RULES.startCash; } yes(`いちかばちかは4回に1回ほど（${won}/400）`, won > 70 && won < 130); }
  { const [, , p] = use('dup', 'd4', (s) => { s.players[0].cards.push('d4'); }); eq('カードコピー機', p[0].cards, ['d4', 'd4']); eq('ふやすカードがないと使えない', use('dup', 'dup')[1], null); }
  { const [, , p] = use('pack', null, (s) => { s.players[0].cards.push(...Array(6).fill('d2')); }); eq('おたのしみ袋は上限まで', p[0].cards.length, RULES.handMax); }
  { const [s] = use('regoal'); yes('行き先変更', s.goal !== at('岸和田') && s.step === 'act'); }
  { const [s, , p] = use('safe'); const minus = BOARD.find((b) => b.kind === 'minus').id, from = BOARD[minus].next[0]; s.step = 'move'; s.steps = 1; p[0].at = from; act(s, { t: 'move', p: 0, path: [from, minus] }); eq('マイナスよけでカードをもらう', [p[0].cash, p[0].cards.length, p[0].safe], [RULES.startCash, 1, 2]); }
  { const [s] = use('away', 2, (s) => { s.pest = { on: 0, age: 0, form: 'chibi', left: 2 }; }); eq('貧乏神のお引っ越し', s.pest.on, 2); eq('大貧乏神には効かない', use('away', 2, (s) => { s.pest = { on: 0, age: 0, form: 'big', left: 2 }; })[1], null); }
  { const [s] = use('feed', null, (s) => { s.pest = { on: 1, age: 0, form: 'normal', left: 0 }; }); yes('差し入れで大貧乏神に変身', s.pest.form === 'big' && s.pest.left >= RULES.formTurns[0]); eq('自分に付いているときは使えない', use('feed', null, (s) => { s.pest = { on: 0, age: 0, form: 'normal', left: 0 }; })[1], null); }
  { const [s, , p] = use('bill', 1); eq('請求書を渡す', [p[0].cards, p[1].cards], [[], ['bill']]); s.turn = 1; s.step = 'shop'; act(s, { t: 'end', p: 1 }); eq('請求書は毎月1,000万円', p[1].cash, RULES.startCash - RULES.bill); eq('請求書は捨てられない', act(Object.assign(s, { turn: 1 }), { t: 'drop', p: 1, c: 'bill' }), null); }
  { const s = game(); s.players[0].cards = ['d2', 'd3']; act(s, { t: 'drop', p: 0, c: 'd2' }); eq('カードを捨てても番は進まない', [s.players[0].cards, s.used, s.step, s.turn], [['d3'], false, 'act', 0]); }
  for (const [c, to] of Object.entries({ slow: 1, crawl: 1, far: 1, trade: 1, steal: 1, seal: 1, swap: 1, purse: 1, bill: 1, sleep: null, smash: null })) { const [s, ev, p] = use(c, to, (s) => { s.players[1].cards = ['d3', 'shield']; }); eq(`${CARDS[c].name}は身代わり地蔵で防げる`, [ev.some((e) => e.k === 'shield' && e.p === 1), p[1].cards, p[1].pace, p[1].rest, p[1].sealed, p[1].at, p[1].cash, s.step], [true, ['d3'], null, 0, 0, RULES.startAt, RULES.startCash, 'act']); }
  { const s = moving(game([0, 0, 0]), 'コスモスクエア', 2); s.goal = at('大阪港'); s.players[0].cards = ['twice']; s.players[1].cards = ['share']; act(s, { t: 'move', p: 0, to: at('大阪港') }); eq('お祝い2倍券とおすそわけ券', s.players.map((p) => [p.cash - RULES.startCash, p.cards.length]), [[60000, 0], [30000, 0], [0, 0]]); }
  { const s = game(); s.players[0].sale = 90; eq('9割引はいちばん高い1件だけ', costOf(s, 0, deedsAt[at('高井田')]), 1000 + 10000 + 30000 + 30000 + 8000); s.players[0].cards = ['half']; yes('9割引のときに半額は使えない', whyNot(s, 0, 'half') !== '' && act(s, { t: 'card', p: 0, c: 'half' }) === null); }
}
// ── 目的地・貧乏神
{
  const s = moving(game([0, 0, 0]), 'コスモスクエア', 2);
  s.goal = at('大阪港'); s.players[1].at = at('夢洲'); s.players[2].at = at('岸和田');
  const cash = s.players[0].cash, ev = act(s, { t: 'move', p: 0, to: at('大阪港') });
  eq('到着金', s.players[0].cash - cash, 30000);
  eq('いちばん遠い人に貧乏神', s.pest.on, 2);
  yes('次の目的地が決まる', s.goal !== at('大阪港') && kinds(ev).includes('goal'));
  yes('次の目的地は全員から8駅以上', s.players.every((p) => distancesFrom(s.goal)[p.at] >= RULES.goalNear));
  eq('着いた駅の物件を買える', s.step, 'city');
}
{
  const s = moving(game([0, 0]), 'コスモスクエア', 3);
  s.goal = at('岸和田'); s.pest = { on: 0, age: 1, form: 'normal', left: 0 }; s.players[1].at = at('大阪港');
  act(s, { t: 'move', p: 0, to: at('朝潮橋') });
  eq('すれ違うと貧乏神が移る', s.pest.on, 1);
  const t = moving(game([0, 0]), 'コスモスクエア', 3);
  t.goal = at('岸和田'); t.pest = { on: 1, age: 1, form: 'normal', left: 0 }; t.players[1].at = at('大阪港');
  act(t, { t: 'move', p: 0, to: at('朝潮橋') });
  eq('貧乏神の上を通った人が、貧乏神を連れていく', t.pest.on, 0);
  { // 連れていった先で別の人に会うと、その人に移る。盤面: コスモスクエア―(途中)―大阪港―朝潮橋―弁天町
    const u = moving(game([0, 0, 0]), 'コスモスクエア', 4); u.goal = at('岸和田'); u.pest = { on: 1, age: 1, form: 'big', left: 3 }; u.players[1].at = at('大阪港'); u.players[2].at = at('朝潮橋');
    const path = ['コスモスクエア', 'コスモスクエア〜大阪港間', '大阪港', '朝潮橋', '弁天町'].map(at); eq('受け渡しの順番', escorts(u, 0, path), [[1, 0], [0, 2]]);
    const ev = act(u, { t: 'move', p: 0, path }); eq('通った順に移り、姿は変わらない', [ev.filter((e) => e.k === 'pestMove').map((e) => [e.from, e.p]), u.pest.on, u.pest.form], [[[1, 0], [0, 2]], 2, 'big']);
  }
  { // 止まっただけでも連れていく。手前で止まれば移らない
    const go = (n) => { const u = moving(game([0, 0]), 'コスモスクエア', n); u.goal = at('岸和田'); u.pest = { on: 1, age: 1, form: 'normal', left: 0 }; u.players[1].at = at('大阪港'); act(u, { t: 'move', p: 0, to: at(n === 2 ? '大阪港' : 'コスモスクエア〜大阪港間') }); return u.pest.on; };
    eq('同じマスに止まると移り、手前なら移らない', [go(2), go(1)], [0, 1]);
  }
  { // 同じ行き先へ行く道が2つあるなら、貧乏神を連れてこない道を選ぶ
    let tried = 0, bad = 0;
    for (const from of CITY_IDS.slice(0, 40)) { const u = game([0, 0]); u.players[0].at = from; const free = destinations(u, 0, 6); for (const [to, end] of free) { const mid = pathTo(end)[3]; if (mid === from || mid === to) continue; u.pest = { on: 1, age: 1, form: 'normal', left: 0 }; u.players[1].at = mid; const e = destinations(u, 0, 6).get(to), got = escorts(u, 0, pathTo(e)).at(-1)?.[1] ?? 1; tried++; if (got !== e.on) bad++; u.pest = null; } }
    yes(`行き先の道と、貧乏神の行方が合う（${tried}通り）`, tried > 200 && !bad);
  }
  { const u = game([0, 0]); u.players[0].cards = ['chase']; u.goal = at('岸和田'); u.players[1].at = at('堺'); u.pest = { on: 1, age: 0, form: 'normal', left: 0 }; act(u, { t: 'card', p: 0, c: 'chase', to: 1 }); eq('おいかけ便で貧乏神のいる人の所へ飛ぶと、連れていく', u.pest.on, 0); }
}
{
  const s = game(); s.step = 'city'; s.players[0].at = at('なんば'); s.pest = { on: 0, age: 0, form: 'big', left: 2 }; s.players[0].cards = ['guard'];
  const cash = s.players[0].cash, ev = act(s, { t: 'end', p: 0 });
  yes('お守りで防ぐ', ev.some((e) => e.what === 'guard') && s.players[0].cash === cash && !s.players[0].cards.length);
}
{
  const s = moving(game([0, 0, 0]), 'コスモスクエア', 2); s.turn = 1; s.goal = at('岸和田'); s.pest = { on: 1, age: 0, form: 'normal', left: 0 }; s.players[1].at = at('コスモスクエア'); s.players[0].at = s.players[2].at = at('大阪港');
  act(s, { t: 'move', p: 1, to: at('大阪港') }); eq('同じ駅に何人もいたら、次に番が来る人へ', s.pest.on, 2);
}
{
  // 悪さを何度も起こして、種類がそろうこと・状態がこわれないことを見る
  const seen = {}, forms = new Set();
  for (let i = 0; i < 4000; i++) {
    const form = Object.keys(FORMS)[i % 8], s = game([0, 0, 0], 3, i * 31 + 7); if (i & 8) s.year = 3; s.rails[0].by = 0; s.goal = at('岸和田'); s.step = 'shop'; s.pest = { on: 0, age: 9, form, left: form === 'normal' ? 0 : 2 };
    s.players[0].cards = ['d2', 'd3', 'd2']; s.players[1].cash = 77; const near = deedsAt[RULES.startAt]; s.owner[near[0]] = 0; s.owner[near[1]] = 1;
    const ev = act(s, { t: 'end', p: 0 }), e = ev.find((x) => x.k === 'pest'); (seen[form] ||= new Set()).add(e.what);
    if (ev.some((x) => x.k === 'pestForm')) forms.add(s.pest.form);
    const bad = s.players.some((p) => !Number.isInteger(p.cash) || p.cards.length > RULES.handMax || !BOARD[p.at]) || (e.what === 'back' && !(distancesFrom(s.goal)[s.players[0].at] > distancesFrom(s.goal)[RULES.startAt] && e.path.every((x, k) => !k || BOARD[e.path[k - 1]].next.includes(x)))) || (!['sneeze', 'rob', 'robcard'].includes(e.what) && !ev.some((x) => x.k === 'event') && s.players[1].cash !== 77);
    if (bad) { yes(`悪さ「${e.what}」のあとの状態が正しい`, false); break; }
  }
  eq('ふだんの悪さ', [...seen.normal].sort(), ['back', 'card', 'cash', 'deed', 'lazy', 'none', 'peddle', 'sell', 'sneeze']);
  eq('変身中の悪さ', [seen.chibi, seen.big, seen.storm].map((x) => [...x].sort()), [['find', 'pocket'], ['bills', 'deeds', 'dice', 'hand'], ['storm']]);
  eq('新しい姿の悪さ', ['thief', 'snooze', 'king', 'fuku'].map((x) => [...seen[x]].sort()), [['none', 'rob', 'robcard'], ['zzz'], ['bills', 'deeds', 'dice', 'hand', 'rail'], ['bless', 'blessdeed', 'find']]);
  eq('7つの姿に変身する', [...forms].sort(), ['big', 'chibi', 'fuku', 'king', 'snooze', 'storm', 'thief']);
}
// ── 貧乏神の新しい姿
{
  const end = (form, set, more = {}) => { const s = game([0, 0, 0], 10, 5); s.goal = at('岸和田'); s.step = 'shop'; s.pest = { on: 0, age: 0, form, left: 3 }; s.players[0].cash = 5e6; Object.assign(s, more); set?.(s); const ev = act(s, { t: 'end', p: 0 }); return [s, ev.find((e) => e.k === 'pest'), ev]; };
  const early = new Set(), late = new Set(); for (let i = 0; i < 1500; i++) for (const [year, set] of [[1, early], [9, late]]) { const s = game([0, 0], 10, i); Object.assign(s, { goal: at('岸和田'), year, step: 'shop', pest: { on: 0, age: 9, form: 'normal', left: 0 } }); act(s, { t: 'end', p: 0 }); set.add(s.pest.form); }
  yes('貧乏大王は後半だけに現れる', !early.has('king') && late.has('king'));
  { const [s, , ev] = end('snooze', (s) => { s.pest.left = 1; }); eq('いねむりから覚めると大貧乏神', [s.pest.form, ev.some((e) => e.k === 'pestForm' && e.form === 'big')], ['big', true]); }
  { const [s, e] = end('fuku'); yes('福の神は、お金かカードか物件をくれる', ['bless', 'find', 'blessdeed'].includes(e.what) && s.players[0].cash >= 5e6 && s.players[0].haunted === 0); }
  { let ok = 0, n = 0; for (let i = 0; i < 60; i++) { const [s, e] = end('thief', (s) => { s.rng = i * 7919; }); if (e.what !== 'rob') continue; n++; ok += s.players[1].cash === RULES.startCash + e.part && s.players[2].cash === s.players[1].cash && s.players[0].cash === 5e6 - e.amount; } yes(`どろぼうが取ったお金は、ほかの人に配られる（${n}回）`, n > 10 && ok === n); }
  { const [s, e] = end('king', (s) => { s.players[0].calm = 3; }); eq('魔よけの鈴で悪さをしない', [e.what, s.players[0].calm, s.players[0].cash], ['bell', 2, 5e6]); }
  { // 増資した物件は、なくならずに1段下がる。保険があれば何も起きない
    const id = deedsAt[at('なんば')][3]; let cut = 0, safe = 0; for (let i = 0; i < 80; i++) { const [s, e] = end('big', (s) => { s.rng = i * 7919; s.owner[id] = 0; s.lift[id] = 2; }); if (e.what === 'deeds') { cut++; if (s.owner[id] !== 0 || s.lift[id] !== 1 || e.cut[0] !== id || e.ids.length) cut = -99; } const [q, f] = end('big', (s) => { s.rng = i * 7919; s.owner[id] = 0; s.players[0].cards = ['insure']; }); if (f.what === 'deeds') { safe++; if (q.owner[id] !== 0 || q.players[0].cards.includes('insure') || f.safe[0] !== 0) safe = -99; } }
    yes(`増資した物件は1段下がるだけ（${cut}）、保険があれば無事（${safe}）`, cut > 5 && safe > 5); }
}
// ── 畑などの物件
{
  const farms = DEEDS.filter((d) => d.type === '農'), others = DEEDS.filter((d) => d.type !== '農');
  yes('農の物件は、作物や木や家畜を育てる土地だけ', farms.length > 90 && farms.every((d) => /畑|園|農家|飼育場|田んぼ|ワサビ田|牧場|山|林|里|蔵|丘/.test(d.title)));
  // 貧乏神の付いた人の番を、姿ごとに何度も終わらせて、なくなった物件を数える
  const lost = (form) => { const gone = { farm: 0, other: 0 }; for (let seed = 1; seed <= 300; seed++) {
    const s = deal([0, 0], 3, seed); s.wild = []; s.players[0].at = at('富田林'); s.players[0].cash = 1e6;
    const held = [...farms.filter((d) => regionOf[d.at] === regionOf[at('富田林')]), ...others.filter((d) => regionOf[d.at] === regionOf[at('富田林')]).slice(0, 5)]; held.forEach((d) => { s.owner[d.id] = 0; });
    s.pest = { on: 0, age: 0, form, left: 3 }; s.step = 'city'; act(s, { t: 'end', p: 0 }); held.forEach((d) => { if (s.owner[d.id] !== 0) gone[d.type === '農' ? 'farm' : 'other']++; }); } return gone; };
  for (const form of ['normal', 'big', 'storm', 'king', 'thief']) { const now = lost(form); yes(`${FORMS[form].name}: 畑はなくならない${form === 'thief' ? '' : '。ほかの物件はなくなる'}`, now.farm === 0 && (form === 'thief' ? now.other === 0 : now.other > 0)); }
  const owe = (ids, set) => { const s = deal([0, 0], 1, 1); s.wild = []; ids.forEach((id) => { s.owner[id] = 0; }); s.players[0].cash = -500; set?.(s); s.players[0].at = at('なんば'); s.step = 'city'; const ev = act(s, { t: 'end', p: 0 }); return [ids.map((id) => s.owner[id]), s.players[0].cash, ev.find((e) => e.k === 'debt')?.left]; };
  const farm = farms.find((d) => d.price === 6000).id, shop = others.find((d) => d.price === 8000).id;
  eq('借金では、安い畑を残して、ほかの物件を売る', owe([farm, shop]), [[0, -1], 5900, 0]);
  eq('畑しかなければ、畑は残り、借金も残る', owe([farm]), [[0], -500, -500]);
  eq('増資した物件は、増えた値打ちの8割で売れる', owe([shop], (s) => { s.lift[shop] = 2; }), [[-1], -500 + 8000 * 3 * 0.8, 0]);
  { const s = deal([0, 0], 1, 1); s.rails[0].by = 0; s.owner[farm] = 0; s.players[0].cash = -500; s.step = 'shop'; const e = act(s, { t: 'end', p: 0 }).find((x) => x.k === 'debt'); eq('物件がなければ、鉄道会社を手放して返す', [e.rails, s.rails[0].by, s.players[0].cash, s.owner[farm]], [[0], -1, -500 + COMPANIES[0].price * 0.8, 0]); }
}

// ── 物件・決算・借金
{
  const s = game(); s.players[0].at = at('高井田'); s.step = 'city'; s.players[0].cash = 200000; s.players[0].sale = 50;
  const ids = deedsAt[at('高井田')];
  eq('半額はいちばん高い1件', costOf(s, 0, ids), 1000 + 10000 + 30000 + 30000 + 40000);
  eq('ほかの駅の物件は買えない', act(s, { t: 'buy', p: 0, ids: [deedsAt[at('堺')][0]] }), null);
  yes('独占', act(s, { t: 'buy', p: 0, ids }).find((e) => e.k === 'buy').monopoly && isMonopoly(s, at('高井田')) && !s.players[0].sale);
  eq('独占の収益は2倍', incomeOf(s, 0), 2 * (800 + 1000 + 2700 + 2700 + 4800));
  eq('総資産は所持金と定価の合計', assetsOf(s, 0), 89000 + 151000);
  eq('持ち主がいる物件は買えない', act(Object.assign(s, { turn: 1, step: 'city' }, s.players[1].at = at('高井田')), { t: 'buy', p: 1, ids: [ids[0]] }), null);
}
{
  const s = game(); s.players[0].at = at('なんば'); s.step = 'city'; s.players[0].cash = -500;
  const cheap = deedsAt[at('高井田')][2]; s.owner[cheap] = 0;
  act(s, { t: 'end', p: 0 });
  eq('借金は物件を80%で売って返す', [s.players[0].cash, s.owner[cheap]], [-500 + 24000, -1]);
}
{
  const s = game([0, 0], 2); s.month = 3; s.turn = 1; s.step = 'city'; s.players[1].at = at('なんば'); s.players[1].cash = -9000; s.players[0].cards = ['bill'];
  act(s, { t: 'end', p: 1 });
  eq('決算で借金は帳消し、最下位に応援のお金と、時期に合った進むカード', [s.year, s.month, s.players[1].cash, s.players[1].cards, s.players[0].cards], [2, 4, 10000, ['d4'], []]);
  s.month = 3; s.turn = 1; s.step = 'city'; act(s, { t: 'end', p: 1 });
  eq('最終年の決算で終わる', [s.step, s.history.length, act(s, { t: 'roll', p: 0 })], ['over', 2, null]);
}
{
  const s = game([0, 0], 2); s.owner[deedsAt[at('堺')][0]] = 1; s.month = 3; s.turn = 1; s.step = 'shop'; const e = act(s, { t: 'end', p: 1 }).find((x) => x.k === 'settle');
  eq('決算で、全員の総資産・収益・物件の数を発表する', [e.year, e.count, e.assets.length, e.income[1] > 0], [1, [0, 1], 2, true]);
}
// ── 地域と物件、つながり
{
  const areas = {}; for (const d of DEEDS) (areas[regionOf[d.at]] ??= []).push(d.price);
  yes('どの地域にも、1000万〜3億円の物件が17件以上ある', Object.keys(areas).length === 31 && Object.values(areas).every((l) => l.filter((v) => v >= 1000 && v <= 30000).length >= 17));
  yes('安い・中くらい・高めが、どの地域にもそろっている', Object.values(areas).every((l) => [[1000, 3000], [4000, 10000], [11000, 30000]].every(([a, b]) => l.filter((v) => v >= a && v <= b).length >= 4)));
  const alive = new Set(BOARD.map((s) => s.id)); for (let cut = true; cut;) { cut = false; for (const id of [...alive]) if (BOARD[id].next.filter((n) => alive.has(n)).length < 2) { alive.delete(id); cut = true; } }
  yes(`ぐるっと回れるマスが8割以上（${alive.size}/${BOARD.length}）`, alive.size > BOARD.length * 0.8);
  // 進む向きの矢印（board.js と同じ置き方）が、どの駅でも重ならない
  const arrows = (s) => s.next.map((n) => { const dir = headingOf(s.id, n), [x, y] = wayOf(s.id, n)[0]; return dir === 'left' || dir === 'right' ? [s.x + (dir === 'right' ? 1 : -1) * (s.w + 0.98), y] : [x, s.y + (dir === 'down' ? 1 : -1) * (s.h + 0.98)]; });
  eq('進む向きの矢印が、どの駅でも重ならない', BOARD.filter((s) => { const a = arrows(s); return a.some(([x, y], i) => a.slice(i + 1).some(([u, v]) => Math.hypot(x - u, y - v) < 0.9)); }).map((s) => s.name), []);
}
// ── 仲間になるモンスター
{
  const all = Array.from({ length: 60 }, (_, i) => deal([0, 0], 3, i * 977 + 5).wild);
  for (const years of [1, 5, 10, 50]) { const { n, cost } = densOf(years), worth = (w) => deedsAt[w.at].reduce((a, id) => a + DEEDS[id].price, 0); yes(`${years}年: すみかは中くらいの駅に${n}か所`, Array.from({ length: 30 }, (_, i) => deal([0, 0], years, i + 1).wild).every((l) => l.length === n && new Set(l.map((w) => regionOf[w.at])).size === n && l.every((w) => worth(w) >= cost[0] && worth(w) <= cost[1] && deedsAt[w.at].length >= 3))); }
  yes('毎ゲーム、別々の地域に4体いる', all.every((w) => w.length === 4 && new Set(w.map((x) => x.who)).size === 4 && new Set(w.map((x) => regionOf[x.at])).size === 4 && w.every((x) => BOARD[x.at].kind === 'city' && x.by === -1 && ALLIES[x.who])));
  yes('すみかと顔ぶれは、ゲームごとに変わる', new Set(all.flat().map((x) => x.at)).size > 15 && new Set(all.flat().map((x) => x.who)).size === Object.keys(ALLIES).length);
  const home = at('高井田'), ids = deedsAt[home];
  // who のすみかを高井田にして、席0が独占している状態を作る
  const pet = (who, set, cpus = [0, 0]) => { const s = game(cpus, 3, 11); s.goal = at('岸和田'); s.wild = [{ at: home, who, by: -1, lv: 1, age: 0 }]; s.players[0].at = home; s.step = 'city'; s.players[0].cash = 151000; const ev = act(s, { t: 'buy', p: 0, ids }); s.turn = 0; s.step = 'act'; set?.(s); return [s, ev]; };
  { const [s, ev] = pet('kame'); eq('独占すると仲間になる', [ev.find((e) => e.k === 'join'), hasAlly(s, 0, 'kame'), hasAlly(s, 1, 'kame')], [{ k: 'join', p: 0, who: 'kame', at: home }, true, false]); eq('コバンガメは収益1.5倍', incomeOf(s, 0), 24000 * 1.5);
    s.owner[ids[0]] = -1; s.step = 'shop'; s.pest = { on: 0, age: 0, form: 'normal', left: 0 }; const back = act(s, { t: 'end', p: 0 }); eq('独占がくずれると、すみかへ帰る', [back.some((e) => e.k === 'stray' && e.who === 'kame'), s.wild[0].by, hasAlly(s, 0, 'kame')], [true, -1, false]); }
  { const s = game([0, 0], 3, 11); s.wild = [{ at: home, who: 'tako', by: -1, lv: 1, age: 0 }]; s.players[0].at = home; s.step = 'city'; s.players[0].cash = 151000; const ev = act(s, { t: 'buy', p: 0, ids: ids.slice(1) }); eq('1件でも足りなければ仲間にならない', [ev.some((e) => e.k === 'join'), s.wild[0].by], [false, -1]); }
  { const [s] = pet('tako', (s) => { s.step = 'shop'; }), cash = s.players[0].cash, e = act(s, { t: 'end', p: 0 }).find((x) => x.k === 'ally'); yes('タコボンはお金を拾う', e.who === 'tako' && e.amount >= RULES.find[0] && e.amount <= RULES.find[1] && s.players[0].cash === cash + e.amount); }
  { let got = 0, off = 0; for (let i = 0; i < 300; i++) { const [s] = pet('kitsune', (s) => { s.step = 'shop'; s.rng = i * 7919; }); got += act(s, { t: 'end', p: 0 }).some((e) => e.k === 'ally'); const [q] = pet('tora', (s) => { s.step = 'shop'; s.rng = i * 7919; s.pest = { on: 0, age: 0, form: 'big', left: 3 }; }); off += act(q, { t: 'end', p: 0 }).some((e) => e.what === 'chased'); } yes(`フダギツネは3回に1回ほど（${got}/300）、トラバンは2回に1回ほど（${off}/300）`, got > 70 && got < 130 && off > 120 && off < 180); }
  { const sum = (who, kind) => { let n = 0; for (let i = 0; i < 80; i++) { const id = BOARD.find((b) => b.kind === kind).id, from = BOARD[id].next[0]; const [s] = pet(who, (s) => { s.step = 'move'; s.steps = 1; s.players[0].at = from; s.rng = i * 7919; }); n += act(s, { t: 'move', p: 0, path: [from, id] }).find((e) => e.k === kind).amount; } return n; }; const near = (a, b) => Math.abs(a / b - 1) < 0.03; yes('ヨドリュウはプラス2倍・マイナス半分', near(sum('ryu', 'plus'), 2 * sum('kame', 'plus')) && near(sum('ryu', 'minus'), sum('kame', 'minus') / 2)); }
  { let more = 0, stop = 0; for (let i = 0; i < 300; i++) { const [s] = pet('oni', (s) => { s.rng = i * 7919; }); more += act(s, { t: 'roll', p: 0 })[0].dice.length - 1; const [q] = pet('iwa', (s) => { s.rng = i * 7919; s.turn = 1; s.players[1].cards = ['slow']; }); stop += act(q, { t: 'card', p: 1, c: 'slow', to: 0 }).some((e) => e.k === 'shield' && e.who === 'iwa'); } yes(`ドンガラは3回に1回ほど（${more}/300）、イシガキンは2回に1回ほど（${stop}/300）`, more > 70 && more < 130 && stop > 120 && stop < 180); }
  { const [s] = pet('buta', (s) => { s.goal = at('大阪港'); s.step = 'move'; s.steps = 2; s.players[0].at = at('コスモスクエア'); }); eq('ホクホクブタは到着金1.5倍', act(s, { t: 'move', p: 0, to: at('大阪港') }).find((e) => e.k === 'arrive').amount, 45000); }
  { // 月ごとに育つ。おやつでも育つ
    const [s] = pet('kame'), [a, b] = growOf(3); let lv = []; for (let m = 1; m <= b; m++) { s.step = 'shop'; s.turn = 1; s.players.forEach((q) => { q.rest = 0; }); s.year = 1; s.month = 5; s.pest = null; const ev = act(s, { t: 'end', p: 1 }); if (ev.some((e) => e.k === 'grow')) lv.push(m); } eq('月日がたつと、レベルが上がる', [lv, s.wild[0].lv, Math.round(incomeOf(s, 0))], [[a, b], 3, 24000 * 1.8]);
    const [t] = pet('kame', (s) => { s.players[0].cards = ['snack', 'snack', 'snack']; }); const feed = () => { t.used = false; t.step = 'act'; return act(t, { t: 'card', p: 0, c: 'snack' })?.find((e) => e.k === 'grow').lv ?? null; }; eq('モンスターのおやつ', [feed(), feed(), feed()], [2, 3, null]);
    eq('効果の説明に、レベルごとの強さが入る', [allyText('kame', 1).includes('1.5倍'), allyText('kame', 3).includes('1.8倍'), Object.keys(ALLIES).every((w) => [1, 2, 3].every((lv) => !/[{}]|undefined|NaN/.test(allyText(w, lv))))], [true, true, true]); }
  { const [s] = pet('sika'); eq('オジギジカは買い物がいつも1割引', costOf(s, 0, deedsAt[at('堺')]), Math.round(deedsAt[at('堺')].reduce((a, id) => a + DEEDS[id].price, 0) * 0.9)); }
  { const [s] = pet('namazu', (s) => { s.rails[0].by = 0; }); eq('ビワナマズは会社の収入1.3倍', railIncome(s, 0), Math.round(railEarn(s, 0) * 1.3)); }
  { const [s] = pet('kujira', (s) => { s.turn = 1; s.goal = at('大阪港'); s.step = 'move'; s.steps = 2; s.players[1].at = at('コスモスクエア'); }); const cash = s.players[0].cash; act(s, { t: 'move', p: 1, to: at('大阪港') }); eq('シオフキクジラは、ほかの人の到着金の2割', s.players[0].cash - cash, 6000); }
  { let off = 0, keep = 0; for (let i = 0; i < 300; i++) { const [s] = pet('tengu', (s) => { s.rng = i * 7919; s.turn = 1; s.goal = at('大阪港'); s.step = 'move'; s.steps = 2; s.players[1].at = at('コスモスクエア'); s.players[2].at = at('弁天町'); s.players[0].at = at('岸和田'); }, [0, 0, 0]); act(s, { t: 'move', p: 1, to: at('大阪港') }); off += s.pest.on === 2; const [q] = pet('tanuki', (s) => { s.rng = i * 7919; s.players[0].cards = ['half']; }); act(q, { t: 'card', p: 0, c: 'half' }); keep += q.players[0].cards.length; } yes(`カゼテングは2回に1回ほど（${off}/300）そらし、バケダヌキは7回に1回ほど（${keep}/300）カードが残る`, off > 120 && off < 180 && keep > 25 && keep < 70); }
}
// ── 時期と、後半からのカード
{
  eq('中盤と後半が始まる月', [1, 3, 10, 50].map(gates), [[0, 3, 6], [0, 9, 18], [0, 30, 60], [0, 36, 120]]);
  const when = (years, year, month) => { const s = game([0, 0], years); s.year = year; s.month = month; return [monthsOf(s), phaseOf(s)]; };
  eq('時期の移り変わり', [when(3, 1, 4), when(3, 1, 12), when(3, 1, 1), when(3, 2, 9), when(3, 2, 10)], [[0, 0], [8, 0], [9, 1], [17, 1], [18, 2]]);
  // 時期ごとに、カード駅と売り場でどのカードが出るか
  const seen = [0, 1, 2].map(() => new Set()), card = BOARD.find((b) => b.kind === 'card').id, shop = BOARD.find((b) => b.kind === 'shop').id;
  for (let i = 0; i < 4000; i++) for (const [n, year] of [[0, 1], [1, 4], [2, 6]]) for (const id of [card, shop]) { const s = game([0, 0], 10, i); s.year = year; s.goal = at('岸和田'); const from = BOARD[id].next[0]; s.players[0].at = from; s.step = 'move'; s.steps = 1; const ev = act(s, { t: 'move', p: 0, path: [from, id] }); if (id === shop) s.stock.forEach((c) => seen[n].add(c)); else ev.filter((e) => e.k === 'card').forEach((e) => seen[n].add(e.card)); }
  const should = [0, 1, 2].map((n) => Object.keys(CARDS).filter((c) => c !== 'bill' && (CARDS[c].from || 0) <= n).sort()); eq('時期ごとに出るカード', seen.map((x) => [...x].sort()), should);
  yes('9割引・7割引・夢の超特急・超特急フリーパスは、後半から', ['gold', 'off7', 'd6', 'f4'].every((c) => CARDS[c].from === 2)); yes('カードは60種以上', Object.keys(CARDS).length >= 60);
  { const s = game([0, 0], 10); s.year = 5; eq('カードの値段は年ごとに上がり、大売り出しで半額', [priceOf(s, 'd3'), priceOf(Object.assign(s, { bargain: true }), 'd3')], [12000, 6000]); s.step = 'shop'; s.stock = ['d3']; s.players[0].cash = 20000; act(s, { t: 'shopBuy', p: 0, c: 'd3' }); eq('買うと、今の値段だけ減る', s.players[0].cash, 14000); act(s, { t: 'shopSell', p: 0, c: 'd3' }); eq('売ると、ふだんの値段の半分', s.players[0].cash, 20000); }
}
// ── 新しく加えたカード
{
  const use = (c, to, set, years = 10) => { const s = game([0, 0, 0], years); s.goal = at('岸和田'); s.players[0].cards = [c]; set?.(s); const ev = act(s, { t: 'card', p: 0, c, ...(to == null ? {} : { to }) }); return [s, ev, s.players]; };
  for (const [c, n] of [['d6', 6], ['f4', 4]]) { const [, ev] = use(c); eq(`${CARDS[c].name}のサイコロの数`, ev.find((e) => e.k === 'roll').dice.length, n); }
  { const [s] = use('pick12', 12); eq('ねらい目サイコロ12', [s.steps, use('pick12', 13)[1], use('pick', 12)[1]], [12, null, null]); }
  { const s = game(); s.players[0].cards = ['bullet']; const list = offers(s, 'bullet'); yes('新幹線のりば便は、新幹線の駅だけ', list.length >= 5 && list.every((id) => BOARD[id].lines.some((l) => LINES[l][0] === '新幹線') && !BOARD[id].halt)); act(s, { t: 'card', p: 0, c: 'bullet', to: list[0] }); eq('選んだ駅に着く', s.players[0].at, list[0]); }
  { eq('わが町便は、自分の物件がないと使えない', use('home', at('堺'))[1], null); const [s] = use('home', at('堺'), (s) => { s.owner[deedsAt[at('堺')][0]] = 0; }); eq('わが町便', s.players[0].at, at('堺')); }
  { const [s] = use('middle'), all = distancesFrom(at('岸和田'))[RULES.startAt], to = distancesFrom(at('岸和田'))[s.players[0].at], from = distancesFrom(RULES.startAt)[s.players[0].at]; eq('まんなか便', [to, from], [Math.floor(all / 2), Math.ceil(all / 2)]); }
  { const [s] = use('scout'); yes('モンスターさがし便は、いちばん近いすみかへ', s.wild.some((w) => w.at === s.players[0].at) && s.wild.every((w) => distancesFrom(RULES.startAt)[w.at] >= distancesFrom(RULES.startAt)[s.players[0].at])); }
  { const [, , p] = use('jam'); eq('ダイヤの乱れは、ほかの全員に', p.map((q) => q.pace?.max ?? 0), [0, 3, 3]); }
  { const firms = (s) => { s.rails[0].by = 1; s.rails[1].by = 2; }, [s] = use('strike', 1, firms); eq('ストライキは、その人の会社だけ', [s.rails[0].love, s.rails[1].love, use('strike', 1)[1]], [30, 60, null]); }
  { const id = deedsAt[at('なんば')][3], here = (s) => { s.players[0].at = at('なんば'); s.owner[id] = 0; }, [s, , p] = use('reform', id, here); eq('リフォーム券は半額で増資', [s.lift[id], p[0].cash, use('reform', deedsAt[at('なんば')][0], here)[1]], [1, RULES.startCash - DEEDS[id].price / 2, null]); }
  { const [, , p] = use('present', null, (s) => { s.players[2].cards = ['shield']; }); eq('ご祝儀は、身代わり地蔵の人からはもらえない', [p.map((q) => q.cash), p[2].cards], [[12000, 8000, 10000], []]); }
  { const ids = deedsAt[at('堺')], set = (s) => { s.players[0].at = at('堺'); s.owner[ids[0]] = 0; s.owner[deedsAt[at('高井田')][0]] = 0; }, one = Math.round(DEEDS[ids[0]].price * DEEDS[ids[0]].rate / 100), [, , p] = use('fes', null, set), [, , q] = use('bonus', null, set); eq('ご当地まつりはその地域の1年分、臨時ボーナスは全部の半年分', [p[0].cash, q[0].cash], [RULES.startCash + Math.round(one / 100) * 100, RULES.startCash + Math.round((one + 800) / 200) * 100]); }
  { let won = 0, bad = 0; for (let i = 0; i < 200; i++) { const s = game([0, 0], 3, i); s.players[0].cards = ['double']; act(s, { t: 'card', p: 0, c: 'double', x: i * 7919 }); if (s.players[0].cash === 20000) won++; else if (s.players[0].cash !== 5000) bad++; } yes(`倍か半分かは2回に1回ほど（${won}/200）`, won > 75 && won < 125 && !bad); eq('もうけには上限がある', [...Array(20)].map((_, i) => { const s = game([0, 0], 3, i); s.players[0].cash = 1e6; s.players[0].cards = ['double']; act(s, { t: 'card', p: 0, c: 'double' }); return s.players[0].cash; }).every((v) => v === 5e5 || v === 1.1e6), true); }
  { const [s, , p] = use('railgrab', 0, (s) => { s.rails[0] = { ...s.rails[0], by: 1, lv: 2 }; s.players[0].cash = 1e6; }), v = COMPANIES[0].price * 2; eq('会社ゆずって', [s.rails[0].by, s.rails[0].lv, p[0].cash, p[1].cash], [0, 2, 1e6 - v, RULES.startCash + v]); }
  { const on = (form) => (s) => { s.pest = { on: 0, age: 0, form, left: 3 }; }; eq('おまんじゅうは貧乏大王にも効く', [use('manju', null, on('king'))[0].pest.form, use('manju', null, on('chibi'))[1], use('away', 1, on('king'))[1], use('away', 1, on('thief'))[0].pest.on], ['chibi', null, null, 1]); eq('里帰りで貧乏神がいなくなる', [use('exile', null, on('king'))[0].pest, use('exile')[1]], [null, null]); eq('魔よけの鈴', use('bell', null, on('big'))[2][0].calm, 3); }
  for (const [c, to] of Object.entries({ jam: null, strike: 1, present: null, railgrab: 0 })) { const [s, ev, p] = use(c, to, (s) => { s.players[1].cards = ['shield']; s.rails[0].by = 1; s.players[0].cash = 1e6; }); eq(`${CARDS[c].name}も身代わり地蔵で防げる`, [ev.some((e) => e.k === 'shield' && e.p === 1), p[1].cards, p[1].pace, p[1].cash, s.rails[0].by, s.rails[0].love], [true, [], null, RULES.startCash, 1, 60]); }
}
// ── 鉄道会社
{
  const lines = LINES.filter((l) => l[1] !== LINK).map((l) => l[0]), mine = COMPANIES.flatMap((c) => c.lines);
  yes('どの路線も、1つの会社だけが持つ', lines.every((n) => mine.includes(n)) && new Set(mine).size === mine.length && mine.every((n) => lines.includes(n)));
  yes('本社は、それぞれ別の物件の駅にあり、その会社の路線が通る', new Set(COMPANIES.map((c) => c.at)).size === COMPANIES.length && COMPANIES.every((c) => BOARD[c.at].kind === 'city' && officeAt[c.at] === c.id && BOARD[c.at].lines.some((l) => c.lines.includes(LINES[l][0])) && stopsOf[c.id] > 0));
  const c = officeAt[at('甲子園')], price = COMPANIES[c].price, visit = (cash, set) => { const s = game([0, 0], 10); s.goal = at('岸和田'); s.players[0].at = at('甲子園'); s.players[0].cash = cash; s.step = 'city'; set?.(s); return s; };
  { const s = visit(price + 5000); const ev = act(s, { t: 'railBuy', p: 0 }); eq('本社のある駅で会社を買う', [ev[0].k, s.rails[c].by, s.players[0].cash, assetsOf(s, 0)], ['railBuy', 0, 5000, price + 5000]); eq('買ったあとも、買える物件があれば続けられる', [s.step, s.turn], ['city', 0]); }
  { eq('お金が足りないと買えない', act(visit(price - 1), { t: 'railBuy', p: 0 }), null); const s = visit(price * 2, (s) => { s.rails[c].by = 1; }); eq('だれかの会社は買えない', [forSale(s, at('甲子園')), act(s, { t: 'railBuy', p: 0 })], [-1, null]); const q = visit(price * 2, (s) => { s.players[0].at = at('堺'); }); eq('本社のない駅では買えない', act(q, { t: 'railBuy', p: 0 }), null); }
  { const s = visit(price * 2, (s) => { deedsAt[at('甲子園')].forEach((id) => { s.owner[id] = 1; }); s.step = 'move'; s.steps = 1; const from = BOARD[at('甲子園')].next[0]; s.players[0].at = from; }), from = s.players[0].at; act(s, { t: 'move', p: 0, path: [from, at('甲子園')] }); eq('物件が売り切れていても、会社を買いに止まれる', s.step, 'city'); }
  const own = (set) => { const s = game([0, 0], 10); s.rails[c].by = 0; s.players[0].cash = price * 5; set?.(s); return s; }, rail = (s, more) => act(s, { t: 'rail', p: 0, c, ...more });
  { const s = own(); eq('もとの収入は、値打ちの8.8%', railEarn(s, c), price * 0.088); const ev = rail(s, { do: 'up' }); eq('投資すると値打ちが5割ふえ、人気も上がる', [ev[0].cost, s.rails[c].lv, railWorth(s, c), s.rails[c].love, s.step], [railCost(c), 1, price * 1.5, 68, 'act']); eq('投資は1年に1回', rail(s, { do: 'up' }), null); s.year = 2; yes('次の年は、また投資できる', !!rail(s, { do: 'up' })); s.rails[c].lv = 5; s.year = 3; eq('投資は5段まで', rail(s, { do: 'up' }), null); }
  { const s = own(); yes('運賃を上げると、収入が増える', !!rail(s, { do: 'fare', v: 2 }) && railEarn(s, c) === Math.round(price * 0.088 * 1.3)); eq('運賃を変えるのは1年に1回。同じ運賃・ない運賃は選べない', [rail(s, { do: 'fare', v: 0 }), rail(own(), { do: 'fare', v: 1 }), rail(own(), { do: 'fare', v: 3 })], [null, null, null]); }
  { const year = (fare, love) => { const s = own((s) => { s.rails[c].fare = fare; s.rails[c].love = love; s.month = 3; s.turn = 1; s.step = 'shop'; }); const e = act(s, { t: 'end', p: 1 }).find((x) => x.k === 'settle'); return [s.rails[c].love, e.rails[0] > 0 && e.income[0] === e.rails[0] + e.deeds[0]]; }; eq('決算で収入が入り、運賃しだいで人気が変わる', [year(0, 60), year(1, 60), year(1, 80), year(1, 30), year(2, 60), year(0, 95), year(2, 15)], [[72, true], [60, true], [76, true], [34, true], [48, true], [100, true], [10, true]]); }
  { const s = own((s) => { s.rails[c].lv = 1; }), cash = s.players[0].cash; rail(s, { do: 'sell' }); eq('会社を売ると、値打ちの8割', [s.players[0].cash - cash, s.rails[c].by, s.rails[c].lv], [price * 1.5 * 0.8, -1, 0]); }
  { eq('ほかの人の会社・番でないときは経営できない', [act(own((s) => { s.rails[c].by = 1; }), { t: 'rail', p: 0, c, do: 'up' }), act(own((s) => { s.turn = 1; }), { t: 'rail', p: 0, c, do: 'up' }), rail(own(), { do: 'x' }), act(own(), { t: 'rail', p: 0, c: 99, do: 'up' })], [null, null, null, null]); }
  { // 運賃
    const a = BOARD.find((b) => b.next.some((n) => companiesBetween(b.id, n).length === 1 && companiesBetween(b.id, n)[0] === c && BOARD[n].kind !== 'city' && BOARD[n].kind !== 'shop')), b = a.next.find((n) => companiesBetween(a.id, n).join() === String(c) && BOARD[n].kind !== 'city' && BOARD[n].kind !== 'shop');
    const ride = (set) => { const s = game([0, 0], 10); s.goal = at('岸和田'); s.wild = []; s.players[0].at = a.id; s.step = 'move'; s.steps = 1; s.rails[c].by = 1; set?.(s); const e = act(s, { t: 'move', p: 0, path: [a.id, b] }).find((x) => x.k === 'toll'); return e ? [e.amount, s.players[1].cash - RULES.startCash] : null; };
    eq('ほかの人の線路を進むと、1マス100万円の運賃を払う', [ride(), ride((s) => { s.rails[c].fare = 2; }), ride((s) => { s.rails[c].by = 0; }), ride((s) => { s.rails[c].by = -1; })], [[100, 100], [130, 130], null, null]);
    eq('ビワナマズが味方なら、運賃はいらない', ride((s) => { s.wild = [{ at: at('高井田'), who: 'namazu', by: 0, lv: 1, age: 0 }]; }), null);
  }
}
// ── 増資
{
  const home = at('高井田'), ids = deedsAt[home], all = ids.reduce((a, id) => a + DEEDS[id].price, 0);
  const s = game([0, 0], 10); s.wild = []; s.goal = at('岸和田'); s.players[0].at = home; s.players[0].cash = all * 4; s.step = 'city';
  act(s, { t: 'buy', p: 0, ids }); eq('独占すると、その場で増資もできる', [s.step, s.turn, raisable(s, 0)], ['city', 0, ids]);
  const before = incomeOf(s, 0); act(s, { t: 'raise', p: 0, ids }); eq('増資で値打ちと収益が2倍。番が終わる', [assetsOf(s, 0), incomeOf(s, 0), s.players[0].cash, worthOf(s, ids[0]), s.turn], [all * 4, before * 2, all * 2, DEEDS[ids[0]].price * 2, 1]);
  s.turn = 0; s.step = 'city'; s.lift[ids[0]] = 3; eq('増資は3回まで', act(s, { t: 'raise', p: 0, ids: [ids[0]] }), null); s.owner[ids[1]] = 1; eq('独占がくずれると、増資できない', act(s, { t: 'raise', p: 0, ids: [ids[2]] }), null);
  const q = game(); q.players[0].at = home; q.players[0].cash = all * 9; q.step = 'city'; eq('持っていない物件は増資できない', act(q, { t: 'raise', p: 0, ids }), null);
}
// ── 毎月のできごと・節目
{
  const seen = {}; let months = 0, many = 0, bad = 0;
  for (let i = 0; i < 3000; i++) {
    const s = game([0, 0, 0], 20, i * 13 + 1); s.goal = at('岸和田'); s.wild = []; s.year = 3; s.month = i % 11 + 1; if (s.month === 3) s.month = 4; s.turn = 2; s.step = 'shop'; for (const d of DEEDS) if (d.id % 3) s.owner[d.id] = d.id % 2; s.rails[2].by = 0; s.players[0].cards = ['insure'];
    const cash = s.players.map((p) => p.cash), held = s.owner.slice(), ev = act(s, { t: 'end', p: 2 }), es = ev.filter((e) => e.k === 'event'); months++; if (es.length > 1) many++;
    for (const e of es) { (seen[e.what] ??= []).push(s.month); if (e.gains && e.gains.some((v, p) => s.players[p].cash - cash[p] !== v)) bad++; if (e.what === 'typhoon' && (e.gains[0] !== 0 || e.gains[1] > 0)) bad++; if (s.owner.some((o, k) => o !== held[k])) bad++; }
  }
  const all = Object.values(seen).flat().length;
  eq('できごとは1か月に1つまで。お金の動きが合い、物件はなくならない', [many, bad], [0, 0]); yes(`できごとは3か月に1回ほど（${all}/${months}）`, all > months * 0.3 && all < months * 0.4);
  eq('できごとの種類', Object.keys(seen).sort(), ['aid', 'boom', 'catch', 'crop', 'fes', 'railfes', 'sale', 'slump', 'snow', 'ticket', 'trip', 'typhoon']);
  yes('季節に合ったできごと', seen.typhoon.every((m) => m >= 8 && m <= 10) && seen.snow.every((m) => m <= 2) && seen.crop.every((m) => m === 5 || m >= 9 && m <= 11));
  { const s = game([0, 0], 20); s.trend = 1.5; s.owner[deedsAt[at('高井田')][0]] = 0; s.month = 3; s.turn = 1; s.step = 'shop'; const e = act(s, { t: 'end', p: 1 }).find((x) => x.k === 'settle'); eq('好景気の年は、決算の収益が1.5倍', [e.income[0], s.trend], [1200, 1]); }
  { const s = game([0, 0], 20); s.year = 10; s.month = 3; s.turn = 1; s.step = 'shop'; s.players[0].goals = 3; s.owner[0] = 1; const e = act(s, { t: 'end', p: 1 }).find((x) => x.k === 'decade'); eq('10年ごとに表彰する', e.awards.map((a) => [a.what, a.p]), [['goals', 0], ['deeds', 1]]); }
}
// ── 席の交代
{
  const s = game([0, 0]);
  yes('コンピューターに任せる', act(s, { t: 'cpu', p: 0 }) && s.players[0].cpu === 2);
  eq('最後の1人は任せられない', act(s, { t: 'cpu', p: 1 }), null);
  yes('席に戻る', act(s, { t: 'human', p: 0 }) && humans(s) === 2);
}
// ── オンライン対戦の前提: 同じ記録からは必ず同じ局面になり、数値もこわれない
for (let seed = 1; seed <= 14; seed++) {
  const cpus = [[0, 0], [0, 2, 0], [0, 1, 2, 3]][seed % 3], years = { 13: 20, 14: 50 }[seed] || 3, a = deal(cpus, years, seed), log = [];   // 最後の2つは20年と50年
  while (a.step !== 'over') {
    const move = cpuAction(a);
    if (!a.players[a.turn].cpu) { move.x = (seed * 1000003 + log.length * 7919) | 0; log.push(JSON.parse(JSON.stringify(move))); }
    if (!act(a, move)) { yes(`seed ${seed}: 手が有効`, false); break; }
    if (a.players.some((p) => !Number.isInteger(p.cash) || p.cards.length > RULES.handMax)) { yes(`seed ${seed}: 所持金は整数・手札は上限内`, false); break; }
  }
  const b = deal(cpus, years, seed); let i = 0;
  while (b.step !== 'over') if (!act(b, b.players[b.turn].cpu ? cpuAction(b) : log[i++])) break;
  eq(`seed ${seed}: 記録の再生で同じ結果`, b, a);
}
console.log(`${ok} 件成功 / ${ng} 件失敗`);
process.exit(ng ? 1 : 0);
