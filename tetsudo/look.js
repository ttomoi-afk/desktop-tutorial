// look.js — 見た目の決まり。立体・平面のどちらの盤面でも使う。
// 色は意味のあるものだけに付ける: 路線の色、席の色、赤＝目的地、黄＝次に押す所、青と赤の印＝お金が増える駅と減る駅。
// それ以外（地形・建物・駅の台）は、白い模型のように色を抑える。
export const INK = '#262b31', GOAL = '#e0222a', GO = '#ffc91f', PLUS = '#1f6fd1', MINUS = '#d8322f';
export const MARK = '#525c65';                            // カード駅と売り場の印
export const ROOF = '#7d8791';                           // まだだれも独占していない物件の駅の屋根
export const WATER = ['#d3e4ee', '#bcd4e3'];             // 岸の近く, 沖

// 絵や立体の色を、明るさの差だけ残して淡くする
const done = new Map();
export function quiet(hex) {
  if (done.has(hex)) return done.get(hex);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, L = 0.6 + l * 0.385;
  const k = hi === lo ? 0 : 0.24 * Math.min(1, (1 - Math.abs(2 * L - 1)) / (1 - Math.abs(2 * l - 1) || 1));
  const out = '#' + [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, L + (v - l) * k)) * 255).toString(16).padStart(2, '0')).join('');
  done.set(hex, out); return out;
}

// 盤面に引く路線の色。見分けられる範囲で、少しやわらかくする
const soft = new Map();
export function lineColor(hex) {
  if (!soft.has(hex)) { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), g = v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11; soft.set(hex, '#' + v.map((x) => Math.round(Math.min(255, (g + (x - g) * 0.82) * 0.88 + 30)).toString(16).padStart(2, '0')).join('')); }
  return soft.get(hex);
}

// ── 拡大の段階
export const STAGES = ['全体', '広域', '周辺', '標準', '拡大'];
// 各段階での1マスの画素数。fit は盤の全体が収まる大きさ
export function stageSizes(fit, narrow) { const base = Math.max(narrow ? 36 : 46, fit * 3.2), mid = base * 0.55; return [fit, Math.sqrt(fit * mid), mid, base, base * 1.75]; }
export const stageOf = (z, sizes) => sizes.reduce((best, v, i) => (Math.abs(Math.log(z / v)) < Math.abs(Math.log(z / sizes[best])) ? i : best), 0);
// いまの段階から、dir の向き（1: 拡大, -1: 縮小）に1段進んだ段階
export const nextStage = (z, sizes, dir) => Math.min(sizes.length - 1, Math.max(0, stageOf(z, sizes) + dir));

// ── 効果の印（立体と平面の盤面で同じ動き）
// 駒から広がる輪: t（0〜1）での、半径と濃さ。still は動きを減らす設定のとき
export const ringAt = (t, still) => { const k = still ? 0.45 : (t * 3) % 1; return { r: 0.55 + 1.5 * k * (2 - k), a: still ? 0.9 : 1 - k * k }; };
// 喜んで3回はねる高さ
export const hopAt = (t, still) => (still || t >= 1 ? 0 : Math.abs(Math.sin(t * Math.PI * 3)) * 0.75 * (1 - t * 0.5));
// 通行止めの標識
export function noEntry(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = GOAL; c.fill(); c.lineWidth = r * 0.22; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = '#fff'; c.fillRect(x - r * 0.58, y - r * 0.18, r * 1.16, r * 0.36); }
