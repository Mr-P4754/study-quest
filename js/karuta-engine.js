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
} from './state.js?v=13.4.0';
import { escapeHtml } from './core/dom-utils.js?v=13.4.0';

import {
    playSE,
    stopBGM,
    toggleMute
} from './utils.js?v=13.4.0';

import {
    closeAllCategoryModals,
    returnToCurrentCategory,
    showAlert,
    showConfirm
} from './ui-manager.js?v=13.4.0';

import { generateAvatarSvg } from './avatar-engine.js?v=13.4.0';

import {
    recordAnswerResult,
    finalizeAdventurePlay,
    getCharaMaster,
    getCharaPrimaryAttr,
    getAttrEmoji
} from './quiz-adapter.js?v=13.4.0';

import {
    openQrShareModal,
    registerShareHandler,
    packAvatarCode,
    unpackAvatarCode
} from './qr-share-core.js?v=13.4.0';

import {
    openAdventureTutorial,
    maybeShowFirstTimeTutorial,
    maybeRunFirstTimeSpotlight
} from './adventure-tutorial.js?v=13.4.0';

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
} from './adventure/karuta-defs.js?v=13.4.0';

import { createMazeRng } from './adventure/maze-defs.js?v=13.4.0';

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
    spCharge: 0,
    spFrozenUntil: 0,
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
    speechToken: 0,
    speechGapTimer: null,

    typeTimer: null,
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

function stopKarutaSpeech() {
    krState.speechToken++;
    if (krState.speechGapTimer !== null) {
        clearTimeout(krState.speechGapTimer);
        krState.speechGapTimer = null;
    }
    try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
        }
    } catch (e) {}
}

/**
 * Web Speech API 読み上げ（上の句終了後、正確に KARUTA_KAMI_SHIMO_GAP_MS = 2,000ms 空けて下の句を読み上げ）
 */
function speakPoemWithTwoSecondGap(poem, force = false) {
    if (!poem) return;
    const prefs = getPrefs();
    if (!force && (!prefs.voice || runtimeState.isMuted)) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
        return;
    }

    stopKarutaSpeech();
    const myToken = krState.speechToken;
    const rate = prefs.speed === 'slow' ? 0.84 : (prefs.speed === 'fast' ? 1.15 : 0.96);

    try {
        const u1 = new SpeechSynthesisUtterance(poem.kamiSpeech.replace(/\s+/g, '、'));
        u1.lang = 'ja-JP';
        u1.rate = rate;
        u1.pitch = 1.0;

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

function resolveLeaderAttr() {
    const charId = (gameState.equippedParty && gameState.equippedParty[0])
        ? String(gameState.equippedParty[0])
        : String(gameState.equipped || '1');
    const master = getCharaMaster(charId) || { id: '1', name: 'えんぴつ君', type: 'ATK' };
    const attr = getCharaPrimaryAttr(charId, master);
    return { attr, icon: getAttrEmoji(attr), name: master.name };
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
                <div style="display:flex;gap:6px;align-items:center;">
                    <button type="button" id="kr-setup-help-btn" class="kr-help-pill">🎓 あそびかた</button>
                    <button type="button" id="kr-setup-close-x" class="modal-close-icon" aria-label="閉じる">✕</button>
                </div>
            </div>

            <div class="adv-stat-strip">
                <div>図鑑習得<br><b id="kr-stat-mastered">0 / 100首</b></div>
                <div>対戦勝利<br><b id="kr-stat-wins">0勝</b></div>
                <div>最速平均<br><b id="kr-stat-avg">--</b></div>
            </div>

            <div id="kr-friend-banner" class="adv-friend-banner hidden">
                <div id="kr-friend-avatar" style="width:42px;height:42px;flex-shrink:0;"></div>
                <div style="flex:1;min-width:0;">
                    <div style="font-weight:800;color:#059669;">🤝 フレンドかるたに挑戦中！</div>
                    <div id="kr-friend-desc" style="font-size:0.74rem;"></div>
                </div>
                <button type="button" id="kr-friend-clear-btn" class="adv-icon-btn" style="min-height:30px;font-size:0.72rem;">解除</button>
            </div>

            <div class="kr-mode-tabs">
                <button type="button" class="kr-mode-tab active" data-kr-mode="versus">⚔️ 対戦かるた</button>
                <button type="button" class="kr-mode-tab" data-kr-mode="timeattack">⏱️ タイムアタック</button>
                <button type="button" class="kr-mode-tab" data-kr-mode="zukan">📖 全100首図鑑</button>
            </div>

            <div class="kr-section-label">
                <span>🌈 札セット（五色百人一首 20首×5色）</span>
            </div>
            <div id="kr-set-chips" class="kr-set-chips"></div>
            <div id="kr-set-desc" style="font-size:0.72rem;color:#64748b;margin-top:4px;font-weight:700;"></div>

            <div class="adv-setup-grid" style="margin-top:8px;">
                <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">
                    <div id="kr-cpu-row" class="adv-form-row">
                        <label for="kr-cpu-select">🤖 CPU強さ（盤面）</label>
                        <select id="kr-cpu-select" class="adv-select">
                            <option value="easy">🌱 みならい (6枚)</option>
                            <option value="normal">🔥 だんい (9枚)</option>
                            <option value="hard">⚡ めいじん (12枚)</option>
                        </select>
                    </div>
                    <div class="adv-form-row">
                        <label for="kr-rounds-select">📜 出題数</label>
                        <select id="kr-rounds-select" class="adv-select">
                            <option value="10">10首勝負（約2分）</option>
                            <option value="20">20首フル（約3分）</option>
                        </select>
                    </div>
                </div>
                <div class="adv-form-row">
                    <label for="kr-speed-select">📣 読み上げテンポ（上の句→2秒間合い→下の句）</label>
                    <select id="kr-speed-select" class="adv-select">
                        <option value="slow">🐢 ゆっくり</option>
                        <option value="normal">✨ ふつう</option>
                        <option value="fast">⚡ はやい</option>
                    </select>
                </div>
            </div>

            <div class="kr-assist-row">
                <button type="button" id="kr-pref-kana" class="kr-assist-btn">あ 歴史的ひらがな</button>
                <button type="button" id="kr-pref-vertical" class="kr-assist-btn">🀄 縦書き和紙札</button>
                <button type="button" id="kr-pref-hint" class="kr-assist-btn">✨ 決まり字強調: ON</button>
                <button type="button" id="kr-pref-voice" class="kr-assist-btn">🗣️ 読み上げ音声: OFF</button>
            </div>

            <button type="button" id="kr-start-btn" class="kr-start-cta">🎴 かるた勝負スタート！</button>

            <div class="adv-btn-row">
                <button type="button" id="kr-qr-btn" class="menu-btn btn-orange">📷 フレンドかるたQR</button>
                <button type="button" id="kr-setup-close-btn" class="menu-btn btn-gray">閉じる</button>
            </div>
        </div>
    `;
    root.appendChild(setupOverlay);

    // 2. メインかるた画面 (#kr-screen)
    const screen = document.createElement('div');
    screen.id = 'kr-screen';
    screen.className = 'adv-screen kr-screen hidden';
    screen.innerHTML = `
        <header class="adv-header">
            <div class="kr-hdr-scores">
                <span id="kr-hdr-player" class="kr-hdr-pill is-player">🙋 0枚</span>
                <span id="kr-hdr-cpu" class="kr-hdr-pill is-cpu">🤖 0枚</span>
                <span id="kr-hdr-prog" class="kr-hdr-pill">📜 1/10首</span>
                <span id="kr-hdr-combo" class="kr-hdr-pill is-gold">🔥 0</span>
            </div>
            <div style="display:flex;gap:5px;flex-shrink:0;">
                <button type="button" id="kr-btn-voice-toggle" class="adv-icon-btn" title="音声読み上げON/OFF">🗣️</button>
                <button type="button" id="kr-btn-mute" class="adv-icon-btn" title="SEミュート">🔊</button>
                <button type="button" id="kr-btn-help" class="adv-icon-btn" title="あそびかた">❓</button>
                <button type="button" id="kr-btn-exit" class="adv-icon-btn" title="やめる">✕</button>
            </div>
        </header>

        <main class="kr-play-body">
            <!-- 読み札（歴史的仮名遣い＋2秒間合い＋既存タイム残量バー流用） -->
            <section id="kr-yomi-box" class="kr-yomi-box">
                <div class="kr-yomi-top">
                    <span id="kr-yomi-badge" class="kr-yomi-badge">📣 第1首</span>
                    <span id="kr-km-pill" class="kr-km-pill"></span>
                    <button type="button" id="kr-btn-replay" class="kr-mini-toggle">🔊 もう一回読む</button>
                </div>

                <div class="kr-yomi-text-box">
                    <div id="kr-yomi-kami" class="kr-yomi-kami">準備中…</div>
                    <div id="kr-yomi-shimo" class="kr-yomi-shimo"></div>
                </div>

                <!-- 既存のアドベンチャー共通タイマーバー (.adv-timer-track / .adv-timer-fill) をそのまま流用 -->
                <div id="kr-timer-wrap" class="kr-timer-wrap">
                    <div class="kr-timer-meta">
                        <span id="kr-timer-label">⏱ タイム残量</span>
                        <span id="kr-timer-sec">--</span>
                    </div>
                    <div class="adv-timer-track">
                        <div id="kr-timer-fill" class="adv-timer-fill"></div>
                    </div>
                </div>

                <div id="kr-meaning-banner" class="kr-meaning-banner hidden"></div>
            </section>

            <!-- クイック表示切替 ＆ SPボタン -->
            <div class="kr-action-bar">
                <div class="kr-quick-toggles">
                    <button type="button" id="kr-quick-kana" class="kr-mini-toggle">あ 仮名</button>
                    <button type="button" id="kr-quick-vert" class="kr-mini-toggle">🀄 縦書き</button>
                    <button type="button" id="kr-quick-hint" class="kr-mini-toggle">✨ 決まり字</button>
                </div>
                <button type="button" id="kr-sp-btn" class="adv-sp-btn" disabled style="min-height:36px;padding:4px 12px;">
                    ✨ SP (0/3)
                </button>
            </div>

            <!-- 畳ボード（和紙取り札） -->
            <section class="kr-tatami-board">
                <div id="kr-otetsuki-toast" class="kr-otetsuki-toast hidden">💦 お手つき！少し待ってね…</div>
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

function bindKarutaDomEvents() {
    document.getElementById('kr-setup-close-x')?.addEventListener('click', closeKarutaSetup);
    document.getElementById('kr-setup-close-btn')?.addEventListener('click', closeKarutaSetup);
    document.getElementById('kr-setup-help-btn')?.addEventListener('click', () => openAdventureTutorial('karuta'));

    document.getElementById('kr-friend-clear-btn')?.addEventListener('click', () => {
        krState.friendGhost = null;
        renderKarutaSetup();
    });

    document.querySelectorAll('[data-kr-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
            const m = btn.dataset.krMode;
            playSE('count');
            if (m === 'zukan') {
                openKarutaZukan();
                return;
            }
            krState.mode = m;
            renderKarutaSetup();
        });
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
    });

    const togglePref = (key) => {
        const prefs = getPrefs();
        prefs[key] = !prefs[key];
        if (key === 'voice' && !prefs.voice) stopKarutaSpeech();
        saveGame();
        renderKarutaSetup();
        updateQuickAssistButtons();
        if (krState.playing) {
            renderKarutaBoard();
            renderYomiDisplay();
        }
    };

    document.getElementById('kr-pref-kana')?.addEventListener('click', () => togglePref('kana'));
    document.getElementById('kr-pref-vertical')?.addEventListener('click', () => togglePref('vertical'));
    document.getElementById('kr-pref-hint')?.addEventListener('click', () => togglePref('kimarijiHint'));
    document.getElementById('kr-pref-voice')?.addEventListener('click', () => togglePref('voice'));

    document.getElementById('kr-quick-kana')?.addEventListener('click', () => togglePref('kana'));
    document.getElementById('kr-quick-vert')?.addEventListener('click', () => togglePref('vertical'));
    document.getElementById('kr-quick-hint')?.addEventListener('click', () => togglePref('kimarijiHint'));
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

    document.getElementById('kr-btn-mute')?.addEventListener('click', () => {
        toggleMute();
        if (runtimeState.isMuted) stopKarutaSpeech();
        updateKarutaMuteIcons();
    });
    document.getElementById('kr-btn-help')?.addEventListener('click', () => openAdventureTutorial('karuta'));
    document.getElementById('kr-btn-exit')?.addEventListener('click', confirmExitKaruta);
    document.getElementById('kr-btn-replay')?.addEventListener('click', () => {
        if (krState.currentPoem) speakPoemWithTwoSecondGap(krState.currentPoem, true);
    });
    document.getElementById('kr-sp-btn')?.addEventListener('click', triggerKarutaSp);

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

function updateKarutaMuteIcons() {
    const muteBtn = document.getElementById('kr-btn-mute');
    if (muteBtn) muteBtn.textContent = runtimeState.isMuted ? '🔇' : '🔊';
    const voiceBtn = document.getElementById('kr-btn-voice-toggle');
    if (voiceBtn) voiceBtn.textContent = getPrefs().voice ? '🗣️' : '🤫';
}

function updateQuickAssistButtons() {
    const prefs = getPrefs();
    const qK = document.getElementById('kr-quick-kana');
    const qV = document.getElementById('kr-quick-vert');
    const qH = document.getElementById('kr-quick-hint');
    if (qK) qK.textContent = prefs.kana ? 'あ 歴史的仮名' : '漢 漢字まじり';
    if (qV) qV.textContent = prefs.vertical ? '🀄 縦書き' : '📄 横書き';
    if (qH) qH.textContent = prefs.kimarijiHint ? '✨ 決まり字ON' : '✨ 決まり字OFF';
    updateKarutaMuteIcons();
}

function renderKarutaSetup() {
    const st = ensureKarutaState();
    const prefs = st.prefs;
    const mastered = countMasteredPoems(st.mastery);
    const totalWins = (st.wins.easy || 0) + (st.wins.normal || 0) + (st.wins.hard || 0);

    const elM = document.getElementById('kr-stat-mastered');
    const elW = document.getElementById('kr-stat-wins');
    const elA = document.getElementById('kr-stat-avg');
    if (elM) elM.textContent = `${mastered} / 100首`;
    if (elW) elW.textContent = `${totalWins}勝`;
    if (elA) elA.textContent = st.bestAvgMs ? `${(st.bestAvgMs / 1000).toFixed(2)}秒` : '--';

    document.querySelectorAll('[data-kr-mode]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.krMode === krState.mode);
    });

    const cpuRow = document.getElementById('kr-cpu-row');
    if (cpuRow) cpuRow.classList.toggle('hidden', krState.mode !== 'versus');

    const startBtn = document.getElementById('kr-start-btn');
    if (startBtn) {
        startBtn.textContent = krState.mode === 'versus' ? '🎴 対戦かるたスタート！' : '⏱️ 早取りタイムアタック開始！';
    }

    const chipsBox = document.getElementById('kr-set-chips');
    if (chipsBox) {
        chipsBox.innerHTML = '';
        KARUTA_CARD_SETS.forEach(s => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `kr-set-chip ${s.id === krState.setId ? 'active' : ''}`;
            btn.textContent = s.label;
            btn.addEventListener('click', () => {
                krState.setId = s.id;
                if (krState.friendGhost && krState.friendGhost.setId !== s.id) {
                    krState.friendGhost = null;
                }
                playSE('count');
                renderKarutaSetup();
            });
            chipsBox.appendChild(btn);
        });
    }

    const curSet = KARUTA_CARD_SETS.find(s => s.id === krState.setId);
    const descEl = document.getElementById('kr-set-desc');
    if (descEl && curSet) descEl.textContent = curSet.desc;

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
    if (pK) {
        pK.textContent = prefs.kana ? 'あ 歴史的仮名（ひらがな）' : '漢 歴史的仮名（漢字まじり）';
        pK.classList.toggle('is-on', prefs.kana);
    }
    if (pV) {
        pV.textContent = prefs.vertical ? '🀄 和紙縦書き札' : '📄 横書き札';
        pV.classList.toggle('is-on', prefs.vertical);
    }
    if (pH) {
        pH.textContent = prefs.kimarijiHint ? '✨ 決まり字強調: ON' : '✨ 決まり字強調: OFF (+15%XP)';
        pH.classList.toggle('is-on', prefs.kimarijiHint);
    }
    if (pVo) {
        pVo.textContent = prefs.voice ? '🗣️ 読み上げ音声: ON' : '🗣️ 読み上げ音声: OFF';
        pVo.classList.toggle('is-on', prefs.voice);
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
    renderKarutaSetup();
    document.getElementById('kr-setup-overlay')?.classList.remove('hidden');
    await maybeShowFirstTimeTutorial('karuta');
}

export function closeKarutaSetup() {
    stopKarutaSpeech();
    document.getElementById('kr-setup-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

async function startKarutaMatch() {
    clearAllKarutaTimers();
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
    krState.spCharge = 0;
    krState.spFrozenUntil = 0;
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

    updateQuickAssistButtons();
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
            shimoEl.textContent = '……（2秒間合い）';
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
        status: 'active',
        dimmed: false,
        hinted: false
    }));

    krState.currentPoem = poem;
    krState.roundStartAt = performance.now();
    krState.kimarijiReachedAt = 0;
    krState.lockUntil = 0;
    krState.spFrozenUntil = 0;
    krState.lastRevealedKami = '';
    krState.lastRevealedShimo = '';
    krState.inGapPause = false;

    const km = krState.activeKimariji.get(poem.id) || { len: 1, text: '' };
    const cMeta = KARUTA_COLOR_META[poem.color];
    const badgeEl = document.getElementById('kr-yomi-badge');
    const kmPill = document.getElementById('kr-km-pill');
    const meaningEl = document.getElementById('kr-meaning-banner');
    if (badgeEl) badgeEl.textContent = `📣 第${krState.roundIndex + 1}首・${cMeta.short} No.${poem.id}`;
    if (kmPill) {
        kmPill.textContent = prefs.kimarijiHint
            ? `✨ ${krState.setId === 'all' ? '100首' : '色内'}決まり字「${km.text}」(${km.len}字)`
            : '🔥 決まり字ヒントOFF (+15%XP)';
    }
    if (meaningEl) meaningEl.classList.add('hidden');

    renderKarutaBoard();
    renderYomiDisplay();
    updateKarutaHud();

    // 音声読み上げ（上の句 → 正確に2秒間合い → 下の句）
    speakPoemWithTwoSecondGap(poem, false);

    // 字幕タイプライター（歴史的仮名遣い：上の句 → 正確に2,000ms間合い → 下の句）
    const kamiStr = prefs.kana ? poem.kamiKana : poem.kami;
    const shimoStr = prefs.kana ? poem.shimoKana : poem.shimo;
    const stepMs = KARUTA_SPEED_MS[prefs.speed] || 150;
    let kamiIdx = 0;
    let shimoIdx = 0;
    let nonSpaceShown = 0;
    let gapStartedAt = 0;

    // タイム残量バー（既存 .adv-timer-track / .adv-timer-fill 流用・100%→0%カウントダウン）
    const kmTimeMs = km.len * stepMs;
    const totalLimitMs = krState.mode === 'versus'
        ? Math.max(4500, kmTimeMs + cpuCfg.afterKmMs + Math.round(roundRng() * cpuCfg.jitterMs))
        : 12000;
    let remainMs = totalLimitMs;

    const timerFill = document.getElementById('kr-timer-fill');
    const timerSec = document.getElementById('kr-timer-sec');
    const timerLabel = document.getElementById('kr-timer-label');
    if (timerFill) {
        timerFill.style.width = '100%';
        timerFill.classList.remove('danger');
    }
    if (timerLabel) {
        timerLabel.textContent = krState.mode === 'versus' ? '⏱ タイム残量（CPUより早く取ろう！）' : '⏱ タイム残量（目標タイム）';
    }
    if (timerSec) timerSec.textContent = `${(remainMs / 1000).toFixed(1)}秒`;

    krState.typeTimer = setInterval(() => {
        if (!krState.playing || !krState.currentPoem) return;
        const now = performance.now();
        if (kamiIdx < kamiStr.length) {
            const ch = kamiStr[kamiIdx++];
            krState.lastRevealedKami += ch;
            if (ch !== ' ') nonSpaceShown++;
            if (krState.kimarijiReachedAt === 0 && nonSpaceShown >= km.len) {
                krState.kimarijiReachedAt = now;
            }
            renderYomiDisplay();
        } else if (gapStartedAt === 0) {
            // 上の句読み終わり → 正確に 2,000ms (2秒間) 空ける
            gapStartedAt = now;
            krState.inGapPause = true;
            renderYomiDisplay();
        } else if (now - gapStartedAt < KARUTA_KAMI_SHIMO_GAP_MS) {
            // 2秒間合い待機中
        } else if (shimoIdx < shimoStr.length) {
            krState.inGapPause = false;
            krState.lastRevealedShimo += shimoStr[shimoIdx++];
            renderYomiDisplay();
        } else {
            clearInterval(krState.typeTimer);
            krState.typeTimer = null;
        }
    }, stepMs);

    let lastTick = performance.now();
    krState.remainTimer = setInterval(() => {
        const now = performance.now();
        const dtMs = now - lastTick;
        lastTick = now;
        if (!krState.playing || !krState.currentPoem) return;

        if (now < krState.spFrozenUntil) {
            if (timerLabel) timerLabel.textContent = '❄️ SPスキル発動中！タイム残量ストップ';
            return;
        }
        if (timerLabel) {
            timerLabel.textContent = krState.mode === 'versus'
                ? '⏱ タイム残量（CPUより早く取ろう！）'
                : '⏱ タイム残量（目標タイム）';
        }

        remainMs = Math.max(0, remainMs - dtMs);
        const pct = Math.max(0, (remainMs / totalLimitMs) * 100);
        if (timerFill) {
            timerFill.style.width = `${pct}%`;
            timerFill.classList.toggle('danger', pct <= 30);
        }
        if (timerSec) timerSec.textContent = `${(remainMs / 1000).toFixed(1)}秒`;

        if (remainMs <= 0) {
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
        const dimCls = entry.dimmed ? 'is-dimmed' : '';
        const hintCls = entry.hinted ? 'is-hint' : '';
        const orientCls = prefs.vertical ? '' : 'is-horiz';

        btn.className = `kr-fuda-card ${cMeta.borderClass} ${statusCls} ${dimCls} ${hintCls} ${orientCls}`;

        // 取り札は常に歴史的仮名遣い（shimoKana または shimo）
        const text = prefs.kana ? p.shimoKana : p.shimo;
        const phrases = text.split(' ').map(s => escapeHtml(s));
        const corner = `<span class="kr-fuda-corner" style="color:${cMeta.hex}">${cMeta.code}</span>`;

        if (prefs.vertical) {
            btn.innerHTML = `${corner}<div class="kr-fuda-vertical">${phrases.map(line => `<span>${line}</span>`).join('')}</div>`;
        } else {
            btn.innerHTML = `${corner}<div class="kr-fuda-horizontal">${phrases.join('<br>')}</div>`;
        }

        btn.addEventListener('click', () => handleCardTap(idx, btn));
        grid.appendChild(btn);
    });
}

function handleCardTap(idx, btnEl) {
    if (!krState.playing || !krState.currentPoem) return;
    const now = performance.now();
    if (now < krState.lockUntil) return;

    const entry = krState.boardCards[idx];
    if (!entry || entry.status !== 'active') return;

    const target = krState.currentPoem;
    const prefs = getPrefs();
    const cpuCfg = KARUTA_CPU_LEVELS[krState.cpuLevel] || KARUTA_CPU_LEVELS.easy;

    if (entry.poem.id === target.id) {
        clearAllKarutaTimers();
        entry.status = 'player';
        playSE('correct');

        const baseAt = krState.kimarijiReachedAt || krState.roundStartAt;
        const reactMs = Math.max(120, Math.round(now - baseAt));
        krState.reactionSamples.push(reactMs);

        krState.playerScore++;
        krState.combo++;
        krState.bestCombo = Math.max(krState.bestCombo, krState.combo);
        krState.spCharge = Math.min(3, krState.spCharge + 1);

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

        showMeaningBanner(target, true, `${(reactMs / 1000).toFixed(2)}秒 / +${gain}XP`);

        krState.roundIndex++;
        krState.nextRoundTimer = setTimeout(startNextKarutaRound, 1500);
    } else {
        // お手つき
        playSE('miss');
        krState.misses++;
        if (krState.cpuLevel !== 'easy') krState.combo = 0;
        krState.lockUntil = now + cpuCfg.missLockMs;
        btnEl.classList.add('is-miss');
        setTimeout(() => btnEl.classList.remove('is-miss'), 340);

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
        entry.hinted = true;
    }

    krState.inGapPause = false;
    krState.lastRevealedKami = prefs.kana ? target.kamiKana : target.kami;
    krState.lastRevealedShimo = prefs.kana ? target.shimoKana : target.shimo;
    renderYomiDisplay();
    renderKarutaBoard();
    updateKarutaHud();

    showMeaningBanner(target, false, krState.mode === 'versus' ? 'CPUに先に取られた！' : '時間切れ！');

    krState.roundIndex++;
    krState.nextRoundTimer = setTimeout(startNextKarutaRound, 1750);
}

function showMeaningBanner(poem, won, extraText) {
    const el = document.getElementById('kr-meaning-banner');
    if (!el) return;
    const km = krState.activeKimariji.get(poem.id) || { text: '' };
    el.innerHTML = `<b>${won ? '⭕ 獲得' : '📌 正解札'}（${escapeHtml(extraText)}）</b>：No.${poem.id} ${escapeHtml(poem.poet)} ／ 決まり字「<b>${escapeHtml(km.text)}</b>」<br>${escapeHtml(poem.meaning)}`;
    el.classList.remove('hidden');
}

function triggerKarutaSp() {
    if (!krState.playing || !krState.currentPoem || krState.spCharge < 3) return;
    krState.spCharge = 0;
    playSE('win');

    const leader = resolveLeaderAttr();
    const decoys = krState.boardCards.filter(c => c.status === 'active' && c.poem.id !== krState.currentPoem.id && !c.dimmed);
    const dimCount = leader.attr === 'ALL' ? Math.ceil(decoys.length * 0.65) : Math.ceil(decoys.length * 0.5);
    decoys.slice(0, dimCount).forEach(c => { c.dimmed = true; });
    krState.spFrozenUntil = performance.now() + (leader.attr === 'TIME' ? 4500 : 3200);

    renderKarutaBoard();
    updateKarutaHud();
}

function updateKarutaHud() {
    const elP = document.getElementById('kr-hdr-player');
    const elC = document.getElementById('kr-hdr-cpu');
    const elPr = document.getElementById('kr-hdr-prog');
    const elCb = document.getElementById('kr-hdr-combo');
    const spBtn = document.getElementById('kr-sp-btn');

    if (elP) elP.textContent = `🙋 ${krState.playerScore}枚`;
    if (elC) elC.textContent = `🤖 ${krState.cpuScore}枚`;
    if (elPr) elPr.textContent = `📜 ${Math.min(krState.roundIndex + (krState.playing ? 1 : 0), krState.totalRounds)}/${krState.totalRounds}首`;
    if (elCb) elCb.textContent = `🔥 ${krState.combo}`;
    if (spBtn) {
        const ready = krState.playing && krState.spCharge >= 3;
        spBtn.disabled = !ready;
        spBtn.classList.toggle('ready', ready);
        spBtn.textContent = ready ? '✨ ひらめき発動!' : `✨ SP (${krState.spCharge}/3)`;
    }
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
        returnToCurrentCategory();
    }
}

// ============================================================================
// 全100首 五色百人一首図鑑＆練習モーダル
// ============================================================================

function openKarutaZukan() {
    ensureDomMounted();
    renderKarutaZukanFilters();
    renderKarutaZukanList();
    document.getElementById('kr-zukan-overlay')?.classList.remove('hidden');
}

function closeKarutaZukan() {
    stopKarutaSpeech();
    document.getElementById('kr-zukan-overlay')?.classList.add('hidden');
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
    poems: KARUTA_POEMS,
    gapMs: KARUTA_KAMI_SHIMO_GAP_MS
};
