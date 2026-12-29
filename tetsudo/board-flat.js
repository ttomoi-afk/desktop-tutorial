// board-flat.js — 平面の盤面（canvas）。立体表示（board.js）が動かない端末と、「かるい表示」を選んだときに使う。
// 地形と線路は少し広めに描いた「下絵」を使い回し、駒や印だけを毎回描く。
import { BOARD, LINES, LINK, TRACKS, headingOf, wayOf } from './map.js';
import { OBJECTS } from './land.js';
import { TRAIN, sprites } from './art.js';
import { FORM_COLOR, pestArt } from './icons.js';
import { GO, GOAL, INK, MARK, MINUS, PLUS, ROOF, allyMark, face, lineColor, nextStage, quiet, stageOf, stageSizes, hopAt, noEntry, officeMark, ringAt, USUAL } from './look.js';
import { lookOf } from './seasons.js';
import { COLS, GUIDE, KY, ROWS, at, crossings, decks, labels, wet } from './layout.js';

const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Yu Gothic UI", sans-serif', FAR = 15;   // FAR: これより引くと、地形・路線・駅だけの簡単な表示にする
const pos = (id) => [BOARD[id].x, BOARD[id].y * KY];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createBoard(canvas, { onStation, onStage = () => {} }) {
  const ctx = canvas.getContext('2d'), layer = document.createElement('canvas'), lx = layer.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let month = 4, look = lookOf(4), owners = [], fresh = false, area = null;   // area: 下絵が覆う範囲と倍率

  // ── 絵の読み込みと、倍率ごとの下ごしらえ
  const pictures = new Map();                            // 名前 → { img, w, h }
  let stock = { z: 0, map: new Map() }, drawn = 0;
  const wanted = new Map();                              // 名前 → いま出したい絵。同じ絵は読み直さず、新しい絵がそろうまでは前の絵を出しておく
  const load = (key, svg, w, h, x0 = 0, y0 = 0) => {
    if (wanted.get(key) === svg) return; wanted.set(key, svg);
    const img = new Image();
    img.onload = () => { if (wanted.get(key) !== svg) return; pictures.set(key, { img, w, h }); stock.map.delete(key); drawn++; fresh = false; paint(); };
    img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 100}" height="${h * 100}" viewBox="${x0} ${y0} ${w * 100} ${h * 100}">${svg}</svg>`)}`;
  };
  const loadMonth = () => { const own = new Set(Object.values(look)); for (const [k, s] of Object.entries(sprites(month))) load(k, s.svg.replace(/#[0-9a-f]{6}/g, (v) => (own.has(v) ? v : quiet(v))), s.w + 0.1, s.h / 100 + 0.1, -5, -5); };
  for (const f of Object.keys(FORM_COLOR)) load('pest-' + f, pestArt(f), 1, 1.08, 0, -8);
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
  // 路線図のように、路線の色の帯で描く。複数の路線が通る区間は、色の帯を横に並べる
  function rail(c, t, far) {
    const list = [...new Set(t.lines.map((l) => lineColor(LINES[l][1])))], [p0, p1] = [t.way[0], t.way.at(-1)], colors = p1[0] - p0[0] + p1[1] - p0[1] < 0 ? list.reverse() : list;
    const w = far ? 0.6 : 0.38, line = (width, color) => { c.lineWidth = width; c.strokeStyle = color; c.stroke(); };
    if (LINES[t.lines[0]][1] === LINK) { if (!far) { line(0.5, 'rgb(255 255 255 / .75)'); } c.setLineDash([0.34, 0.26]); line(far ? 0.5 : 0.24, lineColor(LINK)); c.setLineDash([]); return; }   // 船・バス・徒歩
    if (!far) { line(0.6, '#c9d0d6'); line(0.54, '#ffffff'); }
    // 外側から細くしながら重ねると、2色までは左右対称の帯、3色以上は中心から順の帯になる
    colors.forEach((color, i) => line(w * (1 - i / colors.length), color));
  }
  function tile(c, s, far) {
    const w = s.w * 2 + 0.94, h = (s.h * 2 + 1) * KY - 0.06, x = s.x - w / 2, y = s.y * KY - h / 2;
    if (far) { const e = s.kind === 'city' ? 0.06 : 0.14; c.fillStyle = MARK; c.fillRect(x + e, y + e, w - e * 2, h - e * 2); c.fillStyle = owners[s.id] || '#fff'; c.fillRect(x + e + 0.18, y + e + 0.18, w - e * 2 - 0.36, h - e * 2 - 0.36); return; }
    box(c, x, y + 0.1, w, h, 0.14); c.fillStyle = '#8b949d'; c.fill(); box(c, x, y, w, h, 0.14); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 0.03; c.strokeStyle = '#8b949d'; c.stroke();
    const X = s.x, Y = s.y * KY;
    if (s.kind === 'city') {                             // 物件の駅: 小さな駅舎。独占すると屋根がその人の色になる
      const k = s.h ? 1.9 : s.w ? 1.15 : 1, B = Y + 0.27 * k, color = owners[s.id];
      if (color) { box(c, x + 0.08, y + 0.08, w - 0.16, h - 0.16, 0.1); c.fillStyle = color; c.globalAlpha = 0.2; c.fill(); c.globalAlpha = 1; }
      c.fillStyle = '#fff'; c.fillRect(X - 0.3 * k, B - 0.34 * k, 0.6 * k, 0.34 * k); c.lineWidth = 0.035; c.strokeStyle = MARK; c.strokeRect(X - 0.3 * k, B - 0.34 * k, 0.6 * k, 0.34 * k); c.fillStyle = MARK; c.fillRect(X - 0.08 * k, B - 0.2 * k, 0.16 * k, 0.2 * k);
      c.beginPath(); c.moveTo(X - 0.39 * k, B - 0.33 * k); c.lineTo(X - 0.24 * k, B - 0.58 * k); c.lineTo(X + 0.24 * k, B - 0.58 * k); c.lineTo(X + 0.39 * k, B - 0.33 * k); c.closePath(); c.fillStyle = color || ROOF; c.fill();
    } else if (s.kind === 'plus' || s.kind === 'minus') { c.fillStyle = s.kind === 'plus' ? PLUS : MINUS; c.fillRect(X - 0.27, Y - 0.08, 0.54, 0.16); if (s.kind === 'plus') c.fillRect(X - 0.08, Y - 0.27, 0.16, 0.54); } else {
      c.fillStyle = MARK; c.beginPath();
      if (s.kind === 'card') for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.135 : 0.31, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(X + r * Math.cos(a), Y + 0.02 + r * Math.sin(a)); } else { c.moveTo(X - 0.24, Y - 0.24); c.lineTo(X + 0.24, Y - 0.24); c.lineTo(X + 0.32, Y - 0.02); c.lineTo(X - 0.32, Y - 0.02); c.closePath(); c.rect(X - 0.26, Y - 0.02, 0.05, 0.26); c.rect(X + 0.21, Y - 0.02, 0.05, 0.26); c.rect(X - 0.26, Y + 0.2, 0.52, 0.05); }
      c.fill();
    }
  }
  function plate(c, l, name) {
    box(c, l.x - l.w / 2, l.y - l.h / 2, l.w, l.h, l.h * 0.2); c.fillStyle = 'rgb(255 255 255 / .94)'; c.fill(); c.lineWidth = l.h * 0.04; c.strokeStyle = 'rgb(38 43 49 / .28)'; c.stroke();
    c.fillStyle = INK; c.font = `${l.big ? 800 : 500} ${l.size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, l.x, l.y + l.h * 0.04);
  }
  const rough = document.createElement('canvas'), rx = rough.getContext('2d'); let roughFor = '';
  function drawLayer(x0, y0, w, h, z, layer, c) {
    const W = Math.ceil(w * z * dpr), H = Math.ceil(h * z * dpr), far = z < FAR;
    if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
    c.setTransform(z * dpr, 0, 0, z * dpr, -x0 * z * dpr, -y0 * z * dpr); c.lineJoin = 'round'; c.lineCap = 'butt';
    const cx0 = Math.floor(x0 - 0.5), cx1 = Math.ceil(x0 + w + 0.5), cy0 = Math.floor(y0 / KY - 0.5), cy1 = Math.ceil((y0 + h) / KY + 0.5), e = 0.6 / z;
    const grass = look.grassA, town = look.town;
    c.fillStyle = look.waterB; c.fillRect(x0, y0, w, h);
    for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) {
      const g = at(x, y), X = x - 0.5, Y = (y - 0.5) * KY;
      if (g === '~' || g === 'r') {
        if (g === 'r') { c.fillStyle = look.waterA; c.fillRect(X, Y, 1 + e, KY + e); }
        continue;
      }
      const u = wet(x, y - 1), d = wet(x, y + 1), l = wet(x - 1, y), r = wet(x + 1, y);
      c.fillStyle = g === ',' ? town : grass;
      if (far || !(u || d || l || r)) { c.fillRect(X, Y, 1 + e, KY + e); continue; }
      // 水辺: 角を丸め、手前の岸には崖をつける
      const R = 0.36, round = [u && l ? R : 0, u && r ? R : 0, d && r ? R : 0, d && l ? R : 0], top = c.fillStyle;
      if (d) { box(c, X, Y + 0.05, 1 + (r ? 0 : e), KY + 0.17, [0, 0, r ? R : 0, l ? R : 0]); c.fillStyle = '#fff'; c.globalAlpha = 0.55; c.fill(); c.globalAlpha = 1; box(c, X, Y, 1 + (r ? 0 : e), KY + 0.15, [0, 0, r ? R : 0, l ? R : 0]); c.fillStyle = '#a9b4bc'; c.fill(); }
      box(c, X, Y, 1 + (r ? 0 : e), KY + (d ? 0 : e), round); c.fillStyle = top; c.fill();
    }
    // 橋げた → 線路 → 立体交差
    const seen = (x, y, m = 1) => x > cx0 - m && x < cx1 + m && y > cy0 - m && y < cy1 + m;
    if (!far) for (const [x, y, axis] of decks) if (seen(x, y)) { c.fillStyle = '#c9d0d6'; if (axis === 'H') { c.fillRect(x - 0.5, y * KY - 0.4, 1 + e, 0.92); c.fillStyle = '#a9b4bc'; c.fillRect(x - 0.12, y * KY + 0.4, 0.24, 0.34); } else c.fillRect(x - 0.42, (y - 0.5) * KY, 0.84, KY + e); }
    for (const t of TRACKS) {
      const xs = t.way.map((q) => q[0]), ys = t.way.map((q) => q[1]);
      if (Math.max(...xs) < cx0 || Math.min(...xs) > cx1 || Math.max(...ys) < cy0 || Math.min(...ys) > cy1) continue;
      trace(c, t.way); rail(c, t, far);
    }
    if (!far) for (const [x, y, t] of crossings) if (seen(x, y)) {
      c.fillStyle = 'rgb(38 43 49 / .22)'; c.fillRect(x - 0.42, (y - 0.5) * KY, 0.84, KY); c.fillStyle = '#dde2e6'; c.fillRect(x - 0.34, (y - 0.5) * KY, 0.68, KY);
      c.beginPath(); c.moveTo(x, (y - 0.5) * KY); c.lineTo(x, (y + 0.5) * KY); rail(c, t, false);
    }
    // 駅と飾りを奥の行から順に
    const rows = new Map(); for (const s of BOARD) if (seen(s.x, s.y, 3)) rows.set(s.y + s.h, [...(rows.get(s.y + s.h) || []), s]);
    for (let y = cy0; y <= cy1 + 3; y++) {
      for (const s of rows.get(y) || []) tile(c, s, far);
      const line = OBJECTS[y]; if (!line || far) continue;
      for (let x = Math.max(0, cx0 - 3); x <= Math.min(cx1, line.length - 1); x++) if (line[x] !== ' ') stamp(c, line[x], x - 0.55, (y + 0.5) * KY + 0.02, z);
    }
  }

  // ── 視点（中心 x, y と、1マスの画素数 z）
  const cam = { x: COLS / 2, y: ROWS * KY / 2, z: 34 };
  let size = { w: 1, h: 1 }, anim = 0, pad = 0, queued = 0, settle = 0, moving = false;   // pad: 下の操作パネルに隠れる高さ
  const fitZoom = () => Math.min(size.w / (COLS - 10), (size.h - pad) / (ROWS * KY - 6));
  const view = () => ({ w: size.w / cam.z, h: size.h / cam.z, x: cam.x - size.w / 2 / cam.z, y: cam.y + pad / 2 / cam.z - size.h / 2 / cam.z });
  const paint = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); };
  const stages = () => stageSizes(fitZoom(), size.w < 700);
  let base = 0, stage = -1, goingTo = null;              // base: 駅へ寄るときの大きさ（選んだ段階を保つ） goingTo: 動いている先
  const usual = () => base || stages()[USUAL], target = () => (goingTo || cam);
  function clamp() { cam.z = Math.min(Math.max(90, stages().at(-1)), Math.max(fitZoom() * 0.9, cam.z)); cam.x = Math.min(COLS - 2, Math.max(1, cam.x)); cam.y = Math.min(ROWS * KY - 1, Math.max(1, cam.y)); }
  function draw() {
    const now = stageOf(target().z, stages()); if (now !== stage) onStage(stage = now);
    const v = view(), inside = area && v.x >= area.x && v.y >= area.y && v.x + v.w <= area.x + area.w && v.y + v.h <= area.y + area.h;
    if (!area || (!moving && (!fresh || !inside || area.z !== cam.z))) {
      const m = 0.24; area = { x: v.x - v.w * m, y: v.y - v.h * m, w: v.w * (1 + m * 2), h: v.h * (1 + m * 2), z: cam.z }; fresh = true;
      drawLayer(area.x, area.y, area.w, area.h, area.z, layer, lx);
    }
    const k = cam.z * dpr, R = 9;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true;
    if (moving && !inside) {
      if (roughFor !== `${month}/${drawn}/${owners}`) { roughFor = `${month}/${drawn}/${owners}`; drawLayer(-R, -R, COLS + R * 2, ROWS * KY + R * 2, 4, rough, rx); }
      ctx.fillStyle = look.grassA; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(rough, (-R - v.x) * k, (-R - v.y) * k, (COLS + R * 2) * k, (ROWS * KY + R * 2) * k);
    }
    ctx.drawImage(layer, (area.x - v.x) * k, (area.y - v.y) * k, area.w * k, area.h * k);
    ctx.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
    overlay(ctx, v);
    if (rings.length || hop) paint(); else if ((nexts.length || goal >= 0) && !calm) paint2();
  }
  // 点滅する印のために、ゆっくり描き直す
  let slow = 0; const paint2 = () => { if (!slow) slow = setTimeout(() => { slow = 0; if (!document.hidden && canvas.offsetParent) paint(); }, nexts.length ? 50 : 110); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); });
  function resize() { const r = canvas.getBoundingClientRect(); size = { w: r.width || 1, h: r.height || 1 }; canvas.width = Math.round(size.w * dpr); canvas.height = Math.round(size.h * dpr); clamp(); draw(); }
  const zooming = () => { moving = true; clearTimeout(settle); settle = setTimeout(() => { moving = false; paint(); }, 160); };
  function flyTo(x, y, z = cam.z, ms = 450) {
    cancelAnimationFrame(anim);
    const from = { ...cam }, t0 = performance.now(), to = { x, y, z }; goingTo = null;
    if (!ms || document.hidden || calm) { Object.assign(cam, to); clamp(); paint(); return; }
    goingTo = to;
    const tick = (now) => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms)), k = t * t * (3 - 2 * t);
      for (const a of ['x', 'y', 'z']) cam[a] = from[a] + (to[a] - from[a]) * k;
      moving = t < 1; if (t >= 1) goingTo = null; clamp(); draw();
      if (t < 1) anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  }

  // ── 指とマウスの操作（1本で移動、2本で拡大）
  const fingers = new Map(); let dragged = 0;
  const toMap = (px, py) => { const r = canvas.getBoundingClientRect(), v = view(); return [v.x + (px - r.left) / cam.z, v.y + (py - r.top) / cam.z]; };
  const zoomAt = (px, py, k) => { const [x, y] = toMap(px, py); cam.z *= k; clamp(); const [x2, y2] = toMap(px, py); cam.x += x - x2; cam.y += y - y2; clamp(); if (cam.z >= FAR) base = cam.z; zooming(); paint(); };
  canvas.addEventListener('pointerdown', (e) => { cancelAnimationFrame(anim); goingTo = null; moving = false; if (!fingers.size) dragged = 0; fingers.set(e.pointerId, [e.clientX, e.clientY]); });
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
    if (arrow && arrow.d < Math.max(0.55, 20 / cam.z)) return onStation(arrow.id, true);
    let best = null;
    for (const s of BOARD) { const d = Math.hypot(Math.max(0, Math.abs(s.x - x) - s.w - 0.45), Math.max(0, Math.abs(s.y * KY - y) - (s.h + 0.5) * KY)); if (d < reach && (!best || d < best.d)) best = { d, id: s.id }; }
    if (best) onStation(best.id);
  });
  new ResizeObserver(resize).observe(canvas);
  document.fonts?.ready.then(() => { fresh = false; paint(); });

  // ── 駒と印
  let tokens = [], front = 0, goal = -1, ends = [], trail = null, nexts = [], blocks = [], rings = [], hop = null, allies = [], offices = [];   // rings: 効果を受けた駒の輪 hop: はねている駒
  const slot = (i, n) => (n < 2 ? [0, 0] : [[-0.34, -0.12], [0.34, -0.12], [-0.34, 0.24], [0.34, 0.24]][i]);
  function overlay(c, v) {
    const beat = calm ? 0.5 : (Math.sin(performance.now() / 260) + 1) / 2, k = Math.max(1, 15 / cam.z);   // 引いて見たときも駒と印は小さくしすぎない
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (trail?.length > 1) { c.beginPath(); c.moveTo(...pos(trail[0])); trail.slice(1).forEach((id, i) => { wayOf(trail[i], id).forEach(([x, y]) => c.lineTo(x, y * KY)); c.lineTo(...pos(id)); }); c.lineWidth = 0.3 * k; c.strokeStyle = GO; c.stroke(); }
    for (const id of ends) {
      const s = BOARD[id], w = s.w * 2 + 1.1, h = (s.h * 2 + 1) * KY + 0.12;
      box(c, s.x - w / 2, s.y * KY - h / 2, w, h, 0.2); c.lineWidth = 0.13 * k; c.strokeStyle = id === goal ? GOAL : GO; c.stroke();
    }
    if (goal >= 0) {
      const [x, y] = pos(goal), s = BOARD[goal];
      c.beginPath(); c.ellipse(x, y, (s.w + 0.85) * k + beat * 0.15, (s.h * KY + 0.72) * k + beat * 0.12, 0, 0, 7); c.lineWidth = 0.13 * k; c.strokeStyle = GOAL; c.stroke();
      const f = (dx, dy) => [x + dx * k, y + dy * k];
      c.beginPath(); c.moveTo(...f(0, -0.1)); c.lineTo(...f(0, -1.75)); c.lineWidth = 0.09 * k; c.strokeStyle = INK; c.stroke();
      c.beginPath(); c.moveTo(...f(0, -1.75)); c.lineTo(...f(1.05, -1.42 - beat * 0.06)); c.lineTo(...f(0, -1.05)); c.closePath(); c.fillStyle = GOAL; c.fill(); c.lineWidth = 0.06 * k; c.stroke();
    }
    for (const n of nexts) {
      c.save(); c.translate(n.x, n.y); c.rotate({ right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[n.dir]); c.translate(beat * 0.12, 0); c.scale(k, k);
      c.beginPath(); c.moveTo(-0.34, -0.2); c.lineTo(0.02, -0.2); c.lineTo(0.02, -0.42); c.lineTo(0.46, 0); c.lineTo(0.02, 0.42); c.lineTo(0.02, 0.2); c.lineTo(-0.34, 0.2); c.closePath();
      c.fillStyle = GO; c.fill(); c.lineWidth = 0.08; c.strokeStyle = INK; c.stroke(); c.restore();
    }
    // 駅名。読める大きさに保ち、重なる分は、目的地・次に進む駅・主な駅・物件の駅の順に残す
    const used = [], q = 1 / cam.z, pinned = new Set(nexts.map((n) => n.id));
    const name = (id, l, x, y) => { const b = [x - l.w / 2, y - l.h / 2, x + l.w / 2, y + l.h / 2]; if (b[2] < v.x || b[0] > v.x + v.w || b[3] < v.y || b[1] > v.y + v.h || used.some((o) => b[0] < o[2] - q * 3 && b[2] > o[0] + q * 3 && b[1] < o[3] - q * 3 && b[3] > o[1] + q * 3)) return; used.push(b); plate(c, { ...l, x, y }, BOARD[id].name); };
    if (cam.z >= FAR) {
      const all = cam.z > stages()[USUAL] * 0.8, rank = (s) => (s.id === goal ? 0 : pinned.has(s.id) ? 1 : GUIDE.includes(s.id) ? 2 : labels[s.id].big ? 3 : 4);
      for (const s of BOARD.filter((s) => !s.halt && s.x > v.x - 6 && s.x < v.x + v.w + 6 && s.y * KY > v.y - 3 && s.y * KY < v.y + v.h + 3 && (all || labels[s.id].big || pinned.has(s.id) || s.id === goal)).sort((a, b) => rank(a) - rank(b) || a.id - b.id)) {
        const l = labels[s.id], r = Math.min(20 * q, Math.max(11 * q, l.size)) / l.size, big = { ...l, w: l.w * r, h: l.h * r, size: l.size * r }, more = Math.max(0, r - 1), side = Math.abs(l.x - s.x) > s.w + 0.5;
        name(s.id, big, l.x + (side ? Math.sign(l.x - s.x) * l.w * more / 2 : 0), l.y + (side ? 0 : Math.sign(l.y - s.y * KY) * l.h * more / 2));
      }
    } else for (const id of [goal, ...GUIDE]) if (id >= 0) { if (id !== goal && !used.pins) { used.pins = true; for (const t of tokens) used.push([t.x - 0.6 * k, t.y - 1.2 * k, t.x + 0.6 * k, t.y + 0.2 * k]); } const [x, y] = pos(id); name(id, { w: ([...BOARD[id].name].length * 12 + 10) * q, h: 18 * q, size: 12 * q, big: true }, x, y + 16 * q); }
    for (const w of allies) { const s = BOARD[w.at]; allyMark(c, face(w.who, paint), s.x + s.w + 0.5, (s.y - s.h - 0.75) * KY, Math.min(26 * q, Math.max(11 * q, 0.36)), w.color); }
    if (cam.z >= FAR) for (const o of offices) { const s = BOARD[o.at]; officeMark(c, s.x - s.w - 0.5, (s.y + (o.at === goal ? s.h + 0.75 : -s.h - 0.75)) * KY, Math.min(20 * q, Math.max(9 * q, 0.27)), o.color); }
    for (const id of blocks) { const [x, y] = pos(id); noEntry(c, x, y - 0.3, 0.42 * k); }
    const t0 = performance.now(); if (hop && t0 > hop.t0 + hop.ms) hop = null;
    rings = rings.filter((o) => { const t = (t0 - o.t0) / o.ms, on = tokens[o.i]; if (t >= 1 || !on) return false; const { r, a } = ringAt(t, calm); c.globalAlpha = a; c.beginPath(); c.ellipse(on.x, on.y - 0.2, r * k, r * k * 0.8, 0, 0, 7); c.lineWidth = 0.17 * k; c.strokeStyle = o.color; c.stroke(); c.globalAlpha = 1; return true; });
    tokens.map((_, i) => i).sort((a, b) => (a === front) - (b === front) || tokens[a].y - tokens[b].y).forEach((i) => {
      const t = tokens[i], pic = pictures.get('train' + i), kk = k * 1.02;
      c.save(); c.translate(t.x, t.y - 0.12 - (hop?.i === i ? hopAt((t0 - hop.t0) / hop.ms, calm) * k : 0)); c.scale(kk, kk);
      if (pic?.img) { if (t.flip) { c.save(); c.scale(-1, 1); } c.drawImage(pic.img, -0.68, -0.72, 1.36, 1); if (t.flip) c.restore(); }
      c.beginPath(); c.arc(0, -0.86, 0.27, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 0.08; c.strokeStyle = t.color; c.stroke();
      c.fillStyle = INK; c.font = `800 0.34px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t.letter, 0, -0.84);
      if (t.pest) { const q = pictures.get(t.pest); if (q?.img) { const w = { 'pest-chibi': 0.72, 'pest-big': 1.35, 'pest-king': 1.55 }[t.pest] || 1; c.drawImage(q.img, 0.28, -0.3 - w * 1.08 - beat * 0.06, w, w * 1.08); } }
      c.restore();
    });
    // 目的地が画面の外にあるときは、端に方向を出す
    if (goal >= 0) {
      const [x, y] = pos(goal), bottom = v.y + v.h - pad / cam.z, m = 26 / cam.z;
      if (x < v.x || x > v.x + v.w || y < v.y || y > bottom) {
        const cx = v.x + v.w / 2, cy = (v.y + bottom) / 2, a = Math.atan2(y - cy, x - cx), s = Math.min((v.w / 2 - m) / Math.abs(Math.cos(a) || 1e-6), ((bottom - v.y) / 2 - m) / Math.abs(Math.sin(a) || 1e-6)), q = 1 / cam.z;
        c.save(); c.translate(cx + Math.cos(a) * s, cy + Math.sin(a) * s); c.rotate(a); c.scale(q, q);
        c.beginPath(); c.arc(0, 0, 15, 0.75, Math.PI * 2 - 0.75); c.lineTo(25, 0); c.closePath(); c.fillStyle = GOAL; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke();
        c.rotate(-a); c.beginPath(); c.moveTo(-3, 8); c.lineTo(-3, -8); c.lineTo(8, -4); c.lineTo(-3, 0); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2; c.stroke(); c.restore();
      }
    }
  }

  resize();                                              // 最初の位置へ寄せる前に、画面の大きさを測っておく
  return {
    setPlayers(players) {
      tokens = players.map((q, i) => { pictures.delete('train' + i); load('train' + i, TRAIN(q.color), 1.36, 1); return { x: 0, y: 0, color: q.color, letter: [...q.name][0] || '?', flip: false, pest: '' }; });
    },
    setMonth(n) { if (month === n && wanted.has('t')) return; month = n; look = lookOf(n); loadMonth(); fresh = false; paint(); },
    // 状態に合わせて駒を置く。here を渡すと、手番の人だけその駅に置く（1マスずつ進めている途中）
    sync(s, here) {
      const byPlace = new Map();
      s.players.forEach((q, i) => { const id = i === s.turn && here != null ? here : q.at; byPlace.set(id, [...(byPlace.get(id) || []), i]); });
      for (const [id, list] of byPlace) list.forEach((i, n) => { const [dx, dy] = slot(n, list.length), [x, y] = pos(id); tokens[i].x = x + dx; tokens[i].y = y + dy; });
      tokens.forEach((t, i) => { t.pest = s.pest?.on === i ? 'pest-' + s.pest.form : ''; });
      front = s.turn; paint();
    },
    place(i, id) { const [x, y] = pos(id); tokens[i].x = x; tokens[i].y = y; front = i; paint(); },
    setGoal(id) { goal = id; paint(); },
    setAllies(list) { allies = list; paint(); },
    setOffices(list) { offices = list; paint(); },       // 鉄道会社の本社 [{ at, color: 持ち主の色か '' }]
    setBlocks(ids) { if (blocks.join() !== ids.join()) { blocks = ids; paint(); } },
    // 効果を受けた人の駒に、広がる輪を出す
    ping(list, color, ms = 1500) { for (const i of list) rings.push({ i, color, t0: performance.now(), ms }); paint(); },
    cheer(i, ms = 1500) { hop = { i, t0: performance.now(), ms }; paint(); },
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
      front = i; cancelAnimationFrame(anim); goingTo = null;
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
    focus(id, z = usual(), ms) { flyTo(...pos(id), z ?? target().z, ms); },
    // 拡大の段階。i: 0（全体）〜4（拡大）。全体から寄るときは、手番の駒のまわりを見せる
    setStage(i) {
      const sizes = stages(), whole = stageOf(target().z, sizes) < 2 && i >= 2, to = (whole && tokens[front]) || target(); if (sizes[i] >= FAR) base = sizes[i]; if (i !== stage) onStage(stage = i);
      if (i === 0) flyTo(COLS / 2, ROWS * KY / 2, sizes[0]); else flyTo(to.x, to.y, sizes[i], 350);
    },
    zoom(dir) { this.setStage(nextStage(target().z, stages(), dir)); },
    // 何駅かが全部見えるように寄せる
    frame(ids) {
      const xs = ids.map((i) => pos(i)[0]), ys = ids.map((i) => pos(i)[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.min(size.w < 700 ? 34 : 42, Math.max(15, Math.min(size.w / (x1 - x0 + 3), (size.h - pad) / (y1 - y0 + 3.4)))));
    },
  };
}
