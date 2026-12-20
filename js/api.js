// ==========================================
// js/api.js (GASバックエンド通信・クラウド同期)
// ==========================================

import {
    API_URL, SAVE_API_URL, STATIC_DATA_BASE_URL, GRADE_STATIC_FILE_MAP,
    RARITY_ORDER,
    rawData, gameState, dailyMissions, runtimeState, saveGame,
    getSaveRevision, setSaveRevision,
    FARM_DEFAULT_SLOTS, FARM_MAX_SLOTS, HELD_ITEM_PITY_MAX,
    normalizePaintState, normalizeDefenseState, normalizeTycoonState, normalizePocketState, normalizeSurvivalCraftState, normalizeMazeState, normalizeKarutaState, normalizeTutorialSeenState, normalizeOnboardingState
} from './state.js?v=13.4.3';
import { isGradeMatch, ALL_GRADES, convertDriveUrl } from './utils.js?v=13.4.3';
import { toHalfWidth, toFullWidth } from './core/dom-utils.js?v=13.4.3';
import { resolveValidThemeId } from './theme-catalog.js?v=13.4.3';
import {
    parseDateTime,
    getCachedGradeData,
    saveCachedGradeData,
    clearQuestionCache,
    getQuestionCacheStatus
} from './api/question-cache-db.js?v=13.4.3';
import {
    createSavePayload,
    validateSaveData,
    CloudSyncQueue,
    cloudSync
} from './api/cloud-sync-queue.js?v=13.4.3';

// Facade 後方互換 re-export (REQ-MOD02)
export {
    clearQuestionCache,
    getQuestionCacheStatus,
    createSavePayload,
    validateSaveData,
    CloudSyncQueue,
    cloudSync
};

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

// キャッシュ操作関数のグローバル公開は js/main.js で一元バインド (REQ-REF03)

// createSavePayload / validateSaveData / CloudSyncQueue / cloudSync は
// js/api/cloud-sync-queue.js よりインポート・再エクスポート済 (REQ-MOD02)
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
 * 引き継ぎQRコード文字列のパース
 * - 新形式: sq_id:<userId>（秘密鍵なし・かんたんID入力QR）
 * - 旧形式後方互換: sq_xfer:1:<userId>:<authSecret>（既存IDカードからuserIdを抽出）
 */
export function parseTransferQrPayload(rawStr) {
    const str = String(rawStr || '').trim();
    if (!str) return null;
    const idMatch = /^sq_id:([A-Za-z0-9_-]{4,48})$/.exec(str);
    if (idMatch) {
        return { userId: idMatch[1] };
    }
    const legacyMatch = /^sq_xfer:1:([A-Za-z0-9_-]{4,48}):([A-Za-z0-9_-]{16,128})$/.exec(str);
    if (legacyMatch) {
        return { userId: legacyMatch[1] };
    }
    return null;
}

/**
 * 他端末とのリビジョン競合時に表示する「はい／いいえ」確認モーダル文面を生成
 */
export function buildConflictConfirmMessage(conflictInfo = {}) {
    const details = [];
    if (typeof conflictInfo.serverXp === 'number' && Number.isFinite(conflictInfo.serverXp)) {
        details.push(`他端末のデータXP: ${Math.floor(conflictInfo.serverXp).toLocaleString()} XP`);
    }
    if (conflictInfo.serverUpdatedAt) {
        details.push(`更新日時: ${conflictInfo.serverUpdatedAt}`);
    }
    const detailLine = details.length > 0 ? `\n（${details.join(' / ')}）` : '';
    return (
        `⚠️ 他端末での保存データがあります。\n上書きして保存しますか？${detailLine}\n\n` +
        `・「はい」：この端末のデータでクラウドを上書き保存します\n` +
        `・「いいえ」：上書きせず中止します（他端末の最新データを使いたい場合は「データ管理 → データをダウンロード」を実行してください）`
    );
}

function isSafeToPromptConflictModal() {
    if (runtimeState?.isGameActive) return false;
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return true;
    const titleEl = document.getElementById('title-screen');
    const syncEl = document.getElementById('sync-overlay');
    if (!titleEl && !syncEl) return true;
    const titleVisible = Boolean(titleEl && !titleEl.classList.contains('hidden'));
    const syncVisible = Boolean(syncEl && !syncEl.classList.contains('hidden'));
    return titleVisible || syncVisible;
}

/**
 * 自動保存で検知された他端末競合について、プレイ中の邪魔にならない待機タイミングで
 * 「他端末での保存データがあります。上書きして保存しますか？（はい／いいえ）」モーダルを表示
 * @param {{ force?: boolean }} [options]
 */
export async function promptPendingSyncConflictIfReady(options = {}) {
    const force = Boolean(options && options.force);
    const conflict = cloudSync?.pendingConflict;
    if (!conflict) return false;
    if (cloudSync.isResolvingConflict) return false;

    if (!force) {
        if (cloudSync.promptedConflictRevision !== null && cloudSync.promptedConflictRevision === conflict.serverRevision) {
            return false;
        }
        if (!isSafeToPromptConflictModal()) {
            return false;
        }
    }

    cloudSync.isResolvingConflict = true;
    cloudSync.promptedConflictRevision = conflict.serverRevision;
    try {
        const confirmed = await showApiConfirm(buildConflictConfirmMessage(conflict));
        if (!confirmed) {
            return false;
        }
        const res = await cloudSync.forceOverwriteSync();
        if (res && res.ok) {
            await showApiAlert("クラウドへの上書き保存が完了しました！");
            return true;
        }
        await showApiAlert("上書き保存に失敗しました: " + (res?.message || "通信エラー"));
        return false;
    } finally {
        cloudSync.isResolvingConflict = false;
    }
}

/**
 * 同期ステータスバッジ（「⚠️ 別端末で更新あり」）タップ時の競合解決ハンドラ
 */
export async function resolveSyncConflictNow() {
    if (cloudSync?.pendingConflict) {
        return await promptPendingSyncConflictIfReady({ force: true });
    }
    return false;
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
            cloudSync.clearConflictState();
            cloudSync.notifyStatus('synced');
            await showApiAlert("クラウドへの保存が完了しました！");
        } else if (res.status === 409 || json.status === 'conflict' || json.errorCode === 'REVISION_CONFLICT') {
            const conflictInfo = {
                serverRevision: Number(json.serverRevision) || 0,
                serverUpdatedAt: json.serverUpdatedAt || '',
                serverXp: (typeof json.serverXp === 'number' && Number.isFinite(json.serverXp)) ? json.serverXp : null,
                message: json.message || '他端末での保存データがあります。'
            };
            cloudSync.pendingConflict = conflictInfo;
            cloudSync.promptedConflictRevision = conflictInfo.serverRevision;
            cloudSync.notifyStatus('conflict');

            const overwriteConfirmed = await showApiConfirm(buildConflictConfirmMessage(conflictInfo));
            if (!overwriteConfirmed) {
                await showApiAlert("上書き保存を中止しました。");
                return;
            }

            if (btn) { btn.innerText = "上書き中..."; btn.disabled = true; }
            const forcePayload = createSavePayload({ forceOverwrite: true });
            const res2 = await fetch(SAVE_API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify(forcePayload)
            });
            const json2 = await res2.json();
            if (json2 && json2.status === 'success') {
                if (typeof json2.revision === 'number' && Number.isFinite(json2.revision)) {
                    setSaveRevision(json2.revision);
                }
                cloudSync.lastSentAt = Date.now();
                cloudSync.lastSyncTime = new Date();
                cloudSync.clearConflictState();
                cloudSync.notifyStatus('synced');
                await showApiAlert("クラウドへの上書き保存が完了しました！");
            } else {
                await showApiAlert("上書き保存に失敗しました: " + (json2?.message || '不明なエラー'));
            }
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
        const res = await fetch(SAVE_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({
                action: 'load',
                protocolVersion: 2,
                userId: inputId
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
                xpBookLarge: Number(cInv.xpBookLarge) || 0,
                xpBookExtraLarge: Number(cInv.xpBookExtraLarge) || 0
            };

            if (data.studyel) {
                const sData = forceObj(data.studyel);
                Object.assign(gameState.studyel, sData);
            }

            if (data.avatar) {
                gameState.avatar = Object.assign({
                    base: 0, skinColor: '#fcd34d', eyes: 0, mouth: 0, hair: 0, hairColor: '#1e293b', outfit: 0, accessory: 0, shoes: 0, msgId: 0
                }, forceObj(data.avatar));
                gameState.avatar.shoes = Math.max(0, parseInt(gameState.avatar.shoes, 10) || 0);
            }

            if (data.unlockedAvatars) {
                gameState.unlockedAvatars = forceArr(data.unlockedAvatars);
                localStorage.setItem('sq_unlocked_avatars', JSON.stringify(gameState.unlockedAvatars));
            }

            if (data.unlockedThemes) {
                gameState.unlockedThemes = forceArr(data.unlockedThemes);
                localStorage.setItem('sq_unlocked_themes', JSON.stringify(gameState.unlockedThemes));
            } else if (!Array.isArray(gameState.unlockedThemes)) {
                gameState.unlockedThemes = [];
            }

            if (data.theme) {
                gameState.theme = resolveValidThemeId(data.theme, gameState.unlockedThemes);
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

            // アドベンチャー7モードのクラウド復元（旧データ欠損時は安全デフォルトへ自動補完）
            gameState.paint = normalizePaintState(data.paint ? forceObj(data.paint) : null);
            gameState.defense = normalizeDefenseState(data.defense ? forceObj(data.defense) : null);
            gameState.tycoon = normalizeTycoonState(data.tycoon ? forceObj(data.tycoon) : null);
            gameState.pocket = normalizePocketState(data.pocket ? forceObj(data.pocket) : null);
            gameState.survivalCraft = normalizeSurvivalCraftState(data.survivalCraft ? forceObj(data.survivalCraft) : null);
            gameState.maze = normalizeMazeState(data.maze ? forceObj(data.maze) : null);
            gameState.karuta = normalizeKarutaState(data.karuta ? forceObj(data.karuta) : null);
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

            // ユーザーID・リビジョンの確実な保存
            runtimeState.currentUserId = inputId;
            localStorage.setItem('sq_user_id', inputId);
            setSaveRevision(typeof json.revision === 'number' ? json.revision : 0);
            cloudSync.clearConflictState();

            // クラウド復元データに未同期時仮レアリティ（例: 本来URがR保存）があればマスター基準で自動修復
            repairInventoryRaritiesFromMaster({ saveIfRepaired: false });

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

// toHalfWidth / toFullWidth は js/core/dom-utils.js より共通インポート済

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

// ensureGradeLoaded のグローバル公開は js/main.js で一元バインド (REQ-REF03)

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

// GASマスター再取得のセッション制御（40人一斉起動時のGASスパイク防止＆多重実行抑止）
let _masterRefreshPromise = null;
let _gasMasterSyncedThisSession = false;

export function resetMasterRefreshState() {
    _masterRefreshPromise = null;
    _gasMasterSyncedThisSession = false;
}

/**
 * 所持インベントリ内のキャラレアリティがマスター定義を下回っている場合（未同期時の仮保存等）に自動修復
 * @param {{ saveIfRepaired?: boolean }} [options]
 * @returns {string[]} 修復したキャラクターID配列
 */
export function repairInventoryRaritiesFromMaster(options = {}) {
    const saveIfRepaired = Boolean(options && options.saveIfRepaired);
    const invMap = gameState && gameState.charaInventory;
    if (!invMap || typeof invMap !== 'object') return [];
    if (!Array.isArray(rawData.characters) || rawData.characters.length === 0) return [];

    const repairedIds = [];
    Object.keys(invMap).forEach(charId => {
        const inv = invMap[charId];
        if (!inv || typeof inv !== 'object') return;
        const strId = String(charId || '').trim();
        if (!strId || inv.isStudyel || strId.startsWith('studyel_')) return;

        const master = (rawData.characterMap && rawData.characterMap[strId])
            || rawData.characters.find(c => String(c.id) === strId);
        if (!master || master.isStudyel || !master.rarity) return;

        const masterIdx = RARITY_ORDER.indexOf(master.rarity);
        if (masterIdx < 0) return;

        const curIdx = inv.currentRarity ? RARITY_ORDER.indexOf(inv.currentRarity) : -1;
        if (!inv.currentRarity || curIdx < masterIdx) {
            inv.currentRarity = master.rarity;
            repairedIds.push(strId);
        }
    });

    if (repairedIds.length > 0) {
        console.log('[SQ-Master] 所持キャラのレアリティ不整合をマスター基準で自動修復しました:', repairedIds);
        if (saveIfRepaired) {
            try {
                saveGame();
            } catch (e) {
                console.warn('[SQ-Master] レアリティ修復後の保存スキップ:', e);
            }
        }
    }

    return repairedIds;
}

/**
 * プレイヤーの所持インベントリ（キャラ・持ち物）のうち、現在の rawData マスターに未掲載の通常IDを検出
 * @returns {{ characters: string[], heldItems: string[] }}
 */
export function findMissingOwnedMasterIds() {
    const missingChars = [];
    const missingHeld = [];

    const charInv = gameState && gameState.charaInventory;
    if (charInv && typeof charInv === 'object') {
        const charList = Array.isArray(rawData.characters) ? rawData.characters : [];
        Object.keys(charInv).forEach(id => {
            const strId = String(id || '').trim();
            if (!strId) return;
            const entry = charInv[id];
            if (!entry || entry.isStudyel || strId.startsWith('studyel_')) return;
            const exists = Boolean(
                (rawData.characterMap && rawData.characterMap[strId])
                || charList.some(c => String(c.id) === strId)
            );
            if (!exists) missingChars.push(strId);
        });
    }

    const heldInv = gameState && gameState.heldItemInventory;
    if (heldInv && typeof heldInv === 'object') {
        const heldList = Array.isArray(rawData.heldItems) ? rawData.heldItems : [];
        Object.keys(heldInv).forEach(id => {
            const strId = String(id || '').trim();
            if (!strId) return;
            const exists = heldList.some(h => String(h.id) === strId);
            if (!exists) missingHeld.push(strId);
        });
    }

    return { characters: missingChars, heldItems: missingHeld };
}

/**
 * GAS 本番 API (?action=master) から最新マスターデータを取得して rawData へ即時反映
 * - ギフトコードで未知の新キャラ/持ち物を獲得した直後
 * - 起動時に静的JSONミラーに未掲載の所持IDを検知した時
 * - 管理・手動「強制同期」実行時
 * @param {{ force?: boolean, timeoutMs?: number, reason?: string }} [options]
 */
export async function refreshMasterFromGas(options = {}) {
    const force = Boolean(options && options.force);
    const timeoutMs = Math.max(3000, Number(options && options.timeoutMs) || 15000);
    const reason = String((options && options.reason) || 'manual');

    if (!force && _gasMasterSyncedThisSession) {
        return {
            success: true,
            skipped: true,
            source: rawData.masterSource || 'gas',
            characterCount: Array.isArray(rawData.characters) ? rawData.characters.length : 0,
            heldItemCount: Array.isArray(rawData.heldItems) ? rawData.heldItems.length : 0,
            updatedAt: rawData.masterUpdatedAt || ''
        };
    }

    if (_masterRefreshPromise) {
        return _masterRefreshPromise;
    }

    const task = (async () => {
        const search = (typeof window !== 'undefined' && window.location) ? String(window.location.search || '') : '';
        const isDebug = search.includes('debug=true');
        const url = isDebug
            ? ('http://localhost:8000/sample_api.json?action=master&t=' + Date.now())
            : (API_URL + '?action=master&t=' + Date.now());

        const controller = new AbortController();
        const timerId = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
            clearTimeout(timerId);
            if (!res.ok) throw new Error(`HTTP通信エラー: ${res.status}`);
            const json = await res.json();
            if (!json || typeof json !== 'object' || json.error || !Array.isArray(json.characters)) {
                throw new Error(json?.message || json?.error || 'マスターデータ形式が不正です');
            }

            const repairedIds = applyMasterPayload(json, { source: 'gas' });
            _gasMasterSyncedThisSession = true;

            if (typeof window !== 'undefined') {
                try {
                    if (typeof window.checkTitles === 'function') window.checkTitles();
                    if (typeof window.checkAdminGifts === 'function') window.checkAdminGifts();
                    if (typeof window.renderZukan === 'function') window.renderZukan();
                    if (typeof window.renderHeldItemZukan === 'function') window.renderHeldItemZukan();
                    if (typeof window.updateTitleInfo === 'function') window.updateTitleInfo();
                } catch (uiErr) {
                    console.warn('[SQ-Master] マスター更新後のUI再描画スキップ:', uiErr);
                }
            }

            console.log(`[SQ-Master] GAS最新マスター同期完了 (${reason}): キャラ${rawData.characters.length}体 / 持ち物${rawData.heldItems.length}種 (更新: ${rawData.masterUpdatedAt || 'N/A'})`);
            return {
                success: true,
                skipped: false,
                source: 'gas',
                characterCount: rawData.characters.length,
                heldItemCount: rawData.heldItems.length,
                repairedRarityIds: repairedIds,
                updatedAt: rawData.masterUpdatedAt || ''
            };
        } catch (err) {
            clearTimeout(timerId);
            console.warn(`[SQ-Master] GAS最新マスター同期失敗 (${reason}):`, err?.message || err);
            return {
                success: false,
                error: err?.message || String(err)
            };
        } finally {
            _masterRefreshPromise = null;
        }
    })();

    _masterRefreshPromise = task;
    return task;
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
        let masterSource = 'gas';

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
                            masterSource = 'static';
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
                masterSource = 'gas';
                _gasMasterSyncedThisSession = true;
            } catch (fetchErr) {
                console.warn('[SQ-Data] マスターデータ取得失敗（オフラインの可能性）:', fetchErr.message);
                let cachedMasterRaw = null;
                try {
                    cachedMasterRaw = localStorage.getItem('sq_master_cache');
                } catch (storageErr) {}
                if (cachedMasterRaw) {
                    try {
                        data = JSON.parse(cachedMasterRaw);
                        masterSource = 'cache';
                        console.log('[SQ-Data] オフライン用マスターキャッシュを展開しました。');
                    } catch (parseErr) {}
                }
                if (!data) throw fetchErr;
            }
        }

        applyMasterPayload(data, { source: masterSource });

        // 静的ミラー読込後、所持インベントリに未掲載IDがある場合は1回だけGAS最新マスターへ自動補完（通常時は0リクエスト）
        if (masterSource === 'static' && !isDebug) {
            const missingOwned = findMissingOwnedMasterIds();
            if (missingOwned.characters.length > 0 || missingOwned.heldItems.length > 0) {
                console.log('[SQ-Data] 静的マスター未掲載の所持IDを検知したためGAS最新マスターへ自動補完します:', missingOwned);
                await refreshMasterFromGas({ force: false, timeoutMs: 12000, reason: 'missing_owned_id' }).catch(() => {});
            }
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

        console.log(`[SQ-Data] マスター読込完了: キャラ${rawData.characters.length}体 / ボス${rawData.bosses.length}体 (取得元: ${rawData.masterSource || masterSource} / 更新: ${rawData.masterUpdatedAt || 'N/A'})`);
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
 * 取得済みマスターJSONをパースして rawData へ展開し、ローカルキャッシュ保存＆レアリティ修復を実行
 * @param {Object} data
 * @param {{ source?: string }} [options]
 * @returns {string[]} レアリティ自動修復対象となったキャラID配列
 */
export function applyMasterPayload(data, options = {}) {
        if (!data || typeof data !== 'object') return [];
        if (options && options.source) {
            rawData.masterSource = options.source;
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

        // 8.5 期間限定販売マスター (limitedShop: SQ_Master LimitedShopシート由来・任意)
        const rawLimited = Array.isArray(data.limitedShop)
            ? data.limitedShop
            : (Array.isArray(data.LimitedShop) ? data.LimitedShop : []);
        rawData.limitedShop = rawLimited
            .filter(entry => entry && typeof entry === 'object')
            .map(entry => {
                const rawKind = entry.type !== undefined ? entry.type : (entry['種別'] || '');
                const rawId = entry.id !== undefined ? entry.id : (entry['アイテムID'] || entry.key || '');
                const rawPrice = entry.price !== undefined ? entry.price : (entry['価格XP'] !== undefined ? entry['価格XP'] : (entry['価格'] || 0));
                const rawStart = entry.startAt !== undefined ? entry.startAt : (entry['開始日時'] || '');
                const rawEnd = entry.endAt !== undefined ? entry.endAt : (entry['終了日時'] || '');
                const rawBadge = entry.badge !== undefined ? entry.badge : (entry['バッジ'] || '');
                const rawEnabled = entry.enabled !== undefined ? entry.enabled : (entry['有効'] !== undefined ? entry['有効'] : true);
                const enabled = rawEnabled === true
                    || String(rawEnabled).trim().toUpperCase() === 'TRUE'
                    || String(rawEnabled).trim() === '1'
                    || String(rawEnabled).trim() === '○';
                return {
                    type: String(rawKind).trim().toUpperCase(),
                    id: String(rawId).trim(),
                    price: Math.max(0, Math.floor(Number(rawPrice) || 0)),
                    startAt: String(rawStart || '').trim(),
                    endAt: String(rawEnd || '').trim(),
                    badge: String(rawBadge || '').trim(),
                    enabled
                };
            })
            .filter(entry => entry.type && entry.id);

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
            // 復元されたスタディエル成体も characterMap へ確実に反映
            normalizeCharacterDictionary();
        }

        // 未同期ギフト獲得等で仮レアリティ保存された所持キャラをマスター基準で自動修復
        return repairInventoryRaritiesFromMaster({ saveIfRepaired: true });
}

/**
 * キャラクターIDのゼロ埋め解決辞書を生成
 */
function normalizeCharacterDictionary() {
    if (!Array.isArray(rawData.characters)) return;
    const aliasMap = {};
    rawData.characters.forEach(c => {
        const strId = (c.id || c.ID || '').toString().trim();
        if (strId) {
            aliasMap[strId] = c;
            if (/^\d+$/.test(strId)) {
                const numId = parseInt(strId, 10);
                aliasMap[String(numId)] = c;
                if (numId >= 0 && numId < 1000) {
                    aliasMap[String(numId).padStart(3, '0')] = c; // "001", "002"...
                }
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


