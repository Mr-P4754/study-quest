// ============================================================================
// js/adventure/defense-defs.js
// Ver 13.1.0: 『スタディ・ディフェンス』定数・ロール・キャノン・ステージ定義
// （js/defense-engine.js から純粋データ定義を分離: REQ-MOD03）
// ============================================================================

export const WORLD_W = 1000;
export const WORLD_H = 260;
export const PLAYER_CASTLE_X = 70;
export const ENEMY_CASTLE_X = 930;
export const GROUND_Y = 212;
export const MAX_ALLIES = 15;
export const MAX_ENEMIES = 20;
export const MAX_EN = 100;
export const MAX_SP = 3;
export const EN_REGEN_PER_SEC = 1.5;
export const BASE_QUIZ_TIME = 12;

export const ROLE_DEFS = {
    ATK: {
        role: 'ATK',
        short: '突撃',
        name: '突撃アタッカー',
        hpMult: 120,
        atkMult: 32,
        range: 48,
        speed: 68,
        atkInterval: 1.1,
        cd: 4.5,
        color: '#ef4444',
        ring: '#fca5a5',
        emoji: '🔥',
        traitText: '近接・25%クリティカル(1.5倍)'
    },
    TIME: {
        role: 'TIME',
        short: '妨害',
        name: '妨害レンジャー',
        hpMult: 95,
        atkMult: 22,
        range: 155,
        speed: 50,
        atkInterval: 1.4,
        cd: 5.5,
        color: '#0ea5e9',
        ring: '#7dd3fc',
        emoji: '💧',
        traitText: '遠距離・命中2.5秒スロウ(-40%)'
    },
    EXP: {
        role: 'EXP',
        short: '範囲',
        name: '支援・範囲術師',
        hpMult: 100,
        atkMult: 20,
        range: 115,
        speed: 56,
        atkInterval: 1.5,
        cd: 5.0,
        color: '#eab308',
        ring: '#fde047',
        emoji: '⚡',
        traitText: '範囲45px・撃破時EN+5回収'
    },
    ALL: {
        role: 'ALL',
        short: '万能',
        name: '万能ヒーロー',
        hpMult: 140,
        atkMult: 28,
        range: 90,
        speed: 62,
        atkInterval: 1.2,
        cd: 7.0,
        color: '#a855f7',
        ring: '#e879f9',
        emoji: '✨',
        traitText: '小範囲＋味方ATK+10%オーラ'
    }
};

export const CANNON_DEFS = {
    ATK: {
        attr: 'ATK',
        name: 'ブレイズキャノン',
        short: 'ブレイズ',
        emoji: '🔥',
        effectType: 'damage',
        color: '#f97316',
        desc: '全敵に大ダメージ＋120pxノックバック'
    },
    TIME: {
        attr: 'TIME',
        name: 'フリーズウェイブ',
        short: 'フリーズ',
        emoji: '💧',
        effectType: 'heal',
        color: '#38bdf8',
        desc: '全敵5秒完全停止＋クイズ時間全回復'
    },
    EXP: {
        attr: 'EXP',
        name: 'サンダーチャージ',
        short: 'サンダー',
        emoji: '⚡',
        effectType: 'exp',
        color: '#facc15',
        desc: 'EN+50回復＋3秒間全味方の攻撃速度1.5倍'
    },
    ALL: {
        attr: 'ALL',
        name: 'ミラクルビーム',
        short: 'ミラクル',
        emoji: '✨',
        effectType: 'all',
        color: '#c084fc',
        desc: '全敵中ダメ＋80pxKB＋EN+30＋自城HP15%回復'
    }
};

export const STAGES = [
    {
        id: 1,
        name: 'えんぴつ草原',
        shortName: '草原',
        stagePower: 1.00,
        castleHp: 500,
        spawnInterval: 5.5,
        drops: { red: 2, blue: 0 },
        hintAttr: 'ATK',
        theme: { skyTop: '#38bdf8', skyBot: '#bae6fd', hillFar: '#4ade80', hillNear: '#22c55e', groundTop: '#16a34a', groundBot: '#713f12', castle: '#b45309', deco: 'meadow' },
        enemies: [
            { name: 'ちびえんぴつ', emoji: '✏️', attr: 'ATK', scale: 0.56, radius: 18, weight: 5 },
            { name: 'けしカス兵', emoji: '🧽', attr: 'TIME', scale: 0.54, radius: 17, weight: 3 },
            { name: 'おりがみ鳥', emoji: '📄', attr: 'EXP', scale: 0.52, radius: 17, weight: 2 }
        ],
        boss: { name: 'えんぴつ番長', emoji: '✏️', attr: 'ATK', scale: 1.25, radius: 29 }
    },
    {
        id: 2,
        name: 'けしゴム砂漠',
        shortName: '砂漠',
        stagePower: 1.15,
        castleHp: 680,
        spawnInterval: 5.1,
        drops: { red: 1, blue: 1 },
        hintAttr: 'TIME',
        theme: { skyTop: '#fb923c', skyBot: '#fef08a', hillFar: '#f59e0b', hillNear: '#d97706', groundTop: '#eab308', groundBot: '#92400e', castle: '#9a3412', deco: 'desert' },
        enemies: [
            { name: 'けしゴムゴーレム', emoji: '🧽', attr: 'TIME', scale: 0.64, radius: 19, weight: 4 },
            { name: 'さばくクリップ', emoji: '📎', attr: 'ATK', scale: 0.60, radius: 17, weight: 4 },
            { name: 'すなホッチキス', emoji: '📌', attr: 'EXP', scale: 0.58, radius: 18, weight: 2 }
        ],
        boss: { name: '砂漠のけしゴム王', emoji: '🧽', attr: 'TIME', scale: 1.38, radius: 30 }
    },
    {
        id: 3,
        name: 'みずいろ定規の川',
        shortName: '定規川',
        stagePower: 1.32,
        castleHp: 860,
        spawnInterval: 4.8,
        drops: { red: 0, blue: 3 },
        hintAttr: 'TIME',
        theme: { skyTop: '#0284c7', skyBot: '#a5f3fc', hillFar: '#0ea5e9', hillNear: '#0369a1', groundTop: '#38bdf8', groundBot: '#1e3a8a', castle: '#075985', deco: 'river' },
        enemies: [
            { name: 'さざなみ定規', emoji: '📏', attr: 'TIME', scale: 0.68, radius: 19, weight: 5 },
            { name: 'みずぶで兵', emoji: '🖌️', attr: 'TIME', scale: 0.66, radius: 18, weight: 3 },
            { name: 'しぶきインク', emoji: '💧', attr: 'EXP', scale: 0.62, radius: 18, weight: 2 }
        ],
        boss: { name: '激流の定規将軍', emoji: '📏', attr: 'TIME', scale: 1.48, radius: 31 }
    },
    {
        id: 4,
        name: 'クレヨン火山',
        shortName: '火山',
        stagePower: 1.50,
        castleHp: 1080,
        spawnInterval: 4.5,
        drops: { red: 3, blue: 0 },
        hintAttr: 'ATK',
        theme: { skyTop: '#7f1d1d', skyBot: '#f97316', hillFar: '#991b1b', hillNear: '#7c2d12', groundTop: '#dc2626', groundBot: '#450a0a', castle: '#7f1d1d', deco: 'volcano' },
        enemies: [
            { name: 'あかクレヨン兵', emoji: '🖍️', attr: 'ATK', scale: 0.74, radius: 19, weight: 5 },
            { name: 'まぐま色えんぴつ', emoji: '🔥', attr: 'ATK', scale: 0.78, radius: 20, weight: 3 },
            { name: 'けむりチョーク', emoji: '💨', attr: 'EXP', scale: 0.68, radius: 18, weight: 2 }
        ],
        boss: { name: '灼熱クレヨン魔人', emoji: '🖍️', attr: 'ATK', scale: 1.58, radius: 32 }
    },
    {
        id: 5,
        name: 'かみなり黒板の塔',
        shortName: '黒板塔',
        stagePower: 1.70,
        castleHp: 1320,
        spawnInterval: 4.2,
        drops: { red: 1, blue: 2 },
        hintAttr: 'EXP',
        theme: { skyTop: '#1e1b4b', skyBot: '#4338ca', hillFar: '#312e81', hillNear: '#1e293b', groundTop: '#065f46', groundBot: '#064e3b', castle: '#3730a3', deco: 'tower' },
        enemies: [
            { name: 'いかずちチョーク', emoji: '⚡', attr: 'EXP', scale: 0.76, radius: 19, weight: 5 },
            { name: 'こくばんけし隊長', emoji: '🧱', attr: 'TIME', scale: 0.80, radius: 20, weight: 3 },
            { name: 'でんげきペン', emoji: '🖊️', attr: 'ATK', scale: 0.78, radius: 19, weight: 2 }
        ],
        boss: { name: '雷撃のチョーク大佐', emoji: '⚡', attr: 'EXP', scale: 1.66, radius: 32 }
    },
    {
        id: 6,
        name: 'はさみ渓谷',
        shortName: '渓谷',
        stagePower: 1.92,
        castleHp: 1580,
        spawnInterval: 4.0,
        drops: { red: 2, blue: 2 },
        hintAttr: 'ATK',
        theme: { skyTop: '#4c1d95', skyBot: '#fb7185', hillFar: '#7e22ce', hillNear: '#581c87', groundTop: '#9a3412', groundBot: '#431407', castle: '#6b21a8', deco: 'canyon' },
        enemies: [
            { name: 'はさみアサシン', emoji: '✂️', attr: 'ATK', scale: 0.82, radius: 20, weight: 4 },
            { name: 'カッター兵', emoji: '🗡️', attr: 'ATK', scale: 0.84, radius: 20, weight: 3 },
            { name: 'テープ術師', emoji: '🩹', attr: 'TIME', scale: 0.78, radius: 19, weight: 3 }
        ],
        boss: { name: '鉄切りハサミ騎士', emoji: '✂️', attr: 'ATK', scale: 1.75, radius: 33 }
    },
    {
        id: 7,
        name: 'コンパス氷河',
        shortName: '氷河',
        stagePower: 2.15,
        castleHp: 1880,
        spawnInterval: 3.8,
        drops: { red: 1, blue: 3 },
        hintAttr: 'TIME',
        theme: { skyTop: '#0f172a', skyBot: '#38bdf8', hillFar: '#7dd3fc', hillNear: '#0284c7', groundTop: '#e0f2fe', groundBot: '#0369a1', castle: '#0c4a6e', deco: 'glacier' },
        enemies: [
            { name: 'こおりコンパス', emoji: '🧭', attr: 'TIME', scale: 0.86, radius: 20, weight: 4 },
            { name: 'ぶんき雪だるま', emoji: '❄️', attr: 'TIME', scale: 0.88, radius: 21, weight: 3 },
            { name: 'オーロラ蛍光ペン', emoji: '✨', attr: 'EXP', scale: 0.84, radius: 20, weight: 3 }
        ],
        boss: { name: '氷結コンパス女王', emoji: '🧭', attr: 'TIME', scale: 1.84, radius: 34 }
    },
    {
        id: 8,
        name: '万年筆の闇森',
        shortName: '闇森',
        stagePower: 2.40,
        castleHp: 2180,
        spawnInterval: 3.6,
        drops: { red: 2, blue: 2 },
        hintAttr: 'EXP',
        theme: { skyTop: '#090d16', skyBot: '#312e81', hillFar: '#1e1b4b', hillNear: '#0f172a', groundTop: '#1e293b', groundBot: '#020617', castle: '#1e1b4b', deco: 'forest' },
        enemies: [
            { name: 'しっこく万年筆', emoji: '🖋️', attr: 'EXP', scale: 0.90, radius: 20, weight: 4 },
            { name: 'かげのインク兵', emoji: '🖤', attr: 'ATK', scale: 0.92, radius: 20, weight: 3 },
            { name: 'きりさめ定規', emoji: '📐', attr: 'TIME', scale: 0.88, radius: 20, weight: 3 }
        ],
        boss: { name: '漆黒の万年筆公爵', emoji: '🖋️', attr: 'EXP', scale: 1.94, radius: 34 }
    },
    {
        id: 9,
        name: '黄金ノート神殿',
        shortName: '神殿',
        stagePower: 2.68,
        castleHp: 2480,
        spawnInterval: 3.4,
        drops: { red: 3, blue: 2 },
        hintAttr: 'ALL',
        theme: { skyTop: '#451a03', skyBot: '#f59e0b', hillFar: '#b45309', hillNear: '#78350f', groundTop: '#fbbf24', groundBot: '#78350f', castle: '#b45309', deco: 'temple' },
        enemies: [
            { name: 'おうごんノート兵', emoji: '📒', attr: 'ALL', scale: 0.94, radius: 21, weight: 3 },
            { name: 'しんでん筆騎士', emoji: '⚔️', attr: 'ATK', scale: 0.96, radius: 21, weight: 3 },
            { name: 'ひかりの分度器', emoji: '🌟', attr: 'EXP', scale: 0.92, radius: 20, weight: 2 },
            { name: 'せいなる消し盾', emoji: '🛡️', attr: 'TIME', scale: 0.96, radius: 21, weight: 2 }
        ],
        boss: { name: '黄金ノート守護神', emoji: '📒', attr: 'ALL', scale: 2.05, radius: 36 }
    },
    {
        id: 10,
        name: '魔王の筆箱城',
        shortName: '筆箱城',
        stagePower: 2.95,
        castleHp: 2850,
        spawnInterval: 3.2,
        drops: { red: 3, blue: 2 },
        hintAttr: 'ALL',
        theme: { skyTop: '#180524', skyBot: '#991b1b', hillFar: '#3b0764', hillNear: '#450a0a', groundTop: '#581c87', groundBot: '#1e1b4b', castle: '#4c0519', deco: 'demon' },
        enemies: [
            { name: 'まおう親衛ペン', emoji: '😈', attr: 'ATK', scale: 1.00, radius: 21, weight: 3 },
            { name: 'ダーク定規魔導', emoji: '🔮', attr: 'TIME', scale: 0.98, radius: 21, weight: 3 },
            { name: 'らいめい黒板竜', emoji: '🐉', attr: 'EXP', scale: 1.02, radius: 22, weight: 2 },
            { name: 'ふでばこ重装兵', emoji: '🏰', attr: 'ALL', scale: 1.04, radius: 22, weight: 2 }
        ],
        boss: { name: '魔王ペンケース大帝', emoji: '👑', attr: 'ALL', scale: 2.18, radius: 38 }
    }
];

export const ENDLESS_STAGE_META = {
    id: 'endless',
    name: 'エンドレス防衛',
    shortName: 'エンドレス',
    stagePower: 1.35,
    castleHp: 600,
    spawnInterval: 4.4,
    theme: { skyTop: '#0f172a', skyBot: '#6d28d9', hillFar: '#312e81', hillNear: '#1e1b4b', groundTop: '#4c1d95', groundBot: '#0f172a', castle: '#581c87', deco: 'endless' }
};

export const FRIEND_STAGE_META = {
    id: 'friend',
    name: 'フレンド軍団迎撃',
    shortName: 'QR対戦',
    stagePower: 1.60,
    castleHp: 1450,
    spawnInterval: 4.1,
    drops: { red: 2, blue: 2 },
    theme: { skyTop: '#064e3b', skyBot: '#38bdf8', hillFar: '#047857', hillNear: '#065f46', groundTop: '#10b981', groundBot: '#064e3b', castle: '#0f766e', deco: 'friend' }
};

