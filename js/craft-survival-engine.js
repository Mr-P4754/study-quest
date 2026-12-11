// ==========================================
// js/craft-survival-engine.js
// Phase 5: クラフト＆ナイト・サバイバル（昼と夜の拠点防衛）
// 昼夜ステートマシン・教科連動採掘・7×7拠点クラフト・進路探索防衛・中断セーブ・QR設計図共有
// ==========================================

import {
    gameState,
    rawData,
    runtimeState,
    saveGame,
    getDefaultSurvivalCraftState
} from './state.js?v=12.2.1';

import {
    playSE,
    playBGM,
    stopBGM,
    getGradeMultiplier
} from './utils.js?v=12.2.1';

import {
    closeAllCategoryModals,
    returnToCurrentCategory,
    showAlert,
    showConfirm,
    GuideModule,
    updateCategoryBadges
} from './ui-manager.js?v=12.2.1';

import {
    loadQuestionPool,
    pickNextQuestion,
    recordAnswerResult,
    finalizeAdventurePlay,
    populateGradeSelect,
    populateSubjectSelect,
    populateUnitSelect,
    getCharaMaster,
    getCharaInv,
    getCharaPrimaryAttr,
    getAttrEmoji,
    getAttrNameJa,
    getEffectiveCharaPower,
    getCharaHeldItemData,
    getShopPermBonus,
    getOwnedCharaEntries,
    renderCharaVisualHtml,
    loadCharaCanvasImage,
    formatJaNumber
} from './quiz-adapter.js?v=12.2.1';

import {
    packAvatarCode,
    unpackAvatarCode,
    registerShareHandler,
    openQrShareModal
} from './qr-share-core.js?v=12.2.1';

import { generateAvatarSvg } from './avatar-engine.js?v=12.2.1';
import { generateStudyelSvg, extractStudyelFormKey } from './studyel-engine.js?v=12.2.1';
import {
    openAdventureTutorial,
    maybeShowFirstTimeTutorial,
    startAdventureSpotlightTour,
    maybeRunFirstTimeSpotlight
} from './adventure-tutorial.js?v=12.2.1';

// ==========================================
// 定数・マスター定義
// ==========================================

const GRID_SIZE = 7;
const TOTAL_TILES = GRID_SIZE * GRID_SIZE; // 49
const HQ_INDEX = 24; // (3, 3)
const MAX_AP = 5;
const MINING_SET_COUNT = 3;
const MINING_TIME_SEC = 15;
const MAX_SP = 3;
const B62_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

const BUILDING_ORDER = ['W1', 'W2', 'T1', 'G1', 'A1', 'F1', 'H1'];

const BUILDING_DEFS = {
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

const HQ_LEVELS = [
    { lv: 1, maxHp: 500, cost: null, atk: 42 },
    { lv: 2, maxHp: 750, cost: { w: 4, s: 4, m: 1 }, atk: 58 },
    { lv: 3, maxHp: 1000, cost: { w: 6, s: 6, m: 2 }, atk: 76 },
    { lv: 4, maxHp: 1250, cost: { w: 8, s: 8, m: 3 }, atk: 96 },
    { lv: 5, maxHp: 1500, cost: { w: 10, s: 10, m: 5 }, atk: 120 }
];

const BOSS_MILESTONES = {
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

const GUARD_PASSIVE_DESC = {
    ATK: '🔥 ATK: 周囲2マスに高火力ショット（×1.55）',
    TIME: '💧 TIME: 周囲2マス鈍足化＋夜タイマー +1.0秒',
    EXP: '⚡ EXP: 範囲雷撃（最大3体）＋夜明けXP +15%',
    ALL: '✨ ALL: 広範囲光弾＋正解毎に周囲設備を自動修復'
};

const PERIMETER_INDICES = (() => {
    const arr = [];
    for (let i = 0; i < TOTAL_TILES; i++) {
        const r = Math.floor(i / GRID_SIZE);
        const c = i % GRID_SIZE;
        if (r === 0 || r === GRID_SIZE - 1 || c === 0 || c === GRID_SIZE - 1) arr.push(i);
    }
    return arr;
})();

// ==========================================
// ランタイム内部状態
// ==========================================

let _isInitialized = false;
let _isDomMounted = false;
let _isLaunchingMining = false;
let _isLaunchingNight = false;

// アクティブ実行中ラン（昼・夜共通、模擬防衛時は分離インスタンス）
let runState = null;

// 採掘クイズ状態
let miningState = null;

// 夜フェーズ戦闘シミュレーション状態
let nightState = null;

// フレンド見学中の復元データ
let viewingFriendBlueprint = null;

// UI選択中タイル・タイマー管理
let selectedTileIndex = -1;
let toastTimer = null;

// ==========================================
// ユーティリティ
// ==========================================

function escHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeGetLastGrade(fallback = '小3') {
    try {
        return localStorage.getItem('sq_last_adv_grade') || fallback;
    } catch (e) {
        return fallback;
    }
}

function idxToRC(idx) {
    return { r: Math.floor(idx / GRID_SIZE), c: idx % GRID_SIZE };
}

function rcToIdx(r, c) {
    return r * GRID_SIZE + c;
}

function isPerimeter(idx) {
    const r = Math.floor(idx / GRID_SIZE);
    const c = idx % GRID_SIZE;
    return r === 0 || r === GRID_SIZE - 1 || c === 0 || c === GRID_SIZE - 1;
}

function tileDist(idxA, idxB) {
    const a = idxToRC(idxA);
    const b = idxToRC(idxB);
    return Math.hypot(a.r - b.r, a.c - b.c);
}

function ensureSurvivalState() {
    if (!gameState.survivalCraft || typeof gameState.survivalCraft !== 'object') {
        gameState.survivalCraft = getDefaultSurvivalCraftState();
    }
    const sc = gameState.survivalCraft;
    if (!Array.isArray(sc.cheeredStamps)) {
        sc.cheeredStamps = [];
    }
    if (!sc.pendingCheerBonus || typeof sc.pendingCheerBonus !== 'object') {
        sc.pendingCheerBonus = { w: 0, s: 0, m: 0 };
    }
    return sc;
}

function getBuildingMaxHp(typeId, lv = 1) {
    const def = BUILDING_DEFS[typeId];
    if (!def) return 100;
    const clampedLv = Math.min(3, Math.max(1, Number(lv) || 1));
    return def.hp[clampedLv - 1];
}

function getUpgradeCost(typeId, nextLv) {
    const def = BUILDING_DEFS[typeId];
    if (!def) return { w: 0, s: 0, m: 0 };
    const mult = nextLv === 2 ? 1.25 : 1.8;
    return {
        w: def.cost.w > 0 ? Math.max(1, Math.ceil(def.cost.w * mult)) : 0,
        s: def.cost.s > 0 ? Math.max(1, Math.ceil(def.cost.s * mult)) : 0,
        m: def.cost.m > 0 ? Math.max(1, Math.ceil(def.cost.m * mult)) : 0
    };
}

function getDemolishRefund(typeId, lv = 1) {
    const def = BUILDING_DEFS[typeId];
    if (!def) return { w: 0, s: 0, m: 0 };
    const scale = lv === 1 ? 1 : (lv === 2 ? 2.2 : 3.8);
    return {
        w: def.cost.w > 0 ? Math.max(1, Math.floor(def.cost.w * scale * 0.5)) : 0,
        s: def.cost.s > 0 ? Math.max(1, Math.floor(def.cost.s * scale * 0.5)) : 0,
        m: def.cost.m > 0 ? Math.max(1, Math.floor(def.cost.m * scale * 0.5)) : 0
    };
}

function getRepairCost(typeId) {
    const def = BUILDING_DEFS[typeId];
    const p = def ? def.primaryRes : 'w';
    return { w: p === 'w' ? 1 : 0, s: p === 's' ? 1 : 0, m: p === 'm' ? 1 : 0 };
}

function canAfford(res, cost) {
    if (!res || !cost) return false;
    return (res.w >= (cost.w || 0)) && (res.s >= (cost.s || 0)) && (res.m >= (cost.m || 0));
}

function spendRes(res, cost) {
    res.w = Math.max(0, res.w - (cost.w || 0));
    res.s = Math.max(0, res.s - (cost.s || 0));
    res.m = Math.max(0, res.m - (cost.m || 0));
}

function addRes(res, gain) {
    res.w += Math.max(0, Math.floor(gain.w || 0));
    res.s += Math.max(0, Math.floor(gain.s || 0));
    res.m += Math.max(0, Math.floor(gain.m || 0));
}

function formatCostStr(cost) {
    const parts = [];
    if (cost.w > 0) parts.push(`🪵${cost.w}`);
    if (cost.s > 0) parts.push(`🪨${cost.s}`);
    if (cost.m > 0) parts.push(`💎${cost.m}`);
    return parts.join(' ') || '無料';
}

function getHqLevelInfo(baseMaxHp) {
    for (let i = HQ_LEVELS.length - 1; i >= 0; i--) {
        if (baseMaxHp >= HQ_LEVELS[i].maxHp) return HQ_LEVELS[i];
    }
    return HQ_LEVELS[0];
}

function getStudyelBonfireReduction() {
    const stage = Math.min(5, Math.max(1, Number(gameState.studyel?.stage) || 1));
    return stage * 0.05; // Stage 1: 5% .. Stage 5: 25%
}

function getStudyelMiniSvgHtml() {
    const st = gameState.studyel || { stage: 1 };
    const stage = Math.min(5, Math.max(1, Number(st.stage) || 1));
    let formKey = 'general';
    if (stage >= 4 && st.finalStats?.formId) {
        formKey = extractStudyelFormKey(st.finalStats.formId, 'general');
    }
    return generateStudyelSvg(stage, formKey, true);
}

function classifySubjectResource(subjectName) {
    const s = String(subjectName || '');
    if (/算数|数学|理科|科学/.test(s)) return 's';
    if (/国語|社会|生活|道徳|漢字|歴史|地理|公民/.test(s)) return 'w';
    return 'm';
}

function countBuildingsByType(tilesMap, typeId) {
    let n = 0;
    tilesMap.forEach(t => { if (t.typeId === typeId) n++; });
    return n;
}

function showBoardToast(msg, durationMs = 2000) {
    const el = document.getElementById('cs-board-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        el.classList.add('hidden');
    }, durationMs);
}

// ==========================================
// ランデータ正規化・シリアライズ（疎配列圧縮）
// ==========================================

function hydrateRunFromSave(saved) {
    const tiles = new Map();
    if (Array.isArray(saved.tiles)) {
        saved.tiles.forEach(entry => {
            if (!Array.isArray(entry) || entry.length < 4) return;
            const idx = parseInt(entry[0], 10);
            const typeId = String(entry[1]);
            const lv = Math.min(3, Math.max(1, parseInt(entry[2], 10) || 1));
            if (isNaN(idx) || idx < 0 || idx >= TOTAL_TILES || idx === HQ_INDEX) return;
            if (!BUILDING_DEFS[typeId]) return;
            const maxHp = getBuildingMaxHp(typeId, lv);
            const hp = Math.min(maxHp, Math.max(1, Math.floor(Number(entry[3]) || maxHp)));
            tiles.set(idx, { idx, typeId, lv, hp, maxHp });
        });
    }

    // 見張り台キャラの安全復元（インベントリ欠損・重複・非G1タイルを除去）
    const guards = {};
    const usedCharIds = new Set();
    if (saved.guards && typeof saved.guards === 'object') {
        Object.keys(saved.guards).forEach(k => {
            const idx = parseInt(k, 10);
            const charId = String(saved.guards[k]);
            const tile = tiles.get(idx);
            if (!tile || tile.typeId !== 'G1') return;
            if (!gameState.charaInventory || !gameState.charaInventory[charId]) return;
            if (usedCharIds.has(charId)) return;
            usedCharIds.add(charId);
            guards[String(idx)] = charId;
        });
    }

    const baseMaxHp = Math.min(1500, Math.max(500, Math.floor(Number(saved.baseMaxHp) || 500)));
    const baseHp = Math.min(baseMaxHp, Math.max(1, Math.floor(Number(saved.baseHp) || baseMaxHp)));

    return {
        day: Math.max(1, parseInt(saved.day, 10) || 1),
        phase: 'day',
        ap: Math.min(MAX_AP, Math.max(0, Number.isFinite(Number(saved.ap)) ? parseInt(saved.ap, 10) : MAX_AP)),
        grade: String(saved.grade || safeGetLastGrade('小3')),
        subject: String(saved.subject || 'ALL'),
        unit: String(saved.unit || 'ALL'),
        baseHp,
        baseMaxHp,
        res: {
            w: Math.max(0, parseInt(saved.res?.w, 10) || 0),
            s: Math.max(0, parseInt(saved.res?.s, 10) || 0),
            m: Math.max(0, parseInt(saved.res?.m, 10) || 0)
        },
        tiles,
        guards,
        pendingXp: Math.max(0, Math.floor(Number(saved.pendingXp) || 0)),
        dayMiningCombo: 0,
        isMockFriendRun: false,
        friendMeta: null
    };
}

function serializeRunForSave(stateObj) {
    const sparseTiles = [];
    stateObj.tiles.forEach(t => {
        if (t.hp > 0 && t.idx !== HQ_INDEX && BUILDING_DEFS[t.typeId]) {
            sparseTiles.push([t.idx, t.typeId, t.lv, Math.max(1, Math.floor(t.hp))]);
        }
    });
    const cleanGuards = {};
    Object.keys(stateObj.guards || {}).forEach(k => {
        const tile = stateObj.tiles.get(Number(k));
        const charId = String(stateObj.guards[k]);
        if (tile && tile.typeId === 'G1' && gameState.charaInventory && gameState.charaInventory[charId]) {
            cleanGuards[String(k)] = charId;
        }
    });

    return {
        day: stateObj.day,
        phase: 'day', // 強制終了時は安全に朝（夜開始前）から再開
        ap: stateObj.ap,
        grade: stateObj.grade,
        subject: stateObj.subject,
        unit: stateObj.unit,
        baseHp: Math.max(1, Math.floor(stateObj.baseHp)),
        baseMaxHp: Math.max(500, Math.floor(stateObj.baseMaxHp)),
        res: {
            w: Math.max(0, Math.floor(stateObj.res.w)),
            s: Math.max(0, Math.floor(stateObj.res.s)),
            m: Math.max(0, Math.floor(stateObj.res.m))
        },
        tiles: sparseTiles,
        guards: cleanGuards,
        pendingXp: Math.max(0, Math.floor(stateObj.pendingXp || 0))
    };
}

function persistActiveRun(syncCloud = false) {
    if (!runState || runState.isMockFriendRun) return;
    const sc = ensureSurvivalState();
    sc.activeRun = serializeRunForSave(runState);
    saveGame();
    if (syncCloud && typeof window !== 'undefined' && window.cloudSync?.requestSync) {
        window.cloudSync.requestSync();
    }
    if (typeof updateCategoryBadges === 'function') updateCategoryBadges();
}

// ==========================================
// QR 設計図エンコード / デコード（400文字以内圧縮）
// ==========================================

function encodeBlueprintPayload() {
    const sc = ensureSurvivalState();
    const src = runState && !runState.isMockFriendRun
        ? runState
        : (sc.activeRun ? hydrateRunFromSave(sc.activeRun) : null);

    let tileStr = '';
    const guardsArr = [];
    let bestOrCurDay = Math.max(sc.bestDay || 0, src ? src.day : 1);
    let baseMaxHp = src ? src.baseMaxHp : 500;

    if (src) {
        src.tiles.forEach(t => {
            const typeIdx = BUILDING_ORDER.indexOf(t.typeId);
            if (typeIdx < 0 || t.idx < 0 || t.idx >= TOTAL_TILES || t.idx === HQ_INDEX) return;
            const kindLv = typeIdx * 3 + Math.min(2, Math.max(0, (t.lv || 1) - 1));
            tileStr += B62_CHARS[t.idx] + B62_CHARS[kindLv];
        });
        Object.keys(src.guards || {}).slice(0, 4).forEach(k => {
            const idx = parseInt(k, 10);
            const charId = String(src.guards[k]);
            const inv = getCharaInv(charId);
            const attr = getCharaPrimaryAttr(charId);
            const attrCode = ['ATK', 'TIME', 'EXP', 'ALL'].indexOf(attr);
            guardsArr.push([idx, charId, Math.max(1, Number(inv?.level) || 1), attrCode >= 0 ? attrCode : 0]);
        });
    } else {
        // 未プレイ時用の見本拠点
        const demo = [
            [17, 'W2', 1], [23, 'W2', 1], [25, 'W2', 1], [31, 'W2', 1],
            [16, 'G1', 1], [18, 'A1', 1], [30, 'F1', 1]
        ];
        demo.forEach(([idx, typeId, lv]) => {
            const typeIdx = BUILDING_ORDER.indexOf(typeId);
            tileStr += B62_CHARS[idx] + B62_CHARS[typeIdx * 3 + (lv - 1)];
        });
        const eqId = String(gameState.equipped || '1');
        const inv = getCharaInv(eqId);
        const attrCode = Math.max(0, ['ATK', 'TIME', 'EXP', 'ALL'].indexOf(getCharaPrimaryAttr(eqId)));
        guardsArr.push([16, eqId, Math.max(1, Number(inv?.level) || 1), attrCode]);
    }

    return {
        v: 1,
        d: bestOrCurDay,
        h: baseMaxHp,
        a: packAvatarCode(),
        t: tileStr,
        g: guardsArr
    };
}

function decodeBlueprintPayload(decoded) {
    const data = decoded?.data || {};
    const tiles = new Map();

    if (typeof data.t === 'string') {
        for (let i = 0; i + 1 < data.t.length; i += 2) {
            const idx = B62_CHARS.indexOf(data.t[i]);
            const kindLv = B62_CHARS.indexOf(data.t[i + 1]);
            if (idx < 0 || idx >= TOTAL_TILES || idx === HQ_INDEX || kindLv < 0) continue;
            const typeIdx = Math.floor(kindLv / 3);
            const lv = (kindLv % 3) + 1;
            const typeId = BUILDING_ORDER[typeIdx];
            if (!typeId || !BUILDING_DEFS[typeId]) continue;
            const maxHp = getBuildingMaxHp(typeId, lv);
            tiles.set(idx, { idx, typeId, lv, hp: maxHp, maxHp });
        }
    } else if (Array.isArray(data.t)) {
        data.t.forEach(entry => {
            if (!Array.isArray(entry) || entry.length < 2) return;
            const idx = parseInt(entry[0], 10);
            const typeId = typeof entry[1] === 'number' ? BUILDING_ORDER[entry[1]] : String(entry[1]);
            const lv = Math.min(3, Math.max(1, parseInt(entry[2], 10) || 1));
            if (isNaN(idx) || idx < 0 || idx >= TOTAL_TILES || idx === HQ_INDEX || !BUILDING_DEFS[typeId]) return;
            const maxHp = getBuildingMaxHp(typeId, lv);
            tiles.set(idx, { idx, typeId, lv, hp: maxHp, maxHp });
        });
    }

    const guards = {};
    const guardProfiles = {};
    const attrMap = ['ATK', 'TIME', 'EXP', 'ALL'];
    if (Array.isArray(data.g)) {
        data.g.slice(0, 4).forEach(entry => {
            if (!Array.isArray(entry) || entry.length < 2) return;
            const idx = parseInt(entry[0], 10);
            const charId = String(entry[1]);
            const lv = Math.max(1, parseInt(entry[2], 10) || 1);
            const attr = attrMap[Number(entry[3]) || 0] || 'ATK';
            const tile = tiles.get(idx);
            if (!tile || tile.typeId !== 'G1') return;
            guards[String(idx)] = charId;
            guardProfiles[String(idx)] = { charId, lv, attr };
        });
    }

    const { avatar, msg } = unpackAvatarCode(data.a);
    const day = Math.max(1, parseInt(data.d, 10) || 1);
    const baseMaxHp = Math.min(1500, Math.max(500, parseInt(data.h, 10) || 500));
    const fingerprint = `${day}_${typeof data.t === 'string' ? data.t : JSON.stringify(data.t || [])}_${JSON.stringify(data.a || [])}`;

    return {
        day,
        baseMaxHp,
        avatar,
        msg,
        tiles,
        guards,
        guardProfiles,
        fingerprint
    };
}

// ==========================================
// 遅延 DOM マウント（cs- 厳格プレフィックス）
// ==========================================

function ensureDomMounted() {
    if (_isDomMounted && document.getElementById('cs-setup-overlay')) return;
    const root = document.getElementById('adventure-modes-root') || document.body;

    // 1. セットアップモーダル (overlay-z250)
    if (!document.getElementById('cs-setup-overlay')) {
        const el = document.createElement('div');
        el.id = 'cs-setup-overlay';
        el.className = 'overlay overlay-z250 hidden';
        el.innerHTML = `
            <div class="modal modal-w450 cs-modal-card">
                <div class="modal-header-row-sm">
                    <h3 class="m-0">🏕️ クラフトクエスト</h3>
                    <div style="display:flex;gap:6px;align-items:center;">
                        <button type="button" id="cs-setup-guide-btn" class="adv-tut-trigger-pill" title="遊び方">🎓 あそびかた</button>
                        <button type="button" id="cs-setup-close-x" class="modal-close-icon">✕</button>
                    </div>
                </div>
                <p class="text-xs text-gray mt-5 mb-10">昼にクイズで素材を集めて7×7の要塞をクラフトし、夜の襲撃から生き延びよう！目指せ99夜！</p>

                <div id="cs-setup-stats" class="adv-stat-strip"></div>
                <div id="cs-setup-cheer-notice" class="cs-cheer-notice hidden"></div>
                <div id="cs-setup-resume-wrap" class="hidden"></div>

                <div class="adv-setup-grid">
                    <div class="adv-form-row">
                        <label for="cs-grade-select">📘 学年</label>
                        <select id="cs-grade-select" class="adv-select"></select>
                    </div>
                    <div class="adv-form-row">
                        <label for="cs-subject-select">📚 教科（資源ボーナス連動！）</label>
                        <select id="cs-subject-select" class="adv-select"></select>
                    </div>
                    <div class="adv-form-row">
                        <label for="cs-unit-select">📝 単元</label>
                        <select id="cs-unit-select" class="adv-select"></select>
                    </div>
                </div>

                <div class="text-xs text-gray mb-10" style="line-height:1.45;">
                    🪵国語・社会→<b>木×2</b> ／ 🪨算数・理科→<b>石×2</b> ／ 💎英語・その他→<b>魔石×2</b><br>
                    ※全正解で基本素材(木+1/石+1)＆速答で全+1・5コンボで魔石+2！
                </div>

                <button type="button" id="cs-btn-new-run" class="menu-btn btn-orange btn-full-w mb-10">🆕 新しくサバイバル開始（Day 1）</button>
                <button type="button" id="cs-btn-setup-qr" class="menu-btn btn-blue btn-full-w mb-10">📷 設計図QR共有 / 友達の拠点を見る</button>
                <button type="button" id="cs-btn-setup-close" class="menu-btn btn-gray btn-full-w">閉じる</button>
            </div>
        `;
        root.appendChild(el);
    }

    // 2. メインゲーム画面 (#cs-screen)
    if (!document.getElementById('cs-screen')) {
        const el = document.createElement('div');
        el.id = 'cs-screen';
        el.className = 'adv-screen cs-screen cs-phase-day hidden';
        el.innerHTML = `
            <div class="cs-header">
                <div id="cs-day-badge" class="cs-day-badge">☀️ Day 1</div>
                <div class="cs-header-stats">
                    <span class="cs-res-pill">🪵<span id="cs-res-w">0</span></span>
                    <span class="cs-res-pill">🪨<span id="cs-res-s">0</span></span>
                    <span class="cs-res-pill">💎<span id="cs-res-m">0</span></span>
                    <span class="cs-res-pill cs-hp-pill">❤️<span id="cs-hq-hp">500</span></span>
                </div>
                <div class="cs-header-actions">
                    <button type="button" id="cs-btn-hdr-qr" class="adv-icon-btn" title="拠点QR共有">📷</button>
                    <button type="button" id="cs-btn-hdr-help" class="adv-icon-btn" title="遊び方">❓</button>
                    <button type="button" id="cs-btn-hdr-exit" class="adv-icon-btn" title="セーブして戻る">💾</button>
                </div>
            </div>

            <div id="cs-subbar" class="cs-subbar"></div>
            <div id="cs-boss-bar-wrap" class="cs-boss-bar-wrap hidden">
                <span id="cs-boss-label">👹 ボス</span>
                <div class="cs-boss-bar-track"><div id="cs-boss-bar-fill" class="cs-boss-bar-fill"></div></div>
                <span id="cs-boss-hp-text">0/0</span>
            </div>

            <div class="cs-board-wrap">
                <div id="cs-board-frame" class="cs-board-frame">
                    <div id="cs-grid" class="cs-grid"></div>
                    <canvas id="cs-fx-canvas" class="cs-fx-canvas"></canvas>
                    <div id="cs-board-toast" class="cs-board-toast hidden"></div>
                </div>
            </div>

            <div class="cs-bottom-area">
                <div id="cs-day-controls" class="cs-day-controls">
                    <div id="cs-coach-hint" class="cs-coach-hint">💡 ステップ1：まずは「⛏️ 採掘クイズ」で 木や石を 集めよう！</div>
                    <div class="cs-day-primary-row">
                        <button type="button" id="cs-btn-mine" class="menu-btn btn-green">⛏️ 採掘クイズ (3問)</button>
                        <button type="button" id="cs-btn-start-night" class="menu-btn btn-purple">🌙 夜をむかえる</button>
                    </div>
                    <div class="cs-day-secondary-row">
                        <button type="button" id="cs-btn-trade" class="menu-btn btn-orange">🔄 資源こうかん (2→1)</button>
                        <button type="button" id="cs-btn-save-back" class="menu-btn btn-gray">💾 セーブして戻る</button>
                    </div>
                    <div class="cs-day-hint">
                        <span>💡 マスをタップして建築・強化・修理・見張り配置！</span>
                        <span id="cs-guard-count-label">🗼 0/4</span>
                    </div>
                </div>

                <div id="cs-night-controls" class="cs-night-controls hidden">
                    <div class="cs-night-top-row">
                        <div class="cs-night-timer-col">
                            <div class="cs-night-q-meta">
                                <span id="cs-night-q-progress">❓ 1 / 5問</span>
                                <span id="cs-night-combo">🔥 0 COMBO</span>
                            </div>
                            <div class="adv-timer-track">
                                <div id="cs-night-timer-fill" class="adv-timer-fill"></div>
                            </div>
                        </div>
                        <button type="button" id="cs-sp-btn" class="adv-sp-btn cs-sp-btn" disabled>
                            <span>☀️ フレアバースト</span>
                            <span id="cs-sp-label">SP 0/3</span>
                        </button>
                    </div>
                    <div id="cs-night-q-box" class="adv-q-box is-status-center">読み込み中...</div>
                    <div id="cs-night-choices" class="adv-choices-grid"></div>
                </div>
            </div>
        `;
        root.appendChild(el);
    }

    // 3. クラフト・設備操作・資源交換モーダル (overlay-z300)
    if (!document.getElementById('cs-craft-modal')) {
        const el = document.createElement('div');
        el.id = 'cs-craft-modal';
        el.className = 'overlay overlay-z300 hidden';
        el.innerHTML = `
            <div class="modal modal-w450 cs-modal-card">
                <div class="modal-header-row-sm">
                    <h3 id="cs-craft-title" class="m-0">🔨 クラフト</h3>
                    <button type="button" id="cs-craft-close-x" class="modal-close-icon">✕</button>
                </div>
                <div id="cs-craft-res-strip" class="adv-stat-strip"></div>
                <div id="cs-craft-body"></div>
                <button type="button" id="cs-craft-close-btn" class="menu-btn btn-gray btn-full-w mt-10">閉じる</button>
            </div>
        `;
        root.appendChild(el);
    }

    // 4. 見張り台キャラ配置モーダル (overlay-z300)
    if (!document.getElementById('cs-guard-modal')) {
        const el = document.createElement('div');
        el.id = 'cs-guard-modal';
        el.className = 'overlay overlay-z300 hidden';
        el.innerHTML = `
            <div class="modal modal-w450 cs-modal-card">
                <div class="modal-header-row-sm">
                    <h3 class="m-0">🗼 見張り台キャラ配置</h3>
                    <button type="button" id="cs-guard-close-x" class="modal-close-icon">✕</button>
                </div>
                <p class="text-xs text-gray mt-5 mb-5">配置したキャラは夜フェーズに自動迎撃＆固有パッシブ・持ち物効果を発揮！（最大4体・重複不可）</p>
                <div id="cs-guard-list" class="cs-guard-list"></div>
                <div class="adv-btn-row">
                    <button type="button" id="cs-guard-remove-btn" class="menu-btn btn-red">配置を外す</button>
                    <button type="button" id="cs-guard-close-btn" class="menu-btn btn-gray">閉じる</button>
                </div>
            </div>
        `;
        root.appendChild(el);
    }

    // 5. 昼フェーズ 採掘クイズモーダル (overlay-z300)
    if (!document.getElementById('cs-quiz-overlay')) {
        const el = document.createElement('div');
        el.id = 'cs-quiz-overlay';
        el.className = 'overlay overlay-z300 hidden';
        el.innerHTML = `
            <div class="modal modal-w450 cs-modal-card">
                <div class="cs-mining-header">
                    <h3 id="cs-mining-title" class="m-0">⛏️ 採掘クイズ (1/3)</h3>
                    <span id="cs-mining-combo" class="cs-res-pill" style="background:#7c2d12;color:#fef08a;">🔥 0 COMBO</span>
                </div>
                <div id="cs-mining-loot" class="cs-mining-loot-bar">
                    <span>今回獲得:</span>
                    <span>🪵+<b id="cs-mine-w">0</b></span>
                    <span>🪨+<b id="cs-mine-s">0</b></span>
                    <span>💎+<b id="cs-mine-m">0</b></span>
                </div>
                <div class="adv-timer-track mb-5">
                    <div id="cs-mining-timer-fill" class="adv-timer-fill"></div>
                </div>
                <div id="cs-mining-subject" class="text-xs text-gray mb-5"></div>
                <div id="cs-mining-q-box" class="adv-q-box is-status-center mb-10">読み込み中...</div>
                <div id="cs-mining-choices" class="adv-choices-grid"></div>
                <div id="cs-mining-feedback" class="cs-mining-feedback"></div>
            </div>
        `;
        root.appendChild(el);
    }

    // 6. 夜明け / 敗北 / 模擬防衛 リザルトモーダル (overlay-z300)
    if (!document.getElementById('cs-result-overlay')) {
        const el = document.createElement('div');
        el.id = 'cs-result-overlay';
        el.className = 'overlay overlay-z300 hidden';
        el.innerHTML = `
            <div class="modal modal-w450 cs-modal-card">
                <div id="cs-result-body"></div>
            </div>
        `;
        root.appendChild(el);
    }

    // 7. フレンド拠点見学・応援・模擬防衛モーダル (overlay-z300)
    if (!document.getElementById('cs-friend-overlay')) {
        const el = document.createElement('div');
        el.id = 'cs-friend-overlay';
        el.className = 'overlay overlay-z300 hidden';
        el.innerHTML = `
            <div class="modal modal-w450 cs-modal-card">
                <div class="modal-header-row-sm">
                    <h3 class="m-0">🏕️ 友達の拠点を見学</h3>
                    <button type="button" id="cs-friend-close-x" class="modal-close-icon">✕</button>
                </div>
                <div id="cs-friend-body"></div>
                <button type="button" id="cs-friend-close-btn" class="menu-btn btn-gray btn-full-w mt-10">閉じる</button>
            </div>
        `;
        root.appendChild(el);
    }

    bindStaticListeners();
    _isDomMounted = true;
}

function bindStaticListeners() {
    // セットアップモーダル
    document.getElementById('cs-setup-close-x')?.addEventListener('click', closeCraftSurvivalSetup);
    document.getElementById('cs-btn-setup-close')?.addEventListener('click', closeCraftSurvivalSetup);
    document.getElementById('cs-setup-guide-btn')?.addEventListener('click', () => {
        playSE('count');
        openAdventureTutorial('craft_survival');
    });
    document.getElementById('cs-btn-new-run')?.addEventListener('click', handleStartNewRunClick);
    document.getElementById('cs-btn-setup-qr')?.addEventListener('click', () => openCraftQrShare('send'));

    const gradeSel = document.getElementById('cs-grade-select');
    const subjSel = document.getElementById('cs-subject-select');
    const unitSel = document.getElementById('cs-unit-select');
    gradeSel?.addEventListener('change', async () => {
        const g = gradeSel.value || '';
        if (g) { try { localStorage.setItem('sq_last_adv_grade', g); } catch (e) {} }
        await populateSubjectSelect(g, subjSel, true);
        populateUnitSelect(g, subjSel.value || 'ALL', unitSel, true);
    });
    subjSel?.addEventListener('change', () => {
        populateUnitSelect(gradeSel?.value || '', subjSel.value || 'ALL', unitSel, true);
    });

    // メイン画面ヘッダー＆ボタン
    document.getElementById('cs-btn-hdr-qr')?.addEventListener('click', () => openCraftQrShare('send'));
    document.getElementById('cs-btn-hdr-help')?.addEventListener('click', () => {
        playSE('count');
        const wasNightRunning = Boolean(nightState && !nightState.ended && !nightState.isPaused);
        if (wasNightRunning) {
            nightState.isPaused = true;
        }
        const resumeNight = () => {
            if (wasNightRunning && nightState && !nightState.ended) {
                nightState.isPaused = false;
                nightState.lastTs = performance.now();
            }
        };
        const isDay = Boolean(runState && runState.phase === 'day');
        openAdventureTutorial('craft_survival', {
            allowSpotlight: isDay,
            onSpotlight: () => startAdventureSpotlightTour('craft_survival', { finalLabel: '✨ OK！拠点をつくろう！', onFinish: resumeNight }),
            onClose: resumeNight
        });
    });
    document.getElementById('cs-btn-hdr-exit')?.addEventListener('click', handleHeaderExitClick);
    document.getElementById('cs-btn-mine')?.addEventListener('click', startMiningQuizSet);
    document.getElementById('cs-btn-start-night')?.addEventListener('click', startNightPhase);
    document.getElementById('cs-btn-trade')?.addEventListener('click', openResourceTradeModal);
    document.getElementById('cs-btn-save-back')?.addEventListener('click', saveAndExitToTitle);
    document.getElementById('cs-sp-btn')?.addEventListener('click', triggerFlareBurst);

    // 7×7グリッド イベント委譲
    document.getElementById('cs-grid')?.addEventListener('click', (e) => {
        const btn = e.target.closest('.cs-tile');
        if (!btn) return;
        const idx = parseInt(btn.dataset.idx, 10);
        if (!isNaN(idx)) onTileTap(idx);
    });

    // クラフトモーダル
    document.getElementById('cs-craft-close-x')?.addEventListener('click', closeCraftModal);
    document.getElementById('cs-craft-close-btn')?.addEventListener('click', closeCraftModal);

    // 見張り台モーダル
    document.getElementById('cs-guard-close-x')?.addEventListener('click', closeGuardModal);
    document.getElementById('cs-guard-close-btn')?.addEventListener('click', closeGuardModal);
    document.getElementById('cs-guard-remove-btn')?.addEventListener('click', () => {
        if (selectedTileIndex >= 0 && runState) {
            delete runState.guards[String(selectedTileIndex)];
            persistActiveRun(false);
            closeGuardModal();
            renderBoardGrid();
            renderHeaderAndSubbar();
            playSE('count');
            showBoardToast('🗼 見張りキャラを外しました');
        }
    });

    // フレンドモーダル
    document.getElementById('cs-friend-close-x')?.addEventListener('click', closeFriendOverlay);
    document.getElementById('cs-friend-close-btn')?.addEventListener('click', closeFriendOverlay);
}

// ==========================================
// 公開エントリーポイント（Setup / Init）
// ==========================================

export function initCraftSurvivalEngine() {
    if (_isInitialized) return;
    _isInitialized = true;
    registerShareHandler('craft', (decoded) => {
        openFriendBaseOverlay(decoded);
    });
}

export async function openCraftSurvivalSetup() {
    ensureDomMounted();
    closeAllCategoryModals();
    playSE('count');

    const sc = ensureSurvivalState();
    const studyelCutPct = Math.round(getStudyelBonfireReduction() * 100);

    const statsEl = document.getElementById('cs-setup-stats');
    if (statsEl) {
        statsEl.innerHTML = `
            <div>最高記録<br><b>Day ${sc.bestDay || 0}</b></div>
            <div>累計生存<br><b>${sc.totalNightsSurvived || 0} 夜</b></div>
            <div>妖精の加護<br><b>焚き火-${studyelCutPct}%</b></div>
        `;
    }

    // 応援ボーナス待機表示
    const cheerEl = document.getElementById('cs-setup-cheer-notice');
    if (cheerEl) {
        const pb = sc.pendingCheerBonus || { w: 0, s: 0, m: 0 };
        const hasPendingCheer = (pb.w + pb.s + pb.m) > 0;
        if (hasPendingCheer) {
            cheerEl.textContent = `🎁 友達応援ボーナス待機中！（新規開始時に 🪵+${pb.w} 🪨+${pb.s} 💎+${pb.m}）`;
            cheerEl.classList.remove('hidden');
        } else {
            cheerEl.classList.add('hidden');
        }
    }

    // 中断セーブ再開カード
    const resumeWrap = document.getElementById('cs-setup-resume-wrap');
    if (resumeWrap) {
        if (sc.activeRun && Number(sc.activeRun.day) >= 1) {
            const ar = sc.activeRun;
            const tileCount = Array.isArray(ar.tiles) ? ar.tiles.length : 0;
            const subjLabel = ar.subject === 'ALL' ? '全教科' : ar.subject;
            resumeWrap.classList.remove('hidden');
            resumeWrap.innerHTML = `
                <div class="cs-resume-box">
                    <div class="cs-resume-title">
                        <span>🏕️ 冒険のセーブデータあり！</span>
                        <span>Day ${ar.day}</span>
                    </div>
                    <div class="cs-resume-meta">
                        ❤️ 本部HP ${ar.baseHp}/${ar.baseMaxHp} ／ ⚡AP ${ar.ap}/${MAX_AP} ／ 設備 ${tileCount}個<br>
                        🪵${ar.res?.w || 0} 🪨${ar.res?.s || 0} 💎${ar.res?.m || 0} ／ 📘${escHtml(ar.grade)} ${escHtml(subjLabel)}
                    </div>
                    <button type="button" id="cs-btn-resume-run" class="menu-btn btn-green btn-full-w">▶️ Day ${ar.day} から続きを再開</button>
                </div>
            `;
            document.getElementById('cs-btn-resume-run')?.addEventListener('click', resumeSavedRun);
        } else {
            resumeWrap.classList.add('hidden');
            resumeWrap.innerHTML = '';
        }
    }

    // 学年・教科・単元プルダウン初期化（デフォルト未選択「選択してください」）
    const gradeSel = document.getElementById('cs-grade-select');
    const subjSel = document.getElementById('cs-subject-select');
    const unitSel = document.getElementById('cs-unit-select');
    const initGrade = populateGradeSelect(gradeSel, '');
    await populateSubjectSelect(initGrade, subjSel, true);
    populateUnitSelect(initGrade, 'ALL', unitSel, true);

    document.getElementById('cs-setup-overlay')?.classList.remove('hidden');

    maybeShowFirstTimeTutorial('craft_survival');
}

export function closeCraftSurvivalSetup() {
    document.getElementById('cs-setup-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

async function handleStartNewRunClick() {
    const gradeSel = document.getElementById('cs-grade-select');
    const grade = gradeSel?.value || '';
    if (!grade) {
        showAlert('もんだいの 学年を 選んでね！');
        gradeSel?.focus();
        return;
    }

    const sc = ensureSurvivalState();
    if (sc.activeRun && Number(sc.activeRun.day) >= 1) {
        const ok = await showConfirm(`進行中の Day ${sc.activeRun.day} のセーブデータをリセットして、Day 1 から新しくサバイバルを始めますか？`);
        if (!ok) return;
    }

    const subject = document.getElementById('cs-subject-select')?.value || 'ALL';
    const unit = document.getElementById('cs-unit-select')?.value || 'ALL';
    try { localStorage.setItem('sq_last_adv_grade', grade); } catch (e) {}

    // 初期資源 + 待機中の応援ボーナスを反映
    const pb = sc.pendingCheerBonus || { w: 0, s: 0, m: 0 };
    const startRes = {
        w: 4 + (Number(pb.w) || 0),
        s: 3 + (Number(pb.s) || 0),
        m: 1 + (Number(pb.m) || 0)
    };
    sc.pendingCheerBonus = { w: 0, s: 0, m: 0 };
    saveGame();

    runState = {
        day: 1,
        phase: 'day',
        ap: MAX_AP,
        grade,
        subject,
        unit,
        baseHp: 500,
        baseMaxHp: 500,
        res: startRes,
        tiles: new Map(),
        guards: {},
        pendingXp: 0,
        dayMiningCombo: 0,
        isMockFriendRun: false,
        friendMeta: null
    };

    persistActiveRun(false);
    document.getElementById('cs-setup-overlay')?.classList.add('hidden');
    openMainScreen('day');
    playSE('start');
    showBoardToast('☀️ Day 1 開始！採掘して拠点をクラフトしよう！', 2800);
    maybeRunFirstTimeSpotlight('craft_survival', { finalLabel: '🏕️ さあ、つくろう！' });
}

function resumeSavedRun() {
    const sc = ensureSurvivalState();
    if (!sc.activeRun) {
        showAlert('セーブデータが見つかりませんでした。');
        return;
    }
    runState = hydrateRunFromSave(sc.activeRun);
    document.getElementById('cs-setup-overlay')?.classList.add('hidden');
    openMainScreen('day');
    playSE('start');
    showBoardToast(`▶️ Day ${runState.day} の朝を再開しました！`, 2400);
}

// ==========================================
// メイン画面制御・レンダリング
// ==========================================

function openMainScreen(phase = 'day') {
    ensureDomMounted();
    closeAllCategoryModals();
    document.getElementById('title-screen')?.classList.add('hidden');
    const screen = document.getElementById('cs-screen');
    if (screen) {
        screen.classList.remove('hidden');
        applyPhaseTheme(phase, false, false);
    }
    if (phase === 'day') {
        clearFxCanvas();
    }
    renderHeaderAndSubbar();
    renderBoardGrid();
    renderBottomControls();
}

function applyPhaseTheme(phase, isBloodMoon = false, isDarkness = false) {
    const screen = document.getElementById('cs-screen');
    if (!screen) return;
    screen.classList.toggle('cs-phase-day', phase === 'day');
    screen.classList.toggle('cs-phase-night', phase === 'night');
    screen.classList.toggle('cs-blood-moon', phase === 'night' && Boolean(isBloodMoon));
    screen.classList.toggle('cs-darkness', phase === 'night' && Boolean(isDarkness));
    if (phase === 'day') {
        clearFxCanvas();
    }
}

function renderHeaderAndSubbar() {
    if (!runState) return;
    const isNight = runState.phase === 'night';
    const isBossNight = Boolean(BOSS_MILESTONES[runState.day]) && !runState.isMockFriendRun;

    const badge = document.getElementById('cs-day-badge');
    if (badge) {
        if (runState.isMockFriendRun) {
            badge.textContent = `🤝 模擬防衛 Day ${runState.day}`;
        } else if (isNight && isBossNight) {
            badge.textContent = `🌕 BOSS Day ${runState.day}`;
        } else if (isNight) {
            badge.textContent = `🌙 Day ${runState.day}`;
        } else {
            badge.textContent = `☀️ Day ${runState.day}`;
        }
    }

    const rw = document.getElementById('cs-res-w');
    const rs = document.getElementById('cs-res-s');
    const rm = document.getElementById('cs-res-m');
    const hp = document.getElementById('cs-hq-hp');
    if (rw) rw.textContent = String(runState.res.w);
    if (rs) rs.textContent = String(runState.res.s);
    if (rm) rm.textContent = String(runState.res.m);
    if (hp) hp.textContent = `${Math.max(0, Math.ceil(runState.baseHp))}/${runState.baseMaxHp}`;

    // 昼のみQRボタンを表示
    const qrBtn = document.getElementById('cs-btn-hdr-qr');
    if (qrBtn) qrBtn.classList.toggle('hidden', isNight || runState.isMockFriendRun);

    // サブバー
    const subbar = document.getElementById('cs-subbar');
    if (!subbar) return;

    if (!isNight) {
        const dotsHtml = Array.from({ length: MAX_AP }, (_, i) =>
            `<span class="cs-ap-dot ${i < runState.ap ? 'filled' : ''}">${i < runState.ap ? '⚡' : ''}</span>`
        ).join('');
        const nextBossHint = BOSS_MILESTONES[runState.day]
            ? `🌕 今夜はボス襲撃「${BOSS_MILESTONES[runState.day].name}」!`
            : `妖精: 焚き火-${Math.round(getStudyelBonfireReduction() * 100)}%`;
        subbar.innerHTML = `
            <div style="display:flex;align-items:center;gap:5px;">
                <span>行動力:</span>
                <span class="cs-ap-dots">${dotsHtml}</span>
                <span>(${runState.ap}/${MAX_AP})</span>
            </div>
            <span style="font-size:0.72rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(nextBossHint)}</span>
        `;
        document.getElementById('cs-boss-bar-wrap')?.classList.add('hidden');
    } else if (nightState) {
        const pct = Math.max(0, Math.min(100, Math.round(nightState.bonfire)));
        const isDark = pct <= 0;
        const aliveEnemies = nightState.enemies.length + Math.max(0, nightState.totalToSpawn - nightState.spawnedCount);
        subbar.innerHTML = `
            <div class="cs-bonfire-wrap">
                <span>${isDark ? '🌑 暗闇!' : '🔥 焚き火'}</span>
                <div class="cs-bonfire-track">
                    <div id="cs-bonfire-fill" class="cs-bonfire-fill ${pct <= 25 ? 'low' : ''}" style="width:${pct}%"></div>
                </div>
                <span id="cs-bonfire-pct">${pct}%</span>
            </div>
            <div class="cs-night-meta">
                <span>👾残${aliveEnemies}</span>
                ${nightState.pinchShieldReady ? '<span title="PINCH_SHIELD待機中">🛡️</span>' : ''}
            </div>
        `;

        // ボスHPバー
        const bossWrap = document.getElementById('cs-boss-bar-wrap');
        const activeBoss = nightState.enemies.find(e => e.isBoss);
        if (bossWrap) {
            if (activeBoss) {
                bossWrap.classList.remove('hidden');
                const lbl = document.getElementById('cs-boss-label');
                const fill = document.getElementById('cs-boss-bar-fill');
                const txt = document.getElementById('cs-boss-hp-text');
                if (lbl) lbl.textContent = `${activeBoss.emoji} ${activeBoss.name}`;
                if (fill) fill.style.width = `${Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 100)}%`;
                if (txt) txt.textContent = `${Math.max(0, Math.ceil(activeBoss.hp))}/${activeBoss.maxHp}`;
            } else {
                bossWrap.classList.add('hidden');
            }
        }
    }
}

function renderBottomControls() {
    if (!runState) return;
    const isNight = runState.phase === 'night';
    document.getElementById('cs-day-controls')?.classList.toggle('hidden', isNight);
    document.getElementById('cs-night-controls')?.classList.toggle('hidden', !isNight);

    if (!isNight) {
        const mineBtn = document.getElementById('cs-btn-mine');
        const nightBtn = document.getElementById('cs-btn-start-night');
        if (mineBtn) {
            if (runState.ap > 0) {
                mineBtn.disabled = false;
                mineBtn.textContent = `⛏️ 採掘クイズ (3問) [-1AP]`;
            } else {
                mineBtn.disabled = true;
                mineBtn.textContent = `⛏️ AP 0（夜へ進もう！）`;
            }
        }
        if (nightBtn) {
            const isBoss = Boolean(BOSS_MILESTONES[runState.day]);
            nightBtn.textContent = isBoss ? `🌕 ボス夜へ出撃！` : `🌙 夜をむかえる`;
            nightBtn.classList.toggle('cs-pulse-cta', runState.ap === 0 || isBoss);
        }
        const gCount = Object.keys(runState.guards || {}).length;
        const towerCount = countBuildingsByType(runState.tiles, 'G1');
        const gLabel = document.getElementById('cs-guard-count-label');
        if (gLabel) {
            gLabel.textContent = `🗼見張り ${gCount}/${Math.max(towerCount, 4)}`;
        }
        const coachEl = document.getElementById('cs-coach-hint');
        if (coachEl) {
            const tileCount = runState.tiles ? runState.tiles.size : 0;
            const totalRes = (runState.res?.w || 0) + (runState.res?.s || 0) + (runState.res?.m || 0);
            if (tileCount === 0 && totalRes <= 8 && runState.ap === MAX_AP) {
                coachEl.textContent = '💡 ステップ1：まずは「⛏️ 採掘クイズ」で 木や石を 集めよう！（マスをおして すぐ作ってもOK）';
            } else if (tileCount === 0) {
                coachEl.textContent = '💡 ステップ2：上のマスをおして「🪵木のさく」や「🗼見はり台」を たてよう！';
            } else if (towerCount > 0 && gCount < Math.min(towerCount, 4)) {
                coachEl.textContent = '💡 ステップ3：たてた「🗼見はり台」をおして じぶんのキャラを おこう！';
            } else if (runState.ap > 0) {
                coachEl.textContent = '💡 じゅんびOK！もっと ざいりょうを集めるか、「🌙 夜をむかえる」で スタート！';
            } else {
                coachEl.textContent = '💡 昼のじゅんび おわり！「🌙 夜をむかえる」をおして 夜をまもりぬこう！';
            }
        }
    }
}

function renderBoardGrid() {
    const grid = document.getElementById('cs-grid');
    if (!grid || !runState) return;

    const avatarData = (runState.isMockFriendRun && runState.friendMeta?.avatar)
        ? runState.friendMeta.avatar
        : gameState.avatar;
    const avatarSvg = generateAvatarSvg(avatarData, 54);
    const studyelSvg = getStudyelMiniSvgHtml();

    let html = '';
    for (let idx = 0; idx < TOTAL_TILES; idx++) {
        if (idx === HQ_INDEX) {
            const hpPct = Math.max(0, Math.min(100, (runState.baseHp / runState.baseMaxHp) * 100));
            const hpCls = hpPct <= 25 ? 'low' : (hpPct <= 55 ? 'mid' : '');
            const hqInfo = getHqLevelInfo(runState.baseMaxHp);
            html += `
                <button type="button" class="cs-tile cs-tile-hq" data-idx="${idx}" title="本部キャンプ Lv.${hqInfo.lv}">
                    <div class="cs-hq-visual">
                        <div class="cs-hq-avatar">${avatarSvg}</div>
                        <div class="cs-hq-studyel">${studyelSvg}</div>
                        <span class="cs-hq-flame">🔥</span>
                    </div>
                    <span class="cs-tile-lv">HQ${hqInfo.lv}</span>
                    <div class="cs-tile-hp-bar"><div class="cs-tile-hp-fill ${hpCls}" style="width:${hpPct}%"></div></div>
                </button>
            `;
            continue;
        }

        const tile = runState.tiles.get(idx);
        const edgeCls = isPerimeter(idx) ? 'cs-tile-edge' : '';
        if (!tile) {
            html += `
                <button type="button" class="cs-tile ${edgeCls}" data-idx="${idx}">
                    ${runState.phase === 'day' ? '<span class="cs-tile-empty-plus">+</span>' : ''}
                </button>
            `;
            continue;
        }

        const def = BUILDING_DEFS[tile.typeId];
        const hpPct = Math.max(0, Math.min(100, (tile.hp / tile.maxHp) * 100));
        const hpCls = hpPct <= 30 ? 'low' : (hpPct <= 60 ? 'mid' : '');
        const dmgCls = hpPct < 100 ? 'cs-tile-damaged' : '';

        let innerHtml = `<span class="cs-tile-emoji">${def.emoji}</span>`;
        let attrBadge = '';

        if (tile.typeId === 'G1') {
            const guardId = runState.guards[String(idx)];
            if (guardId) {
                const master = getCharaMaster(guardId);
                const profileAttr = runState.isMockFriendRun && runState.friendMeta?.guardProfiles?.[String(idx)]?.attr;
                const attr = profileAttr || getCharaPrimaryAttr(guardId, master);
                attrBadge = `<span class="cs-tile-attr">${getAttrEmoji(attr)}</span>`;
                innerHtml = `<div class="cs-tile-guard-wrap">${renderCharaVisualHtml(master, 34)}</div>`;
            } else {
                attrBadge = `<span class="cs-tile-attr">➕</span>`;
            }
        }

        html += `
            <button type="button" class="cs-tile ${edgeCls} cs-tile-built cs-tile-type-${tile.typeId} ${dmgCls}" data-idx="${idx}" title="${escHtml(def.name)} Lv.${tile.lv}">
                ${innerHtml}
                <span class="cs-tile-lv">L${tile.lv}</span>
                ${attrBadge}
                <div class="cs-tile-hp-bar"><div class="cs-tile-hp-fill ${hpCls}" style="width:${hpPct}%"></div></div>
            </button>
        `;
    }
    grid.innerHTML = html;
}

// ==========================================
// 昼フェーズ：タイルタップ＆クラフト / 強化 / 修理 / 撤去 / 資源交換
// ==========================================

function onTileTap(idx) {
    if (!runState || runState.phase !== 'day') return;
    selectedTileIndex = idx;
    playSE('count');

    if (idx === HQ_INDEX) {
        openHqManageModal();
        return;
    }

    const tile = runState.tiles.get(idx);
    if (!tile) {
        openBuildPaletteModal(idx);
    } else {
        openInspectBuildingModal(tile);
    }
}

function renderCraftModalResStrip() {
    const strip = document.getElementById('cs-craft-res-strip');
    if (!strip || !runState) return;
    strip.innerHTML = `
        <div>🪵 木材<br><b>${runState.res.w}</b></div>
        <div>🪨 石・鉱石<br><b>${runState.res.s}</b></div>
        <div>💎 魔石<br><b>${runState.res.m}</b></div>
    `;
}

function openHqManageModal() {
    const titleEl = document.getElementById('cs-craft-title');
    const bodyEl = document.getElementById('cs-craft-body');
    if (!titleEl || !bodyEl || !runState) return;

    const curInfo = getHqLevelInfo(runState.baseMaxHp);
    const nextInfo = HQ_LEVELS.find(h => h.lv === curInfo.lv + 1) || null;
    const needRepair = runState.baseHp < runState.baseMaxHp;
    const repairCost = { w: 2, s: 1, m: 0 };
    const canRepair = needRepair && canAfford(runState.res, repairCost);
    const canUp = nextInfo && canAfford(runState.res, nextInfo.cost);
    const studyelPct = Math.round(getStudyelBonfireReduction() * 100);

    titleEl.textContent = `🔥 本部キャンプ Lv.${curInfo.lv}`;
    renderCraftModalResStrip();

    bodyEl.innerHTML = `
        <div class="cs-inspect-box">
            <div class="cs-inspect-header">
                <div style="width:54px;height:54px;">${generateAvatarSvg(gameState.avatar, 54)}</div>
                <div style="flex:1;">
                    <div style="font-weight:900;font-size:0.95rem;">本部キャンプ（中央 3,3）</div>
                    <div class="text-xs text-gray">HP: <b>${Math.ceil(runState.baseHp)} / ${runState.baseMaxHp}</b> ／ 本部迎撃火力: <b>${curInfo.atk}</b></div>
                    <div class="text-xs" style="color:#0284c7;font-weight:700;margin-top:2px;">🧚 スタディエル加護：焚き火減少 -${studyelPct}%</div>
                </div>
            </div>
            <div class="cs-inspect-actions">
                ${nextInfo
                    ? `<button type="button" id="cs-hq-up-btn" class="menu-btn btn-orange" ${canUp ? '' : 'disabled'}>⬆️ 本部をLv.${nextInfo.lv}へ強化（最大HP ${nextInfo.maxHp}）<br><small>${formatCostStr(nextInfo.cost)}</small></button>`
                    : `<button type="button" class="menu-btn btn-gray" disabled>👑 本部レベルMAX（最大HP 1500）</button>`
                }
                ${needRepair
                    ? `<button type="button" id="cs-hq-repair-btn" class="menu-btn btn-green" ${canRepair ? '' : 'disabled'}>🔧 本部を修復（HP+250） ${formatCostStr(repairCost)}</button>`
                    : `<div class="text-xs text-gray" style="text-align:center;">✨ 本部HPは満タンです</div>`
                }
            </div>
        </div>
    `;

    document.getElementById('cs-hq-up-btn')?.addEventListener('click', () => {
        if (!nextInfo || !canAfford(runState.res, nextInfo.cost)) return;
        spendRes(runState.res, nextInfo.cost);
        const hpGain = nextInfo.maxHp - runState.baseMaxHp;
        runState.baseMaxHp = nextInfo.maxHp;
        runState.baseHp = Math.min(runState.baseMaxHp, runState.baseHp + hpGain);
        persistActiveRun(false);
        playSE('win');
        renderHeaderAndSubbar();
        renderBoardGrid();
        showBoardToast(`🔥 本部Lv.${nextInfo.lv}に強化！（最大HP ${nextInfo.maxHp}）`);
        openHqManageModal();
    });

    document.getElementById('cs-hq-repair-btn')?.addEventListener('click', () => {
        if (!canAfford(runState.res, repairCost)) return;
        spendRes(runState.res, repairCost);
        runState.baseHp = Math.min(runState.baseMaxHp, runState.baseHp + 250);
        persistActiveRun(false);
        playSE('hit');
        renderHeaderAndSubbar();
        renderBoardGrid();
        showBoardToast('🔧 本部キャンプを修復しました！');
        openHqManageModal();
    });

    document.getElementById('cs-craft-modal')?.classList.remove('hidden');
}

function openBuildPaletteModal(idx) {
    const titleEl = document.getElementById('cs-craft-title');
    const bodyEl = document.getElementById('cs-craft-body');
    if (!titleEl || !bodyEl || !runState) return;

    const { r, c } = idxToRC(idx);
    titleEl.textContent = `🔨 建築パレット（マス ${c + 1}-${r + 1}）`;
    renderCraftModalResStrip();

    let listHtml = '<div class="cs-craft-list">';
    BUILDING_ORDER.forEach(typeId => {
        const def = BUILDING_DEFS[typeId];
        const placed = countBuildingsByType(runState.tiles, typeId);
        const atLimit = placed >= def.maxCount;
        const affordable = canAfford(runState.res, def.cost);
        const disabled = atLimit || !affordable;
        listHtml += `
            <div class="cs-craft-item ${disabled ? 'disabled' : ''}">
                <div class="cs-craft-icon">${def.emoji}</div>
                <div class="cs-craft-info">
                    <div class="cs-craft-name">
                        <span>${escHtml(def.name)}</span>
                        <span class="cs-craft-count">${placed}/${def.maxCount}</span>
                        <span class="cs-craft-count">HP ${def.hp[0]}</span>
                    </div>
                    <div class="cs-craft-desc">${escHtml(def.desc)}</div>
                    <div class="cs-craft-cost">必要: ${formatCostStr(def.cost)}</div>
                </div>
                <button type="button" class="menu-btn ${disabled ? 'btn-gray' : 'btn-green'} cs-craft-action-btn" data-build-type="${typeId}" ${disabled ? 'disabled' : ''}>
                    ${atLimit ? '上限' : '建築'}
                </button>
            </div>
        `;
    });
    listHtml += '</div>';
    listHtml += `<button type="button" id="cs-craft-jump-trade" class="menu-btn btn-orange btn-full-w mt-5">🔄 足りない素材を交換する（2→1）</button>`;

    bodyEl.innerHTML = listHtml;

    bodyEl.querySelectorAll('[data-build-type]').forEach(btn => {
        btn.addEventListener('click', () => {
            const typeId = btn.dataset.buildType;
            buildOnTile(idx, typeId);
        });
    });
    document.getElementById('cs-craft-jump-trade')?.addEventListener('click', openResourceTradeModal);

    document.getElementById('cs-craft-modal')?.classList.remove('hidden');
}

function buildOnTile(idx, typeId) {
    if (!runState || runState.phase !== 'day') return;
    const def = BUILDING_DEFS[typeId];
    if (!def) return;
    if (countBuildingsByType(runState.tiles, typeId) >= def.maxCount) return;
    if (!canAfford(runState.res, def.cost)) return;

    spendRes(runState.res, def.cost);
    const maxHp = def.hp[0];
    runState.tiles.set(idx, { idx, typeId, lv: 1, hp: maxHp, maxHp });
    persistActiveRun(false);
    playSE('hit');
    closeCraftModal();
    renderHeaderAndSubbar();
    renderBoardGrid();
    renderBottomControls();
    showBoardToast(`${def.emoji} ${def.name}を建築しました！`);

    // 見張り台を建てたらそのままキャラ配置モーダルを提案！
    if (typeId === 'G1') {
        selectedTileIndex = idx;
        openGuardSelectModal(idx);
    }
}

function openInspectBuildingModal(tile) {
    const titleEl = document.getElementById('cs-craft-title');
    const bodyEl = document.getElementById('cs-craft-body');
    if (!titleEl || !bodyEl || !runState) return;

    const def = BUILDING_DEFS[tile.typeId];
    const nextLv = tile.lv < 3 ? tile.lv + 1 : null;
    const upCost = nextLv ? getUpgradeCost(tile.typeId, nextLv) : null;
    const canUp = upCost && canAfford(runState.res, upCost);
    const needRepair = tile.hp < tile.maxHp;
    const repairCost = getRepairCost(tile.typeId);
    const canRepair = needRepair && canAfford(runState.res, repairCost);
    const refund = getDemolishRefund(tile.typeId, tile.lv);

    let guardHtml = '';
    if (tile.typeId === 'G1') {
        const gId = runState.guards[String(tile.idx)];
        if (gId) {
            const m = getCharaMaster(gId);
            const inv = getCharaInv(gId);
            const attr = getCharaPrimaryAttr(gId, m);
            const held = getCharaHeldItemData(gId);
            guardHtml = `
                <div class="cs-guard-card assigned-here" style="margin-top:8px;">
                    ${renderCharaVisualHtml(m, 40)}
                    <div class="cs-guard-meta">
                        <div class="cs-guard-name">${escHtml(m?.name || 'キャラ')} Lv.${inv?.level || 1} (${getAttrNameJa(attr)})</div>
                        <div class="cs-guard-passive">${GUARD_PASSIVE_DESC[attr] || ''}</div>
                        ${held ? `<span class="cs-guard-held">🎒 ${escHtml(held.name)}</span>` : ''}
                    </div>
                </div>
            `;
        } else {
            guardHtml = `<div class="text-xs" style="color:#d97706;font-weight:800;margin-top:6px;">⚠️ まだキャラが配置されていません！</div>`;
        }
    }

    titleEl.textContent = `${def.emoji} ${def.name} Lv.${tile.lv}`;
    renderCraftModalResStrip();

    bodyEl.innerHTML = `
        <div class="cs-inspect-box">
            <div class="cs-inspect-header">
                <div style="font-size:2rem;">${def.emoji}</div>
                <div style="flex:1;">
                    <div style="font-weight:900;font-size:0.95rem;">${escHtml(def.name)} Lv.${tile.lv}</div>
                    <div class="text-xs text-gray">耐久HP: <b>${Math.ceil(tile.hp)} / ${tile.maxHp}</b></div>
                    <div class="text-xs text-gray mt-5">${escHtml(def.desc)}</div>
                </div>
            </div>
            ${guardHtml}
            <div class="cs-inspect-actions">
                ${tile.typeId === 'G1'
                    ? `<button type="button" id="cs-insp-guard-btn" class="menu-btn btn-blue">🗼 配置キャラを選ぶ / 変更</button>`
                    : ''
                }
                ${nextLv
                    ? `<button type="button" id="cs-insp-up-btn" class="menu-btn btn-orange" ${canUp ? '' : 'disabled'}>⬆️ Lv.${nextLv} へ強化（HP ${def.hp[nextLv - 1]}） ${formatCostStr(upCost)}</button>`
                    : `<button type="button" class="menu-btn btn-gray" disabled>👑 レベルMAX (Lv.3)</button>`
                }
                ${needRepair
                    ? `<button type="button" id="cs-insp-repair-btn" class="menu-btn btn-green" ${canRepair ? '' : 'disabled'}>🔧 全快まで修理 ${formatCostStr(repairCost)}</button>`
                    : ''
                }
                <button type="button" id="cs-insp-demolish-btn" class="menu-btn btn-red">🗑️ 撤去する（返還: ${formatCostStr(refund)}）</button>
            </div>
        </div>
    `;

    document.getElementById('cs-insp-guard-btn')?.addEventListener('click', () => {
        closeCraftModal();
        openGuardSelectModal(tile.idx);
    });

    document.getElementById('cs-insp-up-btn')?.addEventListener('click', () => {
        if (!nextLv || !canAfford(runState.res, upCost)) return;
        spendRes(runState.res, upCost);
        const newMax = getBuildingMaxHp(tile.typeId, nextLv);
        const diff = newMax - tile.maxHp;
        tile.lv = nextLv;
        tile.maxHp = newMax;
        tile.hp = Math.min(newMax, tile.hp + diff);
        persistActiveRun(false);
        playSE('win');
        renderHeaderAndSubbar();
        renderBoardGrid();
        showBoardToast(`⬆️ ${def.name}が Lv.${nextLv} になった！`);
        openInspectBuildingModal(tile);
    });

    document.getElementById('cs-insp-repair-btn')?.addEventListener('click', () => {
        if (!canAfford(runState.res, repairCost)) return;
        spendRes(runState.res, repairCost);
        tile.hp = tile.maxHp;
        persistActiveRun(false);
        playSE('hit');
        renderHeaderAndSubbar();
        renderBoardGrid();
        showBoardToast(`🔧 ${def.name}を修理しました！`);
        openInspectBuildingModal(tile);
    });

    document.getElementById('cs-insp-demolish-btn')?.addEventListener('click', () => {
        runState.tiles.delete(tile.idx);
        delete runState.guards[String(tile.idx)];
        addRes(runState.res, refund);
        persistActiveRun(false);
        playSE('count');
        closeCraftModal();
        renderHeaderAndSubbar();
        renderBoardGrid();
        renderBottomControls();
        showBoardToast(`🗑️ 撤去完了（${formatCostStr(refund)} 返還）`);
    });

    document.getElementById('cs-craft-modal')?.classList.remove('hidden');
}

function openResourceTradeModal() {
    if (!runState || runState.phase !== 'day') return;
    const titleEl = document.getElementById('cs-craft-title');
    const bodyEl = document.getElementById('cs-craft-body');
    if (!titleEl || !bodyEl) return;

    titleEl.textContent = '🔄 資源こうかん（2個 → 別資源1個）';
    renderCraftModalResStrip();

    const pairs = [
        { from: 'w', to: 's', label: '🪵 木×2 ➔ 🪨 石×1' },
        { from: 'w', to: 'm', label: '🪵 木×2 ➔ 💎 魔石×1' },
        { from: 's', to: 'w', label: '🪨 石×2 ➔ 🪵 木×1' },
        { from: 's', to: 'm', label: '🪨 石×2 ➔ 💎 魔石×1' },
        { from: 'm', to: 'w', label: '💎 魔石×2 ➔ 🪵 木×1' },
        { from: 'm', to: 's', label: '💎 魔石×2 ➔ 🪨 石×1' }
    ];

    let html = '<p class="text-xs text-gray mt-0 mb-10">単元が偏って素材が足りないときは、余った素材2個を好きな素材1個に交換できるよ！（行動力消費なし）</p>';
    html += '<div class="cs-trade-grid">';
    pairs.forEach((p, idx) => {
        const ok = (runState.res[p.from] || 0) >= 2;
        html += `
            <div class="cs-trade-row">
                <span>${p.label}</span>
                <button type="button" class="menu-btn ${ok ? 'btn-blue' : 'btn-gray'}" data-trade-idx="${idx}" ${ok ? '' : 'disabled'}>交換</button>
            </div>
        `;
    });
    html += '</div>';
    bodyEl.innerHTML = html;

    bodyEl.querySelectorAll('[data-trade-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
            const p = pairs[Number(btn.dataset.tradeIdx)];
            if (!p || runState.res[p.from] < 2) return;
            runState.res[p.from] -= 2;
            runState.res[p.to] += 1;
            persistActiveRun(false);
            playSE('hit');
            renderHeaderAndSubbar();
            openResourceTradeModal();
        });
    });

    document.getElementById('cs-craft-modal')?.classList.remove('hidden');
}

function closeCraftModal() {
    document.getElementById('cs-craft-modal')?.classList.add('hidden');
}

// ==========================================
// 見張り台キャラ配置モーダル (#cs-guard-modal)
// ==========================================

function openGuardSelectModal(tileIdx) {
    if (!runState) return;
    selectedTileIndex = tileIdx;
    const listEl = document.getElementById('cs-guard-list');
    const removeBtn = document.getElementById('cs-guard-remove-btn');
    if (!listEl) return;

    const currentGuardId = runState.guards[String(tileIdx)] || null;
    if (removeBtn) removeBtn.classList.toggle('hidden', !currentGuardId);

    const assignedOther = new Set();
    Object.keys(runState.guards || {}).forEach(k => {
        if (Number(k) !== tileIdx) assignedOther.add(String(runState.guards[k]));
    });

    const entries = getOwnedCharaEntries();
    if (entries.length === 0) {
        listEl.innerHTML = '<div class="text-xs text-gray">配置できるキャラがいません。</div>';
    } else {
        listEl.innerHTML = entries.map(e => {
            const isHere = currentGuardId === e.id;
            const isOther = assignedOther.has(e.id);
            const held = getCharaHeldItemData(e.id);
            let heldBadge = '';
            if (held) {
                const spTag = held.special === 'INIT_SP_1'
                    ? '⚡開幕SP+1'
                    : (held.special === 'PINCH_SHIELD' ? '🛡️瀕死バリア' : '');
                heldBadge = `<span class="cs-guard-held">🎒 ${escHtml(held.name)} ${spTag}</span>`;
            }
            const btnLabel = isHere ? '配置中' : (isOther ? '他台配置' : '配置');
            const btnCls = isHere ? 'btn-green' : (isOther ? 'btn-gray' : 'btn-blue');
            return `
                <div class="cs-guard-card ${isHere ? 'assigned-here' : ''} ${isOther ? 'assigned-other' : ''}">
                    ${renderCharaVisualHtml(e.master, 44)}
                    <div class="cs-guard-meta">
                        <div class="cs-guard-name">[${escHtml(e.rarity)}] ${escHtml(e.displayName)} Lv.${e.level}</div>
                        <div class="cs-guard-passive">${GUARD_PASSIVE_DESC[e.primaryAttr] || ''}</div>
                        ${heldBadge}
                    </div>
                    <button type="button" class="menu-btn ${btnCls} cs-craft-action-btn" data-guard-char="${escHtml(e.id)}" ${isOther || isHere ? 'disabled' : ''}>${btnLabel}</button>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('[data-guard-char]').forEach(btn => {
            btn.addEventListener('click', () => {
                const charId = btn.dataset.guardChar;
                if (!charId || assignedOther.has(charId)) return;
                runState.guards[String(tileIdx)] = charId;
                persistActiveRun(false);
                playSE('win');
                closeGuardModal();
                renderBoardGrid();
                renderBottomControls();
                const m = getCharaMaster(charId);
                showBoardToast(`🗼 ${m?.name || 'キャラ'}を見張り台に配置しました！`);
            });
        });
    }

    document.getElementById('cs-guard-modal')?.classList.remove('hidden');
}

function closeGuardModal() {
    document.getElementById('cs-guard-modal')?.classList.add('hidden');
}

// ==========================================
// 昼フェーズ：採掘クイズ (3問セット・教科連動素材)
// ==========================================

async function startMiningQuizSet() {
    if (_isLaunchingMining) return;
    if (!runState || runState.phase !== 'day' || runState.ap <= 0) return;
    _isLaunchingMining = true;

    try {
        playSE('start');

        const pool = await loadQuestionPool({
            grade: runState.grade,
            subject: runState.subject,
            unit: runState.unit,
            includeCalc: true
        });
        if (!runState || runState.phase !== 'day' || runState.ap <= 0) return;

        stopMiningTimer();
        miningState = {
            pool,
            index: 0,
            total: MINING_SET_COUNT,
            correct: 0,
            gained: { w: 0, s: 0, m: 0 },
            currentQ: null,
            timeLeft: MINING_TIME_SEC,
            maxTime: MINING_TIME_SEC,
            timerId: null,
            locked: false
        };

        document.getElementById('cs-quiz-overlay')?.classList.remove('hidden');
        showNextMiningQuestion();
    } finally {
        _isLaunchingMining = false;
    }
}

function stopMiningTimer() {
    if (miningState && miningState.timerId) {
        clearInterval(miningState.timerId);
        miningState.timerId = null;
    }
}

function showNextMiningQuestion() {
    if (!miningState || !runState) return;
    stopMiningTimer();

    if (miningState.index >= miningState.total) {
        finishMiningQuizSet();
        return;
    }

    const q = pickNextQuestion(miningState.pool, true);
    miningState.currentQ = q;
    miningState.locked = false;
    miningState.maxTime = MINING_TIME_SEC;
    miningState.timeLeft = MINING_TIME_SEC;

    const titleEl = document.getElementById('cs-mining-title');
    const comboEl = document.getElementById('cs-mining-combo');
    const subjEl = document.getElementById('cs-mining-subject');
    const qBox = document.getElementById('cs-mining-q-box');
    const choicesWrap = document.getElementById('cs-mining-choices');
    const fbEl = document.getElementById('cs-mining-feedback');

    if (titleEl) titleEl.textContent = `⛏️ 採掘クイズ (${miningState.index + 1}/${miningState.total})`;
    if (comboEl) comboEl.textContent = `🔥 ${runState.dayMiningCombo} COMBO`;
    if (fbEl) { fbEl.textContent = ''; fbEl.classList.remove('wrong'); }
    updateMiningLootDom();

    const specRes = classifySubjectResource(q.subject);
    const specLabel = specRes === 's' ? '🪨石×2対象' : (specRes === 'w' ? '🪵木×2対象' : '💎魔石×2対象');
    if (subjEl) subjEl.textContent = `📘 ${q.grade || runState.grade} / ${q.subject || '総合'}（${specLabel}）`;
    if (qBox) {
        qBox.classList.remove('is-status-center');
        qBox.textContent = q.q || '';
    }

    if (choicesWrap) {
        choicesWrap.innerHTML = '';
        const shuffled = [...(q.choices || [])].sort(() => Math.random() - 0.5);
        shuffled.forEach(choiceText => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'adv-choice-btn';
            btn.textContent = String(choiceText);
            btn.addEventListener('click', () => judgeMiningAnswer(String(choiceText), btn));
            choicesWrap.appendChild(btn);
        });
    }

    const fill = document.getElementById('cs-mining-timer-fill');
    if (fill) {
        fill.style.width = '100%';
        fill.classList.remove('danger');
    }

    const startTs = performance.now();
    miningState.timerId = setInterval(() => {
        if (!miningState || miningState.locked) return;
        const elapsed = (performance.now() - startTs) / 1000;
        miningState.timeLeft = Math.max(0, miningState.maxTime - elapsed);
        const pct = (miningState.timeLeft / miningState.maxTime) * 100;
        if (fill) {
            fill.style.width = `${pct}%`;
            fill.classList.toggle('danger', pct <= 30);
        }
        if (miningState.timeLeft <= 0) {
            judgeMiningAnswer(null, null);
        }
    }, 80);
}

function updateMiningLootDom() {
    if (!miningState) return;
    const w = document.getElementById('cs-mine-w');
    const s = document.getElementById('cs-mine-s');
    const m = document.getElementById('cs-mine-m');
    if (w) w.textContent = String(miningState.gained.w);
    if (s) s.textContent = String(miningState.gained.s);
    if (m) m.textContent = String(miningState.gained.m);
}

function judgeMiningAnswer(selectedText, clickedBtn) {
    if (!miningState || miningState.locked || !runState) return;
    miningState.locked = true;
    stopMiningTimer();

    const q = miningState.currentQ;
    const correctAns = String(q.a).trim();
    const isCorrect = selectedText !== null && String(selectedText).trim() === correctAns;

    const allBtns = document.querySelectorAll('#cs-mining-choices .adv-choice-btn');
    allBtns.forEach(b => {
        b.disabled = true;
        if (String(b.textContent).trim() === correctAns) {
            b.classList.add(isCorrect ? 'correct' : 'hint-answer');
        }
    });
    if (!isCorrect && clickedBtn) clickedBtn.classList.add('wrong');

    const resInfo = recordAnswerResult({
        question: q,
        isCorrect,
        timeLeft: miningState.timeLeft,
        maxTime: miningState.maxTime,
        combo: runState.dayMiningCombo
    });

    const fbEl = document.getElementById('cs-mining-feedback');
    if (isCorrect) {
        playSE('hit');
        miningState.correct++;
        runState.dayMiningCombo++;

        // 基本資源（単元特化でも詰まない保証）: 木+1, 石+1
        const gain = { w: 1, s: 1, m: 0 };
        const spec = classifySubjectResource(q.subject);
        gain[spec] += 2; // 教科連動×2ボーナス

        const tags = [];
        if (resInfo.speed.rank === 'FAST') {
            gain.w += 1;
            gain.s += 1;
            gain.m += 1;
            tags.push('⚡FAST全+1');
        }
        if (runState.dayMiningCombo % 5 === 0) {
            gain.m += 2;
            tags.push('🔥5COMBO 💎+2!');
        }

        addRes(miningState.gained, gain);
        updateMiningLootDom();
        if (fbEl) {
            fbEl.classList.remove('wrong');
            fbEl.textContent = `⭕ 正解！ ${formatCostStr(gain)} ${tags.join(' ')}`;
        }
    } else {
        playSE('miss');
        runState.dayMiningCombo = 0;
        if (fbEl) {
            fbEl.classList.add('wrong');
            fbEl.textContent = selectedText === null ? `⏰ 時間切れ！ 正解: ${correctAns}` : `✕ おしい！ 正解: ${correctAns}`;
        }
    }

    const comboEl = document.getElementById('cs-mining-combo');
    if (comboEl) comboEl.textContent = `🔥 ${runState.dayMiningCombo} COMBO`;

    miningState.index++;
    setTimeout(() => {
        if (!miningState) return;
        showNextMiningQuestion();
    }, isCorrect ? 680 : 950);
}

function finishMiningQuizSet() {
    stopMiningTimer();
    const result = miningState;
    miningState = null;
    document.getElementById('cs-quiz-overlay')?.classList.add('hidden');
    if (!runState || !result) return;

    // 0問正解でも少し拾い物を付与して完全無報酬を防ぐ
    if (result.gained.w + result.gained.s + result.gained.m === 0) {
        result.gained.w = 1;
    }

    addRes(runState.res, result.gained);
    runState.ap = Math.max(0, runState.ap - 1);
    persistActiveRun(false);
    playSE('win');
    renderHeaderAndSubbar();
    renderBottomControls();
    showBoardToast(`⛏️ 採掘完了！ ${formatCostStr(result.gained)} を獲得！`, 2800);
}

// ==========================================
// 進路探索（49ノード重み付きDijkstra・完全包囲でも絶対に無限ループしない）
// ==========================================

function computeFlowField(tilesMap) {
    const dist = new Array(TOTAL_TILES).fill(Infinity);
    const visited = new Array(TOTAL_TILES).fill(false);
    const nextStep = new Array(TOTAL_TILES).fill(HQ_INDEX);

    dist[HQ_INDEX] = 0;
    nextStep[HQ_INDEX] = HQ_INDEX;

    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    for (let iter = 0; iter < TOTAL_TILES; iter++) {
        let u = -1;
        let best = Infinity;
        for (let i = 0; i < TOTAL_TILES; i++) {
            if (!visited[i] && dist[i] < best) {
                best = dist[i];
                u = i;
            }
        }
        if (u === -1) break;
        visited[u] = true;

        const { r, c } = idxToRC(u);
        for (const [dr, dc] of dirs) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue;
            const v = rcToIdx(nr, nc);
            if (visited[v]) continue;

            // v から u へ移動するコスト（u が壁なら重く、空き・トラップなら軽い）
            let stepCost = 1;
            if (u !== HQ_INDEX) {
                const uTile = tilesMap.get(u);
                if (uTile) {
                    if (BUILDING_DEFS[uTile.typeId]?.walkable) {
                        stepCost = 1.25; // トゲトラップは通過可能
                    } else {
                        stepCost = 12 + Math.ceil(uTile.hp / 60);
                    }
                }
            }

            const nd = dist[u] + stepCost;
            if (nd < dist[v]) {
                dist[v] = nd;
                nextStep[v] = u;
            }
        }
    }

    return { dist, nextStep };
}

// ==========================================
// 夜フェーズ：防衛クイズ＆リアルタイムCanvasバトル
// ==========================================

async function startNightPhase() {
    if (_isLaunchingNight) return;
    if (!runState || runState.phase === 'night') return;
    _isLaunchingNight = true;

    try {
        // 夜開始前のクリーンな朝スナップショットを保存（途中終了時の安全なやり直し保証）
        if (!runState.isMockFriendRun) {
            persistActiveRun(false);
        }

        const pool = await loadQuestionPool({
            grade: runState.grade,
            subject: runState.subject,
            unit: runState.unit,
            includeCalc: true
        });
        if (!runState || runState.phase === 'night') return;

        stopNightLoop();

        const day = runState.day;
        const isBossNight = Boolean(BOSS_MILESTONES[day]) && !runState.isMockFriendRun;
        const bossMeta = isBossNight ? BOSS_MILESTONES[day] : null;
        const targetQuestions = runState.isMockFriendRun ? 6 : Math.min(12, 5 + Math.floor(day / 3));
        const totalToSpawn = runState.isMockFriendRun
            ? 8
            : Math.min(24, 4 + Math.floor(day * 1.15) + (isBossNight ? 2 : 0));

        // 配置キャラのパッシブ・持ち物(INIT_SP_1 / PINCH_SHIELD)・画像キャッシュを集計
        let initSp = 0;
        let pinchShieldReady = false;
        let timeGuardCount = 0;
        let expGuardCount = 0;
        const guardInfoByTile = new Map();

        Object.keys(runState.guards || {}).forEach(k => {
            const idx = Number(k);
            const tile = runState.tiles.get(idx);
            if (!tile || tile.typeId !== 'G1') return;
            const charId = String(runState.guards[k]);
            const master = getCharaMaster(charId);
            const mockProf = runState.isMockFriendRun ? runState.friendMeta?.guardProfiles?.[String(idx)] : null;
            const attr = mockProf?.attr || getCharaPrimaryAttr(charId, master);
            const power = mockProf ? (1.1 + mockProf.lv * 0.04) : getEffectiveCharaPower(charId);

            if (attr === 'TIME') timeGuardCount++;
            if (attr === 'EXP') expGuardCount++;

            if (!runState.isMockFriendRun) {
                const held = getCharaHeldItemData(charId);
                if (held?.special === 'INIT_SP_1') initSp++;
                if (held?.special === 'PINCH_SHIELD') pinchShieldReady = true;
            }

            guardInfoByTile.set(idx, {
                charId,
                master,
                attr,
                power,
                cooldown: 1.5 + Math.random() * 1.2
            });
            if (master) loadCharaCanvasImage(master);
        });

        const shopBonus = getShopPermBonus();
        const studyelTimerBonus = (gameState.studyel?.stage >= 4)
            ? Number(gameState.studyel.finalStats?.bonusTime || 1.0)
            : (gameState.studyel?.stage === 3 ? 1.0 : (gameState.studyel?.stage === 2 ? 0.5 : 0));
        const nightMaxTime = Math.min(22, 12 + timeGuardCount * 1.0 + Math.min(4, shopBonus.time * 0.5) + studyelTimerBonus);

        runState.phase = 'night';
        runtimeState.isGameActive = true;

        nightState = {
            pool,
            isBossNight,
            bossMeta,
            bossSpawned: false,
            bossDefeated: false,
            targetQuestions,
            answeredCorrect: 0,
            answeredTotal: 0,
            combo: 0,
            sp: Math.min(MAX_SP, initSp),
            pinchShieldReady,
            hqInvulnTimer: 0,
            bonfire: 100,
            isDarkness: false,
            freezeTimer: 0,
            enemies: [],
            nextEnemyId: 1,
            totalToSpawn,
            spawnedCount: 0,
            kills: 0,
            spawnTimer: 0.7,
            projectiles: [],
            particles: [],
            popups: [],
            flareWaves: [],
            flowField: computeFlowField(runState.tiles),
            guardInfoByTile,
            expGuardCount,
            shopAtkMult: 1 + shopBonus.atk,
            shopExpBonus: shopBonus.exp,
            nightMaxTime,
            qTimeLeft: nightMaxTime,
            currentQ: null,
            qLocked: false,
            rafId: null,
            victoryTimerId: null,
            nextQTimerId: null,
            lastTs: performance.now(),
            ended: false,
            dirtyBoard: false
        };

        applyPhaseTheme('night', isBossNight, false);
        renderHeaderAndSubbar();
        renderBoardGrid();
        renderBottomControls();
        updateNightSpButton();

        playBGM(isBossNight ? 'boss' : 'battle');
        playSE('start');

        if (isBossNight && bossMeta) {
            showBoardToast(`🌕 ブラッドムーン警報！ ${bossMeta.emoji} ${bossMeta.name} 襲来！`, 3400);
        } else if (initSp > 0) {
            showBoardToast(`⚡ 持ち物効果で開幕 SP +${nightState.sp}！`, 2400);
        } else if (runState.isMockFriendRun) {
            showBoardToast('🤝 友達の拠点で1夜模擬防衛スタート！', 2600);
        } else {
            showBoardToast(`🌙 Day ${day} の夜が始まった！朝まで守り抜け！`, 2400);
        }

        // 初期モンスターを即湧きさせる（ボスナイトはボスを先頭で即時出現！）
        spawnNightEnemy(false);
        if (isBossNight && bossMeta) {
            spawnNightEnemy(true);
        } else {
            spawnNightEnemy(false);
        }
        renderHeaderAndSubbar();
        showNextNightQuestion();

        nightState.lastTs = performance.now();
        nightState.rafId = requestAnimationFrame(nightGameLoop);
    } finally {
        _isLaunchingNight = false;
    }
}

function stopNightLoop() {
    if (nightState) {
        if (nightState.rafId) {
            cancelAnimationFrame(nightState.rafId);
            nightState.rafId = null;
        }
        if (nightState.victoryTimerId) {
            clearTimeout(nightState.victoryTimerId);
            nightState.victoryTimerId = null;
        }
        if (nightState.nextQTimerId) {
            clearTimeout(nightState.nextQTimerId);
            nightState.nextQTimerId = null;
        }
    }
    runtimeState.isGameActive = false;
    stopBGM();
}

function getBonfireDecayRate() {
    if (!runState) return 2.4;
    let cut = getStudyelBonfireReduction();
    runState.tiles.forEach(t => {
        if (t.typeId === 'F1' && t.hp > 0) {
            cut += BUILDING_DEFS.F1.decayCut[t.lv - 1] || 0.12;
        }
    });
    const clampedCut = Math.min(0.75, cut);
    const baseRate = Math.min(3.4, 2.2 + runState.day * 0.04);
    return baseRate * (1 - clampedCut);
}

function getBrazierAtkBonusAt(tileIdx) {
    if (!runState) return 1.0;
    let bonus = 0;
    runState.tiles.forEach(t => {
        if (t.typeId === 'F1' && t.hp > 0 && tileDist(t.idx, tileIdx) <= 2.3) {
            bonus += BUILDING_DEFS.F1.auraAtk[t.lv - 1] || 0.15;
        }
    });
    return 1 + Math.min(0.6, bonus);
}

function spawnNightEnemy(asBoss = false) {
    if (!nightState || !runState) return;
    const day = runState.day;

    // 外周からスポーン位置を決定（空きマス優先）
    const openEdges = PERIMETER_INDICES.filter(i => {
        const t = runState.tiles.get(i);
        return !t || BUILDING_DEFS[t.typeId]?.walkable;
    });
    const candidates = openEdges.length > 0 ? openEdges : PERIMETER_INDICES;
    const spawnIdx = candidates[Math.floor(Math.random() * candidates.length)];
    const { r, c } = idxToRC(spawnIdx);

    if (asBoss && nightState.bossMeta) {
        const bossHp = Math.round(420 + day * 68);
        nightState.enemies.push({
            id: nightState.nextEnemyId++,
            isBoss: true,
            name: nightState.bossMeta.name,
            emoji: nightState.bossMeta.emoji,
            r,
            c,
            hp: bossHp,
            maxHp: bossHp,
            speed: 0.34,
            atk: Math.round(36 + day * 2.4),
            atkCd: 1.2,
            slowTimer: 0,
            lastTrapIdx: -1,
            trapCd: 0,
            radius: 0.44,
            color: '#ef4444'
        });
        nightState.bossSpawned = true;
        playSE('miss');
        showBoardToast(`🌕 ボス出現！ ${nightState.bossMeta.emoji} ${nightState.bossMeta.name}`, 2600);
        return;
    }

    // 通常モンスター種別選出
    const roll = Math.random();
    let kind = { name: 'ナイトスライム', emoji: '👾', hpM: 1.0, spd: 0.56, atkM: 1.0, col: '#a855f7' };
    if (day >= 6 && roll < 0.22) {
        kind = { name: 'シャドウ', emoji: '👻', hpM: 0.9, spd: 0.68, atkM: 1.15, col: '#6366f1', drainFire: true };
    } else if (day >= 4 && roll < 0.48) {
        kind = { name: 'ロックゴーレム', emoji: '🗿', hpM: 1.75, spd: 0.38, atkM: 1.35, col: '#94a3b8' };
    } else if (day >= 2 && roll < 0.72) {
        kind = { name: 'ダークウルフ', emoji: '🐺', hpM: 0.75, spd: 0.80, atkM: 0.95, col: '#f97316' };
    }

    const baseHp = 90 + day * 24;
    const baseAtk = 14 + day * 1.8;
    const hp = Math.round(baseHp * kind.hpM);

    nightState.enemies.push({
        id: nightState.nextEnemyId++,
        isBoss: false,
        name: kind.name,
        emoji: kind.emoji,
        r,
        c,
        hp,
        maxHp: hp,
        speed: kind.spd,
        atk: Math.round(baseAtk * kind.atkM),
        atkCd: 0.8,
        slowTimer: 0,
        lastTrapIdx: -1,
        trapCd: 0,
        drainFire: Boolean(kind.drainFire),
        radius: 0.32,
        color: kind.col
    });
    nightState.spawnedCount++;
}

function nightGameLoop(now) {
    if (!nightState || !runState || nightState.ended || runState.phase !== 'night') return;

    // デルタタイム制御（最大50msクランプでタブ復帰ワープを防止）
    const dt = Math.min(0.05, Math.max(0, (now - nightState.lastTs) / 1000));
    nightState.lastTs = now;

    if (!document.hidden && !nightState.isPaused) {
        updateNightSimulation(dt);
        if (!nightState || nightState.ended || !runState || runState.phase !== 'night') return;
        drawNightCanvas();
    }

    if (nightState && !nightState.ended && runState && runState.phase === 'night') {
        nightState.rafId = requestAnimationFrame(nightGameLoop);
    }
}

function updateNightSimulation(dt) {
    if (!nightState || !runState || nightState.ended) return;

    // 1. クイズタイマー進行
    if (!nightState.qLocked && nightState.currentQ) {
        nightState.qTimeLeft = Math.max(0, nightState.qTimeLeft - dt);
        const fill = document.getElementById('cs-night-timer-fill');
        if (fill) {
            const pct = (nightState.qTimeLeft / nightState.nightMaxTime) * 100;
            fill.style.width = `${pct}%`;
            fill.classList.toggle('danger', pct <= 30);
        }
        if (nightState.qTimeLeft <= 0) {
            judgeNightAnswer(null, null);
        }
    }

    // 2. 焚き火ゲージ減衰 & 暗闇状態判定
    if (nightState.freezeTimer > 0) {
        nightState.freezeTimer = Math.max(0, nightState.freezeTimer - dt);
    } else {
        nightState.bonfire = Math.max(0, nightState.bonfire - getBonfireDecayRate() * dt);
    }
    const nowDark = nightState.bonfire <= 0;
    if (nowDark !== nightState.isDarkness) {
        nightState.isDarkness = nowDark;
        applyPhaseTheme('night', nightState.isBossNight, nowDark);
        if (nowDark) showBoardToast('🌑 焚き火が消えた！暗闇で敵ATK×1.5！', 2200);
        else showBoardToast('🔥 焚き火が復活！闇を払った！', 1600);
    }
    const bfFill = document.getElementById('cs-bonfire-fill');
    const bfPct = document.getElementById('cs-bonfire-pct');
    if (bfFill) {
        bfFill.style.width = `${Math.round(nightState.bonfire)}%`;
        bfFill.classList.toggle('low', nightState.bonfire <= 25);
    }
    if (bfPct) bfPct.textContent = `${Math.round(nightState.bonfire)}%`;

    if (nightState.hqInvulnTimer > 0) {
        nightState.hqInvulnTimer = Math.max(0, nightState.hqInvulnTimer - dt);
    }

    // 3. モンスター湧き制御
    nightState.spawnTimer -= dt;
    if (nightState.spawnTimer <= 0) {
        if (nightState.isBossNight && !nightState.bossSpawned && (nightState.spawnedCount >= 3 || nightState.answeredTotal >= 1)) {
            spawnNightEnemy(true);
            nightState.spawnTimer = 3.2;
        } else if (nightState.spawnedCount < nightState.totalToSpawn && nightState.enemies.length < 9) {
            spawnNightEnemy(false);
            nightState.spawnTimer = Math.max(1.8, 3.6 - runState.day * 0.06);
        } else {
            nightState.spawnTimer = 1.2;
        }
    }

    // 4. 見張り台の定期自動迎撃（焚き火が灯っている間）
    if (nightState.bonfire > 0 && nightState.enemies.length > 0) {
        nightState.guardInfoByTile.forEach((gInfo, tileIdx) => {
            const tile = runState.tiles.get(tileIdx);
            if (!tile || tile.hp <= 0) return;
            gInfo.cooldown -= dt;
            if (gInfo.cooldown <= 0) {
                gInfo.cooldown = Math.max(1.8, 3.0 - tile.lv * 0.35);
                fireSingleGuardTower(tileIdx, tile, gInfo, 0.38);
            }
        });
    }

    // 5. モンスター移動・トラップ・壁攻撃・本部攻撃
    const darkAtkMult = nightState.isDarkness ? 1.5 : 1.0;

    for (let i = nightState.enemies.length - 1; i >= 0; i--) {
        const e = nightState.enemies[i];
        if (e.hp <= 0) {
            handleEnemyDefeated(e);
            nightState.enemies.splice(i, 1);
            continue;
        }

        if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.trapCd > 0) e.trapCd = Math.max(0, e.trapCd - dt);
        if (nightState.freezeTimer > 0) continue; // フレアバースト凍結中

        // 周囲の TIME 見張り台オーラ鈍足チェック
        let timeAuraSlow = 1.0;
        nightState.guardInfoByTile.forEach((gInfo, tileIdx) => {
            if (gInfo.attr !== 'TIME') return;
            if (!runState.tiles.has(tileIdx)) return;
            const { r: tr, c: tc } = idxToRC(tileIdx);
            if (Math.hypot(e.r - tr, e.c - tc) <= 2.4) timeAuraSlow = 0.62;
        });

        const curR = Math.min(GRID_SIZE - 1, Math.max(0, Math.round(e.r)));
        const curC = Math.min(GRID_SIZE - 1, Math.max(0, Math.round(e.c)));
        const curIdx = rcToIdx(curR, curC);

        // トゲトラップ (T1) 踏み判定
        const curTile = runState.tiles.get(curIdx);
        if (curTile && curTile.typeId === 'T1' && curTile.hp > 0 && (e.lastTrapIdx !== curIdx || e.trapCd <= 0)) {
            const trapDmg = BUILDING_DEFS.T1.dmg[curTile.lv - 1] || 48;
            e.hp -= trapDmg;
            e.slowTimer = Math.max(e.slowTimer, 1.8);
            e.lastTrapIdx = curIdx;
            e.trapCd = 1.6;
            curTile.hp -= 18;
            spawnPopup(e.c, e.r, `🌵-${trapDmg}`, '#a3e635');
            spawnBurst(e.c, e.r, '#84cc16', 5);
            if (curTile.hp <= 0) {
                runState.tiles.delete(curIdx);
                nightState.flowField = computeFlowField(runState.tiles);
            }
            nightState.dirtyBoard = true;
            if (e.hp <= 0) {
                handleEnemyDefeated(e);
                nightState.enemies.splice(i, 1);
                continue;
            }
        }

        // 外周まで完全包囲されて現在マスに壁がある場合はその壁から攻撃して突破
        if (curTile && curTile.hp > 0 && !BUILDING_DEFS[curTile.typeId]?.walkable) {
            e.atkCd -= dt;
            if (e.atkCd <= 0) {
                e.atkCd = 1.15;
                const dmg = Math.round(e.atk * darkAtkMult);
                curTile.hp -= dmg;
                spawnBurst(curC, curR, '#f97316', 5);
                spawnPopup(curC, curR, `-${dmg}`, '#fca5a5');
                if (curTile.hp <= 0) {
                    runState.tiles.delete(curIdx);
                    delete runState.guards[String(curIdx)];
                    nightState.guardInfoByTile.delete(curIdx);
                    nightState.flowField = computeFlowField(runState.tiles);
                    spawnBurst(curC, curR, '#ef4444', 10);
                    playSE('type_miss');
                }
                nightState.dirtyBoard = true;
            }
            continue;
        }

        // 本部への距離確認
        const distToHq = Math.hypot(e.r - 3, e.c - 3);
        if (distToHq <= 0.78) {
            e.atkCd -= dt;
            if (e.atkCd <= 0) {
                e.atkCd = 1.25;
                damageHq(Math.round(e.atk * darkAtkMult), e);
                if (nightState.ended) return;
            }
            continue;
        }

        // 次ステップ取得（最短経路フロー）
        const nextIdx = nightState.flowField.nextStep[curIdx];
        const nextTile = nextIdx !== HQ_INDEX ? runState.tiles.get(nextIdx) : null;
        const { r: nr, c: nc } = idxToRC(nextIdx);
        const distToNext = Math.hypot(nr - e.r, nc - e.c);

        // 次ステップが破壊可能ブロック（壁・設備）かつ隣接していれば攻撃
        if (nextTile && !BUILDING_DEFS[nextTile.typeId]?.walkable && distToNext <= 1.05) {
            e.atkCd -= dt;
            if (e.atkCd <= 0) {
                e.atkCd = 1.15;
                const dmg = Math.round(e.atk * darkAtkMult);
                nextTile.hp -= dmg;
                spawnBurst(nc, nr, '#f97316', 5);
                spawnPopup(nc, nr, `-${dmg}`, '#fca5a5');
                if (nextTile.hp <= 0) {
                    runState.tiles.delete(nextIdx);
                    delete runState.guards[String(nextIdx)];
                    nightState.guardInfoByTile.delete(nextIdx);
                    nightState.flowField = computeFlowField(runState.tiles);
                    spawnBurst(nc, nr, '#ef4444', 10);
                    playSE('type_miss');
                }
                nightState.dirtyBoard = true;
            }
            continue;
        }

        // 次ステップへ滑らかに前進
        const spd = e.speed * (e.slowTimer > 0 ? 0.30 : 1.0) * timeAuraSlow;
        if (distToNext > 0.01) {
            const step = Math.min(distToNext, spd * dt);
            e.r += ((nr - e.r) / distToNext) * step;
            e.c += ((nc - e.c) / distToNext) * step;
        }
    }

    // 6. 弾丸・エフェクト更新
    for (let i = nightState.projectiles.length - 1; i >= 0; i--) {
        const p = nightState.projectiles[i];
        p.progress += dt / p.duration;
        if (p.progress >= 1) {
            spawnBurst(p.tc, p.tr, p.color, 5);
            nightState.projectiles.splice(i, 1);
        }
    }
    for (let i = nightState.particles.length - 1; i >= 0; i--) {
        const pt = nightState.particles[i];
        pt.life -= dt;
        pt.c += pt.vc * dt;
        pt.r += pt.vr * dt;
        if (pt.life <= 0) nightState.particles.splice(i, 1);
    }
    for (let i = nightState.popups.length - 1; i >= 0; i--) {
        const pop = nightState.popups[i];
        pop.life -= dt;
        pop.r -= 0.7 * dt;
        if (pop.life <= 0) nightState.popups.splice(i, 1);
    }
    for (let i = nightState.flareWaves.length - 1; i >= 0; i--) {
        const fw = nightState.flareWaves[i];
        fw.life -= dt;
        fw.radius += 8.5 * dt;
        if (fw.life <= 0) nightState.flareWaves.splice(i, 1);
    }

    if (nightState.dirtyBoard) {
        nightState.dirtyBoard = false;
        renderBoardGrid();
        renderHeaderAndSubbar();
    }

    // 7. 全敵撃破による夜明け勝利チェック
    const bossDone = !nightState.isBossNight || nightState.bossDefeated;
    if (bossDone && nightState.spawnedCount >= nightState.totalToSpawn && nightState.enemies.length === 0) {
        completeNightVictory();
    }
}

function damageHq(dmg, attacker) {
    if (!nightState || !runState || nightState.ended) return;

    if (nightState.hqInvulnTimer > 0) {
        spawnPopup(3, 3, '🛡️無効!', '#38bdf8');
        return;
    }

    // 持ち物 PINCH_SHIELD 発動（本部HP20%以下で1夜に1回ダメージ無効バリア！）
    const projected = runState.baseHp - dmg;
    if (nightState.pinchShieldReady && projected <= runState.baseMaxHp * 0.2) {
        nightState.pinchShieldReady = false;
        nightState.hqInvulnTimer = 4.0;
        runState.baseHp = Math.max(1, runState.baseHp);
        playSE('win');
        spawnPopup(3, 3, '🛡️ピンチシールド!', '#38bdf8');
        showBoardToast('🛡️ 持ち物【PINCH_SHIELD】発動！ダメージ無効＆4秒バリア！', 2800);
        nightState.dirtyBoard = true;
        return;
    }

    runState.baseHp = Math.max(0, projected);
    if (attacker?.drainFire) {
        nightState.bonfire = Math.max(0, nightState.bonfire - 8);
    }
    spawnBurst(3, 3, '#ef4444', 7);
    spawnPopup(3, 3, `-${dmg}`, '#f87171');
    playSE('type_miss');
    nightState.dirtyBoard = true;

    if (runState.baseHp <= 0) {
        handleNightDefeat();
    }
}

function handleEnemyDefeated(e) {
    if (!nightState) return;
    nightState.kills++;
    spawnBurst(e.c, e.r, e.isBoss ? '#facc15' : '#38bdf8', e.isBoss ? 18 : 8);
    if (e.isBoss) {
        nightState.bossDefeated = true;
        playSE('win');
        showBoardToast(`🎉 ボス「${e.name}」撃破！！`, 3000);
    }
    nightState.dirtyBoard = true;
}

function findClosestEnemy(fromR, fromC, maxRange = Infinity) {
    if (!nightState || nightState.enemies.length === 0) return null;
    let best = null;
    let bestD = Infinity;
    for (const e of nightState.enemies) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.r - fromR, e.c - fromC);
        if (d <= maxRange && d < bestD) {
            bestD = d;
            best = e;
        }
    }
    return best;
}

function fireSingleGuardTower(tileIdx, tile, gInfo, powerScale = 1.0) {
    if (!nightState || !runState || nightState.enemies.length === 0) return;
    const { r, c } = idxToRC(tileIdx);
    const lvMult = BUILDING_DEFS.G1.atkMult[tile.lv - 1] || 1.0;
    const brazierMult = getBrazierAtkBonusAt(tileIdx);
    const baseDmg = (46 + runState.day * 7) * gInfo.power * lvMult * brazierMult * nightState.shopAtkMult * powerScale;

    if (gInfo.attr === 'ATK') {
        const target = findClosestEnemy(r, c, 2.8) || findClosestEnemy(r, c, Infinity);
        if (!target) return;
        const inRange = Math.hypot(target.r - r, target.c - c) <= 2.8;
        const dmg = Math.round(baseDmg * (inRange ? 1.55 : 1.0));
        applyDamageToEnemy(target, dmg, '#f97316', '🔥');
        spawnProjectile(c, r, target.c, target.r, '#fb923c', 'orb');
    } else if (gInfo.attr === 'TIME') {
        const target = findClosestEnemy(r, c, 3.2) || findClosestEnemy(r, c, Infinity);
        if (!target) return;
        const dmg = Math.round(baseDmg * 1.05);
        applyDamageToEnemy(target, dmg, '#38bdf8', '💧');
        target.slowTimer = Math.max(target.slowTimer, 3.0);
        spawnProjectile(c, r, target.c, target.r, '#38bdf8', 'orb');
    } else if (gInfo.attr === 'EXP') {
        // 範囲雷撃（最大3体）
        const sorted = [...nightState.enemies]
            .filter(e => e.hp > 0)
            .sort((a, b) => Math.hypot(a.r - r, a.c - c) - Math.hypot(b.r - r, b.c - c))
            .slice(0, 3);
        const dmg = Math.round(baseDmg * 0.88);
        sorted.forEach(t => {
            applyDamageToEnemy(t, dmg, '#facc15', '⚡');
            spawnProjectile(c, r, t.c, t.r, '#fde047', 'laser');
        });
    } else {
        // ALL: 広範囲攻撃 + 周囲設備の自動微修復
        const target = findClosestEnemy(r, c, 4.2) || findClosestEnemy(r, c, Infinity);
        if (target) {
            const dmg = Math.round(baseDmg * 1.28);
            applyDamageToEnemy(target, dmg, '#c084fc', '✨');
            spawnProjectile(c, r, target.c, target.r, '#e879f9', 'laser');
        }
        if (powerScale >= 0.8) {
            runState.tiles.forEach(adj => {
                if (adj.hp < adj.maxHp && tileDist(tileIdx, adj.idx) <= 1.6) {
                    adj.hp = Math.min(adj.maxHp, adj.hp + Math.ceil(adj.maxHp * 0.06));
                    nightState.dirtyBoard = true;
                }
            });
        }
    }
}

function fireAllDefensesOnCorrect(speedFactor, combo) {
    if (!nightState || !runState) return;
    const comboMult = 1 + Math.min(0.6, combo * 0.05);
    const totalMult = speedFactor * comboMult;

    // 1. 見張り台 (G1) 一斉射撃
    nightState.guardInfoByTile.forEach((gInfo, tileIdx) => {
        const tile = runState.tiles.get(tileIdx);
        if (tile && tile.hp > 0) {
            fireSingleGuardTower(tileIdx, tile, gInfo, totalMult);
        }
    });

    // 2. 魔石タレット (A1) レーザー迎撃
    runState.tiles.forEach(tile => {
        if (tile.typeId !== 'A1' || tile.hp <= 0) return;
        const { r, c } = idxToRC(tile.idx);
        const target = findClosestEnemy(r, c, Infinity);
        if (!target) return;
        const base = BUILDING_DEFS.A1.dmg[tile.lv - 1] || 68;
        const brazierMult = getBrazierAtkBonusAt(tile.idx);
        const dmg = Math.round((base + runState.day * 6) * totalMult * brazierMult * nightState.shopAtkMult);
        applyDamageToEnemy(target, dmg, '#c084fc', '🔮');
        spawnProjectile(c, r, target.c, target.r, '#d946ef', 'laser');
    });

    // 3. 本部キャンプ（アバター＆スタディエル）防衛弾
    const hqTarget = findClosestEnemy(3, 3, Infinity);
    if (hqTarget) {
        const hqInfo = getHqLevelInfo(runState.baseMaxHp);
        const brazierMult = getBrazierAtkBonusAt(HQ_INDEX);
        const dmg = Math.round((hqInfo.atk + runState.day * 5) * totalMult * brazierMult * nightState.shopAtkMult);
        applyDamageToEnemy(hqTarget, dmg, '#fde047', '🔥');
        spawnProjectile(3, 3, hqTarget.c, hqTarget.r, '#facc15', 'orb');
    }
}

function applyDamageToEnemy(enemy, dmg, color, prefix = '') {
    if (!enemy || enemy.hp <= 0) return;
    enemy.hp -= dmg;
    spawnPopup(enemy.c, enemy.r, `${prefix}-${dmg}`, color);
}

function triggerFlareBurst() {
    if (!nightState || !runState || nightState.ended || nightState.sp < 1) return;
    nightState.sp = Math.max(0, nightState.sp - 1);
    updateNightSpButton();

    playSE('win');
    nightState.bonfire = Math.min(100, nightState.bonfire + 50);
    nightState.freezeTimer = 3.0;
    nightState.flareWaves.push({ c: 3, r: 3, radius: 0.4, life: 0.65, maxLife: 0.65 });

    const aoeDmg = Math.round((180 + runState.day * 28) * nightState.shopAtkMult);
    nightState.enemies.forEach(e => {
        if (e.hp > 0) {
            applyDamageToEnemy(e, aoeDmg, '#fde047', '☀️');
            spawnBurst(e.c, e.r, '#facc15', 8);
        }
    });

    showBoardToast(`☀️ フレアバースト!! 全敵-${aoeDmg} / 焚き火+50% / 3秒停止!`, 2600);
    renderHeaderAndSubbar();
}

function updateNightSpButton() {
    const btn = document.getElementById('cs-sp-btn');
    const lbl = document.getElementById('cs-sp-label');
    if (!btn || !lbl || !nightState) return;
    const ready = nightState.sp >= 1;
    btn.disabled = !ready;
    btn.classList.toggle('ready', ready);
    lbl.textContent = `SP ${nightState.sp}/${MAX_SP}`;
}

// ==========================================
// 夜フェーズ：クイズ出題＆判定
// ==========================================

function showNextNightQuestion() {
    if (!nightState || !runState || nightState.ended) return;
    const q = pickNextQuestion(nightState.pool, true);
    nightState.currentQ = q;
    nightState.qLocked = false;
    nightState.qTimeLeft = nightState.nightMaxTime;

    const progEl = document.getElementById('cs-night-q-progress');
    const comboEl = document.getElementById('cs-night-combo');
    const qBox = document.getElementById('cs-night-q-box');
    const choicesWrap = document.getElementById('cs-night-choices');

    if (progEl) {
        const done = Math.min(nightState.targetQuestions, nightState.answeredCorrect);
        progEl.textContent = `🌅 夜明けまで ${done}/${nightState.targetQuestions}問`;
    }
    if (comboEl) comboEl.textContent = `🔥 ${nightState.combo} COMBO`;
    if (qBox) {
        qBox.classList.remove('is-status-center');
        qBox.textContent = q.q || '';
    }

    if (choicesWrap) {
        choicesWrap.innerHTML = '';
        const shuffled = [...(q.choices || [])].sort(() => Math.random() - 0.5);
        shuffled.forEach(choiceText => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'adv-choice-btn';
            btn.textContent = String(choiceText);
            btn.addEventListener('click', () => judgeNightAnswer(String(choiceText), btn));
            choicesWrap.appendChild(btn);
        });
    }
}

function judgeNightAnswer(selectedText, clickedBtn) {
    if (!nightState || !runState || nightState.qLocked || nightState.ended) return;
    nightState.qLocked = true;
    nightState.answeredTotal++;

    const q = nightState.currentQ;
    const correctAns = String(q.a).trim();
    const isCorrect = selectedText !== null && String(selectedText).trim() === correctAns;

    const allBtns = document.querySelectorAll('#cs-night-choices .adv-choice-btn');
    allBtns.forEach(b => {
        b.disabled = true;
        if (String(b.textContent).trim() === correctAns) {
            b.classList.add(isCorrect ? 'correct' : 'hint-answer');
        }
    });
    if (!isCorrect && clickedBtn) clickedBtn.classList.add('wrong');

    const resInfo = recordAnswerResult({
        question: q,
        isCorrect,
        timeLeft: nightState.qTimeLeft,
        maxTime: nightState.nightMaxTime,
        combo: nightState.combo
    });

    if (isCorrect) {
        playSE('hit');
        nightState.answeredCorrect++;
        nightState.combo++;

        // 焚き火回復（+15% + かがり火 + FAST）
        const brazierCount = countBuildingsByType(runState.tiles, 'F1');
        const fireRecover = 15 + brazierCount * 3 + (resInfo.speed.rank === 'FAST' ? 5 : 0);
        nightState.bonfire = Math.min(100, nightState.bonfire + fireRecover);

        // 5コンボ毎に SP +1
        if (nightState.combo % 5 === 0) {
            if (nightState.sp < MAX_SP) {
                nightState.sp++;
                updateNightSpButton();
                showBoardToast('☀️ 5コンボ達成！ SP +1（フレアバースト準備OK）', 2000);
            }
        }

        // 全見張り台・魔石タレット・本部の一斉射撃！
        fireAllDefensesOnCorrect(resInfo.speed.factor, nightState.combo);

        // 規定問題数を耐え切ったら夜明けチェック
        if (nightState.answeredCorrect >= nightState.targetQuestions) {
            const activeBoss = nightState.enemies.find(e => e.isBoss && e.hp > 0);
            if (!activeBoss) {
                if (nightState.victoryTimerId) clearTimeout(nightState.victoryTimerId);
                nightState.victoryTimerId = setTimeout(() => {
                    if (!nightState || nightState.ended) return;
                    nightState.victoryTimerId = null;
                    completeNightVictory();
                }, 500);
                return;
            } else {
                // ボス生存中なら「朝日の極光」で大ダメージを与えて決着を早める！
                const sunDmg = Math.ceil(activeBoss.maxHp * 0.45);
                applyDamageToEnemy(activeBoss, sunDmg, '#fde047', '🌅朝日');
                showBoardToast(`🌅 朝日の光がボスを焼く！ -${sunDmg}ダメージ！`, 1800);
                if (activeBoss.hp <= 0) {
                    if (nightState.victoryTimerId) clearTimeout(nightState.victoryTimerId);
                    nightState.victoryTimerId = setTimeout(() => {
                        if (!nightState || nightState.ended) return;
                        nightState.victoryTimerId = null;
                        completeNightVictory();
                    }, 550);
                    return;
                }
            }
        }
    } else {
        playSE('miss');
        nightState.combo = 0;
        nightState.bonfire = Math.max(0, nightState.bonfire - 14);
        // 誤答ペナルティ：敵が少し前進＆外周設備を攻撃
        surgeEnemiesOnWrong();
    }

    renderHeaderAndSubbar();

    if (nightState.nextQTimerId) clearTimeout(nightState.nextQTimerId);
    nightState.nextQTimerId = setTimeout(() => {
        if (!nightState || nightState.ended) return;
        nightState.nextQTimerId = null;
        showNextNightQuestion();
    }, isCorrect ? 520 : 820);
}

function surgeEnemiesOnWrong() {
    if (!nightState || !runState) return;
    nightState.enemies.forEach(e => {
        if (e.hp <= 0) return;
        const curIdx = rcToIdx(Math.min(6, Math.max(0, Math.round(e.r))), Math.min(6, Math.max(0, Math.round(e.c))));
        const nextIdx = nightState.flowField.nextStep[curIdx];
        const nextTile = nextIdx !== HQ_INDEX ? runState.tiles.get(nextIdx) : null;
        if (nextTile && !BUILDING_DEFS[nextTile.typeId]?.walkable) {
            const dmg = Math.round(e.atk * 0.9);
            nextTile.hp -= dmg;
            spawnPopup(idxToRC(nextIdx).c, idxToRC(nextIdx).r, `-${dmg}`, '#f87171');
            if (nextTile.hp <= 0) {
                runState.tiles.delete(nextIdx);
                delete runState.guards[String(nextIdx)];
                nightState.guardInfoByTile.delete(nextIdx);
                nightState.flowField = computeFlowField(runState.tiles);
            }
            nightState.dirtyBoard = true;
        } else if (Math.hypot(e.r - 3, e.c - 3) <= 0.9) {
            damageHq(Math.round(e.atk * 0.9), e);
        } else {
            const { r: nr, c: nc } = idxToRC(nextIdx);
            const d = Math.hypot(nr - e.r, nc - e.c);
            if (d > 0.05) {
                const step = Math.min(d, 0.45);
                e.r += ((nr - e.r) / d) * step;
                e.c += ((nc - e.c) / d) * step;
            }
        }
    });
}

// ==========================================
// Canvas 描画（弾丸・モンスター・焚き火光・暗闇・フレアバースト）
// ==========================================

function spawnProjectile(fc, fr, tc, tr, color, style = 'orb') {
    if (!nightState) return;
    nightState.projectiles.push({ fc, fr, tc, tr, color, style, progress: 0, duration: style === 'laser' ? 0.22 : 0.28 });
}

function spawnBurst(c, r, color, count = 6) {
    if (!nightState) return;
    for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
        const spd = 1.1 + Math.random() * 1.8;
        nightState.particles.push({ c, r, vc: Math.cos(ang) * spd, vr: Math.sin(ang) * spd, color, life: 0.35, maxLife: 0.35 });
    }
}

function spawnPopup(c, r, text, color = '#fde047') {
    if (!nightState) return;
    nightState.popups.push({ c, r: r - 0.2, text, color, life: 0.75, maxLife: 0.75 });
}

function clearFxCanvas() {
    const canvas = document.getElementById('cs-fx-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
}

function drawNightCanvas() {
    const canvas = document.getElementById('cs-fx-canvas');
    if (!canvas || !nightState || nightState.ended || !runState || runState.phase !== 'night') return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const cellW = rect.width / GRID_SIZE;
    const cellH = rect.height / GRID_SIZE;
    const toX = (c) => (c + 0.5) * cellW;
    const toY = (r) => (r + 0.5) * cellH;

    // 1. 焚き火の暖色ライト & 暗闇ビネット
    const fireRatio = Math.max(0, Math.min(1, nightState.bonfire / 100));
    const cx = toX(3);
    const cy = toY(3);
    if (fireRatio > 0) {
        const glowR = cellW * (1.2 + fireRatio * 3.0);
        const grad = ctx.createRadialGradient(cx, cy, cellW * 0.3, cx, cy, glowR);
        grad.addColorStop(0, `rgba(251, 146, 60, ${0.26 * fireRatio})`);
        grad.addColorStop(0.6, `rgba(245, 158, 11, ${0.10 * fireRatio})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, rect.width, rect.height);
    }
    if (fireRatio < 0.45) {
        const darkAlpha = (1 - fireRatio / 0.45) * 0.55;
        const darkGrad = ctx.createRadialGradient(cx, cy, cellW * 0.7, cx, cy, rect.width * 0.72);
        darkGrad.addColorStop(0, 'rgba(2, 6, 23, 0)');
        darkGrad.addColorStop(1, `rgba(2, 6, 23, ${darkAlpha.toFixed(3)})`);
        ctx.fillStyle = darkGrad;
        ctx.fillRect(0, 0, rect.width, rect.height);
    }

    // 本部ピンチシールドの青い結界リング
    if (nightState.hqInvulnTimer > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, cellW * 0.65, 0, Math.PI * 2);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.fill();
    }

    // 2. フレアバースト衝撃波
    nightState.flareWaves.forEach(fw => {
        const alpha = Math.max(0, fw.life / fw.maxLife);
        ctx.beginPath();
        ctx.arc(toX(fw.c), toY(fw.r), fw.radius * cellW, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(253, 224, 71, ${alpha})`;
        ctx.lineWidth = 6 * alpha + 2;
        ctx.stroke();
        ctx.fillStyle = `rgba(251, 191, 36, ${alpha * 0.2})`;
        ctx.fill();
    });

    // 3. 弾丸・レーザー描画
    nightState.projectiles.forEach(p => {
        const fx = toX(p.fc);
        const fy = toY(p.fr);
        const tx = toX(p.tc);
        const ty = toY(p.tr);
        if (p.style === 'laser') {
            ctx.beginPath();
            ctx.moveTo(fx, fy);
            ctx.lineTo(tx, ty);
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        } else {
            const x = fx + (tx - fx) * p.progress;
            const y = fy + (ty - fy) * p.progress;
            ctx.beginPath();
            ctx.arc(x, y, 5.5, 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }
    });

    // 4. モンスター描画
    const wobble = Math.sin(performance.now() * 0.012) * 2.2;
    nightState.enemies.forEach(e => {
        const x = toX(e.c);
        const y = toY(e.r) + (nightState.freezeTimer > 0 ? 0 : wobble);
        const rad = e.radius * cellW;

        // 影＆オーラ
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fillStyle = e.isBoss ? 'rgba(220, 38, 38, 0.45)' : 'rgba(15, 23, 42, 0.72)';
        ctx.fill();
        ctx.lineWidth = e.isBoss ? 2.5 : 1.5;
        ctx.strokeStyle = nightState.freezeTimer > 0
            ? '#fde047'
            : (e.slowTimer > 0 ? '#38bdf8' : e.color);
        ctx.stroke();

        // モンスター絵文字
        ctx.font = `${Math.round(rad * 1.45)}px "BIZ UDPGothic", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(e.emoji, x, y + 1);

        // 敵ミニHPバー
        const barW = Math.max(22, rad * 2.1);
        const barH = e.isBoss ? 5 : 4;
        const bx = x - barW / 2;
        const by = y - rad - 7;
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(bx, by, barW, barH);
        const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
        ctx.fillStyle = e.isBoss ? '#f59e0b' : (ratio > 0.4 ? '#ef4444' : '#fca5a5');
        ctx.fillRect(bx, by, barW * ratio, barH);
    });

    // 5. パーティクル
    nightState.particles.forEach(pt => {
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(toX(pt.c), toY(pt.r), 3, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.fill();
    });
    ctx.globalAlpha = 1;

    // 6. ダメージポップアップ
    ctx.font = '900 12px "BIZ UDPGothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    nightState.popups.forEach(pop => {
        const alpha = Math.max(0, pop.life / pop.maxLife);
        ctx.globalAlpha = alpha;
        const px = toX(pop.c);
        const py = toY(pop.r);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.strokeText(pop.text, px, py);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, px, py);
    });
    ctx.globalAlpha = 1;
    ctx.restore();
}

// ==========================================
// 夜明け勝利 / 本部陥落（ゲームオーバー）処理
// ==========================================

function completeNightVictory() {
    if (!nightState || !runState || nightState.ended) return;
    nightState.ended = true;
    const summary = { ...nightState };
    nightState.projectiles = [];
    nightState.particles = [];
    nightState.popups = [];
    nightState.flareWaves = [];
    nightState.enemies = [];
    stopNightLoop();
    clearFxCanvas();
    playSE('win');

    const gradeMult = getGradeMultiplier(runState.grade);
    const studyelMult = (typeof window !== 'undefined' && typeof window.StudyelEngine?.getXpMultiplier === 'function')
        ? window.StudyelEngine.getXpMultiplier('')
        : 1.0;

    // フレンド拠点 1夜模擬防衛の場合（自分のactiveRunを一切壊さない！）
    if (runState.isMockFriendRun) {
        const mockXp = Math.round(1200 * gradeMult * (1 + summary.shopExpBonus) * studyelMult);
        finalizeAdventurePlay({ earnedXp: mockXp, isWin: true });
        showResultModal({
            type: 'mock_win',
            day: runState.day,
            kills: summary.kills,
            correct: summary.answeredCorrect,
            totalQ: summary.answeredTotal,
            earnedXp: mockXp
        });
        return;
    }

    // 通常ランの夜明け報酬計算
    const day = runState.day;
    const expGuardMult = 1 + summary.expGuardCount * 0.15;
    const dawnXp = Math.round(350 * (1 + day * 0.08) * gradeMult * (1 + summary.shopExpBonus) * expGuardMult * studyelMult);

    const milestone = BOSS_MILESTONES[day] || null;
    const bonusXp = milestone ? milestone.bonusXp : 0;
    const redPages = milestone ? milestone.redPages : 0;
    const bluePages = milestone ? milestone.bluePages : 0;
    const totalNightXp = dawnXp + bonusXp;

    // H1 修理工房による朝自動修復 + 朝の焚き火温もり回復(+10%)
    let repairPctTotal = 0;
    runState.tiles.forEach(t => {
        if (t.typeId === 'H1' && t.hp > 0) {
            repairPctTotal += BUILDING_DEFS.H1.repairPct[t.lv - 1] || 0.25;
        }
    });
    const clampedRepair = Math.min(0.85, repairPctTotal);
    let repairedCount = 0;
    if (clampedRepair > 0) {
        runState.tiles.forEach(t => {
            if (t.hp < t.maxHp) {
                t.hp = Math.min(t.maxHp, t.hp + Math.ceil(t.maxHp * clampedRepair));
                repairedCount++;
            }
        });
    }
    const hqHealPct = Math.min(0.9, 0.10 + clampedRepair);
    runState.baseHp = Math.min(runState.baseMaxHp, runState.baseHp + Math.ceil(runState.baseMaxHp * hqHealPct));

    // 記録更新＆翌日（Day N+1 朝）へスナップショット保存
    const sc = ensureSurvivalState();
    sc.bestDay = Math.max(sc.bestDay || 0, day);
    sc.totalNightsSurvived = (sc.totalNightsSurvived || 0) + 1;

    runState.day = day + 1;
    runState.phase = 'day';
    runState.ap = MAX_AP;
    runState.dayMiningCombo = 0;
    runState.pendingXp = (runState.pendingXp || 0) + totalNightXp;

    // 次の朝のクリーンデータを保存＆XP/ページ確定
    sc.activeRun = serializeRunForSave(runState);
    finalizeAdventurePlay({
        earnedXp: totalNightXp,
        isWin: true,
        redPages,
        bluePages
    });

    showResultModal({
        type: milestone ? 'boss_dawn' : 'dawn',
        survivedDay: day,
        nextDay: runState.day,
        kills: summary.kills,
        correct: summary.answeredCorrect,
        totalQ: summary.answeredTotal,
        earnedXp: totalNightXp,
        redPages,
        bluePages,
        milestone,
        repairedPct: Math.round(clampedRepair * 100),
        repairedCount
    });
}

function handleNightDefeat() {
    if (!nightState || !runState || nightState.ended) return;
    nightState.ended = true;
    const summary = { ...nightState };
    nightState.projectiles = [];
    nightState.particles = [];
    nightState.popups = [];
    nightState.flareWaves = [];
    nightState.enemies = [];
    stopNightLoop();
    clearFxCanvas();
    playSE('lose');

    const gradeMult = getGradeMultiplier(runState.grade);

    if (runState.isMockFriendRun) {
        const mockXp = Math.round((300 + summary.answeredCorrect * 80) * gradeMult);
        finalizeAdventurePlay({ earnedXp: mockXp, isWin: false });
        showResultModal({
            type: 'mock_lose',
            day: runState.day,
            kills: summary.kills,
            correct: summary.answeredCorrect,
            totalQ: summary.answeredTotal,
            earnedXp: mockXp
        });
        return;
    }

    const survivedDays = Math.max(0, runState.day - 1);
    const sc = ensureSurvivalState();
    sc.bestDay = Math.max(sc.bestDay || 0, survivedDays);
    sc.activeRun = null;

    // 当夜の奮闘精算ボーナスXP（既に夜明けで受け取ったXPに加えて最終精算）
    const finalNightXp = Math.round((summary.answeredCorrect * 120 + summary.kills * 35 + 150) * gradeMult);
    const runCumulativeXp = (runState.pendingXp || 0) + finalNightXp;

    finalizeAdventurePlay({ earnedXp: finalNightXp, isWin: false });

    showResultModal({
        type: 'gameover',
        failedDay: runState.day,
        survivedDays,
        bestDay: sc.bestDay,
        kills: summary.kills,
        correct: summary.answeredCorrect,
        totalQ: summary.answeredTotal,
        earnedXp: finalNightXp,
        runCumulativeXp
    });
}

function showResultModal(info) {
    const body = document.getElementById('cs-result-body');
    const overlay = document.getElementById('cs-result-overlay');
    if (!body || !overlay) return;

    if (info.type === 'dawn' || info.type === 'boss_dawn') {
        const isBoss = info.type === 'boss_dawn';
        body.innerHTML = `
            <div class="cs-result-banner ${isBoss ? 'boss' : 'dawn'}">
                <div style="font-size:1.35rem;">${isBoss ? '🌕 ボス撃破＆夜明け！' : '🌅 夜明けだ！生存成功！'}</div>
                <div style="font-size:0.86rem;margin-top:3px;">Day ${info.survivedDay} を守り抜きました！（自動セーブ完了）</div>
            </div>
            ${info.milestone ? `
                <div class="cs-milestone-box">
                    🏆 節目ボーナス達成！【${escHtml(info.milestone.title)}】<br>
                    +${formatJaNumber(info.milestone.bonusXp)} XP ／ 📕+${info.redPages} 📘+${info.bluePages}
                </div>
            ` : ''}
            <div class="cs-result-grid">
                <div class="cs-result-stat"><div class="cs-result-stat-label">撃破モンスター</div><div class="cs-result-stat-val">${info.kills} 体</div></div>
                <div class="cs-result-stat"><div class="cs-result-stat-label">防衛クイズ正解</div><div class="cs-result-stat-val">${info.correct} / ${info.totalQ}</div></div>
                <div class="cs-result-stat"><div class="cs-result-stat-label">今回獲得XP</div><div class="cs-result-stat-val" style="color:#d97706;">+${formatJaNumber(info.earnedXp)}</div></div>
                <div class="cs-result-stat"><div class="cs-result-stat-label">朝の自動修復</div><div class="cs-result-stat-val">${info.repairedPct > 0 ? `⛲+${info.repairedPct}%` : '🔥本部+10%'}</div></div>
            </div>
            <button type="button" id="cs-res-next-day" class="menu-btn btn-green btn-full-w mt-10">☀️ Day ${info.nextDay} の朝へすすむ</button>
            <button type="button" id="cs-res-save-exit" class="menu-btn btn-blue btn-full-w mt-10">💾 セーブしてタイトルへ戻る</button>
        `;
        document.getElementById('cs-res-next-day')?.addEventListener('click', () => {
            overlay.classList.add('hidden');
            stopNightLoop();
            nightState = null;
            applyPhaseTheme('day', false, false);
            clearFxCanvas();
            renderHeaderAndSubbar();
            renderBoardGrid();
            renderBottomControls();
            playSE('start');
            showBoardToast(`☀️ Day ${runState.day} の朝！行動力が全回復しました！`, 2600);
        });
        document.getElementById('cs-res-save-exit')?.addEventListener('click', () => {
            overlay.classList.add('hidden');
            nightState = null;
            saveAndExitToTitle();
        });
    } else if (info.type === 'gameover') {
        body.innerHTML = `
            <div class="cs-result-banner gameover">
                <div style="font-size:1.3rem;">💀 本部が破壊されました…</div>
                <div style="font-size:0.86rem;margin-top:3px;">Day ${info.failedDay} の夜で力尽きました（生存 ${info.survivedDays} 夜）</div>
            </div>
            <div class="cs-result-grid">
                <div class="cs-result-stat"><div class="cs-result-stat-label">今回の生存日数</div><div class="cs-result-stat-val">Day ${info.survivedDays}</div></div>
                <div class="cs-result-stat"><div class="cs-result-stat-label">最高生存記録</div><div class="cs-result-stat-val" style="color:#059669;">Day ${info.bestDay}</div></div>
                <div class="cs-result-stat"><div class="cs-result-stat-label">最終夜 精算XP</div><div class="cs-result-stat-val" style="color:#d97706;">+${formatJaNumber(info.earnedXp)}</div></div>
                <div class="cs-result-stat"><div class="cs-result-stat-label">この冒険の累計XP</div><div class="cs-result-stat-val">${formatJaNumber(info.runCumulativeXp)}</div></div>
            </div>
            <p class="text-xs text-gray mt-5" style="text-align:center;">※所持キャラや獲得済みXPは一切失われません！</p>
            <button type="button" id="cs-res-retry" class="menu-btn btn-orange btn-full-w mt-10">🔄 もう一度サバイバルに挑戦</button>
            <button type="button" id="cs-res-exit" class="menu-btn btn-gray btn-full-w mt-10">🏠 タイトルへ戻る</button>
        `;
        document.getElementById('cs-res-retry')?.addEventListener('click', () => {
            overlay.classList.add('hidden');
            nightState = null;
            runState = null;
            exitMainScreenToSetup();
        });
        document.getElementById('cs-res-exit')?.addEventListener('click', () => {
            overlay.classList.add('hidden');
            nightState = null;
            runState = null;
            exitMainScreenToTitle();
        });
    } else {
        // 模擬防衛リザルト
        const isWin = info.type === 'mock_win';
        body.innerHTML = `
            <div class="cs-result-banner ${isWin ? 'dawn' : 'gameover'}">
                <div style="font-size:1.3rem;">${isWin ? '🎉 模擬防衛クリア！' : '💥 模擬防衛終了！'}</div>
                <div style="font-size:0.84rem;margin-top:3px;">友達の拠点レイアウト（Day ${info.day} 相当）に挑戦しました！</div>
            </div>
            <div class="cs-result-grid">
                <div class="cs-result-stat"><div class="cs-result-stat-label">撃破モンスター</div><div class="cs-result-stat-val">${info.kills} 体</div></div>
                <div class="cs-result-stat"><div class="cs-result-stat-label">正解数</div><div class="cs-result-stat-val">${info.correct} / ${info.totalQ}</div></div>
                <div class="cs-result-stat" style="grid-column:span 2;"><div class="cs-result-stat-label">模擬戦ボーナスXP</div><div class="cs-result-stat-val" style="color:#d97706;">+${formatJaNumber(info.earnedXp)} XP</div></div>
            </div>
            <button type="button" id="cs-res-mock-done" class="menu-btn btn-blue btn-full-w mt-10">🏠 タイトルへ戻る</button>
        `;
        document.getElementById('cs-res-mock-done')?.addEventListener('click', () => {
            overlay.classList.add('hidden');
            nightState = null;
            runState = null;
            exitMainScreenToTitle();
        });
    }

    overlay.classList.remove('hidden');
}

// ==========================================
// 離脱・中断セーブ処理
// ==========================================

async function handleHeaderExitClick() {
    if (!runState) {
        exitMainScreenToTitle();
        return;
    }
    if (runState.phase === 'night') {
        const wasPaused = Boolean(nightState?.isPaused);
        if (nightState && !nightState.ended) {
            nightState.isPaused = true;
        }
        const msg = runState.isMockFriendRun
            ? '模擬防衛を中断してタイトルへ戻りますか？'
            : `夜フェーズを中断しますか？\n（Day ${runState.day} の夜開始前の状態が保持されます）`;
        const ok = await showConfirm(msg);
        if (!ok) {
            if (nightState && !nightState.ended && !wasPaused) {
                nightState.isPaused = false;
                nightState.lastTs = performance.now();
            }
            return;
        }
        stopNightLoop();
        clearFxCanvas();
        nightState = null;
        runState = null;
        exitMainScreenToTitle();
        return;
    }
    saveAndExitToTitle();
}

function saveAndExitToTitle() {
    stopMiningTimer();
    stopNightLoop();
    clearFxCanvas();
    if (runState && !runState.isMockFriendRun) {
        persistActiveRun(true);
    }
    miningState = null;
    nightState = null;
    runState = null;
    exitMainScreenToTitle();
}

function exitMainScreenToTitle() {
    stopMiningTimer();
    stopNightLoop();
    clearFxCanvas();
    document.getElementById('cs-craft-modal')?.classList.add('hidden');
    document.getElementById('cs-guard-modal')?.classList.add('hidden');
    document.getElementById('cs-quiz-overlay')?.classList.add('hidden');
    document.getElementById('cs-result-overlay')?.classList.add('hidden');
    document.getElementById('cs-screen')?.classList.add('hidden');
    document.getElementById('title-screen')?.classList.remove('hidden');
    if (typeof window !== 'undefined' && typeof window.updateTitleInfo === 'function') {
        window.updateTitleInfo();
    }
    if (typeof updateCategoryBadges === 'function') updateCategoryBadges();
}

function exitMainScreenToSetup() {
    exitMainScreenToTitle();
    openCraftSurvivalSetup();
}

// ==========================================
// QR 設計図共有 ＆ フレンド拠点見学・応援・1夜模擬防衛
// ==========================================

function openCraftQrShare(initialTab = 'send') {
    const payload = encodeBlueprintPayload();
    openQrShareModal({
        mode: 'craft',
        title: '🏕️ 拠点設計図をQR共有',
        subtitle: '自分の7×7要塞をQRでシェア！友達のQRを読むと見学・応援・1夜模擬防衛ができるよ！',
        payloadData: payload,
        initialTab,
        onScanned: (decoded) => openFriendBaseOverlay(decoded)
    });
}

function openFriendBaseOverlay(decoded) {
    ensureDomMounted();
    closeAllCategoryModals();
    document.getElementById('cs-setup-overlay')?.classList.add('hidden');

    const bp = decodeBlueprintPayload(decoded);
    viewingFriendBlueprint = bp;

    const body = document.getElementById('cs-friend-body');
    if (!body) return;

    const sc = ensureSurvivalState();
    const alreadyCheered = sc.cheeredStamps.includes(bp.fingerprint);
    const guardCount = Object.keys(bp.guards).length;

    let miniGridHtml = '<div class="cs-friend-mini-grid">';
    for (let idx = 0; idx < TOTAL_TILES; idx++) {
        if (idx === HQ_INDEX) {
            miniGridHtml += `<div class="cs-friend-mini-cell hq" title="本部">🔥</div>`;
            continue;
        }
        const t = bp.tiles.get(idx);
        if (!t) {
            miniGridHtml += `<div class="cs-friend-mini-cell"></div>`;
        } else {
            const def = BUILDING_DEFS[t.typeId];
            miniGridHtml += `<div class="cs-friend-mini-cell built" title="${escHtml(def.name)} Lv.${t.lv}">${def.emoji}<span class="cs-friend-mini-lv">${t.lv}</span></div>`;
        }
    }
    miniGridHtml += '</div>';

    let guardChips = '';
    const guardKeys = Object.keys(bp.guards);
    if (guardKeys.length > 0) {
        guardChips = '<div class="text-xs text-gray mt-5" style="text-align:center;">🗼 配置見張りキャラ: ' +
            guardKeys.map(k => {
                const prof = bp.guardProfiles[k];
                const m = getCharaMaster(prof.charId);
                return `${getAttrEmoji(prof.attr)}${escHtml(m?.name || `ID:${prof.charId}`)}(Lv.${prof.lv})`;
            }).join(' ／ ') +
            '</div>';
    }

    body.innerHTML = `
        <div class="cs-friend-profile">
            <div style="width:56px;height:56px;flex-shrink:0;">${generateAvatarSvg(bp.avatar, 56)}</div>
            <div style="flex:1;min-width:0;">
                <div style="font-weight:900;font-size:0.92rem;">フレンドの要塞（Day ${bp.day}）</div>
                <div class="text-xs text-gray">「${escHtml(bp.msg)}」</div>
                <div class="text-xs" style="color:#059669;font-weight:800;margin-top:2px;">❤️ 本部HP ${bp.baseMaxHp} ／ 設備 ${bp.tiles.size}個 ／ 見張り ${guardCount}体</div>
            </div>
        </div>
        ${miniGridHtml}
        ${guardChips}
        <button type="button" id="cs-friend-cheer-btn" class="menu-btn ${alreadyCheered ? 'btn-gray' : 'btn-orange'} btn-full-w mt-10" ${alreadyCheered ? 'disabled' : ''}>
            ${alreadyCheered ? '✅ 応援スタンプ送信済み！' : '📣 応援スタンプを送る（全資源+2 GET!）'}
        </button>
        <div class="adv-form-row mt-10">
            <label for="cs-friend-grade-select">📘 模擬防衛の学年</label>
            <select id="cs-friend-grade-select" class="adv-select"></select>
        </div>
        <button type="button" id="cs-friend-mock-btn" class="menu-btn btn-purple btn-full-w mt-10">⚔️ この拠点レイアウトで1夜模擬防衛！</button>
    `;

    populateGradeSelect(document.getElementById('cs-friend-grade-select'), '');
    document.getElementById('cs-friend-cheer-btn')?.addEventListener('click', handleCheerFriendBase);
    document.getElementById('cs-friend-mock-btn')?.addEventListener('click', startFriendMockDefense);

    document.getElementById('cs-friend-overlay')?.classList.remove('hidden');
    playSE('win');
}

function handleCheerFriendBase() {
    if (!viewingFriendBlueprint) return;
    const fp = String(viewingFriendBlueprint.fingerprint || '');
    const sc = ensureSurvivalState();
    if (!fp || sc.cheeredStamps.includes(fp)) return;
    sc.cheeredStamps.push(fp);
    if (sc.cheeredStamps.length > 30) {
        sc.cheeredStamps = sc.cheeredStamps.slice(-30);
    }

    let msg = '';
    if (runState && !runState.isMockFriendRun) {
        addRes(runState.res, { w: 2, s: 2, m: 2 });
        persistActiveRun(false);
        renderHeaderAndSubbar();
        saveGame();
        if (typeof window !== 'undefined' && window.cloudSync?.requestSync) {
            window.cloudSync.requestSync();
        }
        msg = '📣 応援スタンプを送信しました！\n冒険中の拠点に 🪵+2 🪨+2 💎+2 を獲得！';
    } else if (sc.activeRun) {
        sc.activeRun.res.w = (sc.activeRun.res.w || 0) + 2;
        sc.activeRun.res.s = (sc.activeRun.res.s || 0) + 2;
        sc.activeRun.res.m = (sc.activeRun.res.m || 0) + 2;
        saveGame();
        if (typeof window !== 'undefined' && window.cloudSync?.requestSync) {
            window.cloudSync.requestSync();
        }
        msg = `📣 応援スタンプを送信しました！\nセーブ中の拠点（Day ${sc.activeRun.day}）に 🪵+2 🪨+2 💎+2 を獲得！`;
    } else {
        sc.pendingCheerBonus.w = Math.min(20, (Number(sc.pendingCheerBonus.w) || 0) + 2);
        sc.pendingCheerBonus.s = Math.min(20, (Number(sc.pendingCheerBonus.s) || 0) + 2);
        sc.pendingCheerBonus.m = Math.min(20, (Number(sc.pendingCheerBonus.m) || 0) + 2);
        finalizeAdventurePlay({ earnedXp: 300, isWin: false });
        msg = '📣 応援スタンプを送信しました！\n次回の新規開始時に 🪵+2 🪨+2 💎+2（＆応援ボーナス +300 XP）を獲得！';
    }

    playSE('win');
    const btn = document.getElementById('cs-friend-cheer-btn');
    if (btn) {
        btn.disabled = true;
        btn.classList.remove('btn-orange');
        btn.classList.add('btn-gray');
        btn.textContent = '✅ 応援スタンプ送信済み！';
    }
    showAlert(msg);
}

function startFriendMockDefense() {
    if (!viewingFriendBlueprint) return;
    const gradeSel = document.getElementById('cs-friend-grade-select');
    const grade = gradeSel?.value || '';
    if (!grade) {
        showAlert('もんだいの 学年を 選んでね！');
        gradeSel?.focus();
        return;
    }
    if (runState && !runState.isMockFriendRun) {
        persistActiveRun(false);
    }
    stopMiningTimer();
    stopNightLoop();
    clearFxCanvas();

    const bp = viewingFriendBlueprint;
    const mockTiles = new Map();
    bp.tiles.forEach((t, idx) => {
        mockTiles.set(idx, { ...t });
    });

    try { localStorage.setItem('sq_last_adv_grade', grade); } catch (e) {}
    runState = {
        day: Math.max(1, Math.min(15, bp.day || 5)),
        phase: 'day',
        ap: 0,
        grade,
        subject: 'ALL',
        unit: 'ALL',
        baseHp: bp.baseMaxHp,
        baseMaxHp: bp.baseMaxHp,
        res: { w: 0, s: 0, m: 0 },
        tiles: mockTiles,
        guards: { ...bp.guards },
        pendingXp: 0,
        dayMiningCombo: 0,
        isMockFriendRun: true,
        friendMeta: {
            avatar: bp.avatar,
            guardProfiles: bp.guardProfiles
        }
    };

    closeFriendOverlay();
    openMainScreen('day');
    startNightPhase();
}

function closeFriendOverlay() {
    document.getElementById('cs-friend-overlay')?.classList.add('hidden');
}

// ==========================================
// 名前空間エクスポート
// ==========================================

export const CraftSurvivalEngine = {
    init: initCraftSurvivalEngine,
    initCraftSurvivalEngine,
    openCraftSurvivalSetup,
    closeCraftSurvivalSetup,
    openCraftQrShare,
    openFriendBaseOverlay,
    BUILDING_DEFS,
    BOSS_MILESTONES
};
