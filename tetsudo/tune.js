// tune.js — 遠足の行進をイメージした、このゲームのための曲（自作）。
// 1小節は8分音符8個。音名に「-」を足すと8分音符1個ぶん伸び、「.」は休み。音を鳴らすのは sound.js。
const BPM = 128, SWING = 0.58, BEAT = 60 / BPM;
export const BAR = 4 * BEAT;

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (s) => 12 * (+s.at(-1) + 1) + STEP[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0);
// ウクレレの押さえ方（4弦ぶん）と、低音で交互に鳴らす2音
const CHORD = {
  C: ['G4 C4 E4 C5', 'C3 G2'], C7: ['G4 C4 E4 Bb4', 'C3 G2'], F: ['A4 C4 F4 A4', 'F2 C3'], G: ['G4 D4 G4 B4', 'G2 D3'], G7: ['G4 D4 F4 B4', 'G2 D3'],
  Am: ['A4 C4 E4 A4', 'A2 E3'], Em: ['G4 E4 G4 B4', 'E3 B2'], Dm: ['A4 D4 F4 A4', 'D3 A2'], D7: ['A4 D4 F#4 C5', 'D3 A2'], E7: ['G#4 D4 E4 B4', 'E3 B2'],
};
const A = 'E5 F5 G5- E5 C5 D5-|D5 E5 F5- D5 B4 C5-|C5 D5 E5- C5 A4 B4-|G4- B4 D5 E5-- .|A5 A5 G5 F5 A5- C6-|G5- E5- G5-- .';
// lead: 旋律の楽器、beat: 打楽器の型、high: 旋律を重ねる、third: 3度下のハモリ、roll: 分散和音
const FORM = [
  { chords: 'C F C G7', beat: 'soft', lead: 'bell', tune: '. . . . . . . .|. . . . . . . .|. . . . . . . .|. . . . G4 A4 B4 D5' },
  { chords: 'C G Am Em F C Dm G', beat: 'walk', lead: 'bell', tune: A + '|F5 F5 E5 D5 F5- A5-|G5 A5 G5 F5 D5- . .' },
  { chords: 'C G Am Em F C Dm,G C', beat: 'walk', lead: 'bell', third: true, tune: A + '|F5 E5 D5- G5 F5 D5-|C5 . G5 . C6- . .' },
  { chords: 'F G Em Am F G C C7', beat: 'tamb', lead: 'whistle', roll: true, tune: 'A5-- C6 A5- F5-|G5-- B5 G5- D5-|E5 G5 B5- A5 G5 E5-|C6-- B5 A5- . .|F5 G5 A5- C6- A5-|B5-- A5 G5- D5-|E5 G5 C6- G5 E5 G5-|G5- . G5 Bb5- G5-' },
  { chords: 'F G E7 Am D7 D7 G G7', beat: 'tamb', lead: 'whistle', roll: true, stop: 7, tune: 'A5-- C6 A5- F5-|B5-- D6 B5- G5-|G#5 B5 E6- D6 B5 G#5-|A5-- B5 C6- . .|F#5 A5 C6- A5- F#5-|A5 . A5 . B5 C6 A5-|B5 . G5 . D5 E5 F5 F#5|G5- . . . . . .' },
  { chords: 'C F C G C F G C', beat: 'clap', lead: 'bell', turns: true, tune: 'G5 . G5 . E5 G5 . .|A5 . A5 . F5 A5 . .|G5 E5 C5 E5 G5- . .|D5 . D5 E5 D5- . .|G5 . G5 . E5 G5 C6-|A5 . C6 . A5 F5 A5-|B5 A5 G5 F5 D5 E5 F5 B4|C5- . . C6 . . .' },
  { chords: 'C G Am Em F C Dm,G C', beat: 'walk', lead: 'whistle', high: true, third: true, tune: A + '|F5 E5 D5- G5 F5 D5-|C5 . G5 . C6- . .' },
];

const when = (e) => (Math.floor(e / 2) + (e % 2 ? SWING : 0)) * BEAT;    // 裏拍を少し遅らせて、はずむ感じにする
const SCALE = [0, 2, 4, 5, 7, 9, 11];
const under = (m) => { const i = SCALE.indexOf(m % 12); return i < 0 ? m - 3 : m - ((SCALE[i] - SCALE[(i + 5) % 7] + 12) % 12); };
// 旋律を [始まり, 長さ, 音] の並びにする（単位は8分音符）
export const parse = (bar) => { let e = 0; return bar.split(' ').flatMap((w) => { const n = w.replace(/-/g, ''), len = 1 + w.length - n.length, at = e; e += len; return n === '.' ? [] : [[at, len, midi(n)]]; }); };

function build(part, k) {
  const out = [], add = (e, voice, note, vol, len = 0) => out.push([when(e), voice, note, vol, len && when(e + len) - when(e) - 0.02]);
  const chords = part.chords.split(' ')[k].split(','), at = (e) => CHORD[chords[e >= 4 ? chords.length - 1 : 0]], stop = part.stop === k, soft = part.beat === 'soft', clap = part.beat === 'clap';
  // ウクレレ: 2拍目と4拍目を下へ、その裏を軽く上へ
  for (const [e, vol, up] of stop ? [[0, 0.42]] : [[2, 0.34], [3, 0.17, 1], [6, 0.34], [7, 0.17, 1], ...(soft ? [[0, 0.3], [4, 0.3]] : [])]) {
    const strings = at(e)[0].split(' ').map(midi); (up ? strings.reverse() : strings).forEach((m, i) => out.push([when(e) + i * 0.011, 'pluck', m, vol, 0]));
  }
  // 低音: 1拍目と3拍目
  const root = (e, i) => midi(at(e)[1].split(' ')[chords.length > 1 ? 0 : i]);
  add(0, 'bass', root(0, 0), 0.54, stop ? 1 : 1.7); if (!stop) add(4, 'bass', root(4, 1), 0.46, 1.7);
  // 旋律。turns は1小節ごとに楽器が交代する、かけ合い
  for (const [e, len, m] of parse(part.tune.split('|')[k])) {
    const who = part.turns && k % 2 ? 'whistle' : part.lead;
    add(e, who, m, who === 'bell' ? 0.5 : 0.36, who === 'bell' ? 0 : len);
    if (who === 'bell') add(e, 'reed', m, 0.13, len);
    if (part.high) add(e, 'bell', m, 0.24);
    if (part.third) add(e, 'reed', under(m), 0.15, len);
  }
  if (part.roll && !stop) { const c = [...new Set(at(0)[0].split(' ').map(midi))].sort((a, b) => a - b), up = [...c, c[0] + 12]; [0, 1, 2, 3, 2, 1, 2, 3].forEach((i, e) => add(e, 'bell', up[i % up.length] + 12, 0.1)); }
  // 打楽器
  if (stop) { add(0, 'kick', 0, 0.6); [4, 5, 6].forEach((e) => add(e, 'clap', 0, 0.3)); return out; }
  for (let e = 0; e < 8; e++) add(e, 'shaker', 0, e % 2 ? 0.13 : 0.22);
  if (!soft) { add(0, 'kick', 0, 0.55); add(4, 'kick', 0, 0.5); for (const e of [2, 6]) add(e, clap ? 'clap' : 'brush', 0, clap ? 0.28 : 0.24); }
  if (part.beat === 'tamb') for (const e of [2, 6]) add(e, 'tamb', 0, 0.24);
  if (clap) for (const [e, m] of [[0, 76], [1, 81], [3, 76], [4, 76], [5, 81], [7, 81]]) add(e, 'block', m, 0.13);
  if (k === 7 && !clap) [6, 7].forEach((e) => add(e, 'block', e === 6 ? 81 : 76, 0.22));
  return out;
}
// 小節ごとの音の並び。1つの音は [始まりの秒, 楽器, 音の高さ, 強さ, 長さの秒（0は鳴り終わるまで）]
export const SONG = FORM.flatMap((part) => part.chords.split(' ').map((_, k) => build(part, k)));
export const PARTS = FORM;
