// seasons.js — 季節で変わる色。立体・平面のどちらの盤面でも使う。
// 自然の物（草・木・畑・山・水）だけを季節の色で塗り、建物は look.js の quiet で淡いままにする。
// まん中の月（4月は春、7月は夏…の順に3か月ずつ）がいちばん濃く、前後の月は、となりの季節の色が少し混ざる。

export const SEASONS = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
export const seasonName = (month) => Object.keys(SEASONS)[Math.floor(((month + 9) % 12) / 3)];   // 3〜5月: 春 …… 12〜2月: 冬
// 日付の欄と季節の知らせに使う色 [地, 文字]
export const SEASON_CHIP = { spring: ['#ffd3e1', '#8c2349'], summer: ['#c3ecc4', '#14552a'], autumn: ['#ffd9a8', '#7d3b05'], winter: ['#d5e6f8', '#1d4470'] };

const LOOK = {
  spring: {
    grassA: '#dff0c2', town: '#faeaea', lot: '#fbf6f2', hillA: '#cbe7a6', hillB: '#b4d98e', hillC: '#f3c6d6', peak: '#ddd6c4', leaf: '#a9d47c', leafB: '#f9bfd3', bloom: '#f6a3c2', bloomB: '#fcd0df', pine: '#7db585', pineB: '#93c493', cap: '#c3e397', capP: '#a6cf98',
    field: '#d3eaa0', crop: '#f2d862', rice: '#cfe9ea', riceB: '#9fd08c', waterA: '#d2ecf4', waterB: '#b2dcec', sky: '#ffffff', sun: '#fffaf6',
  },
  summer: {
    grassA: '#b4de95', town: '#e0eecd', lot: '#f3f6ea', hillA: '#8fcb79', hillB: '#6fb566', hillC: '#569f58', peak: '#a8b590', leaf: '#4fa75a', leafB: '#7cc573', bloom: '#5cb265', bloomB: '#84ca7b', pine: '#3b8657', pineB: '#519a68', cap: '#7cc573', capP: '#519a68',
    field: '#9ad474', crop: '#4a9d4a', rice: '#86cc72', riceB: '#5cb258', waterA: '#a5e3f0', waterB: '#6cc6e4', sky: '#ffffff', sun: '#fffdf0',
  },
  autumn: {
    grassA: '#f0dfa9', town: '#f9e6c8', lot: '#fbf4e8', hillA: '#eec07a', hillB: '#dd9750', hillC: '#c8703f', peak: '#c3aa86', leaf: '#e3a03c', leafB: '#f1c65c', bloom: '#d9623a', bloomB: '#ee9049', pine: '#8a9a5c', pineB: '#a1ad68', cap: '#f1c65c', capP: '#a1ad68',
    field: '#ebc979', crop: '#b98a45', rice: '#f3cf57', riceB: '#dfb038', waterA: '#c2deee', waterB: '#8fbdd6', sky: '#fff9ef', sun: '#fff0d8',
  },
  winter: {
    grassA: '#fbfdff', town: '#f0f4f9', lot: '#ffffff', hillA: '#e9f1f8', hillB: '#d3e1ee', hillC: '#f6fafd', peak: '#ffffff', leaf: '#8fa9ac', leafB: '#dce8f0', bloom: '#b9c4cc', bloomB: '#ffffff', pine: '#6f9891', pineB: '#a9c4c3', cap: '#ffffff', capP: '#ffffff',
    field: '#e9edf0', crop: '#c6c3b4', rice: '#e4eaf0', riceB: '#cfd4cf', waterA: '#bfd2e4', waterB: '#93b0cc', sky: '#f3f8ff', sun: '#f4f8ff', roofR: '#ffffff', roofB: '#ffffff', roofN: '#ffffff',
  },
};
const blend = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
// その月の色。季節の変わり目では一段はっきり変わり、同じ季節の中では少しずつ変わる。
// 桜色と緑は混ぜると灰色ににごるので、春と夏の間では、花と街の色は混ぜない
const PURE = ['town', 'lot', 'leafB', 'bloom', 'bloomB', 'cap'];
const looks = Array.from({ length: 13 }, (_, month) => {
  if (!month) return null;
  const names = Object.keys(LOOK), n = Math.floor(((month + 9) % 12) / 3), step = (month + 9) % 3, next = (n + [3, 0, 1][step]) % 4, own = LOOK[names[n]], other = LOOK[names[next]];
  const k = [0.28, 0, 0.24][step], keep = n < 2 && next < 2 ? PURE : [];
  return { ...Object.fromEntries(Object.entries(own).map(([key, v]) => [key, other[key] && !keep.includes(key) ? blend(v, other[key], k) : v])), name: names[n] };
});
export const lookOf = (month) => looks[month];
