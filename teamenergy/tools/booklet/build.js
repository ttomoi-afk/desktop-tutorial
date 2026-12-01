// お客様向け会社案内(A4・4ページ)を PDF にする。
// 使い方: NODE_PATH=<playwright のある node_modules> node teamenergy/tools/booklet/build.js
// 出力: teamenergy/docs/TeamEnergy_会社案内.pdf
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const here = __dirname, root = path.resolve(here, '../..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const symbol = index.match(/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" style="display:none" aria-hidden="true">[\s\S]*?<\/svg>/)[0];
// ロゴマークは表紙の透かし用。symbol と id が重ならないように clipPath の id を付け替える
const mark = fs.readFileSync(path.join(root, 'assets/logo-mark.svg'), 'utf8').replace(/clip-(\d+)/g, 'mk-$1').replace('<svg ', '<svg width="100%" height="100%" ');
const qr = fs.readFileSync(path.join(here, 'qr.svg'), 'utf8').replace(/<\?xml[^>]*\?>\s*/, '').replace(/width="[^"]*" height="[^"]*"/, '');
const html = fs.readFileSync(path.join(here, 'booklet.src.html'), 'utf8').replace('__SYMBOL__', symbol).replace('__MARK__', mark).replace('__QR__', qr);
const tmp = path.join(here, 'booklet.html');
fs.writeFileSync(tmp, html);
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const p = await b.newPage();
  await p.goto('file://' + tmp, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  const fonts = await p.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight));
  const over = await p.evaluate(() => [...document.querySelectorAll('.page')].map((pg, i) => { const pad = pg.querySelector('.pad'); return [i + 1, pad ? pad.scrollHeight - pad.clientHeight : 0]; }));
  console.log('loaded fonts:', [...new Set(fonts)].join(', '));
  console.log('overflow(px) per page:', JSON.stringify(over));
  const out = path.join(root, 'docs', 'TeamEnergy_会社案内.pdf');
  await p.pdf({ path: out, preferCSSPageSize: true, printBackground: true });
  await b.close();
  console.log('written', out);
})();
