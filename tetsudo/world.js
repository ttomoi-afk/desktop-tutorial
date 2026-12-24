// world.js — 地形・線路・駅・飾りの立体を、区画（CHUNK マス四方）ごとに組み立てる。描画方法には触れない。
import { BOARD, LINES, TRACKS } from './map.js';
import { OBJECTS } from './land.js';
import { Mold } from './mold.js';
import { DECK_Y, MODELS, STATION, WHEEL_BASE, deck } from './models.js';
import { COLS, ROWS, WIDE, at, crossings, hash, wet } from './layout.js';

export const SEA = -0.34, FLOOR = -2.6, CHUNK = 11;
export const EDGE = 7, X0 = -EDGE, Y0 = -EDGE, X1 = COLS - 1 + EDGE, Y1 = ROWS - 1 + EDGE;   // 盤の端（マス）
const NX = X1 - X0 + 1, NY = Y1 - Y0 + 1, cell = (x, y) => (y - Y0) * NX + x - X0;

// ── 平らにしておくマス（線路・駅・水辺・街・畑・建物）
const flat = new Uint8Array(NX * NY), used = new Uint8Array(NX * NY);
const obj = (x, y) => OBJECTS[y]?.[x] ?? ' ';
for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
  if (at(x, y) !== '.') flat[cell(x, y)] = 1;
  const c = obj(x, y); if (!' tspbNM'.includes(c)) for (let v = 0; v < (c === 'O' ? 2 : 1); v++) for (let u = 0; u < (WIDE[c] || 1); u++) flat[cell(x + u, y - v)] = used[cell(x + u, y - v)] = 1;
}
for (const t of TRACKS) for (let i = 1; i < t.way.length; i++) { const [a, b] = t.way[i - 1], [c, d] = t.way[i], n = Math.max(Math.abs(c - a), Math.abs(d - b)); for (let k = 0; k <= n; k++) { const q = cell(a + (c - a) * k / n, b + (d - b) * k / n); flat[q] = used[q] = 1; } }
for (const s of BOARD) for (let v = -s.h; v <= s.h; v++) for (let u = -s.w; u <= s.w; u++) flat[cell(s.x + u, s.y + v)] = used[cell(s.x + u, s.y + v)] = 1;

// ── 山の高さ（マスの角ごと）。線路から離れるほど高く、線路を隠すほどには高くしない
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y, size) {
  const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), a = smooth(u - i), b = smooth(v - j);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
const high = new Float32Array((NX + 1) * (NY + 1));
for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
  let d = 100; const R = 9;                              // 角からいちばん近い平らなマスまで
  for (let v = Math.max(0, j - R); v < Math.min(NY, j + R); v++) for (let u = Math.max(0, i - R); u < Math.min(NX, i + R); u++) if (flat[v * NX + u]) { const a = Math.max(0, u - i, i - u - 1), b = Math.max(0, v - j, j - v - 1), e = a * a + b * b; if (e < d) d = e; }
  d = Math.min(9, Math.sqrt(d)); if (d < 0.5) continue;
  high[j * (NX + 1) + i] = Math.min(d * 0.72, (0.12 + 0.25 * d ** 1.2) * (0.25 + 1.9 * (0.62 * noise(i, j, 9) + 0.38 * noise(i + 40, j + 7, 3.6)) ** 1.25) + (hash(i * 3 + 1, j * 7 + 2) - 0.5) * 0.36);
}
const corner = (x, y) => Math.max(0, high[(y - Y0) * (NX + 1) + x - X0]);           // マス (x, y) の左上の角
const middle = (x, y) => { const a = corner(x, y), b = corner(x + 1, y), c = corner(x + 1, y + 1), d = corner(x, y + 1), m = (a + b + c + d) / 4; return m > 0.05 ? m + (hash(x, y) - 0.4) * 0.2 * Math.min(1, m) : m; };
const inside = (x, y) => x >= X0 && y >= Y0 && x <= X1 && y <= Y1;

// ── 地面
const SIDE = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const KNEE = [[-0.5, -0.5, 1, 0, 0, 1], [0.5, -0.5, 0, 1, -1, 0], [0.5, 0.5, -1, 0, 0, -1], [-0.5, 0.5, 0, -1, 1, 0]];   // 角の位置と、次の辺・前の辺の向き
const bend = (x, y, c, r) => { const [kx, ky, nx, ny, bx, by] = KNEE[c], out = []; for (let i = 0; i <= 3; i++) { const t = i / 3, a = t * Math.PI / 2, p = (1 - Math.sin(a)) * 0.45 + (1 - t) * 0.55, q = (1 - Math.cos(a)) * 0.45 + t * 0.55; out.push([x + kx + (bx * p + nx * q) * r, y + ky + (by * p + ny * q) * r]); } return out; };
const tone = (x, y) => {
  const odd = ((x >> 1) + (y >> 1)) & 1; if (at(x, y) === ',') return odd ? 'town' : 'townB';
  for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (at(x + u, y + v) === '~') return 'sand';
  return odd ? 'grassA' : 'grassB';
};
function shore(m, [ax, az], [bx, bz], town) {
  const wall = town ? 'concrete' : 'cliff', dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 1e-4) return; const nx = dz / l * 0.13, nz = -dx / l * 0.13, y = SEA + 0.012, ex = dx / l * 0.03, ez = dz / l * 0.03;
  m.quad([bx, SEA - 0.5, bz], [ax, SEA - 0.5, az], [ax, -0.07, az], [bx, -0.07, bz], wall); m.quad([bx, -0.07, bz], [ax, -0.07, az], [ax, 0, az], [bx, 0, bz], town ? 'white' : 'cliffB');
  m.quad([ax - ex, y, az - ez], [ax + nx - ex, y, az + nz - ez], [bx + nx + ex, y, bz + nz + ez], [bx + ex, y, bz + ez], 'foam'); // 波打ちぎわ
}
function ground(m, x, y) {
  if (wet(x, y)) {                                       // 水のマス: 陸に囲まれた角だけ埋める
    for (let c = 0; c < 4; c++) { const p = SIDE[c], q = SIDE[(c + 3) % 4]; if (wet(x + p[0], y + p[1]) || wet(x + q[0], y + q[1])) continue; const arc = bend(x, y, c, 0.5).reverse(), [kx, ky] = KNEE[c], color = tone(x + p[0], y + p[1]), town = at(x + p[0], y + p[1]) === ','; for (let i = 0; i < 3; i++) { m.tri([x + kx, 0, y + ky], [arc[i + 1][0], 0, arc[i + 1][1]], [arc[i][0], 0, arc[i][1]], color); shore(m, arc[i], arc[i + 1], town); } }
    return;
  }
  const a = corner(x, y), b = corner(x + 1, y), c = corner(x + 1, y + 1), d = corner(x, y + 1), l = x - 0.5, r = x + 0.5, t = y - 0.5, u = y + 0.5;
  if (a + b + c + d > 0.02) {
    const e = middle(x, y), P = [x, e, y], Q = [[l, a, t], [r, b, t], [r, c, u], [l, d, u]];
    for (let i = 0; i < 4; i++) { const p = Q[i], q = Q[(i + 1) % 4], h = (p[1] + q[1] + e) / 3, k = h + (hash(x * 4 + i, y) - 0.5) * 0.3; m.tri(P, q, p, k < 0.25 ? 'grassA' : k < 1.1 ? 'hillA' : k < 2.4 ? 'hillB' : k < 4 ? 'hillC' : 'peak'); }
    return;
  }
  const side = SIDE.map(([p, q]) => wet(x + p, y + q)), color = tone(x, y);
  if (!side.some(Boolean)) { m.quad([l, 0, u], [r, 0, u], [r, 0, t], [l, 0, t], color); return; }
  const town = at(x, y) === ',', R = used[cell(x, y)] ? 0.16 : 0.5, rim = [];
  for (let i = 0; i < 4; i++) {
    const [kx, ky] = KNEE[i], prev = (i + 3) % 4, next = (i + 1) % 4;
    if (side[i] && side[prev]) { const arc = bend(x, y, i, R); arc.forEach((q, n) => { rim.push(q); if (n) shore(m, arc[n - 1], q, town); }); } else rim.push([x + kx, y + ky]);
    if (!side[i]) continue;
    const cut = (j) => (side[j] ? R : wet(x + SIDE[i][0] + SIDE[j][0], y + SIDE[i][1] + SIDE[j][1]) ? 0 : 0.5), [ex, ey] = KNEE[next], [, , nx, ny] = KNEE[i];
    shore(m, [x + kx + nx * cut(prev), y + ky + ny * cut(prev)], [x + ex - nx * cut(next), y + ey - ny * cut(next)], town);
  }
  rim.forEach((q, i) => { const n = rim[(i + 1) % rim.length]; m.tri([x, 0, y], [n[0], 0, n[1]], [q[0], 0, q[1]], color); });
}
// 盤の端の切り口。模型を台から切り出したように、土と海の断面を見せる
function rim(m, x, y) {
  const w = wet(x, y), face = (ax, az, bx, bz, ha, hb) => { let p = w ? SEA : ha, q = w ? SEA : hb; for (const [to, color] of w ? [[-1.5, 'deep'], [FLOOR, 'cliffB']] : [[-0.16, 'hillB'], [-1.1, 'cliff'], [FLOOR, 'cliffB']]) { m.quad([ax, to, az], [bx, to, bz], [bx, q, bz], [ax, p, az], color); p = q = to; } };
  const l = x - 0.5, r = x + 0.5, t = y - 0.5, u = y + 0.5, a = corner(x, y), b = corner(x + 1, y), c = corner(x + 1, y + 1), d = corner(x, y + 1);
  if (y === Y1) face(l, u, r, u, d, c); if (x === X1) face(r, u, r, t, c, b); if (x === X0) face(l, t, l, u, a, d); if (y === Y0) face(r, t, l, t, b, a);
}

const spot = new Uint8Array(NX * NY);                    // 1: 駅のマス 2: 名所のマス（手前に高い建物を置かない）
for (const s of BOARD) for (let v = -s.h; v <= s.h; v++) for (let u = -s.w; u <= s.w; u++) spot[cell(s.x + u, s.y + v)] = 1;
OBJECTS.forEach((line, y) => [...line].forEach((c, x) => { if ('ATUWPVOLRQdSrcHGKoelvgmqnx'.includes(c)) for (let u = 0; u < (WIDE[c] || 1); u++) spot[cell(x + u, y)] = 2; }));

// ── 飾り。遠くから見るときに省く小物（small）と、いつも見せる物（big）に分ける
export const wheels = [];
OBJECTS.forEach((line, y) => [...line].forEach((c, x) => { if (c === 'W') wheels.push([x + 0.5, y]); }));
function thing(small, big, x, y) {
  let c = obj(x, y); const n = hash(x + 5, y + 9), n2 = hash(x * 3 + 7, y * 5 + 1), row = Math.floor(n2 * 4);
  if ((c === ' ' || c === 'N' || c === 'M') && !flat[cell(x, y)] && middle(x, y) > 0.3 && n < 0.42) c = n2 < 0.62 ? 'p' : n2 < 0.85 ? 't' : 's';   // 山には木を足す
  if (c === ' ' || c === 'N' || c === 'M') return;
  const behind = inside(x, y - 1) ? spot[cell(x, y - 1)] : 0; if (behind === 2 && 'kBCDhijtp'.includes(c)) c = 'b'; else if (behind === 1 && 'BCD'.includes(c)) c = 'k'; else if ('CD'.includes(c) && used[cell(x, y - 1)]) c = 'B';
  const h = 'wuz'.includes(c) ? SEA - 0.05 : middle(x, y);
  if ('tspb'.includes(c)) { if (inside(x, y)) small.stamp(MODELS[c], { x: x + (n - 0.5) * 0.3, y: h - 0.03, z: y + (n2 - 0.5) * 0.3, ry: n * 6.28, s: (0.86 + n2 * 0.3) * (behind ? 0.78 : 1) }, row); return; }
  if ('hij'.includes(c)) { small.stamp(MODELS[c], { x: x + (n - 0.5) * 0.1, z: y + (n2 - 0.5) * 0.08, ry: n < 0.72 ? 0 : n < 0.86 ? 0.3 : -0.3, s: 1.02 }, row); return; }
  if ('fy'.includes(c)) { small.stamp(MODELS[c], { x, z: y }, row & 1); return; }
  if ('kBCD'.includes(c)) { const kinds = MODELS[c]; big.stamp(kinds[Math.floor(n2 * 997) % kinds.length], { x, z: y, s: 1.06, sy: (0.84 + n * 0.3) * (behind ? 0.68 : used[cell(x, y - 1)] ? 0.86 : 1) }, row); return; }
  if (c === 'W') { big.stamp(WHEEL_BASE, { x: x + 0.5, z: y }); return; }
  const z = c === 'O' ? y - 0.5 : y; if (MODELS[c]) big.stamp(MODELS[c], { x: x + ((WIDE[c] || 1) - 1) / 2, y: 'wuz'.includes(c) ? h : 0, z, ry: 'uz'.includes(c) ? (n - 0.5) * 1.6 : 0, s: { U: 0.86, T: 1.05, c: 1.02 }[c] || 1 });
}

// ── 線路。角を丸めた道のりと、立体交差で持ち上がる高さ
const LIFT = 0.66, BED = 0.085;
const above = new Map();                                 // 上を通る線路 → 交差の場所
{
  const spare = (t, x, y) => { let s = 0, r = 0; for (let i = 1; i < t.way.length; i++) { const [a, b] = t.way[i - 1], [c, d] = t.way[i]; if ((x - a) * (x - c) <= 0 && (y - b) * (y - d) <= 0 && (a === c ? x === a : y === b)) r = s + Math.abs(x - a) + Math.abs(y - b); s += Math.abs(c - a) + Math.abs(d - b); } return Math.min(r, s - r); };
  for (const [x, y, v, h] of crossings) { const t = spare(v, x, y) >= spare(h, x, y) ? v : h; above.set(t, [...(above.get(t) || []), [x, y]]); }
}
const courses = new Map();
export function courseOf(t) {
  if (courses.has(t)) return courses.get(t);
  const pts = [t.way[0]], w = t.way;
  for (let i = 1; i < w.length - 1; i++) { const [px, py] = w[i], u = [Math.sign(w[i - 1][0] - px), Math.sign(w[i - 1][1] - py)], v = [Math.sign(w[i + 1][0] - px), Math.sign(w[i + 1][1] - py)]; if (u[0] === -v[0] && u[1] === -v[1]) continue; for (let k = 0; k <= 6; k++) { const a = k / 6 * Math.PI / 2, p = 0.5 * (1 - Math.sin(a)), q = 0.5 * (1 - Math.cos(a)); pts.push([px + u[0] * p + v[0] * q, py + u[1] * p + v[1] * q]); } }
  pts.push(w.at(-1));
  const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = s.at(-1), point = (d) => { let i = 1; while (i < s.length - 1 && d > s[i]) i++; const l = s[i] - s[i - 1], k = l ? Math.min(1, Math.max(0, (d - s[i - 1]) / l)) : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; };
  const lifts = (above.get(t) || []).map(([x, y]) => { let best = 0, near = 9; for (let d = 0; d <= total; d += 0.05) { const [a, b] = point(d), e = Math.hypot(a - x, b - y); if (e < near) { near = e; best = d; } } return { d: best, ramp: Math.max(0.4, Math.min(1.7, Math.min(best, total - best) - 1.08)) }; });
  const lift = (d) => lifts.reduce((h, q) => Math.max(h, LIFT * smooth(Math.min(1, Math.max(0, 1 - (Math.abs(d - q.d) - 0.55) / q.ramp)))), 0);
  const course = { s, total, point, lifts, lift }; courses.set(t, course); return course;
}
// 駒が通る高さ。駅のマスの上では台の高さになる
export const rideHeight = (course, d) => { const end = Math.min(d, course.total - d), k = smooth(Math.min(1, Math.max(0, (0.72 - end) / 0.3))); return Math.max(BED + 0.05, course.lift(d) + BED + 0.05) * (1 - k) + DECK_Y * k; };

function rails(m, t, far) {
  const c = courseOf(t), colors = [...new Set(t.lines.map((l) => LINES[l][1]))], stops = new Set(c.s);
  if (colors.length > 1) for (let d = 0.5; d < c.total; d += 0.5) stops.add(d);
  if (!far) for (let d = 1; d < c.total; d += 1) stops.add(d - 0.5);
  for (const q of c.lifts) for (let e = -(q.ramp + 0.55); e <= q.ramp + 0.56; e += 0.22) if (q.d + e > 0 && q.d + e < c.total) stops.add(q.d + e);
  const under = far ? 0 : 0.42; stops.add(under); stops.add(c.total - under);              // 駅の台の下に隠れる分は作らない
  const cuts = [...stops].filter((d) => d >= under && d <= c.total - under).sort((a, b) => a - b).filter((d, i, l) => !i || d - l[i - 1] > 0.004);
  const spot = (d) => { const a = c.point(Math.max(0, d - 0.03)), b = c.point(Math.min(c.total, d + 0.03)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, p = c.point(d); return { d, x: p[0], z: p[1], y: c.lift(d), nx: -(b[1] - a[1]) / l, nz: (b[0] - a[0]) / l }; };
  const P = (s, o, h) => [s.x + s.nx * o, s.y + h, s.z + s.nz * o], at0 = (s, o, y) => [s.x + s.nx * o, y, s.z + s.nz * o];
  let a = spot(cuts[0]);
  for (let i = 1; i < cuts.length; i++) {
    const b = spot(cuts[i]), mid = (a.d + b.d) / 2, color = colors[Math.floor(mid / 0.5) % colors.length], flatTop = (o1, o2, h, k) => m.quad(P(a, o1, h), P(a, o2, h), P(b, o2, h), P(b, o1, h), k);
    if (far) { flatTop(-0.34, 0.34, 0.16, color); for (const q of [-1, 1]) { const e = q * 0.34; if (q > 0) m.quad(P(b, e, 0.16), P(a, e, 0.16), at0(a, e, 0), at0(b, e, 0), color); else m.quad(P(a, e, 0.16), P(b, e, 0.16), at0(b, e, 0), at0(a, e, 0), color); } a = b; continue; }
    flatTop(-0.27, 0.27, BED, 'ballast');
    const M = c.point(mid), water = wet(Math.round(M[0]), Math.round(M[1])), open = c.lifts.some((q) => Math.abs(mid - q.d) < 0.52), up = a.y > 0.01 || b.y > 0.01;
    for (const q of [-1, 1]) {
      const wall = (o, h1, h2, k, face = q) => { if (face > 0) m.quad(P(b, o, h2), P(a, o, h2), P(a, o, h1), P(b, o, h1), k); else m.quad(P(a, o, h2), P(b, o, h2), P(b, o, h1), P(a, o, h1), k); };
      const [i0, i1] = q > 0 ? [0.27, 0.36] : [-0.36, -0.27]; flatTop(i0, i1, 0.13, color); wall(q * 0.36, 0, 0.13, color); wall(q * 0.27, BED, 0.13, color, -q);
      const [r0, r1] = q > 0 ? [0.125, 0.175] : [-0.175, -0.125]; flatTop(r0, r1, 0.135, 'rail'); wall(r1, BED, 0.135, 'railD', 1); wall(r0, BED, 0.135, 'railD', -1);
      if (water || open) wall(q * 0.36, -0.13, 0, 'steel'); else if (up) { const o = q * 0.36; if (q > 0) m.quad(P(b, o, 0), P(a, o, 0), at0(a, o, 0), at0(b, o, 0), 'stone'); else m.quad(P(a, o, 0), P(b, o, 0), at0(b, o, 0), at0(a, o, 0), 'stone'); }
    }
    a = b;
  }
  if (far) return;
  for (let d = 0.5; d < c.total - 0.42; d += 0.25) { const s = spot(d), e = { ...s }, w = 0.045, tx = s.nz, tz = -s.nx, q = (o, k) => [e.x + e.nx * o + tx * k, e.y + (c.lift(d + k) - e.y) + BED + 0.013, e.z + e.nz * o + tz * k]; m.quad(q(-0.23, -w), q(0.23, -w), q(0.23, w), q(-0.23, w), 'tie'); }
  for (let d = 0.5; d < c.total; d += 1) { const [x, y] = c.point(d); if (wet(Math.round(x), Math.round(y))) { const s = spot(d); m.push({ x, y: SEA - 0.4, z: y, ry: Math.atan2(-s.nz, s.nx) }, (p) => { p.box(0.56, 0.68, 0.16, 0, 0, 0, 'concrete'); p.box(0.7, 0.09, 0.22, 0, 0.55, 0, 'concreteD'); }); } }
  for (const q of c.lifts) for (const e of [-0.52, 0.52]) { const s = spot(q.d + e); m.push({ x: s.x, z: s.z, ry: Math.atan2(-s.nz, s.nx) }, (p) => p.box(0.74, Math.max(0.05, s.y - 0.02), 0.1, 0, 0, 0, 'concrete')); }
}

// ── 駅
const decksOf = new Map();
const deckOf = (s) => { const k = s.kind + s.w + s.h; if (!decksOf.has(k)) decksOf.set(k, deck(s.kind, s.w, s.h)); return decksOf.get(k); };
export const stationAt = (s) => { const s0 = s.h ? 2 : s.w ? 1.3 : 0.98; return { x: s.x, y: DECK_Y - 0.01, z: s.y - (s.h ? 0.35 : s.w ? 0.24 : 0.24), s: s0 }; };
const railsIn = new Map(), stopsIn = new Map(), chunkOf = (x, y) => `${Math.floor((x - X0) / CHUNK)},${Math.floor((y - Y0) / CHUNK)}`;
for (const t of TRACKS) { const c = courseOf(t), [x, y] = c.point(c.total / 2), k = chunkOf(x, y); railsIn.set(k, [...(railsIn.get(k) || []), t]); }
for (const s of BOARD) { const k = chunkOf(s.x, s.y); stopsIn.set(k, [...(stopsIn.get(k) || []), s]); }

export const CHUNKS = [];
for (let j = 0; j * CHUNK < NY; j++) for (let i = 0; i * CHUNK < NX; i++) CHUNKS.push({ i, j, key: `${i},${j}`, x: X0 + (i + 0.5) * CHUNK, y: Y0 + (j + 0.5) * CHUNK });
// 区画ひとつ分の立体。land: 地面 / near: 近くで見る線路と駅 / small: 小物 / big: 建物と名所
export function buildChunk({ i, j, key }) {
  const land = new Mold(6000), near = new Mold(20000), small = new Mold(20000), big = new Mold(12000);
  for (let y = Y0 + j * CHUNK; y < Math.min(Y1 + 1, Y0 + (j + 1) * CHUNK); y++) for (let x = X0 + i * CHUNK; x < Math.min(X1 + 1, X0 + (i + 1) * CHUNK); x++) { ground(land, x, y); if (x === X0 || y === Y0 || x === X1 || y === Y1) rim(land, x, y); thing(small, big, x, y); }
  for (const t of railsIn.get(key) || []) rails(near, t, false);
  for (const s of stopsIn.get(key) || []) { near.stamp(deckOf(s), { x: s.x, z: s.y }); if (s.kind === 'city') near.stamp(STATION, stationAt(s)); }
  return { land, near, small, big };
}
export function buildFarRails() { const m = new Mold(20000); for (const t of TRACKS) rails(m, t, true); return m; }

// ── 水面。岸から離れるほど濃くする（位置と、岸までの近さ 0〜1）
export function buildWater() {
  const deep = new Float32Array((NX + 1) * (NY + 1)), pos = [], tint = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { let d = 36; for (let v = -6; v < 6; v++) for (let u = -6; u < 6; u++) { const x = X0 + i + u, y = Y0 + j + v; if (!wet(x, y)) { const a = u < 0 ? -u - 1 : u, b = v < 0 ? -v - 1 : v; d = Math.min(d, a * a + b * b); } } deep[j * (NX + 1) + i] = Math.sqrt(d) / 6; }
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
    if (!wet(x, y)) continue; const i = x - X0, j = y - Y0, q = [[0, 1], [1, 1], [1, 0], [0, 1], [1, 0], [0, 0]];
    for (const [a, b] of q) { pos.push(x - 0.5 + a, SEA, y - 0.5 + b); tint.push(deep[(j + b) * (NX + 1) + i + a]); }
  }
  return { pos, tint };
}
