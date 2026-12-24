// room.js — オンライン対戦の部屋（Firebase Realtime Database）。
//   rail/<部屋番号>/info    { v, years, status:'lobby'|'play', game, start:{ seed, years, players:[…] } }
//   rail/<部屋番号>/seats/n { name, cid, cpu }
//   rail/<部屋番号>/online/<cid>  つないでいる端末（切れると自動で消える）
//   rail/<部屋番号>/log/<game>/<n> 行動の記録。番号順に1件ずつ足すだけで、書き換えない
// 盤面そのものは送らない。各端末が同じ記録を engine.js に流して、同じ局面を作る。

import { firebaseConfig } from './firebase-config.js';

const CDN = 'https://www.gstatic.com/firebasejs/10.12.5/';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 見間違えやすい I O 0 1 は使わない
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => LETTERS[b % 32]).join('');
export const cleanCode = (t) => String(t || '').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

let ready = null;
function connect() {
  ready ??= (async () => {
    const [app, db, auth] = await Promise.all(['app', 'database', 'auth'].map((m) => import(`${CDN}firebase-${m}.js`)));
    const a = app.getApps()[0] || app.initializeApp(firebaseConfig);
    const au = auth.getAuth(a), base = db.getDatabase(a);
    const emu = location.hostname === 'localhost' && new URLSearchParams(location.search).has('emu'); // 開発用の模擬サーバー
    if (emu) { auth.connectAuthEmulator(au, 'http://localhost:9099', { disableWarnings: true }); db.connectDatabaseEmulator(base, 'localhost', 9000); }
    await au.authStateReady();
    if (!au.currentUser) await auth.signInAnonymously(au);
    return { ...db, base };
  })();
  ready.catch(() => { ready = null; });              // 失敗したら次の操作でつなぎ直せるように
  return ready;
}

// Firebase は番号順のデータを配列で返すことも、オブジェクトで返すこともある
const list = (v) => { const out = []; for (const [k, x] of Object.entries(v || {})) if (x) out[Number(k)] = x; return out; };

export async function openRoom(code, cid, { onChange, onOnline, onError }) {
  const fb = await connect();
  const at = (path) => fb.ref(fb.base, `rail/${code}/${path}`);
  const stops = [];
  // 早い者勝ちの書き込み。サーバーが認めるまで自分の画面にも出さない（同時に押した2人の画面が食い違うのを防ぐ）
  const once = async (path, change) => (await fb.runTransaction(at(path), change, { applyLocally: false })).committed;

  return {
    code,
    exists: async () => (await fb.get(at('info'))).exists(),
    create: (info) => once('info', (cur) => (cur === null ? info : undefined)),

    watch() {
      stops.push(fb.onValue(fb.ref(fb.base, `rail/${code}`), (snap) => {
        const v = snap.val();
        if (!v?.info) return;
        const seats = list(v.seats), log = list(list(v.log)[v.info.game]);
        let n = 0; while (log[n]) n++;               // 抜けのない先頭部分だけを使う
        onChange({ info: v.info, seats, log: log.slice(0, n), online: new Set(Object.keys(v.online || {})) });
      }, onError));
      stops.push(fb.onValue(fb.ref(fb.base, '.info/connected'), (snap) => {
        const on = snap.val() === true;
        onOnline(on);
        if (on) { const me = at(`online/${cid}`); fb.onDisconnect(me).remove().then(() => fb.set(me, true)).catch(onError); }
      }));
    },

    hello: () => fb.set(at(`online/${cid}`), true).catch(() => {}),

    // 空席に座る。同時に押されても1人だけが成功する
    sit: (n, name) => once(`seats/${n}`, (cur) => (cur === null || cur.cpu || cur.cid === cid ? { name, cid, cpu: 0 } : undefined)),
    setSeat: (n, seat) => fb.set(at(`seats/${n}`), seat),
    setYears: (years) => fb.set(at('info/years'), years),
    start: (start) => once('info', (cur) => (cur && cur.status !== 'lobby' ? undefined : cur && { ...cur, status: 'play', start })),
    backToLobby: (game) => once('info', (cur) => (cur && cur.game !== game ? undefined : cur && { v: cur.v, years: cur.years, status: 'lobby', game: game + 1 })),
    takeSeat: (player) => fb.set(at(`info/start/players/${player}/cid`), cid),
    append: (game, n, action) => once(`log/${game}/${n}`, (cur) => (cur === null ? action : undefined)),

    close() { stops.forEach((f) => f()); fb.remove(at(`online/${cid}`)).catch(() => {}); },
  };
}
