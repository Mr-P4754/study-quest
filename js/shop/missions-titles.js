// ============================================================================
// js/shop/missions-titles.js
// Ver 13.1.0: デイリーミッション・称号実績・ログインボーナス管理モジュール
// （js/gacha-shop.js から責務分離・Facade経由で100%後方互換）
// ============================================================================

import {
    gameState,
    rawData,
    dailyMissions,
    LOGIN_BONUS_EXP,
    MAX_ITEM_LEVEL,
    MASTER_COUNT,
    TITLES,
    MISSIONS,
    MISSION_ALL_CLEAR,
    MISSION_COMPLETE_REQUIRED,
    saveGame,
    scheduleSaveGame
} from '../state.js?v=13.1.0';

import { cloudSync } from '../api.js?v=13.1.0';

import {
    showAlert,
    updateTitleInfo,
    returnToCurrentCategory,
    closeAllCategoryModals,
    updateCategoryBadges
} from '../ui-manager.js?v=13.1.0';

/**
 * 称号達成条件の共通評価コンテキストを構築
 */
function buildTitleEvalContext() {
    let collectionCount = 0;
    let hasSSR = false;
    let hasUR = false;
    let hasLvMax = false;
    let hasMastered = false;

    if (gameState.charaInventory) {
        collectionCount = Object.keys(gameState.charaInventory).length;
        Object.keys(gameState.charaInventory).forEach(id => {
            const c = rawData.characters ? rawData.characters.find(x => String(x.id) === String(id)) : null;
            const inv = gameState.charaInventory[id];
            if (c && c.rarity === 'SSR') hasSSR = true;
            if (c && c.rarity === 'UR') hasUR = true;
            if (inv && inv.level >= 20) hasLvMax = true;
            if (inv && inv.count >= MASTER_COUNT) hasMastered = true;
        });
    }
    let hasItemMax = false;
    if (gameState.itemLevels) {
        hasItemMax = Object.values(gameState.itemLevels).some(lv => lv >= MAX_ITEM_LEVEL);
    }
    return { collectionCount, hasSSR, hasUR, hasLvMax, hasMastered, hasItemMax };
}

/**
 * 個別称号の達成条件を満たしているか判定
 */
function isTitleRequirementMet(t, ctx) {
    if (!t || !t.req) return false;
    const stats = gameState.stats || {};
    if (t.req.includes('collection')) return ctx.collectionCount >= t.val;
    if (t.req.includes('xp')) return (Number(gameState.xp) || 0) >= t.val;
    if (t.req === 'ssr') return ctx.hasSSR;
    if (t.req === 'ur') return ctx.hasUR;
    if (t.req === 'lvMax') return ctx.hasLvMax;
    if (t.req === 'itemMax') return ctx.hasItemMax;
    if (t.req === 'perfect') return Boolean(stats.achieved_perfect);
    if (t.req === 'speed') return Boolean(stats.achieved_speed);
    if (t.req === 'randomClear') return Boolean(stats.achieved_random);
    if (t.req === 'oathClear') return Boolean(stats.achieved_oath);
    if (t.req === 'evolved') return Boolean(stats.achieved_evolve);
    if (t.req === 'mastered') return ctx.hasMastered;
    if (t.req === 'reborn') return Boolean(stats.achieved_reborn);
    if (t.req === 'calcA') return Boolean(stats.achieved_calcA);
    const match = t.req.match(/^[a-zA-Z]+/);
    if (match) {
        const key = match[0];
        return (stats[key] || 0) >= t.val;
    }
    return false;
}

export function openMissions() {
    closeAllCategoryModals();
    document.getElementById('mission-overlay')?.classList.remove('hidden');
    renderMissions();
}

export function closeMissions() {
    document.getElementById('mission-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

export function getMissionCompletionSummary() {
    const totalCount = MISSIONS.length;
    const requiredCount = Math.min(totalCount, Math.max(1, Number(MISSION_COMPLETE_REQUIRED) || 7));
    const completedCount = MISSIONS.filter(m => (Number(dailyMissions.progress[m.id]) || 0) >= m.target).length;
    const isCompleteReady = completedCount >= requiredCount;
    const isAllClearClaimed = Boolean(dailyMissions.claimed.allClear);
    return {
        completedCount,
        requiredCount,
        totalCount,
        isCompleteReady,
        isAllClearClaimed
    };
}

export function renderMissions() {
    const l = document.getElementById('mission-list');
    if (!l) return;
    l.innerHTML = '';

    const summary = getMissionCompletionSummary();
    const remainCount = Math.max(0, summary.requiredCount - summary.completedCount);
    const pct = Math.min(100, Math.round((summary.completedCount / summary.requiredCount) * 100));
    const summaryClass = summary.isAllClearClaimed
        ? 'is-claimed'
        : (summary.isCompleteReady ? 'is-ready' : '');

    let summaryActionHtml = '';
    if (summary.isCompleteReady && !summary.isAllClearClaimed) {
        summaryActionHtml = `<button type="button" class="mission-btn mission-complete-claim-btn" onclick="claimAllClear()">🎁 コンプリート報酬 ${MISSION_ALL_CLEAR.toLocaleString()} XP を受け取る！</button>`;
    } else if (summary.isAllClearClaimed) {
        summaryActionHtml = `<button type="button" class="mission-btn disabled" disabled>✅ コンプリート報酬 受取済</button>`;
    }

    const summarySubText = summary.isAllClearClaimed
        ? '本日のコンプリート達成！（残りのミッションも個別に受け取れます）'
        : (summary.isCompleteReady
            ? 'おめでとう！下のボタンからコンプリート報酬を受け取ろう！'
            : `あと ${remainCount} 個クリアで +${MISSION_ALL_CLEAR.toLocaleString()} XP！（全${summary.totalCount}種からどれでもOK）`);

    l.innerHTML += `
        <div class="mission-complete-summary ${summaryClass}">
            <div class="mission-summary-header">
                <span>🏆 デイリーコンプリート</span>
                <span>${Math.min(summary.completedCount, summary.requiredCount)} / ${summary.requiredCount} 達成</span>
            </div>
            <div class="mission-summary-bar"><div class="mission-summary-bar-fill" style="width:${pct}%"></div></div>
            <div class="mission-summary-sub">${summarySubText}</div>
            ${summaryActionHtml}
        </div>
    `;

    MISSIONS.forEach(m => {
        const p = Number(dailyMissions.progress[m.id]) || 0;
        const fin = p >= m.target;
        const clm = Boolean(dailyMissions.claimed[m.id]);
        const canClaim = fin && !clm;
        const btnAttrs = canClaim ? `onclick="claimMission('${m.id}')"` : 'disabled';
        const pcBadge = m.id === 'typing' ? '<span class="mission-pc-tag">🖥️ PC向け・スキップ可</span>' : '';
        l.innerHTML += `<div class="mission-item ${fin ? 'mission-complete' : ''}"><b>${m.title}</b> (${p}/${m.target})${pcBadge}<br><small>${m.desc}（報酬: ${m.reward.toLocaleString()} XP）</small><button type="button" class="mission-btn ${canClaim ? 'active' : 'disabled'}" ${btnAttrs}>${clm ? '受取済' : '受取'}</button></div>`;
    });
}

export function claimMission(id) {
    const mission = MISSIONS.find(m => m.id === id);
    if (!mission) return;
    if (dailyMissions.claimed[id]) return;
    const progress = Number(dailyMissions.progress[id]) || 0;
    if (progress < mission.target) return;
    const reward = Number(mission.reward) || 0;
    dailyMissions.claimed[id] = true;
    gameState.xp += reward;
    saveGame();
    if (cloudSync) cloudSync.requestSync();
    renderMissions();
    updateTitleInfo();
    updateMissionBadge();
    showAlert(reward + ' XP を獲得しました！');
}

export function claimAllClear() {
    const summary = getMissionCompletionSummary();
    if (summary.isAllClearClaimed) return;
    if (!summary.isCompleteReady) return;
    dailyMissions.claimed.allClear = true;
    gameState.xp += MISSION_ALL_CLEAR;
    saveGame();
    if (cloudSync) cloudSync.requestSync();
    renderMissions();
    updateTitleInfo();
    updateMissionBadge();
    showAlert(MISSION_ALL_CLEAR + ' XP を獲得しました！');
}

export function updateMissionProgress(t, v) {
    if (t === 'maxCombo') dailyMissions.progress[t] = Math.max(dailyMissions.progress[t] || 0, v);
    else dailyMissions.progress[t] = (dailyMissions.progress[t] || 0) + v;
    scheduleSaveGame(1500);
    updateMissionBadge();
}

export function updateMissionBadge() {
    let c = 0;
    MISSIONS.forEach(m => {
        if ((dailyMissions.progress[m.id] || 0) >= m.target && !dailyMissions.claimed[m.id]) c++;
    });
    const summary = getMissionCompletionSummary();
    if (summary.isCompleteReady && !summary.isAllClearClaimed) {
        c++;
    }
    document.getElementById('mission-badge')?.classList.toggle('hidden', c === 0);
    updateCategoryBadges();
}

export function openTitles() {
    closeAllCategoryModals();
    document.getElementById('titles-overlay')?.classList.remove('hidden');
    renderTitles();
}

export function closeTitles() {
    document.getElementById('titles-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
}

export function renderTitles() {
    const list = document.getElementById('titles-list');
    if (!list) return;
    list.innerHTML = '';
    const ctx = buildTitleEvalContext();

    TITLES.forEach(t => {
        const isClaimed = gameState.unlockedTitles.includes(t.id);
        const isUnlocked = isClaimed || isTitleRequirementMet(t, ctx);
        const statusClass = isClaimed ? 'claimed' : (isUnlocked ? 'unlocked' : '');
        const btnText = isClaimed ? '受取済' : (isUnlocked ? `受取: ${t.reward}XP` : '未達成');
        const btnAction = (isUnlocked && !isClaimed) ? `onclick="claimTitle('${t.id}')"` : '';
        list.innerHTML += `<div class="title-item ${statusClass}"><div class="title-header"><span class="title-name">${t.name}</span><button class="title-reward-btn" ${btnAction}>${btnText}</button></div><div class="title-req">${t.desc}</div></div>`;
    });
}

/**
 * 称号報酬の受取（マスター定義から達成条件＆正規報酬を再検証）
 */
export function claimTitle(id) {
    const titleDef = TITLES.find(t => t.id === id);
    if (!titleDef) return false;
    if (!Array.isArray(gameState.unlockedTitles)) gameState.unlockedTitles = [];
    if (gameState.unlockedTitles.includes(id)) return false;

    const ctx = buildTitleEvalContext();
    if (!isTitleRequirementMet(titleDef, ctx)) return false;

    const officialReward = Math.max(0, Number(titleDef.reward) || 0);
    gameState.unlockedTitles.push(id);
    gameState.xp += officialReward;
    saveGame();
    if (cloudSync) cloudSync.requestSync();
    renderTitles();
    updateTitleInfo();
    checkTitles();
    showAlert(`称号を獲得しました！\n報酬: ${officialReward.toLocaleString()} XP`);
    return true;
}

export function checkTitles() {
    let count = 0;
    const ctx = buildTitleEvalContext();

    TITLES.forEach(t => {
        if (gameState.unlockedTitles.includes(t.id)) return;
        if (isTitleRequirementMet(t, ctx)) count++;
    });

    const badge = document.getElementById('title-badge');
    if (badge) {
        if (count > 0) {
            badge.classList.remove('hidden');
            badge.innerText = count > 9 ? '!' : count;
        } else {
            badge.classList.add('hidden');
        }
    }

    updateCategoryBadges();
}

export function checkLoginBonus() {
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.shouldDeferLoginBonus === 'function' && window.OnboardingEngine.shouldDeferLoginBonus()) {
        return;
    }
    const d = new Date().toLocaleDateString('ja-JP');
    if (localStorage.getItem('sq_last_login') !== d) {
        gameState.xp += LOGIN_BONUS_EXP;
        localStorage.setItem('sq_last_login', d);
        gameState.stats.loginDays = (gameState.stats.loginDays || 0) + 1;
        saveGame();
        document.getElementById('login-bonus-overlay')?.classList.remove('hidden');
        updateTitleInfo();
        checkTitles();
    }
}

export function closeLoginBonus() {
    document.getElementById('login-bonus-overlay')?.classList.add('hidden');
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.onLoginBonusClosed === 'function') {
        window.OnboardingEngine.onLoginBonusClosed();
    }
}

export function checkMissionDate() {
    const d = new Date().toLocaleDateString('ja-JP');
    const saved = localStorage.getItem('sq_missions');
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            dailyMissions.date = parsed.date || '';
            dailyMissions.progress = parsed.progress || dailyMissions.progress;
            dailyMissions.claimed = parsed.claimed || dailyMissions.claimed;
        } catch (e) {}
    }
    if (dailyMissions.date !== d) {
        dailyMissions.date = d;
        dailyMissions.progress = { play: 0, kill: 0, correct: 0, maxCombo: 0, enhance: 0, typing: 0, calc: 0, gacha: 0, shop: 0 };
        dailyMissions.claimed = { play: false, kill: false, correct: false, maxCombo: false, enhance: false, typing: false, calc: false, gacha: false, shop: false, allClear: false };
        saveGame();
    }
    updateMissionBadge();
}
