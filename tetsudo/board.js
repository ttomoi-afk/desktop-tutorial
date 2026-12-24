// board.js — 盤面の表示（canvas）。地形・線路・駅・駒を描き、拡大縮小と駒の移動を受け持つ。
// 地形と線路は少し広めに描いた「下絵」を使い回し、駒や印だけを毎回描く。
import { BOARD, LINES, TRACKS, headingOf, idOf, wayOf } from './map.js';
import { GROUND, OBJECTS } from './land.js';
import { TRAIN, sprites } from './art.js';

const KY = 0.82;                                         // 斜めから見下ろすので、縦を少し縮める
const COLS = GROUND[0].length, ROWS = GROUND.length;
const INK = '#2b211d', FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Yu Gothic UI", sans-serif';
const GRASS = {
  spring: ['#b5dd84', '#acd67a', '#d9dccb'], summer: ['#93cf6d', '#89c763', '#d6dac8'], autumn: ['#d9cf83', '#d0c578', '#dfd8c6'], winter: ['#dfe8dc', '#d5e0d3', '#e6e8e6'],
};
const TILE = { plus: ['#2f7fe0', '#1b57a6'], minus: ['#e5383b', '#a51d23'], card: ['#f5b81f', '#b97f05'], shop: ['#8a51c4', '#5d3190'], city: ['#fffdf6', '#b9ae9c'] };
const MARK = { plus: '＋', minus: '－', card: '★', shop: '店' };
const at = (x, y) => (y < 0 || x < 0 || y >= ROWS || x >= COLS ? GROUND[Math.min(ROWS - 1, Math.max(0, y))][Math.min(COLS - 1, Math.max(0, x))] : GROUND[y][x]);
const wet = (x, y) => { const c = at(x, y); return c === '~' || c === 'r'; };
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pos = (id) => [BOARD[id].x, BOARD[id].y * KY];
// 全体を見ているときに名前を出す駅（重なる分は後ろから省く）
const GUIDE = ['大阪・梅田', '天王寺', '関西空港', '高槻', '河内長野', '岸和田', '堺', 'なんば', '京橋', '新大阪', '箕面', '樟葉', '石切', '富田林', '夢洲', 'みさき公園'].map((n) => idOf[n]);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── 線路が重なるマス（立体交差）と、水の上のマス（橋）
const crossings = [], decks = [];
{
  const seen = new Map();
  TRACKS.forEach((t) => {
    for (let i = 1; i < t.way.length; i++) {
      const [x1, y1] = t.way[i - 1], [x2, y2] = t.way[i], n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)), axis = y1 === y2 ? 'H' : 'V';
      for (let k = 1; k < n; k++) {
        const x = x1 + (x2 - x1) * k / n, y = y1 + (y2 - y1) * k / n, key = `${x},${y}`, old = seen.get(key);
        if (wet(x, y)) decks.push([x, y, axis]);
        if (old) crossings.push([x, y, axis === 'V' ? t : old]); else seen.set(key, t);
      }
    }
  });
}

// ── 駅名の札を、駅・線路・ほかの札となるべく重ならない位置に置く
const labels = (() => {
  const tiles = BOARD.map((s) => [s.x - s.w - 0.5, (s.y - s.h - 0.5) * KY, s.x + s.w + 0.5, (s.y + s.h + 0.5) * KY + 0.1]);
  const rails = TRACKS.flatMap((t) => t.way.slice(1).map((b, i) => { const a = t.way[i]; return [Math.min(a[0], b[0]) - 0.3, Math.min(a[1], b[1]) * KY - 0.25, Math.max(a[0], b[0]) + 0.3, Math.max(a[1], b[1]) * KY + 0.25]; }));
  const art = sprites('spring'), sights = [];            // 名所の絵も、なるべく札で隠さない
  OBJECTS.forEach((line, y) => [...line].forEach((ch, x) => { if ('ATUWPVOLRQdSrcHGKoelvgmqnx'.includes(ch)) sights.push([x - 0.5, (y + 0.5) * KY - Math.min(1.6, art[ch].h / 100), x - 0.5 + art[ch].w, (y + 0.5) * KY]); }));
  const over = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w > 0 && h > 0 ? w * h : 0; };
  const done = [], out = [];
  for (const s of [...BOARD].sort((a, b) => b.next.length - a.next.length || (b.kind === 'city') - (a.kind === 'city'))) {
    const big = s.kind === 'city' || s.w > 0, size = big ? 0.4 : 0.34, w = [...s.name].length * size + 0.24, h = size + 0.16;
    const L = s.x - s.w - 0.5, R = s.x + s.w + 0.5, T = (s.y - s.h - 0.5) * KY, B = (s.y + s.h + 0.5) * KY + 0.12, X = s.x, Y = s.y * KY;
    let best = null;
    [[X, B + h / 2], [X, T - h / 2], [R + w / 2 + 0.04, Y], [L - w / 2 - 0.04, Y], [R + w / 2 - 0.35, B + h / 2 - 0.05], [L - w / 2 + 0.35, B + h / 2 - 0.05], [R + w / 2 - 0.35, T - h / 2], [L - w / 2 + 0.35, T - h / 2]].forEach(([x, y], i) => {
      const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      let cost = i * 0.05;
      for (const t of tiles) cost += over(box, t) * 14;
      for (const t of rails) cost += over(box, t) * 1.3;
      for (const t of sights) cost += over(box, t) * 4;
      for (const t of done) cost += over(box, t) * 22;
      if (!best || cost < best.cost) best = { cost, x, y, w, h, size, big, box };
    });
    done.push(best.box); out[s.id] = best;
  }
  return out;
})();

export function createBoard(canvas, { onStation }) {
  const ctx = canvas.getContext('2d'), layer = document.createElement('canvas'), lx = layer.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let season = 'spring', owners = [], fresh = false, area = null;   // area: 下絵が覆う範囲と倍率

  // ── 絵の読み込みと、倍率ごとの下ごしらえ
  const pictures = new Map();                            // 名前 → { img, w, h }
  const load = (key, svg, w, h, x0 = 0, y0 = 0) => {
    const img = new Image();
    img.onload = () => { pictures.set(key, { img, w, h }); fresh = false; paint(); };
    img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 100}" height="${h * 100}" viewBox="${x0} ${y0} ${w * 100} ${h * 100}">${svg}</svg>`)}`;
  };
  const loadSeason = (name) => { if (pictures.has(name)) return; pictures.set(name, true); for (const [k, s] of Object.entries(sprites(name))) load(name + k, s.svg, s.w + 0.1, s.h / 100 + 0.1, -5, -5); };
  load('pest', PEST.replaceAll('var(--pest)', '#7d5ba6'), 1, 1); load('huge', PEST.replaceAll('var(--pest)', '#c0143c'), 1, 1);
  let stock = { z: 0, map: new Map() };
  function stamp(c, key, x, y, z, flip) {                // x, y は絵の左下
    const pic = pictures.get(key); if (!pic?.img) return;
    const zz = Math.round(z * dpr); if (stock.z !== zz) stock = { z: zz, map: new Map() };
    let bmp = stock.map.get(key);
    if (!bmp) {
      bmp = document.createElement('canvas'); bmp.width = Math.max(1, Math.ceil(pic.w * zz)); bmp.height = Math.max(1, Math.ceil(pic.h * zz));
      bmp.getContext('2d').drawImage(pic.img, 0, 0, bmp.width, bmp.height); stock.map.set(key, bmp);
    }
    if (flip) { c.save(); c.translate(x + pic.w, y - pic.h); c.scale(-1, 1); c.drawImage(bmp, 0, 0, pic.w, pic.h); c.restore(); } else c.drawImage(bmp, x, y - pic.h, pic.w, pic.h);
  }

  // ── 下絵
  const box = (c, x, y, w, h, r) => { const [a, b, d, e] = Array.isArray(r) ? r : [r, r, r, r]; c.beginPath(); c.moveTo(x + a, y); c.arcTo(x + w, y, x + w, y + h, b); c.arcTo(x + w, y + h, x, y + h, d); c.arcTo(x, y + h, x, y, e); c.arcTo(x, y, x + w, y, a); c.closePath(); };
  const trace = (c, way) => { c.beginPath(); c.moveTo(way[0][0], way[0][1] * KY); for (let i = 1; i < way.length - 1; i++) c.arcTo(way[i][0], way[i][1] * KY, way[i + 1][0], way[i + 1][1] * KY, 0.4); c.lineTo(way.at(-1)[0], way.at(-1)[1] * KY); };
  function rail(c, t, far) {
    const colors = [...new Set(t.lines.map((l) => LINES[l][1]))];
    const line = (w, color) => { c.lineWidth = w; c.strokeStyle = color; c.stroke(); };
    if (far) { line(0.55, colors[0]); return; }
    line(0.72, 'rgb(40 30 20 / .28)');
    colors.forEach((color, i) => { if (i) { c.setLineDash([0.5, 0.5 * (colors.length - 1)]); c.lineDashOffset = -0.5 * i; } line(0.64, color); c.setLineDash([]); });
    line(0.44, '#fffdf8'); line(0.32, '#6b5f58'); line(0.24, '#fffdf8');
    c.setLineDash([0.09, 0.16]); line(0.4, '#6b5f58'); c.setLineDash([]);
  }
  function tile(c, s, far) {
    const [top, side] = TILE[s.kind], w = s.w * 2 + 0.94, h = (s.h * 2 + 1) * KY - 0.06, x = s.x - w / 2, y = s.y * KY - h / 2;
    if (far) { c.fillStyle = INK; c.fillRect(x - 0.12, y - 0.12, w + 0.24, h + 0.24); c.fillStyle = owners[s.id] || top; c.fillRect(x, y, w, h); return; }
    box(c, x, y + 0.13, w, h, 0.14); c.fillStyle = side; c.fill(); c.lineWidth = 0.05; c.strokeStyle = INK; c.stroke();
    box(c, x, y, w, h, 0.14); c.fillStyle = top; c.fill(); c.stroke();
    if (s.kind === 'city') {                             // 物件の駅: 小さな駅舎。独占すると屋根と看板がその人の色になる
      const k = s.h ? 1.9 : s.w ? 1.15 : 1, X = s.x, Y = s.y * KY + 0.27 * k, color = owners[s.id];
      if (color) { box(c, x + 0.08, y + 0.08, w - 0.16, h - 0.16, 0.1); c.fillStyle = color; c.globalAlpha = 0.28; c.fill(); c.globalAlpha = 1; }
      c.fillStyle = '#fbe9c6'; c.fillRect(X - 0.3 * k, Y - 0.34 * k, 0.6 * k, 0.34 * k); c.strokeRect(X - 0.3 * k, Y - 0.34 * k, 0.6 * k, 0.34 * k);
      c.fillStyle = '#7a5a44'; c.fillRect(X - 0.08 * k, Y - 0.2 * k, 0.16 * k, 0.2 * k); c.fillStyle = '#8fcbe4'; c.fillRect(X - 0.24 * k, Y - 0.24 * k, 0.11 * k, 0.12 * k); c.fillRect(X + 0.13 * k, Y - 0.24 * k, 0.11 * k, 0.12 * k);
      c.beginPath(); c.moveTo(X - 0.39 * k, Y - 0.33 * k); c.lineTo(X - 0.24 * k, Y - 0.58 * k); c.lineTo(X + 0.24 * k, Y - 0.58 * k); c.lineTo(X + 0.39 * k, Y - 0.33 * k); c.closePath(); c.fillStyle = color || '#f08a24'; c.fill(); c.stroke();
    } else {
      c.fillStyle = '#fff'; c.font = `800 ${s.kind === 'shop' ? 0.5 : 0.62}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(MARK[s.kind], s.x, s.y * KY + 0.03);
    }
  }
  function plate(c, l, name) {
    box(c, l.x - l.w / 2, l.y - l.h / 2, l.w, l.h, l.h * 0.2); c.fillStyle = 'rgb(255 255 255 / .94)'; c.fill(); c.lineWidth = l.h * 0.055; c.strokeStyle = 'rgb(43 33 29 / .55)'; c.stroke();
    c.fillStyle = INK; c.font = `${l.big ? 800 : 500} ${l.size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, l.x, l.y + l.h * 0.04);
  }
  const rough = document.createElement('canvas'), rx = rough.getContext('2d'); let roughFor = '';
  function drawLayer(x0, y0, w, h, z, layer, c) {
    const W = Math.ceil(w * z * dpr), H = Math.ceil(h * z * dpr), far = z < 13;
    if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
    c.setTransform(z * dpr, 0, 0, z * dpr, -x0 * z * dpr, -y0 * z * dpr); c.lineJoin = 'round'; c.lineCap = 'butt';
    const cx0 = Math.floor(x0 - 0.5), cx1 = Math.ceil(x0 + w + 0.5), cy0 = Math.floor(y0 / KY - 0.5), cy1 = Math.ceil((y0 + h) / KY + 0.5), e = 0.6 / z;
    const [g1, g2, town] = GRASS[season];
    c.fillStyle = '#4fb0dc'; c.fillRect(x0, y0, w, h);
    for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) {
      const g = at(x, y), X = x - 0.5, Y = (y - 0.5) * KY;
      if (g === '~' || g === 'r') {
        if (g === 'r') { c.fillStyle = '#79cbec'; c.fillRect(X, Y, 1 + e, KY + e); }
        const n = hash(x, y);
        if (!far && n < 0.16) { c.strokeStyle = 'rgb(255 255 255 / .5)'; c.lineWidth = 0.05; c.beginPath(); c.moveTo(X + 0.2, Y + 0.3 + n); c.quadraticCurveTo(X + 0.35, Y + 0.18 + n, X + 0.5, Y + 0.3 + n); c.quadraticCurveTo(X + 0.65, Y + 0.42 + n, X + 0.8, Y + 0.3 + n); c.stroke(); }
        continue;
      }
      const u = wet(x, y - 1), d = wet(x, y + 1), l = wet(x - 1, y), r = wet(x + 1, y);
      c.fillStyle = g === ',' ? town : ((x >> 1) + (y >> 1)) & 1 ? g1 : g2;
      if (far || !(u || d || l || r)) { c.fillRect(X, Y, 1 + e, KY + e); continue; }
      // 水辺: 角を丸め、手前の岸には崖をつける
      const R = 0.36, round = [u && l ? R : 0, u && r ? R : 0, d && r ? R : 0, d && l ? R : 0], top = c.fillStyle;
      if (d) { box(c, X, Y + 0.05, 1 + (r ? 0 : e), KY + 0.17, [0, 0, r ? R : 0, l ? R : 0]); c.fillStyle = '#fff'; c.globalAlpha = 0.55; c.fill(); c.globalAlpha = 1; box(c, X, Y, 1 + (r ? 0 : e), KY + 0.15, [0, 0, r ? R : 0, l ? R : 0]); c.fillStyle = '#a57f55'; c.fill(); }
      box(c, X, Y, 1 + (r ? 0 : e), KY + (d ? 0 : e), round); c.fillStyle = top; c.fill();
    }
    // 橋げた → 線路 → 立体交差
    const seen = (x, y, m = 1) => x > cx0 - m && x < cx1 + m && y > cy0 - m && y < cy1 + m;
    if (!far) for (const [x, y, axis] of decks) if (seen(x, y)) { c.fillStyle = '#8d959c'; if (axis === 'H') { c.fillRect(x - 0.5, y * KY - 0.4, 1 + e, 0.92); c.fillStyle = '#6d757c'; c.fillRect(x - 0.12, y * KY + 0.4, 0.24, 0.34); } else c.fillRect(x - 0.42, (y - 0.5) * KY, 0.84, KY + e); }
    for (const t of TRACKS) {
      const xs = t.way.map((q) => q[0]), ys = t.way.map((q) => q[1]);
      if (Math.max(...xs) < cx0 || Math.min(...xs) > cx1 || Math.max(...ys) < cy0 || Math.min(...ys) > cy1) continue;
      trace(c, t.way); rail(c, t, far);
    }
    if (!far) for (const [x, y, t] of crossings) if (seen(x, y)) {
      c.fillStyle = 'rgb(40 30 20 / .35)'; c.fillRect(x - 0.52, (y - 0.5) * KY, 1.04, KY); c.fillStyle = '#c9c3b8'; c.fillRect(x - 0.42, (y - 0.5) * KY, 0.84, KY);
      c.beginPath(); c.moveTo(x, (y - 0.5) * KY); c.lineTo(x, (y + 0.5) * KY); rail(c, t, false);
    }
    // 駅と飾りを奥の行から順に
    const rows = new Map(); for (const s of BOARD) if (seen(s.x, s.y, 3)) rows.set(s.y + s.h, [...(rows.get(s.y + s.h) || []), s]);
    for (let y = cy0; y <= cy1 + 3; y++) {
      for (const s of rows.get(y) || []) tile(c, s, far);
      const line = OBJECTS[y]; if (!line || z < 6) continue;
      for (let x = Math.max(0, cx0 - 3); x <= Math.min(cx1, line.length - 1); x++) if (line[x] !== ' ' && !(far && 'tspbfyhijk'.includes(line[x]))) stamp(c, season + line[x], x - 0.55, (y + 0.5) * KY + 0.02, z);
    }
    for (const s of BOARD) if (seen(s.x, s.y, 4) && (z >= 25 || (z >= 15 && labels[s.id].big))) plate(c, labels[s.id], s.name);
  }

  // ── 視点（中心 x, y と、1マスの画素数 z）
  const cam = { x: COLS / 2, y: ROWS * KY / 2, z: 34 };
  let size = { w: 1, h: 1 }, anim = 0, pad = 0, queued = 0, settle = 0, moving = false;   // pad: 下の操作パネルに隠れる高さ
  const fitZoom = () => Math.min(size.w / (COLS - 10), (size.h - pad) / (ROWS * KY - 6));
  const view = () => ({ w: size.w / cam.z, h: size.h / cam.z, x: cam.x - size.w / 2 / cam.z, y: cam.y + pad / 2 / cam.z - size.h / 2 / cam.z });
  const paint = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); };
  function clamp() { cam.z = Math.min(90, Math.max(fitZoom() * 0.9, cam.z)); cam.x = Math.min(COLS - 2, Math.max(1, cam.x)); cam.y = Math.min(ROWS * KY - 1, Math.max(1, cam.y)); }
  function draw() {
    const v = view(), inside = area && v.x >= area.x && v.y >= area.y && v.x + v.w <= area.x + area.w && v.y + v.h <= area.y + area.h;
    if (!area || (!moving && (!fresh || !inside || area.z !== cam.z))) {
      const m = 0.24; area = { x: v.x - v.w * m, y: v.y - v.h * m, w: v.w * (1 + m * 2), h: v.h * (1 + m * 2), z: cam.z }; fresh = true;
      drawLayer(area.x, area.y, area.w, area.h, area.z, layer, lx);
    }
    const k = cam.z * dpr, R = 9;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true;
    if (moving && !inside) {
      if (roughFor !== season + pictures.size + owners) { roughFor = season + pictures.size + owners; drawLayer(-R, -R, COLS + R * 2, ROWS * KY + R * 2, 7, rough, rx); }
      ctx.fillStyle = GRASS[season][0]; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(rough, (-R - v.x) * k, (-R - v.y) * k, (COLS + R * 2) * k, (ROWS * KY + R * 2) * k);
    }
    ctx.drawImage(layer, (area.x - v.x) * k, (area.y - v.y) * k, area.w * k, area.h * k);
    ctx.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
    overlay(ctx, v);
    if ((nexts.length || goal >= 0) && !calm) paint2();
  }
  // 点滅する印のために、ゆっくり描き直す
  let slow = 0; const paint2 = () => { if (!slow) slow = setTimeout(() => { slow = 0; if (!document.hidden && canvas.offsetParent) paint(); }, nexts.length ? 50 : 110); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); });
  function resize() { const r = canvas.getBoundingClientRect(); size = { w: r.width || 1, h: r.height || 1 }; canvas.width = Math.round(size.w * dpr); canvas.height = Math.round(size.h * dpr); clamp(); draw(); }
  const zooming = () => { moving = true; clearTimeout(settle); settle = setTimeout(() => { moving = false; paint(); }, 160); };
  function flyTo(x, y, z = cam.z, ms = 450) {
    cancelAnimationFrame(anim);
    const from = { ...cam }, t0 = performance.now(), to = { x, y, z };
    if (!ms || document.hidden || calm) { Object.assign(cam, to); clamp(); paint(); return; }
    const tick = (now) => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms)), k = t * t * (3 - 2 * t);
      for (const a of ['x', 'y', 'z']) cam[a] = from[a] + (to[a] - from[a]) * k;
      moving = t < 1; clamp(); draw();
      if (t < 1) anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  }

  // ── 指とマウスの操作（1本で移動、2本で拡大）
  const fingers = new Map(); let dragged = 0;
  const toMap = (px, py) => { const r = canvas.getBoundingClientRect(), v = view(); return [v.x + (px - r.left) / cam.z, v.y + (py - r.top) / cam.z]; };
  const zoomAt = (px, py, k) => { const [x, y] = toMap(px, py); cam.z *= k; clamp(); const [x2, y2] = toMap(px, py); cam.x += x - x2; cam.y += y - y2; clamp(); zooming(); paint(); };
  canvas.addEventListener('pointerdown', (e) => { cancelAnimationFrame(anim); moving = false; if (!fingers.size) dragged = 0; fingers.set(e.pointerId, [e.clientX, e.clientY]); });
  canvas.addEventListener('pointermove', (e) => {
    const old = fingers.get(e.pointerId); if (!old) return;
    const others = [...fingers].filter(([id]) => id !== e.pointerId).map(([, q]) => q), dx = e.clientX - old[0], dy = e.clientY - old[1];
    dragged += Math.hypot(dx, dy);
    if (dragged > 6 && !canvas.hasPointerCapture(e.pointerId)) canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (others.length) {
      const o = others[0], before = Math.hypot(old[0] - o[0], old[1] - o[1]), after = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
      if (before > 0) zoomAt((e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2, after / before);
    } else if (dragged > 6) { cam.x -= dx / cam.z; cam.y -= dy / cam.z; clamp(); paint(); }
  });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, (e) => fingers.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  canvas.addEventListener('click', (e) => {
    if (dragged > 6) return;
    const [x, y] = toMap(e.clientX, e.clientY), reach = Math.max(0.35, 14 / cam.z);
    const arrow = nexts.map((n) => ({ id: n.id, d: Math.hypot(n.x - x, n.y - y) })).sort((a, b) => a.d - b.d)[0];
    if (arrow && arrow.d < Math.max(0.55, 20 / cam.z)) return onStation(arrow.id);
    let best = null;
    for (const s of BOARD) { const d = Math.hypot(Math.max(0, Math.abs(s.x - x) - s.w - 0.45), Math.max(0, Math.abs(s.y * KY - y) - (s.h + 0.5) * KY)); if (d < reach && (!best || d < best.d)) best = { d, id: s.id }; }
    if (best) onStation(best.id);
  });
  new ResizeObserver(resize).observe(canvas);
  document.fonts?.ready.then(() => { fresh = false; paint(); });

  // ── 駒と印
  let tokens = [], front = 0, goal = -1, ends = [], trail = null, nexts = [];
  const slot = (i, n) => (n < 2 ? [0, 0] : [[-0.34, -0.12], [0.34, -0.12], [-0.34, 0.24], [0.34, 0.24]][i]);
  function overlay(c, v) {
    const beat = calm ? 0.5 : (Math.sin(performance.now() / 260) + 1) / 2, k = Math.max(1, 15 / cam.z);   // 引いて見たときも駒と印は小さくしすぎない
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (trail?.length > 1) { c.beginPath(); c.moveTo(...pos(trail[0])); trail.slice(1).forEach((id, i) => { wayOf(trail[i], id).forEach(([x, y]) => c.lineTo(x, y * KY)); c.lineTo(...pos(id)); }); c.lineWidth = 0.3 * k; c.strokeStyle = 'rgb(255 208 46 / .85)'; c.stroke(); }
    for (const id of ends) {
      const s = BOARD[id], w = s.w * 2 + 1.1, h = (s.h * 2 + 1) * KY + 0.12;
      box(c, s.x - w / 2, s.y * KY - h / 2, w, h, 0.2); c.lineWidth = 0.13 * k; c.strokeStyle = id === goal ? '#d7141a' : '#ffd02e'; c.stroke(); c.lineWidth = 0.04 * k; c.strokeStyle = INK; box(c, s.x - w / 2 - 0.08, s.y * KY - h / 2 - 0.08, w + 0.16, h + 0.16, 0.26); c.stroke();
    }
    if (goal >= 0) {
      const [x, y] = pos(goal), s = BOARD[goal];
      c.beginPath(); c.ellipse(x, y, (s.w + 0.85) * k + beat * 0.15, (s.h * KY + 0.72) * k + beat * 0.12, 0, 0, 7); c.lineWidth = 0.13 * k; c.strokeStyle = '#d7141a'; c.stroke();
      const f = (dx, dy) => [x + dx * k, y + dy * k];
      c.beginPath(); c.moveTo(...f(0, -0.1)); c.lineTo(...f(0, -1.75)); c.lineWidth = 0.09 * k; c.strokeStyle = INK; c.stroke();
      c.beginPath(); c.moveTo(...f(0, -1.75)); c.lineTo(...f(1.05, -1.42 - beat * 0.06)); c.lineTo(...f(0, -1.05)); c.closePath(); c.fillStyle = '#d7141a'; c.fill(); c.lineWidth = 0.06 * k; c.stroke();
    }
    for (const n of nexts) {
      c.save(); c.translate(n.x, n.y); c.rotate({ right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[n.dir]); c.translate(beat * 0.12, 0); c.scale(k, k);
      c.beginPath(); c.moveTo(-0.34, -0.2); c.lineTo(0.02, -0.2); c.lineTo(0.02, -0.42); c.lineTo(0.46, 0); c.lineTo(0.02, 0.42); c.lineTo(0.02, 0.2); c.lineTo(-0.34, 0.2); c.closePath();
      c.fillStyle = '#ffd02e'; c.fill(); c.lineWidth = 0.08; c.strokeStyle = INK; c.stroke(); c.restore();
    }
    tokens.map((_, i) => i).sort((a, b) => (a === front) - (b === front) || tokens[a].y - tokens[b].y).forEach((i) => {
      const t = tokens[i], pic = pictures.get('train' + i), kk = k * 1.02;
      c.save(); c.translate(t.x, t.y - 0.12); c.scale(kk, kk);
      if (pic?.img) { if (t.flip) { c.save(); c.scale(-1, 1); } c.drawImage(pic.img, -0.68, -0.72, 1.36, 1); if (t.flip) c.restore(); }
      c.beginPath(); c.arc(0, -0.86, 0.27, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 0.08; c.strokeStyle = t.color; c.stroke();
      c.fillStyle = INK; c.font = `800 0.34px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t.letter, 0, -0.84);
      if (t.pest) { const q = pictures.get(t.pest); if (q?.img) c.drawImage(q.img, 0.3, -1.25 - beat * 0.06, 0.95, 0.95); }
      c.restore();
    });
    if (cam.z < 15) {
      const q = 1 / cam.z, used = [];
      for (const id of [goal, ...GUIDE]) {
        if (id < 0) continue;
        const [x, y] = pos(id), w = ([...BOARD[id].name].length * 11 + 8) * q, h = 16 * q, cy = y + 15 * q, b = [x - w / 2, cy - h / 2, x + w / 2, cy + h / 2];
        if (used.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
        used.push(b); plate(c, { x, y: cy, w, h, size: 11 * q, big: true }, BOARD[id].name);
      }
    }
    // 目的地が画面の外にあるときは、端に方向を出す
    if (goal >= 0) {
      const [x, y] = pos(goal), bottom = v.y + v.h - pad / cam.z, m = 26 / cam.z;
      if (x < v.x || x > v.x + v.w || y < v.y || y > bottom) {
        const cx = v.x + v.w / 2, cy = (v.y + bottom) / 2, a = Math.atan2(y - cy, x - cx), s = Math.min((v.w / 2 - m) / Math.abs(Math.cos(a) || 1e-6), ((bottom - v.y) / 2 - m) / Math.abs(Math.sin(a) || 1e-6)), q = 1 / cam.z;
        c.save(); c.translate(cx + Math.cos(a) * s, cy + Math.sin(a) * s); c.rotate(a); c.scale(q, q);
        c.beginPath(); c.arc(0, 0, 15, 0.75, Math.PI * 2 - 0.75); c.lineTo(25, 0); c.closePath(); c.fillStyle = '#d7141a'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke();
        c.rotate(-a); c.beginPath(); c.moveTo(-3, 8); c.lineTo(-3, -8); c.lineTo(8, -4); c.lineTo(-3, 0); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2; c.stroke(); c.restore();
      }
    }
  }

  return {
    setPlayers(players) {
      tokens = players.map((q, i) => { pictures.delete('train' + i); load('train' + i, TRAIN(q.color), 1.36, 1); return { x: 0, y: 0, color: q.color, letter: [...q.name][0] || '?', flip: false, pest: '' }; });
    },
    setSeason(name) { if (season !== name || !pictures.has(name)) { season = name; loadSeason(name); fresh = false; paint(); } },
    // 状態に合わせて駒を置く。here を渡すと、手番の人だけその駅に置く（1マスずつ進めている途中）
    sync(s, here) {
      const byPlace = new Map();
      s.players.forEach((q, i) => { const id = i === s.turn && here != null ? here : q.at; byPlace.set(id, [...(byPlace.get(id) || []), i]); });
      for (const [id, list] of byPlace) list.forEach((i, n) => { const [dx, dy] = slot(n, list.length), [x, y] = pos(id); tokens[i].x = x + dx; tokens[i].y = y + dy; });
      tokens.forEach((t, i) => { t.pest = s.pest?.on === i ? (s.pest.big ? 'huge' : 'pest') : ''; });
      front = s.turn; paint();
    },
    setGoal(id) { goal = id; paint(); },
    setOwners(colorAt) { const now = BOARD.map((s) => colorAt(s.id) || ''); if (now.some((x, i) => x !== (owners[i] || ''))) { owners = now; fresh = false; } paint(); },
    // 止まれる駅の印、歩いてきた道、次に進める向きの矢印
    setMarks({ stops = [], path = null, ways = [] } = {}) {
      ends = stops; trail = path;
      nexts = ways.map((id) => {
        const from = path.at(-1), way = wayOf(from, id), dir = headingOf(from, id), s = BOARD[from], step = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] }[dir], [x, y] = way[0];
        const out = step[0] ? [s.x + step[0] * (s.w + 1.05), y] : [x, s.y + step[1] * (s.h + 1.02)];
        return { id, dir, x: out[0], y: out[1] * KY };
      });
      paint();
    },
    async walk(i, path, ms) {
      const step = Math.min(ms, 2600 / path.length), me = tokens[i];
      front = i; cancelAnimationFrame(anim);
      for (let n = 1; n < path.length; n++) {
        const pts = [pos(path[n - 1]), ...wayOf(path[n - 1], path[n]).map(([x, y]) => [x, y * KY]), pos(path[n])];
        const len = pts.slice(1).map((q, j) => Math.hypot(q[0] - pts[j][0], q[1] - pts[j][1])), total = len.reduce((a, b) => a + b), t0 = performance.now();
        await new Promise((done) => {
          const place = (t) => {
            let d = total * t, j = 0; while (j < len.length - 1 && d > len[j]) d -= len[j++];
            const u = len[j] ? Math.min(1, d / len[j]) : 1, a = pts[j], b = pts[j + 1];
            me.x = a[0] + (b[0] - a[0]) * u; me.y = a[1] + (b[1] - a[1]) * u; if (Math.abs(b[0] - a[0]) > 0.4) me.flip = b[0] < a[0];
          };
          const tick = (now) => {
            const t = Math.min(1, Math.max(0, (now - t0) / step)); place(t);
            cam.x += (me.x - cam.x) * 0.14; cam.y += (me.y - cam.y) * 0.14; clamp(); draw();
            if (t < 1 && !document.hidden) requestAnimationFrame(tick); else { place(1); done(); }
          };
          if (document.hidden) { place(1); done(); } else requestAnimationFrame(tick);
        });
      }
    },
    setPad(px) { if (pad !== px) { pad = px; paint(); } },
    focus(id, z = Math.max(cam.z, size.w < 700 ? 34 : 42), ms) { flyTo(...pos(id), z, ms); },
    showAll() { flyTo(COLS / 2, ROWS * KY / 2, fitZoom()); },
    // 何駅かが全部見えるように寄せる
    frame(ids) {
      const xs = ids.map((i) => pos(i)[0]), ys = ids.map((i) => pos(i)[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.min(size.w < 700 ? 34 : 42, Math.max(15, Math.min(size.w / (x1 - x0 + 3), (size.h - pad) / (y1 - y0 + 3.4)))));
    },
  };
}

// 妨害キャラ「スカンピン」— 口の開いた空っぽのがま口（100×100）
export const PEST = `<path d="M14 40C4 66 14 94 50 94S96 66 86 40Z" fill="var(--pest)"/><path d="M12 40Q50 4 88 40Q50 54 12 40Z" fill="#2a2333"/>
<path d="M12 40Q50 4 88 40" fill="none" stroke="#e8b83a" stroke-width="7" stroke-linecap="round"/><path d="M12 40Q50 56 88 40" fill="none" stroke="#e8b83a" stroke-width="7" stroke-linecap="round"/>
<circle cx="50" cy="16" r="7" fill="#e8b83a"/><circle cx="36" cy="66" r="9" fill="#fff"/><circle cx="64" cy="66" r="9" fill="#fff"/><circle cx="38" cy="68" r="4.5" fill="#2a2333"/><circle cx="62" cy="68" r="4.5" fill="#2a2333"/>
<path d="M40 84Q50 77 60 84" fill="none" stroke="#2a2333" stroke-width="4" stroke-linecap="round"/>`;
