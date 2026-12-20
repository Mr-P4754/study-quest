// ============================================================================
// js/avatar-engine.js (2頭身ミニ全身アバター描画エンジン & UI制御 Ver 13.3.0)
// ・既存51パーツのインデックス＆unlockedAvatarsキーを100%非破壊で保全
// ・共有スケッチ案を全面反映した+54種（計105種）＋ shoes カテゴリ新設
// ・アニマル耳／はねみみの前面レイヤー分離＆髪型「なし」無料対応
// ・常設 / 期間限定（LimitedShop） / ギフトコード配布の統一カタログ管理
// ============================================================================

import { gameState, saveGame } from './state.js?v=13.4.1';
import { closeAllCategoryModals, returnToCurrentCategory, showAlert, updateTitleInfo, updateCategoryBadges } from './ui-manager.js?v=13.4.1';
import { playSE } from './utils.js?v=13.4.1';

export const AVATAR_MESSAGES = [
    "よろしくお願いします！",
    "今日も楽しく勉強しよう！",
    "全力で勝負だ！",
    "負けないよ！",
    "目指せ全問正解！"
];

// アバターパーツ定義（既存0..末尾インデックスは一切変更せず末尾追記で100%後方互換）
export const AVATAR_PARTS_DEF = {
    skinColors: [
        "#fef08a", "#fcd34d", "#f59e0b", "#fed7aa", "#e0e7ff",
        "#f8fafc", "#fde2e4", "#c68642", "#cbd5e1"
    ],
    skinColorNames: [
        "クリーム", "標準肌", "健康肌", "小麦肌", "蒼白肌",
        "ミルク白", "ピーチ肌", "カフェ茶", "ミスト灰"
    ],
    hairColors: [
        "#1e293b", "#78350f", "#b45309", "#dc2626", "#2563eb", "#94a3b8",
        "#10b981", "#a855f7", "#ec4899",
        "#06b6d4", "#f97316", "#e2e8f0", "galaxy"
    ],
    hairColorNames: [
        "黒", "茶", "金", "赤", "青", "銀",
        "翠", "紫", "桃",
        "水色", "琥珀", "白銀", "銀河"
    ],
    bases: [
        "丸型", "すっきり型", "キリッと顎",
        "縦長たまご", "しかく丸", "しずく型", "ふっくら縦長",
        "うさぎ顔", "ねこ顔", "くま顔", "パンダ顔", "はねみみ顔"
    ],
    eyes: [
        "標準", "きりっと", "にっこり", "クール", "星目", "ジト目",
        "ぱっちり目", "きりりアニメ", "くっつきマンガ", "ニヤリツリ目",
        "三本線目", "アーモンド目", "たれ目", "のんびり半目",
        "ハート目", "サイバー目"
    ],
    mouths: [
        "にっこり", "おすまし", "わんぱく", "八重歯", "ぽかん",
        "猫口", "ニヤリ"
    ],
    hairs: [
        "ショート", "ミディアム", "ツーブロック", "ツインテール", "ポニーテール", "ボブ",
        "ウルフカット", "アフロ", "ロングストレート",
        "なし", "お団子ヘア", "サイドテール", "スパイキー", "ゆるウェーブ"
    ],
    outfits: [
        "ブレザー", "セーラー服", "ローブ", "ジャージ", "ナイトアーマー", "サイバーコート",
        "サッカー26", "長袖ワンピース", "カジュアル半袖",
        "魔法使いマント", "忍者装束", "ロイヤルマント", "ドラゴンアーマー"
    ],
    accessories: [
        "なし", "メガネ", "キャップ", "リボン", "王冠",
        "ヘッドセット", "眼帯", "猫耳カチューシャ",
        "まるメガネ", "オーバルメガネ",
        "天使の輪", "悪魔の角", "サングラス", "魔法の三角帽",
        "伝説のティアラ", "スターダスト"
    ],
    shoes: [
        "標準スニーカー", "ながぐつ・ブーツ", "ローファー", "赤スニーカー", "ゴールドブーツ"
    ]
};

// 各カテゴリごとのデフォルト初期解放数（既存値は完全維持）
const DEFAULT_UNLOCKED_LIMITS = {
    base: 2,       // 0, 1 は初期解放
    skinColor: 3,  // 0, 1, 2 は初期解放
    hairColor: 6,  // 0..5 は初期解放
    eyes: 4,       // 0..3 は初期解放
    mouth: 3,      // 0..2 は初期解放
    hair: 6,       // 0..5 は初期解放
    outfit: 4,     // 0..3 は初期解放
    accessory: 5,  // 0..4 は初期解放
    shoes: 1       // 0（標準スニーカー）は初期解放
};

// 既存ショップパーツの後ろに配置する追加無料パーツ（アニマル輪郭用「髪なし」）
const FREE_EXTRA_PART_KEYS = new Set(['hair_9']);

/**
 * 全アンロック対象アバターパーツの統一マスターカタログ
 * saleType: 'normal'（常設ショップ） | 'limited'（期間限定販売対象） | 'code'（ギフトコード限定）
 */
export const AVATAR_PARTS_CATALOG = Object.freeze([
    // --- 既存18種（キー・価格・順序は完全維持） ---
    { key: 'base_2', category: 'base', index: 2, name: 'キリッと顎', price: 30000, saleType: 'normal', desc: '顎のラインがシャープな輪郭' },
    { key: 'skinColor_3', category: 'skinColor', index: 3, name: '小麦肌', price: 20000, saleType: 'normal', desc: '健康的で日焼けした小麦色の肌' },
    { key: 'skinColor_4', category: 'skinColor', index: 4, name: '蒼白肌', price: 20000, saleType: 'normal', desc: 'クールでミステリアスな色白肌' },
    { key: 'hairColor_6', category: 'hairColor', index: 6, name: '翠（エメラルド）', price: 20000, saleType: 'normal', desc: '鮮やかなエメラルドグリーンの髪色' },
    { key: 'hairColor_7', category: 'hairColor', index: 7, name: '紫（パープル）', price: 20000, saleType: 'normal', desc: '高貴で妖艶なパープルの髪色' },
    { key: 'hairColor_8', category: 'hairColor', index: 8, name: '桃（ピンク）', price: 20000, saleType: 'normal', desc: '華やかでポップなピンクの髪色' },
    { key: 'eyes_4', category: 'eyes', index: 4, name: '星目', price: 40000, saleType: 'normal', desc: '星の輝きを瞳に宿したキラキラアイ' },
    { key: 'eyes_5', category: 'eyes', index: 5, name: 'ジト目', price: 40000, saleType: 'normal', desc: 'クールで物憂げなアンニュイアイ' },
    { key: 'mouth_3', category: 'mouth', index: 3, name: '八重歯', price: 25000, saleType: 'normal', desc: 'チラリと覗く可愛い八重歯' },
    { key: 'mouth_4', category: 'mouth', index: 4, name: 'ぽかん', price: 25000, saleType: 'normal', desc: '口を丸く開けたおとぼけマウス' },
    { key: 'hair_6', category: 'hair', index: 6, name: 'ウルフカット', price: 50000, saleType: 'normal', desc: '外ハネがワイルドでスタイリッシュな髪型' },
    { key: 'hair_7', category: 'hair', index: 7, name: 'アフロ', price: 50000, saleType: 'normal', desc: '圧倒的なボリュームを誇るアフロヘア' },
    { key: 'hair_8', category: 'hair', index: 8, name: 'ロングストレート', price: 50000, saleType: 'normal', desc: '美しく流れるサラサラの直毛ロング' },
    { key: 'outfit_4', category: 'outfit', index: 4, name: 'ナイトアーマー', price: 80000, saleType: 'normal', desc: '誇り高き騎士の全身甲冑' },
    { key: 'outfit_5', category: 'outfit', index: 5, name: 'サイバーコート', price: 80000, saleType: 'normal', desc: 'ネオンラインが輝く近未来ハイテクコート' },
    { key: 'accessory_5', category: 'accessory', index: 5, name: 'ヘッドセット', price: 60000, saleType: 'normal', desc: 'ゲーミング＆オペレーター用マイク付きヘッドフォン' },
    { key: 'accessory_6', category: 'accessory', index: 6, name: '眼帯', price: 60000, saleType: 'normal', desc: 'ミステリアスな海賊風アイパッチ' },
    { key: 'accessory_7', category: 'accessory', index: 7, name: '猫耳カチューシャ', price: 60000, saleType: 'normal', desc: '愛らしい猫耳がついたカチューシャ' },

    // --- Ver 13.3.0 追加：輪郭・アニマル顔（スケッチ由来9種） ---
    { key: 'base_3', category: 'base', index: 3, name: '縦長たまご型', price: 25000, saleType: 'normal', desc: 'すらっとした縦長たまごシルエットの輪郭' },
    { key: 'base_4', category: 'base', index: 4, name: 'しかく丸型', price: 25000, saleType: 'normal', desc: 'もちもち角丸スクエアのゆるかわ輪郭' },
    { key: 'base_5', category: 'base', index: 5, name: 'しずく型', price: 25000, saleType: 'normal', desc: 'ほっぺがふっくらしたおにぎり風しずく輪郭' },
    { key: 'base_6', category: 'base', index: 6, name: 'ふっくら縦長型', price: 25000, saleType: 'normal', desc: 'やさしく丸みのある縦長シルエット輪郭' },
    { key: 'base_7', category: 'base', index: 7, name: 'うさぎ顔', price: 45000, saleType: 'normal', desc: 'ぴょんと長い桜ピンク内耳のうさぎフェイス' },
    { key: 'base_8', category: 'base', index: 8, name: 'ねこ顔', price: 45000, saleType: 'normal', desc: '三角耳がちょこんと愛らしいねこフェイス' },
    { key: 'base_9', category: 'base', index: 9, name: 'くま顔', price: 45000, saleType: 'normal', desc: 'まんまる二重耳がキュートなくまフェイス' },
    { key: 'base_10', category: 'base', index: 10, name: 'パンダ顔', price: 50000, saleType: 'normal', desc: 'ツヤ黒の丸耳が可愛いパンダフェイス（ミルク白肌と相性抜群！）' },
    { key: 'base_11', category: 'base', index: 11, name: 'はねみみ顔', price: 80000, saleType: 'limited', desc: '頭から天使の翼が生えた幻想的なはねみみフェイス（限定）' },

    // --- Ver 13.3.0 追加：肌色（アニマル＆パステル4種） ---
    { key: 'skinColor_5', category: 'skinColor', index: 5, name: 'ミルクホワイト', price: 20000, saleType: 'normal', desc: 'パンダ・白うさぎ・白ねこにぴったりの真っ白ベース' },
    { key: 'skinColor_6', category: 'skinColor', index: 6, name: 'ピーチ肌', price: 20000, saleType: 'normal', desc: 'ほんのりピンクの血色感あるパステル肌' },
    { key: 'skinColor_7', category: 'skinColor', index: 7, name: 'カフェブラウン', price: 20000, saleType: 'normal', desc: 'くま顔や元気なキャラにぴったりの温かいブラウン' },
    { key: 'skinColor_8', category: 'skinColor', index: 8, name: 'ミストグレー', price: 20000, saleType: 'normal', desc: 'グレーねこやサイバー風にも映えるライトグレー' },

    // --- Ver 13.3.0 追加：目（スケッチ8種＋スペシャル2種） ---
    { key: 'eyes_6', category: 'eyes', index: 6, name: 'ぱっちり目', price: 40000, saleType: 'normal', desc: '大きなまつげとサファイア光彩が輝くぱっちりアニメ目' },
    { key: 'eyes_7', category: 'eyes', index: 7, name: 'きりりアニメ目', price: 40000, saleType: 'normal', desc: '凛々しい眉と琥珀の光彩が光るヒーロー系ツリ目' },
    { key: 'eyes_8', category: 'eyes', index: 8, name: 'くっつきマンガ目', price: 35000, saleType: 'normal', desc: '白目が中央でくっついたコミカルで元気なマンガ目' },
    { key: 'eyes_9', category: 'eyes', index: 9, name: 'ニヤリツリ目', price: 40000, saleType: 'normal', desc: '鋭く跳ね上がったクールなキツネ・ライバル系アイ' },
    { key: 'eyes_10', category: 'eyes', index: 10, name: '三本線目', price: 30000, saleType: 'normal', desc: '横3本線のゆるかわ・とぼけ表情アイ' },
    { key: 'eyes_11', category: 'eyes', index: 11, name: 'アーモンド目', price: 40000, saleType: 'normal', desc: '上下のラインがくっきりした大人っぽいアーモンドアイ' },
    { key: 'eyes_12', category: 'eyes', index: 12, name: 'たれ目（ぴえん）', price: 40000, saleType: 'normal', desc: 'うるうるの大きなハイライトが輝く可愛いタレ目' },
    { key: 'eyes_13', category: 'eyes', index: 13, name: 'のんびり半目', price: 35000, saleType: 'normal', desc: 'アーチ眉とまぶた重めのマイペースな半目' },
    { key: 'eyes_14', category: 'eyes', index: 14, name: 'ハート目', price: 45000, saleType: 'normal', desc: '瞳の中にピンクのハートがきらめくキュートアイ' },
    { key: 'eyes_15', category: 'eyes', index: 15, name: 'サイバー目', price: 45000, saleType: 'normal', desc: 'ネオンシアンのデジタルリングが光る近未来アイ' },

    // --- Ver 13.3.0 追加：口（2種） ---
    { key: 'mouth_5', category: 'mouth', index: 5, name: '猫口', price: 30000, saleType: 'normal', desc: 'アニマル顔と相性抜群のキュートな「ω」マウス' },
    { key: 'mouth_6', category: 'mouth', index: 6, name: 'ニヤリ', price: 30000, saleType: 'normal', desc: '自信満々でカッコいい不敵な片上がりスマイル' },

    // --- Ver 13.3.0 追加：髪型（4種 ※hair_9「なし」は無料解放） ---
    { key: 'hair_10', category: 'hair', index: 10, name: 'お団子ヘア', price: 55000, saleType: 'normal', desc: '左右にまとめた可愛いツインお団子シニヨン' },
    { key: 'hair_11', category: 'hair', index: 11, name: 'サイドテール', price: 55000, saleType: 'normal', desc: '片側に軽やかに流れるスポーティなサイドテール' },
    { key: 'hair_12', category: 'hair', index: 12, name: 'スパイキー', price: 55000, saleType: 'normal', desc: 'ツンツン逆立つ元気いっぱいのヒーローヘア' },
    { key: 'hair_13', category: 'hair', index: 13, name: 'ゆるウェーブ', price: 55000, saleType: 'normal', desc: 'ふんわり揺れる優しいロングウェーブヘア' },

    // --- Ver 13.3.0 追加：髪色（4種） ---
    { key: 'hairColor_9', category: 'hairColor', index: 9, name: '水色（アクア）', price: 25000, saleType: 'normal', desc: '透き通るサイダーのような爽やかアクアブルー' },
    { key: 'hairColor_10', category: 'hairColor', index: 10, name: '琥珀（オレンジ）', price: 25000, saleType: 'normal', desc: '太陽のように明るいエネルギッシュなオレンジ' },
    { key: 'hairColor_11', category: 'hairColor', index: 11, name: '白銀（プラチナ）', price: 35000, saleType: 'normal', desc: '気品あふれるまばゆいプラチナホワイト' },
    { key: 'hairColor_12', category: 'hairColor', index: 12, name: '銀河（ギャラクシー）', price: 60000, saleType: 'limited', desc: '宇宙の星雲がきらめくグラデーション髪色（限定）' },

    // --- Ver 13.3.0 追加：服（スケッチ3種＋ファンタジー＆限定4種） ---
    { key: 'outfit_6', category: 'outfit', index: 6, name: 'サッカーユニフォーム「26」', price: 75000, saleType: 'normal', desc: 'サムライブルーに日の丸＆背番号26が輝く代表風ユニフォーム' },
    { key: 'outfit_7', category: 'outfit', index: 7, name: '長袖ワンピース', price: 70000, saleType: 'normal', desc: 'パステルローズ＆白襟カフスが可愛いAライン長袖ワンピース' },
    { key: 'outfit_8', category: 'outfit', index: 8, name: 'カジュアル半袖セット', price: 55000, saleType: 'normal', desc: '爽やかスカイブルーTシャツ＆ネイビーハーフパンツの元気コーデ' },
    { key: 'outfit_9', category: 'outfit', index: 9, name: '魔法使いマント', price: 80000, saleType: 'normal', desc: '星がきらめく深紫のウィザードマント＆チュニック' },
    { key: 'outfit_10', category: 'outfit', index: 10, name: '忍者装束', price: 80000, saleType: 'normal', desc: '真っ赤なマフラーが風になびくシノビ装束' },
    { key: 'outfit_11', category: 'outfit', index: 11, name: 'ロイヤルマント', price: 120000, saleType: 'limited', desc: '深紅のベルベットに黄金飾りが輝く王者の礼服（限定）' },
    { key: 'outfit_12', category: 'outfit', index: 12, name: 'ドラゴンアーマー', price: 0, saleType: 'code', desc: '蒼炎を纏う伝説の竜騎士アーマー（ギフトコード限定）' },

    // --- Ver 13.3.0 追加：装飾（スケッチメガネ2種＋定番＆限定6種） ---
    { key: 'accessory_8', category: 'accessory', index: 8, name: 'まるメガネ', price: 45000, saleType: 'normal', desc: 'おしゃれなべっ甲ブラウンの太ぶち丸メガネ' },
    { key: 'accessory_9', category: 'accessory', index: 9, name: 'オーバルメガネ', price: 45000, saleType: 'normal', desc: '知的なアンティークゴールドの細長楕円メガネ' },
    { key: 'accessory_10', category: 'accessory', index: 10, name: '天使の輪', price: 65000, saleType: 'normal', desc: '頭上でふわっと輝く黄金のエンジェルリング' },
    { key: 'accessory_11', category: 'accessory', index: 11, name: '悪魔の角', price: 65000, saleType: 'normal', desc: 'ちょっぴりクールな真紅のデビルホーン' },
    { key: 'accessory_12', category: 'accessory', index: 12, name: 'サングラス', price: 55000, saleType: 'normal', desc: 'ブルーミラーレンズが光るクールなサングラス' },
    { key: 'accessory_13', category: 'accessory', index: 13, name: '魔法の三角帽', price: 70000, saleType: 'normal', desc: '金色の帯と星飾りが付いたウィザードハット' },
    { key: 'accessory_14', category: 'accessory', index: 14, name: '伝説のティアラ', price: 100000, saleType: 'limited', desc: '蒼い宝石がきらめく黄金のプリンセスティアラ（限定）' },
    { key: 'accessory_15', category: 'accessory', index: 15, name: 'スターダスト・ハロー', price: 0, saleType: 'code', desc: '七色の星屑が舞う奇跡の光輪（ギフトコード限定）' },

    // --- Ver 13.3.0 新設：くつ（スケッチ3種＋限定1種 ※shoes_0は初期無料） ---
    { key: 'shoes_1', category: 'shoes', index: 1, name: 'ながぐつ・ブーツ', price: 35000, saleType: 'normal', desc: '冒険にも雨の日にも大活躍のキャメルブラウンブーツ' },
    { key: 'shoes_2', category: 'shoes', index: 2, name: 'ローファー', price: 30000, saleType: 'normal', desc: '制服にも私服にも合うすっきり黒のスリッポンローファー' },
    { key: 'shoes_3', category: 'shoes', index: 3, name: '赤スニーカー', price: 35000, saleType: 'normal', desc: '走りやすさ抜群のスポーティなレッド×ホワイトスニーカー' },
    { key: 'shoes_4', category: 'shoes', index: 4, name: 'ゴールドブーツ', price: 60000, saleType: 'limited', desc: '蒼い宝石が輝く英雄の黄金ブーツ（限定）' }
]);

/**
 * キーからアバターパーツメタ情報を取得
 */
export function getAvatarPartMeta(partKey) {
    const key = String(partKey || '').trim();
    return AVATAR_PARTS_CATALOG.find(item => item.key === key) || null;
}

/**
 * 指定されたアバターパーツがアンロック（所持）されているかを判定
 */
export function isAvatarPartUnlocked(category, index) {
    const idx = Number(index);
    if (!Number.isFinite(idx) || idx < 0) return false;
    const key = `${category}_${idx}`;
    if (FREE_EXTRA_PART_KEYS.has(key)) return true;
    const limit = DEFAULT_UNLOCKED_LIMITS[category] ?? 999;
    if (idx < limit) return true;
    const unlockedList = gameState.unlockedAvatars || [];
    return unlockedList.includes(key);
}

/**
 * 未解放パーツの入手先ヒント文言を生成
 */
export function getAvatarPartLockHint(category, index) {
    const meta = getAvatarPartMeta(`${category}_${index}`);
    if (!meta || meta.saleType === 'normal') {
        return '🔒 このパーツは未解放です。\nショップの「🎨 アバターパーツ」タブで購入できます！';
    }
    if (meta.saleType === 'limited') {
        return `🔒 「${meta.name}」は限定パーツです。\n期間限定ショップ または ギフトコードで入手できます！`;
    }
    return `🔒 「${meta.name}」はギフトコード限定パーツです。\n特別なギフトコードを入力して解放しよう！`;
}

let currentTab = 'base';
let editingAvatar = null;
let _svgGradSeq = 0;

/**
 * 2頭身ミニ全身アバターSVGを生成（viewBox="0 0 120 120" 維持・既存パーツ100%互換）
 */
export function generateAvatarSvg(avData, size = 120) {
    const defaultAv = {
        base: 0, skinColor: "#fcd34d", eyes: 0, mouth: 0, hair: 0, hairColor: "#1e293b", outfit: 0, accessory: 0, shoes: 0
    };
    const av = Object.assign({}, defaultAv, avData || gameState.avatar || {});
    const skin = av.skinColor || "#fcd34d";
    const isGalaxyHair = av.hairColor === 'galaxy';
    const uid = ++_svgGradSeq;
    const gradId = `av-gal-${uid}`;
    const hairCol = isGalaxyHair ? `url(#${gradId})` : (av.hairColor || "#1e293b");
    const shoesIdx = Math.max(0, parseInt(av.shoes, 10) || 0);

    const defsSvg = isGalaxyHair ? `
        <defs>
            <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#312e81"/>
                <stop offset="48%" stop-color="#a855f7"/>
                <stop offset="100%" stop-color="#38bdf8"/>
            </linearGradient>
        </defs>
    ` : '';

    // 1. 輪郭（base: 0..11）＆ 前面描画するアニマル耳／はねみみ（baseEarSvg）
    let facePath = '';
    let baseEarSvg = '';
    switch (Number(av.base) || 0) {
        case 1: // すっきり型
            facePath = `<path d="M 38,44 C 38,27 46,20 60,20 C 74,20 82,27 82,44 C 82,59 72,68 60,71 C 48,68 38,59 38,44 Z" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            break;
        case 2: // キリッと顎
            facePath = `<path d="M 38,42 C 38,25 46,19 60,19 C 74,19 82,25 82,42 C 82,57 69,69 60,72 C 51,69 38,57 38,42 Z" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            break;
        case 3: // 縦長たまご型
            facePath = `<ellipse cx="60" cy="45" rx="20" ry="26" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            break;
        case 4: // しかく丸型（もちもち）
            facePath = `<rect x="37" y="21" width="46" height="47" rx="14" ry="14" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            break;
        case 5: // しずく型（おにぎり）
            facePath = `<path d="M 41,40 C 42,24 49,19 60,19 C 71,19 78,24 79,40 C 83,56 76,69 60,69 C 44,69 37,56 41,40 Z" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            break;
        case 6: // ふっくら縦長型
            facePath = `<path d="M 38,45 C 37,26 45,19 60,19 C 75,19 83,26 82,45 C 83,61 74,70 60,70 C 46,70 37,61 38,45 Z" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            break;
        case 7: // うさぎ顔（スケッチ1段目-4）
            facePath = `<ellipse cx="60" cy="47" rx="23" ry="21" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            baseEarSvg = `
                <ellipse cx="48" cy="17" rx="5.5" ry="13" fill="${skin}" stroke="#b45309" stroke-width="1.5"/>
                <ellipse cx="48" cy="18" rx="3" ry="8.5" fill="#fda4af"/>
                <ellipse cx="72" cy="17" rx="5.5" ry="13" fill="${skin}" stroke="#b45309" stroke-width="1.5"/>
                <ellipse cx="72" cy="18" rx="3" ry="8.5" fill="#fda4af"/>
            `;
            break;
        case 8: // ねこ顔（スケッチ2段目-2）
            facePath = `<ellipse cx="60" cy="47" rx="24" ry="21" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            baseEarSvg = `
                <polygon points="39,34 40,14 54,26" fill="${skin}" stroke="#b45309" stroke-width="1.5" stroke-linejoin="round"/>
                <polygon points="42,31 43,19 51,26" fill="#fca5a5"/>
                <polygon points="81,34 80,14 66,26" fill="${skin}" stroke="#b45309" stroke-width="1.5" stroke-linejoin="round"/>
                <polygon points="78,31 77,19 69,26" fill="#fca5a5"/>
            `;
            break;
        case 9: // くま顔（スケッチ2段目-3）
            facePath = `<circle cx="60" cy="46" r="23" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            baseEarSvg = `
                <circle cx="40" cy="24" r="8" fill="${skin}" stroke="#b45309" stroke-width="1.5"/>
                <circle cx="40" cy="24" r="4.3" fill="#fde68a" stroke="#d97706" stroke-width="0.9"/>
                <circle cx="80" cy="24" r="8" fill="${skin}" stroke="#b45309" stroke-width="1.5"/>
                <circle cx="80" cy="24" r="4.3" fill="#fde68a" stroke="#d97706" stroke-width="0.9"/>
            `;
            break;
        case 10: // パンダ顔（スケッチ3段目-1）
            facePath = `<circle cx="60" cy="46" r="23" fill="${skin}" stroke="#334155" stroke-width="1.6"/>`;
            baseEarSvg = `
                <circle cx="40" cy="24" r="8.2" fill="#1e293b" stroke="#0f172a" stroke-width="1.4"/>
                <ellipse cx="38" cy="21.5" rx="2.6" ry="1.6" fill="#475569" transform="rotate(-25 38 21.5)"/>
                <circle cx="80" cy="24" r="8.2" fill="#1e293b" stroke="#0f172a" stroke-width="1.4"/>
                <ellipse cx="78" cy="21.5" rx="2.6" ry="1.6" fill="#475569" transform="rotate(-25 78 21.5)"/>
            `;
            break;
        case 11: // はねみみ顔（スケッチ2段目-1・天使の羽耳）
            facePath = `<circle cx="60" cy="46" r="23" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            baseEarSvg = `
                <g stroke="#f59e0b" stroke-width="1.2" stroke-linejoin="round">
                    <path d="M 42,29 C 32,20 26,11 32,7 C 37,5 40,12 42,16 C 39,17 44,21 43,24 C 41,24 45,27 42,29 Z" fill="#ffffff"/>
                    <path d="M 35,14 C 37,16 39,19 41,23" fill="none" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
                    <path d="M 78,29 C 88,20 94,11 88,7 C 83,5 80,12 78,16 C 81,17 76,21 77,24 C 79,24 75,27 78,29 Z" fill="#ffffff"/>
                    <path d="M 85,14 C 83,16 81,19 79,23" fill="none" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
                </g>
            `;
            break;
        default: // 0: 丸型
            facePath = `<ellipse cx="60" cy="45" rx="23" ry="23.5" fill="${skin}" stroke="#b45309" stroke-width="1.6"/>`;
            break;
    }

    // 2. 首・肌脚ベース（2頭身ミニ全身）
    const baseBodySvg = `
        <rect x="55" y="65" width="10" height="8" rx="3" fill="${skin}"/>
        <rect x="48" y="96" width="7.5" height="12" rx="3" fill="${skin}" stroke="#b45309" stroke-width="0.9"/>
        <rect x="64.5" y="96" width="7.5" height="12" rx="3" fill="${skin}" stroke="#b45309" stroke-width="0.9"/>
    `;

    // 3. 服装（全身2頭身対応：既存0..5もボトムス追加＋新規6..12）
    let outfitSvg = '';
    switch (Number(av.outfit) || 0) {
        case 1: // セーラー服（＋プリーツスカート）
            outfitSvg = `
                <path d="M 44,72 L 33,84 L 38,88 L 46,81 Z" fill="#1e3a8a"/>
                <path d="M 76,72 L 87,84 L 82,88 L 74,81 Z" fill="#1e3a8a"/>
                <circle cx="35.5" cy="87" r="3.4" fill="${skin}"/>
                <circle cx="84.5" cy="87" r="3.4" fill="${skin}"/>
                <rect x="44" y="71" width="32" height="21" rx="5" fill="#1e3a8a"/>
                <polygon points="60,81 49,71 71,71" fill="#ffffff"/>
                <polygon points="60,87 55,80 65,80" fill="#ef4444"/>
                <path d="M 45,90 L 75,90 L 80,103 L 40,103 Z" fill="#1e3a8a" stroke="#0f172a" stroke-width="1"/>
                <line x1="52" y1="91" x2="50" y2="103" stroke="#3b82f6" stroke-width="1" opacity="0.6"/>
                <line x1="60" y1="91" x2="60" y2="103" stroke="#3b82f6" stroke-width="1" opacity="0.6"/>
                <line x1="68" y1="91" x2="70" y2="103" stroke="#3b82f6" stroke-width="1" opacity="0.6"/>
            `;
            break;
        case 2: // ローブ（＋ロング丈裾）
            outfitSvg = `
                <path d="M 43,72 L 31,87 L 37,91 L 46,82 Z" fill="#6d28d9"/>
                <path d="M 77,72 L 89,87 L 83,91 L 74,82 Z" fill="#6d28d9"/>
                <circle cx="34.5" cy="89" r="3.4" fill="${skin}"/>
                <circle cx="85.5" cy="89" r="3.4" fill="${skin}"/>
                <path d="M 44,71 L 76,71 L 82,104 L 38,104 Z" fill="#6d28d9" stroke="#4c1d95" stroke-width="1"/>
                <line x1="60" y1="71" x2="60" y2="104" stroke="#f59e0b" stroke-width="2.2"/>
                <circle cx="60" cy="79" r="2.8" fill="#f59e0b"/>
                <line x1="39" y1="101" x2="81" y2="101" stroke="#f59e0b" stroke-width="1.5"/>
            `;
            break;
        case 3: // ジャージ（＋スポーツパンツ）
            outfitSvg = `
                <path d="M 44,72 L 33,85 L 38,89 L 46,81 Z" fill="#15803d"/>
                <path d="M 76,72 L 87,85 L 82,89 L 74,81 Z" fill="#15803d"/>
                <circle cx="35.5" cy="87.5" r="3.4" fill="${skin}"/>
                <circle cx="84.5" cy="87.5" r="3.4" fill="${skin}"/>
                <rect x="44" y="71" width="32" height="21" rx="5" fill="#15803d"/>
                <line x1="50" y1="72" x2="50" y2="92" stroke="#ffffff" stroke-width="1.8"/>
                <line x1="70" y1="72" x2="70" y2="92" stroke="#ffffff" stroke-width="1.8"/>
                <path d="M 46,91 L 74,91 L 75,106 L 63,106 L 60,97 L 57,106 L 45,106 Z" fill="#166534"/>
            `;
            break;
        case 4: // ナイトアーマー（＋甲冑脚部）
            outfitSvg = `
                <path d="M 43,72 L 33,86 L 38,89 L 46,81 Z" fill="#64748b"/>
                <path d="M 77,72 L 87,86 L 82,89 L 74,81 Z" fill="#64748b"/>
                <circle cx="35.5" cy="87.5" r="3.4" fill="#94a3b8"/>
                <circle cx="84.5" cy="87.5" r="3.4" fill="#94a3b8"/>
                <rect x="43" y="71" width="34" height="21" rx="4" fill="#64748b" stroke="#cbd5e1" stroke-width="1"/>
                <path d="M 38,71 L 48,71 L 46,79 L 35,77 Z" fill="#94a3b8" stroke="#cbd5e1" stroke-width="0.9"/>
                <path d="M 82,71 L 72,71 L 74,79 L 85,77 Z" fill="#94a3b8" stroke="#cbd5e1" stroke-width="0.9"/>
                <polygon points="60,74 66,81 60,89 54,81" fill="#f59e0b"/>
                <path d="M 45,91 L 75,91 L 76,105 L 63,105 L 60,97 L 57,105 L 44,105 Z" fill="#475569" stroke="#cbd5e1" stroke-width="0.9"/>
            `;
            break;
        case 5: // サイバーコート（＋サイバーパンツ）
            outfitSvg = `
                <path d="M 43,72 L 32,87 L 37,90 L 46,82 Z" fill="#0f172a"/>
                <path d="M 77,72 L 88,87 L 83,90 L 74,82 Z" fill="#0f172a"/>
                <circle cx="35" cy="89" r="3.3" fill="${skin}"/>
                <circle cx="85" cy="89" r="3.3" fill="${skin}"/>
                <path d="M 43,71 L 77,71 L 80,98 L 65,98 L 60,92 L 55,98 L 40,98 Z" fill="#0f172a" stroke="#06b6d4" stroke-width="1"/>
                <line x1="50" y1="72" x2="48" y2="97" stroke="#06b6d4" stroke-width="1.6"/>
                <line x1="70" y1="72" x2="72" y2="97" stroke="#06b6d4" stroke-width="1.6"/>
                <circle cx="60" cy="83" r="2.6" fill="#a855f7"/>
                <path d="M 46,95 L 57,95 L 57,106 L 46,106 Z" fill="#1e293b"/>
                <path d="M 63,95 L 74,95 L 74,106 L 63,106 Z" fill="#1e293b"/>
            `;
            break;
        case 6: // サッカーユニフォーム「26」（スケッチ右下・左）
            outfitSvg = `
                <path d="M 44,71 L 31,80 L 36,86 L 45,80 Z" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1"/>
                <path d="M 76,71 L 89,80 L 84,86 L 75,80 Z" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1"/>
                <path d="M 34,84 L 38,89" stroke="${skin}" stroke-width="4.2" stroke-linecap="round"/>
                <path d="M 86,84 L 82,89" stroke="${skin}" stroke-width="4.2" stroke-linecap="round"/>
                <rect x="44" y="71" width="32" height="22" rx="4" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1"/>
                <path d="M 52,71 Q 60,76 68,71" fill="none" stroke="#ffffff" stroke-width="1.8"/>
                <rect x="64" y="74.5" width="9" height="5.5" rx="0.8" fill="#ffffff" stroke="#1e3a8a" stroke-width="0.6"/>
                <circle cx="68.5" cy="77.25" r="1.8" fill="#ef4444"/>
                <text x="58" y="89" text-anchor="middle" font-family="sans-serif" font-size="10.5" font-weight="900" fill="#ffffff" stroke="#facc15" stroke-width="0.5">26</text>
                <path d="M 45,92 L 75,92 L 78,102 L 62,102 L 60,97 L 58,102 L 42,102 Z" fill="#1e3a8a" stroke="#ffffff" stroke-width="0.7"/>
            `;
            break;
        case 7: // 長袖ワンピース（スケッチ右下・右上）
            outfitSvg = `
                <path d="M 44,72 L 32,86 L 37,90 L 46,81 Z" fill="#f472b6" stroke="#db2777" stroke-width="0.9"/>
                <path d="M 76,72 L 88,86 L 83,90 L 74,81 Z" fill="#f472b6" stroke="#db2777" stroke-width="0.9"/>
                <polygon points="33,84 38,88 36,90 31,86" fill="#fff1f2"/>
                <polygon points="87,84 82,88 84,90 89,86" fill="#fff1f2"/>
                <circle cx="33.5" cy="89" r="3" fill="${skin}"/>
                <circle cx="86.5" cy="89" r="3" fill="${skin}"/>
                <path d="M 46,71 L 74,71 L 73,86 L 81,103 L 39,103 L 47,86 Z" fill="#f472b6" stroke="#db2777" stroke-width="1"/>
                <path d="M 51,71 Q 60,77 69,71 Q 60,74 51,71 Z" fill="#fff1f2" stroke="#db2777" stroke-width="0.7"/>
                <line x1="47" y1="86" x2="73" y2="86" stroke="#fff1f2" stroke-width="1.6"/>
            `;
            break;
        case 8: // カジュアル半袖セット（スケッチ右下・右下）
            outfitSvg = `
                <path d="M 44,71 L 33,80 L 38,85 L 45,79 Z" fill="#38bdf8" stroke="#0284c7" stroke-width="0.9"/>
                <path d="M 76,71 L 87,80 L 82,85 L 75,79 Z" fill="#38bdf8" stroke="#0284c7" stroke-width="0.9"/>
                <path d="M 35,84 L 38,89" stroke="${skin}" stroke-width="4" stroke-linecap="round"/>
                <path d="M 85,84 L 82,89" stroke="${skin}" stroke-width="4" stroke-linecap="round"/>
                <rect x="44" y="71" width="32" height="21" rx="4" fill="#38bdf8" stroke="#0284c7" stroke-width="0.9"/>
                <path d="M 52,71 Q 60,76 68,71" fill="none" stroke="#ffffff" stroke-width="2"/>
                <polygon points="60,77 61.5,81 65.5,81 62.3,83.4 63.5,87 60,84.8 56.5,87 57.7,83.4 54.5,81 58.5,81" fill="#fef08a"/>
                <path d="M 45,91 L 75,91 L 77,102 L 62,102 L 60,97 L 58,102 L 43,102 Z" fill="#1e3a8a"/>
            `;
            break;
        case 9: // 魔法使いマント
            outfitSvg = `
                <path d="M 42,71 L 29,92 L 44,94 Z" fill="#4c1d95"/>
                <path d="M 78,71 L 91,92 L 76,94 Z" fill="#4c1d95"/>
                <path d="M 44,71 L 76,71 L 82,104 L 38,104 Z" fill="#5b21b6" stroke="#3b0764" stroke-width="1"/>
                <circle cx="52" cy="83" r="1.7" fill="#fef08a"/>
                <circle cx="69" cy="88" r="1.9" fill="#fef08a"/>
                <circle cx="56" cy="96" r="1.5" fill="#fde047"/>
                <path d="M 50,71 L 60,79 L 70,71" fill="none" stroke="#facc15" stroke-width="1.8"/>
            `;
            break;
        case 10: // 忍者装束
            outfitSvg = `
                <path d="M 44,72 L 33,85 L 38,89 L 46,81 Z" fill="#1e293b"/>
                <path d="M 76,72 L 87,85 L 82,89 L 74,81 Z" fill="#1e293b"/>
                <circle cx="35.5" cy="87.5" r="3.2" fill="${skin}"/>
                <circle cx="84.5" cy="87.5" r="3.2" fill="${skin}"/>
                <rect x="44" y="71" width="32" height="21" rx="4" fill="#1e293b"/>
                <rect x="45" y="70" width="30" height="6" rx="2.5" fill="#ef4444"/>
                <path d="M 72,73 L 87,77 L 83,82 L 71,76 Z" fill="#dc2626"/>
                <line x1="48" y1="86" x2="72" y2="86" stroke="#ef4444" stroke-width="2"/>
                <path d="M 46,91 L 74,91 L 75,106 L 63,106 L 60,97 L 57,106 L 45,106 Z" fill="#0f172a"/>
            `;
            break;
        case 11: // ロイヤルマント（限定）
            outfitSvg = `
                <path d="M 41,71 L 28,100 L 45,101 Z" fill="#991b1b"/>
                <path d="M 79,71 L 92,100 L 75,101 Z" fill="#991b1b"/>
                <path d="M 44,71 L 76,71 L 80,104 L 40,104 Z" fill="#7f1d1d" stroke="#f59e0b" stroke-width="1.2"/>
                <rect x="43" y="70" width="34" height="5" rx="2.5" fill="#fef3c7"/>
                <line x1="60" y1="75" x2="60" y2="104" stroke="#f59e0b" stroke-width="2.4"/>
                <circle cx="60" cy="81" r="2.6" fill="#38bdf8" stroke="#f59e0b" stroke-width="1"/>
            `;
            break;
        case 12: // ドラゴンアーマー（コード限定）
            outfitSvg = `
                <path d="M 42,71 L 31,86 L 37,89 L 46,81 Z" fill="#0f172a"/>
                <path d="M 78,71 L 89,86 L 83,89 L 74,81 Z" fill="#0f172a"/>
                <polygon points="34,72 47,69 44,79 31,77" fill="#0891b2" stroke="#22d3ee" stroke-width="1"/>
                <polygon points="86,72 73,69 76,79 89,77" fill="#0891b2" stroke="#22d3ee" stroke-width="1"/>
                <rect x="43" y="71" width="34" height="21" rx="4" fill="#0f172a" stroke="#22d3ee" stroke-width="1.2"/>
                <polygon points="60,74 66,81 60,89 54,81" fill="#06b6d4"/>
                <polygon points="60,77 63,81 60,85 57,81" fill="#fef08a"/>
                <path d="M 45,91 L 75,91 L 76,106 L 63,106 L 60,97 L 57,106 L 44,106 Z" fill="#0f172a" stroke="#06b6d4" stroke-width="1"/>
            `;
            break;
        default: // 0: ブレザー（＋スラックス）
            outfitSvg = `
                <path d="M 44,72 L 33,85 L 38,89 L 46,81 Z" fill="#334155"/>
                <path d="M 76,72 L 87,85 L 82,89 L 74,81 Z" fill="#334155"/>
                <circle cx="35.5" cy="87.5" r="3.4" fill="${skin}"/>
                <circle cx="84.5" cy="87.5" r="3.4" fill="${skin}"/>
                <rect x="44" y="71" width="32" height="21" rx="5" fill="#334155"/>
                <polygon points="60,83 51,71 69,71" fill="#ffffff"/>
                <polygon points="60,88 57,78 63,78" fill="#dc2626"/>
                <path d="M 46,91 L 74,91 L 75,106 L 63,106 L 60,97 L 57,106 L 45,106 Z" fill="#1e293b"/>
            `;
            break;
    }

    // 4. くつ（shoes: 0..4 — スケッチ左下3種＋標準＋限定ゴールドブーツ）
    let shoesSvg = '';
    switch (shoesIdx) {
        case 1: // ながぐつ・ブーツ（スケッチ左下・左）
            shoesSvg = `
                <path d="M 47,98 L 56,98 L 56,114 L 42,114 C 41,110 43,107 47,107 Z" fill="#d97706" stroke="#78350f" stroke-width="1.3" stroke-linejoin="round"/>
                <rect x="42" y="112.5" width="14" height="3" rx="1" fill="#78350f"/>
                <path d="M 64,98 L 73,98 L 73,107 C 77,107 79,110 78,114 L 64,114 Z" fill="#d97706" stroke="#78350f" stroke-width="1.3" stroke-linejoin="round"/>
                <rect x="64" y="112.5" width="14" height="3" rx="1" fill="#78350f"/>
            `;
            break;
        case 2: // ローファー・スリッポン（スケッチ左下・中央上）
            shoesSvg = `
                <rect x="41" y="106.5" width="16" height="8" rx="4" fill="#1e293b" stroke="#0f172a" stroke-width="1.2"/>
                <rect x="42" y="112.5" width="14" height="2.4" rx="1" fill="#78350f"/>
                <rect x="46" y="107.5" width="5" height="2" rx="1" fill="#475569"/>
                <rect x="63" y="106.5" width="16" height="8" rx="4" fill="#1e293b" stroke="#0f172a" stroke-width="1.2"/>
                <rect x="64" y="112.5" width="14" height="2.4" rx="1" fill="#78350f"/>
                <rect x="69" y="107.5" width="5" height="2" rx="1" fill="#475569"/>
            `;
            break;
        case 3: // スポーティ赤スニーカー（スケッチ左下・中央下）
            shoesSvg = `
                <path d="M 41,114 C 41,106 46,104 51,105 L 56,105 L 56,114 Z" fill="#ef4444" stroke="#991b1b" stroke-width="1.2"/>
                <rect x="41" y="112.5" width="15.5" height="2.8" rx="1.2" fill="#ffffff" stroke="#0f172a" stroke-width="0.7"/>
                <line x1="47" y1="107" x2="52" y2="107" stroke="#ffffff" stroke-width="1.3"/>
                <line x1="46" y1="109.5" x2="52" y2="109.5" stroke="#ffffff" stroke-width="1.3"/>
                <path d="M 79,114 C 79,106 74,104 69,105 L 64,105 L 64,114 Z" fill="#ef4444" stroke="#991b1b" stroke-width="1.2"/>
                <rect x="63.5" y="112.5" width="15.5" height="2.8" rx="1.2" fill="#ffffff" stroke="#0f172a" stroke-width="0.7"/>
                <line x1="68" y1="107" x2="73" y2="107" stroke="#ffffff" stroke-width="1.3"/>
                <line x1="68" y1="109.5" x2="74" y2="109.5" stroke="#ffffff" stroke-width="1.3"/>
            `;
            break;
        case 4: // ゴールドブーツ（限定）
            shoesSvg = `
                <path d="M 46,98 L 56,98 L 56,114 L 41,114 C 40,109 43,106 46,106 Z" fill="#f59e0b" stroke="#b45309" stroke-width="1.3"/>
                <circle cx="51" cy="103" r="2" fill="#38bdf8"/>
                <rect x="41" y="112.5" width="15" height="2.8" rx="1" fill="#92400e"/>
                <path d="M 64,98 L 74,98 L 74,106 C 77,106 80,109 79,114 L 64,114 Z" fill="#f59e0b" stroke="#b45309" stroke-width="1.3"/>
                <circle cx="69" cy="103" r="2" fill="#38bdf8"/>
                <rect x="64" y="112.5" width="15" height="2.8" rx="1" fill="#92400e"/>
            `;
            break;
        default: // 0: 標準スニーカー（無料）
            shoesSvg = `
                <rect x="43" y="106" width="13.5" height="8.5" rx="4" fill="#f8fafc" stroke="#334155" stroke-width="1.2"/>
                <rect x="43" y="112" width="13.5" height="2.6" rx="1.2" fill="#334155"/>
                <rect x="63.5" y="106" width="13.5" height="8.5" rx="4" fill="#f8fafc" stroke="#334155" stroke-width="1.2"/>
                <rect x="63.5" y="112" width="13.5" height="2.6" rx="1.2" fill="#334155"/>
            `;
            break;
    }

    // 5. 目（eyes: 0..15 — 既存6種＋スケッチ8種＋スペシャル2種）
    let eyesSvg = '';
    switch (Number(av.eyes) || 0) {
        case 1: // きりっと
            eyesSvg = `
                <line x1="45" y1="41" x2="53" y2="43.5" stroke="#1e293b" stroke-width="2" stroke-linecap="round"/>
                <line x1="75" y1="41" x2="67" y2="43.5" stroke="#1e293b" stroke-width="2" stroke-linecap="round"/>
                <ellipse cx="49.5" cy="46.5" rx="3.2" ry="4.2" fill="#1e293b"/>
                <ellipse cx="70.5" cy="46.5" rx="3.2" ry="4.2" fill="#1e293b"/>
                <circle cx="50.5" cy="45" r="1.1" fill="#fff"/>
                <circle cx="71.5" cy="45" r="1.1" fill="#fff"/>
            `;
            break;
        case 2: // にっこり
            eyesSvg = `
                <path d="M 44,46 Q 49.5,41 55,46" fill="none" stroke="#1e293b" stroke-width="2.3" stroke-linecap="round"/>
                <path d="M 65,46 Q 70.5,41 76,46" fill="none" stroke="#1e293b" stroke-width="2.3" stroke-linecap="round"/>
            `;
            break;
        case 3: // クール
            eyesSvg = `
                <line x1="44" y1="42" x2="54" y2="42" stroke="#1e293b" stroke-width="1.9" stroke-linecap="round"/>
                <line x1="66" y1="42" x2="76" y2="42" stroke="#1e293b" stroke-width="1.9" stroke-linecap="round"/>
                <ellipse cx="49" cy="46.5" rx="3.2" ry="3.2" fill="#1e293b"/>
                <ellipse cx="71" cy="46.5" rx="3.2" ry="3.2" fill="#1e293b"/>
                <circle cx="50" cy="45.5" r="1" fill="#fff"/>
                <circle cx="72" cy="45.5" r="1" fill="#fff"/>
            `;
            break;
        case 4: // 星目
            eyesSvg = `
                <ellipse cx="49" cy="45.5" rx="4.2" ry="5.5" fill="#1e293b"/>
                <ellipse cx="71" cy="45.5" rx="4.2" ry="5.5" fill="#1e293b"/>
                <polygon points="49,42 50,44.5 52.5,45.5 50,46.5 49,49 48,46.5 45.5,45.5 48,44.5" fill="#fef08a"/>
                <polygon points="71,42 72,44.5 74.5,45.5 72,46.5 71,49 70,46.5 67.5,45.5 70,44.5" fill="#fef08a"/>
                <circle cx="51" cy="47.5" r="1.1" fill="#fff"/>
                <circle cx="73" cy="47.5" r="1.1" fill="#fff"/>
            `;
            break;
        case 5: // ジト目
            eyesSvg = `
                <line x1="43" y1="42.5" x2="54" y2="42.5" stroke="#1e293b" stroke-width="2.3" stroke-linecap="round"/>
                <line x1="66" y1="42.5" x2="77" y2="42.5" stroke="#1e293b" stroke-width="2.3" stroke-linecap="round"/>
                <path d="M 45,43 C 45,49 52.5,49 52.5,43 Z" fill="#1e293b"/>
                <path d="M 67.5,43 C 67.5,49 75,49 75,43 Z" fill="#1e293b"/>
                <circle cx="48.5" cy="44.2" r="0.9" fill="#fff"/>
                <circle cx="71" cy="44.2" r="0.9" fill="#fff"/>
            `;
            break;
        case 6: // ぱっちり目（スケッチ左1）
            eyesSvg = `
                <path d="M 42,43 Q 49,38 55,42" fill="none" stroke="#1e293b" stroke-width="2.3" stroke-linecap="round"/>
                <path d="M 65,42 Q 71,38 78,43" fill="none" stroke="#1e293b" stroke-width="2.3" stroke-linecap="round"/>
                <ellipse cx="49.5" cy="46.5" rx="4.4" ry="5.5" fill="#1e293b"/>
                <ellipse cx="70.5" cy="46.5" rx="4.4" ry="5.5" fill="#1e293b"/>
                <ellipse cx="49.5" cy="49.5" rx="2.6" ry="1.6" fill="#38bdf8" opacity="0.85"/>
                <ellipse cx="70.5" cy="49.5" rx="2.6" ry="1.6" fill="#38bdf8" opacity="0.85"/>
                <circle cx="48" cy="44.2" r="1.7" fill="#ffffff"/>
                <circle cx="69" cy="44.2" r="1.7" fill="#ffffff"/>
            `;
            break;
        case 7: // きりりアニメ目（スケッチ左2）
            eyesSvg = `
                <path d="M 42,40 L 54,43.5 L 53,48.5 L 44.5,48 Z" fill="#0f172a"/>
                <path d="M 78,40 L 66,43.5 L 67,48.5 L 75.5,48 Z" fill="#0f172a"/>
                <ellipse cx="49" cy="46.8" rx="2.4" ry="1.5" fill="#f59e0b"/>
                <ellipse cx="71" cy="46.8" rx="2.4" ry="1.5" fill="#f59e0b"/>
                <circle cx="47.5" cy="44" r="1.4" fill="#ffffff"/>
                <circle cx="69.5" cy="44" r="1.4" fill="#ffffff"/>
            `;
            break;
        case 8: // くっつきマンガ目（スケッチ左3）
            eyesSvg = `
                <ellipse cx="55.5" cy="45.5" rx="4.8" ry="6.2" fill="#ffffff" stroke="#1e293b" stroke-width="1.6"/>
                <ellipse cx="64.5" cy="45.5" rx="4.8" ry="6.2" fill="#ffffff" stroke="#1e293b" stroke-width="1.6"/>
                <ellipse cx="56.5" cy="46" rx="2.3" ry="3.3" fill="#1e293b"/>
                <ellipse cx="63.5" cy="46" rx="2.3" ry="3.3" fill="#1e293b"/>
                <circle cx="55.8" cy="44.5" r="1" fill="#ffffff"/>
                <circle cx="62.8" cy="44.5" r="1" fill="#ffffff"/>
            `;
            break;
        case 9: // ニヤリツリ目（スケッチ左4）
            eyesSvg = `
                <path d="M 41,41 Q 47,51 54.5,46 Q 48,45 41,41 Z" fill="#0f172a"/>
                <path d="M 79,41 Q 73,51 65.5,46 Q 72,45 79,41 Z" fill="#0f172a"/>
                <circle cx="46.5" cy="45.5" r="1.3" fill="#9333ea"/>
                <circle cx="73.5" cy="45.5" r="1.3" fill="#9333ea"/>
            `;
            break;
        case 10: // 三本線目（スケッチ右1）
            eyesSvg = `
                <line x1="46.5" y1="42" x2="52.5" y2="42" stroke="#1e293b" stroke-width="1.8" stroke-linecap="round"/>
                <line x1="45.5" y1="45.5" x2="53.5" y2="45.5" stroke="#1e293b" stroke-width="1.8" stroke-linecap="round"/>
                <line x1="44.5" y1="49" x2="54.5" y2="49" stroke="#1e293b" stroke-width="1.8" stroke-linecap="round"/>
                <line x1="67.5" y1="42" x2="73.5" y2="42" stroke="#1e293b" stroke-width="1.8" stroke-linecap="round"/>
                <line x1="66.5" y1="45.5" x2="74.5" y2="45.5" stroke="#1e293b" stroke-width="1.8" stroke-linecap="round"/>
                <line x1="65.5" y1="49" x2="75.5" y2="49" stroke="#1e293b" stroke-width="1.8" stroke-linecap="round"/>
            `;
            break;
        case 11: // アーモンド目（スケッチ右2）
            eyesSvg = `
                <path d="M 42,46 Q 49,40 55.5,46 Q 49,51 42,46 Z" fill="#ffffff" stroke="#1e293b" stroke-width="1.6"/>
                <path d="M 64.5,46 Q 71,40 78,46 Q 71,51 64.5,46 Z" fill="#ffffff" stroke="#1e293b" stroke-width="1.6"/>
                <circle cx="49" cy="46" r="2.8" fill="#451a03"/>
                <circle cx="71" cy="46" r="2.8" fill="#451a03"/>
                <circle cx="48" cy="45" r="0.9" fill="#ffffff"/>
                <circle cx="70" cy="45" r="0.9" fill="#ffffff"/>
            `;
            break;
        case 12: // たれ目・ぴえん（スケッチ右3）
            eyesSvg = `
                <path d="M 42,48 L 54.5,42.5 C 55.5,48.5 49,52 42,48 Z" fill="#ffffff" stroke="#1e293b" stroke-width="1.5"/>
                <path d="M 78,48 L 65.5,42.5 C 64.5,48.5 71,52 78,48 Z" fill="#ffffff" stroke="#1e293b" stroke-width="1.5"/>
                <circle cx="50" cy="46.8" r="2.8" fill="#1e293b"/>
                <circle cx="70" cy="46.8" r="2.8" fill="#1e293b"/>
                <circle cx="49.2" cy="45.6" r="1.1" fill="#ffffff"/>
                <circle cx="51.2" cy="47.8" r="0.6" fill="#ffffff"/>
                <circle cx="69.2" cy="45.6" r="1.1" fill="#ffffff"/>
                <circle cx="71.2" cy="47.8" r="0.6" fill="#ffffff"/>
            `;
            break;
        case 13: // のんびり半目（スケッチ右4）
            eyesSvg = `
                <path d="M 44,40 Q 49,37 54,40" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
                <path d="M 66,40 Q 71,37 76,40" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
                <path d="M 44,44.5 L 54.5,44.5 C 54,49.5 44.5,49.5 44,44.5 Z" fill="#ffffff" stroke="#334155" stroke-width="1.5"/>
                <path d="M 65.5,44.5 L 76,44.5 C 75.5,49.5 66,49.5 65.5,44.5 Z" fill="#ffffff" stroke="#334155" stroke-width="1.5"/>
                <circle cx="49" cy="46.5" r="2.1" fill="#1e293b"/>
                <circle cx="70.5" cy="46.5" r="2.1" fill="#1e293b"/>
            `;
            break;
        case 14: // ハート目
            eyesSvg = `
                <ellipse cx="49" cy="45.5" rx="4.2" ry="5.3" fill="#1e293b"/>
                <ellipse cx="71" cy="45.5" rx="4.2" ry="5.3" fill="#1e293b"/>
                <path d="M 49,48.5 C 46,46.5 46,43.5 48,43.5 C 48.7,43.5 49,44.3 49,44.3 C 49,44.3 49.3,43.5 50,43.5 C 52,43.5 52,46.5 49,48.5 Z" fill="#f472b6"/>
                <path d="M 71,48.5 C 68,46.5 68,43.5 70,43.5 C 70.7,43.5 71,44.3 71,44.3 C 71,44.3 71.3,43.5 72,43.5 C 74,43.5 74,46.5 71,48.5 Z" fill="#f472b6"/>
                <circle cx="47.5" cy="43.8" r="1" fill="#ffffff"/>
                <circle cx="69.5" cy="43.8" r="1" fill="#ffffff"/>
            `;
            break;
        case 15: // サイバー目
            eyesSvg = `
                <rect x="43.5" y="42" width="11" height="7" rx="3" fill="#0f172a" stroke="#06b6d4" stroke-width="1.3"/>
                <rect x="65.5" y="42" width="11" height="7" rx="3" fill="#0f172a" stroke="#06b6d4" stroke-width="1.3"/>
                <circle cx="49" cy="45.5" r="2.2" fill="none" stroke="#22d3ee" stroke-width="1.4"/>
                <circle cx="71" cy="45.5" r="2.2" fill="none" stroke="#22d3ee" stroke-width="1.4"/>
                <circle cx="49" cy="45.5" r="0.9" fill="#e0f2fe"/>
                <circle cx="71" cy="45.5" r="0.9" fill="#e0f2fe"/>
            `;
            break;
        default: // 0: 標準
            eyesSvg = `
                <ellipse cx="49" cy="45.5" rx="3.7" ry="4.9" fill="#1e293b"/>
                <ellipse cx="71" cy="45.5" rx="3.7" ry="4.9" fill="#1e293b"/>
                <circle cx="47.6" cy="43.7" r="1.4" fill="#ffffff"/>
                <circle cx="69.6" cy="43.7" r="1.4" fill="#ffffff"/>
            `;
            break;
    }

    // 6. 口（mouth: 0..6）
    let mouthSvg = '';
    switch (Number(av.mouth) || 0) {
        case 1:
            mouthSvg = `<line x1="56.5" y1="58" x2="63.5" y2="58" stroke="#1e293b" stroke-width="1.7" stroke-linecap="round"/>`;
            break;
        case 2:
            mouthSvg = `<path d="M 55.5,56 Q 60,63 64.5,56 Z" fill="#e11d48"/>`;
            break;
        case 3: // 八重歯
            mouthSvg = `
                <path d="M 55.5,55.5 Q 60,62 64.5,55.5 Z" fill="#e11d48"/>
                <polygon points="56.5,55.5 58.3,55.5 57.4,58.2" fill="#ffffff"/>
            `;
            break;
        case 4: // ぽかん
            mouthSvg = `<ellipse cx="60" cy="58" rx="2.6" ry="3.5" fill="#881337"/>`;
            break;
        case 5: // 猫口 :3
            mouthSvg = `<path d="M 54.5,57 Q 57.2,60.5 60,57 Q 62.8,60.5 65.5,57" fill="none" stroke="#1e293b" stroke-width="1.8" stroke-linecap="round"/>`;
            break;
        case 6: // ニヤリ
            mouthSvg = `<path d="M 55,58.5 Q 61,60.5 65.5,55.5" fill="none" stroke="#1e293b" stroke-width="2" stroke-linecap="round"/>`;
            break;
        default:
            mouthSvg = `<path d="M 56,56.5 Q 60,61 64,56.5" fill="none" stroke="#1e293b" stroke-width="1.9" stroke-linecap="round"/>`;
            break;
    }

    // 7. 顔面装飾（メガネ・眼帯・まるメガネ・オーバルメガネ・サングラス）
    let faceAccSvg = '';
    const accIdx = Number(av.accessory) || 0;
    if (accIdx === 1) { // メガネ
        faceAccSvg = `
            <circle cx="49" cy="46" r="6.8" fill="none" stroke="#0284c7" stroke-width="1.7"/>
            <circle cx="71" cy="46" r="6.8" fill="none" stroke="#0284c7" stroke-width="1.7"/>
            <line x1="55.8" y1="46" x2="64.2" y2="46" stroke="#0284c7" stroke-width="1.7"/>
        `;
    } else if (accIdx === 6) { // 眼帯
        faceAccSvg = `
            <line x1="36" y1="38" x2="84" y2="55" stroke="#0f172a" stroke-width="1.7"/>
            <polygon points="64,42 76.5,43.5 73,53.5 62.5,51" fill="#0f172a"/>
        `;
    } else if (accIdx === 8) { // まるメガネ（スケッチ左下・左上）
        faceAccSvg = `
            <circle cx="49" cy="46" r="7.2" fill="rgba(186,230,253,0.32)" stroke="#78350f" stroke-width="2.6"/>
            <circle cx="71" cy="46" r="7.2" fill="rgba(186,230,253,0.32)" stroke="#78350f" stroke-width="2.6"/>
            <line x1="56.2" y1="46" x2="63.8" y2="46" stroke="#78350f" stroke-width="2.6"/>
        `;
    } else if (accIdx === 9) { // オーバルメガネ（スケッチ左下・最下段）
        faceAccSvg = `
            <ellipse cx="49" cy="46" rx="7.6" ry="4.8" fill="rgba(255,255,255,0.22)" stroke="#d97706" stroke-width="1.8"/>
            <ellipse cx="71" cy="46" rx="7.6" ry="4.8" fill="rgba(255,255,255,0.22)" stroke="#d97706" stroke-width="1.8"/>
            <line x1="56.6" y1="46" x2="63.4" y2="46" stroke="#d97706" stroke-width="1.8"/>
        `;
    } else if (accIdx === 12) { // サングラス
        faceAccSvg = `
            <rect x="41" y="41.5" width="16" height="9.2" rx="3" fill="#0f172a" stroke="#38bdf8" stroke-width="1.2"/>
            <rect x="63" y="41.5" width="16" height="9.2" rx="3" fill="#0f172a" stroke="#38bdf8" stroke-width="1.2"/>
            <line x1="57" y1="45" x2="63" y2="45" stroke="#0f172a" stroke-width="2.2"/>
            <line x1="44" y1="44" x2="48" y2="48" stroke="#38bdf8" stroke-width="1.3" opacity="0.7"/>
            <line x1="66" y1="44" x2="70" y2="48" stroke="#38bdf8" stroke-width="1.3" opacity="0.7"/>
        `;
    }

    // 8. 髪型（backHairSvg + frontHairSvg — hair: 0..13、9は「なし」）
    let backHairSvg = '';
    let frontHairSvg = '';
    switch (Number(av.hair) || 0) {
        case 1: // ミディアム
            backHairSvg = `<path d="M 33,46 C 30,28 40,16 60,16 C 80,16 90,28 87,46 C 92,58 88,70 83,72 L 37,72 C 32,70 28,58 33,46 Z" fill="${hairCol}"/>`;
            frontHairSvg = `<path d="M 37,37 C 44,44 54,43 60,38 C 67,44 76,42 82,36 L 83,28 C 73,18 47,18 37,28 Z" fill="${hairCol}"/>`;
            break;
        case 2: // ツーブロック
            frontHairSvg = `
                <path d="M 35,43 C 33,24 43,15 60,15 C 77,15 87,24 85,43 C 81,33 75,30 60,30 C 45,30 39,33 35,43 Z" fill="${hairCol}"/>
                <path d="M 36,38 Q 43,44 50,37 Q 57,45 65,38 Q 73,45 81,39 L 84,32 C 74,19 46,19 36,32 Z" fill="${hairCol}"/>
            `;
            break;
        case 3: // ツインテール
            backHairSvg = `
                <path d="M 30,43 C 20,46 18,66 28,74 C 32,66 33,53 35,45 Z" fill="${hairCol}"/>
                <path d="M 90,43 C 100,46 102,66 92,74 C 88,66 87,53 85,45 Z" fill="${hairCol}"/>
                <circle cx="31" cy="45" r="3" fill="#f43f5e"/>
                <circle cx="89" cy="45" r="3" fill="#f43f5e"/>
            `;
            frontHairSvg = `
                <path d="M 34,44 C 32,25 42,16 60,16 C 78,16 88,25 86,44 C 81,31 75,30 60,30 C 45,30 39,31 34,44 Z" fill="${hairCol}"/>
                <path d="M 37,39 Q 43,44 49,39 Q 55,44 60,39 Q 65,44 71,39 Q 77,44 83,39 L 83,29 C 73,19 47,19 37,29 Z" fill="${hairCol}"/>
            `;
            break;
        case 4: // ポニーテール
            backHairSvg = `
                <path d="M 70,22 C 92,15 99,32 92,50 C 85,41 81,32 74,28 Z" fill="${hairCol}"/>
                <circle cx="72" cy="24" r="3.4" fill="#f43f5e"/>
            `;
            frontHairSvg = `
                <path d="M 34,45 C 32,25 42,16 60,16 C 78,16 88,25 86,45 C 82,34 76,30 60,30 C 44,30 38,34 34,45 Z" fill="${hairCol}"/>
                <path d="M 37,39 Q 44,44 51,38 Q 58,45 65,39 Q 72,44 80,38 L 83,29 C 73,19 47,19 37,29 Z" fill="${hairCol}"/>
            `;
            break;
        case 5: // ボブ
            backHairSvg = `<path d="M 32,45 C 30,27 40,16 60,16 C 80,16 90,27 88,45 C 89,61 82,66 77,66 L 43,66 C 38,66 31,61 32,45 Z" fill="${hairCol}"/>`;
            frontHairSvg = `<path d="M 38,39 Q 45,43 52,38 Q 60,44 68,38 Q 75,43 82,39 L 82,29 C 72,19 48,19 38,29 Z" fill="${hairCol}"/>`;
            break;
        case 6: // ウルフカット
            backHairSvg = `
                <path d="M 30,54 C 26,62 22,70 29,74 C 33,70 35,62 36,57 Z" fill="${hairCol}"/>
                <path d="M 90,54 C 94,62 98,70 91,74 C 87,70 85,62 84,57 Z" fill="${hairCol}"/>
            `;
            frontHairSvg = `
                <path d="M 34,44 C 32,24 42,15 60,15 C 78,15 88,24 86,44 C 81,34 75,31 60,31 C 45,31 39,34 34,44 Z" fill="${hairCol}"/>
                <path d="M 36,39 Q 43,45 48,38 Q 55,46 60,37 Q 66,46 72,38 Q 77,45 84,38 L 83,29 C 73,19 47,19 36,29 Z" fill="${hairCol}"/>
            `;
            break;
        case 7: // アフロ
            backHairSvg = `<circle cx="60" cy="39" r="30" fill="${hairCol}"/>`;
            frontHairSvg = `<path d="M 40,39 Q 50,43 60,39 Q 70,43 80,39 L 80,30 C 68,23 52,23 40,30 Z" fill="${hairCol}"/>`;
            break;
        case 8: // ロングストレート
            backHairSvg = `
                <path d="M 32,44 L 29,88 L 43,88 L 43,60 Z" fill="${hairCol}"/>
                <path d="M 88,44 L 91,88 L 77,88 L 77,60 Z" fill="${hairCol}"/>
            `;
            frontHairSvg = `
                <path d="M 34,44 C 32,24 42,15 60,15 C 78,15 88,24 86,44 C 81,34 75,31 60,31 C 45,31 39,34 34,44 Z" fill="${hairCol}"/>
                <path d="M 37,38 L 83,38 L 83,29 C 73,19 47,19 37,29 Z" fill="${hairCol}"/>
            `;
            break;
        case 9: // なし（アニマル・すっきり）
            backHairSvg = '';
            frontHairSvg = '';
            break;
        case 10: // お団子ヘア
            backHairSvg = `
                <circle cx="38" cy="21" r="8.5" fill="${hairCol}"/>
                <circle cx="82" cy="21" r="8.5" fill="${hairCol}"/>
                <circle cx="38" cy="21" r="8.5" fill="none" stroke="#f43f5e" stroke-width="1.3" stroke-dasharray="4 4"/>
                <circle cx="82" cy="21" r="8.5" fill="none" stroke="#f43f5e" stroke-width="1.3" stroke-dasharray="4 4"/>
            `;
            frontHairSvg = `
                <path d="M 35,44 C 33,25 43,16 60,16 C 77,16 87,25 85,44 C 81,33 74,30 60,30 C 46,30 39,33 35,44 Z" fill="${hairCol}"/>
                <path d="M 38,38 Q 49,44 60,37 Q 71,44 82,38 L 82,29 C 72,19 48,19 38,29 Z" fill="${hairCol}"/>
            `;
            break;
        case 11: // サイドテール
            backHairSvg = `
                <path d="M 76,34 C 95,38 97,62 86,74 C 82,63 82,52 77,44 Z" fill="${hairCol}"/>
                <circle cx="79" cy="36" r="3.2" fill="#38bdf8"/>
            `;
            frontHairSvg = `
                <path d="M 34,45 C 32,25 42,16 60,16 C 78,16 88,25 86,45 C 82,34 75,30 60,30 C 45,30 38,34 34,45 Z" fill="${hairCol}"/>
                <path d="M 37,39 Q 48,45 60,38 Q 72,44 82,38 L 83,29 C 73,19 47,19 37,29 Z" fill="${hairCol}"/>
            `;
            break;
        case 12: // スパイキー
            frontHairSvg = `
                <path d="M 34,42 L 30,27 L 41,28 L 43,13 L 54,22 L 60,9 L 67,22 L 78,13 L 79,28 L 90,27 L 86,42 C 81,33 74,31 60,31 C 46,31 39,33 34,42 Z" fill="${hairCol}"/>
                <path d="M 38,39 L 45,33 L 50,42 L 58,32 L 64,42 L 71,33 L 82,39 L 82,29 L 38,29 Z" fill="${hairCol}"/>
            `;
            break;
        case 13: // ゆるウェーブ
            backHairSvg = `
                <path d="M 31,45 C 24,54 34,63 27,73 C 24,78 30,85 38,84 L 44,60 Z" fill="${hairCol}"/>
                <path d="M 89,45 C 96,54 86,63 93,73 C 96,78 90,85 82,84 L 76,60 Z" fill="${hairCol}"/>
            `;
            frontHairSvg = `
                <path d="M 34,44 C 32,24 42,15 60,15 C 78,15 88,24 86,44 C 81,34 74,30 60,30 C 46,30 39,34 34,44 Z" fill="${hairCol}"/>
                <path d="M 37,39 Q 48,45 60,38 Q 72,45 83,39 L 83,29 C 73,19 47,19 37,29 Z" fill="${hairCol}"/>
            `;
            break;
        default: // 0: ショート
            frontHairSvg = `
                <path d="M 34,46 C 32,27 42,16 60,16 C 78,16 88,27 86,46 C 82,35 76,31 60,31 C 44,31 38,35 34,46 Z" fill="${hairCol}"/>
                <path d="M 37,39 Q 43,43 48,37 Q 53,44 58,36 Q 64,44 70,37 Q 75,43 81,38 L 83,30 C 74,20 46,20 38,30 Z" fill="${hairCol}"/>
            `;
            break;
    }

    // 9. 頭部装飾（accessory: 2..5, 7, 10, 11, 13..15）
    let headAccSvg = '';
    switch (accIdx) {
        case 2: // キャップ
            headAccSvg = `
                <path d="M 33,28 C 33,12 45,8 60,8 C 75,8 87,12 87,28 Z" fill="#ea580c"/>
                <path d="M 28,28 Q 60,36 92,28 Q 60,31 28,28 Z" fill="#c2410c"/>
                <circle cx="60" cy="8" r="2.2" fill="#f59e0b"/>
            `;
            break;
        case 3: // リボン
            headAccSvg = `
                <polygon points="35,17 44,21 35,25" fill="#ec4899"/>
                <polygon points="53,17 44,21 53,25" fill="#ec4899"/>
                <circle cx="44" cy="21" r="2.7" fill="#f43f5e"/>
            `;
            break;
        case 4: // 王冠
            headAccSvg = `
                <polygon points="44,19 41,9 50,14 60,5 70,14 79,9 76,19" fill="#f59e0b" stroke="#b45309" stroke-width="1.2"/>
                <circle cx="60" cy="5.5" r="2" fill="#ef4444"/>
            `;
            break;
        case 5: // ヘッドセット
            headAccSvg = `
                <path d="M 34,42 C 34,19 44,14 60,14 C 76,14 86,19 86,42" fill="none" stroke="#334155" stroke-width="2.8"/>
                <rect x="30" y="38" width="6" height="12" rx="2" fill="#0284c7"/>
                <rect x="84" y="38" width="6" height="12" rx="2" fill="#0284c7"/>
                <path d="M 33,49 Q 40,59 50,57" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
                <circle cx="50" cy="57" r="1.8" fill="#ef4444"/>
            `;
            break;
        case 7: // 猫耳カチューシャ
            headAccSvg = `
                <path d="M 39,30 C 39,19 46,16 60,16 C 74,16 81,19 81,30" fill="none" stroke="#1e293b" stroke-width="2.2"/>
                <polygon points="37,22 42,7 51,19" fill="#f43f5e" stroke="#1e293b" stroke-width="1.3"/>
                <polygon points="40,20 43,11 48,19" fill="#fed7aa"/>
                <polygon points="83,22 78,7 69,19" fill="#f43f5e" stroke="#1e293b" stroke-width="1.3"/>
                <polygon points="80,20 77,11 72,19" fill="#fed7aa"/>
            `;
            break;
        case 10: // 天使の輪
            headAccSvg = `
                <ellipse cx="60" cy="9" rx="16" ry="4" fill="none" stroke="#facc15" stroke-width="2.8"/>
                <ellipse cx="60" cy="9" rx="16" ry="4" fill="none" stroke="#fef9c3" stroke-width="1"/>
            `;
            break;
        case 11: // 悪魔の角
            headAccSvg = `
                <path d="M 41,23 C 35,16 36,8 42,7 C 41,12 44,16 48,19 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.1"/>
                <path d="M 79,23 C 85,16 84,8 78,7 C 79,12 76,16 72,19 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.1"/>
            `;
            break;
        case 13: // 魔法の三角帽
            headAccSvg = `
                <ellipse cx="60" cy="22" rx="28" ry="5.5" fill="#581c87" stroke="#3b0764" stroke-width="1.2"/>
                <polygon points="40,21 63,2 79,21" fill="#581c87" stroke="#3b0764" stroke-width="1.2"/>
                <path d="M 44,18 L 76,18 L 78,21 L 42,21 Z" fill="#f59e0b"/>
                <polygon points="60,12 61.2,14.5 64,14.8 62,16.5 62.5,19 60,17.6 57.5,19 58,16.5 56,14.8 58.8,14.5" fill="#fef08a"/>
            `;
            break;
        case 14: // 伝説のティアラ（限定）
            headAccSvg = `
                <path d="M 42,20 L 46,11 L 53,16 L 60,6 L 67,16 L 74,11 L 78,20 Z" fill="#f59e0b" stroke="#b45309" stroke-width="1.1"/>
                <polygon points="60,9 62.5,13 60,17 57.5,13" fill="#38bdf8"/>
                <circle cx="48" cy="15" r="1.4" fill="#f472b6"/>
                <circle cx="72" cy="15" r="1.4" fill="#f472b6"/>
            `;
            break;
        case 15: // スターダスト・ハロー（コード限定）
            headAccSvg = `
                <ellipse cx="60" cy="10" rx="22" ry="5" fill="none" stroke="#c084fc" stroke-width="2" stroke-dasharray="5 3"/>
                <polygon points="39,10 40.5,7 42,10 45,11 42,12 40.5,15 39,12 36,11" fill="#fde047"/>
                <polygon points="80,9 81.2,6.5 82.4,9 85,10 82.4,11 81.2,13.5 80,11 77.5,10" fill="#38bdf8"/>
                <polygon points="60,3 61,5.5 63.5,6.2 61,7 60,9.5 59,7 56.5,6.2 59,5.5" fill="#f472b6"/>
            `;
            break;
        default:
            headAccSvg = '';
            break;
    }

    return `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}">
            ${defsSvg}
            ${backHairSvg}
            ${baseBodySvg}
            ${outfitSvg}
            ${shoesSvg}
            ${facePath}
            <circle cx="44" cy="53" r="3.8" fill="#f43f5e" opacity="0.35"/>
            <circle cx="76" cy="53" r="3.8" fill="#f43f5e" opacity="0.35"/>
            ${mouthSvg}
            ${eyesSvg}
            ${faceAccSvg}
            ${frontHairSvg}
            ${baseEarSvg}
            ${headAccSvg}
        </svg>
    `;
}

export function openAvatarEditor() {
    closeAllCategoryModals();
    editingAvatar = Object.assign({
        base: 0, skinColor: "#fcd34d", eyes: 0, mouth: 0, hair: 0, hairColor: "#1e293b", outfit: 0, accessory: 0, shoes: 0, msgId: 0
    }, JSON.parse(JSON.stringify(gameState.avatar || {})));
    editingAvatar.shoes = Math.max(0, parseInt(editingAvatar.shoes, 10) || 0);

    const sel = document.getElementById('avatar-msg-select');
    if (sel) sel.value = String(editingAvatar.msgId || 0);

    currentTab = 'base';
    document.querySelectorAll('#avatar-modal-overlay .item-tab').forEach(el => el.classList.remove('active'));
    document.getElementById('av-tab-base')?.classList.add('active');
    renderAvatarPreview();
    renderAvatarPalette();
    document.getElementById('avatar-modal-overlay')?.classList.remove('hidden');
}

export function closeAvatarEditor() {
    document.getElementById('avatar-modal-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

export function switchAvatarTab(tab) {
    currentTab = tab;
    document.querySelectorAll('#avatar-modal-overlay .item-tab').forEach(el => el.classList.remove('active'));
    document.getElementById(`av-tab-${tab}`)?.classList.add('active');
    renderAvatarPalette();
}

export function renderAvatarPreview() {
    const box = document.getElementById('avatar-preview-box');
    if (box && editingAvatar) {
        box.innerHTML = generateAvatarSvg(editingAvatar, 124);
    }
}

function getLockTagForPart(category, index) {
    const meta = getAvatarPartMeta(`${category}_${index}`);
    if (meta && meta.saleType === 'limited') return ' 🌟🔒';
    if (meta && meta.saleType === 'code') return ' 🎁🔒';
    return ' 🔒';
}

export function renderAvatarPalette() {
    const grid = document.getElementById('avatar-palette-grid');
    if (!grid || !editingAvatar) return;
    grid.innerHTML = '';

    const def = AVATAR_PARTS_DEF;

    if (currentTab === 'base') {
        def.bases.forEach((name, i) => {
            const isUnlocked = isAvatarPartUnlocked('base', i);
            const isSel = Number(editingAvatar.base) === i;
            const lockIcon = !isUnlocked ? getLockTagForPart('base', i) : '';
            const btnClass = isSel ? 'btn-orange' : (isUnlocked ? 'btn-navy' : 'btn-gray');
            grid.innerHTML += `<button type="button" class="menu-btn ${btnClass}" style="height:44px; font-size:0.78em; ${!isUnlocked ? 'opacity:0.75;' : ''}" onclick="selectAvatarPart('base', ${i})">${name}${lockIcon}</button>`;
        });
        def.skinColors.forEach((col, i) => {
            const isUnlocked = isAvatarPartUnlocked('skinColor', i);
            const isSel = editingAvatar.skinColor === col;
            const borderCol = isSel ? '#3b82f6' : (isUnlocked ? '#cbd5e1' : '#64748b');
            const label = def.skinColorNames[i] || '';
            const lockIcon = !isUnlocked ? ' 🔒' : '';
            const txtCol = (i === 5 || i === 6 || i === 0 || i === 4) ? '#1e293b' : '#ffffff';
            grid.innerHTML += `<button type="button" class="menu-btn" style="height:44px; background:${col}; color:${txtCol}; font-size:0.75em; border: 3px solid ${borderCol}; display:flex; align-items:center; justify-content:center; ${!isUnlocked ? 'opacity:0.78;' : ''}" onclick="selectAvatarPart('skinColor', '${col}')">${label}${lockIcon}</button>`;
        });
    } else if (currentTab === 'eyes') {
        def.eyes.forEach((name, i) => {
            const isUnlocked = isAvatarPartUnlocked('eyes', i);
            const isSel = Number(editingAvatar.eyes) === i;
            const lockIcon = !isUnlocked ? getLockTagForPart('eyes', i) : '';
            const btnClass = isSel ? 'btn-orange' : (isUnlocked ? 'btn-navy' : 'btn-gray');
            grid.innerHTML += `<button type="button" class="menu-btn ${btnClass}" style="height:44px; font-size:0.78em; ${!isUnlocked ? 'opacity:0.75;' : ''}" onclick="selectAvatarPart('eyes', ${i})">${name}${lockIcon}</button>`;
        });
        def.mouths.forEach((name, i) => {
            const isUnlocked = isAvatarPartUnlocked('mouth', i);
            const isSel = Number(editingAvatar.mouth) === i;
            const lockIcon = !isUnlocked ? getLockTagForPart('mouth', i) : '';
            const btnClass = isSel ? 'btn-orange' : 'btn-gray';
            grid.innerHTML += `<button type="button" class="menu-btn ${btnClass}" style="height:44px; font-size:0.78em; ${!isUnlocked ? 'opacity:0.75;' : ''}" onclick="selectAvatarPart('mouth', ${i})">口: ${name}${lockIcon}</button>`;
        });
    } else if (currentTab === 'hair') {
        def.hairs.forEach((name, i) => {
            const isUnlocked = isAvatarPartUnlocked('hair', i);
            const isSel = Number(editingAvatar.hair) === i;
            const lockIcon = !isUnlocked ? getLockTagForPart('hair', i) : '';
            const btnClass = isSel ? 'btn-orange' : (isUnlocked ? 'btn-navy' : 'btn-gray');
            grid.innerHTML += `<button type="button" class="menu-btn ${btnClass}" style="height:44px; font-size:0.78em; ${!isUnlocked ? 'opacity:0.75;' : ''}" onclick="selectAvatarPart('hair', ${i})">${name}${lockIcon}</button>`;
        });
    } else if (currentTab === 'hairColor') {
        def.hairColors.forEach((col, i) => {
            const isUnlocked = isAvatarPartUnlocked('hairColor', i);
            const isSel = editingAvatar.hairColor === col;
            const borderCol = isSel ? '#3b82f6' : (isUnlocked ? '#cbd5e1' : '#64748b');
            const lockIcon = !isUnlocked ? getLockTagForPart('hairColor', i) : '';
            const bgCss = col === 'galaxy'
                ? 'linear-gradient(135deg, #312e81 0%, #a855f7 50%, #38bdf8 100%)'
                : col;
            const txtCol = (col === '#e2e8f0') ? '#1e293b' : '#ffffff';
            grid.innerHTML += `<button type="button" class="menu-btn" style="height:44px; background:${bgCss}; color:${txtCol}; font-size:0.78em; border: 3px solid ${borderCol}; ${!isUnlocked ? 'opacity:0.78;' : ''}" onclick="selectAvatarPart('hairColor', '${col}')">${def.hairColorNames[i]}${lockIcon}</button>`;
        });
    } else if (currentTab === 'outfit') {
        def.outfits.forEach((name, i) => {
            const isUnlocked = isAvatarPartUnlocked('outfit', i);
            const isSel = Number(editingAvatar.outfit) === i;
            const lockIcon = !isUnlocked ? getLockTagForPart('outfit', i) : '';
            const btnClass = isSel ? 'btn-orange' : (isUnlocked ? 'btn-navy' : 'btn-gray');
            grid.innerHTML += `<button type="button" class="menu-btn ${btnClass}" style="height:44px; font-size:0.76em; ${!isUnlocked ? 'opacity:0.75;' : ''}" onclick="selectAvatarPart('outfit', ${i})">${name}${lockIcon}</button>`;
        });
    } else if (currentTab === 'acc') {
        def.accessories.forEach((name, i) => {
            const isUnlocked = isAvatarPartUnlocked('accessory', i);
            const isSel = Number(editingAvatar.accessory) === i;
            const lockIcon = !isUnlocked ? getLockTagForPart('accessory', i) : '';
            const btnClass = isSel ? 'btn-orange' : (isUnlocked ? 'btn-navy' : 'btn-gray');
            grid.innerHTML += `<button type="button" class="menu-btn ${btnClass}" style="height:44px; font-size:0.76em; ${!isUnlocked ? 'opacity:0.75;' : ''}" onclick="selectAvatarPart('accessory', ${i})">${name}${lockIcon}</button>`;
        });
    } else if (currentTab === 'shoes') {
        def.shoes.forEach((name, i) => {
            const isUnlocked = isAvatarPartUnlocked('shoes', i);
            const isSel = Number(editingAvatar.shoes || 0) === i;
            const lockIcon = !isUnlocked ? getLockTagForPart('shoes', i) : '';
            const btnClass = isSel ? 'btn-orange' : (isUnlocked ? 'btn-navy' : 'btn-gray');
            grid.innerHTML += `<button type="button" class="menu-btn ${btnClass}" style="height:44px; font-size:0.76em; ${!isUnlocked ? 'opacity:0.75;' : ''}" onclick="selectAvatarPart('shoes', ${i})">${name}${lockIcon}</button>`;
        });
    }
}

export function selectAvatarPart(key, val) {
    if (!editingAvatar) return;

    let index = val;
    if (key === 'skinColor') {
        index = AVATAR_PARTS_DEF.skinColors.indexOf(val);
    } else if (key === 'hairColor') {
        index = AVATAR_PARTS_DEF.hairColors.indexOf(val);
    }

    if (!isAvatarPartUnlocked(key, index)) {
        playSE('miss');
        showAlert(getAvatarPartLockHint(key, index));
        return;
    }

    editingAvatar[key] = val;
    playSE('hit');
    renderAvatarPreview();
    renderAvatarPalette();
}

export function updateAvatarMsg(val) {
    if (!editingAvatar) return;
    editingAvatar.msgId = parseInt(val, 10) || 0;
}

export function randomizeAvatar() {
    if (!editingAvatar) return;
    const def = AVATAR_PARTS_DEF;

    const availableBases = def.bases.map((_, i) => i).filter(i => isAvatarPartUnlocked('base', i));
    const availableSkins = def.skinColors.filter((_, i) => isAvatarPartUnlocked('skinColor', i));
    const availableEyes = def.eyes.map((_, i) => i).filter(i => isAvatarPartUnlocked('eyes', i));
    const availableMouths = def.mouths.map((_, i) => i).filter(i => isAvatarPartUnlocked('mouth', i));
    const availableHairs = def.hairs.map((_, i) => i).filter(i => isAvatarPartUnlocked('hair', i));
    const availableHairColors = def.hairColors.filter((_, i) => isAvatarPartUnlocked('hairColor', i));
    const availableOutfits = def.outfits.map((_, i) => i).filter(i => isAvatarPartUnlocked('outfit', i));
    const availableAccessories = def.accessories.map((_, i) => i).filter(i => isAvatarPartUnlocked('accessory', i));
    const availableShoes = def.shoes.map((_, i) => i).filter(i => isAvatarPartUnlocked('shoes', i));

    editingAvatar.base = availableBases[Math.floor(Math.random() * availableBases.length)];
    editingAvatar.skinColor = availableSkins[Math.floor(Math.random() * availableSkins.length)];
    editingAvatar.eyes = availableEyes[Math.floor(Math.random() * availableEyes.length)];
    editingAvatar.mouth = availableMouths[Math.floor(Math.random() * availableMouths.length)];
    editingAvatar.hair = availableHairs[Math.floor(Math.random() * availableHairs.length)];
    editingAvatar.hairColor = availableHairColors[Math.floor(Math.random() * availableHairColors.length)];
    editingAvatar.outfit = availableOutfits[Math.floor(Math.random() * availableOutfits.length)];
    editingAvatar.accessory = availableAccessories[Math.floor(Math.random() * availableAccessories.length)];
    editingAvatar.shoes = availableShoes[Math.floor(Math.random() * availableShoes.length)];
    editingAvatar.msgId = Math.floor(Math.random() * AVATAR_MESSAGES.length);

    const sel = document.getElementById('avatar-msg-select');
    if (sel) sel.value = String(editingAvatar.msgId);

    playSE('start');
    renderAvatarPreview();
    renderAvatarPalette();
}

export function saveAvatarSettings() {
    if (!editingAvatar) return;
    gameState.avatar = JSON.parse(JSON.stringify(editingAvatar));
    saveGame();
    playSE('win');
    updateTitleInfo();
    updateCategoryBadges();
    showAlert("🎨 アバター設定を保存しました！");
    closeAvatarEditor();
}
