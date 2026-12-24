// mold.js — 立体の部品を組み立てる道具。三角形の「位置・面の向き・色の番号」をためるだけで、描画方法には触れない。
// 向き: x は右、y は上、z は手前。1マス＝1。

const NAMES = [];
export const colorIndex = (name) => { let i = NAMES.indexOf(name); if (i < 0) { i = NAMES.length; NAMES.push(name); } return i; };
export const colorNames = () => NAMES;

const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
function matrix({ x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, sx = s, sy = s, sz = s }) {
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
  return [c * e * sx, -c * f * sy, d * sz, x, (a * f + b * e * d) * sx, (a * e - b * f * d) * sy, -b * c * sz, y, (b * f - a * e * d) * sx, (b * e + a * f * d) * sy, a * c * sz, z];
}
const mul = (m, n) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o.push(m[r * 4] * n[c] + m[r * 4 + 1] * n[4 + c] + m[r * 4 + 2] * n[8 + c] + (c === 3 ? m[r * 4 + 3] : 0)); return o; };

export class Mold {
  constructor(size = 3000) { this.p = new Float32Array(size * 3); this.n = new Float32Array(size * 3); this.c = new Uint8Array(size * 2); this.count = 0; this.m = ID; this.shade = 0; }
  room(k) {
    const need = this.count + k; if (need * 2 <= this.c.length) return;
    const size = Math.max(need, this.c.length); for (const [key, w, T] of [['p', 3, Float32Array], ['n', 3, Float32Array], ['c', 2, Uint8Array]]) { const next = new T(size * w); next.set(this[key].subarray(0, this.count * w)); this[key] = next; }
  }
  push(at, draw) { const old = this.m; this.m = mul(old, matrix(at)); draw(this); this.m = old; return this; }
  vertex(x, y, z, nx, ny, nz, color) {
    const m = this.m, i = this.count * 3, { p, n } = this;
    p[i] = m[0] * x + m[1] * y + m[2] * z + m[3]; p[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; p[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    const a = m[0] * nx + m[1] * ny + m[2] * nz, b = m[4] * nx + m[5] * ny + m[6] * nz, c = m[8] * nx + m[9] * ny + m[10] * nz, l = Math.hypot(a, b, c) || 1;
    n[i] = a / l; n[i + 1] = b / l; n[i + 2] = c / l; this.c[this.count * 2] = color; this.c[this.count * 2 + 1] = this.shade; this.count++;
  }
  tri(a, b, c, color, na, nb, nc) {
    this.room(3); const k = typeof color === 'number' ? color : colorIndex(color);
    if (!na) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; na = nb = nc = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; }
    this.vertex(...a, ...na, k); this.vertex(...b, ...nb, k); this.vertex(...c, ...nc, k);
  }
  quad(a, b, c, d, color) { const k = colorIndex(color); this.tri(a, b, c, k); this.tri(a, c, d, k); return this; }
  // 直方体。x, z は中心、y は底。top を渡すと上面だけ別の色、taper で上を細くする
  box(w, h, d, x, y, z, color, { top = color, taper = 1, taperZ = taper } = {}) {
    const a = w / 2, b = d / 2, e = a * taper, f = b * taperZ, Y = y + h;
    this.quad([x - a, y, z + b], [x + a, y, z + b], [x + e, Y, z + f], [x - e, Y, z + f], color); this.quad([x + a, y, z - b], [x - a, y, z - b], [x - e, Y, z - f], [x + e, Y, z - f], color);
    this.quad([x + a, y, z + b], [x + a, y, z - b], [x + e, Y, z - f], [x + e, Y, z + f], color); this.quad([x - a, y, z - b], [x - a, y, z + b], [x - e, Y, z + f], [x - e, Y, z - f], color);
    if (taper || taperZ) this.quad([x - e, Y, z + f], [x + e, Y, z + f], [x + e, Y, z - f], [x - e, Y, z - f], top); return this;
  }
  // 回転体。profile は [半径, 高さ] を下から上へ
  lathe(profile, seg, x, y, z, color, smooth = true) {
    const k = colorIndex(color), N = profile.map(([r, h], i) => { const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)], l = Math.hypot(b[1] - a[1], b[0] - a[0]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
    for (let j = 0; j < seg; j++) {
      const t0 = j / seg * Math.PI * 2, t1 = (j + 1) / seg * Math.PI * 2, C = [Math.cos(t0), Math.cos(t1)], S = [Math.sin(t0), Math.sin(t1)];
      for (let i = 0; i + 1 < profile.length; i++) {
        const [r0, h0] = profile[i], [r1, h1] = profile[i + 1], P = (r, h, e) => [x + r * C[e], y + h, z + r * S[e]], Q = (v, e) => [v[0] * C[e], v[1], v[0] * S[e]];
        if (r0 > 1e-6) { if (smooth) this.tri(P(r0, h0, 0), P(r1, h1, 0), P(r0, h0, 1), k, Q(N[i], 0), Q(N[i + 1], 0), Q(N[i], 1)); else this.tri(P(r0, h0, 0), P(r1, h1, 0), P(r0, h0, 1), k); }
        if (r1 > 1e-6) { if (smooth) this.tri(P(r1, h1, 0), P(r1, h1, 1), P(r0, h0, 1), k, Q(N[i + 1], 0), Q(N[i + 1], 1), Q(N[i], 1)); else this.tri(P(r1, h1, 0), P(r1, h1, 1), P(r0, h0, 1), k); }
      }
    }
    return this;
  }
  cyl(r, h, x, y, z, color, { seg = 10, r2 = r, cap = color } = {}) { this.lathe([[r, 0], [r2, h]], seg, x, y, z, color); if (r2 > 0) this.lathe([[r2, 0], [0, 0.0001]], seg, x, y + h, z, cap, false); return this; }
  cone(r, h, x, y, z, color, seg = 8) { return this.lathe([[r, 0], [0, h]], seg, x, y, z, color, seg > 6); }
  ball(r, x, y, z, color, { sx = 1, sy = 1, sz = 1, seg = 9, rings = 5 } = {}) {
    return this.push({ x, y, z, sx, sy, sz }, (m) => m.lathe(Array.from({ length: rings + 1 }, (_, i) => { const t = i / rings * Math.PI; return [r * Math.sin(t), -r * Math.cos(t)]; }), seg, 0, 0, 0, color));
  }
  // 切妻屋根（棟は x 方向）。hip を渡すと寄棟
  roof(w, h, d, x, y, z, color, { hip = 0, wall = color } = {}) {
    const a = w / 2, b = d / 2, e = a - hip, Y = y + h;
    this.quad([x - a, y, z + b], [x + a, y, z + b], [x + e, Y, z], [x - e, Y, z], color); this.quad([x + a, y, z - b], [x - a, y, z - b], [x - e, Y, z], [x + e, Y, z], color);
    this.tri([x + a, y, z + b], [x + a, y, z - b], [x + e, Y, z], hip ? color : wall); this.tri([x - a, y, z - b], [x - a, y, z + b], [x - e, Y, z], hip ? color : wall); return this;
  }
  // 上から見た形（凸多角形, [x, z] を反時計回りに見える順で）を y0 から y1 まで立ち上げる
  prism(points, y0, y1, color, { top = color, bevel = 0 } = {}) {
    const n = points.length, cx = points.reduce((s, q) => s + q[0], 0) / n, cz = points.reduce((s, q) => s + q[1], 0) / n, inset = bevel ? points.map(([x, z]) => { const l = Math.hypot(x - cx, z - cz) || 1; return [x - (x - cx) / l * bevel, z - (z - cz) / l * bevel]; }) : points, ym = y1 - bevel;
    points.forEach(([x, z], i) => {
      const j = (i + 1) % n, [u, v] = points[j], [a, b] = inset[i], [c, d] = inset[j];
      this.quad([u, y0, v], [x, y0, z], [x, ym, z], [u, ym, v], color); if (bevel) this.quad([u, ym, v], [x, ym, z], [a, y1, b], [c, y1, d], top);
      this.tri([cx, y1, cz], [c, y1, d], [a, y1, b], top);
    });
    return this;
  }
  // 正面から見た形（中心から見通せる多角形, [x, y]）に、奥行き z0〜z1 の厚みをつける
  slab(points, z0, z1, color, { side = color } = {}) {
    const n = points.length, cx = points.reduce((s, q) => s + q[0], 0) / n, cy = points.reduce((s, q) => s + q[1], 0) / n;
    let area = 0; points.forEach(([x, y], i) => { const [u, v] = points[(i + 1) % n]; area += x * v - u * y; }); const q = area < 0 ? [...points].reverse() : points;
    q.forEach(([x, y], i) => { const [u, v] = q[(i + 1) % n]; this.tri([cx, cy, z1], [x, y, z1], [u, v, z1], color); this.tri([cx, cy, z0], [u, v, z0], [x, y, z0], color); this.quad([x, y, z0], [u, v, z0], [u, v, z1], [x, y, z1], side); });
    return this;
  }
  // 点をつなぐ丸い棒
  tube(points, r, color, { seg = 6, closed = false } = {}) {
    const pts = closed ? [...points, points[0]] : points, k = colorIndex(color), rings = pts.map((q, i) => {
      const a = pts[i ? i - 1 : closed ? pts.length - 2 : 0], b = pts[i < pts.length - 1 ? i + 1 : closed ? 1 : i], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...t) || 1; t.forEach((v, j) => { t[j] = v / l; });
      const up = Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], u = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]], m = Math.hypot(...u) || 1; u.forEach((v, j) => { u[j] = v / m; });
      const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
      return Array.from({ length: seg }, (_, j) => { const c = Math.cos(j / seg * 6.28319), s = Math.sin(j / seg * 6.28319), d = [0, 1, 2].map((e) => u[e] * c + w[e] * s); return { p: d.map((v, e) => q[e] + v * r), n: d }; });
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) { const a = rings[i][j], b = rings[i][(j + 1) % seg], c = rings[i + 1][(j + 1) % seg], d = rings[i + 1][j]; this.tri(a.p, b.p, c.p, k, a.n, b.n, c.n); this.tri(a.p, c.p, d.p, k, a.n, c.n, d.n); }
    return this;
  }
  // できあがった型 other を、この型の中に置く
  stamp(other, at, shade = 0) {
    this.room(other.count); const m = mul(this.m, matrix(at)), { p, n } = this, q = other.p, o = other.n;
    const r = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], sx = r[0] ** 2 + r[3] ** 2 + r[6] ** 2, sy = r[1] ** 2 + r[4] ** 2 + r[7] ** 2, sz = r[2] ** 2 + r[5] ** 2 + r[8] ** 2;
    for (let i = 0, j = this.count * 3; i < other.count * 3; i += 3, j += 3) {
      const x = q[i], y = q[i + 1], z = q[i + 2], a = o[i] / sx, b = o[i + 1] / sy, c = o[i + 2] / sz;
      p[j] = m[0] * x + m[1] * y + m[2] * z + m[3]; p[j + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; p[j + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
      const u = r[0] * a + r[1] * b + r[2] * c, v = r[3] * a + r[4] * b + r[5] * c, w = r[6] * a + r[7] * b + r[8] * c, l = Math.hypot(u, v, w) || 1; n[j] = u / l; n[j + 1] = v / l; n[j + 2] = w / l;
    }
    for (let i = 0; i < other.count; i++) { this.c[(this.count + i) * 2] = other.c[i * 2]; this.c[(this.count + i) * 2 + 1] = shade; }
    this.count += other.count; return this;
  }
}
// 角の丸い四角（上から見た形）
export function rounded(w, d, r, seg = 3) {
  const out = []; for (const [cx, cz, a] of [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 1], [-w / 2 + r, -d / 2 + r, 2], [w / 2 - r, -d / 2 + r, 3]]) for (let i = 0; i <= seg; i++) { const t = (a + i / seg) * Math.PI / 2; out.push([cx + r * Math.cos(t), cz + r * Math.sin(t)]); }
  return out;
}
