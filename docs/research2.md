# 作り込み第2弾 調査メモ（2026-12-29 調査）

実装前に行ったWeb調査の記録。**[出典]** は記事に書かれていた値、**[仮定]** は資料が見つからず、こちらで置いた値。
多くは攻略サイトや元店員の証言で、メーカーの公式資料ではない。店・機種・景品でも差がある。

## 1. 確率機と採算

| 項目 | 値 | 出典 |
| --- | --- | --- |
| 1プレイ料金 | 100〜200円が主流 | [マネーポスト][mp] |
| 原価率（景品原価÷売上） | 25〜30%。別の記事では30〜40% | [gamepedia][gp]、[日刊SPA! 元店員][spa] / [dis-media][dis] |
| 景品価格の上限 | 業界の目安800円、警察庁はおおむね1,000円以下 | [gamepedia][gp]、[GameBusiness][gb] |
| 売上目標の式 | 原価×100÷原価率（800円、25%なら3,200円） | [gamepedia][gp] |
| 強くなる金額（天井） | 1,000〜7,000円が多い。3,000円の証言あり | [prize-lab][pl]、[grabbit 確率機][gprob]、[日刊SPA!][spa] |
| 獲得率の目安 | 20回に1回程度、良心的な店で10回に1回 | [マネーポスト][mp] |
| 天井前の動き | つかんでも、上昇後や移動前に緩んで落ちる | [grabbit 確率機][gprob]、[360LiFE][360] |
| 天井後の動き | 強い状態が獲得まで続く。位置が悪ければ取れない。獲得を検知するとリセット | [grabbit 確率機][gprob]、[prize-lab][pl] |
| 段階的に強くなる設定 | 投入額でパワーレベルが上がる例あり | [dis-media][dis] |
| 掴む力と運ぶ力 | 別々の設定で、運ぶ力がいちばん弱い（米国機の説明書） | [claweden][cw] |

**食い違い**: 天井前に取れるかは、prize-lab が「可能」、dis-media が「不可」。この作品では「まれに取れる」とした。

### 実装への反映
- 仕入原価は想定販売価格の30%とする **[仮定]**（最高でも¥960で、1,000円以下に収まる）。
- 天井 = 仕入原価 ÷ 0.25 = 想定販売価格×1.2。¥1,080〜¥3,840となり、出典の1,000〜7,000円に入る。
- 平均獲得コストの目標は、想定販売価格と同じかそれ以上。原価率ではおよそ25〜30%。
- 累計は獲得でリセットする。画面には出さない。

## 2. ピンポン玉の台（たこ焼き系）

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| すくえる数 | 一般的な爪で1〜2個。大きな爪やカップ型はさらに多く、5個以上の台もある | [grabbit たこ焼き][gt]、[cranegame-kotsu][ck] |
| 爪の形 | カップ型、普通の爪、滑り止め付きなど。四角い爪も使われる | [cranegame-kotsu][ck]、[grabbit][gc] |
| アームパワー | 三本爪のたこ焼き台でも、確率に関係なく玉は掴める | [grabbit 確率機][gprob] |
| 穴 | 合計18個で当たり1個がほとんど。当たりは中央寄りが多い | [grabbit たこ焼き][gt]、[cranegame-kotsu][ck] |
| 玉の動き | 板で高く跳ね、穴の縁や別の玉に当たって向きが変わる | [hobbynote たこ焼き][ht] |
| すくえない原因 | 玉がまばら、爪が閉じるときに玉が外へ逃げる、玉同士が弾き合う | [hobbynote たこ焼き][ht]、[cranegame-kotsu][ck] |
| 玉の重さ | 直径40mm、2.7g | [ニッタク資料][nk] |

**力不足で落ちない理由**: 玉は2.7gで、2個でも約5g。数百gの景品を扱うアームには無視できる重さ。しかも、挟む力ではなく、器の形で下から支える。

「幅広の2本爪」と明記した資料は見つからなかった。依光さんの指摘と、カップ型・四角い爪の記述に沿って採用した。

### 実装への反映
- 幅広の2枚の器が閉じる、すくい型アームにする。器にも玉にも当たり判定を付け、すくう数は物理計算に任せる。
- 玉には保持力の判定をしない。失敗の原因は、すくう位置、跳ね方、転がり、穴の位置だけにする。
- たこ焼きは18穴、当たり1つ。

## 3. フック台

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| 構成 | 「鎖の先がリング、景品側がフック」と「鎖の先がS字フック、景品側がDリング」の2通り | [hobbynote フック][hh]、[grabbit フック][gh] |
| 掛け方 | 真上に下ろすと弾かれやすい。口の側に下ろし、揺れで輪に入れる | [hobbynote フック][hh] |
| タイミング | 揺れが止まるのを待たず、周期に合わせる。鎖30cmで1往復約1.1秒 | [charagoo][ch]、[hobbynote フック][hh] |
| 外れる原因 | 先端の掛かりが浅い、上昇中に輪が滑る、返しが短い | [charagoo][ch] |
| 輪の状態 | 寝ていることがあり、1手目で起こして2手目で狙う | [charagoo][ch] |
| 難易度 | 輪が小さい、フックの開きが狭いほど難しい | [grabbit フック][gh] |
| 対象景品 | 大きさや形を問わない（ぬいぐるみ、食品、日用品など） | [crazine][cz] |

実店舗での平均回数と、輪やフックの寸法は見つからなかった。

### 実装への反映
- 「鎖＋フック」対「Dリング付き景品」の新モードを追加する。鎖は約1.1秒周期で揺れる。
- 輪の縁に真上から当たると弾かれ、輪の向きが変わる。
- 掛かれば力不足では落ちない。掛かりが浅いと、重い景品ほど外れる。

## 4. 景品の重さ

| 種類 | 実例 | 出典 |
| --- | --- | --- |
| 箱入りフィギュア | 中型155〜293g、大型320〜490g、最重量級で約500g | [景品ブログの一覧][ub]、[知恵袋][cb] |
| ぬいぐるみ | 約23cmで約250g、30cm級で約350gの商品例 | 検索結果の商品情報（ページ本文は未確認） |
| 5号バスケットボール | 約485gの商品例 | 検索結果の比較表（同上） |
| 菓子箱、大型カプセル、小型バスケットボール | 資料なし | **[仮定]** |

景品の重さと必要な把持力(g)を対応させた資料は見つからなかった。力の値は **[仮定]** で、次の2点だけを出典に合わせた。
- 力は「掴む > 持ち上げ > 運ぶ」の順に弱くなる（[claweden][cw]）。
- 重心を外すとバランスが崩れる。箱の重心は真ん中とは限らない（[grabbit][gc]）。

掴む力を投入額と払い出しの実績で自動調整する仕組みは、特許にも例がある（[JP2003135842A][pat]）。

[mp]: https://www.moneypost.jp/1441909/3/
[gp]: https://premium.gamepedia.jp/hobby/archives/963
[spa]: https://nikkan-spa.jp/1604053
[dis]: https://dis-media.com/crane-game-shikumi.html
[gb]: https://www.gamebusiness.jp/article/2026/07/09/27418.html
[pl]: https://prize-lab.com/trivia/kakuritsu/
[gprob]: https://grabbit.co.jp/onkure/probability/
[360]: https://360life.shinyusha.co.jp/articles/-/2184
[cw]: https://www.claweden.com/ja/guides/are-claw-machines-rigged
[gt]: https://grabbit.co.jp/onkure/takoyaki/
[gc]: https://grabbit.co.jp/onkure/complete-capture/
[gh]: https://grabbit.co.jp/onkure/hook/
[ck]: https://cranegame-kotsu.com/gimmick/takoyaki/
[ht]: https://hobbynote.jp/strategy/takoyaki/
[hh]: https://hobbynote.jp/strategy/hook/
[ch]: https://charagoo.jp/cranegame-hook/
[cz]: https://crazine.net/articles/guide/technique/hook
[nk]: https://www.nittaku.com/wp-content/uploads/2025/12/6b9089a3edbed26e62ff3bf399fcb488.pdf
[ub]: https://ufo-game-prize.blog.jp/archives/31641382.html
[cb]: https://detail.chiebukuro.yahoo.co.jp/qa/question_detail/q1450236699
[pat]: https://patents.google.com/patent/JP2003135842A/ja
