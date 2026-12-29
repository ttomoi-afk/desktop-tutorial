// art.js — 盤面に置く絵（すべてこのゲームのために描いたオリジナル）。1マス＝100。
// 季節ごとに木や畑の色が変わる。戻り値は { 記号: { w: 横のマス数, h: 絵の高さ, svg } }

import { lookOf } from './seasons.js';

const LINE = '#4a3a33';
const g = (body, more = '') => `<g stroke="${LINE}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" ${more}>${body}</g>`;
const p = (d, fill = 'none', more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const r = (x, y, w, h, fill, rx = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${more}/>`;
const c = (x, y, rad, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${fill}" ${more}/>`;
const NO = 'stroke="none"';
const each = (list, f) => list.map(f).join('');
// 地面に落ちる影
const shade = (x, y, rx, ry = 7) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#1d3a1f" opacity=".2" stroke="none"/>`;
const windows = (x, y, cols, rows, dx, dy, w, h, fill) => each([...Array(cols * rows).keys()], (i) => r(x + (i % cols) * dx, y + Math.floor(i / cols) * dy, w, h, fill, 1, NO));

const house = (wall, roof) => ({ w: 1, h: 90, svg: shade(52, 84, 38) + g(r(20, 46, 60, 38, wall, 3) + p('M10 50 30 20H70L90 50Z', roof) + r(29, 58, 14, 26, '#7a5a44', 2) + r(54, 58, 16, 13, '#bfe6f5', 1)) });
const block = (h, wall, side, win, cols = 3) => ({ w: 1, h: h + 12, svg: shade(54, h + 5, 36) + g(r(18, 12, 48, h - 6, wall, 2) + p(`M66 12 82 22V${h}L66 ${h + 6}Z`, side)) + windows(25, 20, cols, Math.floor((h - 24) / 14), 13, 14, 8, 8, win) });
const field = (soil, crop) => ({ w: 2, h: 76, svg: g(p('M8 12H196L192 70H4Z', soil)) + each([24, 42, 60], (y) => p(`M12 ${y}H188`, 'none', `stroke="${LINE}" stroke-opacity=".22" stroke-width="3"`)) + g(crop) });
const row = (xs, ys, f) => each(ys, (y) => each(xs, (x) => f(x, y)));

export function sprites(month) {
  const L = lookOf(month), S = { a: L.leaf, b: L.leafB, bloom: L.bloom, bloom2: L.bloomB, pine: L.pine, field: L.field, rice: L.rice, hill: L.hillB, hill2: L.hillA, snow: L.name === 'winter' }, season = L.name, cap = (d) => (S.snow ? p(d, '#fff', NO) : '');
  const tree = (a, b) => shade(50, 86, 27) + g(r(44, 62, 12, 24, '#8a6242', 2) + p('M50 14C70 12 84 28 80 44 86 62 68 72 50 70 32 72 14 62 20 44 16 28 30 12 50 14Z', a)) + c(40, 34, 13, b, NO) + c(60, 48, 8, b, NO);
  const castle = p('M14 98 30 62H170L186 98Z', '#b9b2a6') + p('M30 74H172M24 86H180M60 62V74M100 62V74M140 62V74M80 74V86M120 74V86', 'none', 'stroke-width="2" stroke-opacity=".5"') +
    r(48, 40, 104, 24, '#fdfaf2') + p('M34 44 56 26H144L166 44Q100 36 34 44Z', '#3f7f73') + r(66, 10, 68, 18, '#fdfaf2') + p('M54 14 74 -4H126L146 14Q100 6 54 14Z', '#3f7f73') + r(82, -20, 36, 16, '#fdfaf2') + p('M70 -16 86 -34H114L130 -16Q100 -23 70 -16Z', '#3f7f73') + p('M88 -36l-5 -8M112 -36l5 -8', 'none', 'stroke="#e6b422" stroke-width="5"') + r(92, 44, 16, 18, '#5b4638');
  const wheel = c(100, 40, 52, 'none', 'stroke="#e8505b" stroke-width="7"') + c(100, 40, 38, 'none', 'stroke="#fff" stroke-width="3"') + p('M100 -12V92M48 40H152M63 3 137 77M137 3 63 77', 'none', 'stroke="#fff" stroke-width="4"') + p('M100 40 66 116M100 40 134 116', 'none', 'stroke="#5d6b78" stroke-width="8"') +
    each([0, 1, 2, 3, 4, 5, 6, 7], (i) => c(100 + 52 * Math.cos(i * Math.PI / 4), 40 + 52 * Math.sin(i * Math.PI / 4), 8, ['#ffd02e', '#1f9ad6', '#fff', '#6cc24a'][i % 4])) + c(100, 40, 9, '#ffd02e') + r(56, 112, 88, 10, '#d9d3c7', 3);
  const mount = p('M8 190C40 176 70 60 104 38 128 58 136 90 156 84 178 40 206 72 292 190Z', S.hill) + p('M104 38C96 90 70 150 40 190H120C112 140 116 80 104 38Z', S.hill2, NO + ' opacity=".55"') + p('M168 70C172 110 160 150 150 190H226C196 150 184 100 168 70Z', S.hill2, NO + ' opacity=".5"') + p('M8 190C40 176 70 60 104 38 128 58 136 90 156 84 178 40 206 72 292 190Z');
  const boat = (hull, x) => p(`M${x} 44H${x + 62}L${x + 52} 64H${x + 10}Z`, hull) + r(x + 22, 26, 20, 18, '#fff', 2) + p(`M${x + 32} 26V8L${x + 50} 16 ${x + 32} 20`, '#ffd02e');
  const wave = (x, y) => p(`M${x} ${y}q8 -7 16 0t16 0`, 'none', 'stroke="#fff" stroke-width="4" opacity=".7"');

  return {
    // ── 木・畑・山
    t: { w: 1, h: 96, svg: tree(S.a, S.b) + cap('M28 26C34 12 66 12 72 26 62 32 58 24 50 30 42 24 36 34 28 26Z') },
    s: { w: 1, h: 96, svg: tree(S.bloom, S.bloom2) },
    p: { w: 1, h: 104, svg: shade(50, 95, 24) + g(r(45, 78, 10, 16, '#7d5a3d') + p('M50 4 72 38H62L80 60H6684 82H16L34 60H20L38 38H28Z', S.pine)) + cap('M50 4 62 23C54 30 46 18 38 23Z') },
    b: { w: 1, h: 60, svg: g(p('M14 50C6 34 24 22 34 30 42 14 62 16 66 30 82 24 94 38 86 50Z', S.b)) + c(34, 38, 4, S.bloom, NO) + c(52, 32, 4, S.bloom, NO) + c(68, 40, 4, S.bloom, NO) },
    f: { w: 1, h: 78, svg: g(p('M8 12H96L92 72H4Z', S.field)) + each([24, 38, 52, 64], (y) => p(`M14 ${y}H86`, 'none', `stroke="#4c7a35" stroke-width="5" stroke-dasharray="1 11" stroke-linecap="round"`)) },
    y: { w: 1, h: 78, svg: g(p('M8 12H96L92 72H4Z', S.rice)) + p('M50 12 48 72M6 42H94', 'none', `stroke="#8a7446" stroke-width="4"`) + row([20, 34, 64, 78], [28, 58], (x, y) => p(`M${x} ${y}v-8M${x} ${y}l-5 -6M${x} ${y}l5 -6`, 'none', 'stroke="#fff" stroke-opacity=".55" stroke-width="2.5"')) },
    N: { w: 2, h: 92, svg: g(p('M6 86C30 70 40 24 78 20 108 18 116 48 136 44 162 40 176 70 196 86Z', S.hill)) + p('M78 26C62 40 50 66 34 82H90C84 62 88 40 78 26Z', S.hill2, NO + ' opacity=".6"') },
    M: { w: 3, h: 200, svg: g(mount) + cap('M104 38C112 46 120 58 126 68 116 74 110 62 102 72 94 64 88 74 82 64 90 52 96 44 104 38Z') },
    // ── 街
    h: house('#fff6e4', '#c9553f'), i: house('#f3f1ea', '#4f7fae'), j: house('#f7ead2', '#7a6a5c'),
    k: block(76, '#f0e2c8', '#d2bf9e', '#6fa7bd'), B: block(96, '#dfe6ea', '#b4c0c7', '#5e8fae'), C: block(112, '#8fc4dc', '#5f9ab8', '#e4f6fd'), D: block(128, '#e9d3bd', '#c6a98d', '#7d6656'),
    F: { w: 1, h: 100, svg: shade(52, 94, 42) + g(r(64, 14, 14, 50, '#c96a4a') + p('M8 94V56L30 42V56L52 42V56L74 42V56H92V94Z', '#d7dde0') + r(18, 68, 14, 12, '#ffd97a') + r(42, 68, 14, 12, '#ffd97a') + r(66, 68, 16, 26, '#7b8a92')) + c(74, 8, 7, '#fff', NO) + c(84, 2, 5, '#fff', NO) },
    // ── 名所
    A: { w: 2, h: 150, svg: `<g transform="translate(0 46)">${g(castle)}</g>` },
    T: { w: 1, h: 180, svg: shade(50, 172, 34) + g(p('M22 172 42 40H58L78 172H62L50 140 38 172Z', '#8d99a3') + p('M37 76H63M33 104H67M29 132H71M42 40 67 104M58 40 33 104') + r(30, 28, 40, 18, '#fff', 3) + r(38, 14, 24, 14, '#e8505b', 3) + p('M50 14V0')) },
    U: { w: 1, h: 240, svg: shade(52, 232, 38) + g(p('M16 232V110H30V50H46V10H78V232Z', '#a9d3e6') + p('M78 10 90 18V226L78 232Z', '#6fa6c2')) + each([30, 50, 70, 90, 110, 130, 150, 170, 190, 210], (y) => p(`M${y < 50 ? 48 : y < 110 ? 32 : 18} ${y}H76`, 'none', 'stroke="#fff" stroke-width="3" opacity=".8"')) },
    W: { w: 2, h: 146, svg: `<g transform="translate(0 20)">${shade(100, 121, 60)}${g(wheel)}</g>` },
    P: { w: 2, h: 88, svg: g(p('M4 16H198L192 82H2Z', '#9aa4aa')) + p('M14 48H188', 'none', 'stroke="#fff" stroke-width="5" stroke-dasharray="16 12"') + g(p('M36 44C40 32 60 30 78 30H150C172 30 186 38 186 46 186 54 172 56 150 56H60Z', '#fff') + p('M88 48 60 78H80L122 50Z', '#dfe7ec') + p('M96 32 78 8H94L122 31Z', '#dfe7ec') + p('M36 44 24 14H42L62 32Z', '#1f9ad6')) + each([90, 104, 118, 132, 146], (x) => c(x, 40, 3.5, '#4b87a8', NO)) },
    V: { w: 1, h: 120, svg: g(p('M4 114V52C18 26 34 18 50 18S84 28 96 52V114Z', '#9b8a72') + p('M36 24H64V96H36Z', '#c9ecfa')) + p('M44 28V94M55 32V96', 'none', 'stroke="#fff" stroke-width="5"') + c(38, 104, 9, '#fff', NO) + c(54, 106, 11, '#fff', NO) + c(68, 104, 7, '#fff', NO) + g(c(14, 44, 15, ['spring', 'autumn'].includes(season) ? S.bloom : S.a) + c(86, 44, 15, ['spring', 'autumn'].includes(season) ? S.bloom2 : S.b)) },
    O: { w: 2, h: 170, svg: g(p('M16 158C2 110 26 78 42 66 34 26 70 6 100 6S166 26 158 66C174 78 198 110 184 158Z', '#69bfe0') + p('M44 144C38 116 54 92 72 78 48 50 72 20 100 20S152 50 128 78C146 92 162 116 156 144Z', S.a)) + c(100, 48, 20, S.b, NO) + p('M84 90H116L132 132H68Z', S.b, NO) },
    L: { w: 1, h: 140, svg: shade(50, 132, 30) + g(p('M30 132 38 42H62L70 132Z', '#fff') + p('M36 66H64L66 88H34Z', '#e8505b') + r(34, 24, 32, 18, '#ffe27a', 2) + p('M30 26 50 6 70 26Z', '#e8505b') + r(22, 124, 56, 10, '#b9b2a6', 3)) },
    R: { w: 2, h: 90, svg: g(p('M4 80C30 74 170 74 196 80L192 88H8Z', '#69bfe0', NO) + p('M10 74C50 14 150 14 190 74H164C140 44 60 44 36 74Z', '#e04a35') + p('M22 60 14 44C54 -2 146 -2 186 44L178 60M44 34V14M72 20V2M100 16V-2M128 20V2M156 34V14', 'none', 'stroke="#c23a28" stroke-width="6"')) },
    Q: { w: 1, h: 176, svg: shade(50, 168, 36) + g(r(16, 158, 68, 10, '#b9b2a6', 2) + each([[134, 24, 34], [104, 21, 31], [74, 18, 28], [44, 15, 25]], ([y, a, b]) => r(50 - a, y, a * 2, 24, '#fff4e0') + r(50 - a / 3, y + 6, a / 1.5, 18, '#d2543c') + p(`M${50 - b - 14} ${y + 3}Q${50 - b} ${y - 2} ${50 - a} ${y - 14}H${50 + a}Q${50 + b} ${y - 2} ${50 + b + 14} ${y + 3}Z`, '#55606a')) + p('M50 30V2M44 22H56M45 14H55', 'none', 'stroke="#e6b422" stroke-width="4"')) },
    d: { w: 2, h: 100, svg: shade(100, 92, 88) + g(p('M12 92V60C24 14 176 14 188 60V92Z', '#c9d3da') + p('M12 60C60 74 140 74 188 60M56 28C48 40 46 54 48 67M100 25V71M144 28C152 40 154 54 152 67') + r(80, 74, 40, 18, '#e8505b', 3)) },
    S: { w: 2, h: 92, svg: shade(100, 84, 90) + g(p('M8 54C8 24 192 24 192 54V70C192 90 8 90 8 70Z', '#e3e7ea') + `<ellipse cx="100" cy="52" rx="74" ry="19" fill="#5fb757"/>` + p('M100 33V71')) + `<ellipse cx="100" cy="52" rx="16" ry="6" fill="none" stroke="#fff" stroke-width="3"/>` },
    r: { w: 2, h: 100, svg: g(p('M10 30H190L198 92H2Z', '#5fb757')) + p('M52 32 44 90M100 32V90M148 32 156 90', 'none', 'stroke="#fff" stroke-width="4"') + g(p('M30 66V8M30 42H62M62 66V8', 'none', 'stroke="#fff" stroke-width="6"') + `<ellipse cx="124" cy="62" rx="25" ry="15" fill="#c9733a" transform="rotate(-24 124 62)"/>` + p('M106 70 142 54M118 58 122 68M128 54 132 64', 'none', 'stroke="#fff"')) },
    c: { w: 2, h: 140, svg: shade(100, 132, 90) + p('M30 132V66M60 132V44M96 132V92M140 132V70M172 132V92', 'none', 'stroke="#7d8a96" stroke-width="6"') + p('M6 126C24 110 30 34 58 34 84 34 82 104 108 104 132 104 122 42 146 42 170 42 160 126 194 126', 'none', `stroke="${LINE}" stroke-width="13" stroke-linecap="round"`) + p('M6 126C24 110 30 34 58 34 84 34 82 104 108 104 132 104 122 42 146 42 170 42 160 126 194 126', 'none', 'stroke="#1f9ad6" stroke-width="7" stroke-linecap="round"') + g(`<g transform="rotate(46 76 58)">${r(60, 38, 14, 14, '#ffd02e', 4)}${r(76, 38, 14, 14, '#e8505b', 4)}</g>`) },
    H: { w: 1, h: 100, svg: g(p('M10 70C10 52 90 52 90 70 90 94 10 94 10 70Z', '#a99a86') + `<ellipse cx="50" cy="69" rx="31" ry="11" fill="#8fdcea"/>`) + p('M34 52C24 40 44 32 34 18M50 50C40 36 60 28 50 12M66 52C56 40 76 32 66 18', 'none', 'stroke="#fff" stroke-width="6" stroke-linecap="round"') },
    G: { w: 1, h: 100, svg: g(p('M4 14Q50 26 96 14L93 30Q50 38 7 30Z', '#d8432f') + r(16, 44, 68, 9, '#d8432f') + p('M24 32H36V94H22ZM64 32H76L78 94H64Z', '#d8432f') + r(44, 32, 12, 12, '#e6b422')) },
    K: { w: 1, h: 118, svg: shade(50, 110, 42) + g(r(16, 60, 68, 34, '#a8693a', 2) + p('M8 60 22 44H78L92 60Z', '#7a4a28') + r(30, 28, 40, 16, '#c98a52') + p('M18 30 34 10H66L82 30Q50 20 18 30Z', '#7a4a28') + c(28, 100, 11, '#d8a566') + c(72, 100, 11, '#d8a566') + r(42, 66, 16, 20, '#e8505b')) },
    // ── 名物
    o: field(S.field, row([32, 68, 104, 140, 172], [36, 62], (x, y) => p(`M${x} ${y + 9}c-15 0 -17 -13 -8 -19 5 -3 6 -6 8 -13 2 7 3 10 8 13 9 6 7 19 -8 19Z`, '#e0a045'))),
    e: field(S.field, row([34, 72, 110, 148, 178], [34, 62], (x, y) => p(`M${x} ${y - 11}c13 1 13 21 0 21s-13 -20 0 -21Z`, '#5c3f94') + p(`M${x - 7} ${y - 9}l7 -5 7 5 -7 3Z`, '#5fae4b'))),
    l: field('#8fc3b4', row([40, 100, 160], [40], (x, y) => c(x, y, 17, '#f2e3c6') + each([0, 1, 2, 3, 4], (i) => c(x + 9 * Math.cos(i * 1.257), y + 9 * Math.sin(i * 1.257), 3, '#a98f63', NO)))),
    v: field('#7cc04e', row([24, 48, 72, 96, 120, 144, 168], [30, 48, 64], (x, y) => c(x, y, 7, ['#e8505b', '#ffd02e', '#fff', '#ff9ec2'][(x / 24 + y) % 4 | 0], 'stroke-width="1.5"'))),
    g: { w: 2, h: 100, svg: g(p('M14 94V34M100 94V34M186 94V34', 'none', 'stroke="#8a6242" stroke-width="8"') + p('M4 36C20 14 40 26 56 18 74 10 88 24 104 18 124 10 140 24 156 18 176 12 192 22 196 36 180 48 20 48 4 36Z', S.a)) + g(each([44, 78, 126, 160], (x) => each([[-8, 50], [8, 50], [0, 52], [-5, 64], [6, 64], [0, 76]], ([dx, y]) => c(x + dx, y, 7.5, '#7a4aa8', 'stroke-width="2"')))) },
    m: { w: 1, h: 96, svg: tree(S.a, S.b) + g(each([[34, 30], [58, 26], [44, 48], [68, 46], [30, 56]], ([x, y]) => c(x, y, 7, '#ff9a1f', 'stroke-width="2"'))) },
    q: { w: 1, h: 92, svg: shade(50, 86, 38) + g(each([[28, 66], [72, 66], [50, 32]], ([x, y]) => c(x, y, 21, '#b9783f') + c(x, y, 13, '#d9a05f') + c(x, y, 3, LINE, NO))) },
    n: { w: 1, h: 100, svg: shade(50, 94, 28) + g(p('M22 32H78L70 94H30Z', '#fff') + p('M25 54H75L72 74H28Z', '#e8505b') + `<ellipse cx="50" cy="32" rx="29" ry="9" fill="#ffe9b8"/>` + p('M36 30q7 -6 14 0t14 0M58 30 82 4M64 32 90 10', 'none', 'stroke-width="4"')) },
    x: { w: 1, h: 96, svg: shade(50, 88, 42) + g(p('M6 62H94L84 88H16Z', '#f3d9a4') + each([[30, 52], [54, 48], [74, 56], [42, 64], [62, 66]], ([x, y]) => c(x, y, 14, '#d98a3c')) + p('M20 46C34 34 70 34 82 50 70 48 66 56 56 50 46 56 36 46 20 46Z', '#7a3b1c', 'stroke-width="2"')) + p('M34 44l6 3M52 41l6 3M68 47l5 3', 'none', 'stroke="#6cc24a" stroke-width="4" stroke-linecap="round"') + p('M62 44 84 12', 'none', 'stroke="#d9b98a" stroke-width="4" stroke-linecap="round"') },
    // ── 関西の各地
    Y: { w: 1, h: 118, svg: shade(50, 108, 42) + g(p('M2 104Q50 90 98 104L92 114H8Z', '#8fdcea', NO) + r(26, 74, 48, 26, '#fff', 1) + p('M16 76 28 62H72L84 76Q50 68 16 76Z', '#7a4a28') + r(30, 46, 40, 18, '#ffcf2e', 1) + p('M20 48 32 34H68L80 48Q50 40 20 48Z', '#7a4a28') + r(36, 22, 28, 14, '#ffcf2e', 1) + p('M28 24 50 4 72 24Q50 18 28 24Z', '#7a4a28')) },
    I: { w: 1, h: 96, svg: shade(48, 88, 36) + g(p('M28 62V86M36 62V86M58 62V86M66 62V86', 'none', 'stroke="#b98f69" stroke-width="6"') + p('M20 50C24 40 62 42 70 50 76 60 66 70 46 70 26 70 16 60 20 50Z', '#d9a066') + p('M62 50 72 28 84 32 74 58Z', '#d9a066') + p('M70 30C70 20 88 18 94 28 92 36 78 38 70 30Z', '#d9a066') + c(82, 27, 2.5, LINE, NO) + p('M74 20 70 8M70 13 62 8M80 18 84 6M83 11 92 7', 'none', 'stroke="#7a4a28" stroke-width="4"') + c(22, 52, 6, '#fff') + c(40, 52, 3, '#fff', NO) + c(52, 56, 3, '#fff', NO)) },
    E: field('#c9b98a', each([22, 42, 62], (y) => p(`M12 ${y + 6}C10 ${y - 8} 40 ${y - 10} 56 ${y - 6} 80 ${y - 12} 110 ${y - 10} 130 ${y - 6} 156 ${y - 10} 190 ${y - 8} 188 ${y + 6}Z`, y === 42 ? '#7cc04e' : '#5aa83f'))),
    Z: { w: 1, h: 108, svg: shade(50, 100, 36) + g(p('M22 74C22 50 78 50 78 74 78 102 22 102 22 74Z', '#8a5a34') + `<ellipse cx="50" cy="78" rx="19" ry="17" fill="#fbeed3"/>` + c(50, 44, 21, '#8a5a34') + p('M20 34Q50 4 80 34 50 24 20 34Z', '#e2bf9b') + `<ellipse cx="50" cy="52" rx="10" ry="7" fill="#fbeed3"/>`) + c(41, 42, 5, '#fff', NO) + c(59, 42, 5, '#fff', NO) + c(42, 43, 3, LINE, NO) + c(58, 43, 3, LINE, NO) + c(50, 49, 3, LINE, NO) },
    a: { w: 1, h: 104, svg: shade(50, 96, 38) + g(p('M34 96C36 78 28 64 34 46M66 96C62 80 72 70 66 58', 'none', 'stroke="#8a6242" stroke-width="7"') + `<ellipse cx="34" cy="28" rx="22" ry="11" fill="${S.pine}"/><ellipse cx="24" cy="48" rx="18" ry="9" fill="${S.pine}"/><ellipse cx="68" cy="46" rx="20" ry="10" fill="${S.pine}"/><ellipse cx="76" cy="64" rx="16" ry="8" fill="${S.pine}"/>`) },
    1: { w: 1, h: 124, svg: shade(50, 116, 44) + g(c(50, 50, 40, 'none', 'stroke="#e6b422" stroke-width="5"') + r(14, 100, 72, 14, '#bdb6a8', 4) + p('M14 100C12 80 30 82 32 66 34 52 66 52 68 66 70 82 88 80 86 100Z', '#4f9a8c') + p('M34 88Q50 100 66 88', 'none') + c(50, 40, 17, '#4f9a8c') + p('M36 32C38 14 62 14 64 32Z', '#35776b') + c(50, 34, 2.5, '#e6b422', NO)) + p('M41 41h6M53 41h6M46 49q4 3 8 0', 'none', `stroke="${LINE}" stroke-width="2.5"`) },
    // ── 海
    w: { w: 2, h: 90, svg: g(p('M10 48H190L172 78H30Z', '#fff') + p('M16 60H183L172 78H30Z', '#1f6fb0') + r(44, 24, 96, 24, '#fff', 3) + r(64, 8, 50, 16, '#fff', 3) + r(118, 2, 16, 22, '#e8505b', 2)) + windows(52, 32, 7, 1, 12, 0, 7, 8, '#4b87a8') + wave(0, 82) + wave(80, 86) + wave(150, 82) },
    u: { w: 1, h: 74, svg: g(boat('#e07b3c', 18)) + wave(8, 68) + wave(56, 70) },
    J: { w: 2, h: 96, svg: g(p('M14 34C2 22 6 10 12 8 18 12 24 18 26 30M26 30C40 34 60 26 90 26 150 24 188 44 186 66 170 86 80 90 50 76 34 70 22 52 14 34Z', '#4a6f96') + p('M184 68C164 84 84 86 58 74 90 76 140 72 184 68Z', '#fff') + p('M120 24V12M120 12Q112 2 104 8M120 12Q128 2 136 8', 'none', 'stroke="#7fc4e6" stroke-width="5"')) + c(158, 52, 4, LINE, NO) + wave(8, 88) + wave(90, 92) + wave(150, 86) },
    z: { w: 1, h: 60, svg: g(p('M20 36C34 16 62 18 74 34L90 22V50L74 40C62 54 34 54 20 36Z', '#f0776a')) + c(34, 33, 3.5, LINE, NO) + wave(20, 56) },
  };
}

// 電車の駒（横向き）。車体は席の色。1マス＝100
export const TRAIN = (color) => `${shade(66, 92, 60, 8)}${g(`${p('M8 30Q8 14 24 14H104Q120 14 124 34L130 62V80H8Z', color)}${r(8, 58, 122, 10, '#fff', 0, 'stroke-width="2"')}${r(18, 26, 22, 22, '#dff4fc', 3)}${r(46, 26, 22, 22, '#dff4fc', 3)}${r(74, 26, 22, 22, '#dff4fc', 3)}${p('M102 26H108Q114 26 116 36L118 48H102Z', '#dff4fc')}${p('M6 80H132', 'none', 'stroke-width="6"')}${c(34, 86, 9, '#5d5550')}${c(66, 86, 9, '#5d5550')}${c(100, 86, 9, '#5d5550')}${c(124, 60, 4, '#ffe27a')}${p('M52 14 66 2 80 14', 'none', 'stroke-width="4"')}`)}`;
