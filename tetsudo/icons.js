// icons.js — カードの絵柄（24×24の線画。このゲームのために描いたオリジナル）と、貧乏神の絵。
import { CARDS } from './cards.js';

const p = (d, more = '') => `<path d="${d}" ${more}/>`, dot = (x, y, r = 1.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const t = (s, x = 12, y = 16, size = 11) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="900" text-anchor="middle" fill="currentColor" stroke="none">${s}</text>`;
const solid = 'fill="currentColor" stroke="none"', ticket = p('M2.5 6.5h19v4a1.8 1.8 0 0 0 0 3.6v3.9h-19v-3.9a1.8 1.8 0 0 0 0-3.6z');
const dice = (n) => `<rect x="3.5" y="3.5" width="17" height="17" rx="4"/>${t('×' + n, 12, 16, 10.5)}`, pass = (n) => p('M4.5 8.5A8.6 8.6 0 0 1 20 9.2M20.6 4.8V9.6H15.8M19.5 15.5A8.6 8.6 0 0 1 4 14.8M3.4 19.2V14.4H8.2') + t('×' + n, 12, 15.6, 9.5);
const flag = p('M6 21V3.5M6 4.5l11 3.4-11 4z');

const ART = {
  d2: dice(2), d3: dice(3), d4: dice(4), f2: pass(2), f3: pass(3),
  pick: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4.4"/>' + dot(12, 12),
  warp: p('M3 12.4 21 4l-5.6 16.4-3.6-6.6zM11.8 13.8 21 4'),
  tour: p('M12 3v18M12 4.5h7l2 2.2-2 2.2h-7M12 10.5H5l-2 2.2 2 2.2h7'),
  near: flag + dot(10.5, 20) + dot(15, 20) + dot(19.5, 20),
  shopgo: p('M4 10.5V20h16v-9.5M3 10.2 5 4h14l2 6.2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5'),
  chase: p('M4 6l6 6-6 6M11 6l6 6-6 6') + dot(20.5, 12),
  trade: p('M4 8.5h15M15 4l4.5 4.5L15 13M20 15.5H5M9 11l-4.5 4.5L9 20'),
  again: p('M19.5 12a7.5 7.5 0 1 1-2.4-5.5M17.6 2.8v4.4h-4.4') + dot(12, 12, 2),
  slow: p('M4 16.5a7 7 0 0 1 14 0zM18 13.5c3-.6 3.6 3 .4 3M6.5 16.5V19M15.5 16.5V19M11 9.6v6.6M7.4 11.6l2.6 4.6M14.6 11.6 12 16.2'),
  crawl: '<ellipse cx="8" cy="8" rx="2.8" ry="4.2"/><ellipse cx="16" cy="15" rx="2.8" ry="4.2"/>' + p('M5.6 14.4h4.8M13.6 21.2h4.8'),
  far: p('M4 20C4 10 9 6 19 6M14.6 2 19.4 6l-4.8 4') + dot(4, 20, 2),
  sleep: p('M19 14.5A8 8 0 1 1 10.5 4a6.4 6.4 0 0 0 8.5 10.5zM14.5 4h5l-5 5h5'),
  block: '<circle cx="12" cy="12" r="8.8"/>' + p('M7 12h10', 'stroke-width="4"'),
  gather: p('M12 2v6.5M9.4 6 12 8.6 14.6 6M12 22v-6.5M9.4 18l2.6-2.6 2.6 2.6M2 12h6.5M6 9.4 8.6 12 6 14.6M22 12h-6.5M18 9.4 15.4 12l2.6 2.6') + dot(12, 12, 1.4),
  steal: p('M7 3h9v11H7zM3 21c1-3.4 4-4.4 7-4.4h5.5c2 0 2 2.6 0 2.6H12M15.5 18l4.5-3.2') + dot(11.5, 8.5, 2),
  smash: p('M5 5l3 1-1 3-3-1zM15 3l3.4.6-.6 3.4-3.4-.6zM10 11l3.2-1 1 3.2-3.2 1zM18 12l2.6 1.8-1.8 2.6-2.6-1.8zM4 15l3 .4-.4 3-3-.4zM12.6 18l2.6 1.2-1.2 2.6-2.6-1.2z', solid),
  swap: p('M3 5h8v11H3zM13 8h8v11h-8zM7 20.5h4M17 3.5h-4'),
  seal: p('M5 11h14v9.5H5zM8 11V8a4 4 0 0 1 8 0v3') + dot(12, 15.5, 1.9),
  half: ticket + t('半額', 12, 15.4, 7), gold: ticket + t('9割引', 12, 15, 5.8),
  grab: p('M3 11.5 10 5l7 6.5M5 10v9h10v-9M9 19v-4.5h2.4V19') + p('M22 14h-6M18.6 11l-3 3 3 3'),
  split: '<circle cx="12" cy="12" r="8.8"/>' + p('M12 3.2v17.6M3.2 12h17.6'),
  purse: p('M5 10.5C3 16 4 20.5 12 20.5s9-4.5 7-10zM5 10.5c2-5 12-5 14 0M10.6 5.6 12 3.6l1.4 2') + t('¥', 12, 18, 7),
  gamble: p('M12 2.8l2.5 5.6 6.1.6-4.6 4.1 1.3 6L12 16l-5.3 3.1 1.3-6L3.4 9l6.1-.6z') + t('?', 12, 14.8, 7),
  dup: p('M4 4h10v12H4zM10 16v4h10V8h-6M6.5 10h5M9 7.5v5'),
  pack: p('M5 9h14l1.4 11.5H3.6zM8.5 9c-3-6 3-7 3.5-1 .5-6 6.500-5 3.500 1') + dot(12, 14.5, 2),
  regoal: flag + p('M12 18.5h8M17.4 15.8l2.8 2.7-2.8 2.7'),
  guard: p('M7 8.500 9 5h6l2 3.500V21H7zM12 5V2.500M9.500 12h5M12 12v5.500'),
  shield: p('M12 3a4 4 0 0 1 4 4c0 1.600-.8 2.800-1.700 3.500 3 1 4.200 4 4.200 10H5.500c0-6 1.200-9 4.200-10C8.800 9.800 8 8.600 8 7a4 4 0 0 1 4-4zM9 14.500h6l-3 4z') + dot(10.500, 7, .8) + dot(13.500, 7, .8),
  twice: '<circle cx="12" cy="12" r="8.800"/>' + t('×2', 12, 16, 10),
  share: '<circle cx="9" cy="12" r="6.500"/>' + p('M13 6a6.500 6.500 0 1 1 0 12') + t('¥', 9, 15.400, 9),
  safe: p('M3 12a9 9 0 0 1 18 0zM12 3v-1M12 12v7a2 2 0 0 0 4 0'),
  away: p('M3 20c0-8 1-13 5.500-13S14 12 14 20l-2.200-1.800L9.800 20l-2-1.800L5.600 20zM16.500 10H22M19.400 7.200 22.200 10l-2.800 2.800') + dot(7, 11.500, 1) + dot(10.200, 11.500, 1),
  feed: p('M12 4c1.600 0 8.500 11 8.500 13S19 20 12 20s-8.500-1-8.500-3S10.400 4 12 4zM8.500 20v-5h7v5'),
  bill: p('M5 3h14v18l-2.300-1.800-2.300 1.800-2.400-1.800L9.700 21l-2.300-1.800L5 21z') + t('¥', 12, 12.500, 8) + p('M8.500 15.500h7'),
};
export const glyph = (c) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ART[c]}</svg>`;
if (Object.keys(CARDS).some((c) => !ART[c])) console.warn('絵柄のないカードがあります');

// 貧乏神 — やぶれ笠に、つぎはぎの着物、やぶれうちわの老人（100×100）。着物の色 --pest が姿ごとに変わる
export const FORM_COLOR = { normal: '#7b6757', chibi: '#2f9a80', big: '#c0143c', storm: '#3472cf' };
export const PEST = `<path d="M75 71 82 46" stroke="#6d4327" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M84 47C69 45 68 24 84 19c6-2 8 1 8 5l-6 6 9-1c4 8-1 19-11 18z" fill="#f2dca4" stroke="#8a6242" stroke-width="2.500"/>
<path d="M36 56Q50 48 64 56L79 68 74 76 67 73 73 97 66 91 59 97 51 91 43 97 35 91 27 97 33 73 24 78 19 69Z" fill="var(--pest)" stroke="#2b2220" stroke-width="3" stroke-linejoin="round"/>
<path d="M57 77h10v9H57z" fill="#ffe9b8" stroke="#2b2220" stroke-width="1.500" stroke-dasharray="3 2"/><path d="M33 74Q50 80 67 74" stroke="#e2bf9b" stroke-width="4.500" fill="none"/>
<ellipse cx="50" cy="42" rx="18" ry="15" fill="#f0d9b5" stroke="#2b2220" stroke-width="3"/><path d="M37 48Q43 53 50 50 57 53 63 48 62 64 50 76 38 64 37 48Z" fill="#fff" stroke="#2b2220" stroke-width="2.500" stroke-linejoin="round"/>
<path d="M37 37 46 40M63 37 54 40" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M39 43Q42 46 46 43M54 43Q58 46 61 43" stroke="#2b2220" stroke-width="2.800" fill="none" stroke-linecap="round"/><ellipse cx="50" cy="47" rx="3.500" ry="3" fill="#d98a6a"/>
<path d="M12 34Q34 8 50 5 66 8 88 34L77 31 73 37 66 30Q50 26 34 30L28 36 24 31Z" fill="#cfa75a" stroke="#2b2220" stroke-width="3" stroke-linejoin="round"/><path d="M50 6 42 27M50 6 60 27M36 14 25 29" stroke="#8f6c2f" stroke-width="2" fill="none"/>`;
// 目的地の旗。参加者の欄で「目的地までのマス数」の印に使う
export const FLAG = '<svg class="flag" viewBox="0 0 24 24" role="img" aria-label="目的地まであと"><path d="M5 22V2" stroke="#262b31" stroke-width="3" stroke-linecap="round"/><path d="M6 3h16l-4.5 5.5L22 14H6z" fill="#e0222a"/></svg>';

// 仲間になるモンスター（100×100。このゲームのために描いたオリジナル）
const K = '#2b2220', ink = (w = 3) => `stroke="${K}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const s = (d, fill = 'none', w = 3) => `<path d="${d}" fill="${fill}" ${ink(w)}/>`, o = (x, y, a, b, fill, w = 3) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${fill}" ${w ? ink(w) : ''}/>`;
const eyes = (x1, x2, y, r = 5) => [x1, x2].map((x) => o(x, y, r, r * 1.2, K, 0) + o(x + r * 0.35, y - r * 0.45, r * 0.36, r * 0.36, '#fff', 0)).join('');
const cheeks = (x1, x2, y) => [x1, x2].map((x) => o(x, y, 5, 3.4, '#ff9c9c', 0)).join('');
const coin = (x, y, r) => o(x, y, r, r, '#ffd23f') + s(`M${x} ${y - r * 0.5}V${y + r * 0.5}`, 'none', 3);
export const ALLY = {
  tako: s('M26 62C14 66 10 80 20 86 28 90 32 80 34 74 32 86 36 95 45 93 52 91 50 80 50 74 50 80 50 91 57 93 66 94 69 84 66 74 70 82 76 90 84 84 91 77 85 65 74 62Z', '#f0805c') + o(50, 40, 33, 31, '#f0805c') + s('M21 28C32 20 68 20 79 28L76 36C62 30 38 30 24 36Z', '#fff') + s('M79 29 91 24M79 31 91 37') + eyes(38, 62, 46) + cheeks(29, 71, 55) + o(50, 57, 6, 5, '#ffd9c7') + coin(79, 72, 12),
  tora: s('M20 34C12 14 26 8 38 18M80 34C88 14 74 8 62 18', '#f6bd3d') + o(50, 50, 36, 32, '#f6bd3d') + s('M50 19V31M39 21 42 31M61 21 58 31M14 48 26 50M15 60 27 58M86 48 74 50M85 60 73 58', 'none', 4.5) + o(50, 63, 17, 13, '#fff7e4') + s('M45 57H55L50 62ZM50 62V67Q44 73 40 68M50 67Q56 73 60 68', K, 2.5).replace(`fill="${K}"`, 'fill="none"') + eyes(36, 64, 46) + s('M12 78C32 70 68 70 88 78L85 90C66 82 34 82 15 90Z', '#d8322f') + s('M50 74V86M44 80H56', 'none', 3),
  kame: o(24, 80, 9, 7, '#7cc08c') + o(70, 82, 9, 7, '#7cc08c') + o(83, 55, 15, 14, '#7cc08c') + s('M8 72C8 38 26 20 46 20S78 40 76 72Z', '#ffd23f') + s('M18 72C20 44 32 31 44 31S66 46 66 72M8 72H76', 'none', 3) + s('M36 42H50M36 51H50M43 42V62', 'none', 4) + eyes(80, 91, 52, 3.6) + s('M82 62Q87 66 92 61', 'none', 2.5),
  kitsune: s('M14 12 34 28H66L86 12C92 40 88 58 74 70L50 88 26 70C12 58 8 40 14 12Z', '#f29a4a') + s('M20 20 31 29 21 40ZM80 20 69 29 79 40Z', '#fff3df', 2) + s('M12 50C24 48 36 56 50 74 64 56 76 48 88 50 86 60 80 66 74 70L50 88 26 70C20 66 14 60 12 50Z', '#fff7e8') + s('M29 47Q35 41 41 48M59 48Q65 41 71 47', 'none', 4) + o(50, 73, 5, 4, K, 0) + `<g transform="rotate(-10 58 84)">${s('M40 78H82V95H40Z', '#fff')}${s('M47 86.500H60M66 83V90', 'none', 3)}</g>`,
  ryu: s('M20 92C2 84 6 62 26 64 46 66 54 58 44 48L62 40C78 56 66 80 42 78 30 77 28 84 38 88 30 94 26 94 20 92Z', '#4fa7dd') + s('M30 22 22 4 42 14ZM66 14 86 4 78 22Z', '#ffe08a') + s('M22 40C18 18 38 10 54 10S90 18 86 40C84 54 72 60 54 60S24 54 22 40Z', '#4fa7dd') + s('M36 46C36 40 72 40 72 46 74 58 66 62 54 62S34 58 36 46Z', '#d9f0fb') + eyes(39, 69, 32) + o(47, 48, 2, 2, K, 0) + o(61, 48, 2, 2, K, 0) + s('M36 50C22 50 20 62 10 58M72 50C86 50 88 62 97 58', 'none', 3) + s('M46 56Q54 61 62 56', 'none', 2.5),
  oni: s('M34 22 28 4 46 14ZM54 14 72 4 66 22Z', '#ffe08a') + s('M18 36C22 14 38 12 50 12S78 14 82 36C90 40 88 52 80 52 76 66 64 70 50 70S24 66 20 52C12 52 10 40 18 36Z', '#8d76d6') + s('M20 34C26 20 34 26 38 18 44 28 54 28 60 18 66 26 74 20 80 34', '#4b3a86') + eyes(38, 62, 44) + s('M40 56Q50 65 60 56Z', '#fff', 2.5) + cheeks(29, 71, 54) + s('M22 74H78V94H22Z', '#d8322f') + o(50, 74, 28, 7, '#fff3df') + s('M12 62 34 74M88 62 66 74', 'none', 5) + s('M30 86H70', 'none', 2.5).replace('stroke-width', 'stroke-dasharray="1 8" stroke-width'),
  iwa: s('M12 60H88V92H12Z', '#aeb6bd') + s('M20 30H80V62H20Z', '#c4cbd1') + s('M32 12H68V32H32Z', '#d8dde1') + s('M20 48H34M66 48H80M12 76H40M60 76H88M40 60V92M60 60V92M50 12V22', 'none', 2.5) + s('M28 14C30 4 44 8 50 4 56 8 70 4 72 14 66 20 60 14 50 18 40 14 34 20 28 14Z', '#7cc08c') + eyes(39, 61, 44, 5.5) + s('M42 56H58', 'none', 4) + s('M12 66 4 78M88 66 96 78', 'none', 6),
  buta: s('M22 26 16 6 38 16ZM78 26 84 6 62 16Z', '#f7a3b7') + o(50, 52, 40, 36, '#f9b6c6') + s('M39 22H61', 'none', 5) + eyes(32, 68, 46) + cheeks(22, 78, 58) + o(50, 60, 16, 11, '#f58fa8') + o(44, 60, 3, 4, K, 0) + o(56, 60, 3, 4, K, 0) + s('M42 76Q50 82 58 76', 'none', 3) + s('M28 84V94H38V88M72 84V94H62V88', '#f9b6c6') + coin(50, 12, 10),
};
