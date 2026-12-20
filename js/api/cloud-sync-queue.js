// ============================================================================
// js/api/cloud-sync-queue.js
// Ver 13.2.2: 強制クラウドセーブ＆楽観ロック競合・上書き確認キュー (CloudSyncQueue)
// ============================================================================

import {
    SAVE_API_URL,
    gameState,
    dailyMissions,
    runtimeState,
    getSaveRevision,
    setSaveRevision,
    FARM_DEFAULT_SLOTS,
    FARM_MAX_SLOTS,
    HELD_ITEM_PITY_MAX
} from '../state.js?v=13.4.1';

/**
 * クラウドセーブ用送信ペイロードの生成ヘルパー
 * （ユーザーID単体認証 + 楽観ロック baseRevision + 任意 forceOverwrite）
 */
export function createSavePayload(options = {}) {
    let storedUserId = '';
    try {
        if (typeof localStorage !== 'undefined') storedUserId = localStorage.getItem('sq_user_id') || '';
    } catch (e) {}
    const rawUserId = runtimeState?.currentUserId || storedUserId || '';
    const payload = {
        action: 'save',
        protocolVersion: 2,
        userId: String(rawUserId).trim(),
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
            unlockedThemes: Array.isArray(gameState.unlockedThemes) ? gameState.unlockedThemes : [],
            theme: gameState.theme || 'dark',
            paint: gameState.paint || {},
            defense: gameState.defense || {},
            tycoon: gameState.tycoon || {},
            pocket: gameState.pocket || {},
            survivalCraft: gameState.survivalCraft || {},
            maze: gameState.maze || {},
            karuta: gameState.karuta || {},
            tutorialSeen: gameState.tutorialSeen || {},
            onboarding: gameState.onboarding || {}
        }
    };
    if (options && options.forceOverwrite === true) {
        payload.forceOverwrite = true;
    }
    return payload;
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
 * ・楽観ロック(revision)競合検知 ＆ ユーザー承認による強制上書き（forceOverwriteSync）
 * ・画面離脱時の fetch(..., { keepalive: true }) 保証
 */
export class CloudSyncQueue {
    constructor() {
        this.baseDelay = 2000;
        this.maxRetries = 5;
        this.timeoutMs = 15000;
        this.minSyncIntervalMs = 45000;
        this.maxJitterMs = 8000;

        this.isSending = false;
        this.hasPendingRequest = false;
        this.retryCount = 0;
        this.retryTimer = null;
        this.cooldownTimer = null;
        this.lastSentAt = 0;

        this.status = 'idle';
        this.lastSyncTime = null;
        this.listeners = [];

        this.pendingConflict = null;
        this.promptedConflictRevision = null;
        this.isResolvingConflict = false;

        this.initExitListeners();
    }

    initExitListeners() {
        if (typeof window === 'undefined') return;

        const handleExit = () => {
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

    subscribe(listener) {
        if (typeof listener === 'function') {
            this.listeners.push(listener);
            listener(this.status, this.getFormattedSyncTime());
        }
    }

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
                    if (this.cooldownTimer && typeof this.cooldownTimer.unref === 'function') {
                        this.cooldownTimer.unref();
                    }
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

    clearConflictState() {
        this.pendingConflict = null;
        this.promptedConflictRevision = null;
    }

    async processNext() {
        if (this.isSending) return;
        if (!this.hasPendingRequest) return;

        const payload = createSavePayload();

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
            this.clearConflictState();
            if (typeof result.revision === 'number' && Number.isFinite(result.revision)) {
                setSaveRevision(result.revision);
            }
            this.notifyStatus('synced');

            if (this.hasPendingRequest) {
                this.requestSync({ immediate: false });
            }
        } else if (result.status === 'conflict') {
            this.retryCount = 0;
            this.hasPendingRequest = false;
            this.pendingConflict = {
                serverRevision: Number(result.serverRevision) || 0,
                serverUpdatedAt: result.serverUpdatedAt || '',
                serverXp: (typeof result.serverXp === 'number' && Number.isFinite(result.serverXp)) ? result.serverXp : null,
                message: result.message || '他端末での保存データがあります。'
            };
            console.warn('[SQ-CloudSync] リビジョン競合を検知しました（serverRevision=' + result.serverRevision + '）');
            this.notifyStatus('conflict');
        } else {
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
     * ユーザー確認モーダルで「はい」が選ばれた際の強制上書き同期
     */
    async forceOverwriteSync() {
        const payload = createSavePayload({ forceOverwrite: true });
        if (!validateSaveData(payload)) {
            return { ok: false, message: 'セーブデータの安全確認に失敗しました。' };
        }

        if (this.retryTimer) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
        if (this.cooldownTimer) {
            clearTimeout(this.cooldownTimer);
            this.cooldownTimer = null;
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
            this.clearConflictState();
            if (typeof result.revision === 'number' && Number.isFinite(result.revision)) {
                setSaveRevision(result.revision);
            }
            this.notifyStatus('synced');
            return { ok: true, revision: result.revision };
        }

        this.notifyStatus(this.pendingConflict ? 'conflict' : 'error');
        return { ok: false, message: result.message || '上書き保存に失敗しました。' };
    }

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
                    serverUpdatedAt: json?.serverUpdatedAt || '',
                    serverXp: (typeof json?.serverXp === 'number' && Number.isFinite(json.serverXp)) ? json.serverXp : null,
                    message: json?.message || '他端末での保存データがあります。'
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

export const cloudSync = new CloudSyncQueue();
