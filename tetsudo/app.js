// app.js — 画面と進行。ルールは engine.js、通信は room.js、盤面は board.js（立体）か board-flat.js（平面）。
import { h, btn, picture, still, yen } from './dom.js';
import { chart, ending } from './ending.js';
import { BOARD, DEEDS, LINES, TRACKS, deedsAt, distancesFrom, headingOf, regionOf, stationAhead } from './map.js';
import { ALLIES, CARDS, FORMS, OLDEST, RULES, VERSION, act, assetsOf, blockedAt, choices, costOf, cpuAction, deedsOf, destinations, escorts, goalDistance, grabCost, grabbable, humans, incomeOf, isFarm, isMonopoly, newGame, offers, pathTo, ranking, targetable, whyNot } from './engine.js';
import { KINDS } from './cards.js';
import { ALLY, FLAG, FORM_COLOR, PEST, glyph } from './icons.js';
import { GO, GOAL, INK, STAGES } from './look.js';
import { SEASONS, SEASON_CHIP, seasonName } from './seasons.js';
import { cleanCode, makeCode, openRoom } from './room.js';
import { listen, on, prepare, setSound, sound } from './sound.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('rail:' + k)); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem('rail:' + k); else localStorage.setItem('rail:' + k, JSON.stringify(v)); } catch { /* 保存できない設定のブラウザでも遊べるように */ } },
};
const rand32 = () => crypto.getRandomValues(new Int32Array(1))[0];

const COLORS = ['#d7141a', '#1f6fd1', '#1c8a4e', '#d98200'];
const CPU_NAMES = ['たこ助', 'くし丸', 'こな姫', 'とら吉'];
const LEVEL = ['', '弱い', '普通', '強い'];
const kindName = (id) => `${KIND[BOARD[id].kind]}の${BOARD[id].halt ? 'マス' : '駅'}`;
const KIND = { city: '物件', plus: 'プラス', minus: 'マイナス', card: 'カード', shop: 'カード売り場' };
const playable = (v) => v >= OLDEST && v <= VERSION;   // この画面で続けられる対戦か
const YEARS = { 1: '15分ほど', 3: '45分ほど', 5: '1時間15分ほど', 10: '2時間半ほど', 20: '5時間ほど' };
const kindDot = (k) => h('span', { className: `kind ${k}` });

const cid = store.get('cid') || (() => { const v = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(36)).join('').slice(0, 14); store.set('cid', v); return v; })();
let speed = store.get('fast') ? 0.4 : 1;

let room = null, snap = null, connected = true, satOnce = false;
let game = null;   // { id, start, s, log, applied, feed, local }
let busy = false, sending = false, since = 0;
let trail = null, stepping = false;   // 進む途中の道 { key, path: [駅id…] } と、駒が動いている最中か
let board = null, making = null;      // 盤面と、その準備

// ── 音。はじめは入。最初に画面を押したときから鳴る
for (const k of ['music', 'fx']) on[k] = store.get(k) !== false;
const saveSound = (k, v) => { store.set(k, v ? null : false); setSound(k, v); };
const muteText = () => { for (const b of document.querySelectorAll('.mute')) b.textContent = `音：${on.music || on.fx ? '入' : '切'}`; };
for (const b of document.querySelectorAll('.mute')) b.addEventListener('click', () => { const v = !(on.music || on.fx); saveSound('music', v); saveSound('fx', v); muteText(); });
const soundButton = (k, name) => btn(`${name}：${on[k] ? '入' : '切'}`, (e) => { saveSound(k, !on[k]); e.currentTarget.textContent = `${name}：${on[k] ? '入' : '切'}`; muteText(); });
muteText(); listen(); if (on.music || on.fx) addEventListener('load', prepare);
document.addEventListener('click', (e) => { if (e.target.closest?.('button')) sound('tap'); });
// 出来事ごとの効果音
const CUE = { fly: 'fly', use: 'use', goal: 'goal', arrive: 'arrive', plus: 'plus', share: 'plus', minus: 'minus', bill: 'minus', debt: 'minus', card: 'card', dup: 'card', pack: 'card', shopBuy: 'buy', shopSell: 'buy', split: 'use', purse: 'use', pestOn: 'pest', pestMove: 'pest', pestCalm: 'good', join: 'join', stray: 'bad', ally: 'good' };
function cue(e, w) {
  const name = e.k === 'buy' || e.k === 'grab' ? (e.monopoly ? 'mono' : 'buy') : e.k === 'pest' ? { none: 'nap', calm: 'nap', guard: 'good', chased: 'good', find: 'card' }[e.what] || 'pest'
    : e.k === 'pestForm' ? (e.form === 'chibi' ? 'nap' : 'pestBig') : e.k === 'gamble' ? (e.amount ? 'plus' : 'bad') : CUE[e.k] || { good: 'good', bad: 'bad' }[w?.[1]];
  if (name) sound(name);
}
const strides = (path, ms) => sound('walk', path.length - 1, Math.min(ms, 2600 / path.length) / 1000);
// 自分の番が来たら鳴らす
let rung = null;
function ring() { if (busy) return; const { s } = game, key = `${s.year}/${s.month}/${s.turn}`; if (rung != null && rung !== key && s.step === 'act' && myTurn()) sound('turn'); rung = key; }

function show(id) { for (const x of ['home', 'lobby', 'game']) $(x).hidden = x !== id; }
function sheet(...kids) { $('sheet-body').replaceChildren(...kids.flat().filter(Boolean)); if (!$('sheet').open) $('sheet').showModal(); $('sheet').scrollTop = 0; }
const closeSheet = () => $('sheet').open && $('sheet').close();
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeSheet(); });

// ═══ ホーム
const invite = cleanCode(new URLSearchParams(location.search).get('room'));
$('name').value = store.get('name') || '';
if (invite) {
  $('invited').hidden = false; $('invited').textContent = `部屋 ${invite} に招待されています`;
  $('online-new').hidden = true; $('accept').hidden = false;
}
$('resume').hidden = !playable(store.get('local')?.v);

const WHY = {
  denied: 'オンライン対戦の準備がまだ終わっていません。Firebase のルールに「rail」の設定を追加してください（手順は tetsudo/README.md）。',
  net: '通信できませんでした。電波の状態を確かめて、もう一度お試しください。',
  none: 'その番号の部屋は見つかりませんでした。番号を確かめてください。',
};
const why = (e) => { console.error('[rail]', e); return /permission|denied/i.test(`${e?.code} ${e?.message}`) ? WHY.denied : WHY.net; };

$('join').addEventListener('submit', async (e) => {
  e.preventDefault();
  const how = e.submitter?.value || 'new', name = $('name').value.trim().slice(0, 8);
  if (!name) return $('name').focus();
  store.set('name', name);
  const code = how === 'new' ? makeCode() : how === 'invite' ? invite : cleanCode($('code').value);
  if (code.length !== 6) { $('home-error').textContent = '部屋番号は6文字です。'; return; }
  await enter(code, how === 'new');
});
$('solo').addEventListener('click', soloSetup);
$('resume').addEventListener('click', () => { const v = store.get('local'); if (playable(v?.v)) openGame('local', v.start, v.log, true); });
$('help').addEventListener('click', showHelp);

function goHome() {
  room?.close(); room = null; snap = null; game = null; satOnce = false; closeSheet();
  store.set('last', null); history.replaceState(null, '', location.pathname + (new URLSearchParams(location.search).has('emu') ? '?emu' : ''));
  $('online-new').hidden = false; $('accept').hidden = true; $('invited').hidden = true; $('home-error').textContent = '';
  $('resume').hidden = !playable(store.get('local')?.v);
  show('home');
}

// ═══ オンラインの部屋
async function enter(code, create) {
  const buttons = [...$('join').querySelectorAll('button')];
  buttons.forEach((b) => { b.disabled = true; }); $('home-error').textContent = '';
  try {
    const r = await openRoom(code, cid, { onChange, onOnline: (on) => { connected = on; if (game && !busy) render(); }, onError: (e) => fail(why(e)) });
    if (create) { if (!await r.create({ v: VERSION, years: 3, status: 'lobby', game: 0 })) throw new Error('code in use'); }
    else if (!await r.exists()) { r.close(); $('home-error').textContent = WHY.none; return; }
    room = r; satOnce = false;
    store.set('last', code);
    const q = new URLSearchParams(location.search); q.set('room', code); history.replaceState(null, '', '?' + q);
    r.watch();
  } catch (e) { $('home-error').textContent = why(e); } finally { buttons.forEach((b) => { b.disabled = false; }); }
}
function fail(text) { if ($('home').hidden) sheet(h('h2', {}, '通信エラー'), h('p', {}, text), btn('閉じる', closeSheet)); else $('home-error').textContent = text; }

function onChange(v) {
  if (!room) return;
  snap = v;
  if (connected && !v.online.has(cid)) room.hello();   // 同じ端末の別タブを閉じたときなどに消えた印を戻す
  if (!playable(v.info.v)) return sheet(h('h2', {}, 'ゲームが新しくなりました'), h('p', {}, '参加者全員がページを再読み込みし、新しい部屋を作ってください。'), btn('再読み込み', () => location.reload(), 'main'));
  if (v.info.status === 'lobby') { if (game) { game = null; closeSheet(); } return lobby(); }
  const id = `${room.code}:${v.info.game}`;
  const same = game?.id === id && game.start.seed === v.info.start.seed && game.log.slice(0, game.applied).every((a, i) => v.log[i] && v.log[i].x === a.x && v.log[i].t === a.t);
  if (!same) return openGame(id, v.info.start, v.log);
  if (v.log.length > game.log.length) sending = false;
  game.log = v.log; game.start = v.info.start;
  pump();
}

function lobby() {
  const { seats, info } = snap, mine = seats.findIndex((x) => x?.cid === cid);
  show('lobby');
  if (mine < 0 && !satOnce) {
    satOnce = true;
    (async () => { for (let i = 0; i < 4; i++) if (!snap.seats[i] && await room.sit(i, store.get('name'))) return; $('lobby-error').textContent = '席がいっぱいです。このまま観戦できます。'; })().catch((e) => fail(why(e)));
  }
  const url = `${location.origin}${location.pathname}?room=${room.code}`;
  $('lobby-head').replaceChildren(h('p', {}, '部屋番号'), h('div', { className: 'num code' }, room.code),
    h('p', {}, '友だちにリンクを送るか、番号を伝えてください。全員そろったら、だれでも開始できます。'),
    h('div', { className: 'row' }, btn('招待リンクを送る', async (e) => {
      const b = e.currentTarget;
      try { if (navigator.share) await navigator.share({ title: 'おおさか鉄道すごろく', text: `一緒に遊ぼう！ 部屋番号 ${room.code}`, url }); else { await navigator.clipboard.writeText(url); b.textContent = 'リンクをコピーしました'; } }
      catch (err) { if (err.name !== 'AbortError') sheet(h('h2', {}, '招待リンク'), h('p', { style: { 'overflow-wrap': 'anywhere', 'user-select': 'all' } }, url), btn('閉じる', closeSheet)); }
    })));
  $('seats').replaceChildren(...[0, 1, 2, 3].map((i) => {
    const x = seats[i], row = h('div', { className: 'seat', style: { '--c': COLORS[i] } }, h('span', { className: 'dot' }));
    if (!x) {
      row.append(h('span', { className: 'who' }, h('small', {}, '空席')),
        mine < 0 ? btn('座る', () => room.sit(i, store.get('name'))) : btn('コンピューターを入れる', () => room.setSeat(i, { name: CPU_NAMES[i], cid: '', cpu: 2 })));
    } else if (x.cpu) {
      row.append(h('span', { className: 'who' }, x.name, h('small', {}, ' コンピューター')), levelSelect(x.cpu, (cpu) => room.setSeat(i, { ...x, cpu })), btn('外す', () => room.setSeat(i, null)));
    } else {
      row.append(h('span', { className: 'who' }, x.name, h('small', {}, i === mine ? ' あなた' : snap.online.has(x.cid) ? '' : ' 切断中')));
      if (i !== mine && !snap.online.has(x.cid)) row.append(btn('外す', () => room.setSeat(i, null)));
    }
    return row;
  }));
  yearsPicker(info.years, (y) => room.setYears(y));
  const taken = seats.filter(Boolean);
  $('start').disabled = taken.length < 2 || mine < 0;
  $('start').textContent = taken.length < 2 ? 'あと1人そろうと開始できます' : `${taken.length}人で対戦をはじめる`;
  $('start').onclick = async () => {
    $('start').disabled = true;
    const players = snap.seats.map((x, i) => x && { name: x.name, color: COLORS[i], cpu: x.cpu || 0, cid: x.cid || '' }).filter(Boolean);
    try { await room.start({ v: snap.info.v, seed: rand32(), years: snap.info.years, players }); } catch (e) { fail(why(e)); }
  };
  $('leave').textContent = '部屋を出る';
  $('leave').onclick = () => { if (mine >= 0) room.setSeat(mine, null); goHome(); };
}
const levelSelect = (v, change) => h('select', { ariaLabel: 'コンピューターの強さ', on: { change: (e) => change(Number(e.target.value)) } }, [1, 2, 3].map((n) => h('option', { value: n, selected: n === v }, LEVEL[n])));
function yearsPicker(value, change) {
  $('years').replaceChildren(...Object.keys(YEARS).map(Number).map((y) => { const b = btn(`${y}年`, () => change(y)); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', y === value); return b; }));
  $('years-note').textContent = `${value}年は1人あたり${value * 12}手番。4人で遊ぶと${YEARS[value]}が目安です。${value > 5 ? '途中でやめても、続きから遊べます。' : ''}`;
}

// ═══ この端末だけで遊ぶ
function soloSetup() {
  const set = store.get('solo') || { years: 3, seats: [{ name: store.get('name') || 'あなた', cpu: 0 }, { name: CPU_NAMES[1], cpu: 2 }, { name: CPU_NAMES[2], cpu: 2 }, { name: CPU_NAMES[3], cpu: 1 }] };
  const draw = () => {
    store.set('solo', set);
    $('lobby-head').replaceChildren(h('h2', { style: { 'font-size': '32px' } }, 'この端末だけで遊ぶ'), h('p', {}, '1人でコンピューターと対戦するか、端末を順番に回して遊びます。'));
    $('lobby-error').textContent = '';
    $('seats').replaceChildren(...set.seats.map((x, i) => {
      const type = h('select', { ariaLabel: `${i + 1}番目の席`, on: { change: (e) => { const v = e.target.value; x.off = v === 'off'; x.cpu = v === 'off' ? 0 : Number(v); if (x.cpu) x.name = CPU_NAMES[i]; else if (CPU_NAMES.includes(x.name)) x.name = `${i + 1}人目`; draw(); } } },
        [['0', '人'], ['1', 'コンピューター（弱い）'], ['2', 'コンピューター（普通）'], ['3', 'コンピューター（強い）'], ['off', 'なし']].map(([v, t]) => h('option', { value: v, selected: v === (x.off ? 'off' : String(x.cpu)) }, t)));
      return h('div', { className: 'seat', style: { '--c': x.off ? '#ccc' : COLORS[i] } }, h('span', { className: 'dot' }),
        h('span', { className: 'who' }, x.off ? h('small', {}, 'なし') : x.cpu ? x.name : h('input', { value: x.name, maxLength: 8, ariaLabel: `${i + 1}番目の名前`, on: { input: (e) => { x.name = e.target.value; store.set('solo', set); } } })), type);
    }));
    yearsPicker(set.years, (y) => { set.years = y; draw(); });
    const on = set.seats.filter((x) => !x.off);
    $('start').disabled = on.length < 2 || !on.some((x) => !x.cpu);
    $('start').textContent = $('start').disabled ? '人を1人以上、全部で2人以上にしてください' : '対戦をはじめる';
  };
  draw(); show('lobby');
  $('start').onclick = () => {
    const players = set.seats.map((x, i) => !x.off && { name: x.name.trim() || `${i + 1}人目`, color: COLORS[i], cpu: x.cpu }).filter(Boolean);
    const start = { v: VERSION, seed: rand32(), years: set.years, players };
    store.set('local', { v: VERSION, start, log: [] });
    openGame('local', start, []);
  };
  $('leave').textContent = 'もどる'; $('leave').onclick = goHome;
}

// ═══ 対戦
async function openGame(id, start, log) {
  game = { id, start, log, applied: 0, s: newGame({ v: OLDEST, ...start }), feed: [], local: id === 'local' };
  trail = null; stepping = false; sending = false; busy = false;
  closeSheet(); show('game');
  const g = game;
  if (!board) { busy = true; $('panel').replaceChildren(h('p', { className: 'note' }, '盤面を用意しています…')); await (making ??= makeBoard()); if (game !== g) return; busy = false; }
  board.setPlayers(game.s.players); rung = null;
  if (!log.length) { sound('start'); busy = true; render(); await intro(); if (game !== g) return; busy = false; }
  pump(true);
}
// 盤面を作る。立体で表示できない端末と「かるい表示」では、平面の盤面にする
const flatView = () => store.get('flat') || new URLSearchParams(location.search).has('flat');
async function makeBoard() {
  board?.dispose?.(); board = null;
  const fresh = () => { const c = $('board').cloneNode(); $('board').replaceWith(c); return c; };
  if (!flatView()) try { board = (await import('./board.js')).createBoard(fresh(), { onStation, onStage }); } catch (e) { console.warn('[rail] 立体表示を使えないため、平面で表示します', e); }
  board ??= (await import('./board-flat.js')).createBoard(fresh(), { onStation, onStage });
}
async function switchView() {
  store.set('flat', !flatView() || null); if (!game || busy || stepping) return location.reload();
  const g = game; busy = true; await (making = makeBoard()); if (game !== g) return;
  busy = false; board.setPlayers(g.s.players); render(); board.focus(g.s.players[g.s.turn].at, undefined, 0);
}
// 遊びはじめる前に、盤面の部品を先に取り寄せておく
if (!flatView()) addEventListener('load', () => { for (const f of ['board', 'world', 'seasons', 'models', 'mold', 'vendor/three']) document.head.append(h('link', { rel: 'modulepreload', href: `./${f}.js` })); });
const mySeats = () => (!game ? [] : game.local ? game.s.players.map((_, i) => i).filter((i) => !game.start.players[i].cpu) : game.start.players.map((p, i) => (p.cid === cid ? i : -1)).filter((i) => i >= 0));
const myTurn = () => !busy && !sending && !game.s.players[game.s.turn].cpu && mySeats().includes(game.s.turn);

// 記録とコンピューターの手を順に適用する。古い分がたまっているときは演出を省く
async function pump(quiet = false) {
  if (busy || !game) return;
  busy = true;
  const g = game;
  try {
    while (game === g && g.s.step !== 'over') {
      const cpu = g.s.players[g.s.turn].cpu;
      if (!cpu && g.applied >= g.log.length) break;
      const rest = g.log.length - g.applied, hidden = quiet || document.hidden;
      const a = cpu ? cpuAction(g.s) : g.log[g.applied++];
      const ev = act(g.s, a);
      if (!ev) { if (cpu) throw new Error('コンピューターの手が無効です'); continue; }
      // 少し遅れているだけなら、カードとゴールは省かずに見せる
      if (!hidden && (rest <= 2 || (rest < 12 && ev.some((e) => e.k === 'use' || e.k === 'arrive')))) await play(g, ev);
      else { for (const e of ev) note(e); if (!hidden) render(); }
    }
  } finally { if (game === g) busy = false; }
  if (game !== g) return;
  since = Date.now();
  render();
  if (quiet) board.focus(g.s.players[g.s.turn].at, undefined, 0);
  if (g.s.step !== 'over') return;
  if (!quiet && !document.hidden) await finale();
  if (game === g) result();
}

async function send(a) {
  if (!game || busy || sending) return;
  a = { p: game.s.turn, ...a, x: rand32() };
  if (game.local) { game.log.push(a); store.set('local', { v: game.s.v, start: game.start, log: game.log }); return pump(); }
  sending = true; render();
  try { await room.append(snap.info.game, game.log.length, a); } catch (e) { fail(why(e)); }
  sending = false;
  if (!busy) { await pump(); }
}

const nameOf = (p) => game.s.players[p].name;
const farmTag = (id) => isFarm(game.s, id) && [' ', h('span', { className: 'farm' }, 'なくならない')];   // 畑などの物件の印
const deedNames = (ids) => ids.map((i) => DEEDS[i].title).join('、');
const cardNames = (list) => list.map((c) => `「${CARDS[c].name}」`).join('');
const STATUS = (q) => [q.rest && `あと${q.rest}回休み`, q.pace && ({ 0: `あと${q.pace.left}回は1マスしか進めない`, 2: '次のサイコロは1か2だけ', 3: '次のサイコロは1〜3だけ' }[q.pace.max]), q.sealed && `あと${q.sealed}回の番はカードを使えない`,
  q.sale && `次に買う物件1件が${q.sale === 90 ? '9割引' : '半額'}`, q.safe && `マイナスよけ：あと${q.safe}回の番`].filter(Boolean);
const helped = (e) => (e.ally ? `（${ALLIES[e.ally].name}のおかげ）` : '');
// 出来事を文にする
function words(e) {
  const n = e.p != null ? nameOf(e.p) : '', boss = e.form ? FORMS[e.form].name : '';
  switch (e.k) {
    case 'roll': return [`${n}は${e.dice.length > 1 ? `${e.dice.join('＋')}＝` : ''}${e.dice.reduce((a, b) => a + b)}の目${e.ally ? `（${ALLIES[e.ally].name}がサイコロを1個ふやした）` : ''}${{ [-1]: '', 0: '。でも通行止めで動けない' }[limit(e)] ?? `。でも進めるのは${limit(e)}マスだけ`}`, ''];
    case 'use': return [`${n}は「${CARDS[e.card].name}」を使った${CARDS[e.card].needs === 'player' ? `（相手: ${nameOf(e.to)}）` : ''}`, ''];
    case 'set': { const who = e.who.map(nameOf).join('、'); return {
      slow: [`${who}は、次のサイコロが1〜3だけになった`, 'bad'], crawl: [`${who}は、2回続けて1マスしか進めなくなった`, 'bad'], sleep: [`${who}は、1回休みになった`, 'bad'], seal: [`${who}は、次の2回の番でカードを使えなくなった`, 'bad'],
      bill: [`${who}は、ツケの請求書を持たされた`, 'bad'], swap: [`${e.who.map(nameOf).join('と')}の手札が、全部入れ替わった`, 'bad'], block: [`${BOARD[e.at].name}が通行止めになった。${n}の次の番まで、ほかの人は通れない`, ''],
      half: [`${n}は、次に買う物件1件が半額になる`, 'good'], gold: [`${n}は、次に買う物件1件が9割引になる`, 'good'], safe: [`${n}は、3回の番のあいだマイナスを避けられる`, 'good'],
    }[e.card]; }
    case 'fly': return [`${n}は${BOARD[e.at].name}へ飛んだ`, ''];
    case 'worn': return [`${n}の「${CARDS[e.card].name}」は使い切って、なくなった`, ''];
    case 'shield': return [e.who ? `${ALLIES[e.who].name}が${n}を守った` : `${n}は身代わり地蔵に守られた`, 'good'];
    case 'take': return [`${n}は${nameOf(e.from)}から「${CARDS[e.card].name}」をもらった`, 'bad'];
    case 'lost': return [`${n}は${cardNames(e.cards)}をなくした`, 'bad'];
    case 'drop': return [`${n}は「${CARDS[e.card].name}」を捨てた`, ''];
    case 'grab': return [`${n}は${nameOf(e.from)}の${deedNames(e.ids)}を${yen(e.cost)}で買い取った${e.monopoly ? `。${BOARD[DEEDS[e.ids[0]].at].name}を独占！` : ''}`, 'big'];
    case 'split': return [`みんなで割り勘。全員の所持金が${yen(e.amount)}になった`, 'big'];
    case 'purse': return [`${n}と${nameOf(e.q)}の所持金が入れ替わった`, 'big'];
    case 'gamble': return e.amount ? [`大当たり！ ${n}は${yen(e.amount)}もらった`, 'big'] : [`${n}の「いちかばちか」ははずれ`, ''];
    case 'dup': return [`${n}は「${CARDS[e.card].name}」を2枚にふやした`, 'good'];
    case 'pack': return [e.cards.length ? `おたのしみ袋から${cardNames(e.cards)}が出た` : `${n}は手札がいっぱいで受け取れなかった`, 'good'];
    case 'bill': return [`${n}はツケの請求書${e.count}枚で${yen(e.amount)}払った`, 'bad'];
    case 'rest': return [`${n}は1回休み`, ''];
    case 'share': return [`${n}はおすそわけ券で${yen(e.amount)}もらった`, 'good'];
    case 'plus': return [`${n}は${yen(e.amount)}もらった${helped(e)}`, 'good'];
    case 'minus': return [`${n}は${yen(e.amount)}失った${helped(e)}`, 'bad'];
    case 'card': return [e.full ? `${n}は手持ちがいっぱいで「${CARDS[e.card].name}」を受け取れなかった` : `${n}は「${CARDS[e.card].name}」を手に入れた`, 'good'];
    case 'arrive': return [`${n}が目的地の${BOARD[e.at].name}に一番乗り！ ${yen(e.amount)}もらった${e.twice ? '（お祝い2倍）' : ''}${helped(e)}`, 'big'];
    case 'join': return [`${BOARD[e.at].name}を独占！ ${ALLIES[e.who].name}が${n}の仲間になった`, 'big'];
    case 'stray': return [`${n}の独占がくずれて、${ALLIES[e.who].name}は${BOARD[e.at].name}に帰った`, 'bad'];
    case 'ally': return [`${ALLIES[e.who].name}が${n}に${e.card ? `「${CARDS[e.card].name}」` : yen(e.amount)}を拾ってきた`, 'good'];
    case 'goal': return [`次の目的地は${BOARD[e.at].name}`, 'big'];
    case 'pestOn': return [`いちばん遠い${n}に${boss}が付いた`, 'bad'];
    case 'pestMove': return [`${boss}が${nameOf(e.from)}から${n}に移った`, 'bad'];
    case 'pestForm': return [{ big: `${n}の貧乏神が、大貧乏神に変身した！`, chibi: `${n}の貧乏神が小さくなって、ちび貧乏神になった`, storm: `${n}の貧乏神が回りだし、つむじ風になった！` }[e.form], 'bad'];
    case 'pestCalm': return [`${boss}は、もとの貧乏神に戻った`, ''];
    case 'pest': return [{
      cash: `${boss}が${n}の${yen(e.amount)}を使い込んだ`, sell: `${boss}が${n}の${e.ids && deedNames(e.ids)}を${yen(e.amount || 0)}で売り払った`,
      card: `${boss}が${n}の「${CARDS[e.card]?.name}」を捨てた`, peddle: `${boss}が${n}のお金で「${CARDS[e.card]?.name}」を2倍の${yen(e.amount || 0)}で買ってきた`,
      deed: `${boss}が${n}のお金で${e.ids && deedNames(e.ids)}を3倍の${yen(e.amount || 0)}で買ってきた`, lazy: `${boss}が節約を始めた。${n}の次のサイコロは1か2だけ`,
      back: `${boss}が忘れ物。${n}は${(e.path?.length || 1) - 1}マス逆もどり`, sneeze: `${boss}が大きなくしゃみ！ ${e.q != null && nameOf(e.q)}が目的地の近くまで飛ばされた`,
      pocket: `${boss}が${n}におこづかい${yen(e.amount || 0)}をねだった`, find: `${boss}が${n}に「${CARDS[e.card]?.name}」を拾ってきた`,
      dice: `${boss}がサイコロ5個を振った。${n}は合計×1,000万円で${yen(e.amount || 0)}失った`, deeds: `${boss}が${n}の${e.ids && deedNames(e.ids)}を手放した`,
      hand: `${boss}が${n}のカードを全部捨てた`, bills: `${boss}が${n}にツケの請求書を3枚押し付けた`,
      storm: `${boss}が近くの物件を吹き飛ばした。${e.ids && deedNames(e.ids)}（${e.hit?.map(nameOf).join('、')}）が空き物件に`, calm: `${boss}のまわりには、吹き飛ばす物件がなかった`,
      guard: `${n}はお守りで${boss}の悪さを防いだ`, chased: `${e.who && ALLIES[e.who].name}が${boss}を追い払った。${n}は無事`, none: `${boss}は昼寝をしている`,
    }[e.what], ['guard', 'chased', 'find'].includes(e.what) ? 'good' : e.what === 'none' || e.what === 'calm' ? '' : 'bad'];
    case 'debt': return [`${n}は借金の穴埋めに${e.ids.length ? `${deedNames(e.ids)}を売った` : '売れる物件がない'}${e.left ? `。残りの借金は${yen(-e.left)}` : ''}`, 'bad'];
    case 'buy': return [`${n}は${deedNames(e.ids)}を買った（${yen(e.cost)}）${e.monopoly ? `。${BOARD[DEEDS[e.ids[0]].at].name}を独占！` : ''}`, e.monopoly ? 'big' : ''];
    case 'shopBuy': return [`${n}は「${CARDS[e.card].name}」を買った`, ''];
    case 'shopSell': return [`${n}は「${CARDS[e.card].name}」を売った`, ''];
    case 'relief': return [[e.saved.length ? `${e.saved.map(nameOf).join('、')}の借金が帳消しになった` : '', e.gift >= 0 ? `最下位の${nameOf(e.gift)}に急行きっぷが届いた` : ''].filter(Boolean).join('。'), 'good'];
    case 'settle': return [`${e.year}年目の決算。首位は${nameOf(e.order[0])}`, 'big'];
    case 'seat': return [e.cpu ? `${n}の席をコンピューターに任せた` : `${n}が席に戻った`, ''];
    default: return null;
  }
}
// 出た目と、進めるマス数。「とことこ運転」を受けている間は1マスだけ、通行止めで閉じ込められたときは進める所まで（ふつうは -1）
let rolled = null;
const limit = (e) => e.cut ?? (e.only ? 1 : -1);
const rollLabel = (e) => (e.ally ? [`${ALLIES[e.ally].name}で1個ふえた！ `] : []).concat(!limit(e) ? [h('b', { className: 'num' }, sumOf(e.dice)), 'の目 でも通行止めで動けない'] : limit(e) > 0 ? [h('b', { className: 'num' }, sumOf(e.dice)), 'の目 でも進めるのは', h('b', { className: 'num' }, limit(e)), 'マスだけ'] : [e.dice.length > 1 && `${e.dice.join('＋')}＝`, h('b', { className: 'num' }, sumOf(e.dice)), 'マス進める']);
function note(e) { if (e.k === 'roll') rolled = e; const w = words(e); if (w) { game.feed.unshift(w[0]); game.feed.length = Math.min(80, game.feed.length); } return w; }

const wait = (ms) => new Promise((r) => { if (document.hidden) r(); else setTimeout(r, ms * speed); });
async function banner(text, cls, ms, pic) { const b = $('banner'); b.replaceChildren(...[pic, h('span', {}, text)].filter(Boolean)); b.className = `on ${cls}`; await wait(ms); b.className = cls; }
function pestPic(form) { const v = picture(`pest ${form}`, PEST); v.style.setProperty('--pest', FORM_COLOR[form]); return v; }
const allyPic = (who) => picture('ally', ALLY[who]);
function farMark() { const e = h('span', { className: 'far' }); e.innerHTML = `${FLAG}<b class="num"></b><i>マス</i>`; return e; }
function medal(c) { const e = h('span', { className: 'medal' }); e.innerHTML = glyph(c); return e; }
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
// 出た目が上を向くように置く。上から見下ろすので、いちばん大きく見える面が出た目になる
const UP = ['', 'rotateX(90deg)', 'rotateZ(-90deg)', '', 'rotateX(180deg)', 'rotateZ(90deg)', 'rotateX(-90deg)'];
const sumOf = (dice) => dice.reduce((a, b) => a + b);
async function showDice(dice, ...label) {
  const box = $('dice'), calm = still(), sec = calm ? 0.1 : 0.85 * speed;
  const face = (n) => h('div', { className: `face f${n}` }, PIPS[n].map((i) => h('i', { style: { 'grid-area': `${Math.floor(i / 3) + 1} / ${(i % 3) + 1}` } })));
  const cubes = dice.map(() => h('div', { className: 'die' }, [1, 2, 3, 4, 5, 6].map(face)));
  const fit = Math.min(1, ($('map').clientWidth - 40) / (dice.length * 108));    // 個数が多いときは、画面に収まる大きさにする
  box.replaceChildren(h('div', { className: 'throws', style: { transform: `scale(${fit})` } }, cubes.map((c) => h('div', { className: 'throw' }, c))), h('p', { style: { '--late': `${sec * 0.85}s` } }, label)); box.className = 'on'; sound('dice', sec, dice.length);
  cubes.forEach((c, i) => {                              // 投げ上げて、弾みながら出た目で止まる
    const at = (up, a, b) => `translateY(${up}px) rotateX(-60deg) rotateY(${i < (dice.length - 1) / 2 ? -26 : 26}deg) rotateX(${a}deg) rotateZ(${b}deg) ${UP[dice[i]]}`;
    c.style.transform = at(0, 0, 0);
    if (!calm) c.animate([{ transform: at(-190, -620 - i * 90, 500), easing: 'ease-in' }, { transform: at(0, -250, 210), offset: 0.46, easing: 'ease-out' }, { transform: at(-46, -90, 80), offset: 0.64, easing: 'ease-in' }, { transform: at(0, 0, 0), offset: 0.82, easing: 'ease-out' }, { transform: at(-9, 0, 0), offset: 0.91, easing: 'ease-in' }, { transform: at(0, 0, 0) }], { duration: sec * 1000 });
  });
  await wait((sec * 1000 + (speed < 1 ? 600 : 800)) / speed); box.className = '';       // 演出が「速い」でも、止まった目を読める長さだけ見せる
}

// ── カードの効果とゴールの演出。どの端末も同じ出来事を再生するので、全員の画面に出る
const brisk = () => (speed < 1 ? 0.6 : 1), hold = (ms) => wait(ms * brisk() / speed);   // 読ませる表示は、演出が「速い」でも6割の長さを残す
const isMe = (i) => mySeats().join() === String(i), chip = (i) => h('span', { className: 'chip', style: { '--c': game.s.players[i].color } }, isMe(i) ? 'あなた' : nameOf(i));
const plus = (v) => `＋${yen(v)}`;
const SET = { slow: '1〜3だけ', crawl: '1マスだけ', sleep: '1回休み', seal: 'カード不可', bill: '請求書＋1', swap: '手札交換', block: '通行止め', half: '半額', gold: '9割引', safe: 'マイナスよけ' };
// 出来事で変わった人: [席, 名前の欄に出す短い札, 良し悪し]。by はカードを使った人
function impact(e, by) {
  switch (e.k) {
    case 'set': return e.who.map((i) => [i, SET[e.card], words(e)[1]]);
    case 'fly': return by != null && e.p !== by ? [[e.p, '飛ばされた', 'bad']] : [];
    case 'shield': return [[e.p, '防いだ！', 'good']];
    case 'take': return [[e.from, 'カード−1', 'bad'], [e.p, 'カード＋1', 'good']];
    case 'lost': return [[e.p, `カード−${e.cards.length}`, 'bad']];
    case 'grab': return [[e.from, '物件−1', 'bad'], [e.p, '物件＋1', 'good']];
    case 'split': return game.s.players.map((_, i) => [i, `${yen(e.amount)}に`, '']);
    case 'purse': return [[e.q, '財布交換', 'bad'], [e.p, '財布交換', 'good']];
    case 'gamble': return [[e.p, e.amount ? plus(e.amount) : 'はずれ', e.amount ? 'good' : '']];
    case 'dup': return [[e.p, 'カード＋1', 'good']];
    case 'pack': return [[e.p, `カード＋${e.cards.length}`, 'good']];
    case 'arrive': case 'share': return [[e.p, plus(e.amount), 'good']];
    case 'join': return [[e.p, '仲間ができた', 'good']];
    case 'stray': return [[e.p, '仲間が帰った', 'bad']];
    case 'pestOn': case 'pestMove': case 'pestForm': return [[e.p, FORMS[e.form].name, 'bad']];
    default: return [];
  }
}
// 効果を受けた人が分かるように、名前の欄に札を出し、盤面の駒に輪を出す。札は次に画面を描き直すまで残る
function strike(hits) {
  for (const [i, text, tone] of hits) {
    const b = $('players').children[i]; if (!b) continue;
    b.querySelector('.tag')?.remove(); b.classList.remove('hit', 'glad'); void b.offsetWidth;
    b.append(h('em', { className: `tag${{ bad: ' lose', good: ' gain' }[tone] || ''}` }, text)); b.classList.add(tone === 'bad' ? 'hit' : 'glad');
    board.ping([i], { bad: GOAL, good: GO }[tone] || INK, 1500 * brisk());
  }
}
const SPOT = ['set', 'shield', 'take', 'lost', 'split', 'purse', 'gamble', 'dup', 'pack', 'share'];   // 受けた人の駒を映してから見せるもの
const spot = (who) => (who.length > 1 ? board.setStage(0) : board.focus(shown.at[who[0]]));
// 使ったカードを、使った人・内容・相手つきで大きく出す。そのあと、効果を受ける人の欄へ飛んでいく
async function showCard(e) {
  const c = CARDS[e.card], box = $('cast'), go = c.dice || c.needs === 'number', more = { number: () => `${e.to}マス進む`, city: () => `行き先：${BOARD[e.to].name}`, deed: () => `物件：${DEEDS[e.to].title}` }[c.needs]?.();
  const card = h('div', { className: `played${e.aim.some(isMe) ? ' me' : ''}`, style: { '--c': game.s.players[e.p].color } }, h('p', { className: 'by' }, chip(e.p), 'がカードを使った'), medal(e.card), h('b', { className: 'num' }, c.name), h('p', {}, c.text),
    more && h('p', { className: 'more' }, more), e.aim.length > 0 && h('p', { className: 'aim' }, '相手', e.aim.map(chip)));
  box.replaceChildren(card); box.className = 'on'; await hold(e.aim.length ? 2100 : go ? 1200 : 1600);
  if (!go && !still() && !document.hidden) {
    const a = card.getBoundingClientRect(), list = e.aim.length ? e.aim : [e.p];
    for (const [k, i] of list.entries()) {
      const b = $('players').children[i]?.getBoundingClientRect(), one = k ? box.appendChild(card.cloneNode(true)) : card; if (!b) continue;
      one.animate({ transform: ['none', `translate(${b.x + b.width / 2 - a.x - a.width / 2}px, ${b.y + b.height / 2 - a.y - a.height / 2}px) scale(.1)`], opacity: [1, 0.6] }, { duration: 340 * brisk(), easing: 'ease-in', fill: 'forwards' });
    }
    await hold(340);
  }
  box.className = ''; box.replaceChildren();
}
// 目的地に着いたときのお祝い。紙ふぶきは、着いた人の色・黄・白だけ
function confetti(box, color, late) {
  const w = box.clientWidth, y = box.clientHeight, k = brisk();
  for (let n = 0; n < 46; n++) {
    const left = n % 2, x = left ? -10 : w + 10, up = y * (0.35 + Math.random() * 0.6), far = (left ? 1 : -1) * w * (0.12 + Math.random() * 0.72), spin = 360 + Math.random() * 900, tilt = `rotate3d(${Math.random().toFixed(2)}, 1, ${Math.random().toFixed(2)}, `;
    const at = (dx, dy, a) => `translate(${x + dx}px, ${y * 0.96 - dy}px) ${tilt}${a}deg)`;
    const bit = h('i', { style: { background: [color, GO, '#fff'][n % 3], width: `${7 + n % 4 * 2}px`, height: `${10 + n % 3 * 3}px` } }); box.append(bit);
    bit.animate([{ transform: at(0, 0, 0), opacity: 1, easing: 'cubic-bezier(.1,.7,.4,1)' }, { transform: at(far, up, spin * 0.5), opacity: 1, offset: 0.36, easing: 'cubic-bezier(.4,0,.8,.6)' }, { transform: at(far * 1.25, -30, spin), opacity: 1 }], { duration: (1900 + Math.random() * 900) * k, delay: (late + Math.random() * 180) * k, fill: 'both' });
  }
}
async function party(e) {
  const box = $('party'), sum = h('b', { className: 'num' }, plus(e.amount)), flag = h('span', { className: 'mark' }), color = game.s.players[e.p].color; flag.innerHTML = FLAG;
  box.replaceChildren(h('div', { className: 'rays' }), h('div', { className: 'plate' }, h('p', {}, flag, '目的地に到着！'), h('b', { className: 'num' }, BOARD[e.at].name), h('p', {}, chip(e.p), 'が一番乗り'), sum, e.twice && h('p', {}, 'お祝い2倍券で2倍！'), e.ally && h('p', {}, `${ALLIES[e.ally].name}で1.5倍！`)));
  box.className = 'on'; board.focus(e.at); board.cheer(e.p, 1900 * brisk()); strike(impact(e));
  if (!still() && !document.hidden) {                    // 金額は、ファンファーレの最後の音に合わせて数え終わる
    confetti(box, color, 0); confetti(box, color, 1050); const unit = e.amount % 10000 ? 1000 : 10000;
    const t0 = performance.now(), count = (now) => { const k = Math.min(1, Math.max(0, (now - t0) / 1050)); sum.textContent = plus(Math.floor(e.amount * k / unit) * unit); if (k < 1) requestAnimationFrame(count); };
    requestAnimationFrame(count);
  }
  await hold(3700); box.className = ''; box.replaceChildren();
}
// 演出。終わってから画面全体を最新の局面に合わせる
async function play(g, ev) {
  $('panel').replaceChildren(h('p', { className: 'note' }, '進行中…')); board.setMarks(); leftSign(null); pad();
  const by = ev.find((e) => e.k === 'use')?.p, was = seasonNow;
  for (const e of ev) {
    if (game !== g) return;
    const w = note(e), hits = impact(e, by);
    if (e.k !== 'pest') cue(e, w);
    if (e.k === 'use' || e.k === 'arrive') { $('say').textContent = w[0]; await (e.k === 'use' ? showCard : party)(e); continue; }
    if (e.k === 'roll') { await showDice(e.dice, ...rollLabel(e)); continue; }
    // 自分で歩いた分は、もう画面の上で動かしてある
    if (e.k === 'move' && trail?.path.join() === e.path.join() && mySeats().includes(e.p)) { trail = null; moved(g, e.p, e.path.at(-1)); continue; }
    if (e.k === 'move') { board.focus(e.path[0], undefined, 250 * speed); await wait(260); strides(e.path, 230 * speed); await board.walk(e.p, e.path, 230 * speed); moved(g, e.p, e.path.at(-1)); continue; }
    if (e.k === 'fly') { board.focus(e.at); await wait(200); board.place(e.p, e.at); moved(g, e.p, e.at); strike(hits); await banner(...w, hits.length ? 1500 : 1000); continue; }
    if (e.k === 'pest') {
      if (e.dice) await showDice(e.dice, '合計 ', h('b', { className: 'num' }, sumOf(e.dice)));
      cue(e, w);
      await banner(...w, e.what === 'none' || e.what === 'calm' ? 1000 : 2000, e.who ? allyPic(e.who) : pestPic(e.form));
      if (e.what === 'back') { board.focus(e.path[0], undefined, 250 * speed); strides(e.path, 230 * speed); await board.walk(e.p, e.path, 230 * speed); moved(g, e.p, e.path.at(-1)); }
      continue;
    }
    if (e.k.startsWith('pest')) { strike(hits); await banner(...w, e.k === 'pestForm' ? 2200 : 1600, pestPic(e.form)); continue; }
    if (e.k === 'goal') { board.setGoal(e.at); shown.goal = e.at; gauge(); board.focus(e.at); await banner(...w, 1700); continue; }
    if (e.k === 'settle') { await settleSheet(e); continue; }
    if (SPOT.includes(e.k)) { board.setBlocks(g.s.blocks.map((b) => b.at)); spot(hits.map(([i]) => i)); await wait(300); }
    strike(hits);
    if (e.k === 'set' || e.k === 'shield') { await banner(...w, 1800 * brisk() / speed, e.who?.length && e.k === 'shield' ? allyPic(e.who) : medal(e.card || 'shield')); continue; }
    if (e.k === 'join' || e.k === 'stray' || e.k === 'ally') { board.setAllies(dens()); if (e.at != null) board.focus(e.at); await banner(...w, (e.k === 'join' ? 3000 : 1500) * brisk() / speed, allyPic(e.who)); continue; }
    if (w && w[0]) await banner(...w, { big: 1800, bad: 1500, good: 1100, '': 900 }[w[1]]);
  }
  if (game !== g) return;
  render(); if (by != null && g.s.turn === by) board.focus(shown.at[by]);     // 映していた相手から、手番の人へ戻る
  if (was !== seasonNow && g.s.step !== 'over') { seasonShow(); if (!mySeats().includes(g.s.turn) || g.s.players[g.s.turn].cpu) await hold(2500); }    // 自分の番なら、待たずに操作できる
}

// ── 目的地までのマス数。演出の間も駒の動きに合わせるため、いま画面に見せている位置と目的地で数える
let shown = { goal: 0, me: 0, title: '', at: [] };
const far = (i) => distancesFrom(shown.goal)[shown.at[i]];
function gauge() {
  const { goal, me, title } = shown;
  $('goal').replaceChildren(h('small', {}, title), h('b', {}, BOARD[goal].name), h('span', {}, 'まで', h('b', { className: 'num' }, far(me)), 'マス'));
  [...$('players').children].forEach((b, i) => { b.querySelector('.far b').textContent = far(i); });
}
function moved(g, i, at) { if (game === g) { shown.at[i] = at; gauge(); } }

// ── 仲間になるモンスター
const alliesOf = (i) => game.s.wild.filter((w) => w.by === i);
const dens = () => game.s.wild.map((w) => ({ at: w.at, who: w.who, color: w.by < 0 ? '' : game.s.players[w.by].color }));
const denCost = (at) => deedsAt[at].reduce((a, id) => a + DEEDS[id].price, 0);
const denNote = (w) => h('p', { className: 'haunt' }, allyPic(w.who), h('span', {}, h('b', {}, w.by < 0 ? `${ALLIES[w.who].name}のすみか` : `${ALLIES[w.who].name}は${nameOf(w.by)}の味方`), w.by < 0 ? `物件を全部持つと味方になる。${ALLIES[w.who].text}` : ALLIES[w.who].text));
const denList = () => h('div', { className: 'dens' }, game.s.wild.map((w) => h('button', { type: 'button', on: { click: () => { closeSheet(); board.focus(w.at); } } }, allyPic(w.who),
  h('span', {}, h('b', {}, ALLIES[w.who].name), h('span', {}, ALLIES[w.who].text), h('small', {}, `すみか：${BOARD[w.at].name}（${regionOf[w.at]}）`), h('small', {}, `物件${deedsAt[w.at].length}件、全部で${yen(denCost(w.at))}`), w.by >= 0 && h('small', {}, chip(w.by), 'の味方')))));
const intro = () => sheetUntil(30000, h('h2', {}, '今回のモンスター'), h('p', { className: 'note' }, 'すみかの駅の物件を全部持つと、味方になって助けてくれます。すみかと顔ぶれは、毎回変わります。'), denList(), btn('はじめる', closeSheet, 'main'));
function denSheet() { sheet(h('h2', {}, 'モンスター'), h('p', { className: 'note' }, 'すみかの駅の物件を全部持っている間、その人の味方になります。押すと、すみかを見られます。'), denList(), btn('閉じる', closeSheet, 'main')); }

// ── 季節の変わり目の知らせ。操作は止めない
let seasonNow = '';
const SEASON_NEWS = { spring: 'プラスとマイナスは、ふつうの金額', summer: 'プラスは2倍、マイナスは半分', autumn: 'プラスとマイナスは、ふつうの金額', winter: 'プラスは半分、マイナスは2倍' };
const FALL = { spring: ['#ffb3cd', '#ffd6e4', '#fff'], summer: ['#4fa75a', '#9ad474', '#ffe27a'], autumn: ['#d9623a', '#ee9049', '#f1c65c'], winter: ['#fff', '#fff', '#dcebf8'] };   // 花びら, 葉, もみじ, 雪
function seasonShow() {
  if (document.hidden) return;
  const box = $('drift'), name = seasonNow, [ground, ink] = SEASON_CHIP[name]; sound('season');
  const card = h('p', { className: 'news', style: { '--bg': ground, '--fg': ink } }, h('b', {}, SEASONS[name]), h('span', {}, SEASON_NEWS[name]));
  box.replaceChildren(card);
  if (!still()) for (let n = 0; n < 34; n++) {
    const size = 8 + n % 4 * 3, x = Math.random() * box.clientWidth, sway = 40 + Math.random() * 90, turn = 200 + Math.random() * 500, bit = h('i', { className: name, style: { '--c': FALL[name][n % 3], width: `${size}px`, height: `${size}px` } }); box.append(bit);
    bit.animate([0, 1, 2, 3, 4].map((k) => ({ transform: `translate(${x + (k % 2 ? sway : 0)}px, ${-20 + (box.clientHeight + 40) * k / 4}px) rotate(${turn * k / 4}deg)`, easing: 'ease-in-out' })), { duration: 2400 + Math.random() * 1400, delay: Math.random() * 700, fill: 'both' });
  }
  setTimeout(() => card.remove(), 2700); setTimeout(() => { if (box.firstChild && !box.querySelector('.news')) box.replaceChildren(); }, 4600);
}

// ── 表示
function render() {
  const { s } = game, season = seasonName(s.month), [ground, ink] = SEASON_CHIP[season];
  seasonNow = season;
  $('when').replaceChildren(h('span', { className: 'num' }, `${s.month}月`), h('span', { className: 'season', style: { '--bg': ground, '--fg': ink } }, SEASONS[season]), h('span', { className: 'year' }, `${s.year}年目`));
  const me = mySeats().includes(s.turn) ? s.turn : mySeats()[0] ?? s.turn;
const here = s.step === 'move' && trail?.key === trailKey() ? trail.path.at(-1) : null;
  shown = { goal: s.goal, me, title: `目的地${me === s.turn && mySeats().length ? '' : `（${nameOf(me)}から）`}`, at: s.players.map((q, i) => (i === s.turn ? here ?? q.at : q.at)) };
  $('players').replaceChildren(...s.players.map((p, i) => {
    const off = !game.local && !p.cpu && !snap.online.has(game.start.players[i].cid);
    const b = h('button', { type: 'button', className: `pl${i === s.turn ? ' turn' : ''}${off ? ' off' : ''}`, style: { '--c': p.color }, on: { click: () => playerSheet(i) } },
      h('b', {}, `${off ? '切断中 ' : ''}${p.name}`), h('span', { className: p.cash < 0 ? 'minus' : '' }, yen(p.cash), alliesOf(i).map((w) => allyPic(w.who))), farMark());
    if (s.pest?.on === i) b.append(pestPic(s.pest.form));
    const now = p.rest ? '休み' : p.pace ? '低速' : p.sealed ? '封印' : ''; if (now) b.append(h('em', { className: 'state' }, now));
    return b;
  }));
  gauge();
  board.setMonth(s.month);
  board.setGoal(s.goal);
  board.setOwners((id) => (deedsAt[id] && isMonopoly(s, id) ? s.players[s.owner[deedsAt[id][0]]].color : ''));
  board.setBlocks(s.blocks.map((b) => b.at)); board.setAllies(dens());
  board.sync(s, here);
  panel(); ring();
}
const wide = () => matchMedia('(min-width: 900px)').matches;
// 操作の欄をたたんで、盤面を広く見る。選ぶ物が多い場面（買い物など）では、たたまない
let folded = false;
function fold() {
  const can = !wide() && game.s.step !== 'over' && (!myTurn() || ['act', 'move'].includes(game.s.step)), b = $('fold');
  b.hidden = !can; b.textContent = folded ? '操作を出す' : '盤面を広く'; b.setAttribute('aria-expanded', !folded); $('game').classList.toggle('folded', folded && can);
}
$('fold').addEventListener('click', () => { folded = !folded; $('panel').scrollTop = 0; pad(); });
const pad = () => { fold(); const px = $('tools').offsetHeight + (wide() ? 0 : $('panel').offsetHeight); board.setPad(px); $('map').style.setProperty('--pad', px + 'px'); };

// 手札のカード。押すと説明が出る。why は今使えない理由
const cardButton = (c, n, why, click) => h('button', { type: 'button', className: `kard${why ? ' off' : ''}`, on: { click } }, medal(c), h('span', {}, h('b', {}, CARDS[c].name + (n > 1 ? ` ×${n}` : '')), (why || CARDS[c].passive) && h('small', {}, CARDS[c].passive ? '持つだけで効く' : why)));
const cardFace = (c) => h('div', { className: 'face-up' }, h('div', {}, medal(c), h('span', {}, h('small', {}, KINDS[CARDS[c].kind]), h('b', {}, CARDS[c].name))), h('p', {}, CARDS[c].text), CARDS[c].tip && h('p', { className: 'tip' }, h('b', {}, 'コツ'), CARDS[c].tip));
function panel() {
  const { s } = game, box = $('panel'), p = s.turn, me = s.players[p];
  if (stepping) return;
  board.setMarks(s.step === 'move' && trail?.key === trailKey() ? { path: trail.path } : {}); leftSign(null);
  const put = (...k) => { box.replaceChildren(...k.flat().filter(Boolean)); if (wide() && game.feed.length) box.append(h('div', { className: 'log' }, h('b', {}, 'これまでの出来事'), game.feed.slice(0, 30).map((t) => h('div', {}, t)))); pad(); };
  if (s.step === 'over') return put(btn('結果を見る', result, 'main'));
  if (!connected && !game.local) return put(h('h2', {}, '接続が切れました'), h('p', {}, '自動でつなぎ直しています。つながると続きから遊べます。'));
  const back = game.local ? null : mySeats().find((i) => s.players[i].cpu);
  const comeBack = back != null && btn('コンピューターから自分に戻す', () => send({ t: 'human', p: back }), 'main');
  if (!myTurn()) {
    if (sending) return put(h('p', { className: 'note' }, '送信中…'));
    if (busy && (game.local || me.cpu)) return put(h('p', { className: 'note' }, '進行中…'));
    const off = !snap?.online.has(game.start.players[p].cid), slow = Date.now() - since > 60000;
    return put(h('h2', {}, `${me.name}の番です`), h('p', { className: 'note' }, off ? '接続が切れています。戻るまで待つか、コンピューターに任せられます。' : { act: 'サイコロかカードを選んでいます', move: '行き先を選んでいます', city: `${BOARD[me.at].name}で物件を選んでいます`, shop: 'カード売り場にいます', steal: 'もらうカードを選んでいます' }[s.step]),
      comeBack, mySeats().length > 0 && (off || slow) && humans(s) > 1 && btn(`${me.name}の番をコンピューターに任せる`, () => send({ t: 'cpu', p })));
  }
  const who = game.local && mySeats().length > 1 ? `${me.name}の番` : 'あなたの番';
  if (s.step === 'act') {
    const kinds = Object.keys(CARDS).filter((c) => me.cards.includes(c)), status = STATUS(me), pest = s.pest?.on === p && s.pest;
    board.focus(me.at);
    return put(h('h2', {}, `${who}：${BOARD[me.at].name}`),
      pest && h('p', { className: 'haunt' }, pestPic(pest.form), h('span', {}, h('b', {}, `${FORMS[pest.form].name}が付いています`), pest.form === 'normal' ? 'ほかの人のマスを通るか、止まると、その人に移せます' : `もとの貧乏神に戻るまで、あと${pest.left}回`)),
      status.length > 0 && h('p', { className: 'note' }, status.join('／')),
      btn('サイコロを振る', () => send({ t: 'roll' }), 'main'),
      h('p', { className: 'note' }, !kinds.length ? 'カードは0枚。カードのマスに止まるか、カード売り場で手に入ります。' : s.used ? 'カードは1回の番に1枚まで。このままサイコロを振ってください。' : `カード ${me.cards.length}/${RULES.handMax}枚（1回の番に1枚使えます）`),
      kinds.length > 0 && h('div', { className: 'hand' }, kinds.map((c) => cardButton(c, me.cards.filter((x) => x === c).length, whyNot(s, p, c), () => useSheet(c)))));
  }
  if (s.step === 'steal') {
    const from = s.players[s.aim], kinds = Object.keys(CARDS).filter((c) => c !== 'bill' && from.cards.includes(c));
    return put(h('h2', {}, `${from.name}の手札から1枚もらう`), h('div', { className: 'hand' }, kinds.map((c) => cardButton(c, from.cards.filter((x) => x === c).length, '', () => sheet(cardFace(c), btn('このカードをもらう', () => { closeSheet(); send({ t: 'take', c }); }, 'main'), btn('ほかのカードを見る', closeSheet))))));
  }
  if (s.step === 'move') return movePanel(put, s, p);
  board.focus(me.at);
  if (s.step === 'city') return cityPanel(put, s, p, me);
  if (s.step === 'shop') {
    const go = (a) => send(a);
    return put(h('h2', {}, `${BOARD[me.at].name}のカード売り場`), h('p', { className: 'note' }, `所持金 ${yen(me.cash)}・カード ${me.cards.length}/${RULES.handMax}枚`),
      h('div', { className: 'goods' }, s.stock.map((c) => h('div', { className: 'good off' }, medal(c), h('b', {}, CARDS[c].name), (() => { const b = btn(`${yen(CARDS[c].price)}で買う`, () => go({ t: 'shopBuy', c })); b.disabled = me.cash < CARDS[c].price || me.cards.length >= RULES.handMax; return b; })(), h('small', {}, CARDS[c].text)))),
      me.cards.length > 0 && h('p', { className: 'note' }, '手持ちのカードを売る（定価の半額）'),
      me.cards.length > 0 && h('div', { className: 'btns' }, [...new Set(me.cards)].map((c) => btn(CARDS[c].price ? `${CARDS[c].name}を${yen(CARDS[c].price / 2)}で売る` : `${CARDS[c].name}を引き取ってもらう`, () => go({ t: 'shopSell', c })))),
      btn('売り場を出る', () => go({ t: 'end' }), 'main foot'));
  }
}
function cityPanel(put, s, p, me) {
  const picked = new Set(), ids = deedsAt[me.at];
  const total = h('p', {}), buy = btn('', () => send({ t: 'buy', ids: [...picked] }), 'main');
  const goods = h('div', { className: 'goods' }, ids.map((id) => {
    const d = DEEDS[id], owner = s.owner[id];
    const box = h('input', { type: 'checkbox', disabled: owner >= 0, on: { change: (e) => { if (e.target.checked) picked.add(id); else picked.delete(id); sum(); } } });
    return h('label', { className: `good${owner >= 0 ? ' off' : ''}` }, box, h('b', {}, d.title, farmTag(id)), h('span', { className: 'price' }, yen(d.price)),
      h('small', {}, owner >= 0 ? `${nameOf(owner)}の物件` : `収益率${d.rate}%・決算で${yen(Math.round(d.price * d.rate / 100))}`));
  }));
  function sum() {
    const cost = costOf(s, p, [...picked]), over = cost > me.cash;
    const mono = picked.size && ids.every((id) => picked.has(id) || s.owner[id] === p);
    total.textContent = `所持金 ${yen(me.cash)}${picked.size ? ` → 買ったあと ${yen(me.cash - cost)}` : ''}${over ? '（お金が足りません）' : mono ? '　独占で収益が2倍！' : ''}`;
    buy.disabled = !picked.size || over; buy.textContent = picked.size ? `${picked.size}件を${yen(cost)}で買う` : '買う物件を選んでください';
    pad();
  }
  put(h('h2', {}, `${BOARD[me.at].name}の物件`), me.sale > 0 && h('p', { className: 'note' }, `クーポン使用中：いちばん高い1件が${me.sale === 90 ? '9割引' : '半額'}になります`), s.wild.filter((w) => w.at === me.at).map(denNote), goods, total, h('div', { className: 'btns foot' }, btn('買わない', () => send({ t: 'end' })), buy));
  sum();
}

// ── 1マスずつ進む。歩いた道 trail は自分の画面だけで持ち、止まる駅を決めたときにまとめて送る
const ARROW = { up: '↑', down: '↓', left: '←', right: '→' };
const EFFECT = { city: '物件を買えます', plus: 'お金がもらえます', minus: 'お金を失います', card: 'カードを1枚もらえます', shop: 'カードを売り買いできます' };
const trailKey = () => `${game.id}/${game.s.count}/${game.s.steps}`;
const linesBetween = (a, b) => TRACKS.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a)).lines.map((l) => LINES[l]);
function movePanel(put, s, p) {
  const at = s.players[p].at;
  if (trail?.key !== trailKey()) { trail = { key: trailKey(), path: [at] }; board.focus(at); }
  const path = trail.path, here = path.at(-1), left = s.steps - (path.length - 1), dist = distancesFrom(s.goal);
  const { open, shut } = choices(s, p, path), ends = destinations(s, p, left, path);
  const back = btn('1マスもどる', stepBack); back.disabled = path.length < 2;
  leftSign(left);
  if (!left) {
    const moved = escorts(s, p, path), from = s.pest?.on, to = moved.at(-1)?.[1], boss = s.pest && FORMS[s.pest.form].name;
    board.setMarks({ path });
    return put(h('h2', {}, `${BOARD[here].name}に止まりますか？`), h('p', {}, kindDot(BOARD[here].kind), here === s.goal ? '目的地に到着！' : `${kindName(here)}。${EFFECT[BOARD[here].kind]}`),
      moved.length > 0 && to !== from && h('p', { className: 'haunt' }, pestPic(s.pest.form), h('span', {}, h('b', {}, to === p ? `${nameOf(from)}の${boss}を連れていきます` : from === p ? `${boss}が${nameOf(to)}に移ります` : `${nameOf(from)}の${boss}が、${nameOf(to)}に移ります`), to === p ? '付いている人のマスを通るか、止まると、自分に移ります。' : '')),
      h('div', { className: 'btns foot' }, back, btn('ここに止まる', stop, 'main')));
  }
  board.setMarks({ stops: [...ends.keys()], path, ways: open });
  const way = (id, no) => h('button', { type: 'button', disabled: !!no, on: { click: () => stepTo(id) } }, h('span', { className: 'arrow' }, ARROW[headingOf(here, id)]),
    h('span', {}, kindDot(BOARD[id].kind), BOARD[id].halt ? [BOARD[stationAhead(here, id)].name, h('span', { className: 'keep' }, '方面')] : BOARD[id].name, h('small', {}, no || [...linesBetween(here, id).map((l) => h('i', { style: { '--c': l[1] }, title: l[0] })), linesBetween(here, id)[0][0]])));
  put(h('h2', {}, path.length > 1 ? `${BOARD[here].name}から` : rolled && limit(rolled) > 0 ? `今は${s.steps}マスだけ進めます` : `${s.steps}マス進めます`),
    h('div', { className: 'ways' }, open.map((id) => way(id)), shut.map(([id, n]) => way(id, n ? `${n}マスで行き止まり` : '通行止め'))),
    h('div', { className: 'btns foot' }, back, btn(`止まれるマス（${ends.size}）`, () => endSheet(ends, dist))));
}
const canStep = () => game && game.s.step === 'move' && myTurn() && !stepping && trail?.key === trailKey();
async function walkOn(ids) {
  if (!canStep()) return;
  const g = game, t = trail; stepping = true; board.setMarks({ path: t.path });
  for (const id of ids) { const from = t.path.at(-1); t.path = [...t.path, id]; leftSign(g.s.steps - t.path.length + 1); moved(g, g.s.turn, id); sound('step', t.path.length - 2); await board.walk(g.s.turn, [from, id], 200 * speed); }
  stepping = false;
  if (game === g && trail === t) { board.sync(g.s, t.path.at(-1)); panel(); }
}
const stepTo = (id) => { if (canStep() && choices(game.s, game.s.turn, trail.path).open.includes(id)) walkOn([id]); };
async function stepBack() {
  if (!canStep() || trail.path.length < 2) return;
  const g = game, t = trail, here = t.path.at(-1), from = t.path.at(-2); stepping = true;
  t.path = t.path.slice(0, -1); board.setMarks({ path: t.path }); moved(g, g.s.turn, from); sound('back', t.path.length - 1);
  await board.walk(g.s.turn, [here, from], 140 * speed); stepping = false;
  if (game === g && trail === t) { board.sync(g.s, from); panel(); }
}
const stop = () => { if (canStep()) send({ t: 'move', path: trail.path }); };
function endSheet(ends, dist) {
  sheet(h('h2', {}, '止まれるマス'), h('p', { className: 'note' }, '目的地に近い順です（あと＝目的地までのマス数）。選ぶとそこまで進みます。止まる前なら、もどって選び直せます。'),
    h('div', { className: 'ends' }, [...ends.keys()].sort((a, b) => dist[a] - dist[b] || a - b).map((id) => h('button', { type: 'button', className: id === game.s.goal ? 'goal-end' : '', on: { click: () => { closeSheet(); goTo(id); } } },
      kindDot(BOARD[id].kind), BOARD[id].name, h('small', {}, id === game.s.goal ? '目的地に到着！' : [`${KIND[BOARD[id].kind]}・`, h('span', { className: 'keep' }, `あと${dist[id]}マス`), ends.get(id).on === game.s.turn && game.s.pest.on !== game.s.turn && h('span', { className: 'keep' }, '・貧乏神が付く')])))), btn('閉じる', closeSheet));
}
// 残りのマス数でちょうど止まれるマスなら、そこまで一気に進む
function goTo(id) {
  if (!canStep()) return false;
  const { s } = game, left = s.steps - trail.path.length + 1, end = left > 0 && destinations(s, s.turn, left, trail.path).get(id);
  if (!end) return false;
  walkOn(pathTo(end).slice(1)); return true;
}
function leftSign(n) { $('left').hidden = n == null; if (n != null) $('left').replaceChildren('あと', h('b', { className: 'num' }, n), 'マス', h('small', {}, `${game.s.steps}マス中`)); }
document.addEventListener('keydown', (e) => {
  if ($('sheet').open || $('game').hidden || !canStep() || e.ctrlKey || e.metaKey || e.altKey) return;
  const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key], here = trail.path.at(-1);
  if (dir) { const id = choices(game.s, game.s.turn, trail.path).open.find((x) => headingOf(here, x) === dir); e.preventDefault(); if (id != null) stepTo(id); } else if (e.key === 'Backspace') { e.preventDefault(); stepBack(); }
});

function onStation(id) {
  if (!game || stepping) return;
  if (canStep()) { if (choices(game.s, game.s.turn, trail.path).open.includes(id)) return stepTo(id); if (goTo(id)) return; }
  const st = BOARD[id], { s } = game;
  const mine = mySeats()[0] ?? s.turn;
  sheet(h('h2', {}, st.name), h('div', { className: 'lines' }, st.lines.map((l) => h('span', { style: { '--c': LINES[l][1] } }, LINES[l][0]))),
    h('p', {}, kindDot(st.kind), `${kindName(id)}・目的地まで${distancesFrom(s.goal)[id]}マス・${nameOf(mine)}から${distancesFrom(id)[s.players[mine].at]}マス`),
    blockedAt(s, id) >= 0 && h('p', {}, h('b', {}, '通行止め'), `：${nameOf(blockedAt(s, id))}の次の番まで、ほかの人は通れません`),
    s.wild.filter((w) => w.at === id).map(denNote),
    deedsAt[id] && h('div', { className: 'goods' }, deedsAt[id].map((d) => h('div', { className: 'good off' }, h('span', { className: 'dot', style: { '--c': s.owner[d] >= 0 ? s.players[s.owner[d]].color : '#fff', border: '1px solid #999' } }), h('b', {}, DEEDS[d].title, farmTag(d)), h('span', { className: 'price' }, yen(DEEDS[d].price)), h('small', {}, `収益率${DEEDS[d].rate}%${s.owner[d] >= 0 ? `・${nameOf(s.owner[d])}の物件` : '・持ち主なし'}`)))),
    btn('閉じる', closeSheet));
}
// 総資産・収益・物件は、自分の分だけいつでも見られる。ほかの人の分は、決算で発表されるときだけ
const own = (i) => { const mine = mySeats(); return game.s.step === 'over' || (mine.includes(i) && (mine.length < 2 || i === game.s.turn)); };
function playerSheet(i) {
  const { s } = game, p = s.players[i], mine = own(i), deeds = mine ? deedsOf(s, i) : [], farms = deeds.filter((d) => isFarm(s, d.id)).length, places = [...new Set(deeds.map((d) => d.at))], allies = alliesOf(i);
  sheet(h('h2', {}, p.name), s.pest?.on === i && h('p', { className: 'haunt' }, pestPic(s.pest.form), h('span', {}, h('b', {}, `${FORMS[s.pest.form].name}が付いています`), s.pest.form === 'normal' ? '' : `もとに戻るまで、あと${s.pest.left}回`)),
    h('p', {}, `所持金 ${yen(p.cash)}`, mine && [h('br'), `総資産 ${yen(assetsOf(s, i))}`, h('br'), `次の決算の収益 ${yen(incomeOf(s, i))}`], h('br'), `いる駅 ${BOARD[p.at].name}（目的地まで${goalDistance(s, i)}マス）`),
    !mine && h('p', { className: 'note' }, '総資産・収益・物件の数は、3月の決算で発表されます。'),
    h('h3', {}, `カード ${p.cards.length}枚`), mine ? h('p', {}, p.cards.map((c) => CARDS[c].name).join('、') || 'なし') : h('p', { className: 'note' }, '中身は本人だけが見られます'),
    STATUS(p).length > 0 && [h('h3', {}, 'いまの状態'), h('p', {}, STATUS(p).join('／'))],
    allies.length > 0 && [h('h3', {}, '味方のモンスター'), allies.map((w) => h('p', { className: 'haunt' }, allyPic(w.who), h('span', {}, h('b', {}, ALLIES[w.who].name), ALLIES[w.who].text)))].flat(),
    mine && [h('h3', {}, `物件 ${deeds.length}件`), deeds.length ? h('ul', {}, places.map((at) => h('li', {}, h('b', {}, BOARD[at].name + (isMonopoly(s, at) ? '（独占）' : '')), `：${deeds.filter((d) => d.at === at).map((d) => d.title).join('、')}`))) : h('p', {}, 'なし'), farms > 0 && h('p', { className: 'note' }, `うち畑などの${farms}件は、貧乏神にも借金にも取られません。`)],
    h('div', { className: 'btns' }, btn('いる駅を見る', () => { closeSheet(); board.focus(p.at); }), btn('閉じる', closeSheet)));
}
function useSheet(c) {
  const { s } = game, p = s.turn, me = s.players[p], card = CARDS[c], why = whyNot(s, p, c), go = (to) => { closeSheet(); send({ t: 'card', c, ...(to == null ? {} : { to }) }); };
  const pickOne = (title, list) => [h('h3', {}, title), h('div', { className: 'ends' }, list)], row = (to, name, info, off) => h('button', { type: 'button', disabled: !!off, on: { click: () => go(to) } }, name, h('small', {}, info));
  const choice = !why && {
    number: () => [h('h3', {}, '進む数を選ぶ'), h('div', { className: 'btns six' }, [1, 2, 3, 4, 5, 6].map((n) => btn(String(n), () => go(n))))],
    player: () => pickOne('相手を選ぶ', s.players.map((q, i) => i !== p && row(i, h('b', { style: { color: q.color } }, q.name), `${BOARD[q.at].name}・目的地まで${goalDistance(s, i)}マス・カード${q.cards.length}枚・${yen(q.cash)}`, !targetable(s, p, c, i)))),
    city: () => pickOne('行き先を選ぶ', offers(s).map((id) => row(id, h('b', {}, BOARD[id].name), `目的地まで${distancesFrom(s.goal)[id]}マス・空き物件${deedsAt[id].filter((d) => s.owner[d] < 0).length}件`))),
    deed: () => pickOne('買い取る物件を選ぶ', grabbable(s, p).map((id) => row(id, h('b', {}, DEEDS[id].title), `${nameOf(s.owner[id])}の物件・${yen(grabCost(id))}・収益率${DEEDS[id].rate}%`, grabCost(id) > me.cash))),
    own: () => pickOne('ふやすカードを選ぶ', [...new Set(me.cards)].filter((x) => x !== 'dup' && x !== 'bill').map((x) => cardButton(x, 1, '', () => go(x)))),
  }[card.needs]?.();
  const lose = c !== 'bill' && s.step === 'act' && btn('捨てる', (e) => { if (e.currentTarget.dataset.sure) { closeSheet(); send({ t: 'drop', c }); } else { e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = '本当に捨てる'; } });
  sheet(cardFace(c), why ? h('p', { className: 'note' }, why) : choice || btn('このカードを使う', () => go(), 'main'), h('div', { className: 'btns' }, lose, btn('とじる', closeSheet)));
}
function showCards() {
  sheet(h('h2', {}, 'カード図鑑'), h('p', { className: 'note' }, `全${Object.keys(CARDS).length}種類。カード駅でもらうか、カード売り場で買えます。`),
    Object.entries(KINDS).map(([k, name]) => [h('h3', {}, name), Object.keys(CARDS).filter((c) => CARDS[c].kind === k).map((c) => h('div', { className: 'book' }, cardFace(c), h('small', {}, CARDS[c].price ? `売り場での値段 ${yen(CARDS[c].price)}` : '売り場には並びません')))]).flat(2), btn('とじる', closeSheet, 'main'));
}

function rankList(order, values, extra) {
  const max = Math.max(1, ...values);
  return h('div', { className: 'rank' }, order.map((p, k) => h('div', { style: { '--c': game.s.players[p].color, '--w': `${Math.max(0, values[p] / max * 100)}%` } }, h('span', { className: 'num' }, k + 1), h('b', {}, nameOf(p)), h('b', {}, yen(values[p])), h('div', { className: 'bar' }), extra && h('small', {}, extra(p)))));
}
// 閉じるまで（長くても ms まで）待つ小窓
const sheetUntil = (ms, ...kids) => new Promise((done) => {
  const box = $('sheet'), timer = setTimeout(() => box.close(), ms);
  box.addEventListener('close', () => { clearTimeout(timer); done(); }, { once: true });
  sheet(...kids);
});
function settleSheet(e) {
  sound('settle');
  return sheetUntil(20000, h('h2', {}, `${e.year}年目の決算`), h('p', { className: 'note' }, '所持金と物件の合計で順位が決まります。全員の成績が見られるのは、この決算のときだけです。'), rankList(e.order, e.assets, (p) => `物件 ${e.count[p]}件・収益 ${yen(e.income[p])}`), btn('つぎへ', closeSheet, 'main'));
}
// 旅の表彰。1回もなければ出さない
const AWARDS = [['goals', '目的地に いちばん着いた人', '回'], ['haunted', '貧乏神と いちばん長くいた人', 'か月'], ['used', 'カードを いちばん使った人', '枚']];
const awards = () => AWARDS.map(([k, title, unit]) => { const all = game.s.players.map((q) => q[k]), top = Math.max(...all); return { title, value: `${top}${unit}`, who: all.flatMap((v, i) => (v === top ? [i] : [])), top }; }).filter((a) => a.top > 0);
function result() {
  const { s } = game, order = ranking(s), total = s.players.map((_, i) => assetsOf(s, i));
  if (game.local) store.set('local', null);
  sheet(h('h2', {}, `優勝は${nameOf(order[0])}！`), rankList(order, total, (p) => `物件 ${deedsOf(s, p).length}件・所持金 ${yen(s.players[p].cash)}`),
    s.history.length > 1 && [h('h3', {}, '総資産のうつりかわり'), chart(s.history, s.players)],
    h('div', { className: 'awards' }, awards().map((a) => h('p', {}, h('small', {}, a.title), h('span', {}, a.who.map(chip)), h('b', { className: 'num' }, a.value)))),
    game.local ? btn('もう一度遊ぶ', () => { closeSheet(); game = null; soloSetup(); }, 'main') : mySeats().length > 0 && btn('同じ部屋でもう一度', () => room.backToLobby(snap.info.game).catch((e) => fail(why(e))), 'main'),
    h('div', { className: 'btns' }, btn('エンディング', async () => { closeSheet(); const g = game; await finale(); if (game === g) result(); }), btn('盤面を見る', closeSheet), btn('ホームへ', goHome)));
}
const finale = () => { const { s } = game, best = ranking(s)[0]; return ending($('ending'), { years: s.years, players: s.players, allies: s.wild, awards: awards(), best, total: assetsOf(s, best), chip, cheer: (box, color) => confetti(box, color, 0) }); };

function showHelp() {
  sheet(h('h2', {}, '遊び方'),
    h('ul', {}, ['サイコロは上を向いた面が出た目です。その数だけ、矢印かマスを押して1マスずつ進みます。乗り換えは自由で、止まる前なら「1マスもどる」でやり直せます。', '出た目はちょうど使い切ります。突き当たりで折り返すことはできないので、マスが余る行き止まりの向きには進めません。', '盤面は「−」と「＋」で、全体・広域・周辺・標準・拡大の5段階に切り替わります。まん中を押すと段階を選べます。「盤面を広く」を押すと操作の欄が小さくなります。', '音楽と効果音は「その他」で別々に切れます。スマホがマナーモードだと鳴らないことがあります。', 'パソコンでは矢印キーで進み、Backspace でもどれます。',
      '目的地に一番乗りすると到着金がもらえ、次の目的地が決まります。名前の欄の赤い旗の数字は、それぞれの目的地までのマス数です。', '駅と駅の間が長い所には、駅ではないマスもあり、ここも1マスと数えます。', '物件の駅（駅舎のあるマス）に止まると物件を買えます。毎年3月の決算で収益が入り、1駅の物件を全部持つと収益が2倍になります。', '畑・果樹園・農園の物件（「なくならない」の印）は、貧乏神にも、マイナスなどの借金にも取られません。',
      '灰色の点線は、渡し船・バス・徒歩で行ける道です。線路と同じように1マスずつ進めます。', 'ほかの人の総資産・収益・物件の数は、毎年3月の決算のときだけ発表されます。', '最後の決算で、所持金と物件の合計がいちばん多い人の勝ちです。長さは1年から20年まで選べます。'].map((t) => h('li', {}, t))),
    h('h3', {}, 'マスの種類'), h('ul', {}, [['plus', 'お金がもらえる。夏は2倍、冬は半分'], ['minus', 'お金を失う。夏は半分、冬は2倍'], ['card', 'カードを1枚もらえる'], ['shop', 'カードを売り買いできる'], ['city', '物件を買える。目的地にもなる']].map(([k, t]) => h('li', {}, kindDot(k), h('b', {}, KIND[k]), `：${t}`))),
    h('h3', {}, 'カード'), h('p', {}, `はじめは0枚。カードのマスに止まるか、カード売り場で買って集めます。手札は${RULES.handMax}枚まで。1回の番に1枚使えます。「進む」カードはサイコロの代わりに、それ以外は使ったあとにサイコロを振れます。毎月のように使って、目的地へ急ぐのが勝つコツです。`), btn('カード図鑑を見る', showCards),
    h('h3', {}, '貧乏神'), h('p', { className: 'haunt' }, pestPic('normal'), h('span', {}, 'だれかが目的地に着くと、いちばん遠い人に付き、番の終わりに悪さを1つします。付いている人のマスをほかの人が通るか、止まると、その人が連れていきます。付いている人が、ほかの人のマスを通っても移ります。居座ると、別の姿に変身します。')),
    h('ul', { className: 'forms' }, [['chibi', 'おこづかいを少しねだるだけ。カードを拾ってくることもある'], ['big', '億単位のお金、物件、手札をまとめて失う。請求書を押し付けることも'], ['storm', `${RULES.stormReach}マス以内の物件を、だれの物でも3件まで吹き飛ばす。首位の物件の近くへ運ぶと逆転のチャンス`]].map(([f, t]) => h('li', { className: 'haunt' }, pestPic(f), h('span', {}, h('b', {}, FORMS[f].name), t)))),
    h('h3', {}, 'モンスター'), h('p', {}, `毎回、8体のうち${RULES.wild}体が、別々の駅にすみつきます。その駅の物件を全部持つと味方になり、独占がくずれると帰ります。`),
    h('ul', { className: 'forms' }, Object.entries(ALLIES).map(([k, a]) => h('li', { className: 'haunt' }, allyPic(k), h('span', {}, h('b', {}, a.name), a.text)))),
    btn('閉じる', closeSheet, 'main'));
}
$('menu').addEventListener('click', () => {
  const url = room && `${location.origin}${location.pathname}?room=${room.code}`;
  const free = !game.local && !mySeats().length ? game.start.players.map((p, i) => !p.cpu && btn(`${p.name}の席で続ける`, () => { closeSheet(); room.takeSeat(i).catch((e) => fail(why(e))); })).filter(Boolean) : [];
  sheet(h('h2', {}, 'メニュー'), room && h('p', {}, '部屋番号 ', h('b', { className: 'num' }, room.code)), free.length > 0 && [h('p', { className: 'note' }, '観戦中です。別の端末から続きを遊ぶときは、自分の席を選んでください。'), h('div', { className: 'btns' }, free)],
    h('div', { className: 'btns' }, btn(speed < 1 ? '演出：速い' : '演出：ふつう', (e) => { speed = speed < 1 ? 1 : 0.4; store.set('fast', speed < 1); e.currentTarget.textContent = speed < 1 ? '演出：速い' : '演出：ふつう'; }), soundButton('music', '音楽'), soundButton('fx', '効果音'), btn('遊び方', showHelp), btn('カード図鑑', showCards), btn('モンスター', denSheet), btn(flatView() ? '盤面：平面（かるい）' : '盤面：立体', () => { closeSheet(); switchView(); }),
      url && btn('招待リンクをコピー', async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(url); b.textContent = 'コピーしました'; } catch { b.textContent = url; } }), btn('ホームへ', goHome)),
    h('p', { className: 'note' }, game.local ? '途中の対戦はこの端末に保存され、ホームから続きを遊べます。' : 'ホームへ戻っても、同じリンクを開けば続きから遊べます。'),
    h('h3', {}, 'これまでの出来事'), h('div', { className: 'log' }, game.feed.map((t) => h('div', {}, t))), btn('閉じる', closeSheet));
});
$('goal').addEventListener('click', () => board?.focus(game.s.goal));
$('see-goal').addEventListener('click', () => board?.focus(game.s.goal));
$('see-me').addEventListener('click', () => board?.focus(trail?.key === trailKey() ? trail.path.at(-1) : game.s.players[game.s.turn].at));
// 拡大の段階。−と＋で1段ずつ、まん中を押すと一覧から選べる
const openStages = (on) => { $('stages').hidden = !on; $('stage').setAttribute('aria-expanded', on); };
function onStage(i) {
  $('stage').replaceChildren(h('b', {}, STAGES[i]), h('span', { className: 'dots', 'aria-hidden': 'true' }, STAGES.map((_, n) => h('i', { className: n <= i ? 'on' : '' }))));
  $('stage').setAttribute('aria-label', `いまの段階は${STAGES[i]}。押すと選べます`); $('zoom-out').disabled = i === 0; $('zoom-in').disabled = i === STAGES.length - 1;
  $('stages').replaceChildren(...STAGES.map((name, n) => { const b = btn(name, () => { openStages(false); board.setStage(n); }); b.setAttribute('aria-pressed', n === i); return b; }));
}
$('stage').addEventListener('click', () => openStages($('stages').hidden));
$('zoom-in').addEventListener('click', () => board?.zoom(1));
$('zoom-out').addEventListener('click', () => board?.zoom(-1));
$('map').addEventListener('pointerdown', () => openStages(false));
setInterval(() => { if (game && !busy && !myTurn() && !$('game').hidden && game.s.step !== 'over') panel(); }, 5000);

// 対戦中に再読み込みしても、そのまま席に戻る
if (invite && store.get('last') === invite && store.get('name')) enter(invite, false);
