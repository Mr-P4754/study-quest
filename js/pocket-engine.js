// ==========================================
// js/pocket-engine.js
// Phase 4: 『スタディ・ポケット（軽量カードバトル）』
// 3ポイント先取・ターン制カードバトル＆6枚コスト20デッキ編成＆QRフレンド対戦
// ==========================================

import {
    gameState,
    rawData,
    runtimeState,
    RARITY_ORDER,
    saveGame,
    normalizePocketState
} from './state.js?v=12.4.0';

import {
    playSE,
    playBGM,
    stopBGM,
    toggleMute,
    getGradeMultiplier,
    getDisplayName,
    getCharaBaseValue,
    resolveCharaSkills,
    getRarityIndex
} from './utils.js?v=12.4.0';

import {
    closeAllCategoryModals,
    returnToCurrentCategory,
    showAlert,
    showConfirm,
    GuideModule
} from './ui-manager.js?v=12.4.0';

import { generateAvatarSvg } from './avatar-engine.js?v=12.4.0';

import {
    openQrShareModal,
    registerShareHandler,
    packAvatarCode,
    unpackAvatarCode
} from './qr-share-core.js?v=12.4.0';

import {
    ADVENTURE_RARITY_COST,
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
    getCharaSkillsList,
    getAttrEmoji,
    getAttrNameJa,
    getCharaHeldItemData,
    getAttrAffinity,
    getShopPermBonus,
    getOwnedCharaEntries,
    renderCharaVisualHtml,
    formatJaNumber
} from './quiz-adapter.js?v=12.4.0';

import {
    openAdventureTutorial,
    maybeShowFirstTimeTutorial,
    startAdventureSpotlightTour,
    maybeRunFirstTimeSpotlight
} from './adventure-tutorial.js?v=12.4.0';

// ==========================================
// 定数・マスター定義
// ==========================================

const POCKET_DECK_SIZE = 6;
const POCKET_MAX_COST = 20;
const POCKET_MAX_BENCH = 3;
const POCKET_MAX_HAND = 5;
const POCKET_WIN_POINTS = 3;
const POCKET_QUIZ_TIME = 20.0;
const POCKET_FAST_RATIO = 0.65;

const POCKET_RARITY_BASE = {
    N:   { cost: 2, pts: 1, hpMin: 70,  hpMax: 90,  normalDmg: 30, strongDmg: 50,  strongCost: 2, retreat: 1 },
    R:   { cost: 3, pts: 1, hpMin: 90,  hpMax: 110, normalDmg: 30, strongDmg: 60,  strongCost: 2, retreat: 1 },
    SR:  { cost: 4, pts: 1, hpMin: 110, hpMax: 130, normalDmg: 40, strongDmg: 80,  strongCost: 2, retreat: 1 },
    SSR: { cost: 5, pts: 2, hpMin: 140, hpMax: 160, normalDmg: 50, strongDmg: 100, strongCost: 3, retreat: 2 },
    UR:  { cost: 6, pts: 2, hpMin: 160, hpMax: 190, normalDmg: 60, strongDmg: 130, strongCost: 3, retreat: 2 }
};

const RENTAL_N_CARDS = [
    { id: 'rn1', name: 'レンタル・えんぴつ', rarity: 'N', type: 'ATK',  value: 1.05, icon: '✏️', isRental: true },
    { id: 'rn2', name: 'レンタル・けしごむ', rarity: 'N', type: 'TIME', value: 1.06, icon: '🧽', isRental: true },
    { id: 'rn3', name: 'レンタル・じょうぎ', rarity: 'N', type: 'EXP',  value: 1.05, icon: '📏', isRental: true },
    { id: 'rn4', name: 'レンタル・赤ペン',   rarity: 'N', type: 'ATK',  value: 1.08, icon: '🖍️', isRental: true },
    { id: 'rn5', name: 'レンタル・青ノート', rarity: 'N', type: 'TIME', value: 1.07, icon: '📘', isRental: true },
    { id: 'rn6', name: 'レンタル・マーカー', rarity: 'N', type: 'EXP',  value: 1.08, icon: '🖊️', isRental: true }
];

const LEAGUE_CONFIG = {
    beginner: {
        id: 'beginner',
        label: '🌱 ビギナー',
        cpuName: '見習いカード使い・リク',
        rankFactor: 1,
        rpWin: 20,
        pagesWin: 2,
        targetCost: 15,
        lvRange: [1, 5],
        quizHitRate: 0.72,
        quizFastRate: 0.12,
        retreatChance: 0.25,
        avatar: { base: 0, skinColor: '#fcd34d', eyes: 2, mouth: 0, hair: 0, hairColor: '#78350f', outfit: 3, accessory: 2 }
    },
    master: {
        id: 'master',
        label: '⚔️ マスター',
        cpuName: '戦術家・カナデ',
        rankFactor: 2,
        rpWin: 35,
        pagesWin: 3,
        targetCost: 19,
        lvRange: [7, 15],
        quizHitRate: 0.85,
        quizFastRate: 0.28,
        retreatChance: 0.65,
        avatar: { base: 1, skinColor: '#fed7aa', eyes: 1, mouth: 1, hair: 4, hairColor: '#2563eb', outfit: 0, accessory: 1 }
    },
    champion: {
        id: 'champion',
        label: '👑 チャンピオン',
        cpuName: 'ポケット王者・レオ',
        rankFactor: 3,
        rpWin: 50,
        pagesWin: 4,
        targetCost: 20,
        lvRange: [14, 24],
        quizHitRate: 0.92,
        quizFastRate: 0.42,
        retreatChance: 0.88,
        avatar: { base: 2, skinColor: '#fcd34d', eyes: 4, mouth: 3, hair: 6, hairColor: '#dc2626', outfit: 4, accessory: 4 }
    }
};

const RANK_TIERS = [
    { id: 'master', name: 'マスター', icon: '👑', minRp: 500 },
    { id: 'gold',   name: 'ゴールド', icon: '🥇', minRp: 250 },
    { id: 'silver', name: 'シルバー', icon: '🥈', minRp: 100 },
    { id: 'bronze', name: 'ブロンズ', icon: '🥉', minRp: 0 }
];

const ATTACK_FLAVOR = {
    ATK:  { normal: 'フレアヒット',     strong: 'ブレイズストライク', effectShort: '🪙表なら+30' },
    TIME: { normal: 'スプラッシュ打',   strong: 'アクアバリア',       effectShort: '💚+20＆🛡️-20' },
    EXP:  { normal: 'スパークタッチ',   strong: 'サンダースプラッシュ', effectShort: '⚡ベンチに20' },
    ALL:  { normal: 'スターアタック',   strong: 'ミラクルチャージ',   effectShort: '✨次Tエネ+1' }
};

// ==========================================
// モジュール内部状態
// ==========================================

let _initialized = false;
let _domMounted = false;
let _selectedLeague = 'beginner';
let _pendingFriendChallenge = null; // { cards: [[id, rarity, level], ...], avatar, msg }

// デッキ編成画面用の一時状態
let _editingDeck = [null, null, null, null, null, null];
let _deckFilterAttr = 'ALL';
let _deckSortBy = 'rarity';

// バトルランタイム状態
let _battle = null;
let _matchSessionId = 0;
let _quizTimerId = null;
let _quizDeadlineMs = 0;
let _quizLocked = false;
let _currentQuizQuestion = null;
let _switchResolver = null;
let _uidCounter = 1;

// ==========================================
// ユーティリティ
// ==========================================

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function round10(val, min = 10) {
    return Math.max(min, Math.round(Number(val) / 10) * 10);
}

function hashString(str) {
    let h = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
        h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
}

function shuffleArray(arr) {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function isSessionAlive(sessionId) {
    return Boolean(_battle && _battle.active && _matchSessionId === sessionId);
}

function ensurePocketState() {
    if (!gameState.pocket || typeof gameState.pocket !== 'object') {
        gameState.pocket = normalizePocketState(null);
    }
    if (!Array.isArray(gameState.pocket.deck) || gameState.pocket.deck.length !== POCKET_DECK_SIZE) {
        gameState.pocket = normalizePocketState(gameState.pocket);
    }
    return gameState.pocket;
}

function getRankTier(rp = 0) {
    const pts = Math.max(0, Number(rp) || 0);
    return RANK_TIERS.find(t => pts >= t.minRp) || RANK_TIERS[RANK_TIERS.length - 1];
}

function getWeaknessAttr(primaryAttr) {
    if (primaryAttr === 'TIME') return 'ATK';
    if (primaryAttr === 'EXP') return 'TIME';
    if (primaryAttr === 'ATK') return 'EXP';
    return null; // ALL has no single weakness
}

// ==========================================
// カード変換＆デッキ構築ロジック
// ==========================================

function findRentalMaster(id) {
    return RENTAL_N_CARDS.find(r => r.id === String(id)) || null;
}

/**
 * キャラID（またはレンタルID）からスタディ・ポケット用の10刻みカードインスタンスを生成
 */
export function buildPocketCard(charId, options = {}) {
    const idStr = String(charId || 'rn1');
    const rentalMaster = findRentalMaster(idStr);
    const isOpponent = Boolean(options.isOpponent);
    const master = rentalMaster || getCharaMaster(idStr) || RENTAL_N_CARDS[0];
    const inv = (!isOpponent && !rentalMaster) ? getCharaInv(idStr) : null;

    const rarity = options.overrideRarity
        || (inv?.currentRarity)
        || master.rarity
        || 'N';
    const safeRarity = POCKET_RARITY_BASE[rarity] ? rarity : 'N';
    const cfg = POCKET_RARITY_BASE[safeRarity];

    const level = Math.max(1, Number(options.overrideLevel ?? inv?.level ?? 1) || 1);
    const isEvo = Boolean(
        inv?.isEvolved ||
        (master && getRarityIndex(safeRarity) > getRarityIndex(master.rarity || 'N'))
    );
    const isReborn = Boolean(inv?.reincarnationCount > 0);

    // キャラ固有のvalueとIDハッシュから10刻み基礎HPを決定
    const rawVal = getCharaBaseValue(master, inv, 1.05);
    const valNorm = Math.max(0, Math.min(1, (rawVal - 1.0) / 0.8));
    const hashBias = (hashString(master.id) % 5) * 0.08;
    const t = Math.max(0, Math.min(1, valNorm * 0.72 + hashBias));
    const hpSteps = Math.max(1, Math.round((cfg.hpMax - cfg.hpMin) / 10));
    let maxHp = cfg.hpMin + Math.min(hpSteps, Math.round(t * hpSteps)) * 10;

    let normalDmg = cfg.normalDmg;
    let strongDmg = cfg.strongDmg;

    // レベル＆進化・転生ボーナス（上限キャップあり: HP +10〜+30, ワザ +10〜+20）
    let lvHpBonus = 0;
    if (level >= 20) lvHpBonus = 30;
    else if (level >= 12) lvHpBonus = 20;
    else if (level >= 5) lvHpBonus = 10;
    const hpBonus = Math.min(30, lvHpBonus + (isEvo ? 10 : 0) + (isReborn ? 10 : 0));

    let lvAtkBonus = 0;
    if (level >= 20) lvAtkBonus = 20;
    else if (level >= 10) lvAtkBonus = 10;
    const atkBonus = Math.min(20, lvAtkBonus + ((isEvo || isReborn) ? 10 : 0));

    maxHp += hpBonus;
    normalDmg += Math.min(10, atkBonus);
    strongDmg += atkBonus;

    // スキル・属性
    const skills = rentalMaster
        ? [rentalMaster.type]
        : (isOpponent ? resolveCharaSkills(master, null) : getCharaSkillsList(idStr, master));
    const primaryAttr = rentalMaster
        ? rentalMaster.type
        : (skills.includes('ALL') || skills.length >= 3 ? 'ALL'
            : skills.includes('ATK') ? 'ATK'
            : skills.includes('TIME') ? 'TIME'
            : skills.includes('EXP') ? 'EXP' : 'ATK');

    // 持ち物（HeldItems）効果適用
    const heldItem = options.overrideHeldItem !== undefined
        ? options.overrideHeldItem
        : ((!isOpponent && !rentalMaster) ? getCharaHeldItemData(idStr) : null);

    let initEnergy = 0;
    let pinchShieldReady = false;
    let heldBadge = '';
    let heldName = '';

    if (heldItem) {
        heldName = heldItem.name || '持ち物';
        if (heldItem.special === 'INIT_SP_1') {
            initEnergy = 1;
            heldBadge = '⚡初期+1';
        } else if (heldItem.special === 'PINCH_SHIELD') {
            pinchShieldReady = true;
            heldBadge = '🛡️タスキ';
        } else {
            const hType = String(heldItem.type || 'ATK').toUpperCase();
            if (hType === 'TIME') {
                maxHp = round10(maxHp * 1.15);
                heldBadge = '❤️HP+15%';
            } else if (hType === 'ALL') {
                maxHp = round10(maxHp * 1.15);
                normalDmg = round10(normalDmg * 1.15);
                strongDmg = round10(strongDmg * 1.15);
                heldBadge = '✨全+15%';
            } else {
                normalDmg = round10(normalDmg * 1.15);
                strongDmg = round10(strongDmg * 1.15);
                heldBadge = '⚔️技+15%';
            }
        }
    }

    const flavor = ATTACK_FLAVOR[primaryAttr] || ATTACK_FLAVOR.ATK;
    const displayName = rentalMaster
        ? rentalMaster.name
        : getDisplayName(master, inv, false) || master.name || '文房具カード';

    return {
        uid: `pkc_${_uidCounter++}`,
        charId: String(master.id),
        master,
        name: displayName,
        rarity: safeRarity,
        level,
        cost: cfg.cost,
        pts: cfg.pts,
        maxHp,
        hp: maxHp,
        normalDmg,
        strongDmg,
        strongCost: cfg.strongCost,
        retreatCost: cfg.retreat,
        normalName: flavor.normal,
        strongName: flavor.strong,
        effectShort: flavor.effectShort,
        skills,
        primaryAttr,
        weaknessAttr: getWeaknessAttr(primaryAttr),
        energy: initEnergy,
        pinchShieldReady,
        shieldNext: 0,
        heldItem,
        heldBadge,
        heldName,
        isRental: Boolean(rentalMaster)
    };
}

/**
 * 6枠配列の有効コスト計算（空き枠はレンタルN コスト2 として加算）
 */
function calcEffectiveDeckCost(deckIds) {
    let total = 0;
    let ownedCount = 0;
    for (let i = 0; i < POCKET_DECK_SIZE; i++) {
        const id = deckIds[i];
        if (id && gameState.charaInventory && gameState.charaInventory[String(id)]) {
            const rarity = getCharaRarity(id);
            total += ADVENTURE_RARITY_COST[rarity] || 2;
            ownedCount++;
        } else {
            total += 2; // レンタルN補完コスト
        }
    }
    return { total, ownedCount, rentalCount: POCKET_DECK_SIZE - ownedCount };
}

/**
 * プレイヤーの現在デッキを6枚のカードインスタンスへ展開（不足枠はレンタルNで自動補完）
 */
function resolvePlayerBattleDeck(deckIdsInput = null) {
    const pState = ensurePocketState();
    const rawIds = Array.isArray(deckIdsInput) ? deckIdsInput : pState.deck;
    const validOwned = [];
    const seen = new Set();

    // コスト20を超えない範囲で所持カードを抽出
    for (let i = 0; i < POCKET_DECK_SIZE; i++) {
        const id = rawIds[i];
        if (!id || seen.has(String(id))) continue;
        if (!gameState.charaInventory || !gameState.charaInventory[String(id)]) continue;
        const cardCost = ADVENTURE_RARITY_COST[getCharaRarity(id)] || 2;
        const usedOwnedCost = validOwned.reduce((s, cid) => s + (ADVENTURE_RARITY_COST[getCharaRarity(cid)] || 2), 0);
        const remainingAfter = POCKET_DECK_SIZE - (validOwned.length + 1);
        if (usedOwnedCost + cardCost + remainingAfter * 2 <= POCKET_MAX_COST) {
            validOwned.push(String(id));
            seen.add(String(id));
        }
    }

    const cards = validOwned.map(id => buildPocketCard(id, { isOpponent: false }));
    let rentalIdx = 0;
    while (cards.length < POCKET_DECK_SIZE) {
        const rental = RENTAL_N_CARDS[rentalIdx % RENTAL_N_CARDS.length];
        cards.push(buildPocketCard(rental.id, { isOpponent: false }));
        rentalIdx++;
    }
    return cards;
}

/**
 * ✨ おすすめ自動編成（合計コスト20以内・属性バランス＆戦力最大化）
 */
export function autoBuildPocketDeck() {
    const owned = getOwnedCharaEntries();
    if (owned.length === 0) {
        return [null, null, null, null, null, null];
    }

    // 候補A: 所持キャラをなるべく6枚全部埋める優先ビルド（コスト20以内）
    const buildAllOwnedFirst = () => {
        const byCostAsc = [...owned].sort((a, b) => a.cost - b.cost || b.power - a.power);
        const picked = [];
        const usedIds = new Set();
        let costUsed = 0;
        const attrsCovered = new Set();

        for (let slot = 0; slot < POCKET_DECK_SIZE; slot++) {
            const slotsLeftAfter = POCKET_DECK_SIZE - 1 - slot;

            let best = null;
            let bestScore = -Infinity;
            for (const c of owned) {
                if (usedIds.has(c.id)) continue;
                // 残り枠の最小コストを算出（c自身を除いた最安ownedまたはレンタル2）
                const restPool = byCostAsc.filter(x => !usedIds.has(x.id) && x.id !== c.id);
                let restMinOwned = 0;
                for (let k = 0; k < slotsLeftAfter; k++) {
                    restMinOwned += restPool[k] ? restPool[k].cost : 2;
                }
                const restMinWithRental = slotsLeftAfter * 2;
                const budgetLimit = (owned.length >= POCKET_DECK_SIZE && costUsed + c.cost + restMinOwned <= POCKET_MAX_COST)
                    ? restMinOwned
                    : restMinWithRental;

                if (costUsed + c.cost + budgetLimit > POCKET_MAX_COST) continue;
                // 所持6体以上なのにレンタル混入になる選択は少しペナルティ
                const usesRentalPenalty = (owned.length >= POCKET_DECK_SIZE && costUsed + c.cost + restMinOwned > POCKET_MAX_COST) ? -0.45 : 0;
                const diversityBonus = (!attrsCovered.has(c.primaryAttr) || c.primaryAttr === 'ALL') ? 0.25 : 0;
                const score = c.power + diversityBonus + usesRentalPenalty;
                if (score > bestScore) {
                    bestScore = score;
                    best = c;
                }
            }
            if (!best) break;
            picked.push(best);
            usedIds.add(best.id);
            costUsed += best.cost;
            attrsCovered.add(best.primaryAttr);
        }
        return picked;
    };

    const chosen = buildAllOwnedFirst();
    const result = Array(POCKET_DECK_SIZE).fill(null);
    chosen.slice(0, POCKET_DECK_SIZE).forEach((c, idx) => {
        result[idx] = c.id;
    });
    return result;
}

/**
 * CPUリーグ用の6枚デッキ（コスト20以内）を生成
 */
function buildCpuDeck(leagueId) {
    const cfg = LEAGUE_CONFIG[leagueId] || LEAGUE_CONFIG.beginner;
    const pool = (rawData.characters || []).filter(c => c && c.id && !String(c.id).startsWith('studyel_'));

    const rarityWeightsByLeague = {
        beginner: ['N', 'N', 'N', 'R', 'R', 'SR'],
        master:   ['N', 'R', 'R', 'SR', 'SR', 'SSR'],
        champion: ['N', 'N', 'R', 'SR', 'SSR', 'UR']
    };
    const template = rarityWeightsByLeague[leagueId] || rarityWeightsByLeague.beginner;
    const usedIds = new Set();
    const cards = [];
    let totalCost = 0;

    // テンプレート順に合計コスト20以内でキャラ選出
    const orderedTemplate = shuffleArray(template);
    for (let i = 0; i < POCKET_DECK_SIZE; i++) {
        let wantRarity = orderedTemplate[i] || 'N';
        const remainingAfter = POCKET_DECK_SIZE - 1 - i;
        while ((ADVENTURE_RARITY_COST[wantRarity] || 2) + totalCost + remainingAfter * 2 > POCKET_MAX_COST) {
            const idx = RARITY_ORDER.indexOf(wantRarity);
            if (idx <= 0) break;
            wantRarity = RARITY_ORDER[idx - 1];
        }
        const candidates = pool.filter(c => (c.rarity || 'N') === wantRarity && !usedIds.has(String(c.id)));
        const fallbackPool = pool.filter(c => !usedIds.has(String(c.id)));
        const pick = candidates.length > 0
            ? candidates[Math.floor(Math.random() * candidates.length)]
            : (fallbackPool.length > 0 ? fallbackPool[Math.floor(Math.random() * fallbackPool.length)] : null);

        const lv = cfg.lvRange[0] + Math.floor(Math.random() * (cfg.lvRange[1] - cfg.lvRange[0] + 1));

        // チャンピオン戦ではエースに持ち物を1つ装備
        let overrideHeldItem = null;
        if (leagueId === 'champion' && (wantRarity === 'UR' || wantRarity === 'SSR') && cards.filter(x => x.heldItem).length < 1) {
            overrideHeldItem = Math.random() < 0.5
                ? { id: 'cpu_h1', name: 'きあいのハチマキ', special: 'PINCH_SHIELD', type: 'TIME', value: 1.15 }
                : { id: 'cpu_h2', name: 'スターター電池', special: 'INIT_SP_1', type: 'ATK', value: 1.15 };
        }

        if (pick) {
            usedIds.add(String(pick.id));
            const card = buildPocketCard(pick.id, {
                isOpponent: true,
                overrideRarity: wantRarity,
                overrideLevel: lv,
                overrideHeldItem
            });
            totalCost += card.cost;
            cards.push(card);
        } else {
            const rental = RENTAL_N_CARDS[i % RENTAL_N_CARDS.length];
            const card = buildPocketCard(rental.id, { isOpponent: true, overrideRarity: 'N', overrideLevel: lv });
            totalCost += card.cost;
            cards.push(card);
        }
    }
    return cards;
}

/**
 * フレンドQRペイロードから相手6枚デッキを構築
 */
function buildFriendDeck(friendChallenge) {
    const rawList = Array.isArray(friendChallenge?.cards) ? friendChallenge.cards : [];
    const cards = [];
    for (let i = 0; i < Math.min(POCKET_DECK_SIZE, rawList.length); i++) {
        const entry = rawList[i];
        if (!Array.isArray(entry) || !entry[0]) continue;
        const cId = String(entry[0]);
        const rarity = POCKET_RARITY_BASE[entry[1]] ? String(entry[1]) : 'N';
        const level = Math.max(1, Math.min(99, parseInt(entry[2], 10) || 1));
        cards.push(buildPocketCard(cId, {
            isOpponent: true,
            overrideRarity: rarity,
            overrideLevel: level
        }));
    }
    let rIdx = 0;
    while (cards.length < POCKET_DECK_SIZE) {
        const rental = RENTAL_N_CARDS[rIdx % RENTAL_N_CARDS.length];
        cards.push(buildPocketCard(rental.id, { isOpponent: true }));
        rIdx++;
    }
    return cards;
}

/**
 * 自分の6枚デッキをQR共有用コンパクトペイロードへ変換
 */
function buildPocketSharePayload() {
    const battleDeck = resolvePlayerBattleDeck();
    return {
        v: 1,
        d: battleDeck.map(c => [String(c.charId), String(c.rarity), Number(c.level) || 1]),
        a: packAvatarCode()
    };
}

function handleIncomingPocketShare(decoded, fromUrl = false) {
    const data = decoded?.data;
    if (!data || !Array.isArray(data.d) || data.d.length === 0) {
        showAlert('⚠️ フレンドデッキの読み込みに失敗しました。');
        return;
    }
    const unpacked = unpackAvatarCode(data.a);
    _pendingFriendChallenge = {
        cards: data.d.slice(0, POCKET_DECK_SIZE),
        avatar: unpacked.avatar,
        msg: unpacked.msg || 'カードバトルで勝負だ！'
    };
    openPocketSetup();
    if (fromUrl) {
        playSE('start');
    }
}

// ==========================================
// 遅延DOMマウント（strict pk- IDプレフィックス）
// ==========================================

function ensurePocketDomMounted() {
    if (_domMounted && document.getElementById('pk-setup-overlay')) return;
    const root = document.getElementById('adventure-modes-root') || document.body;

    // 1. セットアップモーダル (#pk-setup-overlay, overlay-z250)
    if (!document.getElementById('pk-setup-overlay')) {
        const setupEl = document.createElement('div');
        setupEl.id = 'pk-setup-overlay';
        setupEl.className = 'overlay overlay-z250 hidden';
        setupEl.innerHTML = `
            <div class="modal modal-w450 pk-modal">
                <div class="pk-modal-header">
                    <h2 class="pk-modal-title">🃏 カードクエスト</h2>
                    <div class="pk-modal-actions-top">
                        <button type="button" id="pk-setup-help-btn" class="adv-tut-trigger-pill" title="遊び方">🎓 あそびかた</button>
                        <button type="button" id="pk-setup-close-x" class="pk-icon-circle-btn" title="閉じる">✕</button>
                    </div>
                </div>

                <div id="pk-rank-card" class="pk-rank-card"></div>

                <div id="pk-friend-banner" class="pk-friend-row hidden"></div>

                <div id="pk-league-section" class="adv-form-row">
                    <label>🏆 CPUリーグ戦ランク</label>
                    <div id="pk-league-pills" class="adv-pill-row">
                        <button type="button" class="adv-pill-btn active" data-league="beginner">🌱 ビギナー</button>
                        <button type="button" class="adv-pill-btn" data-league="master">⚔️ マスター</button>
                        <button type="button" class="adv-pill-btn" data-league="champion">👑 チャンピオン</button>
                    </div>
                </div>

                <div class="adv-setup-grid">
                    <div class="adv-form-row">
                        <label for="pk-grade-select">📚 学年</label>
                        <select id="pk-grade-select" class="adv-select"></select>
                    </div>
                    <div class="adv-form-row">
                        <label for="pk-subject-select">📖 教科</label>
                        <select id="pk-subject-select" class="adv-select"></select>
                    </div>
                    <div class="adv-form-row">
                        <label for="pk-unit-select">📝 単元</label>
                        <select id="pk-unit-select" class="adv-select"></select>
                    </div>
                </div>

                <div class="pk-setup-deck-box">
                    <div class="pk-setup-deck-head">
                        <span>🃏 出撃デッキ（6枚）</span>
                        <span id="pk-setup-cost-pill" class="pk-cost-pill">コスト 12 / 20</span>
                    </div>
                    <div id="pk-setup-deck-strip" class="pk-setup-deck-strip"></div>
                </div>

                <div class="pk-btn-row">
                    <button type="button" id="pk-open-deck-btn" class="menu-btn btn-purple">🃏 デッキ編成</button>
                    <button type="button" id="pk-open-qr-btn" class="menu-btn btn-blue">📷 QR対戦・共有</button>
                </div>

                <button type="button" id="pk-start-battle-btn" class="menu-btn btn-green mt-5">⚔️ カードバトル開始！</button>
                <button type="button" id="pk-setup-close-btn" class="menu-btn btn-gray mt-5">閉じる</button>
            </div>
        `;
        root.appendChild(setupEl);
    }

    // 2. 6枚デッキ編成モーダル (#pk-deck-overlay, overlay-z300)
    if (!document.getElementById('pk-deck-overlay')) {
        const deckEl = document.createElement('div');
        deckEl.id = 'pk-deck-overlay';
        deckEl.className = 'overlay overlay-z300 hidden';
        deckEl.innerHTML = `
            <div class="modal pk-modal pk-deck-modal">
                <div class="pk-modal-header">
                    <h3 class="pk-modal-title">🃏 6枚デッキ編成（コスト上限20）</h3>
                    <button type="button" id="pk-deck-close-x" class="pk-icon-circle-btn">✕</button>
                </div>

                <div class="pk-cost-bar-wrap">
                    <div class="pk-cost-bar-top">
                        <span id="pk-deck-cost-text">コスト: 12 / 20（所持 0 / 6枚）</span>
                        <span class="text-xs text-gray">N:2 R:3 SR:4 SSR:5 UR:6</span>
                    </div>
                    <div class="pk-cost-track">
                        <div id="pk-deck-cost-fill" class="pk-cost-fill" style="width:60%"></div>
                    </div>
                </div>

                <div id="pk-deck-slots" class="pk-deck-slots-grid"></div>

                <div class="pk-deck-toolbar">
                    <button type="button" id="pk-deck-auto-btn" class="pk-filter-chip active">✨ おすすめ自動編成</button>
                    <button type="button" id="pk-deck-clear-btn" class="pk-filter-chip">🗑️ クリア</button>
                    <select id="pk-deck-sort-select" class="adv-select" style="width:auto;min-height:36px;padding:2px 8px;font-size:0.76rem;">
                        <option value="rarity">レア度順</option>
                        <option value="cost">コスト順</option>
                        <option value="level">Lv順</option>
                    </select>
                </div>

                <div id="pk-deck-attr-filters" class="pk-deck-toolbar">
                    <button type="button" class="pk-filter-chip active" data-attr="ALL_FILTER">すべて</button>
                    <button type="button" class="pk-filter-chip" data-attr="ATK">🔥炎</button>
                    <button type="button" class="pk-filter-chip" data-attr="TIME">💧水</button>
                    <button type="button" class="pk-filter-chip" data-attr="EXP">⚡雷</button>
                    <button type="button" class="pk-filter-chip" data-attr="ALL">✨万能</button>
                </div>

                <div id="pk-deck-pool" class="pk-card-pool-grid"></div>

                <div class="pk-btn-row">
                    <button type="button" id="pk-deck-save-btn" class="menu-btn btn-green">💾 デッキを保存</button>
                    <button type="button" id="pk-deck-cancel-btn" class="menu-btn btn-gray">もどる</button>
                </div>
            </div>
        `;
        root.appendChild(deckEl);
    }

    // 3. バトルメイン画面 (#pk-screen)
    if (!document.getElementById('pk-screen')) {
        const screenEl = document.createElement('div');
        screenEl.id = 'pk-screen';
        screenEl.className = 'adv-screen pk-screen hidden';
        screenEl.innerHTML = `
            <header class="adv-header pk-header">
                <div class="pk-header-left">
                    <span class="adv-header-title">🃏 カードクエスト</span>
                    <span id="pk-header-turn" class="pk-turn-chip">T1</span>
                </div>
                <div class="pk-header-right">
                    <button type="button" id="pk-btn-mute" class="adv-icon-btn" title="音量切替">🔇</button>
                    <button type="button" id="pk-btn-help" class="adv-icon-btn" title="遊び方">❓</button>
                    <button type="button" id="pk-btn-exit" class="adv-icon-btn" title="対戦終了">🚪</button>
                </div>
            </header>

            <main id="pk-board" class="pk-board">
                <!-- 上部：相手サイド (約31%) -->
                <section class="pk-opp-zone">
                    <div class="pk-side-bar">
                        <div class="pk-side-identity">
                            <div id="pk-opp-avatar" class="pk-side-avatar"></div>
                            <span id="pk-opp-name" class="pk-side-name">CPU</span>
                        </div>
                        <div id="pk-opp-stars" class="pk-stars-row" aria-label="相手ポイント"></div>
                        <div class="pk-count-pills">
                            <span id="pk-opp-deck-cnt" class="pk-count-pill">🃏2</span>
                            <span id="pk-opp-hand-cnt" class="pk-count-pill">✋3</span>
                        </div>
                    </div>
                    <div class="pk-opp-field">
                        <div id="pk-opp-active-wrap"></div>
                        <div class="pk-opp-bench-col">
                            <div class="pk-zone-micro-label"><span>あいてのベンチ</span><span id="pk-opp-bench-cnt">0/3</span></div>
                            <div id="pk-opp-bench-row" class="pk-bench-row"></div>
                        </div>
                    </div>
                </section>

                <!-- 中央：バトルゾーン (約11%) -->
                <section class="pk-center-zone">
                    <div id="pk-turn-banner" class="pk-turn-banner">キミのターン！</div>
                    <div id="pk-battle-log" class="pk-battle-log">カードバトル開始！3ポイント先取で勝利！</div>
                </section>

                <!-- 下部：自サイド (約55%) -->
                <section class="pk-player-zone">
                    <div id="pk-energy-banner" class="pk-energy-banner hidden">
                        <span id="pk-energy-banner-text">⚡ エネルギー +1！カードをタップして付与しよう</span>
                        <button type="button" id="pk-quick-attach-btn" class="pk-quick-attach-btn">⚡バトル場へ</button>
                    </div>

                    <div class="pk-player-active-row">
                        <div id="pk-player-active-wrap"></div>
                        <div id="pk-cmd-col" class="pk-cmd-col"></div>
                    </div>

                    <div class="pk-utility-bar">
                        <div class="pk-side-identity">
                            <div id="pk-player-stars" class="pk-stars-row" aria-label="自分のポイント"></div>
                            <span id="pk-combo-chip" class="pk-count-pill">🔥0連</span>
                        </div>
                        <div class="pk-goods-group">
                            <button type="button" id="pk-goods-red-btn" class="pk-util-btn" title="このターンのワザ+30">📕+30</button>
                            <button type="button" id="pk-goods-blue-btn" class="pk-util-btn" title="場の味方1体をHP+50回復">📘+50</button>
                            <button type="button" id="pk-sp-btn" class="pk-util-btn" title="SP1消費でエネ不要の強ワザ">🌟SP 0</button>
                        </div>
                    </div>

                    <div class="pk-zone-micro-label">
                        <span>じぶんのベンチ（タップでエネ付与）</span>
                        <span id="pk-player-deck-cnt">🃏山札: 2</span>
                    </div>
                    <div id="pk-player-bench-row" class="pk-player-bench-row"></div>

                    <div class="pk-hand-section">
                        <div class="pk-zone-micro-label">
                            <span>✋ てふだ（タップでベンチへ出す）</span>
                            <span id="pk-player-hand-cnt">0/5</span>
                        </div>
                        <div id="pk-player-hand-tray" class="pk-hand-tray"></div>
                    </div>
                </section>
            </main>
        `;
        root.appendChild(screenEl);
    }

    // 4. クイズエネルギーフェーズ・ポップアップシート (#pk-quiz-sheet)
    if (!document.getElementById('pk-quiz-sheet')) {
        const quizEl = document.createElement('div');
        quizEl.id = 'pk-quiz-sheet';
        quizEl.className = 'pk-quiz-sheet hidden';
        quizEl.innerHTML = `
            <div class="pk-quiz-card">
                <div class="pk-quiz-header">
                    <span class="pk-quiz-title">⚡ クイズエネルギーフェーズ</span>
                    <div class="pk-quiz-badges">
                        <span id="pk-quiz-combo-pill" class="pk-combo-pill">🔥 0コンボ</span>
                        <span id="pk-quiz-speed-hint" class="text-xs">13秒以上で+2エネ</span>
                    </div>
                </div>
                <div class="pk-timer-wrap">
                    <div class="adv-timer-track">
                        <div id="pk-quiz-timer-fill" class="adv-timer-fill" style="width:100%"></div>
                    </div>
                    <div class="pk-timer-fast-marker" title="速答ライン(65%)"></div>
                    <div class="pk-timer-meta">
                        <span id="pk-quiz-subject-tag">学習クイズ</span>
                        <span id="pk-quiz-time-text">20.0秒</span>
                    </div>
                </div>
                <div id="pk-quiz-question" class="adv-q-box is-status-center">もんだい読み込み中...</div>
                <div id="pk-quiz-choices" class="adv-choices-grid"></div>
                <div id="pk-quiz-feedback" class="pk-quiz-feedback"></div>
            </div>
        `;
        root.appendChild(quizEl);
    }

    // 5. 3Dコイントス演出ステージ (#pk-coin-stage)
    if (!document.getElementById('pk-coin-stage')) {
        const coinEl = document.createElement('div');
        coinEl.id = 'pk-coin-stage';
        coinEl.className = 'pk-coin-stage hidden';
        coinEl.innerHTML = `
            <div id="pk-coin-title" class="pk-coin-title">🪙 コイントス！</div>
            <div class="pk-coin-perspective">
                <div id="pk-coin-inner" class="pk-coin-inner">
                    <div class="pk-coin-face pk-coin-front">
                        <span class="pk-coin-emoji">☀️</span>
                        <span id="pk-coin-front-label" class="pk-coin-label">表</span>
                    </div>
                    <div class="pk-coin-face pk-coin-back">
                        <span class="pk-coin-emoji">🌙</span>
                        <span id="pk-coin-back-label" class="pk-coin-label">裏</span>
                    </div>
                </div>
            </div>
            <div id="pk-coin-result-text" class="pk-coin-result-text"></div>
        `;
        root.appendChild(coinEl);
    }

    // 6. 交代／初期バトル場選択モーダル (#pk-switch-overlay, overlay-z300)
    if (!document.getElementById('pk-switch-overlay')) {
        const switchEl = document.createElement('div');
        switchEl.id = 'pk-switch-overlay';
        switchEl.className = 'overlay overlay-z300 hidden';
        switchEl.innerHTML = `
            <div class="modal modal-w420 pk-modal">
                <h3 id="pk-switch-title" class="pk-modal-title">🔄 バトル場に出すカードを選ぼう！</h3>
                <p id="pk-switch-desc" class="text-xs text-gray m-0"></p>
                <div id="pk-switch-grid" class="pk-switch-grid"></div>
                <div id="pk-switch-footer" class="pk-btn-row"></div>
            </div>
        `;
        root.appendChild(switchEl);
    }

    // 7. リザルトモーダル (#pk-result-overlay, overlay-z300)
    if (!document.getElementById('pk-result-overlay')) {
        const resEl = document.createElement('div');
        resEl.id = 'pk-result-overlay';
        resEl.className = 'overlay overlay-z300 hidden';
        resEl.innerHTML = `
            <div class="modal modal-w420 pk-modal" style="text-align:center;">
                <div id="pk-result-banner" class="pk-result-banner win">🏆 勝利！</div>
                <div id="pk-result-subtitle" class="text-sm font-bold text-gray"></div>
                <div id="pk-result-score-box" class="pk-result-score-box"></div>
                <div id="pk-result-stats" class="adv-stat-strip"></div>
                <div id="pk-result-reward-box" class="pk-result-reward-box"></div>
                <div class="pk-btn-row">
                    <button type="button" id="pk-res-retry-btn" class="menu-btn btn-green">🔄 もういちど</button>
                    <button type="button" id="pk-res-deck-btn" class="menu-btn btn-purple">🃏 デッキ調整</button>
                </div>
                <button type="button" id="pk-res-home-btn" class="menu-btn btn-gray mt-5">🏠 もどる</button>
            </div>
        `;
        root.appendChild(resEl);
    }

    bindStaticListeners();
    _domMounted = true;
}

function bindStaticListeners() {
    // セットアップ画面イベント
    document.getElementById('pk-setup-close-x')?.addEventListener('click', closePocketSetup);
    document.getElementById('pk-setup-close-btn')?.addEventListener('click', closePocketSetup);
    document.getElementById('pk-setup-help-btn')?.addEventListener('click', () => {
        playSE('type_hit');
        openAdventureTutorial('pocket');
    });

    document.getElementById('pk-league-pills')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-league]');
        if (!btn) return;
        _selectedLeague = btn.dataset.league || 'beginner';
        playSE('type_hit');
        renderSetupLeaguePills();
    });

    const gradeSel = document.getElementById('pk-grade-select');
    const subjSel = document.getElementById('pk-subject-select');
    const unitSel = document.getElementById('pk-unit-select');
    gradeSel?.addEventListener('change', async () => {
        const g = gradeSel.value || '';
        if (g) { try { localStorage.setItem('sq_last_adv_grade', g); } catch (e) {} }
        await populateSubjectSelect(g, subjSel, true);
        populateUnitSelect(g, subjSel?.value || 'ALL', unitSel, true);
    });
    subjSel?.addEventListener('change', () => {
        populateUnitSelect(gradeSel?.value || '', subjSel.value || 'ALL', unitSel, true);
    });

    document.getElementById('pk-open-deck-btn')?.addEventListener('click', openPocketDeckEditor);
    document.getElementById('pk-open-qr-btn')?.addEventListener('click', openPocketQrShare);
    document.getElementById('pk-start-battle-btn')?.addEventListener('click', startPocketBattleFromSetup);

    // デッキ編成画面イベント
    document.getElementById('pk-deck-close-x')?.addEventListener('click', closePocketDeckEditor);
    document.getElementById('pk-deck-cancel-btn')?.addEventListener('click', closePocketDeckEditor);
    document.getElementById('pk-deck-save-btn')?.addEventListener('click', savePocketDeck);
    document.getElementById('pk-deck-auto-btn')?.addEventListener('click', () => {
        _editingDeck = autoBuildPocketDeck();
        playSE('start');
        renderDeckEditor();
    });
    document.getElementById('pk-deck-clear-btn')?.addEventListener('click', () => {
        _editingDeck = [null, null, null, null, null, null];
        playSE('type_hit');
        renderDeckEditor();
    });
    document.getElementById('pk-deck-sort-select')?.addEventListener('change', (e) => {
        _deckSortBy = e.target.value || 'rarity';
        renderDeckEditor();
    });
    document.getElementById('pk-deck-attr-filters')?.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-attr]');
        if (!btn) return;
        _deckFilterAttr = btn.dataset.attr || 'ALL_FILTER';
        playSE('type_hit');
        renderDeckEditor();
    });

    // バトル画面ヘッダー・グッズ・SP・クイック付与
    document.getElementById('pk-btn-mute')?.addEventListener('click', () => {
        toggleMute();
        updatePocketMuteBtn();
    });
    document.getElementById('pk-btn-help')?.addEventListener('click', () => {
        playSE('type_hit');
        const pausedQuiz = pausePocketQuizTimer();
        const quizSheet = document.getElementById('pk-quiz-sheet');
        const wasSheetVisible = Boolean(quizSheet && !quizSheet.classList.contains('hidden'));
        const restoreAll = () => {
            if (wasSheetVisible && _battle?.phase === 'quiz') {
                quizSheet?.classList.remove('hidden');
            }
            if (pausedQuiz) resumePocketQuizTimer();
        };
        openAdventureTutorial('pocket', {
            allowSpotlight: true,
            onSpotlight: () => {
                if (wasSheetVisible) quizSheet?.classList.add('hidden');
                startAdventureSpotlightTour('pocket', { finalLabel: '▶ バトルにもどる', onFinish: restoreAll });
            },
            onClose: restoreAll
        });
    });
    document.getElementById('pk-btn-exit')?.addEventListener('click', confirmExitPocketBattle);
    document.getElementById('pk-quick-attach-btn')?.addEventListener('click', () => {
        handlePlayerFieldCardTap('active', -1);
    });
    document.getElementById('pk-goods-red-btn')?.addEventListener('click', handleUseRedPage);
    document.getElementById('pk-goods-blue-btn')?.addEventListener('click', handleUseBluePage);
    document.getElementById('pk-sp-btn')?.addEventListener('click', () => handlePlayerAttack('sp'));

    // リザルト画面ボタン
    document.getElementById('pk-res-retry-btn')?.addEventListener('click', () => {
        document.getElementById('pk-result-overlay')?.classList.add('hidden');
        startPocketBattleFromSetup();
    });
    document.getElementById('pk-res-deck-btn')?.addEventListener('click', () => {
        exitPocketBattleToSetup();
        openPocketDeckEditor();
    });
    document.getElementById('pk-res-home-btn')?.addEventListener('click', () => {
        exitPocketBattleToSetup();
    });
}

function updatePocketMuteBtn() {
    const btn = document.getElementById('pk-btn-mute');
    if (btn) btn.textContent = runtimeState.isMuted ? '🔇' : '🔊';
}

// ==========================================
// 公開エントリーポイント & セットアップ画面
// ==========================================

export function initPocketEngine() {
    if (_initialized) return;
    _initialized = true;
    registerShareHandler('pocket', (decoded) => {
        handleIncomingPocketShare(decoded, true);
    });
}

export async function openPocketSetup() {
    initPocketEngine();
    ensurePocketDomMounted();
    closeAllCategoryModals();

    const pState = ensurePocketState();
    const validOwnedInDeck = pState.deck.filter(id => id && gameState.charaInventory?.[id]);
    if (
        validOwnedInDeck.length === 0 ||
        (pState.wins === 0 && pState.losses === 0 && validOwnedInDeck.length <= 1 && getOwnedCharaEntries().length > 1)
    ) {
        pState.deck = autoBuildPocketDeck();
    }

    renderSetupScreen();
    document.getElementById('pk-setup-overlay')?.classList.remove('hidden');
    playSE('type_hit');

    const gradeSel = document.getElementById('pk-grade-select');
    const subjSel = document.getElementById('pk-subject-select');
    const unitSel = document.getElementById('pk-unit-select');
    const initGrade = populateGradeSelect(gradeSel, '');
    await populateSubjectSelect(initGrade, subjSel, true);
    populateUnitSelect(initGrade, 'ALL', unitSel, true);

    maybeShowFirstTimeTutorial('pocket');
}

export function closePocketSetup() {
    document.getElementById('pk-setup-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

function renderSetupLeaguePills() {
    const wrap = document.getElementById('pk-league-pills');
    if (!wrap) return;
    wrap.querySelectorAll('button[data-league]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.league === _selectedLeague);
    });
}

function renderSetupScreen() {
    const pState = ensurePocketState();
    const tier = getRankTier(pState.rankPoints);

    // ランク＆戦績カード
    const rankCard = document.getElementById('pk-rank-card');
    if (rankCard) {
        rankCard.innerHTML = `
            <span class="pk-rank-badge rank-${tier.id}">${tier.icon} ${tier.name}</span>
            <div class="pk-rank-stats">
                <span>RP: <b>${pState.rankPoints}</b></span>
                <span>勝敗: <b>${pState.wins}勝${pState.losses}敗</b></span>
                <span>最高連勝: <b>${pState.bestStreak}</b></span>
            </div>
        `;
    }

    // フレンド挑戦バナー
    const friendBanner = document.getElementById('pk-friend-banner');
    const leagueSec = document.getElementById('pk-league-section');
    if (friendBanner && leagueSec) {
        if (_pendingFriendChallenge) {
            friendBanner.classList.remove('hidden');
            leagueSec.classList.add('hidden');
            friendBanner.innerHTML = `
                <div class="pk-friend-avatar">${generateAvatarSvg(_pendingFriendChallenge.avatar, 42)}</div>
                <div class="pk-friend-info">
                    <div class="font-bold">🤝 フレンドデッキ対戦モード！</div>
                    <div>「${escapeHtml(_pendingFriendChallenge.msg)}」（${_pendingFriendChallenge.cards.length}枚）</div>
                </div>
                <button type="button" id="pk-clear-friend-btn" class="pk-friend-clear-btn">解除</button>
            `;
            document.getElementById('pk-clear-friend-btn')?.addEventListener('click', () => {
                _pendingFriendChallenge = null;
                playSE('type_hit');
                renderSetupScreen();
            });
        } else {
            friendBanner.classList.add('hidden');
            leagueSec.classList.remove('hidden');
        }
    }

    renderSetupLeaguePills();

    // デッキプレビュー
    const costInfo = calcEffectiveDeckCost(pState.deck);
    const costPill = document.getElementById('pk-setup-cost-pill');
    if (costPill) {
        costPill.textContent = `コスト ${costInfo.total} / ${POCKET_MAX_COST}` + (costInfo.rentalCount > 0 ? ` (レンタル${costInfo.rentalCount})` : '');
        costPill.classList.toggle('over', costInfo.total > POCKET_MAX_COST);
    }

    const previewCards = resolvePlayerBattleDeck(pState.deck);
    const strip = document.getElementById('pk-setup-deck-strip');
    if (strip) {
        strip.innerHTML = previewCards.map(card => `
            <div class="pk-mini-slot pk-rarity-${card.rarity} ${card.isRental ? 'is-rental' : ''}">
                ${renderCharaVisualHtml(card.master, 30)}
                <div class="pk-mini-slot-name">${escapeHtml(card.name)}</div>
                <div class="pk-mini-slot-meta">${getAttrEmoji(card.primaryAttr)} C${card.cost}${card.pts === 2 ? ' ★2' : ''}</div>
            </div>
        `).join('');
    }
}

function openPocketQrShare() {
    openQrShareModal({
        mode: 'pocket',
        title: '🃏 フレンドデッキ共有（QR）',
        subtitle: '自分の6枚デッキをQRで送ったり、友達のデッキと対戦できるよ！',
        payloadData: buildPocketSharePayload(),
        onScanned: (decoded) => handleIncomingPocketShare(decoded, false)
    });
}

// ==========================================
// 6枚デッキ編成モーダル (#pk-deck-overlay)
// ==========================================

function openPocketDeckEditor() {
    ensurePocketDomMounted();
    const pState = ensurePocketState();
    _editingDeck = Array.from({ length: POCKET_DECK_SIZE }, (_, i) => {
        const id = pState.deck[i];
        return (id && gameState.charaInventory?.[String(id)]) ? String(id) : null;
    });
    _deckFilterAttr = 'ALL_FILTER';
    _deckSortBy = 'rarity';
    const sortSel = document.getElementById('pk-deck-sort-select');
    if (sortSel) sortSel.value = 'rarity';
    renderDeckEditor();
    document.getElementById('pk-deck-overlay')?.classList.remove('hidden');
    playSE('type_hit');
}

function closePocketDeckEditor() {
    document.getElementById('pk-deck-overlay')?.classList.add('hidden');
}

function savePocketDeck() {
    const costInfo = calcEffectiveDeckCost(_editingDeck);
    if (costInfo.total > POCKET_MAX_COST) {
        playSE('miss');
        showAlert(`⚠️ 合計コストが ${POCKET_MAX_COST} を超えています（現在 ${costInfo.total}）。\nカードをいれかえて ${POCKET_MAX_COST} 以内にしてね！`);
        return;
    }
    const pState = ensurePocketState();
    pState.deck = [..._editingDeck];
    saveGame();
    playSE('win');
    closePocketDeckEditor();
    renderSetupScreen();
}

function toggleDeckCard(charId) {
    const idStr = String(charId);
    const existingIdx = _editingDeck.indexOf(idStr);
    if (existingIdx !== -1) {
        _editingDeck[existingIdx] = null;
        // 前詰め整列
        const compacted = _editingDeck.filter(Boolean);
        _editingDeck = Array.from({ length: POCKET_DECK_SIZE }, (_, i) => compacted[i] || null);
        playSE('type_hit');
        renderDeckEditor();
        return;
    }

    const emptyIdx = _editingDeck.indexOf(null);
    if (emptyIdx === -1) {
        playSE('miss');
        showAlert('デッキは6枚までです！入れ替えたい上のカードをタップして外してね。');
        return;
    }

    const nextDeck = [..._editingDeck];
    nextDeck[emptyIdx] = idStr;
    const nextCost = calcEffectiveDeckCost(nextDeck);
    if (nextCost.total > POCKET_MAX_COST) {
        playSE('miss');
        showAlert(`⚠️ コスト上限（${POCKET_MAX_COST}）を超えてしまいます！\n※空き枠はレンタルN（コスト2）として計算されるよ。`);
        return;
    }

    _editingDeck = nextDeck;
    playSE('count');
    renderDeckEditor();
}

function renderDeckEditor() {
    const costInfo = calcEffectiveDeckCost(_editingDeck);
    const costText = document.getElementById('pk-deck-cost-text');
    const costFill = document.getElementById('pk-deck-cost-fill');
    if (costText) {
        costText.textContent = `合計コスト: ${costInfo.total} / ${POCKET_MAX_COST}（所持 ${costInfo.ownedCount}/6枚${costInfo.rentalCount > 0 ? `＋レンタル${costInfo.rentalCount}` : ''}）`;
    }
    if (costFill) {
        const pct = Math.min(100, Math.round((costInfo.total / POCKET_MAX_COST) * 100));
        costFill.style.width = `${pct}%`;
        costFill.classList.toggle('warn', costInfo.total >= POCKET_MAX_COST);
    }

    // フィルターボタン状態
    document.querySelectorAll('#pk-deck-attr-filters button[data-attr]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.attr === _deckFilterAttr);
    });

    // 上部6枠スロット描画
    const slotsEl = document.getElementById('pk-deck-slots');
    if (slotsEl) {
        let rentalCursor = 0;
        slotsEl.innerHTML = _editingDeck.map((id, idx) => {
            if (id && gameState.charaInventory?.[id]) {
                const card = buildPocketCard(id);
                return `
                    <button type="button" class="pk-deck-slot-btn pk-rarity-${card.rarity}" data-slot-idx="${idx}">
                        <span class="pk-slot-remove-tag">✕</span>
                        ${renderCharaVisualHtml(card.master, 34)}
                        <div class="pk-mini-slot-name">${escapeHtml(card.name)}</div>
                        <div class="pk-mini-slot-meta">${getAttrEmoji(card.primaryAttr)} C${card.cost}${card.pts === 2 ? ' ★2' : ''}</div>
                    </button>
                `;
            }
            const rental = RENTAL_N_CARDS[rentalCursor++ % RENTAL_N_CARDS.length];
            return `
                <div class="pk-deck-slot-btn empty">
                    <span style="font-size:1.3rem;">${rental.icon}</span>
                    <div class="pk-mini-slot-name">レンタルN</div>
                    <div class="pk-mini-slot-meta">${getAttrEmoji(rental.type)} C2</div>
                </div>
            `;
        }).join('');

        slotsEl.querySelectorAll('button[data-slot-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.slotIdx, 10);
                if (!isNaN(idx) && _editingDeck[idx]) {
                    toggleDeckCard(_editingDeck[idx]);
                }
            });
        });
    }

    // 下部：所持キャラ一覧
    const owned = getOwnedCharaEntries().filter(entry => {
        if (_deckFilterAttr === 'ALL_FILTER') return true;
        return entry.primaryAttr === _deckFilterAttr;
    });

    owned.sort((a, b) => {
        if (_deckSortBy === 'cost') {
            if (a.cost !== b.cost) return a.cost - b.cost;
            return b.power - a.power;
        }
        if (_deckSortBy === 'level') {
            if (b.level !== a.level) return b.level - a.level;
            return b.rarityRank - a.rarityRank;
        }
        if (b.rarityRank !== a.rarityRank) return b.rarityRank - a.rarityRank;
        return b.level - a.level;
    });

    const poolEl = document.getElementById('pk-deck-pool');
    if (poolEl) {
        if (owned.length === 0) {
            poolEl.innerHTML = `<div class="text-xs text-gray p-10" style="grid-column:1/-1;">表示できる所持キャラがいません（空き枠はレンタルNカードで自動補完されるのでそのまま対戦できるよ！）</div>`;
            return;
        }
        const selectedSet = new Set(_editingDeck.filter(Boolean));
        const hasSpace = _editingDeck.includes(null);

        poolEl.innerHTML = owned.map(entry => {
            const card = buildPocketCard(entry.id);
            const inDeck = selectedSet.has(entry.id);
            const deltaCost = card.cost - 2; // レンタルN(2)と入れ替えるコスト差
            const blocked = !inDeck && (!hasSpace || (costInfo.total + deltaCost > POCKET_MAX_COST));

            return `
                <button type="button" class="pk-pool-card pk-rarity-${card.rarity} ${inDeck ? 'in-deck' : ''} ${blocked ? 'cost-blocked' : ''}" data-char-id="${escapeHtml(entry.id)}">
                    ${inDeck ? '<span class="pk-in-deck-mark">編成中</span>' : ''}
                    ${renderCharaVisualHtml(card.master, 38)}
                    <div class="pk-pool-card-name">${escapeHtml(card.name)}</div>
                    <div class="pk-pool-card-badges">
                        <span class="pk-attr-pill pk-attr-${card.primaryAttr}">${getAttrEmoji(card.primaryAttr)}</span>
                        <span class="pk-cost-tag">C${card.cost}</span>
                        ${card.pts === 2 ? '<span class="pk-ex-pill">2pt</span>' : ''}
                    </div>
                    <div class="pk-pool-card-stats">HP${card.maxHp} / 技${card.normalDmg}・${card.strongDmg}${card.heldBadge ? `<br>${card.heldBadge}` : ''}</div>
                </button>
            `;
        }).join('');

        poolEl.querySelectorAll('button[data-char-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                toggleDeckCard(btn.dataset.charId);
            });
        });
    }
}

// ==========================================
// バトル開始・ステート初期化
// ==========================================

async function startPocketBattleFromSetup() {
    ensurePocketDomMounted();
    const gradeSel = document.getElementById('pk-grade-select');
    const grade = gradeSel?.value || '';
    if (!grade) {
        showAlert('もんだいの 学年を 選んでね！');
        gradeSel?.focus();
        return;
    }
    const subject = document.getElementById('pk-subject-select')?.value || 'ALL';
    const unit = document.getElementById('pk-unit-select')?.value || 'ALL';

    const pState = ensurePocketState();
    const costCheck = calcEffectiveDeckCost(pState.deck);
    if (costCheck.total > POCKET_MAX_COST) {
        pState.deck = autoBuildPocketDeck();
        saveGame();
    }

    const startBtn = document.getElementById('pk-start-battle-btn');
    if (startBtn) startBtn.disabled = true;

    let poolState;
    try {
        poolState = await loadQuestionPool({ grade, subject, unit, includeCalc: true });
    } catch (e) {
        poolState = await loadQuestionPool({ grade, subject: 'ALL', unit: 'ALL', includeCalc: true });
    } finally {
        if (startBtn) startBtn.disabled = false;
    }

    const isFriend = Boolean(_pendingFriendChallenge);
    const leagueCfg = LEAGUE_CONFIG[_selectedLeague] || LEAGUE_CONFIG.beginner;

    const playerDeck = shuffleArray(resolvePlayerBattleDeck(pState.deck));
    const enemyDeck = shuffleArray(isFriend ? buildFriendDeck(_pendingFriendChallenge) : buildCpuDeck(_selectedLeague));

    // 初期手札4枚ずつ配布
    const playerHand = playerDeck.splice(0, 4);
    const enemyHand = enemyDeck.splice(0, 4);

    // 相手は初期4枚からバトル場1体＋ベンチ最大2体をスマート配置
    const enemyInitSorted = [...enemyHand].sort((a, b) => (b.energy * 40 + b.maxHp) - (a.energy * 40 + a.maxHp));
    const enemyActive = enemyInitSorted[0];
    const enemyRemaining = enemyHand.filter(c => c.uid !== enemyActive.uid);
    const enemyBench = enemyRemaining.splice(0, Math.min(2, enemyRemaining.length));

    _matchSessionId++;
    const sessionId = _matchSessionId;
    clearQuizTimer();

    _battle = {
        active: true,
        sessionId,
        mode: isFriend ? 'friend' : 'cpu',
        difficulty: _selectedLeague,
        leagueCfg,
        grade,
        subject,
        unit,
        poolState,
        turnIndex: 0, // 1 = 先攻1T目（攻撃不可）, 2 = 後攻1T目...
        currentSide: 'player',
        firstSide: 'player',
        phase: 'opening',
        isLocked: true,
        bannerText: '試合準備中…',
        logText: 'バトル場に出す最初の1枚を選ぼう！',
        player: {
            points: 0,
            active: null,
            bench: [],
            hand: playerHand,
            deck: playerDeck,
            discard: [],
            pendingEnergy: 0,
            nextTurnBonusEnergy: 0,
            redPageUsed: false,
            bluePageUsed: false,
            redPageActiveThisTurn: false,
            retreatedThisTurn: false,
            selectingHealTarget: false,
            combo: 0,
            maxCombo: 0,
            sp: 0,
            correctCount: 0,
            totalQuizCount: 0
        },
        enemy: {
            name: isFriend ? 'フレンドのデッキ' : leagueCfg.cpuName,
            avatar: isFriend ? _pendingFriendChallenge.avatar : leagueCfg.avatar,
            msg: isFriend ? _pendingFriendChallenge.msg : `${leagueCfg.label} リーグ挑戦！`,
            points: 0,
            active: enemyActive,
            bench: enemyBench,
            hand: enemyRemaining,
            deck: enemyDeck,
            discard: [],
            nextTurnBonusEnergy: 0
        }
    };

    document.getElementById('pk-setup-overlay')?.classList.add('hidden');
    document.getElementById('pk-deck-overlay')?.classList.add('hidden');
    document.getElementById('pk-result-overlay')?.classList.add('hidden');
    document.getElementById('pk-screen')?.classList.remove('hidden');

    runtimeState.isGameActive = true;
    updatePocketMuteBtn();
    playBGM('teamBattle');
    playSE('start');
    renderBattleBoard();

    // プレイヤーに初期4枚から最初のバトル場カードを選んでもらう
    const chosenStart = await openSwitchModal({
        mode: 'opening',
        title: '🃏 最初のバトル場カードを選ぼう！',
        desc: '手札4枚から先発1枚をタップ！（残り3枚はターン中にベンチへ出せるよ）',
        cards: _battle.player.hand,
        allowCancel: false,
        showAutoPick: true
    });
    if (!isSessionAlive(sessionId)) return;

    const chosenIdx = _battle.player.hand.findIndex(c => c.uid === chosenStart.uid);
    if (chosenIdx !== -1) {
        _battle.player.active = _battle.player.hand.splice(chosenIdx, 1)[0];
    } else {
        _battle.player.active = _battle.player.hand.shift();
    }
    renderBattleBoard();

    // 初回バトル時のみ実画面スポットライトツアー（コイントス開始前に安全待機）
    await maybeRunFirstTimeSpotlight('pocket', { finalLabel: '🪙 コイントスへ！' });
    if (!isSessionAlive(sessionId)) return;

    // 先攻／後攻コイントス（3D回転アニメーション）
    _battle.phase = 'coin_start';
    const playerFirst = Math.random() < 0.5;
    _battle.firstSide = playerFirst ? 'player' : 'enemy';
    await playCoinFlipAnimation({
        title: '🪙 先攻・後攻コイントス！',
        frontLabel: '先攻',
        backLabel: '後攻',
        isHeads: playerFirst,
        resultText: playerFirst ? '☀️ 表！キミが先攻！（1ターン目は準備ターン）' : '🌙 裏！あいてが先攻！キミは後攻から攻撃OK！'
    });
    if (!isSessionAlive(sessionId)) return;

    _battle.turnIndex = 1;
    _battle.currentSide = _battle.firstSide;
    if (_battle.currentSide === 'player') {
        await startPlayerTurn(sessionId);
    } else {
        await runEnemyTurn(sessionId);
    }
}

// ==========================================
// 3Dコイントス演出
// ==========================================

async function playCoinFlipAnimation({ title, frontLabel, backLabel, isHeads, resultText }) {
    const stage = document.getElementById('pk-coin-stage');
    const titleEl = document.getElementById('pk-coin-title');
    const innerEl = document.getElementById('pk-coin-inner');
    const frontEl = document.getElementById('pk-coin-front-label');
    const backEl = document.getElementById('pk-coin-back-label');
    const resEl = document.getElementById('pk-coin-result-text');
    if (!stage || !innerEl) return;

    if (titleEl) titleEl.textContent = title || '🪙 コイントス！';
    if (frontEl) frontEl.textContent = frontLabel || '表';
    if (backEl) backEl.textContent = backLabel || '裏';
    if (resEl) resEl.textContent = '';

    innerEl.classList.remove('flip-heads', 'flip-tails');
    stage.classList.remove('hidden');
    // リフロー強制で確実に再アニメーション
    void innerEl.offsetWidth;
    playSE('count');
    innerEl.classList.add(isHeads ? 'flip-heads' : 'flip-tails');

    await delay(1080);
    if (resEl) resEl.textContent = resultText || (isHeads ? '表！' : '裏！');
    playSE(isHeads ? 'hit' : 'type_hit');
    await delay(820);
    stage.classList.add('hidden');
}

// ==========================================
// 交代／先発選択モーダル (#pk-switch-overlay)
// ==========================================

function openSwitchModal({ mode, title, desc, cards, allowCancel = false, showAutoPick = false }) {
    return new Promise((resolve) => {
        _switchResolver = resolve;
        const overlay = document.getElementById('pk-switch-overlay');
        const titleEl = document.getElementById('pk-switch-title');
        const descEl = document.getElementById('pk-switch-desc');
        const gridEl = document.getElementById('pk-switch-grid');
        const footerEl = document.getElementById('pk-switch-footer');
        if (!overlay || !gridEl) {
            resolve(cards[0] || null);
            return;
        }

        if (titleEl) titleEl.textContent = title;
        if (descEl) descEl.textContent = desc || '';

        gridEl.innerHTML = cards.map(card => `
            <button type="button" class="pk-switch-card-btn pk-rarity-${card.rarity}" data-uid="${escapeHtml(card.uid)}">
                ${renderCharaVisualHtml(card.master, 42)}
                <div class="font-bold text-xs">${escapeHtml(card.name)}</div>
                <div class="pk-pool-card-badges">
                    <span class="pk-attr-pill pk-attr-${card.primaryAttr}">${getAttrEmoji(card.primaryAttr)} ${getAttrNameJa(card.primaryAttr)}</span>
                    ${card.pts === 2 ? '<span class="pk-ex-pill">2pt</span>' : ''}
                </div>
                <div class="text-xs font-bold">HP ${card.hp}/${card.maxHp} ・ ⚡${card.energy}</div>
                <div class="text-xs text-gray">技 ${card.normalDmg} / 強 ${card.strongDmg}(⚡${card.strongCost})</div>
                ${card.heldBadge ? `<span class="pk-badge-chip held">${card.heldBadge}</span>` : ''}
            </button>
        `).join('');

        gridEl.querySelectorAll('button[data-uid]').forEach(btn => {
            btn.addEventListener('click', () => {
                const picked = cards.find(c => c.uid === btn.dataset.uid) || cards[0];
                playSE('type_hit');
                closeSwitchModalWith(picked);
            });
        });

        if (footerEl) {
            footerEl.innerHTML = '';
            if (showAutoPick && cards.length > 0) {
                const autoBtn = document.createElement('button');
                autoBtn.type = 'button';
                autoBtn.className = 'menu-btn btn-orange';
                autoBtn.textContent = '✨ おまかせで選ぶ';
                autoBtn.addEventListener('click', () => {
                    const best = [...cards].sort((a, b) => (b.energy * 40 + b.maxHp) - (a.energy * 40 + a.maxHp))[0];
                    playSE('type_hit');
                    closeSwitchModalWith(best);
                });
                footerEl.appendChild(autoBtn);
            }
            if (allowCancel) {
                const cancelBtn = document.createElement('button');
                cancelBtn.type = 'button';
                cancelBtn.className = 'menu-btn btn-gray';
                cancelBtn.textContent = 'キャンセル';
                cancelBtn.addEventListener('click', () => {
                    playSE('type_hit');
                    closeSwitchModalWith(null);
                });
                footerEl.appendChild(cancelBtn);
            }
        }

        overlay.classList.remove('hidden');
    });
}

function closeSwitchModalWith(value) {
    document.getElementById('pk-switch-overlay')?.classList.add('hidden');
    const fn = _switchResolver;
    _switchResolver = null;
    if (typeof fn === 'function') fn(value);
}

// ==========================================
// 自ターン開始 → クイズエネルギーフェーズ → メインアクション
// ==========================================

async function startPlayerTurn(sessionId) {
    if (!isSessionAlive(sessionId)) return;
    const p = _battle.player;
    p.redPageActiveThisTurn = false;
    p.retreatedThisTurn = false;
    p.selectingHealTarget = false;
    _battle.currentSide = 'player';
    _battle.phase = 'draw';
    _battle.isLocked = true;
    _battle.bannerText = `キミのターン！（T${_battle.turnIndex}）`;

    let noteParts = [];
    // ドロー1枚（手札上限5）
    if (p.deck.length > 0 && p.hand.length < POCKET_MAX_HAND) {
        const drawn = p.deck.shift();
        p.hand.push(drawn);
        noteParts.push(`🃏「${drawn.name}」をドロー！`);
    }
    // 前ターンALL強ワザのボーナスエネルギー
    if (p.nextTurnBonusEnergy > 0) {
        p.pendingEnergy += p.nextTurnBonusEnergy;
        noteParts.push(`✨ ALL効果でボーナスエネルギー +${p.nextTurnBonusEnergy}！`);
        p.nextTurnBonusEnergy = 0;
    }

    _battle.logText = noteParts.length > 0 ? noteParts.join(' ') : 'クイズに答えてエネルギーをためよう！';
    renderBattleBoard();
    await delay(550);
    if (!isSessionAlive(sessionId)) return;

    openQuizSheet(sessionId);
}

let _quizPaused = false;
let _quizPausedLeftMs = 0;

function clearQuizTimer() {
    if (_quizTimerId) {
        clearInterval(_quizTimerId);
        _quizTimerId = null;
    }
    _quizPaused = false;
    _quizPausedLeftMs = 0;
}

function pausePocketQuizTimer() {
    if (!_quizTimerId || _quizLocked || _quizPaused) return false;
    _quizPaused = true;
    _quizPausedLeftMs = Math.max(0, _quizDeadlineMs - performance.now());
    return true;
}

function resumePocketQuizTimer() {
    if (!_quizPaused) return;
    _quizDeadlineMs = performance.now() + _quizPausedLeftMs;
    _quizPaused = false;
}

function openQuizSheet(sessionId) {
    if (!isSessionAlive(sessionId)) return;
    _battle.phase = 'quiz';
    _battle.isLocked = true;
    _quizLocked = false;

    const q = pickNextQuestion(_battle.poolState, true);
    _currentQuizQuestion = q;

    const sheet = document.getElementById('pk-quiz-sheet');
    const qBox = document.getElementById('pk-quiz-question');
    const choicesEl = document.getElementById('pk-quiz-choices');
    const fbEl = document.getElementById('pk-quiz-feedback');
    const comboEl = document.getElementById('pk-quiz-combo-pill');
    const subjEl = document.getElementById('pk-quiz-subject-tag');
    const timerFill = document.getElementById('pk-quiz-timer-fill');
    const timeText = document.getElementById('pk-quiz-time-text');

    if (comboEl) comboEl.textContent = `🔥 ${_battle.player.combo}コンボ`;
    if (subjEl) subjEl.textContent = `${q?.subject || '学習'}・${q?.unit || 'クイズ'}`;
    if (qBox) {
        qBox.classList.remove('is-status-center');
        qBox.textContent = q?.q || '問題データがありません';
    }
    if (fbEl) {
        fbEl.textContent = '';
        fbEl.classList.remove('wrong');
    }
    if (timerFill) {
        timerFill.style.width = '100%';
        timerFill.classList.remove('danger');
    }
    if (timeText) timeText.textContent = `${POCKET_QUIZ_TIME.toFixed(1)}秒`;

    const shuffledChoices = shuffleArray(Array.isArray(q?.choices) ? q.choices : [String(q?.a || '1')]);
    if (choicesEl) {
        choicesEl.innerHTML = shuffledChoices.map((choice, idx) => `
            <button type="button" class="adv-choice-btn" data-choice-idx="${idx}">${escapeHtml(choice)}</button>
        `).join('');
        choicesEl.querySelectorAll('button.adv-choice-btn').forEach((btn, idx) => {
            btn.addEventListener('click', () => {
                handleQuizAnswer(sessionId, shuffledChoices[idx], btn);
            });
        });
    }

    sheet?.classList.remove('closing');
    sheet?.classList.remove('hidden');

    const startMs = performance.now();
    _quizDeadlineMs = startMs + POCKET_QUIZ_TIME * 1000;
    clearQuizTimer();
    _quizTimerId = setInterval(() => {
        if (!isSessionAlive(sessionId) || _quizLocked) {
            clearQuizTimer();
            return;
        }
        if (_quizPaused) return;
        const leftMs = Math.max(0, _quizDeadlineMs - performance.now());
        const leftSec = leftMs / 1000;
        const pct = Math.max(0, Math.min(100, (leftSec / POCKET_QUIZ_TIME) * 100));
        if (timerFill) {
            timerFill.style.width = `${pct}%`;
            timerFill.classList.toggle('danger', leftSec <= 5.0);
        }
        if (timeText) timeText.textContent = `${leftSec.toFixed(1)}秒`;
        if (leftMs <= 0) {
            handleQuizAnswer(sessionId, null, null);
        }
    }, 60);
}

async function handleQuizAnswer(sessionId, selectedChoice, clickedBtn) {
    if (_quizLocked || !isSessionAlive(sessionId)) return;
    _quizLocked = true;
    clearQuizTimer();

    const q = _currentQuizQuestion;
    const leftSec = Math.max(0, (_quizDeadlineMs - performance.now()) / 1000);
    const timeRatio = Math.max(0, Math.min(1, leftSec / POCKET_QUIZ_TIME));
    const isCorrect = selectedChoice !== null && String(selectedChoice).trim() === String(q?.a ?? '').trim();

    // 既存全育成フック連動（成績表・リベンジ・スタディエル・ファーム・タイクーンBC・ミッション）
    recordAnswerResult({
        question: q,
        isCorrect,
        timeLeft: leftSec,
        maxTime: POCKET_QUIZ_TIME,
        combo: _battle.player.combo,
        hooks: { revenge: true, studyel: true, farm: true, tycoonBc: true, missions: true }
    });

    const p = _battle.player;
    p.totalQuizCount++;

    // ボタン正誤ハイライト
    const choicesWrap = document.getElementById('pk-quiz-choices');
    if (choicesWrap) {
        choicesWrap.querySelectorAll('button.adv-choice-btn').forEach(btn => {
            btn.disabled = true;
            if (btn.textContent.trim() === String(q?.a ?? '').trim()) {
                btn.classList.add(isCorrect ? 'correct' : 'hint-answer');
            }
        });
        if (!isCorrect && clickedBtn) {
            clickedBtn.classList.add('wrong');
        }
    }

    const fbEl = document.getElementById('pk-quiz-feedback');
    let gainedEn = 0;
    let bonusMsgs = [];

    if (isCorrect) {
        p.correctCount++;
        p.combo++;
        p.maxCombo = Math.max(p.maxCombo, p.combo);

        if (timeRatio >= POCKET_FAST_RATIO) {
            gainedEn = 2;
            bonusMsgs.push('⚡ 速答ボーナス！エネルギー +2！');
        } else {
            gainedEn = 1;
            bonusMsgs.push('✅ 正解！エネルギー +1！');
        }

        // 3コンボ毎：サポートドロー＆+1エネ補助
        if (p.combo > 0 && p.combo % 3 === 0) {
            gainedEn += 1;
            if (p.deck.length > 0 && p.hand.length < POCKET_MAX_HAND) {
                p.hand.push(p.deck.shift());
                bonusMsgs.push('✨ 3コンボ！サポートドロー＆+1エネ！');
            } else {
                bonusMsgs.push('✨ 3コンボ！ボーナスエネルギー +1！');
            }
        }

        // 5コンボ毎：SP+1（切り札ワザをエネ消費なしで発動可能！）
        if (p.combo > 0 && p.combo % 5 === 0) {
            p.sp = Math.min(3, p.sp + 1);
            bonusMsgs.push('🌟 5コンボ達成！SP +1！');
        }

        p.pendingEnergy += gainedEn;
        playSE(gainedEn >= 2 ? 'start' : 'hit');
        if (fbEl) {
            fbEl.classList.remove('wrong');
            fbEl.textContent = bonusMsgs.join(' ');
        }
    } else {
        p.combo = 0;
        playSE('miss');
        if (fbEl) {
            fbEl.classList.add('wrong');
            fbEl.textContent = selectedChoice === null
                ? '⏱️ 時間切れ… エネルギー +0（今あるエネで戦おう！）'
                : '❌ ざんねん… エネルギー +0（正解を確認しよう！）';
        }
    }

    // 解答完了後0.8秒でスムーズに閉じてメインアクションフェーズへ
    await delay(800);
    if (!isSessionAlive(sessionId)) return;

    const sheet = document.getElementById('pk-quiz-sheet');
    sheet?.classList.add('closing');
    await delay(240);
    if (!isSessionAlive(sessionId)) return;
    sheet?.classList.add('hidden');
    sheet?.classList.remove('closing');

    enterPlayerActionPhase(gainedEn, bonusMsgs);
}

function enterPlayerActionPhase(gainedEn = 0, bonusMsgs = []) {
    if (!_battle || !_battle.active) return;
    _battle.phase = 'action';
    _battle.isLocked = false;
    const isT1NoAtk = _battle.turnIndex === 1;
    _battle.bannerText = isT1NoAtk
        ? 'キミのターン！（先攻1T目：準備フェーズ）'
        : 'キミのターン！メインアクション';

    if (_battle.player.pendingEnergy > 0) {
        _battle.logText = `⚡ 獲得エネ ${_battle.player.pendingEnergy} を場のカードをタップして付与しよう！`;
    } else if (isT1NoAtk) {
        _battle.logText = '先攻1ターン目は攻撃できないよ。ベンチ配置やグッズを使ったらターン終了！';
    } else {
        _battle.logText = bonusMsgs.length > 0 ? bonusMsgs[0] : 'ベンチ展開・グッズ・にげる・ワザを選ぼう！';
    }
    renderBattleBoard();
}

// ==========================================
// メインアクション操作（手札・エネ付与・グッズ・にげる・ワザ）
// ==========================================

function handlePlayHandCard(handIdx) {
    if (!_battle || !_battle.active || _battle.isLocked || _battle.phase !== 'action') return;
    const p = _battle.player;
    if (p.selectingHealTarget) {
        p.selectingHealTarget = false;
    }
    if (p.bench.length >= POCKET_MAX_BENCH) {
        playSE('miss');
        _battle.logText = 'ベンチがいっぱいだよ！（最大3体まで）';
        renderBattleBoard();
        return;
    }
    const card = p.hand[handIdx];
    if (!card) return;
    p.hand.splice(handIdx, 1);
    p.bench.push(card);
    playSE('type_hit');
    _battle.logText = `🃏「${card.name}」をベンチに出した！`;
    renderBattleBoard();
}

function handlePlayerFieldCardTap(zone, benchIdx) {
    if (!_battle || !_battle.active || _battle.isLocked || _battle.phase !== 'action') return;
    const p = _battle.player;
    const targetCard = zone === 'active' ? p.active : p.bench[benchIdx];
    if (!targetCard) return;

    // 📘 青のページ（きずぐすり）回復対象選択モード
    if (p.selectingHealTarget) {
        applyBluePageHeal(targetCard);
        return;
    }

    // 未配分エネルギー付与
    if (p.pendingEnergy > 0) {
        targetCard.energy += 1;
        p.pendingEnergy -= 1;
        playSE('count');
        _battle.logText = `⚡「${targetCard.name}」にエネルギーを付与！（現在 ⚡${targetCard.energy}）`;
        renderBattleBoard();
        return;
    }

    // カード詳細インスペクト表示
    playSE('type_hit');
    const heldInfo = targetCard.heldBadge ? ` / 持ち物:${targetCard.heldName}(${targetCard.heldBadge})` : '';
    _battle.logText = `🃏「${targetCard.name}」 通常${targetCard.normalDmg}(⚡1) / 強${targetCard.strongDmg}(⚡${targetCard.strongCost}・${targetCard.effectShort})${heldInfo}`;
    const logEl = document.getElementById('pk-battle-log');
    if (logEl) logEl.textContent = _battle.logText;
}

function handleUseRedPage() {
    if (!_battle || !_battle.active || _battle.isLocked || _battle.phase !== 'action') return;
    if (_battle.turnIndex <= 1) return;
    const p = _battle.player;
    const ownedRed = Number(gameState.inventory?.redPages) || 0;
    if (ownedRed < 1 || p.redPageUsed) return;

    p.selectingHealTarget = false;
    p.redPageUsed = true;
    p.redPageActiveThisTurn = true;
    playSE('start');
    _battle.logText = '📕 赤のページ（レプリカ）発動！このターンのワザダメージ +30！';
    renderBattleBoard();
}

function handleUseBluePage() {
    if (!_battle || !_battle.active || _battle.isLocked || _battle.phase !== 'action') return;
    const p = _battle.player;
    const ownedBlue = Number(gameState.inventory?.bluePages) || 0;
    if (ownedBlue < 1 || p.bluePageUsed) return;

    // 場のカードがバトル場のみなら即回復
    if (p.bench.length === 0 && p.active) {
        applyBluePageHeal(p.active);
        return;
    }

    // 選択トグル
    p.selectingHealTarget = !p.selectingHealTarget;
    playSE('type_hit');
    _battle.logText = p.selectingHealTarget
        ? '📘 青のページ：HPを50回復したい自分のカードをタップしよう！'
        : '回復ターゲット選択をキャンセルしました。';
    renderBattleBoard();
}

function applyBluePageHeal(card) {
    const p = _battle.player;
    const before = card.hp;
    card.hp = Math.min(card.maxHp, card.hp + 50);
    const healed = card.hp - before;
    p.bluePageUsed = true;
    p.selectingHealTarget = false;
    playSE('hit');
    _battle.logText = `📘 青のページ（レプリカ）発動！「${card.name}」のHPが ${healed} 回復！`;
    renderBattleBoard();
    spawnBoardFloatPop(card === p.active ? 'pk-player-active-wrap' : 'pk-player-bench-row', `+${healed} HP`, 'heal');
}

async function handlePlayerRetreat() {
    if (!_battle || !_battle.active || _battle.isLocked || _battle.phase !== 'action') return;
    const p = _battle.player;
    if (!p.active || p.bench.length === 0 || p.retreatedThisTurn) return;
    if (p.active.energy < p.active.retreatCost) {
        playSE('miss');
        _battle.logText = `にげるにはエネルギーが ${p.active.retreatCost} こ必要だよ！`;
        renderBattleBoard();
        return;
    }

    p.selectingHealTarget = false;
    _battle.isLocked = true;
    const sessionId = _battle.sessionId;
    const picked = await openSwitchModal({
        mode: 'retreat',
        title: `🏃 にげる（エネルギー -${p.active.retreatCost}）`,
        desc: 'バトル場に出すベンチカードを選んでね！',
        cards: p.bench,
        allowCancel: true,
        showAutoPick: false
    });
    if (!isSessionAlive(sessionId)) return;

    if (!picked) {
        _battle.isLocked = false;
        renderBattleBoard();
        return;
    }

    const idx = p.bench.findIndex(c => c.uid === picked.uid);
    if (idx !== -1) {
        const retreating = p.active;
        retreating.energy = Math.max(0, retreating.energy - retreating.retreatCost);
        retreating.shieldNext = 0;
        p.active = p.bench.splice(idx, 1)[0];
        p.bench.push(retreating);
        p.retreatedThisTurn = true;
        playSE('count');
        _battle.logText = `🏃「${retreating.name}」がにげて、「${p.active.name}」がバトル場へ！`;
    }
    _battle.isLocked = false;
    renderBattleBoard();
}

async function handlePlayerPass() {
    if (!_battle || !_battle.active || _battle.isLocked || _battle.phase !== 'action') return;
    const p = _battle.player;
    p.selectingHealTarget = false;
    // 余剰エネルギーが残っていればバトル場へ自動退避してムダにしない親切設計
    if (p.pendingEnergy > 0 && p.active) {
        p.active.energy += p.pendingEnergy;
        p.pendingEnergy = 0;
    }
    _battle.isLocked = true;
    playSE('type_hit');
    _battle.logText = 'キミはターンを終了した！';
    renderBattleBoard();
    await delay(450);
    await advanceTurn(_battle.sessionId);
}

async function handlePlayerAttack(attackType) {
    if (!_battle || !_battle.active || _battle.isLocked || _battle.phase !== 'action') return;
    const p = _battle.player;
    const card = p.active;
    if (!card || !_battle.enemy.active) return;

    // 先攻1ターン目攻撃禁止（ポケポケ準拠）
    if (_battle.turnIndex === 1) {
        playSE('miss');
        _battle.logText = '先攻1ターン目は攻撃できないよ！「ターン終了」を押してね！';
        renderBattleBoard();
        return;
    }

    if (attackType === 'normal' && card.energy < 1) return;
    if (attackType === 'strong' && card.energy < card.strongCost) return;
    if (attackType === 'sp' && p.sp < 1) return;

    p.selectingHealTarget = false;
    // 未配分エネがあれば自動でバトル場へ付与してから攻撃
    if (p.pendingEnergy > 0) {
        card.energy += p.pendingEnergy;
        p.pendingEnergy = 0;
    }

    await executeAttack(_battle.sessionId, 'player', attackType);
}

// ==========================================
// 攻撃解決・属性固有効果・弱点・PINCH_SHIELD・KO判定
// ==========================================

async function executeAttack(sessionId, attackerSide, attackType) {
    if (!isSessionAlive(sessionId)) return;
    _battle.isLocked = true;
    _battle.phase = 'animating';

    const isPlayer = attackerSide === 'player';
    const atkState = isPlayer ? _battle.player : _battle.enemy;
    const defState = isPlayer ? _battle.enemy : _battle.player;
    const atkCard = atkState.active;
    const defCard = defState.active;
    if (!atkCard || !defCard) return;

    const isSp = attackType === 'sp';
    const isStrong = attackType === 'strong' || isSp;

    if (isSp && isPlayer) {
        atkState.sp = Math.max(0, atkState.sp - 1);
    }

    let dmg = isStrong ? atkCard.strongDmg : atkCard.normalDmg;
    const moveName = isSp
        ? `🌟SP ${atkCard.strongName}`
        : (isStrong ? atkCard.strongName : atkCard.normalName);

    const detailNotes = [];

    // 1. 弱点加算（炎>水>雷>炎で +30、ALLは +15）
    const affinity = getAttrAffinity(atkCard.skills, defCard.skills);
    if (affinity.bonusFlat > 0) {
        dmg += affinity.bonusFlat;
        detailNotes.push(affinity.bonusFlat >= 30 ? '弱点+30' : '万能+15');
    }

    // 2. 📕 赤のページ（+30）
    if (isPlayer && atkState.redPageActiveThisTurn) {
        dmg += 30;
        detailNotes.push('📕+30');
    }

    // 3. 🔥 ATK強ワザ：3Dコイントス（表で+30）
    if (isStrong && atkCard.primaryAttr === 'ATK') {
        const heads = Math.random() < 0.5;
        await playCoinFlipAnimation({
            title: `🔥 ${atkCard.strongName}！コイントス！`,
            frontLabel: '+30',
            backLabel: '+0',
            isHeads: heads,
            resultText: heads ? '☀️ 表！ダメージ +30 追加！' : '🌙 裏… 追加ダメージなし！'
        });
        if (!isSessionAlive(sessionId)) return;
        if (heads) {
            dmg += 30;
            detailNotes.push('🪙表+30');
        }
    }

    // 4. 相手シールド軽減（💧 TIME強ワザ -20）
    if (defCard.shieldNext > 0) {
        const reduced = Math.min(dmg, defCard.shieldNext);
        dmg = Math.max(0, dmg - defCard.shieldNext);
        defCard.shieldNext = 0;
        detailNotes.push(`🛡️-${reduced}`);
    }

    // 攻撃アニメーション
    const atkWrapId = isPlayer ? 'pk-player-active-wrap' : 'pk-opp-active-wrap';
    const defWrapId = isPlayer ? 'pk-opp-active-wrap' : 'pk-player-active-wrap';
    const atkCardEl = document.querySelector(`#${atkWrapId} .pk-active-card`);
    if (atkCardEl) {
        atkCardEl.classList.add(isPlayer ? 'pk-anim-lunge-up' : 'pk-anim-lunge-down');
    }

    if (isSp) {
        spawnBoardFloatPop(atkWrapId, '🌟 SP必殺！', 'sp');
        playSE('start');
    } else {
        playSE('hit');
    }

    await delay(260);
    if (!isSessionAlive(sessionId)) return;

    // ダメージ適用＋PINCH_SHIELD判定
    let survivedWithShield = false;
    if (defCard.hp - dmg <= 0 && defCard.pinchShieldReady && defCard.hp > 0) {
        defCard.pinchShieldReady = false;
        defCard.hp = 10;
        survivedWithShield = true;
    } else {
        defCard.hp = Math.max(0, defCard.hp - dmg);
    }

    // 強ワザ属性追加効果（TIME / EXP / ALL）
    let benchKoOccurred = false;
    let benchSplashMsg = '';
    if (isStrong) {
        if (atkCard.primaryAttr === 'TIME') {
            const healAmt = Math.min(20, atkCard.maxHp - atkCard.hp);
            atkCard.hp = Math.min(atkCard.maxHp, atkCard.hp + 20);
            atkCard.shieldNext = 20;
            detailNotes.push(`💧回復+${healAmt}&🛡️-20`);
        } else if (atkCard.primaryAttr === 'EXP' && defState.bench.length > 0) {
            // 相手の最もHPが少ないベンチカードに20スプラッシュダメージ
            const sortedBench = [...defState.bench].sort((a, b) => a.hp - b.hp);
            const targetBench = sortedBench[0];
            if (targetBench) {
                if (targetBench.hp - 20 <= 0 && targetBench.pinchShieldReady && targetBench.hp > 0) {
                    targetBench.pinchShieldReady = false;
                    targetBench.hp = 10;
                    benchSplashMsg = `⚡ベンチ「${targetBench.name}」はタスキでHP10残存！`;
                } else {
                    targetBench.hp = Math.max(0, targetBench.hp - 20);
                    benchSplashMsg = `⚡ベンチ「${targetBench.name}」にも20ダメージ！`;
                    if (targetBench.hp <= 0) {
                        benchKoOccurred = true;
                    }
                }
            }
        } else if (atkCard.primaryAttr === 'ALL') {
            atkState.nextTurnBonusEnergy += 1;
            detailNotes.push('✨次ターンエネ+1予約');
        }
    }

    const noteSuffix = detailNotes.length > 0 ? ` (${detailNotes.join(' / ')})` : '';
    _battle.logText = survivedWithShield
        ? `${atkCard.name}の${moveName}！${dmg}ダメージ！…しかし🛡️タスキ発動でHP10踏みとどまり！`
        : `${atkCard.name}の${moveName}！${dmg}ダメージ！${noteSuffix}${benchSplashMsg ? ' ' + benchSplashMsg : ''}`;

    renderBattleBoard();

    const defCardEl = document.querySelector(`#${defWrapId} .pk-active-card`);
    if (defCardEl) defCardEl.classList.add('pk-anim-hit');
    spawnBoardFloatPop(defWrapId, survivedWithShield ? '🛡️ 踏みとどまり!' : `-${dmg}`, survivedWithShield ? 'heal' : 'dmg');

    await delay(720);
    if (!isSessionAlive(sessionId)) return;

    // ベンチKOチェック（⚡EXPスプラッシュによる撃破）
    if (benchKoOccurred) {
        const deadBench = defState.bench.filter(c => c.hp <= 0);
        defState.bench = defState.bench.filter(c => c.hp > 0);
        for (const db of deadBench) {
            defState.discard.push(db);
            atkState.points = Math.min(POCKET_WIN_POINTS, atkState.points + db.pts);
            playSE('win');
            _battle.logText = `💥 ベンチの「${db.name}」を撃破！ +${db.pts}ポイント獲得！`;
            renderBattleBoard();
            await delay(650);
            if (!isSessionAlive(sessionId)) return;
        }
    }

    // バトル場KOチェック
    if (defCard.hp <= 0) {
        const ptsGained = defCard.pts;
        defState.discard.push(defCard);
        defState.active = null;
        atkState.points = Math.min(POCKET_WIN_POINTS, atkState.points + ptsGained);
        playSE('win');
        _battle.bannerText = `💥 KO！ +${ptsGained}pt 獲得！`;
        _battle.logText = `「${defCard.name}」をたおした！（${isPlayer ? 'キミ' : 'あいて'} ${atkState.points}/${POCKET_WIN_POINTS}pt）`;
        renderBattleBoard();
        await delay(800);
        if (!isSessionAlive(sessionId)) return;
    }

    // 勝敗確定チェック（3ポイント先取 or 相手場全滅）
    if (atkState.points >= POCKET_WIN_POINTS) {
        await finishPocketBattle(isPlayer, `${POCKET_WIN_POINTS}ポイント先取達成！`);
        return;
    }
    if (defState.active === null && defState.bench.length === 0) {
        await finishPocketBattle(isPlayer, isPlayer ? 'あいての場のカードを全滅させた！' : 'じぶんの場のカードがいなくなった…');
        return;
    }

    // バトル場気絶時の交代強制（選択完了まで次ターンへ進まない遷移ガード）
    if (defState.active === null && defState.bench.length > 0) {
        if (isPlayer) {
            // 相手AIが次バトル場カードを選出
            const nextOpp = pickBestBenchCardForAi(defState.bench, _battle.player.active);
            const idx = defState.bench.findIndex(c => c.uid === nextOpp.uid);
            defState.active = defState.bench.splice(idx >= 0 ? idx : 0, 1)[0];
            _battle.logText = `あいては「${defState.active.name}」をバトル場に出した！`;
            playSE('type_hit');
            renderBattleBoard();
            await delay(650);
            if (!isSessionAlive(sessionId)) return;
        } else {
            // プレイヤーに交代選択モーダルを強制表示（キャンセル不可！）
            _battle.phase = 'forced_switch';
            const chosen = await openSwitchModal({
                mode: 'forced_ko',
                title: '💥 バトル場がたおされた！',
                desc: 'つぎにバトル場へ出すベンチカードを選んでね！（選ぶまで進めないよ）',
                cards: _battle.player.bench,
                allowCancel: false,
                showAutoPick: false
            });
            if (!isSessionAlive(sessionId)) return;
            const idx = _battle.player.bench.findIndex(c => c.uid === chosen.uid);
            _battle.player.active = _battle.player.bench.splice(idx >= 0 ? idx : 0, 1)[0];
            _battle.logText = `「${_battle.player.active.name}」がバトル場に出た！`;
            playSE('type_hit');
            renderBattleBoard();
            await delay(500);
            if (!isSessionAlive(sessionId)) return;
        }
    }

    await advanceTurn(sessionId);
}

async function advanceTurn(sessionId) {
    if (!isSessionAlive(sessionId)) return;
    _battle.turnIndex += 1;
    if (_battle.currentSide === 'player') {
        _battle.currentSide = 'enemy';
        await runEnemyTurn(sessionId);
    } else {
        _battle.currentSide = 'player';
        await startPlayerTurn(sessionId);
    }
}

// ==========================================
// スマートCPU／フレンドAI思考ロジック
// ==========================================

function pickBestBenchCardForAi(benchCards, playerActive) {
    if (!benchCards || benchCards.length === 0) return null;
    return [...benchCards].sort((a, b) => {
        const affA = playerActive ? getAttrAffinity(a.skills, playerActive.skills).bonusFlat : 0;
        const affB = playerActive ? getAttrAffinity(b.skills, playerActive.skills).bonusFlat : 0;
        const scoreA = a.energy * 35 + affA * 1.5 + a.hp * 0.5 + a.strongDmg * 0.3;
        const scoreB = b.energy * 35 + affB * 1.5 + b.hp * 0.5 + b.strongDmg * 0.3;
        return scoreB - scoreA;
    })[0];
}

async function runEnemyTurn(sessionId) {
    if (!isSessionAlive(sessionId)) return;
    const e = _battle.enemy;
    const cfg = _battle.mode === 'friend' ? LEAGUE_CONFIG.master : (_battle.leagueCfg || LEAGUE_CONFIG.beginner);

    _battle.phase = 'enemy_turn';
    _battle.isLocked = true;
    _battle.bannerText = `あいてのターン…（T${_battle.turnIndex}）`;
    _battle.logText = `${e.name}が考えている…`;
    renderBattleBoard();
    await delay(520);
    if (!isSessionAlive(sessionId)) return;

    // 1. ドロー
    if (e.deck.length > 0 && e.hand.length < POCKET_MAX_HAND) {
        e.hand.push(e.deck.shift());
    }

    // 2. 相手エネルギー獲得（難易度に応じたクイズ成功シミュレーション）
    let gainedEn = e.nextTurnBonusEnergy;
    e.nextTurnBonusEnergy = 0;
    const roll = Math.random();
    if (roll < cfg.quizHitRate) {
        gainedEn += (Math.random() < cfg.quizFastRate) ? 2 : 1;
    }

    // 3. 手札からベンチ展開（上限3）
    let deployedNames = [];
    while (e.bench.length < POCKET_MAX_BENCH && e.hand.length > 0) {
        const card = e.hand.shift();
        e.bench.push(card);
        deployedNames.push(card.name);
    }

    if (deployedNames.length > 0) {
        _battle.logText = `あいてはベンチに「${deployedNames[0]}」を配置した！`;
        playSE('type_hit');
        renderBattleBoard();
        await delay(500);
        if (!isSessionAlive(sessionId)) return;
    }

    // 4. スマートエネルギー配分
    if (gainedEn > 0) {
        for (let i = 0; i < gainedEn; i++) {
            const target = chooseAiEnergyTarget(e, _battle.player.active);
            if (target) target.energy += 1;
        }
        _battle.logText = `⚡ あいてはクイズに正解してエネルギー +${gainedEn} を付与した！`;
        playSE('count');
        renderBattleBoard();
        await delay(580);
        if (!isSessionAlive(sessionId)) return;
    } else {
        _battle.logText = 'あいてはクイズにミスしてエネルギーが増えなかった！';
        renderBattleBoard();
        await delay(500);
        if (!isSessionAlive(sessionId)) return;
    }

    // 5. スマートにげる判断（HP低下かつ有利な控えがいる場合）
    if (
        e.active &&
        e.bench.length > 0 &&
        e.active.energy >= e.active.retreatCost &&
        e.active.hp / e.active.maxHp <= 0.42 &&
        Math.random() < cfg.retreatChance
    ) {
        const bestBench = pickBestBenchCardForAi(e.bench, _battle.player.active);
        const canCurrentKo = _battle.player.active && e.active.energy >= e.active.strongCost && e.active.strongDmg >= _battle.player.active.hp;
        if (bestBench && !canCurrentKo && bestBench.hp > e.active.hp + 30 && bestBench.energy >= 1) {
            const retreating = e.active;
            retreating.energy = Math.max(0, retreating.energy - retreating.retreatCost);
            retreating.shieldNext = 0;
            const bIdx = e.bench.findIndex(c => c.uid === bestBench.uid);
            e.active = e.bench.splice(bIdx >= 0 ? bIdx : 0, 1)[0];
            e.bench.push(retreating);
            _battle.logText = `🏃 あいては「${retreating.name}」をさげて「${e.active.name}」を出した！`;
            playSE('count');
            renderBattleBoard();
            await delay(620);
            if (!isSessionAlive(sessionId)) return;
        }
    }

    // 6. 攻撃フェーズ（先攻1ターン目は攻撃不可！）
    if (_battle.turnIndex === 1) {
        _battle.logText = '先攻1ターン目のため、あいては準備を終えてターン終了！';
        renderBattleBoard();
        await delay(620);
        await advanceTurn(sessionId);
        return;
    }

    if (e.active && e.active.energy >= e.active.strongCost) {
        await executeAttack(sessionId, 'enemy', 'strong');
    } else if (e.active && e.active.energy >= 1) {
        await executeAttack(sessionId, 'enemy', 'normal');
    } else {
        _battle.logText = 'あいてはエネルギー不足でパスした！';
        renderBattleBoard();
        await delay(580);
        await advanceTurn(sessionId);
    }
}

function chooseAiEnergyTarget(enemyState, playerActive) {
    const act = enemyState.active;
    if (!act) return enemyState.bench[0] || null;
    // バトル場が強ワザまであと少しでHPに余裕があるなら優先
    if (act.energy < act.strongCost && (act.hp > 40 || enemyState.bench.length === 0)) {
        return act;
    }
    // すでにバトル場が十分育っていれば、控えの最強カードへ育てる
    if (enemyState.bench.length > 0) {
        const candidates = enemyState.bench.filter(c => c.energy < c.strongCost);
        if (candidates.length > 0) {
            return pickBestBenchCardForAi(candidates, playerActive) || act;
        }
    }
    return act;
}

// ==========================================
// 勝敗確定・報酬計算・リザルト画面 (#pk-result-overlay)
// ==========================================

async function finishPocketBattle(isWin, reasonText) {
    if (!_battle || !_battle.active) return;
    _battle.active = false;
    _battle.phase = 'ended';
    _battle.isLocked = true;
    clearQuizTimer();
    stopBGM();
    runtimeState.isGameActive = false;

    const pState = ensurePocketState();
    const leagueCfg = _battle.mode === 'friend'
        ? { rankFactor: 2, rpWin: 25, pagesWin: 3, label: '🤝 フレンド対戦' }
        : (_battle.leagueCfg || LEAGUE_CONFIG.beginner);

    const baseWinXp = 2000 + leagueCfg.rankFactor * 600;
    const gradeMult = getGradeMultiplier(_battle.grade);
    const shopBonus = getShopPermBonus();
    const equipExpMult = 1 + (shopBonus.exp || 0);
    const studyelMult = (typeof window !== 'undefined' && typeof window.StudyelEngine?.getXpMultiplier === 'function')
        ? window.StudyelEngine.getXpMultiplier(_battle.subject === 'ALL' ? '' : _battle.subject)
        : 1.0;

    let earnedXp = 0;
    let redPages = 0;
    let bluePages = 0;
    let rpGain = 0;
    const prevTier = getRankTier(pState.rankPoints);

    if (isWin) {
        earnedXp = Math.floor(baseWinXp * gradeMult * equipExpMult * studyelMult);
        const totalPages = leagueCfg.pagesWin || 2;
        redPages = Math.ceil(totalPages / 2);
        bluePages = Math.floor(totalPages / 2);
        rpGain = leagueCfg.rpWin || 20;

        pState.wins = (Number(pState.wins) || 0) + 1;
        pState.currentStreak = (Number(pState.currentStreak) || 0) + 1;
        pState.bestStreak = Math.max(Number(pState.bestStreak) || 0, pState.currentStreak);
        pState.rankPoints = (Number(pState.rankPoints) || 0) + rpGain;
        playSE('win');
    } else {
        // 敗北時途中保証：奪ったポイント数（1ptあたり30%）に応じたXP
        const ptRate = Math.min(0.9, _battle.player.points * 0.30);
        if (ptRate > 0) {
            earnedXp = Math.floor(baseWinXp * ptRate * gradeMult * equipExpMult * studyelMult);
        } else if (_battle.player.correctCount > 0) {
            earnedXp = Math.floor(_battle.player.correctCount * 120 * gradeMult);
        }
        pState.losses = (Number(pState.losses) || 0) + 1;
        pState.currentStreak = 0;
        playSE('lose');
    }

    const newTier = getRankTier(pState.rankPoints);
    const promoted = newTier.id !== prevTier.id && isWin;

    // 共通完了処理（XP・ページ加算、統計、ミッション、称号、ローカル＆クラウド同期）
    finalizeAdventurePlay({ earnedXp, isWin, redPages, bluePages });

    // リザルトモーダル描画
    const bannerEl = document.getElementById('pk-result-banner');
    const subEl = document.getElementById('pk-result-subtitle');
    const scoreBox = document.getElementById('pk-result-score-box');
    const statsEl = document.getElementById('pk-result-stats');
    const rewardBox = document.getElementById('pk-result-reward-box');

    if (bannerEl) {
        bannerEl.textContent = isWin ? '🏆 勝利！' : '💔 敗北…';
        bannerEl.className = `pk-result-banner ${isWin ? 'win' : 'lose'}`;
    }
    if (subEl) {
        subEl.textContent = `${leagueCfg.label} — ${reasonText}`;
    }
    if (scoreBox) {
        scoreBox.innerHTML = `
            <div>
                <div class="text-xs text-gray">キミ</div>
                <div class="text-2xl font-900 text-blue">${_battle.player.points} pt</div>
            </div>
            <div class="text-xl font-900 text-gray">-</div>
            <div>
                <div class="text-xs text-gray">${escapeHtml(_battle.enemy.name)}</div>
                <div class="text-2xl font-900 text-red">${_battle.enemy.points} pt</div>
            </div>
        `;
    }
    if (statsEl) {
        statsEl.innerHTML = `
            <div>正解数<br><b>${_battle.player.correctCount}/${_battle.player.totalQuizCount}</b></div>
            <div>最大コンボ<br><b>${_battle.player.maxCombo}</b></div>
            <div>ターン数<br><b>${_battle.turnIndex}</b></div>
        `;
    }
    if (rewardBox) {
        const lines = [`✨ 獲得XP: +${formatJaNumber(earnedXp)} XP`];
        if (redPages > 0 || bluePages > 0) {
            lines.push(`📚 強化ページ: 📕×${redPages} / 📘×${bluePages}`);
        }
        if (isWin) {
            lines.push(`🏅 ランクPt: +${rpGain}（合計 ${pState.rankPoints} RP / ${newTier.icon}${newTier.name}）`);
            if (promoted) {
                lines.push(`🎉 ランクアップ！ ${newTier.icon}${newTier.name} に昇格！`);
            }
        } else if (_battle.player.points > 0) {
            lines.push(`🛡️ 途中ポイント保証（${_battle.player.points}pt = ${Math.round(_battle.player.points * 30)}%）適用！`);
        }
        rewardBox.innerHTML = lines.join('<br>');
    }

    document.getElementById('pk-result-overlay')?.classList.remove('hidden');
}

async function confirmExitPocketBattle() {
    if (!_battle || !_battle.active) {
        exitPocketBattleToSetup();
        return;
    }
    const pausedQuiz = pausePocketQuizTimer();
    const ok = await showConfirm('対戦をやめて準備画面にもどりますか？\n（※所持キャラやXPは減りません）');
    if (ok) {
        exitPocketBattleToSetup();
    } else if (pausedQuiz && _battle && _battle.active) {
        resumePocketQuizTimer();
    }
}

function exitPocketBattleToSetup() {
    _matchSessionId++;
    clearQuizTimer();
    if (_battle) _battle.active = false;
    _battle = null;
    closeSwitchModalWith(null);
    stopBGM();
    runtimeState.isGameActive = false;

    document.getElementById('pk-quiz-sheet')?.classList.add('hidden');
    document.getElementById('pk-coin-stage')?.classList.add('hidden');
    document.getElementById('pk-switch-overlay')?.classList.add('hidden');
    document.getElementById('pk-result-overlay')?.classList.add('hidden');
    document.getElementById('pk-screen')?.classList.add('hidden');

    renderSetupScreen();
    document.getElementById('pk-setup-overlay')?.classList.remove('hidden');
}

// ==========================================
// バトル盤面レンダリング
// ==========================================

function renderStarsHtml(points) {
    let html = '';
    for (let i = 0; i < POCKET_WIN_POINTS; i++) {
        html += i < points
            ? '<span class="pk-star-on">★</span>'
            : '<span class="pk-star-off">☆</span>';
    }
    return html;
}

function renderEnergyOrbsHtml(count) {
    if (count <= 0) return '<span class="pk-en-empty">エネ0</span>';
    const show = Math.min(count, 6);
    let html = '';
    for (let i = 0; i < show; i++) {
        html += '<span class="pk-en-orb">⚡</span>';
    }
    if (count > 6) {
        html += `<span class="pk-badge-chip">+${count - 6}</span>`;
    }
    return html;
}

function getHpBarClass(hp, maxHp) {
    const ratio = maxHp > 0 ? hp / maxHp : 0;
    if (ratio <= 0.30) return 'low';
    if (ratio <= 0.60) return 'mid';
    return '';
}

function renderActiveCardHtml(card, side, options = {}) {
    if (!card) {
        return `<div class="pk-active-card" style="justify-content:center;align-items:center;opacity:0.5;background:rgba(15,23,42,0.4);color:#94a3b8;">カードなし</div>`;
    }
    const pct = Math.max(0, Math.min(100, Math.round((card.hp / card.maxHp) * 100)));
    const hpCls = getHpBarClass(card.hp, card.maxHp);
    const isTargetEn = Boolean(options.canAttachEnergy);
    const isTargetHeal = Boolean(options.canHeal);
    const targetCls = isTargetHeal ? 'is-heal-target' : (isTargetEn ? 'is-targetable' : '');

    const isPinchItem = card.heldItem?.special === 'PINCH_SHIELD';
    const heldChipHtml = isPinchItem
        ? (card.pinchShieldReady ? '<span class="pk-badge-chip held">🛡️タスキ</span>' : '<span class="pk-badge-chip" style="opacity:0.65;">🛡️済</span>')
        : (card.heldBadge ? `<span class="pk-badge-chip held">${card.heldBadge}</span>` : '');

    return `
        <div class="pk-active-card pk-rarity-${card.rarity} ${targetCls}" data-field-zone="active" data-side="${side}">
            <div class="pk-card-top-row">
                <span class="pk-attr-pill pk-attr-${card.primaryAttr}">${getAttrEmoji(card.primaryAttr)}</span>
                <span class="pk-card-name">${escapeHtml(card.name)}</span>
                ${card.pts === 2 ? '<span class="pk-ex-pill">2pt</span>' : `<span class="pk-cost-tag">${card.rarity}</span>`}
            </div>
            <div class="pk-card-mid">
                <div class="pk-card-art">${renderCharaVisualHtml(card.master, 40)}</div>
                <div class="pk-card-stats-col">
                    <div class="pk-hp-head">
                        <span>HP</span>
                        <span>${card.hp}/${card.maxHp}</span>
                    </div>
                    <div class="pk-hp-track">
                        <div class="pk-hp-fill ${hpCls}" style="width:${pct}%"></div>
                    </div>
                    <div class="pk-energy-row">${renderEnergyOrbsHtml(card.energy)}</div>
                </div>
            </div>
            <div class="pk-card-footer-badges">
                ${card.weaknessAttr ? `<span class="pk-badge-chip weak">弱点:${getAttrEmoji(card.weaknessAttr)}+30</span>` : '<span class="pk-badge-chip">弱点なし</span>'}
                ${card.shieldNext > 0 ? `<span class="pk-badge-chip shield">🛡️-${card.shieldNext}</span>` : ''}
                ${heldChipHtml}
            </div>
            ${isTargetHeal ? '<div class="pk-target-hint heal">💚 タップでHP+50</div>' : (isTargetEn ? '<div class="pk-target-hint">⚡ タップでエネ+1</div>' : '')}
        </div>
    `;
}

function renderBenchSlotHtml(card, idx, side, options = {}) {
    if (!card) {
        return `<div class="pk-bench-card empty">ベンチ${idx + 1}</div>`;
    }
    const pct = Math.max(0, Math.min(100, Math.round((card.hp / card.maxHp) * 100)));
    const hpCls = getHpBarClass(card.hp, card.maxHp);
    const isTargetEn = Boolean(options.canAttachEnergy);
    const isTargetHeal = Boolean(options.canHeal);
    const targetCls = isTargetHeal ? 'is-heal-target' : (isTargetEn ? 'is-targetable' : '');

    return `
        <div class="pk-bench-card pk-rarity-${card.rarity} ${targetCls}" data-field-zone="bench" data-bench-idx="${idx}" data-side="${side}">
            <div class="pk-bench-top">
                ${renderCharaVisualHtml(card.master, 24)}
                <span class="pk-attr-pill pk-attr-${card.primaryAttr}">${getAttrEmoji(card.primaryAttr)}</span>
            </div>
            <div class="pk-bench-name">${escapeHtml(card.name)}</div>
            <div class="pk-hp-track" style="height:5px;">
                <div class="pk-hp-fill ${hpCls}" style="width:${pct}%"></div>
            </div>
            <div class="pk-bench-meta">
                <span>${card.hp}</span>
                <span>⚡${card.energy}</span>
            </div>
        </div>
    `;
}

function renderBattleBoard() {
    if (!_battle) return;
    const p = _battle.player;
    const e = _battle.enemy;
    const isActionReady = _battle.active && !_battle.isLocked && _battle.phase === 'action';
    const canAttachEn = isActionReady && p.pendingEnergy > 0 && !p.selectingHealTarget;
    const canHeal = isActionReady && p.selectingHealTarget;

    // ヘッダー
    const turnChip = document.getElementById('pk-header-turn');
    if (turnChip) turnChip.textContent = `T${Math.max(1, _battle.turnIndex)}`;

    // 相手サイド
    const oppAv = document.getElementById('pk-opp-avatar');
    if (oppAv) oppAv.innerHTML = generateAvatarSvg(e.avatar, 26);
    const oppName = document.getElementById('pk-opp-name');
    if (oppName) oppName.textContent = e.name;
    const oppStars = document.getElementById('pk-opp-stars');
    if (oppStars) oppStars.innerHTML = renderStarsHtml(e.points);
    const oppDeck = document.getElementById('pk-opp-deck-cnt');
    if (oppDeck) oppDeck.textContent = `🃏${e.deck.length}`;
    const oppHand = document.getElementById('pk-opp-hand-cnt');
    if (oppHand) oppHand.textContent = `✋${e.hand.length}`;
    const oppBenchCnt = document.getElementById('pk-opp-bench-cnt');
    if (oppBenchCnt) oppBenchCnt.textContent = `${e.bench.length}/${POCKET_MAX_BENCH}`;

    const oppActiveWrap = document.getElementById('pk-opp-active-wrap');
    if (oppActiveWrap) {
        oppActiveWrap.innerHTML = renderActiveCardHtml(e.active, 'enemy');
        oppActiveWrap.querySelector('.pk-active-card')?.addEventListener('click', () => {
            if (!e.active) return;
            playSE('type_hit');
            _battle.logText = `あいて「${e.active.name}」 通常${e.active.normalDmg}(⚡1) / 強${e.active.strongDmg}(⚡${e.active.strongCost}・${e.active.effectShort})`;
            const logEl = document.getElementById('pk-battle-log');
            if (logEl) logEl.textContent = _battle.logText;
        });
    }

    const oppBenchRow = document.getElementById('pk-opp-bench-row');
    if (oppBenchRow) {
        oppBenchRow.innerHTML = Array.from({ length: POCKET_MAX_BENCH }, (_, i) =>
            renderBenchSlotHtml(e.bench[i] || null, i, 'enemy')
        ).join('');
    }

    // 中央バナー＆ログ
    const bannerEl = document.getElementById('pk-turn-banner');
    if (bannerEl) {
        bannerEl.textContent = _battle.bannerText;
        bannerEl.className = 'pk-turn-banner'
            + (_battle.currentSide === 'enemy' ? ' enemy' : '')
            + (_battle.bannerText.includes('KO') ? ' alert' : '');
    }
    const logEl = document.getElementById('pk-battle-log');
    if (logEl) logEl.textContent = _battle.logText;

    // 未配分エネルギーバナー
    const enBanner = document.getElementById('pk-energy-banner');
    const enBannerText = document.getElementById('pk-energy-banner-text');
    if (enBanner && enBannerText) {
        if (isActionReady && p.pendingEnergy > 0) {
            enBanner.classList.remove('hidden');
            enBannerText.textContent = `⚡ のこりエネルギー ${p.pendingEnergy}！つけたいカードをタップ！`;
        } else {
            enBanner.classList.add('hidden');
        }
    }

    // 自バトル場カード
    const pActiveWrap = document.getElementById('pk-player-active-wrap');
    if (pActiveWrap) {
        pActiveWrap.innerHTML = renderActiveCardHtml(p.active, 'player', {
            canAttachEnergy: canAttachEn,
            canHeal
        });
        pActiveWrap.querySelector('.pk-active-card')?.addEventListener('click', () => {
            handlePlayerFieldCardTap('active', -1);
        });
    }

    // 自コマンド列（通常ワザ・強ワザ・にげる・パス）
    const cmdCol = document.getElementById('pk-cmd-col');
    if (cmdCol) {
        const act = p.active;
        const isT1NoAtk = _battle.turnIndex === 1;
        const weakBonus = (act && e.active) ? getAttrAffinity(act.skills, e.active.skills).bonusFlat : 0;
        const redBonus = p.redPageActiveThisTurn ? 30 : 0;
        const extraDmg = weakBonus + redBonus;

        const normTotal = act ? act.normalDmg + extraDmg : 0;
        const strongTotal = act ? act.strongDmg + extraDmg : 0;

        const canNormal = Boolean(isActionReady && !isT1NoAtk && act && act.energy >= 1 && e.active);
        const canStrong = Boolean(isActionReady && !isT1NoAtk && act && act.energy >= act.strongCost && e.active);
        const canRetreat = Boolean(isActionReady && act && !p.retreatedThisTurn && p.bench.length > 0 && act.energy >= act.retreatCost);

        cmdCol.innerHTML = `
            <button type="button" id="pk-atk-normal-btn" class="pk-atk-btn" ${canNormal ? '' : 'disabled'}>
                <div class="pk-atk-btn-top">
                    <span>⚔️ ${act ? escapeHtml(act.normalName) : '通常ワザ'}</span>
                    <span>${normTotal}${extraDmg > 0 ? '⬆' : ''}</span>
                </div>
                <div class="pk-atk-btn-sub">${isT1NoAtk ? '先攻1T目攻撃不可' : `必要エネ ⚡1${weakBonus > 0 ? ` ・ 弱点+${weakBonus}` : ''}`}</div>
            </button>
            <button type="button" id="pk-atk-strong-btn" class="pk-atk-btn strong" ${canStrong ? '' : 'disabled'}>
                <div class="pk-atk-btn-top">
                    <span>💥 ${act ? escapeHtml(act.strongName) : '強ワザ'}</span>
                    <span>${strongTotal}${extraDmg > 0 ? '⬆' : ''}</span>
                </div>
                <div class="pk-atk-btn-sub">${isT1NoAtk ? '先攻1T目攻撃不可' : `必要 ⚡${act?.strongCost || 2} ・ ${act?.effectShort || ''}`}</div>
            </button>
            <div class="pk-sub-cmd-row">
                <button type="button" id="pk-retreat-btn" class="pk-sub-cmd-btn retreat" ${canRetreat ? '' : 'disabled'}>
                    🏃 にげる(⚡${act?.retreatCost || 1})
                </button>
                <button type="button" id="pk-pass-btn" class="pk-sub-cmd-btn pass" ${isActionReady ? '' : 'disabled'}>
                    ⏭️ ${isT1NoAtk ? '準備終了' : 'パス'}
                </button>
            </div>
        `;

        document.getElementById('pk-atk-normal-btn')?.addEventListener('click', () => handlePlayerAttack('normal'));
        document.getElementById('pk-atk-strong-btn')?.addEventListener('click', () => handlePlayerAttack('strong'));
        document.getElementById('pk-retreat-btn')?.addEventListener('click', handlePlayerRetreat);
        document.getElementById('pk-pass-btn')?.addEventListener('click', handlePlayerPass);
    }

    // 自ポイント・コンボ・グッズ・SPバー
    const pStars = document.getElementById('pk-player-stars');
    if (pStars) pStars.innerHTML = renderStarsHtml(p.points);
    const comboChip = document.getElementById('pk-combo-chip');
    if (comboChip) comboChip.textContent = `🔥${p.combo}連`;

    const ownedRed = Number(gameState.inventory?.redPages) || 0;
    const ownedBlue = Number(gameState.inventory?.bluePages) || 0;
    const redBtn = document.getElementById('pk-goods-red-btn');
    if (redBtn) {
        const canRed = isActionReady && _battle.turnIndex > 1 && ownedRed >= 1 && !p.redPageUsed;
        redBtn.disabled = !canRed;
        redBtn.className = `pk-util-btn ${canRed ? 'red-ready' : ''}`;
        redBtn.textContent = p.redPageUsed ? '📕済' : (ownedRed >= 1 ? '📕+30' : '📕未所持');
        redBtn.title = (_battle.turnIndex <= 1 && !p.redPageUsed && ownedRed >= 1)
            ? '先攻1ターン目は攻撃できないため使用できません'
            : '';
    }

    const blueBtn = document.getElementById('pk-goods-blue-btn');
    if (blueBtn) {
        const canBlue = isActionReady && ownedBlue >= 1 && !p.bluePageUsed;
        blueBtn.disabled = !canBlue;
        blueBtn.className = `pk-util-btn ${canBlue ? 'blue-ready' : ''} ${p.selectingHealTarget ? 'active-select' : ''}`;
        blueBtn.textContent = p.bluePageUsed ? '📘済' : (p.selectingHealTarget ? '📘選択中' : (ownedBlue >= 1 ? '📘+50' : '📘未所持'));
    }

    const spBtn = document.getElementById('pk-sp-btn');
    if (spBtn) {
        const canSp = isActionReady && _battle.turnIndex > 1 && p.sp >= 1 && Boolean(p.active && e.active);
        spBtn.disabled = !canSp;
        spBtn.className = `pk-util-btn ${canSp ? 'sp-ready' : ''}`;
        spBtn.textContent = `🌟SP ${p.sp}`;
    }

    // 自ベンチ
    const pDeckCnt = document.getElementById('pk-player-deck-cnt');
    if (pDeckCnt) pDeckCnt.textContent = `🃏山札: ${p.deck.length}`;

    const pBenchRow = document.getElementById('pk-player-bench-row');
    if (pBenchRow) {
        pBenchRow.innerHTML = Array.from({ length: POCKET_MAX_BENCH }, (_, i) =>
            renderBenchSlotHtml(p.bench[i] || null, i, 'player', {
                canAttachEnergy: canAttachEn,
                canHeal
            })
        ).join('');

        pBenchRow.querySelectorAll('.pk-bench-card[data-bench-idx]').forEach(el => {
            el.addEventListener('click', () => {
                const idx = parseInt(el.dataset.benchIdx, 10);
                if (!isNaN(idx)) handlePlayerFieldCardTap('bench', idx);
            });
        });
    }

    // 自手札トレイ
    const handCnt = document.getElementById('pk-player-hand-cnt');
    if (handCnt) handCnt.textContent = `${p.hand.length}/${POCKET_MAX_HAND}`;

    const handTray = document.getElementById('pk-player-hand-tray');
    if (handTray) {
        if (p.hand.length === 0) {
            handTray.innerHTML = '<div class="pk-hand-empty">手札はありません</div>';
        } else {
            const canDeploy = isActionReady && p.bench.length < POCKET_MAX_BENCH;
            handTray.innerHTML = p.hand.map((card, idx) => `
                <button type="button" class="pk-hand-card pk-rarity-${card.rarity} ${canDeploy ? 'playable' : 'disabled'}" data-hand-idx="${idx}" ${canDeploy ? '' : 'disabled'}>
                    <div style="display:flex;align-items:center;gap:2px;">
                        ${renderCharaVisualHtml(card.master, 26)}
                        <span class="pk-attr-pill pk-attr-${card.primaryAttr}">${getAttrEmoji(card.primaryAttr)}</span>
                    </div>
                    <div class="pk-hand-name">${escapeHtml(card.name)}</div>
                    <div class="pk-hand-stats">HP${card.maxHp} 技${card.strongDmg}</div>
                </button>
            `).join('');

            handTray.querySelectorAll('button[data-hand-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.handIdx, 10);
                    if (!isNaN(idx)) handlePlayHandCard(idx);
                });
            });
        }
    }
}

function spawnBoardFloatPop(anchorId, text, variant = 'dmg') {
    const host = document.getElementById(anchorId);
    if (!host) return;
    host.style.position = host.style.position || 'relative';
    const pop = document.createElement('div');
    pop.className = `pk-float-pop ${variant === 'heal' ? 'heal' : (variant === 'sp' ? 'sp' : '')}`;
    pop.textContent = text;
    host.appendChild(pop);
    setTimeout(() => pop.remove(), 1100);
}

// ==========================================
// 名前空間エクスポート
// ==========================================

export const PocketEngine = {
    openPocketSetup,
    closePocketSetup,
    initPocketEngine,
    openPocketDeckEditor,
    closePocketDeckEditor,
    savePocketDeck,
    autoBuildPocketDeck,
    buildPocketCard,
    exitPocketBattleToSetup
};
