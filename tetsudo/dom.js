// dom.js — 画面の部品を作る小さな道具。app.js と ending.js で使う。
// 文字は必ずテキストとして入れる（名前などは他人の入力なので、HTML として解釈させない）
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'on') for (const [n, f] of Object.entries(v)) e.addEventListener(n, f);
    else if (k === 'style') for (const [n, x] of Object.entries(v)) e.style.setProperty(n, x);
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
export const btn = (label, click, cls = '') => h('button', { type: 'button', className: cls, on: { click } }, label);
// 絵。inner は自作の決まった文字列だけで、名前などの入力は混ぜない
export function picture(cls, inner, box = '0 0 100 100') { const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); v.setAttribute('viewBox', box); v.setAttribute('class', cls); v.setAttribute('aria-hidden', 'true'); v.innerHTML = inner; return v; }
// 金額（単位は万円）。1兆円からは、1万円の位まで書くと長すぎるので、億の位までにする
export function yen(v) {
  const a = Math.abs(Math.round(v)), c = Math.floor(a / 1e8), o = Math.floor(a / 10000) % 10000, m = c ? 0 : a % 10000;
  return (v < 0 ? '−' : '') + (c ? `${c.toLocaleString()}兆` : '') + (o ? `${o.toLocaleString()}億` : '') + (m || !(c || o) ? `${m.toLocaleString()}${m ? '万' : ''}` : '') + '円';
}
// せまい所に出す金額。100億円からは、億より下を省く
export const yenShort = (v) => (Math.abs(v) >= 1e6 ? yen(Math.trunc(v / 10000) * 10000) : yen(v));
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
