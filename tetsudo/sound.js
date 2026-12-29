// sound.js — 音楽と効果音。音色はすべて計算で作り、音声ファイルは使わない。曲は tune.js。
import { BAR, SONG } from './tune.js';

// ── 音色。高さ m（MIDI番号）の波形を、1秒 R 個の数値で返す。[波形, 再生の速さの補正]
const RATE = 32000, hz = (m) => 440 * 2 ** ((m - 69) / 12), TAU = Math.PI * 2;
const noise = (() => { let x = 20240401; return () => { x = Math.imul(x ^ (x >>> 15), 2246822507) + 0x9e3779b9 | 0; return ((x ^ (x >>> 13)) >>> 0) / 2147483648 - 1; }; })();
const wave = (R, sec, f) => { const a = new Float32Array(Math.floor(R * sec)); for (let i = 0; i < a.length; i++) a[i] = f(i / R, i); return a; };
const tones = (parts) => (R, m) => [wave(R, parts.sec, (t) => { let v = 0; for (const [k, amp, fall] of parts) if (hz(m) * k < R * 0.45) v += amp * Math.exp(-t * fall) * Math.sin(TAU * hz(m) * k * t); return v * Math.min(1, t / 0.002) * Math.min(1, (parts.sec - t) / 0.05); }), 1];
// 息や弓で鳴らし続ける音。倍音の強さ、立ち上がりの秒、ゆれの深さ、息の音の強さ
const held = (sec, harmonics, rise, shake, breath) => (R, m) => {
  let phase = 0, low = 0;
  return [wave(R, sec, (t) => { phase += TAU * hz(m) * (1 + shake * Math.min(1, t * 4) * Math.sin(TAU * 5.4 * t)) / R; low += (noise() - low) * 0.25; let v = low * breath; harmonics.forEach((a, i) => { if (hz(m) * (i + 1) < R * 0.45) v += a * Math.sin(phase * (i + 1)); }); return v * Math.min(1, t / rise) * Math.min(1, (sec - t) / 0.05); }), 1];
};
// 雑音から作る打楽器。長さ、減り方、高い音だけを残す度合い（0〜1）
const hiss = (sec, fall, thin) => (R) => { let last = 0; return [wave(R, sec, (t) => { const n = noise(), v = n - last * thin; last = n; return v * 0.6 * Math.exp(-t * fall) * Math.min(1, t / 0.001); }), 1]; };
const VOICE = {
  pluck(R, m) {                                          // 弦をはじく音（弦の長さぶんの雑音を、ならしながら回す）
    const n = Math.round(R / hz(m) + 0.5), line = new Float32Array(n); let mean = 0;
    for (let i = 0; i < n; i++) mean += line[i] = noise(); for (let i = 0; i < n; i++) line[i] -= mean / n;
    for (let i = n - 1; i > 0; i--) line[i] = (line[i] + line[i - 1]) / 2;
    const top = line.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    return [wave(R, 0.75, (t, i) => { const a = i % n, v = line[a]; line[a] = (v + line[(a + 1) % n]) * 0.4965; return v / top * Math.min(1, (0.75 - t) / 0.1); }), hz(m) * (n - 0.5) / R];
  },
  bell: tones(Object.assign([[1, 0.6, 4.5], [2.76, 0.26, 8], [5.4, 0.15, 14], [2, 0.08, 7]], { sec: 1.2 })),
  block: tones(Object.assign([[1, 0.8, 45], [2.6, 0.3, 70]], { sec: 0.12 })),
  bass: held(1, [0.62, 0.34, 0.2, 0.1, 0.05], 0.012, 0, 0.02),
  whistle: held(2, [0.8, 0.05, 0.02], 0.035, 0.007, 0.1),
  reed: held(2, [0.6, 0.1, 0.22, 0.03, 0.07], 0.03, 0.003, 0.09),
  horn: held(3, [0.34, 0.3, 0.24, 0.17, 0.12, 0.08, 0.05], 0.022, 0.004, 0.02),
  kick: (R) => { let p = 0; return [wave(R, 0.2, (t) => { p += TAU * (52 + 95 * Math.exp(-t * 38)) / R; return Math.sin(p) * Math.exp(-t * 17) * Math.min(1, t / 0.002); }), 1]; },
  knock: (R) => { let p = 0, low = 0; return [wave(R, 0.09, (t) => { p += TAU * (210 + 260 * Math.exp(-t * 90)) / R; low += (noise() - low) * 0.5; return (Math.sin(p) * 0.6 + low * 0.6) * Math.exp(-t * 48); }), 1]; },
  shaker: hiss(0.07, 60, 0.95), brush: hiss(0.16, 28, 0.6), tamb: (R) => { const [a] = hiss(0.22, 18, 1)(R); return [a.map((v, i) => v * 0.6 + 0.12 * Math.exp(-i / R * 16) * (Math.sin(i / R * TAU * 7300) + Math.sin(i / R * TAU * 9100))), 1]; },
  clap: (R) => { let low = 0, high = 0; return [wave(R, 0.16, (t) => { const n = noise(); low += (n - low) * 0.32; high += (low - high) * 0.08; const near = [0, 0.011, 0.021].reduce((v, s) => (t >= s ? Math.exp(-(t - s) * (s > 0.02 ? 30 : 160)) : v), 0); return (low - high) * near * 1.6; }), 1]; },
  whoosh: (R) => { let low = 0; return [wave(R, 0.6, (t) => { const x = t / 0.6, k = 0.03 + 0.35 * Math.sin(Math.PI * x) ** 2; low += (noise() - low) * k; return low * Math.sin(Math.PI * x) * 0.9; }), 1]; },
  rumble: (R) => { let low = 0, p = 0; return [wave(R, 1.6, (t) => { low += (noise() - low) * 0.012; p += TAU * (62 - t * 12) / R; return (low * 5 + Math.sin(p) * 0.4 + Math.sin(p * 2) * 0.2) * Math.min(1, t / 0.03) * Math.exp(-t * 1.9) * Math.min(1, (1.6 - t) / 0.1); }), 1]; },
};

// 音色は半音3つごとに1つだけ作って使い回し、間の高さは再生の速さで出す（スマホの負担を減らす）
const samples = new Map();
const sample = (name, near) => { const key = name + near; if (!samples.has(key)) samples.set(key, VOICE[name](RATE, near)); return samples.get(key); };
// 画面が止まらないよう、手の空いたときに1つずつ先に作っておく
export function prepare() {
  const need = [...new Map([...SONG.flat(), ...Object.values(FX).flatMap((f) => f(1, 1))].map(([, name, m]) => [name + Math.round(m / 3) * 3, [name, Math.round(m / 3) * 3]])).values()];
  const idle = globalThis.requestIdleCallback || ((f) => setTimeout(f, 60));
  const go = () => { const x = need.shift(); if (x) { sample(...x); idle(go); } }; idle(go);
}

// ── 効果音。1つの音は [始まりの秒, 楽器, 高さ, 強さ, 長さの秒]。曲と同じハ長調に寄せて、重なっても濁らないようにする
const run = (voice, notes, gap, vol, len = 0) => notes.flatMap((n, i) => [n].flat().map((m) => [i * gap, voice, m, vol, len]));
const later = (sec, list) => list.map(([t, ...x]) => [t + sec, ...x]);
const crowd = (from, sec, many) => Array.from({ length: many }, (_, i) => [from + (i / many) * sec + Math.abs(noise()) * 0.05, 'clap', 0, 0.1 + 0.12 * Math.abs(noise()) * Math.sin(Math.PI * (i + 1) / (many + 1)), 0]);
const STAIRS = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96], stair = (i) => STAIRS[Math.min(i, STAIRS.length - 1)];
const FX = {
  tap: () => [[0, 'block', 88, 0.2, 0]],
  start: () => [...[79, 83, 86].flatMap((m) => [[0, 'reed', m, 0.2, 0.13], [0.2, 'reed', m, 0.22, 0.55]]), [0, 'whoosh', 0, 0.2, 0]],              // 発車の「ポッポー」
  turn: () => run('bell', [79, 84], 0.16, 0.5),
  // サイコロ。sec は投げてから止まるまで。弾むところ（board の動きと同じ位置）で鳴らす
  dice: (sec, n = 1) => [...[0, 0.08, 0.16, 0.24, 0.32, 0.4].map((k) => [k * sec, 'knock', 0, 0.16, 0]), ...[[0.46, 0.55], [0.82, 0.4], [1, 0.26]].flatMap(([k, v]) => Array.from({ length: Math.min(n, 3) }, (_, i) => [k * sec + i * 0.028, 'knock', 0, v, 0])), ...later(sec + 0.06, run('bell', [84, 91], 0.07, 0.34))],
  step: (i = 0) => [[0, 'pluck', stair(i), 0.5, 0], [0, 'block', 76, 0.16, 0]],
  walk: (many, gap) => Array.from({ length: many }, (_, i) => later(i * gap, FX.step(i))).flat(),
  back: (i = 0) => [[0, 'pluck', stair(i) - 12, 0.45, 0], [0, 'block', 69, 0.14, 0]],
  plus: () => [...run('bell', [88, 91, 96], 0.07, 0.42), [0.2, 'tamb', 0, 0.3, 0], [0.3, 'tamb', 0, 0.2, 0]],
  minus: () => [...run('horn', [64, 63, 62], 0.17, 0.4, 0.13), [0.51, 'horn', 61, 0.42, 0.5]],
  card: () => run('bell', [79, 84, 88, 91, 96], 0.055, 0.34),
  use: () => [[0, 'whoosh', 0, 0.4, 0], ...later(0.22, run('bell', [84, 88, 95], 0.06, 0.34))],
  buy: () => [[0, 'block', 81, 0.4, 0], [0.07, 'block', 76, 0.4, 0], [0.16, 'bell', 91, 0.5, 0], [0.16, 'tamb', 0, 0.34, 0], [0.24, 'bell', 96, 0.36, 0]],
  mono: () => [...run('horn', [[67, 64], [67, 64], [67, 64]], 0.12, 0.17, 0.09), ...[72, 76, 79].map((m) => [0.36, 'horn', m, 0.17, 0.7]), ...later(0.36, run('bell', [84, 88, 91, 96], 0.07, 0.34)), ...crowd(0.45, 0.9, 14)],
  arrive: () => [...run('horn', [[67, 72], [72, 76], [76, 79]], 0.15, 0.17, 0.12), ...[72, 76, 79].map((m) => [0.45, 'horn', m, 0.17, 0.26]), ...[74, 77, 81].map((m) => [0.75, 'horn', m, 0.17, 0.26]), ...[76, 79, 84].map((m) => [1.05, 'horn', m, 0.19, 1.1]), ...[0, 0.45, 0.75, 1.05].map((t) => [t, 'kick', 0, 0.6, 0]), ...later(1.05, run('bell', [84, 88, 91, 96, 100], 0.07, 0.34)), ...crowd(1.1, 1.7, 40)],
  join: () => [...run('reed', [72, 76, 79, 84], 0.1, 0.2, 0.09), ...[76, 79, 84].map((m) => [0.45, 'reed', m, 0.18, 0.6]), ...later(0.45, run('bell', [88, 91, 96, 100], 0.07, 0.36)), [0.45, 'tamb', 0, 0.4, 0]],   // モンスターが仲間になる
  season: () => run('bell', [76, 83, 88, 95], 0.13, 0.3),
  goal: () => run('bell', [72, 76, 79, 84], 0.2, 0.5),
  good: () => run('bell', [84, 88], 0.09, 0.4),
  bad: () => run('horn', [57, 52], 0.18, 0.42, 0.16),
  pest: () => [...[50, 53, 56].map((m) => [0, 'horn', m, 0.2, 0.16]), ...[49, 52, 55].map((m) => [0.26, 'horn', m, 0.22, 0.9]), [0.26, 'rumble', 0, 0.45, 0]],
  pestBig: () => [[0, 'rumble', 0, 0.7, 0], ...run('horn', [[50, 56], [51, 57], [52, 58]], 0.22, 0.2, 0.2), ...[45, 51, 54, 57].map((m) => [0.7, 'horn', m, 0.2, 1.2]), [0.7, 'rumble', 0, 0.8, 0]],
  storm: () => [[0, 'whoosh', 0, 0.7, 0], [0.4, 'whoosh', 0, 0.8, 0], [0.8, 'whoosh', 0, 0.6, 0], [0.1, 'rumble', 0, 0.7, 0], ...run('horn', [55, 52, 49], 0.24, 0.3, 0.2)],
  nap: () => run('whistle', [76, 72], 0.3, 0.3, 0.26),
  fly: () => [[0, 'whoosh', 0, 0.6, 0], ...[69, 73, 76].map((m) => [0.12, 'reed', m, 0.17, 0.4])],
  settle: () => [...Array.from({ length: 14 }, (_, i) => [i * 0.05, 'brush', 0, 0.1 + i * 0.018, 0]), ...[72, 76, 79].map((m) => [0.75, 'horn', m, 0.18, 0.14]), ...[72, 77, 81].map((m) => [0.95, 'horn', m, 0.18, 0.14]), ...[76, 79, 84].map((m) => [1.15, 'horn', m, 0.19, 0.9]), [0.75, 'kick', 0, 0.6, 0], [1.15, 'kick', 0, 0.6, 0]],
  over: () => [...FX.arrive(), ...later(2.3, [...[72, 77, 81].map((m) => [0, 'horn', m, 0.17, 0.28]), ...[74, 79, 83].map((m) => [0.32, 'horn', m, 0.17, 0.28]), ...[76, 79, 84].map((m) => [0.64, 'horn', m, 0.2, 1.7]), ...later(0.64, run('bell', [84, 88, 91, 96, 100, 103], 0.08, 0.36)), ...crowd(0.6, 2.6, 60)])],
};
const HUSH = { arrive: 2.8, over: 5.4, settle: 2.1, pest: 1.2, pestBig: 2, mono: 1.2, join: 1.4, start: 0.8 };   // 鳴る間、曲を小さくする秒数
export const FX_NAMES = Object.keys(FX);

// ── 鳴らす。ctx は画面用でも、書き出し用（OfflineAudioContext）でもよい
const PAN = { pluck: -0.28, bell: 0.2, reed: -0.12, shaker: 0.4, tamb: 0.4, block: 0.3, brush: -0.1 };
export function createDesk(ctx) {
  const made = new Map(), out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.release.value = 0.18; out.connect(ctx.destination);
  const fx = ctx.createGain(); fx.gain.value = 0.62; fx.connect(out);
  const voice = (name, m) => {
    const near = Math.round(m / 3) * 3, key = name + near, [data, tune] = sample(name, near);
    if (!made.has(key)) { const b = ctx.createBuffer(1, data.length, RATE); b.copyToChannel(data, 0); made.set(key, b); }
    return [made.get(key), tune * 2 ** ((m - near) / 12)];
  };
  function hit(to, at, [t, name, m, vol, len]) {
    const src = ctx.createBufferSource(), g = ctx.createGain(), from = at + t; [src.buffer, src.playbackRate.value] = voice(name, m);
    g.gain.setValueAtTime(vol, from); if (len) { g.gain.setValueAtTime(vol, from + len); g.gain.linearRampToValueAtTime(0, from + len + 0.05); }
    src.connect(g).connect(to(name)); src.start(from); if (len) src.stop(from + len + 0.06);
  }
  // 曲の出口。楽器ごとに左右へ振り、部屋の響きを少し足す
  function stage() {
    const all = ctx.createGain(), hush = ctx.createGain(), hall = ctx.createConvolver(), wet = ctx.createGain(), n = Math.floor(ctx.sampleRate * 0.7), echo = ctx.createBuffer(2, n, ctx.sampleRate), pans = {};
    for (let c = 0; c < 2; c++) { const d = echo.getChannelData(c); for (let i = 0; i < n; i++) d[i] = noise() * Math.exp(-7 * i / n); }
    hall.buffer = echo; wet.gain.value = 0.16; all.gain.value = 0.34; all.connect(hush).connect(out);
    const to = (name) => pans[name] ??= (() => { const p = ctx.createStereoPanner(); p.pan.value = PAN[name] || 0; p.connect(all); if (!['kick', 'bass'].includes(name)) p.connect(wet); return p; })(); wet.connect(hall).connect(all);
    return { all, to, hush };
  }
  return { hit, stage, fx: (name, at, args = []) => FX[name](...args).forEach((x) => hit(() => fx, at, x)) };
}

let ctx = null, desk = null, band = null, timer = 0, bar = 0, next = 0;
export const on = { music: true, fx: true };
const live = () => ctx?.state === 'running' && !document.hidden;
// 1.8秒先まで予約しておくので、盤面の描画で画面が一瞬止まっても曲は途切れない
function ahead() {
  if (!band || !live()) return;
  if (next < ctx.currentTime) next = ctx.currentTime + 0.08;
  while (next < ctx.currentTime + 1.8) { for (const x of SONG[bar]) desk.hit(band.to, next, x); next += BAR; bar = (bar + 1) % SONG.length; }
}
function refresh() {
  if (!ctx) return;
  if (on.music && !band) { band = desk.stage(); bar = 0; next = ctx.currentTime + 0.1; timer = setInterval(ahead, 300); ahead(); }
  if (!on.music && band) { const old = band.all; band = null; clearInterval(timer); old.gain.setTargetAtTime(0, ctx.currentTime, 0.05); setTimeout(() => old.disconnect(), 400); }
}
export function setSound(kind, value) { on[kind] = value; if (value) unlock(); refresh(); }
// ブラウザの決まりで、最初に画面を押すまで音は出せない。電話などで止まったあとも、次に押したときに戻す
function unlock() {
  if (!on.music && !on.fx) return;
  if (!ctx) { const Kind = globalThis.AudioContext || globalThis.webkitAudioContext; if (!Kind) return; try { ctx = new Kind(); desk = createDesk(ctx); } catch (e) { console.warn('[rail] 音を使えません', e); ctx = null; return; } }
  if (ctx.state !== 'running' && !document.hidden) ctx.resume().then(ahead, () => {});
  refresh();
}
export function listen() {
  for (const n of ['pointerup', 'click', 'keydown']) addEventListener(n, unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().then(ahead, () => {}); });
}
export function sound(name, ...args) {
  if (!on.fx || !live()) return;
  desk.fx(name, ctx.currentTime + 0.01, args);
  if (HUSH[name] && band) { const g = band.hush.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0.28, t, 0.05); g.setTargetAtTime(1, t + HUSH[name], 0.35); }
}
