// ==========================================
// js/adventure-tutorial.js
// 新規5アドベンチャーモード共通 2層チュートリアルエンジン
// Layer 1: 図解ビジュアルスライドモーダル（各モード4枚・全20図解）
// Layer 2: 実画面スポットライト・コーチツアー（各モード4ステップ）
// ==========================================

import { gameState, saveGame, normalizeTutorialSeenState } from './state.js?v=11.5.0';
import { playSE } from './utils.js?v=11.5.0';
import { GuideModule } from './ui-manager.js?v=11.5.0';

// ==========================================
// モード別 チュートリアルコンテンツ定義（小学2〜6年生向け図解＋短文）
// ==========================================

const TUTORIAL_MODES = {
    paint: {
        badge: '🎨 ペイント・テリトリー',
        finalCta: '✨ わかった！あそぶ！',
        slides: [
            {
                title: '① じかん内に たくさん ぬったほうが 勝ち！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-pt-grid" aria-hidden="true">
                            <span class="at-pt-cell b">●</span><span class="at-pt-cell b">●</span><span class="at-pt-cell b">●</span><span class="at-pt-cell o">▲</span>
                            <span class="at-pt-cell b">●</span><span class="at-pt-cell b pin">●</span><span class="at-pt-cell o">▲</span><span class="at-pt-cell o">▲</span>
                            <span class="at-pt-cell b">●</span><span class="at-pt-cell b">●</span><span class="at-pt-cell b">●</span><span class="at-pt-cell o">▲</span>
                            <span class="at-pt-cell b">●</span><span class="at-pt-cell b">●</span><span class="at-pt-cell"></span><span class="at-pt-cell o">▲</span>
                        </div>
                        <div class="at-box accent-blue">
                            <span class="at-pill blue">● あなた 62%</span>
                            <div style="margin:4px 0;font-size:0.7rem;">VS</div>
                            <span class="at-pill orange">▲ あいて 31%</span>
                            <div style="margin-top:5px;"><span class="at-pill gold">⏱ 60〜90びょう</span></div>
                        </div>
                    </div>
                `,
                points: [
                    'きみは <span class="adv-tut-em">青いインク（●）</span>、あいては <span class="adv-tut-em-warn">オレンジ（▲）</span>！',
                    'じかん切れのときに <span class="adv-tut-em-gold">ぬった面積が ひろいチーム</span> の勝ちだよ！'
                ]
            },
            {
                title: '② すばやく 正解するほど たくさんぬれる！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">⚡</span>
                            <b>はやい！</b><br>
                            <span class="adv-tut-em-gold">9マス</span> ぬり！
                        </div>
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">✨</span>
                            <b>ふつう</b><br>
                            <span class="adv-tut-em">5マス</span> ぬり！
                        </div>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">👍</span>
                            <b>ゆっくり</b><br>
                            <span class="adv-tut-em-ok">3マス</span> ぬり！
                        </div>
                    </div>
                `,
                points: [
                    'クイズに 正解すると <span class="adv-tut-em">インクが はっしゃ</span> されるよ！',
                    'まちがえても ペナルティは 少しだけ。どんどん といて ぬりかえそう！'
                ]
            },
            {
                title: '③ 3人こうたい＆マスをタップで ねらいうち！',
                diagramHtml: `
                    <div class="at-pt-weapons">
                        <div class="at-box accent-red">🔥 <b>ボム型</b><br>まわり3×3をドカン！</div>
                        <div class="at-box accent-blue">💧 <b>レーザー型</b><br>タテヨコ1列＋時間UP</div>
                        <div class="at-box accent-gold">⚡ <b>スプリンクラー</b><br>十字＋自動で追加ぬり</div>
                        <div class="at-box accent-purple">✨ <b>スター型</b><br>星9マス＆上書き強い</div>
                    </div>
                    <span class="at-pill gold">🎯 ばんめんをタップすると そこをねらいうち！</span>
                `,
                points: [
                    '下の3キャラをタップすると <span class="adv-tut-em">いつでも ブキを チェンジ</span> できるよ！',
                    'すきなマスをタップすると <span class="adv-tut-em-gold">🎯ピン</span> がついて そこをねらえるよ！'
                ]
            },
            {
                title: '④ 5コンボSP＆残り15秒スパートで大ぎゃくてん！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold">
                            <span class="at-big-ico">🔥</span>
                            5れんぞく正解
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-purple">
                            <span class="at-big-ico">💥</span>
                            <b>メガペイントボム</b><br>最大15マス一気ぬり！
                        </div>
                    </div>
                    <span class="at-pill red">⏱ のこり15びょう〜 ラストスパートでぬり範囲アップ！</span>
                `,
                points: [
                    '5コンボで <span class="adv-tut-em-gold">💥メガボム</span> が光ったら タップして 大ぎゃくてんしよう！',
                    'のこり15びょうは ぬれるマスが 増えるから さいごまで あきらめないで！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#pt-board-grid',
                title: '🎨 インクじんとりばんめん',
                text: '青いマス（●）を たくさん ぬったほうが勝ち！すきなマスをタップすると 🎯ねらいうち もできるよ！'
            },
            {
                selector: '#pt-choices-grid',
                title: '❓ クイズにこたえてインク発射！',
                text: 'ここで 4たくクイズに こたえよう！すばやく正解するほど たくさん（最大9マス！）ぬれるよ！'
            },
            {
                selector: '#pt-member-0',
                title: '👥 3キャラでブキこうたい',
                text: '下の3人ボタンをタップすると、🔥ボム・💧レーザー・⚡スプリンクラーなどを いつでも切り替えられるよ！'
            },
            {
                selector: '#pt-sp-btn',
                title: '💥 5コンボでSPメガボム！',
                text: '5れんぞく正解で SPがたまるよ！ボタンが光ったら タップして 最大15マスを一気にぬりかえそう！'
            }
        ]
    },

    defense: {
        badge: '🏰 スタディ・ディフェンス',
        finalCta: '✨ わかった！出撃しよう！',
        slides: [
            {
                title: '① 味方をだして 敵の城を おとそう！',
                diagramHtml: `
                    <div class="at-td-lane" aria-hidden="true">
                        <div class="at-td-castle">
                            <span style="font-size:1.5rem;">🏰</span>
                            <span>じぶんの城</span>
                        </div>
                        <div class="at-td-mid">
                            <span>⚔️✏️</span>
                            <span style="color:#38bdf8;">➔</span>
                            <span>💥</span>
                            <span style="color:#f87171;">⬅</span>
                            <span>👾</span>
                        </div>
                        <div class="at-td-castle">
                            <span style="font-size:1.5rem;">🏯</span>
                            <span>敵の城</span>
                        </div>
                    </div>
                    <span class="at-pill green">🏆 右の「敵の城」のHPを 0 にしたら勝ち！</span>
                `,
                points: [
                    '左の <span class="adv-tut-em">じぶんの城</span> を守りながら、右の <span class="adv-tut-em-warn">敵の城</span> をこうげきしよう！',
                    '全10ステージ＋<span class="adv-tut-em-gold">♾️エンドレス防衛</span> に ちょうせんできるよ！'
                ]
            },
            {
                title: '② クイズ正解 ➔ ENため ➔ キャラをタップで出撃！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">❓</span>
                            クイズ正解
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">⚡</span>
                            ENたまる<br><small>速答+30EN</small>
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">👆</span>
                            光るキャラを<br>タップ出撃！
                        </div>
                    </div>
                `,
                points: [
                    'クイズに正解すると <span class="adv-tut-em-gold">⚡EN（エネルギー）</span> がたまるよ！',
                    'ENがたまって <span class="adv-tut-em-ok">光ったキャラボタン</span> をタップすると 味方が とびだすよ！'
                ]
            },
            {
                title: '③ 安いN/Rキャラを「かべ役」にするのがコツ！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">🛡️</span>
                            <b>N / R (20〜30EN)</b><br>すぐ出せるかべ役！
                        </div>
                        <span class="at-arrow">＋</span>
                        <div class="at-box accent-purple" style="flex:1;">
                            <span class="at-big-ico">⚔️</span>
                            <b>SR〜UR (40〜60EN)</b><br>うしろから大ダメージ！
                        </div>
                    </div>
                    <div class="at-row">
                        <span class="at-pill red">🔥近接つよい</span>
                        <span class="at-pill blue">💧遠く＆おそく</span>
                        <span class="at-pill gold">⚡範囲＆EN回収</span>
                        <span class="at-pill purple">✨味方パワーUP</span>
                    </div>
                `,
                points: [
                    'さいしょは <span class="adv-tut-em-ok">コストの安い N/R キャラ</span> で 敵をくいとめよう！',
                    'まよったら <span class="adv-tut-em">✨自動編成</span> ボタンで バランスのいい6体デッキが すぐ組めるよ！'
                ]
            },
            {
                title: '④ 5コンボで 必殺「きょてんキャノン」はっしゃ！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold">
                            <span class="at-big-ico">🔥</span>
                            5コンボごとに<br>SP +1
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-red">
                            <span class="at-big-ico">🏰💥</span>
                            <b>きょてんキャノン！</b><br>敵を一気にふきとばす！
                        </div>
                    </div>
                    <span class="at-pill blue">💡 負けても・とちゅう撤退でも がんばりXPがもらえるよ！</span>
                `,
                points: [
                    'リーダーの属性で キャノンの効果がかわるよ（大ダメージ・凍結・EN回復・全体強化）！',
                    'ピンチのときは 右の <span class="adv-tut-em-gold">🏰キャノンボタン</span> で 逆転しよう！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#td-canvas',
                title: '⚔️ ここがバトル戦場！',
                text: '左が じぶんの城🏰、右が 敵の城🏯だよ。味方キャラを どんどん出して、右の敵の城HPを 0にしよう！'
            },
            {
                selector: '#td-choices-grid',
                title: '❓ クイズに答えて EN をためよう',
                text: 'クイズに 正解すると ⚡EN がふえるよ！すばやく答えるほど たくさん（最大+30EN）たまるよ！'
            },
            {
                selector: '#td-deploy-bar',
                title: '👆 光ったキャラをタップで出撃！',
                text: 'ENが足りて 光っているボタンをタップすると 味方が出撃！まずは安いN/Rキャラから出してみよう！'
            },
            {
                selector: '#td-cannon-btn',
                title: '🏰 必殺！きょてんキャノン',
                text: '5れんぞく正解で SPが1つたまるよ！たまったら ここをタップして 強力なキャノンを発射しよう！'
            }
        ]
    },

    tycoon: {
        badge: '🏠 スタディ・タイクーン',
        finalCta: '✨ わかった！基地を見てみよう！',
        slides: [
            {
                title: '① ほうちでは増えない！「勉強連動」のひみつきち',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-red" style="flex:1;">
                            <span class="at-big-ico">💤❌</span>
                            じかん放置では<br>増えないよ
                        </div>
                        <div class="at-box accent-green" style="flex:1.2;">
                            <span class="at-big-ico">📚⭕</span>
                            <b>クイズ1問正解ごとに</b><br><span class="adv-tut-em-gold">🪙BC（ベースコイン）生産！</span>
                        </div>
                    </div>
                `,
                points: [
                    'お気に入りの文房具キャラを 台座にかざって <span class="adv-tut-em-gold">ひみつきち</span> をつくろう！',
                    'キャラをかざるほど <span class="adv-tut-em">クイズ1問でもらえる BC</span> が どんどん増えるよ！'
                ]
            },
            {
                title: '② 他のクエストで勉強した分も「貯蔵庫」にたまる！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">⚔️</span>
                            いつもの<br>クエスト学習
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">📦</span>
                            <b>貯蔵庫に</b><br>自動でたまる
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">💰</span>
                            基地を開いて<br>まとめて収穫！
                        </div>
                    </div>
                `,
                points: [
                    '通常クエストや 計算・探索・陣取りなどで 正解した分も <span class="adv-tut-em-gold">📦貯蔵庫</span> にたまるよ！',
                    '基地にきたら <span class="adv-tut-em-ok">💰まとめて収穫</span> をタップして 気持ちよくゲットしよう！'
                ]
            },
            {
                title: '③ 👑推し台座・シナジー・⚡フィーバーで最大5倍！',
                diagramHtml: `
                    <div class="at-ty-room">
                        <div class="at-box accent-gold">👑 <b>推し台座</b><br>生産力 ×2.0倍！</div>
                        <div class="at-box accent-red">🔥 <b>同じ属性</b><br>コーナー配置でUP！</div>
                    </div>
                    <span class="at-pill purple">⚡ 基地内の「フィーバー学習(5問)」は 連続正解で 最大×5倍BC！</span>
                `,
                points: [
                    '左上の <span class="adv-tut-em-gold">👑推し特設台座</span> には いちばん強いキャラを かざるのがおすすめ！',
                    '迷ったら <span class="adv-tut-em">✨おまかせ配置</span> ボタンひとつで 最強にならべてくれるよ！'
                ]
            },
            {
                title: '④ 増築・転生・📕📘ページ交換！怪盗も完全ノーリスク！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">🔨</span>
                            増築＆転生<br><small>永続+50%!</small>
                        </div>
                        <div class="at-box accent-purple" style="flex:1;">
                            <span class="at-big-ico">📕📘</span>
                            ページ交換<br><small>本編XP交換なし</small>
                        </div>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">🕵️🎁</span>
                            怪盗ボーナス<br><small>負けても損ゼロ</small>
                        </div>
                    </div>
                `,
                points: [
                    'BCは <span class="adv-tut-em">基地の増築・テーマ着せ替え・転生・📕📘強化ページ</span> に使えるよ！',
                    'ときどき来る <span class="adv-tut-em-ok">🕵️怪盗ボーナス</span> は 負けてもBCやキャラを ぜったい失わない安心設計だよ！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#ty-stored-card',
                title: '📦 クイズ連動の「貯蔵庫」',
                text: 'ほうちでは増えないよ！クイズに正解するたびに BC がつくられて、他のクエストで学んだ分もここにたまるよ！'
            },
            {
                selector: '#ty-grid',
                title: '👑 展示スペースにキャラをかざろう',
                text: 'マスをタップして すきなキャラを配置しよう！左上の 👑推し台座 は生産2倍！上の「✨おまかせ配置」も便利だよ！'
            },
            {
                selector: '#ty-dock-fever',
                title: '⚡ フィーバー学習（5問）',
                text: '今すぐ BC をかせぎたいときは ここ！5問連続で正解すると 最大5倍 のBCを一気にゲットできるよ！'
            },
            {
                selector: '#ty-dock-upgrade',
                title: '🔨 増築・きせかえ＆ページ交換',
                text: 'たまったBCで 部屋を広くしたり、テーマを着せかえたり、となりの 📖ページ交換所 で📕📘と交換しよう！'
            }
        ]
    },

    pocket: {
        badge: '🃏 スタディ・ポケット',
        finalCta: '✨ わかった！カード対戦しよう！',
        slides: [
            {
                title: '① ★3ポイント 先にとったほうが 勝ち！',
                diagramHtml: `
                    <div class="at-pk-board" aria-hidden="true">
                        <div class="at-pk-slot-row">
                            <span class="at-pk-card">あいてバトル場</span>
                            <span class="at-pill gold">★★★ 3pt先取！</span>
                        </div>
                        <div class="at-pk-slot-row">
                            <span class="at-pk-card active-card">🃏 じぶんバトル場 (1枚)</span>
                        </div>
                        <div class="at-pk-slot-row">
                            <span class="at-pk-card">ベンチ1</span>
                            <span class="at-pk-card">ベンチ2</span>
                            <span class="at-pk-card">ベンチ3</span>
                        </div>
                    </div>
                    <span class="at-pill purple">N〜SRを倒す＝★1pt ／ 強いSSR・URを倒す＝★2pt！</span>
                `,
                points: [
                    '6枚のカードデッキで たたかう <span class="adv-tut-em">じっくりターン制</span> カードバトルだよ！',
                    '相手のカードを倒して <span class="adv-tut-em-gold">先に ★3ポイント</span> 集めたほうの勝ち！'
                ]
            },
            {
                title: '② 毎ターン 20秒クイズで ⚡エネルギーを つけよう！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">⏰</span>
                            20秒ゆったり<br>クイズに挑戦
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">⚡</span>
                            正解で +1<br><small>速答なら +2!</small>
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">🃏</span>
                            すきなカードに<br>タップで付与！
                        </div>
                    </div>
                `,
                points: [
                    '制限時間は <span class="adv-tut-em">たっぷり20びょう</span>！あわてず じっくり考えてOKだよ！',
                    '手に入れた ⚡エネルギーを カードにつけると <span class="adv-tut-em-gold">ワザ</span> がうてるようになるよ！'
                ]
            },
            {
                title: '③ 弱点+30ダメージ！＆「先攻1ターン目」の注意',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-red">🔥炎</div>
                        <span class="at-arrow">＞</span>
                        <div class="at-box accent-blue">💧水</div>
                        <span class="at-arrow">＞</span>
                        <div class="at-box accent-gold">⚡雷</div>
                        <span class="at-arrow">＞</span>
                        <div class="at-box accent-red">🔥炎</div>
                    </div>
                    <span class="at-pill green">有利な属性へのワザは ダメージ +30！</span>
                    <span class="at-pill orange">⚠️ 先攻の1ターン目は じゅんびだけ（攻撃は2ターン目から！）</span>
                `,
                points: [
                    'ワザは <span class="adv-tut-em">通常ワザ</span> と <span class="adv-tut-em-gold">強ワザ（特殊効果つき）</span> の2種類があるよ！',
                    'バトル場がピンチなら <span class="adv-tut-em-ok">にげる（交代）</span> で ベンチの元気なカードと いれかえよう！'
                ]
            },
            {
                title: '④ 減らないグッズ（📕📘）＆ 5コンボ 🌟SPワザ！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-red" style="flex:1;">
                            <span class="at-big-ico">📕</span>
                            <b>赤のページ</b><br>ワザ +30ダメ
                        </div>
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">📘</span>
                            <b>青のページ</b><br>HP +50かいふく
                        </div>
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">🌟</span>
                            <b>5コンボ SP</b><br>エネ0で強ワザ！
                        </div>
                    </div>
                    <span class="at-pill green">✨ レプリカだから 1試合各1回つかっても 手持ちのページは減らないよ！</span>
                `,
                points: [
                    '📕と📘を1まいでも持っていれば、試合中に <span class="adv-tut-em-ok">手持ちを減らさず</span> 1回ずつつかえるよ！',
                    '5れんぞく正解でたまる <span class="adv-tut-em-gold">🌟SP</span> を使えば、エネルギー0でも 強ワザがうてるよ！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#pk-player-stars',
                title: '⭐ ★3ポイント先取で勝利！',
                text: 'あいてのカードを倒すと ★が増えるよ（N〜SR＝1pt、SSR・UR＝2pt）。先に3つ集めたほうの勝ち！'
            },
            {
                selector: '#pk-player-active-wrap',
                title: '🃏 バトル場のカード＆ワザ',
                text: '毎ターン クイズで ⚡エネルギーをためて、右のボタンからワザで攻撃しよう！（※先攻1ターン目は準備のみだよ）'
            },
            {
                selector: '#pk-goods-red-btn',
                title: '📕📘 減らないグッズ＆🌟SP',
                text: '📕(+30ダメ) と 📘(HP+50) はレプリカだから手持ちが減らないよ！5コンボの 🌟SP ならエネ0で強ワザOK！'
            },
            {
                selector: '#pk-player-hand-tray',
                title: '✋ 手札からベンチへ出そう',
                text: '手札のカードをタップすると ベンチに出せるよ！ベンチに仲間を並べて ピンチにそなえよう！'
            }
        ]
    },

    craft_survival: {
        badge: '🏕️ クラフト＆ナイト',
        finalCta: '✨ わかった！サバイバル開始！',
        slides: [
            {
                title: '① ☀️昼にじゅんび ⇄ 🌙夜に防衛！めざせ99夜！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">☀️</span>
                            <b>昼フェーズ</b><br>採掘＆建築
                        </div>
                        <span class="at-arrow">⇄</span>
                        <div class="at-box accent-purple" style="flex:1;">
                            <span class="at-big-ico">🌙</span>
                            <b>夜フェーズ</b><br>敵から防衛！
                        </div>
                    </div>
                    <div class="at-row">
                        <span class="at-pill orange">🌕 Day 7 ボス</span>
                        <span class="at-pill red">👹 Day 30 大ボス</span>
                        <span class="at-pill purple">👑 Day 99 伝説！</span>
                    </div>
                `,
                points: [
                    '昼に <span class="adv-tut-em-gold">クイズで素材（🪵木・🪨石・💎魔石）</span> をあつめて 拠点を強くしよう！',
                    '夜は 4ほうからせまる モンスターから <span class="adv-tut-em">中央の🔥本部</span> をまもりぬこう！'
                ]
            },
            {
                title: '② 7×7マスをタップして 要塞＆見張り台をクラフト！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-cs-fort" aria-hidden="true">
                            <span class="at-cs-tile">🧱<small>壁</small></span>
                            <span class="at-cs-tile">⚡<small>トゲ</small></span>
                            <span class="at-cs-tile">🗼<small>見張</small></span>
                            <span class="at-cs-tile">🪵<small>柵</small></span>
                            <span class="at-cs-tile hq">🔥<small>本部</small></span>
                            <span class="at-cs-tile">🔫<small>砲台</small></span>
                            <span class="at-cs-tile">🔥<small>かがり</small></span>
                            <span class="at-cs-tile">🧱<small>壁</small></span>
                            <span class="at-cs-tile">🔧<small>修理</small></span>
                        </div>
                        <div class="at-box accent-green" style="flex:1;">
                            <b>全7種の設備！</b><br>
                            🗼見張り台には<br>
                            <span class="adv-tut-em-gold">所持キャラ4体</span><br>
                            を配置できるよ！
                        </div>
                    </div>
                `,
                points: [
                    'あいているマスをタップして <span class="adv-tut-em-ok">柵・壁・トゲ・見張り台・タレット</span> を建てよう！',
                    '建てた <span class="adv-tut-em-gold">🗼見張り台</span> をもう1回タップすると、じぶんのキャラを 守り役に配置できるよ！'
                ]
            },
            {
                title: '③ 夜はクイズ正解で 一斉こうげき＆🔥焚き火かいふく！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">❓</span>
                            夜クイズ正解
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-orange" style="flex:1.2;">
                            <span class="at-big-ico">💥🔥</span>
                            全員で一斉射撃！<br>＆焚き火ゲージ回復
                        </div>
                    </div>
                    <span class="at-pill gold">☀️ 5コンボで SP「フレアバースト」発動（敵全体ダメ＋凍結＋焚き火全回復）！</span>
                `,
                points: [
                    '<span class="adv-tut-em-warn">🔥焚き火が0</span> になると暗闇で敵がつよくなるよ。クイズに正解して火をたもとう！',
                    '規定数のクイズをのりきると <span class="adv-tut-em-ok">🌅朝（夜明け）</span> になってクリアだよ！'
                ]
            },
            {
                title: '④ 毎朝オートセーブ！毎日少しずつ Day 99 をめざそう！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">🌅💾</span>
                            <b>朝に自動セーブ</b><br>いつでも中断OK！
                        </div>
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">📷🏕️</span>
                            <b>設計図QR共有</b><br>友達の拠点を見学！
                        </div>
                    </div>
                `,
                points: [
                    '1日で 99夜やる必要はないよ！<span class="adv-tut-em-ok">💾セーブして戻る</span> で いつでもつづきから再開できるよ！',
                    '📷QRで 友達のひみつきちを 見学したり 模擬防衛であそぶこともできるよ！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#cs-grid',
                title: '🏕️ 7×7 の ひみつきちボード',
                text: 'まんなかが 🔥本部キャンプ！あいているマスをタップして 🪵柵・🧱壁・🗼見張り台 などをクラフトしよう！'
            },
            {
                selector: '#cs-btn-mine',
                title: '⛏️ まずは「採掘クイズ」で素材あつめ！',
                text: '昼のうちに 3問クイズをといて 木🪵・石🪨・魔石💎 をあつめよう！（1日5回・AP消費）'
            },
            {
                selector: '#cs-btn-start-night',
                title: '🌙 じゅんびできたら「夜をむかえる」',
                text: '建築がおわったら ここをタップ！夜はクイズ正解で 一斉こうげき＆🔥焚き火がかいふくするよ！'
            },
            {
                selector: '#cs-btn-save-back',
                title: '💾 いつでもセーブしてつづきから！',
                text: '朝になるたび 自動セーブされるよ！時間がないときは ここから保存して またあした Day 99 をめざそう！'
            }
        ]
    }
};

// ==========================================
// 永続化ヘルパー（初回のみ自動表示管理）
// ==========================================

function ensureTutorialSeen() {
    gameState.tutorialSeen = normalizeTutorialSeenState(gameState.tutorialSeen);
    return gameState.tutorialSeen;
}

export function hasSeenTutorial(modeId, kind = 'slides') {
    const seen = ensureTutorialSeen();
    return Boolean(seen[modeId] && seen[modeId][kind]);
}

export function markTutorialSeen(modeId, kind = 'slides') {
    const seen = ensureTutorialSeen();
    if (!seen[modeId]) return;
    if (!seen[modeId][kind]) {
        seen[modeId][kind] = true;
        saveGame();
    }
}

export function resetAdventureTutorials(modeId = null) {
    const seen = ensureTutorialSeen();
    if (modeId && seen[modeId]) {
        seen[modeId] = { slides: false, tour: false };
    } else {
        Object.keys(seen).forEach(k => {
            seen[k] = { slides: false, tour: false };
        });
    }
    saveGame();
}

// ==========================================
// Layer 1: 図解ビジュアルスライドモーダル制御
// ==========================================

let _tutDomMounted = false;
let _tutState = null; // { modeId, index, options, resolve, touchStartX }

function ensureTutorialDomMounted() {
    if (_tutDomMounted && document.getElementById('adv-tutorial-overlay')) return;
    const root = document.getElementById('adventure-modes-root') || document.body;

    const overlay = document.createElement('div');
    overlay.id = 'adv-tutorial-overlay';
    overlay.className = 'adv-tut-overlay hidden';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
        <div id="adv-tut-card" class="adv-tut-card">
            <div class="adv-tut-header">
                <span id="adv-tut-mode-pill" class="adv-tut-mode-pill">🎓 あそびかた</span>
                <div class="adv-tut-header-right">
                    <span id="adv-tut-step-chip" class="adv-tut-step-chip">1 / 4</span>
                    <button type="button" id="adv-tut-skip-btn" class="adv-tut-skip-btn">スキップ</button>
                </div>
            </div>

            <div class="adv-tut-body">
                <div id="adv-tut-stage" class="adv-tut-stage"></div>
                <h3 id="adv-tut-slide-title" class="adv-tut-slide-title"></h3>
                <ul id="adv-tut-slide-points" class="adv-tut-slide-points"></ul>
            </div>

            <div class="adv-tut-footer">
                <div id="adv-tut-dots" class="adv-tut-dots"></div>
                <div class="adv-tut-nav-row">
                    <button type="button" id="adv-tut-prev-btn" class="adv-tut-nav-btn adv-tut-btn-prev">◀ もどる</button>
                    <button type="button" id="adv-tut-next-btn" class="adv-tut-nav-btn adv-tut-btn-next">つぎへ ▶</button>
                </div>
                <div class="adv-tut-extra-row">
                    <button type="button" id="adv-tut-spotlight-btn" class="adv-tut-link-btn is-spotlight hidden">🔦 画面を指さしガイド</button>
                    <button type="button" id="adv-tut-textguide-btn" class="adv-tut-link-btn">📖 くわしいテキストガイド</button>
                </div>
            </div>
        </div>
    `;
    root.appendChild(overlay);

    // ボタンイベント
    document.getElementById('adv-tut-skip-btn')?.addEventListener('click', () => {
        playSE('count');
        finishSlideSession('skipped');
    });
    document.getElementById('adv-tut-prev-btn')?.addEventListener('click', () => {
        if (!_tutState || _tutState.index <= 0) return;
        playSE('count');
        _tutState.index--;
        renderCurrentSlide();
    });
    document.getElementById('adv-tut-next-btn')?.addEventListener('click', () => {
        if (!_tutState) return;
        const modeDef = TUTORIAL_MODES[_tutState.modeId];
        if (!modeDef) return;
        if (_tutState.index < modeDef.slides.length - 1) {
            playSE('count');
            _tutState.index++;
            renderCurrentSlide();
        } else {
            playSE('start');
            finishSlideSession('finished');
        }
    });
    document.getElementById('adv-tut-spotlight-btn')?.addEventListener('click', () => {
        if (!_tutState) return;
        playSE('count');
        const { modeId, options } = _tutState;
        finishSlideSession('spotlight');
        if (typeof options.onSpotlight === 'function') {
            options.onSpotlight();
        } else {
            startAdventureSpotlightTour(modeId, { onFinish: options.onClose });
        }
    });
    document.getElementById('adv-tut-textguide-btn')?.addEventListener('click', () => {
        if (!_tutState) return;
        playSE('count');
        const { modeId, options } = _tutState;
        finishSlideSession('textguide');
        if (typeof options.onTextGuide === 'function') {
            options.onTextGuide();
        }
        if (GuideModule && typeof GuideModule.open === 'function') {
            GuideModule.open(modeId);
        }
    });

    // スワイプ対応
    const card = document.getElementById('adv-tut-card');
    card?.addEventListener('touchstart', (e) => {
        if (!_tutState || !e.touches?.length) return;
        _tutState.touchStartX = e.touches[0].clientX;
    }, { passive: true });
    card?.addEventListener('touchend', (e) => {
        if (!_tutState || _tutState.touchStartX === null || !e.changedTouches?.length) return;
        const dx = e.changedTouches[0].clientX - _tutState.touchStartX;
        _tutState.touchStartX = null;
        const modeDef = TUTORIAL_MODES[_tutState.modeId];
        if (!modeDef) return;
        if (dx <= -45 && _tutState.index < modeDef.slides.length - 1) {
            playSE('count');
            _tutState.index++;
            renderCurrentSlide();
        } else if (dx >= 45 && _tutState.index > 0) {
            playSE('count');
            _tutState.index--;
            renderCurrentSlide();
        }
    }, { passive: true });

    // キーボード操作対応
    document.addEventListener('keydown', (e) => {
        if (_tutState) {
            const modeDef = TUTORIAL_MODES[_tutState.modeId];
            if (!modeDef) return;
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                if (_tutState.index < modeDef.slides.length - 1) {
                    _tutState.index++;
                    renderCurrentSlide();
                }
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                if (_tutState.index > 0) {
                    _tutState.index--;
                    renderCurrentSlide();
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                finishSlideSession('skipped');
            }
            return;
        }
        if (_spotState) {
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                advanceSpotlightStep(1);
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                advanceSpotlightStep(-1);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                finishSpotlightSession('skipped');
            }
        }
    });

    _tutDomMounted = true;
}

function renderCurrentSlide() {
    if (!_tutState) return;
    const modeDef = TUTORIAL_MODES[_tutState.modeId];
    if (!modeDef) return;
    const slides = modeDef.slides;
    const idx = Math.max(0, Math.min(slides.length - 1, _tutState.index));
    _tutState.index = idx;
    const slide = slides[idx];

    const pillEl = document.getElementById('adv-tut-mode-pill');
    const stepChip = document.getElementById('adv-tut-step-chip');
    const stageEl = document.getElementById('adv-tut-stage');
    const titleEl = document.getElementById('adv-tut-slide-title');
    const pointsEl = document.getElementById('adv-tut-slide-points');
    const dotsEl = document.getElementById('adv-tut-dots');
    const prevBtn = document.getElementById('adv-tut-prev-btn');
    const nextBtn = document.getElementById('adv-tut-next-btn');
    const spotBtn = document.getElementById('adv-tut-spotlight-btn');

    if (pillEl) {
        pillEl.textContent = modeDef.badge;
        pillEl.className = `adv-tut-mode-pill mode-${_tutState.modeId}`;
    }
    if (stepChip) stepChip.textContent = `${idx + 1} / ${slides.length}`;
    if (stageEl) stageEl.innerHTML = slide.diagramHtml;
    if (titleEl) titleEl.textContent = slide.title;
    if (pointsEl) {
        pointsEl.innerHTML = slide.points.map(pt => `<li>${pt}</li>`).join('');
    }
    if (dotsEl) {
        dotsEl.innerHTML = slides.map((_, i) =>
            `<button type="button" class="adv-tut-dot ${i === idx ? 'active' : ''}" data-slide-idx="${i}" aria-label="スライド${i + 1}"></button>`
        ).join('');
        dotsEl.querySelectorAll('.adv-tut-dot').forEach(dot => {
            dot.addEventListener('click', () => {
                if (!_tutState) return;
                const nextIdx = parseInt(dot.dataset.slideIdx, 10);
                if (!isNaN(nextIdx) && nextIdx !== _tutState.index) {
                    playSE('count');
                    _tutState.index = nextIdx;
                    renderCurrentSlide();
                }
            });
        });
    }

    const isFirst = idx === 0;
    const isLast = idx === slides.length - 1;
    if (prevBtn) prevBtn.disabled = isFirst;
    if (nextBtn) {
        nextBtn.textContent = isLast ? (modeDef.finalCta || '✨ わかった！あそぶ！') : 'つぎへ ▶';
        nextBtn.classList.toggle('is-final', isLast);
    }
    if (spotBtn) {
        spotBtn.classList.toggle('hidden', !Boolean(_tutState.options?.allowSpotlight));
    }
}

function finishSlideSession(reason = 'skipped', silent = false) {
    const state = _tutState;
    _tutState = null;
    document.getElementById('adv-tutorial-overlay')?.classList.add('hidden');
    if (!state) return;

    const { modeId, options, resolve } = state;
    if (!silent && options.markSeenOnClose !== false) {
        markTutorialSeen(modeId, 'slides');
    }

    if (!silent && reason === 'finished' && typeof options.onFinish === 'function') {
        options.onFinish();
    }
    // spotlight / textguide へ遷移する場合は onClose(バトル再開など)を即座には呼ばない
    if (!silent && (reason === 'finished' || reason === 'skipped') && typeof options.onClose === 'function') {
        options.onClose(reason);
    }
    if (typeof resolve === 'function') {
        resolve(reason);
    }
}

export function openAdventureTutorial(modeId, options = {}) {
    if (!TUTORIAL_MODES[modeId]) return Promise.resolve('invalid');
    ensureTutorialDomMounted();
    stopAdventureSpotlightTour(true);

    if (_tutState) {
        finishSlideSession('replaced', true);
    }

    return new Promise((resolve) => {
        _tutState = {
            modeId,
            index: 0,
            options: options || {},
            resolve,
            touchStartX: null
        };
        renderCurrentSlide();
        document.getElementById('adv-tutorial-overlay')?.classList.remove('hidden');
    });
}

export function closeAdventureTutorial() {
    if (_tutState) {
        finishSlideSession('skipped');
    } else {
        document.getElementById('adv-tutorial-overlay')?.classList.add('hidden');
    }
}

export function maybeShowFirstTimeTutorial(modeId, options = {}) {
    if (!TUTORIAL_MODES[modeId]) return Promise.resolve(false);
    if (hasSeenTutorial(modeId, 'slides')) {
        return Promise.resolve(false);
    }
    return openAdventureTutorial(modeId, { ...options, markSeenOnClose: true });
}

// ==========================================
// Layer 2: 実画面スポットライト・コーチツアー制御
// ==========================================

let _spotDomMounted = false;
let _spotState = null; // { modeId, steps, index, options, resolve, resizeHandler }

function ensureSpotlightDomMounted() {
    if (_spotDomMounted && document.getElementById('adv-spotlight-overlay')) return;
    const root = document.getElementById('adventure-modes-root') || document.body;

    const overlay = document.createElement('div');
    overlay.id = 'adv-spotlight-overlay';
    overlay.className = 'adv-spot-overlay hidden';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
        <div id="adv-spot-fallback-bg" class="adv-spot-backdrop-fallback hidden"></div>
        <div id="adv-spot-cutout" class="adv-spot-cutout"></div>
        <div id="adv-spot-bubble" class="adv-spot-bubble">
            <div class="adv-spot-head">
                <span id="adv-spot-step-badge" class="adv-spot-step-badge">🧚 ガイド 1 / 4</span>
                <button type="button" id="adv-spot-skip-btn" class="adv-spot-skip-btn">スキップ</button>
            </div>
            <h4 id="adv-spot-title" class="adv-spot-title"></h4>
            <p id="adv-spot-text" class="adv-spot-text"></p>
            <div class="adv-spot-actions">
                <button type="button" id="adv-spot-prev-btn" class="adv-spot-btn adv-spot-btn-prev">◀ もどる</button>
                <button type="button" id="adv-spot-next-btn" class="adv-spot-btn adv-spot-btn-next">つぎへ ▶</button>
            </div>
        </div>
    `;
    root.appendChild(overlay);

    document.getElementById('adv-spot-skip-btn')?.addEventListener('click', () => {
        playSE('count');
        finishSpotlightSession('skipped');
    });
    document.getElementById('adv-spot-prev-btn')?.addEventListener('click', () => {
        playSE('count');
        advanceSpotlightStep(-1);
    });
    document.getElementById('adv-spot-next-btn')?.addEventListener('click', () => {
        advanceSpotlightStep(1);
    });

    _spotDomMounted = true;
}

function getVisibleTargetRect(selector) {
    if (!selector) return null;
    const el = document.querySelector(selector);
    if (!el) return null;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
        return null;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return null;
    return { el, rect };
}

function positionSpotlightCurrentStep() {
    if (!_spotState) return;
    const { steps, index } = _spotState;
    const step = steps[index];
    if (!step) return;

    const cutout = document.getElementById('adv-spot-cutout');
    const fallbackBg = document.getElementById('adv-spot-fallback-bg');
    const bubble = document.getElementById('adv-spot-bubble');
    const stepBadge = document.getElementById('adv-spot-step-badge');
    const titleEl = document.getElementById('adv-spot-title');
    const textEl = document.getElementById('adv-spot-text');
    const prevBtn = document.getElementById('adv-spot-prev-btn');
    const nextBtn = document.getElementById('adv-spot-next-btn');

    if (stepBadge) stepBadge.textContent = `🧚 画面ガイド ${index + 1} / ${steps.length}`;
    if (titleEl) titleEl.textContent = step.title;
    if (textEl) textEl.textContent = step.text;

    const isLast = index >= steps.length - 1;
    if (prevBtn) prevBtn.disabled = index <= 0;
    if (nextBtn) {
        nextBtn.textContent = isLast ? (_spotState.options?.finalLabel || '🎮 さあ、はじめよう！') : 'つぎへ ▶';
        nextBtn.classList.toggle('is-final', isLast);
    }

    const found = getVisibleTargetRect(step.selector);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;

    if (!found) {
        cutout?.classList.add('hidden');
        fallbackBg?.classList.remove('hidden');
        if (bubble) {
            const bRect = bubble.getBoundingClientRect();
            const bW = bRect.width || Math.min(336, vw - 20);
            const bH = bRect.height || 170;
            bubble.style.left = `${Math.max(margin, Math.round((vw - bW) / 2))}px`;
            bubble.style.top = `${Math.max(margin, Math.round((vh - bH) / 2))}px`;
        }
        return;
    }

    // ターゲットが画面外（スクロール領域内など）にある場合はスクロールして中央に収める
    const initialRect = found.rect;
    if (initialRect.top < 20 || initialRect.bottom > vh - 20) {
        try {
            found.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        } catch (e) {
            try { found.el.scrollIntoView(true); } catch (e2) {}
        }
    }

    const rect = found.el.getBoundingClientRect();
    const pad = 6;
    const cutLeft = Math.max(4, rect.left - pad);
    const cutTop = Math.max(4, rect.top - pad);
    const cutWidth = Math.min(vw - cutLeft - 4, rect.width + pad * 2);
    const cutHeight = Math.min(vh - cutTop - 4, rect.height + pad * 2);

    fallbackBg?.classList.add('hidden');
    if (cutout) {
        cutout.classList.remove('hidden');
        cutout.style.left = `${Math.round(cutLeft)}px`;
        cutout.style.top = `${Math.round(cutTop)}px`;
        cutout.style.width = `${Math.max(24, Math.round(cutWidth))}px`;
        cutout.style.height = `${Math.max(24, Math.round(cutHeight))}px`;
    }

    if (bubble) {
        const bRect = bubble.getBoundingClientRect();
        const bW = bRect.width || Math.min(336, vw - 20);
        const bH = bRect.height || 175;
        const spaceBelow = vh - (cutTop + cutHeight) - margin;
        const spaceAbove = cutTop - margin;

        let topPos;
        if (spaceBelow >= bH + 10) {
            topPos = cutTop + cutHeight + 10;
        } else if (spaceAbove >= bH + 10) {
            topPos = cutTop - bH - 10;
        } else if (spaceBelow >= spaceAbove) {
            topPos = vh - bH - margin;
        } else {
            topPos = margin;
        }

        const centerLeft = cutLeft + cutWidth / 2 - bW / 2;
        const leftPos = Math.max(margin, Math.min(vw - bW - margin, centerLeft));
        const clampedTop = Math.max(margin, Math.min(vh - bH - margin, topPos));

        bubble.style.left = `${Math.round(leftPos)}px`;
        bubble.style.top = `${Math.round(clampedTop)}px`;
    }
}

function advanceSpotlightStep(delta) {
    if (!_spotState) return;
    const nextIdx = _spotState.index + delta;
    if (nextIdx < 0) return;
    if (nextIdx >= _spotState.steps.length) {
        playSE('start');
        finishSpotlightSession('finished');
        return;
    }
    playSE('count');
    _spotState.index = nextIdx;
    positionSpotlightCurrentStep();
}

function finishSpotlightSession(reason = 'finished', silent = false) {
    const state = _spotState;
    _spotState = null;
    document.getElementById('adv-spotlight-overlay')?.classList.add('hidden');
    if (!state) return;

    if (state.resizeHandler) {
        window.removeEventListener('resize', state.resizeHandler);
    }

    const { modeId, options, resolve } = state;
    if (!silent && options.markSeenOnClose !== false) {
        markTutorialSeen(modeId, 'tour');
    }
    if (!silent && typeof options.onFinish === 'function') {
        options.onFinish(reason);
    }
    if (typeof resolve === 'function') {
        resolve(reason);
    }
}

export function startAdventureSpotlightTour(modeId, options = {}) {
    const modeDef = TUTORIAL_MODES[modeId];
    if (!modeDef || !Array.isArray(modeDef.spotlight) || modeDef.spotlight.length === 0) {
        if (typeof options.onFinish === 'function') options.onFinish('empty');
        return Promise.resolve('empty');
    }

    ensureSpotlightDomMounted();
    if (_spotState) {
        finishSpotlightSession('replaced', true);
    }

    // 実際に表示されているステップを優先抽出（すべて不可視なら全ステップフォールバック）
    const visibleSteps = modeDef.spotlight.filter(s => Boolean(getVisibleTargetRect(s.selector)));
    const activeSteps = visibleSteps.length > 0 ? visibleSteps : modeDef.spotlight;

    return new Promise((resolve) => {
        const resizeHandler = () => positionSpotlightCurrentStep();
        window.addEventListener('resize', resizeHandler);

        _spotState = {
            modeId,
            steps: activeSteps,
            index: 0,
            options: options || {},
            resolve,
            resizeHandler
        };

        document.getElementById('adv-spotlight-overlay')?.classList.remove('hidden');
        positionSpotlightCurrentStep();
        // 初回レイアウト確定後に1フレーム再計測してズレを防止
        requestAnimationFrame(() => positionSpotlightCurrentStep());
    });
}

export function stopAdventureSpotlightTour(silent = false) {
    if (_spotState) {
        finishSpotlightSession('stopped', silent);
    } else {
        document.getElementById('adv-spotlight-overlay')?.classList.add('hidden');
    }
}

export function maybeRunFirstTimeSpotlight(modeId, options = {}) {
    if (!TUTORIAL_MODES[modeId]) return Promise.resolve(false);
    if (hasSeenTutorial(modeId, 'tour')) {
        return Promise.resolve(false);
    }
    return startAdventureSpotlightTour(modeId, { ...options, markSeenOnClose: true });
}

export function closeAllAdventureTutorials() {
    if (_tutState) finishSlideSession('closed', true);
    else document.getElementById('adv-tutorial-overlay')?.classList.add('hidden');

    if (_spotState) finishSpotlightSession('closed', true);
    else document.getElementById('adv-spotlight-overlay')?.classList.add('hidden');
}

export const AdventureTutorial = {
    open: openAdventureTutorial,
    close: closeAdventureTutorial,
    maybeShowFirstTimeTutorial,
    startSpotlight: startAdventureSpotlightTour,
    stopSpotlight: stopAdventureSpotlightTour,
    maybeRunFirstTimeSpotlight,
    hasSeen: hasSeenTutorial,
    markSeen: markTutorialSeen,
    reset: resetAdventureTutorials,
    closeAll: closeAllAdventureTutorials
};
