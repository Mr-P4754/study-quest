// ============================================================================
// js/karuta-engine.js
// Ver 13.4.0: 『🎴 カルタクエスト（百人一首）』メインエンジン
// ・小倉百人一首 全100首・公式五色20首分類（A青/Bピンク/C黄/D緑/Eオレンジ）
// ・読み札・取り札は歴史的仮名遣い表記（ひらがな/漢字・縦書き/横書き切替）
// ・上の句と下の句の間に正確な2秒間合い（字幕＆Web Speech API音声双方）
// ・既存アドベンチャー共通タイム残量バー（.adv-timer-track / .adv-timer-fill）を流用
// ・スタディエル（文系）・キャラファーム・タイクーンBC・国語成績表・QRゴースト連動
// ============================================================================

import {
    gameState,
    runtimeState,
    saveGame,
    getDefaultKarutaState,
    normalizeKarutaState
} from './state.js?v=13.4.2';
import { escapeHtml } from './core/dom-utils.js?v=13.4.2';

import {
    playSE,
    stopBGM
} from './utils.js?v=13.4.2';

import {
    closeAllCategoryModals,
    returnToCurrentCategory,
    showAlert,
    showConfirm
} from './ui-manager.js?v=13.4.2';

import { generateAvatarSvg } from './avatar-engine.js?v=13.4.2';

import {
    recordAnswerResult,
    finalizeAdventurePlay
} from './quiz-adapter.js?v=13.4.2';

import {
    openQrShareModal,
    registerShareHandler,
    packAvatarCode,
    unpackAvatarCode
} from './qr-share-core.js?v=13.4.2';

import {
    openAdventureTutorial,
    maybeShowFirstTimeTutorial,
    maybeRunFirstTimeSpotlight
} from './adventure-tutorial.js?v=13.4.2';

import {
    KARUTA_KAMI_SHIMO_GAP_MS,
    KARUTA_COLOR_META,
    KARUTA_CPU_LEVELS,
    KARUTA_SPEED_MS,
    KARUTA_POEMS,
    KARUTA_KIMARIJI_100,
    KARUTA_KIMARIJI_BY_COLOR,
    KARUTA_CARD_SETS,
    getKarutaPoemsBySet,
    computeKarutaKimarijiMap,
    getPoemMasteryLevel,
    bumpPoemMastery
} from './adventure/karuta-defs.js?v=13.4.2';

import { createMazeRng } from './adventure/maze-defs.js?v=13.4.2';

let _initialized = false;
let _domMounted = false;

const krState = {
    mode: 'versus',      // 'versus' | 'timeattack'
    setId: 'blue',
    cpuLevel: 'easy',
    rounds: 10,
    friendGhost: null,   // { setId, seed, score, avgMs, avatar, msg }

    active: false,
    playing: false,
    seed: 123456,
    activePool: [],
    activeKimariji: new Map(),
    deckQueue: [],
    boardCards: [],
    currentPoem: null,
    roundIndex: 0,
    totalRounds: 10,

    playerScore: 0,
    cpuScore: 0,
    combo: 0,
    bestCombo: 0,
    misses: 0,
    lockUntil: 0,
    reactionSamples: [],
    kimarijiReachedAt: 0,
    roundStartAt: 0,
    newMastered: 0,
    xpEarned: 0,

    lastRevealedKami: '',
    lastRevealedShimo: '',
    inGapPause: false,
    gapAccumMs: 0,
    remainMs: 0,
    totalLimitMs: 0,
    speechToken: 0,
    activeUtterance: null,
    speechGapTimer: null,
    speechStartTimer: null,
    speechEndTimer: null,
    shimoStartTimer: null,
    onVoiceCancelledDuringRound: null,

    typeTimer: null,
    gapTimer: null,
    remainTimer: null,
    nextRoundTimer: null,
    toastTimer: null,

    zukanColor: 'all',
    detailPoem: null,
    lastResultSummary: null
};

function ensureKarutaState() {
    if (!gameState.karuta || typeof gameState.karuta !== 'object') {
        gameState.karuta = getDefaultKarutaState();
    } else {
        gameState.karuta = normalizeKarutaState(gameState.karuta);
    }
    return gameState.karuta;
}

function getPrefs() {
    return ensureKarutaState().prefs;
}

function isKarutaSpeechSupported() {
    return typeof window !== 'undefined'
        && 'speechSynthesis' in window
        && typeof SpeechSynthesisUtterance !== 'undefined';
}

function getKarutaSpeechRate(speed) {
    return speed === 'slow' ? 0.84 : (speed === 'fast' ? 1.15 : 0.96);
}

function stopKarutaSpeech() {
    krState.speechToken++;
    krState.activeUtterance = null;
    if (krState.speechGapTimer !== null) {
        clearTimeout(krState.speechGapTimer);
        krState.speechGapTimer = null;
    }
    if (krState.speechStartTimer !== null) {
        clearTimeout(krState.speechStartTimer);
        krState.speechStartTimer = null;
    }
    if (krState.speechEndTimer !== null) {
        clearTimeout(krState.speechEndTimer);
        krState.speechEndTimer = null;
    }
    if (krState.shimoStartTimer !== null) {
        clearTimeout(krState.shimoStartTimer);
        krState.shimoStartTimer = null;
    }
    try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
        }
    } catch (e) {}
}

/**
 * Web Speech API 単体読み上げ（図鑑詳細・もう一回読むボタン用）
 * 上の句終了後、正確に KARUTA_KAMI_SHIMO_GAP_MS = 2,000ms 空けて下の句を読み上げ
 * ※BGM全体ミュート(runtimeState.isMuted)とは独立し、カルタの読み上げ設定(prefs.voice)のみで制御
 */
function speakPoemWithTwoSecondGap(poem, force = false) {
    if (!poem) return;
    const prefs = getPrefs();
    if (!force && !prefs.voice) return;
    if (!isKarutaSpeechSupported()) return;

    stopKarutaSpeech();
    const myToken = krState.speechToken;
    const rate = getKarutaSpeechRate(prefs.speed);

    try {
        const u1 = new SpeechSynthesisUtterance(poem.kamiSpeech.replace(/\s+/g, '、'));
        u1.lang = 'ja-JP';
        u1.rate = rate;
        u1.pitch = 1.0;
        krState.activeUtterance = u1;

        u1.onend = () => {
            if (krState.speechToken !== myToken) return;
            krState.speechGapTimer = setTimeout(() => {
                krState.speechGapTimer = null;
                if (krState.speechToken !== myToken) return;
                try {
                    const u2 = new SpeechSynthesisUtterance(poem.shimoSpeech.replace(/\s+/g, '、'));
                    u2.lang = 'ja-JP';
                    u2.rate = rate;
                    u2.pitch = 1.0;
                    krState.activeUtterance = u2;
                    window.speechSynthesis.speak(u2);
                } catch (e) {}
            }, KARUTA_KAMI_SHIMO_GAP_MS);
        };

        window.speechSynthesis.speak(u1);
    } catch (e) {}
}

function clearAllKarutaTimers() {
    if (krState.typeTimer !== null) {
        clearInterval(krState.typeTimer);
        krState.typeTimer = null;
    }
    if (krState.gapTimer !== null) {
        clearTimeout(krState.gapTimer);
        krState.gapTimer = null;
    }
    if (krState.remainTimer !== null) {
        clearInterval(krState.remainTimer);
        krState.remainTimer = null;
    }
    if (krState.nextRoundTimer !== null) {
        clearTimeout(krState.nextRoundTimer);
        krState.nextRoundTimer = null;
    }
    if (krState.toastTimer !== null) {
        clearTimeout(krState.toastTimer);
        krState.toastTimer = null;
    }
    krState.onVoiceCancelledDuringRound = null;
    krState.inGapPause = false;
    stopKarutaSpeech();
}

function shuffleWithRng(arr, rng) {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

function countMasteredPoems(masteryStr) {
    if (typeof masteryStr !== 'string') return 0;
    let c = 0;
    for (let i = 0; i < masteryStr.length; i++) {
        if (masteryStr[i] !== '0') c++;
    }
    return c;
}

// ============================================================================
// QR ゴースト共有 (?sq_share=karuta:1:...)
// ============================================================================

function buildKarutaQrPayload() {
    const sum = krState.lastResultSummary;
    return {
        v: 1,
        st: sum?.setId || krState.setId || 'blue',
        s: sum?.seed || krState.seed || 123456,
        sc: sum ? sum.playerScore : 0,
        av: sum ? sum.avgMs : 0,
        a: packAvatarCode()
    };
}

function applyIncomingKarutaShare(decoded) {
    if (!decoded || !decoded.data) {
        showAlert('⚠️ かるたQRデータの読み込みに失敗しました。');
        return false;
    }
    const d = decoded.data;
    const validSet = KARUTA_CARD_SETS.some(s => s.id === d.st) ? d.st : 'blue';
    const seed = Math.abs(parseInt(d.s, 10) || 123456);
    const { avatar, msg } = unpackAvatarCode(d.a);
    krState.friendGhost = {
        setId: validSet,
        seed,
        score: Math.max(0, parseInt(d.sc, 10) || 0),
        avgMs: Math.max(0, parseInt(d.av, 10) || 0),
        avatar,
        msg: msg || '百人一首で早取り勝負しよう！'
    };
    krState.setId = validSet;
    playSE('win');
    openKarutaSetup();
    return true;
}

// ============================================================================
// 遅延DOMマウント（strict `kr-` IDプレフィックス）
// ============================================================================

function ensureDomMounted() {
    if (_domMounted) return;
    _domMounted = true;

    const root = document.getElementById('adventure-modes-root') || document.body;

    // 1. セットアップモーダル (#kr-setup-overlay)
    const setupOverlay = document.createElement('div');
    setupOverlay.id = 'kr-setup-overlay';
    setupOverlay.className = 'overlay overlay-z250 hidden';
    setupOverlay.innerHTML = `
        <div class="modal modal-w450 kr-setup-modal">
            <div class="kr-setup-header">
                <h2 class="kr-setup-title">🎴 カルタクエスト</h2>
                <div class="kr-setup-header-actions">
                    <button type="button" id="kr-open-zukan-btn" class="kr-zukan-pill">📖 図鑑</button>
                    <button type="button" id="kr-setup-help-btn" class="kr-help-pill" title="あそびかた">❓</button>
                    <button type="button" id="kr-setup-close-x" class="modal-close-icon" aria-label="閉じる">✕</button>
                </div>
            </div>

            <div id="kr-friend-banner" class="adv-friend-banner hidden">
                <div id="kr-friend-avatar" style="width:40px;height:40px;flex-shrink:0;"></div>
                <div style="flex:1;min-width:0;">
                    <div style="font-weight:800;color:#059669;">🤝 フレンドかるたに挑戦中！</div>
                    <div id="kr-friend-desc" style="font-size:0.74rem;"></div>
                </div>
                <button type="button" id="kr-friend-clear-btn" class="adv-icon-btn" style="min-height:30px;font-size:0.72rem;">解除</button>
            </div>

            <div class="kr-mode-tabs">
                <button type="button" class="kr-mode-tab active" data-kr-mode="versus">⚔️ CPU対戦</button>
                <button type="button" class="kr-mode-tab" data-kr-mode="timeattack">⏱️ タイムアタック</button>
            </div>

            <div class="adv-setup-grid">
                <div class="adv-form-row">
                    <label for="kr-set-select">🌈 札セット</label>
                    <select id="kr-set-select" class="adv-select"></select>
                </div>
                <div id="kr-setup-row-2" class="kr-setup-row-2">
                    <div id="kr-cpu-row" class="adv-form-row">
                        <label for="kr-cpu-select">🤖 つよさ</label>
                        <select id="kr-cpu-select" class="adv-select">
                            <option value="easy">🌱 みならい(6枚)</option>
                            <option value="normal">🔥 だんい(9枚)</option>
                            <option value="hard">⚡ めいじん(12枚)</option>
                        </select>
                    </div>
                    <div class="adv-form-row">
                        <label for="kr-rounds-select">📜 出題数</label>
                        <select id="kr-rounds-select" class="adv-select">
                            <option value="10">10首勝負</option>
                            <option value="20">20首フル</option>
                        </select>
                    </div>
                </div>
            </div>

            <details id="kr-advanced-details" class="kr-advanced-details">
                <summary class="kr-advanced-summary">
                    <span>⚙️ 表示・読み上げ設定</span>
                    <span id="kr-adv-summary" class="kr-adv-summary-tag">音声ON・縦・仮名</span>
                </summary>
                <div class="kr-advanced-body">
                    <div class="adv-form-row">
                        <label for="kr-speed-select">📣 読み上げテンポ</label>
                        <select id="kr-speed-select" class="adv-select">
                            <option value="slow">🐢 ゆっくり</option>
                            <option value="normal">✨ ふつう</option>
                            <option value="fast">⚡ はやい</option>
                        </select>
                    </div>
                    <div class="kr-assist-row">
                        <button type="button" id="kr-pref-voice" class="kr-assist-btn">🗣️ 音声: ON</button>
                        <button type="button" id="kr-pref-kana" class="kr-assist-btn">あ 仮名</button>
                        <button type="button" id="kr-pref-vertical" class="kr-assist-btn">🀄 縦書き</button>
                        <button type="button" id="kr-pref-hint" class="kr-assist-btn">✨ 決まり字: ON</button>
                    </div>
                </div>
            </details>

            <button type="button" id="kr-start-btn" class="kr-start-cta">🎴 スタート！</button>

            <div class="kr-sub-actions">
                <button type="button" id="kr-qr-btn" class="menu-btn btn-orange">📷 QR対戦</button>
                <button type="button" id="kr-setup-close-btn" class="menu-btn btn-gray">閉じる</button>
            </div>
        </div>
    `;
    root.appendChild(setupOverlay);

    // 2. メインかるた画面 (#kr-screen) — 残時間・何問目・読み札・取り札・お互いの札数のみの極シンプル構成
    const screen = document.createElement('div');
    screen.id = 'kr-screen';
    screen.className = 'adv-screen kr-screen hidden';
    screen.innerHTML = `
        <header class="adv-header">
            <div class="kr-hdr-scores">
                <span id="kr-hdr-player" class="kr-hdr-pill is-player">🟠 自分 0</span>
                <span id="kr-hdr-cpu" class="kr-hdr-pill is-cpu">🔵 CPU 0</span>
                <span id="kr-hdr-prog" class="kr-hdr-pill is-prog">1 / 10</span>
            </div>
            <div style="display:flex;gap:5px;flex-shrink:0;">
                <button type="button" id="kr-btn-voice-toggle" class="adv-icon-btn" title="読み上げ音声ON/OFF">🗣️</button>
                <button type="button" id="kr-btn-exit" class="adv-icon-btn" title="やめる">✕</button>
            </div>
        </header>

        <main class="kr-play-body">
            <!-- 残時間バー（既存の .adv-timer-track / .adv-timer-fill を流用・2秒間合い中は一時停止） -->
            <div id="kr-timer-wrap" class="kr-timer-row">
                <div class="adv-timer-track">
                    <div id="kr-timer-fill" class="adv-timer-fill"></div>
                </div>
                <span id="kr-timer-sec" class="kr-timer-sec">--</span>
            </div>

            <!-- 読み札の文言表示（歴史的仮名遣い：上の句 → 2秒間合い → 下の句） -->
            <section id="kr-yomi-box" class="kr-yomi-box">
                <button type="button" id="kr-btn-replay" class="kr-yomi-replay-btn" title="もう一回読む" aria-label="もう一回読む">🔊</button>
                <div id="kr-yomi-kami" class="kr-yomi-kami">準備中…</div>
                <div id="kr-yomi-shimo" class="kr-yomi-shimo"></div>
            </section>

            <!-- 畳ボード（和紙取り札：自分＝半透明オレンジ／CPU＝半透明ブルー） -->
            <section class="kr-tatami-board">
                <div id="kr-otetsuki-toast" class="kr-otetsuki-toast hidden">💦 お手つき！</div>
                <div id="kr-cards-grid" class="kr-cards-grid"></div>
            </section>
        </main>
    `;
    root.appendChild(screen);

    // 3. 試合結果オーバーレイ (#kr-result-overlay)
    const resultOverlay = document.createElement('div');
    resultOverlay.id = 'kr-result-overlay';
    resultOverlay.className = 'overlay overlay-z260 hidden';
    resultOverlay.innerHTML = `
        <div class="modal modal-w450">
            <h2 id="kr-res-title" style="margin:0;color:#b45309;">🏆 あなたの勝ち！</h2>
            <div id="kr-res-scoreline" style="font-size:1.05rem;font-weight:900;margin:6px 0;"></div>
            <div class="mz-result-grid">
                <div class="mz-result-cell">平均反応タイム<b id="kr-res-avg">--</b></div>
                <div class="mz-result-cell">最大コンボ / お手つき<b id="kr-res-combo">0 / 0</b></div>
                <div class="mz-result-cell">初習得（図鑑）<b id="kr-res-new" style="color:#16a34a;">+0首</b></div>
                <div class="mz-result-cell">合計獲得XP<b id="kr-res-xp" style="color:#d97706;">+0 XP</b></div>
            </div>
            <div id="kr-res-ghost" style="font-size:0.8rem;font-weight:700;color:#059669;margin-bottom:8px;"></div>
            <div class="adv-btn-row">
                <button type="button" id="kr-res-share-btn" class="menu-btn btn-orange">📷 かるた挑戦状QRを作る</button>
                <button type="button" id="kr-res-again-btn" class="menu-btn btn-green">🔁 もう一勝負！</button>
                <button type="button" id="kr-res-zukan-btn" class="menu-btn btn-blue">📖 図鑑で復習する</button>
                <button type="button" id="kr-res-close-btn" class="menu-btn btn-gray">メニューへもどる</button>
            </div>
        </div>
    `;
    root.appendChild(resultOverlay);

    // 4. 全100首図鑑モーダル (#kr-zukan-overlay)
    const zukanOverlay = document.createElement('div');
    zukanOverlay.id = 'kr-zukan-overlay';
    zukanOverlay.className = 'overlay overlay-z260 hidden';
    zukanOverlay.innerHTML = `
        <div class="modal modal-w450" style="text-align:left;">
            <div class="kr-setup-header">
                <h2 class="kr-setup-title">📖 五色百人一首図鑑</h2>
                <button type="button" id="kr-zukan-close-x" class="modal-close-icon" aria-label="閉じる">✕</button>
            </div>
            <div id="kr-zukan-summary" style="font-size:0.8rem;font-weight:800;color:#475569;margin-bottom:6px;">習得: 0 / 100首</div>
            <div id="kr-zukan-filters" class="kr-set-chips" style="margin-bottom:6px;"></div>
            <input type="text" id="kr-zukan-search" class="sq-text-input" placeholder="番号・ことば・作者で検索（例: ちはや、紫式部、17）" />
            <div id="kr-zukan-list" class="kr-zukan-list"></div>
            <div class="adv-btn-row">
                <button type="button" id="kr-zukan-close-btn" class="menu-btn btn-gray">もどる</button>
            </div>
        </div>
    `;
    root.appendChild(zukanOverlay);

    // 5. 歌詳細モーダル (#kr-poem-detail-overlay)
    const detailOverlay = document.createElement('div');
    detailOverlay.id = 'kr-poem-detail-overlay';
    detailOverlay.className = 'overlay overlay-z270 hidden';
    detailOverlay.innerHTML = `
        <div class="modal modal-w450" style="text-align:left;">
            <div class="kr-setup-header">
                <span id="kr-pd-badge" style="font-size:0.78rem;font-weight:900;padding:3px 10px;border-radius:999px;color:#fff;"></span>
                <button type="button" id="kr-pd-close-x" class="modal-close-icon" aria-label="閉じる">✕</button>
            </div>
            <div style="background:#fffdf7;color:#1c1917;border:2px solid #d6c5a3;border-radius:10px;padding:10px 12px;margin-bottom:8px;">
                <div style="font-size:0.72rem;font-weight:800;color:#78716c;">上の句（歴史的仮名遣い）</div>
                <div id="kr-pd-kami" style="font-size:0.96rem;font-weight:900;margin-top:2px;"></div>
                <div id="kr-pd-kami-kana" style="font-size:0.82rem;color:#57534e;margin-bottom:8px;"></div>
                <div style="font-size:0.72rem;font-weight:800;color:#78716c;">下の句（取り札・歴史的仮名遣い）</div>
                <div id="kr-pd-shimo" style="font-size:0.96rem;font-weight:900;margin-top:2px;"></div>
                <div id="kr-pd-shimo-kana" style="font-size:0.82rem;color:#57534e;"></div>
            </div>
            <div class="mz-result-grid">
                <div class="mz-result-cell">色内決まり字 (20首)<b id="kr-pd-km-color" style="color:#d97706;"></b></div>
                <div class="mz-result-cell">100首決まり字<b id="kr-pd-km-100"></b></div>
            </div>
            <div style="font-size:0.8rem;background:#f8fafc;color:#1e293b;border:1.5px solid #e2e8f0;border-radius:10px;padding:8px 10px;line-height:1.45;">
                <div style="font-weight:800;margin-bottom:3px;">👤 作者：<span id="kr-pd-poet"></span></div>
                <div id="kr-pd-meaning"></div>
            </div>
            <div class="adv-btn-row">
                <button type="button" id="kr-pd-speak-btn" class="menu-btn btn-blue">🔊 音声で聴く（2秒間合い）</button>
                <button type="button" id="kr-pd-close-btn" class="menu-btn btn-gray">閉じる</button>
            </div>
        </div>
    `;
    root.appendChild(detailOverlay);

    bindKarutaDomEvents();
}

function syncKarutaBgmSuppression() {
    const setupVisible = !document.getElementById('kr-setup-overlay')?.classList.contains('hidden');
    const screenVisible = !document.getElementById('kr-screen')?.classList.contains('hidden');
    const zukanVisible = !document.getElementById('kr-zukan-overlay')?.classList.contains('hidden');
    const shouldSuppress = Boolean(krState.active || setupVisible || screenVisible || zukanVisible);
    runtimeState.bgmSuppressed = shouldSuppress;
    if (shouldSuppress) stopBGM();
}

function bindKarutaDomEvents() {
    document.getElementById('kr-setup-close-x')?.addEventListener('click', closeKarutaSetup);
    document.getElementById('kr-setup-close-btn')?.addEventListener('click', closeKarutaSetup);
    document.getElementById('kr-setup-help-btn')?.addEventListener('click', () => openAdventureTutorial('karuta'));
    document.getElementById('kr-open-zukan-btn')?.addEventListener('click', () => {
        playSE('count');
        openKarutaZukan();
    });

    document.getElementById('kr-friend-clear-btn')?.addEventListener('click', () => {
        krState.friendGhost = null;
        renderKarutaSetup();
    });

    document.querySelectorAll('[data-kr-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
            const m = btn.dataset.krMode;
            playSE('count');
            krState.mode = m === 'timeattack' ? 'timeattack' : 'versus';
            renderKarutaSetup();
        });
    });

    document.getElementById('kr-set-select')?.addEventListener('change', (e) => {
        const nextSet = e.target.value;
        krState.setId = nextSet;
        if (krState.friendGhost && krState.friendGhost.setId !== nextSet) {
            krState.friendGhost = null;
        }
        playSE('count');
        renderKarutaSetup();
    });
    document.getElementById('kr-cpu-select')?.addEventListener('change', (e) => {
        krState.cpuLevel = e.target.value;
    });
    document.getElementById('kr-rounds-select')?.addEventListener('change', (e) => {
        krState.rounds = Number(e.target.value) || 10;
    });
    document.getElementById('kr-speed-select')?.addEventListener('change', (e) => {
        getPrefs().speed = e.target.value;
        saveGame();
        renderKarutaSetup();
    });

    const togglePref = (key) => {
        const prefs = getPrefs();
        prefs[key] = !prefs[key];
        if (key === 'voice' && !prefs.voice) {
            stopKarutaSpeech();
            if (typeof krState.onVoiceCancelledDuringRound === 'function') {
                krState.onVoiceCancelledDuringRound();
            }
        }
        saveGame();
        renderKarutaSetup();
        updateKarutaVoiceIcon();
        if (krState.playing) {
            renderKarutaBoard();
            renderYomiDisplay();
        }
    };

    document.getElementById('kr-pref-kana')?.addEventListener('click', () => togglePref('kana'));
    document.getElementById('kr-pref-vertical')?.addEventListener('click', () => togglePref('vertical'));
    document.getElementById('kr-pref-hint')?.addEventListener('click', () => togglePref('kimarijiHint'));
    document.getElementById('kr-pref-voice')?.addEventListener('click', () => togglePref('voice'));
    document.getElementById('kr-btn-voice-toggle')?.addEventListener('click', () => togglePref('voice'));

    document.getElementById('kr-start-btn')?.addEventListener('click', () => startKarutaMatch());
    document.getElementById('kr-qr-btn')?.addEventListener('click', () => {
        openQrShareModal({
            mode: 'karuta',
            title: '🎴 カルタクエスト 挑戦状QR',
            subtitle: '同じ札セット・出題順で友達と早取り対決しよう！',
            payload: buildKarutaQrPayload(),
            onScanSuccess: (decoded) => applyIncomingKarutaShare(decoded)
        });
    });

    document.getElementById('kr-btn-exit')?.addEventListener('click', confirmExitKaruta);
    document.getElementById('kr-btn-replay')?.addEventListener('click', () => {
        if (krState.currentPoem) {
            if (typeof krState.onVoiceCancelledDuringRound === 'function') {
                krState.onVoiceCancelledDuringRound();
            }
            speakPoemWithTwoSecondGap(krState.currentPoem, true);
        }
    });

    document.getElementById('kr-res-share-btn')?.addEventListener('click', () => {
        openQrShareModal({
            mode: 'karuta',
            title: '🎴 かるた結果の挑戦状QR',
            subtitle: 'この札セットと自分の平均タイムを友達に送ろう！',
            payload: buildKarutaQrPayload(),
            onScanSuccess: (decoded) => applyIncomingKarutaShare(decoded)
        });
    });
    document.getElementById('kr-res-again-btn')?.addEventListener('click', () => {
        document.getElementById('kr-result-overlay')?.classList.add('hidden');
        krState.friendGhost = null;
        startKarutaMatch();
    });
    document.getElementById('kr-res-zukan-btn')?.addEventListener('click', () => {
        document.getElementById('kr-result-overlay')?.classList.add('hidden');
        exitKarutaPlay(false);
        openKarutaZukan();
    });
    document.getElementById('kr-res-close-btn')?.addEventListener('click', () => {
        exitKarutaPlay(false);
    });

    document.getElementById('kr-zukan-close-x')?.addEventListener('click', closeKarutaZukan);
    document.getElementById('kr-zukan-close-btn')?.addEventListener('click', closeKarutaZukan);
    document.getElementById('kr-zukan-search')?.addEventListener('input', renderKarutaZukanList);

    document.getElementById('kr-pd-close-x')?.addEventListener('click', closePoemDetailModal);
    document.getElementById('kr-pd-close-btn')?.addEventListener('click', closePoemDetailModal);
    document.getElementById('kr-pd-speak-btn')?.addEventListener('click', () => {
        if (krState.detailPoem) speakPoemWithTwoSecondGap(krState.detailPoem, true);
    });
}

function updateKarutaVoiceIcon() {
    const voiceBtn = document.getElementById('kr-btn-voice-toggle');
    if (voiceBtn) voiceBtn.textContent = getPrefs().voice ? '🗣️' : '🔇';
}

function renderKarutaSetup() {
    const st = ensureKarutaState();
    const prefs = st.prefs;

    document.querySelectorAll('[data-kr-mode]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.krMode === krState.mode);
    });

    const isVersus = krState.mode === 'versus';
    const cpuRow = document.getElementById('kr-cpu-row');
    if (cpuRow) cpuRow.classList.toggle('hidden', !isVersus);
    const setupRow2 = document.getElementById('kr-setup-row-2');
    if (setupRow2) setupRow2.classList.toggle('is-single', !isVersus);

    const startBtn = document.getElementById('kr-start-btn');
    if (startBtn) {
        startBtn.textContent = isVersus ? '🎴 対戦スタート！' : '⏱️ タイムアタック開始！';
    }

    const setSel = document.getElementById('kr-set-select');
    if (setSel) {
        if (setSel.options.length !== KARUTA_CARD_SETS.length) {
            setSel.innerHTML = KARUTA_CARD_SETS.map(s =>
                `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}</option>`
            ).join('');
        }
        setSel.value = krState.setId;
    }

    const cpuSel = document.getElementById('kr-cpu-select');
    const roundSel = document.getElementById('kr-rounds-select');
    const spdSel = document.getElementById('kr-speed-select');
    if (cpuSel) cpuSel.value = krState.cpuLevel;
    if (roundSel) roundSel.value = String(krState.rounds);
    if (spdSel) spdSel.value = prefs.speed;

    const pK = document.getElementById('kr-pref-kana');
    const pV = document.getElementById('kr-pref-vertical');
    const pH = document.getElementById('kr-pref-hint');
    const pVo = document.getElementById('kr-pref-voice');
    if (pVo) {
        pVo.textContent = prefs.voice ? '🗣️ 音声: ON' : '🔇 音声: OFF';
        pVo.classList.toggle('is-on', prefs.voice);
    }
    if (pK) {
        pK.textContent = prefs.kana ? 'あ 仮名' : '漢 漢字まじり';
        pK.classList.toggle('is-on', prefs.kana);
    }
    if (pV) {
        pV.textContent = prefs.vertical ? '🀄 縦書き' : '📄 横書き';
        pV.classList.toggle('is-on', prefs.vertical);
    }
    if (pH) {
        pH.textContent = prefs.kimarijiHint ? '✨ 決まり字: ON' : '✨ 決まり字: OFF';
        pH.classList.toggle('is-on', prefs.kimarijiHint);
    }

    const advSum = document.getElementById('kr-adv-summary');
    if (advSum) {
        advSum.textContent = `${prefs.voice ? '音声ON' : '音声OFF'}・${prefs.vertical ? '縦' : '横'}・${prefs.kana ? '仮名' : '漢字'}`;
    }

    const fb = document.getElementById('kr-friend-banner');
    if (fb) {
        if (krState.friendGhost) {
            fb.classList.remove('hidden');
            const avEl = document.getElementById('kr-friend-avatar');
            const dEl = document.getElementById('kr-friend-desc');
            if (avEl) avEl.innerHTML = generateAvatarSvg(krState.friendGhost.avatar, 40);
            if (dEl) {
                const avgTxt = krState.friendGhost.avgMs > 0 ? ` / 平均 ${(krState.friendGhost.avgMs / 1000).toFixed(2)}秒` : '';
                dEl.textContent = `目標 ${krState.friendGhost.score}枚${avgTxt}「${krState.friendGhost.msg}」`;
            }
        } else {
            fb.classList.add('hidden');
        }
    }
}

// ============================================================================
// 公開API: セットアップ開閉・試合開始
// ============================================================================

export async function openKarutaSetup() {
    ensureDomMounted();
    closeAllCategoryModals();
    ensureKarutaState();
    runtimeState.bgmSuppressed = true;
    stopBGM();
    renderKarutaSetup();
    document.getElementById('kr-setup-overlay')?.classList.remove('hidden');
    await maybeShowFirstTimeTutorial('karuta');
}

export function closeKarutaSetup() {
    stopKarutaSpeech();
    document.getElementById('kr-setup-overlay')?.classList.add('hidden');
    syncKarutaBgmSuppression();
    returnToCurrentCategory();
}

async function startKarutaMatch() {
    clearAllKarutaTimers();
    runtimeState.bgmSuppressed = true;
    stopBGM();

    const setId = krState.friendGhost ? krState.friendGhost.setId : krState.setId;
    const seed = krState.friendGhost ? krState.friendGhost.seed : Math.floor(Math.random() * 899999 + 100000);
    const rng = createMazeRng(seed);

    const pool = getKarutaPoemsBySet(setId);
    krState.setId = setId;
    krState.seed = seed;
    krState.activePool = pool;
    krState.activeKimariji = setId === 'all' ? KARUTA_KIMARIJI_100 : computeKarutaKimarijiMap(pool);

    const desiredRounds = Math.min(krState.rounds || 10, pool.length);
    krState.totalRounds = desiredRounds;
    krState.deckQueue = shuffleWithRng(pool, rng).slice(0, desiredRounds);

    krState.active = true;
    krState.playing = true;
    krState.roundIndex = 0;
    krState.playerScore = 0;
    krState.cpuScore = 0;
    krState.combo = 0;
    krState.bestCombo = 0;
    krState.misses = 0;
    krState.lockUntil = 0;
    krState.reactionSamples = [];
    krState.newMastered = 0;
    krState.xpEarned = 0;

    document.getElementById('kr-setup-overlay')?.classList.add('hidden');
    document.getElementById('kr-result-overlay')?.classList.add('hidden');
    document.getElementById('kr-zukan-overlay')?.classList.add('hidden');
    document.getElementById('kr-screen')?.classList.remove('hidden');

    const cpuPill = document.getElementById('kr-hdr-cpu');
    if (cpuPill) cpuPill.classList.toggle('hidden', krState.mode !== 'versus');

    updateKarutaVoiceIcon();
    updateKarutaHud();
    playSE('start');

    startNextKarutaRound();
    await maybeRunFirstTimeSpotlight('karuta');
}

function renderYomiDisplay() {
    if (!krState.currentPoem) return;
    const p = krState.currentPoem;
    const prefs = getPrefs();
    const km = krState.activeKimariji.get(p.id) || { len: 1, text: '' };
    const kamiEl = document.getElementById('kr-yomi-kami');
    const shimoEl = document.getElementById('kr-yomi-shimo');

    if (kamiEl) {
        if (prefs.kimarijiHint && prefs.kana && km.len > 0) {
            let countNonSpace = 0;
            let html = '';
            for (const ch of krState.lastRevealedKami) {
                const safeCh = escapeHtml(ch);
                if (ch === ' ') {
                    html += ' ';
                } else {
                    countNonSpace++;
                    html += countNonSpace <= km.len ? `<span class="kr-km-mark">${safeCh}</span>` : safeCh;
                }
            }
            kamiEl.innerHTML = html || '…';
        } else {
            kamiEl.textContent = krState.lastRevealedKami || '…';
        }
    }

    if (shimoEl) {
        if (krState.lastRevealedShimo) {
            shimoEl.textContent = krState.lastRevealedShimo;
        } else if (krState.inGapPause) {
            shimoEl.textContent = '……';
        } else {
            shimoEl.textContent = '';
        }
    }
}

function startNextKarutaRound() {
    clearAllKarutaTimers();
    if (!krState.active) return;
    if (krState.roundIndex >= krState.totalRounds) {
        finishKarutaMatch();
        return;
    }

    const poem = krState.deckQueue[krState.roundIndex];
    const prefs = getPrefs();
    const cpuCfg = KARUTA_CPU_LEVELS[krState.cpuLevel] || KARUTA_CPU_LEVELS.easy;
    const boardSize = krState.mode === 'timeattack' ? 9 : cpuCfg.boardSize;

    const roundRng = createMazeRng(krState.seed + (krState.roundIndex + 1) * 7919);
    const decoys = shuffleWithRng(krState.activePool.filter(p => p.id !== poem.id), roundRng).slice(0, boardSize - 1);
    krState.boardCards = shuffleWithRng([poem, ...decoys], roundRng).map(p => ({
        poem: p,
        status: 'active'
    }));

    krState.currentPoem = poem;
    krState.roundResolved = false;
    krState.roundStartAt = performance.now();
    krState.kimarijiReachedAt = 0;
    krState.lockUntil = 0;
    krState.lastRevealedKami = '';
    krState.lastRevealedShimo = '';
    krState.inGapPause = false;
    krState.gapAccumMs = 0;

    const km = krState.activeKimariji.get(poem.id) || { len: 1, text: '' };

    renderKarutaBoard();
    renderYomiDisplay();
    updateKarutaHud();

    // 字幕＆音声の完全同期ステートマシン（歴史的仮名遣い：上の句 → 単一2,000ms間合い → 下の句同時開始）
    const kamiStr = prefs.kana ? poem.kamiKana : poem.kami;
    const shimoStr = prefs.kana ? poem.shimoKana : poem.shimo;
    const stepMs = KARUTA_SPEED_MS[prefs.speed] || 150;
    const rate = getKarutaSpeechRate(prefs.speed);
    let voiceSyncActive = Boolean(prefs.voice && isKarutaSpeechSupported());

    // 音声ON時はTTSの自然な詠み速度（読点ポーズ込み）に合わせて字幕ペースも調整
    const targetKamiMs = prefs.speed === 'slow' ? 4200 : (prefs.speed === 'fast' ? 2900 : 3600);
    const targetShimoMs = prefs.speed === 'slow' ? 3000 : (prefs.speed === 'fast' ? 2000 : 2500);
    const kamiStepMs = voiceSyncActive
        ? Math.max(stepMs, Math.min(320, Math.round(targetKamiMs / Math.max(1, kamiStr.length))))
        : stepMs;
    const shimoStepMs = voiceSyncActive
        ? Math.max(stepMs, Math.min(280, Math.round(targetShimoMs / Math.max(1, shimoStr.length))))
        : stepMs;

    let kamiIdx = 0;
    let shimoIdx = 0;
    let nonSpaceShown = 0;
    let kamiTextDone = false;
    let kamiSpeechDone = !voiceSyncActive;
    let gapStarted = false;
    let shimoRevealStarted = false;
    const roundToken = krState.speechToken;

    // タイム残量バー（既存 .adv-timer-track / .adv-timer-fill 流用・2秒間合い中は減算を一時停止）
    const kmTimeMs = km.len * kamiStepMs;
    const totalLimitMs = krState.mode === 'versus'
        ? Math.max(4500, kmTimeMs + cpuCfg.afterKmMs + Math.round(roundRng() * cpuCfg.jitterMs))
        : 12000;
    krState.totalLimitMs = totalLimitMs;
    krState.remainMs = totalLimitMs;

    const timerFill = document.getElementById('kr-timer-fill');
    const timerSec = document.getElementById('kr-timer-sec');
    if (timerFill) {
        timerFill.style.width = '100%';
        timerFill.classList.remove('danger', 'kr-timer-fill-paused');
    }
    if (timerSec) timerSec.textContent = `${(krState.remainMs / 1000).toFixed(1)}秒`;

    const beginShimoSubtitle = () => {
        if (shimoRevealStarted || !krState.playing || !krState.currentPoem || krState.roundResolved) return;
        shimoRevealStarted = true;
        if (krState.shimoStartTimer !== null) {
            clearTimeout(krState.shimoStartTimer);
            krState.shimoStartTimer = null;
        }
        if (krState.typeTimer !== null) {
            clearInterval(krState.typeTimer);
            krState.typeTimer = null;
        }
        // 下の句の発話開始と同時刻にタイマー再開＆1文字目を即時表示
        krState.inGapPause = false;
        if (shimoIdx < shimoStr.length) {
            krState.lastRevealedShimo += shimoStr[shimoIdx++];
            renderYomiDisplay();
        }
        if (shimoIdx < shimoStr.length) {
            krState.typeTimer = setInterval(() => {
                if (!krState.playing || !krState.currentPoem || krState.roundResolved) return;
                if (shimoIdx < shimoStr.length) {
                    krState.lastRevealedShimo += shimoStr[shimoIdx++];
                    renderYomiDisplay();
                } else {
                    clearInterval(krState.typeTimer);
                    krState.typeTimer = null;
                }
            }, shimoStepMs);
        }
    };

    const beginShimoPhase = () => {
        if (!krState.playing || !krState.currentPoem || krState.roundResolved) return;
        if (voiceSyncActive && getPrefs().voice && isKarutaSpeechSupported()) {
            try {
                const u2 = new SpeechSynthesisUtterance(poem.shimoSpeech.replace(/\s+/g, '、'));
                u2.lang = 'ja-JP';
                u2.rate = rate;
                u2.pitch = 1.0;
                krState.activeUtterance = u2;
                // TTSエンジンの発話立ち上がり完了(onstart)と字幕開始を同時発火させる
                u2.onstart = () => {
                    if (krState.speechToken !== roundToken) return;
                    beginShimoSubtitle();
                };
                u2.onerror = () => {
                    if (krState.speechToken !== roundToken) return;
                    beginShimoSubtitle();
                };
                // onstart を発火しないブラウザ向けの安全フォールバック（400ms上限）
                krState.shimoStartTimer = setTimeout(() => {
                    krState.shimoStartTimer = null;
                    if (krState.speechToken !== roundToken) return;
                    beginShimoSubtitle();
                }, 400);
                window.speechSynthesis.speak(u2);
                return;
            } catch (e) {
                voiceSyncActive = false;
            }
        }
        beginShimoSubtitle();
    };

    const enterTwoSecondGap = () => {
        if (gapStarted || !krState.playing || !krState.currentPoem || krState.roundResolved) return;
        gapStarted = true;
        if (krState.typeTimer !== null) {
            clearInterval(krState.typeTimer);
            krState.typeTimer = null;
        }
        // 上の句全文を確実に表示済みにし、音声・字幕共通の2,000ms間合いへ突入
        if (krState.lastRevealedKami !== kamiStr) {
            krState.lastRevealedKami = kamiStr;
            if (krState.kimarijiReachedAt === 0) {
                krState.kimarijiReachedAt = performance.now();
            }
        }
        krState.inGapPause = true;
        renderYomiDisplay();

        krState.gapTimer = setTimeout(() => {
            krState.gapTimer = null;
            beginShimoPhase();
        }, KARUTA_KAMI_SHIMO_GAP_MS);
    };

    // ラウンド途中で音声OFFまたは手動再読上げが押された場合も字幕進行を止めない
    krState.onVoiceCancelledDuringRound = () => {
        voiceSyncActive = false;
        kamiSpeechDone = true;
        if (!gapStarted && kamiTextDone) {
            enterTwoSecondGap();
        } else if (gapStarted && !shimoRevealStarted && krState.gapTimer === null) {
            beginShimoSubtitle();
        }
    };

    // Phase 1-A: 上の句 字幕タイプライター
    krState.typeTimer = setInterval(() => {
        if (!krState.playing || !krState.currentPoem || krState.roundResolved) return;
        const now = performance.now();
        if (kamiIdx < kamiStr.length) {
            const ch = kamiStr[kamiIdx++];
            krState.lastRevealedKami += ch;
            if (ch !== ' ') nonSpaceShown++;
            if (krState.kimarijiReachedAt === 0 && nonSpaceShown >= km.len) {
                krState.kimarijiReachedAt = now;
            }
            renderYomiDisplay();
        } else {
            kamiTextDone = true;
            clearInterval(krState.typeTimer);
            krState.typeTimer = null;
            // 音声OFFまたは音声終了済みなら即2秒間合いへ（音声読み上げ中ならu1.onendまで待機し先走りを防止）
            if (!voiceSyncActive || kamiSpeechDone) {
                enterTwoSecondGap();
            }
        }
    }, kamiStepMs);

    // Phase 1-B: 上の句 Web Speech API 読み上げ（終了を起点に単一2秒間合いを開始）
    if (voiceSyncActive) {
        try {
            const u1 = new SpeechSynthesisUtterance(poem.kamiSpeech.replace(/\s+/g, '、'));
            u1.lang = 'ja-JP';
            u1.rate = rate;
            u1.pitch = 1.0;
            krState.activeUtterance = u1;

            let u1Started = false;
            const onU1Finished = () => {
                if (krState.speechStartTimer !== null) {
                    clearTimeout(krState.speechStartTimer);
                    krState.speechStartTimer = null;
                }
                if (krState.speechEndTimer !== null) {
                    clearTimeout(krState.speechEndTimer);
                    krState.speechEndTimer = null;
                }
                if (krState.speechToken !== roundToken || !krState.playing || krState.roundResolved) return;
                kamiSpeechDone = true;
                enterTwoSecondGap();
            };

            u1.onstart = () => {
                if (krState.speechToken !== roundToken) return;
                u1Started = true;
                if (krState.speechStartTimer !== null) {
                    clearTimeout(krState.speechStartTimer);
                    krState.speechStartTimer = null;
                }
                // OS/ブラウザ要因でonendが取りこぼされた場合の安全上限タイマー
                const maxKamiSpeechMs = Math.max(4800, Math.round((poem.kamiSpeech.length * 260) / rate) + 1800);
                krState.speechEndTimer = setTimeout(onU1Finished, maxKamiSpeechMs);
            };
            u1.onend = onU1Finished;
            u1.onerror = () => {
                if (krState.speechToken !== roundToken) return;
                voiceSyncActive = false;
                kamiSpeechDone = true;
                if (kamiTextDone) enterTwoSecondGap();
            };

            // 900ms以内にonstartが発火しない（TTS未対応／自動再生ブロック等）場合は字幕基準へ自動フォールバック
            krState.speechStartTimer = setTimeout(() => {
                krState.speechStartTimer = null;
                if (krState.speechToken !== roundToken || u1Started) return;
                voiceSyncActive = false;
                kamiSpeechDone = true;
                if (kamiTextDone) enterTwoSecondGap();
            }, 900);

            window.speechSynthesis.speak(u1);
        } catch (e) {
            voiceSyncActive = false;
            kamiSpeechDone = true;
        }
    }

    let lastTick = performance.now();
    krState.remainTimer = setInterval(() => {
        const now = performance.now();
        const dtMs = Math.max(0, now - lastTick);
        lastTick = now;
        if (!krState.playing || !krState.currentPoem || krState.roundResolved) return;

        // 上の句→下の句の2秒間合い中（および下の句TTS立ち上がり待機中）はタイマーを減算しない
        if (krState.inGapPause) {
            krState.gapAccumMs += dtMs;
            if (timerFill) {
                timerFill.classList.add('kr-timer-fill-paused');
                timerFill.classList.remove('danger');
            }
            if (timerSec) timerSec.textContent = `⏸ ${(krState.remainMs / 1000).toFixed(1)}秒`;
            return;
        }

        krState.remainMs = Math.max(0, krState.remainMs - dtMs);
        const pct = Math.max(0, (krState.remainMs / totalLimitMs) * 100);
        if (timerFill) {
            timerFill.style.width = `${pct}%`;
            timerFill.classList.remove('kr-timer-fill-paused');
            timerFill.classList.toggle('danger', pct <= 30);
        }
        if (timerSec) timerSec.textContent = `${(krState.remainMs / 1000).toFixed(1)}秒`;

        if (krState.remainMs <= 0) {
            handleRoundTimeout();
        }
    }, 50);
}

function renderKarutaBoard() {
    const grid = document.getElementById('kr-cards-grid');
    if (!grid) return;
    const prefs = getPrefs();
    grid.className = `kr-cards-grid ${krState.boardCards.length >= 12 ? 'is-12' : ''}`;
    grid.innerHTML = '';

    krState.boardCards.forEach((entry, idx) => {
        const p = entry.poem;
        const cMeta = KARUTA_COLOR_META[p.color];
        const btn = document.createElement('button');
        btn.type = 'button';
        const statusCls = entry.status === 'player'
            ? 'is-taken-player'
            : (entry.status === 'cpu' ? 'is-taken-cpu' : '');
        const orientCls = prefs.vertical ? '' : 'is-horiz';

        btn.className = `kr-fuda-card ${cMeta.borderClass} ${statusCls} ${orientCls}`.trim();

        // 取り札は常に歴史的仮名遣い（shimoKana または shimo）
        const text = prefs.kana ? p.shimoKana : p.shimo;
        const phrases = text.split(' ').map(s => escapeHtml(s));
        const corner = `<span class="kr-fuda-corner" style="color:${cMeta.hex}">${cMeta.code}</span>`;
        const badgeHtml = entry.status === 'player'
            ? '<span class="kr-taken-badge is-player">自分</span>'
            : (entry.status === 'cpu'
                ? `<span class="kr-taken-badge is-cpu">${krState.mode === 'versus' ? 'CPU' : '時間切れ'}</span>`
                : '');

        if (prefs.vertical) {
            btn.innerHTML = `${corner}<div class="kr-fuda-vertical">${phrases.map(line => `<span>${line}</span>`).join('')}</div>${badgeHtml}`;
        } else {
            btn.innerHTML = `${corner}<div class="kr-fuda-horizontal">${phrases.join('<br>')}</div>${badgeHtml}`;
        }

        btn.addEventListener('click', () => handleCardTap(idx, btn));
        grid.appendChild(btn);
    });
}

function handleCardTap(idx, btnEl) {
    if (!krState.playing || !krState.currentPoem || krState.roundResolved) return;
    const now = performance.now();
    if (now < krState.lockUntil) return;

    const entry = krState.boardCards[idx];
    if (!entry || entry.status !== 'active') return;

    const target = krState.currentPoem;
    const prefs = getPrefs();
    const cpuCfg = KARUTA_CPU_LEVELS[krState.cpuLevel] || KARUTA_CPU_LEVELS.easy;

    if (entry.poem.id === target.id) {
        krState.roundResolved = true;
        const gapWait = krState.gapAccumMs || 0;
        clearAllKarutaTimers();
        entry.status = 'player';
        playSE('correct');

        const baseAt = krState.kimarijiReachedAt || krState.roundStartAt;
        const reactMs = Math.max(120, Math.round((now - baseAt) - gapWait));
        krState.reactionSamples.push(reactMs);

        krState.playerScore++;
        krState.combo++;
        krState.bestCombo = Math.max(krState.bestCombo, krState.combo);

        // 図鑑マスタリー更新（100文字圧縮配列）
        const st = ensureKarutaState();
        const bumped = bumpPoemMastery(st.mastery, target.id, reactMs <= 2200);
        st.mastery = bumped.mastery;
        st.totalTaken = (st.totalTaken || 0) + 1;
        if (bumped.prev === 0 && bumped.next >= 1) krState.newMastered++;

        // 既存育成フックへ完全連動（国語成績表・スタディエル文系・ファーム・タイクーンBC・ミッション）
        const hookRes = recordAnswerResult({
            question: {
                id: `karuta_${target.id}`,
                grade: gameState.onboarding?.myGrade || '小4',
                subject: '国語',
                unit: '百人一首'
            },
            isCorrect: true,
            timeLeft: Math.max(1, 10 - reactMs / 1000),
            maxTime: 10,
            combo: krState.combo - 1,
            hooks: { revenge: false, studyel: true, farm: true, tycoonBc: true, missions: true }
        });

        const speedBonus = reactMs <= 1600 ? 75 : (reactMs <= 3000 ? 35 : 0);
        const hintMult = prefs.kimarijiHint ? 1.0 : 1.15;
        const gain = Math.round((cpuCfg.xpPerCard + speedBonus) * hintMult * hookRes.studyelXpMult);
        krState.xpEarned += gain;

        krState.inGapPause = false;
        krState.lastRevealedKami = prefs.kana ? target.kamiKana : target.kami;
        krState.lastRevealedShimo = prefs.kana ? target.shimoKana : target.shimo;
        renderYomiDisplay();
        renderKarutaBoard();
        updateKarutaHud();

        // 案B（毎首リフレッシュ方式）：半透明オレンジ表示を1.2秒ホールドして次の首へ
        krState.roundIndex++;
        krState.nextRoundTimer = setTimeout(startNextKarutaRound, 1200);
    } else {
        // お手つき
        playSE('miss');
        krState.misses++;
        if (krState.cpuLevel !== 'easy') krState.combo = 0;
        krState.lockUntil = now + cpuCfg.missLockMs;
        btnEl?.classList.add('is-miss');
        setTimeout(() => btnEl?.classList.remove('is-miss'), 340);

        const toast = document.getElementById('kr-otetsuki-toast');
        if (toast) {
            toast.classList.remove('hidden');
            if (krState.toastTimer !== null) clearTimeout(krState.toastTimer);
            krState.toastTimer = setTimeout(() => toast.classList.add('hidden'), cpuCfg.missLockMs);
        }
        updateKarutaHud();
    }
}

function handleRoundTimeout() {
    if (krState.roundResolved) return;
    krState.roundResolved = true;
    clearAllKarutaTimers();
    const target = krState.currentPoem;
    if (!target) return;
    const prefs = getPrefs();
    playSE('miss');
    krState.cpuScore++;
    krState.combo = 0;

    const entry = krState.boardCards.find(c => c.poem.id === target.id);
    if (entry) {
        entry.status = 'cpu';
    }

    krState.inGapPause = false;
    krState.lastRevealedKami = prefs.kana ? target.kamiKana : target.kami;
    krState.lastRevealedShimo = prefs.kana ? target.shimoKana : target.shimo;
    renderYomiDisplay();
    renderKarutaBoard();
    updateKarutaHud();

    // 案B（毎首リフレッシュ方式）：半透明ブルー表示を1.25秒ホールドして次の首へ
    krState.roundIndex++;
    krState.nextRoundTimer = setTimeout(startNextKarutaRound, 1250);
}

function updateKarutaHud() {
    const elP = document.getElementById('kr-hdr-player');
    const elC = document.getElementById('kr-hdr-cpu');
    const elPr = document.getElementById('kr-hdr-prog');

    if (elP) elP.textContent = `🟠 自分 ${krState.playerScore}`;
    if (elC) elC.textContent = `🔵 CPU ${krState.cpuScore}`;
    const shownRound = Math.min(krState.roundIndex + (krState.playing ? 1 : 0), krState.totalRounds);
    if (elPr) elPr.textContent = `${shownRound} / ${krState.totalRounds}`;
}

function finishKarutaMatch() {
    clearAllKarutaTimers();
    krState.playing = false;

    const avgMs = krState.reactionSamples.length > 0
        ? Math.round(krState.reactionSamples.reduce((a, b) => a + b, 0) / krState.reactionSamples.length)
        : 0;

    const st = ensureKarutaState();
    let isWin = false;
    let winBonus = 0;

    const titleEl = document.getElementById('kr-res-title');
    const scoreEl = document.getElementById('kr-res-scoreline');

    if (krState.mode === 'versus') {
        isWin = krState.playerScore > krState.cpuScore;
        if (isWin) {
            st.wins[krState.cpuLevel] = (st.wins[krState.cpuLevel] || 0) + 1;
            winBonus = 600;
            playSE('win');
        }
        if (titleEl) {
            titleEl.textContent = isWin
                ? '🏆 あなたの勝ち！'
                : (krState.playerScore === krState.cpuScore ? '🤝 引き分け！' : '🔥 惜敗！つぎは勝てる！');
        }
        if (scoreEl) scoreEl.textContent = `あなた ${krState.playerScore}枚 VS CPU ${krState.cpuScore}枚`;
    } else {
        isWin = krState.playerScore >= Math.ceil(krState.totalRounds * 0.6);
        const rank = (avgMs > 0 && avgMs <= 1800 && krState.misses <= 1)
            ? 'S'
            : (avgMs > 0 && avgMs <= 2800 && krState.misses <= 2 ? 'A' : (krState.playerScore >= 5 ? 'B' : 'C'));
        winBonus = rank === 'S' ? 800 : (rank === 'A' ? 500 : 300);
        playSE('win');
        if (titleEl) titleEl.textContent = `⏱️ タイムアタック ランク ${rank}！`;
        if (scoreEl) scoreEl.textContent = `${krState.playerScore} / ${krState.totalRounds}首 獲得`;
    }

    if (avgMs > 0 && (st.bestAvgMs === null || avgMs < st.bestAvgMs)) {
        st.bestAvgMs = avgMs;
    }
    st.bestStreak = Math.max(st.bestStreak || 0, krState.bestCombo);

    const firstBonus = krState.newMastered * 100;
    const totalXp = Math.min(6500, krState.xpEarned + winBonus + firstBonus);
    const redPages = isWin ? 1 : 0;
    const bluePages = isWin ? 1 : 0;

    krState.lastResultSummary = {
        setId: krState.setId,
        seed: krState.seed,
        playerScore: krState.playerScore,
        avgMs
    };

    finalizeAdventurePlay({ earnedXp: totalXp, isWin, redPages, bluePages });

    const elAvg = document.getElementById('kr-res-avg');
    const elCb = document.getElementById('kr-res-combo');
    const elNew = document.getElementById('kr-res-new');
    const elXp = document.getElementById('kr-res-xp');
    const elGhost = document.getElementById('kr-res-ghost');

    if (elAvg) elAvg.textContent = avgMs > 0 ? `${(avgMs / 1000).toFixed(2)}秒` : '--';
    if (elCb) elCb.textContent = `${krState.bestCombo}連続 / ${krState.misses}回`;
    if (elNew) elNew.textContent = `+${krState.newMastered}首`;
    if (elXp) elXp.textContent = `+${totalXp.toLocaleString()} XP`;
    if (elGhost) {
        if (krState.friendGhost) {
            const beat = krState.playerScore > krState.friendGhost.score
                || (krState.playerScore === krState.friendGhost.score && avgMs > 0 && (krState.friendGhost.avgMs === 0 || avgMs <= krState.friendGhost.avgMs));
            elGhost.textContent = beat
                ? `🏆 フレンド記録（${krState.friendGhost.score}枚）に勝利した！`
                : `🤝 フレンド記録（${krState.friendGhost.score}枚）にあと一歩！`;
        } else {
            elGhost.textContent = '📖 獲得した札は全100首図鑑に記録されたよ！';
        }
    }

    document.getElementById('kr-result-overlay')?.classList.remove('hidden');
}

async function confirmExitKaruta() {
    if (!krState.active) return;
    const ok = await showConfirm('カルタクエストの試合を終了してメニューにもどりますか？');
    if (ok) {
        if (krState.xpEarned > 0) {
            finalizeAdventurePlay({ earnedXp: Math.floor(krState.xpEarned * 0.5), isWin: false });
        }
        exitKarutaPlay(false);
    }
}

function exitKarutaPlay(openSetupAgain = true) {
    clearAllKarutaTimers();
    krState.active = false;
    krState.playing = false;
    document.getElementById('kr-screen')?.classList.add('hidden');
    document.getElementById('kr-result-overlay')?.classList.add('hidden');
    if (openSetupAgain) {
        openKarutaSetup();
    } else {
        syncKarutaBgmSuppression();
        returnToCurrentCategory();
    }
}

// ============================================================================
// 全100首 五色百人一首図鑑＆練習モーダル
// ============================================================================

function openKarutaZukan() {
    ensureDomMounted();
    runtimeState.bgmSuppressed = true;
    stopBGM();
    renderKarutaZukanFilters();
    renderKarutaZukanList();
    document.getElementById('kr-zukan-overlay')?.classList.remove('hidden');
}

function closeKarutaZukan() {
    stopKarutaSpeech();
    document.getElementById('kr-zukan-overlay')?.classList.add('hidden');
    syncKarutaBgmSuppression();
    renderKarutaSetup();
}

function renderKarutaZukanFilters() {
    const box = document.getElementById('kr-zukan-filters');
    if (!box) return;
    box.innerHTML = '';
    const opts = [
        { id: 'all', label: '📚 全100首' },
        ...Object.values(KARUTA_COLOR_META).map(m => ({ id: m.id, label: m.short }))
    ];
    opts.forEach(o => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `kr-set-chip ${krState.zukanColor === o.id ? 'active' : ''}`;
        btn.textContent = o.label;
        btn.addEventListener('click', () => {
            krState.zukanColor = o.id;
            renderKarutaZukanFilters();
            renderKarutaZukanList();
        });
        box.appendChild(btn);
    });
}

function renderKarutaZukanList() {
    const st = ensureKarutaState();
    const sumEl = document.getElementById('kr-zukan-summary');
    if (sumEl) sumEl.textContent = `習得: ${countMasteredPoems(st.mastery)} / 100首（歴史的仮名遣い表記）`;

    const q = (document.getElementById('kr-zukan-search')?.value || '').trim();
    const listEl = document.getElementById('kr-zukan-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    const filtered = KARUTA_POEMS.filter(p => {
        if (krState.zukanColor !== 'all' && p.color !== krState.zukanColor) return false;
        if (!q) return true;
        return String(p.id) === q
            || p.kami.includes(q) || p.kamiKana.includes(q) || p.kamiSpeech.includes(q)
            || p.shimo.includes(q) || p.shimoKana.includes(q) || p.poet.includes(q);
    });

    filtered.forEach(p => {
        const cMeta = KARUTA_COLOR_META[p.color];
        const lv = getPoemMasteryLevel(st.mastery, p.id);
        const badge = lv >= 3 ? '👑 マスター' : (lv === 2 ? '🥈 シルバー' : (lv === 1 ? '🥉 ブロンズ' : '未取得'));
        const kmCol = KARUTA_KIMARIJI_BY_COLOR[p.color].get(p.id);

        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'kr-zukan-item';
        item.innerHTML = `
            <div class="kr-zukan-item-head">
                <span class="kr-color-tag" style="background:${cMeta.hex}">${cMeta.short} No.${p.id}</span>
                <span>${badge}</span>
            </div>
            <div style="font-size:0.84rem;font-weight:800;">${escapeHtml(p.kami)}</div>
            <div style="font-size:0.78rem;color:#475569;">${escapeHtml(p.shimoKana)}</div>
            <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:#64748b;">
                <span>${escapeHtml(p.poet)}</span>
                <span style="color:#b45309;font-weight:800;">色内決まり字「${escapeHtml(kmCol.text)}」</span>
            </div>
        `;
        item.addEventListener('click', () => openPoemDetailModal(p));
        listEl.appendChild(item);
    });
}

function openPoemDetailModal(p) {
    krState.detailPoem = p;
    const cMeta = KARUTA_COLOR_META[p.color];
    const kmCol = KARUTA_KIMARIJI_BY_COLOR[p.color].get(p.id);
    const kmAll = KARUTA_KIMARIJI_100.get(p.id);

    const bEl = document.getElementById('kr-pd-badge');
    if (bEl) {
        bEl.textContent = `${cMeta.label} ／ No.${p.id}`;
        bEl.style.background = cMeta.hex;
    }
    const setText = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    };
    setText('kr-pd-kami', p.kami);
    setText('kr-pd-kami-kana', p.kamiKana);
    setText('kr-pd-shimo', p.shimo);
    setText('kr-pd-shimo-kana', p.shimoKana);
    setText('kr-pd-km-color', `「${kmCol.text}」 (${kmCol.len}字)`);
    setText('kr-pd-km-100', `「${kmAll.text}」 (${kmAll.len}字)`);
    setText('kr-pd-poet', p.poet);
    setText('kr-pd-meaning', p.meaning);

    document.getElementById('kr-poem-detail-overlay')?.classList.remove('hidden');
}

function closePoemDetailModal() {
    stopKarutaSpeech();
    document.getElementById('kr-poem-detail-overlay')?.classList.add('hidden');
}

export function initKarutaEngine() {
    if (_initialized) return;
    _initialized = true;
    registerShareHandler('karuta', (decoded) => applyIncomingKarutaShare(decoded));
}

export const KarutaEngine = {
    init: initKarutaEngine,
    openSetup: openKarutaSetup,
    closeSetup: closeKarutaSetup,
    openZukan: openKarutaZukan,
    startMatch: startKarutaMatch,
    exitPlay: exitKarutaPlay,
    handleCardTap,
    handleRoundTimeout,
    getState: () => krState,
    poems: KARUTA_POEMS,
    gapMs: KARUTA_KAMI_SHIMO_GAP_MS
};
