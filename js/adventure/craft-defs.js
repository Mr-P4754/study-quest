// ============================================================================
// js/adventure/craft-defs.js
// Ver 13.1.0: 『クラフト＆ナイト・サバイバル』定数・施設・ボス・属性パッシブ定義
// （js/craft-survival-engine.js から純粋データ定義を分離: REQ-MOD03）
// ============================================================================

export const GRID_SIZE = 7;
export const TOTAL_TILES = GRID_SIZE * GRID_SIZE; // 49
export const HQ_INDEX = 24; // (3, 3)
export const MAX_AP = 5;
export const MINING_SET_COUNT = 3;
export const MINING_TIME_SEC = 15;
export const MAX_SP = 3;
export const B62_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export const BUILDING_ORDER = ['W1', 'W2', 'T1', 'G1', 'A1', 'F1', 'H1'];

export const BUILDING_DEFS = {
    W1: {
        id: 'W1',
        name: '木の柵',
        emoji: '🪵',
        cost: { w: 2, s: 0, m: 0 },
        hp: [120, 195, 290],
        maxCount: 20,
        primaryRes: 'w',
        walkable: false,
        desc: '低コストの壁。モンスターの進路をふさいで足止め！'
    },
    W2: {
        id: 'W2',
        name: '石の城壁',
        emoji: '🪨',
        cost: { w: 1, s: 3, m: 0 },
        hp: [320, 510, 740],
        maxCount: 16,
        primaryRes: 's',
        walkable: false,
        desc: 'とても頑丈な要塞の壁。高日数のボス防衛の要！'
    },
    T1: {
        id: 'T1',
        name: 'トゲトラップ',
        emoji: '🌵',
        cost: { w: 2, s: 2, m: 0 },
        hp: [150, 235, 340],
        maxCount: 10,
        primaryRes: 'w',
        walkable: true,
        dmg: [48, 82, 125],
        desc: '踏んだ敵に通過ダメージ＋一時足止め！通路に置こう'
    },
    G1: {
        id: 'G1',
        name: '見張り台',
        emoji: '🗼',
        cost: { w: 3, s: 2, m: 0 },
        hp: [180, 280, 400],
        maxCount: 4,
        primaryRes: 'w',
        walkable: false,
        atkMult: [1.0, 1.35, 1.75],
        desc: '所持キャラを1体配置！属性ごとの固有迎撃＆パッシブ発動'
    },
    A1: {
        id: 'A1',
        name: '魔石タレット',
        emoji: '🔮',
        cost: { w: 0, s: 2, m: 3 },
        hp: [160, 250, 360],
        maxCount: 6,
        primaryRes: 'm',
        walkable: false,
        dmg: [68, 108, 158],
        desc: 'クイズ正解時に一番近い敵へ貫通魔石レーザーを発射！'
    },
    F1: {
        id: 'F1',
        name: 'かがり火',
        emoji: '🔥',
        cost: { w: 3, s: 0, m: 1 },
        hp: [140, 220, 320],
        maxCount: 4,
        primaryRes: 'w',
        walkable: false,
        decayCut: [0.12, 0.16, 0.20],
        auraAtk: [0.15, 0.20, 0.25],
        desc: '夜の焚き火減少を緩和＋周囲2マスの攻撃力UP（+15%〜）'
    },
    H1: {
        id: 'H1',
        name: '修理工房',
        emoji: '⛲',
        cost: { w: 3, s: 3, m: 2 },
        hp: [150, 240, 350],
        maxCount: 2,
        primaryRes: 's',
        walkable: false,
        repairPct: [0.25, 0.30, 0.35],
        desc: '毎朝（夜明け時）に全建築物＆本部HPを25%〜自動修復！'
    }
};

export const HQ_LEVELS = [
    { lv: 1, maxHp: 500, cost: null, atk: 42 },
    { lv: 2, maxHp: 750, cost: { w: 4, s: 4, m: 1 }, atk: 58 },
    { lv: 3, maxHp: 1000, cost: { w: 6, s: 6, m: 2 }, atk: 76 },
    { lv: 4, maxHp: 1250, cost: { w: 8, s: 8, m: 3 }, atk: 96 },
    { lv: 5, maxHp: 1500, cost: { w: 10, s: 10, m: 5 }, atk: 120 }
];

export const BOSS_MILESTONES = {
    7: {
        name: '紅月の巨狼',
        emoji: '🐺',
        bonusXp: 3000,
        redPages: 3,
        bluePages: 3,
        title: '🔥 7夜突破の開拓者'
    },
    14: {
        name: '闇夜の鉄巨人',
        emoji: '🤖',
        bonusXp: 6000,
        redPages: 5,
        bluePages: 5,
        title: '⚔️ 14夜の要塞守護者'
    },
    21: {
        name: '紅蓮のワイバーン',
        emoji: '🐉',
        bonusXp: 10000,
        redPages: 7,
        bluePages: 7,
        title: '🛡️ 21夜の不屈の賢者'
    },
    30: {
        name: '深淵の魔王',
        emoji: '👹',
        bonusXp: 15000,
        redPages: 10,
        bluePages: 10,
        title: '👑 30夜制覇の覇王'
    },
    50: {
        name: '終焉の古龍',
        emoji: '🐲',
        bonusXp: 25000,
        redPages: 15,
        bluePages: 15,
        title: '🌟 50夜の伝説'
    },
    99: {
        name: '99夜の支配者',
        emoji: '👁️',
        bonusXp: 50000,
        redPages: 25,
        bluePages: 25,
        title: '🏆 伝説の99夜サバイバー'
    }
};

export const GUARD_PASSIVE_DESC = {
    ATK: '🔥 ATK: 周囲2マスに高火力ショット（×1.55）',
    TIME: '💧 TIME: 周囲2マス鈍足化＋夜タイマー +1.0秒',
    EXP: '⚡ EXP: 範囲雷撃（最大3体）＋夜明けXP +15%',
    ALL: '✨ ALL: 広範囲光弾＋正解毎に周囲設備を自動修復'
};

export const PERIMETER_INDICES = (() => {
    const arr = [];
    for (let i = 0; i < TOTAL_TILES; i++) {
        const r = Math.floor(i / GRID_SIZE);
        const c = i % GRID_SIZE;
        if (r === 0 || r === GRID_SIZE - 1 || c === 0 || c === GRID_SIZE - 1) arr.push(i);
    }
    return arr;
})();


export function getBuildingMaxHp(typeId, lv = 1) {
    const def = BUILDING_DEFS[typeId];
    if (!def) return 100;
    const clampedLv = Math.min(3, Math.max(1, Number(lv) || 1));
    return def.hp[clampedLv - 1];
}
