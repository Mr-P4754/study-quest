// ==========================================
// js/tycoon-engine.js
// Phase 3: 『スタディ・タイクーン（文房具ベース）』エンジン
// 完全学習連動の秘密基地育成・シナジー構築・フィーバー5問・ノーリスク怪盗＆フレンドQR潜入
// ==========================================

import {
    gameState,
    saveGame,
    scheduleSaveGame,
    getDefaultTycoonState,
    normalizeTycoonState
} from './state.js?v=12.4.0';

import {
    playSE,
    stopBGM,
    getDisplayName,
    getRarityIndex
} from './utils.js?v=12.4.0';

import {
    showAlert,
    showConfirm,
    GuideModule,
    closeAllCategoryModals,
    updateTitleInfo,
    updateCategoryBadges
} from './ui-manager.js?v=12.4.0';

import {
    getGradeWeight,
    getStudyelSvgDataUri,
    getActiveCategory,
    getStageName
} from './studyel-engine.js?v=12.4.0';

import {
    generateAvatarSvg,
    AVATAR_MESSAGES
} from './avatar-engine.js?v=12.4.0';

import {
    loadQuestionPool,
    pickNextQuestion,
    recordAnswerResult,
    finalizeAdventurePlay,
    populateGradeSelect,
    populateSubjectSelect,
    getCharaMaster,
    getCharaInv,
    getCharaRarity,
    getCharaSkillsList,
    getAttrEmoji,
    getOwnedCharaEntries,
    renderCharaVisualHtml,
    formatJaNumber
} from './quiz-adapter.js?v=12.4.0';

import {
    packAvatarCode,
    unpackAvatarCode,
    registerShareHandler,
    openQrShareModal
} from './qr-share-core.js?v=12.4.0';

import {
    openAdventureTutorial,
    maybeShowFirstTimeTutorial,
    startAdventureSpotlightTour,
    maybeRunFirstTimeSpotlight
} from './adventure-tutorial.js?v=12.4.0';

// ==========================================
// 定数・バランス設定（完全学習連動・独立BC経済・ノーリスク）
// ==========================================

const RARITY_BC_BASE = {
    N: 15,
    R: 35,
    SR: 80,
    SSR: 180,
    UR: 450
};

const PEDESTAL_TYPES = {
    FREE: { id: 'FREE', code: 0, icon: '⬜', name: 'フリー台座', short: 'フリー', desc: 'どのキャラでも自由に飾れる基本台座' },
    ATK:  { id: 'ATK',  code: 1, icon: '🔥', name: '炎コーナー', short: '炎ATK', desc: '炎(ATK)キャラを同行・隣接で2体以上並べると各+20%！' },
    TIME: { id: 'TIME', code: 2, icon: '💧', name: '水コーナー', short: '水TIME', desc: '水(TIME)キャラを同行・隣接で2体以上並べると各+20%！' },
    EXP:  { id: 'EXP',  code: 3, icon: '⚡', name: '雷コーナー', short: '雷EXP', desc: '雷(EXP)キャラを同行・隣接で2体以上並べると各+20%！' },
    OSHI: { id: 'OSHI', code: 4, icon: '👑', name: '推し特設台座', short: '推し👑', desc: 'お気に入りキャラを特大スポットライト展示！生産力×2.0！' }
};

const PEDESTAL_CODE_TO_ID = ['FREE', 'ATK', 'TIME', 'EXP', 'OSHI'];

// 区画解放コスト（5区画目〜16区画目）
const PLOT_UNLOCK_COSTS = {
    5: 150,
    6: 350,
    7: 700,
    8: 1300,
    9: 2400,
    10: 4200,
    11: 7000,
    12: 11000,
    13: 18000,
    14: 28000,
    15: 42000,
    16: 65000
};

// 台座LvUPコスト（現在Lv → 次Lv）
const PEDESTAL_UPGRADE_COSTS = {
    1: 300,
    2: 1200,
    3: 4000,
    4: 12000
};

// 基地テーマ定義（5種）
const TYCOON_THEMES = [
    {
        id: 'wood_room',
        index: 0,
        name: '木のおうち',
        icon: '🏡',
        cost: 0,
        rebirthUnlock: 0,
        desc: 'ぬくもりあふれる木の秘密基地。勉強のあとにほっと一息！',
        decos: ['🪴', '📚', '🖼️', '☀️'],
        previewBg: 'linear-gradient(135deg, #92400e, #d97706)'
    },
    {
        id: 'candy_castle',
        index: 1,
        name: 'お菓子の城',
        icon: '🍬',
        cost: 2500,
        rebirthUnlock: 1,
        desc: 'あまい香りのスイーツ王国！キラキラかわいい推し活ルーム♪',
        decos: ['🍭', '🧁', '🍩', '🎀'],
        previewBg: 'linear-gradient(135deg, #f472b6, #fbcfe8)'
    },
    {
        id: 'space_station',
        index: 2,
        name: '宇宙ステーション',
        icon: '🚀',
        cost: 12000,
        rebirthUnlock: 2,
        desc: '満天の星空を見渡す無重力ベース！銀河の文房具コレクション！',
        decos: ['🪐', '🛰️', '🌟', '🛸'],
        previewBg: 'linear-gradient(135deg, #1e1b4b, #312e81)'
    },
    {
        id: 'cyber_base',
        index: 3,
        name: 'サイバー秘密基地',
        icon: '⚡',
        cost: 35000,
        rebirthUnlock: 3,
        desc: 'ネオンが輝く未来のハイテク司令室！データと光の最強拠点！',
        decos: ['💠', '⚡', '🤖', '🔮'],
        previewBg: 'linear-gradient(135deg, #083344, #701a75)'
    },
    {
        id: 'sakura_garden',
        index: 4,
        name: 'さくら庭園',
        icon: '🌸',
        cost: 80000,
        rebirthUnlock: 4,
        desc: '満開の桜が舞い散る雅な和風庭園。極めし者のやすらぎ基地！',
        decos: ['🌸', '🏮', '🎋', '🍡'],
        previewBg: 'linear-gradient(135deg, #be185d, #fda4af)'
    }
];

const FEVER_COMBO_MULTS = [1.5, 2.0, 3.0, 4.0, 5.0];
const FEVER_FAST_MULT = 1.3;
const DAILY_PAGE_LIMIT = 5;
const DAILY_RAID_PAGE_LIMIT = 5;
const PAGE_ESCALATION_MULTS = [1.0, 1.35, 1.75, 2.25, 3.0];
const RAID_TRIGGER_COUNT = 15;
const STORED_BC_CAP_MULTIPLIER = 500;
const QUIZ_TIME_LIMIT_SEC = 15;

const PET_QUOTES = [
    'なでてくれてありがとう！💖',
    'クイズ正解でBCたくさん作るよ！🪙',
    'この秘密基地、だいすき！✨',
    '今日もいっしょに勉強がんばろう！📚',
    'フィーバー学習で一気に稼ごうぜ！⚡',
    'キラキラの台座、さいこー！🌟',
    '次の増築がたのしみだな〜！🔨'
];

const STUDYEL_BASE_QUOTES = [
    '基地のみんなを応援してるよ！✨',
    'クイズを解くほど基地が大きくなるね！📖',
    'わたしのバフでBC生産アップ中だよ♪',
    'コツコツ勉強がいちばんの近道だよ！🌟'
];

// ==========================================
// 内部ランタイム状態
// ==========================================

let _initialized = false;
let _selectedPlotIndex = 0;
let _plotFilterAttr = 'ALL';
let _upgradeTab = 'plots';
let _friendTab = 'visit';
let _loadedFriendBase = null;
let _quizRunSeq = 0;

const _quizState = {
    active: false,
    mode: 'fever', // 'fever' | 'raid' | 'friend'
    grade: '',
    subject: 'ALL',
    pool: null,
    totalQ: 5,
    qIndex: 0,
    correctCount: 0,
    combo: 0,
    earnedBc: 0,
    fastCount: 0,
    timeLeft: QUIZ_TIME_LIMIT_SEC,
    maxTime: QUIZ_TIME_LIMIT_SEC,
    currentQ: null,
    locked: false,
    timerId: null,
    nextTimerId: null,
    lastTickAt: 0
};

let _toastTimerId = null;

// ==========================================
// 共通ユーティリティ
// ==========================================

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function ensureTycoonState() {
    if (!gameState.tycoon || typeof gameState.tycoon !== 'object') {
        gameState.tycoon = getDefaultTycoonState();
    } else if (!Array.isArray(gameState.tycoon.plots) || gameState.tycoon.plots.length !== 16) {
        gameState.tycoon = normalizeTycoonState(gameState.tycoon);
    }
    if (!gameState.inventory || typeof gameState.inventory !== 'object') {
        gameState.inventory = { redPages: 0, bluePages: 0, xpBookSmall: 0, xpBookMedium: 0, xpBookLarge: 0 };
    }
    // 初期キャラ配置ガード：未所持IDが残っていればクリア（インベントリ未読込時は保持）
    const ty = gameState.tycoon;
    const invMap = gameState.charaInventory || {};
    const hasInv = Object.keys(invMap).length > 0;
    const seen = new Set();
    for (let i = 0; i < 16; i++) {
        const p = ty.plots[i];
        if (!p) {
            ty.plots[i] = { c: null, lv: 1, t: i === 0 ? 'OSHI' : 'FREE' };
            continue;
        }
        if (p.c) {
            const idStr = String(p.c);
            if ((hasInv && !invMap[idStr]) || seen.has(idStr) || i >= ty.unlockedPlots) {
                p.c = null;
            } else {
                p.c = idStr;
                seen.add(idStr);
            }
        }
        p.lv = Math.min(5, Math.max(1, parseInt(p.lv, 10) || 1));
        if (!PEDESTAL_TYPES[p.t]) p.t = i === 0 ? 'OSHI' : 'FREE';
    }
    // 日次カウント（ページ交換・最高生産力ピーク・怪盗撃退ページ）の日付リセット
    const today = getTodayStr();
    if (!ty.dailyPageExchanged || ty.dailyPageExchanged.date !== today) {
        ty.dailyPageExchanged = { date: today, count: 0 };
    }
    if (!ty.dailyPeakPerQuiz || ty.dailyPeakPerQuiz.date !== today) {
        ty.dailyPeakPerQuiz = { date: today, value: 0 };
    }
    if (!ty.dailyRaidPages || ty.dailyRaidPages.date !== today) {
        ty.dailyRaidPages = { date: today, count: 0 };
    }
    if (!Array.isArray(ty.stamps)) ty.stamps = [];
    if (ty.stamps.length > 30) ty.stamps = ty.stamps.slice(-30);
    return ty;
}

function getThemeDef(themeId) {
    return TYCOON_THEMES.find(t => t.id === themeId) || TYCOON_THEMES[0];
}

function getMaxOshiSlots(ty = null) {
    const state = ty || ensureTycoonState();
    return (Number(state.rebirths) || 0) >= 1 ? 2 : 1;
}

function getRebirthCost(rebirths = 0) {
    return Math.floor(50000 * Math.pow(3.5, Math.max(0, Number(rebirths) || 0)));
}

function getNextPlotUnlockCost(unlockedPlots) {
    const nextPlotNum = Number(unlockedPlots) + 1;
    return PLOT_UNLOCK_COSTS[nextPlotNum] || null;
}

function getPedestalUpgradeCost(lv) {
    return PEDESTAL_UPGRADE_COSTS[Number(lv)] || null;
}

/**
 * スタディエルのマスコット常時バフ（+10%〜+30%）を計算
 */
function getStudyelBuffInfo() {
    const st = gameState.studyel || { stage: 1, generation: 1 };
    const stage = Math.min(5, Math.max(1, parseInt(st.stage, 10) || 1));
    const gen = Math.max(1, parseInt(st.generation, 10) || 1);
    const stagePctMap = { 1: 10, 2: 15, 3: 20, 4: 25, 5: 30 };
    const rawPct = (stagePctMap[stage] || 10) + Math.min(6, (gen - 1) * 2);
    const pct = Math.min(30, Math.max(10, rawPct));
    const formType = getActiveCategory() || 'general';
    return {
        stage,
        gen,
        formType,
        name: getStageName(stage),
        pct,
        mult: 1 + pct / 100,
        svgUri: getStudyelSvgDataUri(stage, formType, true)
    };
}

function charMatchesAttr(skills, attr) {
    if (!Array.isArray(skills)) return false;
    return skills.includes('ALL') || skills.includes(attr);
}

/**
 * 1体のキャラクターの基礎値 (R_base × G) を計算
 */
function calcCharaGrowthBase(charId) {
    const master = getCharaMaster(charId);
    const inv = getCharaInv(charId);
    if (!master || !inv) return { rBase: 0, gFactor: 1, baseVal: 0, hasHeldItem: false, isEvolved: false, reinc: 0 };

    const rarity = inv.currentRarity || master.rarity || 'N';
    const rBase = RARITY_BC_BASE[rarity] || 15;
    const lv = Math.max(1, Number(inv.level) || 1);
    const isEvolved = Boolean(inv.isEvolved) || (getRarityIndex(rarity) > getRarityIndex(master.rarity || 'N'));
    const reinc = Math.max(0, Number(inv.reincarnationCount) || 0);
    const hasHeldItem = Boolean(inv.heldItem);

    const gFactor = 1
        + (lv * 0.08)
        + (isEvolved ? 0.5 : 0)
        + (reinc * 0.6)
        + (hasHeldItem ? 0.25 : 0);

    return {
        rBase,
        gFactor,
        baseVal: rBase * gFactor,
        rarity,
        level: lv,
        isEvolved,
        reinc,
        hasHeldItem
    };
}

// ==========================================
// コア計算エンジン（完全学習連動・リアルタイムシナジー）
// ==========================================

/**
 * 基地の1問正解あたり基礎生産力と詳細内訳を計算
 */
export function calcTycoonBasePerQuiz() {
    const ty = ensureTycoonState();
    const unlocked = Math.min(16, Math.max(4, parseInt(ty.unlockedPlots, 10) || 4));
    const maxOshi = getMaxOshiSlots(ty);
    const studyel = getStudyelBuffInfo();

    // 1. 解放済み区画の配置キャラ情報を収集
    const placedMeta = Array(16).fill(null);
    let placedCount = 0;
    let hasAtk = false;
    let hasTime = false;
    let hasExp = false;

    for (let i = 0; i < unlocked; i++) {
        const plot = ty.plots[i];
        if (!plot || !plot.c) continue;
        const master = getCharaMaster(plot.c);
        const inv = getCharaInv(plot.c);
        if (!master || !inv) continue;

        const skills = getCharaSkillsList(plot.c, master);
        const growth = calcCharaGrowthBase(plot.c);
        placedCount++;

        if (charMatchesAttr(skills, 'ATK')) hasAtk = true;
        if (charMatchesAttr(skills, 'TIME')) hasTime = true;
        if (charMatchesAttr(skills, 'EXP')) hasExp = true;

        placedMeta[i] = {
            charId: String(plot.c),
            master,
            inv,
            skills,
            growth,
            row: Math.floor(i / 4),
            col: i % 4
        };
    }

    // 2. 3属性トリオ判定（炎＋水＋雷の3種が基地内に揃う → 基地全体 +25%）
    const hasTrio = placedCount >= 2 && hasAtk && hasTime && hasExp;
    const trioMult = hasTrio ? 1.25 : 1.0;

    // 3. 転生永続倍率 & 全体倍率
    const rebirths = Math.max(0, parseInt(ty.rebirths, 10) || 0);
    const rebirthMult = 1 + rebirths * 0.5;
    const globalMult = rebirthMult * trioMult * studyel.mult;

    // 4. 各区画のシナジー・台座Lv計算
    const plotDetails = Array(16).fill(null);
    let rawSlotSum = 0;
    let oshiUsed = 0;
    let oshiActiveCount = 0;
    const cornerActiveAttrs = new Set();

    for (let i = 0; i < 16; i++) {
        const plot = ty.plots[i];
        const lv = Math.min(5, Math.max(1, parseInt(plot?.lv, 10) || 1));
        const sFactor = 1 + (lv - 1) * 0.35;
        const meta = placedMeta[i];

        if (i >= unlocked || !meta) {
            plotDetails[i] = {
                unlocked: i < unlocked,
                occupied: false,
                lv,
                t: plot?.t || 'FREE',
                sFactor,
                slotMult: 1.0,
                slotRaw: 0,
                perQuizContribution: 0,
                synergyLabel: '',
                synergyType: 'none',
                isOshiActive: false
            };
            continue;
        }

        let slotMult = 1.0;
        let synergyLabel = '';
        let synergyType = 'none';
        let isOshiActive = false;

        if (plot.t === 'OSHI' && oshiUsed < maxOshi) {
            oshiUsed++;
            oshiActiveCount++;
            slotMult = 2.0;
            synergyLabel = '👑推し ×2.0';
            synergyType = 'oshi';
            isOshiActive = true;
        } else if (plot.t === 'ATK' || plot.t === 'TIME' || plot.t === 'EXP') {
            const attr = plot.t;
            if (charMatchesAttr(meta.skills, attr)) {
                // 同行または上下左右隣接に同属性キャラが他に1体以上いるか判定
                let hasPartner = false;
                for (let j = 0; j < unlocked; j++) {
                    if (j === i || !placedMeta[j]) continue;
                    const other = placedMeta[j];
                    if (!charMatchesAttr(other.skills, attr)) continue;
                    const sameRow = other.row === meta.row;
                    const adjacent = (Math.abs(other.row - meta.row) + Math.abs(other.col - meta.col)) === 1;
                    if (sameRow || adjacent) {
                        hasPartner = true;
                        break;
                    }
                }
                if (hasPartner) {
                    slotMult = 1.20;
                    synergyLabel = `${getAttrEmoji(attr)}連係 +20%`;
                    synergyType = 'corner';
                    cornerActiveAttrs.add(attr);
                } else {
                    slotMult = 1.0;
                    synergyLabel = `${getAttrEmoji(attr)}あと1体で+20%`;
                    synergyType = 'hint';
                }
            } else {
                synergyLabel = `${getAttrEmoji(attr)}属性不一致`;
                synergyType = 'mismatch';
            }
        }

        const slotRaw = meta.growth.baseVal * sFactor * slotMult;
        rawSlotSum += slotRaw;

        plotDetails[i] = {
            unlocked: true,
            occupied: true,
            charId: meta.charId,
            lv,
            t: plot.t,
            rBase: meta.growth.rBase,
            gFactor: meta.growth.gFactor,
            sFactor,
            slotMult,
            slotRaw,
            perQuizContribution: Math.max(1, Math.floor(slotRaw * globalMult)),
            synergyLabel,
            synergyType,
            isOshiActive,
            hasHeldItem: meta.growth.hasHeldItem
        };
    }

    // 未配置（0体）でも最低保証 10 BC/問
    const computed = Math.floor(rawSlotSum * globalMult);
    const perQuiz = Math.max(10, computed);
    const today = getTodayStr();
    if (!ty.dailyPeakPerQuiz || ty.dailyPeakPerQuiz.date !== today) {
        ty.dailyPeakPerQuiz = { date: today, value: perQuiz };
    } else if (perQuiz > (Number(ty.dailyPeakPerQuiz.value) || 0)) {
        ty.dailyPeakPerQuiz.value = perQuiz;
    }

    const activeSynergies = [];
    if (rebirths > 0) activeSynergies.push(`🪽転生×${rebirthMult.toFixed(1)}`);
    activeSynergies.push(`🧚スタディエル+${studyel.pct}%`);
    if (hasTrio) activeSynergies.push('🌈3属性トリオ+25%');
    if (oshiActiveCount > 0) activeSynergies.push(`👑推し台座×2.0(${oshiActiveCount}枠)`);
    if (cornerActiveAttrs.has('ATK')) activeSynergies.push('🔥炎連係+20%');
    if (cornerActiveAttrs.has('TIME')) activeSynergies.push('💧水連係+20%');
    if (cornerActiveAttrs.has('EXP')) activeSynergies.push('⚡雷連係+20%');

    return {
        perQuiz,
        rawSlotSum,
        rebirths,
        rebirthMult,
        hasTrio,
        trioMult,
        studyelMult: studyel.mult,
        studyelPct: studyel.pct,
        studyel,
        globalMult,
        placedCount,
        unlockedPlots: unlocked,
        maxOshiSlots: maxOshi,
        activeSynergies,
        plotDetails
    };
}

/**
 * 他モードのクイズ正解フック（完全学習連動・バックグラウンド貯蔵）
 * quest-normal.js / special-quest-engine.js / quiz-adapter.js からいつでも安全に呼べる
 * @param {object|null} question
 * @param {object|null} speedObj
 * @returns {number} 実際に貯蔵庫へ追加されたBC
 */
export function addTycoonQuizBc(question, speedObj = null) {
    try {
        const ty = ensureTycoonState();
        const { perQuiz } = calcTycoonBasePerQuiz();
        const gradeStr = (typeof question === 'string') ? question : (question?.grade || '');
        const weight = getGradeWeight(gradeStr);
        const gained = Math.max(1, Math.floor(perQuiz * weight));
        const maxCap = Math.max(10 * STORED_BC_CAP_MULTIPLIER, perQuiz * STORED_BC_CAP_MULTIPLIER);

        const prevStored = Math.max(0, Math.floor(Number(ty.storedBc) || 0));
        const nextStored = Math.min(maxCap, prevStored + gained);
        const actualAdded = Math.max(0, nextStored - prevStored);

        ty.storedBc = nextStored;
        ty.totalQuizProduced = (parseInt(ty.totalQuizProduced, 10) || 0) + 1;
        ty.raidCounter = (parseInt(ty.raidCounter, 10) || 0) + 1;
        if (ty.raidCounter >= RAID_TRIGGER_COUNT) {
            ty.raidCounter = 0;
            ty.pendingRaid = true;
        }

        scheduleSaveGame(1500);

        if (typeof window !== 'undefined' && typeof document !== 'undefined') {
            const titleScreen = document.getElementById('title-screen');
            const tyScreen = document.getElementById('ty-screen');
            const isTitleVisible = !!(titleScreen && !titleScreen.classList.contains('hidden'));
            const isTyVisible = !!(tyScreen && !tyScreen.classList.contains('hidden'));
            if (isTitleVisible || isTyVisible) {
                try { updateCategoryBadges(); } catch (e) {}
            }
            if (isTyVisible) {
                renderTycoonScreen();
            }
        }
        return actualAdded;
    } catch (err) {
        console.warn('[Tycoon] addTycoonQuizBc 警告:', err);
        return 0;
    }
}

// ==========================================
// 遅延DOMマウント（strict ty- プレフィックス）
// ==========================================

function ensureTycoonDomMounted() {
    if (document.getElementById('ty-screen')) return;
    const root = document.getElementById('adventure-modes-root') || document.body;

    // 1. メイン基地画面 (#ty-screen)
    const screen = document.createElement('div');
    screen.id = 'ty-screen';
    screen.className = 'adv-screen ty-screen hidden';
    screen.innerHTML = `
        <header class="adv-header ty-header">
            <button type="button" id="ty-btn-back" class="adv-icon-btn ty-back-btn">← 戻る</button>
            <div class="ty-header-center">
                <span class="adv-header-title">🏠 ルームクエスト</span>
                <span id="ty-rebirth-chip" class="ty-rebirth-chip hidden">🪽転生0</span>
            </div>
            <button type="button" id="ty-btn-help" class="adv-icon-btn" aria-label="あそびかた">❓</button>
        </header>

        <section class="ty-status-bar">
            <div class="ty-stat-card ty-stat-bc" id="ty-bc-target">
                <span class="ty-stat-label">🪙 所持BC</span>
                <strong id="ty-val-bc" class="ty-stat-value">0</strong>
            </div>
            <div class="ty-stat-card ty-stat-rate">
                <span class="ty-stat-label">⚡ 1問生産力</span>
                <strong id="ty-val-rate" class="ty-stat-value">+10/問</strong>
            </div>
            <div class="ty-stat-card ty-stat-stored" id="ty-stored-card">
                <span class="ty-stat-label">📦 貯蔵庫</span>
                <strong id="ty-val-stored" class="ty-stat-value">0</strong>
            </div>
        </section>

        <div id="ty-synergy-bar" class="ty-synergy-bar"></div>

        <main id="ty-main-scroll" class="ty-main-scroll">
            <div id="ty-room-stage" class="ty-room-stage ty-theme-wood_room">
                <div id="ty-theme-decos" class="ty-theme-decos" aria-hidden="true"></div>
                <div id="ty-particle-layer" class="ty-particle-layer" aria-hidden="true"></div>

                <div id="ty-toast" class="ty-toast hidden"></div>

                <div id="ty-raid-banner" class="ty-raid-banner hidden">
                    <div class="ty-raid-info">
                        <span class="ty-raid-icon">🕵️</span>
                        <div class="ty-raid-text">
                            <div class="ty-raid-title">怪盗ボーナスチャンス発生中！🎁</div>
                            <div class="ty-raid-sub">3問中2問正解で大量BC＋📕📘＋スタンプ！完全ノーリスク！</div>
                        </div>
                    </div>
                    <div class="ty-raid-actions">
                        <button type="button" id="ty-btn-raid-start" class="ty-mini-btn ty-mini-gold">挑戦する！</button>
                        <button type="button" id="ty-btn-raid-skip" class="ty-mini-btn ty-mini-ghost">スキップ</button>
                    </div>
                </div>

                <div id="ty-harvest-wrap" class="ty-harvest-wrap">
                    <button type="button" id="ty-btn-harvest" class="ty-harvest-btn hidden">
                        💰 まとめて収穫 (+0 BC)
                    </button>
                    <div id="ty-study-hint" class="ty-study-hint">
                        📚 クイズ正解でBC生産！他のモードで学んだ分もここに貯まるよ！
                    </div>
                </div>

                <div class="ty-lounge-bar">
                    <button type="button" id="ty-lounge-avatar" class="ty-lounge-card ty-lounge-avatar">
                        <div id="ty-avatar-svg" class="ty-lounge-visual"></div>
                        <div class="ty-lounge-meta">
                            <div class="ty-lounge-name" id="ty-theme-badge">🏡 木のおうち</div>
                            <div class="ty-lounge-speech" id="ty-avatar-speech">今日も勉強がんばろう！</div>
                        </div>
                    </button>
                    <button type="button" id="ty-lounge-studyel" class="ty-lounge-card ty-lounge-studyel">
                        <div id="ty-studyel-visual" class="ty-lounge-visual"></div>
                        <div class="ty-lounge-meta">
                            <div class="ty-lounge-name" id="ty-studyel-name">スタディエル</div>
                            <div class="ty-lounge-buff" id="ty-studyel-buff">✨ 全体生産 +10%</div>
                        </div>
                    </button>
                </div>

                <div class="ty-grid-header">
                    <span id="ty-grid-count" class="ty-grid-count">展示スペース: 1 / 4 区画</span>
                    <button type="button" id="ty-btn-auto-arrange" class="ty-mini-btn ty-mini-indigo">✨ おまかせ配置</button>
                </div>

                <div id="ty-grid" class="ty-grid"></div>
            </div>
        </main>

        <nav class="ty-dock" aria-label="基地メニュー">
            <button type="button" id="ty-dock-fever" class="ty-dock-btn ty-dock-fever">
                <span class="ty-dock-ico">⚡</span>
                <span class="ty-dock-lbl">フィーバー学習</span>
            </button>
            <button type="button" id="ty-dock-upgrade" class="ty-dock-btn">
                <span class="ty-dock-ico">🔨</span>
                <span class="ty-dock-lbl">増築・着せ替え</span>
                <span id="ty-dock-upgrade-dot" class="ty-dock-dot hidden"></span>
            </button>
            <button type="button" id="ty-dock-shop" class="ty-dock-btn">
                <span class="ty-dock-ico">📖</span>
                <span class="ty-dock-lbl">ページ交換所</span>
            </button>
            <button type="button" id="ty-dock-friend" class="ty-dock-btn">
                <span class="ty-dock-ico">📷</span>
                <span class="ty-dock-lbl">フレンド基地</span>
            </button>
        </nav>
    `;
    root.appendChild(screen);

    // 2. 区画配置・台座カスタマイズモーダル (#ty-plot-modal)
    const plotModal = document.createElement('div');
    plotModal.id = 'ty-plot-modal';
    plotModal.className = 'overlay overlay-z260 hidden';
    plotModal.innerHTML = `
        <div class="modal modal-w450 ty-modal">
            <div class="modal-header-row-sm">
                <h3 id="ty-plot-title" class="m-0">🪧 区画 #1 の設定</h3>
                <button type="button" class="modal-close-icon" data-ty-close="plot">✕</button>
            </div>
            <div id="ty-plot-body" class="ty-modal-scroll"></div>
            <button type="button" class="menu-btn btn-gray mt-10" data-ty-close="plot">閉じる</button>
        </div>
    `;
    root.appendChild(plotModal);

    // 3. 増築・着せ替え・転生モーダル (#ty-upgrade-modal)
    const upgradeModal = document.createElement('div');
    upgradeModal.id = 'ty-upgrade-modal';
    upgradeModal.className = 'overlay overlay-z260 hidden';
    upgradeModal.innerHTML = `
        <div class="modal modal-w450 ty-modal">
            <div class="modal-header-row-sm">
                <h3 class="m-0">🔨 増築・着せ替え・転生</h3>
                <button type="button" class="modal-close-icon" data-ty-close="upgrade">✕</button>
            </div>
            <div class="ty-modal-bc-strip">
                <span>🪙 所持BC: <b id="ty-up-bc">0</b></span>
                <span>⚡ 生産力: <b id="ty-up-rate">+10/問</b></span>
            </div>
            <div class="special-tab-bar ty-tab-bar">
                <button type="button" class="special-tab-btn active" data-ty-uptab="plots">🏗️ 区画拡張</button>
                <button type="button" class="special-tab-btn" data-ty-uptab="themes">🎨 テーマ</button>
                <button type="button" class="special-tab-btn" data-ty-uptab="rebirth">🪽 転生</button>
            </div>
            <div id="ty-upgrade-body" class="ty-modal-scroll"></div>
            <button type="button" class="menu-btn btn-gray mt-10" data-ty-close="upgrade">閉じる</button>
        </div>
    `;
    root.appendChild(upgradeModal);

    // 4. 強化ページ交換所モーダル (#ty-shop-modal) ※📕/📘専用・XP交換なし
    const shopModal = document.createElement('div');
    shopModal.id = 'ty-shop-modal';
    shopModal.className = 'overlay overlay-z260 hidden';
    shopModal.innerHTML = `
        <div class="modal modal-w450 ty-modal">
            <div class="modal-header-row-sm">
                <h3 class="m-0">📖 強化ページ交換所</h3>
                <button type="button" class="modal-close-icon" data-ty-close="shop">✕</button>
            </div>
            <div id="ty-shop-body" class="ty-modal-scroll"></div>
            <button type="button" class="menu-btn btn-gray mt-10" data-ty-close="shop">閉じる</button>
        </div>
    `;
    root.appendChild(shopModal);

    // 5. フィーバー学習／怪盗ボーナス防衛／フレンド潜入クイズモーダル (#ty-quiz-modal)
    const quizModal = document.createElement('div');
    quizModal.id = 'ty-quiz-modal';
    quizModal.className = 'overlay overlay-z290 hidden';
    quizModal.innerHTML = `
        <div class="modal modal-w450 ty-modal ty-quiz-modal-box">
            <div class="modal-header-row-sm">
                <h3 id="ty-quiz-title" class="m-0">⚡ フィーバー学習</h3>
                <button type="button" class="modal-close-icon" data-ty-close="quiz">✕</button>
            </div>
            <div id="ty-quiz-body" class="ty-modal-scroll"></div>
        </div>
    `;
    root.appendChild(quizModal);

    // 6. フレンド基地・QR共有・記念スタンプ帳モーダル (#ty-friend-modal)
    const friendModal = document.createElement('div');
    friendModal.id = 'ty-friend-modal';
    friendModal.className = 'overlay overlay-z260 hidden';
    friendModal.innerHTML = `
        <div class="modal modal-w450 ty-modal">
            <div class="modal-header-row-sm">
                <h3 class="m-0">📷 フレンド基地＆スタンプ帳</h3>
                <button type="button" class="modal-close-icon" data-ty-close="friend">✕</button>
            </div>
            <div class="special-tab-bar ty-tab-bar">
                <button type="button" class="special-tab-btn active" data-ty-frtab="visit">🏠 フレンド基地</button>
                <button type="button" class="special-tab-btn" data-ty-frtab="stamps">📒 スタンプ帳</button>
            </div>
            <div id="ty-friend-body" class="ty-modal-scroll"></div>
            <button type="button" class="menu-btn btn-gray mt-10" data-ty-close="friend">閉じる</button>
        </div>
    `;
    root.appendChild(friendModal);

    bindTycoonStaticEvents();
}

function bindTycoonStaticEvents() {
    document.getElementById('ty-btn-back')?.addEventListener('click', closeTycoonBase);
    document.getElementById('ty-btn-help')?.addEventListener('click', () => {
        playSE('count');
        openAdventureTutorial('tycoon', {
            allowSpotlight: true,
            onSpotlight: () => startAdventureSpotlightTour('tycoon', { finalLabel: '✨ OK！基地であそぼう！' })
        });
    });
    document.getElementById('ty-btn-harvest')?.addEventListener('click', harvestStoredBc);
    document.getElementById('ty-stored-card')?.addEventListener('click', () => {
        const ty = ensureTycoonState();
        if (ty.storedBc > 0) harvestStoredBc();
        else showTycoonToast('📚 クイズに正解すると貯蔵庫にBCがたまるよ！');
    });
    document.getElementById('ty-btn-raid-start')?.addEventListener('click', () => openQuizSetupModal('raid'));
    document.getElementById('ty-btn-raid-skip')?.addEventListener('click', skipPendingRaid);
    document.getElementById('ty-btn-auto-arrange')?.addEventListener('click', autoArrangeBestPlots);

    document.getElementById('ty-lounge-avatar')?.addEventListener('click', () => {
        playSE('type_hit');
        const msgId = Number(gameState.avatar?.msgId) || 0;
        const msg = AVATAR_MESSAGES[msgId] || '今日も勉強がんばろう！';
        showTycoonToast(`🧑‍🎓 「${msg}」`);
    });
    document.getElementById('ty-lounge-studyel')?.addEventListener('click', () => {
        playSE('type_hit');
        const st = getStudyelBuffInfo();
        const quote = STUDYEL_BASE_QUOTES[Math.floor(Math.random() * STUDYEL_BASE_QUOTES.length)];
        showTycoonToast(`🧚 ${st.name}「${quote}」(全体生産 +${st.pct}%)`);
    });

    // ドック4ボタン
    document.getElementById('ty-dock-fever')?.addEventListener('click', () => openQuizSetupModal('fever'));
    document.getElementById('ty-dock-upgrade')?.addEventListener('click', () => openUpgradeModal('plots'));
    document.getElementById('ty-dock-shop')?.addEventListener('click', openShopModal);
    document.getElementById('ty-dock-friend')?.addEventListener('click', () => openFriendModal('visit'));

    // モーダル閉じるボタン＆背景クリック
    const modalMap = {
        plot: closePlotModal,
        upgrade: closeUpgradeModal,
        shop: closeShopModal,
        quiz: closeQuizModal,
        friend: closeFriendModal
    };
    Object.keys(modalMap).forEach(key => {
        const overlay = document.getElementById(`ty-${key}-modal`);
        if (!overlay) return;
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay && key !== 'quiz') {
                modalMap[key]();
            }
            const closeTarget = e.target.closest?.('[data-ty-close]');
            if (closeTarget && modalMap[closeTarget.dataset.tyClose]) {
                modalMap[closeTarget.dataset.tyClose]();
            }
        });
    });

    // 増築モーダル タブ切替
    document.getElementById('ty-upgrade-modal')?.addEventListener('click', (e) => {
        const tabBtn = e.target.closest?.('[data-ty-uptab]');
        if (tabBtn) {
            playSE('count');
            _upgradeTab = tabBtn.dataset.tyUptab;
            renderUpgradeModal();
        }
    });

    // フレンドモーダル タブ切替
    document.getElementById('ty-friend-modal')?.addEventListener('click', (e) => {
        const tabBtn = e.target.closest?.('[data-ty-frtab]');
        if (tabBtn) {
            playSE('count');
            _friendTab = tabBtn.dataset.tyFrtab;
            renderFriendModal();
        }
    });
}

function showTycoonToast(message, durationMs = 2600) {
    const el = document.getElementById('ty-toast');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
    el.classList.remove('ty-toast-pop');
    void el.offsetWidth;
    el.classList.add('ty-toast-pop');
    if (_toastTimerId) clearTimeout(_toastTimerId);
    _toastTimerId = setTimeout(() => {
        el.classList.add('hidden');
    }, durationMs);
}

// ==========================================
// 画面開閉 API
// ==========================================

export function openTycoonBase() {
    initTycoonEngine();
    ensureTycoonDomMounted();
    ensureTycoonState();
    closeAllCategoryModals();

    const screen = document.getElementById('ty-screen');
    if (screen) {
        screen.classList.remove('hidden');
    }
    renderTycoonScreen();
    playSE('start');

    maybeShowFirstTimeTutorial('tycoon', {
        onFinish: () => {
            maybeRunFirstTimeSpotlight('tycoon', { finalLabel: '✨ OK！基地であそぼう！' });
        }
    });
}

export function closeTycoonBase() {
    _quizRunSeq++;
    stopQuizTimers();
    stopBGM();
    ['ty-plot-modal', 'ty-upgrade-modal', 'ty-shop-modal', 'ty-quiz-modal', 'ty-friend-modal'].forEach(id => {
        document.getElementById(id)?.classList.add('hidden');
    });
    document.getElementById('ty-screen')?.classList.add('hidden');
    _quizState.active = false;
    try { updateTitleInfo(); } catch (e) {}
    try { updateCategoryBadges(); } catch (e) {}
    playSE('count');
}

// ==========================================
// メイン基地画面描画
// ==========================================

function renderTycoonScreen() {
    const ty = ensureTycoonState();
    const calc = calcTycoonBasePerQuiz();
    const theme = getThemeDef(ty.themeId);
    const maxCap = Math.max(10 * STORED_BC_CAP_MULTIPLIER, calc.perQuiz * STORED_BC_CAP_MULTIPLIER);

    // ヘッダー・ステータスバー
    const valBc = document.getElementById('ty-val-bc');
    const valRate = document.getElementById('ty-val-rate');
    const valStored = document.getElementById('ty-val-stored');
    const storedCard = document.getElementById('ty-stored-card');
    const rebirthChip = document.getElementById('ty-rebirth-chip');

    if (valBc) valBc.textContent = formatJaNumber(ty.bc);
    if (valRate) valRate.textContent = `+${formatJaNumber(calc.perQuiz)}/問`;
    if (valStored) {
        const isFull = ty.storedBc >= maxCap && ty.storedBc > 0;
        valStored.textContent = ty.storedBc > 0
            ? `+${formatJaNumber(ty.storedBc)}${isFull ? ' MAX' : ''}`
            : '0';
    }
    if (storedCard) {
        storedCard.classList.toggle('has-stored', ty.storedBc > 0);
    }
    if (rebirthChip) {
        if (ty.rebirths > 0) {
            rebirthChip.textContent = `🪽転生×${ty.rebirths}`;
            rebirthChip.classList.remove('hidden');
        } else {
            rebirthChip.classList.add('hidden');
        }
    }

    // シナジーバー
    const synBar = document.getElementById('ty-synergy-bar');
    if (synBar) {
        synBar.innerHTML = calc.activeSynergies
            .map(lbl => `<span class="ty-syn-pill">${escapeHtml(lbl)}</span>`)
            .join('');
    }

    // テーマ適用
    const stage = document.getElementById('ty-room-stage');
    if (stage) {
        TYCOON_THEMES.forEach(t => stage.classList.remove(`ty-theme-${t.id}`));
        stage.classList.add(`ty-theme-${theme.id}`);
    }
    const decosEl = document.getElementById('ty-theme-decos');
    if (decosEl) {
        decosEl.innerHTML = theme.decos.map((ico, idx) =>
            `<span class="ty-deco-item ty-deco-${idx}">${ico}</span>`
        ).join('');
    }

    // 怪盗ボーナスバナー
    const raidBanner = document.getElementById('ty-raid-banner');
    if (raidBanner) {
        raidBanner.classList.toggle('hidden', !ty.pendingRaid);
    }

    // 収穫ボタン vs ヒント表示
    const harvestBtn = document.getElementById('ty-btn-harvest');
    const studyHint = document.getElementById('ty-study-hint');
    if (harvestBtn && studyHint) {
        if (ty.storedBc > 0) {
            harvestBtn.textContent = `💰 まとめて収穫 (+${formatJaNumber(ty.storedBc)} BC)`;
            harvestBtn.classList.remove('hidden');
            studyHint.classList.add('hidden');
        } else {
            harvestBtn.classList.add('hidden');
            studyHint.classList.remove('hidden');
        }
    }

    // ラウンジ（プレイヤーアバターSVG + スタディエルマスコット）
    const avWrap = document.getElementById('ty-avatar-svg');
    if (avWrap) {
        avWrap.innerHTML = generateAvatarSvg(gameState.avatar, 48);
    }
    const themeBadge = document.getElementById('ty-theme-badge');
    if (themeBadge) themeBadge.textContent = `${theme.icon} ${theme.name}`;
    const avSpeech = document.getElementById('ty-avatar-speech');
    if (avSpeech) {
        const msgId = Number(gameState.avatar?.msgId) || 0;
        avSpeech.textContent = AVATAR_MESSAGES[msgId] || '今日も勉強がんばろう！';
    }

    const stVisual = document.getElementById('ty-studyel-visual');
    const stName = document.getElementById('ty-studyel-name');
    const stBuff = document.getElementById('ty-studyel-buff');
    if (stVisual) {
        stVisual.innerHTML = `<img src="${calc.studyel.svgUri}" alt="スタディエル" class="ty-studyel-img" />`;
    }
    if (stName) stName.textContent = calc.studyel.name;
    if (stBuff) stBuff.textContent = `✨ 全体生産 +${calc.studyelPct}%`;

    // 区画カウント
    const gridCount = document.getElementById('ty-grid-count');
    if (gridCount) {
        gridCount.textContent = `展示スペース: ${calc.placedCount} / ${ty.unlockedPlots} 区画（最大16）`;
    }

    // ドック通知ドット（次区画拡張 or 転生が可能）
    const upDot = document.getElementById('ty-dock-upgrade-dot');
    if (upDot) {
        const nextPlotCost = getNextPlotUnlockCost(ty.unlockedPlots);
        const canUnlockPlot = nextPlotCost !== null && ty.bc >= nextPlotCost;
        const canRebirth = ty.unlockedPlots >= 12 && ty.bc >= getRebirthCost(ty.rebirths);
        upDot.classList.toggle('hidden', !(canUnlockPlot || canRebirth));
    }

    // 4×4 グリッド描画
    renderBaseGrid(ty, calc);
}

function renderBaseGrid(ty, calc) {
    const grid = document.getElementById('ty-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const nextPlotCost = getNextPlotUnlockCost(ty.unlockedPlots);

    for (let i = 0; i < 16; i++) {
        const plot = ty.plots[i];
        const detail = calc.plotDetails[i];
        const tile = document.createElement('div');

        if (!detail.unlocked) {
            const isNext = (i === ty.unlockedPlots);
            tile.className = `ty-plot ty-plot-locked${isNext ? ' ty-plot-next-lock' : ''}`;
            tile.innerHTML = isNext
                ? `<div class="ty-lock-ico">🔓</div>
                   <div class="ty-lock-lbl">区画#${i + 1}</div>
                   <div class="ty-lock-cost">🪙${formatJaNumber(nextPlotCost)}</div>`
                : `<div class="ty-lock-ico">🔒</div>
                   <div class="ty-lock-lbl">区画#${i + 1}</div>`;
            tile.addEventListener('click', () => {
                if (isNext) {
                    openUpgradeModal('plots');
                } else {
                    playSE('count');
                    showTycoonToast(`🔒 先に区画#${ty.unlockedPlots + 1}を解放しよう！`);
                }
            });
            grid.appendChild(tile);
            continue;
        }

        const ped = PEDESTAL_TYPES[plot.t] || PEDESTAL_TYPES.FREE;
        const isOshi = detail.isOshiActive || plot.t === 'OSHI';

        if (!detail.occupied) {
            tile.className = `ty-plot ty-plot-empty ty-ped-${plot.t}`;
            tile.innerHTML = `
                <div class="ty-plot-top">
                    <span class="ty-ped-tag">${ped.icon}</span>
                    <span class="ty-lv-tag">Lv.${plot.lv}</span>
                </div>
                <div class="ty-empty-plus">＋</div>
                <div class="ty-empty-txt">キャラを置く</div>
            `;
            tile.addEventListener('click', () => openPlotModal(i));
            grid.appendChild(tile);
            continue;
        }

        const master = getCharaMaster(plot.c);
        const inv = getCharaInv(plot.c);
        const rarity = getCharaRarity(plot.c, master);
        const dispName = getDisplayName(master, inv, false);
        const visualSize = isOshi ? 48 : 40;
        const visualHtml = renderCharaVisualHtml(master, visualSize, `ty-chara-img${isOshi ? ' ty-oshi-img' : ''}`);
        const synBadge = detail.synergyType === 'oshi'
            ? `<span class="ty-plot-syn ty-syn-oshi">×2.0</span>`
            : detail.synergyType === 'corner'
                ? `<span class="ty-plot-syn ty-syn-corner">+20%</span>`
                : '';

        tile.className = `ty-plot ty-plot-occupied ty-ped-${plot.t} ty-rarity-${rarity}${isOshi ? ' ty-plot-oshi-glow' : ''}`;
        tile.dataset.plotIdx = String(i);
        tile.innerHTML = `
            ${isOshi ? '<div class="ty-oshi-spotlight" aria-hidden="true"></div>' : ''}
            <div class="ty-plot-top">
                <span class="ty-ped-tag" title="${escapeHtml(ped.name)}">${ped.icon}</span>
                <span class="ty-lv-tag">Lv.${plot.lv}</span>
                <button type="button" class="ty-plot-edit-btn" title="変更・強化" aria-label="区画${i + 1}を設定">⚙️</button>
            </div>
            <div class="ty-chara-stage" style="animation-delay:${(i * 0.19).toFixed(2)}s">
                ${visualHtml}
                ${detail.hasHeldItem ? '<span class="ty-held-dot" title="持ち物装備 (+25%)">🎒</span>' : ''}
            </div>
            <div class="ty-chara-name">${escapeHtml(dispName)}</div>
            <div class="ty-plot-foot">
                <span class="ty-plot-bc">+${formatJaNumber(detail.perQuizContribution)}</span>
                ${synBadge}
            </div>
        `;

        const editBtn = tile.querySelector('.ty-plot-edit-btn');
        editBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            openPlotModal(i);
        });

        tile.addEventListener('click', () => {
            petPlacedChara(i, tile, master, dispName);
        });

        grid.appendChild(tile);
    }
}

// ==========================================
// 収穫＆キャラなでる＆おまかせ配置
// ==========================================

function harvestStoredBc() {
    const ty = ensureTycoonState();
    const amount = Math.max(0, Math.floor(Number(ty.storedBc) || 0));
    if (amount <= 0) return;

    spawnHarvestCoins();

    ty.bc = (Number(ty.bc) || 0) + amount;
    ty.totalEarnedBc = (Number(ty.totalEarnedBc) || 0) + amount;
    ty.storedBc = 0;

    saveGame();
    if (typeof window !== 'undefined' && window.cloudSync?.requestSync) {
        window.cloudSync.requestSync();
    }
    try { updateCategoryBadges(); } catch (e) {}

    playSE('win');
    renderTycoonScreen();
    showTycoonToast(`💰 +${formatJaNumber(amount)} BC をまとめて収穫したよ！✨`, 3000);
}

function spawnHarvestCoins() {
    const layer = document.getElementById('ty-particle-layer');
    const stage = document.getElementById('ty-room-stage');
    if (!layer || !stage) return;

    const stageRect = stage.getBoundingClientRect();
    const occupiedTiles = stage.querySelectorAll('.ty-plot-occupied');
    const sources = occupiedTiles.length > 0 ? Array.from(occupiedTiles) : [stage];

    sources.slice(0, 12).forEach((el, idx) => {
        const rect = el.getBoundingClientRect();
        const startX = rect.left - stageRect.left + rect.width / 2;
        const startY = rect.top - stageRect.top + rect.height / 2;

        for (let k = 0; k < 2; k++) {
            const coin = document.createElement('span');
            coin.className = 'ty-fly-coin';
            coin.textContent = k === 0 ? '🪙' : '✨';
            const dx = (Math.random() - 0.5) * 60;
            coin.style.left = `${startX}px`;
            coin.style.top = `${startY}px`;
            coin.style.setProperty('--ty-dx', `${dx.toFixed(0)}px`);
            coin.style.animationDelay = `${((idx * 45) + (k * 70))}ms`;
            layer.appendChild(coin);
            setTimeout(() => coin.remove(), 950);
        }
    });
}

function petPlacedChara(plotIndex, tileEl, master, dispName) {
    playSE('type_hit');
    tileEl.classList.remove('ty-pet-bounce');
    void tileEl.offsetWidth;
    tileEl.classList.add('ty-pet-bounce');

    const heart = document.createElement('span');
    heart.className = 'ty-pet-heart';
    heart.textContent = '💖';
    tileEl.appendChild(heart);
    setTimeout(() => heart.remove(), 750);

    const quote = PET_QUOTES[Math.floor(Math.random() * PET_QUOTES.length)];
    showTycoonToast(`${dispName}「${quote}」(右上の⚙️で変更・強化)`);
}

function autoArrangeBestPlots() {
    const ty = ensureTycoonState();
    const owned = getOwnedCharaEntries();
    if (owned.length === 0) {
        showAlert('配置できるキャラクターがいません。ガチャで仲間を増やそう！');
        return;
    }

    const unlocked = ty.unlockedPlots;
    // 生産基礎値 (R_base × G) が高い順にソート
    const candidates = owned.map(entry => ({
        ...entry,
        growthBase: calcCharaGrowthBase(entry.id).baseVal
    })).sort((a, b) => b.growthBase - a.growthBase);

    const used = new Set();
    const newAssign = Array(unlocked).fill(null);

    // 1. OSHI 台座に最上位キャラを優先配置
    for (let i = 0; i < unlocked; i++) {
        if (ty.plots[i].t === 'OSHI') {
            const pick = candidates.find(c => !used.has(c.id));
            if (pick) {
                newAssign[i] = pick.id;
                used.add(pick.id);
            }
        }
    }
    // 2. 属性コーナー台座に一致属性の最上位キャラを配置
    for (let i = 0; i < unlocked; i++) {
        if (newAssign[i]) continue;
        const t = ty.plots[i].t;
        if (t === 'ATK' || t === 'TIME' || t === 'EXP') {
            const pick = candidates.find(c => !used.has(c.id) && charMatchesAttr(c.skills, t));
            if (pick) {
                newAssign[i] = pick.id;
                used.add(pick.id);
            }
        }
    }
    // 3. 3属性トリオ（炎・水・雷）が未完成なら不足属性を優先して補完
    const missingAttrs = () => {
        const covered = { ATK: false, TIME: false, EXP: false };
        for (const id of used) {
            const c = candidates.find(x => x.id === id);
            if (!c) continue;
            if (charMatchesAttr(c.skills, 'ATK')) covered.ATK = true;
            if (charMatchesAttr(c.skills, 'TIME')) covered.TIME = true;
            if (charMatchesAttr(c.skills, 'EXP')) covered.EXP = true;
        }
        return ['ATK', 'TIME', 'EXP'].filter(a => !covered[a]);
    };

    for (let i = 0; i < unlocked; i++) {
        if (newAssign[i]) continue;
        const need = missingAttrs();
        let pick = null;
        if (need.length > 0) {
            pick = candidates.find(c => !used.has(c.id) && need.some(a => charMatchesAttr(c.skills, a)));
        }
        if (!pick) {
            pick = candidates.find(c => !used.has(c.id));
        }
        if (pick) {
            newAssign[i] = pick.id;
            used.add(pick.id);
        }
    }

    for (let i = 0; i < unlocked; i++) {
        ty.plots[i].c = newAssign[i];
    }

    saveGame();
    playSE('win');
    renderTycoonScreen();
    showTycoonToast('✨ 台座に合わせておすすめ最強配置にしたよ！');
}

// ==========================================
// 区画設定モーダル (#ty-plot-modal)
// ==========================================

function openPlotModal(plotIndex) {
    const ty = ensureTycoonState();
    if (plotIndex < 0 || plotIndex >= ty.unlockedPlots) return;
    _selectedPlotIndex = plotIndex;
    _plotFilterAttr = 'ALL';
    renderPlotModal();
    document.getElementById('ty-plot-modal')?.classList.remove('hidden');
    playSE('count');
}

function closePlotModal() {
    document.getElementById('ty-plot-modal')?.classList.add('hidden');
}

function renderPlotModal() {
    const ty = ensureTycoonState();
    const calc = calcTycoonBasePerQuiz();
    const idx = _selectedPlotIndex;
    const plot = ty.plots[idx];
    const detail = calc.plotDetails[idx];
    const titleEl = document.getElementById('ty-plot-title');
    const bodyEl = document.getElementById('ty-plot-body');
    if (!bodyEl) return;

    const ped = PEDESTAL_TYPES[plot.t] || PEDESTAL_TYPES.FREE;
    if (titleEl) titleEl.textContent = `🪧 区画 #${idx + 1} (${ped.icon} ${ped.name})`;

    const upCost = getPedestalUpgradeCost(plot.lv);
    const maxOshi = calc.maxOshiSlots;
    const currentOshiCount = ty.plots.slice(0, ty.unlockedPlots).filter(p => p.t === 'OSHI').length;

    // 現在配置中キャラプレビュー
    let currentHtml = `<div class="ty-plot-cur-empty">まだキャラが置かれていません。下から選んで配置しよう！</div>`;
    if (plot.c) {
        const master = getCharaMaster(plot.c);
        const inv = getCharaInv(plot.c);
        const disp = getDisplayName(master, inv, false);
        const skills = getCharaSkillsList(plot.c, master);
        const attrText = skills.map(s => `${getAttrEmoji(s)}${s}`).join('・');
        currentHtml = `
            <div class="ty-plot-cur-card">
                ${renderCharaVisualHtml(master, 54, 'ty-cur-img')}
                <div class="ty-plot-cur-info">
                    <div class="ty-cur-name">${escapeHtml(disp)} <span class="rarity-${escapeHtml(getCharaRarity(plot.c, master))}">${escapeHtml(getCharaRarity(plot.c, master))}</span></div>
                    <div class="ty-cur-meta">Lv.${inv?.level || 1} ／ ${escapeHtml(attrText)}${detail.hasHeldItem ? ' ／ 🎒持ち物+25%' : ''}</div>
                    <div class="ty-cur-rate">この区画: <b>+${formatJaNumber(detail.perQuizContribution)} BC/問</b> ${detail.synergyLabel ? `<span class="ty-cur-syn">${escapeHtml(detail.synergyLabel)}</span>` : ''}</div>
                </div>
                <button type="button" id="ty-btn-remove-chara" class="ty-mini-btn ty-mini-red">外す</button>
            </div>
        `;
    }

    // 台座LvUPセクション
    const nextMult = (1 + (plot.lv) * 0.35).toFixed(2);
    const curMult = detail.sFactor.toFixed(2);
    const upgradeHtml = upCost !== null
        ? `<div class="ty-ped-up-row">
               <div>
                   <div class="ty-sec-title">⬆️ 台座レベル: Lv.${plot.lv} → Lv.${plot.lv + 1}</div>
                   <div class="ty-sec-sub">台座倍率: ×${curMult} → <b>×${nextMult}</b></div>
               </div>
               <button type="button" id="ty-btn-ped-up" class="ty-mini-btn ${ty.bc >= upCost ? 'ty-mini-green' : 'ty-mini-disabled'}" ${ty.bc >= upCost ? '' : 'disabled'}>
                   🪙 ${formatJaNumber(upCost)} BC
               </button>
           </div>`
        : `<div class="ty-ped-up-row">
               <div class="ty-sec-title">👑 台座レベル MAX! (Lv.5 / ×2.40)</div>
           </div>`;

    // 台座タイプ選択ボタン
    const pedBtnsHtml = Object.values(PEDESTAL_TYPES).map(p => {
        const isActive = plot.t === p.id;
        const oshiTag = p.id === 'OSHI' ? ` (${currentOshiCount}/${maxOshi})` : '';
        return `<button type="button" class="ty-ped-choice${isActive ? ' active' : ''}" data-ty-setped="${p.id}">
                    <span class="ty-ped-choice-ico">${p.icon}</span>
                    <span class="ty-ped-choice-lbl">${p.short}${oshiTag}</span>
                </button>`;
    }).join('');

    // 所持キャラ一覧（生産基礎値順・重複配置ガード）
    const placedMap = new Map();
    for (let i = 0; i < ty.unlockedPlots; i++) {
        if (ty.plots[i].c) placedMap.set(String(ty.plots[i].c), i);
    }

    const owned = getOwnedCharaEntries()
        .map(entry => ({
            ...entry,
            growthBase: calcCharaGrowthBase(entry.id).baseVal,
            previewBc: Math.max(1, Math.floor(calcCharaGrowthBase(entry.id).baseVal * detail.sFactor * calc.globalMult))
        }))
        .filter(entry => {
            if (_plotFilterAttr === 'ALL') return true;
            return charMatchesAttr(entry.skills, _plotFilterAttr);
        })
        .sort((a, b) => b.growthBase - a.growthBase);

    const filterBtns = [
        { k: 'ALL', l: 'すべて' },
        { k: 'ATK', l: '🔥炎' },
        { k: 'TIME', l: '💧水' },
        { k: 'EXP', l: '⚡雷' }
    ].map(f => `<button type="button" class="ty-filter-pill${_plotFilterAttr === f.k ? ' active' : ''}" data-ty-filter="${f.k}">${f.l}</button>`).join('');

    const charListHtml = owned.length > 0
        ? owned.map(entry => {
            const placedAt = placedMap.has(entry.id) ? placedMap.get(entry.id) : -1;
            const isCurrent = placedAt === idx;
            const isOtherPlaced = placedAt >= 0 && placedAt !== idx;
            const attrEmoji = getAttrEmoji(entry.primaryAttr);
            return `
                <button type="button" class="ty-pick-card${isCurrent ? ' is-current' : ''}${isOtherPlaced ? ' is-placed' : ''}"
                        data-ty-pick="${escapeHtml(entry.id)}" ${isOtherPlaced ? 'disabled' : ''}>
                    ${renderCharaVisualHtml(entry.master, 42, 'ty-pick-img')}
                    <div class="ty-pick-name">${escapeHtml(entry.displayName)}</div>
                    <div class="ty-pick-sub">${attrEmoji} <span class="rarity-${escapeHtml(entry.rarity)}">${escapeHtml(entry.rarity)}</span> Lv.${entry.level}</div>
                    <div class="ty-pick-bc">+${formatJaNumber(entry.previewBc)}/問</div>
                    ${isCurrent ? '<span class="ty-pick-badge cur">配置中</span>' : ''}
                    ${isOtherPlaced ? `<span class="ty-pick-badge used">区画#${placedAt + 1}</span>` : ''}
                </button>
            `;
        }).join('')
        : `<div class="ty-empty-list">条件に合う所持キャラがいません</div>`;

    bodyEl.innerHTML = `
        ${currentHtml}
        <div class="ty-modal-section">
            ${upgradeHtml}
        </div>
        <div class="ty-modal-section">
            <div class="ty-sec-title">🎨 台座タイプ（変更無料）</div>
            <div class="ty-sec-sub">${escapeHtml(ped.desc)}</div>
            <div class="ty-ped-grid">${pedBtnsHtml}</div>
        </div>
        <div class="ty-modal-section">
            <div class="ty-sec-title">🧩 配置するキャラを選ぶ（重複配置不可）</div>
            <div class="ty-filter-row">${filterBtns}</div>
            <div class="ty-pick-grid">${charListHtml}</div>
        </div>
    `;

    // イベントバインド
    bodyEl.querySelector('#ty-btn-remove-chara')?.addEventListener('click', () => {
        ty.plots[idx].c = null;
        saveGame();
        playSE('count');
        renderPlotModal();
        renderTycoonScreen();
    });

    bodyEl.querySelector('#ty-btn-ped-up')?.addEventListener('click', () => {
        const cost = getPedestalUpgradeCost(ty.plots[idx].lv);
        if (cost === null || ty.bc < cost) return;
        ty.bc -= cost;
        ty.plots[idx].lv = Math.min(5, ty.plots[idx].lv + 1);
        saveGame();
        playSE('win');
        renderPlotModal();
        renderTycoonScreen();
        showTycoonToast(`⬆️ 区画#${idx + 1} の台座が Lv.${ty.plots[idx].lv} になったよ！`);
    });

    bodyEl.querySelectorAll('[data-ty-setped]').forEach(btn => {
        btn.addEventListener('click', () => {
            const nextType = btn.dataset.tySetped;
            if (!PEDESTAL_TYPES[nextType] || ty.plots[idx].t === nextType) return;
            if (nextType === 'OSHI') {
                const nowOshi = ty.plots.slice(0, ty.unlockedPlots).filter(p => p.t === 'OSHI').length;
                const limit = getMaxOshiSlots(ty);
                if (nowOshi >= limit) {
                    playSE('miss');
                    showAlert(`👑 推し特設台座は現在 ${limit}枠 までです！\n他の推し台座を別タイプに変えるか、転生(Rebirth)で2枠目を解放しよう！`);
                    return;
                }
            }
            ty.plots[idx].t = nextType;
            saveGame();
            playSE('hit');
            renderPlotModal();
            renderTycoonScreen();
        });
    });

    bodyEl.querySelectorAll('[data-ty-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
            playSE('count');
            _plotFilterAttr = btn.dataset.tyFilter;
            renderPlotModal();
        });
    });

    bodyEl.querySelectorAll('[data-ty-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
            const pickId = btn.dataset.tyPick;
            if (!pickId || !gameState.charaInventory?.[pickId]) return;
            // 重複配置ガード
            const dup = ty.plots.slice(0, ty.unlockedPlots).some((p, i) => i !== idx && String(p.c) === String(pickId));
            if (dup) {
                playSE('miss');
                showAlert('同じキャラクターは基地内に2体以上配置できません。');
                return;
            }
            ty.plots[idx].c = String(pickId);
            saveGame();
            playSE('hit');
            renderPlotModal();
            renderTycoonScreen();
        });
    });
}

// ==========================================
// 増築・着せ替え・転生モーダル (#ty-upgrade-modal)
// ==========================================

function openUpgradeModal(tab = 'plots') {
    _upgradeTab = tab;
    renderUpgradeModal();
    document.getElementById('ty-upgrade-modal')?.classList.remove('hidden');
    playSE('count');
}

function closeUpgradeModal() {
    document.getElementById('ty-upgrade-modal')?.classList.add('hidden');
}

function renderUpgradeModal() {
    const ty = ensureTycoonState();
    const calc = calcTycoonBasePerQuiz();

    const upBc = document.getElementById('ty-up-bc');
    const upRate = document.getElementById('ty-up-rate');
    if (upBc) upBc.textContent = formatJaNumber(ty.bc);
    if (upRate) upRate.textContent = `+${formatJaNumber(calc.perQuiz)}/問`;

    document.querySelectorAll('[data-ty-uptab]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tyUptab === _upgradeTab);
    });

    const body = document.getElementById('ty-upgrade-body');
    if (!body) return;

    if (_upgradeTab === 'plots') {
        const nextCost = getNextPlotUnlockCost(ty.unlockedPlots);
        const pct = Math.round((ty.unlockedPlots / 16) * 100);
        const canBuy = nextCost !== null && ty.bc >= nextCost;

        body.innerHTML = `
            <div class="ty-card-box">
                <div class="ty-sec-title">🏗️ 区画の拡張（現在 ${ty.unlockedPlots} / 16 区画）</div>
                <div class="ty-progress-bar"><div class="ty-progress-fill" style="width:${pct}%"></div></div>
                <div class="ty-sec-sub mt-5">区画を広げてキャラをたくさん飾ると、クイズ1問あたりのBC生産力がグングン上がるよ！</div>
                ${nextCost !== null
                    ? `<button type="button" id="ty-btn-unlock-plot" class="menu-btn ${canBuy ? 'btn-green' : 'btn-gray'} mt-10" ${canBuy ? '' : 'disabled'}>
                           🔓 区画 #${ty.unlockedPlots + 1} を解放（🪙 ${formatJaNumber(nextCost)} BC）
                       </button>`
                    : `<div class="ty-max-banner mt-10">👑 全16区画を完全解放済み！</div>`
                }
            </div>

            <div class="ty-card-box mt-10">
                <div class="ty-sec-title">📋 シナジーのコツ</div>
                <ul class="ty-tip-list">
                    <li><b>👑 推し特設台座</b>：お気に入り1体の生産力が <b>×2.0</b>！（転生1回で2枠目解放）</li>
                    <li><b>🔥💧⚡ 属性コーナー</b>：同じ行または隣に同属性2体以上で各 <b>+20%</b>！</li>
                    <li><b>🌈 3属性トリオ</b>：炎・水・雷を基地に揃えると全体 <b>+25%</b>！</li>
                    <li><b>🎒 持ち物装備</b>：持ち物を装備したキャラはさらに <b>+25%</b>！</li>
                </ul>
            </div>
        `;

        body.querySelector('#ty-btn-unlock-plot')?.addEventListener('click', () => {
            const cost = getNextPlotUnlockCost(ty.unlockedPlots);
            if (cost === null || ty.bc < cost) return;
            ty.bc -= cost;
            ty.unlockedPlots = Math.min(16, ty.unlockedPlots + 1);
            saveGame();
            if (typeof window !== 'undefined' && window.cloudSync?.requestSync) {
                window.cloudSync.requestSync();
            }
            playSE('win');
            renderUpgradeModal();
            renderTycoonScreen();
            showTycoonToast(`🎉 区画 #${ty.unlockedPlots} が解放されたよ！キャラを飾ろう！`);
        });
        return;
    }

    if (_upgradeTab === 'themes') {
        const itemsHtml = TYCOON_THEMES.map(theme => {
            const unlocked = ty.unlockedThemes.includes(theme.id);
            const equipped = ty.themeId === theme.id;
            const canBuy = !unlocked && ty.bc >= theme.cost;

            let btnHtml = '';
            if (equipped) {
                btnHtml = `<button type="button" class="ty-mini-btn ty-mini-disabled" disabled>使用中 ✓</button>`;
            } else if (unlocked) {
                btnHtml = `<button type="button" class="ty-mini-btn ty-mini-blue" data-ty-equip-theme="${theme.id}">着せ替え</button>`;
            } else {
                btnHtml = `<button type="button" class="ty-mini-btn ${canBuy ? 'ty-mini-green' : 'ty-mini-disabled'}" data-ty-buy-theme="${theme.id}" ${canBuy ? '' : 'disabled'}>🪙 ${formatJaNumber(theme.cost)}</button>`;
            }

            return `
                <div class="ty-theme-row${equipped ? ' equipped' : ''}">
                    <div class="ty-theme-swatch" style="background:${theme.previewBg}">${theme.icon}</div>
                    <div class="ty-theme-meta">
                        <div class="ty-theme-name">${escapeHtml(theme.name)}</div>
                        <div class="ty-theme-desc">${escapeHtml(theme.desc)}</div>
                    </div>
                    <div class="ty-theme-act">${btnHtml}</div>
                </div>
            `;
        }).join('');

        body.innerHTML = `
            <div class="ty-sec-sub mb-10">基地の模様替えを楽しもう！解放したテーマは転生してもずっと残るよ✨</div>
            <div class="ty-theme-list">${itemsHtml}</div>
        `;

        body.querySelectorAll('[data-ty-equip-theme]').forEach(btn => {
            btn.addEventListener('click', () => {
                const tid = btn.dataset.tyEquipTheme;
                if (!ty.unlockedThemes.includes(tid)) return;
                ty.themeId = tid;
                saveGame();
                playSE('hit');
                renderUpgradeModal();
                renderTycoonScreen();
                showTycoonToast(`🎨 テーマを「${getThemeDef(tid).name}」に着せ替えたよ！`);
            });
        });

        body.querySelectorAll('[data-ty-buy-theme]').forEach(btn => {
            btn.addEventListener('click', () => {
                const tid = btn.dataset.tyBuyTheme;
                const def = getThemeDef(tid);
                if (!def || ty.unlockedThemes.includes(tid) || ty.bc < def.cost) return;
                ty.bc -= def.cost;
                ty.unlockedThemes.push(tid);
                ty.themeId = tid;
                saveGame();
                playSE('win');
                renderUpgradeModal();
                renderTycoonScreen();
                showTycoonToast(`🎉 新テーマ「${def.name}」を解放＆適用したよ！`);
            });
        });
        return;
    }

    // タブ3: 転生 (Rebirth)
    const reqPlots = 12;
    const reqBc = getRebirthCost(ty.rebirths);
    const plotsOk = ty.unlockedPlots >= reqPlots;
    const bcOk = ty.bc >= reqBc;
    const canRebirth = plotsOk && bcOk;
    const nextMultPct = Math.round((1 + (ty.rebirths + 1) * 0.5) * 100);
    const nextLockedTheme = TYCOON_THEMES.find(t => !ty.unlockedThemes.includes(t.id));

    body.innerHTML = `
        <div class="ty-rebirth-card">
            <div class="ty-rebirth-hero">🪽 基地の転生 (Rebirth #${ty.rebirths + 1})</div>
            <div class="ty-sec-sub">基地をパワーアップして生まれ変わろう！</div>

            <div class="ty-cond-list mt-10">
                <div class="ty-cond-row ${plotsOk ? 'ok' : ''}">
                    <span>${plotsOk ? '✅' : '⬜'} 解放区画 ${reqPlots} 以上</span>
                    <b>${ty.unlockedPlots} / ${reqPlots}</b>
                </div>
                <div class="ty-cond-row ${bcOk ? 'ok' : ''}">
                    <span>${bcOk ? '✅' : '⬜'} 所持BC ${formatJaNumber(reqBc)} 以上</span>
                    <b>${formatJaNumber(ty.bc)} / ${formatJaNumber(reqBc)}</b>
                </div>
            </div>

            <div class="ty-reward-box mt-10">
                <div class="ty-sec-title">🎁 転生で手に入る永続ボーナス</div>
                <ul class="ty-tip-list">
                    <li>⚡ 永続BC生産倍率 <b>+50%</b>（合計 <b>${nextMultPct}%</b>！）</li>
                    ${ty.rebirths === 0 ? '<li>👑 <b>2枠目の推し特設台座</b> を永続解放！</li>' : ''}
                    ${nextLockedTheme ? `<li>🎨 新テーマ「<b>${nextLockedTheme.icon} ${escapeHtml(nextLockedTheme.name)}</b>」を無料解放！</li>` : '<li>🎨 全テーマ制覇済み！</li>'}
                    <li>📖 強化ページボーナス：<b>📕赤のページ×5 ＋ 📘青のページ×5</b></li>
                </ul>
            </div>

            <div class="ty-keep-box mt-10">
                <div class="ty-keep-ok">🛡️ <b>消えないもの</b>：所持キャラ・キャラLv・本編XP・解放済みテーマ・スタンプ帳</div>
                <div class="ty-keep-reset">🔄 <b>リセットされるもの</b>：所持BC・貯蔵BC・解放区画(4へ)・台座Lv(1へ)</div>
            </div>

            <button type="button" id="ty-btn-do-rebirth" class="menu-btn ${canRebirth ? 'btn-reincarnation' : 'btn-gray'} mt-15" ${canRebirth ? '' : 'disabled'}>
                🪽 転生を実行する！
            </button>
        </div>
    `;

    body.querySelector('#ty-btn-do-rebirth')?.addEventListener('click', executeTycoonRebirth);
}

async function executeTycoonRebirth() {
    const ty = ensureTycoonState();
    const reqBc = getRebirthCost(ty.rebirths);
    if (ty.unlockedPlots < 12 || ty.bc < reqBc) return;

    const ok = await showConfirm(
        `🪽 基地の転生（${ty.rebirths + 1}回目）を実行しますか？\n\n` +
        `【獲得】永続BC倍率 +50% / 📕赤×5 & 📘青×5${ty.rebirths === 0 ? ' / 👑推し枠+1' : ''}\n` +
        `【リセット】所持BC・貯蔵BC・解放区画(4へ)・台座Lv(1へ)\n` +
        `※本編の所持キャラ・XP・テーマ・スタンプ帳は一切消えません！`
    );
    if (!ok) return;

    ty.rebirths += 1;
    ty.bc = 0;
    ty.storedBc = 0;
    ty.unlockedPlots = 4;

    // 新規テーマ解放（未解放があれば先頭1つ解放）
    let unlockedThemeName = '';
    const nextTheme = TYCOON_THEMES.find(t => !ty.unlockedThemes.includes(t.id));
    if (nextTheme) {
        ty.unlockedThemes.push(nextTheme.id);
        ty.themeId = nextTheme.id;
        unlockedThemeName = `${nextTheme.icon} ${nextTheme.name}`;
    }

    // 全台座のLvを1に戻し、区画4〜15の配置をクリア（0〜3の配置キャラは保持して快適再開）
    for (let i = 0; i < 16; i++) {
        ty.plots[i].lv = 1;
        if (i >= 4) {
            ty.plots[i].c = null;
            ty.plots[i].t = 'FREE';
        }
    }

    // 強化ページボーナス付与（本編XPは一切付与しない）
    gameState.inventory.redPages = (Number(gameState.inventory.redPages) || 0) + 5;
    gameState.inventory.bluePages = (Number(gameState.inventory.bluePages) || 0) + 5;

    saveGame();
    if (typeof window !== 'undefined' && window.cloudSync?.requestSync) {
        window.cloudSync.requestSync();
    }
    try { updateCategoryBadges(); } catch (e) {}

    playSE('win');
    renderUpgradeModal();
    renderTycoonScreen();

    await showAlert(
        `🎉 転生（Rebirth #${ty.rebirths}）大成功！！\n\n` +
        `⚡ 永続BC生産倍率：${Math.round((1 + ty.rebirths * 0.5) * 100)}%\n` +
        `📖 📕赤のページ×5 ＋ 📘青のページ×5 を獲得！` +
        (ty.rebirths === 1 ? `\n👑 2枠目の推し特設台座が解放されたよ！` : '') +
        (unlockedThemeName ? `\n🎨 新テーマ「${unlockedThemeName}」を解放＆適用！` : '')
    );
}

// ==========================================
// 強化ページ交換所モーダル (#ty-shop-modal) ※📕/📘専用・XP交換なし
// ==========================================

function openShopModal() {
    renderShopModal();
    document.getElementById('ty-shop-modal')?.classList.remove('hidden');
    playSE('count');
}

function closeShopModal() {
    document.getElementById('ty-shop-modal')?.classList.add('hidden');
}

function getPageExchangePrices(perQuiz, usedCount) {
    const idx = Math.min(PAGE_ESCALATION_MULTS.length - 1, Math.max(0, usedCount));
    const mult = PAGE_ESCALATION_MULTS[idx];
    const singleCost = Math.floor(Math.max(400, perQuiz * 8) * mult);
    const setCost = Math.floor(Math.max(700, perQuiz * 14) * mult);
    return { singleCost, setCost, mult };
}

function renderShopModal() {
    const ty = ensureTycoonState();
    const calc = calcTycoonBasePerQuiz();
    const used = ty.dailyPageExchanged.count;
    const remain = Math.max(0, DAILY_PAGE_LIMIT - used);
    const effectivePerQuiz = Math.max(calc.perQuiz, Number(ty.dailyPeakPerQuiz?.value) || 0);
    const { singleCost, setCost } = getPageExchangePrices(effectivePerQuiz, used);

    const redOwned = Number(gameState.inventory?.redPages) || 0;
    const blueOwned = Number(gameState.inventory?.bluePages) || 0;

    const offers = [
        {
            id: 'red',
            icon: '📕',
            name: '赤のページ ×1',
            desc: 'ショップで「赤い本（XP強化書）」へ交換できる強化ページ！',
            cost: singleCost,
            red: 1,
            blue: 0
        },
        {
            id: 'blue',
            icon: '📘',
            name: '青のページ ×1',
            desc: 'ショップで「青い本（XP強化書）」へ交換できる強化ページ！',
            cost: singleCost,
            red: 0,
            blue: 1
        },
        {
            id: 'both',
            icon: '📚',
            name: '赤＆青ページセット（各×1）',
            desc: '📕赤のページ×1 と 📘青のページ×1 のお得セット！',
            cost: setCost,
            red: 1,
            blue: 1
        }
    ];

    const body = document.getElementById('ty-shop-body');
    if (!body) return;

    const rowsHtml = offers.map(item => {
        const disabled = remain <= 0 || ty.bc < item.cost;
        return `
            <div class="ty-shop-row">
                <div class="ty-shop-ico">${item.icon}</div>
                <div class="ty-shop-meta">
                    <div class="ty-shop-name">${escapeHtml(item.name)}</div>
                    <div class="ty-shop-desc">${escapeHtml(item.desc)}</div>
                </div>
                <button type="button" class="ty-mini-btn ${disabled ? 'ty-mini-disabled' : 'ty-mini-orange'}"
                        data-ty-exchange="${item.id}" ${disabled ? 'disabled' : ''}>
                    🪙 ${formatJaNumber(item.cost)}
                </button>
            </div>
        `;
    }).join('');

    body.innerHTML = `
        <div class="ty-modal-bc-strip">
            <span>🪙 所持BC: <b>${formatJaNumber(ty.bc)}</b></span>
            <span>📅 本日の残り: <b>${remain} / ${DAILY_PAGE_LIMIT} 回</b></span>
        </div>
        <div class="ty-page-stock-bar">
            <span>所持中：📕 赤のページ <b>${redOwned}</b> 枚</span>
            <span>📘 青のページ <b>${blueOwned}</b> 枚</span>
        </div>
        <div class="ty-sec-sub mb-10">
            ※強化ページ専用交換所です（1日最大${DAILY_PAGE_LIMIT}回・回数に応じてレート上昇）。本編XPとの直接交換はありません。
        </div>
        <div class="ty-shop-list">${rowsHtml}</div>
        ${remain <= 0 ? '<div class="ty-limit-note mt-10">🌙 本日の交換上限（5回）に達しました！また明日交換しよう！</div>' : ''}
    `;

    body.querySelectorAll('[data-ty-exchange]').forEach(btn => {
        btn.addEventListener('click', () => {
            const kind = btn.dataset.tyExchange;
            const offer = offers.find(o => o.id === kind);
            if (!offer) return;
            const curTy = ensureTycoonState();
            if (curTy.dailyPageExchanged.count >= DAILY_PAGE_LIMIT) return;
            if (curTy.bc < offer.cost) return;

            curTy.bc -= offer.cost;
            curTy.dailyPageExchanged.count += 1;
            if (offer.red > 0) gameState.inventory.redPages = (Number(gameState.inventory.redPages) || 0) + offer.red;
            if (offer.blue > 0) gameState.inventory.bluePages = (Number(gameState.inventory.bluePages) || 0) + offer.blue;

            saveGame();
            if (typeof window !== 'undefined' && window.cloudSync?.requestSync) {
                window.cloudSync.requestSync();
            }
            playSE('win');
            renderShopModal();
            renderTycoonScreen();
            showTycoonToast(`📖 ${offer.name} を交換したよ！`);
        });
    });
}

// ==========================================
// クイズエンジン（フィーバー5問 / 怪盗3問 / フレンド潜入3問）
// ==========================================

function stopQuizTimers() {
    if (_quizState.timerId) {
        clearInterval(_quizState.timerId);
        _quizState.timerId = null;
    }
    if (_quizState.nextTimerId) {
        clearTimeout(_quizState.nextTimerId);
        _quizState.nextTimerId = null;
    }
}

function closeQuizModal() {
    _quizRunSeq++;
    stopQuizTimers();
    _quizState.active = false;
    document.getElementById('ty-quiz-modal')?.classList.add('hidden');
    renderTycoonScreen();
}

async function openQuizSetupModal(mode = 'fever') {
    const mySeq = ++_quizRunSeq;
    stopQuizTimers();
    const ty = ensureTycoonState();
    _quizState.mode = mode;
    _quizState.active = false;

    const titleEl = document.getElementById('ty-quiz-title');
    const bodyEl = document.getElementById('ty-quiz-body');
    if (!bodyEl) return;

    const calc = calcTycoonBasePerQuiz();
    const modalEl = document.getElementById('ty-quiz-modal');
    modalEl?.classList.remove('hidden');

    if (mode === 'fever') {
        if (titleEl) titleEl.textContent = '⚡ フィーバー学習（5問）';
        bodyEl.innerHTML = `
            <div class="ty-quiz-intro ty-intro-fever">
                <div class="ty-intro-badge">⚡ 連続正解で最大 ×5.0 倍生産！</div>
                <div class="ty-intro-desc">
                    現在の基礎生産力：<b>+${formatJaNumber(calc.perQuiz)} BC/問</b><br>
                    コンボ倍率：<b>×1.5 → ×2.0 → ×3.0 → ×4.0 → ×5.0</b><br>
                    速答（FAST）：さらに <b>×1.3倍</b>！
                </div>
            </div>
            <div class="adv-setup-grid">
                <div class="adv-form-row">
                    <label for="ty-quiz-grade">🎓 学年</label>
                    <select id="ty-quiz-grade" class="adv-select"></select>
                </div>
                <div class="adv-form-row">
                    <label for="ty-quiz-subject">📚 教科</label>
                    <select id="ty-quiz-subject" class="adv-select"></select>
                </div>
            </div>
            <button type="button" id="ty-btn-quiz-go" class="menu-btn btn-orange mt-10">⚡ フィーバースタート！</button>
            <button type="button" class="menu-btn btn-gray mt-10" data-ty-close="quiz">もどる</button>
        `;
    } else if (mode === 'raid') {
        const rewardBc = Math.floor(calc.perQuiz * 15);
        const raidPageRemain = Math.max(0, DAILY_RAID_PAGE_LIMIT - (Number(ty.dailyRaidPages?.count) || 0));
        if (titleEl) titleEl.textContent = '🕵️ 怪盗ボーナス防衛（3問）';
        bodyEl.innerHTML = `
            <div class="ty-quiz-intro ty-intro-raid">
                <div class="ty-intro-badge">🛡️ 完全ノーリスク・チャンスイベント！</div>
                <div class="ty-intro-desc">
                    3問中 <b>2問以上正解</b> で撃退成功！<br>
                    🎁 勝利ボーナス：<b>+${formatJaNumber(rewardBc)} BC</b> ＋ 📕📘ページ×2（本日残り${raidPageRemain}/${DAILY_RAID_PAGE_LIMIT}回） ＋ 記念スタンプ<br>
                    <span class="ty-safe-note">※失敗・スキップしても BC・キャラ・XP は一切減りません！</span>
                </div>
            </div>
            <div class="adv-setup-grid">
                <div class="adv-form-row">
                    <label for="ty-quiz-grade">🎓 出題する学年</label>
                    <select id="ty-quiz-grade" class="adv-select"></select>
                </div>
                <div class="adv-form-row">
                    <label for="ty-quiz-subject">📚 教科</label>
                    <select id="ty-quiz-subject" class="adv-select"></select>
                </div>
            </div>
            <button type="button" id="ty-btn-quiz-go" class="menu-btn btn-green mt-10">🕵️ 3問防衛スタート！</button>
            <button type="button" id="ty-btn-quiz-skip" class="menu-btn btn-gray mt-10">今はスキップ（ノーペナルティ）</button>
        `;
    } else {
        const rewardBc = Math.floor(calc.perQuiz * 12);
        if (titleEl) titleEl.textContent = '🔍 フレンド基地 潜入クイズ（3問）';
        bodyEl.innerHTML = `
            <div class="ty-quiz-intro ty-intro-friend">
                <div class="ty-intro-badge">🛡️ 完全ノーリスク・フレンド潜入！</div>
                <div class="ty-intro-desc">
                    3問中 <b>2問以上正解</b> で友達の推しキャラ記念シールをGET！<br>
                    🎁 勝利ボーナス：<b>+${formatJaNumber(rewardBc)} BC</b> ＋ 📒記念スタンプ登録<br>
                    <span class="ty-safe-note">※失敗しても自分・友達どちらのデータも一切減りません！</span>
                </div>
            </div>
            <div class="adv-setup-grid">
                <div class="adv-form-row">
                    <label for="ty-quiz-grade">🎓 出題する学年</label>
                    <select id="ty-quiz-grade" class="adv-select"></select>
                </div>
                <div class="adv-form-row">
                    <label for="ty-quiz-subject">📚 教科</label>
                    <select id="ty-quiz-subject" class="adv-select"></select>
                </div>
            </div>
            <button type="button" id="ty-btn-quiz-go" class="menu-btn btn-blue mt-10">🔍 潜入クイズスタート！</button>
            <button type="button" class="menu-btn btn-gray mt-10" data-ty-close="quiz">もどる</button>
        `;
    }

    const gradeSel = document.getElementById('ty-quiz-grade');
    const subjSel = document.getElementById('ty-quiz-subject');
    const initGrade = populateGradeSelect(gradeSel, '');
    await populateSubjectSelect(initGrade, subjSel, true);
    if (mySeq !== _quizRunSeq) return;

    gradeSel?.addEventListener('change', async () => {
        const g = gradeSel.value || '';
        if (g) { try { localStorage.setItem('sq_last_adv_grade', g); } catch (e) {} }
        await populateSubjectSelect(g, subjSel, true);
    });

    bodyEl.querySelector('#ty-btn-quiz-go')?.addEventListener('click', async () => {
        const g = gradeSel?.value || '';
        if (!g) {
            showAlert('もんだいの 学年を 選んでね！');
            gradeSel?.focus();
            return;
        }
        const s = subjSel?.value || 'ALL';
        try { localStorage.setItem('sq_last_adv_grade', g); } catch (e) {}
        await startTycoonQuizRun(mode, g, s);
    });

    bodyEl.querySelector('#ty-btn-quiz-skip')?.addEventListener('click', () => {
        skipPendingRaid();
        closeQuizModal();
    });

    playSE('count');
}

function skipPendingRaid() {
    const ty = ensureTycoonState();
    ty.pendingRaid = false;
    saveGame();
    try { updateCategoryBadges(); } catch (e) {}
    playSE('count');
    renderTycoonScreen();
    showTycoonToast('🛡️ 怪盗チャンスをスキップしたよ（ペナルティなし！）');
}

async function startTycoonQuizRun(mode, grade, subject) {
    const mySeq = ++_quizRunSeq;
    stopQuizTimers();
    const bodyEl = document.getElementById('ty-quiz-body');
    if (bodyEl) {
        bodyEl.innerHTML = `<div class="ty-loading-box">📚 問題を準備しています...</div>`;
    }

    const pool = await loadQuestionPool({ grade, subject, unit: 'ALL', includeCalc: true });
    const modalEl = document.getElementById('ty-quiz-modal');
    if (mySeq !== _quizRunSeq || !modalEl || modalEl.classList.contains('hidden')) {
        return;
    }

    _quizState.active = true;
    _quizState.mode = mode;
    _quizState.grade = grade;
    _quizState.subject = subject;
    _quizState.pool = pool;
    _quizState.totalQ = (mode === 'fever') ? 5 : 3;
    _quizState.qIndex = 0;
    _quizState.correctCount = 0;
    _quizState.combo = 0;
    _quizState.earnedBc = 0;
    _quizState.fastCount = 0;
    _quizState.maxTime = QUIZ_TIME_LIMIT_SEC;
    _quizState.locked = false;

    playSE('start');
    showNextTycoonQuestion();
}

function showNextTycoonQuestion() {
    if (!_quizState.active) return;
    if (_quizState.qIndex >= _quizState.totalQ) {
        finishTycoonQuizRun();
        return;
    }

    stopQuizTimers();
    _quizState.locked = false;
    _quizState.timeLeft = _quizState.maxTime;
    const q = pickNextQuestion(_quizState.pool, true);
    _quizState.currentQ = q;

    const bodyEl = document.getElementById('ty-quiz-body');
    if (!bodyEl) return;

    const qNum = _quizState.qIndex + 1;
    const choices = [...(q.choices || [])].sort(() => Math.random() - 0.5);

    const topMetaHtml = _quizState.mode === 'fever'
        ? `<div class="ty-fever-combo-strip">
               ${FEVER_COMBO_MULTS.map((m, i) => {
                   const cls = i < _quizState.combo ? 'done' : (i === _quizState.combo ? 'next' : '');
                   return `<span class="ty-combo-step ${cls}">×${m.toFixed(1)}</span>`;
               }).join('')}
           </div>
           <div class="ty-quiz-hud">
               <span>📝 第 ${qNum} / ${_quizState.totalQ} 問</span>
               <span>🪙 今回獲得: <b id="ty-q-earned">+${formatJaNumber(_quizState.earnedBc)}</b></span>
           </div>`
        : `<div class="ty-quiz-hud">
               <span>📝 第 ${qNum} / ${_quizState.totalQ} 問</span>
               <span>✅ 正解: <b>${_quizState.correctCount}</b> / 2問で勝利</span>
           </div>
           <div class="ty-norisk-pill">🛡️ 完全ノーリスク（失敗しても損失ゼロ！）</div>`;

    const subjectTag = `${q.grade || _quizState.grade}・${q.subject || '問題'}`;

    bodyEl.innerHTML = `
        ${topMetaHtml}
        <div class="adv-timer-track mt-5">
            <div id="ty-q-timer-fill" class="adv-timer-fill" style="width:100%"></div>
        </div>
        <div class="ty-q-meta-row">
            <span class="ty-q-tag">${escapeHtml(subjectTag)}</span>
            <span id="ty-q-timer-txt" class="ty-q-timer-txt">${_quizState.maxTime.toFixed(1)}s</span>
        </div>
        <div class="adv-q-box ty-q-box">${escapeHtml(q.q || '')}</div>
        <div id="ty-q-feedback" class="ty-q-feedback"></div>
        <div class="adv-choices-grid ty-choices-grid">
            ${choices.map((ch, i) =>
                `<button type="button" class="adv-choice-btn ty-choice-btn" data-ty-ans="${i}">${escapeHtml(ch)}</button>`
            ).join('')}
        </div>
    `;

    bodyEl.querySelectorAll('[data-ty-ans]').forEach((btn, idx) => {
        btn.addEventListener('click', () => handleTycoonQuizAnswer(choices[idx], btn, choices));
    });

    _quizState.lastTickAt = performance.now();
    _quizState.timerId = setInterval(() => {
        if (!_quizState.active || _quizState.locked) return;
        const now = performance.now();
        const dt = Math.min(0.2, (now - _quizState.lastTickAt) / 1000);
        _quizState.lastTickAt = now;
        _quizState.timeLeft = Math.max(0, _quizState.timeLeft - dt);

        const pct = (_quizState.timeLeft / _quizState.maxTime) * 100;
        const fillEl = document.getElementById('ty-q-timer-fill');
        const txtEl = document.getElementById('ty-q-timer-txt');
        if (fillEl) {
            fillEl.style.width = `${pct.toFixed(1)}%`;
            fillEl.classList.toggle('danger', pct < 30);
        }
        if (txtEl) txtEl.textContent = `${_quizState.timeLeft.toFixed(1)}s`;

        if (_quizState.timeLeft <= 0) {
            handleTycoonQuizAnswer(null, null, choices);
        }
    }, 80);
}

function handleTycoonQuizAnswer(selectedChoice, clickedBtn, allChoices) {
    if (!_quizState.active || _quizState.locked) return;
    _quizState.locked = true;
    stopQuizTimers();

    const q = _quizState.currentQ;
    const correctStr = String(q?.a ?? '').trim();
    const isCorrect = selectedChoice !== null && String(selectedChoice).trim() === correctStr;

    // 共通アダプタへ解答結果を記録（tycoonBc: false で二重貯蔵を完全防止）
    const res = recordAnswerResult({
        question: q,
        isCorrect,
        timeLeft: _quizState.timeLeft,
        maxTime: _quizState.maxTime,
        combo: _quizState.combo,
        hooks: {
            revenge: true,
            studyel: true,
            farm: true,
            tycoonBc: false,
            missions: true
        }
    });

    const bodyEl = document.getElementById('ty-quiz-body');
    const btns = bodyEl ? Array.from(bodyEl.querySelectorAll('.ty-choice-btn')) : [];
    btns.forEach((b, i) => {
        b.disabled = true;
        if (String(allChoices[i]).trim() === correctStr) {
            b.classList.add(isCorrect && b === clickedBtn ? 'correct' : 'hint-answer');
        }
    });
    if (!isCorrect && clickedBtn) {
        clickedBtn.classList.add('wrong');
    }

    const fbEl = document.getElementById('ty-q-feedback');

    if (isCorrect) {
        _quizState.correctCount += 1;
        _quizState.combo += 1;
        playSE('hit');

        if (_quizState.mode === 'fever') {
            const ty = ensureTycoonState();
            const { perQuiz } = calcTycoonBasePerQuiz();
            const comboMult = FEVER_COMBO_MULTS[Math.min(FEVER_COMBO_MULTS.length - 1, _quizState.combo - 1)];
            const isFast = res.speed.rank === 'FAST';
            if (isFast) _quizState.fastCount += 1;
            const fastMult = isFast ? FEVER_FAST_MULT : 1.0;
            const gradeW = getGradeWeight(q?.grade || _quizState.grade);
            const gained = Math.max(1, Math.floor(perQuiz * gradeW * comboMult * fastMult));

            ty.bc = (Number(ty.bc) || 0) + gained;
            ty.totalEarnedBc = (Number(ty.totalEarnedBc) || 0) + gained;
            ty.totalQuizProduced = (parseInt(ty.totalQuizProduced, 10) || 0) + 1;
            _quizState.earnedBc += gained;

            const earnedEl = document.getElementById('ty-q-earned');
            if (earnedEl) earnedEl.textContent = `+${formatJaNumber(_quizState.earnedBc)}`;

            if (fbEl) {
                fbEl.className = 'ty-q-feedback ok';
                fbEl.textContent = `⭕ 正解！ +${formatJaNumber(gained)} BC（×${comboMult.toFixed(1)}${isFast ? ' ＋ ⚡FAST ×1.3' : ''}）`;
            }
        } else {
            if (fbEl) {
                fbEl.className = 'ty-q-feedback ok';
                fbEl.textContent = `⭕ ナイス防衛！ (${_quizState.correctCount}問目正解！)`;
            }
        }
    } else {
        _quizState.combo = 0;
        playSE('miss');
        if (fbEl) {
            fbEl.className = 'ty-q-feedback ng';
            fbEl.textContent = selectedChoice === null
                ? `⏰ 時間切れ！正解は「${correctStr}」`
                : `❌ おしい！正解は「${correctStr}」`;
        }
    }

    _quizState.qIndex += 1;
    _quizState.nextTimerId = setTimeout(() => {
        showNextTycoonQuestion();
    }, isCorrect ? 800 : 1250);
}

function finishTycoonQuizRun() {
    stopQuizTimers();
    _quizState.active = false;
    const ty = ensureTycoonState();
    const calc = calcTycoonBasePerQuiz();
    const bodyEl = document.getElementById('ty-quiz-body');
    if (!bodyEl) return;

    if (_quizState.mode === 'fever') {
        const isPerfect = _quizState.correctCount === _quizState.totalQ;
        const isWin = _quizState.correctCount >= 3;

        // フィーバー完了時に怪盗ボーナスチャンスを発生（3問以上正解・任意・完全ノーリスク）
        if (_quizState.correctCount >= 3) {
            ty.pendingRaid = true;
            ty.raidCounter = 0;
        }

        // 本編XPは付与せず（earnedXp: 0）、統計・ミッション・セーブ＆同期を実行
        finalizeAdventurePlay({ earnedXp: 0, isWin });
        playSE(isWin ? 'win' : 'count');
        renderTycoonScreen();

        bodyEl.innerHTML = `
            <div class="ty-result-box ${isPerfect ? 'ty-result-perfect' : ''}">
                <div class="ty-result-icon">${isPerfect ? '🎉⚡🎊' : '⚡'}</div>
                <div class="ty-result-title">${isPerfect ? 'パーフェクトフィーバー大収穫！！' : 'フィーバー学習 完了！'}</div>
                <div class="ty-result-stats">
                    <div class="ty-res-row"><span>正解数</span><b>${_quizState.correctCount} / ${_quizState.totalQ} 問</b></div>
                    <div class="ty-res-row"><span>⚡ FAST速答</span><b>${_quizState.fastCount} 回</b></div>
                    <div class="ty-res-row highlight"><span>🪙 獲得ベースコイン</span><b>+${formatJaNumber(_quizState.earnedBc)} BC</b></div>
                </div>
                ${ty.pendingRaid ? `
                    <div class="ty-raid-notice mt-10">
                        🕵️ <b>怪盗ボーナスチャンス</b>が発生したよ！<br>
                        <small>完全ノーリスクで大量BC＋📕📘ページをゲットしよう！</small>
                    </div>
                    <button type="button" id="ty-res-raid-btn" class="menu-btn btn-orange mt-10">🕵️ 怪盗ボーナスに挑戦！</button>
                ` : ''}
                <button type="button" id="ty-res-again-btn" class="menu-btn btn-blue mt-10">⚡ もう1回フィーバー学習</button>
                <button type="button" class="menu-btn btn-gray mt-10" data-ty-close="quiz">🏠 基地へもどる</button>
            </div>
        `;

        bodyEl.querySelector('#ty-res-raid-btn')?.addEventListener('click', () => openQuizSetupModal('raid'));
        bodyEl.querySelector('#ty-res-again-btn')?.addEventListener('click', () => openQuizSetupModal('fever'));
        return;
    }

    if (_quizState.mode === 'raid') {
        const isWin = _quizState.correctCount >= 2;
        ty.pendingRaid = false;

        if (isWin) {
            const bonusBc = Math.floor(calc.perQuiz * 15);
            const raidUsed = Number(ty.dailyRaidPages?.count) || 0;
            const canGrantRaidPages = raidUsed < DAILY_RAID_PAGE_LIMIT;
            let redAdd = 0;
            let blueAdd = 0;
            if (canGrantRaidPages) {
                for (let k = 0; k < 2; k++) {
                    if (Math.random() < 0.5) redAdd++;
                    else blueAdd++;
                }
                ty.dailyRaidPages.count = raidUsed + 1;
            }
            ty.bc = (Number(ty.bc) || 0) + bonusBc;
            ty.totalEarnedBc = (Number(ty.totalEarnedBc) || 0) + bonusBc;

            const topCharId = getTopPlacedCharId(ty);
            pushStamp(ty, ['🕵️怪盗撃退', topCharId, getTodayStr()]);

            finalizeAdventurePlay({ earnedXp: 0, isWin: true, redPages: redAdd, bluePages: blueAdd });
            playSE('win');
            renderTycoonScreen();

            const pageLabel = canGrantRaidPages
                ? `${redAdd > 0 ? `📕×${redAdd} ` : ''}${blueAdd > 0 ? `📘×${blueAdd}` : ''}`
                : `本日の上限（${DAILY_RAID_PAGE_LIMIT}回）達成済み`;

            bodyEl.innerHTML = `
                <div class="ty-result-box ty-result-perfect">
                    <div class="ty-result-icon">🏆🕵️✨</div>
                    <div class="ty-result-title">怪盗撃退 大成功！！</div>
                    <div class="ty-result-stats">
                        <div class="ty-res-row"><span>正解数</span><b>${_quizState.correctCount} / 3 問</b></div>
                        <div class="ty-res-row highlight"><span>🪙 ボーナスBC</span><b>+${formatJaNumber(bonusBc)} BC</b></div>
                        <div class="ty-res-row"><span>📖 強化ページ</span><b>${pageLabel}</b></div>
                        <div class="ty-res-row"><span>📒 記念スタンプ</span><b>スタンプ帳に登録！</b></div>
                    </div>
                    <button type="button" class="menu-btn btn-green mt-15" data-ty-close="quiz">🏠 基地へもどる</button>
                </div>
            `;
        } else {
            // 完全ペナルティなし！BC・storedBc・キャラ・XP は1つも減らない
            finalizeAdventurePlay({ earnedXp: 0, isWin: false });
            playSE('count');
            renderTycoonScreen();

            bodyEl.innerHTML = `
                <div class="ty-result-box">
                    <div class="ty-result-icon">🛡️✨</div>
                    <div class="ty-result-title">おしい！また次がんばろう！</div>
                    <div class="ty-result-stats">
                        <div class="ty-res-row"><span>正解数</span><b>${_quizState.correctCount} / 3 問</b></div>
                        <div class="ty-res-row"><span>🛡️ 防衛バリア</span><b>BC・キャラ・XP すべて無傷！</b></div>
                    </div>
                    <div class="ty-sec-sub mt-10">ペナルティは一切ないよ！またクイズを解いて次のチャンスを狙おう！</div>
                    <button type="button" class="menu-btn btn-gray mt-15" data-ty-close="quiz">🏠 基地へもどる</button>
                </div>
            `;
        }
        return;
    }

    // mode === 'friend' (フレンド基地 ボーナス潜入クイズ・完全ノーリスク)
    const isWin = _quizState.correctCount >= 2;
    const friend = _loadedFriendBase;

    if (isWin) {
        const bonusBc = Math.floor(calc.perQuiz * 12);
        ty.bc = (Number(ty.bc) || 0) + bonusBc;
        ty.totalEarnedBc = (Number(ty.totalEarnedBc) || 0) + bonusBc;

        const stickerCharId = friend?.oshiId || friend?.plots?.[0]?.c || '1';
        const stampLabel = friend?.shortId || 'フレンド基地';
        pushStamp(ty, [stampLabel, String(stickerCharId), getTodayStr()]);

        finalizeAdventurePlay({ earnedXp: 0, isWin: true });
        playSE('win');
        renderTycoonScreen();

        const stickerMaster = resolveFriendCharaMaster(stickerCharId);

        bodyEl.innerHTML = `
            <div class="ty-result-box ty-result-perfect">
                <div class="ty-result-icon">🎉📒✨</div>
                <div class="ty-result-title">潜入クイズ 大成功！！</div>
                <div class="ty-sticker-preview">
                    ${renderCharaVisualHtml(stickerMaster, 56, 'ty-sticker-img')}
                    <div>
                        <div class="ty-sec-title">記念シール GET！</div>
                        <div class="ty-sec-sub">${escapeHtml(stampLabel)} の ${escapeHtml(stickerMaster.name)}</div>
                    </div>
                </div>
                <div class="ty-result-stats mt-10">
                    <div class="ty-res-row"><span>正解数</span><b>${_quizState.correctCount} / 3 問</b></div>
                    <div class="ty-res-row highlight"><span>🪙 ボーナスBC</span><b>+${formatJaNumber(bonusBc)} BC</b></div>
                </div>
                <button type="button" id="ty-res-stamps-btn" class="menu-btn btn-blue mt-10">📒 スタンプ帳を見る</button>
                <button type="button" class="menu-btn btn-gray mt-10" data-ty-close="quiz">🏠 基地へもどる</button>
            </div>
        `;

        bodyEl.querySelector('#ty-res-stamps-btn')?.addEventListener('click', () => {
            closeQuizModal();
            openFriendModal('stamps');
        });
    } else {
        // 完全ペナルティなし！
        finalizeAdventurePlay({ earnedXp: 0, isWin: false });
        playSE('count');
        renderTycoonScreen();

        bodyEl.innerHTML = `
            <div class="ty-result-box">
                <div class="ty-result-icon">🛡️🏠</div>
                <div class="ty-result-title">おしい！潜入クイズ終了</div>
                <div class="ty-result-stats">
                    <div class="ty-res-row"><span>正解数</span><b>${_quizState.correctCount} / 3 問</b></div>
                    <div class="ty-res-row"><span>🛡️ 安心設計</span><b>ペナルティゼロ！損失なし！</b></div>
                </div>
                <div class="ty-sec-sub mt-10">何回でもノーリスクで再挑戦できるよ！</div>
                <button type="button" id="ty-res-retry-fr" class="menu-btn btn-blue mt-10">🔍 もう1回挑戦する</button>
                <button type="button" class="menu-btn btn-gray mt-10" data-ty-close="quiz">🏠 基地へもどる</button>
            </div>
        `;
        bodyEl.querySelector('#ty-res-retry-fr')?.addEventListener('click', () => openQuizSetupModal('friend'));
    }
}

function getTopPlacedCharId(ty) {
    const oshi = ty.plots.slice(0, ty.unlockedPlots).find(p => p.c && p.t === 'OSHI');
    if (oshi) return String(oshi.c);
    const any = ty.plots.slice(0, ty.unlockedPlots).find(p => p.c);
    return any ? String(any.c) : '1';
}

function pushStamp(ty, entry) {
    if (!Array.isArray(ty.stamps)) ty.stamps = [];
    ty.stamps.push(entry);
    if (ty.stamps.length > 30) {
        ty.stamps = ty.stamps.slice(-30);
    }
}

// ==========================================
// フレンドQR基地共有・見学・記念スタンプ帳 (#ty-friend-modal)
// ==========================================

function resolveFriendCharaMaster(charId) {
    const idStr = String(charId || '1');
    const found = getCharaMaster(idStr);
    if (found) return found;
    if (idStr.startsWith('studyel_')) {
        return {
            id: idStr,
            name: 'スタディエル',
            rarity: 'UR',
            type: 'ALL',
            isStudyel: true
        };
    }
    return { id: idStr, name: `文房具#${idStr}`, rarity: 'N', type: 'ATK', icon: '✏️' };
}

/**
 * QR共有用の超コンパクトペイロード生成（URL全体400文字以内厳守）
 */
function buildTycoonSharePayload() {
    const ty = ensureTycoonState();
    const calc = calcTycoonBasePerQuiz();
    const theme = getThemeDef(ty.themeId);

    // 上位8体の配置キャラを抽出（推し優先→生産力順）
    const placed = [];
    for (let i = 0; i < ty.unlockedPlots; i++) {
        const p = ty.plots[i];
        if (!p || !p.c) continue;
        const detail = calc.plotDetails[i];
        placed.push({
            c: String(p.c),
            lv: p.lv,
            tCode: PEDESTAL_TYPES[p.t]?.code ?? 0,
            isOshi: p.t === 'OSHI',
            contrib: detail?.perQuizContribution || 0
        });
    }
    placed.sort((a, b) => {
        if (a.isOshi !== b.isOshi) return a.isOshi ? -1 : 1;
        return b.contrib - a.contrib;
    });

    const top8 = placed.slice(0, 8).map(item => [item.c, item.lv, item.tCode]);
    const oshiId = placed[0]?.c || '1';

    return {
        a: packAvatarCode(),
        th: theme.index,
        r: ty.rebirths,
        u: ty.unlockedPlots,
        pw: calc.perQuiz,
        o: oshiId,
        p: top8
    };
}

function parseFriendShareData(data) {
    if (!data || typeof data !== 'object') return null;
    const unpacked = unpackAvatarCode(data.a);
    const themeIdx = Math.min(TYCOON_THEMES.length - 1, Math.max(0, parseInt(data.th, 10) || 0));
    const theme = TYCOON_THEMES[themeIdx] || TYCOON_THEMES[0];
    const rebirths = Math.max(0, parseInt(data.r, 10) || 0);
    const unlockedPlots = Math.min(16, Math.max(4, parseInt(data.u, 10) || 4));
    const perQuiz = Math.max(10, parseInt(data.pw, 10) || 10);
    const rawPlots = Array.isArray(data.p) ? data.p.slice(0, 8) : [];
    const plots = rawPlots.map(arr => ({
        c: String(Array.isArray(arr) ? arr[0] : (arr?.c || '1')),
        lv: Math.min(5, Math.max(1, parseInt(Array.isArray(arr) ? arr[1] : arr?.lv, 10) || 1)),
        t: PEDESTAL_CODE_TO_ID[Array.isArray(arr) ? arr[2] : 0] || 'FREE'
    }));
    const oshiId = String(data.o || plots[0]?.c || '1');

    // アバター配列から短縮識別IDを生成
    const avArr = Array.isArray(data.a) ? data.a : [0, 0, 0];
    const hash = avArr.reduce((acc, v, i) => (acc * 31 + (Number(v) || 0) + i) % 9973, 17);
    const shortId = `フレンド#${String(hash).padStart(4, '0')}`;

    return {
        shortId,
        avatar: unpacked.avatar,
        msg: unpacked.msg,
        theme,
        rebirths,
        unlockedPlots,
        perQuiz,
        oshiId,
        plots
    };
}

function openTycoonQrModal(initialTab = 'send') {
    const payloadData = buildTycoonSharePayload();
    openQrShareModal({
        mode: 'tycoon',
        title: '📷 秘密基地のQR共有',
        subtitle: '自分の基地を友達に見せたり、友達の基地QRを読み込んで見学＆潜入クイズしよう！',
        payloadData,
        initialTab,
        onScanned: (decoded) => {
            const friend = parseFriendShareData(decoded?.data);
            if (!friend) {
                showAlert('⚠️ 基地データの読み込みに失敗しました。');
                return;
            }
            _loadedFriendBase = friend;
            openFriendModal('visit');
            showTycoonToast(`🏠 ${friend.shortId} の秘密基地へ遊びに来たよ！`);
        }
    });
}

function handleIncomingTycoonShare(decoded) {
    const friend = parseFriendShareData(decoded?.data);
    if (!friend) return;
    _loadedFriendBase = friend;
    openTycoonBase();
    openFriendModal('visit');
    showTycoonToast(`📷 招待リンクから ${friend.shortId} の基地を訪問したよ！`);
}

function openFriendModal(tab = 'visit') {
    _friendTab = tab;
    renderFriendModal();
    document.getElementById('ty-friend-modal')?.classList.remove('hidden');
    playSE('count');
}

function closeFriendModal() {
    document.getElementById('ty-friend-modal')?.classList.add('hidden');
}

function renderFriendModal() {
    const ty = ensureTycoonState();

    document.querySelectorAll('[data-ty-frtab]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tyFrtab === _friendTab);
    });

    const body = document.getElementById('ty-friend-body');
    if (!body) return;

    if (_friendTab === 'visit') {
        let previewHtml = `
            <div class="ty-friend-empty">
                <div class="ty-friend-empty-ico">🏠🤝📷</div>
                <div class="ty-sec-title">友達の秘密基地へ遊びに行こう！</div>
                <div class="ty-sec-sub mt-5">
                    友達のQRコード・招待リンクを読み込むと、豪華な基地を見学して<br>
                    <b>完全ノーリスクの潜入クイズ（3問）</b>で記念シール＆ボーナスBCがもらえるよ！
                </div>
            </div>
        `;

        if (_loadedFriendBase) {
            const fr = _loadedFriendBase;
            const tilesHtml = fr.plots.length > 0
                ? fr.plots.map(p => {
                    const master = resolveFriendCharaMaster(p.c);
                    const ped = PEDESTAL_TYPES[p.t] || PEDESTAL_TYPES.FREE;
                    const isOshi = p.t === 'OSHI';
                    return `
                        <div class="ty-fr-tile${isOshi ? ' is-oshi' : ''}">
                            <div class="ty-fr-tile-top"><span>${ped.icon}</span><span>Lv.${p.lv}</span></div>
                            ${renderCharaVisualHtml(master, isOshi ? 46 : 38, 'ty-fr-tile-img')}
                            <div class="ty-fr-tile-name">${escapeHtml(master.name)}</div>
                        </div>
                    `;
                }).join('')
                : `<div class="ty-empty-list">展示キャラ情報なし</div>`;

            previewHtml = `
                <div class="ty-friend-preview ty-theme-${fr.theme.id}">
                    <div class="ty-fr-head">
                        <div class="ty-fr-avatar">${generateAvatarSvg(fr.avatar, 54)}</div>
                        <div class="ty-fr-meta">
                            <div class="ty-fr-title">${escapeHtml(fr.shortId)} の秘密基地 ${fr.rebirths > 0 ? `<span class="ty-rebirth-chip">🪽転生×${fr.rebirths}</span>` : ''}</div>
                            <div class="ty-fr-msg">「${escapeHtml(fr.msg)}」</div>
                            <div class="ty-fr-stats">${fr.theme.icon} ${escapeHtml(fr.theme.name)} ／ 解放${fr.unlockedPlots}区画 ／ ⚡+${formatJaNumber(fr.perQuiz)} BC/問</div>
                        </div>
                    </div>
                    <div class="ty-fr-grid">${tilesHtml}</div>
                    <button type="button" id="ty-btn-friend-infiltrate" class="menu-btn btn-orange mt-10">
                        🔍 ボーナス潜入クイズ（3問・完全ノーリスク）
                    </button>
                </div>
            `;
        }

        body.innerHTML = `
            <div class="ty-qr-btn-row mb-10">
                <button type="button" id="ty-btn-qr-send" class="menu-btn btn-blue">📤 自分の基地QR</button>
                <button type="button" id="ty-btn-qr-scan" class="menu-btn btn-green">📷 友達のQRを読む</button>
            </div>
            ${previewHtml}
        `;

        body.querySelector('#ty-btn-qr-send')?.addEventListener('click', () => openTycoonQrModal('send'));
        body.querySelector('#ty-btn-qr-scan')?.addEventListener('click', () => openTycoonQrModal('scan'));
        body.querySelector('#ty-btn-friend-infiltrate')?.addEventListener('click', () => {
            closeFriendModal();
            openQuizSetupModal('friend');
        });
        return;
    }

    // タブ2: 記念スタンプ帳（最大30件）
    const stamps = Array.isArray(ty.stamps) ? [...ty.stamps].reverse() : [];
    const listHtml = stamps.length > 0
        ? `<div class="ty-stamp-grid">
               ${stamps.map(st => {
                   const label = Array.isArray(st) ? (st[0] || '記念') : '記念';
                   const charId = Array.isArray(st) ? (st[1] || '1') : '1';
                   const dateStr = Array.isArray(st) ? (st[2] || '') : '';
                   const master = resolveFriendCharaMaster(charId);
                   const isRaid = String(label).includes('怪盗');
                   return `
                       <div class="ty-stamp-card${isRaid ? ' is-raid' : ''}">
                           <div class="ty-stamp-seal">${isRaid ? '🕵️' : '⭐'}</div>
                           ${renderCharaVisualHtml(master, 44, 'ty-stamp-img')}
                           <div class="ty-stamp-lbl">${escapeHtml(label)}</div>
                           <div class="ty-stamp-name">${escapeHtml(master.name)}</div>
                           <div class="ty-stamp-date">${escapeHtml(dateStr)}</div>
                       </div>
                   `;
               }).join('')}
           </div>`
        : `<div class="ty-friend-empty">
               <div class="ty-friend-empty-ico">📒✨</div>
               <div class="ty-sec-title">まだスタンプがありません</div>
               <div class="ty-sec-sub mt-5">怪盗ボーナス防衛や、友達のQR基地潜入クイズに勝つと記念シールが集まるよ！（最大30件）</div>
           </div>`;

    body.innerHTML = `
        <div class="ty-modal-bc-strip">
            <span>📒 集めた記念スタンプ</span>
            <b>${stamps.length} / 30 件</b>
        </div>
        ${listHtml}
    `;
}

// ==========================================
// 初期化＆ネームスペースエクスポート
// ==========================================

export function initTycoonEngine() {
    if (_initialized) return;
    _initialized = true;
    ensureTycoonState();
    registerShareHandler('tycoon', handleIncomingTycoonShare);

    if (typeof window !== 'undefined') {
        window.openTycoonBase = openTycoonBase;
        window.closeTycoonBase = closeTycoonBase;
        window.addTycoonQuizBc = addTycoonQuizBc;
        window.calcTycoonBasePerQuiz = calcTycoonBasePerQuiz;
        window.initTycoonEngine = initTycoonEngine;
        window.TycoonEngine = TycoonEngine;
    }
}

export const TycoonEngine = {
    openTycoonBase,
    closeTycoonBase,
    addTycoonQuizBc,
    calcTycoonBasePerQuiz,
    initTycoonEngine,
    harvestStoredBc,
    openUpgradeModal,
    openShopModal,
    openFriendModal,
    openQuizSetupModal,
    THEMES: TYCOON_THEMES,
    PEDESTAL_TYPES
};

// モジュール読込時にグローバルフック＆URL共有ハンドラを安全登録
if (typeof window !== 'undefined') {
    initTycoonEngine();
}
