// cards.js — カード62種の定義。効果そのものは engine.js にある。
//   price: 1年目の値段（万円。0 は売り場に並ばない）  weight: カード駅での出やすさ
//   from: 出回りはじめる時期（1: 中盤から  2: 後半から。書いていなければ最初から）
//   dice: サイコロの数  free: 使ってもなくならないことがある  move: 使うとその駅に止まり、番が進む
//   needs: 使うときに選ぶもの（number のときは max まで）  passive: 持っているだけで効く  attack: 「身代わり地蔵」で防げる
//   sale: 次の買い物の割引（%）

export const KINDS = { go: '進む', hit: '妨害', gain: 'お金・物件', safe: '守り', pest: '貧乏神', bad: 'やっかい' };

export const CARDS = {
  // ── 進む
  d2:     { kind: 'go', name: '快速きっぷ',       price: 2000,  weight: 7, dice: 2, text: 'サイコロを2個振る' },
  d3:     { kind: 'go', name: '急行きっぷ',       price: 6000,  weight: 5, dice: 3, text: 'サイコロを3個振る' },
  d4:     { kind: 'go', name: '超特急きっぷ',     price: 15000, weight: 3, dice: 4, from: 1, text: 'サイコロを4個振る' },
  d6:     { kind: 'go', name: '夢の超特急',       price: 40000, weight: 2, dice: 6, from: 2, text: 'サイコロを6個振る' },
  f2:     { kind: 'go', name: '快速フリーパス',   price: 15000, weight: 2, dice: 2, free: true, text: 'サイコロを2個振る。くり返し使える（使うたびに10%の確率でなくなる）' },
  f3:     { kind: 'go', name: '急行フリーパス',   price: 35000, weight: 2, dice: 3, free: true, from: 1, text: 'サイコロを3個振る。くり返し使える（使うたびに10%の確率でなくなる）' },
  f4:     { kind: 'go', name: '超特急フリーパス', price: 80000, weight: 1, dice: 4, free: true, from: 2, text: 'サイコロを4個振る。くり返し使える（使うたびに10%の確率でなくなる）' },
  pick:   { kind: 'go', name: 'ねらい目サイコロ', price: 10000, weight: 4, move: true, needs: 'number', max: 6, text: '1〜6の好きな数だけ進む', tip: '目的地まで6マス以内になったら出番' },
  pick12: { kind: 'go', name: 'ねらい目サイコロ12', price: 25000, weight: 2, move: true, needs: 'number', max: 12, from: 1, text: '1〜12の好きな数だけ進む', tip: '目的地まで12マス以内になったら出番' },
  warp:   { kind: 'go', name: 'おまかせ便',       price: 4000,  weight: 4, move: true, text: 'どこかの物件駅へ飛ぶ', tip: '目的地が遠すぎるときや、いちばん遠い人になりそうなときに' },
  tour:   { kind: 'go', name: 'えらべる便',       price: 12000, weight: 3, move: true, needs: 'city', text: '4つの物件駅から1つ選んで飛ぶ', tip: '目的地の近くか、独占できそうな駅へ' },
  home:   { kind: 'go', name: 'わが町便',         price: 8000,  weight: 2, move: true, needs: 'city', text: '自分の物件がある駅4つから1つ選んで飛ぶ', tip: 'あと少しで独占できる駅や、増資したい駅へ' },
  bullet: { kind: 'go', name: '新幹線のりば便',   price: 12000, weight: 2, move: true, needs: 'city', from: 1, text: '新幹線の駅から1つ選んで飛ぶ', tip: '遠い目的地へは、新幹線の駅に出てから' },
  middle: { kind: 'go', name: 'まんなか便',       price: 14000, weight: 2, move: true, text: '目的地までの、ちょうど真ん中あたりのマスへ飛ぶ', tip: '目的地が遠いほど得' },
  scout:  { kind: 'go', name: 'モンスターさがし便', price: 10000, weight: 1, move: true, text: 'まだだれの味方でもないモンスターの、いちばん近いすみかへ飛ぶ', tip: '駅の物件を全部買えるお金があるときに' },
  near:   { kind: 'go', name: 'もうすぐ便',       price: 20000, weight: 2, move: true, from: 1, text: '目的地まで3〜8マスの駅へ飛ぶ', tip: '次の番に「ねらい目サイコロ」や急行きっぷで決める' },
  shopgo: { kind: 'go', name: '売り場直行便',     price: 5000,  weight: 2, move: true, text: 'いちばん近い、別のカード売り場へ飛ぶ', tip: 'お金があるうちに手札をそろえる' },
  chase:  { kind: 'go', name: 'おいかけ便',       price: 8000,  weight: 2, move: true, needs: 'player', text: '相手1人と同じ駅へ飛ぶ', tip: '貧乏神が付いていれば、その相手に押し付けられる' },
  trade:  { kind: 'go', name: 'いれかわり乗車',   price: 10000, weight: 2, needs: 'player', attack: true, text: '相手1人と、いる駅を入れ替える。そのあとサイコロも振れる', tip: '目的地の目の前にいる相手に' },
  again:  { kind: 'go', name: 'もう1回停車',      price: 4000,  weight: 2, move: true, text: '進まずに、今いる駅の効果をもう1回受ける', tip: '買い残した物件や、カード売り場で' },
  // ── 妨害
  slow:   { kind: 'hit', name: 'のろのろ運転',   price: 5000,  weight: 3, needs: 'player', attack: true, text: '相手1人の次のサイコロが、どれも1〜3になる' },
  crawl:  { kind: 'hit', name: 'とことこ運転',   price: 10000, weight: 2, needs: 'player', attack: true, text: '相手1人が、2回続けて1マスしか進めない', tip: '飛ぶカードでは逃げられる。先に「カードおあずけ」をすると強い' },
  far:    { kind: 'hit', name: '遠まわり便',     price: 12000, weight: 2, needs: 'player', attack: true, text: '相手1人を、目的地から遠い駅へ飛ばす', tip: '自分が着く直前に使うと、貧乏神を付けやすい' },
  sleep:  { kind: 'hit', name: '終電のがし',     price: 30000, weight: 1, attack: true, from: 1, text: '自分以外の全員が、1回休みになる' },
  jam:    { kind: 'hit', name: 'ダイヤの乱れ',   price: 15000, weight: 2, attack: true, from: 1, text: '自分以外の全員の次のサイコロが、どれも1〜3になる' },
  block:  { kind: 'hit', name: '通行止め',       price: 4000,  weight: 2, text: '今いる駅を、自分の次の番まで、ほかの人が通れない', tip: '貧乏神の付いた人に追いつかれそうなときにも' },
  gather: { kind: 'hit', name: '全員集合',       price: 12000, weight: 2, text: '全員を、今いる駅に集める', tip: '貧乏神が付いていれば、次の番の人に押し付けられる' },
  steal:  { kind: 'hit', name: 'カードちょうだい', price: 15000, weight: 2, needs: 'player', attack: true, text: '相手1人の手札を見て、好きな1枚をもらう' },
  smash:  { kind: 'hit', name: '紙ふぶき',       price: 12000, weight: 2, attack: true, text: '自分以外の全員の手札を、2枚までランダムになくす' },
  swap:   { kind: 'hit', name: 'カード交換会',   price: 8000,  weight: 1, needs: 'player', attack: true, text: '相手1人と、手札をすべて入れ替える' },
  seal:   { kind: 'hit', name: 'カードおあずけ', price: 8000,  weight: 2, needs: 'player', attack: true, text: '相手1人が、次の2回の番でカードを使えない' },
  strike: { kind: 'hit', name: 'ストライキ',     price: 12000, weight: 2, needs: 'player', attack: true, from: 1, text: '相手1人の鉄道会社すべての人気が30下がる', tip: '人気が下がると、会社の収入が減る' },
  // ── お金・物件
  off3:   { kind: 'gain', name: '3割引クーポン',  price: 3000,  weight: 4, sale: 30, text: '次に買う（増資する）物件のうち、いちばん高い1件が3割引になる' },
  half:   { kind: 'gain', name: '半額クーポン',   price: 8000,  weight: 3, sale: 50, from: 1, text: '次に買う（増資する）物件のうち、いちばん高い1件が半額になる' },
  off7:   { kind: 'gain', name: '7割引クーポン',  price: 20000, weight: 2, sale: 70, from: 2, text: '次に買う（増資する）物件のうち、いちばん高い1件が7割引になる', tip: 'とっておきの高い物件に' },
  gold:   { kind: 'gain', name: '9割引クーポン',  price: 50000, weight: 1, sale: 90, from: 2, text: '次に買う（増資する）物件のうち、いちばん高い1件が9割引になる', tip: 'とっておきの高い物件に' },
  reform: { kind: 'gain', name: 'リフォーム券',   price: 12000, weight: 2, needs: 'deed', from: 1, text: '今いる駅の自分の物件を1件、半額で増資する。独占していなくても使える', tip: '高い物件ほど得' },
  grab:   { kind: 'gain', name: '物件ゆずって',   price: 20000, weight: 2, needs: 'deed', attack: true, text: '今いる駅の、ほかの人の物件を1件、半額で買い取る。独占された駅では使えない', tip: '相手の独占をくずし、自分の独占に近づける' },
  split:  { kind: 'gain', name: 'みんなで割り勘', price: 10000, weight: 1, text: '全員の所持金を合わせて、同じ額ずつ分ける', tip: '物件を買って所持金が減ったあとに' },
  purse:  { kind: 'gain', name: '財布とりかえ',   price: 20000, weight: 1, needs: 'player', attack: true, from: 1, text: '相手1人と、所持金を入れ替える' },
  present: { kind: 'gain', name: 'ご祝儀ちょうだい', price: 8000, weight: 2, attack: true, text: 'ほかの人全員から、2,000万円ずつもらう（1年ごとに増える）' },
  fes:    { kind: 'gain', name: 'ご当地まつり',   price: 8000,  weight: 2, text: '今いる地域にある自分の物件の、1年分の収益をすぐもらう', tip: '物件をたくさん持っている地域で' },
  bonus:  { kind: 'gain', name: '臨時ボーナス',   price: 20000, weight: 1, from: 1, text: '自分の物件すべての、半年分の収益をすぐもらう', tip: '物件が多いほど得' },
  double: { kind: 'gain', name: '倍か半分か',     price: 10000, weight: 1, from: 1, text: '2分の1の確率で所持金が2倍、はずれると半分になる（もうけは10億円まで。1年ごとに増える）' },
  railgrab: { kind: 'gain', name: '会社ゆずって', price: 60000, weight: 1, needs: 'rail', attack: true, from: 2, text: 'ほかの人の鉄道会社を1社、今の値打ちで買い取る', tip: '相手がいちばん育てた会社をねらう' },
  gamble: { kind: 'gain', name: 'いちかばちか',   price: 5000,  weight: 2, text: '4分の1の確率で2億円が当たる（1年ごとに増える）' },
  dup:    { kind: 'gain', name: 'カードコピー機', price: 10000, weight: 2, needs: 'own', text: '手札のカードを1枚選んで、2枚にふやす' },
  pack:   { kind: 'gain', name: 'おたのしみ袋',   price: 12000, weight: 2, text: 'ランダムなカードを3枚もらう' },
  regoal: { kind: 'gain', name: '行き先変更',     price: 10000, weight: 2, text: '目的地を、別の駅に変える', tip: 'ほかの人が着きそうなときの切り札' },
  // ── 守り
  guard:  { kind: 'safe', name: 'お守り',         price: 8000,  weight: 2, passive: true, text: '持っていると、大貧乏神・つむじ風・どろぼう・貧乏大王の悪さを1回防ぐ' },
  insure: { kind: 'safe', name: '物件の保険',     price: 6000,  weight: 3, passive: true, text: '持っていると、貧乏神に物件を取られるのと、台風の修理代を1回防ぐ' },
  shield: { kind: 'safe', name: '身代わり地蔵',   price: 8000,  weight: 3, passive: true, text: '持っていると、ほかの人が自分に使ったカードを1回防ぐ' },
  twice:  { kind: 'safe', name: 'お祝い2倍券',    price: 8000,  weight: 2, passive: true, text: '持っていると、次に目的地へ着いたときの到着金が2倍になる' },
  share:  { kind: 'safe', name: 'おすそわけ券',   price: 8000,  weight: 2, passive: true, text: '持っていると、次にほかの人が目的地へ着いたとき、同じ額をもらえる' },
  safe:   { kind: 'safe', name: 'マイナスよけ',   price: 4000,  weight: 2, text: '自分の番3回のあいだ、マイナス駅に止まるとカードを1枚もらえる', tip: 'マイナスが2倍になる冬に' },
  snack:  { kind: 'safe', name: 'モンスターのおやつ', price: 10000, weight: 2, text: '味方のモンスターのうち、いちばんレベルの低い1体が1レベル育つ' },
  // ── 貧乏神
  away:   { kind: 'pest', name: '貧乏神のお引っ越し',   price: 10000, weight: 3, needs: 'player', attack: true, text: '自分に付いた貧乏神を、相手1人に移す。大貧乏神・つむじ風・貧乏大王には効かない' },
  bell:   { kind: 'pest', name: '魔よけの鈴',     price: 6000,  weight: 3, text: '自分の番3回のあいだ、貧乏神が悪さをしなくなる' },
  manju:  { kind: 'pest', name: 'おまんじゅう',   price: 10000, weight: 2, text: '自分に付いた貧乏神を、ちび貧乏神に変える。貧乏大王にも効く' },
  exile:  { kind: 'pest', name: '貧乏神の里帰り', price: 20000, weight: 1, from: 1, text: '次にだれかが目的地に着くまで、貧乏神がいなくなる' },
  feed:   { kind: 'pest', name: '貧乏神への差し入れ', price: 8000, weight: 2, attack: true, text: 'ほかの人に付いている貧乏神を、大貧乏神に変身させる' },
  // ── やっかい（大貧乏神が押し付けてくる）
  bill:   { kind: 'bad', name: 'ツケの請求書',   price: 0, weight: 0, needs: 'player', attack: true, text: '持っているあいだ、番の終わりに1,000万円ずつ払う（1年ごとに増える）。使うと相手1人に渡せる', tip: 'カード売り場でも引き取ってもらえる。3月の決算が来れば消える' },
};
