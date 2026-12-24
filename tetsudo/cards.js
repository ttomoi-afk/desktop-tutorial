// cards.js — カード40種の定義。効果そのものは engine.js にある。
//   price: 万円（0 は売り場に並ばない）  weight: カード駅での出やすさ
//   dice: サイコロの数  free: 使ってもなくならないことがある  move: 使うとその駅に止まり、番が進む
//   needs: 使うときに選ぶもの  passive: 持っているだけで効く  attack: 「身代わり地蔵」で防げる

export const KINDS = { go: '進む', hit: '妨害', gain: 'お金・物件', safe: '守り', pest: '貧乏神', bad: 'やっかい' };

export const CARDS = {
  // ── 進む
  d2:     { kind: 'go', name: '快速きっぷ',       price: 2000,  weight: 7, dice: 2, text: 'サイコロを2個振る' },
  d3:     { kind: 'go', name: '急行きっぷ',       price: 6000,  weight: 5, dice: 3, text: 'サイコロを3個振る' },
  d4:     { kind: 'go', name: '超特急きっぷ',     price: 15000, weight: 2, dice: 4, text: 'サイコロを4個振る' },
  f2:     { kind: 'go', name: '快速フリーパス',   price: 10000, weight: 2, dice: 2, free: true, text: 'サイコロを2個振る。何度か使える（使うたびに3分の1の確率でなくなる）' },
  f3:     { kind: 'go', name: '急行フリーパス',   price: 25000, weight: 1, dice: 3, free: true, text: 'サイコロを3個振る。何度か使える（使うたびに3分の1の確率でなくなる）' },
  pick:   { kind: 'go', name: 'ねらい目サイコロ', price: 10000, weight: 4, move: true, needs: 'number', text: '1〜6の好きな数だけ進む', tip: '目的地まで6マス以内になったら出番' },
  warp:   { kind: 'go', name: 'おまかせ便',       price: 4000,  weight: 4, move: true, text: 'どこかの物件駅へ飛ぶ', tip: '目的地が遠すぎるときや、いちばん遠い人になりそうなときに' },
  tour:   { kind: 'go', name: 'えらべる便',       price: 12000, weight: 3, move: true, needs: 'city', text: '4つの物件駅から1つ選んで飛ぶ', tip: '目的地の近くか、独占できそうな駅へ' },
  near:   { kind: 'go', name: 'もうすぐ便',       price: 18000, weight: 1, move: true, text: '目的地まで3〜8マスの駅へ飛ぶ', tip: '次の番に「ねらい目サイコロ」や急行きっぷで決める' },
  shopgo: { kind: 'go', name: '売り場直行便',     price: 5000,  weight: 2, move: true, text: 'いちばん近い、別のカード売り場へ飛ぶ', tip: 'お金があるうちに手札をそろえる' },
  chase:  { kind: 'go', name: 'おいかけ便',       price: 8000,  weight: 2, move: true, needs: 'player', text: '相手1人と同じ駅へ飛ぶ', tip: '貧乏神が付いていれば、その相手に押し付けられる' },
  trade:  { kind: 'go', name: 'いれかわり乗車',   price: 10000, weight: 2, needs: 'player', attack: true, text: '相手1人と、いる駅を入れ替える。そのあとサイコロも振れる', tip: '目的地の目の前にいる相手に' },
  again:  { kind: 'go', name: 'もう1回停車',      price: 4000,  weight: 2, move: true, text: '進まずに、今いる駅の効果をもう1回受ける', tip: '買い残した物件や、カード売り場で' },
  // ── 妨害
  slow:   { kind: 'hit', name: 'のろのろ運転',   price: 5000,  weight: 3, needs: 'player', attack: true, text: '相手1人の次のサイコロが、どれも1〜3になる' },
  crawl:  { kind: 'hit', name: 'とことこ運転',   price: 10000, weight: 2, needs: 'player', attack: true, text: '相手1人が、2回続けて1マスしか進めない', tip: '飛ぶカードでは逃げられる。先に「カードおあずけ」をすると強い' },
  far:    { kind: 'hit', name: '遠まわり便',     price: 12000, weight: 2, needs: 'player', attack: true, text: '相手1人を、目的地から遠い駅へ飛ばす', tip: '自分が着く直前に使うと、貧乏神を付けやすい' },
  sleep:  { kind: 'hit', name: '終電のがし',     price: 30000, weight: 1, attack: true, text: '自分以外の全員が、1回休みになる' },
  block:  { kind: 'hit', name: '通行止め',       price: 4000,  weight: 2, text: '今いる駅を、自分の次の番まで、ほかの人が通れない', tip: '貧乏神の付いた人に追いつかれそうなときにも' },
  gather: { kind: 'hit', name: '全員集合',       price: 12000, weight: 2, text: '全員を、今いる駅に集める', tip: '貧乏神が付いていれば、次の番の人に押し付けられる' },
  steal:  { kind: 'hit', name: 'カードちょうだい', price: 15000, weight: 2, needs: 'player', attack: true, text: '相手1人の手札を見て、好きな1枚をもらう' },
  smash:  { kind: 'hit', name: '紙ふぶき',       price: 12000, weight: 2, attack: true, text: '自分以外の全員の手札を、2枚までランダムになくす' },
  swap:   { kind: 'hit', name: 'カード交換会',   price: 8000,  weight: 1, needs: 'player', attack: true, text: '相手1人と、手札をすべて入れ替える' },
  seal:   { kind: 'hit', name: 'カードおあずけ', price: 8000,  weight: 2, needs: 'player', attack: true, text: '相手1人が、次の2回の番でカードを使えない' },
  // ── お金・物件
  half:   { kind: 'gain', name: '半額クーポン',   price: 6000,  weight: 3, text: '次に買う物件のうち、いちばん高い1件が半額になる' },
  gold:   { kind: 'gain', name: '9割引クーポン',  price: 30000, weight: 1, text: '次に買う物件のうち、いちばん高い1件が9割引になる', tip: 'とっておきの高い物件に' },
  grab:   { kind: 'gain', name: '物件ゆずって',   price: 20000, weight: 2, needs: 'deed', attack: true, text: '今いる駅の、ほかの人の物件を1件、半額で買い取る。独占された駅では使えない', tip: '相手の独占をくずし、自分の独占に近づける' },
  split:  { kind: 'gain', name: 'みんなで割り勘', price: 10000, weight: 1, text: '全員の所持金を合わせて、同じ額ずつ分ける', tip: '物件を買って所持金が減ったあとに' },
  purse:  { kind: 'gain', name: '財布とりかえ',   price: 20000, weight: 1, needs: 'player', attack: true, text: '相手1人と、所持金を入れ替える' },
  gamble: { kind: 'gain', name: 'いちかばちか',   price: 5000,  weight: 2, text: '4分の1の確率で2億円が当たる（1年ごとに増える）' },
  dup:    { kind: 'gain', name: 'カードコピー機', price: 10000, weight: 2, needs: 'own', text: '手札のカードを1枚選んで、2枚にふやす' },
  pack:   { kind: 'gain', name: 'おたのしみ袋',   price: 12000, weight: 2, text: 'ランダムなカードを3枚もらう' },
  regoal: { kind: 'gain', name: '行き先変更',     price: 10000, weight: 2, text: '目的地を、別の駅に変える', tip: 'ほかの人が着きそうなときの切り札' },
  // ── 守り
  guard:  { kind: 'safe', name: 'お守り',         price: 8000,  weight: 2, passive: true, text: '持っていると、大貧乏神とつむじ風の悪さを1回防ぐ' },
  shield: { kind: 'safe', name: '身代わり地蔵',   price: 8000,  weight: 3, passive: true, text: '持っていると、ほかの人が自分に使ったカードを1回防ぐ' },
  twice:  { kind: 'safe', name: 'お祝い2倍券',    price: 8000,  weight: 2, passive: true, text: '持っていると、次に目的地へ着いたときの到着金が2倍になる' },
  share:  { kind: 'safe', name: 'おすそわけ券',   price: 8000,  weight: 2, passive: true, text: '持っていると、次にほかの人が目的地へ着いたとき、同じ額をもらえる' },
  safe:   { kind: 'safe', name: 'マイナスよけ',   price: 4000,  weight: 2, text: '自分の番3回のあいだ、マイナス駅に止まるとカードを1枚もらえる', tip: 'マイナスが2倍になる冬に' },
  // ── 貧乏神
  away:   { kind: 'pest', name: '貧乏神のお引っ越し',   price: 10000, weight: 3, needs: 'player', attack: true, text: '自分に付いた貧乏神を、相手1人に移す。大貧乏神とつむじ風には効かない' },
  feed:   { kind: 'pest', name: '貧乏神への差し入れ', price: 8000, weight: 2, attack: true, text: 'ほかの人に付いている貧乏神を、大貧乏神に変身させる' },
  // ── やっかい（大貧乏神が押し付けてくる）
  bill:   { kind: 'bad', name: 'ツケの請求書',   price: 0, weight: 0, needs: 'player', attack: true, text: '持っているあいだ、番の終わりに1,000万円ずつ払う（1年ごとに増える）。使うと相手1人に渡せる', tip: 'カード売り場でも引き取ってもらえる。3月の決算が来れば消える' },
};
