// ==========================================
// js/api.js (GASバックエンド通信・クラウド同期)
// ==========================================

import {
    API_URL, SAVE_API_URL, STATIC_DATA_BASE_URL, GRADE_STATIC_FILE_MAP,
    rawData, gameState, dailyMissions, runtimeState, saveGame,
    getAuthSecret, setAuthSecret, generateAuthSecret,
    getSaveRevision, setSaveRevision, setHasTransferPin,
    FARM_DEFAULT_SLOTS, FARM_MAX_SLOTS, HELD_ITEM_PITY_MAX,
    normalizePaintState, normalizeDefenseState, normalizeTycoonState, normalizePocketState, normalizeSurvivalCraftState, normalizeTutorialSeenState, normalizeOnboardingState
} from './state.js?v=13.0.0';
import { isGradeMatch, ALL_GRADES, convertDriveUrl } from './utils.js?v=13.0.0';

// ==========================================
// IndexedDB スマートキャッシュマネージャー
// （マスター更新日時 updatedAt に完全連動・UI/ゲーム挙動への悪影響を完全遮断）
// ==========================================
const DB_NAME = 'SQ_QuestionDatabase';
const DB_VERSION = 1;
const STORE_NAME = 'question_cache';

/**
 * IndexedDB 接続オープンヘルパー（環境非対応やエラー時は安全に null を返却）
 */
function openQuestionDB() {
    return new Promise((resolve) => {
        try {
            const idb = typeof window !== 'undefined' ? window.indexedDB : null;
            if (!idb) {
                resolve(null);
                return;
            }
            const req = idb.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'grade' });
                }
            };
            req.onsuccess = (e) => resolve(e.target.result);
            req.onerror = () => resolve(null);
        } catch (e) {
            resolve(null);
        }
    });
}

/**
 * 日時文字列のタイムスタンプ化ヘルパー
 */
function parseDateTime(timeStr) {
    if (!timeStr) return 0;
    try {
        const s = timeStr.toString().trim().replace(/\//g, '-');
        const t = Date.parse(s);
        return isNaN(t) ? 0 : t;
    } catch {
        return 0;
    }
}

/**
 * 指定学年の問題キャッシュを取得（半角正規化キーを優先検索し、全角キーもフォールバック対応）
 */
async function getCachedGradeData(gradeCode) {
    const db = await openQuestionDB();
    if (!db) return null;
    const clean = gradeCode ? gradeCode.toString().trim() : '';
    const halfG = toHalfWidth(clean);
    const fullG = toFullWidth(clean);

    return new Promise((resolve) => {
        try {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);

            // 1. まず半角キー（正規化キー）で検索
            const reqHalf = store.get(halfG);
            reqHalf.onsuccess = () => {
                if (reqHalf.result && reqHalf.result.data) {
                    return resolve(reqHalf.result);
                }
                // 2. 半角で見つからず全角と異なる場合、全角キーでフォールバック検索
                if (fullG && fullG !== halfG) {
                    const reqFull = store.get(fullG);
                    reqFull.onsuccess = () => {
                        if (reqFull.result && reqFull.result.data) {
                            return resolve(reqFull.result);
                        }
                        resolve(null);
                    };
                    reqFull.onerror = () => resolve(null);
                } else {
                    resolve(null);
                }
            };
            reqHalf.onerror = () => resolve(null);
        } catch (e) {
            resolve(null);
        }
    });
}

/**
 * 指定学年の問題キャッシュを保存（半角正規化キー1本に統一し、古い全角キーがあれば自動消去）
 */
async function saveCachedGradeData(gradeCode, data) {
    const db = await openQuestionDB();
    if (!db || !data) return;
    const clean = gradeCode ? gradeCode.toString().trim() : '';
    const halfG = toHalfWidth(clean);
    const fullG = toFullWidth(clean);

    return new Promise((resolve) => {
        try {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            const updatedAt = String(data.updatedAt || data.version || '');
            const questionCount = Array.isArray(data.questions) ? data.questions.length : 0;
            const typingCount = Array.isArray(data.typing) ? data.typing.length : 0;

            // 半角正規化キーで保存
            store.put({
                grade: halfG,
                updatedAt: updatedAt,
                questionCount: questionCount,
                typingCount: typingCount,
                data: data,
                timestamp: Date.now()
            });

            // 過去の古い全角キー（例: '中１'）がストアに残っていれば削除して一本化
            if (fullG && fullG !== halfG) {
                store.delete(fullG);
            }

            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        } catch (e) {
            resolve(false);
        }
    });
}

/**
 * 全問題キャッシュの完全消去（手動クリア・再同期安全弁）
 */
export async function clearQuestionCache() {
    const db = await openQuestionDB();
    if (!db) return false;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            const req = store.clear();
            req.onsuccess = () => {
                console.log('[SQ-Cache] 問題キャッシュを完全消去しました。');
                resolve(true);
            };
            req.onerror = () => resolve(false);
        } catch (e) {
            resolve(false);
        }
    });
}

/**
 * IndexedDB内の全学年キャッシュ状況を取得（可視化用）
 */
export async function getQuestionCacheStatus() {
    const db = await openQuestionDB();
    if (!db) return [];
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => resolve([]);
        } catch (e) {
            resolve([]);
        }
    });
}

/**
 * IndexedDB にキャッシュ済みの全学年データをメモリ（rawData.questions / typing）へ一括展開
 * リベンジモード起動時など、全学年横断で問題IDを照合する際の未ロード誤判定を防止する
 */
export async function hydrateAllCachedGrades() {
    const records = await getQuestionCacheStatus();
    if (!Array.isArray(records) || records.length === 0) return 0;
    let hydrated = 0;
    for (const rec of records) {
        if (!rec || !rec.data) continue;
        const g = rec.grade || rec.data.grade || rec.data.gradeCode || '';
        if (!g) continue;
        const cleanG = String(g).trim();
        if (!rawData.loadedGrades || !rawData.loadedGrades.has(toHalfWidth(cleanG))) {
            parseAndMergeGradeData(rec.data, cleanG);
            hydrated++;
        }
    }
    return hydrated;
}

/**
 * 指定学年の問題をサーバーから即時強制同期（キャッシュバスター直結・リロード不要）
 */
export async function forceSyncGradeQuestions(gradeCode) {
    if (!gradeCode) throw new Error('学年が指定されていません。');
    const cleanGrade = gradeCode.toString().trim();
    console.log(`[SQ-ForceSync] 学年【${cleanGrade}】の即時強制同期を開始...`);

    const serverData = await fetchGradeFromServer(cleanGrade, { forceGas: true });
    if (!serverData) {
        throw new Error(`学年【${cleanGrade}】のデータをサーバーから取得できませんでした。ネット接続またはサーバー状態を確認してください。`);
    }

    // 1. IndexedDB キャッシュを最新データで上書き保存
    await saveCachedGradeData(cleanGrade, serverData);

    // 2. メモリ内の問題データも最新データでクリーンに置き換え
    parseAndMergeGradeData(serverData, cleanGrade);

    const qCount = Array.isArray(serverData.questions) ? serverData.questions.length : 0;
    const tCount = Array.isArray(serverData.typing) ? serverData.typing.length : 0;
    const updatedAt = String(serverData.updatedAt || serverData.version || '不明');

    console.log(`[SQ-ForceSync] 学年【${cleanGrade}】の強制同期完了: 通常${qCount}問 / タイピング${tCount}問 (更新: ${updatedAt})`);

    // 3. 画面の教科一覧を即座に再描画
    if (typeof window !== 'undefined' && typeof window.filterSubjects === 'function') {
        window.filterSubjects();
    }

    return {
        success: true,
        grade: cleanGrade,
        questionCount: qCount,
        typingCount: tCount,
        updatedAt: updatedAt
    };
}

/**
 * 全学年の一括即時強制同期
 */
export async function forceSyncAllGrades(onProgress) {
    console.log('[SQ-ForceSync] 全学年の一括強制同期を開始...');
    const results = [];
    for (let i = 0; i < ALL_GRADES.length; i++) {
        const g = ALL_GRADES[i];
        if (typeof onProgress === 'function') {
            onProgress(g, i + 1, ALL_GRADES.length);
        }
        try {
            const res = await forceSyncGradeQuestions(g);
            results.push(res);
        } catch (err) {
            console.warn(`[SQ-ForceSync] 学年【${g}】の同期失敗:`, err);
            results.push({ success: false, grade: g, error: err.message });
        }
    }
    return results;
}

if (typeof window !== 'undefined') {
    window.clearQuestionCache = clearQuestionCache;
    window.getQuestionCacheStatus = getQuestionCacheStatus;
    window.hydrateAllCachedGrades = hydrateAllCachedGrades;
    window.forceSyncGradeQuestions = forceSyncGradeQuestions;
    window.forceSyncAllGrades = forceSyncAllGrades;
}

// ==========================================
// 強制クラウドセーブ＆ID自動保全システム (CloudSyncQueue)
// ==========================================

/**
 * クラウドセーブ用送信ペイロードの生成ヘルパー
 * （要件定義書 5. データモデルに準拠）
 */
export function createSavePayload() {
    let storedUserId = '';
    try {
        if (typeof localStorage !== 'undefined') storedUserId = localStorage.getItem('sq_user_id') || '';
    } catch (e) {}
    const rawUserId = runtimeState?.currentUserId || storedUserId || '';
    return {
        action: 'save',
        protocolVersion: 2,
        userId: String(rawUserId).trim(),
        authSecret: getAuthSecret(),
        baseRevision: getSaveRevision(),
        data: {
            xp: Number(gameState.xp) || 0,
            equippedParty: Array.isArray(gameState.equippedParty) ? gameState.equippedParty : [String(gameState.equipped || '1'), null, null],
            unlockedSlots: Number(gameState.unlockedSlots) || 1,
            equipped: String((gameState.equippedParty && gameState.equippedParty[0]) || gameState.equipped || '1'),
            itemLevels: gameState.itemLevels || {},
            charaInventory: gameState.charaInventory || {},
            heldItemInventory: gameState.heldItemInventory || {},
            heldItemPityCount: Math.max(0, Math.min(HELD_ITEM_PITY_MAX, parseInt(gameState.heldItemPityCount, 10) || 0)),
            teamParty: Array.isArray(gameState.teamParty) ? gameState.teamParty : [null, null, null],
            missions: dailyMissions || {},
            stats: gameState.stats || {},
            subjectStats: gameState.subjectStats || {},
            unlockedTitles: Array.isArray(gameState.unlockedTitles) ? gameState.unlockedTitles : [],
            claimedGifts: Array.isArray(gameState.claimedGifts) ? gameState.claimedGifts : [],
            claimedGiftCodes: Array.isArray(gameState.claimedGiftCodes) ? gameState.claimedGiftCodes : [],
            revengeList: Array.isArray(gameState.revengeList) ? gameState.revengeList : [],
            unitProgress: gameState.unitProgress || {},
            inventory: gameState.inventory || {},
            calcRecords: gameState.calcRecords || {},
            studyel: gameState.studyel || {},
            farm: gameState.farm || { unlockedSlots: FARM_DEFAULT_SLOTS, slots: Array(FARM_MAX_SLOTS).fill(null), totalCareCount: 0 },
            avatar: gameState.avatar || {},
            unlockedAvatars: Array.isArray(gameState.unlockedAvatars) ? gameState.unlockedAvatars : [],
            theme: gameState.theme || 'dark',
            paint: gameState.paint || {},
            defense: gameState.defense || {},
            tycoon: gameState.tycoon || {},
            pocket: gameState.pocket || {},
            survivalCraft: gameState.survivalCraft || {},
            tutorialSeen: gameState.tutorialSeen || {},
            onboarding: gameState.onboarding || {}
        }
    };
}

/**
 * クラウドセーブ前のデータ保護セーフガード検証
 * 空データ・未初期化状態でのクラウド上書きを物理遮断する
 */
export function validateSaveData(payload) {
    if (!payload || typeof payload !== 'object') return false;
    if (!payload.userId) return false;
    const d = payload.data;
    if (!d || typeof d !== 'object') return false;

    // 【最優先・絶対厳守安全ガード】
    // charaInventory が未初期化、オブジェクトでない、またはキーが空の場合はクラウド上書きを物理遮断
    if (!d.charaInventory || typeof d.charaInventory !== 'object' || Object.keys(d.charaInventory).length === 0) {
        console.warn('[SQ-CloudSyncGuard] クラウドセーブ遮断: charaInventory が空または未初期化のため送信を中止しました。');
        return false;
    }
    return true;
}

/**
 * 非同期キュー管理クラス (CloudSyncQueue)
 * ・楽観的UI（即時画面ロック解除、スピナーなし）
 * ・重複要求の最新統合（Coalesce）＆ 最小クールダウン(45秒)＋ジッター(0〜8秒)平準化
 * ・指数バックオフ + フルジッター（最大5回リトライ）
 * ・v2 楽観ロック(revision)競合・認証エラー検知
 * ・画面離脱時の fetch(..., { keepalive: true }) 保証
 */
export class CloudSyncQueue {
    constructor() {
        this.baseDelay = 2000;          // リトライ基本ディレイ 2秒
        this.maxRetries = 5;            // 最大リトライ回数 5回
        this.timeoutMs = 15000;         // 通常送信タイムアウト 15秒
        this.minSyncIntervalMs = 45000; // 自動同期の最小間隔 45秒（一斉スパイク平準化）
        this.maxJitterMs = 8000;        // ランダムジッター上限 8秒

        this.isSending = false;         // 通信実行中フラグ
        this.hasPendingRequest = false; // 通信中の新規リクエスト保留フラグ
        this.retryCount = 0;            // 現在のリトライ試行回数
        this.retryTimer = null;         // リトライ待機タイマー
        this.cooldownTimer = null;      // クールダウン待機タイマー
        this.lastSentAt = 0;            // 最後の正常送信時刻 (ms)

        this.status = 'idle';           // 'idle' | 'saving' | 'retrying' | 'synced' | 'conflict' | 'error'
        this.lastSyncTime = null;       // 最後の正常同期日時 (Date)
        this.listeners = [];            // 状態購読リスナー

        this.initExitListeners();
    }

    /**
     * 画面離脱時（pagehide / visibilitychange hidden）の自動送信保証
     */
    initExitListeners() {
        if (typeof window === 'undefined') return;

        const handleExit = () => {
            // クールダウン待機中・保留中リクエスト・リトライ待ちがあれば離脱時に即座に送信
            if (this.hasPendingRequest || this.isSending || this.retryTimer || this.cooldownTimer) {
                if (this.cooldownTimer) {
                    clearTimeout(this.cooldownTimer);
                    this.cooldownTimer = null;
                }
                this.sendBeaconSync();
            }
        };

        window.addEventListener('pagehide', handleExit);
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') {
                    handleExit();
                }
            });
        }
    }

    /**
     * 同期状態リスナーの登録
     */
    subscribe(listener) {
        if (typeof listener === 'function') {
            this.listeners.push(listener);
            listener(this.status, this.getFormattedSyncTime());
        }
    }

    /**
     * 状態通知ヘルパー
     */
    notifyStatus(status) {
        this.status = status;
        const timeStr = this.getFormattedSyncTime();
        this.listeners.forEach(fn => {
            try { fn(status, timeStr); } catch (e) { console.error('[SQ-CloudSync] リスナー実行エラー:', e); }
        });
    }

    getFormattedSyncTime() {
        if (!this.lastSyncTime) return '';
        const h = ('0' + this.lastSyncTime.getHours()).slice(-2);
        const m = ('0' + this.lastSyncTime.getMinutes()).slice(-2);
        return `${h}:${m}`;
    }

    /**
     * 強制セーブ要求受付（リザルト確定時・クエスト終了時など）
     * 楽観的UI: 画面を一切ロックせずバックグラウンド実行（最小間隔＋ジッターでスパイク抑制）
     * @param {{ immediate?: boolean }} [options]
     */
    requestSync(options = {}) {
        const immediate = Boolean(options && options.immediate);
        this.hasPendingRequest = true;

        if (this.retryTimer) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }

        if (this.isSending) {
            return;
        }

        if (!immediate && this.lastSentAt > 0 && this.minSyncIntervalMs > 0) {
            const elapsed = Date.now() - this.lastSentAt;
            if (elapsed < this.minSyncIntervalMs) {
                if (!this.cooldownTimer) {
                    const jitter = this.maxJitterMs > 0 ? Math.floor(Math.random() * this.maxJitterMs) : 0;
                    const waitMs = Math.max(50, (this.minSyncIntervalMs - elapsed) + jitter);
                    this.notifyStatus('retrying');
                    this.cooldownTimer = setTimeout(() => {
                        this.cooldownTimer = null;
                        this.processNext();
                    }, waitMs);
                }
                return;
            }
        }

        if (this.cooldownTimer) {
            clearTimeout(this.cooldownTimer);
            this.cooldownTimer = null;
        }
        this.processNext();
    }

    /**
     * キュー処理ループ
     */
    async processNext() {
        if (this.isSending) return;
        if (!this.hasPendingRequest) return;

        const payload = createSavePayload();

        // データ保護セーフガード検証
        if (!validateSaveData(payload)) {
            this.hasPendingRequest = false;
            this.notifyStatus('error');
            return;
        }

        this.isSending = true;
        this.hasPendingRequest = false;
        this.notifyStatus('saving');

        const result = await this.sendPayload(payload);
        this.isSending = false;

        if (result.ok) {
            this.retryCount = 0;
            this.lastSentAt = Date.now();
            this.lastSyncTime = new Date();
            if (typeof result.revision === 'number' && Number.isFinite(result.revision)) {
                setSaveRevision(result.revision);
            }
            this.notifyStatus('synced');

            // 送信中に新たなリクエストが届いていた場合はクールダウン付きで再予約
            if (this.hasPendingRequest) {
                this.requestSync({ immediate: false });
            }
        } else if (result.status === 'conflict') {
            // 別端末で新しいリビジョンが保存済み：古いデータでの強制上書きを抑止
            this.retryCount = 0;
            this.hasPendingRequest = false;
            console.warn('[SQ-CloudSync] リビジョン競合を検知しました（serverRevision=' + result.serverRevision + '）');
            this.notifyStatus('conflict');
        } else if (result.status === 'auth_failed') {
            this.retryCount = 0;
            this.hasPendingRequest = false;
            console.warn('[SQ-CloudSync] 端末認証エラー:', result.message);
            this.notifyStatus('error');
        } else {
            // 通信失敗・ロック混雑: 保留状態に戻して指数バックオフ再試行
            this.hasPendingRequest = true;
            if (this.retryCount < this.maxRetries) {
                const maxWait = this.baseDelay * Math.pow(2, this.retryCount);
                const waitTime = Math.floor(Math.random() * maxWait);
                this.retryCount++;
                console.warn(`[SQ-CloudSync] 保存失敗。リトライ ${this.retryCount}/${this.maxRetries} (${waitTime}ms後に再試行)`);
                this.notifyStatus('retrying');

                this.retryTimer = setTimeout(() => {
                    this.retryTimer = null;
                    this.processNext();
                }, waitTime);
            } else {
                console.error('[SQ-CloudSync] 最大リトライ回数(5回)を超過しました。次回トリガー時に再開します。');
                this.retryCount = 0;
                this.notifyStatus('error');
            }
        }
    }

    /**
     * 通常送信（AbortController 15秒タイムアウト, Content-Type: text/plain で CORS Preflight 抑制）
     */
    async sendPayload(payload) {
        const controller = new AbortController();
        const timerId = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
            const res = await fetch(SAVE_API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify(payload),
                signal: controller.signal
            });
            clearTimeout(timerId);

            let json = null;
            try { json = await res.json(); } catch {}

            if (json && json.status === 'success') {
                return { ok: true, status: 'success', revision: json.revision };
            }
            if (res.status === 409 || (json && (json.status === 'conflict' || json.errorCode === 'REVISION_CONFLICT'))) {
                return {
                    ok: false,
                    status: 'conflict',
                    serverRevision: json?.serverRevision,
                    message: json?.message || '別端末で新しいデータが保存されています。'
                };
            }
            if (res.status === 403 || (json && json.errorCode === 'AUTH_FAILED')) {
                return {
                    ok: false,
                    status: 'auth_failed',
                    message: json?.message || '端末認証に失敗しました。'
                };
            }
            if (!res.ok) {
                console.warn(`[SQ-CloudSync] HTTPエラー: ${res.status}`);
            }
            return { ok: false, status: 'retry', message: json?.message || '' };
        } catch (e) {
            clearTimeout(timerId);
            console.warn('[SQ-CloudSync] 通信例外:', e.message || e);
            return { ok: false, status: 'retry', message: e.message || '' };
        }
    }

    /**
     * 画面離脱時保証（fetch keepalive: true）
     */
    sendBeaconSync() {
        const payload = createSavePayload();
        if (!validateSaveData(payload)) return;

        try {
            if (typeof fetch === 'function') {
                fetch(SAVE_API_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify(payload),
                    keepalive: true
                }).catch(() => {});
            }
        } catch (e) {
            console.warn('[SQ-CloudSync] 離脱時送信例外:', e);
        }
    }
}

// シングルトンインスタンスのエクスポート
export const cloudSync = new CloudSyncQueue();
if (typeof window !== 'undefined') {
    window.cloudSync = cloudSync;
}

function showApiAlert(msg) {
    if (typeof window !== 'undefined' && typeof window.showAlert === 'function') {
        return window.showAlert(msg);
    }
    return Promise.resolve(true);
}

function showApiConfirm(msg) {
    if (typeof window !== 'undefined' && typeof window.showConfirm === 'function') {
        return window.showConfirm(msg);
    }
    return Promise.resolve(false);
}

/**
 * 引き継ぎQRコード文字列のパース（sq_xfer:1:<userId>:<authSecret>）
 */
export function parseTransferQrPayload(rawStr) {
    const str = String(rawStr || '').trim();
    if (!str) return null;
    const match = /^sq_xfer:1:([A-Za-z0-9_-]{4,48}):([A-Za-z0-9_-]{16,128})$/.exec(str);
    if (!match) return null;
    return {
        userId: match[1],
        authSecret: match[2]
    };
}

/**
 * 引き継ぎ用あいことばPIN（4〜6桁数字）をサーバーへ登録
 */
export async function setTransferPinApi(rawPin) {
    const pin = toHalfWidth(String(rawPin || '')).trim();
    if (!/^\d{4,6}$/.test(pin)) {
        return {
            status: 'error',
            errorCode: 'INVALID_PIN_FORMAT',
            message: 'あいことばPINは半角数字4〜6桁で入力してください。'
        };
    }
    const rawUserId = runtimeState?.currentUserId || (typeof localStorage !== 'undefined' ? localStorage.getItem('sq_user_id') : '') || '';
    const userId = String(rawUserId).trim();
    if (!userId) {
        return { status: 'error', errorCode: 'INVALID_USER_ID', message: 'ユーザーIDが見つかりません。' };
    }

    try {
        const res = await fetch(SAVE_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({
                action: 'setPin',
                protocolVersion: 2,
                userId,
                authSecret: getAuthSecret(),
                pin
            })
        });
        const json = await res.json();
        if (json && json.status === 'success') {
            setHasTransferPin(true);
            return json;
        }
        if (json && String(json.message || '').includes('無効なアクション')) {
            return {
                status: 'error',
                errorCode: 'UNSUPPORTED_BACKEND',
                message: 'サーバー側（GAS）がまだPIN機能（Ver 4.0）へ未更新のため、設定はサーバー更新後に有効になります。（IDカード内の引き継ぎQRは現在も保存できます）'
            };
        }
        return json || { status: 'error', message: 'PIN設定に失敗しました。' };
    } catch (e) {
        return { status: 'error', errorCode: 'NETWORK_ERROR', message: '通信エラーが発生しました: ' + (e.message || e) };
    }
}

export async function uploadData() {
    if (typeof window !== 'undefined' && typeof window.showConfirm === 'function') {
        if (!(await showApiConfirm("現在のデータをクラウドに保存しますか？\n（同じIDの古いデータは上書きされます）"))) return;
    }
    saveGame();
    const payload = createSavePayload();

    if (!validateSaveData(payload)) {
        await showApiAlert("【エラー】セーブデータの安全確認に失敗したため、クラウド保存を中止しました。");
        return;
    }

    const btn = document.querySelector('#sync-overlay button.btn-save-action') || document.querySelector('#sync-overlay button');
    const originalText = btn ? btn.innerText : "送信";
    if (btn) { btn.innerText = "送信中..."; btn.disabled = true; }
    try {
        const res = await fetch(SAVE_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (json.status === 'success') {
            if (typeof json.revision === 'number' && Number.isFinite(json.revision)) {
                setSaveRevision(json.revision);
            }
            cloudSync.lastSentAt = Date.now();
            cloudSync.lastSyncTime = new Date();
            cloudSync.notifyStatus('synced');
            await showApiAlert("クラウドへの保存が完了しました！");
        } else if (json.status === 'conflict' || json.errorCode === 'REVISION_CONFLICT') {
            cloudSync.notifyStatus('conflict');
            await showApiAlert("⚠️ 別の端末でより新しいデータが保存されています。\n先祖返りを防ぐため保存を中止しました。必要であれば「データをダウンロード」で最新データを取り込んでください。");
        } else {
            await showApiAlert("保存失敗: " + (json.message || '不明なエラー'));
        }
    } catch(e) {
        await showApiAlert("通信エラー: " + e);
    } finally {
        if (btn) { btn.innerText = originalText; btn.disabled = false; }
    }
}

export async function downloadData(overrideParams = null) {
    const inputId = String(overrideParams?.userId || document.getElementById('input-sync-id')?.value || '').trim();
    const transferSecret = String(overrideParams?.authSecret || '').trim();
    const rawPin = overrideParams?.pin !== undefined
        ? String(overrideParams.pin)
        : String(document.getElementById('input-sync-pin')?.value || '');
    const inputPin = toHalfWidth(rawPin).trim();

    if (!inputId) return showApiAlert("IDを入力してください");

    const modeHint = transferSecret ? '（引き継ぎQR認証）' : (inputPin ? '（あいことばPIN認証）' : '');
    const confirmed = await showApiConfirm(`ID: 【${inputId}】${modeHint} のデータを読み込みますか？\n現在の端末データは上書きされます。`);
    if (!confirmed) return;

    const btns = document.querySelectorAll('#sync-overlay button');
    let btn = null;
    for (let i = 0; i < btns.length; i++) {
        if (btns[i].innerText.includes('ダウンロード')) btn = btns[i];
    }
    if (!btn && btns.length > 0) btn = btns[btns.length - 2]; 
    const originalText = btn ? btn.innerText : "ダウンロード";
    if (btn) { btn.innerText = "受信中..."; btn.disabled = true; }

    // PIN復元または旧データ移行時に新端末を許可登録するための新規トークン候補
    const pendingClientSecret = transferSecret ? '' : generateAuthSecret();
    const sameDeviceSecret = (!transferSecret && inputId === runtimeState.currentUserId) ? getAuthSecret() : '';

    try {
        const res = await fetch(SAVE_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({
                action: 'load',
                protocolVersion: 2,
                userId: inputId,
                authSecret: transferSecret || sameDeviceSecret,
                clientAuthSecret: pendingClientSecret,
                pin: inputPin
            })
        });
        const json = await res.json();

        if (json.questions || json.appVersion) {
            await showApiAlert("【エラー】\nサーバー設定が反映されていません。GASのデプロイ状態をご確認ください。");
            return;
        }

        if (json.status === 'success') {
            let data = json.data;
            while (typeof data === 'string') {
                try {
                    data = JSON.parse(data);
                } catch (e) {
                    break;
                }
            }

            if (!data || typeof data !== 'object') {
                await showApiAlert(`ID: 【${inputId}】 のセーブデータが空でした。`);
                return;
            }

            const forceObj = (v) => {
                if (!v) return {};
                if (typeof v === 'string') { try { return JSON.parse(v); } catch(e) { return {}; } }
                return typeof v === 'object' ? v : {};
            };
            const forceArr = (v) => {
                if (!v) return [];
                if (typeof v === 'string') { try { return JSON.parse(v); } catch(e) { return []; } }
                return Array.isArray(v) ? v : [];
            };

            gameState.xp = parseInt(data.xp || 0, 10);
            gameState.unlockedSlots = Math.min(3, Math.max(1, parseInt(data.unlockedSlots, 10) || 1));
            if (Array.isArray(data.equippedParty) && data.equippedParty.length === 3) {
                gameState.equippedParty = [
                    data.equippedParty[0] ? String(data.equippedParty[0]) : '1',
                    (gameState.unlockedSlots >= 2 && data.equippedParty[1]) ? String(data.equippedParty[1]) : null,
                    (gameState.unlockedSlots >= 3 && data.equippedParty[2]) ? String(data.equippedParty[2]) : null
                ];
            } else {
                gameState.equippedParty = [String(data.equipped || '1'), null, null];
            }
            gameState.equipped = String(gameState.equippedParty[0] || '1');
            gameState.itemLevels = forceObj(data.itemLevels);
            gameState.charaInventory = forceObj(data.charaInventory);
            gameState.heldItemInventory = forceObj(data.heldItemInventory);
            const rawPity = parseInt(data.heldItemPityCount, 10);
            gameState.heldItemPityCount = Number.isFinite(rawPity)
                ? Math.max(0, Math.min(HELD_ITEM_PITY_MAX, rawPity))
                : 0;

            // インベントリの最低レベル・個数補正および持ち物初期化
            Object.keys(gameState.charaInventory).forEach(id => {
                const item = gameState.charaInventory[id];
                if (item) {
                    if (typeof item.level !== 'number' || item.level < 1) item.level = 1;
                    if (typeof item.count !== 'number' || !Number.isFinite(item.count) || item.count < 0) item.count = 0;
                    else item.count = Math.floor(item.count);
                    item.exp = (typeof item.exp === 'number' && item.exp > 0) ? Math.ceil(item.exp) : 0;
                    if (item.heldItem === undefined) item.heldItem = null;
                }
            });

            // チームバトルパーティー復元
            if (Array.isArray(data.teamParty) && data.teamParty.length === 3) {
                gameState.teamParty = data.teamParty;
            }

            const m = forceObj(data.missions);
            dailyMissions.date = m.date || "";
            dailyMissions.progress = m.progress || dailyMissions.progress;
            dailyMissions.claimed = m.claimed || dailyMissions.claimed;

            gameState.stats = forceObj(data.stats);
            gameState.subjectStats = forceObj(data.subjectStats);
            gameState.unlockedTitles = forceArr(data.unlockedTitles);
            gameState.claimedGifts = forceArr(data.claimedGifts);
            gameState.claimedGiftCodes = forceArr(data.claimedGiftCodes);
            gameState.revengeList = forceArr(data.revengeList);
            gameState.unitProgress = forceObj(data.unitProgress);
            gameState.calcRecords = forceObj(data.calcRecords);

            const cInv = forceObj(data.inventory);
            gameState.inventory = {
                redPages: Number(cInv.redPages) || 0,
                bluePages: Number(cInv.bluePages) || 0,
                xpBookSmall: Number(cInv.xpBookSmall) || 0,
                xpBookMedium: Number(cInv.xpBookMedium) || 0,
                xpBookLarge: Number(cInv.xpBookLarge) || 0
            };

            if (data.studyel) {
                const sData = forceObj(data.studyel);
                Object.assign(gameState.studyel, sData);
            }

            if (data.avatar) {
                gameState.avatar = forceObj(data.avatar);
            }

            if (data.unlockedAvatars) {
                gameState.unlockedAvatars = forceArr(data.unlockedAvatars);
                localStorage.setItem('sq_unlocked_avatars', JSON.stringify(gameState.unlockedAvatars));
            }

            if (data.theme) {
                gameState.theme = data.theme === 'light' ? 'light' : 'dark';
                localStorage.setItem('sq_theme', gameState.theme);
                if (typeof window.applyTheme === 'function') {
                    window.applyTheme(gameState.theme);
                }
            }

            if (data.farm) {
                const fData = forceObj(data.farm);
                const farmUnlocked = Math.min(FARM_MAX_SLOTS, Math.max(FARM_DEFAULT_SLOTS, parseInt(fData.unlockedSlots, 10) || FARM_DEFAULT_SLOTS));
                const rawFarmSlots = Array.isArray(fData.slots) ? fData.slots : [];
                const farmSlots = [];
                for (let i = 0; i < FARM_MAX_SLOTS; i++) {
                    const cId = rawFarmSlots[i];
                    if (cId && gameState.charaInventory && gameState.charaInventory[cId]) {
                        farmSlots.push(String(cId));
                    } else {
                        farmSlots.push(null);
                    }
                }
                gameState.farm = {
                    unlockedSlots: farmUnlocked,
                    slots: farmSlots,
                    totalCareCount: Math.max(0, parseInt(fData.totalCareCount, 10) || 0)
                };
            }

            // 新規5アドベンチャーモードのクラウド復元（旧データ欠損時は安全デフォルトへ自動補完）
            gameState.paint = normalizePaintState(data.paint ? forceObj(data.paint) : null);
            gameState.defense = normalizeDefenseState(data.defense ? forceObj(data.defense) : null);
            gameState.tycoon = normalizeTycoonState(data.tycoon ? forceObj(data.tycoon) : null);
            gameState.pocket = normalizePocketState(data.pocket ? forceObj(data.pocket) : null);
            gameState.survivalCraft = normalizeSurvivalCraftState(data.survivalCraft ? forceObj(data.survivalCraft) : null);
            gameState.tutorialSeen = normalizeTutorialSeenState(data.tutorialSeen ? forceObj(data.tutorialSeen) : null);
            if (data.onboarding && typeof data.onboarding === 'object') {
                gameState.onboarding = normalizeOnboardingState(forceObj(data.onboarding));
            } else {
                // 旧クラウドデータからの復元時は既存プレイヤー扱いで完了済みとする
                gameState.onboarding = normalizeOnboardingState({
                    myGrade: '',
                    gradePrompted: true,
                    steps: { play1: true, gacha1: true, nurture1: true },
                    claimed: { play1: true, gacha1: true, nurture1: true },
                    completed: true,
                    dismissed: false
                });
            }

            // ユーザーID・認証トークン・リビジョンの確実な保存
            runtimeState.currentUserId = inputId;
            localStorage.setItem('sq_user_id', inputId);
            if (transferSecret) {
                setAuthSecret(transferSecret);
            } else if (json.boundNewDevice && pendingClientSecret) {
                setAuthSecret(pendingClientSecret);
            } else {
                getAuthSecret();
            }
            setSaveRevision(typeof json.revision === 'number' ? json.revision : 0);
            setHasTransferPin(Boolean(json.hasPin));

            // セーブ実行（安全ガード通過＆二重バックアップ退避）
            saveGame();

            await showApiAlert(`🎉 ID: 【${inputId}】 のデータ読み込みに成功しました！\n（XP: ${gameState.xp.toLocaleString()}）\n画面を再読み込みします。`);
            location.reload();
        } else {
            await showApiAlert(`読み込み失敗: ${json.message || "指定されたIDのデータが見つかりませんでした。"}`);
        }
    } catch (e) {
        console.error('[SQ-Sync] ダウンロード通信エラー:', e);
        await showApiAlert("通信エラーが発生しました: " + (e.message || e));
    } finally {
        if (btn) { btn.innerText = originalText; btn.disabled = false; }
    }
}

// 全角・半角変換ヘルパー
function toHalfWidth(str) {
    if (!str) return '';
    return str.toString().replace(/[！-～]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
}

function toFullWidth(str) {
    if (!str) return '';
    return str.toString().replace(/[!-~]/g, s => String.fromCharCode(s.charCodeAt(0) + 0xFEE0));
}

// 学年別ロード管理
if (!rawData.loadedGrades) {
    rawData.loadedGrades = new Set();
}
const gradeLoadPromises = new Map();

function getVal(obj, keys) {
    if (!obj) return "";
    for (const k of keys) {
        const v = obj[k];
        if (v !== undefined && v !== null && v !== "") return String(v);
    }
    return "";
}

/**
 * 学年別問題・タイピングデータをパースして rawData にマージ
 */
export function parseAndMergeGradeData(data, targetGrade) {
    if (!data) return;

    if (!Array.isArray(rawData.questions)) rawData.questions = [];
    if (!Array.isArray(rawData.typing)) rawData.typing = [];

    const effectiveGrade = targetGrade || data.grade || data.gradeCode || '';

    // 1. 通常問題 (questions)
    if (Array.isArray(data.questions) && data.questions.length > 0) {
        // targetGrade が明示されている場合、該当学年の既存データを一旦除去して最新ファイルでクリーンに置換
        if (effectiveGrade) {
            rawData.questions = rawData.questions.filter(q => !isGradeMatch(q.grade, effectiveGrade));
        }
        const existingIds = new Set(rawData.questions.map(q => String(q.id)));
        const newQuestions = data.questions.map(q => {
            const qText = q.question || q.q || getVal(q, ['問題', '問題文']);
            const aText = q.answer || q.a || getVal(q, ['正解']);
            const choices = (Array.isArray(q.choices) && q.choices.length > 0)
                ? q.choices
                : [
                    aText,
                    q.wrong1 !== undefined ? q.wrong1 : getVal(q, ['誤答1']),
                    q.wrong2 !== undefined ? q.wrong2 : getVal(q, ['誤答2']),
                    q.wrong3 !== undefined ? q.wrong3 : getVal(q, ['誤答3'])
                ].filter(v => v !== undefined && v !== null && String(v).trim() !== '').map(String);

            const rawImgUrl = q.imageUrl || q.image || getVal(q, ['画像URL', '問題画像URL', '画像']);
            const normalizedImgUrl = convertDriveUrl(rawImgUrl);

            return {
                ...q,
                id: String(q.id || `q_${Math.abs(generateStringHash(qText + aText))}`),
                grade: String(q.grade || getVal(q, ['学年']) || effectiveGrade || ''),
                unit: String(q.unit || getVal(q, ['単元']) || ''),
                subject: String(q.subject || getVal(q, ['教科']) || ''),
                question: qText,
                q: qText,
                answer: aText,
                a: aText,
                choices: choices,
                explain: String(q.explain !== undefined ? q.explain : (getVal(q, ['解説']) || '')),
                imageUrl: normalizedImgUrl
            };
        });

        newQuestions.forEach(q => {
            if (!existingIds.has(q.id)) {
                existingIds.add(q.id);
                rawData.questions.push(q);
            }
        });
    }

    // 2. タイピング (typing)
    if (Array.isArray(data.typing) && data.typing.length > 0) {
        if (effectiveGrade) {
            rawData.typing = rawData.typing.filter(t => !isGradeMatch(t.grade, effectiveGrade));
        }
        const existingTypingIds = new Set(rawData.typing.map(t => String(t.id)));
        const newTyping = data.typing.map(t => {
            const jp = String(t.japanese || t.display || getVal(t, ['日本語']) || '');
            const rm = String(t.romaji || t.input || getVal(t, ['ローマ字']) || '').toLowerCase().replace(/\s+/g, '');
            return {
                ...t,
                id: String(t.id || `t_${Math.abs(generateStringHash(jp))}`),
                grade: String(t.grade || getVal(t, ['学年']) || effectiveGrade || ''),
                unit: String(t.unit || getVal(t, ['単元', '単元/ジャンル']) || '全般'),
                subject: 'タイピング',
                japanese: jp,
                romaji: rm
            };
        }).filter(t => t.japanese && t.romaji);

        newTyping.forEach(t => {
            if (!existingTypingIds.has(t.id)) {
                existingTypingIds.add(t.id);
                rawData.typing.push(t);
            }
        });
    }

    if (effectiveGrade) {
        const gStr = effectiveGrade.toString().trim();
        rawData.loadedGrades.add(gStr);
        rawData.loadedGrades.add(toHalfWidth(gStr));
        rawData.loadedGrades.add(toFullWidth(gStr));
    }
}

// 静的JSONミラーのマニフェストキャッシュ（GitHub Pages ./data/manifest.json）
let _staticManifestCache = null;

export function getStaticManifestCache() {
    return _staticManifestCache;
}

export function resetStaticManifestCache() {
    _staticManifestCache = null;
}

/**
 * GitHub Pages 静的JSONミラーのマニフェストを取得（GAS負荷 0）
 */
export async function fetchStaticManifest() {
    if (typeof window !== 'undefined' && window.location) {
        const search = String(window.location.search || '');
        if (search.includes('debug=true') || search.includes('source=gas')) {
            _staticManifestCache = null;
            return null;
        }
    }
    const base = String(STATIC_DATA_BASE_URL || './data').replace(/\/+$/, '');
    const url = `${base}/manifest.json?t=${Date.now()}`;
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, { cache: 'no-cache', signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) return null;
        const json = await res.json();
        if (json && typeof json === 'object' && json.grades && typeof json.grades === 'object') {
            _staticManifestCache = json;
            return json;
        }
    } catch {
        // 静的ミラー未生成・ローカル開発環境等では静かにGASフォールバックへ委譲
    }
    return null;
}

/**
 * サーバーから指定学年の最新データを取得
 * 1. forceGas=false かつ静的JSONミラー利用可能時: ./data/grades/gXX.json を高速取得（GAS負荷 0）
 * 2. フォールバックまたは手動強制同期時: 半角正規化キーで GAS へ単発フェッチ（旧2重並列fetch廃止）
 * @param {string} cleanGrade
 * @param {{ forceGas?: boolean }} [options]
 */
export async function fetchGradeFromServer(cleanGrade, options = {}) {
    const halfG = toHalfWidth(cleanGrade);
    const forceGas = Boolean(options && options.forceGas);
    const search = (typeof window !== 'undefined' && window.location) ? String(window.location.search || '') : '';
    const isDebug = search.includes('debug=true');
    const isGasForcedByUrl = search.includes('source=gas');

    // 1. 静的JSONミラー（GitHub Pages CDN）を最優先取得（GAS 30並列枠を一切消費しない）
    if (!isDebug && !forceGas && !isGasForcedByUrl) {
        const manifest = _staticManifestCache;
        const entry = manifest && manifest.grades ? manifest.grades[halfG] : null;
        const staticRel = entry?.file || (manifest && GRADE_STATIC_FILE_MAP[halfG] ? `grades/${GRADE_STATIC_FILE_MAP[halfG]}` : null);
        if (staticRel) {
            const base = String(STATIC_DATA_BASE_URL || './data').replace(/\/+$/, '');
            const verTag = entry?.updatedAt ? `?v=${encodeURIComponent(entry.updatedAt)}` : '';
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 12000);
                const res = await fetch(`${base}/${staticRel}${verTag}`, { signal: controller.signal });
                clearTimeout(timer);
                if (res.ok) {
                    const json = await res.json();
                    if (json && !json.error && (Array.isArray(json.questions) || Array.isArray(json.typing))) {
                        json.grade = halfG;
                        json.gradeCode = halfG;
                        return json;
                    }
                }
            } catch (staticErr) {
                console.warn(`[SQ-Data] 静的JSON【${halfG}】取得失敗、GASへフォールバック:`, staticErr.message);
            }
        }
    }

    // 2. GAS フォールバック（または手動強制同期）：半角正規化キー1発のみ（旧2重並列取得を廃止）
    const url = isDebug
        ? ('http://localhost:8000/sample_api.json?grade=' + encodeURIComponent(halfG) + '&t=' + Date.now())
        : (API_URL + '?grade=' + encodeURIComponent(halfG) + '&t=' + Date.now());

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 25000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (res.ok) {
            const json = await res.json();
            if (json && !json.error && (Array.isArray(json.questions) || Array.isArray(json.typing))) {
                json.grade = halfG;
                json.gradeCode = halfG;
                return json;
            }
        }
    } catch (fetchErr) {
        console.warn(`[SQ-Data] 学年【${halfG}】のリモート取得失敗またはタイムアウト:`, fetchErr.message);
    }

    return null;
}

// 進行中のバックグラウンド同期管理
const activeSyncPromises = new Map();

/**
 * バックグラウンドで最新データをサーバーと照合し、最新データが存在する場合のみ安全に更新（SWR Revalidate）
 * ※ manifest.json がある場合は事前比較で未更新学年の通信を 0 回にスキップ
 */
async function syncGradeInBackground(cleanGrade) {
    const halfG = toHalfWidth(cleanGrade);
    if (activeSyncPromises.has(halfG)) {
        return activeSyncPromises.get(halfG);
    }

    const syncPromise = (async () => {
        try {
            const cached = await getCachedGradeData(halfG);

            // manifest.json と照合してキャッシュが既に最新なら通信そのものをスキップ（通信量0）
            const manifestEntry = _staticManifestCache?.grades?.[halfG];
            if (manifestEntry && cached && cached.data) {
                const timeManifest = parseDateTime(manifestEntry.updatedAt);
                const timeCached = parseDateTime(cached.updatedAt);
                const sameCounts = (manifestEntry.questionCount === (cached.questionCount || 0))
                    && (manifestEntry.typingCount === (cached.typingCount || 0));
                if (timeManifest > 0 && timeManifest <= timeCached && sameCounts) {
                    return false;
                }
            }

            const serverData = await fetchGradeFromServer(halfG);
            if (!serverData) return false;

            const serverQuestions = Array.isArray(serverData.questions) ? serverData.questions.length : 0;
            const serverTyping = Array.isArray(serverData.typing) ? serverData.typing.length : 0;
            const serverVer = String(serverData.updatedAt || serverData.version || '');

            let shouldUpdate = false;

            if (!cached || !cached.data) {
                shouldUpdate = true;
            } else {
                const timeServer = parseDateTime(serverVer);
                const timeCached = parseDateTime(cached.updatedAt);
                const cachedQuestions = cached.questionCount || 0;
                const cachedTyping = cached.typingCount || 0;

                if (timeServer > timeCached) {
                    shouldUpdate = true;
                } else if (timeServer >= timeCached && (serverQuestions > cachedQuestions || serverTyping > cachedTyping)) {
                    shouldUpdate = true;
                } else if (timeServer === timeCached && serverQuestions > 0 && (serverQuestions !== cachedQuestions || serverTyping !== cachedTyping)) {
                    shouldUpdate = true;
                }
            }

            if (shouldUpdate) {
                await saveCachedGradeData(halfG, serverData);
                parseAndMergeGradeData(serverData, halfG);
                console.log(`[SQ-Sync] 学年【${halfG}】の最新問題を自動検知し同期完了（通常: ${serverQuestions}問 / タイピング: ${serverTyping}問 / 更新: ${serverVer || 'N/A'}）`);

                if (typeof window !== 'undefined') {
                    const currentSelectedGrade = document.getElementById('grade-select')?.value;
                    if (currentSelectedGrade && isGradeMatch(currentSelectedGrade, halfG) && typeof window.filterSubjects === 'function') {
                        window.filterSubjects();
                    }
                }
                return true;
            }
            return false;
        } catch (e) {
            console.warn(`[SQ-Sync] 学年【${halfG}】の同期失敗:`, e);
            return false;
        } finally {
            activeSyncPromises.delete(halfG);
        }
    })();

    activeSyncPromises.set(halfG, syncPromise);
    return syncPromise;
}

/**
 * 指定学年の問題データをオンデマンド非同期ロード
 * SWR（Stale-While-Revalidate）方式:
 * 1. キャッシュがあれば即座に0秒展開（UIを待たせない）
 * 2. 静的JSONミラー優先でバックグラウンド差分同期（GAS負荷 0）
 * 3. キャッシュが無い場合のみ取得して展開
 */
export async function ensureGradeLoaded(gradeCode) {
    if (!gradeCode) return true;
    const cleanGrade = gradeCode.toString().trim();
    if (!cleanGrade) return true;

    const halfG = toHalfWidth(cleanGrade);
    const fullG = toFullWidth(cleanGrade);

    if (!rawData.loadedGrades) rawData.loadedGrades = new Set();

    // 1. メモリ内にすでに展開済みの場合
    if (rawData.loadedGrades.has(cleanGrade) || rawData.loadedGrades.has(halfG) || rawData.loadedGrades.has(fullG)) {
        // 静的マニフェスト利用時のみバックグラウンド差分チェック（GASフォールバック時の重複叩きを防止）
        if (_staticManifestCache) {
            syncGradeInBackground(cleanGrade).catch(() => {});
        }
        return true;
    }

    // 同一学年への同時ロードリクエストがある場合は合流
    if (gradeLoadPromises.has(cleanGrade)) {
        return gradeLoadPromises.get(cleanGrade);
    }

    const loadPromise = (async () => {
        try {
            // 2. IndexedDB キャッシュが存在するか確認
            const cached = await getCachedGradeData(cleanGrade);
            if (cached && cached.data) {
                parseAndMergeGradeData(cached.data, cleanGrade);
                rawData.loadedGrades.add(cleanGrade);
                rawData.loadedGrades.add(halfG);
                rawData.loadedGrades.add(fullG);
                console.log(`[SQ-Cache] 学年【${cleanGrade}】キャッシュから即時展開 (通常: ${cached.questionCount || 0}問)`);

                // 静的マニフェストまたは未照合時のバックグラウンド差分同期
                syncGradeInBackground(cleanGrade).catch(() => {});
                return true;
            }

            // 3. キャッシュが無い場合（初回など）はリモート取得
            console.log(`[SQ-Data] 学年【${cleanGrade}】初回リモート取得中...`);
            const serverData = await fetchGradeFromServer(cleanGrade);
            if (!serverData) throw new Error(`学年【${cleanGrade}】のデータ取得に失敗しました`);

            parseAndMergeGradeData(serverData, cleanGrade);
            rawData.loadedGrades.add(cleanGrade);
            rawData.loadedGrades.add(halfG);
            rawData.loadedGrades.add(fullG);

            await saveCachedGradeData(cleanGrade, serverData);
            console.log(`[SQ-Data] 学年【${cleanGrade}】初回読込完了: 通常${(serverData.questions || []).length}問 / タイピング${(serverData.typing || []).length}問`);
            return true;
        } catch (e) {
            console.warn(`[SQ-Data] 学年【${cleanGrade}】読込失敗:`, e);
            return false;
        } finally {
            gradeLoadPromises.delete(cleanGrade);
        }
    })();

    gradeLoadPromises.set(cleanGrade, loadPromise);
    return loadPromise;
}

if (typeof window !== 'undefined') {
    window.ensureGradeLoaded = ensureGradeLoaded;
}

/**
 * タイトル画面待機中の全学年バックグラウンド同期＆先行ロード
 * ・静的JSONミラー（manifest.json）利用時: 変更があった学年のみ GitHub Pages CDN から差分取得（GAS負荷 0）
 * ・GASフォールバック時: IndexedDB 既存キャッシュのメモリ展開のみ実施（40人一斉起動時のGASスパイクを根絶）
 */
let isPrefetching = false;
export function startIdleGradePrefetch() {
    if (isPrefetching) return;
    isPrefetching = true;

    const allTargets = [...ALL_GRADES];
    let index = 0;

    async function syncNext() {
        if (index >= allTargets.length) {
            console.log('[SQ-Prefetch] 全学年のバックグラウンド展開・差分同期が完了しました。');
            isPrefetching = false;
            return;
        }
        const target = allTargets[index++];
        const clean = target.toString().trim();

        // 1. ローカルIndexedDBキャッシュがあれば即メモリ展開
        if (!rawData.loadedGrades.has(clean)) {
            const cached = await getCachedGradeData(clean);
            if (cached && cached.data) {
                parseAndMergeGradeData(cached.data, clean);
                rawData.loadedGrades.add(clean);
            }
        }

        // 2. 静的JSONミラー（manifest.json）が存在する場合のみ、差分がある学年をGitHub Pagesから同期（GASは一切叩かない）
        const nextTick = () => {
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(syncNext, { timeout: 2500 });
            } else {
                setTimeout(syncNext, 200);
            }
        };

        if (_staticManifestCache && _staticManifestCache.grades && _staticManifestCache.grades[clean]) {
            syncGradeInBackground(clean).catch(() => {}).finally(nextTick);
        } else {
            nextTick();
        }
    }

    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(syncNext, { timeout: 2000 });
    } else {
        setTimeout(syncNext, 400);
    }
}

export async function fetchData() {
    try {
        const search = (typeof window !== 'undefined' && window.location) ? String(window.location.search || '') : '';
        const params = new URLSearchParams(search);
        if (params.get('refresh') === 'true' || params.get('clear_cache') === 'true') {
            console.log('[SQ-Cache] URLパラメータ指定による問題キャッシュクリアを実行');
            await clearQuestionCache();
        }

        const isDebug = search.includes('debug=true');
        const forceGas = params.get('source') === 'gas';
        let data = null;

        // 1. 最優先: GitHub Pages 静的JSONミラー（./data/manifest.json + ./data/master.json, GAS負荷 0）
        if (!isDebug && !forceGas) {
            const manifest = await fetchStaticManifest();
            if (manifest && manifest.masterFile) {
                const base = String(STATIC_DATA_BASE_URL || './data').replace(/\/+$/, '');
                const verTag = manifest.masterUpdatedAt ? `?v=${encodeURIComponent(manifest.masterUpdatedAt)}` : '';
                try {
                    const res = await fetch(`${base}/${manifest.masterFile}${verTag}`);
                    if (res.ok) {
                        const staticMaster = await res.json();
                        if (staticMaster && typeof staticMaster === 'object' && Array.isArray(staticMaster.characters)) {
                            data = staticMaster;
                            console.log('[SQ-Data] GitHub Pages 静的マスターJSONから高速ロードしました（GAS負荷 0）');
                        }
                    }
                } catch (staticErr) {
                    console.warn('[SQ-Data] 静的マスターJSON取得失敗、GASへフォールバック:', staticErr.message);
                }
            }
        }

        // 2. フォールバック: 現行 GAS（またはデバッグモック）
        if (!data) {
            const url = isDebug
                ? ('http://localhost:8000/sample_api.json?action=master&t=' + Date.now())
                : (API_URL + '?action=master&t=' + Date.now());
            try {
                const res = await fetch(url);
                if (!res.ok) throw new Error(`HTTP通信エラー: ${res.status}`);
                data = await res.json();
            } catch (fetchErr) {
                console.warn('[SQ-Data] マスターデータ取得失敗（オフラインの可能性）:', fetchErr.message);
                let cachedMasterRaw = null;
                try {
                    cachedMasterRaw = localStorage.getItem('sq_master_cache');
                } catch (storageErr) {}
                if (cachedMasterRaw) {
                    try {
                        data = JSON.parse(cachedMasterRaw);
                        console.log('[SQ-Data] オフライン用マスターキャッシュを展開しました。');
                    } catch (parseErr) {}
                }
                if (!data) throw fetchErr;
            }
        }

        // オンライン取得成功時にマスターデータを安全にローカルキャッシュ（オフライン起動保証）
        try {
            localStorage.setItem('sq_master_cache', JSON.stringify(data));
        } catch (storeErr) {
            console.warn('[SQ-Data] マスターキャッシュ保存スキップ:', storeErr);
        }

        // マスターの更新日時・バージョンを保存（IndexedDBキャッシュの有効性判定に使用）
        rawData.masterUpdatedAt = String(data.updatedAt || data.version || '');

        // 1. 問題データ・タイピングデータ（含まれている場合はマージ）
        rawData.questions = rawData.questions || [];
        rawData.typing = rawData.typing || [];
        parseAndMergeGradeData(data, data.grade);

        // 3. キャラクター (characters)
        rawData.characters = [];
        const rawChars = Array.isArray(data.characters) ? data.characters : [];
        rawData.characters = rawChars
            .filter(c => {
                if (!c || typeof c !== 'object') return false;
                const rawId = c.ID !== undefined ? c.ID : (c.id !== undefined ? c.id : '');
                const rawName = c['名前'] !== undefined ? c['名前'] : (c.name !== undefined ? c.name : '');
                return String(rawId).trim() !== '' && String(rawName).trim() !== '';
            })
            .map(c => {
            const strId = String(c.ID !== undefined ? c.ID : (c.id !== undefined ? c.id : '')).trim();
            const name = String(c['名前'] || c.name || 'Unknown');
            const rarity = String(c['レア'] || c.rarity || 'N');
            const type = String(c['タイプ'] || c.type || 'ATK');
            const val = Number(c['補正値'] !== undefined ? c['補正値'] : (c.value !== undefined ? c.value : 1.0));
            const desc = String(c['解説'] || c.desc || '');
            const category = String(c['カテゴリ'] || c.category || '');
            const imgUrl = convertDriveUrl(c['画像URL'] || c.imageUrl || c.image || '');
            const rawNoGacha = c['ガチャ排出キャンセル'] !== undefined ? c['ガチャ排出キャンセル']
                : (c['ガチャ除外'] !== undefined ? c['ガチャ除外']
                : (c.noGacha !== undefined ? c.noGacha : false));
            const noGacha = rawNoGacha === true
                || String(rawNoGacha).trim().toUpperCase() === 'TRUE'
                || String(rawNoGacha).trim() === '1'
                || String(rawNoGacha).trim() === '○';

            return {
                ...c,
                id: strId,
                ID: strId,
                name: name,
                '名前': name,
                rarity: rarity,
                'レア': rarity,
                type: type,
                'タイプ': type,
                value: val,
                '補正値': val,
                desc: desc,
                '解説': desc,
                category: category,
                'カテゴリ': category,
                imageUrl: imgUrl,
                '画像URL': imgUrl,
                noGacha: noGacha,
                'ガチャ排出キャンセル': noGacha
            };
        });

        // 4. ボス (bosses)
        const rawBosses = Array.isArray(data.bosses) ? data.bosses : [];
        rawData.bosses = rawBosses.map(b => ({
            ...b,
            grade: String(b['学年'] || b.grade || ''),
            unit: String(b['単元'] || b.unit || ''),
            name: String(b['ボス名'] || b.name || b.bossName || 'Boss'),
            hp: Number(b['ボスHP'] !== undefined ? b['ボスHP'] : (b.hp !== undefined ? b.hp : (b.bossHP !== undefined ? b.bossHP : 3000))),
            icon: convertDriveUrl(b['ボス画像（絵文字等）'] || b['ボス画像'] || b.icon || '👾'),
            bgmUrl: String(b.bgmUrl || b['bgmUrl'] || '')
        }));

        // 5. ランダムボス (randomBoss / randomBosses)
        const rawRBoss = Array.isArray(data.randomBoss) ? data.randomBoss : (Array.isArray(data.randomBosses) ? data.randomBosses : []);
        rawData.randomBosses = rawRBoss.map(b => ({
            ...b,
            grade: String(b.grade || b['学年'] || ''),
            name: String(b.name || b['名前'] || ''),
            hp: Number(b.hp !== undefined ? b.hp : (b['HP'] !== undefined ? b['HP'] : 3000)),
            icon: convertDriveUrl(b.icon || b['アイコン'] || '👾'),
            bgmUrl: String(b.bgmUrl || b['bgmUrl'] || '')
        }));
        rawData.randomBoss = rawData.randomBosses;

        // 6. ショップ (shop / shopItems)
        const rawShop = Array.isArray(data.shop) ? data.shop : (Array.isArray(data.shopItems) ? data.shopItems : []);
        rawData.shopItems = rawShop.map(i => ({
            ...i,
            id: String(i.ID !== undefined ? i.ID : (i.id !== undefined ? i.id : '')),
            ID: String(i.ID !== undefined ? i.ID : (i.id !== undefined ? i.id : '')),
            name: String(i['アイテム名'] || i.name || 'Item'),
            price: Number(i['価格'] !== undefined ? i['価格'] : (i.price !== undefined ? i.price : 1000)),
            type: String(i['タイプ'] || i.type || 'ATK'),
            value: Number(i['効果値'] !== undefined ? i['効果値'] : (i.value !== undefined ? i.value : 0.1)),
            desc: String(i['説明'] || i.desc || ''),
            icon: String(i['アイコン'] || i.icon || '🎁')
        }));
        rawData.shop = rawData.shopItems;

        // 7. ギフト (gift / gifts)
        const rawGifts = Array.isArray(data.gift) ? data.gift : (Array.isArray(data.gifts) ? data.gifts : []);
        rawData.gifts = rawGifts.map(g => ({
            ...g,
            id: String(g.ID !== undefined ? g.ID : (g.id !== undefined ? g.id : '')),
            title: String(g['タイトル'] || g.title || ''),
            message: String(g['メッセージ'] || g.message || ''),
            exp: Number(g.EXP !== undefined ? g.EXP : (g.exp !== undefined ? g.exp : 0))
        }));
        rawData.gift = rawData.gifts;

        // 8. コンフィグ (config)
        const cfgObj = data.config || {};
        rawData.config = cfgObj;
        // 後方互換エミュレーション: 配列メソッド（filter, some 等）の呼び出しを安全に処理
        if (typeof cfgObj === 'object' && !Array.isArray(cfgObj)) {
            const virtualList = (cfgObj.bannerMessage || cfgObj.message) ? [{
                message: cfgObj.bannerMessage || cfgObj.message || '',
                grade: cfgObj.activeGrade || '',
                subject: cfgObj.activeSubject || '',
                unit: cfgObj.activeUnit || ''
            }] : [];
            Object.defineProperties(rawData.config, {
                filter: { value: (fn) => virtualList.filter(fn), writable: true, configurable: true },
                some: { value: (fn) => virtualList.some(fn), writable: true, configurable: true },
                forEach: { value: (fn) => virtualList.forEach(fn), writable: true, configurable: true },
                find: { value: (fn) => virtualList.find(fn), writable: true, configurable: true },
                length: { value: virtualList.length, writable: true, configurable: true }
            });
        }

        // 9. ボス討伐魔人キャラ枠（未登録の場合の自動補完）
        if (rawData.bosses && rawData.characters) {
            rawData.bosses.forEach(b => {
                const bossCharId = "boss_" + b.name;
                if (!rawData.characters.find(c => String(c.id) === bossCharId)) {
                    rawData.characters.push({
                        id: bossCharId,
                        ID: bossCharId,
                        name: "【魔人】" + b.name,
                        '名前': "【魔人】" + b.name,
                        rarity: "UR",
                        'レア': "UR",
                        type: "ALL",
                        'タイプ': "ALL",
                        value: 1.3,
                        '補正値': 1.3,
                        desc: "かつて立ちはだかった強敵。今は頼もしい味方だ。",
                        '解説': "かつて立ちはだかった強敵。今は頼もしい味方だ。",
                        imageUrl: b.icon,
                        '画像URL': b.icon,
                        isBoss: true,
                        noGacha: true,
                        'ガチャ排出キャンセル': true
                    });
                }
            });
        }

        // 10. 持ち物マスター (heldItems)
        rawData.heldItems = [];
        const rawHeld = Array.isArray(data.heldItems) ? data.heldItems : [];
        rawData.heldItems = rawHeld.map(item => {
            const strId = String(item.ID !== undefined ? item.ID : (item.id !== undefined ? item.id : ''));
            const name = String(item['アイテム名'] || item['名前'] || item.name || 'Item');
            const rarity = String(item['レア'] || item.rarity || 'N');
            const type = String(item['タイプ'] || item.type || 'ATK');
            const val = Number(item['効果値'] !== undefined ? item['効果値'] : (item.value !== undefined ? item.value : (item['補正値'] !== undefined ? item['補正値'] : 1.0)));
            const special = String(item['特殊効果'] || item.special || '');
            const desc = String(item['説明'] || item['解説'] || item.desc || '');
            const category = String(item['カテゴリ'] || item.category || '持ち物');
            const imgUrl = convertDriveUrl(item['画像URL'] || item.imageUrl || item.image || item.icon || '');

            return {
                ...item,
                id: strId,
                ID: strId,
                name: name,
                'アイテム名': name,
                '名前': name,
                rarity: rarity,
                'レア': rarity,
                type: type,
                'タイプ': type,
                value: val,
                '効果値': val,
                special: special,
                '特殊効果': special,
                desc: desc,
                '説明': desc,
                category: category,
                'カテゴリ': category,
                imageUrl: imgUrl,
                '画像URL': imgUrl
            };
        });

        // ゼロ埋めエイリアス（"001" -> "1"）の解決マップを生成
        normalizeCharacterDictionary();

        // スタディエル復元（UR成体および動的ID chara_... の冪等登録）
        if (typeof window !== 'undefined' && typeof window.StudyelEngine?.restoreCharacters === 'function') {
            window.StudyelEngine.restoreCharacters();
        }

        // 復習リスト（revengeList）の誤消去防止:
        // ?action=master 取得直後はオンデマンド問題が未ロードのため、ここではフィルタしない。
        // 全12学年ロード完了後のみ cleanupMissingRevengeIds() を安全実行する。

        // 旧形式統合データで全学年問題が入っている場合はその学年を登録
        if (rawData.questions && rawData.questions.length > 0) {
            rawData.questions.forEach(q => {
                if (q.grade) rawData.loadedGrades.add(q.grade.toString().trim());
            });
            cleanupMissingRevengeIds();
        }

        document.getElementById('loading-screen')?.classList.add('hidden');
        document.getElementById('title-screen')?.classList.remove('hidden');

        if (typeof window.checkTitles === 'function') window.checkTitles();
        if (typeof window.checkAdminGifts === 'function') window.checkAdminGifts();

        // 初期学年のバックグラウンド先行ロード（前回学年、ConfigのactiveGrade、または小4）
        const defaultGrade = (rawData.config && rawData.config.activeGrade) || (gameState && gameState.lastGrade) || '小4';
        ensureGradeLoaded(defaultGrade)
            .then(() => {
                // 初期学年ロード完了後、残りの全学年をバックグラウンドで先読み開始
                startIdleGradePrefetch();
            })
            .catch(err => {
                console.warn('[SQ-Data] 初期学年先読みエラー:', err);
                startIdleGradePrefetch();
            });

        console.log(`[SQ-Data] マスター読込完了: キャラ${rawData.characters.length}体 / ボス${rawData.bosses.length}体 (更新: ${data.updatedAt || 'N/A'})`);
    } catch(e) {
        console.error('[SQ-Data] データフェッチ失敗:', e);
        const errBox = document.getElementById('error-message');
        if (errBox) {
            errBox.innerText = e.message;
            errBox.style.display = 'block';
        }
    }
}

/**
 * キャラクターIDのゼロ埋め解決辞書を生成
 */
function normalizeCharacterDictionary() {
    if (!Array.isArray(rawData.characters)) return;
    const aliasMap = {};
    rawData.characters.forEach(c => {
        const strId = (c.id || c.ID || '').toString();
        if (strId) {
            aliasMap[strId] = c;
            const numId = parseInt(strId, 10);
            if (!isNaN(numId)) {
                aliasMap[('000' + numId).slice(-3)] = c; // "001", "002"...
            }
        }
    });
    rawData.characterMap = aliasMap;
}

/**
 * 全12学年がメモリ展開済みか判定
 */
export function areAllGradesLoaded() {
    if (!rawData.loadedGrades) return false;
    return ALL_GRADES.every(g =>
        rawData.loadedGrades.has(g) ||
        rawData.loadedGrades.has(toHalfWidth(g)) ||
        rawData.loadedGrades.has(toFullWidth(g))
    );
}

/**
 * 存在しない問題IDを復習リストから除外（全12学年がロード済みかつ問題が存在する場合のみ安全実行）
 */
export function cleanupMissingRevengeIds() {
    if (!gameState || !Array.isArray(gameState.revengeList) || gameState.revengeList.length === 0) return;
    if (!Array.isArray(rawData.questions) || rawData.questions.length === 0) return;
    if (!areAllGradesLoaded()) return;
    const validIds = new Set(rawData.questions.map(q => String(q.id)));
    gameState.revengeList = gameState.revengeList.filter(id => validIds.has(String(id)));
}

function generateStringHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = ((hash << 5) - hash) + str.charCodeAt(i) | 0;
    return hash;
}

/**
 * ギフトコードの正規化（前後空白除去・全角→半角・小文字→大文字）
 */
export function normalizeGiftCode(raw) {
    if (!raw) return '';
    return toHalfWidth(String(raw)).trim().toUpperCase();
}

/**
 * ギフトコード（8文字）のサーバーサイド照合API呼び出し
 */
export async function redeemGiftCodeApi(rawCode) {
    const code = normalizeGiftCode(rawCode);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
            status: 'error',
            errorCode: 'OFFLINE',
            message: 'オフラインのため照合できません。インターネットに接続してからお試しください。'
        };
    }

    const rawUserId = runtimeState?.currentUserId || (typeof localStorage !== 'undefined' ? localStorage.getItem('sq_user_id') : '') || '';
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), 15000);

    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({
                action: 'redeemGiftCode',
                protocolVersion: 2,
                userId: String(rawUserId).trim(),
                authSecret: getAuthSecret(),
                code: code
            }),
            signal: controller.signal
        });
        clearTimeout(timerId);

        if (!res.ok) {
            return {
                status: 'error',
                errorCode: 'HTTP_ERROR',
                message: `サーバー通信エラーが発生しました（HTTP ${res.status}）。`
            };
        }

        const json = await res.json();
        if (json && json.status === 'error' && String(json.message || '').includes('無効なアクション')) {
            return {
                status: 'error',
                errorCode: 'UNSUPPORTED_BACKEND',
                message: 'サーバー側のギフトコード機能（GAS Web API）がまだ最新バージョンに更新されていません。管理者に連絡してください。'
            };
        }
        return json;
    } catch (e) {
        clearTimeout(timerId);
        const isAbort = e && e.name === 'AbortError';
        return {
            status: 'error',
            errorCode: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
            message: isAbort
                ? '通信がタイムアウトしました。電波の良い場所でもう一度お試しください。'
                : '通信エラーが発生しました。インターネット接続を確認してください。'
        };
    }
}


