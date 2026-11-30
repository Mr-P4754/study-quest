// ==========================================
// js/defense-engine.js
// Phase 2: 『スタディ・ディフェンス（文房具大戦争）』エンジン
// ==========================================

import {
    gameState,
    runtimeState,
    LV_BONUS_RATE,
    saveGame,
    getDefaultDefenseState,
    normalizeDefenseState
} from './state.js?v=12.1.0';

import {
    playSE,
    playBGM,
    stopBGM,
    getDisplayName,
    getGradeMultiplier,
    toggleMute
} from './utils.js?v=12.1.0';

import {
    closeAllCategoryModals,
    returnToCurrentCategory,
    showAlert,
    showConfirm,
    GuideModule
} from './ui-manager.js?v=12.1.0';

import {
    ADVENTURE_RARITY_COST,
    ADVENTURE_RARITY_MULT,
    loadQuestionPool,
    pickNextQuestion,
    recordAnswerResult,
    finalizeAdventurePlay,
    populateGradeSelect,
    populateSubjectSelect,
    populateUnitSelect,
    getCharaMaster,
    getCharaInv,
    getCharaRarity,
    getCharaCost,
    getCharaSkillsList,
    getAttrEmoji,
    getAttrNameJa,
    getEffectiveCharaPower,
    getCharaHeldItemData,
    getAttrAffinity,
    getShopPermBonus,
    getOwnedCharaEntries,
    renderCharaVisualHtml,
    loadCharaCanvasImage,
    formatJaNumber
} from './quiz-adapter.js?v=12.1.0';

import {
    packAvatarCode,
    unpackAvatarCode,
    registerShareHandler,
    openQrShareModal
} from './qr-share-core.js?v=12.1.0';

import { generateAvatarSvg } from './avatar-engine.js?v=12.1.0';
import { showCutIn, showSkillCutIn } from './battle-core.js?v=12.1.0';
import {
    openAdventureTutorial,
    maybeShowFirstTimeTutorial,
    startAdventureSpotlightTour,
    maybeRunFirstTimeSpotlight
} from './adventure-tutorial.js?v=12.1.0';

// ==========================================
// 定数・ロール・キャノン・ステージ定義
// ==========================================

const WORLD_W = 1000;
const WORLD_H = 260;
const PLAYER_CASTLE_X = 70;
const ENEMY_CASTLE_X = 930;
const GROUND_Y = 212;
const MAX_ALLIES = 15;
const MAX_ENEMIES = 20;
const MAX_EN = 100;
const MAX_SP = 3;
const EN_REGEN_PER_SEC = 1.5;
const BASE_QUIZ_TIME = 12;

const ROLE_DEFS = {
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

const CANNON_DEFS = {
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

const STAGES = [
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

const ENDLESS_STAGE_META = {
    id: 'endless',
    name: 'エンドレス防衛',
    shortName: 'エンドレス',
    stagePower: 1.35,
    castleHp: 600,
    spawnInterval: 4.4,
    theme: { skyTop: '#0f172a', skyBot: '#6d28d9', hillFar: '#312e81', hillNear: '#1e1b4b', groundTop: '#4c1d95', groundBot: '#0f172a', castle: '#581c87', deco: 'endless' }
};

const FRIEND_STAGE_META = {
    id: 'friend',
    name: 'フレンド軍団迎撃',
    shortName: 'QR対戦',
    stagePower: 1.60,
    castleHp: 1450,
    spawnInterval: 4.1,
    drops: { red: 2, blue: 2 },
    theme: { skyTop: '#064e3b', skyBot: '#38bdf8', hillFar: '#047857', hillNear: '#065f46', groundTop: '#10b981', groundBot: '#064e3b', castle: '#0f766e', deco: 'friend' }
};

// ==========================================
// モジュール内部状態
// ==========================================

let _initialized = false;
let _domMounted = false;
let _selectedStage = 1; // 1..10 | 'endless' | 'friend'
let _friendChallenge = null; // { units: [{charId, rarity, level}], avatar, msg }
let _deckDraft = [null, null, null, null, null, null];
let _deckSelectedSlot = 0;
let _deckFilterAttr = 'ALL_FILTER';

const _charaImgMap = new Map();
const _avatarImgCache = new Map();

let battle = null;

// ==========================================
// ヘルパー関数（安全化・デッキ・属性・画像）
// ==========================================

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function ensureDefenseState() {
    if (!gameState.defense || typeof gameState.defense !== 'object') {
        gameState.defense = getDefaultDefenseState();
    } else {
        gameState.defense = normalizeDefenseState(gameState.defense);
    }
    return gameState.defense;
}

/**
 * キャラのディフェンス用主ロールを判定（ALL > ATK > TIME > EXP、ボス・スタディエルはALL）
 */
function resolveDefensePrimaryRole(charId, masterOverride = null, skillsOverride = null) {
    const master = masterOverride || getCharaMaster(charId);
    const idStr = String(charId || '');
    const isStudyel = Boolean(master?.isStudyel || master?.category === 'studyel' || idStr.startsWith('studyel_'));
    const isBoss = Boolean(master?.category === 'boss' || idStr.startsWith('boss_'));
    if (isStudyel || isBoss) return 'ALL';
    const skills = skillsOverride || getCharaSkillsList(charId, master);
    if (skills.includes('ALL') || skills.length >= 3) return 'ALL';
    if (skills.includes('ATK')) return 'ATK';
    if (skills.includes('TIME')) return 'TIME';
    if (skills.includes('EXP')) return 'EXP';
    return 'ATK';
}

/**
 * リーダーキャラの拠点キャノン属性を判定
 */
function getLeaderCannonAttr(deckArr) {
    const firstId = (Array.isArray(deckArr) ? deckArr : []).find(Boolean) || '1';
    return resolveDefensePrimaryRole(firstId);
}

/**
 * 所持チェック・重複排除・初回プリセット込みのデッキサニタイズ
 */
function sanitizeDefenseDeck(allowInitialAutoPreset = false) {
    const defState = ensureDefenseState();
    const invMap = gameState.charaInventory || {};
    const seen = new Set();
    const clean = Array.from({ length: 6 }, (_, i) => {
        const id = defState.deck?.[i];
        if (!id) return null;
        const idStr = String(id);
        if (seen.has(idStr)) return null;
        const inv = invMap[idStr];
        if (!inv || (Number(inv.level) || 0) < 1) return null;
        seen.add(idStr);
        return idStr;
    });

    // 初回起動時（未編集かつ1体以下しか入っておらず他に所持キャラがいる場合）上位最大6体をコスト昇順プリセット
    let editedFlag = false;
    try { editedFlag = localStorage.getItem('sq_defense_deck_edited') === '1'; } catch (e) {}
    const owned = getOwnedCharaEntries();

    if (allowInitialAutoPreset && !editedFlag && defState.totalWins === 0 && clean.filter(Boolean).length <= 1 && owned.length > 1) {
        const topSix = owned.slice(0, 6).sort((a, b) => a.cost - b.cost || b.power - a.power);
        for (let i = 0; i < 6; i++) {
            clean[i] = topSix[i] ? topSix[i].id : null;
        }
    }

    // 全空なら初期キャラ（所持先頭または '1'）を必ず補完
    if (!clean.some(Boolean)) {
        if (owned.length > 0) {
            clean[0] = owned[0].id;
        } else {
            clean[0] = (gameState.equipped && invMap[gameState.equipped]) ? String(gameState.equipped) : '1';
        }
    }

    defState.deck = clean;
    return clean;
}

/**
 * おすすめ自動編成（所持1体〜6体以上に完全対応・コストバランス＋3属性＋リーダー最適化）
 */
function computeRecommendedDeck() {
    const owned = getOwnedCharaEntries();
    if (owned.length === 0) {
        return ['1', null, null, null, null, null];
    }

    const withRole = owned.map(entry => ({
        ...entry,
        role: resolveDefensePrimaryRole(entry.id, entry.master, entry.skills),
        heldItem: getCharaHeldItemData(entry.id)
    }));

    const picked = [];
    const usedIds = new Set();
    const addPick = (entry) => {
        if (!entry || usedIds.has(entry.id) || picked.length >= 6) return false;
        usedIds.add(entry.id);
        picked.push(entry);
        return true;
    };

    if (withRole.length <= 6) {
        withRole.forEach(addPick);
    } else {
        // 1. 低コスト壁役（N/R）を最大2体確保（コストバランス重視）
        const cheapWalls = withRole
            .filter(e => e.cost <= 3)
            .sort((a, b) => a.cost - b.cost || b.power - a.power);
        if (cheapWalls[0]) addPick(cheapWalls[0]);
        if (cheapWalls[1] && cheapWalls[1].role !== cheapWalls[0].role) {
            addPick(cheapWalls[1]);
        } else if (cheapWalls[1]) {
            addPick(cheapWalls[1]);
        }

        // 2. 3属性（ATK / TIME / EXP）と ALL をバランスよく確保
        ['ATK', 'TIME', 'EXP', 'ALL'].forEach(targetRole => {
            if (picked.some(p => p.role === targetRole)) return;
            const best = withRole
                .filter(e => !usedIds.has(e.id) && e.role === targetRole)
                .sort((a, b) => b.power - a.power)[0];
            if (best) addPick(best);
        });

        // 3. 残り枠を総合パワー上位（またはPINCH_SHIELD持ち）で補充
        const pinchHolder = withRole.find(e => !usedIds.has(e.id) && e.heldItem?.special === 'PINCH_SHIELD');
        if (pinchHolder && picked.length < 6) addPick(pinchHolder);

        const remaining = withRole
            .filter(e => !usedIds.has(e.id))
            .sort((a, b) => b.power - a.power);
        for (const e of remaining) {
            if (picked.length >= 6) break;
            addPick(e);
        }
    }

    // リーダー選定（Slot 0）：INIT_SP_1持ち優先、なければ最高パワー
    let leaderIdx = picked.findIndex(e => e.heldItem?.special === 'INIT_SP_1');
    if (leaderIdx < 0) {
        leaderIdx = 0;
        for (let i = 1; i < picked.length; i++) {
            if (picked[i].power > picked[leaderIdx].power) leaderIdx = i;
        }
    }
    const leader = picked.splice(leaderIdx, 1)[0];
    // 残りはENコスト昇順（低コスト壁が左側に並び押しやすい）
    picked.sort((a, b) => a.cost - b.cost || b.power - a.power);
    const ordered = [leader, ...picked];

    return Array.from({ length: 6 }, (_, i) => ordered[i] ? ordered[i].id : null);
}

/**
 * アバターSVGをCanvas描画用Imageへ変換してキャッシュ
 */
function loadAvatarCanvasImage(avatarObj) {
    const key = JSON.stringify(avatarObj || gameState.avatar || {});
    if (_avatarImgCache.has(key)) return Promise.resolve(_avatarImgCache.get(key));
    return new Promise((resolve) => {
        try {
            const svg = generateAvatarSvg(avatarObj || gameState.avatar || {}, 96).trim();
            const img = new Image();
            img.onload = () => {
                _avatarImgCache.set(key, img);
                resolve(img);
            };
            img.onerror = () => {
                _avatarImgCache.set(key, null);
                resolve(null);
            };
            img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        } catch (e) {
            resolve(null);
        }
    });
}

function preloadCharaImageForCanvas(charId, masterOverride = null) {
    const idStr = String(charId || '');
    if (!idStr || _charaImgMap.has(idStr)) return Promise.resolve(_charaImgMap.get(idStr) || null);
    const master = masterOverride || getCharaMaster(idStr);
    if (!master) return Promise.resolve(null);
    return loadCharaCanvasImage(master).then(img => {
        _charaImgMap.set(idStr, img);
        return img;
    }).catch(() => null);
}

/**
 * 味方スロット用ユニット設計図を構築
 */
function buildAllySlotSpec(charId, shopBonus) {
    const master = getCharaMaster(charId) || { id: String(charId), name: '文房具戦士', rarity: 'N', type: 'ATK', value: 1.05 };
    const inv = getCharaInv(charId) || { level: 1, count: 1 };
    const rarity = getCharaRarity(charId, master);
    const skills = getCharaSkillsList(charId, master);
    const primaryRole = resolveDefensePrimaryRole(charId, master, skills);
    const roleDef = ROLE_DEFS[primaryRole] || ROLE_DEFS.ATK;
    const isStudyel = Boolean(master.isStudyel || master.category === 'studyel' || String(charId).startsWith('studyel_'));

    const power = getEffectiveCharaPower(charId);
    const enCost = (ADVENTURE_RARITY_COST[rarity] || 2) * 10;
    const heldItem = getCharaHeldItemData(charId);

    // 持ち物による基本補正（ATK/ALLなら攻撃微増）
    let heldAtkMult = 1.0;
    if (heldItem && (heldItem.type === 'ATK' || heldItem.type === 'ALL')) {
        heldAtkMult += Math.max(0, (Number(heldItem.value) || 1.0) - 1.0) * 0.5;
    }

    const atkBonusMult = (1.0 + (shopBonus.atk || 0)) * heldAtkMult;
    const maxHp = Math.round(roleDef.hpMult * power);
    const atk = Math.round(roleDef.atkMult * power * atkBonusMult);

    return {
        charId: String(charId),
        master,
        displayName: getDisplayName(master, inv, false),
        rarity,
        level: Math.max(1, Number(inv.level) || 1),
        skills,
        primaryRole,
        roleDef,
        power,
        enCost,
        maxHp,
        atk,
        range: isStudyel ? 135 : roleDef.range,
        speed: roleDef.speed,
        atkInterval: roleDef.atkInterval,
        baseCd: roleDef.cd,
        cdLeft: 0,
        cdMax: roleDef.cd,
        radius: isStudyel ? 22 : (rarity === 'UR' ? 23 : rarity === 'SSR' ? 21 : rarity === 'SR' ? 20 : 19),
        isStudyel,
        heldItem,
        // 複数属性キャラは第2属性の特殊効果も継承
        hasCrit: skills.includes('ATK'),
        hasSlow: skills.includes('TIME'),
        hasAoe: skills.includes('EXP'),
        hasKillEn: skills.includes('EXP'),
        hasCleave: primaryRole === 'ALL',
        hasAtkAura: primaryRole === 'ALL'
    };
}

// ==========================================
// 遅延DOMマウント（#adventure-modes-root）
// ==========================================

function ensureDomMounted() {
    if (_domMounted) return;
    _domMounted = true;
    const root = document.getElementById('adventure-modes-root') || document.body;

    // 1. セットアップモーダル (#td-setup-overlay, overlay-z250)
    if (!document.getElementById('td-setup-overlay')) {
        const el = document.createElement('div');
        el.id = 'td-setup-overlay';
        el.className = 'overlay overlay-z250 hidden';
        el.innerHTML = `
            <div class="modal modal-w500 td-setup-modal">
                <div class="modal-header-row-sm">
                    <h2 class="m-0 text-blue">🏰 キャッスルクエスト</h2>
                    <div class="td-header-actions">
                        <button type="button" id="td-setup-guide-btn" class="adv-tut-trigger-pill" title="あそびかた">🎓 あそびかた</button>
                        <button type="button" id="td-setup-close-x" class="modal-close-icon">✕</button>
                    </div>
                </div>

                <div id="td-setup-stats" class="adv-stat-strip">
                    <span>進行: <b id="td-stat-stage">0/10</b></span>
                    <span>獲得★: <b id="td-stat-stars">0/30</b></span>
                    <span>エンドレス: <b id="td-stat-endless">Wave 0</b></span>
                </div>

                <div id="td-friend-banner" class="adv-friend-banner hidden">
                    <div id="td-friend-avatar" class="td-friend-avatar-wrap"></div>
                    <div class="td-friend-banner-body">
                        <div id="td-friend-title" class="td-friend-banner-title">🤝 フレンド軍団が挑戦状！</div>
                        <div id="td-friend-msg" class="td-friend-banner-msg"></div>
                    </div>
                    <button type="button" id="td-friend-clear-btn" class="td-mini-btn">解除</button>
                </div>

                <div class="td-section-head">
                    <span class="td-section-title">⚔️ 出撃デッキ（最大6体）</span>
                    <div class="td-mini-actions">
                        <button type="button" id="td-quick-auto-btn" class="td-mini-btn auto">✨ 自動編成</button>
                        <button type="button" id="td-open-deck-btn" class="td-mini-btn accent">🛠️ デッキ編成</button>
                    </div>
                </div>
                <div id="td-setup-deck-preview" class="td-deck-preview"></div>
                <div id="td-setup-deck-summary" class="td-deck-summary-line"></div>

                <div class="td-section-head">
                    <span class="td-section-title">🗺️ ステージ選択</span>
                </div>
                <div id="td-stage-grid" class="td-stage-grid"></div>
                <div class="td-special-stages">
                    <button type="button" id="td-stage-endless-btn" class="td-special-stage-btn">♾️ エンドレス防衛</button>
                    <button type="button" id="td-stage-friend-btn" class="td-special-stage-btn friend hidden">🤝 フレンド軍団迎撃</button>
                </div>
                <div id="td-stage-info" class="td-stage-info-card"></div>

                <div class="td-quiz-form-grid">
                    <div class="adv-form-row">
                        <label for="td-grade-select">📚 学年</label>
                        <select id="td-grade-select" class="adv-select"></select>
                    </div>
                    <div class="adv-form-row">
                        <label for="td-subject-select">📖 教科</label>
                        <select id="td-subject-select" class="adv-select"></select>
                    </div>
                    <div class="adv-form-row td-unit-col">
                        <label for="td-unit-select">📝 単元</label>
                        <select id="td-unit-select" class="adv-select"></select>
                    </div>
                </div>

                <button type="button" id="td-start-btn" class="menu-btn btn-green mt-5">⚔️ バトル出撃！</button>
                <div class="adv-btn-row">
                    <button type="button" id="td-qr-share-btn" class="menu-btn btn-blue">📷 QR対戦 / 共有</button>
                    <button type="button" id="td-setup-close-btn" class="menu-btn btn-gray">閉じる</button>
                </div>
            </div>
        `;
        root.appendChild(el);
    }

    // 2. デッキ編成モーダル (#td-deck-overlay, overlay-z300)
    if (!document.getElementById('td-deck-overlay')) {
        const el = document.createElement('div');
        el.id = 'td-deck-overlay';
        el.className = 'overlay overlay-z300 hidden';
        el.innerHTML = `
            <div class="modal modal-w500 td-deck-modal">
                <div class="modal-header-row-sm">
                    <h3 class="m-0 text-blue">🛠️ デッキ編成（最大6体）</h3>
                    <button type="button" id="td-deck-close-x" class="modal-close-icon">✕</button>
                </div>
                <div class="text-xs text-gray mb-5">枠をタップして下のキャラを選ぼう！先頭（👑）が拠点キャノンのリーダーになるよ。</div>

                <div id="td-deck-slots" class="td-deck-slots-grid"></div>
                <div id="td-deck-meta" class="td-deck-meta-bar"></div>

                <div id="td-deck-filters" class="td-filter-row">
                    <button type="button" class="td-filter-btn active" data-filter="ALL_FILTER">すべて</button>
                    <button type="button" class="td-filter-btn" data-filter="ATK">🔥ATK</button>
                    <button type="button" class="td-filter-btn" data-filter="TIME">💧TIME</button>
                    <button type="button" class="td-filter-btn" data-filter="EXP">⚡EXP</button>
                    <button type="button" class="td-filter-btn" data-filter="ALL">✨ALL</button>
                </div>

                <div id="td-deck-pool" class="td-deck-pool"></div>

                <div class="adv-btn-row">
                    <button type="button" id="td-deck-save-btn" class="menu-btn btn-green">💾 保存して戻る</button>
                    <button type="button" id="td-deck-cancel-btn" class="menu-btn btn-gray">もどる</button>
                </div>
            </div>
        `;
        root.appendChild(el);
    }

    // 3. バトルメイン画面 (#td-screen)
    if (!document.getElementById('td-screen')) {
        const el = document.createElement('div');
        el.id = 'td-screen';
        el.className = 'adv-screen td-screen hidden';
        el.innerHTML = `
            <header class="adv-header td-header">
                <span id="td-stage-label" class="td-stage-pill">Stage 1</span>
                <div class="td-castle-bars">
                    <div class="td-castle-hp-group">
                        <div class="td-castle-hp-label">
                            <span>🏰 自城</span>
                            <span id="td-ally-hp-text">800</span>
                        </div>
                        <div class="td-castle-track">
                            <div id="td-ally-castle-bar" class="td-castle-fill ally"></div>
                        </div>
                    </div>
                    <div class="td-castle-hp-group">
                        <div class="td-castle-hp-label">
                            <span id="td-enemy-castle-name">🏯 敵城</span>
                            <span id="td-enemy-hp-text">500</span>
                        </div>
                        <div class="td-castle-track">
                            <div id="td-enemy-castle-bar" class="td-castle-fill enemy"></div>
                        </div>
                    </div>
                </div>
                <button type="button" id="td-pause-btn" class="adv-icon-btn" title="一時停止">⏸</button>
                <button type="button" id="td-battle-guide-btn" class="adv-icon-btn" title="あそびかた">❓</button>
            </header>

            <div id="td-arena-wrap" class="td-arena-wrap">
                <canvas id="td-canvas"></canvas>
                <div class="td-hud-top">
                    <div class="td-hud-left">
                        <div id="td-ally-count-chip" class="td-hud-chip">味方 0/15</div>
                        <div id="td-combo-chip" class="td-hud-chip combo hidden">🔥 0コンボ</div>
                    </div>
                    <div class="td-hud-right">
                        <div class="td-en-hud">
                            <div class="td-en-hud-row">
                                <span>⚡ EN</span>
                                <span id="td-en-text">20 / 100</span>
                            </div>
                            <div class="td-en-track">
                                <div id="td-en-fill" class="td-en-fill"></div>
                            </div>
                        </div>
                        <div id="td-enemy-count-chip" class="td-hud-chip">敵 0/20</div>
                    </div>
                </div>
                <div id="td-status-banner" class="td-status-banner hidden"></div>
            </div>

            <div id="td-deploy-bar" class="td-deploy-bar">
                <button type="button" class="td-slot-btn empty" data-slot="0">空</button>
                <button type="button" class="td-slot-btn empty" data-slot="1">空</button>
                <button type="button" class="td-slot-btn empty" data-slot="2">空</button>
                <button type="button" class="td-slot-btn empty" data-slot="3">空</button>
                <button type="button" class="td-slot-btn empty" data-slot="4">空</button>
                <button type="button" class="td-slot-btn empty" data-slot="5">空</button>
                <button type="button" id="td-cannon-btn" class="adv-sp-btn td-cannon-btn" disabled>
                    <span id="td-cannon-icon" class="td-cannon-icon">🏰</span>
                    <span id="td-cannon-pips" class="td-cannon-pips">
                        <span class="td-sp-pip"></span>
                        <span class="td-sp-pip"></span>
                        <span class="td-sp-pip"></span>
                    </span>
                    <span id="td-cannon-label" class="td-cannon-label">キャノン</span>
                </button>
            </div>

            <section id="td-quiz-panel" class="adv-quiz-panel td-quiz-panel">
                <div class="td-quiz-meta-row">
                    <div class="td-timer-wrap">
                        <div class="adv-timer-track">
                            <div id="td-timer-fill" class="adv-timer-fill"></div>
                        </div>
                        <span id="td-timer-num" class="td-timer-num">12.0s</span>
                    </div>
                    <span id="td-speed-hint" class="td-speed-hint">⚡速答 +30EN</span>
                </div>
                <div id="td-quiz-feedback" class="td-quiz-feedback">クイズに答えてENをためよう！</div>
                <div id="td-question-text" class="adv-q-box is-status-center">問題を読み込み中...</div>
                <div id="td-choices-grid" class="adv-choices-grid">
                    <button type="button" class="adv-choice-btn" data-choice="0" disabled>-</button>
                    <button type="button" class="adv-choice-btn" data-choice="1" disabled>-</button>
                    <button type="button" class="adv-choice-btn" data-choice="2" disabled>-</button>
                    <button type="button" class="adv-choice-btn" data-choice="3" disabled>-</button>
                </div>
            </section>
        `;
        root.appendChild(el);
    }

    // 4. ポーズオーバーレイ (#td-pause-overlay, overlay-z300)
    if (!document.getElementById('td-pause-overlay')) {
        const el = document.createElement('div');
        el.id = 'td-pause-overlay';
        el.className = 'overlay overlay-z300 hidden';
        el.innerHTML = `
            <div class="pause-menu-box">
                <h2 class="m-0">⏸ 一時停止</h2>
                <div id="td-pause-stats" class="td-pause-stats"></div>
                <button type="button" id="td-pause-resume-btn" class="menu-btn btn-green">▶ バトル再開</button>
                <button type="button" id="td-pause-mute-btn" class="menu-btn btn-navy">🔊 音量: ON</button>
                <button type="button" id="td-pause-retry-btn" class="menu-btn btn-orange">🔄 最初からやり直す</button>
                <button type="button" id="td-pause-retreat-btn" class="menu-btn btn-red">🏳️ 撤退する（途中報酬あり）</button>
            </div>
        `;
        root.appendChild(el);
    }

    // 5. リザルトオーバーレイ (#td-result-overlay, overlay-z300)
    if (!document.getElementById('td-result-overlay')) {
        const el = document.createElement('div');
        el.id = 'td-result-overlay';
        el.className = 'overlay overlay-z300 hidden';
        el.innerHTML = `
            <div class="modal modal-w450">
                <h2 id="td-result-title" class="m-0">🎉 VICTORY!</h2>
                <div id="td-result-subtitle" class="text-xs text-gray mt-5"></div>
                <div id="td-result-stars" class="td-result-stars"></div>
                <div id="td-result-criteria" class="td-result-criteria hidden"></div>
                <div id="td-result-grid" class="td-result-grid"></div>
                <div id="td-result-reward" class="td-reward-box"></div>
                <div class="adv-btn-row">
                    <button type="button" id="td-result-next-btn" class="menu-btn btn-green hidden">➡️ 次のステージ</button>
                    <button type="button" id="td-result-retry-btn" class="menu-btn btn-orange">🔄 もう一度</button>
                </div>
                <div class="adv-btn-row">
                    <button type="button" id="td-result-setup-btn" class="menu-btn btn-blue">🏰 ステージ選択</button>
                    <button type="button" id="td-result-title-btn" class="menu-btn btn-gray">🏠 タイトルへ</button>
                </div>
            </div>
        `;
        root.appendChild(el);
    }

    bindStaticDomEvents();
}

function bindStaticDomEvents() {
    // Setup modal
    document.getElementById('td-setup-guide-btn')?.addEventListener('click', () => openGuide());
    document.getElementById('td-setup-close-x')?.addEventListener('click', () => closeDefenseSetup());
    document.getElementById('td-setup-close-btn')?.addEventListener('click', () => closeDefenseSetup());
    document.getElementById('td-open-deck-btn')?.addEventListener('click', () => openDeckEditor());
    document.getElementById('td-quick-auto-btn')?.addEventListener('click', () => quickAutoBuildFromSetup());
    document.getElementById('td-friend-clear-btn')?.addEventListener('click', () => clearFriendChallenge());
    document.getElementById('td-stage-endless-btn')?.addEventListener('click', () => selectStage('endless'));
    document.getElementById('td-stage-friend-btn')?.addEventListener('click', () => selectStage('friend'));
    document.getElementById('td-start-btn')?.addEventListener('click', () => startBattle());
    document.getElementById('td-qr-share-btn')?.addEventListener('click', () => openShareModal());

    // Setup deck preview click -> open deck editor at clicked slot
    document.getElementById('td-setup-deck-preview')?.addEventListener('click', (e) => {
        const slotEl = e.target.closest('[data-preview-slot]');
        const idx = slotEl ? parseInt(slotEl.dataset.previewSlot, 10) : 0;
        openDeckEditor(Number.isFinite(idx) ? idx : 0);
    });

    // Stage grid delegation
    document.getElementById('td-stage-grid')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-stage-id]');
        if (!btn) return;
        const stageId = parseInt(btn.dataset.stageId, 10);
        if (Number.isFinite(stageId)) selectStage(stageId);
    });

    // Quiz selects
    const gradeSel = document.getElementById('td-grade-select');
    const subjSel = document.getElementById('td-subject-select');
    const unitSel = document.getElementById('td-unit-select');
    gradeSel?.addEventListener('change', async () => {
        const g = gradeSel.value || '';
        if (g) { try { localStorage.setItem('sq_last_adv_grade', g); } catch (e) {} }
        await populateSubjectSelect(g, subjSel, true);
        populateUnitSelect(g, subjSel?.value || 'ALL', unitSel, true);
    });
    subjSel?.addEventListener('change', () => {
        populateUnitSelect(gradeSel?.value || '', subjSel.value, unitSel, true);
    });

    // Deck editor modal
    document.getElementById('td-deck-close-x')?.addEventListener('click', () => closeDeckEditor());
    document.getElementById('td-deck-cancel-btn')?.addEventListener('click', () => closeDeckEditor());
    document.getElementById('td-deck-save-btn')?.addEventListener('click', () => saveDeck());

    document.getElementById('td-deck-slots')?.addEventListener('click', (e) => {
        const rmBtn = e.target.closest('[data-remove-slot]');
        if (rmBtn) {
            e.stopPropagation();
            removeDeckSlot(parseInt(rmBtn.dataset.removeSlot, 10));
            return;
        }
        const card = e.target.closest('[data-deck-slot]');
        if (card) selectDeckSlot(parseInt(card.dataset.deckSlot, 10));
    });

    document.getElementById('td-deck-meta')?.addEventListener('click', (e) => {
        if (e.target.closest('#td-deck-auto-btn')) {
            autoBuildDeck();
        }
    });

    document.getElementById('td-deck-filters')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-filter]');
        if (!btn) return;
        _deckFilterAttr = btn.dataset.filter;
        document.querySelectorAll('#td-deck-filters .td-filter-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.filter === _deckFilterAttr);
        });
        renderDeckPool();
    });

    document.getElementById('td-deck-pool')?.addEventListener('click', (e) => {
        const card = e.target.closest('[data-char-id]');
        if (!card) return;
        assignDeckChara(card.dataset.charId);
    });

    // Battle controls
    document.getElementById('td-pause-btn')?.addEventListener('click', () => togglePause());
    document.getElementById('td-battle-guide-btn')?.addEventListener('click', () => {
        playSE('count');
        const wasPlaying = Boolean(battle && battle.phase === 'playing' && !battle.isPaused);
        if (wasPlaying) {
            battle.isPaused = true;
            stopBGM();
        }
        const resumeSilent = () => {
            if (wasPlaying && battle && battle.phase === 'playing') {
                battle.isPaused = false;
                battle.lastTimestamp = performance.now();
                playBGM('battle');
            }
        };
        openAdventureTutorial('defense', {
            allowSpotlight: true,
            onSpotlight: () => startAdventureSpotlightTour('defense', { finalLabel: '▶ バトルにもどる', onFinish: resumeSilent }),
            onTextGuide: () => {
                if (wasPlaying && battle) {
                    battle.isPaused = false;
                    togglePause(true);
                }
            },
            onClose: resumeSilent
        });
    });
    document.getElementById('td-cannon-btn')?.addEventListener('click', () => fireCannon());

    document.getElementById('td-deploy-bar')?.addEventListener('click', (e) => {
        const btn = e.target.closest('.td-slot-btn[data-slot]');
        if (!btn) return;
        const idx = parseInt(btn.dataset.slot, 10);
        if (Number.isFinite(idx)) deploySlot(idx);
    });

    document.getElementById('td-choices-grid')?.addEventListener('click', (e) => {
        const btn = e.target.closest('.adv-choice-btn[data-choice]');
        if (!btn || btn.disabled) return;
        const idx = parseInt(btn.dataset.choice, 10);
        if (Number.isFinite(idx)) handleQuizAnswer(idx, false);
    });

    // Pause controls
    document.getElementById('td-pause-resume-btn')?.addEventListener('click', () => resumeBattle());
    document.getElementById('td-pause-mute-btn')?.addEventListener('click', () => toggleBattleMute());
    document.getElementById('td-pause-retry-btn')?.addEventListener('click', () => retryBattle());
    document.getElementById('td-pause-retreat-btn')?.addEventListener('click', () => retreatBattle());

    // Result controls
    document.getElementById('td-result-next-btn')?.addEventListener('click', () => nextStageFromResult());
    document.getElementById('td-result-retry-btn')?.addEventListener('click', () => retryBattle());
    document.getElementById('td-result-setup-btn')?.addEventListener('click', () => backToSetupFromResult());
    document.getElementById('td-result-title-btn')?.addEventListener('click', () => backToTitle());
}

// ==========================================
// 初期化・グローバルイベント
// ==========================================

export function initDefenseEngine() {
    if (_initialized) return;
    _initialized = true;

    registerShareHandler('td', (decoded) => {
        handleIncomingFriendShare(decoded);
    });

    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
            if (document.hidden && battle && battle.phase === 'playing' && !battle.isPaused) {
                togglePause(true);
            }
        });

        document.addEventListener('keydown', (e) => {
            if (!battle || battle.phase !== 'playing') return;
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (e.key === 'Escape') {
                e.preventDefault();
                togglePause();
                return;
            }
            if (!battle.isPaused && /^[1-6]$/.test(e.key)) {
                deploySlot(parseInt(e.key, 10) - 1);
            }
        });
    }

    if (typeof window !== 'undefined') {
        window.addEventListener('resize', () => {
            if (battle && (battle.phase === 'playing' || battle.phase === 'countdown')) {
                resizeCanvas();
                renderBattleCanvas();
            }
        });
    }
}

function openGuide() {
    playSE('count');
    openAdventureTutorial('defense');
}

// ==========================================
// セットアップ画面ロジック
// ==========================================

export async function openDefenseSetup(options = {}) {
    initDefenseEngine();
    ensureDomMounted();
    closeAllCategoryModals();
    sanitizeDefenseDeck(true);

    const defState = ensureDefenseState();
    const maxUnlocked = Math.min(10, (defState.maxClearedStage || 0) + 1);

    if (options.stage !== undefined) {
        _selectedStage = options.stage;
    } else if (_friendChallenge && options.keepFriend) {
        _selectedStage = 'friend';
    } else if (_selectedStage === 'friend' && !_friendChallenge) {
        _selectedStage = maxUnlocked;
    } else if (typeof _selectedStage === 'number' && _selectedStage > maxUnlocked) {
        _selectedStage = maxUnlocked;
    }

    const overlay = document.getElementById('td-setup-overlay');
    overlay?.classList.remove('hidden');

    renderSetupUI();

    // クイズ出題セレクト初期化（デフォルト未選択「選択してください」）
    const gradeSel = document.getElementById('td-grade-select');
    const subjSel = document.getElementById('td-subject-select');
    const unitSel = document.getElementById('td-unit-select');
    const initGrade = populateGradeSelect(gradeSel, '');
    await populateSubjectSelect(initGrade, subjSel, true);
    populateUnitSelect(initGrade, 'ALL', unitSel, true);

    maybeShowFirstTimeTutorial('defense');
}

export function closeDefenseSetup() {
    document.getElementById('td-setup-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

function renderSetupUI() {
    const defState = ensureDefenseState();
    const deck = sanitizeDefenseDeck(false);

    // 進行スタッツ
    const totalStars = Object.values(defState.stageStars || {}).reduce((s, v) => s + Math.min(3, Math.max(0, Number(v) || 0)), 0);
    const statStage = document.getElementById('td-stat-stage');
    const statStars = document.getElementById('td-stat-stars');
    const statEndless = document.getElementById('td-stat-endless');
    if (statStage) statStage.textContent = `${defState.maxClearedStage || 0}/10`;
    if (statStars) statStars.textContent = `★${totalStars}/30`;
    if (statEndless) statEndless.textContent = `Wave ${defState.endlessBestWave || 0}`;

    // フレンド挑戦バナー
    const fBanner = document.getElementById('td-friend-banner');
    const fStageBtn = document.getElementById('td-stage-friend-btn');
    if (_friendChallenge) {
        fBanner?.classList.remove('hidden');
        fStageBtn?.classList.remove('hidden');
        const avWrap = document.getElementById('td-friend-avatar');
        const fTitle = document.getElementById('td-friend-title');
        const fMsg = document.getElementById('td-friend-msg');
        if (avWrap) avWrap.innerHTML = generateAvatarSvg(_friendChallenge.avatar, 42);
        if (fTitle) fTitle.textContent = `🤝 フレンド軍団（${_friendChallenge.units.length}体編成）`;
        if (fMsg) fMsg.textContent = `「${_friendChallenge.msg || '勝負しよう！'}」`;
    } else {
        fBanner?.classList.add('hidden');
        fStageBtn?.classList.add('hidden');
    }

    // 6枠デッキプレビュー
    const previewEl = document.getElementById('td-setup-deck-preview');
    if (previewEl) {
        previewEl.innerHTML = deck.map((charId, idx) => {
            if (!charId) {
                return `<div class="td-preview-slot empty" data-preview-slot="${idx}">+ 空き</div>`;
            }
            const master = getCharaMaster(charId);
            const role = resolveDefensePrimaryRole(charId, master);
            const costEn = getCharaCost(charId) * 10;
            return `
                <div class="td-preview-slot ${idx === 0 ? 'leader' : ''}" data-preview-slot="${idx}">
                    ${idx === 0 ? '<span class="td-preview-crown">👑</span>' : ''}
                    <span class="td-preview-attr">${getAttrEmoji(role)}</span>
                    ${renderCharaVisualHtml(master, 32)}
                    <span class="td-preview-cost">${costEn}EN</span>
                </div>
            `;
        }).join('');
    }

    // デッキサマリー（キャノン・持ち物）
    const summaryEl = document.getElementById('td-setup-deck-summary');
    if (summaryEl) {
        const leaderAttr = getLeaderCannonAttr(deck);
        const cannon = CANNON_DEFS[leaderAttr] || CANNON_DEFS.ATK;
        const leaderId = deck.find(Boolean);
        const hasInitSp = leaderId && getCharaHeldItemData(leaderId)?.special === 'INIT_SP_1';
        const hasPinch = deck.some(id => id && getCharaHeldItemData(id)?.special === 'PINCH_SHIELD');
        const perks = [];
        if (hasInitSp) perks.push('⚡開幕SP+1&EN+30');
        if (hasPinch) perks.push('🛡️瀕死シールド');
        summaryEl.innerHTML = `
            <span>🏰 キャノン: <b>${cannon.emoji} ${cannon.name}</b></span>
            <span>${perks.length > 0 ? perks.join(' / ') : `出撃枠: ${deck.filter(Boolean).length}/6体`}</span>
        `;
    }

    // ステージ1〜10グリッド
    const maxUnlocked = Math.min(10, (defState.maxClearedStage || 0) + 1);
    const gridEl = document.getElementById('td-stage-grid');
    if (gridEl) {
        gridEl.innerHTML = STAGES.map(st => {
            const unlocked = st.id <= maxUnlocked;
            const stars = Math.min(3, Math.max(0, Number(defState.stageStars?.[String(st.id)]) || 0));
            const cleared = stars > 0;
            const active = _selectedStage === st.id;
            const starHtml = unlocked
                ? [1, 2, 3].map(n => `<span class="${n <= stars ? '' : 'empty-star'}">★</span>`).join('')
                : '🔒';
            return `
                <button type="button"
                    class="td-stage-btn ${active ? 'active' : ''} ${cleared ? 'cleared' : ''} ${unlocked ? '' : 'locked'}"
                    data-stage-id="${st.id}"
                    ${unlocked ? '' : 'disabled'}>
                    <span class="td-stage-num">ST.${st.id}</span>
                    <span style="font-size:0.62rem;font-weight:700;line-height:1.1;">${escapeHtml(st.shortName)}</span>
                    <span class="td-stage-stars">${starHtml}</span>
                </button>
            `;
        }).join('');
    }

    // 特別ステージボタン状態
    document.getElementById('td-stage-endless-btn')?.classList.toggle('active', _selectedStage === 'endless');
    document.getElementById('td-stage-friend-btn')?.classList.toggle('active', _selectedStage === 'friend');

    // 選択中ステージ情報
    renderSelectedStageInfo();
}

function renderSelectedStageInfo() {
    const infoEl = document.getElementById('td-stage-info');
    if (!infoEl) return;
    const defState = ensureDefenseState();

    if (_selectedStage === 'endless') {
        infoEl.innerHTML = `
            <div class="td-stage-info-head">
                <span>♾️ エンドレス防衛（スコアアタック）</span>
                <span class="td-stage-badge">最高 Wave ${defState.endlessBestWave || 0}</span>
            </div>
            <div>次々押し寄せる文房具軍団を何WAVE耐えきれるか挑戦！WAVE突破ごとに自城HP回復＆報酬アップ！</div>
        `;
        return;
    }

    if (_selectedStage === 'friend' && _friendChallenge) {
        const names = _friendChallenge.units.map(u => {
            const m = getCharaMaster(u.charId);
            return `${escapeHtml(m?.name || `No.${u.charId}`)}(${escapeHtml(u.rarity)} Lv${u.level})`;
        }).slice(0, 4).join(' / ');
        infoEl.innerHTML = `
            <div class="td-stage-info-head">
                <span>🤝 フレンド軍団迎撃ステージ</span>
                <span class="td-stage-badge">📕×2 📘×2</span>
            </div>
            <div>友達のアバターが敵城に降臨！編成: ${names}${_friendChallenge.units.length > 4 ? ' ほか' : ''}</div>
        `;
        return;
    }

    const st = STAGES.find(s => s.id === _selectedStage) || STAGES[0];
    const stars = Number(defState.stageStars?.[String(st.id)]) || 0;
    const dropParts = [];
    if (st.drops.red > 0) dropParts.push(`📕×${st.drops.red}`);
    if (st.drops.blue > 0) dropParts.push(`📘×${st.drops.blue}`);
    infoEl.innerHTML = `
        <div class="td-stage-info-head">
            <span>Stage ${st.id}：${escapeHtml(st.name)}</span>
            <span class="td-stage-badge">${stars < 3 ? '初回★3 +2,000XP!' : '★3達成済!'}</span>
        </div>
        <div>ボス: <b>${st.boss.emoji} ${escapeHtml(st.boss.name)}</b>（${getAttrEmoji(st.boss.attr)}${getAttrNameJa(st.boss.attr)}） ／ ドロップ: ${dropParts.join(' ')}</div>
    `;
}

function selectStage(stageId) {
    if (typeof stageId === 'number') {
        const defState = ensureDefenseState();
        const maxUnlocked = Math.min(10, (defState.maxClearedStage || 0) + 1);
        if (stageId > maxUnlocked) {
            playSE('miss');
            showAlert(`Stage ${stageId - 1} をクリアすると解放されます！`);
            return;
        }
    }
    if (stageId === 'friend' && !_friendChallenge) return;
    _selectedStage = stageId;
    playSE('type_hit');
    renderSetupUI();
}

function quickAutoBuildFromSetup() {
    const defState = ensureDefenseState();
    defState.deck = computeRecommendedDeck();
    try { localStorage.setItem('sq_defense_deck_edited', '1'); } catch (e) {}
    saveGame();
    playSE('hit');
    renderSetupUI();
}

// ==========================================
// デッキ編成モーダル (#td-deck-overlay)
// ==========================================

function openDeckEditor(initialSlot = 0) {
    ensureDomMounted();
    const deck = sanitizeDefenseDeck(false);
    _deckDraft = [...deck];
    _deckSelectedSlot = Math.max(0, Math.min(5, Number(initialSlot) || 0));
    _deckFilterAttr = 'ALL_FILTER';

    document.querySelectorAll('#td-deck-filters .td-filter-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.filter === _deckFilterAttr);
    });

    renderDeckEditorUI();
    document.getElementById('td-deck-overlay')?.classList.remove('hidden');
    playSE('type_hit');
}

function closeDeckEditor() {
    document.getElementById('td-deck-overlay')?.classList.add('hidden');
}

function selectDeckSlot(slotIdx) {
    if (slotIdx < 0 || slotIdx > 5) return;
    _deckSelectedSlot = slotIdx;
    playSE('type_hit');
    renderDeckSlots();
}

function removeDeckSlot(slotIdx) {
    if (slotIdx < 0 || slotIdx > 5) return;
    const filledCount = _deckDraft.filter(Boolean).length;
    if (filledCount <= 1 && _deckDraft[slotIdx]) {
        playSE('miss');
        showAlert('デッキには最低1体のキャラクターが必要です！');
        return;
    }
    _deckDraft[slotIdx] = null;
    playSE('type_hit');
    renderDeckEditorUI();
}

function assignDeckChara(charId) {
    if (!charId) return;
    const idStr = String(charId);
    const existingIdx = _deckDraft.indexOf(idStr);

    if (existingIdx !== -1) {
        if (existingIdx === _deckSelectedSlot) {
            // 選択中スロットに既にいるなら次スロットへ進める
            _deckSelectedSlot = (_deckSelectedSlot + 1) % 6;
        } else {
            // 別スロットにいる場合はスワップ
            const prev = _deckDraft[_deckSelectedSlot];
            _deckDraft[_deckSelectedSlot] = idStr;
            _deckDraft[existingIdx] = prev;
            _deckSelectedSlot = (_deckSelectedSlot + 1) % 6;
        }
    } else {
        _deckDraft[_deckSelectedSlot] = idStr;
        // 次の空きスロット、なければ次インデックスへ自動移動
        const nextEmpty = _deckDraft.findIndex((x, i) => !x && i > _deckSelectedSlot);
        if (nextEmpty !== -1) _deckSelectedSlot = nextEmpty;
        else {
            const anyEmpty = _deckDraft.findIndex(x => !x);
            _deckSelectedSlot = anyEmpty !== -1 ? anyEmpty : ((_deckSelectedSlot + 1) % 6);
        }
    }

    playSE('hit');
    renderDeckEditorUI();
}

function autoBuildDeck() {
    _deckDraft = computeRecommendedDeck();
    _deckSelectedSlot = 0;
    playSE('win');
    renderDeckEditorUI();
}

function saveDeck() {
    if (!_deckDraft.some(Boolean)) {
        playSE('miss');
        showAlert('最低1体はデッキに編成してね！');
        return;
    }
    // リーダー（Slot 0）が空なら詰めて先頭に配置
    if (!_deckDraft[0]) {
        const firstIdx = _deckDraft.findIndex(Boolean);
        if (firstIdx > 0) {
            _deckDraft[0] = _deckDraft[firstIdx];
            _deckDraft[firstIdx] = null;
        }
    }
    const defState = ensureDefenseState();
    defState.deck = [..._deckDraft];
    try { localStorage.setItem('sq_defense_deck_edited', '1'); } catch (e) {}
    saveGame();
    playSE('hit');
    closeDeckEditor();
    renderSetupUI();
}

function renderDeckEditorUI() {
    renderDeckSlots();
    renderDeckMeta();
    renderDeckPool();
}

function renderDeckSlots() {
    const container = document.getElementById('td-deck-slots');
    if (!container) return;
    container.innerHTML = _deckDraft.map((charId, idx) => {
        const selected = idx === _deckSelectedSlot;
        const isLeader = idx === 0;
        if (!charId) {
            return `
                <div class="td-deck-slot-card ${selected ? 'selected' : ''} ${isLeader ? 'leader' : ''}" data-deck-slot="${idx}">
                    ${isLeader ? '<span class="td-preview-crown">👑リーダー</span>' : ''}
                    <span class="text-xs text-gray font-bold">枠${idx + 1}</span>
                    <span style="font-size:0.65rem;color:#94a3b8;">空き</span>
                </div>
            `;
        }
        const master = getCharaMaster(charId);
        const inv = getCharaInv(charId);
        const role = resolveDefensePrimaryRole(charId, master);
        const costEn = getCharaCost(charId) * 10;
        const name = getDisplayName(master, inv, false);
        return `
            <div class="td-deck-slot-card ${selected ? 'selected' : ''} ${isLeader ? 'leader' : ''}" data-deck-slot="${idx}">
                ${isLeader ? '<span class="td-preview-crown">👑</span>' : ''}
                <button type="button" class="td-deck-slot-remove" data-remove-slot="${idx}" title="はずす">✕</button>
                ${renderCharaVisualHtml(master, 34)}
                <div class="td-deck-slot-name">${escapeHtml(name)}</div>
                <span class="td-preview-cost">${getAttrEmoji(role)}${costEn}EN</span>
            </div>
        `;
    }).join('');
}

function renderDeckMeta() {
    const metaEl = document.getElementById('td-deck-meta');
    if (!metaEl) return;
    const filled = _deckDraft.filter(Boolean);
    const avgCost = filled.length > 0
        ? Math.round(filled.reduce((s, id) => s + getCharaCost(id) * 10, 0) / filled.length)
        : 0;
    const leaderAttr = getLeaderCannonAttr(_deckDraft);
    const cannon = CANNON_DEFS[leaderAttr] || CANNON_DEFS.ATK;
    metaEl.innerHTML = `
        <div>
            <div><b>${cannon.emoji} ${cannon.name}</b>（平均 ${avgCost}EN）</div>
            <div style="font-size:0.68rem;color:#64748b;">${escapeHtml(cannon.desc)}</div>
        </div>
        <button type="button" id="td-deck-auto-btn" class="td-mini-btn auto">✨ おすすめ自動編成</button>
    `;
}

function renderDeckPool() {
    const poolEl = document.getElementById('td-deck-pool');
    if (!poolEl) return;
    const entries = getOwnedCharaEntries();
    const filtered = entries.filter(e => {
        if (_deckFilterAttr === 'ALL_FILTER') return true;
        const role = resolveDefensePrimaryRole(e.id, e.master, e.skills);
        return role === _deckFilterAttr || e.skills.includes(_deckFilterAttr);
    });

    if (filtered.length === 0) {
        poolEl.innerHTML = `<div style="grid-column:span 3;padding:16px;color:#64748b;font-size:0.82rem;">該当するキャラクターがいません</div>`;
        return;
    }

    poolEl.innerHTML = filtered.map(e => {
        const slotIdx = _deckDraft.indexOf(e.id);
        const inDeck = slotIdx !== -1;
        const role = resolveDefensePrimaryRole(e.id, e.master, e.skills);
        const roleDef = ROLE_DEFS[role] || ROLE_DEFS.ATK;
        const costEn = e.cost * 10;
        const held = getCharaHeldItemData(e.id);
        const heldTag = held?.special === 'INIT_SP_1' ? '⚡SP' : (held?.special === 'PINCH_SHIELD' ? '🛡️盾' : '');
        return `
            <div class="td-pool-card ${inDeck ? 'in-deck' : ''}" data-char-id="${escapeHtml(e.id)}">
                ${inDeck ? `<span class="td-pool-in-badge">枠${slotIdx + 1}</span>` : ''}
                <span class="td-pool-cost-badge">${costEn}EN</span>
                ${renderCharaVisualHtml(e.master, 44)}
                <div class="td-pool-name">${escapeHtml(e.displayName)}</div>
                <div class="td-pool-sub">
                    <span class="rarity-${escapeHtml(e.rarity)}">${escapeHtml(e.rarity)}</span>
                    <span>Lv.${e.level}</span>
                    <span class="td-role-badge td-role-${role}">${roleDef.emoji}${roleDef.short}</span>
                    ${heldTag ? `<span>${heldTag}</span>` : ''}
                </div>
            </div>
        `;
    }).join('');
}

// ==========================================
// QRコードフレンド軍団共有＆受信
// ==========================================

function openShareModal() {
    const deck = sanitizeDefenseDeck(false).filter(Boolean);
    const payload = {
        v: 1,
        d: deck.slice(0, 6).map(id => [
            String(id),
            getCharaRarity(id),
            Math.max(1, Number(getCharaInv(id)?.level) || 1)
        ]),
        a: packAvatarCode()
    };

    openQrShareModal({
        mode: 'td',
        title: '📷 フレンド軍団 QR共有',
        subtitle: '自分の6体デッキをQRで送ったり、友達の軍団を読み込んで迎撃バトルできるよ！',
        payloadData: payload,
        onScanned: (decoded) => {
            handleIncomingFriendShare(decoded);
        }
    });
}

function handleIncomingFriendShare(decoded) {
    if (!decoded || decoded.mode !== 'td' || !decoded.data) return;
    const rawUnits = Array.isArray(decoded.data.d) ? decoded.data.d : [];
    const units = rawUnits
        .filter(item => Array.isArray(item) && item[0])
        .slice(0, 6)
        .map(item => ({
            charId: String(item[0]),
            rarity: ['N', 'R', 'SR', 'SSR', 'UR'].includes(item[1]) ? item[1] : 'N',
            level: Math.max(1, Math.min(999, parseInt(item[2], 10) || 1))
        }));

    if (units.length === 0) {
        units.push({ charId: '1', rarity: 'N', level: 5 });
    }

    const { avatar, msg } = unpackAvatarCode(decoded.data.a);
    _friendChallenge = { units, avatar, msg };
    _selectedStage = 'friend';

    openDefenseSetup({ stage: 'friend', keepFriend: true });
    playSE('win');
}

function clearFriendChallenge() {
    _friendChallenge = null;
    if (_selectedStage === 'friend') {
        const defState = ensureDefenseState();
        _selectedStage = Math.min(10, (defState.maxClearedStage || 0) + 1);
    }
    playSE('type_hit');
    renderSetupUI();
}

// ==========================================
// バトル開始・ライフサイクル管理
// ==========================================

function cleanupBattleLoop() {
    if (!battle) return;
    if (battle.rafId) {
        cancelAnimationFrame(battle.rafId);
        battle.rafId = null;
    }
    if (battle.countdownTimer) {
        clearTimeout(battle.countdownTimer);
        battle.countdownTimer = null;
    }
    if (battle.nextQuizTimer) {
        clearTimeout(battle.nextQuizTimer);
        battle.nextQuizTimer = null;
    }
    stopBGM();
    battle.phase = 'idle';
}

async function startBattle() {
    initDefenseEngine();
    ensureDomMounted();
    cleanupBattleLoop();

    const deck = sanitizeDefenseDeck(false);
    const activeIds = deck.filter(Boolean);
    if (activeIds.length === 0) {
        showAlert('出撃できるキャラクターがいません！');
        return;
    }

    if (_selectedStage === 'friend' && !_friendChallenge) {
        _selectedStage = 1;
    }

    const gradeSel = document.getElementById('td-grade-select');
    const grade = gradeSel?.value || '';
    if (!grade) {
        showAlert('もんだいの 学年を 選んでね！');
        gradeSel?.focus();
        return;
    }
    const subject = document.getElementById('td-subject-select')?.value || 'ALL';
    const unit = document.getElementById('td-unit-select')?.value || 'ALL';

    try { localStorage.setItem('sq_last_adv_grade', grade); } catch (e) {}

    // 画面遷移
    document.getElementById('td-setup-overlay')?.classList.add('hidden');
    document.getElementById('td-deck-overlay')?.classList.add('hidden');
    document.getElementById('td-pause-overlay')?.classList.add('hidden');
    document.getElementById('td-result-overlay')?.classList.add('hidden');
    document.getElementById('title-screen')?.classList.add('hidden');
    document.getElementById('td-screen')?.classList.remove('hidden');

    const shopBonus = getShopPermBonus();
    const slots = deck.map(id => id ? buildAllySlotSpec(id, shopBonus) : null);
    const activeSpecs = slots.filter(Boolean);
    const leaderSpec = activeSpecs[0];

    // 動的50:50スケーリング（プレイヤー出撃デッキ上位3体の平均パワー）
    const topPowers = activeSpecs.map(s => s.power).sort((a, b) => b - a).slice(0, 3);
    const playerTop3Avg = topPowers.reduce((a, b) => a + b, 0) / Math.max(1, topPowers.length);

    let stageObj;
    let isEndless = false;
    let isFriend = false;
    if (_selectedStage === 'endless') {
        stageObj = ENDLESS_STAGE_META;
        isEndless = true;
    } else if (_selectedStage === 'friend' && _friendChallenge) {
        stageObj = FRIEND_STAGE_META;
        isFriend = true;
    } else {
        stageObj = STAGES.find(s => s.id === _selectedStage) || STAGES[0];
    }

    const blendedPower = stageObj.stagePower * 0.5 + playerTop3Avg * 0.5;
    const playerCastleMaxHp = Math.round(720 + playerTop3Avg * 240);
    const enemyCastleMaxHp = isEndless
        ? Math.round(460 * (1 + playerTop3Avg * 0.25))
        : Math.round(stageObj.castleHp * (0.75 + blendedPower * 0.25));

    // 持ち物効果判定
    const hasInitSp = Boolean(leaderSpec?.heldItem?.special === 'INIT_SP_1');
    const hasPinchShield = activeSpecs.some(s => s.heldItem?.special === 'PINCH_SHIELD');

    const quizMaxTime = Number((BASE_QUIZ_TIME * (1 + (shopBonus.time || 0))).toFixed(2));
    const cannonAttr = getLeaderCannonAttr(deck);
    const cannonDef = CANNON_DEFS[cannonAttr] || CANNON_DEFS.ATK;

    // フレンド軍団ユニット仕様の生成
    let friendEnemySpecs = null;
    if (isFriend && _friendChallenge) {
        friendEnemySpecs = _friendChallenge.units.map((u, idx) => {
            const master = getCharaMaster(u.charId) || { id: u.charId, name: `フレンド戦士${idx + 1}`, rarity: u.rarity, type: 'ATK', value: 1.1 };
            const skills = getCharaSkillsList(u.charId, master);
            const role = resolveDefensePrimaryRole(u.charId, master, skills);
            const mult = ADVENTURE_RARITY_MULT[u.rarity] || 1.0;
            const rawP = (Number(master.value || 1.05) + u.level * LV_BONUS_RATE) * mult;
            const scaledP = rawP * 0.5 + playerTop3Avg * 0.5;
            return {
                charId: u.charId,
                master,
                name: master.name || `戦士${idx + 1}`,
                emoji: getAttrEmoji(role),
                attr: role,
                skills,
                power: scaledP,
                radius: idx === 0 ? 25 : 20,
                isLeader: idx === 0
            };
        });
    }

    battle = {
        phase: 'countdown', // 'countdown' | 'playing' | 'finished' | 'idle'
        isPaused: false,
        stageId: _selectedStage,
        stageObj,
        isEndless,
        isFriend,
        grade,
        subject,
        unit,
        shopBonus,
        slots,
        leaderSpec,
        cannonDef,
        playerTop3Avg,
        blendedPower,
        playerCastleHp: playerCastleMaxHp,
        playerCastleMaxHp,
        enemyCastleHp: enemyCastleMaxHp,
        enemyCastleMaxHp,
        en: hasInitSp ? 50 : 20,
        maxEn: MAX_EN,
        sp: hasInitSp ? 1 : 0,
        combo: 0,
        maxCombo: 0,
        correctCount: 0,
        totalAnswered: 0,
        enemiesDefeated: 0,
        wave: 1,
        waveTimer: 0,
        spawnTimer: 1.6,
        bossThresholdsTriggered: [false, false],
        friendSpawnIdx: 0,
        friendEnemySpecs,
        hasInitSp,
        hasPinchShield,
        pinchShieldUsed: false,
        castleBarrierTimer: 0,
        enemyRushTimer: 0,
        freezeTimer: 0,
        allyHasteTimer: 0,
        bannerText: '',
        bannerTone: '',
        bannerTimer: 0,
        shakeTimer: 0,
        elapsed: 0,
        nextUnitUid: 1,
        allies: [],
        enemies: [],
        projectiles: [],
        particles: [],
        poolState: null,
        currentQ: null,
        quizMaxTime,
        quizTimeLeft: quizMaxTime,
        quizLocked: true,
        studyelXpMultSum: 0,
        studyelXpMultCount: 0,
        playerAvatarImg: null,
        friendAvatarImg: null,
        lastTimestamp: 0,
        rafId: null,
        countdownTimer: null,
        nextQuizTimer: null,
        uiSyncAccum: 0,
        canvasScale: { cssW: 360, cssH: 180, dpr: 1 }
    };

    // Canvas準備 & 画像プリロード（非同期で並走）
    resizeCanvas();
    buildDeployBarDom();
    updateBattleHeaderUI();
    updateHudChipsUI();
    updateDeployBarUI();
    renderBattleCanvas();

    // キャラ＆アバター画像を事前キャッシュ（描画をブロックしない）
    activeSpecs.forEach(s => preloadCharaImageForCanvas(s.charId, s.master));
    if (friendEnemySpecs) {
        friendEnemySpecs.forEach(fe => preloadCharaImageForCanvas(fe.charId, fe.master));
    }
    loadAvatarCanvasImage(gameState.avatar).then(img => {
        if (battle) battle.playerAvatarImg = img;
    });
    if (isFriend && _friendChallenge) {
        loadAvatarCanvasImage(_friendChallenge.avatar).then(img => {
            if (battle) battle.friendAvatarImg = img;
        });
    }

    // 問題プール読込
    const qBox = document.getElementById('td-question-text');
    if (qBox) {
        qBox.classList.add('is-status-center');
        qBox.textContent = '問題を準備しています...';
    }
    battle.poolState = await loadQuestionPool({ grade, subject, unit, includeCalc: true });

    if (!battle || battle.phase !== 'countdown') return;

    // 持ち物発動通知
    if (hasInitSp) {
        setStatusBanner('⚡ 持ち物発動: 開幕SP+1 & EN+30!', 'shield', 2.8);
    }

    // 初回バトル時のみ実画面スポットライトツアーを実行（カウントダウン開始前に安全待機）
    await maybeRunFirstTimeSpotlight('defense', { finalLabel: '🏰 バトルスタート！' });
    if (!battle || battle.phase !== 'countdown') return;

    runCountdown(3);
}

function runCountdown(num) {
    if (!battle || battle.phase !== 'countdown') return;
    if (num > 0) {
        showCutIn(String(num));
        playSE('count');
        battle.countdownTimer = setTimeout(() => runCountdown(num - 1), 650);
    } else {
        showCutIn('GO!');
        playSE('start');
        playBGM('battle');
        battle.phase = 'playing';
        battle.lastTimestamp = performance.now();
        loadNextQuizQuestion();
        battle.rafId = requestAnimationFrame(gameLoop);
    }
}

// ==========================================
// クイズ出題・判定（quiz-adapter.js 連携）
// ==========================================

function loadNextQuizQuestion() {
    if (!battle || battle.phase !== 'playing') return;
    const q = pickNextQuestion(battle.poolState, true);
    battle.currentQ = q;
    battle.quizTimeLeft = battle.quizMaxTime;
    battle.quizLocked = false;

    const qText = document.getElementById('td-question-text');
    if (qText) {
        qText.classList.remove('is-status-center');
        qText.textContent = q?.q || '問題';
    }

    const fb = document.getElementById('td-quiz-feedback');
    if (fb) {
        fb.textContent = battle.combo >= 2
            ? `🔥 ${battle.combo}コンボ中！（ATK+${Math.min(battle.combo * 2, 40)}% / CD-${Math.min(battle.combo * 1.5, 30).toFixed(1)}%）`
            : '正解でEN獲得！速答で最大 +30 EN！';
        fb.className = 'td-quiz-feedback';
    }

    const choices = Array.isArray(q?.choices) ? [...q.choices] : ['1', '2', '3', '4'];
    // 4択ボタンへ配置（毎回シャッフル済だが選択肢順も軽シャッフル）
    const shuffledChoices = choices.sort(() => Math.random() - 0.5);
    battle.renderedChoices = shuffledChoices;

    const btns = document.querySelectorAll('#td-choices-grid .adv-choice-btn');
    btns.forEach((btn, idx) => {
        btn.className = 'adv-choice-btn';
        if (idx < shuffledChoices.length) {
            btn.textContent = String(shuffledChoices[idx]);
            btn.disabled = false;
            btn.classList.remove('hidden');
        } else {
            btn.textContent = '';
            btn.disabled = true;
            btn.classList.add('hidden');
        }
    });

    updateQuizTimerUI();
}

function handleQuizAnswer(choiceIdx, isTimeout = false) {
    if (!battle || battle.phase !== 'playing' || battle.isPaused || battle.quizLocked) return;
    battle.quizLocked = true;

    const q = battle.currentQ;
    const correctAns = String(q?.a ?? '').trim();
    const selectedText = (!isTimeout && choiceIdx !== null && battle.renderedChoices)
        ? String(battle.renderedChoices[choiceIdx] ?? '').trim()
        : '';
    const isCorrect = !isTimeout && selectedText === correctAns;

    const prevCombo = battle.combo;
    const res = recordAnswerResult({
        question: q,
        isCorrect,
        timeLeft: isTimeout ? 0 : battle.quizTimeLeft,
        maxTime: battle.quizMaxTime,
        combo: prevCombo,
        hooks: { revenge: true, studyel: true, farm: true, tycoonBc: true, missions: true }
    });

    battle.studyelXpMultSum += (res.studyelXpMult || 1.0);
    battle.studyelXpMultCount += 1;
    battle.totalAnswered += 1;

    const btns = document.querySelectorAll('#td-choices-grid .adv-choice-btn');
    btns.forEach((btn, idx) => {
        btn.disabled = true;
        const txt = battle.renderedChoices?.[idx];
        if (String(txt) === correctAns) {
            btn.classList.add(isCorrect ? 'correct' : 'hint-answer');
        } else if (!isCorrect && idx === choiceIdx) {
            btn.classList.add('wrong');
        }
    });

    const fb = document.getElementById('td-quiz-feedback');

    if (isCorrect) {
        const rank = res.speed?.rank || 'NORMAL';
        const enGain = rank === 'FAST' ? 30 : (rank === 'NORMAL' ? 22 : 15);
        const rankLabel = rank === 'FAST' ? '⚡速答!' : (rank === 'NORMAL' ? '✨ナイス!' : '👍正解!');

        battle.en = Math.min(battle.maxEn, battle.en + enGain);
        battle.combo += 1;
        battle.maxCombo = Math.max(battle.maxCombo, battle.combo);
        battle.correctCount += 1;

        let spMsg = '';
        if (battle.combo > 0 && battle.combo % 5 === 0) {
            if (battle.sp < MAX_SP) {
                battle.sp += 1;
                spMsg = ' 🌟SP+1!';
                spawnFloatingText(PLAYER_CASTLE_X + 40, 88, '🌟 SP +1!', '#fde047', 18);
                playSE('start');
            } else {
                spMsg = ' (SP MAX!)';
            }
        } else {
            playSE('hit');
        }

        spawnFloatingText(PLAYER_CASTLE_X + 60, 128, `+${enGain} EN`, '#38bdf8', 16);
        if (fb) {
            fb.textContent = `${rankLabel} +${enGain} EN! (${battle.combo}コンボ)${spMsg}`;
            fb.className = 'td-quiz-feedback ok';
        }

        updateHudChipsUI();
        updateDeployBarUI();

        battle.nextQuizTimer = setTimeout(() => {
            if (battle && battle.phase === 'playing') loadNextQuizQuestion();
        }, 400);
    } else {
        battle.combo = 0;
        battle.enemyRushTimer = 3.0;
        playSE('miss');
        setStatusBanner('⚠️ 敵軍突撃バフ！移動速度 1.3倍 (3秒)', 'danger', 3.0);

        if (fb) {
            fb.textContent = isTimeout
                ? `⏰ 時間切れ！正解: ${correctAns}（敵が突撃！）`
                : `❌ ざんねん！正解: ${correctAns}（敵が突撃！）`;
            fb.className = 'td-quiz-feedback ng';
        }

        updateHudChipsUI();

        battle.nextQuizTimer = setTimeout(() => {
            if (battle && battle.phase === 'playing') loadNextQuizQuestion();
        }, 820);
    }
}

// ==========================================
// ユニット出撃・拠点キャノン（同期ガード付き）
// ==========================================

function getComboCdMult() {
    if (!battle) return 1.0;
    return 1.0 - Math.min(battle.combo * 0.015, 0.30);
}

function getComboAtkMult() {
    if (!battle) return 1.0;
    return 1.0 + Math.min(battle.combo * 0.02, 0.40);
}

function deploySlot(slotIdx) {
    if (!battle || battle.phase !== 'playing' || battle.isPaused) return;
    const spec = battle.slots[slotIdx];
    if (!spec) return;

    // 同期ガード：EN不足 / CD中 / 上限到達を即座に拒否
    if (spec.cdLeft > 0) return;
    if (battle.en < spec.enCost) {
        playSE('type_miss');
        return;
    }
    if (battle.allies.length >= MAX_ALLIES) {
        setStatusBanner(`出撃上限（${MAX_ALLIES}体）に達しています！`, '', 1.5);
        playSE('type_miss');
        return;
    }

    // 同一フレーム二重消費を防ぐため即座に同期減算＆CD開始
    battle.en -= spec.enCost;
    const cdDuration = Math.max(1.2, spec.baseCd * getComboCdMult());
    spec.cdLeft = cdDuration;
    spec.cdMax = cdDuration;

    const unit = {
        uid: battle.nextUnitUid++,
        team: 'ally',
        charId: spec.charId,
        name: spec.displayName,
        emoji: spec.roleDef.emoji,
        role: spec.primaryRole,
        skills: spec.skills,
        color: spec.roleDef.color,
        ring: spec.roleDef.ring,
        x: PLAYER_CASTLE_X + 34,
        laneY: (Math.random() - 0.5) * 24,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        atk: spec.atk,
        range: spec.range,
        speed: spec.speed,
        atkInterval: spec.atkInterval,
        atkCooldown: 0.25,
        radius: spec.radius,
        hasCrit: spec.hasCrit,
        hasSlow: spec.hasSlow,
        hasAoe: spec.hasAoe,
        hasKillEn: spec.hasKillEn,
        hasCleave: spec.hasCleave,
        hasAtkAura: spec.hasAtkAura,
        slowTimer: 0,
        kbTimer: 0,
        kbVelX: 0,
        kbHalfTriggered: false,
        atkAnim: 0,
        hitFlash: 0,
        animTime: Math.random() * 6,
        isBoss: false
    };

    battle.allies.push(unit);
    playSE('type_hit');
    spawnRingParticle(unit.x, GROUND_Y + unit.laneY - unit.radius, spec.roleDef.color, 26);

    updateHudChipsUI();
    updateDeployBarUI();
}

function fireCannon() {
    if (!battle || battle.phase !== 'playing' || battle.isPaused) return;
    if (battle.sp < 1) return;

    battle.sp -= 1;
    const cannon = battle.cannonDef;
    const leaderPower = battle.leaderSpec?.power || 1.2;
    const comboMult = getComboAtkMult();

    playSE('start');
    battle.shakeTimer = 0.45;
    showSkillCutIn(`${cannon.emoji} ${cannon.name}！`, cannon.desc, cannon.effectType);

    // レーンビーム演出
    battle.particles.push({
        type: 'beam',
        color: cannon.color,
        attr: cannon.attr,
        life: 0.65,
        maxLife: 0.65
    });

    if (cannon.attr === 'ATK') {
        // ブレイズキャノン：全敵に大ダメージ＋120pxノックバック
        const dmg = Math.round(leaderPower * 95 * comboMult * (1 + (battle.shopBonus.atk || 0)));
        battle.enemies.forEach(e => {
            applyDamageToUnit(e, dmg, null, { isCannon: true, forceKbDist: 120 });
        });
        setStatusBanner(`🔥 ブレイズキャノン発動！全敵に大ダメージ＆吹き飛ばし！`, 'danger', 2.4);
    } else if (cannon.attr === 'TIME') {
        // フリーズウェイブ：全敵5秒完全停止＋クイズ残り時間全回復
        battle.freezeTimer = 5.0;
        battle.quizTimeLeft = battle.quizMaxTime;
        battle.enemies.forEach(e => {
            e.hitFlash = 0.3;
            spawnRingParticle(e.x, GROUND_Y + e.laneY - e.radius, '#38bdf8', 34);
        });
        updateQuizTimerUI();
        setStatusBanner('❄️ フリーズウェイブ！敵5秒停止＋クイズ時間全回復！', 'freeze', 5.0);
    } else if (cannon.attr === 'EXP') {
        // サンダーチャージ：EN+50＋3秒間全味方攻撃速度1.5倍
        battle.en = Math.min(battle.maxEn, battle.en + 50);
        battle.allyHasteTimer = 3.0;
        battle.allies.forEach(a => {
            spawnRingParticle(a.x, GROUND_Y + a.laneY - a.radius, '#facc15', 30);
        });
        spawnFloatingText(PLAYER_CASTLE_X + 75, 110, '+50 EN!', '#facc15', 20);
        setStatusBanner('⚡ サンダーチャージ！EN+50＆味方攻撃速度1.5倍(3秒)！', '', 3.0);
    } else {
        // ミラクルビーム：全敵中ダメージ＋80pxKB＋EN+30＋自城HP15%回復
        const dmg = Math.round(leaderPower * 62 * comboMult * (1 + (battle.shopBonus.atk || 0)));
        battle.enemies.forEach(e => {
            applyDamageToUnit(e, dmg, null, { isCannon: true, forceKbDist: 80 });
        });
        battle.en = Math.min(battle.maxEn, battle.en + 30);
        const healAmt = Math.round(battle.playerCastleMaxHp * 0.15);
        battle.playerCastleHp = Math.min(battle.playerCastleMaxHp, battle.playerCastleHp + healAmt);
        spawnFloatingText(PLAYER_CASTLE_X + 10, 95, `+${healAmt} HP`, '#4ade80', 18);
        spawnFloatingText(PLAYER_CASTLE_X + 75, 125, '+30 EN!', '#c084fc', 18);
        setStatusBanner('✨ ミラクルビーム！全敵撃退＆EN+30＆自城回復！', 'shield', 2.6);
    }

    cleanupDeadUnits();
    updateBattleHeaderUI();
    updateHudChipsUI();
    updateDeployBarUI();
}

// ==========================================
// 敵ウェーブ生成＆ボス出現
// ==========================================

function spawnStageEnemy(template, powerMult = 1.0, isBoss = false) {
    if (!battle || battle.enemies.length >= MAX_ENEMIES) return;
    const roleDef = ROLE_DEFS[template.attr] || ROLE_DEFS.ATK;
    const effPower = battle.blendedPower * (template.scale || 0.75) * powerMult;

    // 敵のHP/ATKは味方よりわずかに控えめに調整（クイズ主導で爽快に押し勝てる設計）
    const hpCoeff = isBoss ? 1.45 : 0.86;
    const atkCoeff = isBoss ? 0.72 : 0.64;

    const maxHp = Math.max(30, Math.round(roleDef.hpMult * effPower * hpCoeff));
    const atk = Math.max(6, Math.round(roleDef.atkMult * effPower * atkCoeff));

    const enemy = {
        uid: battle.nextUnitUid++,
        team: 'enemy',
        charId: template.charId || null,
        name: template.name || '文房具モンスター',
        emoji: template.emoji || roleDef.emoji,
        role: template.attr || 'ATK',
        skills: template.skills || [template.attr || 'ATK'],
        color: roleDef.color,
        ring: isBoss ? '#fde047' : roleDef.ring,
        x: ENEMY_CASTLE_X - 36,
        laneY: isBoss ? 0 : (Math.random() - 0.5) * 24,
        hp: maxHp,
        maxHp,
        atk,
        range: isBoss ? Math.max(62, roleDef.range * 0.82) : roleDef.range * 0.88,
        speed: isBoss ? roleDef.speed * 0.72 : roleDef.speed * 0.85,
        atkInterval: isBoss ? roleDef.atkInterval * 1.15 : roleDef.atkInterval * 1.12,
        atkCooldown: 0.4,
        radius: template.radius || (isBoss ? 32 : 19),
        hasCrit: template.attr === 'ATK',
        hasSlow: template.attr === 'TIME',
        hasAoe: template.attr === 'EXP' || isBoss,
        hasKillEn: false,
        hasCleave: template.attr === 'ALL',
        hasAtkAura: false,
        slowTimer: 0,
        kbTimer: 0,
        kbVelX: 0,
        kbHalfTriggered: false,
        atkAnim: 0,
        hitFlash: 0,
        animTime: Math.random() * 6,
        isBoss
    };

    battle.enemies.push(enemy);
    if (isBoss) {
        battle.shakeTimer = 0.35;
        spawnRingParticle(enemy.x, GROUND_Y - enemy.radius, '#ef4444', 65);
        setStatusBanner(`👑 BOSS出現！${enemy.name}`, 'danger', 2.8);
        playSE('start');
    }
}

function pickWeightedEnemy(list) {
    const totalW = list.reduce((s, e) => s + (e.weight || 1), 0);
    let r = Math.random() * totalW;
    for (const item of list) {
        r -= (item.weight || 1);
        if (r <= 0) return item;
    }
    return list[0];
}

function updateEnemySpawning(dt) {
    battle.spawnTimer -= dt;

    if (battle.isEndless) {
        battle.waveTimer += dt;
        // 22秒経過で自動で次WAVEへ
        if (battle.waveTimer >= 22) {
            advanceEndlessWave(false);
        }
        if (battle.spawnTimer <= 0) {
            const stagePool = STAGES[(battle.wave - 1) % STAGES.length];
            const tpl = pickWeightedEnemy(stagePool.enemies);
            const waveMult = 0.78 + (battle.wave - 1) * 0.16;
            spawnStageEnemy(tpl, waveMult, false);
            battle.spawnTimer = Math.max(1.8, 4.3 - battle.wave * 0.18);
        }
        return;
    }

    if (battle.isFriend && battle.friendEnemySpecs && battle.friendEnemySpecs.length > 0) {
        // 敵城HP 65%・30%でフレンドリーダーがボス出撃
        const hpPct = battle.enemyCastleHp / battle.enemyCastleMaxHp;
        if (!battle.bossThresholdsTriggered[0] && hpPct <= 0.65) {
            battle.bossThresholdsTriggered[0] = true;
            spawnFriendUnit(battle.friendEnemySpecs[0], true);
            pushBackFrontline(45);
        } else if (!battle.bossThresholdsTriggered[1] && hpPct <= 0.30) {
            battle.bossThresholdsTriggered[1] = true;
            spawnFriendUnit(battle.friendEnemySpecs[0], true);
            pushBackFrontline(55);
        }

        if (battle.spawnTimer <= 0) {
            const spec = battle.friendEnemySpecs[battle.friendSpawnIdx % battle.friendEnemySpecs.length];
            battle.friendSpawnIdx += 1;
            spawnFriendUnit(spec, false);
            battle.spawnTimer = Math.max(2.5, 4.2 - battle.elapsed * 0.015);
        }
        return;
    }

    // 通常ステージ 1..10
    const st = battle.stageObj;
    const hpPct = battle.enemyCastleHp / battle.enemyCastleMaxHp;

    if (!battle.bossThresholdsTriggered[0] && hpPct <= 0.75) {
        battle.bossThresholdsTriggered[0] = true;
        spawnStageEnemy(st.boss, 0.92, true);
        spawnStageEnemy(pickWeightedEnemy(st.enemies), 0.95, false);
        pushBackFrontline(45);
    } else if (!battle.bossThresholdsTriggered[1] && hpPct <= 0.35) {
        battle.bossThresholdsTriggered[1] = true;
        spawnStageEnemy(st.boss, 1.08, true);
        spawnStageEnemy(pickWeightedEnemy(st.enemies), 1.0, false);
        pushBackFrontline(55);
    }

    if (battle.spawnTimer <= 0) {
        const tpl = pickWeightedEnemy(st.enemies);
        const timeAccel = Math.min(0.25, battle.elapsed / 180);
        spawnStageEnemy(tpl, 1.0 + timeAccel * 0.35, false);
        battle.spawnTimer = Math.max(2.0, st.spawnInterval * (1 - timeAccel));
    }
}

function spawnFriendUnit(spec, isBoss) {
    if (!battle || battle.enemies.length >= MAX_ENEMIES) return;
    const roleDef = ROLE_DEFS[spec.attr] || ROLE_DEFS.ATK;
    const mult = isBoss ? 1.38 : 0.78;
    const maxHp = Math.max(40, Math.round(roleDef.hpMult * spec.power * (isBoss ? 1.4 : 0.85)));
    const atk = Math.max(8, Math.round(roleDef.atkMult * spec.power * (isBoss ? 0.72 : 0.62)));

    const enemy = {
        uid: battle.nextUnitUid++,
        team: 'enemy',
        charId: spec.charId,
        name: isBoss ? `👑 ${spec.name}` : spec.name,
        emoji: spec.emoji,
        role: spec.attr,
        skills: spec.skills,
        color: roleDef.color,
        ring: isBoss ? '#fde047' : roleDef.ring,
        x: ENEMY_CASTLE_X - 36,
        laneY: isBoss ? 0 : (Math.random() - 0.5) * 24,
        hp: maxHp,
        maxHp,
        atk,
        range: roleDef.range * 0.88,
        speed: roleDef.speed * (isBoss ? 0.76 : 0.86),
        atkInterval: roleDef.atkInterval * 1.12,
        atkCooldown: 0.35,
        radius: isBoss ? 32 : spec.radius,
        hasCrit: spec.skills.includes('ATK'),
        hasSlow: spec.skills.includes('TIME'),
        hasAoe: spec.skills.includes('EXP') || isBoss,
        hasKillEn: false,
        hasCleave: spec.attr === 'ALL',
        hasAtkAura: false,
        slowTimer: 0,
        kbTimer: 0,
        kbVelX: 0,
        kbHalfTriggered: false,
        atkAnim: 0,
        hitFlash: 0,
        animTime: Math.random() * 6,
        isBoss,
        scaleHint: mult
    };
    battle.enemies.push(enemy);
    if (isBoss) {
        battle.shakeTimer = 0.35;
        setStatusBanner(`👑 フレンドエース出撃！${spec.name}`, 'danger', 2.6);
        playSE('start');
    }
}

function advanceEndlessWave(byGateBreak) {
    battle.wave += 1;
    battle.waveTimer = 0;

    // 城HP 10%回復 & ゲートHP再設定
    const healAmt = Math.round(battle.playerCastleMaxHp * 0.10);
    battle.playerCastleHp = Math.min(battle.playerCastleMaxHp, battle.playerCastleHp + healAmt);
    battle.enemyCastleMaxHp = Math.round((460 + battle.wave * 170) * (1 + battle.playerTop3Avg * 0.22));
    battle.enemyCastleHp = battle.enemyCastleMaxHp;

    const stagePool = STAGES[(battle.wave - 1) % STAGES.length];
    const waveMult = 0.78 + (battle.wave - 1) * 0.18;
    spawnStageEnemy(stagePool.boss, waveMult * (battle.wave % 3 === 0 ? 1.15 : 0.92), true);

    if (byGateBreak) {
        pushBackFrontline(70);
        battle.en = Math.min(battle.maxEn, battle.en + 20);
        setStatusBanner(`🎉 WAVE ${battle.wave} 突入！ゲート突破でEN+20＆自城回復！`, 'shield', 3.0);
    } else {
        setStatusBanner(`⚔️ WAVE ${battle.wave} 開始！`, '', 2.5);
    }

    updateBattleHeaderUI();
}

function pushBackFrontline(dist) {
    battle.allies.forEach(a => {
        if (a.x > PLAYER_CASTLE_X + 120) {
            a.kbTimer = 0.32;
            a.kbVelX = -(dist / 0.32);
        }
    });
}

// ==========================================
// メインゲームループ（requestAnimationFrame + dt <= 0.05s）
// ==========================================

function gameLoop(now) {
    if (!battle || battle.phase !== 'playing') return;

    const rawDt = (now - battle.lastTimestamp) / 1000;
    battle.lastTimestamp = now;
    const dt = Math.min(0.05, Math.max(0, rawDt));

    if (!battle.isPaused) {
        updateBattleSimulation(dt);
    }

    renderBattleCanvas();

    if (battle && battle.phase === 'playing') {
        battle.rafId = requestAnimationFrame(gameLoop);
    }
}

function updateBattleSimulation(dt) {
    battle.elapsed += dt;

    // 1. 自然EN回復（+1.5 EN/s）
    battle.en = Math.min(battle.maxEn, battle.en + EN_REGEN_PER_SEC * dt);

    // 2. スロット再出撃クールタイム減少
    for (const spec of battle.slots) {
        if (spec && spec.cdLeft > 0) {
            spec.cdLeft = Math.max(0, spec.cdLeft - dt);
        }
    }

    // 3. バフ・デバフ・演出タイマー
    if (battle.enemyRushTimer > 0) battle.enemyRushTimer = Math.max(0, battle.enemyRushTimer - dt);
    if (battle.freezeTimer > 0) battle.freezeTimer = Math.max(0, battle.freezeTimer - dt);
    if (battle.allyHasteTimer > 0) battle.allyHasteTimer = Math.max(0, battle.allyHasteTimer - dt);
    if (battle.castleBarrierTimer > 0) battle.castleBarrierTimer = Math.max(0, battle.castleBarrierTimer - dt);
    if (battle.shakeTimer > 0) battle.shakeTimer = Math.max(0, battle.shakeTimer - dt);
    if (battle.bannerTimer > 0) {
        battle.bannerTimer = Math.max(0, battle.bannerTimer - dt);
        if (battle.bannerTimer <= 0) {
            document.getElementById('td-status-banner')?.classList.add('hidden');
        }
    }

    // 4. クイズ制限時間カウントダウン（rAF同期でポーズ完全追従）
    if (!battle.quizLocked && battle.currentQ) {
        battle.quizTimeLeft = Math.max(0, battle.quizTimeLeft - dt);
        updateQuizTimerUI();
        if (battle.quizTimeLeft <= 0) {
            handleQuizAnswer(null, true);
        }
    }

    // 5. 敵ウェーブ生成
    updateEnemySpawning(dt);

    // 6. ALL属性ユニットの周囲ATK+10%オーラ判定
    const auraSources = battle.allies.filter(a => a.hp > 0 && a.hasAtkAura);
    for (const a of battle.allies) {
        a.hasAuraBuff = auraSources.some(src => src.uid !== a.uid && Math.abs(src.x - a.x) <= 95);
    }

    // 7. ユニット更新（味方・敵）
    updateUnitTeam(battle.allies, battle.enemies, dt, true);
    updateUnitTeam(battle.enemies, battle.allies, dt, false);

    // 8. 投射物更新
    updateProjectiles(dt);

    // 9. 撃破処理（EXP撃破EN回収＆パーティクル）
    cleanupDeadUnits();

    // 10. パーティクル更新
    updateParticles(dt);

    // 11. 勝敗・エンドレスWAVE突破チェック
    if (battle.enemyCastleHp <= 0) {
        if (battle.isEndless) {
            advanceEndlessWave(true);
        } else {
            finishBattle('win');
            return;
        }
    } else if (battle.playerCastleHp <= 0) {
        finishBattle('lose');
        return;
    }

    // 12. HUD・デッキバーDOMを約15Hzで同期（描画負担最小化）
    battle.uiSyncAccum += dt;
    if (battle.uiSyncAccum >= 0.065) {
        battle.uiSyncAccum = 0;
        updateBattleHeaderUI();
        updateHudChipsUI();
        updateDeployBarUI();
    }
}

function updateUnitTeam(teamUnits, oppUnits, dt, isAlly) {
    const dir = isAlly ? 1 : -1;
    const oppCastleEdge = isAlly ? (ENEMY_CASTLE_X - 32) : (PLAYER_CASTLE_X + 32);
    const isFrozen = !isAlly && battle.freezeTimer > 0;
    const rushMult = (!isAlly && battle.enemyRushTimer > 0) ? 1.3 : 1.0;
    const hasteMult = (isAlly && battle.allyHasteTimer > 0) ? 1.5 : 1.0;

    for (const u of teamUnits) {
        if (u.hp <= 0) continue;
        u.animTime += dt;
        if (u.atkAnim > 0) u.atkAnim = Math.max(0, u.atkAnim - dt * 3.8);
        if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt * 4.5);
        if (u.slowTimer > 0) u.slowTimer = Math.max(0, u.slowTimer - dt);

        // ノックバック物理
        if (u.kbTimer > 0) {
            u.kbTimer = Math.max(0, u.kbTimer - dt);
            u.x += u.kbVelX * dt;
            u.x = Math.max(PLAYER_CASTLE_X + 24, Math.min(ENEMY_CASTLE_X - 24, u.x));
            continue;
        }

        if (isFrozen) continue;

        if (u.atkCooldown > 0) {
            u.atkCooldown = Math.max(0, u.atkCooldown - dt * hasteMult);
        }

        // 射程内の最も近い敵ユニットまたは敵城を探索
        let targetUnit = null;
        let bestDist = Infinity;
        for (const opp of oppUnits) {
            if (opp.hp <= 0) continue;
            const forwardDist = (opp.x - u.x) * dir;
            if (forwardDist >= -18 && forwardDist <= u.range + opp.radius) {
                if (forwardDist < bestDist) {
                    bestDist = forwardDist;
                    targetUnit = opp;
                }
            }
        }

        const castleDist = (oppCastleEdge - u.x) * dir;
        const canHitCastle = castleDist <= u.range + 6;

        if (targetUnit || canHitCastle) {
            if (u.atkCooldown <= 0) {
                performUnitAttack(u, targetUnit, canHitCastle && !targetUnit, oppUnits);
                u.atkCooldown = u.atkInterval;
                u.atkAnim = 1.0;
            }
        } else {
            const slowMult = u.slowTimer > 0 ? 0.60 : 1.0;
            u.x += dir * u.speed * slowMult * rushMult * dt;
            u.x = Math.max(PLAYER_CASTLE_X + 20, Math.min(ENEMY_CASTLE_X - 20, u.x));
        }
    }
}

function performUnitAttack(attacker, targetUnit, hitCastle, oppUnits) {
    const isAlly = attacker.team === 'ally';
    let baseDmg = attacker.atk;
    if (isAlly) {
        baseDmg *= getComboAtkMult();
        if (attacker.hasAuraBuff) baseDmg *= 1.10;
    }

    // 遠距離ユニット（射程85以上）は投射物を飛ばす
    if (attacker.range >= 85) {
        const destX = hitCastle
            ? (isAlly ? ENEMY_CASTLE_X - 22 : PLAYER_CASTLE_X + 22)
            : targetUnit.x;
        const destY = hitCastle
            ? (GROUND_Y - 45)
            : (GROUND_Y + targetUnit.laneY - targetUnit.radius);

        battle.projectiles.push({
            attacker,
            targetUid: targetUnit ? targetUnit.uid : null,
            hitCastle,
            isAlly,
            x: attacker.x + (isAlly ? 14 : -14),
            y: GROUND_Y + attacker.laneY - attacker.radius,
            destX,
            destY,
            speed: 520,
            color: attacker.color,
            role: attacker.role,
            baseDmg
        });
        return;
    }

    // 近接攻撃は即時ヒット＋斬撃エフェクト
    resolveAttackHit(attacker, targetUnit, hitCastle, baseDmg, oppUnits);
}

function resolveAttackHit(attacker, targetUnit, hitCastle, baseDmg, oppUnits) {
    const isAlly = attacker.team === 'ally';

    if (hitCastle) {
        let dmg = Math.round(baseDmg);
        let isCrit = false;
        if (attacker.hasCrit && Math.random() < 0.25) {
            dmg = Math.round(dmg * 1.5);
            isCrit = true;
        }
        applyDamageToCastle(!isAlly, dmg, isCrit);
        return;
    }

    // 対象リスト（単体 or 範囲45px / 小範囲36px）
    const aoeRadius = attacker.hasAoe ? 45 : (attacker.hasCleave ? 36 : 0);
    const impactX = targetUnit ? targetUnit.x : (isAlly ? ENEMY_CASTLE_X - 40 : PLAYER_CASTLE_X + 40);
    let targets = [];
    if (aoeRadius > 0) {
        targets = oppUnits.filter(o => o.hp > 0 && Math.abs(o.x - impactX) <= aoeRadius + o.radius);
        spawnRingParticle(impactX, GROUND_Y - 22, attacker.color, aoeRadius);
    } else if (targetUnit && targetUnit.hp > 0) {
        targets = [targetUnit];
    } else {
        // 投射物着弾前に元の標的が倒れていたら最寄りに命中
        const fallback = oppUnits.find(o => o.hp > 0 && Math.abs(o.x - impactX) <= 65);
        if (fallback) targets = [fallback];
    }

    const isCrit = attacker.hasCrit && Math.random() < 0.25;
    for (const def of targets) {
        const aff = getAttrAffinity(attacker.skills, def.skills);
        let dmg = Math.round(baseDmg * aff.mult * (isCrit ? 1.5 : 1.0));
        dmg = Math.max(1, dmg);

        applyDamageToUnit(def, dmg, attacker, {
            isCrit,
            affStatus: aff.status,
            applySlow: attacker.hasSlow
        });
    }
}

function applyDamageToUnit(target, dmg, attacker, opts = {}) {
    if (!target || target.hp <= 0) return;
    target.hp -= dmg;
    target.hitFlash = 0.22;
    target.lastAttacker = attacker || target.lastAttacker;

    if (opts.applySlow) {
        target.slowTimer = Math.max(target.slowTimer, 2.5);
    }

    // ノックバック判定（強制KB or HP50%割り or クリティカル）
    const kbDir = target.team === 'ally' ? -1 : 1;
    if (opts.forceKbDist) {
        target.kbTimer = 0.38;
        target.kbVelX = kbDir * (opts.forceKbDist / 0.38);
    } else if (!target.kbHalfTriggered && target.hp > 0 && target.hp <= target.maxHp * 0.5) {
        target.kbHalfTriggered = true;
        target.kbTimer = 0.26;
        target.kbVelX = kbDir * (target.isBoss ? 120 : 185);
    } else if (opts.isCrit && target.hp > 0 && !target.isBoss) {
        target.kbTimer = 0.18;
        target.kbVelX = kbDir * 150;
    }

    // ダメージテキスト＆ヒット火花
    const txtColor = opts.isCrit ? '#fde047' : (opts.affStatus === 'adv' ? '#fb923c' : (opts.affStatus === 'dis' ? '#94a3b8' : '#ffffff'));
    const prefix = opts.isCrit ? 'CRIT ' : (opts.affStatus === 'adv' ? '弱点 ' : '');
    spawnFloatingText(target.x, GROUND_Y + target.laneY - target.radius * 2 - 4, `${prefix}-${dmg}`, txtColor, opts.isCrit ? 15 : 12);
    spawnSparkParticles(target.x, GROUND_Y + target.laneY - target.radius, target.color, opts.isCrit ? 6 : 3);
}

function applyDamageToCastle(hitPlayerCastle, dmg, isCrit = false) {
    if (hitPlayerCastle) {
        if (battle.castleBarrierTimer > 0) {
            spawnFloatingText(PLAYER_CASTLE_X + 12, 118, '🛡️ GUARD', '#6ee7b7', 14);
            return;
        }
        battle.playerCastleHp = Math.max(0, battle.playerCastleHp - dmg);
        spawnFloatingText(PLAYER_CASTLE_X + 12, 118, `-${dmg}`, '#f87171', 15);
        spawnSparkParticles(PLAYER_CASTLE_X + 26, 155, '#ef4444', 5);

        // 持ち物 PINCH_SHIELD：自城HP25%以下で1回のみ発動（180px KB + 5秒バリア）
        if (battle.hasPinchShield && !battle.pinchShieldUsed && battle.playerCastleHp > 0 && battle.playerCastleHp <= battle.playerCastleMaxHp * 0.25) {
            battle.pinchShieldUsed = true;
            battle.castleBarrierTimer = 5.0;
            battle.shakeTimer = 0.4;
            battle.enemies.forEach(e => {
                e.kbTimer = 0.45;
                e.kbVelX = 180 / 0.45;
            });
            spawnRingParticle(PLAYER_CASTLE_X + 10, 155, '#34d399', 140);
            showSkillCutIn('🛡️ 瀕死シールド発動！', '全敵ノックバック＆5秒バリア', 'heal');
            setStatusBanner('🛡️ 瀕死シールド発動！5秒間自城無敵！', 'shield', 5.0);
            playSE('start');
        }
    } else {
        battle.enemyCastleHp = Math.max(0, battle.enemyCastleHp - dmg);
        spawnFloatingText(ENEMY_CASTLE_X - 16, 118, `${isCrit ? 'CRIT ' : ''}-${dmg}`, isCrit ? '#fde047' : '#fb923c', 16);
        spawnSparkParticles(ENEMY_CASTLE_X - 26, 155, '#f59e0b', 5);
    }
}

function updateProjectiles(dt) {
    for (let i = battle.projectiles.length - 1; i >= 0; i--) {
        const p = battle.projectiles[i];
        const oppUnits = p.isAlly ? battle.enemies : battle.allies;

        // ターゲット追尾
        if (!p.hitCastle && p.targetUid) {
            const t = oppUnits.find(u => u.uid === p.targetUid && u.hp > 0);
            if (t) {
                p.destX = t.x;
                p.destY = GROUND_Y + t.laneY - t.radius;
            }
        }

        const dx = p.destX - p.x;
        const dy = p.destY - p.y;
        const dist = Math.hypot(dx, dy);
        const step = p.speed * dt;

        if (dist <= step + 8) {
            const targetUnit = p.targetUid ? oppUnits.find(u => u.uid === p.targetUid && u.hp > 0) : null;
            resolveAttackHit(p.attacker, targetUnit, p.hitCastle, p.baseDmg, oppUnits);
            battle.projectiles.splice(i, 1);
        } else {
            p.x += (dx / dist) * step;
            p.y += (dy / dist) * step;
        }
    }
}

function cleanupDeadUnits() {
    // 敵の撃破処理（EXPキャラ撃破EN+5、撃破コイン/ENパーティクル）
    for (let i = battle.enemies.length - 1; i >= 0; i--) {
        const e = battle.enemies[i];
        if (e.hp <= 0) {
            battle.enemiesDefeated += 1;
            const bonusEn = e.lastAttacker?.hasKillEn ? 5 : 0;
            const baseKillEn = e.isBoss ? 12 : 2;
            const totalEn = baseKillEn + bonusEn;
            battle.en = Math.min(battle.maxEn, battle.en + totalEn);

            spawnSparkParticles(e.x, GROUND_Y + e.laneY - e.radius, '#fde047', e.isBoss ? 14 : 7);
            spawnEnOrbParticle(e.x, GROUND_Y + e.laneY - e.radius);
            if (bonusEn > 0) {
                spawnFloatingText(e.x, GROUND_Y + e.laneY - e.radius - 16, `⚡+${totalEn} EN!`, '#fde047', 14);
            } else if (e.isBoss) {
                spawnFloatingText(e.x, GROUND_Y - 56, `👑 BOSS撃破! +${totalEn}EN`, '#fde047', 16);
            }
            battle.enemies.splice(i, 1);
        }
    }

    // 味方の離脱処理
    for (let i = battle.allies.length - 1; i >= 0; i--) {
        const a = battle.allies[i];
        if (a.hp <= 0) {
            spawnSparkParticles(a.x, GROUND_Y + a.laneY - a.radius, '#94a3b8', 5);
            battle.allies.splice(i, 1);
        }
    }
}

// ==========================================
// パーティクルヘルパー
// ==========================================

function spawnFloatingText(x, y, text, color = '#ffffff', size = 13) {
    if (!battle || battle.particles.length > 120) return;
    battle.particles.push({ type: 'text', x, y, vy: -36, text, color, size, life: 0.78, maxLife: 0.78 });
}

function spawnSparkParticles(x, y, color, count = 4) {
    if (!battle) return;
    for (let i = 0; i < count; i++) {
        if (battle.particles.length > 140) break;
        const ang = Math.random() * Math.PI * 2;
        const spd = 40 + Math.random() * 90;
        battle.particles.push({
            type: 'spark',
            x,
            y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 30,
            color,
            size: 2.5 + Math.random() * 2.5,
            life: 0.35 + Math.random() * 0.2,
            maxLife: 0.55
        });
    }
}

function spawnRingParticle(x, y, color, maxR = 40) {
    if (!battle || battle.particles.length > 140) return;
    battle.particles.push({ type: 'ring', x, y, color, maxR, life: 0.38, maxLife: 0.38 });
}

function spawnEnOrbParticle(x, y) {
    if (!battle || battle.particles.length > 140) return;
    battle.particles.push({
        type: 'enOrb',
        x,
        y,
        targetX: 880,
        targetY: 28,
        life: 0.55,
        maxLife: 0.55
    });
}

function updateParticles(dt) {
    for (let i = battle.particles.length - 1; i >= 0; i--) {
        const pt = battle.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) {
            battle.particles.splice(i, 1);
            continue;
        }
        if (pt.type === 'text') {
            pt.y += pt.vy * dt;
        } else if (pt.type === 'spark') {
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vy += 180 * dt;
        } else if (pt.type === 'enOrb') {
            pt.x += (pt.targetX - pt.x) * Math.min(1, dt * 7);
            pt.y += (pt.targetY - pt.y) * Math.min(1, dt * 7);
        }
    }
}

function setStatusBanner(text, tone = '', duration = 2.5) {
    if (!battle) return;
    battle.bannerText = text;
    battle.bannerTone = tone;
    battle.bannerTimer = duration;
    const el = document.getElementById('td-status-banner');
    if (el) {
        el.textContent = text;
        el.className = `td-status-banner ${tone}`.trim();
    }
}

// ==========================================
// 2D HTML5 Canvas レンダラー（論理1000×260・DPR対応・真円補正）
// ==========================================

function resizeCanvas() {
    const wrap = document.getElementById('td-arena-wrap');
    const canvas = document.getElementById('td-canvas');
    if (!wrap || !canvas || !battle) return;
    const rect = wrap.getBoundingClientRect();
    const cssW = Math.max(300, Math.floor(rect.width));
    const cssH = Math.max(120, Math.floor(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
    battle.canvasScale = { cssW, cssH, dpr };
}

function renderBattleCanvas() {
    const canvas = document.getElementById('td-canvas');
    if (!canvas || !battle) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { cssW, cssH, dpr } = battle.canvasScale;
    const sx = cssW / WORLD_W;
    const sy = cssH / WORLD_H;
    // スマホ縦幅でも円が縦長に潰れない均一ユニットスケール
    const uScale = Math.min(sy, sx * 1.65);

    const px = (wx) => wx * sx;
    const py = (wy) => cssH - (WORLD_H - wy) * sy;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 画面シェイク
    if (battle.shakeTimer > 0) {
        const amp = 4.5 * (battle.shakeTimer / 0.45);
        ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2);
    }

    const theme = battle.stageObj.theme;

    // 1. パララックス風グラデーション背景（空・遠景の丘・近景・地面）
    const skyGrad = ctx.createLinearGradient(0, 0, 0, py(GROUND_Y));
    skyGrad.addColorStop(0, theme.skyTop);
    skyGrad.addColorStop(1, theme.skyBot);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, cssW, cssH);

    // 遠景の丘（波型シルエット）
    ctx.fillStyle = theme.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, py(GROUND_Y));
    for (let wx = 0; wx <= WORLD_W; wx += 40) {
        const h = 152 + Math.sin(wx * 0.008 + 1.2) * 24 + Math.cos(wx * 0.017) * 10;
        ctx.lineTo(px(wx), py(h));
    }
    ctx.lineTo(cssW, py(GROUND_Y));
    ctx.closePath();
    ctx.fill();

    // 近景の丘
    ctx.fillStyle = theme.hillNear;
    ctx.beginPath();
    ctx.moveTo(0, py(GROUND_Y));
    for (let wx = 0; wx <= WORLD_W; wx += 40) {
        const h = 178 + Math.sin(wx * 0.013 + 3.4) * 14;
        ctx.lineTo(px(wx), py(h));
    }
    ctx.lineTo(cssW, py(GROUND_Y));
    ctx.closePath();
    ctx.fill();

    // 地面レーン
    const groundTopY = py(GROUND_Y - 12);
    const gGrad = ctx.createLinearGradient(0, groundTopY, 0, cssH);
    gGrad.addColorStop(0, theme.groundTop);
    gGrad.addColorStop(1, theme.groundBot);
    ctx.fillStyle = gGrad;
    ctx.fillRect(0, groundTopY, cssW, cssH - groundTopY);

    // 地面レーン境界線
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, groundTopY);
    ctx.lineTo(cssW, groundTopY);
    ctx.stroke();

    // 敵突撃バフ時の赤オーバーレイ / フリーズ時の氷オーバーレイ
    if (battle.enemyRushTimer > 0) {
        ctx.fillStyle = `rgba(239, 68, 68, ${0.10 + Math.sin(battle.elapsed * 14) * 0.04})`;
        ctx.fillRect(0, 0, cssW, cssH);
    }
    if (battle.freezeTimer > 0) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.fillRect(0, 0, cssW, cssH);
    }

    // 2. 自城（左: x=70）＆ 敵城（右: x=930）
    drawCastle(ctx, px(PLAYER_CASTLE_X), py(GROUND_Y + 2), uScale, sx, true, '#2563eb', battle.playerCastleHp / battle.playerCastleMaxHp, battle.playerAvatarImg);
    drawCastle(ctx, px(ENEMY_CASTLE_X), py(GROUND_Y + 2), uScale, sx, false, theme.castle || '#dc2626', battle.enemyCastleHp / battle.enemyCastleMaxHp, battle.friendAvatarImg);

    // 自城5秒バリアドーム（PINCH_SHIELD）
    if (battle.castleBarrierTimer > 0) {
        ctx.save();
        ctx.strokeStyle = '#34d399';
        ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(px(PLAYER_CASTLE_X), py(GROUND_Y - 38), 54 * uScale, -Math.PI * 0.65, Math.PI * 0.45);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    // 3. ユニット描画（奥行きYソート）
    const allUnits = [...battle.allies, ...battle.enemies].sort((a, b) => a.laneY - b.laneY);
    for (const u of allUnits) {
        drawUnit(ctx, u, px, py, uScale);
    }

    // 4. 投射物描画
    for (const p of battle.projectiles) {
        const rx = px(p.x);
        const ry = py(p.y);
        ctx.save();
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(rx, ry, 5.5 * uScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5 * uScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // 5. パーティクル・キャノンビーム描画
    for (const pt of battle.particles) {
        const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
        ctx.save();
        if (pt.type === 'beam') {
            const beamY = py(GROUND_Y - 46);
            const beamH = (34 + (1 - alpha) * 26) * uScale;
            const grad = ctx.createLinearGradient(px(PLAYER_CASTLE_X), beamY, cssW, beamY);
            if (pt.attr === 'ALL') {
                grad.addColorStop(0, `rgba(244, 114, 182, ${alpha})`);
                grad.addColorStop(0.5, `rgba(250, 204, 21, ${alpha})`);
                grad.addColorStop(1, `rgba(56, 189, 248, ${alpha * 0.85})`);
            } else {
                grad.addColorStop(0, pt.color);
                grad.addColorStop(1, 'rgba(255,255,255,0.15)');
            }
            ctx.globalAlpha = alpha * 0.88;
            ctx.fillStyle = grad;
            ctx.fillRect(px(PLAYER_CASTLE_X + 18), beamY - beamH / 2, cssW - px(PLAYER_CASTLE_X + 18), beamH);
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = alpha * 0.7;
            ctx.fillRect(px(PLAYER_CASTLE_X + 18), beamY - beamH * 0.2, cssW - px(PLAYER_CASTLE_X + 18), beamH * 0.4);
        } else if (pt.type === 'ring') {
            const prog = 1 - alpha;
            ctx.strokeStyle = pt.color;
            ctx.globalAlpha = alpha;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(px(pt.x), py(pt.y), Math.max(4, pt.maxR * prog * uScale), 0, Math.PI * 2);
            ctx.stroke();
        } else if (pt.type === 'spark') {
            ctx.fillStyle = pt.color;
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(px(pt.x), py(pt.y), pt.size * uScale, 0, Math.PI * 2);
            ctx.fill();
        } else if (pt.type === 'enOrb') {
            ctx.fillStyle = '#fde047';
            ctx.shadowColor = '#38bdf8';
            ctx.shadowBlur = 8;
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(px(pt.x), py(pt.y), 5 * uScale, 0, Math.PI * 2);
            ctx.fill();
        } else if (pt.type === 'text') {
            ctx.globalAlpha = alpha;
            ctx.font = `900 ${Math.max(10, Math.round(pt.size * uScale))}px "BIZ UDPGothic", sans-serif`;
            ctx.textAlign = 'center';
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
            ctx.strokeText(pt.text, px(pt.x), py(pt.y));
            ctx.fillStyle = pt.color;
            ctx.fillText(pt.text, px(pt.x), py(pt.y));
        }
        ctx.restore();
    }

    ctx.restore();
}

function drawCastle(ctx, cx, baseY, uScale, sx, isAlly, baseColor, hpRatio, avatarImg) {
    const halfW = Math.min(34 * uScale, 54 * sx);
    const bodyH = 66 * uScale;
    const topY = baseY - bodyH;

    ctx.save();

    // 足元の影
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2, halfW * 1.15, 6 * uScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // 城本体（旧iOS/タブレット互換の角丸パス描画）
    const cornerR = Math.min(8 * uScale, halfW * 0.4);
    const leftX = cx - halfW;
    const rightX = cx + halfW;
    ctx.fillStyle = baseColor;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftX + cornerR, topY);
    ctx.lineTo(rightX - cornerR, topY);
    ctx.quadraticCurveTo(rightX, topY, rightX, topY + cornerR);
    ctx.lineTo(rightX, baseY);
    ctx.lineTo(leftX, baseY);
    ctx.lineTo(leftX, topY + cornerR);
    ctx.quadraticCurveTo(leftX, topY, leftX + cornerR, topY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 城の胸壁（凹凸）
    const merlonW = (halfW * 2) / 5;
    for (let i = 0; i < 5; i += 2) {
        ctx.fillStyle = baseColor;
        ctx.fillRect(cx - halfW + i * merlonW, topY - 8 * uScale, merlonW, 10 * uScale);
        ctx.strokeRect(cx - halfW + i * merlonW, topY - 8 * uScale, merlonW, 10 * uScale);
    }

    // 城門アーチ
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx, baseY - 12 * uScale, halfW * 0.38, Math.PI, 0);
    ctx.lineTo(cx + halfW * 0.38, baseY);
    ctx.lineTo(cx - halfW * 0.38, baseY);
    ctx.closePath();
    ctx.fill();

    // アバター（自城上 or フレンド敵城上）または紋章旗
    if (avatarImg) {
        const avR = 19 * uScale;
        const avY = topY - avR - 5 * uScale;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, avY, avR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.clip();
        ctx.drawImage(avatarImg, cx - avR, avY - avR, avR * 2, avR * 2);
        ctx.restore();
        ctx.strokeStyle = isAlly ? '#38bdf8' : '#fde047';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, avY, avR, 0, Math.PI * 2);
        ctx.stroke();
    } else {
        ctx.font = `${Math.max(14, Math.round(22 * uScale))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isAlly ? '🏰' : (battle.isEndless ? '🌀' : '🏯'), cx, topY - 16 * uScale);
    }

    // 城の上のミニHPバー
    const barW = halfW * 2.1;
    const barH = 6 * uScale;
    const barY = baseY + 5 * uScale;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(cx - barW / 2, barY, barW, barH);
    ctx.fillStyle = isAlly ? '#38bdf8' : '#ef4444';
    ctx.fillRect(cx - barW / 2, barY, barW * Math.max(0, Math.min(1, hpRatio)), barH);

    ctx.restore();
}

function drawUnit(ctx, u, px, py, uScale) {
    const isAlly = u.team === 'ally';
    const dir = isAlly ? 1 : -1;
    const r = u.radius * uScale;
    const baseGroundY = py(GROUND_Y + u.laneY);

    // 歩行バウンス / 攻撃ポップ / ノックバック弧
    const walkBob = (u.kbTimer <= 0 && u.atkAnim <= 0) ? Math.abs(Math.sin(u.animTime * 8.5)) * 3.5 * uScale : 0;
    const lungeX = u.atkAnim > 0 ? Math.sin(u.atkAnim * Math.PI) * 9 * uScale * dir : 0;
    const kbHopY = u.kbTimer > 0 ? Math.sin(Math.min(1, u.kbTimer / 0.38) * Math.PI) * 22 * uScale : 0;

    const cx = px(u.x) + lungeX;
    const cy = baseGroundY - r - walkBob - kbHopY;

    ctx.save();

    // 足元の影
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(px(u.x), baseGroundY, r * 0.85, Math.max(2.5, r * 0.26), 0, 0, Math.PI * 2);
    ctx.fill();

    // ALLオーラ・ヘイスト・突撃バフの外輪
    if (u.hasAtkAura || u.hasAuraBuff) {
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 4 * uScale, 0, Math.PI * 2);
        ctx.stroke();
    }
    if (isAlly && battle.allyHasteTimer > 0) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 3 * uScale, 0, Math.PI * 2);
        ctx.stroke();
    }
    if (!isAlly && battle.enemyRushTimer > 0) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + r + 2, cy - r * 0.4);
        ctx.lineTo(cx + r + 10 * uScale, cy - r * 0.4);
        ctx.moveTo(cx + r + 2, cy + r * 0.2);
        ctx.lineTo(cx + r + 12 * uScale, cy + r * 0.2);
        ctx.stroke();
    }

    // キャラ円形フレーム本体
    const cachedImg = u.charId ? _charaImgMap.get(String(u.charId)) : null;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = isAlly ? '#1e293b' : '#3f1d2e';
    ctx.fill();
    ctx.clip();

    if (cachedImg) {
        ctx.drawImage(cachedImg, cx - r, cy - r, r * 2, r * 2);
    } else {
        // 鮮明なグラデーション円＋絵文字フォールバック
        const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
        g.addColorStop(0, u.ring);
        g.addColorStop(1, u.color);
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        ctx.font = `${Math.max(12, Math.round(r * 1.15))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(u.emoji, cx, cy + 1);
    }

    // 被弾白フラッシュ
    if (u.hitFlash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${Math.min(0.75, u.hitFlash * 3)})`;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();

    // 属性リング枠
    ctx.strokeStyle = u.isBoss ? '#fde047' : (isAlly ? u.color : '#f43f5e');
    ctx.lineWidth = u.isBoss ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    // 近接攻撃時の斬撃弧
    if (u.atkAnim > 0.45 && u.range < 85) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx + dir * r * 0.8, cy, r * 0.9, isAlly ? -0.9 : Math.PI - 0.9, isAlly ? 0.9 : Math.PI + 0.9);
        ctx.stroke();
    }

    // スロウ / 氷結状態エフェクト
    if (!isAlly && battle.freezeTimer > 0) {
        ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.8;
        ctx.fillRect(cx - r * 1.05, cy - r * 1.05, r * 2.1, r * 2.1);
        ctx.strokeRect(cx - r * 1.05, cy - r * 1.05, r * 2.1, r * 2.1);
    } else if (u.slowTimer > 0) {
        ctx.font = `${Math.max(9, Math.round(12 * uScale))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('❄️', cx + r * 0.75, cy - r * 0.75);
    }

    // ボス王冠＆名前
    if (u.isBoss) {
        ctx.font = `${Math.max(11, Math.round(15 * uScale))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('👑', cx, cy - r - 9 * uScale);
    }

    // ミニHPバー（ダメージを受けているかボスの場合表示）
    if (u.hp < u.maxHp || u.isBoss) {
        const bw = Math.max(22, r * 2.1);
        const bh = Math.max(3.5, 4.5 * uScale);
        const bx = cx - bw / 2;
        const by = cy - r - (u.isBoss ? 7 : 6) * uScale;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = isAlly ? '#4ade80' : '#f43f5e';
        ctx.fillRect(bx, by, bw * Math.max(0, Math.min(1, u.hp / u.maxHp)), bh);
    }

    ctx.restore();
}

// ==========================================
// バトルUI更新（ヘッダー・HUD・6枠出撃バー・タイマー）
// ==========================================

function buildDeployBarDom() {
    const bar = document.getElementById('td-deploy-bar');
    if (!bar || !battle) return;

    const slotBtns = bar.querySelectorAll('.td-slot-btn[data-slot]');
    slotBtns.forEach((btn, idx) => {
        const spec = battle.slots[idx];
        if (!spec) {
            btn.className = 'td-slot-btn empty';
            btn.disabled = true;
            btn.innerHTML = '<span>空き</span>';
            return;
        }
        btn.className = `td-slot-btn attr-${spec.primaryRole}`;
        btn.disabled = false;
        btn.innerHTML = `
            <span class="td-slot-attr-dot">${spec.roleDef.emoji}</span>
            ${idx === 0 ? '<span class="td-slot-leader-dot">👑</span>' : ''}
            <div class="td-slot-thumb ring-${spec.primaryRole}">${renderCharaVisualHtml(spec.master, 34)}</div>
            <span class="td-slot-cost">${spec.enCost}EN</span>
            <div class="td-cd-mask hidden" data-cd-mask="${idx}">
                <span class="td-cd-text" data-cd-text="${idx}"></span>
            </div>
        `;
    });

    // キャノンボタンラベル
    const cIcon = document.getElementById('td-cannon-icon');
    const cLabel = document.getElementById('td-cannon-label');
    if (cIcon) cIcon.textContent = battle.cannonDef.emoji;
    if (cLabel) cLabel.textContent = battle.cannonDef.short;
}

function updateBattleHeaderUI() {
    if (!battle) return;
    const stageLabel = document.getElementById('td-stage-label');
    if (stageLabel) {
        if (battle.isEndless) stageLabel.textContent = `Wave ${battle.wave}`;
        else if (battle.isFriend) stageLabel.textContent = '🤝 QR戦';
        else stageLabel.textContent = `ST.${battle.stageObj.id} ${battle.stageObj.shortName}`;
    }

    const allyPct = Math.max(0, Math.min(100, (battle.playerCastleHp / battle.playerCastleMaxHp) * 100));
    const enemyPct = Math.max(0, Math.min(100, (battle.enemyCastleHp / battle.enemyCastleMaxHp) * 100));

    const allyBar = document.getElementById('td-ally-castle-bar');
    const enemyBar = document.getElementById('td-enemy-castle-bar');
    const allyTxt = document.getElementById('td-ally-hp-text');
    const enemyTxt = document.getElementById('td-enemy-hp-text');
    const enemyName = document.getElementById('td-enemy-castle-name');

    if (allyBar) {
        allyBar.style.width = `${allyPct.toFixed(1)}%`;
        allyBar.classList.toggle('danger', allyPct <= 25);
    }
    if (enemyBar) enemyBar.style.width = `${enemyPct.toFixed(1)}%`;
    if (allyTxt) allyTxt.textContent = `${Math.ceil(battle.playerCastleHp)}`;
    if (enemyTxt) enemyTxt.textContent = `${Math.ceil(battle.enemyCastleHp)}`;
    if (enemyName) enemyName.textContent = battle.isEndless ? `🌀 Gate W${battle.wave}` : (battle.isFriend ? '🤝 フレンド城' : '🏯 敵城');
}

function updateHudChipsUI() {
    if (!battle) return;
    const allyCount = document.getElementById('td-ally-count-chip');
    const enemyCount = document.getElementById('td-enemy-count-chip');
    const comboChip = document.getElementById('td-combo-chip');
    const enText = document.getElementById('td-en-text');
    const enFill = document.getElementById('td-en-fill');

    if (allyCount) {
        const atCap = battle.allies.length >= MAX_ALLIES;
        allyCount.textContent = atCap ? `味方 ${battle.allies.length}/${MAX_ALLIES} 上限` : `味方 ${battle.allies.length}/${MAX_ALLIES}`;
        allyCount.style.borderColor = atCap ? '#f59e0b' : '';
        allyCount.style.color = atCap ? '#fde047' : '';
    }
    if (enemyCount) enemyCount.textContent = `敵 ${battle.enemies.length}/${MAX_ENEMIES}`;

    if (comboChip) {
        if (battle.combo >= 1) {
            const atkPct = Math.min(battle.combo * 2, 40);
            const cdPct = Math.min(battle.combo * 1.5, 30).toFixed(0);
            comboChip.textContent = `🔥 ${battle.combo}コンボ ATK+${atkPct}% CD-${cdPct}%`;
            comboChip.classList.remove('hidden');
        } else {
            comboChip.classList.add('hidden');
        }
    }

    const enInt = Math.floor(battle.en);
    if (enText) enText.textContent = `${enInt} / ${battle.maxEn}`;
    if (enFill) enFill.style.width = `${Math.min(100, (battle.en / battle.maxEn) * 100).toFixed(1)}%`;
}

function updateDeployBarUI() {
    if (!battle) return;
    const bar = document.getElementById('td-deploy-bar');
    if (!bar) return;

    const atCap = battle.allies.length >= MAX_ALLIES;
    const slotBtns = bar.querySelectorAll('.td-slot-btn[data-slot]');
    let hasReadySlot = false;

    slotBtns.forEach((btn, idx) => {
        const spec = battle.slots[idx];
        if (!spec) return;
        const cooling = spec.cdLeft > 0;
        const canAfford = battle.en >= spec.enCost;
        const ready = !cooling && canAfford && !atCap && battle.phase === 'playing';
        if (ready) hasReadySlot = true;

        btn.classList.toggle('ready', ready);
        btn.classList.toggle('no-en', !cooling && (!canAfford || atCap));
        btn.disabled = cooling || !canAfford || atCap || battle.phase !== 'playing';

        const mask = btn.querySelector(`[data-cd-mask="${idx}"]`);
        const cdTxt = btn.querySelector(`[data-cd-text="${idx}"]`);
        if (mask && cdTxt) {
            if (cooling) {
                const ratio = Math.max(0, Math.min(1, spec.cdLeft / Math.max(0.1, spec.cdMax)));
                mask.style.setProperty('--cd-deg', `${Math.round(ratio * 360)}deg`);
                mask.classList.remove('hidden');
                cdTxt.textContent = `${spec.cdLeft.toFixed(1)}`;
            } else {
                mask.classList.add('hidden');
            }
        }
    });

    // Layer 3 コンテキストヒント：出撃可能なのに味方が0体のときタップを誘導
    const fb = document.getElementById('td-quiz-feedback');
    if (fb && !fb.classList.contains('ok') && !fb.classList.contains('ng')) {
        if (battle.phase === 'playing' && battle.allies.length === 0 && hasReadySlot) {
            fb.textContent = '👆 光っている キャラのボタンを おして だそう！';
            fb.classList.add('is-coach-tip');
        } else if (fb.classList.contains('is-coach-tip')) {
            fb.classList.remove('is-coach-tip');
            fb.textContent = 'クイズに こたえて EN をためよう！';
        }
    }

    // SP拠点キャノンボタン更新
    const cannonBtn = document.getElementById('td-cannon-btn');
    const pips = document.querySelectorAll('#td-cannon-pips .td-sp-pip');
    pips.forEach((pip, i) => pip.classList.toggle('filled', i < battle.sp));
    if (cannonBtn) {
        const spReady = battle.sp >= 1 && battle.phase === 'playing' && !battle.isPaused;
        cannonBtn.disabled = !spReady;
        cannonBtn.classList.toggle('ready', spReady);
    }
}

function updateQuizTimerUI() {
    if (!battle) return;
    const ratio = Math.max(0, Math.min(1, battle.quizTimeLeft / Math.max(0.1, battle.quizMaxTime)));
    const fill = document.getElementById('td-timer-fill');
    const num = document.getElementById('td-timer-num');
    const hint = document.getElementById('td-speed-hint');

    if (fill) {
        fill.style.width = `${(ratio * 100).toFixed(1)}%`;
        fill.classList.toggle('danger', ratio < 0.35);
    }
    if (num) num.textContent = `${battle.quizTimeLeft.toFixed(1)}s`;
    if (hint) {
        if (ratio >= 0.70) {
            hint.textContent = '⚡速答 +30EN';
            hint.className = 'td-speed-hint';
        } else if (ratio >= 0.35) {
            hint.textContent = '✨通常 +22EN';
            hint.className = 'td-speed-hint normal';
        } else {
            hint.textContent = '👍慎重 +15EN';
            hint.className = 'td-speed-hint slow';
        }
    }
}

// ==========================================
// ポーズ・再開・リトライ・撤退
// ==========================================

function togglePause(forcePause = null) {
    if (!battle || battle.phase !== 'playing') return;
    const nextPaused = forcePause !== null ? Boolean(forcePause) : !battle.isPaused;
    if (nextPaused === battle.isPaused) return;

    battle.isPaused = nextPaused;
    const overlay = document.getElementById('td-pause-overlay');

    if (battle.isPaused) {
        stopBGM();
        const hpPct = Math.round((battle.playerCastleHp / battle.playerCastleMaxHp) * 100);
        const accPct = battle.totalAnswered > 0 ? Math.round((battle.correctCount / battle.totalAnswered) * 100) : 100;
        const statsEl = document.getElementById('td-pause-stats');
        if (statsEl) {
            statsEl.innerHTML = `
                <div>🏰 自城HP: <b>${hpPct}%</b></div>
                <div>📝 正答率: <b>${accPct}%</b></div>
                <div>🔥 最大コンボ: <b>${battle.maxCombo}</b></div>
                <div>💥 撃破数: <b>${battle.enemiesDefeated}体</b></div>
            `;
        }
        updatePauseMuteButton();
        overlay?.classList.remove('hidden');
    } else {
        overlay?.classList.add('hidden');
        battle.lastTimestamp = performance.now();
        playBGM('battle');
    }
}

function resumeBattle() {
    togglePause(false);
}

function updatePauseMuteButton() {
    const btn = document.getElementById('td-pause-mute-btn');
    if (btn) {
        btn.textContent = runtimeState.isMuted ? '🔇 音量: OFF' : '🔊 音量: ON';
    }
}

function toggleBattleMute() {
    toggleMute();
    if (battle && battle.isPaused) {
        // ポーズ中にミュート解除してもBGMは再開時にならす
        stopBGM();
    }
    updatePauseMuteButton();
}

function retryBattle() {
    document.getElementById('td-pause-overlay')?.classList.add('hidden');
    document.getElementById('td-result-overlay')?.classList.add('hidden');
    startBattle();
}

async function retreatBattle() {
    const ok = await showConfirm('バトルから撤退しますか？\n（これまでの進行に応じた途中報酬XPがもらえます）');
    if (!ok) return;
    document.getElementById('td-pause-overlay')?.classList.add('hidden');
    finishBattle('retreat');
}

// ==========================================
// 決着・★3評価・報酬＆途中保証・永続化
// ==========================================

function finishBattle(outcome) {
    if (!battle || battle.phase === 'finished') return;
    const snap = battle;
    cleanupBattleLoop();
    snap.phase = 'finished';

    const defState = ensureDefenseState();
    const isWin = outcome === 'win';
    const isRetreat = outcome === 'retreat';

    const allyHpPct = Math.round((snap.playerCastleHp / snap.playerCastleMaxHp) * 100);
    const enemyDmgRatio = Math.max(0, Math.min(1, 1 - (snap.enemyCastleHp / snap.enemyCastleMaxHp)));
    const accRatio = snap.totalAnswered > 0 ? (snap.correctCount / snap.totalAnswered) : 1.0;
    const accPct = Math.round(accRatio * 100);

    // ★評価（Stage 1..10）
    let stars = 0;
    let firstStar3Bonus = 0;
    if (!snap.isEndless && !snap.isFriend && isWin) {
        stars = 1;
        if (allyHpPct >= 50) stars = 2;
        if (allyHpPct >= 80 && accRatio >= 0.80) stars = 3;

        const prevStars = Number(defState.stageStars?.[String(snap.stageObj.id)]) || 0;
        if (stars === 3 && prevStars < 3) {
            firstStar3Bonus = 2000;
        }
        defState.stageStars[String(snap.stageObj.id)] = Math.max(prevStars, stars);
        defState.maxClearedStage = Math.max(defState.maxClearedStage || 0, snap.stageObj.id);
        defState.totalWins = (defState.totalWins || 0) + 1;
    } else if (snap.isFriend && isWin) {
        stars = 3;
        defState.totalWins = (defState.totalWins || 0) + 1;
    } else if (snap.isEndless) {
        const prevBest = Number(defState.endlessBestWave) || 0;
        defState.endlessBestWave = Math.max(prevBest, snap.wave);
        if (snap.wave >= 3) {
            defState.totalWins = (defState.totalWins || 0) + 1;
        }
    }

    // XP算出（仕様 3.5準拠）
    const gradeMult = getGradeMultiplier(snap.grade || '小3');
    const expEquipMult = 1.0 + (snap.shopBonus?.exp || 0);
    const studyelMult = snap.studyelXpMultCount > 0
        ? (snap.studyelXpMultSum / snap.studyelXpMultCount)
        : 1.0;

    let earnedXp = 0;
    let redPages = 0;
    let bluePages = 0;
    let isPartial = false;

    if (snap.isEndless) {
        const waveBase = 750 + snap.wave * 420 + Math.min(600, snap.enemiesDefeated * 12);
        earnedXp = Math.min(8000, Math.round(waveBase * gradeMult * expEquipMult * studyelMult));
        const totalDrop = Math.min(5, Math.max(0, Math.floor(snap.wave / 2)));
        redPages = Math.ceil(totalDrop / 2);
        bluePages = Math.floor(totalDrop / 2);
    } else if (snap.isFriend) {
        const fullXp = Math.round((1600 + (snap.friendEnemySpecs?.length || 1) * 180) * gradeMult * expEquipMult * studyelMult);
        if (isWin) {
            earnedXp = fullXp;
            redPages = FRIEND_STAGE_META.drops.red;
            bluePages = FRIEND_STAGE_META.drops.blue;
        } else {
            isPartial = true;
            const ratio = calcPartialRewardRatio(enemyDmgRatio, snap.enemiesDefeated, snap.correctCount);
            earnedXp = Math.floor(fullXp * ratio);
        }
    } else {
        const stageNum = snap.stageObj.id;
        const fullXp = Math.round((1200 + stageNum * 350) * gradeMult * expEquipMult * studyelMult);
        if (isWin) {
            earnedXp = fullXp + firstStar3Bonus;
            redPages = snap.stageObj.drops.red;
            bluePages = snap.stageObj.drops.blue;
        } else {
            isPartial = true;
            const ratio = calcPartialRewardRatio(enemyDmgRatio, snap.enemiesDefeated, snap.correctCount);
            earnedXp = Math.floor(fullXp * ratio);
        }
    }

    playSE(isWin || (snap.isEndless && snap.wave >= 2) ? 'win' : 'lose');

    // 共通統計・ミッション・称号・セーブ＆クラウド同期
    finalizeAdventurePlay({
        earnedXp,
        isWin: isWin || (snap.isEndless && snap.wave >= 3),
        redPages,
        bluePages
    });

    // リザルトモーダル描画
    renderResultModal(snap, {
        outcome,
        isWin,
        isRetreat,
        stars,
        firstStar3Bonus,
        allyHpPct,
        accPct,
        earnedXp,
        redPages,
        bluePages,
        isPartial
    });
}

function calcPartialRewardRatio(enemyDmgRatio, enemiesDefeated, correctCount) {
    const killRatio = Math.min(1, enemiesDefeated / 14);
    const raw = enemyDmgRatio * 0.45 + killRatio * 0.25;
    const minGuarantee = correctCount > 0 ? 0.15 : 0;
    return Math.min(0.60, Math.max(minGuarantee, raw));
}

function renderResultModal(snap, r) {
    const titleEl = document.getElementById('td-result-title');
    const subEl = document.getElementById('td-result-subtitle');
    const starsEl = document.getElementById('td-result-stars');
    const critEl = document.getElementById('td-result-criteria');
    const gridEl = document.getElementById('td-result-grid');
    const rewardEl = document.getElementById('td-result-reward');
    const nextBtn = document.getElementById('td-result-next-btn');

    if (titleEl) {
        if (snap.isEndless) {
            titleEl.textContent = `♾️ Wave ${snap.wave} 到達！`;
            titleEl.className = 'm-0 text-purple';
        } else if (r.isWin) {
            titleEl.textContent = '🎉 VICTORY!';
            titleEl.className = 'm-0 text-green';
        } else if (r.isRetreat) {
            titleEl.textContent = '🏳️ 撤退しました';
            titleEl.className = 'm-0 text-orange';
        } else {
            titleEl.textContent = '💥 DEFEAT...';
            titleEl.className = 'm-0 text-red';
        }
    }

    if (subEl) {
        subEl.textContent = snap.isEndless
            ? `エンドレス防衛 最高記録: Wave ${gameState.defense?.endlessBestWave || snap.wave}`
            : (snap.isFriend ? 'フレンド軍団迎撃ステージ' : `Stage ${snap.stageObj.id}：${snap.stageObj.name}`);
    }

    if (starsEl && critEl) {
        if (!snap.isEndless && !snap.isFriend) {
            starsEl.classList.remove('hidden');
            starsEl.innerHTML = [1, 2, 3].map(n =>
                `<span class="${n <= r.stars ? 'lit' : 'dim'}">★</span>`
            ).join('');
            critEl.classList.remove('hidden');
            critEl.innerHTML = `
                <div class="${r.isWin ? 'ok' : ''}">${r.isWin ? '✅' : '⬜'} ★1：ステージクリア</div>
                <div class="${r.isWin && r.allyHpPct >= 50 ? 'ok' : ''}">${r.isWin && r.allyHpPct >= 50 ? '✅' : '⬜'} ★2：自城HP 50%以上でクリア（結果: ${r.allyHpPct}%）</div>
                <div class="${r.isWin && r.allyHpPct >= 80 && r.accPct >= 80 ? 'ok' : ''}">${r.isWin && r.allyHpPct >= 80 && r.accPct >= 80 ? '✅' : '⬜'} ★3：自城HP 80%以上 ＆ 正答率 80%以上（結果: ${r.accPct}%）</div>
            `;
        } else {
            starsEl.classList.add('hidden');
            critEl.classList.add('hidden');
        }
    }

    if (gridEl) {
        gridEl.innerHTML = `
            <div class="td-result-stat">🏰 自城残りHP<b>${r.allyHpPct}%</b></div>
            <div class="td-result-stat">📝 クイズ正答率<b>${r.accPct}% (${snap.correctCount}/${snap.totalAnswered})</b></div>
            <div class="td-result-stat">🔥 最大コンボ<b>${snap.maxCombo}</b></div>
            <div class="td-result-stat">💥 撃破した敵<b>${snap.enemiesDefeated}体</b></div>
        `;
    }

    if (rewardEl) {
        const dropTexts = [];
        if (r.redPages > 0) dropTexts.push(`📕 赤のページ +${r.redPages}`);
        if (r.bluePages > 0) dropTexts.push(`📘 青のページ +${r.bluePages}`);
        const bonusLine = r.firstStar3Bonus > 0
            ? `<div class="td-reward-sub">🌟 初回★3クリアボーナス +2,000 XP 込み！</div>`
            : (r.isPartial ? `<div class="td-reward-sub">🛡️ 途中保証XP支給（敗北・撤退でも安心！）</div>` : '');
        rewardEl.innerHTML = `
            <div class="td-reward-xp">獲得XP：+${formatJaNumber(r.earnedXp)} XP</div>
            ${bonusLine}
            ${dropTexts.length > 0 ? `<div class="td-reward-sub">ドロップ：${dropTexts.join(' ／ ')}</div>` : ''}
        `;
    }

    if (nextBtn) {
        const hasNext = r.isWin && !snap.isEndless && !snap.isFriend && snap.stageObj.id < 10;
        nextBtn.classList.toggle('hidden', !hasNext);
    }

    document.getElementById('td-result-overlay')?.classList.remove('hidden');
}

function nextStageFromResult() {
    if (battle && !battle.isEndless && !battle.isFriend && battle.stageObj.id < 10) {
        _selectedStage = battle.stageObj.id + 1;
    }
    document.getElementById('td-result-overlay')?.classList.add('hidden');
    startBattle();
}

function backToSetupFromResult() {
    cleanupBattleLoop();
    document.getElementById('td-result-overlay')?.classList.add('hidden');
    document.getElementById('td-pause-overlay')?.classList.add('hidden');
    document.getElementById('td-screen')?.classList.add('hidden');
    document.getElementById('title-screen')?.classList.remove('hidden');
    openDefenseSetup({ keepFriend: Boolean(_friendChallenge) });
}

function backToTitle() {
    cleanupBattleLoop();
    document.getElementById('td-result-overlay')?.classList.add('hidden');
    document.getElementById('td-pause-overlay')?.classList.add('hidden');
    document.getElementById('td-deck-overlay')?.classList.add('hidden');
    document.getElementById('td-setup-overlay')?.classList.add('hidden');
    document.getElementById('td-screen')?.classList.add('hidden');
    document.getElementById('title-screen')?.classList.remove('hidden');

    if (typeof window !== 'undefined') {
        if (typeof window.updateTitleInfo === 'function') window.updateTitleInfo();
        if (typeof window.updateAllXpDisplays === 'function') window.updateAllXpDisplays();
        if (typeof window.updateCategoryBadges === 'function') window.updateCategoryBadges();
    }
}

// ==========================================
// 公開ネームスペース
// ==========================================

export const DefenseEngine = {
    init: initDefenseEngine,
    openSetup: openDefenseSetup,
    closeSetup: closeDefenseSetup,
    openDeckEditor,
    closeDeckEditor,
    autoBuildDeck,
    selectDeckSlot,
    assignDeckChara,
    removeDeckSlot,
    saveDeck,
    selectStage,
    startBattle,
    togglePause,
    resumeBattle,
    retryBattle,
    retreatBattle,
    backToSetupFromResult,
    backToTitle,
    nextStageFromResult,
    deploySlot,
    fireCannon,
    openShareModal,
    clearFriendChallenge,
    openGuide,
    toggleBattleMute
};
