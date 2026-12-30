// ending.js — 最後の決算のあとのエンディングと、総資産のうつりかわりのグラフ。
// 全員の列車が四季の関西を走り抜け、旅の表彰、優勝の発表と続く。押すと次へ進み、「とばす」で終わる。
import { TRAIN, sprites } from './art.js';
import { STATIONS } from './map.js';
import { ALLY } from './icons.js';
import { SEASONS, lookOf } from './seasons.js';
import { h, btn, picture, still, yen } from './dom.js';
import { sound } from './sound.js';

const SCENE = { spring: [4, '#bfe3f7', '#fdeef3'], summer: [7, '#5cb7ec', '#d8f3fb'], autumn: [10, '#f6b98a', '#fdecd2'], winter: [1, '#a9c1dd', '#eef4fb'] };   // 月, 空の上と下
// 流れる景色。記号は art.js の絵。[奥, 手前]
const VIEW = ['M  T N   A  M   U W  N  B D C k ', 'ts h b ys i t f s j  bt h s y t'];
// 絵を横に並べた、つなぎ目のない1枚の帯
function strip(month, line, ground, high) {
  const art = sprites(month); let x = 0, body = '';
  for (const c of line) { const a = art[c]; if (a) { body += `<g transform="translate(${x} ${high - a.h})">${a.svg}</g>`; x += a.w * 100; } else x += 60; }
  return { width: x, url: `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${x}" height="${high + 14}" viewBox="0 0 ${x} ${high + 14}"><path d="M0 ${high - 16}H${x}V${high + 14}H0Z" fill="${ground}"/>${body}</svg>`)}")` };
}
function scenery(name) {
  const [month, top, low] = SCENE[name], look = lookOf(month), layers = VIEW.map((line, i) => { const s = strip(month, line, i ? look.grassA : look.hillA, i ? 130 : 260), k = i ? 0.72 : 0.62; return h('div', { className: `land ${i ? 'close' : 'away'}`, style: { '--w': `${s.width * k}px`, '--h': `${(i ? 144 : 274) * k}px`, 'background-image': s.url } }); });
  return h('div', { className: 'scene', style: { background: `linear-gradient(${top}, ${low} 62%)`, '--ground': look.grassA } }, layers[0], h('div', { className: 'soil' }), layers[1]);
}

export function ending(box, { years, players, allies, awards, best, total, chip, cheer }) {
  return new Promise((done) => {
    const names = Object.keys(SEASONS), scenes = Object.fromEntries(names.map((n) => [n, scenery(n)])), words = h('div', { className: 'words', 'aria-live': 'polite' }); let timer = 0, page = -1;
    const cars = players.map((q, i) => h('div', { className: 'car', style: { '--n': i } }, h('div', { className: 'riders' }, allies.filter((w) => w.by === i).map((w) => picture('ally', ALLY[w.who]))), picture('body', TRAIN(q.color), '0 0 136 100')));
    const pages = [
      () => ['spring', 4200, h('p', {}, `${years}年の旅が、終わりました`), h('b', {}, 'おつかれさまでした'), h('p', {}, `${STATIONS.length}駅をめぐった、${players.length}人の旅でした`)],
      ...awards.map((a, i) => () => [names[(i + 1) % 4], 3400, h('p', {}, a.title), h('div', { className: 'who' }, a.who.map(chip)), h('b', { className: 'num' }, a.value)]),
      () => ['winter', 2200, h('p', {}, 'そして、'), h('b', {}, 'いちばんの資産家は…')],
      () => { sound('over'); if (!still()) { cheer(box, players[best].color); setTimeout(() => page === pages.length - 1 && cheer(box, players[best].color), 1500); } return ['spring', 7000, h('p', {}, '優勝'), h('b', { className: 'champ', style: { '--c': players[best].color } }, players[best].name), h('b', { className: 'num' }, yen(total)), h('p', {}, 'また、関西のどこかの駅で。')]; },
    ];
    const close = () => { clearTimeout(timer); removeEventListener('keydown', key); box.hidden = true; box.replaceChildren(); page = -1; done(); };
    const turn = () => {
      clearTimeout(timer); page++; if (page >= pages.length) return close();
      const [season, ms, ...kids] = pages[page](); for (const n of names) scenes[n].classList.toggle('on', n === season);
      words.replaceChildren(h('div', { className: 'page' }, kids)); timer = setTimeout(turn, ms);
    };
    const key = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); turn(); } };
    const skip = btn('とばす', (e) => { e.stopPropagation(); close(); }, 'skip');
    box.replaceChildren(...names.map((n) => scenes[n]), h('div', { className: 'track' }), h('div', { className: 'cars', style: { '--many': players.length } }, cars), words, skip);
    box.onclick = turn; box.hidden = false; addEventListener('keydown', key); turn();
  });
}

// 決算ごとの総資産の折れ線。線の色は席の色で、右の端に名前を書く。触れた年の金額は下に出す
export function chart(history, players) {
  const W = 340, H = 190, L = 48, R = 72, T = 14, B = 24, n = history.length, top = Math.max(1, ...history.flat()), low = Math.min(0, ...history.flat());
  const unit = 10 ** Math.floor(Math.log10((top - low) / 3)), step = [1, 2, 5, 10].map((k) => k * unit).find((v) => (top - low) / v <= 4), max = Math.ceil(top / step) * step, min = Math.floor(low / step) * step;
  const X = (i) => L + (W - L - R) * i / (n - 1), Y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min)), text = (v) => (v < 0 ? '−' : '') + (Math.abs(v) >= 10000 ? (Math.abs(v) >= 1e8 ? `${(Math.abs(v) / 1e8).toLocaleString()}兆` : `${(Math.abs(v) / 10000).toLocaleString()}億`) : v ? `${(Math.abs(v) / 1000).toLocaleString()}千万` : '0');
  const short = (v) => `${v < 0 ? '−' : ''}${Math.abs(v) >= 1e8 ? `${(Math.abs(v) / 1e8).toFixed(2)}兆` : Math.abs(v) >= 1e6 ? `${Math.round(Math.abs(v) / 10000).toLocaleString()}億` : `${(Math.abs(v) / 10000).toFixed(1)}億`}`;   // 表は4人分が並ぶように、短い書き方にする
  const lines = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step), years = [...new Set([0, ...(n > 6 ? [Math.round((n - 1) / 2)] : Array.from({ length: n }, (_, i) => i)), n - 1])];
  const ends = players.map((q, i) => ({ i, y: Y(history[n - 1][i]) })).sort((a, b) => a.y - b.y); ends.forEach((e, k) => { if (k) e.y = Math.max(e.y, ends[k - 1].y + 15); }); const over = ends.at(-1).y - (H - B + 4); if (over > 0) for (let k = ends.length - 1, y = H - B + 4; k >= 0; k--, y -= 15) ends[k].y = Math.min(ends[k].y, y);
  const svg = picture('plot', lines.map((v) => `<path d="M${L} ${Y(v)}H${W - R}" stroke="${v ? '#e3e7ea' : '#aeb6bd'}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${text(v)}</text>`).join('') + years.map((i) => `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${i + 1}年</text>`).join('')
    + players.map((q, i) => `<path d="M${history.map((r, k) => `${X(k).toFixed(1)} ${Y(r[i]).toFixed(1)}`).join('L')}" stroke="#fff" stroke-width="4.500"/><path d="M${history.map((r, k) => `${X(k).toFixed(1)} ${Y(r[i]).toFixed(1)}`).join('L')}" stroke="${q.color}" stroke-width="2"/>`).join('')
    + players.map((q, i) => `<circle cx="${X(n - 1)}" cy="${Y(history[n - 1][i])}" r="4" fill="${q.color}" stroke="#fff" stroke-width="2"/>`).join('') + '<path class="hair" stroke="#262b31"/>', `0 0 ${W} ${H}`);
  for (const e of ends) { const t = document.createElementNS('http://www.w3.org/2000/svg', 'text'); t.setAttribute('x', W - R + 9); t.setAttribute('y', e.y + 4); t.setAttribute('class', 'name'); t.textContent = [...players[e.i].name].slice(0, 5).join('') + ([...players[e.i].name].length > 5 ? '…' : ''); svg.append(t); }
  const read = h('p', { className: 'read' }), pick = (i) => { svg.querySelector('.hair').setAttribute('d', `M${X(i)} ${T}V${H - B}`); read.replaceChildren(h('b', {}, `${i + 1}年目`), ...players.map((q, p) => h('span', {}, h('i', { style: { '--c': q.color } }), `${q.name} ${yen(history[i][p])}`))); };
  const near = (e) => { const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W; pick(Math.min(n - 1, Math.max(0, Math.round((x - L) / (W - L - R) * (n - 1))))); };
  svg.addEventListener('pointermove', near); svg.addEventListener('pointerdown', near); pick(n - 1);
  const table = h('details', {}, h('summary', {}, '表で見る'), h('div', { className: 'table' }, h('table', {}, h('tr', {}, h('th', {}, '年'), players.map((q) => h('th', {}, q.name))), history.map((r, i) => h('tr', {}, h('th', {}, `${i + 1}年目`), r.map((v) => h('td', {}, short(v))))))));
  return h('figure', { className: 'chart' }, svg, read, table);
}
