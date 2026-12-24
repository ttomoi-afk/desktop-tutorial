// board.js — 路線図の表示（SVG）。描画・拡大縮小・駒の移動を受け持つ。
import { BOARD, LINES, TRACKS } from './map.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
};
const MARK = { plus: '＋', minus: '－', card: '★', shop: '店' };
const W = Math.max(...BOARD.map((s) => s.x)), H = Math.max(...BOARD.map((s) => s.y));
const FONT = 0.27, R = { city: 0.24, other: 0.2 };
const radius = (s) => (s.kind === 'city' ? R.city : R.other);

// 駅名を、線路・駅・ほかの駅名となるべく重ならない位置に置く
function placeLabels() {
  const dots = [];
  for (const t of TRACKS) {
    const a = BOARD[t.a], b = BOARD[t.b], n = Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / 0.12);
    for (let i = 0; i <= n; i++) dots.push([a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n]);
  }
  const boxes = [], out = [];
  const order = [...BOARD].sort((a, b) => b.lines.length - a.lines.length || (b.kind === 'city') - (a.kind === 'city'));
  for (const s of order) {
    const w = [...s.name].length * FONT, r = radius(s) + 0.06, h = FONT;
    const spots = [[0, -r - h / 2], [0, r + h / 2], [r + w / 2, 0], [-r - w / 2, 0],
      [r * 0.7 + w / 2, -r * 0.7 - h / 3], [-r * 0.7 - w / 2, -r * 0.7 - h / 3], [r * 0.7 + w / 2, r * 0.7 + h / 3], [-r * 0.7 - w / 2, r * 0.7 + h / 3]];
    let best = null;
    spots.forEach(([dx, dy], i) => {
      const x = s.x + dx, y = s.y + dy, l = x - w / 2, rr = x + w / 2, t = y - h / 2, b = y + h / 2;
      let cost = i * 0.1;
      for (const [px, py] of dots) if (px > l && px < rr && py > t && py < b) cost += 1;
      for (const o of BOARD) if (o !== s && o.x + 0.2 > l && o.x - 0.2 < rr && o.y + 0.2 > t && o.y - 0.2 < b) cost += 6;
      for (const o of boxes) { const ox = Math.min(rr, o[2]) - Math.max(l, o[0]), oy = Math.min(b, o[3]) - Math.max(t, o[1]); if (ox > 0 && oy > 0) cost += 4 + 20 * ox * oy; }
      if (!best || cost < best.cost) best = { cost, x, y, box: [l, t, rr, b] };
    });
    boxes.push(best.box); out[s.id] = best;
  }
  return out;
}

export function createBoard(svg, { onStation }) {
  const root = el('g', {}, svg);
  const gTracks = el('g', { class: 'tracks' }, root), gPath = el('g', {}, root), gStations = el('g', {}, root), gLabels = el('g', { class: 'labels' }, root),
    gMarks = el('g', {}, root), gTokens = el('g', {}, root);

  for (const t of TRACKS) {
    const a = BOARD[t.a], b = BOARD[t.b], len = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const colors = [...new Set(t.lines.map((l) => LINES[l][1]))], w = colors.length > 2 ? 0.085 : 0.12;
    colors.forEach((c, i) => {
      const off = (i - (colors.length - 1) / 2) * w;
      el('line', { x1: a.x + nx * off, y1: a.y + ny * off, x2: b.x + nx * off, y2: b.y + ny * off, stroke: c, 'stroke-width': w }, gTracks);
    });
  }
  const labels = placeLabels(), nodes = [];
  for (const s of BOARD) {
    const g = el('g', { class: `st k-${s.kind}`, transform: `translate(${s.x} ${s.y})`, 'data-id': s.id }, gStations);
    el('circle', { r: 0.5, fill: 'transparent' }, g);  // 指で押しやすいように当たり判定を広げる
    if (s.kind === 'city') el('rect', { class: 'cell', x: -R.city, y: -R.city, width: R.city * 2, height: R.city * 2, rx: 0.08 }, g);
    else { el('circle', { class: 'cell', r: R.other }, g); el('text', { class: 'mark', y: 0.085 }, g).textContent = MARK[s.kind]; }
    nodes[s.id] = g;
    const t = el('text', { x: labels[s.id].x, y: labels[s.id].y + FONT * 0.36, 'font-size': FONT, class: s.kind === 'city' ? 'big' : '' }, gLabels);
    t.textContent = s.name;
  }

  // ── 視点（中心 x, y と 1マスあたりの画素数 z）
  const cam = { x: W / 2, y: H / 2, z: 40 };
  let size = { w: 1, h: 1 }, anim = 0, pad = 0;        // pad: 下の操作パネルに隠れる高さ
  const fitZoom = () => Math.min(size.w / (W + 2), (size.h - pad) / (H + 2));
  function draw() {
    const w = size.w / cam.z, h = size.h / cam.z, cy = cam.y + pad / 2 / cam.z;
    svg.setAttribute('viewBox', `${cam.x - w / 2} ${cy - h / 2} ${w} ${h}`);
    svg.classList.toggle('far', cam.z < 24);
  }
  function clamp() {
    cam.z = Math.min(90, Math.max(fitZoom() * 0.9, cam.z));
    cam.x = Math.min(W + 1, Math.max(-1, cam.x)); cam.y = Math.min(H + 1, Math.max(-1, cam.y));
  }
  function resize() { const r = svg.getBoundingClientRect(); size = { w: r.width || 1, h: r.height || 1 }; clamp(); draw(); }
  function flyTo(x, y, z = cam.z, ms = 450) {
    cancelAnimationFrame(anim);
    const from = { ...cam }, t0 = performance.now(), to = { x, y, z };
    if (!ms || document.hidden) { Object.assign(cam, to); clamp(); draw(); return; }
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / ms), k = t * t * (3 - 2 * t);
      for (const a of ['x', 'y', 'z']) cam[a] = from[a] + (to[a] - from[a]) * k;
      clamp(); draw();
      if (t < 1) anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  }

  // ── 指とマウスの操作（1本で移動、2本で拡大）
  const fingers = new Map(); let moved = 0;
  const toMap = (px, py) => { const r = svg.getBoundingClientRect(); return [cam.x + (px - r.left - size.w / 2) / cam.z, cam.y + pad / 2 / cam.z + (py - r.top - size.h / 2) / cam.z]; };
  const zoomAt = (px, py, k) => {
    const [x, y] = toMap(px, py); cam.z *= k; clamp();
    const [x2, y2] = toMap(px, py); cam.x += x - x2; cam.y += y - y2; clamp(); draw();
  };
  svg.addEventListener('pointerdown', (e) => { cancelAnimationFrame(anim); if (!fingers.size) moved = 0; fingers.set(e.pointerId, [e.clientX, e.clientY]); });
  svg.addEventListener('pointermove', (e) => {
    const old = fingers.get(e.pointerId); if (!old) return;
    const others = [...fingers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    const dx = e.clientX - old[0], dy = e.clientY - old[1];
    moved += Math.hypot(dx, dy);
    if (moved > 6 && !svg.hasPointerCapture(e.pointerId)) svg.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (others.length) {
      const o = others[0], before = Math.hypot(old[0] - o[0], old[1] - o[1]), after = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
      if (before > 0) zoomAt((e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2, after / before);
    } else if (moved > 6) { cam.x -= dx / cam.z; cam.y -= dy / cam.z; clamp(); draw(); }
  });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, (e) => fingers.delete(e.pointerId));
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  svg.addEventListener('click', (e) => { if (moved > 6) return; const g = e.target.closest?.('.st, .end'); if (g) onStation(Number(g.dataset.id)); });
  new ResizeObserver(resize).observe(svg);

  // ── 駒と印
  const tokens = [];
  const slot = (i, n) => (n < 2 ? [0, 0] : [[-0.22, -0.16], [0.22, -0.16], [-0.22, 0.2], [0.22, 0.2]][i]);
  const put = (i, x, y) => tokens[i]?.g.setAttribute('transform', `translate(${x} ${y})`);

  return {
    setPlayers(players) {
      gTokens.replaceChildren(); tokens.length = 0;
      players.forEach((p, i) => {
        const g = el('g', { class: 'token' }, gTokens);
        el('path', { d: 'M-.23 -.62h.46a.12 .12 0 0 1 .12 .12v.38a.12 .12 0 0 1 -.12 .12h-.12l-.11 .16l-.11 -.16h-.12a.12 .12 0 0 1 -.12 -.12v-.38a.12 .12 0 0 1 .12 -.12z', fill: p.color, stroke: '#fff', 'stroke-width': 0.05 }, g);
        el('text', { y: -0.2, 'font-size': 0.34 }, g).textContent = [...p.name][0] || '?';
        const pest = el('g', { class: 'pest', transform: 'translate(.36 -.62) scale(.0105)' }, g);
        pest.innerHTML = PEST;
        tokens[i] = { g, pest };
      });
    },
    // 状態に合わせて駒・目的地・持ち主の色を描き直す
    sync(s) {
      const byPlace = new Map();
      s.players.forEach((p, i) => byPlace.set(p.at, [...(byPlace.get(p.at) || []), i]));
      for (const [at, ids] of byPlace) ids.forEach((i, k) => { const [dx, dy] = slot(k, ids.length); put(i, BOARD[at].x + dx, BOARD[at].y + dy); });
      s.players.forEach((_, i) => { tokens[i].pest.style.display = s.pest?.on === i ? '' : 'none'; tokens[i].pest.classList.toggle('huge', !!s.pest?.big); });
      gTokens.append(tokens[s.turn].g);                // 手番の人をいちばん手前に
    },
    setGoal(id) {
      gMarks.querySelector('.goal')?.remove();
      const g = el('g', { class: 'goal', transform: `translate(${BOARD[id].x} ${BOARD[id].y})` }, gMarks);
      el('circle', { class: 'ring', r: 0.42 }, g);
      el('path', { d: 'M0 -.2V-1.15M0 -1.15L.62 -.93L0 -.7Z', class: 'flag' }, g);
    },
    setOwners(colorAt) { nodes.forEach((g, id) => { const c = colorAt(id); g.querySelector('.cell').style.fill = c || ''; }); },
    // 止まれる駅の印。selected なら、そこまでの道も描く
    setEnds(ids, selected, path) {
      gMarks.querySelectorAll('.end').forEach((e) => e.remove()); gPath.replaceChildren();
      if (path) el('polyline', { class: 'route', points: path.map((i) => `${BOARD[i].x},${BOARD[i].y}`).join(' ') }, gPath);
      for (const id of ids) {
        const g = el('g', { class: `end${id === selected ? ' on' : ''}`, 'data-id': id, transform: `translate(${BOARD[id].x} ${BOARD[id].y})` }, gMarks);
        el('circle', { r: 0.5, fill: 'transparent' }, g); el('circle', { class: 'ring', r: 0.36 }, g);
      }
    },
    async walk(i, path, ms) {
      const step = Math.min(ms, 2200 / path.length);
      gTokens.append(tokens[i].g);
      for (let k = 1; k < path.length; k++) {
        const a = BOARD[path[k - 1]], b = BOARD[path[k]], t0 = performance.now();
        await new Promise((done) => {
          const tick = (now) => {
            const t = Math.min(1, (now - t0) / step);
            const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 0.12;
            put(i, x, y);
            cam.x += (x - cam.x) * 0.12; cam.y += (y - cam.y) * 0.12; draw();
            if (t < 1 && !document.hidden) requestAnimationFrame(tick); else done();
          };
          requestAnimationFrame(tick);
          if (document.hidden) done();
        });
      }
    },
    setPad(px) { pad = px; draw(); },
    focus(id, z = Math.max(cam.z, 44), ms) { flyTo(BOARD[id].x, BOARD[id].y, z, ms); },
    showAll() { flyTo(W / 2, H / 2, fitZoom()); },
    // 何駅かが全部見えるように寄せる
    frame(ids) {
      const xs = ids.map((i) => BOARD[i].x), ys = ids.map((i) => BOARD[i].y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.min(56, size.w / (x1 - x0 + 2.6), (size.h - pad) / (y1 - y0 + 3)));
    },
  };
}

// 妨害キャラ「スカンピン」— 口の開いた空っぽのがま口（100×100）
export const PEST = `<path d="M14 40C4 66 14 94 50 94S96 66 86 40Z" fill="var(--pest)"/><path d="M12 40Q50 4 88 40Q50 54 12 40Z" fill="#2a2333"/>
<path d="M12 40Q50 4 88 40" fill="none" stroke="#e8b83a" stroke-width="7" stroke-linecap="round"/><path d="M12 40Q50 56 88 40" fill="none" stroke="#e8b83a" stroke-width="7" stroke-linecap="round"/>
<circle cx="50" cy="16" r="7" fill="#e8b83a"/><circle cx="36" cy="66" r="9" fill="#fff"/><circle cx="64" cy="66" r="9" fill="#fff"/><circle cx="38" cy="68" r="4.5" fill="#2a2333"/><circle cx="62" cy="68" r="4.5" fill="#2a2333"/>
<path d="M40 84Q50 77 60 84" fill="none" stroke="#2a2333" stroke-width="4" stroke-linecap="round"/>`;
