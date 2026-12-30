// layout.js — 盤面の配置に関する共通の計算（立体・平面どちらの表示でも使う）。
import { BOARD, LINES, LINK, TRACKS, idOf } from './map.js';
import { GROUND, OBJECTS } from './land.js';

export const KY = 0.82;                                  // 斜めから見下ろすので、縦を少し縮めて見える
export const COLS = GROUND[0].length, ROWS = GROUND.length;
// 名所・名物の記号と、見た目の高さ（マス）。WIDE は横幅が1マスでないもの
const SIGHTS = { A: 1.5, T: 1.8, U: 2.4, W: 1.46, P: 0.88, V: 1.2, O: 1.7, L: 1.4, R: 0.9, Q: 1.76, d: 1, S: 0.92, r: 1, c: 1.4, H: 1, G: 1, K: 1.18, o: 0.76, e: 0.76, l: 0.76, v: 0.76, g: 1, m: 0.96, q: 0.92, n: 1, x: 0.96, Y: 1.1, I: 0.8, E: 0.6, Z: 0.8, a: 1, 1: 1.1 };
export const WIDE = { A: 2, W: 2, P: 2, O: 2, R: 2, d: 2, S: 2, r: 2, c: 2, o: 2, e: 2, l: 2, v: 2, g: 2, w: 2, N: 2, M: 3, E: 2, J: 2 };
export const at = (x, y) => (y < 0 || x < 0 || y >= ROWS || x >= COLS ? GROUND[Math.min(ROWS - 1, Math.max(0, y))][Math.min(COLS - 1, Math.max(0, x))] : GROUND[y][x]);
export const wet = (x, y) => { const c = at(x, y); return c === '~' || c === 'r'; };
export const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// 全体を見ているときに名前を出す駅（重なる分は後ろから省く）
export const GUIDE = ['大阪・梅田', '京都', '三ノ宮', '奈良', '和歌山', '姫路', '米原', '福知山', '新宮', '城崎温泉', '白浜', '敦賀', '洲本', '天橋立', '高野山', '伊賀上野', '彦根', '関西空港', '明石', '宝塚', '草津', '大和八木', '篠山口', '吉野', '長浜', '宇治', '橋本', '豊岡', '小浜', '串本', '和田山', '御坊', '上郡', '東舞鶴', '亀岡', '天王寺', '高槻', '河内長野', '岸和田', '堺', 'なんば', '京橋', '新大阪', '樟葉', '生駒', '十津川温泉', '夢洲', 'みさき公園', '西脇市', '信楽'].map((n) => idOf[n]);

// ── 線路が重なるマス（立体交差）と、水の上のマス（橋）
export const crossings = [], decks = [];
{
  const seen = new Map();
  TRACKS.forEach((t) => {
    for (let i = 1; i < t.way.length; i++) {
      const [x1, y1] = t.way[i - 1], [x2, y2] = t.way[i], n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)), axis = y1 === y2 ? 'H' : 'V';
      for (let k = 1; k < n; k++) {
        const x = x1 + (x2 - x1) * k / n, y = y1 + (y2 - y1) * k / n, key = `${x},${y}`, old = seen.get(key);
        if (wet(x, y) && LINES[t.lines[0]][1] !== LINK) decks.push([x, y, axis]);
        if (old) crossings.push([x, y, axis === 'V' ? t : old, axis === 'V' ? old : t]); else seen.set(key, t);
      }
    }
  });
}

// ── 駅名の札を、マス・線路・ほかの札となるべく重ならない位置に置く（途中のマスには札がない）
export const labels = (() => {
  const tiles = BOARD.map((s) => [s.x - s.w - 0.5, (s.y - s.h - 0.5) * KY, s.x + s.w + 0.5, (s.y + s.h + 0.5) * KY + 0.1]);
  const rails = TRACKS.flatMap((t) => t.way.slice(1).map((b, i) => { const a = t.way[i]; return [Math.min(a[0], b[0]) - 0.3, Math.min(a[1], b[1]) * KY - 0.25, Math.max(a[0], b[0]) + 0.3, Math.max(a[1], b[1]) * KY + 0.25]; }));
  const sights = [];                                     // 名所も、なるべく札で隠さない
  OBJECTS.forEach((line, y) => [...line].forEach((ch, x) => { if (SIGHTS[ch]) sights.push([x - 0.5, (y + 0.5) * KY - Math.min(1.6, SIGHTS[ch]), x - 0.5 + (WIDE[ch] || 1), (y + 0.5) * KY]); }));
  const over = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w > 0 && h > 0 ? w * h : 0; };
  // 近くにあるものだけを調べるための、8マス四方ごとの置き場
  const shelf = (list = []) => { const at = new Map(), cells = (b, f) => { for (let i = Math.floor(b[0] / 8); i <= Math.floor(b[2] / 8); i++) for (let j = Math.floor(b[1] / 8); j <= Math.floor(b[3] / 8); j++) f(i * 1000 + j); }, add = (b) => cells(b, (k) => { if (at.has(k)) at.get(k).push(b); else at.set(k, [b]); }); list.forEach(add); return { add, near: (b) => { const out = new Set(); cells(b, (k) => at.get(k)?.forEach((x) => out.add(x))); return out; } }; };
  const T0 = shelf(tiles), T1 = shelf(rails), T2 = shelf(sights), done = shelf(), out = [];
  for (const s of BOARD.filter((q) => !q.halt).sort((a, b) => b.next.length - a.next.length || (b.kind === 'city') - (a.kind === 'city'))) {
    const big = s.kind === 'city' || s.w > 0, size = big ? 0.4 : 0.34, w = [...s.name].length * size + 0.24, h = size + 0.16;
    const L = s.x - s.w - 0.5, R = s.x + s.w + 0.5, T = (s.y - s.h - 0.5) * KY, B = (s.y + s.h + 0.5) * KY + 0.12, X = s.x, Y = s.y * KY;
    let best = null;
    [[X, B + h / 2], [X, T - h / 2], [R + w / 2 + 0.04, Y], [L - w / 2 - 0.04, Y], [R + w / 2 - 0.35, B + h / 2 - 0.05], [L - w / 2 + 0.35, B + h / 2 - 0.05], [R + w / 2 - 0.35, T - h / 2], [L - w / 2 + 0.35, T - h / 2]].forEach(([x, y], i) => {
      const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      let cost = i * 0.05;
      for (const t of T0.near(box)) cost += over(box, t) * 14;
      for (const t of T1.near(box)) cost += over(box, t) * 1.3;
      for (const t of T2.near(box)) cost += over(box, t) * 4;
      for (const t of done.near(box)) cost += over(box, t) * 22;
      if (!best || cost < best.cost) best = { cost, x, y, w, h, size, big, box };
    });
    done.add(best.box); out[s.id] = best;
  }
  return out;
})();
