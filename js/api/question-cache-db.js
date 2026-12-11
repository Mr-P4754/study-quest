// ============================================================================
// js/api/question-cache-db.js
// Ver 13.1.0: IndexedDB 学年別問題スマートキャッシュ層 (SQ_QuestionDatabase)
// （マスター更新日時 updatedAt に完全連動・半角正規化キー統一）
// ============================================================================

import { toHalfWidth, toFullWidth } from '../core/dom-utils.js?v=13.1.0';

const DB_NAME = 'SQ_QuestionDatabase';
const DB_VERSION = 1;
const STORE_NAME = 'question_cache';

/**
 * IndexedDB 接続オープンヘルパー（環境非対応やエラー時は安全に null を返却）
 */
export function openQuestionDB() {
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
export function parseDateTime(timeStr) {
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
export async function getCachedGradeData(gradeCode) {
    const db = await openQuestionDB();
    if (!db) return null;
    const clean = gradeCode ? gradeCode.toString().trim() : '';
    const halfG = toHalfWidth(clean);
    const fullG = toFullWidth(clean);

    return new Promise((resolve) => {
        try {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);

            const reqHalf = store.get(halfG);
            reqHalf.onsuccess = () => {
                if (reqHalf.result && reqHalf.result.data) {
                    return resolve(reqHalf.result);
                }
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
export async function saveCachedGradeData(gradeCode, data) {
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

            store.put({
                grade: halfG,
                updatedAt: updatedAt,
                questionCount: questionCount,
                typingCount: typingCount,
                data: data,
                timestamp: Date.now()
            });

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
