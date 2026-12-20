// ==========================================
// js/adventure-tutorial.js
// 新規5アドベンチャーモード共通 2層チュートリアルエンジン（小学3年生向けやさしい表記）
// Layer 1: 図解ビジュアルスライドモーダル（各モード4枚・全20図解）
// Layer 2: 実画面スポットライト・コーチツアー（各モード4ステップ）
// ==========================================

import { gameState, saveGame, normalizeTutorialSeenState } from './state.js?v=13.4.3';
import { playSE } from './utils.js?v=13.4.3';
import { GuideModule } from './ui-manager.js?v=13.4.3';

// ==========================================
// モード別 チュートリアルコンテンツ定義（小学3年生にわかる漢字＋やさしい表現）
// ==========================================

const TUTORIAL_MODES = {
    paint: {
        badge: '🎨 ペイントクエスト',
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
                            <div style="margin-top:5px;"><span class="at-pill gold">⏱ 60〜90秒</span></div>
                        </div>
                    </div>
                `,
                points: [
                    'きみは <span class="adv-tut-em">青いインク（●）</span>、あいては <span class="adv-tut-em-warn">オレンジ（▲）</span> だよ！',
                    'じかんが おわったとき、<span class="adv-tut-em-gold">ぬったマスが多い チーム</span> の勝ち！'
                ]
            },
            {
                title: '② はやく せいかいするほど たくさんぬれる！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">⚡</span>
                            <b>はやい！</b><br>
                            <span class="adv-tut-em-gold">9マス</span> ぬれる！
                        </div>
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">✨</span>
                            <b>ふつう</b><br>
                            <span class="adv-tut-em">5マス</span> ぬれる！
                        </div>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">👍</span>
                            <b>ゆっくり</b><br>
                            <span class="adv-tut-em-ok">3マス</span> ぬれる！
                        </div>
                    </div>
                `,
                points: [
                    'クイズに せいかいすると <span class="adv-tut-em">インクが とんでいく</span> よ！',
                    'まちがえても だいじょうぶ。どんどん といて ぬりかえそう！'
                ]
            },
            {
                title: '③ 3人でブキチェンジ＆マスをおして ねらいうち！',
                diagramHtml: `
                    <div class="at-pt-weapons">
                        <div class="at-box accent-red">🔥 <b>ボム</b><br>まわり 3×3を ドカン！</div>
                        <div class="at-box accent-blue">💧 <b>レーザー</b><br>たて・よこ 1れつ！</div>
                        <div class="at-box accent-gold">⚡ <b>まきちらし</b><br>十じ＋じどうで ぬる！</div>
                        <div class="at-box accent-purple">✨ <b>スター</b><br>星のかたち 9マス！</div>
                    </div>
                    <span class="at-pill gold">🎯 マスをおすと そこを ねらえるよ！</span>
                `,
                points: [
                    '下の3人を おすと <span class="adv-tut-em">いつでも ブキを かえられる</span> よ！',
                    'すきなマスを おすと <span class="adv-tut-em-gold">🎯マーク</span> がついて そこをねらえるよ！'
                ]
            },
            {
                title: '④ 5回つづけて せいかいで メガボム！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold">
                            <span class="at-big-ico">🔥</span>
                            5回つづけて<br>せいかい
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-purple">
                            <span class="at-big-ico">💥</span>
                            <b>メガボム！</b><br>15マス いっきぬり！
                        </div>
                    </div>
                    <span class="at-pill red">⏱ のこり15秒〜 ぬれるマスが もっとふえるよ！</span>
                `,
                points: [
                    '5回つづけて せいかいすると <span class="adv-tut-em-gold">💥メガボム</span> が光るよ！おして 大ぎゃくてん！',
                    'のこり15秒は ぬれるマスが ふえるから さいごまで がんばろう！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#pt-board-grid',
                title: '🎨 じんとりボード',
                text: '青いマス（●）を たくさん ぬったほうが勝ち！すきなマスをおすと 🎯ねらいうち もできるよ！'
            },
            {
                selector: '#pt-choices-grid',
                title: '❓ クイズにこたえよう！',
                text: 'クイズに せいかいすると インクがとぶよ！はやく こたえるほど たくさん（いちばん多いと9マス！）ぬれるよ！'
            },
            {
                selector: '#pt-member-0',
                title: '👥 3人でブキをかえよう',
                text: '下の3人をおすと、🔥ボムや 💧レーザーなど ぬりかたを いつでも かえられるよ！'
            },
            {
                selector: '#pt-sp-btn',
                title: '💥 5回せいかいで メガボム！',
                text: '5回つづけて せいかいすると 光るよ！おすと 15マスを いっきに ぬりかえせるよ！'
            }
        ]
    },

    defense: {
        badge: '🏰 キャッスルクエスト',
        finalCta: '✨ わかった！あそぶ！',
        slides: [
            {
                title: '① 味方をだして てきのおしろを たおそう！',
                diagramHtml: `
                    <div class="at-td-lane" aria-hidden="true">
                        <div class="at-td-castle">
                            <span style="font-size:1.5rem;">🏰</span>
                            <span>じぶんのおしろ</span>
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
                            <span>てきのおしろ</span>
                        </div>
                    </div>
                    <span class="at-pill green">🏆 右の「てきのおしろ」のHPを 0 にしたら 勝ち！</span>
                `,
                points: [
                    '左の <span class="adv-tut-em">じぶんのおしろ</span> を守りながら、右の <span class="adv-tut-em-warn">てきのおしろ</span> を こうげきしよう！',
                    'ぜんぶで 10ステージ！どこまで いけるか ためす <span class="adv-tut-em-gold">♾️エンドレス</span> もあるよ！'
                ]
            },
            {
                title: '② クイズせいかい ➔ ENため ➔ キャラをおして だそう！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">❓</span>
                            クイズ<br>せいかい
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">⚡</span>
                            ENがたまる<br><small>はやいと +30</small>
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">👆</span>
                            光るキャラを<br>おして だす！
                        </div>
                    </div>
                `,
                points: [
                    'クイズに せいかいすると <span class="adv-tut-em-gold">⚡EN（エネルギー）</span> が たまるよ！',
                    'ENがたまって <span class="adv-tut-em-ok">光ったキャラのボタン</span> を おすと 味方が とびだすよ！'
                ]
            },
            {
                title: '③ やすい N・R キャラを まもりやくに しよう！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">🛡️</span>
                            <b>N・R (20〜30EN)</b><br>すぐだせる まもりやく！
                        </div>
                        <span class="at-arrow">＋</span>
                        <div class="at-box accent-purple" style="flex:1;">
                            <span class="at-big-ico">⚔️</span>
                            <b>SR〜UR (40〜60EN)</b><br>うしろから 大ダメージ！
                        </div>
                    </div>
                    <div class="at-row">
                        <span class="at-pill red">🔥ちかくで強い</span>
                        <span class="at-pill blue">💧とおく・おそく</span>
                        <span class="at-pill gold">⚡まとめてこうげき</span>
                        <span class="at-pill purple">✨みんなを強く</span>
                    </div>
                `,
                points: [
                    'さいしょは <span class="adv-tut-em-ok">すぐだせる N・R キャラ</span> で てきを とめよう！',
                    'まよったら <span class="adv-tut-em">✨自動編成（おまかせ）</span> ボタンで 6人を すぐに えらべるよ！'
                ]
            },
            {
                title: '④ 5回つづけて せいかいで「おしろキャノン」！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold">
                            <span class="at-big-ico">🔥</span>
                            5回つづけて<br>せいかい
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-red">
                            <span class="at-big-ico">🏰💥</span>
                            <b>おしろキャノン！</b><br>てきを いっきに ふきとばす！
                        </div>
                    </div>
                    <span class="at-pill blue">💡 まけても とちゅうでやめても けいけんち(XP)が もらえるよ！</span>
                `,
                points: [
                    'リーダーの タイプによって キャノンの はたらきが かわるよ！',
                    'ピンチのときは 右の <span class="adv-tut-em-gold">🏰キャノンボタン</span> を おして 大ぎゃくてんしよう！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#td-canvas',
                title: '⚔️ ここが たたかうばしょ！',
                text: '左が じぶんのおしろ🏰、右が てきのおしろ🏯だよ。味方をどんどん出して、右のおしろのHPを 0にしよう！'
            },
            {
                selector: '#td-choices-grid',
                title: '❓ クイズにこたえて EN をためよう',
                text: 'クイズに せいかいすると ⚡EN がふえるよ！はやく こたえるほど たくさん（+30EN）たまるよ！'
            },
            {
                selector: '#td-deploy-bar',
                title: '👆 光ったキャラをおして だそう！',
                text: 'ENがたまって 光っているボタンをおすと 味方がでてくるよ！まずは やすい N・R キャラから だしてみよう！'
            },
            {
                selector: '#td-cannon-btn',
                title: '🏰 ひっさつ！おしろキャノン',
                text: '5回つづけて せいかいすると たまるよ！光ったら ここをおして つよいビームを うとう！'
            }
        ]
    },

    tycoon: {
        badge: '🏠 ルームクエスト',
        finalCta: '✨ わかった！きちを見る！',
        slides: [
            {
                title: '① 勉強するほど 育つ「ひみつきち」！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-red" style="flex:1;">
                            <span class="at-big-ico">💤❌</span>
                            じかんがたつだけでは<br>ふえないよ
                        </div>
                        <div class="at-box accent-green" style="flex:1.2;">
                            <span class="at-big-ico">📚⭕</span>
                            <b>クイズ1問 せいかいで</b><br><span class="adv-tut-em-gold">🪙BC（コイン）ゲット！</span>
                        </div>
                    </div>
                `,
                points: [
                    'すきな文ぼうぐキャラを へやに かざって <span class="adv-tut-em-gold">ひみつきち</span> をつくろう！',
                    'キャラを たくさん かざるほど <span class="adv-tut-em">クイズ1問でもらえる コイン(BC)</span> が ふえるよ！'
                ]
            },
            {
                title: '② ほかのクエストで 勉強したぶんも たまるよ！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">⚔️</span>
                            ほかのクエストで<br>勉強する
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">📦</span>
                            <b>コインばこに</b><br>じどうでたまる
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">💰</span>
                            きちを開いて<br>まとめてゲット！
                        </div>
                    </div>
                `,
                points: [
                    'いつものクエストや 計算・じんとりで せいかいしたぶんも <span class="adv-tut-em-gold">📦コインばこ（貯蔵庫）</span> に たまるよ！',
                    'ひみつきちを 開いたら <span class="adv-tut-em-ok">💰まとめて収穫</span> を おして いっきに もらおう！'
                ]
            },
            {
                title: '③ 👑おし台座 ＆ ⚡フィーバー学習で いっきに5倍！',
                diagramHtml: `
                    <div class="at-ty-room">
                        <div class="at-box accent-gold">👑 <b>おし台座</b><br>コイン 2倍！</div>
                        <div class="at-box accent-red">🔥 <b>おなじタイプ</b><br>ならべるとアップ！</div>
                    </div>
                    <span class="at-pill purple">⚡「フィーバー学習(5問)」は つづけてせいかいで 5倍コイン！</span>
                `,
                points: [
                    '左上の <span class="adv-tut-em-gold">👑おし台座</span> には いちばん強いキャラを おくのが おすすめ！',
                    'まよったら <span class="adv-tut-em">✨おまかせ配置</span> をおすだけで じどうで うまく ならべてくれるよ！'
                ]
            },
            {
                title: '④ コインで へやをひろく！かいとうが出ても あんしん！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">🔨</span>
                            へやをひろく<br><small>きせかえもOK</small>
                        </div>
                        <div class="at-box accent-purple" style="flex:1;">
                            <span class="at-big-ico">📕📘</span>
                            ページこうかん<br><small>XPはへらない</small>
                        </div>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">🕵️🎁</span>
                            かいとうチャンス<br><small>まけてもへらない</small>
                        </div>
                    </div>
                `,
                points: [
                    'ためたコイン(BC)は <span class="adv-tut-em">へやをひろくする・きせかえ・📕📘ページこうかん</span> に つかえるよ！',
                    'ときどき来る <span class="adv-tut-em-ok">🕵️かいとう</span> に まけても、コインやキャラは 1つも へらないから あんしんだよ！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#ty-stored-card',
                title: '📦 クイズでたまる コインばこ',
                text: 'じかんがたつだけでは ふえないよ！ほかのクエストで クイズにせいかいしたぶんも ここにたまるよ！'
            },
            {
                selector: '#ty-grid',
                title: '👑 キャラを かざろう！',
                text: 'あいているマスをおして キャラをおこう！左上の 👑おし台座 はコイン2倍！上の「✨おまかせ配置」もべんりだよ！'
            },
            {
                selector: '#ty-dock-fever',
                title: '⚡ フィーバー学習（5問）',
                text: 'いますぐ コインをためたいときは ここ！5問つづけて せいかいすると 5倍のコインが もらえるよ！'
            },
            {
                selector: '#ty-dock-upgrade',
                title: '🔨 へやをひろく＆ページこうかん',
                text: 'ためたコインで へやをひろくしたり きせかえたり、となりの 📖ページ交換所 で 📕📘をもらおう！'
            }
        ]
    },

    pocket: {
        badge: '🃏 カードクエスト',
        finalCta: '✨ わかった！あそぶ！',
        slides: [
            {
                title: '① ★を 3つ さきに あつめたほうが 勝ち！',
                diagramHtml: `
                    <div class="at-pk-board" aria-hidden="true">
                        <div class="at-pk-slot-row">
                            <span class="at-pk-card">あいてバトル場</span>
                            <span class="at-pill gold">★★★ 3つで勝ち！</span>
                        </div>
                        <div class="at-pk-slot-row">
                            <span class="at-pk-card active-card">🃏 じぶんバトル場 (1まい)</span>
                        </div>
                        <div class="at-pk-slot-row">
                            <span class="at-pk-card">ベンチ1</span>
                            <span class="at-pk-card">ベンチ2</span>
                            <span class="at-pk-card">ベンチ3</span>
                        </div>
                    </div>
                    <span class="at-pill purple">N〜SRをたおす＝★1つ ／ 強いSSR・UR＝★2つ！</span>
                `,
                points: [
                    '6まいのカードで じゅんばんに たたかう <span class="adv-tut-em">カードバトル</span> だよ！',
                    'あいてのカードを たおして <span class="adv-tut-em-gold">さきに ★を3つ</span> あつめたほうが 勝ち！'
                ]
            },
            {
                title: '② 20秒クイズで ⚡エネルギーを つけよう！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">⏰</span>
                            20秒 ゆっくり<br>クイズに挑戦
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">⚡</span>
                            せいかいで +1<br><small>はやいと +2!</small>
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">🃏</span>
                            すきなカードに<br>おして つける！
                        </div>
                    </div>
                `,
                points: [
                    '考える時間は <span class="adv-tut-em">たっぷり20秒</span>！あわてず ゆっくり 考えて だいじょうぶだよ！',
                    '手に入れた ⚡エネルギーを カードにつけると <span class="adv-tut-em-gold">わざ</span> が つかえるようになるよ！'
                ]
            },
            {
                title: '③ じゃくてん +30ダメ！1かいめの ちゅうい',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-red">🔥ほのお</div>
                        <span class="at-arrow">＞</span>
                        <div class="at-box accent-blue">💧みず</div>
                        <span class="at-arrow">＞</span>
                        <div class="at-box accent-gold">⚡かみなり</div>
                        <span class="at-arrow">＞</span>
                        <div class="at-box accent-red">🔥ほのお</div>
                    </div>
                    <span class="at-pill green">強いタイプで うつと ダメージ +30！</span>
                    <span class="at-pill orange">⚠️ さきにうごく1かいめは じゅんびだけ（こうげきできないよ）</span>
                `,
                points: [
                    'わざは <span class="adv-tut-em">ふつうのわざ</span> と <span class="adv-tut-em-gold">つよいわざ</span> の 2つがあるよ！',
                    'ピンチになったら <span class="adv-tut-em-ok">にげる（こうたい）</span> で ベンチの元気なカードと かえよう！'
                ]
            },
            {
                title: '④ へらないグッズ（📕📘）＆ 5回せいかい 🌟SP！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-red" style="flex:1;">
                            <span class="at-big-ico">📕</span>
                            <b>赤のページ</b><br>こうげき +30
                        </div>
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">📘</span>
                            <b>青のページ</b><br>HP +50 かいふく
                        </div>
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">🌟</span>
                            <b>5回せいかいSP</b><br>エネ0で つよいわざ！
                        </div>
                    </div>
                    <span class="at-pill green">✨ 1しあいに1回ずつ つかっても、もちもののページは へらないよ！</span>
                `,
                points: [
                    '📕や📘を 1まいでも 持っていれば、<span class="adv-tut-em-ok">もちものを へらさず</span> 1回ずつ つかえるよ！',
                    '5回つづけて せいかいして たまる <span class="adv-tut-em-gold">🌟SP</span> なら、エネルギー0でも つよいわざが うてるよ！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#pk-player-stars',
                title: '⭐ ★を3つ さきにあつめよう！',
                text: 'あいてのカードを たおすと ★がふえるよ（N〜SRは1つ、SSR・URは2つ）。さきに3つとったら 勝ち！'
            },
            {
                selector: '#pk-player-active-wrap',
                title: '🃏 バトル場のカード＆わざ',
                text: 'じぶんの番に クイズで ⚡エネルギーを つけて、右のボタンから わざをうとう！（※さきにうごく1かいめは こうげきできないよ）'
            },
            {
                selector: '#pk-goods-red-btn',
                title: '📕📘 へらないグッズ ＆ 🌟SP',
                text: '📕(+30ダメ) と 📘(HP+50) は つかっても もちものがへらないよ！5回せいかいの 🌟SP は エネ0でつよいわざ！'
            },
            {
                selector: '#pk-player-hand-tray',
                title: '✋ 手ふだから ベンチにだそう',
                text: '手ふだのカードをおすと ベンチにだせるよ！ベンチにも 仲間をならべて ピンチに そなえよう！'
            }
        ]
    },

    craft_survival: {
        badge: '🏕️ クラフトクエスト',
        finalCta: '✨ わかった！あそぶ！',
        slides: [
            {
                title: '① ☀️昼にじゅんび ⇄ 🌙夜に守る！めざせ99夜！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">☀️</span>
                            <b>昼</b><br>ざいりょう集め＆<br>おうち作り
                        </div>
                        <span class="at-arrow">⇄</span>
                        <div class="at-box accent-purple" style="flex:1;">
                            <span class="at-big-ico">🌙</span>
                            <b>夜</b><br>てきから<br>おうちを守る！
                        </div>
                    </div>
                    <div class="at-row">
                        <span class="at-pill orange">🌕 7日目ボス</span>
                        <span class="at-pill red">👹 30日目大ボス</span>
                        <span class="at-pill purple">👑 99日目クリア！</span>
                    </div>
                `,
                points: [
                    '昼に <span class="adv-tut-em-gold">クイズで 🪵木・🪨石・💎ま石</span> を集めて、じぶんの きちを 強くしよう！',
                    '夜は 4ほうから くる てきから <span class="adv-tut-em">まんなかの 🔥おうち（本部）</span> を守りぬこう！'
                ]
            },
            {
                title: '② 7×7のマスをおして かべ・見はり台を つくろう！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-cs-fort" aria-hidden="true">
                            <span class="at-cs-tile">🧱<small>かべ</small></span>
                            <span class="at-cs-tile">⚡<small>トゲ</small></span>
                            <span class="at-cs-tile">🗼<small>見はり</small></span>
                            <span class="at-cs-tile">🪵<small>さく</small></span>
                            <span class="at-cs-tile hq">🔥<small>おうち</small></span>
                            <span class="at-cs-tile">🔫<small>ほう台</small></span>
                            <span class="at-cs-tile">🔥<small>かがり</small></span>
                            <span class="at-cs-tile">🧱<small>かべ</small></span>
                            <span class="at-cs-tile">🔧<small>なおす</small></span>
                        </div>
                        <div class="at-box accent-green" style="flex:1;">
                            <b>ぜんぶで7しゅるい！</b><br>
                            🗼見はり台には<br>
                            <span class="adv-tut-em-gold">じぶんのキャラ4人</span><br>
                            を おけるよ！
                        </div>
                    </div>
                `,
                points: [
                    'あいているマスをおして <span class="adv-tut-em-ok">さく・かべ・トゲ・見はり台・ほう台</span> を たてよう！',
                    'たてた <span class="adv-tut-em-gold">🗼見はり台</span> を もう1回おすと、じぶんのキャラを 守りやくに おけるよ！'
                ]
            },
            {
                title: '③ 夜はクイズせいかいで みんなで こうげき＆🔥火をまもる！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">❓</span>
                            夜のクイズに<br>せいかい
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-orange" style="flex:1.2;">
                            <span class="at-big-ico">💥🔥</span>
                            みんなで いっきに こうげき！<br>＆たき火が かいふく
                        </div>
                    </div>
                    <span class="at-pill gold">☀️ 5回つづけて せいかいで「フレアバースト」（てきぜんいんダメ＋火まんたん）！</span>
                `,
                points: [
                    '<span class="adv-tut-em-warn">🔥たき火が 0</span> になると くらくなって てきが 強くなるよ。せいかいして 火をまもろう！',
                    'きまった 数の クイズを のりきると <span class="adv-tut-em-ok">🌅朝</span> になって 1夜クリアだよ！'
                ]
            },
            {
                title: '④ 毎朝 じどうでセーブ！少しずつ 99夜をめざそう！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">🌅💾</span>
                            <b>朝にじどうセーブ</b><br>いつでもやめられる！
                        </div>
                        <div class="at-box accent-blue" style="flex:1;">
                            <span class="at-big-ico">📷🏕️</span>
                            <b>QRコード</b><br>ともだちの きちを見る！
                        </div>
                    </div>
                `,
                points: [
                    '1日で ぜんぶ やらなくて いいよ！<span class="adv-tut-em-ok">💾セーブして戻る</span> で いつでも つづきから あそべるよ！',
                    '📷QRコードで ともだちの ひみつきちを 見たり、あそんだり することも できるよ！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#cs-grid',
                title: '🏕️ 7×7 の ひみつきち',
                text: 'まんなかが じぶんの 🔥おうち！あいているマスをおして 🪵さく・🧱かべ・🗼見はり台 をつくろう！'
            },
            {
                selector: '#cs-btn-mine',
                title: '⛏️ まずは クイズで ざいりょう集め！',
                text: '昼のうちに 3問クイズをといて 木🪵・石🪨・ま石💎 を集めよう！（1日5回まで できるよ）'
            },
            {
                selector: '#cs-btn-start-night',
                title: '🌙 じゅんびできたら「夜をむかえる」',
                text: 'たてものを作ったら ここをおそう！夜はクイズせいかいで みんなでこうげき＆🔥たき火が かいふくするよ！'
            },
            {
                selector: '#cs-btn-save-back',
                title: '💾 いつでもセーブして つづきから！',
                text: '朝になるたびに じどうでセーブされるよ！時間がないときは ここからセーブして またあした あそぼう！'
            }
        ]
    },
    maze: {
        badge: '🗺️ めいろクエスト',
        finalCta: '✨ わかった！めいろへ出発！',
        slides: [
            {
                title: '① 🗝️ カギを ぜんぶ集めて 🏁 ゴールへ！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold" style="flex:1;">
                            <span class="at-big-ico">🗝️</span>
                            <b>カギ宝箱</b><br>2問せいかいでGET！
                        </div>
                        <span class="at-arrow">➔</span>
                        <div class="at-box accent-green" style="flex:1;">
                            <span class="at-big-ico">🏁</span>
                            <b>ゴール試練</b><br>さいごのクイズ突破！
                        </div>
                    </div>
                `,
                points: [
                    'めいろの奥にある <span class="adv-tut-em-gold">🗝️カギ宝箱</span> を ぜんぶ見つけて 🏁ゴールをめざそう！',
                    '学年・教科・単元を じゆうにえらべるから、テスト前のふくしゅうにも ピッタリだよ！'
                ]
            },
            {
                title: '② とびら・石碑・番人を クイズで とっぱ！',
                diagramHtml: `
                    <div class="at-pt-weapons">
                        <div class="at-box accent-blue">🔒 <b>クイズ扉</b><br>ちかみち開通！</div>
                        <div class="at-box accent-purple">📘 <b>学びの石碑</b><br>ボーナスXP＆補給</div>
                        <div class="at-box accent-green">🎁 <b>お宝</b><br>アイテム＆XP</div>
                        <div class="at-box accent-red">👾 <b>番人</b><br>キャラとバトル＆仲間GET！</div>
                    </div>
                `,
                points: [
                    '番人にぶつかると <span class="adv-tut-em-warn">探索クエストと同じキャラバトル</span> がはじまるよ！勝つと仲間になることも！',
                    'まちがえても 迷路はやり直しにならない <span class="adv-tut-em-ok">あんしん設計</span>！なんどでもチャレンジしよう！'
                ]
            },
            {
                title: '③ アイテム＆「📝 勉強で補給」が超べんり！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-red" style="flex:1;"><span class="at-big-ico">💣</span><b>壁ブレイカー</b><br>かべを1マス破壊</div>
                        <div class="at-box accent-gold" style="flex:1;"><span class="at-big-ico">🧭</span><b>コンパス</b><br>道すじが光る</div>
                        <div class="at-box accent-blue" style="flex:1;"><span class="at-big-ico">🔦</span><b>たいまつ</b><br>視界が広がる</div>
                    </div>
                `,
                points: [
                    '2問つづけて せいかいするか、<span class="adv-tut-em">「📝 勉強してアイテム補給」</span> でいつでもアイテムを増やせるよ！',
                    'そうび中のオトモ属性（🔥💧⚡✨）で、番人戦の先制攻撃や 迷路アイテムが有利になるよ！'
                ]
            },
            {
                title: '④ 盤面タップ移動・スワイプ・十字キー対応！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">👆 <b>見えている道</b>を タップすると スッと自動移動！</div>
                        <div class="at-box accent-purple" style="flex:1;">📅 <b>今日のデイリー</b>で 毎日ちがう迷宮にチャレンジ！</div>
                    </div>
                `,
                points: [
                    'スマホは <span class="adv-tut-em">タップ移動・スワイプ・十字キー</span>、PCは <span class="adv-tut-em">矢印／WASD</span> でラクラク操作！',
                    'きみの 2頭身アバターと オトモキャラが めいろを探検するよ！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#mz-canvas',
                title: '🗺️ めいろ盤面（タップ移動OK！）',
                text: '見えている道をおすと そこまでスッと進むよ！🗝️カギ宝箱・🔒扉・📘石碑にふれて クイズをとこう！番人にぶつかるとキャラバトルになるよ！'
            },
            {
                selector: '#mz-items-bar',
                title: '🎒 迷路アイテムを使おう',
                text: '💣壁ブレイカーで近道をつくったり、🧭コンパスで次のカギの方向を光らせられるよ！'
            },
            {
                selector: '#mz-charge-btn',
                title: '📝 勉強してアイテム補給',
                text: 'いつでも1問クイズにといて 迷路アイテムとXPをふやせるよ！たくさん解くほどお得！'
            },
            {
                selector: '#mz-dpad',
                title: '🎮 十字パッド（＆スワイプ／キーボード）',
                text: '1マスずつ じっくり動きたいときは このボタンやキーボード（矢印／WASD）を使ってね！'
            }
        ]
    },
    karuta: {
        badge: '🎴 カルタクエスト',
        finalCta: '✨ わかった！かるた勝負！',
        slides: [
            {
                title: '① 五色百人一首（20首×5色）で 楽しくおぼえよう！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">🔵 A 青<br>20首</div>
                        <div class="at-box accent-red" style="flex:1;">🌸 B 桃<br>20首</div>
                        <div class="at-box accent-gold" style="flex:1;">🟡 C 黄<br>20首</div>
                        <div class="at-box accent-green" style="flex:1;">🟢 D 緑<br>20首</div>
                        <div class="at-box accent-purple" style="flex:1;">🟠 E 橙<br>20首</div>
                    </div>
                `,
                points: [
                    '学校でも使われる <span class="adv-tut-em-gold">五色百人一首（20首ずつ）</span> と 全100首ランダムで遊べるよ！',
                    '読み札・取り札は本格的な <span class="adv-tut-em">歴史的仮名遣い</span>！設定画面から縦書き/横書き・仮名/漢字も変更できるよ！'
                ]
            },
            {
                title: '② 上の句を聞いて スパッと早取り！（2秒間合いは時間ストップ）',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold" style="flex:1;">📣 <b>上の句</b><br>音声＆字幕で詠み上げ</div>
                        <span class="at-arrow">⏸2秒</span>
                        <div class="at-box accent-green" style="flex:1;">🎴 <b>下の句</b><br>和紙の取り札を<br>パシッとタップ！</div>
                    </div>
                `,
                points: [
                    '上の句のあと <span class="adv-tut-em-gold">2秒の間合い</span>（その間はタイマーも一時停止！）をあけて 下の句も読まれるからあんしん！',
                    '分かったしゅんかんに <span class="adv-tut-em">読み上げ途中でも</span> タップして取れるよ！'
                ]
            },
            {
                title: '③ 取った札は 🟠オレンジ（自分）／🔵ブルー（CPU）で一目瞭然！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-gold" style="flex:1;"><span class="at-big-ico">🟠</span><b>自分が取った！</b><br>半透明オレンジ</div>
                        <div class="at-box accent-blue" style="flex:1;"><span class="at-big-ico">🔵</span><b>CPUが取った</b><br>半透明ブルー</div>
                    </div>
                `,
                points: [
                    '1首とるごとに <span class="adv-tut-em-ok">スタディエル（文系）・ファーム・タイクーンBC・XP</span> も全部育つよ！',
                    'ちがう札をおすと「お手つき」で少し待たされるから、あわてず狙おう！'
                ]
            },
            {
                title: '④ タイムアタック＆全100首図鑑で マスターを目指せ！',
                diagramHtml: `
                    <div class="at-row">
                        <div class="at-box accent-blue" style="flex:1;">⏱️ <b>タイムアタック</b><br>平均反応タイムに挑戦</div>
                        <div class="at-box accent-green" style="flex:1;">📖 <b>全100首図鑑</b><br>意味・作者・音声確認</div>
                    </div>
                `,
                points: [
                    '取った札は <span class="adv-tut-em-gold">全100首図鑑</span> に記録されて、歌の意味や作者もいつでもじっくり確認できるよ！',
                    '五色20首ずつ くりかえし遊んで ぜんぶの札を <span class="adv-tut-em">マスター</span> しよう！'
                ]
            }
        ],
        spotlight: [
            {
                selector: '#kr-hdr-player',
                title: '🟠 自分 ＆ 🔵 CPU の取った札数',
                text: 'オレンジが自分の取った枚数、ブルーがCPUの取った枚数だよ！となりの数字で「いま何問目か」がすぐわかるよ！'
            },
            {
                selector: '#kr-timer-wrap',
                title: '⏱ 残時間バー（2秒間合い中は一時停止！）',
                text: 'バーが0になる前に取り札をタップ！上の句と下の句のあいだの2秒間合いはタイマーが止まるからあせらなくて大丈夫！'
            },
            {
                selector: '#kr-yomi-box',
                title: '📣 読み札エリア（上の句 → 2秒間合い → 下の句）',
                text: '歴史的仮名遣いで詠み上げられるよ！右上の🔊をおすともう一度音声で聴きなおせるよ！'
            },
            {
                selector: '#kr-cards-grid',
                title: '🎴 和紙の取り札（下の句）',
                text: '上の句に合う下の句をタップ！自分が取ると半透明オレンジ、CPUに取られると半透明ブルーに染まるよ！'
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
                    <button type="button" id="adv-tut-skip-btn" class="adv-tut-skip-btn">とばす</button>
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
                    <button type="button" id="adv-tut-spotlight-btn" class="adv-tut-link-btn is-spotlight hidden">🔦 がめんを見ながら おしえて！</button>
                    <button type="button" id="adv-tut-textguide-btn" class="adv-tut-link-btn">📖 もっとくわしく 見る</button>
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
        let textGuideHandled = false;
        if (typeof options.onTextGuide === 'function') {
            options.onTextGuide();
            textGuideHandled = true;
        }
        if (GuideModule && typeof GuideModule.open === 'function') {
            const onGuideClose = typeof options.onTextGuideClose === 'function'
                ? options.onTextGuideClose
                : (textGuideHandled ? null : options.onClose);
            GuideModule.open(modeId, onGuideClose ? { onClose: onGuideClose } : {});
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
            `<button type="button" class="adv-tut-dot ${i === idx ? 'active' : ''}" data-slide-idx="${i}" aria-label="ページ${i + 1}"></button>`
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
                <span id="adv-spot-step-badge" class="adv-spot-step-badge">🧚 がめんガイド 1 / 4</span>
                <button type="button" id="adv-spot-skip-btn" class="adv-spot-skip-btn">とばす</button>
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

    if (stepBadge) stepBadge.textContent = `🧚 がめんガイド ${index + 1} / ${steps.length}`;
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
