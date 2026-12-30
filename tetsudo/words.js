// words.js — 出来事（engine.js の act が返すもの）を、画面に出す文にする。
//   words(e, nameOf) → [文, 良し悪し]   nameOf: 席の番号 → 名前   良し悪し: 'good' | 'bad' | 'big' | ''
import { BOARD, DEEDS } from './map.js';
import { ALLIES, CARDS, FORMS } from './engine.js';
import { COMPANIES } from './rails.js';
import { yen } from './dom.js';

export const FARES = ['安い', 'ふつう', '高い'];
export const PHASES = ['序盤', '中盤', '後半'];
export const deedNames = (ids) => (ids.length > 4 ? `${ids.slice(0, 3).map((i) => DEEDS[i].title).join('、')}など${ids.length}件` : ids.map((i) => DEEDS[i].title).join('、'));
export const cardNames = (list) => list.map((c) => `「${CARDS[c].name}」`).join('');
// 進めるマス数。「とことこ運転」を受けている間は1マスだけ、通行止めで閉じ込められたときは進める所まで（ふつうは -1）
export const limit = (e) => e.cut ?? (e.only ? 1 : -1);

// できごと [見出し, 説明, 良し悪し]
export const news = {
  fes: (e) => [`${e.area}のお祭り`, `${e.area}に物件がある人に、1年分の収益が入った`, 'good'],
  trip: () => ['旅行ブーム', '観光の物件を持つ人に、半年分の収益が入った', 'good'],
  crop: () => ['豊作', '畑・果樹園・農園を持つ人に、1年分の収益が入った', 'good'],
  catch: () => ['大漁', '漁港の物件を持つ人に、1年分の収益が入った', 'good'],
  typhoon: (e) => [`台風が${e.area}に上陸`, '物件の修理代がかかった。畑などと「物件の保険」のある人は無事', 'bad'],
  snow: () => ['大雪', '全員の次のサイコロが、どれも1〜3になる', 'bad'],
  boom: () => ['好景気', '次の決算は、物件と鉄道会社の収益が1.5倍になる', 'good'],
  slump: () => ['不景気', '次の決算は、物件と鉄道会社の収益が7割になる', 'bad'],
  ticket: (e) => ['きっぷのプレゼント', `全員に「${CARDS[e.card].name}」が届いた`, 'good'],
  sale: () => ['カード大売り出し', 'この月は、カード売り場の値段がどれも半額になる', 'good'],
  railfes: () => ['鉄道フェスティバル', '買われている鉄道会社の人気が、すべて15上がった', 'good'],
  aid: (e, nameOf) => ['ふるさとからの応援', `${nameOf(e.p)}に${yen(e.amount)}${e.card ? `と「${CARDS[e.card].name}」` : ''}が届いた`, 'good'],
};

export function words(e, nameOf) {
  const n = e.p != null ? nameOf(e.p) : '', boss = e.form ? FORMS[e.form].name : '', firm = e.c != null && COMPANIES[e.c]?.name, names = (list) => list.map(nameOf).join('、');
  // 貧乏神が物件に手を出したとき: なくなった物件、増資が1段下がっただけの物件、保険で助かった人
  const ruin = (verb) => [e.ids?.length && `${deedNames(e.ids)}${verb}`, e.cut?.length && `${deedNames(e.cut)}の増資が1段下がった`, e.safe?.length && `${names(e.safe)}は「物件の保険」で無事だった`].filter(Boolean).join('。');
  const mono = e.monopoly ? `。${BOARD[DEEDS[e.ids[0]].at].name}を独占！` : '';
  switch (e.k) {
    case 'roll': return [`${n}は${e.dice.length > 1 ? `${e.dice.join('＋')}＝` : ''}${e.dice.reduce((a, b) => a + b)}の目${e.ally ? `（${ALLIES[e.ally].name}がサイコロを1個ふやした）` : ''}${{ [-1]: '', 0: '。でも通行止めで動けない' }[limit(e)] ?? `。でも進めるのは${limit(e)}マスだけ`}`, ''];
    case 'use': return [`${n}は「${CARDS[e.card].name}」を使った${CARDS[e.card].needs === 'player' ? `（相手: ${nameOf(e.to)}）` : ''}`, ''];
    case 'set': { const who = names(e.who); return {
      slow: [`${who}は、次のサイコロが1〜3だけになった`, 'bad'], jam: [`${who}は、次のサイコロが1〜3だけになった`, 'bad'], crawl: [`${who}は、2回続けて1マスしか進めなくなった`, 'bad'], sleep: [`${who}は、1回休みになった`, 'bad'], seal: [`${who}は、次の2回の番でカードを使えなくなった`, 'bad'],
      strike: [`${who}の鉄道会社の人気が、すべて30下がった`, 'bad'], bill: [`${who}は、ツケの請求書を持たされた`, 'bad'], swap: [`${e.who.map(nameOf).join('と')}の手札が、全部入れ替わった`, 'bad'], block: [`${BOARD[e.at].name}が通行止めになった。${n}の次の番まで、ほかの人は通れない`, ''],
      safe: [`${n}は、3回の番のあいだマイナスを避けられる`, 'good'], bell: [`${n}は、3回の番のあいだ貧乏神に悪さをされない`, 'good'],
    }[e.card] || [`${n}は、次に買うか増資する物件1件が${off(CARDS[e.card].sale)}になる`, 'good']; }
    case 'fly': return [`${n}は${BOARD[e.at].name}へ飛んだ`, ''];
    case 'worn': return [`${n}の「${CARDS[e.card].name}」は使い切って、なくなった`, ''];
    case 'shield': return [e.who ? `${ALLIES[e.who].name}が${n}を守った` : `${n}は身代わり地蔵に守られた`, 'good'];
    case 'take': return [`${n}は${nameOf(e.from)}から「${CARDS[e.card].name}」をもらった`, 'bad'];
    case 'lost': return [`${n}は${cardNames(e.cards)}をなくした`, 'bad'];
    case 'drop': return [`${n}は「${CARDS[e.card].name}」を捨てた`, ''];
    case 'grab': return [`${n}は${nameOf(e.from)}の${deedNames(e.ids)}を${yen(e.cost)}で買い取った${mono}`, 'big'];
    case 'split': return [`みんなで割り勘。全員の所持金が${yen(e.amount)}になった`, 'big'];
    case 'purse': return [`${n}と${nameOf(e.q)}の所持金が入れ替わった`, 'big'];
    case 'present': return e.who.length ? [`${n}は${names(e.who)}から${yen(e.each)}ずつもらった`, 'big'] : [`${n}のご祝儀ちょうだいは、だれからももらえなかった`, ''];
    case 'extra': return [`${n}は${e.area ? `${e.area}の物件の1年分` : '物件すべての半年分'}の収益、${yen(e.amount)}をもらった`, 'big'];
    case 'double': return e.amount > 0 ? [`大当たり！ ${n}の所持金が${yen(e.amount)}ふえた`, 'big'] : [`はずれ… ${n}の所持金が半分になった`, 'bad'];
    case 'gamble': return e.amount ? [`大当たり！ ${n}は${yen(e.amount)}もらった`, 'big'] : [`${n}の「いちかばちか」ははずれ`, ''];
    case 'dup': return [`${n}は「${CARDS[e.card].name}」を2枚にふやした`, 'good'];
    case 'pack': return [e.cards.length ? `おたのしみ袋から${cardNames(e.cards)}が出た` : `${n}は手札がいっぱいで受け取れなかった`, 'good'];
    case 'bill': return [`${n}はツケの請求書${e.count}枚で${yen(e.amount)}払った`, 'bad'];
    case 'rest': return [`${n}は1回休み`, ''];
    case 'share': return [`${n}はおすそわけ券で${yen(e.amount)}もらった`, 'good'];
    case 'plus': return [`${n}は${yen(e.amount)}もらった${helped(e)}`, 'good'];
    case 'minus': return [`${n}は${yen(e.amount)}失った${helped(e)}`, 'bad'];
    case 'card': return [e.full ? `${n}は手持ちがいっぱいで「${CARDS[e.card].name}」を受け取れなかった` : `${n}は「${CARDS[e.card].name}」を手に入れた`, 'good'];
    case 'arrive': return [`${n}が目的地の${BOARD[e.at].name}に一番乗り！ ${yen(e.amount)}もらった${e.twice ? '（お祝い2倍）' : ''}${helped(e)}`, 'big'];
    case 'join': return [`${BOARD[e.at].name}を独占！ ${ALLIES[e.who].name}が${n}の仲間になった`, 'big'];
    case 'stray': return [`${n}の独占がくずれて、${ALLIES[e.who].name}は${BOARD[e.at].name}に帰った`, 'bad'];
    case 'grow': return [`${n}の${ALLIES[e.who].name}が、レベル${e.lv}に育った`, 'good'];
    case 'ally': return [{
      kujira: `シオフキクジラが、到着金のおすそわけ${yen(e.amount || 0)}を${n}に運んできた`, tengu: `カゼテングが風を起こして、貧乏神が${n}からそれた`, tanuki: `バケダヌキのおかげで、${n}の「${CARDS[e.card]?.name}」がなくならなかった`,
    }[e.who] || `${ALLIES[e.who].name}が${n}に${e.card ? `「${CARDS[e.card].name}」` : yen(e.amount)}を拾ってきた`, 'good'];
    case 'goal': return [`次の目的地は${BOARD[e.at].name}`, 'big'];
    case 'pestOn': return e.form === 'fuku' ? [`いちばん遠い${n}に、福の神が付いた`, 'good'] : [`いちばん遠い${n}に${boss}が付いた`, 'bad'];
    case 'pestMove': return [`${boss}が${nameOf(e.from)}から${n}に移った`, e.form === 'fuku' ? 'good' : 'bad'];
    case 'pestForm': return { big: [`${n}の貧乏神が、大貧乏神に変身した！`, 'bad'], chibi: [`${n}の貧乏神が小さくなって、ちび貧乏神になった`, 'good'], storm: [`${n}の貧乏神が回りだし、つむじ風になった！`, 'bad'], thief: [`${n}の貧乏神が、どろぼう貧乏神に変身した！`, 'bad'],
      snooze: [`${n}の貧乏神が、いねむりを始めた。起きると大貧乏神になる`, ''], king: [`なんと！ ${n}の貧乏神が、貧乏大王に変身した！`, 'bad'], fuku: [`なんと！ ${n}の貧乏神が、福の神に変身した！`, 'big'] }[e.form];
    case 'pestCalm': return [`${boss}は、もとの貧乏神に戻った`, ''];
    case 'pestGone': return [`${boss}は里へ帰った。次にだれかが目的地に着くまで現れない`, 'good'];
    case 'pest': return [{
      cash: `${boss}が${n}の${yen(e.amount)}を使い込んだ`, sell: e.safe?.length ? `${boss}が物件を売ろうとしたが、${n}は「物件の保険」で無事だった` : `${boss}が${n}の${ruin(`を${yen(e.amount || 0)}で売り払った`)}`,
      card: `${boss}が${n}の「${CARDS[e.card]?.name}」を捨てた`, peddle: `${boss}が${n}のお金で「${CARDS[e.card]?.name}」を2倍の${yen(e.amount || 0)}で買ってきた`,
      deed: `${boss}が${n}のお金で${e.ids && deedNames(e.ids)}を3倍の${yen(e.amount || 0)}で買ってきた`, lazy: `${boss}が節約を始めた。${n}の次のサイコロは1か2だけ`,
      back: `${boss}が忘れ物。${n}は${(e.path?.length || 1) - 1}マス逆もどり`, sneeze: `${boss}が大きなくしゃみ！ ${e.q != null && nameOf(e.q)}が目的地の近くまで飛ばされた`,
      pocket: `${boss}が${n}におこづかい${yen(e.amount || 0)}をねだった`, find: `${boss}が${n}に「${CARDS[e.card]?.name}」を拾ってきた`,
      dice: `${boss}がサイコロ${e.dice?.length}個を振った。${n}は${yen(e.amount || 0)}失った`, deeds: `${boss}のしわざで、${n}の${ruin('がなくなった')}`,
      hand: `${boss}が${n}のカードを全部捨てた`, bills: `${boss}が${n}にツケの請求書を3枚押し付けた`,
      storm: `${boss}が近くの物件を吹き飛ばした。${ruin('が空き物件に')}`, calm: `${boss}のまわりには、吹き飛ばす物件がなかった`,
      rob: `${boss}が${n}から${yen(e.amount || 0)}を盗んで、ほかの人に${yen(e.part || 0)}ずつ配った`, robcard: `${boss}が${n}の「${CARDS[e.card]?.name}」を盗んで、${e.q >= 0 ? `${nameOf(e.q)}に渡した` : 'どこかへ持っていった'}`,
      rail: `${boss}が駅で大あばれ。${n}の鉄道会社の人気が、すべて30下がった`, zzz: `${boss}は、ぐっすり眠っている`, bell: `魔よけの鈴が鳴って、${boss}は何もできない`,
      bless: `福の神が、${n}に${yen(e.amount || 0)}をくれた`, blessdeed: `福の神が、${n}に${e.ids && deedNames(e.ids)}をくれた`,
      guard: `${n}はお守りで${boss}の悪さを防いだ`, chased: `${e.who && ALLIES[e.who].name}が${boss}を追い払った。${n}は無事`, none: `${boss}は昼寝をしている`,
    }[e.what], ['guard', 'chased', 'find', 'bell', 'bless', 'blessdeed'].includes(e.what) ? 'good' : ['none', 'calm', 'zzz'].includes(e.what) ? '' : 'bad'];
    case 'debt': return [`${n}は借金の穴埋めに${e.ids.length || e.rails.length ? `${[e.ids.length && deedNames(e.ids), ...e.rails.map((c) => COMPANIES[c].name)].filter(Boolean).join('と')}を手放した` : '手放せる物がない'}${e.left ? `。残りの借金は${yen(-e.left)}` : ''}`, 'bad'];
    case 'buy': return [`${n}は${deedNames(e.ids)}を買った（${yen(e.cost)}）${mono}`, e.monopoly ? 'big' : ''];
    case 'raise': return [`${n}は${deedNames(e.ids)}に増資した（${yen(e.cost)}）`, 'good'];
    case 'railBuy': return [`${n}が${firm}を買って、社長になった！（${yen(e.cost)}）`, 'big'];
    case 'railUp': return [`${n}は${firm}に${yen(e.cost)}投資した`, 'good'];
    case 'railFare': return [`${n}は${firm}の運賃を「${FARES[e.fare]}」にした`, ''];
    case 'railSell': return [`${n}は${firm}を${yen(e.amount)}で手放した`, ''];
    case 'railGrab': return [`${n}は${nameOf(e.from)}の${firm}を${yen(e.cost)}で買い取った`, 'big'];
    case 'toll': return [`${n}は、${names(e.to.map((x) => x[0]))}の鉄道会社に運賃${yen(e.amount)}を払った`, ''];
    case 'shopBuy': return [`${n}は「${CARDS[e.card].name}」を買った`, ''];
    case 'shopSell': return [`${n}は「${CARDS[e.card].name}」を売った`, ''];
    case 'relief': return [[e.saved.length ? `${names(e.saved)}の借金が帳消しになった` : '', e.gift >= 0 || e.aid ? `最下位の${nameOf(e.tail)}に、${[e.gift >= 0 && `「${CARDS[e.card].name}」`, e.aid && `応援の${yen(e.aid)}`].filter(Boolean).join('と')}が届いた` : ''].filter(Boolean).join('。'), 'good'];
    case 'settle': return [`${e.year}年目の決算。首位は${nameOf(e.order[0])}`, 'big'];
    case 'decade': return [`${e.year}年目の節目のお祝い。${e.awards.map((a) => nameOf(a.p)).filter((x, i, l) => l.indexOf(x) === i).join('、')}が表彰された`, 'big'];
    case 'phase': return [`${PHASES[e.phase]}に入った。${e.phase > 1 ? '9割引クーポンや超特急フリーパスなど、とっておきのカードが出回る。貧乏大王にも注意' : '超特急きっぷや半額クーポンなど、強いカードが出回りはじめる'}`, 'big'];
    case 'event': { const [title, text, tone] = news[e.what](e, nameOf); return [`${title}。${text}`, tone]; }
    case 'seat': return [e.cpu ? `${n}の席をコンピューターに任せた` : `${n}が席に戻った`, ''];
    default: return null;
  }
}
export const off = (sale) => (sale === 50 ? '半額' : `${sale / 10}割引`);
const helped = (e) => (e.ally ? `（${ALLIES[e.ally].name}のおかげ）` : '');
