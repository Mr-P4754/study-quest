// ==========================================
// js/ui-manager.js (カテゴリー遷移・モーダル・プレイガイド・成績表・ギフト)
// ==========================================

import {
    gameState,
    rawData,
    playData,
    runtimeState,
    GUIDE_DATA,
    RARITY_ORDER,
    saveGame
} from './state.js?v=13.4.1';

import {
    getDisplayName,
    drawRadarChart,
    playSE,
    ALL_GRADES,
    isGradeMatch,
    isValidImgUrl,
    renderSafeImg
} from './utils.js?v=13.4.1';

import {
    cloudSync,
    normalizeGiftCode,
    redeemGiftCodeApi,
    refreshMasterFromGas,
    parseTransferQrPayload,
    downloadData,
    promptPendingSyncConflictIfReady
} from './api.js?v=13.4.1';
import { generateAvatarSvg, AVATAR_PARTS_CATALOG, AVATAR_PARTS_DEF } from './avatar-engine.js?v=13.4.1';
import {
    THEME_CATALOG,
    THEME_CLASS_LIST,
    getThemeDef,
    isThemeUnlocked,
    resolveValidThemeId,
    buildThemePreviewHtml
} from './theme-catalog.js?v=13.4.1';
import { encodeQrMatrix } from './lib/qr-encoder.js?v=13.4.1';
import { escapeHtml as escapeGiftHtml } from './core/dom-utils.js?v=13.4.1';

const SUBJECT_ORDER = [
    '国語', '算数', '数学', '理科', '社会', '英語', '情報',
    '音楽', '美術', '図画工作', '保健体育', '体育', '保健',
    '技術・家庭', '技術', '家庭科', '生活', '道徳'
];

// ==========================================
// タイトル初期化・カテゴリー制御
/**
 * 学年プルダウンの共通生成・先行ロードリスナー登録ヘルパー
 */
export function populateGradeSelect(sel, defaultText = '学年を選択...') {
    if (!sel) return '';
    sel.innerHTML = `<option value="">${defaultText}</option>`;
    ALL_GRADES.forEach(g => {
        sel.innerHTML += `<option value="${g}">${g}</option>`;
    });
    const myGrade = (gameState.onboarding && typeof gameState.onboarding.myGrade === 'string')
        ? gameState.onboarding.myGrade.trim()
        : '';
    sel.value = (myGrade && ALL_GRADES.includes(myGrade)) ? myGrade : "";
    
    // 学年選択時のオンデマンド先行ロードリスナー（二重登録防止）
    if (!sel.dataset.listenerAttached) {
        sel.dataset.listenerAttached = "true";
        sel.addEventListener('change', (e) => {
            const g = e.target.value;
            if (g && typeof window.ensureGradeLoaded === 'function') {
                window.ensureGradeLoaded(g);
            }
        });
    }
    return sel.value || '';
}

// ==========================================
// タイトル初期化・カテゴリー制御
// ==========================================
export function initTitle() {
    // 全12学年（小1〜高3）の標準順序で選択肢を生成
    populateGradeSelect(document.getElementById('grade-select'), '学年を選択');
    populateGradeSelect(document.getElementById('survival-grade-select'), '学年を選択...');
    populateGradeSelect(document.getElementById('random-grade-select'), '学年を選択...');
    populateGradeSelect(document.getElementById('rogue-grade-select'), '学年を選択...');
    populateGradeSelect(document.getElementById('typing-grade-select'), '学年を選択...');

    const gSelect = document.getElementById('grade-select');
    if (gSelect) gSelect.value = "";

    const sSelect = document.getElementById('subject-select');
    if (sSelect) {
        sSelect.innerHTML = '<option value="">教科を選択</option>';
        sSelect.value = "";
    }

    const uSelect = document.getElementById('unit-select');
    if (uSelect) {
        uSelect.innerHTML = '<option value="">単元を選択</option>';
        uSelect.value = "";
    }

    const bHpSelect = document.getElementById('boss-hp-select');
    if (bHpSelect) bHpSelect.value = "";

    updateTitleInfo();

    // クラウド同期状態の購読（二重登録防止）
    if (cloudSync && !initTitle.subscribedSync) {
        initTitle.subscribedSync = true;
        cloudSync.subscribe(updateCloudSyncIndicator);
    }
}

export async function filterSubjects() {
    const gSelect = document.getElementById('grade-select'); 
    if(!gSelect) return;
    const gVal = gSelect.value;
    const sSelect = document.getElementById('subject-select'); 
    if(!sSelect) return; 
    sSelect.innerHTML = '<option value="">教科を選択</option>';
    const uSelect = document.getElementById('unit-select'); 
    if(uSelect) uSelect.innerHTML = '<option value="">単元を選択</option>';
    if(!gVal) return;

    // 学年別問題データのオンデマンド取得
    const isLoaded = rawData.loadedGrades && (
        rawData.loadedGrades.has(gVal) ||
        rawData.loadedGrades.has(gVal.replace(/[！-～]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0)))
    );

    if (!isLoaded && typeof window.ensureGradeLoaded === 'function') {
        sSelect.innerHTML = '<option value="">読込中...</option>';
        const loadOk = await window.ensureGradeLoaded(gVal);
        sSelect.innerHTML = '<option value="">教科を選択</option>';
        if (!loadOk) {
            sSelect.innerHTML = '<option value="">（読込失敗・再選択）</option>';
            return;
        }
    }
    
    // isGradeMatch で表記ゆれを吸収して抽出
    let targetList = (rawData.questions || []).filter(q => isGradeMatch(q.grade, gVal));
    const subjects = [...new Set(targetList.map(q => q.subject))].filter(s => s);
    
    // 標準教科順でソート
    subjects.sort((a, b) => {
        const idxA = SUBJECT_ORDER.indexOf(a);
        const idxB = SUBJECT_ORDER.indexOf(b);
        return (idxA >= 0 ? idxA : 99) - (idxB >= 0 ? idxB : 99);
    });

    if (subjects.length === 0) {
        sSelect.innerHTML = '<option value="">（問題準備中）</option>';
        return;
    }

    subjects.forEach(s => sSelect.innerHTML += `<option value="${s}">${s}</option>`);
    sSelect.value = ""; // デフォルトは「教科を選択」
}

/**
 * 現在のキャッシュ取得状況をバージョンモーダル内に描画
 */
/**
 * 現在のキャッシュ取得状況をバージョンモーダル内に描画
 */
function buildMasterStatusSummaryHtml() {
    const charCount = Array.isArray(rawData.characters) ? rawData.characters.length : 0;
    const heldCount = Array.isArray(rawData.heldItems) ? rawData.heldItems.length : 0;
    const updatedAt = rawData.masterUpdatedAt ? escapeGiftHtml(String(rawData.masterUpdatedAt)) : '未記録';
    const srcLabelMap = { gas: 'GAS最新', static: '静的ミラー', cache: 'オフライン' };
    const srcLabel = srcLabelMap[rawData.masterSource] || '読込済';
    const srcBg = rawData.masterSource === 'gas' ? '#dbeafe' : '#f1f5f9';
    const srcColor = rawData.masterSource === 'gas' ? '#1d4ed8' : '#475569';
    return `
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 14px; margin-top: 10px; text-align: left;">
            <div style="font-weight: bold; font-size: 12px; color: #334155; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                <span>🧬 マスターデータ（キャラ・持ち物等）</span>
                <span style="background: ${srcBg}; color: ${srcColor}; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: bold;">${srcLabel}</span>
            </div>
            <div style="font-size: 11px; color: #475569; margin-top: 4px; display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                <span>キャラ <b>${charCount}</b>体 / 持ち物 <b>${heldCount}</b>種</span>
                <span style="color: #64748b; font-size: 10px;">更新: ${updatedAt}</span>
            </div>
        </div>
    `;
}

export async function renderQuestionCacheStatus() {
    const container = document.getElementById('cache-status-container');
    if (!container) return;

    const masterHtml = buildMasterStatusSummaryHtml();

    if (typeof window.getQuestionCacheStatus !== 'function') {
        container.innerHTML = masterHtml + '<div class="text-xs text-gray">キャッシュ情報を取得できません。</div>';
        return;
    }

    container.innerHTML = masterHtml + '<div class="text-xs text-gray" style="padding: 6px 0;">⏳ キャッシュ状態を確認中...</div>';
    const list = await window.getQuestionCacheStatus();

    if (!list || list.length === 0) {
        container.innerHTML = masterHtml + `
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-top: 8px; text-align: left;">
                <div style="font-weight: bold; font-size: 12px; color: #64748b; margin-bottom: 4px;">📦 問題キャッシュ（IndexedDB）状態</div>
                <div style="font-size: 11px; color: #f59e0b;">⚠️ キャッシュ未保存（「全学年を一括強制同期」を押すと全問即時保存されます）</div>
            </div>
        `;
        return;
    }

    // 重複キー（全角・半角）をマージして学年順にソート
    const gradeOrder = ['小1', '小2', '小3', '小4', '小5', '小6', '中1', '中2', '中3', '高1', '高2', '高3'];
    const mergedMap = new Map();

    list.forEach(item => {
        const halfG = (item.grade || '').toString().trim().replace(/[！-～]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
        if (!mergedMap.has(halfG)) {
            mergedMap.set(halfG, item);
        } else {
            const existing = mergedMap.get(halfG);
            const countEx = (existing.questionCount || 0) + (existing.typingCount || 0);
            const countCur = (item.questionCount || 0) + (item.typingCount || 0);
            if (countCur > countEx) {
                mergedMap.set(halfG, item);
            }
        }
    });

    const sortedItems = Array.from(mergedMap.values()).sort((a, b) => {
        const hA = (a.grade || '').toString().trim().replace(/[！-～]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
        const hB = (b.grade || '').toString().trim().replace(/[！-～]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
        const idxA = gradeOrder.indexOf(hA);
        const idxB = gradeOrder.indexOf(hB);
        return (idxA >= 0 ? idxA : 99) - (idxB >= 0 ? idxB : 99);
    });

    let totalQ = 0;
    let totalT = 0;
    const rows = sortedItems.map(item => {
        const qCount = item.questionCount || 0;
        const tCount = item.typingCount || 0;
        totalQ += qCount;
        totalT += tCount;
        const timeStr = item.updatedAt ? item.updatedAt.slice(5) : '日時未記録';
        const displayGrade = item.grade.toString().trim().replace(/[！-～]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
        return `<div style="display: flex; justify-content: space-between; align-items: center; padding: 4px 0; border-bottom: 1px dashed #e2e8f0; font-size: 11px;">
            <span style="font-weight: bold; color: #1e293b; min-width: 45px;">【${displayGrade}】</span>
            <span style="color: #0284c7; flex: 1; text-align: left; padding-left: 8px;">通常 <b>${qCount}</b>問 / ⌨️ <b>${tCount}</b>問</span>
            <span style="color: #64748b; font-size: 10px;">${timeStr}</span>
        </div>`;
    }).join('');

    container.innerHTML = masterHtml + `
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px; margin-top: 8px; text-align: left;">
            <div style="font-weight: bold; font-size: 12px; color: #334155; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                <span>📦 保存済みキャッシュ一覧（合計 ${totalQ.toLocaleString()}問）</span>
                <span style="background: #dcfce7; color: #15803d; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: bold;">${sortedItems.length}学年 保存済</span>
            </div>
            <div style="max-height: 140px; overflow-y: auto; padding-right: 4px;">
                ${rows}
            </div>
        </div>
    `;
}

/**
 * マスターデータ（新キャラ・持ち物・ショップ・ギフト等）を GAS から即時強制同期
 */
export async function syncMasterDataNow() {
    if (typeof window.showConfirm === 'function') {
        const ok = await window.showConfirm("✨ キャラ・持ち物・ショップ等の最新マスターデータをサーバーから今すぐ強制同期しますか？\n\n・Google ドライブ上の最新マスターJSONを直結取得\n・追加直後の新キャラや図鑑・限定販売を即座に反映\n（※所持キャラやXPなどのセーブデータには影響しません）");
        if (!ok) return;
    }

    const btnMaster = document.getElementById('btn-sync-master');
    const originalText = btnMaster ? btnMaster.innerHTML : '✨ キャラ・マスターを今すぐ強制同期';
    if (btnMaster) {
        btnMaster.disabled = true;
        btnMaster.style.opacity = '0.7';
        btnMaster.innerHTML = '⏳ 最新マスターを取得中...';
    }

    try {
        const res = await refreshMasterFromGas({ force: true, reason: 'manual_master_sync' });
        if (!res || !res.success) {
            throw new Error(res?.error || '最新マスターデータの取得に失敗しました。');
        }
        await renderQuestionCacheStatus();
        const repairedNote = (Array.isArray(res.repairedRarityIds) && res.repairedRarityIds.length > 0)
            ? `\n・レアリティ自動修復: ${res.repairedRarityIds.length}体`
            : '';
        await showAlert(`🎉 最新マスターデータの同期が完了しました！\n\n・キャラクター: ${res.characterCount} 体\n・持ち物: ${res.heldItemCount} 種\n・更新日時: ${res.updatedAt || '不明'}${repairedNote}\n\n図鑑・ショップへ即座に反映されました！`);
    } catch (e) {
        await showAlert("マスター同期エラー: " + (e.message || e));
    } finally {
        if (btnMaster) {
            btnMaster.innerHTML = originalText;
            btnMaster.disabled = false;
            btnMaster.style.opacity = '1';
        }
    }
}

/**
 * 全学年＋マスターの一括強制同期（小1〜高3＋キャラ等）
 */
export async function syncAllGradesNow() {
    if (typeof window.showConfirm === 'function') {
        const ok = await window.showConfirm("🚀 最新マスター（新キャラ等）と全学年（小1〜高3）の問題データを一括強制同期しますか？\n\n・Google ドライブ上の最新JSONをすべて直結取得\n・新キャラ図鑑とIndexedDB問題キャッシュを全学年一新\n（※所持キャラやXPなどのセーブデータには影響しません）");
        if (!ok) return;
    }

    const btnAll = document.getElementById('btn-sync-all-grades');
    const originalText = btnAll ? btnAll.innerHTML : '🚀 全学年を一括強制同期（小1〜高3）';
    if (btnAll) {
        btnAll.disabled = true;
        btnAll.style.opacity = '0.7';
    }

    try {
        if (typeof window.forceSyncAllGrades !== 'function') {
            throw new Error('同期エンジンが利用できません。');
        }

        if (btnAll) {
            btnAll.innerHTML = '⏳ 最新マスター（キャラ等）を取得中...';
        }
        const masterRes = await refreshMasterFromGas({ force: true, reason: 'sync_all_grades' });

        let syncedCount = 0;
        let totalQuestions = 0;
        let totalTyping = 0;

        const results = await window.forceSyncAllGrades((grade, cur, total) => {
            if (btnAll) {
                btnAll.innerHTML = `⏳ (${cur}/${total}) 【${grade}】を取得中...`;
            }
        });

        results.forEach(r => {
            if (r.success) {
                syncedCount++;
                totalQuestions += (r.questionCount || 0);
                totalTyping += (r.typingCount || 0);
            }
        });

        await renderQuestionCacheStatus();

        // 教科一覧が現在開いていれば再描画
        if (typeof window.filterSubjects === 'function') {
            window.filterSubjects();
        }

        const masterLine = (masterRes && masterRes.success)
            ? `・マスター: キャラ ${masterRes.characterCount} 体（更新: ${masterRes.updatedAt || '不明'}）\n`
            : '・マスター: 同期スキップ（通信エラー）\n';

        await showAlert(`🎉 一括強制同期が完了しました！\n\n${masterLine}・問題同期成功: ${syncedCount}/${results.length} 学年\n・通常問題: 合計 ${totalQuestions.toLocaleString()} 問\n・タイピング: 合計 ${totalTyping.toLocaleString()} 問\n\n最新データで即座にプレイ可能です！`);
    } catch (e) {
        await showAlert("一括同期エラー: " + (e.message || e));
    } finally {
        if (btnAll) {
            btnAll.innerHTML = originalText;
            btnAll.disabled = false;
            btnAll.style.opacity = '1';
        }
    }
}

/**
 * 手動キャッシュクリア＆最新再同期（単独学年または学年未選択時全学年同期）
 */
export async function manualReloadCache(targetGrade) {
    const selectedGrade = targetGrade || document.getElementById('grade-select')?.value;
    
    // 学年が選択されていない場合は全学年一括同期を案内
    if (!selectedGrade) {
        const doAll = await showConfirm("学年が未選択です。全学年（小1〜高3）を一括で強制同期しますか？\n（「キャンセル」を押すと特定の学年を選択してから同期できます）");
        if (doAll) {
            return syncAllGradesNow();
        }
        return;
    }

    const currentGrade = selectedGrade || '小4';
    
    const ok = await showConfirm(`【${currentGrade}】の最新問題データをサーバーから今すぐ強制取得しますか？\n\n・リモートビルドされた最新のGoogleドライブJSONを直結取得\n・IndexedDBキャッシュを最新に即時上書き\n・画面の教科一覧もその場で最新化されます\n（※キャラクターやセーブデータには一切影響しません）`);
    if (!ok) return;

    const btn = document.getElementById('btn-manual-sync');
    const originalText = btn ? btn.innerHTML : `🔄 【${currentGrade}】のみ強制同期`;
    if (btn) { btn.innerHTML = '⏳ 最新問題を取得中...'; btn.disabled = true; }

    try {
        if (typeof window.forceSyncGradeQuestions === 'function') {
            const res = await window.forceSyncGradeQuestions(currentGrade);
            await renderQuestionCacheStatus();
            await showAlert(`🎉 【${res.grade}】の最新問題を同期しました！\n\n・通常問題: ${res.questionCount}問\n・タイピング: ${res.typingCount}問\n・更新日時: ${res.updatedAt}\n\nゲームに即座に反映されました！`);
        } else {
            if (typeof window.clearQuestionCache === 'function') {
                await window.clearQuestionCache();
            }
            await showAlert("問題キャッシュをクリアしました。ページを再読み込みします。");
            location.href = window.location.pathname + '?refresh=true&t=' + Date.now();
        }
    } catch (e) {
        await showAlert("同期エラー: " + (e.message || e));
    } finally {
        if (btn) { btn.innerHTML = originalText; btn.disabled = false; }
    }
}

/**
 * キャッシュの完全消去
 */
export async function clearAllCacheConfirm() {
    const ok = await showConfirm("⚠️ 保存されている問題キャッシュをすべて消去しますか？\n\n次回学年選択時にサーバーから自動再取得されます。\n（※所持キャラやXP、進行度は保持されます）");
    if (!ok) return;
    if (typeof window.clearQuestionCache === 'function') {
        await window.clearQuestionCache();
        await renderQuestionCacheStatus();
        await showAlert("問題キャッシュを消去しました。");
    }
}

// グローバル公開は js/main.js で一元バインド (REQ-REF03)

export function filterUnits() {
    const gSelect = document.getElementById('grade-select'); 
    const sSelect = document.getElementById('subject-select'); 
    if(!gSelect || !sSelect) return;
    const gVal = gSelect.value; 
    const sVal = sSelect.value;
    const uSelect = document.getElementById('unit-select'); 
    if(!uSelect) return; 
    uSelect.innerHTML = '<option value="">単元を選択</option>';
    if(!gVal || !sVal) return;
    
    // isGradeMatch で学年と教科に合致する単元を抽出
    let targetList = rawData.questions.filter(q => isGradeMatch(q.grade, gVal) && q.subject == sVal);
    const units = [...new Set(targetList.map(q => q.unit))].filter(u => u);
    
    // キャンペーン設定の安全な取得（配列・オブジェクト両対応）
    const isTargetCampaign = (u) => {
        if (!rawData.config) return false;
        if (Array.isArray(rawData.config)) {
            return rawData.config.some(c => (
                c.message &&
                isGradeMatch(c.grade, gVal) &&
                String(c.subject) === String(sVal) &&
                String(c.unit) === String(u)
            ));
        }
        if (typeof rawData.config === 'object') {
            const cfg = rawData.config;
            return Boolean(
                (cfg.bannerMessage || cfg.message) &&
                isGradeMatch(cfg.activeGrade, gVal) &&
                String(cfg.activeSubject) === String(sVal) &&
                String(cfg.activeUnit) === String(u)
            );
        }
        return false;
    };
    
    if (units.length === 0) {
        uSelect.innerHTML = '<option value="">（単元準備中）</option>';
        return;
    }

    units.forEach(u => {
        let label = u; 
        if (isTargetCampaign(u)) label = "★ " + u;
        if (gameState.unitProgress) { 
            const key = `${gVal}_${sVal}_${u}`; 
            const prog = gameState.unitProgress[key]; 
            if (prog) { 
                if (prog.cleared) label += " ◎"; 
                else if (prog.played) label += " ◯"; 
            } 
        }
        uSelect.innerHTML += `<option value="${u}">${label}</option>`;
    });

    uSelect.value = ""; // デフォルトは「単元を選択」
}

export function updateTitleInfo() {
    const party = Array.isArray(gameState.equippedParty) ? gameState.equippedParty : [(gameState.equipped || '1'), null, null];
    const mainId = party[0] || '1';
    const chara = (rawData.characters && rawData.characters.length > 0) ? rawData.characters.find(c => String(c.id) == String(mainId)) : null;
    const inv = (gameState.charaInventory && gameState.charaInventory[mainId]) || (chara ? gameState.charaInventory[chara.id] : null);
    let lv = (inv && typeof inv.level === 'number' && inv.level >= 1) ? inv.level : 1;
    const displayName = (chara && typeof getDisplayName === 'function') ? getDisplayName(chara, inv) : (chara ? chara.name : "なし");
    const tEquippedName = document.getElementById('title-equipped-name'); 
    if(tEquippedName) tEquippedName.innerHTML = displayName + (chara ? " Lv." + lv : "");
    const tXp = document.getElementById('title-xp'); 
    if(tXp) tXp.innerText = gameState.xp;
    const imgContainer = document.getElementById('title-chara-img');
    if(imgContainer) {
        // 最大3体のミニアイコン（30px）を並べて表示
        let iconsHtml = '<div class="title-slot-icons">';
        for (let slotIdx = 0; slotIdx < 3; slotIdx++) {
            const isUnlocked = slotIdx < (Number(gameState.unlockedSlots) || 1);
            const cId = party[slotIdx];
            const c = cId && rawData.characters ? rawData.characters.find(x => String(x.id) === String(cId)) : null;
            if (!isUnlocked) {
                iconsHtml += '<div class="title-slot-mini-box locked" title="未解放スロット">🔒</div>';
            } else if (c) {
                const img = isValidImgUrl(c.imageUrl)
                    ? renderSafeImg(c.imageUrl, '✏️', '', 'width:30px;height:30px;object-fit:cover;border-radius:6px;background:#fff;', { variant: 'thumb' })
                    : '<div class="title-slot-mini-fallback">✏️</div>';
                iconsHtml += `<div class="title-slot-mini-box ${slotIdx === 0 ? 'main-slot' : 'sub-slot'}" title="${slotIdx === 0 ? 'メイン' : 'サブ' + slotIdx}: ${c.name}">${img}</div>`;
            } else {
                iconsHtml += '<div class="title-slot-mini-box empty" title="空きスロット">空</div>';
            }
        }
        iconsHtml += '</div>';
        imgContainer.innerHTML = iconsHtml;
    }
    
    const rBadge = document.getElementById('revenge-badge'); 
    const rCount = (gameState.revengeList || []).length;
    if(rBadge) {
        if (rCount > 0) { 
            rBadge.innerText = rCount; 
            rBadge.classList.remove('hidden'); 
        } else { 
            rBadge.innerText = '0'; 
            rBadge.classList.add('hidden'); 
        }
        const rBtn = rBadge.closest('button');
        if (rBtn) rBtn.disabled = (rCount === 0);
    }

    // 1. 最上部のライナー型キャンペーンマーキーバナー (#campaign-banner)
    const banner = document.getElementById('campaign-banner'); 
    const bannerText = document.getElementById('campaign-text');
    let campaignBannerMsg = "";
    let rawBannerMsg = "";

    if (rawData.config) {
        if (Array.isArray(rawData.config)) {
            const activeConfigs = rawData.config.filter(c => (c.message || c.bannerMessage));
            if (activeConfigs.length > 0) {
                const first = activeConfigs[0];
                rawBannerMsg = first.bannerMessage || first.message || '';
                campaignBannerMsg = activeConfigs.map(c => {
                    const m = c.bannerMessage || c.message || '';
                    const target = (c.grade && c.subject && c.unit) ? ` （強化対象: ${c.grade} ${c.subject} ${c.unit}）` : '';
                    return `📢 ${m}${target}`;
                }).join("   ");
            }
        } else if (typeof rawData.config === 'object') {
            const cfg = rawData.config;
            const msg = cfg.bannerMessage || cfg.message || '';
            rawBannerMsg = msg;
            if (msg) {
                const targetInfo = (cfg.activeGrade && cfg.activeSubject && cfg.activeUnit)
                    ? ` （強化対象: ${cfg.activeGrade} ${cfg.activeSubject} ${cfg.activeUnit}）`
                    : '';
                campaignBannerMsg = `📢 ${msg}${targetInfo}`;
            }
        }
    }

    if (banner && bannerText) {
        if (campaignBannerMsg) {
            banner.classList.remove('hidden');
            banner.style.display = 'block';
            bannerText.innerText = campaignBannerMsg;
        } else {
            banner.classList.add('hidden');
            banner.style.display = 'none';
            bannerText.innerText = '';
        }
    }

    // 2. タイトル画面の告知ライナーバナー (#title-news-banner)
    const titleNewsBanner = document.getElementById('title-news-banner');
    const titleNewsText = document.getElementById('title-news-text');
    if (titleNewsBanner) {
        if (rawBannerMsg && rawBannerMsg.trim() !== '') {
            titleNewsBanner.classList.remove('hidden');
            if (titleNewsText) titleNewsText.innerText = rawBannerMsg.trim();
        } else {
            titleNewsBanner.classList.add('hidden');
            if (titleNewsText) titleNewsText.innerText = '';
        }
    }
    
    updateCategoryBadges();
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.updateUI === 'function') {
        window.OnboardingEngine.updateUI();
    }
    if (cloudSync && cloudSync.pendingConflict) {
        setTimeout(() => { promptPendingSyncConflictIfReady(); }, 0);
    }
}

export function updateCategoryBadges() {
    const revenge = document.getElementById('revenge-badge');
    const badgeSpecial = document.getElementById('badge-special');
    const tycoonBadge = document.getElementById('tycoon-menu-badge');
    const survivalBadge = document.getElementById('craft-survival-menu-badge');

    const hasTycoonNotice = Boolean(gameState.tycoon && ((gameState.tycoon.storedBc || 0) > 0 || gameState.tycoon.pendingRaid));
    const hasCraftRun = Boolean(gameState.survivalCraft && gameState.survivalCraft.activeRun);

    if (tycoonBadge) {
        if (hasTycoonNotice) {
            tycoonBadge.textContent = gameState.tycoon.pendingRaid ? 'チャンス!' : '収穫!';
            tycoonBadge.classList.remove('hidden');
        } else {
            tycoonBadge.classList.add('hidden');
        }
    }
    if (survivalBadge) {
        if (hasCraftRun) {
            survivalBadge.textContent = `Day ${gameState.survivalCraft.activeRun.day}`;
            survivalBadge.classList.remove('hidden');
        } else {
            survivalBadge.classList.add('hidden');
        }
    }

    if (badgeSpecial) {
        const hasRevenge = revenge && !revenge.classList.contains('hidden');
        if (hasRevenge || hasTycoonNotice || hasCraftRun) badgeSpecial.classList.remove('hidden');
        else badgeSpecial.classList.add('hidden');
    }

    const mission = document.getElementById('mission-badge');
    const title = document.getElementById('title-badge');
    const gift = document.getElementById('gift-badge');
    const badgeAchievement = document.getElementById('badge-achievement');
    if (badgeAchievement) {
        const hasMission = mission && !mission.classList.contains('hidden');
        const hasTitle = title && !title.classList.contains('hidden');
        const hasGift = gift && !gift.classList.contains('hidden');
        if (hasMission || hasTitle || hasGift) badgeAchievement.classList.remove('hidden');
        else badgeAchievement.classList.add('hidden');
    }

    if (typeof window !== 'undefined' && typeof window.StudyelEngine?.updateMiniView === 'function') {
        window.StudyelEngine.updateMiniView();
    }
}

export function switchSpecialTab(tabName = 'classic') {
    const isAdv = tabName === 'adventure';
    document.getElementById('special-tab-classic')?.classList.toggle('active', !isAdv);
    document.getElementById('special-tab-adventure')?.classList.toggle('active', isAdv);
    document.getElementById('special-pane-classic')?.classList.toggle('hidden', isAdv);
    document.getElementById('special-pane-adventure')?.classList.toggle('hidden', !isAdv);
    runtimeState.specialActiveTab = isAdv ? 'adventure' : 'classic';
}

export function openCategory(categoryId) {
    closeAllCategoryModals();
    runtimeState.currentCategory = categoryId;
    if (categoryId === 'special') {
        updateCategoryBadges();
        switchSpecialTab(runtimeState.specialActiveTab || 'classic');
    }
    document.getElementById('cat-' + categoryId + '-overlay')?.classList.remove('hidden');
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.syncModalGuides === 'function') {
        window.OnboardingEngine.syncModalGuides();
    }
}

export function closeCategory(categoryId) {
    runtimeState.currentCategory = null;
    document.getElementById('cat-' + categoryId + '-overlay')?.classList.add('hidden');
    updateTitleInfo();
}

export function closeAllCategoryModals() {
    ['main', 'special', 'gacha', 'achievement', 'guide', 'sync'].forEach(c => {
        document.getElementById(`cat-${c}-overlay`)?.classList.add('hidden');
    });
    ['pt-setup-overlay', 'td-setup-overlay', 'pk-setup-overlay', 'cs-setup-overlay'].forEach(id => {
        document.getElementById(id)?.classList.add('hidden');
    });
    if (typeof window !== 'undefined' && typeof window.AdventureTutorial?.closeAll === 'function') {
        window.AdventureTutorial.closeAll();
    }
}

export function hideCurrentCategoryOverlay() {
    if (runtimeState.currentCategory) {
        document.getElementById(`cat-${runtimeState.currentCategory}-overlay`)?.classList.add('hidden');
    }
}

export function returnToCurrentCategory() {
    if (runtimeState.currentCategory) {
        document.getElementById(`cat-${runtimeState.currentCategory}-overlay`)?.classList.remove('hidden');
    }
}

// ==========================================
// モード選択モーダル開閉制御
// ==========================================
export function openUnitSelection() { 
    closeAllCategoryModals();
    runtimeState.tempOaths = [];
    runtimeState.tempReliefs = [];
    const unitTitle = document.getElementById('unit-select-title'); 
    if(unitTitle) { unitTitle.innerText = "クエスト出発"; unitTitle.style.color = "#2c3e50"; } 
    
    // マイ学年が設定済みなら自動選択＆教科リスト即時展開、未設定時は未選択を維持
    const gSelect = document.getElementById('grade-select');
    const selectedGrade = populateGradeSelect(gSelect, '学年を選択');
    const sSelect = document.getElementById('subject-select');
    if (sSelect) {
        sSelect.innerHTML = '<option value="">教科を選択</option>';
        sSelect.value = "";
    }
    const uSelect = document.getElementById('unit-select');
    if (uSelect) {
        uSelect.innerHTML = '<option value="">単元を選択</option>';
        uSelect.value = "";
    }
    const hpSelect = document.getElementById('boss-hp-select');
    if (hpSelect) {
        hpSelect.value = "1000";
    }
    if (selectedGrade) {
        filterSubjects();
    }

    document.getElementById('unit-select-overlay')?.classList.remove('hidden'); 
}

export function closeUnitSelection() { 
    document.getElementById('unit-select-overlay')?.classList.add('hidden'); 
    returnToCurrentCategory();
}

export function openRandomMenu() { 
    closeAllCategoryModals();
    runtimeState.tempOaths = [];
    runtimeState.tempReliefs = [];
    populateGradeSelect(document.getElementById('random-grade-select'), '学年を選択...');
    const hpSelect = document.getElementById('random-boss-hp-select');
    if (hpSelect) hpSelect.value = "1000";

    document.getElementById('random-overlay')?.classList.remove('hidden'); 
}

export function closeRandomMenu() { 
    document.getElementById('random-overlay')?.classList.add('hidden'); 
    returnToCurrentCategory();
}

export function openTypingMenu() { 
    closeAllCategoryModals();
    runtimeState.tempOaths = [];
    runtimeState.tempReliefs = [];
    populateGradeSelect(document.getElementById('typing-grade-select'), '学年を選択...');
    const hpSelect = document.getElementById('typing-boss-hp-select');
    if (hpSelect) hpSelect.value = "1000";

    document.getElementById('typing-menu-overlay')?.classList.remove('hidden'); 
}

export function closeTypingMenu() { 
    document.getElementById('typing-menu-overlay')?.classList.add('hidden'); 
    returnToCurrentCategory();
}

export function openSurvivalMenu() { 
    closeAllCategoryModals();
    runtimeState.oathOrigin = 'normal';
    runtimeState.tempOaths = [];
    runtimeState.tempReliefs = [];
    populateGradeSelect(document.getElementById('survival-grade-select'), '学年を選択...');
    document.getElementById('survival-overlay')?.classList.remove('hidden'); 
}

export function closeSurvivalMenu() { 
    document.getElementById('survival-overlay')?.classList.add('hidden'); 
    returnToCurrentCategory();
}

export function openCalcMenu() { 
    closeAllCategoryModals();
    const typeSel = document.getElementById('calc-type-select');
    const modeSel = document.getElementById('calc-mode-select');
    const myGrade = (gameState.onboarding && typeof gameState.onboarding.myGrade === 'string') ? gameState.onboarding.myGrade : '';
    if (typeSel && !typeSel.value) {
        typeSel.value = (myGrade === '小1' || myGrade === '小2' || !myGrade) ? 'addition' : 'multiplication';
    }
    if (modeSel && !modeSel.value) {
        modeSel.value = '3min';
    }
    document.getElementById('calc-overlay')?.classList.remove('hidden'); 
}

export function closeCalcMenu() { 
    document.getElementById('calc-overlay')?.classList.add('hidden'); 
    returnToCurrentCategory();
}

export function openRogueMenu() { 
    closeAllCategoryModals();
    populateGradeSelect(document.getElementById('rogue-grade-select'), '学年を選択...');
    document.getElementById('rogue-menu-overlay')?.classList.remove('hidden'); 
}
export function closeRogueMenu() { 
    document.getElementById('rogue-menu-overlay')?.classList.add('hidden'); 
    returnToCurrentCategory();
}

export function openOathMenu() {
    runtimeState.tempOaths = [];
    document.querySelectorAll('.oath-option').forEach(el => el.classList.remove('selected'));
    
    const title = document.querySelector('#oath-overlay h2');
    const desc = document.querySelector('#oath-overlay p');
    const weakOption = document.getElementById('oath-weak');
    
    if (runtimeState.oathOrigin === 'survival') {
        if (title) title.innerText = "😈 特訓の誓約";
        if (desc) desc.innerHTML = 'より過酷な特訓に挑む。<br>（獲得特訓EXP <span style="color:#e67e22; font-weight:bold;">2倍/3倍</span>）';
        if (weakOption) weakOption.style.display = 'none';
    } else {
        if (title) title.innerText = "😈 誓約の儀";
        if (desc) desc.innerHTML = '自らにハンデを課し、高みを目指せ。<br>（報酬EXP <span style="color:#e67e22; font-weight:bold;">1.5〜2.0倍</span>）';
        if (weakOption) weakOption.style.display = 'flex';
    }
    
    document.getElementById('oath-overlay')?.classList.remove('hidden');
}

export function closeOathMenu() {
    runtimeState.tempOaths = [];
    document.getElementById('oath-overlay')?.classList.add('hidden');
    if (runtimeState.oathOrigin === 'survival') {
        document.getElementById('survival-overlay')?.classList.remove('hidden');
    } else if (runtimeState.oathOrigin === 'random') {
        document.getElementById('random-overlay')?.classList.remove('hidden');
    } else if (runtimeState.oathOrigin === 'typing') {
        document.getElementById('typing-menu-overlay')?.classList.remove('hidden');
    } else {
        document.getElementById('unit-select-overlay')?.classList.remove('hidden');
    }
}

export function openReliefMenu() {
    runtimeState.tempReliefs = [];
    document.querySelectorAll('#relief-overlay .oath-option').forEach(el => el.classList.remove('selected'));
    
    const title = document.getElementById('relief-title');
    const desc = document.getElementById('relief-desc');
    const powerOption = document.getElementById('relief-power');
    
    if (runtimeState.oathOrigin === 'survival') {
        if (title) title.innerText = "🕊️ 特訓の救済";
        if (desc) desc.innerHTML = '加護を受け、特訓を継続しやすくする。<br>（獲得特訓EXP <span class="text-red font-bold">×0.9 ～ ×0.5</span>）';
        if (powerOption) powerOption.style.display = 'none';
    } else {
        if (title) title.innerText = "🕊️ 救済の儀";
        if (desc) desc.innerHTML = '加護を受け、確実に試練を乗り越える。<br>（報酬EXP <span class="text-red font-bold">×0.9 ～ ×0.5</span>）';
        if (powerOption) powerOption.style.display = 'flex';
    }
    
    document.getElementById('relief-overlay')?.classList.remove('hidden');
}

export function closeReliefMenu() {
    runtimeState.tempReliefs = [];
    document.getElementById('relief-overlay')?.classList.add('hidden');
    if (runtimeState.oathOrigin === 'survival') {
        document.getElementById('survival-overlay')?.classList.remove('hidden');
    } else if (runtimeState.oathOrigin === 'random') {
        document.getElementById('random-overlay')?.classList.remove('hidden');
    } else if (runtimeState.oathOrigin === 'typing') {
        document.getElementById('typing-menu-overlay')?.classList.remove('hidden');
    } else {
        document.getElementById('unit-select-overlay')?.classList.remove('hidden');
    }
}

export function openSyncMenu() {
    closeAllCategoryModals();
    runtimeState.currentCategory = 'sync';
    
    // 【フェイルセーフ】ユーザーIDの確実な解決
    if (!runtimeState.currentUserId && typeof localStorage !== 'undefined') {
        const storedId = localStorage.getItem('sq_user_id');
        if (storedId) {
            runtimeState.currentUserId = storedId;
        } else {
            const newId = Math.random().toString(36).substring(2, 10);
            localStorage.setItem('sq_user_id', newId);
            runtimeState.currentUserId = newId;
        }
    }
    
    const validId = runtimeState.currentUserId || (typeof localStorage !== 'undefined' ? localStorage.getItem('sq_user_id') : '') || '--------';
    const idEl = document.getElementById('my-user-id');
    if (idEl) idEl.innerText = validId;

    if (cloudSync) {
        updateCloudSyncIndicator(cloudSync.status, cloudSync.getFormattedSyncTime());
    }
    document.getElementById('sync-overlay')?.classList.remove('hidden');
    if (cloudSync && cloudSync.pendingConflict) {
        setTimeout(() => { promptPendingSyncConflictIfReady(); }, 0);
    }
}
export function closeSyncMenu() {
    document.getElementById('sync-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

/**
 * IDカード右下の「かんたんID入力QR」をカメラで読み取って即復元
 */
export function openTransferQrScanner() {
    if (typeof window === 'undefined' || typeof window.openQrScanner !== 'function') {
        showAlert('QRスキャナーが利用できません。IDを入力して読み込んでください。');
        return;
    }
    window.openQrScanner({
        title: '📷 IDカードのQR読み取り',
        subtitle: '保存したIDカードのQRコードをカメラにかざしてください',
        onScanned: async (rawText) => {
            const parsed = parseTransferQrPayload(rawText);
            if (!parsed) {
                await showAlert('⚠️ 引き継ぎ用のIDカードQRコードではありません。\n「QR付きIDカード」のQRコードをかざしてください。');
                return;
            }
            const idInput = document.getElementById('input-sync-id');
            if (idInput) idInput.value = parsed.userId;
            await downloadData({
                userId: parsed.userId
            });
        }
    });
}

/**
 * クラウド同期インジケーターのUI表示更新
 * @param {'synced'|'saving'|'retrying'|'conflict'|'error'|'idle'} status
 * @param {string} timeStr - 例: '14:30'
 */
export function updateCloudSyncIndicator(status, timeStr) {
    const titleInd = document.getElementById('cloud-sync-indicator');
    const modalInd = document.getElementById('sync-modal-status');

    let text = '';
    let badgeClass = '';

    switch(status) {
        case 'synced':
            text = `☁️ 同期完了 ${timeStr || ''}`;
            badgeClass = 'sync-badge-synced';
            break;
        case 'saving':
            text = `🔄 クラウド保存中...`;
            badgeClass = 'sync-badge-saving';
            break;
        case 'retrying':
            text = `⏳ 保存待機中`;
            badgeClass = 'sync-badge-retrying';
            break;
        case 'conflict':
            text = `⚠️ 別端末で更新あり（タップで確認）`;
            badgeClass = 'sync-badge-conflict';
            break;
        case 'error':
            text = `⚠️ 未同期 (次回自動送信)`;
            badgeClass = 'sync-badge-error';
            break;
        default:
            text = `☁️ 自動保存: 有効`;
            badgeClass = 'sync-badge-idle';
            break;
    }

    if (titleInd) {
        titleInd.className = `cloud-sync-indicator ${badgeClass}`;
        titleInd.innerText = text;
        titleInd.title = status === 'conflict'
            ? '他端末での保存データがあります（タップしてデータ管理から確認・上書き可能）'
            : `クラウド同期状態: ${text}（リザルト確定時・画面離脱時に自動バックアップ）`;
    }

    if (modalInd) {
        modalInd.className = `sync-modal-status ${badgeClass}`;
        modalInd.innerText = text;
    }

    if (status === 'conflict' && cloudSync && cloudSync.pendingConflict) {
        setTimeout(() => { promptPendingSyncConflictIfReady(); }, 0);
    }
}

/**
 * HTML5 Canvasを用いたQR付きIDカード画像の動的生成・自動保存
 */
export async function generateAndDownloadIdCard() {
    const userId = String(runtimeState?.currentUserId || (typeof localStorage !== 'undefined' ? localStorage.getItem('sq_user_id') : '') || '--------').trim();
    if (!userId || userId === '--------') {
        showAlert("⚠️ ユーザーIDが見つかりません。ゲームを一度プレイしてからお試しください。");
        return;
    }

    const canvas = document.createElement('canvas');
    const width = 640;
    const height = 420;
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(2, 2);

    // 1. 背景グラデーション (RPG風ディープブルー)
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#0a1426');
    bgGrad.addColorStop(0.4, '#101d36');
    bgGrad.addColorStop(1, '#050a12');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 装飾背景ライン (幾何学模様)
    ctx.strokeStyle = 'rgba(52, 152, 219, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
    }
    for (let y = 0; y <= height; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
    }

    // 2. 外枠ゴールドダブルボーダー
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, width - 24, height - 24);

    ctx.strokeStyle = 'rgba(241, 196, 15, 0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(16, 16, width - 32, height - 32);

    // コーナー装飾四角形
    const cornerSize = 14;
    const corners = [
        [12, 12], [width - 12 - cornerSize, 12],
        [12, height - 12 - cornerSize], [width - 12 - cornerSize, height - 12 - cornerSize]
    ];
    ctx.fillStyle = '#f1c40f';
    corners.forEach(([cx, cy]) => {
        ctx.fillRect(cx, cy, cornerSize, cornerSize);
    });

    // 3. ヘッダー部
    ctx.textAlign = 'center';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = '#f1c40f';
    ctx.fillText('⚔️ STUDY QUEST RPG ⚔️', width / 2, 40);

    ctx.font = 'bold 21px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('引き継ぎIDカード (Data Transfer ID)', width / 2, 66);

    // 4. ID表示ボックス
    const boxX = 52;
    const boxY = 84;
    const boxW = width - 104;
    const boxH = 74;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = '#f1c40f';
    ctx.lineWidth = 2;
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    ctx.textAlign = 'center';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#bdc3c7';
    ctx.fillText('▼ あなたの固有引き継ぎID ▼', width / 2, boxY + 21);

    ctx.font = 'bold 34px "BIZ UDPGothic", "Courier New", monospace, sans-serif';
    ctx.fillStyle = '#2ecc71';
    ctx.fillText(userId, width / 2, boxY + 56);

    // ▼ アバター顔グラフィックの非同期合成描画 ▼
    const avSvg = generateAvatarSvg(gameState.avatar, 62);
    if (avSvg) {
        await new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                ctx.drawImage(img, boxX + boxW - 72, boxY + 6, 62, 62);
                resolve();
            };
            img.onerror = () => resolve();
            img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(avSvg);
        });
    }

    // 5. ステータス情報部（所持XP & 発行日時）
    const now = new Date();
    const dateStr = `${now.getFullYear()}/${('0' + (now.getMonth() + 1)).slice(-2)}/${('0' + now.getDate()).slice(-2)} ${('0' + now.getHours()).slice(-2)}:${('0' + now.getMinutes()).slice(-2)}`;
    const xpStr = (Number(gameState.xp) || 0).toLocaleString() + ' XP';

    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f39c12';
    ctx.fillText(`💎 所持XP: ${xpStr}`, boxX + 8, boxY + boxH + 26);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#95a5a6';
    ctx.fillText(`📅 発行日: ${dateStr}`, boxX + boxW - 8, boxY + boxH + 26);

    // 6. 復旧手順ボックス（左側）＋ かんたんID入力QR（右側・完全ローカル描画）
    const guideY = boxY + boxH + 40;
    const guideH = 140;
    const qrAreaSize = 132;
    const guideW = boxW - qrAreaSize - 14;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(boxX, guideY, guideW, guideH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(boxX, guideY, guideW, guideH);

    ctx.textAlign = 'left';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('【データ引き継ぎ手順（ID入力 / QR読取）】', boxX + 12, guideY + 24);

    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#ecf0f1';
    ctx.fillText('① タイトル画面で「☁️ データ管理」を開く', boxX + 14, guideY + 50);
    ctx.fillText('② 右のQRを撮影、または上のIDを入力する', boxX + 14, guideY + 74);
    ctx.fillText('③ 「📥 データをダウンロード」を押せば復元完了！', boxX + 14, guideY + 98);

    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('※IDやQRは他の人に見せず大切に保管してね', boxX + 14, guideY + 124);

    // 右側: 完全ローカル生成 かんたんID入力QRコード（sq_id:<userId>）
    const qrX = boxX + guideW + 14;
    const qrY = guideY + 4;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qrX, qrY, qrAreaSize, qrAreaSize);
    ctx.strokeStyle = '#f1c40f';
    ctx.lineWidth = 2;
    ctx.strokeRect(qrX, qrY, qrAreaSize, qrAreaSize);

    const transferStr = `sq_id:${userId}`;
    const qrMatrix = encodeQrMatrix(transferStr, { ecc: 'M' });
    if (qrMatrix && qrMatrix.size > 0) {
        const marginPx = 8;
        const innerSize = qrAreaSize - marginPx * 2;
        const cellSize = innerSize / qrMatrix.size;
        ctx.fillStyle = '#0f172a';
        for (let r = 0; r < qrMatrix.size; r++) {
            for (let c = 0; c < qrMatrix.size; c++) {
                if (qrMatrix.modules[r][c] === 1) {
                    ctx.fillRect(
                        qrX + marginPx + c * cellSize,
                        qrY + marginPx + r * cellSize,
                        Math.ceil(cellSize),
                        Math.ceil(cellSize)
                    );
                }
            }
        }
    }

    // 7. 最下部注記
    ctx.textAlign = 'center';
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('※端末故障・機種変更時の復元に必要です。他人に公開せず端末の写真フォルダに大切に保管してください。', width / 2, height - 20);

    // ダウンロードトリガー
    try {
        const dataUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `STUDY_QUEST_ID_${userId}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        showAlert(`📷 QR付きIDカードを保存しました！\n\nファイル名: STUDY_QUEST_ID_${userId}.png\n※ID入力またはカメラでQRを読み取るだけで別端末へ引き継げます。他人に公開せず大切に保管してください。`);
    } catch (e) {
        console.error('[SQ-IDCard] 画像保存エラー:', e);
        showAlert("画像の保存に失敗しました。画面のスクリーンショットを撮影してIDを保管してください。");
    }
}

// グローバル公開は js/main.js で一元バインド (REQ-REF03)


export function openVersionHistory() { 
    closeAllCategoryModals();
    document.getElementById('version-overlay')?.classList.remove('hidden'); 
    renderQuestionCacheStatus();
    const curG = document.getElementById('grade-select')?.value;
    const btnSync = document.getElementById('btn-manual-sync');
    if (btnSync) {
        btnSync.innerHTML = curG ? `🔄 選択中【${curG}】のみ強制同期` : '🔄 選択学年のみ強制同期';
    }
}
export function closeVersionHistory() { 
    document.getElementById('version-overlay')?.classList.add('hidden'); 
    returnToCurrentCategory();
}

// ==========================================
// ギフトシステム
// ==========================================
export function openGiftMenu() { 
    closeAllCategoryModals();
    document.getElementById('gift-overlay')?.classList.remove('hidden'); 
    renderGiftList(); 
}
export function closeGiftMenu() { 
    document.getElementById('gift-overlay')?.classList.add('hidden'); 
    returnToCurrentCategory();
}

export function renderGiftList() {
    const list = document.getElementById('gift-list');
    const receiveAllBtn = document.getElementById('btn-receive-all-gifts');
    if (!list) return;
    list.innerHTML = '';
    
    let gifts = rawData.gifts || [];
    let unclaimed = gifts.filter(g => g.id && !gameState.claimedGifts.includes(g.id));
    
    if (receiveAllBtn) {
        if (unclaimed.length > 0) {
            receiveAllBtn.disabled = false;
            receiveAllBtn.style.opacity = '1';
            receiveAllBtn.style.cursor = 'pointer';
        } else {
            receiveAllBtn.disabled = true;
            receiveAllBtn.style.opacity = '0.5';
            receiveAllBtn.style.cursor = 'not-allowed';
        }
    }
    
    if (unclaimed.length === 0) {
        list.innerHTML = '<div style="text-align:center; color:#7f8c8d; padding:20px;">受け取れるギフトはありません</div>';
        return;
    }
    
    unclaimed.forEach(g => {
        list.innerHTML += `
            <div class="gift-item">
                <div class="gift-header">
                    <span class="gift-title">${g.title || 'プレゼント'}</span>
                    <span class="gift-exp">+${g.exp || 0} XP</span>
                </div>
                <div class="gift-msg">${g.message || ''}</div>
            </div>
        `;
    });
}

export function receiveAllGifts() {
    let gifts = rawData.gifts || [];
    let unclaimed = gifts.filter(g => g.id && !gameState.claimedGifts.includes(g.id));
    if (unclaimed.length === 0) return showAlert("受け取れるギフトがありません。");
    
    let totalExp = 0;
    unclaimed.forEach(g => {
        gameState.claimedGifts.push(g.id);
        totalExp += Number(g.exp || 0);
    });
    
    gameState.xp += totalExp;
    saveGame();
    playSE('win');
    renderGiftList();
    updateTitleInfo();
    checkAdminGifts();
    showAlert(`合計 ${totalExp} XP のギフトを受け取りました！`);
}

export function checkAdminGifts() {
    let gifts = rawData.gifts || [];
    let unclaimed = gifts.filter(g => g.id && !gameState.claimedGifts.includes(g.id));
    let count = unclaimed.length;
    const badge = document.getElementById('gift-badge');
    const giftBtn = document.getElementById('btn-gift');
    const receiveAllBtn = document.getElementById('btn-receive-all-gifts');
    
    if (badge) {
        if (count > 0) {
            badge.innerText = count;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    }
    
    if (giftBtn) {
        if (count > 0) {
            giftBtn.style.opacity = '1';
        } else {
            giftBtn.style.opacity = '0.7';
        }
    }
    
    updateCategoryBadges();
}

// ==========================================
// ギフトコードシステム（8文字コード照合・報酬付与）
// ==========================================
let isSubmittingGiftCode = false;

// escapeGiftHtml は js/core/dom-utils.js の escapeHtml を共通インポート済

function setGiftCodeFeedback(type, message) {
    const el = document.getElementById('gift-code-feedback');
    if (!el) return;
    if (!type || !message) {
        el.className = 'gift-code-feedback hidden';
        el.textContent = '';
        return;
    }
    el.className = `gift-code-feedback ${type === 'error' ? 'is-error' : 'is-success'}`;
    el.textContent = message;
}

function updateGiftCodeInputUI(codeVal) {
    const inputEl = document.getElementById('gift-code-input');
    const countEl = document.getElementById('gift-code-char-count');
    const len = (codeVal || '').length;
    const ready = len === 8;

    if (inputEl) {
        inputEl.classList.toggle('is-ready', ready);
    }
    if (countEl) {
        countEl.textContent = ready ? '✓ 8 / 8 文字' : `${len} / 8 文字`;
        countEl.classList.toggle('is-ready', ready);
    }
}

export function openGiftCodeMenu() {
    closeAllCategoryModals();
    const overlay = document.getElementById('gift-code-overlay');
    const inputEl = document.getElementById('gift-code-input');
    const resultCard = document.getElementById('gift-code-result-card');
    const submitBtn = document.getElementById('btn-submit-gift-code');

    if (inputEl) {
        inputEl.value = '';
        inputEl.disabled = false;
    }
    updateGiftCodeInputUI('');
    setGiftCodeFeedback(null, '');
    if (resultCard) {
        resultCard.classList.add('hidden');
        resultCard.innerHTML = '';
    }
    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerText = '🎁 コードを送信して受け取る';
    }

    overlay?.classList.remove('hidden');
    setTimeout(() => {
        inputEl?.focus();
    }, 60);
}

export function closeGiftCodeMenu() {
    document.getElementById('gift-code-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
    updateTitleInfo();
}

export function handleGiftCodeInput(inputEl, evt) {
    if (!inputEl) return;
    if (evt && evt.isComposing) return;

    const cleaned = normalizeGiftCode(inputEl.value).replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (inputEl.value !== cleaned) {
        inputEl.value = cleaned;
    }
    updateGiftCodeInputUI(cleaned);
    setGiftCodeFeedback(null, '');
}

/**
 * サーバー照合済みギフトコード報酬を gameState に反映し、表示用HTMLを生成
 */
export function applyGiftCodeReward(reward) {
    const rType = String(reward.rewardType || 'EXP').toUpperCase();
    const rId = String(reward.rewardId || '').trim();
    const amount = Math.max(0, Math.floor(Number(reward.amount) || 0));
    const bonusExp = Math.max(0, Math.floor(Number(reward.bonusExp) || 0));

    let visualHtml = '';
    let bonusBadgeHtml = '';

    if (rType === 'EXP') {
        const totalExp = amount + bonusExp;
        gameState.xp = (Number(gameState.xp) || 0) + totalExp;
        visualHtml = `
            <div class="gift-code-reward-icon">✨</div>
            <div class="gift-code-reward-main">+${totalExp.toLocaleString()} XP</div>
        `;
    } else if (rType === 'CHARA') {
        const qty = Math.max(1, amount || 1);
        const charaObj = (rawData.characterMap && rawData.characterMap[rId])
            || (rawData.characters || []).find(c => String(c.id) === rId);
        const targetId = charaObj ? String(charaObj.id) : rId;
        const rarity = charaObj ? charaObj.rarity : '';
        const displayRarity = rarity || 'NEW';
        const charaName = charaObj ? charaObj.name : `キャラクター (ID: ${rId})`;

        if (!gameState.charaInventory) gameState.charaInventory = {};
        if (!gameState.charaInventory[targetId]) {
            gameState.charaInventory[targetId] = {
                level: 1,
                count: qty,
                exp: 0,
                ...(rarity ? { currentRarity: rarity } : {}),
                heldItem: null
            };
        } else {
            if (typeof gameState.charaInventory[targetId].level !== 'number' || gameState.charaInventory[targetId].level < 1) {
                gameState.charaInventory[targetId].level = 1;
            }
            if (rarity) {
                const masterIdx = RARITY_ORDER.indexOf(rarity);
                const curIdx = gameState.charaInventory[targetId].currentRarity
                    ? RARITY_ORDER.indexOf(gameState.charaInventory[targetId].currentRarity)
                    : -1;
                if (masterIdx >= 0 && curIdx < masterIdx) {
                    gameState.charaInventory[targetId].currentRarity = rarity;
                }
            }
            gameState.charaInventory[targetId].count = (Number(gameState.charaInventory[targetId].count) || 0) + qty;
        }

        const imgHtml = charaObj && charaObj.imageUrl
            ? renderSafeImg(charaObj.imageUrl, '🐾', 'gift-code-reward-img', '', { variant: 'full', eager: true })
            : '<div class="gift-code-reward-icon">🐾</div>';

        visualHtml = `
            ${imgHtml}
            <div class="gift-code-reward-main">[${escapeGiftHtml(displayRarity)}] ${escapeGiftHtml(charaName)} ×${qty}</div>
        `;

        if (bonusExp > 0) {
            gameState.xp = (Number(gameState.xp) || 0) + bonusExp;
            bonusBadgeHtml = `<div class="gift-code-reward-bonus">ボーナス +${bonusExp.toLocaleString()} XP</div>`;
        }
    } else if (rType === 'HELD_ITEM') {
        const qty = Math.max(1, amount || 1);
        const heldObj = (rawData.heldItems || []).find(h => String(h.id) === rId);
        const targetId = heldObj ? String(heldObj.id) : rId;
        const rarity = heldObj ? heldObj.rarity : 'NEW';
        const itemName = heldObj ? heldObj.name : `持ち物 (ID: ${rId})`;

        if (!gameState.heldItemInventory) gameState.heldItemInventory = {};
        if (!gameState.heldItemInventory[targetId]) {
            gameState.heldItemInventory[targetId] = { count: qty };
        } else {
            gameState.heldItemInventory[targetId].count = (Number(gameState.heldItemInventory[targetId].count) || 0) + qty;
        }

        const imgHtml = heldObj && heldObj.imageUrl
            ? renderSafeImg(heldObj.imageUrl, '🧰', 'gift-code-reward-img', '', { variant: 'full', eager: true })
            : '<div class="gift-code-reward-icon">🧰</div>';

        visualHtml = `
            ${imgHtml}
            <div class="gift-code-reward-main">[${escapeGiftHtml(rarity)}] ${escapeGiftHtml(itemName)} ×${qty}</div>
        `;

        if (bonusExp > 0) {
            gameState.xp = (Number(gameState.xp) || 0) + bonusExp;
            bonusBadgeHtml = `<div class="gift-code-reward-bonus">ボーナス +${bonusExp.toLocaleString()} XP</div>`;
        }
    } else if (rType === 'ITEM') {
        const qty = Math.max(1, amount || 1);
        const itemDict = {
            xpBookSmall: { name: '小の書（経験の書・小）', icon: '📗' },
            xpBookMedium: { name: '中の書（経験の書・中）', icon: '📕' },
            xpBookLarge: { name: '大の書（経験の書・大）', icon: '📘' },
            xpBookExtraLarge: { name: '特大の書（経験の書・特大）', icon: '📚' },
            redPages: { name: '赤いページ', icon: '📕' },
            bluePages: { name: '青いページ', icon: '📘' }
        };
        const meta = itemDict[rId] || { name: rId, icon: '🎁' };

        if (!gameState.inventory) {
            gameState.inventory = { redPages: 0, bluePages: 0, xpBookSmall: 0, xpBookMedium: 0, xpBookLarge: 0, xpBookExtraLarge: 0 };
        }
        gameState.inventory[rId] = (Number(gameState.inventory[rId]) || 0) + qty;

        visualHtml = `
            <div class="gift-code-reward-icon">${meta.icon}</div>
            <div class="gift-code-reward-main">${escapeGiftHtml(meta.name)} ×${qty}</div>
        `;

        if (bonusExp > 0) {
            gameState.xp = (Number(gameState.xp) || 0) + bonusExp;
            bonusBadgeHtml = `<div class="gift-code-reward-bonus">ボーナス +${bonusExp.toLocaleString()} XP</div>`;
        }
    } else if (rType === 'AVATAR') {
        if (!Array.isArray(gameState.unlockedAvatars)) gameState.unlockedAvatars = [];
        const keys = rId.split(',').map(s => s.trim()).filter(Boolean);
        const targetKeys = keys.length > 0 ? keys : (rId ? [rId] : []);
        const previewAvatar = {
            base: 0, skinColor: '#fcd34d', eyes: 0, mouth: 0, hair: 0, hairColor: '#1e293b', outfit: 0, accessory: 0, shoes: 0
        };
        const labels = [];

        targetKeys.forEach(partKey => {
            const alreadyOwned = gameState.unlockedAvatars.includes(partKey);
            if (!alreadyOwned) {
                gameState.unlockedAvatars.push(partKey);
            }
            const avDef = AVATAR_PARTS_CATALOG.find(x => x.key === partKey)
                || ((typeof window !== 'undefined' && Array.isArray(window.AVATAR_SHOP_ITEMS))
                    ? window.AVATAR_SHOP_ITEMS.find(x => x.key === partKey)
                    : null);
            if (avDef) {
                if (avDef.category === 'skinColor') {
                    previewAvatar.skinColor = AVATAR_PARTS_DEF.skinColors[avDef.index] || previewAvatar.skinColor;
                } else if (avDef.category === 'hairColor') {
                    previewAvatar.hairColor = AVATAR_PARTS_DEF.hairColors[avDef.index] || previewAvatar.hairColor;
                    previewAvatar.hair = 1;
                } else {
                    previewAvatar[avDef.category] = avDef.index;
                    if (avDef.category === 'base' && avDef.index >= 7) previewAvatar.hair = 9;
                }
            }
            const avName = avDef ? avDef.name : `アバターパーツ (${partKey})`;
            labels.push(`${avName}${alreadyOwned ? '（所持済）' : ' 解放！'}`);
        });

        const svgHtml = generateAvatarSvg(previewAvatar, 84);
        visualHtml = `
            <div class="gift-code-avatar-preview">${svgHtml}</div>
            <div class="gift-code-reward-main">${labels.map(escapeGiftHtml).join('<br>')}</div>
        `;

        if (bonusExp > 0) {
            gameState.xp = (Number(gameState.xp) || 0) + bonusExp;
            bonusBadgeHtml = `<div class="gift-code-reward-bonus">ボーナス +${bonusExp.toLocaleString()} XP</div>`;
        }
    } else if (rType === 'THEME' || rType === 'BG' || rType === 'BACKGROUND') {
        if (!Array.isArray(gameState.unlockedThemes)) gameState.unlockedThemes = [];
        const ids = rId.split(',').map(s => s.trim()).filter(Boolean);
        const targetIds = ids.length > 0 ? ids : (rId ? [rId] : []);
        const labels = [];
        let firstThemeDef = null;

        targetIds.forEach(themeKey => {
            const themeDef = getThemeDef(themeKey);
            const alreadyOwned = isThemeUnlocked(themeKey, gameState.unlockedThemes);
            if (themeDef && themeDef.saleType !== 'free' && !alreadyOwned) {
                gameState.unlockedThemes.push(themeDef.id);
            } else if (!themeDef && themeKey && !gameState.unlockedThemes.includes(themeKey)) {
                gameState.unlockedThemes.push(themeKey);
            }
            if (!firstThemeDef && themeDef) firstThemeDef = themeDef;
            const tName = themeDef ? themeDef.name : `背景テーマ (${themeKey})`;
            labels.push(`${tName}${alreadyOwned ? '（所持済）' : ' 解放！'}`);
        });

        const previewHtml = firstThemeDef
            ? `<div class="gift-code-theme-preview">${buildThemePreviewHtml(firstThemeDef)}</div>`
            : '<div class="gift-code-reward-icon">🖼️</div>';
        const applyBtnHtml = firstThemeDef
            ? `<button type="button" class="menu-btn btn-blue mt-10" style="width:auto; padding:6px 14px; font-size:0.8em;" onclick="selectTheme('${escapeGiftHtml(firstThemeDef.id)}')">🎨 今すぐこの背景にする</button>`
            : '';

        visualHtml = `
            ${previewHtml}
            <div class="gift-code-reward-main">${labels.map(escapeGiftHtml).join('<br>')}</div>
            ${applyBtnHtml}
        `;

        if (bonusExp > 0) {
            gameState.xp = (Number(gameState.xp) || 0) + bonusExp;
            bonusBadgeHtml = `<div class="gift-code-reward-bonus">ボーナス +${bonusExp.toLocaleString()} XP</div>`;
        }
    }

    return `
        <div class="gift-code-result-title">🎉 ${escapeGiftHtml(reward.title || 'スペシャルギフト')}</div>
        ${reward.message ? `<div class="gift-code-result-msg">${escapeGiftHtml(reward.message)}</div>` : ''}
        <div class="gift-code-reward-box">
            ${visualHtml}
            ${bonusBadgeHtml}
        </div>
    `;
}

export async function submitGiftCode() {
    if (isSubmittingGiftCode) return;

    const inputEl = document.getElementById('gift-code-input');
    const submitBtn = document.getElementById('btn-submit-gift-code');
    const resultCard = document.getElementById('gift-code-result-card');
    if (!inputEl) return;

    const code = normalizeGiftCode(inputEl.value).replace(/\s+/g, '');
    inputEl.value = code.slice(0, 8);
    updateGiftCodeInputUI(inputEl.value);

    if (!code) {
        playSE('miss');
        setGiftCodeFeedback('error', '⚠️ ギフトコードを入力してください。');
        return;
    }
    if (!/^[A-Z0-9]{8}$/.test(code)) {
        playSE('miss');
        setGiftCodeFeedback('error', '⚠️ ギフトコードは半角英数字8文字で入力してください。');
        return;
    }

    if (!Array.isArray(gameState.claimedGiftCodes)) {
        gameState.claimedGiftCodes = [];
    }
    if (gameState.claimedGiftCodes.includes(code)) {
        playSE('miss');
        setGiftCodeFeedback('error', '⚠️ このギフトコードはすでに受け取り済みです。');
        return;
    }

    isSubmittingGiftCode = true;
    setGiftCodeFeedback(null, '');
    if (resultCard) {
        resultCard.classList.add('hidden');
        resultCard.innerHTML = '';
    }
    if (inputEl) inputEl.disabled = true;
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = '🔄 コードを照合中...';
    }

    try {
        const res = await redeemGiftCodeApi(code);

        if (!res || res.status !== 'success' || !res.reward) {
            if (res && res.errorCode === 'ALREADY_CLAIMED' && !gameState.claimedGiftCodes.includes(code)) {
                gameState.claimedGiftCodes.push(code);
                saveGame();
            }
            playSE('miss');
            setGiftCodeFeedback('error', `⚠️ ${(res && res.message) ? res.message : 'ギフトコードの照合に失敗しました。'}`);
            return;
        }

        // 未同期の最新キャラ／持ち物IDを受け取った場合、報酬描画前にGASから最新マスターを1回自動再取得
        const rewardType = String(res.reward.rewardType || '').toUpperCase();
        const rewardId = String(res.reward.rewardId || '').trim();
        if (rewardId && (rewardType === 'CHARA' || rewardType === 'HELD_ITEM')) {
            const isKnown = rewardType === 'CHARA'
                ? Boolean((rawData.characterMap && rawData.characterMap[rewardId]) || (rawData.characters || []).some(c => String(c.id) === rewardId))
                : (rawData.heldItems || []).some(h => String(h.id) === rewardId);
            if (!isKnown) {
                if (submitBtn) submitBtn.innerText = '🔄 最新キャラデータを同期中...';
                await refreshMasterFromGas({ force: true, timeoutMs: 12000, reason: 'gift_code_unknown_id' }).catch(() => {});
            }
        }

        // 受取済みリストへ登録 ＆ 報酬付与
        if (!gameState.claimedGiftCodes.includes(code)) {
            gameState.claimedGiftCodes.push(code);
        }
        const cardHtml = applyGiftCodeReward(res.reward);

        saveGame();
        cloudSync.requestSync();
        playSE('win');

        updateTitleInfo();
        if (typeof window !== 'undefined') {
            if (typeof window.updateAllXpDisplays === 'function') window.updateAllXpDisplays();
            if (typeof window.checkTitles === 'function') window.checkTitles();
            if (typeof window.renderZukan === 'function') window.renderZukan();
            if (typeof window.renderHeldItemZukan === 'function') window.renderHeldItemZukan();
        }

        inputEl.value = '';
        updateGiftCodeInputUI('');
        setGiftCodeFeedback('success', '✅ ギフトを受け取りました！');
        if (resultCard) {
            resultCard.innerHTML = cardHtml;
            resultCard.classList.remove('hidden');
        }
    } finally {
        isSubmittingGiftCode = false;
        if (inputEl) inputEl.disabled = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = '🎁 コードを送信して受け取る';
        }
    }
}

// ==========================================
// 成績表・学力レポート
// ==========================================
export function openRecord() { 
    closeAllCategoryModals();
    document.getElementById('record-overlay')?.classList.remove('hidden'); 
    renderRecord(); 
}
export function closeRecord() { 
    document.getElementById('record-overlay')?.classList.add('hidden'); 
    returnToCurrentCategory();
}

export function renderRecord() {
    const summaryBox = document.getElementById('record-summary');
    const tbody = document.getElementById('grade-tbody');
    if (!tbody) return;
    
    tbody.innerHTML = '';
    const statsObj = gameState.subjectStats || {};
    const subjects = Object.keys(statsObj).sort();
    
    let grandTotal = 0;
    let grandCorrect = 0;
    
    if (subjects.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" class="p-10 text-gray">データがありません。<br>クエストをプレイしてください。</td></tr>';
        drawRadarChart([], []);
    } else {
        const labels = [];
        const dataPoints = [];
        subjects.forEach(subj => {
            const d = statsObj[subj] || { correct: 0, total: 0 };
            const total = Number(d.total) || 0;
            const correct = Number(d.correct) || 0;
            grandTotal += total;
            grandCorrect += correct;
            const rate = total > 0 ? (correct / total * 100) : 0;
            
            let rank = 'G';
            if (rate >= 90) rank = 'S';
            else if (rate >= 80) rank = 'A';
            else if (rate >= 70) rank = 'B';
            else if (rate >= 60) rank = 'C';
            else if (rate >= 50) rank = 'D';
            else if (rate >= 40) rank = 'E';
            else if (rate >= 20) rank = 'F';
            
            labels.push(subj);
            dataPoints.push(rate);
            tbody.innerHTML += `<tr><td class="font-bold">${subj}</td><td>${rate.toFixed(1)}% <span class="record-sub-stat">(${correct}/${total})</span></td><td class="rank-${rank}">${rank}</td></tr>`;
        });
        drawRadarChart(labels, dataPoints);
    }
    
    if (summaryBox) {
        const grandRate = grandTotal > 0 ? (grandCorrect / grandTotal * 100) : 0;
        let grandRank = 'G';
        if (grandRate >= 90) grandRank = 'S';
        else if (grandRate >= 80) grandRank = 'A';
        else if (grandRate >= 70) grandRank = 'B';
        else if (grandRate >= 60) grandRank = 'C';
        else if (grandRate >= 50) grandRank = 'D';
        else if (grandRate >= 40) grandRank = 'E';
        else if (grandRate >= 20) grandRank = 'F';
        
        summaryBox.innerHTML = `
            <div class="record-summary-row">
                <div class="record-summary-card">
                    <div class="record-summary-label">総合正答率</div>
                    <div class="record-summary-val text-purple">${grandRate.toFixed(1)}% <span class="rank-${grandRank} text-lg">(${grandRank})</span></div>
                </div>
                <div class="record-summary-card">
                    <div class="record-summary-label">総解答数</div>
                    <div class="record-summary-val text-dark">${grandCorrect} / ${grandTotal}</div>
                </div>
            </div>
        `;
    }
    
    const recordList = document.getElementById('calc-record-list');
    if (!recordList) return;
    recordList.innerHTML = '';
    
    const calcObj = gameState.calcRecords || {};
    const keys = Object.keys(calcObj);
    if (keys.length === 0) {
        recordList.innerHTML = '<div class="text-gray p-5">計算クエストの記録はありません。</div>';
        return;
    }
    
    keys.forEach(key => {
        const parts = key.split('_');
        const mode = parts.pop();
        const type = parts.join('_');
        const title = {
            addition: 'たし算',
            subtraction: 'ひき算',
            multiplication: 'かけ算',
            division: '割り算(あまりなし)',
            division_remainder: '割り算(あまりあり)',
            random: 'ランダム'
        }[type] || type;
        const modeLabel = mode === '100q' ? '100問' : '3分';
        const list = calcObj[key];
        if (!Array.isArray(list) || list.length === 0) return;
        
        let html = `<div class="calc-record-group"><div class="calc-record-title">⚡ ${title} / ${modeLabel}</div>`;
        list.forEach((item, index) => {
            const timeNum = Number(item.time) || 0;
            const correctNum = Number(item.correct) || 0;
            const dateStr = item.date ? `<span class="calc-record-date">${item.date}</span>` : '';
            html += `<div class="calc-record-item"><span class="calc-record-rank">${index + 1}.</span> <span>${correctNum}正解 / ${timeNum.toFixed(1)}秒</span> ${dateStr}</div>`;
        });
        html += '</div>';
        recordList.innerHTML += html;
    });
}

export function addCalcRecord(entry) {
    const key = `${playData.calcType}_${playData.calcMode}`;
    if (!gameState.calcRecords) gameState.calcRecords = {}; 
    if (!gameState.calcRecords[key]) gameState.calcRecords[key] = [];
    gameState.calcRecords[key].push(entry); 
    gameState.calcRecords[key].sort((a,b) => { 
        if (a.correct !== b.correct) return b.correct - a.correct; 
        return a.time - b.time; 
    });
    gameState.calcRecords[key] = gameState.calcRecords[key].slice(0, 10);
    saveGame();
}

// ==========================================
// 汎用アプリモーダルダイアログ（FIFOキュー＆キーボード対応）
// ==========================================
const _appModalQueue = [];
let _appModalActive = false;
let _appModalKeyListenerBound = false;
let _appModalCurrentType = 'alert';

function ensureAppModalKeyListener() {
    if (_appModalKeyListenerBound || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    _appModalKeyListenerBound = true;
    document.addEventListener('keydown', (e) => {
        if (!_appModalActive || e.isComposing) return;
        const overlay = document.getElementById('app-modal-overlay');
        if (!overlay || overlay.classList.contains('hidden')) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            document.getElementById('app-modal-ok')?.onclick?.();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            if (_appModalCurrentType === 'confirm') {
                document.getElementById('app-modal-cancel')?.onclick?.();
            } else {
                document.getElementById('app-modal-ok')?.onclick?.();
            }
        }
    });
}

function showNextAppModal() {
    if (_appModalActive || _appModalQueue.length === 0) return;
    const item = _appModalQueue.shift();
    const overlay = document.getElementById('app-modal-overlay');
    const msgBox = document.getElementById('app-modal-message');
    const okBtn = document.getElementById('app-modal-ok');
    const cancelBtn = document.getElementById('app-modal-cancel');

    if (!overlay || !msgBox || !okBtn || !cancelBtn) {
        if (item.type === 'confirm') item.resolve(typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(item.message) : true);
        else {
            if (typeof window !== 'undefined' && typeof window.alert === 'function') window.alert(item.message);
            item.resolve(true);
        }
        showNextAppModal();
        return;
    }

    ensureAppModalKeyListener();
    _appModalActive = true;
    _appModalCurrentType = item.type;
    msgBox.innerText = String(item.message ?? '');
    if (item.type === 'alert') {
        cancelBtn.style.display = 'none';
        okBtn.style.width = '100%';
        okBtn.innerText = 'OK';
    } else {
        cancelBtn.style.display = 'block';
        okBtn.style.width = '';
        okBtn.innerText = 'はい';
        cancelBtn.innerText = 'いいえ';
    }

    runtimeState.appModalResolve = item.resolve;
    overlay.classList.remove('hidden');
    if (typeof okBtn.focus === 'function') okBtn.focus();

    const settle = (result) => {
        if (!_appModalActive) return;
        _appModalActive = false;
        const resolver = runtimeState.appModalResolve;
        runtimeState.appModalResolve = null;
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        if (_appModalQueue.length === 0) {
            overlay.classList.add('hidden');
        }
        if (typeof resolver === 'function') resolver(result);
        showNextAppModal();
    };

    okBtn.onclick = () => settle(true);
    cancelBtn.onclick = () => settle(false);
}

export function showAppModal(message, type = 'alert') {
    return new Promise((resolve) => {
        _appModalQueue.push({ message, type, resolve });
        showNextAppModal();
    });
}

export function showAlert(msg) { return showAppModal(msg, 'alert'); }
export function showConfirm(msg) { return showAppModal(msg, 'confirm'); }

// ==========================================
// プレイガイドモジュール
// ==========================================
export const GuideModule = {
    _onCloseCallback: null,
    open: function(topicId = null, options = {}) {
        const existing = document.getElementById('guide-overlay');
        if (existing) existing.remove();
        this._onCloseCallback = (options && typeof options.onClose === 'function') ? options.onClose : null;
        
        const overlay = document.createElement('div');
        overlay.id = 'guide-overlay';
        overlay.className = 'overlay overlay-z800';
        
        const modal = document.createElement('div');
        modal.className = 'modal modal-w500';
        
        if (topicId && GUIDE_DATA.topics[topicId]) {
            modal.innerHTML = this.getTopicDetailHtml(topicId);
        } else {
            modal.innerHTML = this.getCategoryListHtml();
        }
        
        overlay.appendChild(modal);
        document.body.appendChild(overlay);
    },
    
    close: function() {
        const overlay = document.getElementById('guide-overlay');
        if (overlay) overlay.remove();
        const cb = this._onCloseCallback;
        this._onCloseCallback = null;
        if (typeof cb === 'function') {
            try {
                cb();
            } catch (e) {
                console.warn('[GuideModule] onClose callback error:', e);
            }
        }
    },
    
    showCategoryList: function() {
        const modal = document.querySelector('#guide-overlay .modal');
        if (modal) modal.innerHTML = this.getCategoryListHtml();
    },
    
    showTopicDetail: function(topicId) {
        const modal = document.querySelector('#guide-overlay .modal');
        if (modal) modal.innerHTML = this.getTopicDetailHtml(topicId);
    },
    
    renderMetaPills: function(meta) {
        if (!meta) return '';
        const lvCls = meta.levelType === 'mid' ? 'is-mid' : (meta.levelType === 'pc' ? 'is-pc' : 'is-easy');
        const lvHtml = meta.level ? `<span class="guide-meta-pill ${lvCls}">${meta.level}</span>` : '';
        const timeHtml = meta.time ? `<span class="guide-meta-pill is-time">${meta.time}</span>` : '';
        if (!lvHtml && !timeHtml) return '';
        return `<div class="guide-meta-row">${lvHtml}${timeHtml}</div>`;
    },

    getModeCatalogHtml: function() {
        const groups = [
            {
                title: '▶ メインクエスト（基本の学習）',
                items: [
                    { tid: 'normal', name: '▶ クエスト', desc: '基本の4択クイズ！まずはここから始めよう' },
                    { tid: 'random', name: '🎲 ランダム', desc: '全単元から出題！報酬EXP 1.5倍で総復習' },
                    { tid: 'typing', name: '⌨️ タイピング', desc: '物理キーボード必須（スマホ不可）。ローマ字入力で攻撃' }
                ]
            },
            {
                title: '🎮 アドベンチャー5モード（人気ゲーム形式）',
                items: [
                    { tid: 'paint', name: '🎨 ペイントクエスト', desc: '60秒インク陣取り！サクッと遊べて大逆転も熱い' },
                    { tid: 'defense', name: '🏰 キャッスルクエスト', desc: '最大6体が出撃！敵の城を落とす攻防タワー戦' },
                    { tid: 'tycoon', name: '🏠 ルームクエスト', desc: '他クエスト正解も貯まる秘密基地＆強化ページ交換' },
                    { tid: 'pocket', name: '🃏 カードクエスト', desc: '1問20秒でじっくり考える3ポイント先取カード戦' },
                    { tid: 'craft_survival', name: '🏕️ クラフトクエスト', desc: '昼に拠点を建築し夜を生き抜く！目指せ99夜' }
                ]
            },
            {
                title: '⚔️ クラシック・スペシャルモード',
                items: [
                    { tid: 'calc', name: '🧮 計算クエスト', desc: 'テンキー計算タイムアタック！強化ページ(📕📘)集めに最適' },
                    { tid: 'team_battle', name: '⚔️ チームバトル', desc: '3体交代制の属性相性バトル＆友達QR対戦' },
                    { tid: 'rogue', name: '🧭 探索', desc: 'オトモとダンジョンを歩いて宝箱＆大量XP獲得' },
                    { tid: 'survival', name: '🔥 サバイバル', desc: 'エンドレス連続回答！装備キャラが直接レベルUP' }
                ]
            },
            {
                title: '💎 ガチャ・育成メニュー',
                items: [
                    { tid: 'gacha', name: '💎 ガチャ・📖 図鑑', desc: 'XPで仲間＆持ち物を召喚し、メイン/サブ枠に装備' },
                    { tid: 'farm', name: '🏡 キャラファーム', desc: '預けておくだけでいつものクイズ正解から自動成長' },
                    { tid: 'shop', name: '🛒 ショップ', desc: '攻撃力・時間・EXPを永続強化するアイテムを購入' },
                    { tid: 'mixer', name: '🧪 ミキサー合成', desc: '余った同レア在庫10体で1ランク上のキャラを生成' }
                ]
            }
        ];

        const groupsHtml = groups.map(g => {
            const rows = g.items.map(item => {
                const topic = GUIDE_DATA.topics[item.tid];
                const metaHtml = this.renderMetaPills(topic?.meta);
                return `
                    <button type="button" class="guide-catalog-row" onclick="GuideModule.showTopicDetail('${item.tid}')">
                        <div class="guide-catalog-head">
                            <span class="guide-catalog-name">${item.name}</span>
                            ${metaHtml}
                        </div>
                        <div class="guide-catalog-desc">${item.desc}</div>
                    </button>
                `;
            }).join('');
            return `
                <div class="guide-catalog-group-title">${g.title}</div>
                <div class="guide-catalog-list">${rows}</div>
            `;
        }).join('');

        return `
            <div class="guide-route-box">
                <div class="guide-route-step is-step1"><b>① まずはここから（初心者おすすめ）</b><br>「▶ クエスト」→「💎 ガチャ」→「🏡 キャラファーム／📖 図鑑で装備」</div>
                <div class="guide-route-step is-step2"><b>② なれてきたら気分転換＆育成</b><br>1分で遊べる「🎨 ペイント」、強化ページ集めの「🧮 計算」「🏠 ルーム」</div>
                <div class="guide-route-step is-step3"><b>③ やり込み・腕試し（中級〜）</b><br>EXP 1.5倍「🎲 ランダム」、3体対決「⚔️ チームバトル」、99夜「🏕️ クラフト」</div>
            </div>
            <p class="text-xs text-gray mt-0 mb-5">※ 各モードをタップすると、3行まとめ＆くわしい遊び方が見られます。</p>
            ${groupsHtml}
        `;
    },

    getCategoryListHtml: function() {
        let html = `
            <div class="guide-header">
                <h2 class="m-0 text-cyan">📖 プレイガイド</h2>
                <button class="guide-close-x" onclick="GuideModule.close()">✕</button>
            </div>
            <div class="modal-scroll-area text-left">
        `;
        
        GUIDE_DATA.categories.forEach(cat => {
            html += `
                <div class="guide-category-section">
                    <div class="guide-category-title font-bold">${cat.icon} ${cat.name}</div>
                    <div class="guide-card-grid">
            `;
            
            Object.keys(GUIDE_DATA.topics).forEach(tid => {
                const t = GUIDE_DATA.topics[tid];
                if (t.categoryId === cat.id) {
                    const metaHtml = this.renderMetaPills(t.meta);
                    html += `
                        <div class="guide-card-item" onclick="GuideModule.showTopicDetail('${tid}')">
                            <div class="guide-card-icon">${t.icon}</div>
                            <div class="guide-card-text">
                                <div class="guide-card-title">${t.title}</div>
                                ${metaHtml}
                                <div class="guide-card-sub">${t.summary}</div>
                            </div>
                        </div>
                    `;
                }
            });
            
            html += `</div></div>`;
        });
        
        html += `
            </div>
            <button class="menu-btn mt-15 btn-gray" onclick="GuideModule.close()">閉じる</button>
        `;
        return html;
    },
    
    getTopicDetailHtml: function(topicId) {
        const t = GUIDE_DATA.topics[topicId];
        if (!t) return this.getCategoryListHtml();
        
        const detailMeta = t.meta ? `<div class="guide-detail-meta">${this.renderMetaPills(t.meta)}</div>` : '';
        let bodyHtml = t.isCatalog ? this.getModeCatalogHtml() : t.contentHtml;
        if (!t.isCatalog && t.quickCards && typeof t.quickCards === 'object') {
            const q = t.quickCards;
            bodyHtml = `
                <div class="ob-quick-cards">
                    <div class="ob-quick-card is-benefit">
                        <span class="ob-quick-ico">💡</span>
                        <div class="ob-quick-body"><b>なにがお得・楽しい？</b>${q.benefit}</div>
                    </div>
                    <div class="ob-quick-card is-how">
                        <span class="ob-quick-ico">👆</span>
                        <div class="ob-quick-body"><b>どうやるの？</b>${q.how}</div>
                    </div>
                    <div class="ob-quick-card is-tip">
                        <span class="ob-quick-ico">✨</span>
                        <div class="ob-quick-body"><b>ワンポイント</b>${q.tip}</div>
                    </div>
                </div>
                <details class="ob-detail-fold">
                    <summary>📖 くわしいルールを見る</summary>
                    <div class="mt-5">${t.contentHtml}</div>
                </details>
            `;
        }

        return `
            <div class="guide-header">
                <h3 class="m-0 text-cyan">${t.icon} ${t.title}</h3>
                <button class="guide-close-x" onclick="GuideModule.close()">✕</button>
            </div>
            <div class="guide-detail-body">
                ${detailMeta}
                ${bodyHtml}
            </div>
            <div class="modal-btn-grid mt-15">
                <button class="menu-btn btn-navy" onclick="GuideModule.showCategoryList()">◀ 一覧に戻る</button>
                <button class="menu-btn btn-gray" onclick="GuideModule.close()">閉じる</button>
            </div>
        `;
    }
};

// ==========================================
// 環境設定（背景テーマ・視認性コントロール Ver 13.3.0）
// ==========================================

/**
 * 2層テーマ適用方式（baseMode の theme-light ＋ 固有 theme-bg-<id> クラス）
 * @param {string} theme - THEME_CATALOG のテーマID
 */
export function applyTheme(theme) {
    const def = getThemeDef(theme) || getThemeDef('dark');
    const isLight = def.baseMode === 'light';
    if (document.body) {
        document.body.classList.toggle('theme-light', isLight);
        THEME_CLASS_LIST.forEach(cls => document.body.classList.remove(cls));
        if (def.id !== 'dark' && def.id !== 'light') {
            document.body.classList.add(`theme-bg-${def.id}`);
        }
        document.body.dataset.theme = def.id;
    }
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
        metaTheme.setAttribute('content', def.themeColor || (isLight ? '#f1f5f9' : '#2c3e50'));
    }
}

/**
 * 環境設定モーダル内のテーマカード一覧を動的描画・アクティブ更新
 */
export function renderThemeSelectorGrid() {
    const grid = document.getElementById('theme-select-grid');
    if (!grid) return;

    const current = resolveValidThemeId(gameState?.theme, gameState?.unlockedThemes);
    grid.innerHTML = '';

    THEME_CATALOG.forEach(t => {
        const unlocked = isThemeUnlocked(t.id, gameState?.unlockedThemes);
        const isActive = unlocked && current === t.id;
        let lockBadgeHtml = '';
        if (!unlocked) {
            if (t.saleType === 'limited') {
                lockBadgeHtml = '<div class="theme-card-lock-badge is-limited">🌟 期間限定／コード</div>';
            } else if (t.saleType === 'code') {
                lockBadgeHtml = '<div class="theme-card-lock-badge is-code">🎁 コード限定</div>';
            } else {
                lockBadgeHtml = `<div class="theme-card-lock-badge">🔒 ショップ (${t.price.toLocaleString()}XP)</div>`;
            }
        }

        const card = document.createElement('div');
        card.id = `theme-card-${t.id}`;
        card.className = `theme-card${isActive ? ' active' : ''}${unlocked ? '' : ' locked'}`;
        card.setAttribute('onclick', `selectTheme('${t.id}')`);
        card.innerHTML = `
            ${buildThemePreviewHtml(t)}
            <div class="theme-card-title">${escapeGiftHtml(t.name)}</div>
            <div class="theme-card-desc">${escapeGiftHtml(t.desc)}</div>
            ${lockBadgeHtml}
        `;
        grid.appendChild(card);
    });
}

/**
 * テーマ選択UIのアクティブカード状態を更新
 */
export function updateThemeSelectionUI() {
    if (document.getElementById('theme-select-grid')) {
        renderThemeSelectorGrid();
        return;
    }
    const current = resolveValidThemeId(gameState?.theme, gameState?.unlockedThemes);
    const darkCard = document.getElementById('theme-card-dark');
    const lightCard = document.getElementById('theme-card-light');
    if (darkCard) darkCard.classList.toggle('active', current === 'dark');
    if (lightCard) lightCard.classList.toggle('active', current === 'light');
}

/**
 * ユーザーによるテーマ選択処理（未解放テーマは入手先を案内して拒否）
 * @param {string} theme - テーマID
 */
export function selectTheme(theme) {
    const def = getThemeDef(theme);
    if (!def) {
        return false;
    }
    if (!isThemeUnlocked(def.id, gameState?.unlockedThemes)) {
        playSE('miss');
        if (def.saleType === 'limited') {
            showAlert(`🔒 背景テーマ「${def.name}」は限定テーマです。\n期間限定ショップ または ギフトコードで入手できます！`);
        } else if (def.saleType === 'code') {
            showAlert(`🔒 背景テーマ「${def.name}」はギフトコード限定です。\n特別なギフトコードを入力して解放しよう！`);
        } else {
            showAlert(`🔒 背景テーマ「${def.name}」は未解放です。\nショップの「🖼️ 背景テーマ」タブで購入できます！`);
        }
        return false;
    }

    gameState.theme = def.id;
    try {
        localStorage.setItem('sq_theme', def.id);
    } catch (e) {
        console.warn('localStorage access failed:', e);
    }
    applyTheme(def.id);
    updateThemeSelectionUI();
    saveGame();
    playSE('select');
    return true;
}

/**
 * 環境設定モーダルを開く
 */
export function openSettingsModal() {
    hideCurrentCategoryOverlay();
    const modal = document.getElementById('settings-modal-overlay');
    if (modal) {
        modal.classList.remove('hidden');
    }
    updateThemeSelectionUI();
    playSE('select');
}

/**
 * 環境設定モーダルを閉じ、元のデータ管理モーダルへ復帰
 */
export function closeSettingsModal() {
    const modal = document.getElementById('settings-modal-overlay');
    if (modal) {
        modal.classList.add('hidden');
    }
    returnToCurrentCategory();
}
