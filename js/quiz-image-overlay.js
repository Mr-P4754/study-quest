// ==========================================
// js/quiz-image-overlay.js
// 問題画像オーバーレイ表示・モード別ポリシー・先読みプリロード管理 (Ver 12.2.0)
// ==========================================

import {
    isValidImgUrl,
    convertDriveUrl,
    getOptimizedImgUrl,
    hasQuestionImage
} from './utils.js?v=13.0.0';

export { hasQuestionImage };

/**
 * 全ゲームモードの画像付き問題対応ポリシー（宣言的一元管理）
 * - 'overlay': 敵キャラ表示スペース（.enemy-visual-box）へ出題〜回答後までオーバーレイ表示
 * - 'exclude': アクション操作・リアルタイム戦況視認を優先し、出題プール＆セレクトから画像問題を自動除外
 */
export const QUIZ_IMAGE_MODE_POLICY = Object.freeze({
    normal: 'overlay',
    random: 'overlay',
    survival: 'overlay',
    revenge: 'overlay',
    explore: 'overlay',
    teamBattle: 'exclude',
    paint: 'exclude',
    defense: 'exclude',
    tycoon: 'exclude',
    pocket: 'exclude',
    craft: 'exclude'
});

/** コンテナ単位の描画状態管理 */
const _containerState = new WeakMap();
/** アクティブなオーバーレイ保持コンテナの追跡セット */
const _activeContainers = new Set();
/** 先読み済み最適化URLのキャッシュ（重複プリロード抑止・メモリ上限あり） */
const _preloadedUrls = new Set();
const _preloadMaxSize = 150;

/**
 * 指定コンテナ内のオーバーレイDOMを取得または初回生成する
 * @param {HTMLElement} containerEl
 */
function ensureOverlayElements(containerEl) {
    let state = _containerState.get(containerEl);
    if (state && state.overlayEl && containerEl.contains(state.overlayEl)) {
        return state;
    }

    const overlayEl = document.createElement('div');
    overlayEl.className = 'q-image-overlay hidden';
    overlayEl.setAttribute('aria-live', 'polite');

    const cardEl = document.createElement('div');
    cardEl.className = 'q-image-card';

    const loadingEl = document.createElement('div');
    loadingEl.className = 'q-image-loading hidden';
    loadingEl.innerHTML = '<div class="q-image-spinner" aria-hidden="true"></div><span class="q-image-loading-text">画像を読み込み中...</span>';

    const imgEl = document.createElement('img');
    imgEl.className = 'q-image-img hidden';
    imgEl.alt = '問題画像';
    imgEl.referrerPolicy = 'no-referrer';
    imgEl.decoding = 'async';
    imgEl.draggable = false;

    const errorEl = document.createElement('div');
    errorEl.className = 'q-image-error hidden';
    errorEl.innerHTML = '<div class="q-image-error-msg">🖼️ 画像を読み込めませんでした</div>';

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'q-image-retry-btn';
    retryBtn.textContent = '🔄 再読み込み';
    errorEl.appendChild(retryBtn);

    cardEl.appendChild(loadingEl);
    cardEl.appendChild(imgEl);
    cardEl.appendChild(errorEl);
    overlayEl.appendChild(cardEl);
    containerEl.appendChild(overlayEl);

    state = {
        overlayEl,
        cardEl,
        loadingEl,
        imgEl,
        errorEl,
        retryBtn,
        seq: 0,
        hideTimer: null,
        waitTimer: null,
        currentUrl: ''
    };
    _containerState.set(containerEl, state);
    return state;
}

/**
 * 対象コンテナ（.enemy-visual-box 等）に問題画像オーバーレイを表示する（拡大なし・閲覧専用）
 * - 正解・誤答後も次問題へ移るまで表示を維持するライフサイクル前提
 * - 未キャッシュ画像時は最大 maxWaitMs(既定2500ms) までロード完了を待機して Promise を返す
 *
 * @param {HTMLElement|null} targetContainer 対象コンテナ要素
 * @param {string} imageUrl 問題画像URL
 * @param {{ maxWaitMs?: number, altText?: string }} [options={}]
 * @returns {Promise<{ loaded: boolean, timedOut: boolean, skipped?: boolean }>}
 */
export function showQuizImage(targetContainer, imageUrl, options = {}) {
    if (!targetContainer) {
        return Promise.resolve({ loaded: false, timedOut: false, skipped: true });
    }

    const normalized = convertDriveUrl(imageUrl || '');
    if (!isValidImgUrl(normalized)) {
        hideQuizImage(targetContainer, true);
        return Promise.resolve({ loaded: false, timedOut: false, skipped: true });
    }

    const state = ensureOverlayElements(targetContainer);
    const seq = ++state.seq;
    const maxWaitMs = Math.max(200, Number(options.maxWaitMs) || 2500);

    if (state.hideTimer) {
        clearTimeout(state.hideTimer);
        state.hideTimer = null;
    }
    if (state.waitTimer) {
        clearTimeout(state.waitTimer);
        state.waitTimer = null;
    }

    state.currentUrl = normalized;
    _activeContainers.add(targetContainer);

    const primaryUrl = getOptimizedImgUrl(normalized, 'quiz');
    const rawUrl = getOptimizedImgUrl(normalized, 'raw');

    const { overlayEl, loadingEl, imgEl, errorEl, retryBtn } = state;

    targetContainer.classList.add('has-q-image');
    overlayEl.classList.remove('hidden', 'is-leaving');
    // リフローでフェードインを確実に発火
    void overlayEl.offsetWidth;
    overlayEl.classList.add('is-visible');

    imgEl.alt = options.altText || '問題画像';
    errorEl.classList.add('hidden');

    const loadImage = (attemptUrl, isRetryRaw = false) => {
        return new Promise((resolve) => {
            let settled = false;
            const finish = (result) => {
                if (settled) return;
                settled = true;
                if (state.waitTimer) {
                    clearTimeout(state.waitTimer);
                    state.waitTimer = null;
                }
                resolve(result);
            };

            const onLoadSuccess = () => {
                if (state.seq !== seq) {
                    finish({ loaded: false, timedOut: false, skipped: true });
                    return;
                }
                loadingEl.classList.add('hidden');
                errorEl.classList.add('hidden');
                imgEl.classList.remove('hidden');
                finish({ loaded: true, timedOut: false });
            };

            const onLoadFail = () => {
                if (state.seq !== seq) {
                    finish({ loaded: false, timedOut: false, skipped: true });
                    return;
                }
                if (!isRetryRaw && primaryUrl !== rawUrl && !imgEl.dataset.rawRetried) {
                    imgEl.dataset.rawRetried = '1';
                    imgEl.src = rawUrl;
                    return;
                }
                loadingEl.classList.add('hidden');
                imgEl.classList.add('hidden');
                errorEl.classList.remove('hidden');
                finish({ loaded: false, timedOut: false });
            };

            imgEl.onload = onLoadSuccess;
            imgEl.onerror = onLoadFail;
            imgEl.referrerPolicy = 'no-referrer';
            imgEl.decoding = 'async';
            delete imgEl.dataset.rawRetried;

            // 同一URLかつ既にデコード済みの場合は0msで即時表示
            if (imgEl.getAttribute('src') === attemptUrl && imgEl.complete && imgEl.naturalWidth > 0) {
                onLoadSuccess();
                return;
            }

            imgEl.classList.add('hidden');
            loadingEl.classList.remove('hidden');
            imgEl.src = attemptUrl;

            // ブラウザメモリキャッシュヒットで同期的に complete になった場合
            if (imgEl.complete && imgEl.naturalWidth > 0) {
                onLoadSuccess();
                return;
            }

            // タイマー公平性セーフガード（上限待機後、読み込みは裏で継続しつつゲームタイマー開始を許可）
            state.waitTimer = setTimeout(() => {
                if (state.seq !== seq) {
                    finish({ loaded: false, timedOut: false, skipped: true });
                    return;
                }
                finish({ loaded: false, timedOut: true });
            }, maxWaitMs);
        });
    };

    retryBtn.onclick = (e) => {
        e.stopPropagation();
        if (state.seq !== seq) return;
        errorEl.classList.add('hidden');
        loadingEl.classList.remove('hidden');
        const bustSep = rawUrl.includes('?') ? '&' : '?';
        const retryUrl = rawUrl.startsWith('data:') ? rawUrl : `${rawUrl}${bustSep}sq_retry=${Date.now()}`;
        loadImage(retryUrl, true);
    };

    return loadImage(primaryUrl, false);
}

/**
 * 指定コンテナの問題画像オーバーレイを非表示にし、敵キャラを通常表示へ戻す
 * @param {HTMLElement|null} targetContainer
 * @param {boolean} [immediate=false]
 */
export function hideQuizImage(targetContainer, immediate = false) {
    if (!targetContainer) return;
    const state = _containerState.get(targetContainer);
    targetContainer.classList.remove('has-q-image');
    _activeContainers.delete(targetContainer);

    if (!state) return;
    state.seq++;
    state.currentUrl = '';

    if (state.hideTimer) {
        clearTimeout(state.hideTimer);
        state.hideTimer = null;
    }
    if (state.waitTimer) {
        clearTimeout(state.waitTimer);
        state.waitTimer = null;
    }

    const { overlayEl, loadingEl, imgEl, errorEl } = state;
    imgEl.onload = null;
    imgEl.onerror = null;

    if (immediate) {
        overlayEl.classList.remove('is-visible', 'is-leaving');
        overlayEl.classList.add('hidden');
        loadingEl.classList.add('hidden');
        errorEl.classList.add('hidden');
        return;
    }

    overlayEl.classList.remove('is-visible');
    overlayEl.classList.add('is-leaving');
    state.hideTimer = setTimeout(() => {
        overlayEl.classList.remove('is-leaving');
        overlayEl.classList.add('hidden');
        loadingEl.classList.add('hidden');
        errorEl.classList.add('hidden');
        state.hideTimer = null;
    }, 160);
}

/**
 * すべてのアクティブな問題画像オーバーレイを一括即時非表示・クリーンアップする
 */
export function hideAllQuizImages() {
    Array.from(_activeContainers).forEach((container) => {
        hideQuizImage(container, true);
    });
    if (typeof document !== 'undefined') {
        document.querySelectorAll('.has-q-image').forEach((el) => {
            hideQuizImage(el, true);
        });
    }
}

/**
 * 出題配列の次の lookahead 問（既定2問）に含まれる問題画像をバックグラウンドで先読みする
 * @param {Array<Object>} questions
 * @param {number} startIndex
 * @param {number} [lookahead=2]
 */
export function preloadQuizImages(questions, startIndex = 0, lookahead = 2) {
    if (!Array.isArray(questions) || questions.length === 0 || typeof Image === 'undefined') return;
    const len = questions.length;
    const count = Math.min(lookahead, len);

    for (let offset = 0; offset < count; offset++) {
        const idx = (startIndex + offset) % len;
        const q = questions[idx];
        if (!hasQuestionImage(q)) continue;

        const normalized = convertDriveUrl(q.imageUrl || q.image || q['画像URL'] || '');
        const optimizedUrl = getOptimizedImgUrl(normalized, 'quiz');
        if (!optimizedUrl || _preloadedUrls.has(optimizedUrl)) continue;

        if (_preloadedUrls.size >= _preloadMaxSize) {
            const firstKey = _preloadedUrls.values().next().value;
            if (firstKey !== undefined) _preloadedUrls.delete(firstKey);
        }
        _preloadedUrls.add(optimizedUrl);

        try {
            const preImg = new Image();
            preImg.referrerPolicy = 'no-referrer';
            preImg.decoding = 'async';
            preImg.src = optimizedUrl;
        } catch (e) {}
    }
}
