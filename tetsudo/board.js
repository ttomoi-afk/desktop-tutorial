// board.js — 盤面の立体表示（three.js / WebGL）。カメラ、光と影、駒の動き、指とマウスの操作を受け持つ。
// 立体の形は models.js、地形や線路の組み立ては world.js。駅名の札は、上に重ねた canvas（signs）に描く。
import * as T from './vendor/three.js';
import { BOARD, TRACKS, headingOf, wayOf } from './map.js';
import { Mold, colorNames } from './mold.js';
import { FORM_COLOR, HAT_COLOR } from './icons.js';
import { ARROW, DECK_Y, FLAG_POLE, PEST_BODY, STATION_ROOF, TRAIN, WHEEL, palette } from './models.js';
import { CHUNK, CHUNKS, FLOOR, X0, X1, Y0, Y1, buildChunk, buildFarRails, buildLand, buildWater, courseOf, rideHeight, stationAt, wheels } from './world.js';
import { lookOf } from './seasons.js';
import { COLS, GUIDE, KY, ROWS, labels } from './layout.js';
import { GO, GOAL, INK, MARK, ROOF, allyMark, face, hopAt, nextStage, noEntry, officeMark, ringAt, stageOf, stageSizes, USUAL } from './look.js';

const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Yu Gothic UI", sans-serif';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FOV = 28, TAN = Math.tan(FOV / 2 * Math.PI / 180), FAR = 15;                    // FAR: これより引くと、線路と駅を太い表示に切り替える
const mix = (a, b, k) => a + (b - a) * k, unit = (v) => Math.min(1, Math.max(0, v)), ease = (t) => t * t * (3 - 2 * t);
const trackOf = new Map(TRACKS.flatMap((t) => [[`${t.a}-${t.b}`, [t, 1]], [`${t.b}-${t.a}`, [t, -1]]]));
const SHADES = [1, 0.95, 1.05, 0.9, 1, 1, 1, 1];

// 色の番号 → 色の表（256 × 8）。季節が変わったら、この表だけを書き換える
function paint(tex, month, extra) {
  const pal = { ...palette(month, !!extra), body: '#d7141a', pest: FORM_COLOR.normal, ...extra }, d = tex.image.data;
  colorNames().forEach((name, i) => { const v = parseInt((name[0] === '#' ? name : pal[name]).slice(1), 16); for (let r = 0; r < 8; r++) { const o = (r * 256 + i) * 4; for (let k = 0; k < 3; k++) d[o + k] = Math.min(255, ((v >> (16 - k * 8)) & 255) * SHADES[r]); d[o + 3] = 255; } });
  tex.needsUpdate = true; return tex;
}
const chart = () => { const t = new T.DataTexture(new Uint8Array(256 * 8 * 4), 256, 8, T.RGBAFormat); t.colorSpace = T.SRGBColorSpace; t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; return t; };
// Mold（位置・向き・色の番号）を、小さくまとめた頂点データにする
function geometry(m) {
  const n = m.count, g = new T.BufferGeometry(), normal = new Int8Array(n * 4), uv = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) normal[i * 4 + k] = Math.round(m.n[i * 3 + k] * 127); uv[i * 4] = m.c[i * 2]; uv[i * 4 + 1] = m.c[i * 2 + 1] * 32 + 16; }
  g.setAttribute('position', new T.BufferAttribute(m.p.slice(0, n * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(normal, 4, true)); g.setAttribute('uv', new T.BufferAttribute(uv, 4, true));
  return g;
}
const picture = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };

export function createBoard(canvas, { onStation, onStage = () => {} }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });   // 使えない端末では例外になる
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const signs = document.createElement('canvas'), ctx = signs.getContext('2d'); signs.className = 'signs'; signs.setAttribute('aria-hidden', 'true'); canvas.after(signs);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(FOV, 1, 1, 100);
  const sky = new T.HemisphereLight('#ffffff', '#cdd3d8', 1.9), sun = new T.DirectionalLight('#ffffff', 1.95); scene.add(sky, sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.intensity = 0.42;
  const SUN = new T.Vector3(-0.62, 1.05, 0.34).normalize();

  let month = 4, tide = null, owners = [], allies = [], offices = [];   // tide: 水面を月の色に塗る
  const colors = chart(), solid = new T.MeshLambertMaterial({ map: colors });
  const add = (geo, mat, cast = false, parent = scene) => { const m = new T.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };

  // ── 動かないもの。地面は全部、線路・駅・飾りは視点の近くの区画だけを、近い順に組み立てる
  const drop = (list) => { for (const o of list) { o.removeFromParent(); o.geometry?.dispose(); } };
  const near = new T.Group(), far = new T.Group(), props = new T.Group(); scene.add(near, far, props);
  const waiting = [...CHUNKS], full = new Map(), KEEP = 150;       // full: 線路と飾りまで作ってある区画 → その立体
  const away = (q) => Math.max(Math.abs(q.x - cam.x), Math.abs(q.y - cam.y)), sight = () => Math.max(size.w / cam.z, size.h / cam.z / 0.6) / 2 + CHUNK;
  let blank = [], blankFor = '';                                   // これから細かく作る区画
  function build(limit) {
    const close = cam.z >= FAR, key = `${Math.round(cam.x / 4)},${Math.round(cam.y / 4)},${close && Math.round(sight() / 4)}`;
    if (key !== blankFor) {
      blankFor = key; const r = sight(); blank = close ? CHUNKS.filter((q) => !full.has(q) && away(q) < r).sort((a, b) => away(b) - away(a)) : [];
      waiting.sort((a, b) => away(b) - away(a));
      if (full.size > KEEP) for (const [q, list] of [...full].filter(([q]) => away(q) > r * 1.5).sort((a, b) => away(b[0]) - away(a[0])).slice(0, full.size - KEEP)) { drop(list); full.delete(q); }
    }
    if (!blank.length && !waiting.length) return false;
    const t0 = performance.now();
    do {
      const fine = blank.length > 0, q = fine ? blank.pop() : waiting.pop(); if (Math.abs(q.x - lit.x) < lit.r + CHUNK && Math.abs(q.y - lit.y) < lit.r + CHUNK) renderer.shadowMap.needsUpdate = true;
      if (fine) { const p = buildChunk(q); full.set(q, [[p.near, near], [p.small, props], [p.big, props]].filter(([m]) => m.count).map(([m, group]) => add(geometry(m), solid, true, group))); } else add(geometry(buildLand(q)), solid, true);
    } while ((blank.length || waiting.length) && performance.now() - t0 < limit);
    return true;
  }
  add(geometry(buildFarRails()), solid, false, far);
  const spinners = wheels.map(([x, y]) => { const m = add(geometry(WHEEL), solid, false, props); m.position.set(x, 0.98, y); return m; });

  // 物件の駅の屋根。独占した人の色に塗り替える
  const cities = BOARD.filter((s) => s.kind === 'city'), M = new T.Matrix4(), Q = new T.Quaternion(), V = (x, y, z) => new T.Vector3(x, y, z);
  const roofs = new T.InstancedMesh(geometry(STATION_ROOF), solid, cities.length), plates = new T.InstancedMesh(geometry(new Mold(40).box(1, 1, 1, 0, 0, 0, 'white')), solid, BOARD.length * 2);
  cities.forEach((s, i) => { const a = stationAt(s); roofs.setMatrixAt(i, M.compose(V(a.x, a.y, a.z), Q, V(a.s, a.s, a.s))); }); roofs.castShadow = roofs.receiveShadow = true; near.add(roofs);
  BOARD.forEach((s, i) => { const r = s.kind === 'city' ? 0.06 : -0.1; plates.setMatrixAt(i * 2, M.compose(V(s.x, 0, s.y), Q, V(s.w * 2 + 1 + r, 0.34, s.h * 2 + 1 + r))); plates.setMatrixAt(i * 2 + 1, M.compose(V(s.x, 0.3, s.y), Q, V(s.w * 2 + 0.62 + r, 0.12, s.h * 2 + 0.62 + r))); plates.setColorAt(i * 2, new T.Color(MARK)); });
  far.add(plates);
  function dress() { cities.forEach((s, i) => roofs.setColorAt(i, new T.Color(owners[s.id] || ROOF))); BOARD.forEach((s, i) => plates.setColorAt(i * 2 + 1, new T.Color(owners[s.id] || '#ffffff'))); roofs.instanceColor.needsUpdate = plates.instanceColor.needsUpdate = true; }
  dress(); roofs.computeBoundingSphere(); plates.computeBoundingSphere();

  // 水面
  {
    const { pos, tint } = buildWater(), n = tint.length, g = new T.BufferGeometry(), normal = new Float32Array(n * 3), color = new T.BufferAttribute(new Float32Array(n * 3), 3), k = new T.Color();
    for (let i = 0; i < n; i++) normal[i * 3 + 1] = 1;
    tide = ({ waterA, waterB }) => { const a = new T.Color(waterA), b = new T.Color(waterB); for (let i = 0; i < n; i++) { k.copy(a).lerp(b, tint[i] ** 0.7); color.setXYZ(i, k.r, k.g, k.b); } color.needsUpdate = true; };
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new T.BufferAttribute(normal, 3)); g.setAttribute('color', color);
    add(g, new T.MeshLambertMaterial({ vertexColors: true }));
  }
  {                                                      // 盤の下に落ちる影
    const soft = picture(256, 256, (c) => { const g = c.createRadialGradient(128, 128, 40, 128, 128, 128); g.addColorStop(0, 'rgb(40 50 60 / .3)'); g.addColorStop(1, 'rgb(40 50 60 / 0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); });
    const m = add(new T.PlaneGeometry((X1 - X0) * 1.3, (Y1 - Y0) * 1.36), new T.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set((X0 + X1) / 2 + 6, FLOOR - 0.6, (Y0 + Y1) / 2 + 4);
  }

  // ── 視点（中心 x, y と、1マスの画素数 z）
  const cam = { x: COLS / 2, y: ROWS / 2, z: 34 };
  let size = { w: 1, h: 1 }, pad = 0, fly = null, dist = 50;                          // pad: 下の操作パネルに隠れる高さ
  const fitZoom = () => Math.min(size.w / (COLS + 4), (size.h - pad) / (ROWS * 0.98 + 6));
  const stages = () => stageSizes(fitZoom(), size.w < 700);
  let base = 0, stage = -1;                              // base: 駅へ寄るときの大きさ（選んだ段階を保つ）
  const usual = () => base || stages()[USUAL];
  const clamp = () => { cam.z = Math.min(Math.max(110, stages().at(-1)), Math.max(fitZoom() * 0.92, cam.z)); cam.x = Math.min(COLS - 2, Math.max(1, cam.x)); cam.y = Math.min(ROWS - 1, Math.max(1, cam.y)); };
  function aim() {
    clamp(); const tilt = mix(66, 50, ease(unit((cam.z - 5) / 25))) * Math.PI / 180;    // 近づくほど低い目線にする
    dist = size.h / (2 * TAN * cam.z); camera.aspect = size.w / size.h; camera.near = dist * 0.3; camera.far = dist * 2.4 + 30;
    camera.position.set(cam.x, dist * Math.sin(tilt), cam.y + dist * Math.cos(tilt)); camera.lookAt(cam.x, 0, cam.y);
    camera.setViewOffset(size.w, size.h, 0, pad / 2, size.w, size.h); camera.updateMatrixWorld();
  }
  const P = new T.Vector3();
  const project = (x, y, z) => { P.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); const depth = -P.z; P.applyMatrix4(camera.projectionMatrix); return [(P.x + 1) / 2 * size.w, (1 - P.y) / 2 * size.h, cam.z * dist / depth]; };   // 画面の位置と、そこでの1マスの画素数
  function toMap(px, py) { const r = canvas.getBoundingClientRect(); P.set((px - r.left) / size.w * 2 - 1, 1 - (py - r.top) / size.h * 2, 0.5).unproject(camera).sub(camera.position); const k = (0.1 - camera.position.y) / P.y; return [camera.position.x + P.x * k, camera.position.z + P.z * k]; }
  const lit = { x: 1e9, y: 0, r: 0 };                    // 影を作っている範囲。視点が外れたら作り直す
  function light() {
    const need = Math.max(size.w / cam.z, size.h / cam.z / 0.72) * 0.62 + 2, step = lit.r / 5;
    if (need <= lit.r && need > lit.r / 2.2 && Math.hypot(cam.x - lit.x, cam.y - lit.y) < step) return;
    lit.r = need * 1.3; lit.x = cam.x; lit.y = cam.y;
    sun.target.position.set(lit.x, 0, lit.y); sun.position.copy(SUN).multiplyScalar(lit.r + 30).add(sun.target.position); sun.target.updateMatrixWorld();
    const s = sun.shadow.camera; s.left = s.bottom = -lit.r; s.right = s.top = lit.r; s.near = 1; s.far = lit.r * 2 + 60; s.updateProjectionMatrix(); sun.shadow.normalBias = 0.02 + lit.r / 1200; renderer.shadowMap.needsUpdate = true;
  }

  // ── 駒と印
  let tokens = [], front = 0, goal = -1, ends = null, trail = null, nexts = [], blocks = [], rings = [], hop = null;   // rings: 効果を受けた駒の輪 hop: はねている駒
  const blob = picture(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 6, 32, 32, 32); g.addColorStop(0, 'rgb(20 15 10 / .55)'); g.addColorStop(1, 'rgb(20 15 10 / 0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  const blobMat = new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }), trainGeo = geometry(TRAIN), pestGeo = geometry(PEST_BODY);
  const pestMats = Object.fromEntries(Object.entries(FORM_COLOR).map(([f, pest]) => { const hat = HAT_COLOR[f]; return [f, new T.MeshLambertMaterial({ map: paint(chart(), 4, { pest, ...(hat && f !== 'normal' ? { onion: hat, tanD: hat } : {}) }) })]; })), PEST_SIZE = { chibi: 0.8, big: 1.65, storm: 1.25, king: 1.95 };   // 書いていない姿は 1.15
  const flag = new T.Group(), cloth = new T.PlaneGeometry(1.05, 0.66, 8, 1); cloth.translate(0.525, 0, 0);
  add(geometry(FLAG_POLE), solid, false, flag); const flagCloth = add(cloth, new T.MeshLambertMaterial({ color: GOAL, side: T.DoubleSide }), false, flag); flagCloth.position.set(0.03, 1.52, 0);
  const halo = add(new T.TorusGeometry(0.5, 0.045, 6, 40), new T.MeshBasicMaterial({ color: GOAL })); halo.rotation.x = -Math.PI / 2; halo.receiveShadow = false;
  scene.add(flag);
  const shine = new T.MeshBasicMaterial({ color: GO }), shineRed = new T.MeshBasicMaterial({ color: GOAL }), path3 = new T.MeshBasicMaterial({ color: GO, transparent: true, opacity: 0.86 });
  const arrowGeo = geometry(ARROW), arrowMat = new T.MeshLambertMaterial({ map: colors, emissive: '#5a4200' }), TURN = { right: 0, up: Math.PI / 2, left: Math.PI, down: -Math.PI / 2 }, STEP = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] };
  const ringGeo = new T.TorusGeometry(1, 0.09, 6, 48).rotateX(Math.PI / 2);
  const grown = () => Math.max(1, 15 / cam.z);           // 引いて見たときも、駒と印は小さくしすぎない
  const slot = (i, n, s) => (n < 2 ? [0, 0.13] : n < 3 ? [[-0.2, 0.02], [0.2, 0.3]][i] : [[-0.32, -0.02], [0.32, -0.02], [-0.32, 0.32], [0.32, 0.32]][i]).map((v) => v * (s.w ? 1.25 : 1));
  // 駅から駅への道のり。t: 0〜1 での位置・高さ・向き
  const ride = (a, b) => { const [t, dir] = trackOf.get(`${a}-${b}`), c = courseOf(t); return { total: c.total, at(k) { const d = dir > 0 ? c.total * k : c.total * (1 - k), p = c.point(d), q = c.point(Math.min(c.total, Math.max(0, d + dir * 0.06))), o = c.point(Math.min(c.total, Math.max(0, d - dir * 0.06))); return { x: p[0], z: p[1], y: rideHeight(c, d), yaw: Math.atan2(-(q[1] - o[1]), q[0] - o[0]) }; } }; };

  let clock = 0, last = 0, raf = 0, dirty = true, walking = 0, slowFrames = 0, quality = 2;
  const wake = () => { dirty = true; if (!raf && !document.hidden) raf = requestAnimationFrame(frame); };
  function frame(now) {
    raf = 0; if (document.hidden) return;
    const shown = canvas.clientWidth > 0, busy = fly || walking || fingers.size || waiting.length || blank.length || rings.length || hop;
    if (!shown) return;                                  // 盤面が出ていない間は止める（出たときに resize で再開）
    if (!calm || busy || dirty) raf = requestAnimationFrame(frame);
    if (!busy && !dirty && now - last < (cam.z < FAR ? 90 : 45)) return;                 // 何も動かしていないときは、旗や印のためにゆっくり描く
    const dt = Math.min(0.1, (now - last) / 1000); last = now; if (!calm) clock += dt; dirty = false;
    if (fly) { const t = unit((now - fly.t0) / fly.ms), k = ease(t); for (const a of ['x', 'y', 'z']) cam[a] = mix(fly.from[a], fly.to[a], k); if (t >= 1) { fly = null; dirty = true; } }
    if (walking && tokens[front]) { const me = tokens[front], k = 1 - Math.exp(-dt * 7); cam.x = mix(cam.x, me.x, k); cam.y = mix(cam.y, me.z, k); }
    build(9); draw();
    // 重い端末では、描く細かさを下げて動きを優先する
    if ((fly || walking) && !waiting.length && !blank.length) { slowFrames = Math.max(0, slowFrames + (dt > 0.034 ? 1 : -0.6)); if (slowFrames > 14 && quality > 0) { quality--; slowFrames = 0; dpr = quality ? Math.min(dpr, 1.4) : 1; if (!quality) { sun.castShadow = false; } resize(); } }
  }
  function draw() {
    aim(); light(); const now = stageOf(fly ? fly.to.z : cam.z, stages()); if (now !== stage) onStage(stage = now); near.visible = cam.z >= FAR; far.visible = !near.visible; props.visible = near.visible;   // 引いて見るときは、地形・路線・駅だけにする
   
    const beat = calm ? 0.5 : (Math.sin(clock * 4) + 1) / 2, k = grown(), t0 = performance.now();
    if (hop && t0 > hop.t0 + hop.ms) { hop = null; dirty = true; }
    spinners.forEach((m, i) => { m.rotation.z = -clock * 0.28 + i; });
    tokens.forEach((t, i) => {
      const s = t.scale * k * 0.96; t.group.position.set(t.x, t.y + (hop?.i === i ? hopAt((t0 - hop.t0) / hop.ms, calm) * k : 0), t.z); t.group.scale.setScalar(s); t.group.rotation.y = t.yaw;
      t.pest.visible = !!t.curse; if (t.curse) { t.pest.material = pestMats[t.curse]; const q = (PEST_SIZE[t.curse] || 1.15) * k * Math.max(0.8, t.scale); t.pest.scale.setScalar(q); t.pest.position.set(t.x + 0.52 * k, t.y + (0.6 + beat * 0.12) * k, t.z + 0.1 * k); t.pest.rotation.y = t.curse === 'storm' && !calm ? clock * 7 : 0.25 - beat * 0.4; }
    });
    flag.visible = halo.visible = goal >= 0;
    if (goal >= 0) {
      const s = BOARD[goal]; flag.position.set(s.x - (s.w + 0.36) * (k > 1 ? 0 : 1), DECK_Y, s.y - s.h - 0.3); flag.scale.setScalar(k * (s.h ? 1.3 : 1.1));
      halo.position.set(s.x, 0.24, s.y); halo.scale.set((s.w * 2 + 1.75) * k + beat * 0.25, (s.h * 2 + 1.75) * k + beat * 0.25, k);
      const p = cloth.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x * 5 - clock * 6) * 0.09 * x); } p.needsUpdate = true; cloth.computeVertexNormals();
    }
    for (const n of nexts) { const [dx, dy] = STEP[n.dir], b = 0.05 + beat * 0.13, f = 1 + (k - 1) * 0.9; n.mesh.position.set(n.x + dx * b * f, 0.3 + beat * 0.05, n.z + dy * b * f); n.mesh.scale.setScalar(f * 1.05); }
    if (ends) ends.position.y = 0.05 + beat * 0.07;
    rings = rings.filter((o) => {
      const t = (t0 - o.t0) / o.ms, on = tokens[o.i]; if (t >= 1 || !on) { o.mesh.removeFromParent(); o.mesh.material.dispose(); dirty = true; return false; }
      const { r, a } = ringAt(t, calm); o.mesh.position.set(on.x, on.y + 0.12, on.z); o.mesh.scale.setScalar(r * k); o.mesh.material.opacity = a; return true;
    });
    renderer.render(scene, camera); write();
  }

  // ── 上に重ねる文字: 駅名の札、駒の頭文字、画面の外にある目的地の方向
  const stock = new Map();
  function sign(id, l, px) {                             // 札の絵。大きさがほぼ同じ間は使い回す
    const old = stock.get(id); if (old && Math.abs(old.px / px - 1) < 0.07) return old.c;
    const c = old?.c || document.createElement('canvas'), u = px / l.size; c.width = Math.ceil(l.w * u) + 4; c.height = Math.ceil(l.h * u) + 4; const g = c.getContext('2d'), w = l.w * u, h = l.h * u, r = h * 0.24;
    g.beginPath(); g.roundRect(2, 2, w, h, r); g.fillStyle = 'rgb(255 255 255 / .94)'; g.fill(); g.lineWidth = Math.max(1, px * 0.05); g.strokeStyle = 'rgb(38 43 49 / .28)'; g.stroke();
    g.fillStyle = INK; g.font = `${l.big ? 800 : 500} ${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(BOARD[id].name, 2 + w / 2, 2 + h * 0.54); stock.set(id, { c, px }); return c;
  }
  function write() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, size.w, size.h); const k = grown();
    const heads = tokens.map((t) => { const s = t.scale, [x, y, q] = project(t.x, t.y + (0.98 + (1 - s) * 0.1) * k * s, t.z); return { t, x, y, r: Math.max(9, Math.min(15, 0.24 * q * k * Math.max(0.8, s))) }; });
    const lead = (t) => tokens.length > 1 && t === tokens[front];
    const keep = tokens.map((t) => { const [x, y, q] = project(t.x, t.y + 0.35 * k, t.z), a = 0.5 * q * k * t.scale; return [x - a, y - a * 0.9, x + a, y + a * 0.75]; }).concat(nexts.map((n) => { const [x, y, q] = project(n.mesh.position.x, 0.3, n.mesh.position.z), a = 0.3 * q * k; return [x - a, y - a, x + a, y + a]; })), hit = (b) => keep.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    // 札は読める大きさに保ち、重なる分は、目的地・駒のいる駅・主な駅・物件の駅の順に残す
    const used = [], pinned = new Set(nexts.map((n) => n.id));
    const put = (id, l, px, far) => {
      const s = BOARD[id], [x0, y0, q] = project(l.x, 0.12, l.y / KY); let x = x0, y = y0; if (x < -90 || y < -30 || x > size.w + 90 || y > size.h + 30) return;
      const w = l.w * px / l.size, h = l.h * px / l.size, more = px / (l.size * q) - 1;
      if (far) { [x, y] = project(s.x, 0, s.y); y += 16; } else if (more > 0) { if (Math.abs(l.x - s.x) > s.w + 0.5) x += Math.sign(l.x - s.x) * (w - l.w * q) / 2; else y += Math.sign(l.y / KY - s.y) * (h - l.h * q) / 2; }
      const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2], slack = far ? 0 : 3; if (used.some((o) => b[0] < o[2] - slack && b[2] > o[0] + slack && b[1] < o[3] - slack && b[3] > o[1] + slack)) return; used.push(b);
      const c = sign(id, l, Math.round(px * dpr)), k = px / stock.get(id).px; ctx.globalAlpha = !far && hit(b) ? 0.3 : 1; ctx.drawImage(c, b[0] - 2 * k, b[1] - 2 * k, c.width * k, c.height * k); ctx.globalAlpha = 1;
    };
    if (cam.z >= FAR) {
      const small = cam.z > stages()[USUAL] * 0.8, rank = (s) => (s.id === goal ? 0 : pinned.has(s.id) ? 1 : GUIDE.includes(s.id) ? 2 : labels[s.id].big ? 3 : 4);
      for (const s of BOARD.filter((q) => !q.halt && (small || labels[q.id].big || pinned.has(q.id) || q.id === goal)).sort((a, b) => rank(a) - rank(b) || a.id - b.id)) { const l = labels[s.id], q = project(l.x, 0.12, l.y / KY)[2]; put(s.id, l, Math.min(20, Math.max(11, l.size * q))); }
    } else for (const id of [goal, ...GUIDE]) if (id >= 0) { if (id !== goal && !used.pins) { used.pins = true; for (const { x, y, r } of heads) used.push([x - r, y - r * 1.9, x + r, y + r * 0.8]); } const n = [...BOARD[id].name].length; put(id, { ...labels[id], size: 12, w: n * 12 + 10, h: 18, big: true }, 12, true); }
    for (const w of allies) { const s = BOARD[w.at], [x, y, q] = project(s.x + s.w + 0.5, 0.75, s.y - s.h - 0.4); allyMark(ctx, face(w.who, wake), x, y, Math.min(26, Math.max(11, 0.36 * q)), w.color); }
    if (cam.z >= FAR) for (const o of offices) { const s = BOARD[o.at], [x, y, q] = project(s.x - s.w - 0.5, 0.75, s.y + (o.at === goal ? s.h + 0.4 : -s.h - 0.4)); officeMark(ctx, x, y, Math.min(20, Math.max(9, 0.27 * q)), o.color); }
    for (const id of blocks) { const s = BOARD[id], [x, y, q] = project(s.x, 0.5, s.y); noEntry(ctx, x, y, Math.max(9, 0.4 * q * k)); }
    for (const { t, x, y: y0, r: r0 } of heads.sort((a, b) => lead(a.t) - lead(b.t) || a.y - b.y)) { const r = r0 * (lead(t) ? 1.25 : 1), y = y0 - (lead(t) && !walking ? 3 + Math.abs(Math.sin(clock * 3)) * 5 : 0); ctx.beginPath(); ctx.moveTo(x - r * 0.42, y - r * 0.2); ctx.lineTo(x, y + r * 0.62); ctx.lineTo(x + r * 0.42, y - r * 0.2); ctx.fillStyle = t.color; ctx.fill(); ctx.beginPath(); ctx.arc(x, y - r * 0.75, r, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = r * 0.3; ctx.strokeStyle = t.color; ctx.stroke(); ctx.fillStyle = INK; ctx.font = `800 ${r * 1.15}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t.letter, x, y - r * 0.68); }
    if (goal >= 0) {
      const s = BOARD[goal], [x, y] = project(s.x, 0.2, s.y), bottom = size.h - pad, m = 26;
      if (x < 0 || x > size.w || y < 0 || y > bottom) {
        const cx = size.w / 2, cy = bottom / 2, a = Math.atan2(y - cy, x - cx), q = Math.min((cx - m) / Math.abs(Math.cos(a) || 1e-6), (cy - m) / Math.abs(Math.sin(a) || 1e-6)); ctx.save(); ctx.translate(cx + Math.cos(a) * q, cy + Math.sin(a) * q); ctx.rotate(a);
        ctx.beginPath(); ctx.arc(0, 0, 15, 0.75, Math.PI * 2 - 0.75); ctx.lineTo(25, 0); ctx.closePath(); ctx.fillStyle = GOAL; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.rotate(-a); ctx.beginPath(); ctx.moveTo(-3, 8); ctx.lineTo(-3, -8); ctx.lineTo(8, -4); ctx.lineTo(-3, 0); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
      }
    }
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; size = { w, h };
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); signs.width = Math.round(w * dpr); signs.height = Math.round(h * dpr); stock.clear(); wake();
  }
  function flyTo(x, y, z = cam.z, ms = 500) { if (!ms || document.hidden || calm) { fly = null; Object.assign(cam, { x, y, z }); wake(); return; } fly = { from: { ...cam }, to: { x, y, z }, t0: performance.now(), ms }; wake(); }

  // ── 指とマウスの操作（1本で移動、2本で拡大）
  const fingers = new Map(); let dragged = 0;
  const settle = () => { if (cam.z >= FAR) base = cam.z; };   // 指やホイールで決めた大きさも、次に駅へ寄るときに使う
  const hold = (px, py, change) => { aim(); const a = toMap(px, py); change(); aim(); const b = toMap(px, py); cam.x += a[0] - b[0]; cam.y += a[1] - b[1]; wake(); };
  canvas.addEventListener('pointerdown', (e) => { fly = null; if (!fingers.size) dragged = 0; fingers.set(e.pointerId, [e.clientX, e.clientY]); });
  canvas.addEventListener('pointermove', (e) => {
    const old = fingers.get(e.pointerId); if (!old) return;
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1], now = [e.clientX, e.clientY]; dragged += Math.hypot(now[0] - old[0], now[1] - old[1]); fingers.set(e.pointerId, now);
    if (dragged > 6 && !canvas.hasPointerCapture(e.pointerId)) canvas.setPointerCapture(e.pointerId);
    if (other) { const before = Math.hypot(old[0] - other[0], old[1] - other[1]), after = Math.hypot(now[0] - other[0], now[1] - other[1]); if (before > 0) hold((now[0] + other[0]) / 2, (now[1] + other[1]) / 2, () => { cam.z *= after / before; }); settle(); } else if (dragged > 6) { aim(); const a = toMap(...old), b = toMap(...now); cam.x += a[0] - b[0]; cam.y += a[1] - b[1]; wake(); }
  });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, (e) => { fingers.delete(e.pointerId); });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); fly = null; hold(e.clientX, e.clientY, () => { cam.z *= Math.exp(-e.deltaY * 0.0015); }); settle(); }, { passive: false });
  canvas.addEventListener('click', (e) => {
    if (dragged > 6) return; aim();
    const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    const arrow = nexts.map((n) => { const [x, y] = project(n.x, 0.35, n.z); return { id: n.id, d: Math.hypot(x - px, y - py) }; }).sort((a, b) => a.d - b.d)[0]; if (arrow && arrow.d < Math.max(20, cam.z * 0.5)) return onStation(arrow.id, true);
    const [x, y] = toMap(e.clientX, e.clientY), reach = Math.max(0.3, 14 / cam.z); let best = null;
    for (const s of BOARD) { const d = Math.hypot(Math.max(0, Math.abs(s.x - x) - s.w - 0.48), Math.max(0, Math.abs(s.y - y) - s.h - 0.48)); if (d < reach && (!best || d < best.d)) best = { d, id: s.id }; }
    if (best) onStation(best.id);
  });
  new ResizeObserver(resize).observe(canvas); document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  document.fonts?.ready.then(() => { stock.clear(); wake(); }); document.fonts?.addEventListener?.('loadingdone', () => { stock.clear(); wake(); });
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { lit.r = 0; wake(); });
  resize();

  const seat = (t, id, i, n) => { const s = BOARD[id], [dx, dy] = slot(i, n, s); Object.assign(t, { x: s.x + dx, y: DECK_Y + 0.01, z: s.y + dy + (s.h ? 0.55 : 0), scale: (n > 2 ? 0.66 : n > 1 ? 0.76 : 0.92) * (s.w ? 1.2 : 1), yaw: Math.cos(t.yaw) < -0.1 ? Math.PI + 0.42 : -0.42 }); };
  let lines3 = [], dyed = false;
  function dye(n) { month = n; dyed = true; const look = lookOf(n); paint(colors, n); tide(look); sky.color.set(look.sky); sun.color.set(look.sun); }   // 盤面を、その月の色に塗りかえる
  return {
    setPlayers(players) {
      for (const t of tokens) { t.group.removeFromParent(); t.pest.removeFromParent(); t.colors.dispose(); }
      tokens = players.map((q) => {
        const tex = paint(chart(), month, { body: q.color }), group = new T.Group(), train = add(trainGeo, new T.MeshLambertMaterial({ map: tex }), false, group), shade = new T.Mesh(new T.PlaneGeometry(1.5, 0.75), blobMat); train.receiveShadow = false; shade.rotation.x = -Math.PI / 2; shade.position.y = 0.012; shade.renderOrder = 1; group.add(shade); scene.add(group);
        const pest = add(pestGeo, pestMats.normal); pest.visible = false; pest.receiveShadow = false; return { x: 0, y: DECK_Y, z: 0, yaw: -0.42, scale: 1, color: q.color, letter: [...q.name][0] || '?', group, pest, colors: tex, curse: '' };
      });
    },
    setMonth(n) { if (month !== n || !dyed) dye(n); wake(); },
    // 状態に合わせて駒を置く。here を渡すと、手番の人だけその駅に置く（1マスずつ進めている途中）
    sync(s, here) {
      const byPlace = new Map(); s.players.forEach((q, i) => { const id = i === s.turn && here != null ? here : q.at; byPlace.set(id, [...(byPlace.get(id) || []), i]); });
      for (const [id, list] of byPlace) list.forEach((i, n) => seat(tokens[i], id, n, list.length));
      tokens.forEach((t, i) => { t.curse = s.pest?.on === i ? s.pest.form : ''; }); front = s.turn; wake();
    },
    place(i, id) { seat(tokens[i], id, 0, 1); front = i; wake(); },
    setGoal(id) { goal = id; wake(); },
    setAllies(list) { allies = list; wake(); },
    setOffices(list) { offices = list; wake(); },        // 鉄道会社の本社 [{ at, color: 持ち主の色か '' }]
    setBlocks(ids) { if (blocks.join() !== ids.join()) { blocks = ids; wake(); } },
    // 効果を受けた人の駒に、広がる輪を出す
    ping(list, color, ms = 1500) {
      for (const i of list) { const mesh = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false })); mesh.renderOrder = 5; scene.add(mesh); rings.push({ i, mesh, t0: performance.now(), ms }); } wake();
    },
    cheer(i, ms = 1500) { hop = { i, t0: performance.now(), ms }; wake(); },
    setOwners(colorAt) { const now = BOARD.map((s) => colorAt(s.id) || ''); if (now.some((x, i) => x !== (owners[i] || ''))) { owners = now; dress(); wake(); } },
    // 止まれる駅の印、歩いてきた道、次に進める向きの矢印
    setMarks({ stops = [], path = null, ways = [] } = {}) {
      drop(lines3); lines3 = []; for (const n of nexts) n.mesh.removeFromParent(); ends = null;
      const frameOf = (ids, mat) => { if (!ids.length) return; const m = new Mold(400); for (const id of ids) { const s = BOARD[id], w = s.w * 2 + 1.16, h = s.h * 2 + 1.16, t = 0.1; for (const q of [-1, 1]) { m.box(w, 0.1, t, s.x, DECK_Y - 0.04, s.y + q * (h - t) / 2, 'white'); m.box(t, 0.1, h, s.x + q * (w - t) / 2, DECK_Y - 0.04, s.y, 'white'); } } const o = new T.Mesh(geometry(m), mat); group.add(o); lines3.push(o); };
      const group = new T.Group(); if (stops.length) { frameOf(stops.filter((i) => i !== goal), shine); frameOf(stops.filter((i) => i === goal), shineRed); scene.add(group); lines3.push(group); ends = group; }
      trail = path;
      if (trail?.length > 1) { const m = new Mold(600); for (let i = 1; i < trail.length; i++) { const r = ride(trail[i - 1], trail[i]), n = Math.max(2, Math.ceil(r.total / 0.2)); let a = r.at(0); for (let j = 1; j <= n; j++) { const b = r.at(j / n), side = (q, o) => [q.x - Math.sin(q.yaw) * o * -1, q.y + 0.03, q.z + Math.cos(q.yaw) * o]; m.quad(side(a, 0.2), side(b, 0.2), side(b, -0.2), side(a, -0.2), 'white'); a = b; } } const o = new T.Mesh(geometry(m), path3.clone()); o.material.side = T.DoubleSide; scene.add(o); lines3.push(o); }
      nexts = ways.map((id) => { const from = path.at(-1), dir = headingOf(from, id), s = BOARD[from], [dx, dy] = STEP[dir], [x, y] = wayOf(from, id)[0], mesh = add(arrowGeo, arrowMat); mesh.rotation.y = TURN[dir]; mesh.receiveShadow = false; return { id, dir, mesh, x: dx ? s.x + dx * (s.w + 0.98) : x, z: dy ? s.y + dy * (s.h + 0.98) : y }; });
      wake();
    },
    async walk(i, path, ms) {
      const step = Math.min(ms, 2600 / path.length), me = tokens[i]; front = i; fly = null; me.scale = 0.92; walking++; wake();
      for (let n = 1; n < path.length; n++) {
        const r = ride(path[n - 1], path[n]), t0 = performance.now(), place = (k) => { const q = r.at(k); me.x = q.x; me.y = q.y - 0.01; me.z = q.z; const turn = Math.atan2(Math.sin(q.yaw - me.yaw), Math.cos(q.yaw - me.yaw)); me.yaw += turn * 0.45; };
        await new Promise((done) => { const tick = (now) => { const k = unit((now - t0) / step); place(k); if (k < 1 && !document.hidden) requestAnimationFrame(tick); else { place(1); done(); } }; if (document.hidden) { place(1); done(); } else requestAnimationFrame(tick); });
      }
      walking--; wake();
    },
    setPad(px) { if (pad !== px) { pad = px; wake(); } },
    focus(id, z = usual(), ms) { flyTo(BOARD[id].x, BOARD[id].y, z ?? (fly ? fly.to.z : cam.z), ms); },   // z が null なら、いまの大きさのまま
    // 拡大の段階。i: 0（全体）〜。引いた段階から寄るときは、手番の駒のまわりを見せる
    setStage(i) {
      const sizes = stages(), whole = stageOf(fly ? fly.to.z : cam.z, sizes) < 2 && i >= 2, me = tokens[front], to = fly?.to || cam; if (sizes[i] >= FAR) base = sizes[i]; if (i !== stage) onStage(stage = i);
      if (i === 0) flyTo((COLS - 1) / 2, ROWS / 2 - 1, sizes[0], 450); else flyTo(whole && me ? me.x : to.x, whole && me ? me.z : to.y, sizes[i], 350);
    },
    zoom(dir) { this.setStage(nextStage(fly ? fly.to.z : cam.z, stages(), dir)); },
    // 何駅かが全部見えるように寄せる
    frame(ids) { const xs = ids.map((i) => BOARD[i].x), ys = ids.map((i) => BOARD[i].y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.min(size.w < 700 ? 36 : 46, Math.max(15, Math.min(size.w / (x1 - x0 + 4), (size.h - pad) / ((y1 - y0) * 0.8 + 4))))); },
    look(x, y, z) { fly = null; Object.assign(cam, { x, y, z }); wake(); },
    ready: () => !waiting.length && !blank.length,
    dispose() { cancelAnimationFrame(raf); raf = -1; waiting.length = blank.length = 0; signs.remove(); renderer.dispose(); renderer.forceContextLoss(); },
  };
}
