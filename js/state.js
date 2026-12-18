// ==========================================
// js/state.js (マスター定数・ゲーム状態管理)
// ==========================================

import { resolveValidThemeId } from './theme-catalog.js?v=13.3.1';

export const API_URL = 'https://script.google.com/macros/s/AKfycbz555Zht6Z6ULzHLqtYugytj0zIzfZgPCAB0C0UG-HENlhJw4EEQmsjELTby9yiDw0XtQ/exec';
// セーブAPIエンドポイント（規模B対応: Cloudflare Workers + D1 本番稼働エンドポイント）
export const SAVE_API_URL = 'https://study-quest-save-api.shouichiigi.workers.dev';
// GitHub Pages 静的JSONミラー配信ベースパス（GAS読み込み負荷を95%削減・未生成時は自動でAPI_URLへフォールバック）
export const STATIC_DATA_BASE_URL = './data';
export const GRADE_STATIC_FILE_MAP = Object.freeze({
    '小1': 'g01.json',
    '小2': 'g02.json',
    '小3': 'g03.json',
    '小4': 'g04.json',
    '小5': 'g05.json',
    '小6': 'g06.json',
    '中1': 'g07.json',
    '中2': 'g08.json',
    '中3': 'g09.json',
    '高1': 'g10.json',
    '高2': 'g11.json',
    '高3': 'g12.json'
});

// Settings & Constants
export const RARITY_CAPS = { 'N': 5, 'R': 10, 'SR': 15, 'SSR': 20, 'UR': 30 };
export const EVO_COST_XP = { 'N': 10000, 'R': 50000, 'SR': 200000, 'SSR': 500000 };
export const EVO_STOCK_REQ = 10;
export const REBORN_COST_XP = 100000;
export const RARITY_ORDER = ['N', 'R', 'SR', 'SSR', 'UR'];
export const SKILL_TYPES = ['ATK', 'TIME', 'EXP'];

export const LV_BONUS_RATE = 0.01;
export const CHARA_BASE_VALUE_CAP = 3.0;
export const EVO_VALUE_BONUS_PER_STEP = 0.25;
export const REINC_BONUS_TIERS = Object.freeze([
    { maxCount: 3, step: 0.15 },
    { maxCount: 8, step: 0.05 },
    { maxCount: Infinity, step: 0.02 }
]);
export const STUDYEL_COMBO_DAMAGE_CAP = 0.40;
export const EXP_REQ = 100;
export const MAT_EXP = { 'N': 25, 'R': 50, 'SR': 100, 'SSR': 200, 'UR': 500 };
export const SELL_PRICES = { 'N': 250, 'R': 500, 'SR': 1000, 'SSR': 2000, 'UR': 5000 };
export const HELD_ITEM_PITY_MAX = 50;
export const HELD_ITEM_SELL_PRICES = { 'N': 500, 'R': 1000, 'SR': 2500, 'SSR': 6000, 'UR': 15000 };
export const LOGIN_BONUS_EXP = 30000;
export const MAX_ITEM_LEVEL = 10;
export const MASTER_COUNT = 10;
export const FARM_DEFAULT_SLOTS = 3;
export const FARM_MAX_SLOTS = 10;

export const TITLES = [
    // --- 既存37称号 (t01〜t37: ID・条件・報酬は完全維持) ---
    { id:'t01', category:'battle', name:'三日坊主卒業', req:'loginDays>=3', val:3, reward:30000, desc:'通算3日プレイ' },
    { id:'t02', category:'battle', name:'一週間の奇跡', req:'loginDays>=7', val:7, reward:50000, desc:'通算7日プレイ' },
    { id:'t03', category:'battle', name:'習慣化の達人', req:'loginDays>=14', val:14, reward:100000, desc:'通算14日プレイ' },
    { id:'t04', category:'battle', name:'月間MVP', req:'loginDays>=30', val:30, reward:300000, desc:'通算30日プレイ' },
    { id:'t05', category:'battle', name:'季節を超えて', req:'loginDays>=100', val:100, reward:1000000, desc:'通算100日プレイ' },
    { id:'t06', category:'battle', name:'伝説の常連', req:'loginDays>=365', val:365, reward:5000000, desc:'通算365日プレイ' },
    { id:'t07', category:'battle', name:'ビギナー', req:'totalKill>=5', val:5, reward:30000, desc:'累計5体撃破' },
    { id:'t08', category:'battle', name:'エース', req:'totalKill>=20', val:20, reward:50000, desc:'累計20体撃破' },
    { id:'t09', category:'battle', name:'ベテラン', req:'totalKill>=50', val:50, reward:100000, desc:'累計50体撃破' },
    { id:'t10', category:'battle', name:'ヒーロー', req:'totalKill>=100', val:100, reward:300000, desc:'累計100体撃破' },
    { id:'t11', category:'battle', name:'破壊神', req:'totalKill>=500', val:500, reward:1000000, desc:'累計500体撃破' },
    { id:'t12', category:'battle', name:'知識の芽生え', req:'totalCorrect>=50', val:50, reward:30000, desc:'累計50問正解' },
    { id:'t13', category:'battle', name:'知識の探求者', req:'totalCorrect>=200', val:200, reward:50000, desc:'累計200問正解' },
    { id:'t14', category:'battle', name:'知の巨人', req:'totalCorrect>=500', val:500, reward:100000, desc:'累計500問正解' },
    { id:'t15', category:'battle', name:'歩く百科事典', req:'totalCorrect>=1000', val:1000, reward:300000, desc:'累計1000問正解' },
    { id:'t16', category:'battle', name:'全知全能', req:'totalCorrect>=5000', val:5000, reward:5000000, desc:'累計5000問正解' },
    { id:'t17', category:'battle', name:'集中モード', req:'maxCombo>=20', val:20, reward:30000, desc:'1プレイ20コンボ' },
    { id:'t18', category:'battle', name:'ゾーン突入', req:'maxCombo>=40', val:40, reward:50000, desc:'1プレイ40コンボ' },
    { id:'t19', category:'battle', name:'神の領域', req:'maxCombo>=60', val:60, reward:100000, desc:'1プレイ60コンボ' },
    { id:'t20', category:'battle', name:'完全無欠', req:'perfect', val:1, reward:50000, desc:'HP満タンでクリア' },
    { id:'t21', category:'battle', name:'スピードスター', req:'speed', val:1, reward:50000, desc:'残り9秒以上で正解' },
    { id:'t22', category:'nurture', name:'コレクター', req:'collection>=5', val:5, reward:30000, desc:'図鑑5種収集' },
    { id:'t23', category:'nurture', name:'マニア', req:'collection>=15', val:15, reward:100000, desc:'図鑑15種収集' },
    { id:'t24', category:'nurture', name:'博物館館長', req:'collection>=30', val:30, reward:300000, desc:'図鑑30種収集' },
    { id:'t25', category:'nurture', name:'アイテム愛好家', req:'itemMax', val:1, reward:100000, desc:'アイテムLv.MAX' },
    { id:'t26', category:'nurture', name:'小金持ち', req:'xp>=100000', val:100000, reward:30000, desc:'所持EXP 10万達成' },
    { id:'t27', category:'nurture', name:'大富豪', req:'xp>=1000000', val:1000000, reward:100000, desc:'所持EXP 100万達成' },
    { id:'t28', category:'nurture', name:'億万長者', req:'xp>=10000000', val:10000000, reward:500000, desc:'所持EXP 1000万達成' },
    { id:'t29', category:'nurture', name:'奇跡の出会い', req:'ssr', val:1, reward:100000, desc:'SSR入手' },
    { id:'t30', category:'nurture', name:'限界突破', req:'lvMax', val:1, reward:100000, desc:'キャラLv.20到達' },
    { id:'t31', category:'battle', name:'未知との遭遇', req:'randomClear', val:1, reward:30000, desc:'ランダムモードクリア' },
    { id:'t32', category:'battle', name:'自ら縛る者', req:'oathClear', val:1, reward:30000, desc:'誓約付きクリア' },
    { id:'t33', category:'nurture', name:'限界のその先へ', req:'evolved', val:1, reward:100000, desc:'キャラを進化させる' },
    { id:'t34', category:'nurture', name:'愛着の証', req:'mastered', val:1, reward:100000, desc:'キャラをマスター(10個)にする' },
    { id:'t35', category:'nurture', name:'神引きの右腕', req:'ur', val:1, reward:150000, desc:'UR入手' },
    { id:'t36', category:'nurture', name:'輪廻転生', req:'reborn', val:1, reward:300000, desc:'URキャラを転生させる' },
    { id:'t37', category:'battle', name:'計算の神様', req:'calcA', val:1, reward:50000, desc:'計算クエストでランクA以上' },

    // --- Ver 13.3.0 追加37称号 (t38〜t74: 計74種・倍増) ---
    // (A) スタディエル関連称号 (10種)
    { id:'t38', category:'studyel', name:'タマゴの見守り手', req:'studyelCorrect>=100', val:100, reward:30000, desc:'スタディエル育成で累計100問正解' },
    { id:'t39', category:'studyel', name:'小さな相棒誕生', req:'studyelStage>=2', val:2, reward:50000, desc:'スタディエルが孵化（幼体へ成長）' },
    { id:'t40', category:'studyel', name:'オーラの目覚め', req:'studyelStage>=3', val:3, reward:100000, desc:'スタディエルが若体へ進化' },
    { id:'t41', category:'studyel', name:'覚醒せし妖精', req:'studyelStage>=4', val:4, reward:200000, desc:'スタディエルが成体へ覚醒' },
    { id:'t42', category:'studyel', name:'超越の絆', req:'studyelStage>=5', val:5, reward:300000, desc:'スタディエルが超越形態へ到達' },
    { id:'t43', category:'studyel', name:'受け継がれる知恵', req:'studyelGen>=2', val:2, reward:300000, desc:'スタディエルの世代交代を達成（第2世代）' },
    { id:'t44', category:'studyel', name:'千年の継承者', req:'studyelGen>=3', val:3, reward:500000, desc:'スタディエル第3世代に到達' },
    { id:'t45', category:'studyel', name:'万象の導き手', req:'studyelFormAll', val:1, reward:500000, desc:'「万象のスタディエル（ALL）」を覚醒' },
    { id:'t46', category:'studyel', name:'妖精研究家', req:'studyelForms>=2', val:2, reward:300000, desc:'異なる成体スタディエルを2種育成' },
    { id:'t47', category:'studyel', name:'妖精図鑑マスター', req:'studyelForms>=4', val:4, reward:1000000, desc:'異なる成体スタディエルを4種育成' },

    // (B) 学習・戦闘の上位＆高難度称号 (9種)
    { id:'t48', category:'battle', name:'不屈の挑戦者', req:'totalPlay>=100', val:100, reward:100000, desc:'累計100回クエストプレイ' },
    { id:'t49', category:'battle', name:'学びの求道者', req:'totalPlay>=500', val:500, reward:500000, desc:'累計500回クエストプレイ' },
    { id:'t50', category:'battle', name:'百連撃の覇者', req:'maxCombo>=100', val:100, reward:300000, desc:'1プレイで100コンボ達成' },
    { id:'t51', category:'battle', name:'計算の鬼才', req:'calcS', val:1, reward:150000, desc:'計算クエストでランクS達成' },
    { id:'t52', category:'battle', name:'強敵討伐者', req:'boss20k', val:1, reward:200000, desc:'ボスHP 20,000以上を撃破' },
    { id:'t53', category:'battle', name:'神話級の撃破者', req:'boss50k', val:1, reward:500000, desc:'ボスHP 50,000を撃破' },
    { id:'t54', category:'battle', name:'百戦錬磨', req:'totalKill>=1000', val:1000, reward:2000000, desc:'累計1,000体撃破' },
    { id:'t55', category:'battle', name:'万問の賢者', req:'totalCorrect>=10000', val:10000, reward:5000000, desc:'累計10,000問正解' },
    { id:'t56', category:'battle', name:'継続の星', req:'loginDays>=200', val:200, reward:2000000, desc:'通算200日プレイ' },

    // (C) 育成・収集・カスタマイズ称号 (8種)
    { id:'t57', category:'nurture', name:'図鑑の権威', req:'collection>=50', val:50, reward:500000, desc:'キャラ図鑑50種収集' },
    { id:'t58', category:'nurture', name:'極限の育成者', req:'lv30', val:1, reward:300000, desc:'キャラLv.30に到達' },
    { id:'t59', category:'nurture', name:'持ち物コレクター', req:'heldItemCount>=5', val:5, reward:50000, desc:'持ち物を5種収集' },
    { id:'t60', category:'nurture', name:'至宝の所持者', req:'heldItemUr', val:1, reward:200000, desc:'UR持ち物を1種入手' },
    { id:'t61', category:'nurture', name:'牧場のオーナー', req:'farmSlots>=5', val:5, reward:100000, desc:'ファーム枠を5枠以上に拡張' },
    { id:'t62', category:'nurture', name:'パーティ拡張者', req:'unlockedSlots>=3', val:3, reward:500000, desc:'装備スロット3枠をすべて解放' },
    { id:'t63', category:'nurture', name:'おしゃれデビュー', req:'avatarParts>=3', val:3, reward:50000, desc:'アバターパーツを3個以上解放' },
    { id:'t64', category:'nurture', name:'空間デザイナー', req:'themeCount>=1', val:1, reward:50000, desc:'追加の背景テーマを1種以上解放' },

    // (D) アドベンチャー5モード称号 (10種)
    { id:'t65', category:'adventure', name:'インクの塗り手', req:'paintWins>=3', val:3, reward:50000, desc:'ペイントクエストで累計3勝' },
    { id:'t66', category:'adventure', name:'陣取りマスター', req:'paintBestArea>=70', val:70, reward:150000, desc:'ペイントクエストで塗り面積70%以上達成' },
    { id:'t67', category:'adventure', name:'城の守り人', req:'defenseStage>=5', val:5, reward:100000, desc:'キャッスルクエスト ステージ5クリア' },
    { id:'t68', category:'adventure', name:'魔王城の攻略者', req:'defenseStage>=10', val:10, reward:500000, desc:'キャッスルクエスト 全10ステージ制覇' },
    { id:'t69', category:'adventure', name:'秘密基地の主', req:'tycoonPlots>=8', val:8, reward:100000, desc:'ルームクエスト 設置エリアを8枠以上解放' },
    { id:'t70', category:'adventure', name:'転生オーナー', req:'tycoonRebirths>=1', val:1, reward:300000, desc:'ルームクエストで1回以上転生' },
    { id:'t71', category:'adventure', name:'カードバトラー', req:'pocketWins>=5', val:5, reward:50000, desc:'カードクエストで累計5勝' },
    { id:'t72', category:'adventure', name:'ゴールドデュエリスト', req:'pocketRp>=250', val:250, reward:200000, desc:'カードクエスト ランクポイント250到達' },
    { id:'t73', category:'adventure', name:'初夜の生還者', req:'craftBestDay>=7', val:7, reward:100000, desc:'クラフトクエストで7夜突破' },
    { id:'t74', category:'adventure', name:'要塞の守護神', req:'craftBestDay>=14', val:14, reward:300000, desc:'クラフトクエストで14夜突破' }
];

export const MISSIONS = [
    { id: 'play', target: 1, reward: 5000, title: "本日の挑戦", desc: "クエストを1回プレイ" },
    { id: 'kill', target: 1, reward: 10000, title: "ボス撃破！", desc: "ボスを1体倒す" },
    { id: 'correct', target: 10, reward: 10000, title: "修行の成果", desc: "合計10問正解する" },
    { id: 'maxCombo', target: 5, reward: 10000, title: "コンボマスター", desc: "5コンボ以上達成" },
    { id: 'enhance', target: 1, reward: 5000, title: "装備のメンテナンス", desc: "キャラを1回強化" },
    { id: 'typing', target: 1, reward: 5000, title: "指先の体操", desc: "タイピングを1回プレイ" },
    { id: 'calc', target: 1, reward: 5000, title: "脳の準備運動", desc: "計算クエストを1回プレイ" },
    { id: 'gacha', target: 1, reward: 5000, title: "本日の運試し", desc: "ガチャを1回引く" },
    { id: 'shop', target: 1, reward: 5000, title: "購買意欲", desc: "ショップでアイテム購入/交換" }
];
export const MISSION_ALL_CLEAR = 60000;
export const MISSION_COMPLETE_REQUIRED = 7;

export const ROGUE_TILES = {
    WALL: '🌲', FLOOR: '🟫', VISITED: '🟫', ENEMY: '👾', STAIRS: '🚪', PLAYER: '🧙',
    FOUNTAIN: '⛲', BOOK: '📜', TRAP: '🕸️', STATUE: '🗿', CURSE: '💀', SHOP: '🛍️'
};

export const GUIDE_DATA = {
    categories: [
        { id: 'start', name: '🧭 どれから遊ぶ？おすすめ早見表', icon: '🗺️' },
        { id: 'main', name: '▶ メインクエスト', icon: '⚔️' },
        { id: 'special', name: '✨ スペシャルクエスト', icon: '🌟' },
        { id: 'gacha', name: '💎 ガチャ・育成', icon: '📦' },
        { id: 'system', name: '⚙️ システム・その他', icon: '🔧' }
    ],
    topics: {
        'mode_catalog': {
            categoryId: 'start',
            title: 'どれから遊ぶ？モード早見表',
            icon: '🧭',
            summary: '全13モード＋育成メニューの対象レベル・時間めやす・おすすめルートを一覧比較！',
            isCatalog: true,
            contentHtml: ''
        },
        'normal': {
            categoryId: 'main',
            title: '通常クエスト',
            icon: '⚔️',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ 1〜2分' },
            summary: '学習の基本モード。敵を倒してXPや強化アイテムを獲得！',
            quickCards: {
                benefit: 'まずはこれ！クイズにせいかいしてボスをたおすと、ガチャ用のXPと強化ページ(📕📘)がたくさんもらえるよ。',
                how: '学年・教科・単元をえらんで「▶ 出撃する」を押すだけ！（迷ったら「⚡ おまかせ単元ですぐ出発」がかんたん）',
                tip: 'むずかしいときは下の「⚙️ むずかしさを変える」から「🕊️ やさしく（救済）」を使うとライフ5＆時間2倍で安心だよ！'
            },
            contentHtml: `
                <h4>① 操作手順</h4>
                <p>1. メイン画面から<b>「▶ メインクエスト」</b>を選択します。<br>
                2. <b>「学年」→「教科」→「単元」</b>の順に選択します。<br>
                3. （任意）ボスHPの変更や「😈 誓約」「🕊️ 救済」を設定します。<br>
                4. <b>「▶ 出撃する」</b>を押してバトルを開始します。</p>

                <h4>② 遊び方・ダメージの仕組み</h4>
                <p>・出題される4択問題から正解をタップします。<br>
                ・<b>解答速度</b>が早いほど、また<b>連続正解（コンボ）</b>が続くほど与えるダメージが増加します！<br>
                ・装備キャラクターのステータス（ATK/TIME/EXP）やショップ装備の効果が加算されます。<br>
                ・誤答または時間切れでライフ（❤️）が1つ減少します。</p>

                <h4>③ ドロップ報酬</h4>
                <p>敵を撃破すると大量の<b>XP</b>に加え、強化合成素材となる<b>「赤のページ (📕)」「青のページ (📘)」</b>を獲得できます。</p>
            `
        },
        'random': {
            categoryId: 'main',
            title: 'ランダムモード（未知の迷宮）',
            icon: '🎲',
            meta: { level: '🔥 中級者向け', levelType: 'mid', time: '⏱ 1〜2分' },
            summary: '指定した学年の全範囲からランダム出題！EXP1.5倍！',
            quickCards: {
                benefit: 'もらえるXPが通常の1.5倍！学年ぜんたいのふくしゅうとXPかせぎを一気にできるお得なモードだよ。',
                how: '学年をえらんで「探索開始」を押すだけ！全教科・全単元からランダムに問題が出るよ。',
                tip: 'まずは通常クエストになれてから挑戦すると、スムーズに1.5倍ボーナスをねらえるよ！'
            },
            contentHtml: `
                <h4>① 操作手順</h4>
                <p>1. メインクエスト画面から<b>「🎲 ランダム」</b>を選択します。<br>
                2. 挑戦したい<b>「学年」</b>を選択します（ボスHPも指定可能）。<br>
                3. <b>「探索開始」</b>を押して出撃します。</p>

                <h4>② 遊び方と特徴</h4>
                <p>・選択した学年の全教科・全単元から問題がランダムに出題される総合実力試しモードです。<br>
                ・幅広い単元の復習や学年末の総まとめに最適です。</p>

                <h4>③ 特典</h4>
                <p>クリア時の<b>獲得XPが通常の1.5倍</b>になります！</p>
            `
        },
        'typing': {
            categoryId: 'main',
            title: 'タイピングクエスト',
            icon: '⌨️',
            meta: { level: '🖥️ PC専用', levelType: 'pc', time: '⏱ 1〜2分' },
            summary: 'PCキーボード専用！正確なタイピングでモンスターを撃破！',
            quickCards: {
                benefit: 'ローマ字入力の練習をしながらXPもかせげる！ミスなく打つと大ダメージ＆コンボが気持ちいいよ。',
                how: 'PCの物理キーボードで画面のローマ字を入力しよう。',
                tip: '⚠️ パソコン・物理キーボード専用だよ（スマホやタブレットの画面キーボードでは遊べません）。'
            },
            contentHtml: `
                <h4>① 必須環境</h4>
                <p>⚠️ <b>PC・物理キーボード専用モード</b>です。<br>
                ※スマートフォンのフリック入力や画面キーボードではプレイできません。</p>

                <h4>② 操作手順と遊び方</h4>
                <p>1. メインクエスト画面から<b>「⌨️ タイピング」</b>を選択します。<br>
                2. 学年を選択して<b>「キーボードで出撃」</b>を押します。<br>
                3. 画面に表示される問題文とローマ字をキーボードで入力します。<br>
                4. ミスなく打ち切ると敵に特大ダメージを与えます！</p>
            `
        },
        'team_battle': {
            categoryId: 'special',
            title: 'チームバトルクエスト',
            icon: '⚔️',
            meta: { level: '🔥 中級者向け', levelType: 'mid', time: '⏱ 2〜3分' },
            summary: '3体交代制のリアルタイム高速バトル！編成コスト制・動的敵レベル・属性相性で敵チームを撃破！',
            quickCards: {
                benefit: 'お気に入りの3体チームでバトル＆友達とQR対戦もできる！途中で負けてもがんばったぶんのXPがもらえるよ。',
                how: '合計コスト10以内で3体えらんで出撃！バトル中は下の控えキャラを押すとすぐ交代できるよ。',
                tip: '属性は「🔥炎 ＞ 💧水 ＞ ⚡雷 ＞ 🔥炎」の3すくみ！有利なキャラに交代するとダメージ1.5倍＆受けるダメージ半減！'
            },
            contentHtml: `
                <h4>① 操作手順と編成コスト制（上限10）</h4>
                <p>1. タイトル画面から<b>「✨ スペシャルクエスト」→「⚔️ チームバトル」</b>を選択します。<br>
                2. <b>「👥 パーティー編成」</b>を開き、手持ちキャラから<b>前衛1体・後衛2体（計3体）</b>を編成します。<br>
                ・<b>コスト制</b>: N:2 / R:3 / SR:4 / SSR:5 / UR:6（3体の<b>合計コスト10以内</b>が必須条件です）。<br>
                ・所持キャラ一覧でレア度順・レベル順・属性順・図鑑番号順のソートが可能です。<br>
                3. 出撃準備画面で<b>学年・教科・単元</b>を選択し、<b>「出撃する」</b>を押します。</p>

                <h4>② リアルタイムバトル・カットイン・キャラ交代</h4>
                <p>・戦闘開始時および敵変更時には<b>3秒カウントダウンカットイン</b>が入り、緊張感あふれるバトルが開幕します。<br>
                ・<b>10秒制限時間タイマー</b>が常時減少します。素早く解答するほど大ダメージ！<br>
                ・画面下の<b>控えキャラパネルをタップ</b>すると、瞬時にアクティブキャラが交代します。<br>
                ・交代時、残り時間割合を引き継ぎ、新キャラのTIMEステータスに応じて制限時間が延長されます。</p>

                <h4>③ 属性相性と3すくみルール</h4>
                <p>・<b>炎(ATK) ＞ 水(TIME) ＞ 雷(EXP) ＞ 炎(ATK)</b> の3すくみ相性関係です。<br>
                ・<b>攻撃時</b>: 有利属性なら<b>最大1.5倍</b>の弱点特効ダメージ！不利属性は0.5倍となります。<br>
                ・<b>ALL属性</b>: 攻撃時は1.25倍保証（弱点時は1.5倍）されます。<br>
                ・前衛カードのバッジに「相性:○ ⚔×1.5」や「相性:△ ⚔×0.5」のように現在の攻撃相性補正が表示されます（等倍時は非表示）。</p>

                <h4>④ 敵チームの動的レベル・被ダメージ・報酬保証システム</h4>
                <p>・<b>敵チームの選出とレベル</b>: 敵チームも味方と同様に<b>合計コスト10以下</b>の公平ルールで選出されます。出現レベルはプレイヤー出撃チームの<b>最高レベル重視加重平均（80%/15%/5%）</b>に基づいて、Stage 1: 0.8倍 / Stage 2: 1.0倍 / Stage 3: 1.2倍 ＋ レアリティ微補正（Lv.1〜）でどこまでも強く動的にスケーリングされます。<br>
                ・<b>被ダメージ</b>: 出題後<b>2秒間はスリップダメージ無効の安全時間</b>です。2秒経過後より1秒ごとに敵攻撃力の<b>通常0.3倍（フレンド対戦時は0.4倍）スリップダメージ</b>、時間切れや不正解で<b>1.0倍ペナルティダメージ</b>を受けます。敵からの攻撃にも属性相性補正（敵有利1.5倍 / 敵不利0.5倍軽減）が乗るため、不利な時は即座に有利な控えキャラへ交代しましょう！<br>
                ・<b>途中報酬保証システム</b>: 全3ステージ制覇できなくても、そこまでに倒した敵の数と与えたダメージ割合に応じた大量XPを確実に獲得できます！</p>
            `
        },
        'rogue': {
            categoryId: 'special',
            title: '探索クエスト（オープンワールド）',
            icon: '🧭',
            meta: { level: '🔥 中級者向け', levelType: 'mid', time: '⏱ じっくり' },
            summary: 'オトモと一緒に広大なフィールドを探索！直線コリドーと寄り道で大量XP獲得！',
            quickCards: {
                benefit: '宝箱やバトルで大量XPをねらえるダンジョン冒険！そうび中のキャラがオトモとして特殊スキルで助けてくれるよ。',
                how: 'スティックで歩いて、🚪ボス扉をめざそう！寄り道すると🎁宝箱や⛲回復の泉が見つかるよ。',
                tip: '歩数が0になると帰還になるよ。もらった一時XPは失敗してもちゃんと回収できるから安心！'
            },
            contentHtml: `
                <h4>① 操作手順</h4>
                <p>1. スペシャルクエスト画面から<b>「🧭 探索」</b>を選択し、学年を選んで出撃します。<br>
                2. <b>操作方法</b>: 画面左下の<b>バーチャルジョイスティック</b>、またはPCの<b>WASD / 矢印キー</b>で滑らかに移動できます。<br>
                3. 現在装備しているキャラクターが<b>「オトモ」</b>として一緒に連れ歩き、固有の探索支援スキルを発揮します！</p>

                <h4>② オトモの属性パッシブ効果</h4>
                <p>・<b>🔥 ATK (炎)</b>: モンスター接触時に敵HPを 15% 先制攻撃！<br>
                ・<b>💧 TIME (水)</b>: 各階層の最大歩数が常時 +10歩（初期50歩 ➔ 60歩）！<br>
                ・<b>⚡ EXP (雷)</b>: 宝箱の獲得報酬（XP・素材）が2倍、中間ショップ全品20%OFF！<br>
                ・<b>✨ ALL (万能)</b>: 全効果の複合 ＋ ゲート方角の常時感知（足元コンパス）！</p>

                <h4>③ フィールド構造と探索のコツ</h4>
                <p>・<b>🚪（ボス扉）</b>: スタート地点から直線距離480pxの位置に配置。触れると階層ボスとの決戦になります。<br>
                ・<b>👾（モンスター）</b>: スタート〜ゴールを結ぶ最短直線帯（コリドー）に密集！避けて大回りするか、倒して突き進むかの判断が重要です。<br>
                ・<b>🎁（宝箱）</b>: 寄り道エリアに配置。一時XPや強化素材を獲得できます。<br>
                ・<b>⛲（癒しの泉）</b>: 減ったライフが1回復します（ライフ満タン時は温存可能）。<br>
                ・<b>📜（古代の石碑）</b>: 触れるとステータス変化（攻撃力や探索Lvの増減）が発生します。<br>
                ・<b>🛍️（商人）</b>: 獲得した一時XPで強化薬や歩数を購入できます（利用後消滅）。</p>

                <h4>④ 歩数スタミナ制限</h4>
                <p>ヘッダーのスタミナゲージは、32px移動ごとに1歩消費されます。歩数が0になると<b>拠点へ強制送還</b>されるため、残り歩数と相談しながらゴールを目指しましょう。</p>
            `
        },
        'survival': {
            categoryId: 'special',
            title: 'サバイバルモード',
            icon: '🔥',
            meta: { level: '🔥 中級者向け', levelType: 'mid', time: '⏱ エンドレス' },
            summary: 'ライフが尽きるまでエンドレス特訓！装備キャラが直接成長！',
            quickCards: {
                benefit: 'そうび中のキャラがじかに経験値をもらってぐんぐんレベルUP！お気に入りキャラを集中的に育てたいときにピッタリ。',
                how: '学年をえらんでスタート！ライフがなくなるまで何問つづけられるかチャレンジしよう。',
                tip: 'Lv.MAXのキャラをそうびすると、さらに同じキャラの在庫（ストック）が増えるよ！'
            },
            contentHtml: `
                <h4>① 操作手順と遊び方</h4>
                <p>1. スペシャルクエスト画面から<b>「🔥 サバイバル」</b>を選択します。<br>
                2. 学年を選択して開始します。<br>
                3. ライフが尽きるまで連続で問題が出題されます。正解すると残り時間が少し回復します。</p>

                <h4>② キャラクター直接育成</h4>
                <p>このモードでは、現在装備している<b>文房具キャラクターが直接経験値を獲得してレベルアップ</b>します！お気に入りキャラの育成に最適です。</p>
            `
        },
        'calc': {
            categoryId: 'special',
            title: '計算クエスト',
            icon: '🧮',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ 3分' },
            summary: 'タイムアタック！成績に応じて強化アイテムを大量獲得！',
            quickCards: {
                benefit: 'キャラを強くする強化ページ（📕赤・📘青）をまとめてゲットできる！毎日の計算トレーニングにもおすすめ。',
                how: '計算のしゅるい（たし算・かけ算など）と3分間/100問をえらんで、画面の数字キーでテンポよく答えよう！',
                tip: '左きき・右ききを切り替えられるから、自分の打ちやすい方で遊んでみてね！'
            },
            contentHtml: `
                <h4>① 操作手順</h4>
                <p>1. スペシャルクエスト画面から<b>「🧮 計算クエスト」</b>を選択します。<br>
                2. <b>問題形式</b>（たし算・ひき算・かけ算・わり算・ランダム）を選択します。<br>
                3. <b>タイムアタック形式</b>（100問TA または 3分間TA）を選択します。<br>
                4. <b>利き手</b>（右利き/左利き）を選択し、挑戦を開始します。</p>

                <h4>② 遊び方と報酬</h4>
                <p>・画面のテンキーを使って素早く計算結果を入力します。<br>
                ・クリアタイムや正解数に応じて<b>ランク評価（S〜D）</b>が決定します。<br>
                ・高ランクほど強化合成素材（📕/📘 ページ）を大量に獲得できます！</p>
            `
        },
        'oath': {
            categoryId: 'special',
            title: '誓約・救済の儀',
            icon: '😈',
            meta: { level: '🌱 初心者〜上級', levelType: 'easy', time: '⏱ 任意設定' },
            summary: '難易度を変化させて倍率やクリアしやすさを調整！',
            quickCards: {
                benefit: '「🕊️ 救済」ならライフ5＆時間2倍でニガテな単元もラクラククリア！「😈 誓約」ならむずかしいぶん報酬XPが最大2倍！',
                how: 'クエスト出発モーダルの「⚙️ むずかしさを変える」をひらいて、やさしく（救済）か むずかしく（誓約）をえらぼう。',
                tip: 'はじめての人やクリアできない単元には、まず「🕊️ やさしく（救済）」がおすすめだよ！'
            },
            contentHtml: `
                <h4>① 設定方法</h4>
                <p>クエスト出撃前のモーダルで<b>「⚙️ むずかしさを変える」</b>を開き、<b>「🕊️ やさしく挑戦（救済の儀）」</b>または<b>「😈 むずかしく挑戦（誓約の儀）」</b>ボタンを押してチェックを入れます。</p>

                <h4>② 😈 誓約の儀（ハンデ・上級者向け）</h4>
                <p>・制限時間短縮、攻撃力半減、ライフ1などの厳しい条件を自らに課します。<br>
                ・課した誓約に応じて、クリア時の<b>獲得EXPが1.5〜2.0倍</b>に跳ね上がります！</p>

                <h4>③ 🕊️ 救済の儀（加護・初心者おすすめ）</h4>
                <p>・制限時間2倍、ライフ5、攻撃力2倍などの強力なサポートを受けられます。<br>
                ・苦手な単元を確実にクリアしたい時や問題の復習に最適です（※獲得EXPは少し低下します）。</p>
            `
        },
        'farm': {
            categoryId: 'gacha',
            title: 'キャラファーム（自動育成）',
            icon: '🏡',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ 預けるだけ' },
            summary: 'キャラを預けるだけで、いつものクイズ正解から自動レベルUP！',
            quickCards: {
                benefit: '預けておくだけで、ふだんのクイズにせいかいするたびに自動で経験値がたまりレベルUP！何もしなくても損ゼロで超お得！',
                how: '「💎 ガチャ・合成・図鑑」→「🏡 キャラファーム」を開き、空き枠にキャラを預けるだけ（出撃中キャラもOK！）。',
                tip: 'Lv.MAXになったあとも、経験値100ごとに同じキャラの在庫が+1ふえて進化・限界突破に使えるよ！'
            },
            contentHtml: `
                <h4>① 預け方</h4>
                <p>空きスロットの<b>「➕ キャラを預ける」</b>から好きなキャラを配置できます。現在そうび中・出撃中のキャラも同時に預けられます。</p>

                <h4>② クイズ正解で自動分配</h4>
                <p>通常クエスト・ランダム・タイピング・チームバトル・新規アドベンチャー5モードで<b>1問正解するごと</b>に、預けている全キャラへ自動でEXPが入ります。</p>

                <h4>③ Lv.MAX後のストック還元</h4>
                <p>上限レベルに達したキャラも、EXPが100たまるごとに<b>所持数（ストック）が +1 還元</b>されるため、進化素材集めに大活躍します。</p>
            `
        },
        'mixer': {
            categoryId: 'gacha',
            title: 'ミキサー合成',
            icon: '🧪',
            meta: { level: '🔥 中級者向け', levelType: 'mid', time: '⏱ いつでも' },
            summary: 'ダブった同じレア度のキャラ10体で、1つ上のレアをゲット！',
            quickCards: {
                benefit: 'ガチャでダブったキャラの在庫10体をまとめて、1ランク上のレアキャラ（例：N10体 → R1体！）に変身させられるよ！',
                how: '「💎 ガチャ・合成・図鑑」→「🧪 ミキサー合成」で、在庫があまっているキャラを10体えらんで合成しよう。',
                tip: 'メインの1体（本体）はいなくならないよ！余っている在庫（ストック）だけを使うから安心！'
            },
            contentHtml: `
                <h4>① ルール</h4>
                <p>同じレアリティの余剰ストック（在庫）を合計10体投入すると、<b>1つ上のレアリティのキャラクターがランダムで1体</b>手に入ります（N→R→SR→SSR→UR）。</p>

                <h4>② 安心設計</h4>
                <p>素材にできるのは2体目以降の在庫分のみのため、所持しているキャラ本体が消えることはありません。</p>
            `
        },
        'studyel': {
            categoryId: 'gacha',
            title: '妖精スタディエル育成',
            icon: '🧚',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ コツコツ' },
            summary: '問題を解いてタマゴから成体へ！頼れる相棒を育てよう！',
            quickCards: {
                benefit: '問題を解くだけでタマゴから7タイプに進化！連れているだけで制限時間延長やEXPアップがずっと発動する相棒だよ。',
                how: 'タイトル画面右下のタマゴ（アイコン）を押すと育成ルームが開くよ。300問せいかいで誕生、2,000問でUR成体！',
                tip: 'よく解いた教科（理系・文系など）によって進化する姿が変わるよ！'
            },
            contentHtml: `
                <h4>① スタディエルって？</h4>
                <p>キミの日々の学習を応援してくれる学習の妖精です。<br>
                最初は小さな<b>「なぞのタマゴ」</b>ですが、通常クエストやランダム演習、タイピングを解くことでどんどん成長していきます！<br>
                連れて歩くだけで、戦闘時間を伸ばしたり獲得EXPを増やしてくれる<b>「発動効果」</b>がいつでも発動します。</p>

                <h4>② 成長の流れ（ステージ推移）</h4>
                <p>・🥚 <b>なぞのタマゴ（〜300問）</b>: 問題を解いて温めよう！300問正解で殻を破って誕生！<br>
                ・🐣 <b>幼体（〜1,000問）</b>: ベビー誕生！タイマーが少し伸びる！<br>
                ・✨ <b>若体（〜2,000問）</b>: 得意教科のオーラが出現！解いた問題によって姿が変化していく！<br>
                ・👑 <b>成体（2,000問〜）</b>: 最高レア（UR・コスト6）として実戦バトルに参加解禁！<br>
                ・🌟 <b>超越期（3,000問〜）</b>: 鍛え続けることで、通常キャラの限界（×3.00）を超えて強くなる！</p>

                <h4>③ どんな姿に進化する？（全7種類）</h4>
                <p>幼体・若体の頃（301〜2,000問の間）にたくさん解いた教科のバランスで、2,000問達成時に進化先が決まります！<br>
                ・🔥 <b>理系が多い</b>: 剛理のスタディエル（攻撃力に特化！）<br>
                ・⚡ <b>文系が多い</b>: 叡文のスタディエル（もらえるEXPがアップ！）<br>
                ・💧 <b>タイピング等が多い</b>: 機技のスタディエル（タイマーがさらに延長！）<br>
                ・🌈 <b>まんべんなく解く</b>: 万象のスタディエル（虹色オーラの万能タイプ！）<br>
                ※2教科の組み合わせ（理文融合・理技錬成・文技探究）の複合タイプもあるよ！</p>

                <h4>④ 挑戦レベル（難しい問題ほど強く育つ！）</h4>
                <p>解いた問題の学年（難易度）によって<b>「挑戦レベル（Lv.○.○○）」</b>が上がっていきます。<br>
                ・<b>中学・高校生の問題に挑むほど</b>: 2,000問達成時の<b>属性の効果が最大×1.80</b>に！さらに初期レベルも<b>最大Lv.10</b>で誕生！<br>
                ・<b>超越期（3,000問〜）の熟成速度が2倍</b>: 挑戦レベルが標準以上（小3以上 / Lv.1.00〜）なら、<b>100問正解ごとに属性の効果が+0.01アップ</b>します（低学年中心だと200問ごと・最大×3.00）。<br>
                ※ぜひ自分の学年や難問にどんどん挑んで、最強のスタディエルを目指そう！</p>

                <h4>⑤ より強いスタディエルを育てる3大コツ</h4>
                <p>1. <b>難しい学年の問題に挑戦する</b>: 「挑戦レベル」が高くなり、覚醒時の初期レベルや属性の効果が大幅UP！<br>
                2. <b>すばやく正確に解く</b>: 正答率が高くすばやく解くほど、<b>「タイマー延長（最大+1.5秒）」</b>がつきます。<br>
                3. <b>連続正解（コンボ）を狙う</b>: 最大コンボ数が多いほど、<b>「5COMBOごとに攻撃力アップ（最大+20%）」</b>がつきます！</p>

                <h4>⑥ 巣立ち（次のタマゴへ）</h4>
                <p>成体まで育て上げたスタディエルは、ずっとキミの仲間として残り、いつでも出撃メンバーに選べます。<br>
                「巣立ち」を選ぶと、育てた相棒を残したまま、次の世代のタマゴから新しいスタディエルを育て直すことができます！</p>
            `
        },
        'gacha': {
            categoryId: 'gacha',
            title: 'ガチャ＆文房具図鑑',
            icon: '💎',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ いつでも' },
            summary: 'XPを使ってキャラを獲得・装備・編成！',
            quickCards: {
                benefit: 'クエストでためたXPで文房具キャラや持ち物を召喚！そうびすると攻撃力・制限時間・もらえるXPがぐんとアップ！',
                how: 'キャラガチャは1回 3,000 XP（10連 30,000 XP）。手に入れたら「📖 キャラ図鑑」でタップしてそうびしよう！',
                tip: '同じキャラがダブってもムダにならないよ！強化・進化・ミキサー合成の材料としてぜんぶ活かせるよ！'
            },
            contentHtml: `
                <h4>① 操作手順</h4>
                <p>1. メイン画面から<b>「💎 ガチャ・合成・図鑑」</b>を選択します。<br>
                2. <b>「通常 1回（3,000XP）」</b>または<b>「通常 10連（30,000XP）」</b>を選択します。<br>
                3. 「特定レア度確定10連」が開催されている場合は確定ガチャも選択可能です。</p>

                <h4>② 排出確率テーブル</h4>
                <p>・<b>N</b>: 55.0%<br>
                ・<b>R</b>: 30.0%<br>
                ・<b>SR</b>: 11.0%<br>
                ・<b>SSR</b>: 3.5%<br>
                ・<b>UR</b>: 0.5%</p>

                <h4>③ 装備とステータス効果</h4>
                <p>獲得したキャラを図鑑から装備すると、クエスト中に以下の効果を発揮します。<br>
                ・<b>ATK（攻撃力アップ）</b>: 与えるダメージが増加します。<br>
                ・<b>TIME（制限時間延長）</b>: 各問題の回答制限時間が増加します。<br>
                ・<b>EXP（獲得量アップ）</b>: クエストクリア時の獲得EXPが増加します。</p>
            `
        },
        'enhance': {
            categoryId: 'gacha',
            title: '強化・進化・転生',
            icon: '🌟',
            meta: { level: '🌱 初心者〜上級', levelType: 'easy', time: '⏱ いつでも' },
            summary: 'キャラを極限まで鍛え上げる3大育成システム！',
            quickCards: {
                benefit: 'お気に入りのN/Rキャラでも「進化」で最高レアURまで育てられる！さらにURは「転生」で全属性(ALL)に覚醒！',
                how: '「📖 キャラ図鑑」でキャラをひらき、強化ページ(📕📘)やダブり在庫を使ってレベルを上げよう。',
                tip: '強化ページがたりないときは「🧮 計算クエスト」や「🏠 ルームクエスト」の交換所で集められるよ！'
            },
            contentHtml: `
                <h4>① 強化合成</h4>
                <p>1. 図鑑から育てたいキャラクターを選択し<b>「強化」</b>を押します。<br>
                2. 素材とするページ（📕📘）や不要なキャラクターを選択して合成します。<br>
                3. キャラクターのレベルが上昇し、ステータス補正値が強化されます。</p>

                <h4>② 限界突破・進化</h4>
                <p>・キャラクターがレベル上限（MAX）に達し、同キャラの在庫が10体以上あると<b>「進化」</b>が可能です。<br>
                ・進化すると<b>レアリティが1段階上昇</b>（例: SR → SSR）し、レベル上限とステータスが大幅に強化されます！</p>

                <h4>③ 転生（URキャラ専用システム）</h4>
                <p>・最高レアリティ（UR）がレベルMAXになると<b>「転生」</b>が解禁されます。<br>
                ・転生を行うとレベルは1に戻りますが、<b>第2の属性スキルや「ALL属性」</b>を習得！<br>
                ・複数属性（例: <b>SSR / TIME・EXP</b> や <b>UR / ALL</b>）を持つ最強のキャラクターへと生まれ変わります。</p>
            `
        },
        'shop': {
            categoryId: 'gacha',
            title: 'ショップ（常時装備アイテム）',
            icon: '🛍️',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ いつでも' },
            summary: 'XPを消費して永続ステータスアップアイテムを購入・強化！',
            quickCards: {
                benefit: '買っておくだけで、どのキャラを使っているときもずっと攻撃力・制限時間・獲得XPがアップする永続パワーアップ！',
                how: '「💎 ガチャ・合成・図鑑」→「🛒 ショップ」で、欲しいアイテムを選んでXPで購入しよう。',
                tip: 'まずは「📜 賢者のペンダント（獲得XPアップ）」や「⏳ 時の砂時計（制限時間UP）」から買うと効率バッチリ！'
            },
            contentHtml: `
                <h4>① 操作手順</h4>
                <p>1. メイン画面から<b>「💎 ガチャ・合成・図鑑」</b>を開きます。<br>
                2. <b>「🛒 ショップ」</b>を選択します。<br>
                3. 強化したいアイテムを選び、XPを消費して購入・レベルアップします。</p>

                <h4>② ショップ装備の効果（永続適用）</h4>
                <p>・<b>⚔️ 攻撃の腕輪</b>: 基礎攻撃力が常時アップします。<br>
                ・<b>⏳ 時の砂時計</b>: 制限時間が常時延長されます。<br>
                ・<b>📜 賢者のペンダント</b>: 獲得EXPが常時増加します。<br>
                ※装備キャラのステータスに加えて常時合算適用されます！</p>
            `
        },
        'system': {
            categoryId: 'system',
            title: 'データ管理・ミッション・実績',
            icon: '☁️',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ いつでも' },
            summary: 'クラウドセーブによるバックアップとやり込み報酬！',
            quickCards: {
                benefit: 'クラウドに保存しておけば、別のスマホやPCへの引き継ぎも安心！デイリーミッション達成で毎日大量XPももらえるよ。',
                how: '「☁️ データ管理」からマイ学年変更・テーマ切替・クラウド保存ができるよ。',
                tip: '「🏆 実績・ギフト」に赤い「!」がついているときは、受け取れる報酬がある合図だよ！'
            },
            contentHtml: `
                <h4>① ☁️ クラウドセーブ（重要）</h4>
                <p>1. タイトル画面から<b>「☁️ データ管理」</b>を選択します。<br>
                2. <b>「クラウドに保存」</b>を押すと、現在のセーブデータが安全にサーバーへバックアップされ、固有の<b>引き継ぎID</b>が発行されます。<br>
                3. 別端末やブラウザを変更する際は、発行されたIDを入力して<b>「クラウドから復元」</b>を行うことでデータを引き継げます。<br>
                ※ブラウザのキャッシュ消去によるデータ消失を防ぐため、定期的な保存を推奨します。</p>

                <h4>② 📋 デイリーミッション＆実績（称号）</h4>
                <p>・毎日更新されるデイリーミッションを達成して「受取」を押すと、大量のXPを獲得できます。<br>
                ・特定条件（撃破数、討伐、育成など）を満たすと実績が解除され、豪華な称号とXPボーナスを受け取れます。</p>

                <h4>③ 🎁 ギフト＆🔑 ギフトコード</h4>
                <p>・<b>「🏆 実績・ギフト」</b>＞<b>「🔑 ギフトコード」</b>から、運営から配布された<b>8文字のコード</b>を入力すると、特別なキャラクター・持ち物・育成アイテム・XPなどを受け取れます。</p>
            `
        },
        'paint': {
            categoryId: 'special',
            title: 'ペイントクエスト',
            icon: '🎨',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ 1分' },
            summary: '60秒〜90秒の高速インク陣取りバトル！属性ブキとSP大逆転で盤面を塗りつぶそう！',
            quickCards: {
                benefit: 'たった1分でサクッと遊べる爽快インク陣取りバトル！友達のチームともQRコードで対決できるよ。',
                how: '3体チームで出撃し、クイズに正解して盤面を塗りつぶそう！下のキャラボタンで属性ブキをいつでも切替できるよ。',
                tip: '5コンボでたまるSP「メガペイントボム」と残り15秒のラストスパートで一気に大逆転をねらおう！'
            },
            contentHtml: `
                <h4>① ルールと遊び方</h4>
                <p>・3体チームで出撃し、制限時間内に盤面（7×7／9×9）を自分の色で広く塗ったチームの勝ち！<br>
                ・クイズに<b>すばやく正解</b>するほど、たくさんのマスを塗れるよ！<br>
                ・盤面の好きなマスをタップしておくと、その場所をねらって撃てるよ（未指定なら自動で最適な場所へ発射）。</p>

                <h4>② 属性ごとのブキ特性</h4>
                <p>・🔥 <b>ATK（ボム型）</b>: 周囲3×3マスをドカンと塗り替え！<br>
                ・💧 <b>TIME（レーザー型）</b>: タテ・ヨコ1列を貫通塗り＋制限時間延長！<br>
                ・⚡ <b>EXP（スプリンクラー型）</b>: 十字塗り＋3秒ごとに自動で周りを追加塗り！<br>
                ・✨ <b>ALL（スター型）</b>: 星形9マス塗り＋相手インクを確実に上書き！</p>

                <h4>③ ラストスパート＆SP大逆転</h4>
                <p>・5コンボごとに溜まるSPで<b>「メガペイントボム（最大15マス塗り）」</b>が発動！<br>
                ・残り15秒からは塗り範囲が拡大するラストスパート！QRコードで友達のチームとも対決できるよ！</p>
            `
        },
        'defense': {
            categoryId: 'special',
            title: 'キャッスルクエスト',
            icon: '🏰',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ 2〜3分' },
            summary: '手持ちキャラ最大6体を出撃！クイズでENをためて敵の城を押しつぶそう！',
            quickCards: {
                benefit: '手持ちキャラ最大6体が大行進するタワーディフェンス！全10ステージ＋エンドレス防衛でやりごたえバツグン！',
                how: 'クイズにせいかいしてEN（エネルギー）をため、光ったキャラボタンをタップして出撃させよう！',
                tip: '低コストのN/Rキャラを壁役にして、高コストのエースを後ろから守ると安定して勝てるよ！'
            },
            contentHtml: `
                <h4>① 遊び方</h4>
                <p>・最大6体のデッキを編成して出撃！（おすすめ自動編成ボタンもあるよ）<br>
                ・クイズに正解すると<b>出撃エネルギー（EN）</b>が溜まり、光ったキャラボタンをタップすると味方が次々に出撃！<br>
                ・敵の城のHPを0にすれば勝利！全10ステージ＋エンドレス防衛に挑戦しよう！</p>

                <h4>② レア度コストと属性ロール</h4>
                <p>・N(20EN)〜UR(60EN)のコスト制。低コストのN/Rキャラを壁役にして、高コストのエースを守るのがコツ！<br>
                ・🔥 <b>ATK</b>: 近接高火力＆クリティカル ／ 💧 <b>TIME</b>: 遠距離＆敵を遅くする<br>
                ・⚡ <b>EXP</b>: 範囲攻撃＆撃破時EN回収 ／ ✨ <b>ALL</b>: 範囲攻撃＆味方強化オーラ</p>

                <h4>③ 拠点キャノン（SP必殺技）</h4>
                <p>・5コンボで溜まるSPを使って、リーダー属性に応じた強力な拠点キャノンを発射できるよ！</p>
            `
        },
        'tycoon': {
            categoryId: 'special',
            title: 'ルームクエスト',
            icon: '🏠',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ コツコツ' },
            summary: '完全学習連動の秘密基地！クイズ正解でBCを生産して基地を増築＆転生しよう！',
            quickCards: {
                benefit: 'ふだんの他クエストの正解も自動で貯蔵庫にたまる秘密基地！強化ページ（📕📘）交換や転生でどんどん豪華になるよ。',
                how: '台座にお気に入りキャラを飾って、クイズ正解や「⚡ フィーバー学習」でBCを収穫・基地をひろげよう！',
                tip: '怪盗ボーナスや友達基地への潜入は負けても一切損しない完全ノーリスク！気軽にチャレンジしよう！'
            },
            contentHtml: `
                <h4>① 完全学習連動の秘密基地</h4>
                <p>・お気に入りの文房具キャラを基地の台座（最大16区画）に飾ろう！<br>
                ・放置ではなく<b>クイズに正解するたびにベースコイン（BC）が生産</b>されるよ！<br>
                ・他のクエストで勉強した分も「貯蔵庫」にたまり、基地を開いてまとめて収穫できるよ！</p>

                <h4>② シナジー＆フィーバー学習</h4>
                <p>・炎・水・雷コーナーに同じ属性を並べたり、👑<b>推し特設台座</b>に飾ると生産力が大幅アップ！<br>
                ・基地内の<b>「⚡ フィーバー学習（5問）」</b>では連続正解で最大<b>5倍</b>のBCを獲得！</p>

                <h4>③ 安心の怪盗ボーナス＆転生</h4>
                <p>・怪盗ボーナスチャンスや友達のQR基地潜入は、<b>負けてもBCやキャラを一切失わない完全ノーリスク</b>！勝てば記念スタンプやボーナスBCをGET！<br>
                ・BCは基地の増築・テーマ着せ替え・転生（永続倍率+50%）・強化ページ（📕📘）交換に使えるよ！</p>
            `
        },
        'pocket': {
            categoryId: 'special',
            title: 'カードクエスト',
            icon: '🃏',
            meta: { level: '🌱 初心者向け', levelType: 'easy', time: '⏱ じっくり' },
            summary: '焦らずじっくり考えられる3ポイント先取のターン制文房具カードバトル！',
            quickCards: {
                benefit: '1問20秒で焦らずじっくり遊べるターン制カード戦！自慢の6枚デッキをQRコードにして友達と対戦できるよ。',
                how: '毎ターン1問クイズに答えてエネルギーをつけ、ワザで相手カードをたおして先に3ポイント集めよう！',
                tip: '強化ページ（📕パワーアップ／📘きずぐすり）は手持ちを減らさず1試合に各1回グッズとして使えるよ！'
            },
            contentHtml: `
                <h4>① 3ポイント先取のカード戦</h4>
                <p>・所持キャラ6枚（合計コスト20以内）でデッキを組んで勝負！<br>
                ・相手カードを倒すとポイント獲得（N〜SRは<b>1pt</b>、強力なSSR・URは<b>2pt</b>）。先に<b>3pt</b>集めた方の勝ち！</p>

                <h4>② クイズでエネルギーをためてワザ発動</h4>
                <p>・毎ターン制限20秒のクイズに挑戦！正解でエネルギー+1（速答で+2）を好きな場のカードに付けよう。<br>
                ・強化ページ（📕パワーアップ／📘きずぐすり）は手持ちを減らさず1試合各1回グッズとして使えるよ！</p>

                <h4>③ 弱点＆QRデッキ対戦</h4>
                <p>・有利属性への攻撃は<b>+30ダメージ</b>！自分の自慢デッキをQRコードにして友達と対戦しよう！</p>
            `
        },
        'craft_survival': {
            categoryId: 'special',
            title: 'クラフトクエスト',
            icon: '🏕️',
            meta: { level: '🔥 中級者向け', levelType: 'mid', time: '⏱ じっくり' },
            summary: '昼に素材を集めて拠点をクラフト、夜にモンスターから守り抜け！目指せ99夜生存！',
            quickCards: {
                benefit: '昼はマイ拠点を自由にクラフト、夜はクイズで一斉防衛！毎朝自動セーブされるから毎日少しずつ99夜をめざせるよ。',
                how: '昼はクイズで木・石・魔石を採掘して壁やタレットを配置、夜はクイズ正解で迫るモンスターを迎撃しよう！',
                tip: '見張り台に手持ちキャラを配置すると自動で援護してくれるよ！Day 7 / 30 / 99のボス夜にそなえよう！'
            },
            contentHtml: `
                <h4>① 昼と夜のサバイバルサイクル</h4>
                <p>・<b>☀️ 昼フェーズ</b>: クイズで木(🪵)・石(🪨)・魔石(💎)を採掘し、7×7マスに壁・トラップ・タレット・見張り台を建築しよう！見張り台には所持キャラを最大4体配置できるよ！<br>
                ・<b>🌙 夜フェーズ</b>: 四方から迫るモンスターをクイズ正解の一斉攻撃で迎撃！焚き火を絶やさず朝まで守り抜こう！</p>

                <h4>② 中断セーブ＆ブラッドムーン</h4>
                <p>・夜明けごとに自動セーブされるので、毎日少しずつ進めて<b>Day 7 / Day 30 / Day 99</b>の節目ボス撃破を目指そう！<br>
                ・QRコードで友達の拠点を見学したり模擬防衛に挑戦することもできるよ！</p>
            `
        }
    }
};

// Reactive Game State Variables
export const rawData = {
    questions: [],
    characters: [],
    bosses: [],
    shopItems: [],
    typing: [],
    randomBosses: [],
    config: [],
    gifts: [],
    heldItems: [],
    limitedShop: []
};

export const playData = { 
    questions: [],
    qIndex: 0,
    currentBoss: null,
    isRevenge: false,
    activeOaths: [],
    activeReliefs: [],
    isRandom: false,
    isTyping: false,
    isCalculation: false,
    isSurvival: false, 
    typingTarget: null,
    typingIndex: 0,
    typingMissed: false, 
    calcType: null,
    calcMode: null,
    calcQuestions: [],
    calcQIndex: 0,
    calcInput: '',
    calcCorrect: 0,
    calcElapsed: 0,
    calcTimeLeft: 0,
    calcCountTarget: 0,
    context: null,
    selectedBossHp: null,
    currentQ: null,
    rogueQuestions: [],
    rogueEnemyCharId: null,
    handPreference: 'right'
};

export const gameState = { 
    score: 0,
    combo: 0,
    lives: 3,
    enemyHP: 100,
    maxHP: 100,
    timer: null,
    timeLeft: 0,
    maxTime: 10, 
    xp: 0,
    equippedParty: ['1', null, null],
    unlockedSlots: 1,
    // 旧コード後方互換プロパティ（メイン枠スロット0と常時双方向同期）
    get equipped() {
        return (this.equippedParty && this.equippedParty[0]) ? String(this.equippedParty[0]) : '1';
    },
    set equipped(val) {
        if (!Array.isArray(this.equippedParty)) this.equippedParty = ['1', null, null];
        this.equippedParty[0] = val ? String(val) : '1';
    },
    itemLevels: {},
    charaInventory: {},
    heldItemInventory: {},
    heldItemPityCount: 0,
    teamParty: [null, null, null],
    farm: {
        unlockedSlots: 3,
        slots: [null, null, null, null, null, null, null, null, null, null],
        totalCareCount: 0
    },
    stats: {
        totalPlay: 0,
        totalKill: 0,
        totalCorrect: 0,
        maxCombo: 0,
        loginDays: 0,
        achieved_perfect: false,
        achieved_speed: false,
        achieved_random: false,
        achieved_oath: false,
        achieved_evolve: false,
        achieved_reborn: false,
        achieved_calcA: false,
        achieved_calcS: false,
        achieved_boss20k: false,
        achieved_boss50k: false
    },
    subjectStats: {},
    unlockedTitles: [],
    claimedGifts: [], 
    claimedGiftCodes: [],
    revengeList: [],
    unitProgress: {},
    inventory: {
        redPages: 0,
        bluePages: 0,
        xpBookSmall: 0,
        xpBookMedium: 0,
        xpBookLarge: 0,
        xpBookExtraLarge: 0
    },
    calcRecords: {},
    studyel: getDefaultStudyelState(),
    avatar: {
        base: 0,
        skinColor: "#fcd34d",
        eyes: 0,
        mouth: 0,
        hair: 0,
        hairColor: "#1e293b",
        outfit: 0,
        accessory: 0,
        shoes: 0,
        msgId: 0
    },
    unlockedAvatars: [],
    unlockedThemes: [],
    theme: 'dark',
    paint: getDefaultPaintState(),
    defense: getDefaultDefenseState(),
    tycoon: getDefaultTycoonState(),
    pocket: getDefaultPocketState(),
    survivalCraft: getDefaultSurvivalCraftState(),
    tutorialSeen: getDefaultTutorialSeenState(),
    onboarding: getDefaultOnboardingState()
};

/**
 * オンボーディング進捗＆マイ学年の初期状態ファクトリ関数
 */
export function getDefaultOnboardingState() {
    return {
        myGrade: '',
        gradePrompted: false,
        steps: {
            play1: false,
            gacha1: false,
            nurture1: false
        },
        claimed: {
            play1: false,
            gacha1: false,
            nurture1: false
        },
        completed: false,
        dismissed: false
    };
}

/**
 * 新規5アドベンチャーモードの初期状態ファクトリ関数群
 */
export function getDefaultTutorialSeenState() {
    return {
        paint: { slides: false, tour: false },
        defense: { slides: false, tour: false },
        tycoon: { slides: false, tour: false },
        pocket: { slides: false, tour: false },
        craft_survival: { slides: false, tour: false }
    };
}

export function getDefaultPaintState() {
    return {
        bestAreaPct: 0,
        wins: { easy: 0, normal: 0, hard: 0, friend: 0 },
        currentStreak: 0,
        bestStreak: 0,
        colorTheme: 'blue_orange'
    };
}

export function getDefaultDefenseState() {
    return {
        deck: ['1', null, null, null, null, null],
        maxClearedStage: 0,
        stageStars: {},
        endlessBestWave: 0,
        totalWins: 0
    };
}

export function getDefaultTycoonState() {
    return {
        bc: 0,
        storedBc: 0,
        totalEarnedBc: 0,
        totalQuizProduced: 0,
        rebirths: 0,
        unlockedPlots: 4,
        themeId: 'wood_room',
        unlockedThemes: ['wood_room'],
        plots: Array.from({ length: 16 }, (_, idx) => ({
            c: idx === 0 ? '1' : null,
            lv: 1,
            t: idx === 0 ? 'OSHI' : 'FREE'
        })),
        pendingRaid: false,
        raidCounter: 0,
        dailyPageExchanged: { date: '', count: 0 },
        dailyPeakPerQuiz: { date: '', value: 0 },
        dailyRaidPages: { date: '', count: 0 },
        stamps: []
    };
}

export function getDefaultPocketState() {
    return {
        deck: ['1', null, null, null, null, null],
        rankPoints: 0,
        wins: 0,
        losses: 0,
        bestStreak: 0,
        currentStreak: 0
    };
}

export function getDefaultSurvivalCraftState() {
    return {
        bestDay: 0,
        totalNightsSurvived: 0,
        activeRun: null,
        cheeredStamps: [],
        pendingCheerBonus: { w: 0, s: 0, m: 0 }
    };
}

/**
 * スタディエルの初期状態オブジェクトを生成するヘルパー関数
 */
export function getDefaultStudyelState(generation = 1, history = []) {
    return {
        stage: 1,            // 1:タマゴ, 2:幼体, 3:若体, 4:成体, 5:超越
        totalCorrect: 0,     // 累計正解数 (0〜3000+)
        nextMilestone: 100,  // 次回節目ボーナス基準値
        generation: generation, // 世代数
        categories: {
            science: 0,      // 理系正解数
            humanities: 0,   // 文系正解数
            general: 0       // その他正解数
        },
        trainingStats: {
            totalAttempts: 0,    // 正誤問わず解答試行総数
            totalCorrect: 0,     // 幼体・若体期正解数
            totalTimeSpent: 0,   // 総解答秒数
            maxCombo: 0,         // 最大コンボ数
            totalGradeWeight: 0  // 学年係数累計
        },
        finalStats: {
            formId: null,        // 成体ID (例: studyel_science_gen1)
            name: '',            // 成体表示名
            baseValue: 1.50,     // 現在の補正値 (最大3.00)
            bonusTime: 0.0,      // 追加秒数
            bonusDamage: 0.0,    // コンボ追加ダメージ率
            level: 1             // 覚醒初期レベル
        },
        history: Array.isArray(history) ? history : [] // 歴代成体IDリスト
    };
}

export const dailyMissions = {
    date: "",
    progress: { play: 0, kill: 0, correct: 0, maxCombo: 0, enhance: 0, typing: 0, calc: 0, gacha: 0, shop: 0 },
    claimed: { play: false, kill: false, correct: false, maxCombo: false, enhance: false, typing: false, calc: false, gacha: false, shop: false, allClear: false }
};

export const rogueData = {
    floor: 1,
    steps: 0,
    maxSteps: 50,
    playerX: 600,
    playerY: 600,
    mapWidth: 1200,
    mapHeight: 1200,
    earnedXp: 0,
    exploreLevel: 1,
    atkBuff: 1.0,
    bonusSteps: 0,
    active: false,
    tileSize: 32,
    isAnimating: false,
    shopBought: false,
    maxLives: 3,
    isBossBattle: false,
    // オープンワールド用拡張プロパティ
    enemies: [],
    objects: [],
    startPos: { x: 600, y: 600 },
    goalPos: { x: 600, y: 120 },
    accumulatedDist: 0,
    invincibleUntil: 0,
    playerHistory: [],
    lastEncounterEnemyId: null,
    currentShopEntity: null,
    isPaused: false
};

// Runtime UI / Game Flags
export const runtimeState = {
    currentUserId: "",
    saveRevision: 0,
    currentCategory: null,
    viewingCharaId: null,
    isGameActive: false,
    isPaused: false,
    tempOaths: [],
    tempReliefs: [],
    oathOrigin: 'normal',
    currentShopTab: 'buy',
    countdownTimer: null,
    appModalResolve: null,
    isMuted: true,
    selectedMaterialIds: [],
    selectedBookType: null,
    selectedBookCount: 0,
    zukanCurrentFilter: 'ALL',
    zukanCurrentSort: 'default'
};

// Safe Storage Helpers (Safari Private Mode / Sandboxed iframe fallback)
const _memoryStorage = new Map();
function safeStorageGet(key) {
    try {
        const val = localStorage.getItem(key);
        return val !== null ? val : (_memoryStorage.has(key) ? _memoryStorage.get(key) : null);
    } catch (e) {
        return _memoryStorage.has(key) ? _memoryStorage.get(key) : null;
    }
}
function safeStorageSet(key, value) {
    const strVal = String(value);
    _memoryStorage.set(key, strVal);
    try {
        localStorage.setItem(key, strVal);
    } catch (e) {}
}

export function getSaveRevision() {
    const raw = runtimeState.saveRevision || parseInt(safeStorageGet('sq_save_revision') || '0', 10) || 0;
    const rev = Math.max(0, Math.floor(Number(raw) || 0));
    runtimeState.saveRevision = rev;
    return rev;
}

export function setSaveRevision(rev) {
    const next = Math.max(0, Math.floor(Number(rev) || 0));
    runtimeState.saveRevision = next;
    safeStorageSet('sq_save_revision', String(next));
}

// Data Management Functions
export function initUserId() {
    let id = safeStorageGet('sq_user_id');
    if (!id) {
        id = Math.random().toString(36).substring(2, 10);
        safeStorageSet('sq_user_id', id);
    }
    runtimeState.currentUserId = id;
    getSaveRevision();
}

export function loadSaveData() {
    const safeParse = (key, defaultVal) => {
        try {
            const raw = safeStorageGet(key);
            if (raw === null || raw === undefined || raw === "undefined") return defaultVal;
            let parsed = JSON.parse(raw);
            if (typeof parsed === 'string') {
                try { parsed = JSON.parse(parsed); } catch(e){}
            }
            return parsed || defaultVal;
        } catch (e) {
            return defaultVal;
        }
    };

    try {
        gameState.xp = parseInt(safeStorageGet('sq_xp') || '0', 10);
    } catch(e) {
        gameState.xp = 0;
    }
    // キャラクター所持データ・ショップ強化レベルのロード（装備・ファーム検証より先に復元）
    const loadedCharaInv = safeParse('sq_inventory', {});
    gameState.charaInventory = (loadedCharaInv && typeof loadedCharaInv === 'object' && !Array.isArray(loadedCharaInv)) ? loadedCharaInv : {};
    const loadedItemLevels = safeParse('sq_items_v2', {});
    gameState.itemLevels = (loadedItemLevels && typeof loadedItemLevels === 'object' && !Array.isArray(loadedItemLevels)) ? loadedItemLevels : {};

    // スロット解放数および装備パーティーのロードとマイグレーション
    const loadedSlots = parseInt(safeStorageGet('sq_unlocked_slots') || '1', 10);
    gameState.unlockedSlots = Math.min(3, Math.max(1, isNaN(loadedSlots) ? 1 : loadedSlots));

    const loadedEquippedParty = safeParse('sq_equipped_party', null);
    if (Array.isArray(loadedEquippedParty) && loadedEquippedParty.length === 3) {
        gameState.equippedParty = [
            (loadedEquippedParty[0] && gameState.charaInventory[loadedEquippedParty[0]]) ? String(loadedEquippedParty[0]) : (safeStorageGet('sq_equip') || '1'),
            (gameState.unlockedSlots >= 2 && loadedEquippedParty[1] && gameState.charaInventory[loadedEquippedParty[1]]) ? String(loadedEquippedParty[1]) : null,
            (gameState.unlockedSlots >= 3 && loadedEquippedParty[2] && gameState.charaInventory[loadedEquippedParty[2]]) ? String(loadedEquippedParty[2]) : null
        ];
    } else {
        const oldEquipped = safeStorageGet('sq_equip') || '1';
        gameState.equippedParty = [String(oldEquipped), null, null];
    }

    // ファーム（牧場）データのロードとマイグレーション
    const loadedFarm = safeParse('sq_farm', null);
    if (loadedFarm && typeof loadedFarm === 'object') {
        const farmUnlocked = Math.min(FARM_MAX_SLOTS, Math.max(FARM_DEFAULT_SLOTS, parseInt(loadedFarm.unlockedSlots, 10) || FARM_DEFAULT_SLOTS));
        const rawSlots = Array.isArray(loadedFarm.slots) ? loadedFarm.slots : [];
        const slots = [];
        for (let i = 0; i < FARM_MAX_SLOTS; i++) {
            const charId = rawSlots[i];
            if (charId && gameState.charaInventory && gameState.charaInventory[charId]) {
                slots.push(String(charId));
            } else {
                slots.push(null);
            }
        }
        gameState.farm = {
            unlockedSlots: farmUnlocked,
            slots: slots,
            totalCareCount: Math.max(0, parseInt(loadedFarm.totalCareCount, 10) || 0)
        };
    } else {
        gameState.farm = {
            unlockedSlots: FARM_DEFAULT_SLOTS,
            slots: Array(FARM_MAX_SLOTS).fill(null),
            totalCareCount: 0
        };
    }

    // 持ち物（HeldItems）データのロード
    const loadedHeldItems = safeParse('sq_held_items', {});
    gameState.heldItemInventory = (loadedHeldItems && typeof loadedHeldItems === 'object') ? loadedHeldItems : {};
    const rawHeldItemPity = parseInt(safeStorageGet('sq_held_item_pity'), 10);
    gameState.heldItemPityCount = Number.isFinite(rawHeldItemPity)
        ? Math.max(0, Math.min(HELD_ITEM_PITY_MAX, rawHeldItemPity))
        : 0;
    
    // 【多段自動復旧ネット】
    // もし charaInventory が空、または破損している場合、直近のバックアップまたは旧キーから復元を試行
    if (!gameState.charaInventory || Object.keys(gameState.charaInventory).length === 0) {
        // 1. 自動バックアップ (sq_save_backup) からの自動復元試行
        const backupRaw = safeStorageGet('sq_save_backup');
        if (backupRaw) {
            try {
                const backup = JSON.parse(backupRaw);
                if (backup && backup.charaInventory && Object.keys(backup.charaInventory).length > 0) {
                    console.log('[SQ-Restore] 自動バックアップ (sq_save_backup) から生徒データを自動復元しました。');
                    gameState.charaInventory = backup.charaInventory;
                    if (backup.xp && !gameState.xp) gameState.xp = parseInt(backup.xp, 10);
                    if (backup.itemLevels && (!gameState.itemLevels || Object.keys(gameState.itemLevels).length === 0)) gameState.itemLevels = backup.itemLevels;
                    if (backup.unlockedSlots) gameState.unlockedSlots = Math.min(3, Math.max(1, parseInt(backup.unlockedSlots, 10) || 1));
                    if (Array.isArray(backup.equippedParty)) {
                        gameState.equippedParty = backup.equippedParty;
                    } else if (backup.equipped) {
                        gameState.equippedParty = [String(backup.equipped), null, null];
                    }
                    if (backup.stats && (!gameState.stats || gameState.stats.totalPlay === 0)) gameState.stats = backup.stats;
                    if (backup.unlockedTitles && (!gameState.unlockedTitles || gameState.unlockedTitles.length === 0)) gameState.unlockedTitles = backup.unlockedTitles;
                    if (backup.inventory && (!gameState.inventory || gameState.inventory.redPages === 0)) gameState.inventory = backup.inventory;
                    if (backup.farm && typeof backup.farm === 'object') gameState.farm = backup.farm;
                    if (backup.heldItemInventory && typeof backup.heldItemInventory === 'object') gameState.heldItemInventory = backup.heldItemInventory;
                    if (typeof backup.heldItemPityCount === 'number' && Number.isFinite(backup.heldItemPityCount)) {
                        gameState.heldItemPityCount = Math.max(0, Math.min(HELD_ITEM_PITY_MAX, Math.floor(backup.heldItemPityCount)));
                    }
                    if (Array.isArray(backup.claimedGiftCodes) && !safeStorageGet('sq_claimed_gift_codes')) {
                        safeStorageSet('sq_claimed_gift_codes', JSON.stringify(backup.claimedGiftCodes));
                    }
                    // 復元した正常データをメインストレージへ再保存
                    safeStorageSet('sq_inventory', JSON.stringify(gameState.charaInventory));
                    safeStorageSet('sq_held_items', JSON.stringify(gameState.heldItemInventory || {}));
                    safeStorageSet('sq_held_item_pity', String(gameState.heldItemPityCount || 0));
                    safeStorageSet('sq_xp', gameState.xp);
                    safeStorageSet('sq_items_v2', JSON.stringify(gameState.itemLevels));
                }
            } catch (e) {
                console.warn('[SQ-Restore] バックアップ自動復元失敗:', e);
            }
        }

        // 2. 旧キー (sq_charas) からの救出復元
        if (!gameState.charaInventory || Object.keys(gameState.charaInventory).length === 0) {
            const oldCharas = safeStorageGet('sq_charas');
            if (oldCharas) {
                try {
                    const idList = JSON.parse(oldCharas);
                    if (Array.isArray(idList) && idList.length > 0) {
                        idList.forEach(id => {
                            gameState.charaInventory[id] = { level: 1, count: 1, exp: 0 };
                        });
                        safeStorageSet('sq_inventory', JSON.stringify(gameState.charaInventory));
                        console.log('[SQ-Restore] 旧キャラキー (sq_charas) から復元しました。');
                    }
                } catch(e) {}
            }
        }

        // 3. 最低保証（新規プレイまたは復旧データ無しの初期状態）
        if (!gameState.charaInventory || Object.keys(gameState.charaInventory).length === 0) {
            gameState.charaInventory = { "1": { level: 1, count: 1, exp: 0 } };
        }
    }
    
    // 全所持キャラクターのレベル最低値保証（Lv.1未満または未設定ならLv.1に補正）
    if (gameState.charaInventory) {
        Object.keys(gameState.charaInventory).forEach(id => {
            const item = gameState.charaInventory[id];
            if (item) {
                if (typeof item.level !== 'number' || item.level < 1) item.level = 1;
                if (typeof item.count !== 'number' || !Number.isFinite(item.count) || item.count < 0) item.count = 0;
                else item.count = Math.floor(item.count);
                item.exp = (typeof item.exp === 'number' && item.exp > 0) ? Math.ceil(item.exp) : 0;
                if (item.heldItem === undefined) item.heldItem = null;
            }
        });
    }
    
    gameState.stats = safeParse('sq_stats', {
        totalPlay: 0,
        totalKill: 0,
        totalCorrect: 0,
        maxCombo: 0,
        loginDays: 0,
        achieved_perfect: false,
        achieved_speed: false,
        achieved_random: false,
        achieved_oath: false,
        achieved_evolve: false,
        achieved_reborn: false,
        achieved_calcA: false
    });
    gameState.subjectStats = safeParse('sq_subject_stats', {});
    gameState.unlockedTitles = safeParse('sq_titles', []);
    gameState.claimedGifts = safeParse('sq_claimed_gifts', []);
    const loadedGiftCodes = safeParse('sq_claimed_gift_codes', []);
    gameState.claimedGiftCodes = Array.isArray(loadedGiftCodes) ? loadedGiftCodes : [];
    gameState.revengeList = safeParse('sq_revenge', []);
    gameState.unitProgress = safeParse('sq_unit_progress', {});
    gameState.calcRecords = safeParse('sq_calc_records', {});
    
    // チームバトル用パーティーデータのロードと検証
    const loadedParty = safeParse('sq_team_party', [null, null, null]);
    if (Array.isArray(loadedParty) && loadedParty.length === 3) {
        gameState.teamParty = [
            (loadedParty[0] && gameState.charaInventory[loadedParty[0]]) ? String(loadedParty[0]) : null,
            (loadedParty[1] && gameState.charaInventory[loadedParty[1]]) ? String(loadedParty[1]) : null,
            (loadedParty[2] && gameState.charaInventory[loadedParty[2]]) ? String(loadedParty[2]) : null
        ];
    } else {
        gameState.teamParty = [null, null, null];
    }
    
    // デフォルト編成（もし未編成かつ装備キャラがいる場合、前衛にセット）
    if (!gameState.teamParty[0] && gameState.equipped && gameState.charaInventory[gameState.equipped]) {
        gameState.teamParty[0] = String(gameState.equipped);
    }
    
    const loadedInv = safeParse('sq_item_inventory', {});
    gameState.inventory = {
        redPages: Number(loadedInv.redPages) || 0,
        bluePages: Number(loadedInv.bluePages) || 0,
        xpBookSmall: Number(loadedInv.xpBookSmall) || 0,
        xpBookMedium: Number(loadedInv.xpBookMedium) || 0,
        xpBookLarge: Number(loadedInv.xpBookLarge) || 0,
        xpBookExtraLarge: Number(loadedInv.xpBookExtraLarge) || 0
    };
    
    try {
        const parsedMissions = safeParse('sq_missions', {
            date: "",
            progress: { play: 0, kill: 0, correct: 0, maxCombo: 0, enhance: 0, typing: 0, calc: 0, gacha: 0, shop: 0 },
            claimed: { play: false, kill: false, correct: false, maxCombo: false, enhance: false, typing: false, calc: false, gacha: false, shop: false, allClear: false }
        });
        dailyMissions.date = parsedMissions.date || "";
        dailyMissions.progress = parsedMissions.progress || { play: 0, kill: 0, correct: 0, maxCombo: 0, enhance: 0, typing: 0, calc: 0, gacha: 0, shop: 0 };
        dailyMissions.claimed = parsedMissions.claimed || { play: false, kill: false, correct: false, maxCombo: false, enhance: false, typing: false, calc: false, gacha: false, shop: false, allClear: false };
    } catch(e) {}

    // スタディエル育成データのロードと安全な初期値フォールバック復元
    const loadedStudyel = safeParse('sq_studyel', null);
    if (loadedStudyel && typeof loadedStudyel === 'object') {
        gameState.studyel = Object.assign(getDefaultStudyelState(loadedStudyel.generation || 1, loadedStudyel.history || []), loadedStudyel);
        if (!gameState.studyel.categories) gameState.studyel.categories = { science: 0, humanities: 0, general: 0 };
        if (!gameState.studyel.trainingStats) gameState.studyel.trainingStats = { totalAttempts: 0, totalCorrect: 0, totalTimeSpent: 0, maxCombo: 0, totalGradeWeight: 0 };
        if (!gameState.studyel.finalStats) gameState.studyel.finalStats = { formId: null, name: '', baseValue: 1.50, bonusTime: 0.0, bonusDamage: 0.0, level: 1 };
        if (!Array.isArray(gameState.studyel.history)) gameState.studyel.history = [];
    } else {
        gameState.studyel = getDefaultStudyelState();
    }

    // アバター設定データのロード（既存データ非破壊・shoes未定義時は0へ安全補完）
    const loadedAvatar = safeParse('sq_avatar', null);
    if (loadedAvatar && typeof loadedAvatar === 'object') {
        gameState.avatar = Object.assign({
            base: 0, skinColor: "#fcd34d", eyes: 0, mouth: 0, hair: 0, hairColor: "#1e293b", outfit: 0, accessory: 0, shoes: 0, msgId: 0
        }, loadedAvatar);
        gameState.avatar.shoes = Math.max(0, parseInt(gameState.avatar.shoes, 10) || 0);
    }

    // アンロック済みアバターパーツIDリストのロード
    const backupForCosmetics = safeParse('sq_save_backup', null);
    const loadedUnlockedAvatars = safeParse('sq_unlocked_avatars', backupForCosmetics?.unlockedAvatars || []);
    gameState.unlockedAvatars = Array.isArray(loadedUnlockedAvatars) ? loadedUnlockedAvatars : [];

    // アンロック済み背景テーマIDリストのロード
    const loadedUnlockedThemes = safeParse('sq_unlocked_themes', backupForCosmetics?.unlockedThemes || []);
    gameState.unlockedThemes = Array.isArray(loadedUnlockedThemes) ? loadedUnlockedThemes : [];

    // 環境設定（テーマ）のロード（解放済みマルチテーマ対応・未解放時はdarkへ安全フォールバック）
    const loadedTheme = safeStorageGet('sq_theme') || backupForCosmetics?.theme || 'dark';
    gameState.theme = resolveValidThemeId(loadedTheme, gameState.unlockedThemes);
    if (typeof window !== 'undefined' && typeof window.applyTheme === 'function') {
        window.applyTheme(gameState.theme);
    }

    // 新規5アドベンチャーモードのロードと正規化
    const backupForAdv = safeParse('sq_save_backup', null);
    gameState.paint = normalizePaintState(safeParse('sq_paint', backupForAdv?.paint || null));
    gameState.defense = normalizeDefenseState(safeParse('sq_defense', backupForAdv?.defense || null));
    gameState.tycoon = normalizeTycoonState(safeParse('sq_tycoon', backupForAdv?.tycoon || null));
    gameState.pocket = normalizePocketState(safeParse('sq_pocket', backupForAdv?.pocket || null));
    gameState.survivalCraft = normalizeSurvivalCraftState(safeParse('sq_survival_craft', backupForAdv?.survivalCraft || null));
    gameState.tutorialSeen = normalizeTutorialSeenState(safeParse('sq_tutorial_seen', backupForAdv?.tutorialSeen || null));

    // オンボーディング進捗＆マイ学年のロード（プレイ実績のある既存ベテランは自動完了扱いで邪魔しない）
    const rawOnboarding = safeParse('sq_onboarding', backupForAdv?.onboarding || null);
    if (rawOnboarding && typeof rawOnboarding === 'object') {
        gameState.onboarding = normalizeOnboardingState(rawOnboarding);
    } else {
        const ownedCount = Object.keys(gameState.charaInventory || {}).length;
        const hasPlayed = (Number(gameState.stats?.totalPlay) || 0) > 0 || (Number(gameState.stats?.totalCorrect) || 0) > 0;
        const hasMultiDayLogin = (Number(gameState.stats?.loginDays) || 0) >= 2;
        const isExistingVeteran = ownedCount >= 2 || hasPlayed || hasMultiDayLogin;
        if (isExistingVeteran) {
            gameState.onboarding = {
                myGrade: '',
                gradePrompted: true,
                steps: { play1: true, gacha1: true, nurture1: true },
                claimed: { play1: true, gacha1: true, nurture1: true },
                completed: true,
                dismissed: false
            };
        } else {
            gameState.onboarding = getDefaultOnboardingState();
        }
    }

    if (typeof window !== 'undefined' && typeof window.StudyelEngine?.restoreCharacters === 'function') {
        window.StudyelEngine.restoreCharacters();
    }
}

export function normalizeOnboardingState(raw) {
    const def = getDefaultOnboardingState();
    if (!raw || typeof raw !== 'object') return def;
    const stepsSrc = (raw.steps && typeof raw.steps === 'object') ? raw.steps : {};
    const claimedSrc = (raw.claimed && typeof raw.claimed === 'object') ? raw.claimed : {};
    const steps = {
        play1: Boolean(stepsSrc.play1),
        gacha1: Boolean(stepsSrc.gacha1),
        nurture1: Boolean(stepsSrc.nurture1)
    };
    const claimed = {
        play1: Boolean(claimedSrc.play1),
        gacha1: Boolean(claimedSrc.gacha1),
        nurture1: Boolean(claimedSrc.nurture1)
    };
    const completed = Boolean(raw.completed) || (steps.play1 && steps.gacha1 && steps.nurture1 && claimed.play1 && claimed.gacha1 && claimed.nurture1);
    return {
        myGrade: typeof raw.myGrade === 'string' ? raw.myGrade.trim() : '',
        gradePrompted: Boolean(raw.gradePrompted) || completed,
        steps,
        claimed,
        completed,
        dismissed: Boolean(raw.dismissed)
    };
}

export function normalizeTutorialSeenState(raw) {
    const def = getDefaultTutorialSeenState();
    if (!raw || typeof raw !== 'object') return def;
    const out = {};
    Object.keys(def).forEach(modeKey => {
        const src = raw[modeKey];
        out[modeKey] = {
            slides: Boolean(src && typeof src === 'object' && src.slides),
            tour: Boolean(src && typeof src === 'object' && src.tour)
        };
    });
    return out;
}

export function normalizePaintState(raw) {
    const def = getDefaultPaintState();
    if (!raw || typeof raw !== 'object') return def;
    return {
        bestAreaPct: Math.max(0, Math.min(100, Number(raw.bestAreaPct) || 0)),
        wins: Object.assign({}, def.wins, (raw.wins && typeof raw.wins === 'object') ? raw.wins : {}),
        currentStreak: Math.max(0, parseInt(raw.currentStreak, 10) || 0),
        bestStreak: Math.max(0, parseInt(raw.bestStreak, 10) || 0),
        colorTheme: typeof raw.colorTheme === 'string' ? raw.colorTheme : 'blue_orange'
    };
}

export function normalizeDefenseState(raw) {
    const def = getDefaultDefenseState();
    if (!raw || typeof raw !== 'object') return def;
    const rawDeck = Array.isArray(raw.deck) ? raw.deck : def.deck;
    const deck = Array.from({ length: 6 }, (_, i) => {
        const id = rawDeck[i];
        return (id && gameState.charaInventory && gameState.charaInventory[String(id)]) ? String(id) : null;
    });
    if (!deck.some(Boolean)) deck[0] = (gameState.equipped && gameState.charaInventory[gameState.equipped]) ? String(gameState.equipped) : '1';
    return {
        deck,
        maxClearedStage: Math.max(0, parseInt(raw.maxClearedStage, 10) || 0),
        stageStars: (raw.stageStars && typeof raw.stageStars === 'object') ? raw.stageStars : {},
        endlessBestWave: Math.max(0, parseInt(raw.endlessBestWave, 10) || 0),
        totalWins: Math.max(0, parseInt(raw.totalWins, 10) || 0)
    };
}

export function normalizeTycoonState(raw) {
    const def = getDefaultTycoonState();
    if (!raw || typeof raw !== 'object') return def;
    const unlockedPlots = Math.min(16, Math.max(4, parseInt(raw.unlockedPlots, 10) || 4));
    const rawPlots = Array.isArray(raw.plots) ? raw.plots : [];
    const seen = new Set();
    const plots = Array.from({ length: 16 }, (_, idx) => {
        const src = rawPlots[idx] && typeof rawPlots[idx] === 'object' ? rawPlots[idx] : {};
        let cId = src.c ? String(src.c) : null;
        if (cId && (!gameState.charaInventory || !gameState.charaInventory[cId] || seen.has(cId))) {
            cId = null;
        }
        if (cId) seen.add(cId);
        const lv = Math.min(5, Math.max(1, parseInt(src.lv, 10) || 1));
        const allowedT = ['FREE', 'ATK', 'TIME', 'EXP', 'OSHI'];
        const t = allowedT.includes(src.t) ? src.t : (idx === 0 ? 'OSHI' : 'FREE');
        return { c: cId, lv, t };
    });
    const themes = Array.isArray(raw.unlockedThemes) && raw.unlockedThemes.length > 0 ? Array.from(new Set(raw.unlockedThemes)) : ['wood_room'];
    if (!themes.includes('wood_room')) themes.unshift('wood_room');
    const stamps = Array.isArray(raw.stamps) ? raw.stamps.slice(-30) : [];
    return {
        bc: Math.max(0, Math.floor(Number(raw.bc) || 0)),
        storedBc: Math.max(0, Math.floor(Number(raw.storedBc) || 0)),
        totalEarnedBc: Math.max(0, Math.floor(Number(raw.totalEarnedBc) || 0)),
        totalQuizProduced: Math.max(0, parseInt(raw.totalQuizProduced, 10) || 0),
        rebirths: Math.max(0, parseInt(raw.rebirths, 10) || 0),
        unlockedPlots,
        themeId: themes.includes(raw.themeId) ? raw.themeId : 'wood_room',
        unlockedThemes: themes,
        plots,
        pendingRaid: Boolean(raw.pendingRaid),
        raidCounter: Math.max(0, parseInt(raw.raidCounter, 10) || 0),
        dailyPageExchanged: (raw.dailyPageExchanged && typeof raw.dailyPageExchanged === 'object')
            ? { date: String(raw.dailyPageExchanged.date || ''), count: Math.max(0, parseInt(raw.dailyPageExchanged.count, 10) || 0) }
            : { date: '', count: 0 },
        dailyPeakPerQuiz: (raw.dailyPeakPerQuiz && typeof raw.dailyPeakPerQuiz === 'object')
            ? { date: String(raw.dailyPeakPerQuiz.date || ''), value: Math.max(0, Math.floor(Number(raw.dailyPeakPerQuiz.value) || 0)) }
            : { date: '', value: 0 },
        dailyRaidPages: (raw.dailyRaidPages && typeof raw.dailyRaidPages === 'object')
            ? { date: String(raw.dailyRaidPages.date || ''), count: Math.max(0, parseInt(raw.dailyRaidPages.count, 10) || 0) }
            : { date: '', count: 0 },
        stamps
    };
}

export function normalizePocketState(raw) {
    const def = getDefaultPocketState();
    if (!raw || typeof raw !== 'object') return def;
    const rawDeck = Array.isArray(raw.deck) ? raw.deck : def.deck;
    const deck = Array.from({ length: 6 }, (_, i) => {
        const id = rawDeck[i];
        return (id && gameState.charaInventory && gameState.charaInventory[String(id)]) ? String(id) : null;
    });
    if (!deck.some(Boolean)) deck[0] = (gameState.equipped && gameState.charaInventory[gameState.equipped]) ? String(gameState.equipped) : '1';
    return {
        deck,
        rankPoints: Math.max(0, parseInt(raw.rankPoints, 10) || 0),
        wins: Math.max(0, parseInt(raw.wins, 10) || 0),
        losses: Math.max(0, parseInt(raw.losses, 10) || 0),
        bestStreak: Math.max(0, parseInt(raw.bestStreak, 10) || 0),
        currentStreak: Math.max(0, parseInt(raw.currentStreak, 10) || 0)
    };
}

export function normalizeSurvivalCraftState(raw) {
    const def = getDefaultSurvivalCraftState();
    if (!raw || typeof raw !== 'object') return def;
    let activeRun = null;
    if (raw.activeRun && typeof raw.activeRun === 'object' && Number(raw.activeRun.day) >= 1) {
        const r = raw.activeRun;
        const cleanGuards = {};
        if (r.guards && typeof r.guards === 'object') {
            Object.keys(r.guards).forEach(k => {
                const cId = String(r.guards[k]);
                if (gameState.charaInventory && gameState.charaInventory[cId]) {
                    cleanGuards[k] = cId;
                }
            });
        }
        activeRun = {
            day: Math.max(1, parseInt(r.day, 10) || 1),
            phase: r.phase === 'night' ? 'day' : 'day', // 強制終了時は安全に朝フェーズから再開
            ap: Math.min(5, Math.max(0, parseInt(r.ap, 10) ?? 5)),
            grade: String(r.grade || '小3'),
            subject: String(r.subject || 'ALL'),
            unit: String(r.unit || 'ALL'),
            baseHp: Math.max(1, Math.floor(Number(r.baseHp) || 500)),
            baseMaxHp: Math.max(500, Math.floor(Number(r.baseMaxHp) || 500)),
            res: {
                w: Math.max(0, parseInt(r.res?.w, 10) || 0),
                s: Math.max(0, parseInt(r.res?.s, 10) || 0),
                m: Math.max(0, parseInt(r.res?.m, 10) || 0)
            },
            tiles: Array.isArray(r.tiles) ? r.tiles.filter(t => Array.isArray(t) && t.length >= 4) : [],
            guards: cleanGuards,
            pendingXp: Math.max(0, Math.floor(Number(r.pendingXp) || 0))
        };
    }
    const cheeredStamps = Array.isArray(raw.cheeredStamps)
        ? Array.from(new Set(raw.cheeredStamps.map(s => String(s || '').trim()).filter(Boolean))).slice(-30)
        : [];
    const rawPending = (raw.pendingCheerBonus && typeof raw.pendingCheerBonus === 'object') ? raw.pendingCheerBonus : {};
    const pendingCheerBonus = {
        w: Math.min(20, Math.max(0, parseInt(rawPending.w, 10) || 0)),
        s: Math.min(20, Math.max(0, parseInt(rawPending.s, 10) || 0)),
        m: Math.min(20, Math.max(0, parseInt(rawPending.m, 10) || 0))
    };
    return {
        bestDay: Math.max(0, parseInt(raw.bestDay, 10) || 0),
        totalNightsSurvived: Math.max(0, parseInt(raw.totalNightsSurvived, 10) || 0),
        activeRun,
        cheeredStamps,
        pendingCheerBonus
    };
}

let _saveDebounceTimer = null;
let _saveFlushHooksBound = false;

function ensureSaveFlushHooks() {
    if (_saveFlushHooksBound) return;
    _saveFlushHooksBound = true;
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('pagehide', () => flushScheduledSave());
        window.addEventListener('beforeunload', () => flushScheduledSave());
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') flushScheduledSave();
        });
    }
}

/**
 * 連続クイズ解答時の同期 localStorage 書込スパイクを抑えるデバウンス保存
 * （タブ離脱・アプリ切替・明示 saveGame() 時に自動フラッシュしてデータ損失をゼロに保つ）
 * @param {number} [delayMs=1500]
 */
export function scheduleSaveGame(delayMs = 1500) {
    ensureSaveFlushHooks();
    if (_saveDebounceTimer !== null) {
        clearTimeout(_saveDebounceTimer);
        _saveDebounceTimer = null;
    }
    const wait = Math.max(0, Number(delayMs) || 0);
    _saveDebounceTimer = setTimeout(() => {
        _saveDebounceTimer = null;
        saveGame();
    }, wait);
}

/**
 * 待機中のデバウンス保存があれば即座に同期実行する
 */
export function flushScheduledSave() {
    if (_saveDebounceTimer !== null) {
        clearTimeout(_saveDebounceTimer);
        _saveDebounceTimer = null;
        saveGame();
    }
}

export function saveGame() {
    if (_saveDebounceTimer !== null) {
        clearTimeout(_saveDebounceTimer);
        _saveDebounceTimer = null;
    }

    // 【最優先・絶対厳守安全ガード】
    // charaInventory が未定義、オブジェクトでない、または空の場合はセーブデータ破壊を防ぐため即座に保存を中断
    if (!gameState.charaInventory || typeof gameState.charaInventory !== 'object' || Object.keys(gameState.charaInventory).length === 0) {
        console.warn('[SQ-Security] セーブデータの保護ガードが作動しました: charaInventory が空または未ロードのため saveGame を中断しました。');
        return;
    }

    // メインセーブデータの安全書き込み
    safeStorageSet('sq_xp', gameState.xp);
    safeStorageSet('sq_equipped_party', JSON.stringify(gameState.equippedParty));
    safeStorageSet('sq_unlocked_slots', String(gameState.unlockedSlots || 1));
    safeStorageSet('sq_equip', (gameState.equippedParty && gameState.equippedParty[0]) ? gameState.equippedParty[0] : '1');
    safeStorageSet('sq_items_v2', JSON.stringify(gameState.itemLevels));
    safeStorageSet('sq_inventory', JSON.stringify(gameState.charaInventory));
    safeStorageSet('sq_held_items', JSON.stringify(gameState.heldItemInventory || {}));
    safeStorageSet('sq_held_item_pity', String(Math.max(0, Math.min(HELD_ITEM_PITY_MAX, parseInt(gameState.heldItemPityCount, 10) || 0))));
    safeStorageSet('sq_team_party', JSON.stringify(gameState.teamParty));
    safeStorageSet('sq_farm', JSON.stringify(gameState.farm));
    safeStorageSet('sq_missions', JSON.stringify(dailyMissions));
    safeStorageSet('sq_stats', JSON.stringify(gameState.stats));
    safeStorageSet('sq_subject_stats', JSON.stringify(gameState.subjectStats || {}));
    safeStorageSet('sq_titles', JSON.stringify(gameState.unlockedTitles));
    safeStorageSet('sq_claimed_gifts', JSON.stringify(gameState.claimedGifts));
    safeStorageSet('sq_claimed_gift_codes', JSON.stringify(gameState.claimedGiftCodes || []));
    safeStorageSet('sq_revenge', JSON.stringify(gameState.revengeList || []));
    safeStorageSet('sq_unit_progress', JSON.stringify(gameState.unitProgress || {}));
    safeStorageSet('sq_calc_records', JSON.stringify(gameState.calcRecords || {}));
    safeStorageSet('sq_item_inventory', JSON.stringify(gameState.inventory));
    safeStorageSet('sq_studyel', JSON.stringify(gameState.studyel));
    safeStorageSet('sq_avatar', JSON.stringify(gameState.avatar));
    safeStorageSet('sq_unlocked_avatars', JSON.stringify(gameState.unlockedAvatars || []));
    safeStorageSet('sq_unlocked_themes', JSON.stringify(gameState.unlockedThemes || []));
    safeStorageSet('sq_theme', gameState.theme || 'dark');
    safeStorageSet('sq_paint', JSON.stringify(gameState.paint || getDefaultPaintState()));
    safeStorageSet('sq_defense', JSON.stringify(gameState.defense || getDefaultDefenseState()));
    safeStorageSet('sq_tycoon', JSON.stringify(gameState.tycoon || getDefaultTycoonState()));
    safeStorageSet('sq_pocket', JSON.stringify(gameState.pocket || getDefaultPocketState()));
    safeStorageSet('sq_survival_craft', JSON.stringify(gameState.survivalCraft || getDefaultSurvivalCraftState()));
    safeStorageSet('sq_tutorial_seen', JSON.stringify(gameState.tutorialSeen || getDefaultTutorialSeenState()));
    safeStorageSet('sq_onboarding', JSON.stringify(gameState.onboarding || getDefaultOnboardingState()));

    // 【自動バックアップ二重保存】万一の破損時に備え、正常なセーブデータのスナップショットを別キーへ退避保存
    try {
        const backupSnapshot = {
            timestamp: Date.now(),
            xp: gameState.xp,
            equippedParty: gameState.equippedParty,
            unlockedSlots: gameState.unlockedSlots,
            equipped: (gameState.equippedParty && gameState.equippedParty[0]) ? gameState.equippedParty[0] : '1',
            itemLevels: gameState.itemLevels,
            charaInventory: gameState.charaInventory,
            heldItemInventory: gameState.heldItemInventory || {},
            heldItemPityCount: Math.max(0, Math.min(HELD_ITEM_PITY_MAX, parseInt(gameState.heldItemPityCount, 10) || 0)),
            teamParty: gameState.teamParty,
            farm: gameState.farm,
            stats: gameState.stats,
            subjectStats: gameState.subjectStats,
            unlockedTitles: gameState.unlockedTitles,
            claimedGifts: gameState.claimedGifts,
            claimedGiftCodes: gameState.claimedGiftCodes || [],
            inventory: gameState.inventory,
            studyel: gameState.studyel,
            avatar: gameState.avatar,
            unlockedAvatars: gameState.unlockedAvatars || [],
            unlockedThemes: gameState.unlockedThemes || [],
            theme: gameState.theme || 'dark',
            paint: gameState.paint || getDefaultPaintState(),
            defense: gameState.defense || getDefaultDefenseState(),
            tycoon: gameState.tycoon || getDefaultTycoonState(),
            pocket: gameState.pocket || getDefaultPocketState(),
            survivalCraft: gameState.survivalCraft || getDefaultSurvivalCraftState(),
            tutorialSeen: gameState.tutorialSeen || getDefaultTutorialSeenState(),
            onboarding: gameState.onboarding || getDefaultOnboardingState()
        };
        safeStorageSet('sq_save_backup', JSON.stringify(backupSnapshot));
    } catch (backupErr) {
        console.warn('[SQ-Security] バックアップ保存スキップ:', backupErr);
    }
}

