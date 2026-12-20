// ============================================================================
// js/maze-engine.js
// Ver 13.4.0: 『🗺️ めいろクエスト』メインエンジン
// ・学年・教科・単元指定（quiz-adapter.js 共通API連動）
// ・学習問題量拡充（カギ2問突破・ゴール最終試練・学びの石碑・補給クイズ）
// ・2頭身アバター＆オトモ描画・タップ自動移動・スワイプ・十字パッド・QRゴースト対決
// ============================================================================

import {
    gameState,
    playData,
    rawData,
    runtimeState,
    saveGame,
    getDefaultMazeState,
    normalizeMazeState
} from './state.js?v=13.4.1';
import { escapeHtml } from './core/dom-utils.js?v=13.4.1';

import {
    playSE,
    playBGM,
    stopBGM,
    toggleMute,
    isValidImgUrl,
    getOptimizedImgUrl,
    renderSafeImg
} from './utils.js?v=13.4.1';

import {
    updateUI,
    startCountdown,
    getCharaStats,
    applyBattleStartHeldItemBuffs,
    showCutIn
} from './battle-core.js?v=13.4.1';

import {
    getRogueEnemyChar,
    getOtomoPassive
} from './quest-explore.js?v=13.4.1';

import {
    closeAllCategoryModals,
    returnToCurrentCategory,
    showAlert,
    showConfirm
} from './ui-manager.js?v=13.4.1';

import { generateAvatarSvg } from './avatar-engine.js?v=13.4.1';

import {
    loadQuestionPool,
    pickNextQuestion,
    buildCalcFallbackQuestions,
    recordAnswerResult,
    finalizeAdventurePlay,
    populateGradeSelect,
    populateSubjectSelect,
    populateUnitSelect,
    getCharaMaster,
    getCharaPrimaryAttr,
    getAttrEmoji
} from './quiz-adapter.js?v=13.4.1';

import {
    openQrShareModal,
    registerShareHandler,
    packAvatarCode,
    unpackAvatarCode
} from './qr-share-core.js?v=13.4.1';

import {
    openAdventureTutorial,
    maybeShowFirstTimeTutorial,
    maybeRunFirstTimeSpotlight
} from './adventure-tutorial.js?v=13.4.1';

import {
    MAZE_TILE,
    MAZE_DIRS,
    MAZE_COURSES,
    getDailyMazeKey,
    getDailyMazeSeed,
    bfsMazeDistances,
    reconstructMazePath,
    generateMazeWorld
} from './adventure/maze-defs.js?v=13.4.1';

let _initialized = false;
let _domMounted = false;
let _cachedAvatarImg = null;
let _cachedAvatarKey = '';
let _keydownBound = false;

const mzState = {
    courseId: 'normal',
    grade: '',
    subject: 'ALL',
    unit: 'ALL',
    friendGhost: null, // { seed, courseId, clearSec, steps, avatar, msg }

    active: false,
    paused: false,
    inBattle: false,
    cleared: false,
    world: null,
    pool: null,
    explored: null,
    player: { x: 1, y: 1, rx: 1, ry: 1, dir: 'down', invincibleUntil: 0 },
    otomo: { attr: 'ALL', icon: '✨', name: 'えんぴつ君', x: 1, y: 1, rx: 1, ry: 1 },
    items: { breaker: 1, compass: 1, torch: 1 },
    torchBoostUntil: 0,
    compassPath: [],
    compassUntil: 0,
    autoQueue: [],
    autoStepAcc: 0,

    steps: 0,
    xp: 0,
    quizCorrect: 0,
    quizTotal: 0,
    streak: 0,
    wallsBroken: 0,
    chestsOpened: 0,
    elapsedSec: 0,
    particles: [],

    rafId: null,
    lastFrameTs: 0,
    hudAcc: 0,
    quizTimerId: null,
    quizContext: null,
    pendingTimeouts: new Set(),
    lastClearSummary: null
};

function ensureMazeState() {
    if (!gameState.maze || typeof gameState.maze !== 'object') {
        gameState.maze = getDefaultMazeState();
    } else {
        gameState.maze = normalizeMazeState(gameState.maze);
    }
    return gameState.maze;
}

function scheduleMzTimeout(fn, ms) {
    const id = setTimeout(() => {
        mzState.pendingTimeouts.delete(id);
        fn();
    }, ms);
    mzState.pendingTimeouts.add(id);
    return id;
}

function clearAllMzTimers() {
    if (mzState.rafId !== null) {
        cancelAnimationFrame(mzState.rafId);
        mzState.rafId = null;
    }
    if (mzState.quizTimerId !== null) {
        clearInterval(mzState.quizTimerId);
        mzState.quizTimerId = null;
    }
    mzState.pendingTimeouts.forEach(id => clearTimeout(id));
    mzState.pendingTimeouts.clear();
}

function resolveLeaderOtomo() {
    const charId = (gameState.equippedParty && gameState.equippedParty[0])
        ? String(gameState.equippedParty[0])
        : String(gameState.equipped || '1');
    const master = getCharaMaster(charId) || { id: '1', name: 'えんぴつ君', type: 'ATK', icon: '✏️' };
    const attr = getCharaPrimaryAttr(charId, master);
    const passiveDescMap = {
        ATK: '🔥 ATK：壁ブレイカー初期+1 ＆ 番人戦先制-15%',
        TIME: '💧 TIME：クイズ制限時間+3秒 ＆ 目標タイム緩和',
        EXP: '⚡ EXP：宝箱・クリア報酬XP +25%',
        ALL: '✨ ALL：視界+1マス ＆ コンパス初期+1'
    };
    return {
        charId,
        master,
        attr,
        icon: getAttrEmoji(attr),
        passiveDesc: passiveDescMap[attr] || passiveDescMap.ATK
    };
}

function preloadPlayerAvatarImage() {
    const key = JSON.stringify(gameState.avatar || {});
    if (_cachedAvatarImg && _cachedAvatarKey === key) return;
    _cachedAvatarKey = key;
    try {
        const svg = generateAvatarSvg(gameState.avatar, 80);
        if (!svg) return;
        const img = new Image();
        img.onload = () => { _cachedAvatarImg = img; };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.trim());
    } catch (e) {}
}

// ============================================================================
// QR ゴースト共有（?sq_share=maze:1:...）
// ============================================================================

function buildMazeQrPayload() {
    const summary = mzState.lastClearSummary;
    const world = mzState.world;
    return {
        v: 1,
        c: summary?.courseId || world?.courseId || mzState.courseId || 'normal',
        s: summary?.seed || world?.seed || getDailyMazeSeed(),
        t: summary ? Math.round(summary.clearSec * 10) / 10 : 0,
        st: summary ? summary.steps : 0,
        a: packAvatarCode()
    };
}

function applyIncomingMazeShare(decoded) {
    if (!decoded || !decoded.data) {
        showAlert('⚠️ 迷路QRデータの読み込みに失敗しました。');
        return false;
    }
    const d = decoded.data;
    const courseId = MAZE_COURSES[d.c] ? d.c : 'normal';
    const seed = Math.abs(parseInt(d.s, 10) || 123456);
    const { avatar, msg } = unpackAvatarCode(d.a);
    mzState.friendGhost = {
        courseId,
        seed,
        clearSec: Number(d.t) > 0 ? Number(d.t) : null,
        steps: parseInt(d.st, 10) || 0,
        avatar,
        msg: msg || 'この迷路、何秒でクリアできる？'
    };
    mzState.courseId = courseId;
    playSE('win');
    openMazeSetup();
    return true;
}

// ============================================================================
// 遅延DOMマウント（strict `mz-` IDプレフィックス）
// ============================================================================

function ensureDomMounted() {
    if (_domMounted) return;
    _domMounted = true;

    const root = document.getElementById('adventure-modes-root') || document.body;

    // 1. 出撃セットアップモーダル (#mz-setup-overlay)
    const setupOverlay = document.createElement('div');
    setupOverlay.id = 'mz-setup-overlay';
    setupOverlay.className = 'overlay overlay-z250 hidden';
    setupOverlay.innerHTML = `
        <div class="modal modal-w450 mz-setup-modal">
            <div class="mz-setup-header">
                <h2 class="mz-setup-title">🗺️ めいろクエスト</h2>
                <div class="mz-setup-header-actions">
                    <button type="button" id="mz-setup-help-btn" class="mz-help-pill" title="あそびかた">❓</button>
                    <button type="button" id="mz-setup-close-x" class="modal-close-icon" aria-label="閉じる">✕</button>
                </div>
            </div>

            <div id="mz-friend-banner" class="adv-friend-banner hidden">
                <div id="mz-friend-avatar" style="width:40px;height:40px;flex-shrink:0;"></div>
                <div style="flex:1;min-width:0;">
                    <div style="font-weight:800;color:#059669;">🤝 フレンド迷路に挑戦中！</div>
                    <div id="mz-friend-desc" style="font-size:0.74rem;"></div>
                </div>
                <button type="button" id="mz-friend-clear-btn" class="adv-icon-btn" style="min-height:30px;font-size:0.72rem;">解除</button>
            </div>

            <div class="mz-section-label">
                <span>🧭 コース</span>
            </div>
            <div id="mz-course-grid" class="mz-course-grid">
                <button type="button" class="mz-course-btn" data-course="easy">
                    <span>🌱 かんたん</span>
                    <span>9×9・カギ2</span>
                </button>
                <button type="button" class="mz-course-btn active" data-course="normal">
                    <span>🔥 ふつう</span>
                    <span>13×13・カギ3</span>
                </button>
                <button type="button" class="mz-course-btn" data-course="hard">
                    <span>⚡ くらやみ</span>
                    <span>17×17・カギ4</span>
                </button>
                <button type="button" class="mz-course-btn" data-course="daily">
                    <span>📅 デイリー</span>
                    <span>今日の迷宮</span>
                </button>
            </div>

            <div class="mz-section-label">
                <span>📚 出題範囲</span>
            </div>
            <div class="adv-setup-grid">
                <div class="mz-select-row-2">
                    <div class="adv-form-row">
                        <label for="mz-grade-select">学年</label>
                        <select id="mz-grade-select" class="adv-select"></select>
                    </div>
                    <div class="adv-form-row">
                        <label for="mz-subject-select">教科</label>
                        <select id="mz-subject-select" class="adv-select"></select>
                    </div>
                </div>
                <div class="adv-form-row">
                    <label for="mz-unit-select">単元</label>
                    <select id="mz-unit-select" class="adv-select"></select>
                </div>
            </div>

            <button type="button" id="mz-start-btn" class="mz-start-cta">🗺️ 迷宮へ出発する！</button>

            <div class="mz-sub-actions">
                <button type="button" id="mz-qr-btn" class="menu-btn btn-orange">📷 QR対戦</button>
                <button type="button" id="mz-setup-close-btn" class="menu-btn btn-gray">閉じる</button>
            </div>
        </div>
    `;
    root.appendChild(setupOverlay);

    // 2. メイン迷路画面 (#mz-screen)
    const screen = document.createElement('div');
    screen.id = 'mz-screen';
    screen.className = 'adv-screen mz-screen hidden';
    screen.innerHTML = `
        <header class="adv-header">
            <div class="mz-header-stats">
                <span id="mz-hdr-keys" class="mz-hdr-pill is-gold">🗝️ 0/3</span>
                <span id="mz-hdr-time" class="mz-hdr-pill">⏱ 00:00</span>
                <span id="mz-hdr-quiz" class="mz-hdr-pill">📝 0問</span>
                <span id="mz-hdr-xp" class="mz-hdr-pill is-gold">✨ 0XP</span>
            </div>
            <div style="display:flex;gap:5px;flex-shrink:0;">
                <button type="button" id="mz-btn-mute" class="adv-icon-btn" aria-label="ミュート">🔊</button>
                <button type="button" id="mz-btn-help" class="adv-icon-btn" aria-label="あそびかた">❓</button>
                <button type="button" id="mz-btn-exit" class="adv-icon-btn" aria-label="やめる">✕</button>
            </div>
        </header>

        <div class="mz-banner">
            <span id="mz-banner-msg">🗝️ カギを集めて 🏁 ゴールを目指そう！</span>
            <span id="mz-ghost-pill" class="mz-ghost-pill hidden"></span>
        </div>

        <main class="mz-body">
            <div style="display:flex;flex-direction:column;align-items:center;gap:5px;">
                <div class="mz-board-wrap">
                    <canvas id="mz-canvas"></canvas>
                </div>
                <div class="mz-legend">
                    <span>🗝️カギ(2問)</span>
                    <span>🔒扉</span>
                    <span>📘石碑</span>
                    <span>🎁お宝</span>
                    <span>🌀ワープ</span>
                    <span>👾番人</span>
                    <span>🏁ゴール</span>
                </div>
            </div>

            <div class="mz-controls-deck">
                <div id="mz-items-bar" class="mz-items-bar">
                    <button type="button" id="mz-item-breaker" class="mz-item-btn">
                        <span>💣 壁壊し</span>
                        <span id="mz-cnt-breaker">x1</span>
                    </button>
                    <button type="button" id="mz-item-compass" class="mz-item-btn">
                        <span>🧭 コンパス</span>
                        <span id="mz-cnt-compass">x1</span>
                    </button>
                    <button type="button" id="mz-item-torch" class="mz-item-btn">
                        <span>🔦 たいまつ</span>
                        <span id="mz-cnt-torch">x1</span>
                    </button>
                    <button type="button" id="mz-charge-btn" class="mz-item-btn is-charge">
                        <span>📝 補給クイズ</span>
                        <span>+アイテム</span>
                    </button>
                </div>

                <div class="mz-dpad-row">
                    <div id="mz-dpad" class="mz-dpad">
                        <div></div>
                        <button type="button" class="mz-dpad-btn" data-mz-dir="up" aria-label="上へ">▲</button>
                        <div></div>
                        <button type="button" class="mz-dpad-btn" data-mz-dir="left" aria-label="左へ">◀</button>
                        <button type="button" id="mz-dpad-center" class="mz-dpad-btn is-center" title="目の前の壁を壊す">💣</button>
                        <button type="button" class="mz-dpad-btn" data-mz-dir="right" aria-label="右へ">▶</button>
                        <div></div>
                        <button type="button" class="mz-dpad-btn" data-mz-dir="down" aria-label="下へ">▼</button>
                        <div></div>
                    </div>
                </div>
            </div>
        </main>
    `;
    root.appendChild(screen);

    // 3. クイズ出題オーバーレイ (#mz-quiz-overlay) — 既存の .adv-timer-track / .adv-q-box / .adv-choice-btn を完全流用
    const quizOverlay = document.createElement('div');
    quizOverlay.id = 'mz-quiz-overlay';
    quizOverlay.className = 'overlay overlay-z260 hidden';
    quizOverlay.innerHTML = `
        <div class="modal modal-w450 mz-quiz-modal-box">
            <div class="mz-quiz-head">
                <span id="mz-quiz-badge" class="mz-quiz-badge">🗝️ カギ宝箱クイズ</span>
                <span id="mz-quiz-progress" class="mz-quiz-progress">第 1 / 2 問</span>
            </div>
            <div class="mz-quiz-timer-row">
                <span id="mz-quiz-speed-hint">⚡ FASTボーナス圏内！</span>
                <span id="mz-quiz-time-text">12.0秒</span>
            </div>
            <div class="adv-timer-track" style="margin-bottom:8px;">
                <div id="mz-quiz-timer-fill" class="adv-timer-fill"></div>
            </div>
            <div id="mz-quiz-question" class="adv-q-box" style="margin-bottom:8px;">問題読み込み中...</div>
            <div id="mz-quiz-choices" class="adv-choices-grid"></div>
            <div id="mz-quiz-feedback" class="mz-quiz-feedback hidden"></div>
        </div>
    `;
    root.appendChild(quizOverlay);

    // 4. クリアリザルトオーバーレイ (#mz-result-overlay)
    const resultOverlay = document.createElement('div');
    resultOverlay.id = 'mz-result-overlay';
    resultOverlay.className = 'overlay overlay-z260 hidden';
    resultOverlay.innerHTML = `
        <div class="modal modal-w450">
            <h2 style="margin:0;color:#0284c7;">🏁 迷宮クリア！</h2>
            <div id="mz-res-rank" class="mz-result-rank">S</div>
            <div id="mz-res-sub" style="font-size:0.86rem;font-weight:800;margin-bottom:8px;"></div>
            <div class="mz-result-grid">
                <div class="mz-result-cell">クリアタイム<b id="mz-res-time">00:00</b></div>
                <div class="mz-result-cell">総手数<b id="mz-res-steps">0歩</b></div>
                <div class="mz-result-cell">クイズ正解<b id="mz-res-quiz">0 / 0</b></div>
                <div class="mz-result-cell">合計獲得XP<b id="mz-res-xp" style="color:#d97706;">+0 XP</b></div>
            </div>
            <div id="mz-res-ghost-msg" style="font-size:0.8rem;font-weight:700;color:#059669;margin-bottom:8px;"></div>
            <div class="adv-btn-row">
                <button type="button" id="mz-res-share-btn" class="menu-btn btn-orange">📷 この迷路の挑戦状QRを作る</button>
                <button type="button" id="mz-res-again-btn" class="menu-btn btn-blue">✨ 新しい迷路へ挑戦</button>
                <button type="button" id="mz-res-close-btn" class="menu-btn btn-gray">メニューへもどる</button>
            </div>
        </div>
    `;
    root.appendChild(resultOverlay);

    bindDomEvents();
}

function bindDomEvents() {
    document.getElementById('mz-setup-close-x')?.addEventListener('click', closeMazeSetup);
    document.getElementById('mz-setup-close-btn')?.addEventListener('click', closeMazeSetup);
    document.getElementById('mz-setup-help-btn')?.addEventListener('click', () => openAdventureTutorial('maze'));

    document.getElementById('mz-friend-clear-btn')?.addEventListener('click', () => {
        mzState.friendGhost = null;
        renderSetupState();
    });

    document.querySelectorAll('#mz-course-grid .mz-course-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const cId = btn.dataset.course;
            if (!MAZE_COURSES[cId]) return;
            mzState.courseId = cId;
            if (mzState.friendGhost && mzState.friendGhost.courseId !== cId) {
                mzState.friendGhost = null;
            }
            playSE('count');
            renderSetupState();
        });
    });

    const gradeEl = document.getElementById('mz-grade-select');
    const subjectEl = document.getElementById('mz-subject-select');
    const unitEl = document.getElementById('mz-unit-select');

    gradeEl?.addEventListener('change', async () => {
        mzState.grade = gradeEl.value;
        mzState.subject = 'ALL';
        mzState.unit = 'ALL';
        await populateSubjectSelect(mzState.grade, subjectEl, true);
        populateUnitSelect(mzState.grade, 'ALL', unitEl, true);
    });

    subjectEl?.addEventListener('change', () => {
        mzState.subject = subjectEl.value || 'ALL';
        mzState.unit = 'ALL';
        populateUnitSelect(mzState.grade, mzState.subject, unitEl, true);
    });

    unitEl?.addEventListener('change', () => {
        mzState.unit = unitEl.value || 'ALL';
    });

    document.getElementById('mz-start-btn')?.addEventListener('click', () => startMazePlay());
    document.getElementById('mz-qr-btn')?.addEventListener('click', () => {
        openQrShareModal({
            mode: 'maze',
            title: '🗺️ めいろクエスト 挑戦状QR',
            subtitle: '同じ迷路シードをQRコードで友達に送ろう！',
            payload: buildMazeQrPayload(),
            onScanSuccess: (decoded) => applyIncomingMazeShare(decoded)
        });
    });

    document.getElementById('mz-btn-mute')?.addEventListener('click', () => {
        toggleMute();
        updateMazeMuteIcon();
    });
    document.getElementById('mz-btn-help')?.addEventListener('click', () => openAdventureTutorial('maze'));
    document.getElementById('mz-btn-exit')?.addEventListener('click', confirmExitMaze);

    document.getElementById('mz-item-breaker')?.addEventListener('click', useWallBreaker);
    document.getElementById('mz-item-compass')?.addEventListener('click', useCompass);
    document.getElementById('mz-item-torch')?.addEventListener('click', useTorch);
    document.getElementById('mz-charge-btn')?.addEventListener('click', openChargeItemQuiz);
    document.getElementById('mz-dpad-center')?.addEventListener('click', useWallBreaker);

    document.querySelectorAll('[data-mz-dir]').forEach(btn => {
        btn.addEventListener('click', () => tryMove(btn.dataset.mzDir));
    });

    // Canvas タップ自動移動 ＆ スワイプ
    const canvas = document.getElementById('mz-canvas');
    let pointerOrigin = null;
    canvas?.addEventListener('pointerdown', (e) => {
        pointerOrigin = { x: e.clientX, y: e.clientY };
    });
    canvas?.addEventListener('pointerup', (e) => {
        if (!pointerOrigin || !mzState.active || mzState.paused || mzState.cleared || !mzState.world) return;
        const dx = e.clientX - pointerOrigin.x;
        const dy = e.clientY - pointerOrigin.y;
        pointerOrigin = null;
        if (Math.hypot(dx, dy) >= 26) {
            if (Math.abs(dx) > Math.abs(dy)) tryMove(dx > 0 ? 'right' : 'left');
            else tryMove(dy > 0 ? 'down' : 'up');
            return;
        }
        const rect = canvas.getBoundingClientRect();
        const gx = Math.floor(((e.clientX - rect.left) / Math.max(1, rect.width)) * mzState.world.size);
        const gy = Math.floor(((e.clientY - rect.top) / Math.max(1, rect.height)) * mzState.world.size);
        handleCanvasTapToMove(gx, gy);
    });

    document.getElementById('mz-res-share-btn')?.addEventListener('click', () => {
        openQrShareModal({
            mode: 'maze',
            title: '🗺️ クリア迷路の挑戦状QR',
            subtitle: 'この迷路と自分のタイムを友達に送って勝負しよう！',
            payload: buildMazeQrPayload(),
            onScanSuccess: (decoded) => applyIncomingMazeShare(decoded)
        });
    });
    document.getElementById('mz-res-again-btn')?.addEventListener('click', () => {
        document.getElementById('mz-result-overlay')?.classList.add('hidden');
        mzState.friendGhost = null;
        startMazePlay();
    });
    document.getElementById('mz-res-close-btn')?.addEventListener('click', () => {
        exitMazeToSetup(false);
    });

    if (!_keydownBound && typeof window !== 'undefined') {
        _keydownBound = true;
        window.addEventListener('keydown', handleMazeKeydown);
    }
}

function handleMazeKeydown(e) {
    if (!mzState.active || mzState.inBattle) return;
    if (mzState.quizContext) {
        if (['1', '2', '3', '4'].includes(e.key)) {
            e.preventDefault();
            mzState.quizContext.chooseIndex(Number(e.key) - 1);
        }
        return;
    }
    if (mzState.paused || mzState.cleared) return;
    const keyMap = {
        ArrowUp: 'up', w: 'up', W: 'up',
        ArrowDown: 'down', s: 'down', S: 'down',
        ArrowLeft: 'left', a: 'left', A: 'left',
        ArrowRight: 'right', d: 'right', D: 'right'
    };
    if (keyMap[e.key]) {
        e.preventDefault();
        tryMove(keyMap[e.key]);
    } else if (e.key === '1' || e.key === ' ') {
        e.preventDefault();
        useWallBreaker();
    } else if (e.key === '2') {
        useCompass();
    } else if (e.key === '3') {
        useTorch();
    }
}

function updateMazeMuteIcon() {
    const btn = document.getElementById('mz-btn-mute');
    if (btn) btn.textContent = runtimeState.isMuted ? '🔇' : '🔊';
}

function setBanner(msg) {
    const el = document.getElementById('mz-banner-msg');
    if (el) el.textContent = msg;
}

function renderSetupState() {
    ensureMazeState();
    document.querySelectorAll('#mz-course-grid .mz-course-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.course === mzState.courseId);
    });

    const friendBanner = document.getElementById('mz-friend-banner');
    if (friendBanner) {
        if (mzState.friendGhost) {
            friendBanner.classList.remove('hidden');
            const avEl = document.getElementById('mz-friend-avatar');
            const descEl = document.getElementById('mz-friend-desc');
            if (avEl) avEl.innerHTML = generateAvatarSvg(mzState.friendGhost.avatar, 40);
            if (descEl) {
                const tStr = mzState.friendGhost.clearSec ? `目標 ${mzState.friendGhost.clearSec.toFixed(1)}秒 / ${mzState.friendGhost.steps}歩` : `シード #${mzState.friendGhost.seed}`;
                descEl.textContent = `${tStr}「${mzState.friendGhost.msg}」`;
            }
        } else {
            friendBanner.classList.add('hidden');
        }
    }
}

function assignMazeGuardianCharacters(world, courseId) {
    if (!world || !Array.isArray(world.enemies)) return;
    const floorMap = { easy: 1, normal: 3, daily: 3, hard: 5 };
    const floorEq = floorMap[courseId] || 1;
    world.enemies.forEach((enemy) => {
        const charData = getRogueEnemyChar(false, floorEq) || { id: '1', name: 'スライム', rarity: 'N', value: 1.0 };
        enemy.charData = charData;
        enemy._thumbImg = null;
        if (typeof Image !== 'undefined' && isValidImgUrl(charData.imageUrl)) {
            try {
                const thumbUrl = getOptimizedImgUrl(charData.imageUrl, 'thumb');
                const rawUrl = getOptimizedImgUrl(charData.imageUrl, 'raw');
                const img = new Image();
                img.referrerPolicy = 'no-referrer';
                let retriedRaw = false;
                img.onload = () => { enemy._thumbImg = img; };
                img.onerror = () => {
                    if (!retriedRaw && thumbUrl !== rawUrl) {
                        retriedRaw = true;
                        img.src = rawUrl;
                    }
                };
                img.src = thumbUrl;
            } catch (e) {}
        }
    });
}

// ============================================================================
// 公開API: セットアップ開閉・起動
// ============================================================================

export async function openMazeSetup() {
    ensureDomMounted();
    closeAllCategoryModals();
    ensureMazeState();
    preloadPlayerAvatarImage();

    const gradeEl = document.getElementById('mz-grade-select');
    const subjectEl = document.getElementById('mz-subject-select');
    const unitEl = document.getElementById('mz-unit-select');

    const initGrade = populateGradeSelect(gradeEl, mzState.grade || '');
    mzState.grade = initGrade;
    await populateSubjectSelect(mzState.grade, subjectEl, true);
    if (mzState.subject && Array.from(subjectEl.options).some(o => o.value === mzState.subject)) {
        subjectEl.value = mzState.subject;
    } else {
        mzState.subject = 'ALL';
    }
    populateUnitSelect(mzState.grade, mzState.subject, unitEl, true);
    if (mzState.unit && Array.from(unitEl.options).some(o => o.value === mzState.unit)) {
        unitEl.value = mzState.unit;
    } else {
        mzState.unit = 'ALL';
    }

    renderSetupState();
    document.getElementById('mz-setup-overlay')?.classList.remove('hidden');
    await maybeShowFirstTimeTutorial('maze');
}

export function closeMazeSetup() {
    document.getElementById('mz-setup-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

async function startMazePlay() {
    const gradeEl = document.getElementById('mz-grade-select');
    const subjectEl = document.getElementById('mz-subject-select');
    const unitEl = document.getElementById('mz-unit-select');
    const grade = gradeEl?.value || mzState.grade;
    if (!grade) {
        await showAlert('📚 さきに「学年」をえらんでから出発してね！');
        return;
    }
    mzState.grade = grade;
    mzState.subject = subjectEl?.value || 'ALL';
    mzState.unit = unitEl?.value || 'ALL';

    const pool = await loadQuestionPool({
        grade: mzState.grade,
        subject: mzState.subject,
        unit: mzState.unit,
        includeCalc: true
    });
    if (!pool || !pool.questions || pool.questions.length === 0) {
        await showAlert('⚠️ 問題データが見つかりませんでした。別の学年や単元を試してください。');
        return;
    }

    clearAllMzTimers();
    preloadPlayerAvatarImage();

    const courseId = mzState.friendGhost ? mzState.friendGhost.courseId : mzState.courseId;
    const seed = mzState.friendGhost
        ? mzState.friendGhost.seed
        : (courseId === 'daily' ? getDailyMazeSeed() : Math.floor(Math.random() * 899999 + 100000));

    const world = generateMazeWorld(courseId, seed);
    assignMazeGuardianCharacters(world, courseId);
    const otomo = resolveLeaderOtomo();

    mzState.world = world;
    mzState.pool = pool;
    mzState.active = true;
    mzState.paused = false;
    mzState.inBattle = false;
    mzState.cleared = false;
    mzState.explored = Array.from({ length: world.size }, () => Array(world.size).fill(!world.cfg.fog));
    mzState.player = { x: world.start.x, y: world.start.y, rx: world.start.x, ry: world.start.y, dir: 'down', invincibleUntil: 0 };
    mzState.otomo = { attr: otomo.attr, icon: otomo.icon, name: otomo.master.name, x: world.start.x, y: world.start.y, rx: world.start.x, ry: world.start.y };
    mzState.items = {
        breaker: 1 + (otomo.attr === 'ATK' ? 1 : 0),
        compass: 1 + (otomo.attr === 'ALL' ? 1 : 0),
        torch: world.cfg.fog ? 1 : 0
    };
    mzState.torchBoostUntil = 0;
    mzState.compassPath = [];
    mzState.compassUntil = 0;
    mzState.autoQueue = [];
    mzState.autoStepAcc = 0;
    mzState.steps = 0;
    mzState.xp = 0;
    mzState.quizCorrect = 0;
    mzState.quizTotal = 0;
    mzState.streak = 0;
    mzState.wallsBroken = 0;
    mzState.chestsOpened = 0;
    mzState.elapsedSec = 0;
    mzState.particles = [];
    mzState.quizContext = null;
    mzState.lastFrameTs = performance.now();
    mzState.hudAcc = 0;

    revealAround(world.start.x, world.start.y, currentVisionRadius());

    document.getElementById('mz-setup-overlay')?.classList.add('hidden');
    document.getElementById('mz-result-overlay')?.classList.add('hidden');
    document.getElementById('mz-quiz-overlay')?.classList.add('hidden');
    document.getElementById('mz-screen')?.classList.remove('hidden');

    const ghostPill = document.getElementById('mz-ghost-pill');
    if (ghostPill) {
        if (mzState.friendGhost && mzState.friendGhost.clearSec) {
            ghostPill.textContent = `🤝 目標 ${mzState.friendGhost.clearSec.toFixed(1)}秒`;
            ghostPill.classList.remove('hidden');
        } else {
            ghostPill.classList.add('hidden');
        }
    }

    updateMazeMuteIcon();
    setBanner(`🗝️ カギを ${world.keys.length}個 集めて 🏁 ゴールを目指そう！（${mzState.grade}・${mzState.subject === 'ALL' ? '全教科' : mzState.subject}）`);
    updateMazeHud();
    playSE('start');
    playBGM('explore');

    mzState.rafId = requestAnimationFrame(mazeLoop);
    await maybeRunFirstTimeSpotlight('maze');
}

async function confirmExitMaze() {
    if (!mzState.active) return;
    mzState.paused = true;
    const ok = await showConfirm('迷宮の探索を終了してメニューにもどりますか？（獲得した学習記録は保存済みです）');
    if (ok) {
        if (mzState.xp > 0) {
            const partial = Math.floor(mzState.xp * 0.5);
            finalizeAdventurePlay({ earnedXp: partial, isWin: false });
        }
        exitMazeToSetup(false);
    } else {
        mzState.paused = false;
        mzState.lastFrameTs = performance.now();
    }
}

function exitMazeToSetup(openSetupAgain = true) {
    clearAllMzTimers();
    stopBGM();
    playData.mazeBattle = null;
    mzState.active = false;
    mzState.paused = false;
    mzState.inBattle = false;
    mzState.quizContext = null;
    document.getElementById('mz-screen')?.classList.add('hidden');
    document.getElementById('mz-quiz-overlay')?.classList.add('hidden');
    document.getElementById('mz-result-overlay')?.classList.add('hidden');
    if (openSetupAgain) {
        openMazeSetup();
    } else {
        returnToCurrentCategory();
    }
}

// ============================================================================
// 探索ロジック・ギミック・マルチ問クイズセッション
// ============================================================================

function currentVisionRadius() {
    if (!mzState.world || !mzState.world.cfg.fog) return 99;
    let r = mzState.world.cfg.vision;
    if (mzState.otomo.attr === 'ALL') r += 1;
    if (performance.now() < mzState.torchBoostUntil) r += 2;
    return r;
}

function revealAround(cx, cy, radius) {
    if (!mzState.world || !mzState.explored) return;
    const n = mzState.world.size;
    for (let y = Math.max(0, cy - radius); y <= Math.min(n - 1, cy + radius); y++) {
        for (let x = Math.max(0, cx - radius); x <= Math.min(n - 1, cx + radius); x++) {
            if (Math.hypot(x - cx, y - cy) <= radius + 0.45) {
                mzState.explored[y][x] = true;
            }
        }
    }
}

function addParticles(gx, gy, color, count = 12) {
    for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.04 + Math.random() * 0.1;
        mzState.particles.push({
            x: gx + 0.5, y: gy + 0.5,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
            life: 1.0, color
        });
    }
}

function updateMazeHud() {
    if (!mzState.world) return;
    const w = mzState.world;
    const gotKeys = w.keys.filter(k => k.collected).length;
    const sec = Math.floor(mzState.elapsedSec);
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');

    const elK = document.getElementById('mz-hdr-keys');
    const elT = document.getElementById('mz-hdr-time');
    const elQ = document.getElementById('mz-hdr-quiz');
    const elX = document.getElementById('mz-hdr-xp');
    if (elK) elK.textContent = `🗝️ ${gotKeys}/${w.keys.length}`;
    if (elT) elT.textContent = `⏱ ${mm}:${ss}`;
    if (elQ) elQ.textContent = `📝 ${mzState.quizCorrect}問`;
    if (elX) elX.textContent = `✨ ${mzState.xp.toLocaleString()}XP`;

    const cB = document.getElementById('mz-cnt-breaker');
    const cC = document.getElementById('mz-cnt-compass');
    const cT = document.getElementById('mz-cnt-torch');
    if (cB) cB.textContent = `x${mzState.items.breaker}`;
    if (cC) cC.textContent = `x${mzState.items.compass}`;
    if (cT) cT.textContent = `x${mzState.items.torch}`;

    const bBtn = document.getElementById('mz-item-breaker');
    const cBtn = document.getElementById('mz-item-compass');
    const tBtn = document.getElementById('mz-item-torch');
    const qBtn = document.getElementById('mz-charge-btn');
    if (bBtn) bBtn.disabled = mzState.items.breaker <= 0 || mzState.paused || mzState.cleared;
    if (cBtn) cBtn.disabled = mzState.items.compass <= 0 || mzState.paused || mzState.cleared;
    if (tBtn) tBtn.disabled = mzState.items.torch <= 0 || !w.cfg.fog || mzState.paused || mzState.cleared;
    if (qBtn) qBtn.disabled = mzState.paused || mzState.cleared;
}

function handleCanvasTapToMove(gx, gy) {
    const w = mzState.world;
    if (gx < 0 || gy < 0 || gx >= w.size || gy >= w.size) return;
    if (w.grid[gy][gx] === MAZE_TILE.WALL) return;
    if (w.cfg.fog && !mzState.explored[gy][gx]) {
        setBanner('🌫️ まだ見えていない場所にはタップ移動できないよ！');
        return;
    }
    const blocked = new Set(w.gates.filter(g => !g.opened && !(g.x === gx && g.y === gy)).map(g => `${g.x},${g.y}`));
    const { dist, parent } = bfsMazeDistances(w.grid, mzState.player.x, mzState.player.y, blocked);
    if (dist[gy][gx] > 0) {
        mzState.autoQueue = reconstructMazePath(parent, gx, gy).slice(1);
        mzState.autoStepAcc = 0.12;
    }
}

function tryMove(dirName, fromAuto = false) {
    if (!mzState.active || mzState.paused || mzState.cleared || !mzState.world) return false;
    const d = MAZE_DIRS.find(it => it.name === dirName);
    if (!d) return false;
    if (!fromAuto) mzState.autoQueue = [];
    mzState.player.dir = dirName;

    const nx = mzState.player.x + d.dx;
    const ny = mzState.player.y + d.dy;
    const w = mzState.world;
    if (nx < 0 || ny < 0 || nx >= w.size || ny >= w.size) return false;
    if (w.grid[ny][nx] === MAZE_TILE.WALL) {
        playSE('miss');
        mzState.autoQueue = [];
        return false;
    }

    // 🔒 クイズ扉
    const gate = w.gates.find(g => !g.opened && g.x === nx && g.y === ny);
    if (gate) {
        mzState.autoQueue = [];
        openQuizChallenge({
            badge: '🔒 クイズ扉を開錠！',
            remaining: 1,
            totalNeeded: 1,
            onStepCorrect: () => {},
            onComplete: (xpGain) => {
                gate.opened = true;
                mzState.xp += xpGain;
                addParticles(gate.x, gate.y, '#38bdf8', 16);
                setBanner(`🔓 クイズ扉を開錠した！（+${xpGain} XP）`);
                movePlayerTo(nx, ny);
            },
            onAbort: () => setBanner('🔒 扉は閉じたまま…もう一度挑戦できるよ！')
        });
        return false;
    }

    movePlayerTo(nx, ny);
    return true;
}

function movePlayerTo(nx, ny) {
    const prevX = mzState.player.x;
    const prevY = mzState.player.y;
    mzState.otomo.x = prevX;
    mzState.otomo.y = prevY;
    mzState.player.x = nx;
    mzState.player.y = ny;
    mzState.steps++;
    playSE('count');
    revealAround(nx, ny, currentVisionRadius());

    const w = mzState.world;

    // 🔦 ともしび台座
    const torchObj = w.torches.find(t => !t.lit && t.x === nx && t.y === ny);
    if (torchObj) {
        torchObj.lit = true;
        revealAround(nx, ny, 5);
        addParticles(nx, ny, '#fbbf24', 18);
        playSE('win');
        setBanner('🔦 ともしびが灯った！周囲の霧が大きく晴れたよ！');
    }

    // 🌀 ワープパネル
    const warp = w.warps.find(wp => wp.x === nx && wp.y === ny);
    if (warp) {
        mzState.autoQueue = [];
        mzState.player.x = warp.tx;
        mzState.player.y = warp.ty;
        mzState.player.rx = warp.tx;
        mzState.player.ry = warp.ty;
        mzState.otomo.x = warp.tx;
        mzState.otomo.y = warp.ty;
        revealAround(warp.tx, warp.ty, currentVisionRadius());
        addParticles(warp.tx, warp.ty, warp.color, 20);
        playSE('start');
        setBanner('🌀 ワープパネルで瞬間移動！');
        updateMazeHud();
        return;
    }

    // 🗝️ カギ宝箱（2問突破・途中進捗保持で安心！）
    const keyObj = w.keys.find(k => !k.collected && k.x === nx && k.y === ny);
    if (keyObj) {
        mzState.autoQueue = [];
        const rem = Math.max(1, keyObj.requiredCount - keyObj.solvedCount);
        openQuizChallenge({
            badge: '🗝️ カギの宝箱（2問試練）',
            remaining: rem,
            totalNeeded: keyObj.requiredCount,
            alreadySolved: keyObj.solvedCount,
            onStepCorrect: () => { keyObj.solvedCount++; },
            onComplete: (xpGain) => {
                keyObj.collected = true;
                const bonus = Math.round(xpGain * 1.4);
                mzState.xp += bonus;
                addParticles(nx, ny, '#f59e0b', 22);
                const left = w.keys.filter(k => !k.collected).length;
                setBanner(left === 0
                    ? `🎉 カギが全部そろった！🏁 ゴールで最終試練に挑もう！（+${bonus} XP）`
                    : `🗝️ カギをゲット！あと ${left}個！（+${bonus} XP）`
                );
            },
            onAbort: () => {
                mzState.player.x = prevX;
                mzState.player.y = prevY;
                const leftQ = Math.max(1, keyObj.requiredCount - keyObj.solvedCount);
                setBanner(`🗝️ 宝箱のカギ解除まであと ${leftQ}問！もう一度挑戦しよう！`);
            }
        });
        updateMazeHud();
        return;
    }

    // 📘 学びの石碑（通路途中のボーナスクイズマス）
    const mon = w.monuments.find(m => !m.cleared && m.x === nx && m.y === ny);
    if (mon) {
        mzState.autoQueue = [];
        openQuizChallenge({
            badge: '📘 学びの石碑クイズ',
            remaining: 1,
            totalNeeded: 1,
            onStepCorrect: () => {},
            onComplete: (xpGain) => {
                mon.cleared = true;
                const bonus = Math.round(xpGain * 1.3);
                mzState.xp += bonus;
                grantRandomMazeItem();
                addParticles(nx, ny, '#a855f7', 18);
                setBanner(`📘 石碑の試練クリア！+${bonus} XP ＆ アイテム補給！`);
            },
            onAbort: () => setBanner('📘 石碑は光っている…いつでも再挑戦できるよ！')
        });
        updateMazeHud();
        return;
    }

    // 🎁 お宝チェスト
    const chest = w.chests.find(c => !c.opened && c.x === nx && c.y === ny);
    if (chest) {
        mzState.autoQueue = [];
        openQuizChallenge({
            badge: '🎁 お宝チェスト！',
            remaining: 1,
            totalNeeded: 1,
            onStepCorrect: () => {},
            onComplete: (xpGain) => {
                chest.opened = true;
                mzState.chestsOpened++;
                const bonus = Math.round(xpGain * (mzState.otomo.attr === 'EXP' ? 1.75 : 1.35));
                mzState.xp += bonus;
                const itemName = grantRandomMazeItem();
                addParticles(nx, ny, '#22c55e', 18);
                setBanner(`🎁 お宝ゲット！+${bonus} XP ＆ ${itemName}+1`);
            },
            onAbort: () => setBanner('🎁 カギが合わなかった…もう一度挑戦できるよ！')
        });
        updateMazeHud();
        return;
    }

    // 👾 巡回番人チェック
    checkEnemyCollision(prevX, prevY);

    // 🏁 ゴール封印試練（カギ全取得後に最終クイズ突破でクリア！）
    if (nx === w.goal.x && ny === w.goal.y) {
        const leftKeys = w.keys.filter(k => !k.collected).length;
        if (leftKeys > 0) {
            playSE('miss');
            setBanner(`🏁 ゴールにはカギがあと ${leftKeys}個 必要だよ！`);
        } else {
            mzState.autoQueue = [];
            const remGoal = Math.max(1, w.goal.requiredCount - w.goal.solvedCount);
            openQuizChallenge({
                badge: '🏁 ゴール最終試練！',
                remaining: remGoal,
                totalNeeded: w.goal.requiredCount,
                alreadySolved: w.goal.solvedCount,
                onStepCorrect: () => { w.goal.solvedCount++; },
                onComplete: (xpGain) => {
                    mzState.xp += Math.round(xpGain * 1.5);
                    finishMazeClear();
                },
                onAbort: () => {
                    mzState.player.x = prevX;
                    mzState.player.y = prevY;
                    const rem = Math.max(1, w.goal.requiredCount - w.goal.solvedCount);
                    setBanner(`🏁 ゴール解放まであと ${rem}問！もう一度挑戦して突破しよう！`);
                }
            });
        }
    }

    updateMazeHud();
}

function checkEnemyCollision(fallbackX, fallbackY) {
    if (!mzState.active || mzState.paused || mzState.inBattle || mzState.cleared || performance.now() < mzState.player.invincibleUntil) return;
    if (playData.mazeBattle && playData.mazeBattle.active) return;
    const w = mzState.world;
    if (!w) return;
    const enemy = w.enemies.find(e => !e.defeated && e.x === mzState.player.x && e.y === mzState.player.y);
    if (!enemy) return;

    triggerMazeGuardianBattle(enemy, fallbackX, fallbackY);
}

/**
 * 探索クエスト (triggerRogueBattle) と同一ロジックの #game-screen キャラ戦闘を起動
 */
export function triggerMazeGuardianBattle(enemy, fallbackX, fallbackY, customEnemyChar = null) {
    if (!enemy) return false;
    const courseId = mzState.world?.courseId || mzState.courseId || 'normal';
    const floorMap = { easy: 1, normal: 3, daily: 3, hard: 5 };
    const scaleMap = { easy: 1.0, normal: 1.2, daily: 1.2, hard: 1.4 };
    const floorEq = floorMap[courseId] || 1;
    const courseScale = scaleMap[courseId] || 1.0;

    const enemyChar = customEnemyChar || enemy.charData || getRogueEnemyChar(false, floorEq) || { id: '1', name: 'スライム', rarity: 'N', value: 1.0 };
    enemy.charData = enemyChar;

    mzState.autoQueue = [];
    mzState.paused = true;
    mzState.inBattle = true;
    if (mzState.rafId !== null) {
        cancelAnimationFrame(mzState.rafId);
        mzState.rafId = null;
    }

    const calculatedHp = Math.floor(1000 * Number(enemyChar.value || 1.0));
    const sourceQuestions = (mzState.pool && Array.isArray(mzState.pool.questions) && mzState.pool.questions.length > 0)
        ? mzState.pool.questions
        : buildCalcFallbackQuestions(20, mzState.grade || '小3');
    const qList = [...sourceQuestions].sort(() => Math.random() - 0.5);

    const rarityText = `[${enemyChar.rarity || 'N'}] `;
    const bossName = `${rarityText}${enemyChar.name || '番人'}`;
    const iconUrl = isValidImgUrl(enemyChar.imageUrl) ? enemyChar.imageUrl : '👾';

    playData.mazeBattle = {
        active: true,
        enemy,
        enemyChar,
        fallbackX,
        fallbackY,
        courseScale,
        answeredCount: 0,
        correctCount: 0,
        earnedXp: 0,
        recruitedChar: null,
        onComplete: (result) => resumeFromMazeBattle(enemy, fallbackX, fallbackY, result)
    };
    playData.rogueEnemyCharId = null;
    playData.questions = qList;
    playData.qIndex = 0;
    playData.currentBoss = { name: bossName, hp: calculatedHp, icon: iconUrl };
    playData.isRevenge = false;
    playData.activeOaths = [];
    playData.activeReliefs = [];
    playData.isRandom = false;
    playData.isTyping = false;
    playData.isCalculation = false;
    playData.isSurvival = false;
    playData.context = null;

    gameState.score = 0;
    gameState.combo = 0;
    gameState.lives = 3;
    gameState.maxHP = calculatedHp;

    // オトモ先制攻撃判定（探索クエストと完全同一：ATK または ALL 属性で敵HP -15%）
    const passive = getOtomoPassive();
    if (passive.hasAtk) {
        gameState.enemyHP = Math.floor(calculatedHp * 0.85);
        showCutIn('🔥 オトモの先制攻撃！敵HP -15%！', '#f97316');
    } else {
        gameState.enemyHP = calculatedHp;
    }

    const charaStats = getCharaStats();
    gameState.maxTime = 10 * charaStats.time;
    gameState.timeLeft = gameState.maxTime;

    runtimeState.isGameActive = false;
    runtimeState.isPaused = false;
    applyBattleStartHeldItemBuffs();
    playData.bonusExp = 0;
    if (typeof window !== 'undefined' && typeof window.StudyelEngine?.resetBattleFlags === 'function') {
        window.StudyelEngine.resetBattleFlags();
    }
    if (typeof window !== 'undefined' && typeof window.handleTypingInput === 'function') {
        document.removeEventListener('keydown', window.handleTypingInput);
    }

    document.getElementById('mz-screen')?.classList.add('hidden');
    document.getElementById('mz-quiz-overlay')?.classList.add('hidden');
    document.getElementById('pause-overlay')?.classList.add('hidden');
    const gameScreen = document.getElementById('game-screen');
    if (gameScreen) {
        gameScreen.classList.remove('hidden', 'mode-calc');
    }

    document.getElementById('calc-layout')?.classList.add('hidden');
    document.getElementById('ui-calc-answer')?.classList.add('hidden');
    document.getElementById('calc-keypad')?.classList.add('hidden');
    document.getElementById('ui-calc-progress')?.classList.add('hidden');
    document.getElementById('ui-choices')?.classList.remove('hidden');
    document.getElementById('ui-typing-area')?.classList.add('hidden');
    document.getElementById('ui-question')?.classList.remove('hidden');

    const uiScoreSpan = document.getElementById('ui-score');
    if (uiScoreSpan && uiScoreSpan.previousSibling && uiScoreSpan.previousSibling.nodeType === 3) {
        uiScoreSpan.previousSibling.nodeValue = 'SCORE ';
    }
    const uiComboSpan = document.getElementById('ui-combo');
    if (uiComboSpan && uiComboSpan.previousSibling && uiComboSpan.previousSibling.nodeType === 3) {
        uiComboSpan.previousSibling.nodeValue = 'COMBO ';
    }

    const uienemyName = document.getElementById('ui-enemy-name');
    if (uienemyName) uienemyName.innerText = bossName;

    const enemyIcon = document.getElementById('ui-enemy-icon');
    if (enemyIcon) {
        if (isValidImgUrl(iconUrl)) {
            enemyIcon.innerHTML = renderSafeImg(iconUrl, '👾', '', '', { variant: 'full', eager: true });
        } else {
            enemyIcon.innerHTML = iconUrl;
        }
        enemyIcon.classList.remove('shake-anim');
    }

    const enemyBox = document.querySelector('.enemy-visual-box');
    if (enemyBox) enemyBox.classList.remove('anim-paused', 'fade-out');
    const hpFrame = document.querySelector('.enemy-hp-frame');
    if (hpFrame) hpFrame.style.display = '';
    const enemyRow = document.querySelector('.enemy-stats-row');
    if (enemyRow) enemyRow.style.display = '';
    const timerBar = document.getElementById('ui-timer');
    if (timerBar) timerBar.style.width = '100%';
    const timerText = document.getElementById('ui-timer-text');
    if (timerText) timerText.innerText = gameState.maxTime.toFixed(1);

    updateUI();
    startCountdown();
    return true;
}

function resumeFromMazeBattle(enemy, fallbackX, fallbackY, result = {}) {
    if (!mzState.active) return;
    document.getElementById('game-screen')?.classList.add('hidden');
    document.getElementById('result-overlay')?.classList.add('hidden');
    document.getElementById('mz-screen')?.classList.remove('hidden');

    const answered = Math.max(0, Number(result.answeredCount) || 0);
    const correct = Math.max(0, Number(result.correctCount) || 0);
    mzState.quizTotal += answered;
    mzState.quizCorrect += correct;

    if (result.isWin) {
        enemy.defeated = true;
        const gained = Math.max(0, Number(result.earnedXp) || 0);
        mzState.xp += gained;
        addParticles(enemy.x, enemy.y, '#ef4444', 22);
        const charLabel = enemy.charData?.name || '番人';
        const recruitMsg = result.recruitedChar ? `・🎉[${result.recruitedChar.rarity}]仲間GET!` : '';
        setBanner(`⚔️ ${charLabel} を撃破！（+${gained} XP${recruitMsg}）`);
    } else {
        if (typeof fallbackX === 'number' && typeof fallbackY === 'number') {
            mzState.player.x = fallbackX;
            mzState.player.y = fallbackY;
            mzState.player.rx = fallbackX;
            mzState.player.ry = fallbackY;
        }
        mzState.player.invincibleUntil = performance.now() + 2600;
        setBanner(result.retreated
            ? '🏃 番人戦から撤退した！（少しの間むてきだよ）'
            : '💦 番人に敗れて押し戻された！（少しの間むてきだよ）');
    }

    mzState.inBattle = false;
    mzState.paused = false;
    mzState.lastFrameTs = performance.now();
    updateMazeHud();
    updateMazeMuteIcon();
    playBGM('explore');

    if (mzState.active && mzState.rafId === null && typeof requestAnimationFrame === 'function') {
        mzState.rafId = requestAnimationFrame(mazeLoop);
    }
}

function grantRandomMazeItem() {
    const r = Math.random();
    if (r < 0.42) {
        mzState.items.breaker++;
        return '💣壁ブレイカー';
    }
    if (r < 0.8 || !mzState.world?.cfg?.fog) {
        mzState.items.compass++;
        return '🧭コンパス';
    }
    mzState.items.torch++;
    return '🔦たいまつ';
}

function openChargeItemQuiz() {
    if (!mzState.active || mzState.paused || mzState.cleared) return;
    mzState.autoQueue = [];
    openQuizChallenge({
        badge: '📝 勉強してアイテム補給！',
        remaining: 1,
        totalNeeded: 1,
        onStepCorrect: () => {},
        onComplete: (xpGain) => {
            mzState.xp += xpGain;
            const itemName = grantRandomMazeItem();
            setBanner(`✨ 補給成功！${itemName}+1 ＆ +${xpGain} XP！`);
        },
        onAbort: () => setBanner('📝 おしい！またいつでも補給クイズに挑戦できるよ！')
    });
}

function useWallBreaker() {
    if (!mzState.active || mzState.paused || mzState.cleared || mzState.items.breaker <= 0) return;
    const d = MAZE_DIRS.find(it => it.name === mzState.player.dir);
    if (!d) return;
    const tx = mzState.player.x + d.dx;
    const ty = mzState.player.y + d.dy;
    const n = mzState.world.size;
    if (tx <= 0 || ty <= 0 || tx >= n - 1 || ty >= n - 1) {
        playSE('miss');
        setBanner('🧱 外周の壁は壊せないよ！内側の壁に向かって使おう。');
        return;
    }
    if (mzState.world.grid[ty][tx] !== MAZE_TILE.WALL) {
        setBanner('💣 目の前は通路だよ！壊したい壁の方を向いて使おう。');
        return;
    }
    mzState.world.grid[ty][tx] = MAZE_TILE.FLOOR;
    mzState.items.breaker--;
    mzState.wallsBroken++;
    revealAround(tx, ty, 2);
    addParticles(tx, ty, '#f97316', 24);
    playSE('attack');
    setBanner('💥 壁をぶち抜いてショートカットを開通した！');
    updateMazeHud();
}

function useCompass() {
    if (!mzState.active || mzState.paused || mzState.cleared || mzState.items.compass <= 0) return;
    const w = mzState.world;
    const uncollected = w.keys.filter(k => !k.collected);
    const targets = uncollected.length > 0 ? uncollected : [w.goal];
    const { dist, parent } = bfsMazeDistances(w.grid, mzState.player.x, mzState.player.y);
    let best = null;
    let bestD = Infinity;
    for (const t of targets) {
        if (dist[t.y][t.x] >= 0 && dist[t.y][t.x] < bestD) {
            bestD = dist[t.y][t.x];
            best = t;
        }
    }
    if (!best) return;
    mzState.compassPath = reconstructMazePath(parent, best.x, best.y).slice(1, 8);
    mzState.compassUntil = performance.now() + 5000;
    mzState.items.compass--;
    mzState.compassPath.forEach(([px, py]) => { mzState.explored[py][px] = true; });
    playSE('win');
    setBanner(`🧭 ${uncollected.length > 0 ? '最寄りのカギ' : 'ゴール'}への道筋が光った！`);
    updateMazeHud();
}

function useTorch() {
    if (!mzState.active || mzState.paused || mzState.cleared || mzState.items.torch <= 0 || !mzState.world?.cfg?.fog) return;
    mzState.items.torch--;
    mzState.torchBoostUntil = performance.now() + 10000;
    revealAround(mzState.player.x, mzState.player.y, currentVisionRadius());
    addParticles(mzState.player.x, mzState.player.y, '#fde047', 18);
    playSE('win');
    setBanner('🔦 たいまつ発動！10秒間、視界が大きく広がるよ！');
    updateMazeHud();
}

// ============================================================================
// マルチ問対応クイズ出題モーダル（既存 .adv-timer-track / .adv-choice-btn 流用）
// ============================================================================

function openQuizChallenge({ badge, remaining = 1, totalNeeded = 1, alreadySolved = 0, onStepCorrect, onComplete, onAbort }) {
    mzState.paused = true;
    let leftCount = Math.max(1, remaining);
    let currentStep = alreadySolved + 1;
    let totalGainXp = 0;

    const askOne = () => {
        const q = pickNextQuestion(mzState.pool, true);
        const maxTime = 12 + (mzState.otomo.attr === 'TIME' ? 3 : 0);
        let timeLeft = maxTime;
        let resolved = false;

        const elBadge = document.getElementById('mz-quiz-badge');
        const elProg = document.getElementById('mz-quiz-progress');
        const elQ = document.getElementById('mz-quiz-question');
        const elChoices = document.getElementById('mz-quiz-choices');
        const elFb = document.getElementById('mz-quiz-feedback');
        const elFill = document.getElementById('mz-quiz-timer-fill');
        const elTText = document.getElementById('mz-quiz-time-text');
        const elHint = document.getElementById('mz-quiz-speed-hint');

        if (elBadge) elBadge.textContent = badge;
        if (elProg) elProg.textContent = totalNeeded > 1 ? `第 ${currentStep} / ${totalNeeded} 問` : (q.subject || 'クイズ');
        if (elQ) elQ.textContent = q.q || '問題';
        if (elFb) elFb.classList.add('hidden');
        if (elChoices) elChoices.innerHTML = '';

        const updateBar = () => {
            const pct = Math.max(0, (timeLeft / maxTime) * 100);
            if (elFill) {
                elFill.style.width = `${pct}%`;
                elFill.classList.toggle('danger', pct <= 30);
            }
            if (elTText) elTText.textContent = `${Math.max(0, timeLeft).toFixed(1)}秒`;
            if (elHint) {
                elHint.textContent = pct >= 70 ? '⚡ FASTボーナス圏内！' : (pct >= 35 ? '✨ NORMAL圏内' : '⏱ いそげ！');
            }
        };
        updateBar();

        const finishOne = (isCorrect, isTimeout = false) => {
            if (resolved) return;
            resolved = true;
            if (mzState.quizTimerId !== null) {
                clearInterval(mzState.quizTimerId);
                mzState.quizTimerId = null;
            }
            mzState.quizTotal++;

            const res = recordAnswerResult({
                question: q,
                isCorrect,
                timeLeft,
                maxTime,
                combo: mzState.streak
            });

            if (elChoices) {
                Array.from(elChoices.children).forEach(btn => {
                    btn.disabled = true;
                    if (btn.dataset.choice === String(q.a)) btn.classList.add('correct');
                });
            }

            if (isCorrect) {
                playSE('correct');
                mzState.quizCorrect++;
                mzState.streak++;
                const stepXp = Math.round(180 * res.speed.factor * res.gradeMultiplier * res.studyelXpMult * (mzState.otomo.attr === 'EXP' ? 1.25 : 1.0));
                totalGainXp += stepXp;
                let bonusText = '';
                if (mzState.streak > 0 && mzState.streak % 3 === 0) {
                    const got = grantRandomMazeItem();
                    bonusText = ` ／ 3連続正解で${got}+1！`;
                }
                if (elFb) {
                    elFb.className = 'mz-quiz-feedback is-ok';
                    elFb.textContent = `⭕ 正解！（${res.speed.rank}）+${stepXp} XP${bonusText}`;
                    elFb.classList.remove('hidden');
                }
                if (typeof onStepCorrect === 'function') onStepCorrect();

                leftCount--;
                currentStep++;
                scheduleMzTimeout(() => {
                    if (leftCount > 0 && mzState.active) {
                        askOne();
                    } else {
                        document.getElementById('mz-quiz-overlay')?.classList.add('hidden');
                        mzState.paused = false;
                        mzState.quizContext = null;
                        mzState.lastFrameTs = performance.now();
                        if (typeof onComplete === 'function') onComplete(totalGainXp);
                        updateMazeHud();
                    }
                }, 620);
            } else {
                playSE('miss');
                mzState.streak = 0;
                if (elFb) {
                    elFb.className = 'mz-quiz-feedback is-ng';
                    elFb.textContent = isTimeout
                        ? `⏱ 時間切れ！ 正解は「${q.a}」`
                        : `❌ おしい！ 正解は「${q.a}」`;
                    elFb.classList.remove('hidden');
                }
                scheduleMzTimeout(() => {
                    document.getElementById('mz-quiz-overlay')?.classList.add('hidden');
                    mzState.paused = false;
                    mzState.quizContext = null;
                    mzState.lastFrameTs = performance.now();
                    if (typeof onAbort === 'function') onAbort();
                    updateMazeHud();
                }, 1150);
            }
        };

        const choices = Array.isArray(q.choices) ? q.choices : [];
        choices.forEach((choiceText) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'adv-choice-btn';
            btn.dataset.choice = String(choiceText);
            btn.textContent = String(choiceText);
            btn.addEventListener('click', () => {
                const ok = String(choiceText) === String(q.a);
                if (!ok) btn.classList.add('wrong');
                finishOne(ok, false);
            });
            elChoices?.appendChild(btn);
        });

        mzState.quizContext = {
            chooseIndex: (i) => {
                const btn = elChoices?.children?.[i];
                if (btn && !btn.disabled) btn.click();
            }
        };

        if (mzState.quizTimerId !== null) clearInterval(mzState.quizTimerId);
        mzState.quizTimerId = setInterval(() => {
            timeLeft -= 0.1;
            updateBar();
            if (timeLeft <= 0) finishOne(false, true);
        }, 100);

        document.getElementById('mz-quiz-overlay')?.classList.remove('hidden');
    };

    askOne();
}

// ============================================================================
// クリア処理・セーブ・リザルト
// ============================================================================

function finishMazeClear() {
    mzState.cleared = true;
    mzState.autoQueue = [];
    stopBGM();
    playSE('win');
    addParticles(mzState.world.goal.x, mzState.world.goal.y, '#fbbf24', 32);

    const w = mzState.world;
    const cfg = w.cfg;
    const acc = mzState.quizTotal > 0 ? Math.round((mzState.quizCorrect / mzState.quizTotal) * 100) : 100;
    const targetSec = cfg.targetSec * (mzState.otomo.attr === 'TIME' ? 1.2 : 1.0);
    const rank = (mzState.elapsedSec <= targetSec && acc >= 85)
        ? 'S'
        : (acc >= 70 && mzState.elapsedSec <= targetSec * 1.45 ? 'A' : (acc >= 50 ? 'B' : 'C'));
    const rankMult = rank === 'S' ? 1.5 : (rank === 'A' ? 1.25 : (rank === 'B' ? 1.0 : 0.85));
    const otomoMult = mzState.otomo.attr === 'EXP' ? 1.25 : 1.0;
    const clearBonus = Math.round(cfg.baseXp * rankMult * otomoMult);
    const totalXp = Math.min(7500, mzState.xp + clearBonus);
    mzState.xp = totalXp;

    // 永続記録更新
    const st = ensureMazeState();
    st.clears[cfg.id] = (st.clears[cfg.id] || 0) + 1;
    st.totalChests = (st.totalChests || 0) + mzState.chestsOpened;
    st.totalQuizzesSolved = (st.totalQuizzesSolved || 0) + mzState.quizCorrect;
    st.wallsBroken = (st.wallsBroken || 0) + mzState.wallsBroken;

    const clearSec = Math.round(mzState.elapsedSec * 10) / 10;
    if (cfg.id === 'daily') {
        const today = getDailyMazeKey();
        if (st.dailyClearedDate !== today || st.dailyBestSec === null || clearSec < st.dailyBestSec) {
            st.dailyClearedDate = today;
            st.dailyBestSec = clearSec;
        }
    } else if (st.bestTime[cfg.id] === null || clearSec < st.bestTime[cfg.id]) {
        st.bestTime[cfg.id] = clearSec;
    }

    mzState.lastClearSummary = {
        courseId: cfg.id,
        seed: w.seed,
        clearSec,
        steps: mzState.steps
    };

    const redPages = rank === 'S' ? 2 : 1;
    const bluePages = rank === 'S' ? 2 : 1;
    finalizeAdventurePlay({ earnedXp: totalXp, isWin: true, redPages, bluePages });

    const sec = Math.floor(clearSec);
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    const elRank = document.getElementById('mz-res-rank');
    const elSub = document.getElementById('mz-res-sub');
    const elTime = document.getElementById('mz-res-time');
    const elSteps = document.getElementById('mz-res-steps');
    const elQuiz = document.getElementById('mz-res-quiz');
    const elXp = document.getElementById('mz-res-xp');
    const elGhost = document.getElementById('mz-res-ghost-msg');

    if (elRank) elRank.textContent = rank;
    if (elSub) elSub.textContent = `${cfg.label} 突破！（📕+${redPages} 📘+${bluePages}）`;
    if (elTime) elTime.textContent = `${mm}:${ss}`;
    if (elSteps) elSteps.textContent = `${mzState.steps}歩`;
    if (elQuiz) elQuiz.textContent = `${mzState.quizCorrect} / ${mzState.quizTotal} (${acc}%)`;
    if (elXp) elXp.textContent = `+${totalXp.toLocaleString()} XP`;
    if (elGhost) {
        if (mzState.friendGhost && mzState.friendGhost.clearSec) {
            const beat = clearSec <= mzState.friendGhost.clearSec;
            elGhost.textContent = beat
                ? `🏆 フレンド記録（${mzState.friendGhost.clearSec.toFixed(1)}秒）を上回った！`
                : `🤝 フレンド記録（${mzState.friendGhost.clearSec.toFixed(1)}秒）まであと ${(clearSec - mzState.friendGhost.clearSec).toFixed(1)}秒！`;
        } else {
            elGhost.textContent = `シード #${w.seed}（QRで友達と同じ迷路を勝負できるよ！）`;
        }
    }

    updateMazeHud();
    scheduleMzTimeout(() => {
        document.getElementById('mz-result-overlay')?.classList.remove('hidden');
    }, 350);
}

// ============================================================================
// 60fps Canvas 描画ループ（50ms dtクランプ・2頭身アバター描画）
// ============================================================================

function drawMazeCanvas(now) {
    const canvas = document.getElementById('mz-canvas');
    if (!canvas || !mzState.world) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = mzState.world;
    const n = w.size;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.max(240, Math.floor(rect.width * dpr));
    const pxH = Math.max(240, Math.floor(rect.height * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
    }

    const isLight = typeof document !== 'undefined' && document.body.classList.contains('theme-light');
    const colBg = isLight ? '#e2e8f0' : '#0b1220';
    const colWall = isLight ? '#475569' : '#1e293b';
    const colWallTop = isLight ? '#64748b' : '#334155';
    const colFloor = isLight ? '#f8fafc' : '#111827';
    const colFloorAlt = isLight ? '#f1f5f9' : '#0f172a';
    const colFog = isLight ? '#cbd5e1' : '#030712';
    const colDim = isLight ? 'rgba(15,23,42,0.34)' : 'rgba(2,6,23,0.62)';

    ctx.fillStyle = colBg;
    ctx.fillRect(0, 0, pxW, pxH);

    const tile = pxW / n;
    const visR = currentVisionRadius();
    const pulse = Math.sin(now / 260) * 0.5 + 0.5;

    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const sx = x * tile;
            const sy = y * tile;
            const distP = Math.hypot(x - mzState.player.x, y - mzState.player.y);
            const inSight = !w.cfg.fog || distP <= visR + 0.45;
            const seen = mzState.explored[y][x];
            if (w.cfg.fog && !seen && !inSight) {
                ctx.fillStyle = colFog;
                ctx.fillRect(sx, sy, tile + 0.5, tile + 0.5);
                continue;
            }
            if (w.grid[y][x] === MAZE_TILE.WALL) {
                ctx.fillStyle = colWall;
                ctx.fillRect(sx, sy, tile + 0.5, tile + 0.5);
                ctx.fillStyle = colWallTop;
                ctx.fillRect(sx + tile * 0.08, sy + tile * 0.08, tile * 0.84, tile * 0.72);
            } else {
                ctx.fillStyle = (x + y) % 2 === 0 ? colFloor : colFloorAlt;
                ctx.fillRect(sx, sy, tile + 0.5, tile + 0.5);
            }
            if (w.cfg.fog && !inSight && seen) {
                ctx.fillStyle = colDim;
                ctx.fillRect(sx, sy, tile + 0.5, tile + 0.5);
            }
        }
    }

    // コンパス経路
    if (now < mzState.compassUntil && mzState.compassPath.length > 0) {
        mzState.compassPath.forEach(([px, py]) => {
            ctx.fillStyle = `rgba(250, 204, 21, ${0.28 + pulse * 0.34})`;
            ctx.beginPath();
            ctx.arc((px + 0.5) * tile, (py + 0.5) * tile, tile * 0.28, 0, Math.PI * 2);
            ctx.fill();
        });
    }

    const drawEmoji = (gx, gy, emoji, bgColor = null, bob = false) => {
        const distP = Math.hypot(gx - mzState.player.x, gy - mzState.player.y);
        const inSight = !w.cfg.fog || distP <= visR + 0.45;
        if (w.cfg.fog && !mzState.explored[gy][gx] && !inSight) return;
        const cx = (gx + 0.5) * tile;
        const cy = (gy + 0.5) * tile + (bob ? Math.sin(now / 280 + gx) * tile * 0.06 : 0);
        if (bgColor) {
            ctx.fillStyle = bgColor;
            ctx.beginPath();
            ctx.arc(cx, (gy + 0.5) * tile, tile * 0.38, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.font = `${Math.max(12, Math.floor(tile * 0.62))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(emoji, cx, cy);
    };

    w.warps.forEach(wp => drawEmoji(wp.x, wp.y, '🌀', `${wp.color}44`, false));
    w.torches.forEach(t => drawEmoji(t.x, t.y, t.lit ? '🔥' : '🔦', t.lit ? 'rgba(251,191,36,0.35)' : null, !t.lit));
    w.gates.forEach(g => { if (!g.opened) drawEmoji(g.x, g.y, '🔒', 'rgba(56,189,248,0.28)', false); });
    w.monuments.forEach(m => { if (!m.cleared) drawEmoji(m.x, m.y, '📘', 'rgba(168,85,247,0.26)', true); });
    w.chests.forEach(c => { if (!c.opened) drawEmoji(c.x, c.y, '🎁', 'rgba(34,197,94,0.24)', true); });
    w.keys.forEach(k => { if (!k.collected) drawEmoji(k.x, k.y, '🗝️', `rgba(245,158,11,${0.25 + pulse * 0.25})`, true); });

    const allKeysGot = w.keys.every(k => k.collected);
    drawEmoji(w.goal.x, w.goal.y, '🏁', allKeysGot ? `rgba(250,204,21,${0.36 + pulse * 0.34})` : 'rgba(148,163,184,0.25)', allKeysGot);

    w.enemies.forEach(e => {
        if (e.defeated) return;
        const distP = Math.hypot(e.x - mzState.player.x, e.y - mzState.player.y);
        if (w.cfg.fog && distP > visR + 0.5) return;
        const cx = (e.rx + 0.5) * tile;
        const cy = (e.ry + 0.5) * tile;
        const r = tile * 0.4;
        ctx.fillStyle = 'rgba(239,68,68,0.34)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        if (e._thumbImg && e._thumbImg.complete && e._thumbImg.naturalWidth > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
            ctx.clip();
            const d = r * 1.76;
            ctx.drawImage(e._thumbImg, cx - d / 2, cy - d / 2, d, d);
            ctx.restore();
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = Math.max(1.5, tile * 0.06);
            ctx.beginPath();
            ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
            ctx.stroke();
        } else {
            ctx.font = `${Math.max(12, Math.floor(tile * 0.62))}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('👾', cx, cy);
        }
    });

    // オトモ
    if (mzState.otomo.x !== mzState.player.x || mzState.otomo.y !== mzState.player.y) {
        ctx.font = `${Math.max(11, Math.floor(tile * 0.44))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(mzState.otomo.icon, (mzState.otomo.rx + 0.5) * tile, (mzState.otomo.ry + 0.5) * tile);
    }

    // プレイヤー（Ver 13.3.0 2頭身アバターSVG画像）
    const blink = now < mzState.player.invincibleUntil && Math.floor(now / 100) % 2 === 0;
    if (!blink) {
        const pcx = (mzState.player.rx + 0.5) * tile;
        const pcy = (mzState.player.ry + 0.5) * tile;
        if (_cachedAvatarImg && _cachedAvatarImg.complete && _cachedAvatarImg.naturalWidth > 0) {
            const s = tile * 0.96;
            ctx.drawImage(_cachedAvatarImg, pcx - s / 2, pcy - s / 2, s, s);
        } else {
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(pcx, pcy, tile * 0.36, 0, Math.PI * 2);
            ctx.fill();
        }
        // 向いている方向の目印
        const d = MAZE_DIRS.find(it => it.name === mzState.player.dir);
        if (d) {
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.arc(pcx + d.dx * tile * 0.42, pcy + d.dy * tile * 0.42, Math.max(2.2, tile * 0.08), 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // パーティクル
    for (const p of mzState.particles) {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x * tile, p.y * tile, Math.max(2, tile * 0.09), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
}

function mazeLoop(now) {
    if (!mzState.active || mzState.inBattle) {
        mzState.rafId = null;
        return;
    }
    const dt = Math.min(0.05, Math.max(0, (now - mzState.lastFrameTs) / 1000));
    mzState.lastFrameTs = now;

    if (mzState.world && !mzState.paused && !mzState.cleared) {
        mzState.elapsedSec += dt;
        const lerp = Math.min(1, dt * 16);
        mzState.player.rx += (mzState.player.x - mzState.player.rx) * lerp;
        mzState.player.ry += (mzState.player.y - mzState.player.ry) * lerp;
        mzState.otomo.rx += (mzState.otomo.x - mzState.otomo.rx) * (lerp * 0.7);
        mzState.otomo.ry += (mzState.otomo.y - mzState.otomo.ry) * (lerp * 0.7);

        if (mzState.autoQueue.length > 0) {
            mzState.autoStepAcc += dt;
            if (mzState.autoStepAcc >= 0.12) {
                mzState.autoStepAcc = 0;
                const [nx, ny] = mzState.autoQueue.shift();
                const dx = nx - mzState.player.x;
                const dy = ny - mzState.player.y;
                const dObj = MAZE_DIRS.find(it => it.dx === dx && it.dy === dy);
                if (dObj) tryMove(dObj.name, true);
                else mzState.autoQueue = [];
            }
        }

        for (const e of mzState.world.enemies) {
            if (e.defeated || mzState.inBattle) continue;
            e.rx += (e.x - e.rx) * (lerp * 0.6);
            e.ry += (e.y - e.ry) * (lerp * 0.6);
            e.moveAcc += dt;
            if (e.moveAcc >= 0.95) {
                e.moveAcc = 0;
                const validDirs = MAZE_DIRS.filter(d => {
                    const tx = e.x + d.dx;
                    const ty = e.y + d.dy;
                    if (mzState.world.grid[ty]?.[tx] !== MAZE_TILE.FLOOR) return false;
                    if (tx === mzState.world.goal.x && ty === mzState.world.goal.y) return false;
                    if (mzState.world.gates.some(g => !g.opened && g.x === tx && g.y === ty)) return false;
                    return true;
                });
                if (validDirs.length > 0) {
                    const sameDir = validDirs.find(d => d === MAZE_DIRS[e.dir]);
                    const pick = (sameDir && Math.random() < 0.65)
                        ? sameDir
                        : validDirs[Math.floor(Math.random() * validDirs.length)];
                    e.dir = MAZE_DIRS.indexOf(pick);
                    e.x += pick.dx;
                    e.y += pick.dy;
                    if (e.x === mzState.player.x && e.y === mzState.player.y) {
                        checkEnemyCollision(mzState.otomo.x, mzState.otomo.y);
                    }
                }
            }
        }

        mzState.hudAcc += dt;
        if (mzState.hudAcc >= 0.25) {
            mzState.hudAcc = 0;
            updateMazeHud();
        }
    }

    for (let i = mzState.particles.length - 1; i >= 0; i--) {
        const p = mzState.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= dt * 2.2;
        if (p.life <= 0) mzState.particles.splice(i, 1);
    }

    drawMazeCanvas(now);
    if (mzState.active && !mzState.inBattle) {
        mzState.rafId = requestAnimationFrame(mazeLoop);
    } else {
        mzState.rafId = null;
    }
}

export function initMazeEngine() {
    if (_initialized) return;
    _initialized = true;
    registerShareHandler('maze', (decoded) => applyIncomingMazeShare(decoded));
}

export const MazeEngine = {
    init: initMazeEngine,
    openSetup: openMazeSetup,
    closeSetup: closeMazeSetup,
    generateWorld: generateMazeWorld,
    triggerGuardianBattle: triggerMazeGuardianBattle,
    getState: () => mzState,
    courses: MAZE_COURSES
};
