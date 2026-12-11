// ==========================================
// js/api.js (GASバックエンド通信・クラウド同期)
// ==========================================

import {
    API_URL, rawData, gameState, dailyMissions, runtimeState, saveGame,
    FARM_DEFAULT_SLOTS, FARM_MAX_SLOTS, HELD_ITEM_PITY_MAX,
    normalizePaintState, normalizeDefenseState, normalizeTycoonState, normalizePocketState, normalizeSurvivalCraftState, normalizeTutorialSeenState, normalizeOnboardingState
} from './state.js?v=12.4.0';
import { isGradeMatch, ALL_GRADES, convertDriveUrl } from './utils.js?v=12.4.0';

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

    const serverData = await fetchGradeFromServer(cleanGrade);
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
        userId: String(rawUserId).trim(),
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
 * クラウド送信直前のデータ保護セーフガード検証
 * （空データや未ロード状態によるクラウド上書き破壊を物理遮断）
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
 * ・重複要求の最新統合（Coalesce）
 * ・指数バックオフ + フルジッター（最大5回リトライ）
 * ・画面離脱時の fetch(..., { keepalive: true }) 保証
 */
export class CloudSyncQueue {
    constructor() {
        this.baseDelay = 2000;       // 基本ディレイ 2000ms (2秒)
        this.maxRetries = 5;         // 最大リトライ回数 5回
        this.timeoutMs = 15000;      // 通常送信タイムアウト 15秒

        this.isSending = false;      // 通信実行中フラグ
        this.hasPendingRequest = false; // 通信中の新規リクエスト保留フラグ
        this.retryCount = 0;         // 現在のリトライ試行回数
        this.retryTimer = null;      // リトライ待機タイマー

        this.status = 'idle';        // 'idle' | 'saving' | 'retrying' | 'synced' | 'error'
        this.lastSyncTime = null;    // 最後の正常同期日時 (Date)
        this.listeners = [];         // 状態購読リスナー

        this.initExitListeners();
    }

    /**
     * 画面離脱時（pagehide / visibilitychange hidden）の自動送信保証
     */
    initExitListeners() {
        if (typeof window === 'undefined') return;

        const handleExit = () => {
            // 保留中リクエストまたは進行中の変更がある場合、離脱時に即座に送信
            if (this.hasPendingRequest || this.isSending || this.retryTimer) {
                this.sendBeaconSync();
            }
        };

        window.addEventListener('pagehide', handleExit);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                handleExit();
            }
        });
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
     * 楽観的UI: 画面を一切ロックせず即座にバックグラウンド実行
     */
    requestSync() {
        this.hasPendingRequest = true;

        // リトライ待機中の場合は最新リクエストとして統合し、待機タイマーを解除して即時送信へ
        if (this.retryTimer) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }

        // すでに通信中の場合は完了後に最新統合で送信されるため早期リターン
        if (this.isSending) {
            return;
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

        const success = await this.sendPayload(payload);
        this.isSending = false;

        if (success) {
            this.retryCount = 0;
            this.lastSyncTime = new Date();
            this.notifyStatus('synced');

            // 送信中に新たなリクエストが届いていた場合は最新統合で即座に送信
            if (this.hasPendingRequest) {
                this.processNext();
            }
        } else {
            // 通信失敗: 保留状態に戻す
            this.hasPendingRequest = true;
            if (this.retryCount < this.maxRetries) {
                // 指数バックオフ + フルジッター (Full Jitter)
                // WaitTime = random(0, BaseDelay * 2^RetryCount)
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
                // 5回連続失敗時は打ち切り（localStorage は安全に維持）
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
            const res = await fetch(API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify(payload),
                signal: controller.signal
            });
            clearTimeout(timerId);

            if (!res.ok) {
                console.warn(`[SQ-CloudSync] HTTPエラー: ${res.status}`);
                return false;
            }

            const json = await res.json();
            return json && json.status === 'success';
        } catch (e) {
            clearTimeout(timerId);
            console.warn('[SQ-CloudSync] 通信例外:', e.message || e);
            return false;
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
                fetch(API_URL, {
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
        const res = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (json.status === 'success') {
            cloudSync.lastSyncTime = new Date();
            cloudSync.notifyStatus('synced');
            await showApiAlert("クラウドへの保存が完了しました！");
        } else {
            await showApiAlert("保存失敗: " + json.message);
        }
    } catch(e) {
        await showApiAlert("通信エラー: " + e);
    } finally {
        if (btn) { btn.innerText = originalText; btn.disabled = false; }
    }
}

export async function downloadData() {
    const inputId = document.getElementById('input-sync-id')?.value.trim();
    if (!inputId) return showApiAlert("IDを入力してください");

    const confirmed = await showApiConfirm(`ID: 【${inputId}】 のデータを読み込みますか？\n現在の端末データは上書きされます。`);
    if (!confirmed) return;

    const btns = document.querySelectorAll('#sync-overlay button');
    let btn = null;
    for (let i = 0; i < btns.length; i++) {
        if (btns[i].innerText.includes('ダウンロード')) btn = btns[i];
    }
    if (!btn && btns.length > 0) btn = btns[btns.length - 2]; 
    const originalText = btn ? btn.innerText : "ダウンロード";
    if (btn) { btn.innerText = "受信中..."; btn.disabled = true; }

    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({ action: 'load', userId: inputId })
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

            // ユーザーIDの確実な保存
            runtimeState.currentUserId = inputId;
            localStorage.setItem('sq_user_id', inputId);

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

/**
 * サーバーから指定学年の最新データを取得（半角正規化キー優先・安全フェッチ）
 */
async function fetchGradeFromServer(cleanGrade) {
    const halfG = toHalfWidth(cleanGrade);
    const fullG = toFullWidth(cleanGrade);
    // 半角正規化コードを第一候補に配置
    const candidateGrades = [...new Set([halfG, cleanGrade, fullG].filter(Boolean))];
    const isDebug = window.location.search.includes('debug=true');

    // 全候補をフェッチ
    const fetchPromises = candidateGrades.map(async (tryGrade) => {
        const url = isDebug
            ? ('http://localhost:8000/sample_api.json?grade=' + encodeURIComponent(tryGrade) + '&t=' + Date.now())
            : (API_URL + '?grade=' + encodeURIComponent(tryGrade) + '&t=' + Date.now());

        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 25000); // 25秒タイムアウト
            const res = await fetch(url, { signal: controller.signal });
            clearTimeout(timeoutId);
            if (res.ok) {
                const json = await res.json();
                if (json && !json.error && (Array.isArray(json.questions) || Array.isArray(json.typing))) {
                    return { tryGrade, data: json };
                }
            }
        } catch (fetchErr) {
            console.warn(`[SQ-Data] 候補【${tryGrade}】の取得失敗またはタイムアウト:`, fetchErr.message);
        }
        return null;
    });

    const results = await Promise.allSettled(fetchPromises);
    const validDataList = [];
    for (const r of results) {
        if (r.status === 'fulfilled' && r.value && r.value.data) {
            validDataList.push(r.value);
        }
    }

    if (validDataList.length === 0) return null;
    
    // 複数候補がある場合、1. 更新日時が最新 2. 通常問題＋タイピング数が多いものを最良データとして採用
    if (validDataList.length > 1) {
        validDataList.sort((a, b) => {
            const timeA = parseDateTime(a.data.updatedAt || a.data.version);
            const timeB = parseDateTime(b.data.updatedAt || b.data.version);
            if (timeA !== timeB) return timeB - timeA;
            const countA = (Array.isArray(a.data.questions) ? a.data.questions.length : 0) + (Array.isArray(a.data.typing) ? a.data.typing.length : 0);
            const countB = (Array.isArray(b.data.questions) ? b.data.questions.length : 0) + (Array.isArray(b.data.typing) ? b.data.typing.length : 0);
            return countB - countA;
        });
    }

    const best = validDataList[0];
    // 学年コードを半角正規化して返却
    if (best.data) {
        best.data.grade = halfG;
        best.data.gradeCode = halfG;
    }
    return best.data;
}

// 進行中のバックグラウンド同期管理
const activeSyncPromises = new Map();

/**
 * バックグラウンドで最新データをサーバーと照合し、最新データが存在する場合のみ安全に更新（SWR Revalidate）
 */
async function syncGradeInBackground(cleanGrade) {
    const halfG = toHalfWidth(cleanGrade);
    if (activeSyncPromises.has(halfG)) {
        return activeSyncPromises.get(halfG);
    }

    const syncPromise = (async () => {
        try {
            const serverData = await fetchGradeFromServer(halfG);
            if (!serverData) return false;

            const cached = await getCachedGradeData(halfG);
            const serverQuestions = Array.isArray(serverData.questions) ? serverData.questions.length : 0;
            const serverTyping = Array.isArray(serverData.typing) ? serverData.typing.length : 0;
            const serverVer = String(serverData.updatedAt || serverData.version || '');

            let shouldUpdate = false;

            if (!cached || !cached.data) {
                // キャッシュ未存在なら無条件に反映
                shouldUpdate = true;
            } else {
                const timeServer = parseDateTime(serverVer);
                const timeCached = parseDateTime(cached.updatedAt);
                const cachedQuestions = cached.questionCount || 0;
                const cachedTyping = cached.typingCount || 0;

                // サーバーの更新日時がキャッシュより新しい場合
                if (timeServer > timeCached) {
                    shouldUpdate = true;
                }
                // 日時が同等または未記録でも、問題数やタイピング数が増加している場合
                else if (timeServer >= timeCached && (serverQuestions > cachedQuestions || serverTyping > cachedTyping)) {
                    shouldUpdate = true;
                }
                // サーバーの更新日時は同じだが問題数が一致しない場合（かつサーバー側が空でないこと）
                else if (timeServer === timeCached && serverQuestions > 0 && (serverQuestions !== cachedQuestions || serverTyping !== cachedTyping)) {
                    shouldUpdate = true;
                }
            }

            if (shouldUpdate) {
                // 1. IndexedDB キャッシュを最新データで安全に上書き保存
                await saveCachedGradeData(halfG, serverData);
                // 2. メモリ内の問題データも最新データでクリーンに置き換え
                parseAndMergeGradeData(serverData, halfG);
                console.log(`[SQ-Sync] 学年【${halfG}】の最新問題を自動検知し同期完了（通常: ${serverQuestions}問 / タイピング: ${serverTyping}問 / 更新: ${serverVer || 'N/A'}）`);

                // 3. 現在タイトル画面でこの学年が選択されている場合は教科一覧を自動再描画
                if (typeof window !== 'undefined') {
                    const currentSelectedGrade = document.getElementById('grade-select')?.value;
                    if (currentSelectedGrade && isGradeMatch(currentSelectedGrade, halfG) && typeof window.filterSubjects === 'function') {
                        window.filterSubjects();
                    }
                }
                return true;
            } else {
                console.log(`[SQ-Sync] 学年【${halfG}】は最新です（通常: ${serverQuestions}問）`);
                return false;
            }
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
 * 2. バックグラウンドで最新データを自動照合・自動同期
 * 3. キャッシュが無い場合のみサーバーから取得して展開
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
        // バックグラウンドで静かに最新チェック
        syncGradeInBackground(cleanGrade).catch(() => {});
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
                // キャッシュから即時メモリ展開（待ち時間 0ms！）
                parseAndMergeGradeData(cached.data, cleanGrade);
                rawData.loadedGrades.add(cleanGrade);
                rawData.loadedGrades.add(halfG);
                rawData.loadedGrades.add(fullG);
                console.log(`[SQ-Cache] 学年【${cleanGrade}】キャッシュから即時展開 (通常: ${cached.questionCount || 0}問) ➔ バックグラウンドで最新確認開始`);

                // バックグラウンドで最新データを照合・同期（SWR）
                syncGradeInBackground(cleanGrade).catch(() => {});
                return true;
            }

            // 3. キャッシュが無い場合（初回など）はサーバーから取得
            console.log(`[SQ-Data] 学年【${cleanGrade}】初回リモート取得中...`);
            const serverData = await fetchGradeFromServer(cleanGrade);
            if (!serverData) throw new Error(`学年【${cleanGrade}】のデータ取得に失敗しました`);

            // メモリ展開
            parseAndMergeGradeData(serverData, cleanGrade);
            rawData.loadedGrades.add(cleanGrade);
            rawData.loadedGrades.add(halfG);
            rawData.loadedGrades.add(fullG);

            // キャッシュ保存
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
 * タイトル画面待機中の全学年バックグラウンド自動同期＆先行ロード
 * キャッシュがあれば即メモリ展開しつつ、裏で静かにサーバーと照合して最新問題を自動取得・自動更新！
 */
let isPrefetching = false;
export function startIdleGradePrefetch() {
    if (isPrefetching) return;
    isPrefetching = true;

    // 全12学年を対象に順次バックグラウンド同期
    const allTargets = [...ALL_GRADES];
    let index = 0;

    async function syncNext() {
        if (index >= allTargets.length) {
            console.log('[SQ-Prefetch] 全学年のバックグラウンド最新同期が完了しました。どの学年を選択しても最新問題で即座に開始できます。');
            isPrefetching = false;
            return;
        }
        const target = allTargets[index++];
        const clean = target.toString().trim();

        // 1. まずローカルキャッシュがあれば即メモリ展開（未ロードの場合）
        if (!rawData.loadedGrades.has(clean)) {
            const cached = await getCachedGradeData(clean);
            if (cached && cached.data) {
                parseAndMergeGradeData(cached.data, clean);
                rawData.loadedGrades.add(clean);
            }
        }

        // 2. サーバーから最新データをチェック＆差分があれば自動更新（SWR Revalidate）
        syncGradeInBackground(clean)
            .catch(() => {})
            .finally(() => {
                if (typeof window.requestIdleCallback === 'function') {
                    window.requestIdleCallback(syncNext, { timeout: 2500 });
                } else {
                    setTimeout(syncNext, 500);
                }
            });
    }

    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(syncNext, { timeout: 2000 });
    } else {
        setTimeout(syncNext, 600);
    }
}

export async function fetchData() {
    try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('refresh') === 'true' || params.get('clear_cache') === 'true') {
            console.log('[SQ-Cache] URLパラメータ指定による問題キャッシュクリアを実行');
            await clearQuestionCache();
        }

        const isDebug = window.location.search.includes('debug=true');
        // 初回起動時は共通マスター（キャラ・ボス・ショップ等）のみを高速取得
        const url = isDebug ? ('http://localhost:8000/sample_api.json?action=master&t=' + Date.now()) : (API_URL + '?action=master&t=' + Date.now());
        
        let data = null;
        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP通信エラー: ${res.status}`);
            data = await res.json();
            // オンライン取得成功時にマスターデータを安全にローカルキャッシュ（オフライン起動保証）
            try {
                localStorage.setItem('sq_master_cache', JSON.stringify(data));
            } catch (storeErr) {
                console.warn('[SQ-Data] マスターキャッシュ保存スキップ:', storeErr);
            }
        } catch (fetchErr) {
            console.warn('[SQ-Data] マスターデータ取得失敗（オフラインの可能性）:', fetchErr.message);
            // オフライン時のフォールバック: 前回のマスターキャッシュを展開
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
            // キャッシュすら存在しない初回オフライン時のみ本来のエラーを投げる
            if (!data) throw fetchErr;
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
                userId: String(rawUserId).trim(),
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


