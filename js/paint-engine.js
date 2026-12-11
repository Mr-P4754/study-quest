// ==========================================
// js/paint-engine.js
// Phase 1: 『ペイント・テリトリー（インク陣取りバトル）』エンジン
// 60秒/90秒 リアルタイム・インク陣取りバトル + 3体切替 + 4属性ブキ + SP + QRフレンド対戦
// ==========================================

import {
    gameState,
    runtimeState,
    saveGame,
    getDefaultPaintState
} from './state.js?v=12.4.0';

import {
    playSE,
    playBGM,
    stopBGM,
    toggleMute,
    getGradeMultiplier,
    getCharaBaseValue,
    parseSkillTypes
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
    getCharaPrimaryAttr,
    getAttrEmoji,
    getAttrAffinity,
    getCharaHeldItemData,
    getShopPermBonus,
    getOwnedCharaEntries,
    renderCharaVisualHtml,
    formatJaNumber,
    ADVENTURE_RARITY_MULT
} from './quiz-adapter.js?v=12.4.0';

import {
    openQrShareModal,
    registerShareHandler,
    packAvatarCode,
    unpackAvatarCode
} from './qr-share-core.js?v=12.4.0';

import {
    openAdventureTutorial,
    maybeShowFirstTimeTutorial,
    startAdventureSpotlightTour,
    maybeRunFirstTimeSpotlight
} from './adventure-tutorial.js?v=12.4.0';

// ==========================================
// 定数・ブキ定義・難易度設定・仮助っ人定義
// ==========================================

const DIFFICULTY_PRESETS = {
    easy: {
        key: 'easy',
        label: '初級',
        duration: 60,
        size: 7,
        aiInterval: 6.5,
        aiCount: 3,
        aiSwitchInterval: 20.0,
        lockMode: 'center',
        diffMult: 1.0,
        enemyName: 'ペイントスライム団',
        enemyTeamAttrs: ['ATK', 'TIME', 'EXP']
    },
    normal: {
        key: 'normal',
        label: '中級',
        duration: 60,
        size: 7,
        aiInterval: 5.0,
        aiCount: 4,
        aiSwitchInterval: 16.0,
        lockMode: 'half',
        diffMult: 1.3,
        enemyName: 'スプラ文房具隊',
        enemyTeamAttrs: ['TIME', 'ATK', 'EXP']
    },
    hard: {
        key: 'hard',
        label: '上級',
        duration: 90,
        size: 9,
        aiInterval: 3.8,
        aiCount: 5,
        aiSwitchInterval: 15.0,
        lockMode: 'all',
        diffMult: 1.6,
        enemyName: 'インクマスターズ',
        enemyTeamAttrs: ['ATK', 'TIME', 'EXP']
    }
};

const WEAPON_META = {
    ATK: {
        emoji: '🔥',
        short: 'ボム',
        name: 'ボム型',
        desc: '周囲3×3をドカンと塗り替え！'
    },
    TIME: {
        emoji: '💧',
        short: 'レーザー',
        name: 'レーザー型',
        desc: '縦・横1列貫通＋制限時間+1.5秒！'
    },
    EXP: {
        emoji: '⚡',
        short: 'スプリ',
        name: 'スプリンクラー型',
        desc: '十字塗り＋3秒毎に自動追加塗り＆XP+15%！'
    },
    ALL: {
        emoji: '✨',
        short: 'スター',
        name: 'スター型',
        desc: '星形9マス塗り＆ロック確実貫通！'
    }
};

// 所持キャラが3体未満の初心者向け仮助っ人プール
const HELPER_CHARAS = [
    {
        id: 'pt_helper_time',
        name: 'すけっと定規',
        rarity: 'N',
        type: 'TIME',
        value: 1.05,
        icon: '📏',
        isHelper: true
    },
    {
        id: 'pt_helper_exp',
        name: 'すけっと消しゴム',
        rarity: 'N',
        type: 'EXP',
        value: 1.05,
        icon: '🧽',
        isHelper: true
    },
    {
        id: 'pt_helper_atk',
        name: 'すけっと赤ペン',
        rarity: 'N',
        type: 'ATK',
        value: 1.05,
        icon: '🖊️',
        isHelper: true
    }
];

const MAX_SP = 3;
const SP_COMBO_STEP = 5;
const LAST_SPURT_SEC = 15.0;
const SPRINKLER_INTERVAL = 3.0;
const SPRINKLER_MAX_TICKS = 2;

// ==========================================
// 内部モジュール状態
// ==========================================

let _initialized = false;
let _domMounted = false;
let _partyObserverAttached = false;

const ptState = {
    // セットアップ設定
    difficulty: 'normal',
    grade: '',
    subject: 'ALL',
    unit: 'ALL',
    friendOpponent: null, // { avatar, msg, team: [{ id, name, rarity, level, skills, primaryAttr, master }], aiInterval, aiCount }

    // 試合ランタイム状態
    phase: 'idle', // 'idle' | 'countdown' | 'playing' | 'judging' | 'result'
    isPaused: false,
    isStarting: false,
    size: 7,
    grid: [], // grid[r][c] = { owner: 0|1|2, locked: boolean, sprinkler: null|{ owner, remaining, timer } }
    cellEls: [], // cellEls[r][c] = HTMLButtonElement

    // チーム状態
    playerTeam: [],
    activeIdx: 0,
    enemyTeam: [],
    enemyActiveIdx: 0,
    enemyName: '',
    isFriendMatch: false,
    diffKey: 'normal',
    diffMult: 1.3,
    lockMode: 'half',

    // タイマー（単一100msティックで一元管理）
    tickId: null,
    judgeRafId: null,
    pendingTimeouts: new Set(),

    countdownLeft: 3.0,
    lastCountdownInt: 4,
    matchDuration: 60,
    matchTimeLeft: 60.0,
    isLastSpurt: false,

    // クイズ状態
    pool: null,
    currentQ: null,
    qMaxTime: 10.0,
    qTimeLeft: 10.0,
    answeringLock: false,
    nextQDelay: 0,

    // 敵AI制御
    aiInterval: 5.0,
    aiTimer: 5.0,
    aiCount: 4,
    aiSwitchInterval: 0,
    aiSwitchTimer: 15.0,

    // 照準・コンボ・SP・持ち物
    pinnedCell: null, // { r, c } | null
    combo: 0,
    maxCombo: 0,
    sp: 0,
    hasInitSp: false,
    hasPinchShield: false,
    pinchShieldUsed: false,

    // 試合統計・補正追跡
    correctCount: 0,
    wrongCount: 0,
    fastCount: 0,
    expWeaponUsed: false,
    studyelXpMultSum: 0,
    studyelXpSamples: 0,
    heldExpBonus: 0
};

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

function ensurePaintState() {
    const def = getDefaultPaintState();
    if (!gameState.paint || typeof gameState.paint !== 'object') {
        gameState.paint = def;
    }
    if (!gameState.paint.wins || typeof gameState.paint.wins !== 'object') {
        gameState.paint.wins = Object.assign({}, def.wins);
    } else {
        gameState.paint.wins = Object.assign({}, def.wins, gameState.paint.wins);
    }
    gameState.paint.bestAreaPct = Number(gameState.paint.bestAreaPct) || 0;
    gameState.paint.currentStreak = Number(gameState.paint.currentStreak) || 0;
    gameState.paint.bestStreak = Number(gameState.paint.bestStreak) || 0;
    gameState.paint.colorTheme = gameState.paint.colorTheme || 'blue_orange';
    return gameState.paint;
}

function scheduleTimeout(fn, ms) {
    const id = setTimeout(() => {
        ptState.pendingTimeouts.delete(id);
        fn();
    }, ms);
    ptState.pendingTimeouts.add(id);
    return id;
}

function clearAllTimers() {
    if (ptState.tickId) {
        clearInterval(ptState.tickId);
        ptState.tickId = null;
    }
    if (ptState.judgeRafId) {
        cancelAnimationFrame(ptState.judgeRafId);
        ptState.judgeRafId = null;
    }
    ptState.pendingTimeouts.forEach(id => clearTimeout(id));
    ptState.pendingTimeouts.clear();
}

function getWeaponInfo(attr) {
    return WEAPON_META[attr] || WEAPON_META.ATK;
}

// ==========================================
// 3体パーティー解決（初心者向け自動補完付き）
// ==========================================

function buildPlayerPartyMemberFromId(charId) {
    const strId = String(charId);
    const master = getCharaMaster(strId);
    const inv = getCharaInv(strId);
    if (!master || !inv) return null;
    const rarity = getCharaRarity(strId, master);
    const skills = getCharaSkillsList(strId, master);
    const primaryAttr = getCharaPrimaryAttr(strId, master);
    const heldItem = getCharaHeldItemData(strId);
    const level = Math.max(1, Number(inv.level) || 1);
    const value = getCharaBaseValue(master, inv, 1.05);
    return {
        id: strId,
        name: master.name || '文房具',
        rarity,
        level,
        value,
        skills,
        primaryAttr,
        master,
        inv,
        heldItem,
        isHelper: false
    };
}

function resolvePlayableTeam() {
    const team = [];
    const usedIds = new Set();

    // 1. 既存の gameState.teamParty から有効な所持キャラを優先採用
    const savedParty = Array.isArray(gameState.teamParty) ? gameState.teamParty : [];
    for (const id of savedParty) {
        if (!id || usedIds.has(String(id))) continue;
        const member = buildPlayerPartyMemberFromId(id);
        if (member) {
            team.push(member);
            usedIds.add(member.id);
        }
        if (team.length >= 3) break;
    }

    // 2. 3体未満なら所持キャラから未選択キャラを自動補完（属性が分散するよう優先）
    if (team.length < 3) {
        const owned = getOwnedCharaEntries().filter(e => !usedIds.has(e.id));
        const usedAttrs = new Set(team.map(m => m.primaryAttr));

        // まずは未所持属性のキャラを優先
        for (const entry of owned) {
            if (team.length >= 3) break;
            if (!usedAttrs.has(entry.primaryAttr)) {
                const member = buildPlayerPartyMemberFromId(entry.id);
                if (member) {
                    team.push(member);
                    usedIds.add(member.id);
                    usedAttrs.add(member.primaryAttr);
                }
            }
        }
        // それでも足りなければ残りの所持キャラから順に補完
        for (const entry of owned) {
            if (team.length >= 3) break;
            if (usedIds.has(entry.id)) continue;
            const member = buildPlayerPartyMemberFromId(entry.id);
            if (member) {
                team.push(member);
                usedIds.add(member.id);
            }
        }
    }

    // 3. 所持キャラ自体が3体未満の初心者向け：仮助っ人を自動補完して即プレイ可能にする
    if (team.length < 3) {
        const usedAttrs = new Set(team.map(m => m.primaryAttr));
        const sortedHelpers = [
            ...HELPER_CHARAS.filter(h => !usedAttrs.has(h.type)),
            ...HELPER_CHARAS.filter(h => usedAttrs.has(h.type))
        ];
        for (const h of sortedHelpers) {
            if (team.length >= 3) break;
            if (usedIds.has(h.id)) continue;
            usedIds.add(h.id);
            team.push({
                id: h.id,
                name: h.name,
                rarity: h.rarity,
                level: 1,
                value: h.value,
                skills: [h.type],
                primaryAttr: h.type,
                master: h,
                inv: null,
                heldItem: null,
                isHelper: true
            });
        }
    }

    return team;
}

// ==========================================
// フレンドQRデータ構築・解析
// ==========================================

function buildMyPaintQrPayload() {
    const team = resolvePlayableTeam();
    const p = team.map(m => {
        const cId = m.isHelper ? '1' : String(m.id);
        const skillsStr = (m.skills || ['ATK']).join(',');
        return [cId, m.rarity || 'N', skillsStr, Number((m.value || 1.05).toFixed(2)), m.level || 1];
    });
    return {
        v: 1,
        p,
        a: packAvatarCode()
    };
}

function parseFriendOpponent(decoded) {
    if (!decoded || !decoded.data) return null;
    const data = decoded.data;
    const rawParty = Array.isArray(data.p) ? data.p : (Array.isArray(data.party) ? data.party : null);
    if (!rawParty || rawParty.length === 0) return null;

    const { avatar, msg } = unpackAvatarCode(data.a || data.avatar);
    const team = rawParty.slice(0, 3).map((entry, idx) => {
        const charId = String(entry[0] || '1');
        const rarity = String(entry[1] || 'N');
        const skillsArr = parseSkillTypes(entry[2] || 'ATK', true);
        const baseVal = Number(entry[3]) || 1.05;
        const lv = Math.max(1, parseInt(entry[4], 10) || 5);
        const master = getCharaMaster(charId);
        let primaryAttr = 'ATK';
        if (skillsArr.includes('ALL') || skillsArr.length >= 3) primaryAttr = 'ALL';
        else if (skillsArr.includes('ATK')) primaryAttr = 'ATK';
        else if (skillsArr.includes('TIME')) primaryAttr = 'TIME';
        else if (skillsArr.includes('EXP')) primaryAttr = 'EXP';

        return {
            id: charId,
            name: master ? `【友】${master.name}` : `【友】ライバル${idx + 1}`,
            rarity,
            level: lv,
            value: baseVal,
            skills: skillsArr,
            primaryAttr,
            master
        };
    });

    while (team.length < 3) {
        const fallbackAttr = ['ATK', 'TIME', 'EXP'][team.length % 3];
        team.push({
            id: '1',
            name: `【友】ライバル${team.length + 1}`,
            rarity: 'N',
            level: 3,
            value: 1.05,
            skills: [fallbackAttr],
            primaryAttr: fallbackAttr,
            master: getCharaMaster('1')
        });
    }

    // 友達チームのレア度・レベルに応じてAIの塗りペース・規模を再現
    const avgRarityMult = team.reduce((s, m) => s + (ADVENTURE_RARITY_MULT[m.rarity] || 1.0), 0) / team.length;
    const avgLv = team.reduce((s, m) => s + (m.level || 1), 0) / team.length;
    const aiInterval = +Math.max(3.4, Math.min(5.6, 5.5 - (avgRarityMult - 1.0) * 1.5 - Math.min(20, avgLv) * 0.03)).toFixed(1);
    const aiCount = (avgRarityMult >= 1.35 || avgLv >= 12) ? 5 : 4;

    return {
        avatar,
        msg: msg || '全力で勝負だ！',
        team,
        aiInterval,
        aiCount
    };
}

function applyFriendOpponent(decoded, notify = true) {
    const parsed = parseFriendOpponent(decoded);
    if (!parsed) {
        showAlert('⚠️ フレンドデータの読み込みに失敗しました。');
        return false;
    }
    ptState.friendOpponent = parsed;
    if (notify) {
        playSE('win');
    }
    if (!document.getElementById('pt-setup-overlay') || document.getElementById('pt-setup-overlay').classList.contains('hidden')) {
        openPaintSetup();
    } else {
        renderSetupFriendBanner();
        renderDifficultyPills();
    }
    return true;
}

// ==========================================
// 遅延DOMマウント（strict `pt-` IDプレフィックス）
// ==========================================

function ensureDomMounted() {
    if (_domMounted) return;
    _domMounted = true;

    const root = document.getElementById('adventure-modes-root') || document.body;

    // 1. セットアップモーダル (#pt-setup-overlay, overlay-z250)
    const setupOverlay = document.createElement('div');
    setupOverlay.id = 'pt-setup-overlay';
    setupOverlay.className = 'overlay overlay-z250 hidden';
    setupOverlay.innerHTML = `
        <div class="modal modal-w450 pt-setup-modal">
            <div class="pt-setup-header">
                <h2 class="pt-setup-title">🎨 ペイントクエスト</h2>
                <div class="pt-setup-header-actions">
                    <button type="button" id="pt-setup-help-btn" class="pt-help-pill">🎓 あそびかた</button>
                    <button type="button" id="pt-setup-close-x" class="modal-close-icon" aria-label="閉じる">✕</button>
                </div>
            </div>

            <div id="pt-setup-stats" class="adv-stat-strip">
                <div>最高面積<br><b id="pt-stat-best-pct">0.0%</b></div>
                <div>連勝<br><b id="pt-stat-streak">0 (最高0)</b></div>
                <div>勝利数<br><b id="pt-stat-wins">0勝</b></div>
            </div>

            <div id="pt-friend-banner" class="pt-friend-banner hidden">
                <div id="pt-friend-avatar" class="pt-friend-avatar-box"></div>
                <div class="pt-friend-info">
                    <div class="pt-friend-title">🤝 フレンド対戦セット中（9×9・90秒）</div>
                    <div id="pt-friend-msg" class="pt-friend-msg"></div>
                    <div id="pt-friend-attrs" class="pt-friend-attrs"></div>
                </div>
                <button type="button" id="pt-friend-clear-btn" class="pt-friend-clear-btn">解除</button>
            </div>

            <div class="pt-section-label">
                <span>👥 出撃チーム（3体交代・ブキ切替）</span>
                <button type="button" id="pt-open-party-btn" class="pt-mini-action-btn">👥 パーティー編成</button>
            </div>
            <div id="pt-team-preview" class="pt-team-preview-grid"></div>
            <div id="pt-helper-note" class="pt-helper-note hidden"></div>

            <div class="pt-section-label">
                <span>🎯 むずかしさ（CPU対戦）</span>
            </div>
            <div id="pt-diff-row" class="adv-pill-row">
                <button type="button" class="adv-pill-btn pt-diff-pill" data-diff="easy">
                    <span>初級</span>
                    <span class="pt-diff-sub">60秒 / 7×7</span>
                </button>
                <button type="button" class="adv-pill-btn pt-diff-pill active" data-diff="normal">
                    <span>中級</span>
                    <span class="pt-diff-sub">60秒 / 7×7</span>
                </button>
                <button type="button" class="adv-pill-btn pt-diff-pill" data-diff="hard">
                    <span>上級</span>
                    <span class="pt-diff-sub">90秒 / 9×9</span>
                </button>
            </div>

            <div class="adv-setup-grid">
                <div class="pt-select-row-2">
                    <div class="adv-form-row">
                        <label for="pt-grade-select">📚 学年</label>
                        <select id="pt-grade-select" class="adv-select"></select>
                    </div>
                    <div class="adv-form-row">
                        <label for="pt-subject-select">📖 教科</label>
                        <select id="pt-subject-select" class="adv-select"></select>
                    </div>
                </div>
                <div class="adv-form-row">
                    <label for="pt-unit-select">📝 単元</label>
                    <select id="pt-unit-select" class="adv-select"></select>
                </div>
            </div>

            <button type="button" id="pt-start-btn" class="pt-start-cta">🎨 バトルスタート！</button>

            <div class="adv-btn-row">
                <button type="button" id="pt-qr-btn" class="menu-btn btn-orange">📷 フレンドQR</button>
                <button type="button" id="pt-setup-close-btn" class="menu-btn btn-gray">閉じる</button>
            </div>
        </div>
    `;
    root.appendChild(setupOverlay);

    // 2. バトルメイン画面 (#pt-screen)
    const screen = document.createElement('div');
    screen.id = 'pt-screen';
    screen.className = 'adv-screen pt-screen hidden';
    screen.innerHTML = `
        <header class="adv-header pt-header">
            <div class="pt-score-side is-player">
                <div class="pt-score-label-row pt-score-blue">
                    <span>● あなた</span>
                    <span id="pt-hdr-player-pct">0.0%</span>
                </div>
                <div class="pt-mini-bar-track">
                    <div id="pt-hdr-bar-blue" class="pt-mini-bar-fill-blue"></div>
                </div>
            </div>

            <div id="pt-match-clock" class="pt-clock-box">60.0</div>

            <div class="pt-score-side is-enemy">
                <div class="pt-score-label-row pt-score-orange">
                    <span id="pt-hdr-enemy-pct">0.0%</span>
                    <span>▲ 相手</span>
                </div>
                <div class="pt-mini-bar-track">
                    <div id="pt-hdr-bar-orange" class="pt-mini-bar-fill-orange"></div>
                </div>
            </div>

            <div class="pt-header-btns">
                <button type="button" id="pt-battle-help-btn" class="adv-icon-btn pt-header-btn" title="遊び方">❓</button>
                <button type="button" id="pt-pause-btn" class="adv-icon-btn pt-header-btn" title="一時停止">⏸</button>
            </div>
        </header>

        <section class="pt-board-zone">
            <div class="pt-status-strip">
                <button type="button" id="pt-pin-status" class="pt-pin-chip">🎯 オート照準（マスをタップで指定）</button>
                <div class="pt-status-right">
                    <span id="pt-enemy-status" class="pt-enemy-chip">敵: 🔥ボム</span>
                    <span id="pt-combo-badge" class="pt-combo-chip hidden">0 COMBO</span>
                </div>
            </div>
            <div id="pt-board-wrap" class="pt-board-wrap">
                <div id="pt-board-grid" class="pt-board-grid" role="grid" aria-label="インク陣取り盤面"></div>
            </div>
        </section>

        <section id="pt-party-bar" class="pt-party-bar">
            <button type="button" class="pt-member-btn" data-slot="0" id="pt-member-0"></button>
            <button type="button" class="pt-member-btn" data-slot="1" id="pt-member-1"></button>
            <button type="button" class="pt-member-btn" data-slot="2" id="pt-member-2"></button>
            <button type="button" id="pt-sp-btn" class="adv-sp-btn pt-sp-btn" disabled>
                <span>💥 メガボム</span>
                <span id="pt-sp-count">SP 0/3</span>
                <div id="pt-sp-pips" class="pt-sp-pips">
                    <span class="pt-sp-pip"></span>
                    <span class="pt-sp-pip"></span>
                    <span class="pt-sp-pip"></span>
                    <span class="pt-sp-pip"></span>
                    <span class="pt-sp-pip"></span>
                </div>
            </button>
        </section>

        <section class="adv-quiz-panel pt-quiz-panel">
            <div class="pt-q-timer-row">
                <div class="adv-timer-track">
                    <div id="pt-q-timer-fill" class="adv-timer-fill"></div>
                </div>
                <div class="pt-q-timer-meta">
                    <span id="pt-q-timer-text">10.0s</span>
                    <span id="pt-speed-tag" class="pt-speed-tag pt-speed-FAST">速答</span>
                </div>
            </div>
            <div id="pt-q-box" class="adv-q-box is-status-center">じゅんび中...</div>
            <div id="pt-choices-grid" class="adv-choices-grid"></div>
        </section>
    `;
    root.appendChild(screen);

    // 3. ポーズオーバーレイ (#pt-pause-overlay, overlay-z300)
    const pauseOverlay = document.createElement('div');
    pauseOverlay.id = 'pt-pause-overlay';
    pauseOverlay.className = 'overlay overlay-z300 hidden';
    pauseOverlay.innerHTML = `
        <div class="modal pt-pause-modal">
            <h3 class="mt-0 mb-5 text-dark">⏸ いちじていし</h3>
            <div id="pt-pause-summary" class="text-xs text-gray mb-10"></div>
            <button type="button" id="pt-pause-resume-btn" class="menu-btn btn-green">▶ バトルにもどる</button>
            <button type="button" id="pt-pause-mute-btn" class="menu-btn btn-navy mt-5">🔇 音量: OFF</button>
            <button type="button" id="pt-pause-help-btn" class="menu-btn btn-orange mt-5">❓ 遊び方を見る</button>
            <button type="button" id="pt-pause-escape-btn" class="menu-btn btn-red mt-10">🏃 撤退する（途中報酬あり）</button>
        </div>
    `;
    root.appendChild(pauseOverlay);

    // 4. ジャッジ＆リザルトオーバーレイ (#pt-result-overlay, overlay-z300)
    const resultOverlay = document.createElement('div');
    resultOverlay.id = 'pt-result-overlay';
    resultOverlay.className = 'overlay overlay-z300 hidden';
    resultOverlay.innerHTML = `
        <div class="modal modal-w450 pt-result-modal">
            <div id="pt-verdict-banner" class="pt-verdict-banner is-judging">⚖️ ジャッジタイム！</div>

            <div class="pt-judge-card">
                <div class="pt-judge-pct-row">
                    <div class="pt-judge-pct-side">
                        <span class="pt-judge-pct-num pt-score-blue" id="pt-res-blue-pct">0.0%</span>
                        <span class="pt-judge-pct-sub" id="pt-res-blue-cells">● あなた: 0マス</span>
                    </div>
                    <div class="pt-judge-pct-side is-enemy">
                        <span class="pt-judge-pct-num pt-score-orange" id="pt-res-orange-pct">0.0%</span>
                        <span class="pt-judge-pct-sub" id="pt-res-orange-cells">▲ 相手: 0マス</span>
                    </div>
                </div>
                <div class="pt-judge-bar-outer">
                    <div id="pt-judge-bar-blue" class="pt-judge-bar-blue">●</div>
                    <div id="pt-judge-bar-orange" class="pt-judge-bar-orange">▲</div>
                    <div class="pt-judge-midline"></div>
                </div>
            </div>

            <div id="pt-friend-result-row" class="pt-friend-result-row hidden"></div>

            <div id="pt-reward-box" class="pt-reward-box hidden">
                <div class="pt-reward-xp-row">
                    <span>✨ かくとくXP</span>
                    <span id="pt-res-xp" class="pt-reward-xp-val">+0 XP</span>
                </div>
                <div id="pt-reward-tags" class="pt-reward-tags"></div>
                <div class="pt-stats-mini-grid">
                    <div>正解数<b id="pt-res-correct">0問</b></div>
                    <div>最大コンボ<b id="pt-res-combo">0</b></div>
                    <div>速答数<b id="pt-res-fast">0回</b></div>
                </div>
            </div>

            <div id="pt-result-actions" class="hidden">
                <button type="button" id="pt-retry-btn" class="pt-start-cta">🔄 もう一回あそぶ！</button>
                <div class="adv-btn-row">
                    <button type="button" id="pt-res-setup-btn" class="menu-btn btn-blue">⚙️ 設定へ</button>
                    <button type="button" id="pt-res-close-btn" class="menu-btn btn-gray">🏠 もどる</button>
                </div>
            </div>
        </div>
    `;
    root.appendChild(resultOverlay);

    bindDomEvents();
    attachPartyFormationObserver();
}

function bindDomEvents() {
    // セットアップ画面イベント
    document.getElementById('pt-setup-help-btn')?.addEventListener('click', () => {
        playSE('count');
        openAdventureTutorial('paint');
    });
    document.getElementById('pt-setup-close-x')?.addEventListener('click', closePaintSetup);
    document.getElementById('pt-setup-close-btn')?.addEventListener('click', closePaintSetup);
    document.getElementById('pt-open-party-btn')?.addEventListener('click', () => {
        playSE('count');
        if (typeof window.openPartyFormation === 'function') {
            window.openPartyFormation();
        }
    });
    document.getElementById('pt-friend-clear-btn')?.addEventListener('click', () => {
        playSE('count');
        clearFriendOpponent();
    });
    document.getElementById('pt-qr-btn')?.addEventListener('click', openPaintQrModal);
    document.getElementById('pt-start-btn')?.addEventListener('click', startPaintMatch);

    // 難易度ピル
    document.querySelectorAll('#pt-diff-row .pt-diff-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            const diff = btn.dataset.diff || 'normal';
            selectDifficulty(diff);
        });
    });

    // 学年・教科・単元セレクト連動
    const gradeEl = document.getElementById('pt-grade-select');
    const subjEl = document.getElementById('pt-subject-select');
    const unitEl = document.getElementById('pt-unit-select');

    gradeEl?.addEventListener('change', async () => {
        ptState.grade = gradeEl.value || '';
        if (ptState.grade) { try { localStorage.setItem('sq_last_adv_grade', ptState.grade); } catch (e) {} }
        await populateSubjectSelect(ptState.grade, subjEl, true);
        ptState.subject = subjEl?.value || 'ALL';
        populateUnitSelect(ptState.grade, ptState.subject, unitEl, true);
        ptState.unit = unitEl?.value || 'ALL';
    });

    subjEl?.addEventListener('change', () => {
        ptState.subject = subjEl.value || 'ALL';
        populateUnitSelect(ptState.grade, ptState.subject, unitEl, true);
        ptState.unit = unitEl?.value || 'ALL';
    });

    unitEl?.addEventListener('change', () => {
        ptState.unit = unitEl.value || 'ALL';
    });

    // バトル画面イベント
    document.getElementById('pt-battle-help-btn')?.addEventListener('click', () => {
        playSE('count');
        const wasPlaying = (ptState.phase === 'playing' || ptState.phase === 'countdown') && !ptState.isPaused;
        if (wasPlaying) {
            ptState.isPaused = true;
            runtimeState.isPaused = true;
        }
        const resumeSilent = () => {
            if (wasPlaying && (ptState.phase === 'playing' || ptState.phase === 'countdown')) {
                ptState.isPaused = false;
                runtimeState.isPaused = false;
            }
        };
        openAdventureTutorial('paint', {
            allowSpotlight: true,
            onSpotlight: () => startAdventureSpotlightTour('paint', { finalLabel: '▶ バトルにもどる', onFinish: resumeSilent }),
            onClose: resumeSilent
        });
    });
    document.getElementById('pt-pause-btn')?.addEventListener('click', () => togglePause());
    document.getElementById('pt-pin-status')?.addEventListener('click', () => {
        if (ptState.pinnedCell) {
            const prev = ptState.pinnedCell;
            ptState.pinnedCell = null;
            renderCellDom(prev.r, prev.c, false);
            playSE('count');
            syncPinUI();
        }
    });

    for (let i = 0; i < 3; i++) {
        document.getElementById(`pt-member-${i}`)?.addEventListener('click', () => swapMember(i));
    }
    document.getElementById('pt-sp-btn')?.addEventListener('click', triggerMegaPaintBomb);

    // ポーズメニューイベント
    document.getElementById('pt-pause-resume-btn')?.addEventListener('click', () => togglePause(false));
    document.getElementById('pt-pause-mute-btn')?.addEventListener('click', () => {
        toggleMute();
        syncPauseMuteBtn();
    });
    document.getElementById('pt-pause-help-btn')?.addEventListener('click', () => {
        playSE('count');
        openAdventureTutorial('paint', {
            allowSpotlight: true,
            onSpotlight: () => {
                document.getElementById('pt-pause-overlay')?.classList.add('hidden');
                startAdventureSpotlightTour('paint', {
                    finalLabel: '✨ OK！',
                    onFinish: () => {
                        if (ptState.isPaused) {
                            document.getElementById('pt-pause-overlay')?.classList.remove('hidden');
                        }
                    }
                });
            }
        });
    });
    document.getElementById('pt-pause-escape-btn')?.addEventListener('click', escapePaintMatch);

    // リザルト画面イベント
    document.getElementById('pt-retry-btn')?.addEventListener('click', retryPaintMatch);
    document.getElementById('pt-res-setup-btn')?.addEventListener('click', () => {
        document.getElementById('pt-result-overlay')?.classList.add('hidden');
        document.getElementById('pt-screen')?.classList.add('hidden');
        openPaintSetup();
    });
    document.getElementById('pt-res-close-btn')?.addEventListener('click', closePaintResultToMenu);

    // リサイズ & タブ非アクティブ時の自動ポーズ
    window.addEventListener('resize', () => {
        if (!document.getElementById('pt-screen')?.classList.contains('hidden')) {
            fitBoardSquareSize();
        }
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && ptState.phase === 'playing' && !ptState.isPaused) {
            togglePause(true);
        }
    });
}

function attachPartyFormationObserver() {
    if (_partyObserverAttached) return;
    const partyOverlay = document.getElementById('party-formation-overlay');
    if (!partyOverlay || typeof MutationObserver === 'undefined') return;
    _partyObserverAttached = true;
    const observer = new MutationObserver(() => {
        const setupOverlay = document.getElementById('pt-setup-overlay');
        if (partyOverlay.classList.contains('hidden') && setupOverlay && !setupOverlay.classList.contains('hidden')) {
            renderSetupPartyPreview();
        }
    });
    observer.observe(partyOverlay, { attributes: true, attributeFilter: ['class'] });
}

// ==========================================
// セットアップ画面レンダリング & 操作
// ==========================================

export async function openPaintSetup() {
    ensureDomMounted();
    teardownMatch();
    closeAllCategoryModals();

    const pState = ensurePaintState();
    const winsTotal = (pState.wins.easy || 0) + (pState.wins.normal || 0) + (pState.wins.hard || 0) + (pState.wins.friend || 0);

    const bestEl = document.getElementById('pt-stat-best-pct');
    const streakEl = document.getElementById('pt-stat-streak');
    const winsEl = document.getElementById('pt-stat-wins');
    if (bestEl) bestEl.textContent = `${pState.bestAreaPct.toFixed(1)}%`;
    if (streakEl) streakEl.textContent = `${pState.currentStreak} (最高${pState.bestStreak})`;
    if (winsEl) winsEl.textContent = `${winsTotal}勝`;

    renderSetupFriendBanner();
    renderSetupPartyPreview();
    renderDifficultyPills();

    document.getElementById('pt-setup-overlay')?.classList.remove('hidden');

    const gradeEl = document.getElementById('pt-grade-select');
    const subjEl = document.getElementById('pt-subject-select');
    const unitEl = document.getElementById('pt-unit-select');
    const initGrade = populateGradeSelect(gradeEl, '');
    ptState.grade = initGrade;
    await populateSubjectSelect(initGrade, subjEl, true);
    ptState.subject = subjEl?.value || 'ALL';
    populateUnitSelect(initGrade, ptState.subject, unitEl, true);
    ptState.unit = unitEl?.value || 'ALL';

    maybeShowFirstTimeTutorial('paint');
}

export function closePaintSetup() {
    document.getElementById('pt-setup-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

function selectDifficulty(diff) {
    if (!DIFFICULTY_PRESETS[diff]) return;
    ptState.difficulty = diff;
    // フレンド対戦セット中にCPU難易度を選んだ場合はCPU戦へ切替
    if (ptState.friendOpponent) {
        ptState.friendOpponent = null;
        renderSetupFriendBanner();
    }
    playSE('count');
    renderDifficultyPills();
}

function clearFriendOpponent() {
    ptState.friendOpponent = null;
    renderSetupFriendBanner();
    renderDifficultyPills();
}

function renderDifficultyPills() {
    const isFriend = Boolean(ptState.friendOpponent);
    document.querySelectorAll('#pt-diff-row .pt-diff-pill').forEach(btn => {
        const active = !isFriend && btn.dataset.diff === ptState.difficulty;
        btn.classList.toggle('active', active);
    });
}

function renderSetupFriendBanner() {
    const banner = document.getElementById('pt-friend-banner');
    if (!banner) return;
    const friend = ptState.friendOpponent;
    if (!friend) {
        banner.classList.add('hidden');
        return;
    }
    banner.classList.remove('hidden');
    const avBox = document.getElementById('pt-friend-avatar');
    const msgEl = document.getElementById('pt-friend-msg');
    const attrsEl = document.getElementById('pt-friend-attrs');
    if (avBox) avBox.innerHTML = generateAvatarSvg(friend.avatar, 44);
    if (msgEl) msgEl.textContent = `「${friend.msg}」`;
    if (attrsEl) {
        const badges = friend.team.map(m => `${getAttrEmoji(m.primaryAttr)}${m.rarity}`).join(' / ');
        attrsEl.textContent = `相手チーム: ${badges}`;
    }
}

function renderSetupPartyPreview() {
    const container = document.getElementById('pt-team-preview');
    const helperNote = document.getElementById('pt-helper-note');
    if (!container) return;

    const team = resolvePlayableTeam();
    const roleLabels = ['前衛', '控え1', '控え2'];
    let hasHelper = false;

    container.innerHTML = team.map((m, idx) => {
        if (m.isHelper) hasHelper = true;
        const w = getWeaponInfo(m.primaryAttr);
        const visual = renderCharaVisualHtml(m.master, 38, 'pt-setup-char-img');
        let heldBadge = '';
        if (m.heldItem?.special === 'INIT_SP_1') {
            heldBadge = '<span class="pt-slot-held-badge">⚡開幕SP+1</span>';
        } else if (m.heldItem?.special === 'PINCH_SHIELD') {
            heldBadge = '<span class="pt-slot-held-badge">🛡️ピンチ救援</span>';
        }
        return `
            <div class="pt-team-slot-card ${idx === 0 ? 'is-lead' : ''} ${m.isHelper ? 'is-helper' : ''}">
                <span class="pt-slot-role-tag">${roleLabels[idx]}${m.isHelper ? '・助っ人' : ''}</span>
                ${visual}
                <div class="pt-slot-name">${escapeHtml(m.name)}</div>
                <span class="pt-slot-weapon pt-attr-${m.primaryAttr}">${w.emoji} ${w.short}</span>
                ${heldBadge}
            </div>
        `;
    }).join('');

    if (helperNote) {
        if (hasHelper) {
            helperNote.classList.remove('hidden');
            helperNote.textContent = '💡 3体未満のため、助っ人キャラが自動で参加します（すぐ遊べます！）';
        } else {
            helperNote.classList.add('hidden');
        }
    }
}

function openPaintQrModal() {
    openQrShareModal({
        mode: 'paint',
        title: '🎨 ペイント対戦 QRシェア',
        subtitle: '自分の3体チームをQRで送ったり、友達のQRを読んで9×9陣取り対決しよう！',
        payloadData: buildMyPaintQrPayload(),
        onScanned: (decoded) => {
            applyFriendOpponent(decoded, true);
        }
    });
}

// ==========================================
// 試合開始・初期化・クリーン終了
// ==========================================

async function startPaintMatch() {
    if (ptState.isStarting) return;

    const gradeEl = document.getElementById('pt-grade-select');
    const subjEl = document.getElementById('pt-subject-select');
    const unitEl = document.getElementById('pt-unit-select');
    const chosenGrade = gradeEl?.value || '';
    if (!chosenGrade) {
        showAlert('もんだいの 学年を 選んでね！');
        gradeEl?.focus();
        return;
    }

    ptState.isStarting = true;

    const startBtn = document.getElementById('pt-start-btn');
    const prevLabel = startBtn ? startBtn.textContent : '🎨 バトルスタート！';
    if (startBtn) {
        startBtn.disabled = true;
        startBtn.textContent = '⏳ 問題を準備中...';
    }

    try {
        ptState.grade = chosenGrade;
        ptState.subject = subjEl?.value || ptState.subject || 'ALL';
        ptState.unit = unitEl?.value || ptState.unit || 'ALL';
        try { localStorage.setItem('sq_last_adv_grade', ptState.grade); } catch (e) {}

        const pool = await loadQuestionPool({
            grade: ptState.grade,
            subject: ptState.subject,
            unit: ptState.unit,
            includeCalc: true
        });

        teardownMatch();
        ptState.pool = pool;

        // チーム＆相手チーム構築
        ptState.playerTeam = resolvePlayableTeam();
        ptState.activeIdx = 0;

        if (ptState.friendOpponent) {
            ptState.isFriendMatch = true;
            ptState.diffKey = 'friend';
            ptState.size = 9;
            ptState.matchDuration = 90;
            ptState.aiInterval = ptState.friendOpponent.aiInterval;
            ptState.aiCount = ptState.friendOpponent.aiCount;
            ptState.aiSwitchInterval = 15.0;
            ptState.lockMode = 'all';
            ptState.diffMult = 1.6;
            ptState.enemyName = 'フレンドチーム';
            ptState.enemyTeam = ptState.friendOpponent.team.map(m => ({ ...m }));
        } else {
            const preset = DIFFICULTY_PRESETS[ptState.difficulty] || DIFFICULTY_PRESETS.normal;
            ptState.isFriendMatch = false;
            ptState.diffKey = preset.key;
            ptState.size = preset.size;
            ptState.matchDuration = preset.duration;
            ptState.aiInterval = preset.aiInterval;
            ptState.aiCount = preset.aiCount;
            ptState.aiSwitchInterval = preset.aiSwitchInterval;
            ptState.lockMode = preset.lockMode;
            ptState.diffMult = preset.diffMult;
            ptState.enemyName = preset.enemyName;
            ptState.enemyTeam = preset.enemyTeamAttrs.map((attr, idx) => ({
                id: `cpu_${idx}`,
                name: `${preset.enemyName} #${idx + 1}`,
                rarity: preset.key === 'hard' ? 'SR' : (preset.key === 'normal' ? 'R' : 'N'),
                level: preset.key === 'hard' ? 15 : (preset.key === 'normal' ? 8 : 3),
                skills: [attr],
                primaryAttr: attr
            }));
        }
        ptState.enemyActiveIdx = 0;

        // 持ち物（HeldItems）特殊効果 & EXP補正チェック
        ptState.hasInitSp = false;
        ptState.hasPinchShield = false;
        ptState.pinchShieldUsed = false;
        ptState.heldExpBonus = 0;
        ptState.playerTeam.forEach((m, idx) => {
            if (!m.heldItem) return;
            if (m.heldItem.special === 'INIT_SP_1') ptState.hasInitSp = true;
            if (m.heldItem.special === 'PINCH_SHIELD') ptState.hasPinchShield = true;
            const weight = idx === 0 ? 1.0 : 0.25;
            const val = Number(m.heldItem.value || 1.0);
            if (val > 1.0 && (m.heldItem.type === 'EXP' || m.heldItem.type === 'ALL')) {
                ptState.heldExpBonus += (val - 1.0) * weight;
            }
        });

        // ランタイム初期化
        ptState.phase = 'countdown';
        ptState.isPaused = false;
        ptState.countdownLeft = 3.0;
        ptState.lastCountdownInt = 4;
        ptState.matchTimeLeft = ptState.matchDuration;
        ptState.isLastSpurt = false;
        ptState.aiTimer = ptState.aiInterval;
        ptState.aiSwitchTimer = ptState.aiSwitchInterval || 15.0;
        ptState.pinnedCell = null;
        ptState.combo = 0;
        ptState.maxCombo = 0;
        ptState.sp = ptState.hasInitSp ? 1 : 0;
        ptState.answeringLock = true;
        ptState.nextQDelay = 0;
        ptState.currentQ = null;
        ptState.correctCount = 0;
        ptState.wrongCount = 0;
        ptState.fastCount = 0;
        ptState.expWeaponUsed = false;
        ptState.studyelXpMultSum = 0;
        ptState.studyelXpSamples = 0;

        // 盤面生成（初期スポーン：左下角1マスを青、右上角1マスを橙にすると陣取り感が最高）
        initBoardGrid(ptState.size);

        // 画面遷移
        document.getElementById('pt-setup-overlay')?.classList.add('hidden');
        document.getElementById('pt-result-overlay')?.classList.add('hidden');
        document.getElementById('pt-pause-overlay')?.classList.add('hidden');
        const screen = document.getElementById('pt-screen');
        if (screen) {
            screen.classList.remove('hidden', 'pt-last-spurt', 'pt-shake');
        }

        buildBoardDom();
        fitBoardSquareSize();
        renderHeaderScores();
        renderPartySwapBar();
        syncEnemyStatusChip();
        syncPinUI();
        syncComboUI();
        syncSpUI();
        updateMatchClockUI();

        const qBox = document.getElementById('pt-q-box');
        const choicesGrid = document.getElementById('pt-choices-grid');
        if (qBox) {
            qBox.classList.add('is-status-center');
            qBox.textContent = ptState.hasInitSp ? '⚡ 持ち物効果発動：開幕SP+1！ まもなくスタート！' : '🎨 インクじゅんび中...';
        }
        if (choicesGrid) {
            choicesGrid.innerHTML = Array.from({ length: 4 }, () =>
                '<button type="button" class="adv-choice-btn" disabled>-</button>'
            ).join('');
        }

        // 初回バトル時のみ実画面スポットライトツアーを実行（カウントダウン開始前に安全待機）
        await maybeRunFirstTimeSpotlight('paint', { finalLabel: '🎨 バトルスタート！' });
        if (ptState.phase !== 'countdown') return;

        // 開始カウントダウン3を表示して単一100msティックを起動
        runtimeState.isGameActive = true;
        runtimeState.isPaused = false;
        showBoardBanner('3', 'is-count');
        playSE('count');
        ptState.lastCountdownInt = 3;

        ptState.tickId = setInterval(onUnifiedTick, 100);
    } catch (err) {
        console.error('[PaintEngine] 開始エラー:', err);
        showAlert('バトルの準備中にエラーが発生しました。もう一度お試しください。');
    } finally {
        ptState.isStarting = false;
        if (startBtn) {
            startBtn.disabled = false;
            startBtn.textContent = prevLabel;
        }
    }
}

function teardownMatch() {
    clearAllTimers();
    stopBGM();
    ptState.phase = 'idle';
    ptState.isPaused = false;
    runtimeState.isGameActive = false;
    runtimeState.isPaused = false;
    document.getElementById('pt-screen')?.classList.remove('pt-last-spurt', 'pt-shake');
    document.getElementById('pt-pause-overlay')?.classList.add('hidden');
}

// ==========================================
// 盤面グリッド生成・描画・サイズ追従
// ==========================================

function initBoardGrid(size) {
    ptState.grid = Array.from({ length: size }, () =>
        Array.from({ length: size }, () => ({
            owner: 0,
            locked: false,
            sprinkler: null
        }))
    );
    // 開始地点（左下をプレイヤー青、右上を相手橙に1マスずつ配置）
    ptState.grid[size - 1][0].owner = 1;
    ptState.grid[0][size - 1].owner = 2;
}

function buildBoardDom() {
    const gridEl = document.getElementById('pt-board-grid');
    if (!gridEl) return;
    const size = ptState.size;
    gridEl.innerHTML = '';
    gridEl.classList.toggle('size-9', size === 9);
    gridEl.style.gridTemplateColumns = `repeat(${size}, minmax(0, 1fr))`;
    gridEl.style.gridTemplateRows = `repeat(${size}, minmax(0, 1fr))`;

    ptState.cellEls = Array.from({ length: size }, () => Array(size).fill(null));
    const frag = document.createDocumentFragment();

    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pt-cell';
            btn.dataset.r = String(r);
            btn.dataset.c = String(c);
            btn.setAttribute('aria-label', `行${r + 1}列${c + 1}`);
            btn.innerHTML = '<span class="pt-cell-mark"></span>';
            btn.addEventListener('click', () => onCellTap(r, c));
            ptState.cellEls[r][c] = btn;
            frag.appendChild(btn);
        }
    }
    gridEl.appendChild(frag);

    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            renderCellDom(r, c, false);
        }
    }
}

function fitBoardSquareSize() {
    const wrap = document.getElementById('pt-board-wrap');
    const gridEl = document.getElementById('pt-board-grid');
    if (!wrap || !gridEl) return;
    const w = wrap.clientWidth || 320;
    const h = wrap.clientHeight || 260;
    const side = Math.max(168, Math.floor(Math.min(w - 4, h - 2, 390)));
    gridEl.style.width = `${side}px`;
    gridEl.style.height = `${side}px`;
}

function renderCellDom(r, c, animateType = false) {
    const btn = ptState.cellEls[r]?.[c];
    const cell = ptState.grid[r]?.[c];
    if (!btn || !cell) return;

    btn.classList.remove('owner-1', 'owner-2', 'is-locked', 'is-pinned', 'splat-pop', 'splat-crack');
    if (cell.owner === 1) btn.classList.add('owner-1');
    else if (cell.owner === 2) btn.classList.add('owner-2');
    if (cell.locked) btn.classList.add('is-locked');

    const isPinned = ptState.pinnedCell && ptState.pinnedCell.r === r && ptState.pinnedCell.c === c;
    if (isPinned) btn.classList.add('is-pinned');

    const mark = cell.owner === 1 ? '●' : (cell.owner === 2 ? '▲' : '');
    let html = `<span class="pt-cell-mark">${mark}</span>`;
    if (cell.locked) {
        html += `<span class="pt-cell-lock">${cell.owner === 2 ? '🔒' : '🛡️'}</span>`;
    }
    if (cell.sprinkler) {
        html += `<span class="pt-cell-sprinkler" title="スプリンクラー残り${cell.sprinkler.remaining}回">💦</span>`;
    }
    if (isPinned) {
        html += `<span class="pt-cell-pin">🎯</span>`;
    }
    btn.innerHTML = html;

    if (animateType === 'pop') {
        void btn.offsetWidth;
        btn.classList.add('splat-pop');
    } else if (animateType === 'crack') {
        void btn.offsetWidth;
        btn.classList.add('splat-crack');
    }
}

function onCellTap(r, c) {
    if (ptState.phase !== 'playing' && ptState.phase !== 'countdown') return;
    if (ptState.isPaused) return;

    const prev = ptState.pinnedCell;
    if (prev && prev.r === r && prev.c === c) {
        ptState.pinnedCell = null;
        renderCellDom(r, c, false);
    } else {
        ptState.pinnedCell = { r, c };
        if (prev) renderCellDom(prev.r, prev.c, false);
        renderCellDom(r, c, false);
    }
    playSE('count');
    syncPinUI();
}

function syncPinUI() {
    const chip = document.getElementById('pt-pin-status');
    if (!chip) return;
    if (ptState.pinnedCell) {
        chip.classList.add('is-pinned');
        chip.textContent = `🎯 ねらい中 (${ptState.pinnedCell.c + 1}, ${ptState.pinnedCell.r + 1}) ✕`;
    } else {
        chip.classList.remove('is-pinned');
        chip.textContent = '🎯 オート照準（マスをタップで指定）';
    }
}

// ==========================================
// 単一100ms統合ティックループ（タイマーリーク0設計）
// ==========================================

function onUnifiedTick() {
    if (ptState.isPaused) return;

    // フェーズ1: 3, 2, 1, GO! カウントダウン
    if (ptState.phase === 'countdown') {
        ptState.countdownLeft = +(ptState.countdownLeft - 0.1).toFixed(2);
        const curInt = Math.ceil(ptState.countdownLeft);
        if (curInt > 0 && curInt < ptState.lastCountdownInt) {
            ptState.lastCountdownInt = curInt;
            showBoardBanner(String(curInt), 'is-count');
            playSE('count');
        }
        if (ptState.countdownLeft <= 0) {
            ptState.phase = 'playing';
            ptState.answeringLock = false;
            showBoardBanner('🎨 GO!!', 'is-mega');
            playSE('start');
            playBGM('teamBattle');
            fitBoardSquareSize();
            loadNextQuestion();
        }
        return;
    }

    if (ptState.phase !== 'playing') return;

    // 1. 試合残り時間カウントダウン
    ptState.matchTimeLeft = Math.max(0, +(ptState.matchTimeLeft - 0.1).toFixed(2));
    updateMatchClockUI();

    // 残り15秒ラストスパート突入チェック
    let triggeredSpurtThisTick = false;
    if (!ptState.isLastSpurt && ptState.matchTimeLeft <= LAST_SPURT_SEC && ptState.matchTimeLeft > 0) {
        triggerLastSpurt();
        triggeredSpurtThisTick = true;
    }

    // 持ち物 PINCH_SHIELD チェック（残り15秒以下で負けている時に1回のみ自動救援）
    if (ptState.hasPinchShield && !ptState.pinchShieldUsed && ptState.matchTimeLeft <= LAST_SPURT_SEC && ptState.matchTimeLeft > 0) {
        const counts = countBoardOwnership();
        if (counts.player < counts.enemy) {
            triggerPinchShieldRescue();
        }
    }

    // タイムアップ判定
    if (ptState.matchTimeLeft <= 0) {
        finishMatchToJudge();
        return;
    }

    // 2. クイズ問題タイマー OR 正誤後の次問題ディレイ
    if (ptState.answeringLock) {
        if (ptState.nextQDelay > 0) {
            ptState.nextQDelay = +(ptState.nextQDelay - 0.1).toFixed(2);
            if (ptState.nextQDelay <= 0) {
                ptState.answeringLock = false;
                loadNextQuestion();
            }
        }
    } else if (ptState.currentQ) {
        ptState.qTimeLeft = Math.max(0, +(ptState.qTimeLeft - 0.1).toFixed(2));
        updateQuestionTimerUI();
        if (ptState.qTimeLeft <= 0) {
            handleQuestionTimeout();
        }
    }

    // 3. 相手AI定期ペイント＆属性切替
    ptState.aiTimer = +(ptState.aiTimer - 0.1).toFixed(2);
    if (ptState.aiTimer <= 0) {
        ptState.aiTimer = ptState.aiInterval;
        executeEnemyAiShot(false);
    }

    if (ptState.aiSwitchInterval > 0 && ptState.enemyTeam.length > 1) {
        ptState.aiSwitchTimer = +(ptState.aiSwitchTimer - 0.1).toFixed(2);
        if (ptState.aiSwitchTimer <= 0) {
            ptState.aiSwitchTimer = ptState.aiSwitchInterval;
            ptState.enemyActiveIdx = (ptState.enemyActiveIdx + 1) % ptState.enemyTeam.length;
            syncEnemyStatusChip(true);
            renderPartySwapBar();
            const curEnemy = getActiveEnemyMember();
            const ew = getWeaponInfo(curEnemy.primaryAttr);
            if (triggeredSpurtThisTick) {
                showBoardBanner(`🔥 LAST 15 SEC! 敵:${ew.emoji}${ew.short}`, 'is-spurt');
            } else {
                showBoardBanner(`🔄 敵ブキ切替！ ${ew.emoji}${ew.short}`, '');
                playSE('count');
            }
        }
    }

    // 4. EXPスプリンクラー自動塗りティック（3秒毎に周囲1マス、最大2回）
    tickSprinklers();
}

function triggerLastSpurt() {
    ptState.isLastSpurt = true;
    document.getElementById('pt-screen')?.classList.add('pt-last-spurt');
    showBoardBanner('🔥 LAST 15 SEC! 範囲+2マス！', 'is-spurt');
    playSE('start');
}

function triggerPinchShieldRescue() {
    ptState.pinchShieldUsed = true;
    const center = pickBestMegaBombCenter();
    const coords = [
        [center.r, center.c],
        [center.r - 1, center.c],
        [center.r + 1, center.c],
        [center.r, center.c - 1],
        [center.r, center.c + 1]
    ].filter(([r, c]) => inBounds(r, c));

    applyPaintCells(coords, 1, { pierceLock: true, lockPainted: true });
    showBoardBanner('🛡️ ピンチ救援！クロスインク！', 'is-mega');
    playSE('start');
}

function tickSprinklers() {
    const size = ptState.size;
    let changed = false;

    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            const cell = ptState.grid[r][c];
            if (!cell.sprinkler) continue;
            cell.sprinkler.timer = +(cell.sprinkler.timer - 0.1).toFixed(2);
            if (cell.sprinkler.timer <= 0) {
                const owner = cell.sprinkler.owner;
                const opp = owner === 1 ? 2 : 1;
                // 周囲8マスから相手マス > 未塗りマス > 自マスの順で1マス追加塗り
                const neighbors = [
                    [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1],
                    [r - 1, c - 1], [r - 1, c + 1], [r + 1, c - 1], [r + 1, c + 1]
                ].filter(([nr, nc]) => inBounds(nr, nc));

                neighbors.sort((a, b) => {
                    const ca = ptState.grid[a[0]][a[1]];
                    const cb = ptState.grid[b[0]][b[1]];
                    const score = (x) => (x.owner === opp ? 3 : (x.owner === 0 ? 2 : 0)) + Math.random() * 0.2;
                    return score(cb) - score(ca);
                });

                if (neighbors.length > 0) {
                    applyPaintCells([neighbors[0]], owner, { pierceLock: false, lockPainted: false, silent: true });
                    changed = true;
                }

                cell.sprinkler.remaining -= 1;
                if (cell.sprinkler.remaining <= 0) {
                    cell.sprinkler = null;
                } else {
                    cell.sprinkler.timer = SPRINKLER_INTERVAL;
                }
                renderCellDom(r, c, false);
            }
        }
    }

    if (changed) {
        renderHeaderScores();
    }
}

// ==========================================
// クイズ出題・解答・時間計算
// ==========================================

function getActivePlayerMember() {
    return ptState.playerTeam[ptState.activeIdx] || ptState.playerTeam[0];
}

function getActiveEnemyMember() {
    return ptState.enemyTeam[ptState.enemyActiveIdx] || ptState.enemyTeam[0];
}

function computeMaxQuestionTime(member) {
    const shopBonus = getShopPermBonus();
    const shopTimeSec = Math.min(5.0, (Number(shopBonus.time) || 0) * 10);
    const hasTimeWeapon = Boolean(
        member && (member.primaryAttr === 'TIME' || member.skills?.includes('TIME') || member.skills?.includes('ALL'))
    );
    const weaponTimeSec = hasTimeWeapon ? 1.5 : 0;
    const studyelTimeBuff = (typeof window !== 'undefined' && typeof window.StudyelEngine?.getTimeBonus === 'function')
        ? Math.min(3.0, Number(window.StudyelEngine.getTimeBonus() || 0))
        : 0;
    return +(10.0 + weaponTimeSec + shopTimeSec + studyelTimeBuff).toFixed(1);
}

function loadNextQuestion() {
    if (ptState.phase !== 'playing') return;
    const q = pickNextQuestion(ptState.pool, true);
    ptState.currentQ = q;
    const member = getActivePlayerMember();
    ptState.qMaxTime = computeMaxQuestionTime(member);
    ptState.qTimeLeft = ptState.qMaxTime;
    ptState.answeringLock = false;

    const qBox = document.getElementById('pt-q-box');
    const choicesGrid = document.getElementById('pt-choices-grid');
    if (qBox) {
        qBox.classList.remove('is-status-center');
        qBox.textContent = q?.q || '問題データがありません';
    }

    if (choicesGrid) {
        choicesGrid.innerHTML = '';
        const shuffled = [...(q?.choices || [])].sort(() => Math.random() - 0.5);
        shuffled.forEach(choiceText => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'adv-choice-btn';
            btn.textContent = String(choiceText);
            btn.addEventListener('click', () => onAnswerClick(btn, choiceText));
            choicesGrid.appendChild(btn);
        });
    }

    updateQuestionTimerUI();
}

function onAnswerClick(clickedBtn, choiceText) {
    if (ptState.phase !== 'playing' || ptState.isPaused || ptState.answeringLock || !ptState.currentQ) return;
    ptState.answeringLock = true;

    const q = ptState.currentQ;
    const correctAnswer = String(q.a ?? '').trim();
    const isCorrect = String(choiceText ?? '').trim() === correctAnswer;

    // ボタン状態ハイライト
    const allBtns = document.querySelectorAll('#pt-choices-grid .adv-choice-btn');
    allBtns.forEach(b => {
        b.disabled = true;
        if (String(b.textContent).trim() === correctAnswer) {
            b.classList.add(isCorrect && b === clickedBtn ? 'correct' : 'hint-answer');
        }
    });
    if (!isCorrect && clickedBtn) {
        clickedBtn.classList.add('wrong');
    }

    // 共通クイズアダプタへ結果記録（全育成フック連携）
    const rec = recordAnswerResult({
        question: q,
        isCorrect,
        timeLeft: ptState.qTimeLeft,
        maxTime: ptState.qMaxTime,
        combo: ptState.combo,
        hooks: {
            revenge: true,
            studyel: true,
            farm: true,
            tycoonBc: true,
            missions: true
        }
    });

    if (rec && Number(rec.studyelXpMult) > 0) {
        ptState.studyelXpMultSum += Number(rec.studyelXpMult);
        ptState.studyelXpSamples += 1;
    }

    if (isCorrect) {
        ptState.correctCount += 1;
        ptState.combo += 1;
        ptState.maxCombo = Math.max(ptState.maxCombo, ptState.combo);
        const rank = rec?.speed?.rank || 'NORMAL';
        if (rank === 'FAST') ptState.fastCount += 1;

        // 5コンボ毎にSP+1（最大3）
        let gainedSp = false;
        if (ptState.combo > 0 && ptState.combo % SP_COMBO_STEP === 0 && ptState.sp < MAX_SP) {
            ptState.sp = Math.min(MAX_SP, ptState.sp + 1);
            gainedSp = true;
        }

        playSE('hit');
        executePlayerInkShot(rank, gainedSp);
        syncComboUI();
        syncSpUI();
        ptState.nextQDelay = 0.5;
    } else {
        ptState.wrongCount += 1;
        ptState.combo = 0;
        syncComboUI();
        syncSpUI();
        playSE('miss');
        triggerScreenShake();
        showBoardBanner('✕ ミス！ 相手カウンター！', 'is-miss');
        executeEnemyAiShot(true);
        ptState.nextQDelay = 0.7;
    }
}

function handleQuestionTimeout() {
    if (ptState.answeringLock || !ptState.currentQ) return;
    ptState.answeringLock = true;
    const q = ptState.currentQ;
    const correctAnswer = String(q.a ?? '').trim();

    document.querySelectorAll('#pt-choices-grid .adv-choice-btn').forEach(b => {
        b.disabled = true;
        if (String(b.textContent).trim() === correctAnswer) {
            b.classList.add('hint-answer');
        }
    });

    recordAnswerResult({
        question: q,
        isCorrect: false,
        timeLeft: 0,
        maxTime: ptState.qMaxTime,
        combo: ptState.combo,
        hooks: {
            revenge: true,
            studyel: true,
            farm: true,
            tycoonBc: true,
            missions: true
        }
    });

    ptState.wrongCount += 1;
    ptState.combo = 0;
    syncComboUI();
    syncSpUI();
    playSE('miss');
    triggerScreenShake();
    showBoardBanner('⏰ 時間切れ！ 相手カウンター！', 'is-miss');
    executeEnemyAiShot(true);
    ptState.nextQDelay = 0.7;
}

// ==========================================
// キャラ交代 & SP「メガペイントボム」
// ==========================================

function swapMember(slotIdx) {
    if (ptState.phase !== 'playing' && ptState.phase !== 'countdown') return;
    if (ptState.isPaused) return;
    if (slotIdx < 0 || slotIdx >= ptState.playerTeam.length || slotIdx === ptState.activeIdx) return;

    const prevRatio = ptState.qMaxTime > 0 ? Math.max(0, Math.min(1, ptState.qTimeLeft / ptState.qMaxTime)) : 1.0;
    ptState.activeIdx = slotIdx;

    const nextMember = getActivePlayerMember();
    ptState.qMaxTime = computeMaxQuestionTime(nextMember);
    if (!ptState.answeringLock && ptState.currentQ) {
        ptState.qTimeLeft = Math.max(0.2, +(ptState.qMaxTime * prevRatio).toFixed(1));
        updateQuestionTimerUI();
    }

    playSE('count');
    renderPartySwapBar();
}

function triggerMegaPaintBomb() {
    if (ptState.phase !== 'playing' || ptState.isPaused || ptState.sp < 1) return;
    ptState.sp -= 1;
    syncSpUI();

    const center = pickBestMegaBombCenter();
    const coords = collectMegaBombCells(center.r, center.c, 15);
    applyPaintCells(coords, 1, { pierceLock: true, lockPainted: true, staggered: true });

    playSE('start');
    triggerScreenShake();
    showBoardBanner(`💥 メガペイントボム！ (${coords.length}マス)`, 'is-mega');
}

function pickBestMegaBombCenter() {
    const size = ptState.size;
    let best = { r: Math.floor(size / 2), c: Math.floor(size / 2), score: -1 };
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            let score = 0;
            for (let dr = -2; dr <= 2; dr++) {
                for (let dc = -2; dc <= 2; dc++) {
                    const nr = r + dr;
                    const nc = c + dc;
                    if (!inBounds(nr, nc)) continue;
                    const dist = Math.abs(dr) + Math.abs(dc);
                    if (dist > 3) continue;
                    const cell = ptState.grid[nr][nc];
                    if (cell.owner === 2) score += cell.sprinkler ? 8 : (cell.locked ? 5 : 4);
                    else if (cell.owner === 0) score += 1.5;
                }
            }
            score += Math.random() * 0.25;
            if (score > best.score) best = { r, c, score };
        }
    }
    return best;
}

function collectMegaBombCells(cr, cc, limit = 15) {
    const size = ptState.size;
    const candidates = [];
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            const dist = Math.hypot(r - cr, c - cc);
            const cell = ptState.grid[r][c];
            // 相手マスと未塗りマスを優先的に最大15マスまで選択
            const priority = (cell.owner === 2 ? 0 : (cell.owner === 0 ? 1.2 : 4.0)) + dist;
            candidates.push({ r, c, priority, owner: cell.owner });
        }
    }
    candidates.sort((a, b) => a.priority - b.priority);
    const chosen = candidates.slice(0, Math.min(limit, size * size));
    return chosen.map(x => [x.r, x.c]);
}

// ==========================================
// 4属性ブキ塗りパターン＆オート照準アルゴリズム
// ==========================================

function inBounds(r, c) {
    return r >= 0 && r < ptState.size && c >= 0 && c < ptState.size;
}

function getWeaponPatternCoords(attr, speedRank, tr, tc, owner, bonusCells = 0) {
    const size = ptState.size;
    const opp = owner === 1 ? 2 : 1;
    let coords = [];

    if (attr === 'ATK') {
        // 🔥 ボム型：FAST 3x3(9), NORMAL 十字(5), SLOW 3マス
        const offsetsFast = [
            [0, 0], [-1, 0], [1, 0], [0, -1], [0, 1],
            [-1, -1], [-1, 1], [1, -1], [1, 1]
        ];
        const offsetsNormal = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
        const offsetsSlow = [[0, 0], [0, 1], [1, 0]];
        const base = speedRank === 'FAST' ? offsetsFast : (speedRank === 'NORMAL' ? offsetsNormal : offsetsSlow);
        coords = base.map(([dr, dc]) => [tr + dr, tc + dc]).filter(([r, c]) => inBounds(r, c));
    } else if (attr === 'TIME') {
        // 💧 レーザー型：縦または横1列貫通（未塗り・相手マスが多い方向を自動選択）
        const rowScore = scoreLine(tr, -1, owner);
        const colScore = scoreLine(-1, tc, owner);
        const horizontal = rowScore >= colScore;
        const maxLen = speedRank === 'FAST' ? size : (speedRank === 'NORMAL' ? 5 : 3);
        const half = Math.floor(maxLen / 2);

        if (horizontal) {
            let startC = Math.max(0, Math.min(size - maxLen, tc - half));
            for (let c = startC; c < Math.min(size, startC + maxLen); c++) {
                coords.push([tr, c]);
            }
        } else {
            let startR = Math.max(0, Math.min(size - maxLen, tr - half));
            for (let r = startR; r < Math.min(size, startR + maxLen); r++) {
                coords.push([r, tc]);
            }
        }
    } else if (attr === 'EXP') {
        // ⚡ スプリンクラー型：十字ベース（FAST 7, NORMAL 5, SLOW 3）＋中心スプリンクラー設置
        const offsetsFast = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0]];
        const offsetsNormal = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
        const offsetsSlow = [[0, 0], [-1, 0], [0, 1]];
        const base = speedRank === 'FAST' ? offsetsFast : (speedRank === 'NORMAL' ? offsetsNormal : offsetsSlow);
        coords = base.map(([dr, dc]) => [tr + dr, tc + dc]).filter(([r, c]) => inBounds(r, c));
    } else {
        // ✨ ALL（スター型）：斜め＋十字の星形9マス塗り
        const offsetsFast = [
            [0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1],
            [-1, 0], [1, 0], [0, -1], [0, 1]
        ];
        const offsetsNormal = [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]];
        const offsetsSlow = [[0, 0], [-1, -1], [1, 1]];
        const base = speedRank === 'FAST' ? offsetsFast : (speedRank === 'NORMAL' ? offsetsNormal : offsetsSlow);
        coords = base.map(([dr, dc]) => [tr + dr, tc + dc]).filter(([r, c]) => inBounds(r, c));
    }

    // ボーナス拡張マス（属性有利 +1 / ラスト15秒 +2）を周囲の有効マスから追加
    if (bonusCells > 0) {
        const keySet = new Set(coords.map(([r, c]) => `${r},${c}`));
        const ring = [];
        for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
                const nr = tr + dr;
                const nc = tc + dc;
                const k = `${nr},${nc}`;
                if (!inBounds(nr, nc) || keySet.has(k)) continue;
                const cell = ptState.grid[nr][nc];
                const dist = Math.abs(dr) + Math.abs(dc);
                const val = (cell.owner === opp ? 5 : (cell.owner === 0 ? 3 : 0.5)) - dist * 0.4 + Math.random() * 0.15;
                ring.push({ r: nr, c: nc, val });
            }
        }
        ring.sort((a, b) => b.val - a.val);
        for (let i = 0; i < Math.min(bonusCells, ring.length); i++) {
            coords.push([ring[i].r, ring[i].c]);
        }
    }

    return coords;
}

function scoreLine(fixedR, fixedC, owner) {
    const size = ptState.size;
    const opp = owner === 1 ? 2 : 1;
    let score = 0;
    for (let i = 0; i < size; i++) {
        const r = fixedR >= 0 ? fixedR : i;
        const c = fixedC >= 0 ? fixedC : i;
        const cell = ptState.grid[r][c];
        if (cell.owner === opp) score += cell.sprinkler ? 6 : 3;
        else if (cell.owner === 0) score += 2;
        else score += 0.15;
    }
    return score;
}

function pickAutoAimCenter(attr, speedRank, owner, bonusCells) {
    const size = ptState.size;
    const opp = owner === 1 ? 2 : 1;
    let best = { r: Math.floor(size / 2), c: Math.floor(size / 2), score: -999 };

    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            const coords = getWeaponPatternCoords(attr, speedRank, r, c, owner, 0);
            let score = 0;
            for (const [nr, nc] of coords) {
                const cell = ptState.grid[nr][nc];
                if (cell.owner === opp) score += cell.sprinkler ? 6.5 : 3.2;
                else if (cell.owner === 0) score += 2.2;
                else score += 0.15;
            }
            score += Math.random() * 0.35;
            if (score > best.score) {
                best = { r, c, score };
            }
        }
    }
    return { r: best.r, c: best.c };
}

function executePlayerInkShot(speedRank, gainedSp) {
    const member = getActivePlayerMember();
    const enemy = getActiveEnemyMember();
    const attr = member.primaryAttr;
    const affinity = getAttrAffinity(member.skills, enemy.skills);

    const isAdvantage = affinity.status === 'adv';
    const isAllStar = attr === 'ALL';
    const pierceLock = isAdvantage || isAllStar;
    const bonusCells = (isAdvantage ? 1 : 0) + (ptState.isLastSpurt ? 2 : 0);

    // ターゲット決定（ピン指定優先、なければスマートオート照準）
    const target = ptState.pinnedCell
        ? { r: ptState.pinnedCell.r, c: ptState.pinnedCell.c }
        : pickAutoAimCenter(attr, speedRank, 1, bonusCells);

    const coords = getWeaponPatternCoords(attr, speedRank, target.r, target.c, 1, bonusCells);

    // ATK（ボム型）は上書き性能が高く、通常相性でも中心マスはロックを一発破壊
    const paintedCount = applyPaintCells(coords, 1, {
        pierceLock,
        atkCenterPierce: attr === 'ATK' && affinity.status !== 'dis',
        centerCoord: [target.r, target.c],
        lockPainted: false
    });

    // EXPスプリンクラー設置＆XP+15%フラグ
    if (attr === 'EXP' || member.skills?.includes('EXP')) {
        ptState.expWeaponUsed = true;
    }
    if (attr === 'EXP' && inBounds(target.r, target.c)) {
        const centerCell = ptState.grid[target.r][target.c];
        if (centerCell.owner === 1) {
            centerCell.sprinkler = {
                owner: 1,
                remaining: SPRINKLER_MAX_TICKS,
                timer: SPRINKLER_INTERVAL
            };
            renderCellDom(target.r, target.c, false);
        }
    }

    // ピン指定セルが青になったら自動でオート照準へ戻す（連続タップの手間を省く）
    if (ptState.pinnedCell) {
        const pCell = ptState.grid[ptState.pinnedCell.r]?.[ptState.pinnedCell.c];
        if (pCell && pCell.owner === 1) {
            const old = ptState.pinnedCell;
            ptState.pinnedCell = null;
            renderCellDom(old.r, old.c, false);
            syncPinUI();
        }
    }

    const shotLabel = speedRank === 'FAST'
        ? '🎨 グレートショット！'
        : (speedRank === 'NORMAL' ? '💧 ナイスショット！' : '🖌️ ミニショット');
    const extraTag = gainedSp ? ' ⚡SP+1!' : (isAdvantage ? ' 🔥有利貫通!' : '');
    showBoardBanner(`${shotLabel} +${paintedCount}${extraTag}`, gainedSp ? 'is-mega' : '');
}

function executeEnemyAiShot(isCounter = false) {
    if (ptState.phase !== 'playing') return;
    const enemy = getActiveEnemyMember();
    const player = getActivePlayerMember();
    const enemyAttr = enemy.primaryAttr;
    const enemyAffinity = getAttrAffinity(enemy.skills, player.skills);
    const enemyPierce = enemyAffinity.status === 'adv' || enemyAttr === 'ALL';

    const count = isCounter ? 3 : (ptState.aiCount + (ptState.isLastSpurt ? 2 : 0));
    const speedProxy = count >= 6 ? 'FAST' : (count >= 4 ? 'NORMAL' : 'SLOW');
    const target = pickAutoAimCenter(enemyAttr, speedProxy, 2, 0);

    let coords = getWeaponPatternCoords(enemyAttr, speedProxy, target.r, target.c, 2, 0);
    // 難易度規定マス数に揃える
    if (coords.length > count) {
        coords = coords.slice(0, count);
    } else if (coords.length < count) {
        coords = getWeaponPatternCoords(enemyAttr, speedProxy, target.r, target.c, 2, count - coords.length);
        if (coords.length > count) coords = coords.slice(0, count);
    }

    applyPaintCells(coords, 2, {
        pierceLock: enemyPierce,
        lockMode: ptState.lockMode,
        centerCoord: [target.r, target.c]
    });

    // 上級・フレンド対戦で相手がEXP属性なら敵スプリンクラー設置（ピン指定で破壊できる戦略要素！）
    if (!isCounter && enemyAttr === 'EXP' && (ptState.diffKey === 'hard' || ptState.isFriendMatch)) {
        const cCell = ptState.grid[target.r]?.[target.c];
        if (cCell && cCell.owner === 2 && !cCell.sprinkler) {
            cCell.sprinkler = {
                owner: 2,
                remaining: SPRINKLER_MAX_TICKS,
                timer: SPRINKLER_INTERVAL
            };
            renderCellDom(target.r, target.c, false);
        }
    }
}

function applyPaintCells(coords, owner, opts = {}) {
    const opp = owner === 1 ? 2 : 1;
    let painted = 0;

    coords.forEach(([r, c], idx) => {
        if (!inBounds(r, c)) return;
        const cell = ptState.grid[r][c];
        const isCenter = opts.centerCoord && opts.centerCoord[0] === r && opts.centerCoord[1] === c;
        const canPierce = Boolean(opts.pierceLock) || (Boolean(opts.atkCenterPierce) && isCenter);

        let anim = 'pop';
        if (cell.owner === opp && cell.locked && !canPierce) {
            // ロックされた相手マスは1発目でロック解除（2発目で上書き）
            cell.locked = false;
            anim = 'crack';
        } else {
            // 自マスを再塗りすると保護ロック付与（プレイヤー側）
            const alreadyMine = cell.owner === owner;
            // 相手スプリンクラーを上書きしたら破壊！
            if (cell.sprinkler && cell.sprinkler.owner !== owner) {
                cell.sprinkler = null;
            }
            cell.owner = owner;

            if (owner === 1) {
                cell.locked = Boolean(opts.lockPainted) || alreadyMine;
            } else {
                if (opts.lockMode === 'all') cell.locked = true;
                else if (opts.lockMode === 'half') cell.locked = isCenter || (idx % 2 === 0);
                else if (opts.lockMode === 'center') cell.locked = isCenter || alreadyMine;
                else cell.locked = alreadyMine;
            }
            painted += 1;
        }

        if (opts.staggered && idx > 0) {
            scheduleTimeout(() => renderCellDom(r, c, anim), Math.min(260, idx * 18));
        } else {
            renderCellDom(r, c, anim);
        }
    });

    if (!opts.silent) {
        renderHeaderScores();
    }
    return painted;
}

function countBoardOwnership() {
    const size = ptState.size;
    const total = size * size;
    let player = 0;
    let enemy = 0;
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            const o = ptState.grid[r][c].owner;
            if (o === 1) player++;
            else if (o === 2) enemy++;
        }
    }
    return {
        total,
        player,
        enemy,
        playerPct: total > 0 ? (player / total) * 100 : 0,
        enemyPct: total > 0 ? (enemy / total) * 100 : 0
    };
}

// ==========================================
// バトルUI同期ヘルパー
// ==========================================

function renderHeaderScores() {
    const { playerPct, enemyPct } = countBoardOwnership();
    const pText = document.getElementById('pt-hdr-player-pct');
    const eText = document.getElementById('pt-hdr-enemy-pct');
    const pBar = document.getElementById('pt-hdr-bar-blue');
    const eBar = document.getElementById('pt-hdr-bar-orange');
    if (pText) pText.textContent = `${playerPct.toFixed(1)}%`;
    if (eText) eText.textContent = `${enemyPct.toFixed(1)}%`;
    if (pBar) pBar.style.width = `${Math.min(100, playerPct).toFixed(1)}%`;
    if (eBar) eBar.style.width = `${Math.min(100, enemyPct).toFixed(1)}%`;
}

function updateMatchClockUI() {
    const clock = document.getElementById('pt-match-clock');
    if (!clock) return;
    clock.textContent = ptState.matchTimeLeft.toFixed(1);
    clock.classList.toggle('is-danger', ptState.matchTimeLeft <= LAST_SPURT_SEC);
}

function updateQuestionTimerUI() {
    const fill = document.getElementById('pt-q-timer-fill');
    const text = document.getElementById('pt-q-timer-text');
    const tag = document.getElementById('pt-speed-tag');
    const ratio = ptState.qMaxTime > 0 ? Math.max(0, Math.min(1, ptState.qTimeLeft / ptState.qMaxTime)) : 0;

    if (fill) {
        fill.style.width = `${(ratio * 100).toFixed(1)}%`;
        fill.classList.toggle('danger', ratio < 0.35);
    }
    if (text) text.textContent = `${ptState.qTimeLeft.toFixed(1)}s`;
    if (tag) {
        let rank = 'SLOW';
        let label = '慎重';
        if (ratio >= 0.70) { rank = 'FAST'; label = '速答'; }
        else if (ratio >= 0.35) { rank = 'NORMAL'; label = '通常'; }
        tag.className = `pt-speed-tag pt-speed-${rank}`;
        tag.textContent = label;
    }
}

function renderPartySwapBar() {
    const enemy = getActiveEnemyMember();
    ptState.playerTeam.forEach((m, idx) => {
        const btn = document.getElementById(`pt-member-${idx}`);
        if (!btn) return;
        btn.classList.toggle('is-active', idx === ptState.activeIdx);
        const w = getWeaponInfo(m.primaryAttr);
        const aff = getAttrAffinity(m.skills, enemy.skills);
        const affClass = aff.status === 'adv' ? 'pt-aff-adv' : (aff.status === 'dis' ? 'pt-aff-dis' : 'pt-aff-neutral');
        const affLabel = aff.status === 'adv' ? '有利+1' : (aff.status === 'dis' ? '不利' : '等倍');
        const thumb = renderCharaVisualHtml(m.master, 30, 'pt-swap-thumb-img');

        btn.innerHTML = `
            <div class="pt-member-thumb">${thumb}</div>
            <div class="pt-member-meta">
                <span class="pt-member-weapon">${w.emoji}${w.short}</span>
                <span class="pt-member-affinity ${affClass}">${affLabel}</span>
            </div>
        `;
    });
}

function syncEnemyStatusChip(animate = false) {
    const chip = document.getElementById('pt-enemy-status');
    if (!chip) return;
    const enemy = getActiveEnemyMember();
    const w = getWeaponInfo(enemy.primaryAttr);
    const prefix = ptState.isFriendMatch ? '友' : '敵';
    chip.textContent = `${prefix}: ${w.emoji}${w.short}`;
    chip.classList.remove('is-switched');
    if (animate) {
        void chip.offsetWidth;
        chip.classList.add('is-switched');
    }
}

function syncComboUI() {
    const badge = document.getElementById('pt-combo-badge');
    if (!badge) return;
    if (ptState.combo >= 2) {
        badge.classList.remove('hidden');
        badge.textContent = `🔥 ${ptState.combo} COMBO`;
    } else {
        badge.classList.add('hidden');
    }
}

function syncSpUI() {
    const btn = document.getElementById('pt-sp-btn');
    const countEl = document.getElementById('pt-sp-count');
    const pipsEl = document.getElementById('pt-sp-pips');
    if (countEl) countEl.textContent = `SP ${ptState.sp}/${MAX_SP}`;
    if (btn) {
        const ready = ptState.sp >= 1;
        btn.disabled = !ready;
        btn.classList.toggle('ready', ready);
    }
    if (pipsEl) {
        const progress = ptState.sp >= MAX_SP ? SP_COMBO_STEP : (ptState.combo % SP_COMBO_STEP);
        const pips = pipsEl.querySelectorAll('.pt-sp-pip');
        pips.forEach((p, idx) => {
            p.classList.toggle('filled', idx < progress);
        });
    }
}

function showBoardBanner(text, extraClass = '') {
    const wrap = document.getElementById('pt-board-wrap');
    if (!wrap) return;
    // 既存のカウント/バナーが重なりすぎないよう古いものを整理
    wrap.querySelectorAll('.pt-board-banner').forEach(el => el.remove());
    const div = document.createElement('div');
    div.className = `pt-board-banner ${extraClass}`.trim();
    div.textContent = text;
    wrap.appendChild(div);
    scheduleTimeout(() => div.remove(), 1050);
}

function triggerScreenShake() {
    const screen = document.getElementById('pt-screen');
    if (!screen) return;
    screen.classList.remove('pt-shake');
    void screen.offsetWidth;
    screen.classList.add('pt-shake');
    scheduleTimeout(() => screen.classList.remove('pt-shake'), 380);
}

// ==========================================
// ポーズ・復帰・撤退（途中報酬保証付き）
// ==========================================

function syncPauseMuteBtn() {
    const btn = document.getElementById('pt-pause-mute-btn');
    if (!btn) return;
    btn.textContent = runtimeState.isMuted ? '🔇 音量: OFF' : '🔊 音量: ON';
}

function togglePause(forceState = null) {
    if (ptState.phase !== 'playing' && ptState.phase !== 'countdown') return;
    const nextPaused = typeof forceState === 'boolean' ? forceState : !ptState.isPaused;
    ptState.isPaused = nextPaused;
    runtimeState.isPaused = nextPaused;

    const overlay = document.getElementById('pt-pause-overlay');
    if (overlay) overlay.classList.toggle('hidden', !nextPaused);

    if (nextPaused) {
        syncPauseMuteBtn();
        const counts = countBoardOwnership();
        const summary = document.getElementById('pt-pause-summary');
        if (summary) {
            summary.textContent = `のこり ${ptState.matchTimeLeft.toFixed(1)}秒 ｜ 青 ${counts.playerPct.toFixed(1)}% vs 橙 ${counts.enemyPct.toFixed(1)}% ｜ 正解 ${ptState.correctCount}問`;
        }
    }
}

async function escapePaintMatch() {
    const ok = await showConfirm('バトルから撤退しますか？\n（ここまでの正解数に応じた途中XPはもらえます！）');
    if (!ok) return;

    const counts = countBoardOwnership();
    const gradeMult = getGradeMultiplier(ptState.grade);
    const partialXp = ptState.correctCount > 0
        ? Math.floor((ptState.correctCount * 80 + counts.playerPct * 12) * gradeMult)
        : 0;

    teardownMatch();
    document.getElementById('pt-screen')?.classList.add('hidden');

    if (partialXp > 0) {
        finalizeAdventurePlay({ earnedXp: partialXp, isWin: false, redPages: 0, bluePages: 0 });
        await showAlert(`🏃 撤退しました！\n途中がんばりボーナス: +${formatJaNumber(partialXp)} XP を獲得しました！`);
    }
    openPaintSetup();
}

// ==========================================
// ジャッジ演出（2.0秒スプラ風）＆報酬計算・保存
// ==========================================

function finishMatchToJudge() {
    if (ptState.phase === 'judging' || ptState.phase === 'result') return;
    ptState.phase = 'judging';
    ptState.answeringLock = true;
    clearAllTimers();
    stopBGM();
    runtimeState.isGameActive = false;
    runtimeState.isPaused = false;
    document.getElementById('pt-screen')?.classList.remove('pt-last-spurt');

    // スタガード演出途中のセルも含めて最終盤面DOMを即時同期
    for (let r = 0; r < ptState.size; r++) {
        for (let c = 0; c < ptState.size; c++) {
            renderCellDom(r, c, false);
        }
    }
    renderHeaderScores();

    showBoardBanner('⏱️ TIME UP!!', 'is-spurt');
    playSE('count');

    const counts = countBoardOwnership();
    const isWin = counts.player > counts.enemy;
    const isDraw = counts.player === counts.enemy;
    const reward = computeAndSaveRewards(counts, isWin, isDraw);

    scheduleTimeout(() => {
        openJudgeResultOverlay(counts, isWin, isDraw, reward);
    }, 550);
}

function computeAndSaveRewards(counts, isWin, isDraw) {
    const pState = ensurePaintState();
    const shopBonus = getShopPermBonus();
    const gradeMult = getGradeMultiplier(ptState.grade);
    const equipExpMult = 1.0 + Math.min(2.0, Number(shopBonus.exp) || 0) + (ptState.expWeaponUsed ? 0.15 : 0) + ptState.heldExpBonus;
    const studyelXpMult = ptState.studyelXpSamples > 0
        ? (ptState.studyelXpMultSum / ptState.studyelXpSamples)
        : ((typeof window !== 'undefined' && typeof window.StudyelEngine?.getXpMultiplier === 'function')
            ? Number(window.StudyelEngine.getXpMultiplier(ptState.subject === 'ALL' ? '' : ptState.subject) || 1.0)
            : 1.0);

    const winBaseXp = (1500 + counts.playerPct * 25) * ptState.diffMult * gradeMult * equipExpMult * studyelXpMult;

    let earnedXp = 0;
    let redPages = 0;
    let bluePages = 0;

    if (isWin) {
        earnedXp = Math.floor(winBaseXp);
        pState.wins[ptState.diffKey] = (Number(pState.wins[ptState.diffKey]) || 0) + 1;
        pState.currentStreak += 1;
        pState.bestStreak = Math.max(pState.bestStreak, pState.currentStreak);

        // 3連勝以上で強化ページ追加ドロップ（2〜4個）
        if (pState.currentStreak >= 3) {
            const totalBonusPages = Math.min(4, 2 + Math.floor((pState.currentStreak - 3) / 2));
            redPages = Math.ceil(totalBonusPages / 2);
            bluePages = Math.floor(totalBonusPages / 2);
        }
    } else if (isDraw) {
        // 完全同率は勝利時の70%支給＆連勝維持（ただし1問以上正解必須）
        earnedXp = ptState.correctCount > 0 ? Math.floor(winBaseXp * 0.70) : 0;
    } else {
        // 敗北時：1問以上正解していれば勝利時の50%〜65%（自色面積%に比例）を支給、0問正解の完全放置は0 XP
        const loseRatio = 0.50 + Math.min(0.15, (counts.playerPct / 100) * 0.30);
        earnedXp = ptState.correctCount > 0 ? Math.floor(winBaseXp * loseRatio) : 0;
        pState.currentStreak = 0;
    }

    const roundedPct = Number(counts.playerPct.toFixed(1));
    const isNewRecord = roundedPct > pState.bestAreaPct;
    if (isNewRecord) {
        pState.bestAreaPct = roundedPct;
    }

    finalizeAdventurePlay({
        earnedXp,
        isWin,
        redPages,
        bluePages
    });
    saveGame();

    return {
        earnedXp,
        redPages,
        bluePages,
        isNewRecord,
        streak: pState.currentStreak,
        expWeaponBonus: ptState.expWeaponUsed
    };
}

function openJudgeResultOverlay(counts, isWin, isDraw, reward) {
    const overlay = document.getElementById('pt-result-overlay');
    if (!overlay) return;

    const verdictEl = document.getElementById('pt-verdict-banner');
    const bluePctEl = document.getElementById('pt-res-blue-pct');
    const orangePctEl = document.getElementById('pt-res-orange-pct');
    const blueCellsEl = document.getElementById('pt-res-blue-cells');
    const orangeCellsEl = document.getElementById('pt-res-orange-cells');
    const barBlue = document.getElementById('pt-judge-bar-blue');
    const barOrange = document.getElementById('pt-judge-bar-orange');
    const rewardBox = document.getElementById('pt-reward-box');
    const actionsBox = document.getElementById('pt-result-actions');
    const friendRow = document.getElementById('pt-friend-result-row');

    if (verdictEl) {
        verdictEl.className = 'pt-verdict-banner is-judging';
        verdictEl.textContent = '⚖️ ジャッジタイム！';
    }
    if (bluePctEl) bluePctEl.textContent = '0.0%';
    if (orangePctEl) orangePctEl.textContent = '0.0%';
    if (blueCellsEl) blueCellsEl.textContent = '● あなた: 0マス';
    if (orangeCellsEl) orangeCellsEl.textContent = '▲ 相手: 0マス';
    if (barBlue) barBlue.style.width = '0%';
    if (barOrange) barOrange.style.width = '0%';
    if (rewardBox) rewardBox.classList.add('hidden');
    if (actionsBox) actionsBox.classList.add('hidden');
    if (friendRow) friendRow.classList.add('hidden');

    overlay.classList.remove('hidden');

    // 2.0秒間のスプラ風アニメーションジャッジ演出
    const durationMs = 2000;
    const startTs = performance.now();
    const drumMarks = [300, 700, 1100, 1500];
    let drumIdx = 0;

    const animateJudge = (now) => {
        const elapsed = now - startTs;
        const t = Math.min(1, elapsed / durationMs);
        // easeOutCubic
        const eased = 1 - Math.pow(1 - t, 3);

        while (drumIdx < drumMarks.length && elapsed >= drumMarks[drumIdx]) {
            playSE('count');
            drumIdx++;
        }

        const curBluePct = counts.playerPct * eased;
        const curOrangePct = counts.enemyPct * eased;
        const curBlueCells = Math.round(counts.player * eased);
        const curOrangeCells = Math.round(counts.enemy * eased);

        if (bluePctEl) bluePctEl.textContent = `${curBluePct.toFixed(1)}%`;
        if (orangePctEl) orangePctEl.textContent = `${curOrangePct.toFixed(1)}%`;
        if (blueCellsEl) blueCellsEl.textContent = `● あなた: ${curBlueCells}マス`;
        if (orangeCellsEl) orangeCellsEl.textContent = `▲ 相手: ${curOrangeCells}マス`;
        if (barBlue) barBlue.style.width = `${curBluePct.toFixed(1)}%`;
        if (barOrange) barOrange.style.width = `${curOrangePct.toFixed(1)}%`;

        if (t < 1) {
            ptState.judgeRafId = requestAnimationFrame(animateJudge);
        } else {
            ptState.judgeRafId = null;
            revealFinalVerdict(counts, isWin, isDraw, reward);
        }
    };

    ptState.judgeRafId = requestAnimationFrame(animateJudge);
}

function revealFinalVerdict(counts, isWin, isDraw, reward) {
    ptState.phase = 'result';
    const verdictEl = document.getElementById('pt-verdict-banner');
    const rewardBox = document.getElementById('pt-reward-box');
    const actionsBox = document.getElementById('pt-result-actions');
    const friendRow = document.getElementById('pt-friend-result-row');

    if (verdictEl) {
        if (isWin) {
            verdictEl.className = 'pt-verdict-banner is-win pt-verdict-pop';
            verdictEl.textContent = '🏆 WIN!! しょうり！';
            playSE('win');
        } else if (isDraw) {
            verdictEl.className = 'pt-verdict-banner is-draw pt-verdict-pop';
            verdictEl.textContent = '🤝 DRAW! ひきわけ！';
            playSE('start');
        } else {
            verdictEl.className = 'pt-verdict-banner is-lose pt-verdict-pop';
            verdictEl.textContent = '💦 LOSE... おしかった！';
            playSE('lose');
        }
    }

    // フレンド戦リザルト表示
    if (friendRow && ptState.isFriendMatch && ptState.friendOpponent) {
        friendRow.classList.remove('hidden');
        const avSvg = generateAvatarSvg(ptState.friendOpponent.avatar, 40);
        const comment = isWin ? 'ナイス勝負！またあそぼう！' : (isDraw ? '互角の塗り合いだったね！' : 'つぎはリベンジしよう！');
        friendRow.innerHTML = `
            <div class="pt-friend-avatar-box" style="width:40px;height:40px;">${avSvg}</div>
            <div><b>🤝 フレンド対戦</b><br>${escapeHtml(comment)}</div>
        `;
    }

    // 報酬＆戦績表示
    const xpEl = document.getElementById('pt-res-xp');
    const tagsEl = document.getElementById('pt-reward-tags');
    const corrEl = document.getElementById('pt-res-correct');
    const comboEl = document.getElementById('pt-res-combo');
    const fastEl = document.getElementById('pt-res-fast');

    if (xpEl) xpEl.textContent = `+${formatJaNumber(reward.earnedXp)} XP`;
    if (corrEl) corrEl.textContent = `${ptState.correctCount}問`;
    if (comboEl) comboEl.textContent = `${ptState.maxCombo}`;
    if (fastEl) fastEl.textContent = `${ptState.fastCount}回`;

    if (tagsEl) {
        const tags = [];
        if (reward.isNewRecord) tags.push('<span class="pt-reward-tag is-gold">🎉 最高面積NEW RECORD!</span>');
        if (isWin && reward.streak >= 2) tags.push(`<span class="pt-reward-tag is-gold">🔥 ${reward.streak}連勝中！</span>`);
        if (isDraw) tags.push('<span class="pt-reward-tag">🤝 引き分け保証70%＆連勝維持</span>');
        if (!isWin && !isDraw) tags.push('<span class="pt-reward-tag">🛡️ 面積保証ボーナス適用</span>');
        if (reward.expWeaponBonus) tags.push('<span class="pt-reward-tag is-green">⚡ EXPブキ補正 +15%</span>');
        if (reward.redPages > 0 || reward.bluePages > 0) {
            tags.push(`<span class="pt-reward-tag is-gold">🎁 連勝ボーナス: 📕×${reward.redPages} 📘×${reward.bluePages}</span>`);
        }
        tagsEl.innerHTML = tags.join('');
    }

    if (rewardBox) rewardBox.classList.remove('hidden');
    if (actionsBox) actionsBox.classList.remove('hidden');
}

function retryPaintMatch() {
    document.getElementById('pt-result-overlay')?.classList.add('hidden');
    startPaintMatch();
}

function closePaintResultToMenu() {
    teardownMatch();
    document.getElementById('pt-result-overlay')?.classList.add('hidden');
    document.getElementById('pt-screen')?.classList.add('hidden');
    returnToCurrentCategory();
}

// ==========================================
// 初期化（QRシェアハンドラ登録）＆エクスポート
// ==========================================

export function initPaintEngine() {
    if (_initialized) return;
    _initialized = true;

    registerShareHandler('paint', (decoded) => {
        applyFriendOpponent(decoded, true);
    });
}

export const PaintEngine = {
    init: initPaintEngine,
    openSetup: openPaintSetup,
    closeSetup: closePaintSetup,
    selectDifficulty,
    clearFriend: clearFriendOpponent,
    openQr: openPaintQrModal,
    refreshPartyPreview: renderSetupPartyPreview,
    startMatch: startPaintMatch,
    swapMember,
    triggerSp: triggerMegaPaintBomb,
    togglePause,
    escapeMatch: escapePaintMatch,
    retryMatch: retryPaintMatch,
    closeResult: closePaintResultToMenu,
    onCellTap,
    openGuide: () => GuideModule.open('paint')
};
