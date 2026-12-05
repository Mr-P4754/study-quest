// ============================================================================
// STUDY QUEST RPG - Service Worker (sw.js)
// Ver 12.2.0: 画像付き問題出題機能（敵エリアオーバーレイ表示・モード別出題制御）
// ============================================================================

const CACHE_NAME = 'sq-static-v12.2.0';
const IMG_CACHE_NAME = 'sq-img-v1';
const IMG_CACHE_MAX_ENTRIES = 600;

// プレキャッシュ対象静的アセット一覧 (FR-03)
const PRECACHE_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './icons/icon-192.svg',
    './icons/icon-512.svg',
    './css/base.css?v=12.2.0',
    './css/layout.css?v=12.2.0',
    './css/components.css?v=12.2.0',
    './css/quests.css?v=12.2.0',
    './css/quiz-image.css?v=12.2.0',
    './css/special-quest.css?v=12.2.0',
    './css/studyel.css?v=12.2.0',
    './css/adventure-common.css?v=12.2.0',
    './css/adventure-tutorial.css?v=12.2.0',
    './css/onboarding.css?v=12.2.0',
    './css/paint.css?v=12.2.0',
    './css/defense.css?v=12.2.0',
    './css/tycoon.css?v=12.2.0',
    './css/pocket.css?v=12.2.0',
    './css/craft-survival.css?v=12.2.0',
    './js/main.js?v=12.2.0',
    './js/state.js?v=12.2.0',
    './js/studyel-engine.js?v=12.2.0',
    './js/onboarding.js?v=12.2.0',
    './js/utils.js?v=12.2.0',
    './js/api.js?v=12.2.0',
    './js/quiz-image-overlay.js?v=12.2.0',
    './js/battle-core.js?v=12.2.0',
    './js/quest-normal.js?v=12.2.0',
    './js/quest-explore.js?v=12.2.0',
    './js/gacha-shop.js?v=12.2.0',
    './js/ui-manager.js?v=12.2.0',
    './js/special-quest-engine.js?v=12.2.0',
    './js/avatar-engine.js?v=12.2.0',
    './js/farm-engine.js?v=12.2.0',
    './js/quiz-adapter.js?v=12.2.0',
    './js/qr-share-core.js?v=12.2.0',
    './js/adventure-tutorial.js?v=12.2.0',
    './js/paint-engine.js?v=12.2.0',
    './js/defense-engine.js?v=12.2.0',
    './js/tycoon-engine.js?v=12.2.0',
    './js/pocket-engine.js?v=12.2.0',
    './js/craft-survival-engine.js?v=12.2.0',
    './bgm/おさかなシャトル.mp3',
    'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js',
    'https://fonts.googleapis.com/css2?family=BIZ+UDPGothic:wght@400;700&display=swap'
];

/**
 * 画像専用キャッシュのエントリ数が上限を超えた場合、古い順に削除する
 * @param {Cache} cache
 * @param {number} maxEntries
 */
async function trimImageCache(cache, maxEntries) {
    try {
        const keys = await cache.keys();
        if (keys.length <= maxEntries) return;
        const removeCount = keys.length - maxEntries;
        for (let i = 0; i < removeCount; i++) {
            await cache.delete(keys[i]);
        }
    } catch (e) {}
}

/**
 * Google Drive CDN (lh*.googleusercontent.com) 画像専用フェッチ＆キャッシュ制御
 * - CORS モードで取得し status===200 かつ image/* のみ実サイズでキャッシュ保存
 *   （Chrome系の opaque 7MB 水増し計上と HTTP 429/403 誤キャッシュを防止）
 * - CORS 取得に失敗した場合も通常フェッチへフォールバックし、表示崩れを防ぐ
 * @param {Request} req
 * @returns {Promise<Response>}
 */
async function handleDriveImageRequest(req) {
    const cache = await caches.open(IMG_CACHE_NAME);
    const cacheKey = req.url;
    const cachedRes = await cache.match(cacheKey);
    if (cachedRes) return cachedRes;

    try {
        const corsRes = await fetch(req.url, {
            mode: 'cors',
            credentials: 'omit',
            referrerPolicy: 'no-referrer'
        });
        if (corsRes && corsRes.ok && corsRes.status === 200 && corsRes.type === 'cors') {
            const contentType = corsRes.headers.get('content-type') || '';
            if (contentType.startsWith('image/')) {
                const resClone = corsRes.clone();
                cache.put(cacheKey, resClone)
                    .then(() => trimImageCache(cache, IMG_CACHE_MAX_ENTRIES))
                    .catch(() => {});
            }
            return corsRes;
        }
        // 429 / 403 / 404 等はキャッシュせずそのまま返す
        return corsRes;
    } catch (corsErr) {
        // 万一 CORS が無効化された場合でも表示を維持するため通常フェッチへフォールバック（非キャッシュ）
        try {
            return await fetch(req);
        } catch (netErr) {
            return new Response('', { status: 408 });
        }
    }
}

/**
 * Service Worker インストールイベント
 * 静的アセットを CacheStorage に事前格納し即時待機解除 (FR-03, FR-06)
 */
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            console.log('[SW] プレキャッシュ開始:', CACHE_NAME);
            for (const asset of PRECACHE_ASSETS) {
                try {
                    await cache.add(asset);
                } catch (err) {
                    console.warn('[SW] プレキャッシュ個別スキップ:', asset, err.message);
                }
            }
            console.log('[SW] プレキャッシュ完了');
        }).then(() => self.skipWaiting())
    );
});

/**
 * Service Worker アクティベートイベント
 * 旧バージョンの静的キャッシュ・旧世代画像キャッシュを自動走査して破棄 (FR-06)
 */
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (
                        (key !== CACHE_NAME && key.startsWith('sq-static-')) ||
                        (key !== IMG_CACHE_NAME && key.startsWith('sq-img-'))
                    ) {
                        console.log('[SW] 旧バージョンキャッシュ破棄:', key);
                        return caches.delete(key);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

/**
 * フェッチ制御イベント (FR-04, FR-05)
 * - GAS API 通信は完全バイパス (FR-05)
 * - Google Drive CDN 画像は専用 CORS キャッシュ（status===200 のみ・件数上限管理）
 * - JS/CSS/ナビゲーションは Network First（最新コード優先＆フォールバックキャッシュ）
 * - その他画像・フォントは Cache First
 */
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);

    // GAS API 通信の物理的除外（バイパス）
    if (
        url.hostname.includes('script.google.com') ||
        url.hostname.includes('script.googleusercontent.com') ||
        url.hostname.includes('drive.google.com') ||
        url.searchParams.has('action') ||
        url.searchParams.has('grade')
    ) {
        return;
    }

    // Google Drive CDN (lh*.googleusercontent.com) 画像専用キャッシュ
    if (/^lh\d+\.googleusercontent\.com$/.test(url.hostname)) {
        event.respondWith(handleDriveImageRequest(req));
        return;
    }

    // ナビゲーションリクエスト（index.html 読み込み）
    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req)
                .then((networkRes) => {
                    if (networkRes && networkRes.status === 200) {
                        const resClone = networkRes.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone));
                    }
                    return networkRes;
                })
                .catch(async () => {
                    const cached = await caches.match('./index.html') ||
                                   await caches.match('./') ||
                                   await caches.match(req);
                    return cached || new Response('オフラインです', { status: 503, statusText: 'Offline' });
                })
        );
        return;
    }

    // スクリプト（JS）およびスタイル（CSS）は Network First で取得し、キャッシュ不整合を根絶
    const isScriptOrStyle = url.pathname.endsWith('.js') || url.pathname.endsWith('.css') || url.pathname.includes('/js/') || url.pathname.includes('/css/');
    if (isScriptOrStyle) {
        event.respondWith(
            fetch(req)
                .then((networkRes) => {
                    if (networkRes && (networkRes.status === 200 || networkRes.type === 'opaque')) {
                        const resClone = networkRes.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone).catch(() => {}));
                    }
                    return networkRes;
                })
                .catch(async () => {
                    // オフライン時はキャッシュから返却
                    const cached = await caches.match(req);
                    if (cached) return cached;
                    const urlWithoutQuery = req.url.split('?')[0];
                    return await caches.match(urlWithoutQuery) || new Response('', { status: 408 });
                })
        );
        return;
    }

    // 画像・フォント等は Cache First
    event.respondWith(
        caches.match(req).then((cachedRes) => {
            if (cachedRes) return cachedRes;
            return fetch(req)
                .then((networkRes) => {
                    if (networkRes && (networkRes.status === 200 || networkRes.type === 'opaque')) {
                        const resClone = networkRes.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone).catch(() => {}));
                    }
                    return networkRes;
                })
                .catch(async () => {
                    const urlWithoutQuery = req.url.split('?')[0];
                    return await caches.match(urlWithoutQuery) || new Response('', { status: 408 });
                });
        })
    );
});
