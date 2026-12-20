// ============================================================================
// STUDY QUEST RPG - Service Worker (sw.js)
// Ver 13.4.1: アドベンチャー新規2モード追加（🗺️めいろクエスト・🎴カルタクエスト）
// ============================================================================

const CACHE_NAME = 'sq-static-v13.4.1';
const IMG_CACHE_NAME = 'sq-img-v1';
const IMG_CACHE_MAX_ENTRIES = 600;
const AUDIO_CACHE_NAME = 'sq-audio-v1';
const AUDIO_CACHE_MAX_ENTRIES = 10;
const DATA_CACHE_NAME = 'sq-data-v1';

// 音声バックグラウンドキャッシュの多重取得防止セット
const _audioCachingInFlight = new Set();

// プレキャッシュ対象静的アセット一覧 (FR-03 / REQ-MOD04)
// ※ 大型BGM(MP3)は初回ロード帯域保護のため除外し、初回再生時に sq-audio-v1 へ遅延キャッシュする
const PRECACHE_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './icons/icon-192.svg',
    './icons/icon-512.svg',
    './css/base.css?v=13.4.1',
    './css/layout.css?v=13.4.1',
    './css/components.css?v=13.4.1',
    './css/quests.css?v=13.4.1',
    './css/quiz-image.css?v=13.4.1',
    './css/special-quest.css?v=13.4.1',
    './css/studyel.css?v=13.4.1',
    './css/adventure-common.css?v=13.4.1',
    './css/adventure-tutorial.css?v=13.4.1',
    './css/onboarding.css?v=13.4.1',
    './css/paint.css?v=13.4.1',
    './css/defense.css?v=13.4.1',
    './css/tycoon.css?v=13.4.1',
    './css/pocket.css?v=13.4.1',
    './css/craft-survival.css?v=13.4.1',
    './css/maze.css?v=13.4.1',
    './css/karuta.css?v=13.4.1',
    './css/themes.css?v=13.4.1',
    './js/lib/jsQR.min.js?v=13.4.1',
    './js/lib/qr-encoder.js?v=13.4.1',
    './js/core/dom-utils.js?v=13.4.1',
    './js/api/question-cache-db.js?v=13.4.1',
    './js/api/cloud-sync-queue.js?v=13.4.1',
    './js/shop/missions-titles.js?v=13.4.1',
    './js/shop/held-items.js?v=13.4.1',
    './js/shop/shop-system.js?v=13.4.1',
    './js/adventure/defense-defs.js?v=13.4.1',
    './js/adventure/craft-defs.js?v=13.4.1',
    './js/adventure/craft-blueprint.js?v=13.4.1',
    './js/adventure/maze-defs.js?v=13.4.1',
    './js/adventure/karuta-defs.js?v=13.4.1',
    './js/main.js?v=13.4.1',
    './js/state.js?v=13.4.1',
    './js/theme-catalog.js?v=13.4.1',
    './js/studyel-engine.js?v=13.4.1',
    './js/onboarding.js?v=13.4.1',
    './js/utils.js?v=13.4.1',
    './js/api.js?v=13.4.1',
    './js/quiz-image-overlay.js?v=13.4.1',
    './js/battle-core.js?v=13.4.1',
    './js/quest-normal.js?v=13.4.1',
    './js/quest-explore.js?v=13.4.1',
    './js/gacha-shop.js?v=13.4.1',
    './js/ui-manager.js?v=13.4.1',
    './js/special-quest-engine.js?v=13.4.1',
    './js/avatar-engine.js?v=13.4.1',
    './js/farm-engine.js?v=13.4.1',
    './js/quiz-adapter.js?v=13.4.1',
    './js/qr-share-core.js?v=13.4.1',
    './js/adventure-tutorial.js?v=13.4.1',
    './js/paint-engine.js?v=13.4.1',
    './js/defense-engine.js?v=13.4.1',
    './js/tycoon-engine.js?v=13.4.1',
    './js/pocket-engine.js?v=13.4.1',
    './js/craft-survival-engine.js?v=13.4.1',
    './js/maze-engine.js?v=13.4.1',
    './js/karuta-engine.js?v=13.4.1',
    'https://fonts.googleapis.com/css2?family=BIZ+UDPGothic:wght@400;700&display=swap'
];

/**
 * キャッシュのエントリ数が上限を超えた場合、古い順に削除する
 * @param {Cache} cache
 * @param {number} maxEntries
 */
async function trimCacheEntries(cache, maxEntries) {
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
 * HTTP Range ヘッダ（例: "bytes=0-1", "bytes=1024-", "bytes=-500"）を解析する
 * @param {string} rangeHeader
 * @param {number} totalLength
 * @returns {{ start: number, end: number } | null} 不正・範囲外は null
 */
function parseAudioRangeHeader(rangeHeader, totalLength) {
    if (typeof rangeHeader !== 'string' || !Number.isFinite(totalLength) || totalLength <= 0) {
        return null;
    }
    const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!m) return null;

    const startStr = m[1];
    const endStr = m[2];
    if (startStr === '' && endStr === '') return null;

    let start;
    let end;
    if (startStr === '') {
        // suffix-byte-range-spec: bytes=-N
        const suffixLen = parseInt(endStr, 10);
        if (!Number.isFinite(suffixLen) || suffixLen <= 0) return null;
        start = Math.max(0, totalLength - suffixLen);
        end = totalLength - 1;
    } else {
        start = parseInt(startStr, 10);
        end = endStr === '' ? (totalLength - 1) : parseInt(endStr, 10);
        if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
        if (start < 0 || start >= totalLength) return null;
        if (end < start) return null;
        if (end >= totalLength) end = totalLength - 1;
    }

    return { start, end };
}

/**
 * 音声ファイル（BGM MP3等）かどうかを判定する
 * @param {URL} url
 * @returns {boolean}
 */
function isAudioAssetUrl(url) {
    const p = url.pathname.toLowerCase();
    return p.includes('/bgm/') || p.endsWith('.mp3') || p.endsWith('.ogg') || p.endsWith('.m4a') || p.endsWith('.wav');
}

/**
 * 音声ファイル専用：遅延キャッシュ ＆ HTTP Range (206 Partial Content) 完全対応ハンドラ
 * - キャッシュヒット時: Range要求は206スライス合成（iOS Safari / Chrome ループ完全対応）、非Rangeは200返却
 * - キャッシュミス時: 初回再生を待たせず通常fetchを返却しつつ、裏で完全ファイル(200)を sq-audio-v1 へ永続保存
 * - オフライン＆未キャッシュ時: 503を返却し、クライアント側の MML 電子音フォールバックへ委譲
 * @param {Request} req
 * @param {FetchEvent} event
 * @returns {Promise<Response>}
 */
async function handleAudioRequest(req, event) {
    const url = new URL(req.url);
    const cacheKey = `${url.origin}${url.pathname}`;
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const cachedRes = await cache.match(cacheKey);

    if (cachedRes) {
        const rangeHeader = req.headers.get('range');
        const contentType = cachedRes.headers.get('content-type') || 'audio/mpeg';

        if (!rangeHeader) {
            const headers = new Headers(cachedRes.headers);
            headers.set('Accept-Ranges', 'bytes');
            return new Response(cachedRes.body, {
                status: 200,
                statusText: 'OK',
                headers
            });
        }

        const buf = await cachedRes.arrayBuffer();
        const total = buf.byteLength;
        const range = parseAudioRangeHeader(rangeHeader, total);
        if (!range) {
            return new Response('', {
                status: 416,
                statusText: 'Range Not Satisfiable',
                headers: {
                    'Content-Range': `bytes */${total}`,
                    'Accept-Ranges': 'bytes'
                }
            });
        }

        const slice = buf.slice(range.start, range.end + 1);
        return new Response(slice, {
            status: 206,
            statusText: 'Partial Content',
            headers: {
                'Content-Type': contentType,
                'Content-Range': `bytes ${range.start}-${range.end}/${total}`,
                'Content-Length': String(slice.byteLength),
                'Accept-Ranges': 'bytes'
            }
        });
    }

    // キャッシュミス時：バックグラウンドで完全ファイル(Range無し)を1回だけ取得して sq-audio-v1 へ保存
    if (!_audioCachingInFlight.has(cacheKey)) {
        _audioCachingInFlight.add(cacheKey);
        const bgCacheTask = fetch(cacheKey, { mode: 'same-origin' })
            .then(async (fullRes) => {
                if (fullRes && fullRes.ok && fullRes.status === 200) {
                    await cache.put(cacheKey, fullRes.clone());
                    await trimCacheEntries(cache, AUDIO_CACHE_MAX_ENTRIES);
                }
            })
            .catch(() => {})
            .finally(() => {
                _audioCachingInFlight.delete(cacheKey);
            });
        if (event && typeof event.waitUntil === 'function') {
            event.waitUntil(bgCacheTask);
        }
    }

    try {
        return await fetch(req);
    } catch (netErr) {
        return new Response('', { status: 503, statusText: 'Audio Offline' });
    }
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
                    .then(() => trimCacheEntries(cache, IMG_CACHE_MAX_ENTRIES))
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
 * 旧バージョンの静的キャッシュ・旧世代画像/音声キャッシュのみを自動破棄 (FR-06)
 * ※ sq-img-v1 / sq-audio-v1 はアプリ更新を跨いで永続保持する
 */
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (
                        (key !== CACHE_NAME && key.startsWith('sq-static-')) ||
                        (key !== IMG_CACHE_NAME && key.startsWith('sq-img-')) ||
                        (key !== AUDIO_CACHE_NAME && key.startsWith('sq-audio-')) ||
                        (key !== DATA_CACHE_NAME && key.startsWith('sq-data-'))
                    ) {
                        console.log('[SW] 旧バージョンキャッシュ破棄:', key);
                        return caches.delete(key);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

function isStaticDataJsonUrl(url) {
    return url.pathname.includes('/data/') && url.pathname.endsWith('.json');
}

async function handleStaticDataRequest(req) {
    const cleanUrl = req.url.split('?')[0];
    try {
        const networkRes = await fetch(req);
        if (networkRes && networkRes.status === 200) {
            const cache = await caches.open(DATA_CACHE_NAME);
            cache.put(cleanUrl, networkRes.clone()).catch(() => {});
        }
        return networkRes;
    } catch {
        const cache = await caches.open(DATA_CACHE_NAME);
        const cached = await cache.match(cleanUrl) || await cache.match(req);
        return cached || new Response(JSON.stringify({ error: 'offline' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

/**
 * フェッチ制御イベント (FR-04, FR-05)
 * - GAS API / Cloudflare Workers API 通信は完全バイパス (FR-05)
 * - 静的JSONミラー（./data/*.json）は Network First（sq-data-v1 オフラインフォールバック）
 * - 音声アセット(MP3等)はオンデマンド遅延キャッシュ＋Range(206)合成
 * - Google Drive CDN 画像は専用 CORS キャッシュ（status===200 のみ・件数上限管理）
 * - JS/CSS/ナビゲーションは Network First（最新コード優先＆フォールバックキャッシュ）
 * - その他画像・フォントは Cache First
 */
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);

    // GAS API / Cloudflare Workers API 通信の物理的除外（バイパス）
    if (
        url.hostname.includes('script.google.com') ||
        url.hostname.includes('script.googleusercontent.com') ||
        url.hostname.includes('drive.google.com') ||
        url.hostname.endsWith('.workers.dev') ||
        url.searchParams.has('action') ||
        url.searchParams.has('grade')
    ) {
        return;
    }

    // 静的JSONミラー（./data/manifest.json, master.json, grades/*.json）：Network First
    if (url.origin === self.location.origin && isStaticDataJsonUrl(url)) {
        event.respondWith(handleStaticDataRequest(req));
        return;
    }

    // 同一オリジン音声アセット（MP3等）：初回再生時オンデマンド遅延キャッシュ＋Range対応
    if (url.origin === self.location.origin && isAudioAssetUrl(url)) {
        event.respondWith(handleAudioRequest(req, event));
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
