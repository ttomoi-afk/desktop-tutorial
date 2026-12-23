/* pv.html を1枚ずつ書き出す。
   node render.js <出力フォルダ>             … 全900枚（4並列）
   node render.js <出力フォルダ> 1.5 8 12.3  … 指定した秒だけ（確認用）
   RANGE=0-215,455-575 node render.js <出力フォルダ> … 直した区間の番号だけ書き直す */
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const out = process.argv[2], only = process.argv.slice(3).map(Number), FPS = 30, N = 900, W = only.length ? 1 : 4;
const list = process.env.RANGE ? process.env.RANGE.split(',').flatMap(r => { const [a, b] = r.split('-').map(Number); return [...Array(b - a + 1).keys()].map(i => i + a); }) : [...Array(N).keys()];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--force-color-profile=srgb'] });
  const logo = fs.readFileSync(path.join(__dirname, '.cache/logo.js'), 'utf8');
  await Promise.all([...Array(W).keys()].map(async w => {
    const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
    p.on('pageerror', e => { console.error('PAGE', e.message); process.exitCode = 1; });
    await p.addInitScript(logo);
    await p.goto('file://' + path.join(__dirname, 'pv.html'));
    const r = await p.evaluate(() => window.ready); if (w === 0) console.log('ready', r);
    const shot = async (t, f) => { await p.evaluate(t => window.render(t), t); await p.screenshot({ path: path.join(out, f), type: 'jpeg', quality: 97 }); };
    if (only.length) for (const t of only) await shot(t, 't' + t.toFixed(2).padStart(5, '0') + '.jpg');
    else for (let j = w; j < list.length; j += W) await shot(list[j] / FPS, String(list[j]).padStart(4, '0') + '.jpg');
  }));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
