// ============================================================================
// js/shop/missions-titles.js
// Ver 13.3.0: デイリーミッション・称号実績(74種＋カテゴリフィルタ)・ログインボーナス管理
// （js/gacha-shop.js から責務分離・Facade経由で100%後方互換）
// ============================================================================

import {
    gameState,
    rawData,
    dailyMissions,
    LOGIN_BONUS_EXP,
    MAX_ITEM_LEVEL,
    MASTER_COUNT,
    FARM_DEFAULT_SLOTS,
    TITLES,
    MISSIONS,
    MISSION_ALL_CLEAR,
    MISSION_COMPLETE_REQUIRED,
    saveGame,
    scheduleSaveGame
} from '../state.js?v=13.4.1';

import { cloudSync } from '../api.js?v=13.4.1';
import { extractStudyelFormKey } from '../studyel-engine.js?v=13.4.1';

import {
    showAlert,
    updateTitleInfo,
    returnToCurrentCategory,
    closeAllCategoryModals,
    updateCategoryBadges
} from '../ui-manager.js?v=13.4.1';

let currentTitleCategory = 'all';

const TITLE_FILTER_TABS = [
    { id: 'all', label: 'すべて' },
    { id: 'unclaimed', label: '🎁 未受取' },
    { id: 'battle', label: '⚔️ 学習・戦闘' },
    { id: 'nurture', label: '💎 育成・収集' },
    { id: 'studyel', label: '🧚 スタディエル' },
    { id: 'adventure', label: '🌟 アドベンチャー' }
];

/**
 * 称号達成条件の共通評価コンテキストを構築（全74種＋スタディエル遡及評価対応）
 */
export function buildTitleEvalContext() {
    let collectionCount = 0;
    let hasSSR = false;
    let hasUR = false;
    let hasLvMax = false;
    let hasLv30 = false;
    let hasMastered = false;
    const studyelFormKeys = new Set();

    if (gameState.charaInventory) {
        collectionCount = Object.keys(gameState.charaInventory).length;
        Object.keys(gameState.charaInventory).forEach(id => {
            const c = rawData.characters ? rawData.characters.find(x => String(x.id) === String(id)) : null;
            const inv = gameState.charaInventory[id];
            const rarity = (inv && inv.currentRarity) || (c && c.rarity) || 'N';
            if ((c && c.rarity === 'SSR') || rarity === 'SSR') hasSSR = true;
            if ((c && c.rarity === 'UR') || rarity === 'UR') hasUR = true;
            if (inv && inv.level >= 20) hasLvMax = true;
            if (inv && inv.level >= 30) hasLv30 = true;
            if (inv && inv.count >= MASTER_COUNT) hasMastered = true;
            if (String(id).startsWith('studyel_') || (inv && inv.isStudyel)) {
                const fk = extractStudyelFormKey(String(id), '');
                if (fk) studyelFormKeys.add(fk);
            }
        });
    }

    let hasItemMax = false;
    if (gameState.itemLevels) {
        hasItemMax = Object.values(gameState.itemLevels).some(lv => lv >= MAX_ITEM_LEVEL);
    }

    // 持ち物収集
    let heldItemCount = 0;
    let hasHeldItemUr = false;
    if (gameState.heldItemInventory && typeof gameState.heldItemInventory === 'object') {
        Object.entries(gameState.heldItemInventory).forEach(([hid, hInv]) => {
            const cnt = typeof hInv === 'number' ? hInv : (Number(hInv?.count) || 0);
            if (cnt > 0) {
                heldItemCount++;
                const master = Array.isArray(rawData.heldItems)
                    ? rawData.heldItems.find(h => String(h.id) === String(hid))
                    : null;
                if (master && String(master.rarity).toUpperCase() === 'UR') {
                    hasHeldItemUr = true;
                }
            }
        });
    }

    // スタディエル進捗（世代交代後のプレイヤーも過去実績を遡及評価）
    const st = gameState.studyel || {};
    const studyelGen = Math.max(1, Number(st.generation) || 1);
    const studyelHistory = Array.isArray(st.history) ? st.history : [];
    const currentStage = Math.max(1, Number(st.stage) || 1);
    const studyelMaxStage = (studyelGen > 1 || studyelHistory.length > 0)
        ? Math.max(currentStage, 4)
        : currentStage;
    const studyelTotalCorrect = (studyelHistory.length * 2000) + Math.max(0, Number(st.totalCorrect) || 0);

    studyelHistory.forEach(fid => {
        const fk = extractStudyelFormKey(String(fid || ''), '');
        if (fk) studyelFormKeys.add(fk);
    });
    if (st.finalStats && st.finalStats.formId) {
        const fk = extractStudyelFormKey(String(st.finalStats.formId), '');
        if (fk) studyelFormKeys.add(fk);
    }
    const studyelFormsCount = studyelFormKeys.size;
    const hasStudyelFormAll = studyelFormKeys.has('all');

    // 計算クエスト ランクS（stats または過去記録 calcRecords から遡及判定）
    const stats = gameState.stats || {};
    let hasCalcS = Boolean(stats.achieved_calcS);
    if (!hasCalcS && gameState.calcRecords && typeof gameState.calcRecords === 'object') {
        hasCalcS = Object.values(gameState.calcRecords).some(records =>
            Array.isArray(records) && records.some(r => r && r.rank === 'S')
        );
    }

    // カスタマイズ・拡張系
    const farmSlots = Number(gameState.farm?.unlockedSlots) || FARM_DEFAULT_SLOTS;
    const unlockedSlots = Number(gameState.unlockedSlots) || 1;
    const avatarPartsCount = Array.isArray(gameState.unlockedAvatars) ? gameState.unlockedAvatars.length : 0;
    const themeCount = Array.isArray(gameState.unlockedThemes) ? gameState.unlockedThemes.length : 0;

    // アドベンチャー7モード
    const pWinsObj = gameState.paint?.wins || {};
    const paintWins = (Number(pWinsObj.easy) || 0) + (Number(pWinsObj.normal) || 0)
        + (Number(pWinsObj.hard) || 0) + (Number(pWinsObj.friend) || 0);
    const paintBestArea = Number(gameState.paint?.bestAreaPct) || 0;
    const defenseStage = Number(gameState.defense?.maxClearedStage) || 0;
    const tycoonPlots = Number(gameState.tycoon?.unlockedPlots) || 4;
    const tycoonRebirths = Number(gameState.tycoon?.rebirths) || 0;
    const pocketWins = Number(gameState.pocket?.wins) || 0;
    const pocketRp = Number(gameState.pocket?.rankPoints) || 0;
    const craftBestDay = Number(gameState.survivalCraft?.bestDay) || 0;

    const mzClearsObj = gameState.maze?.clears || {};
    const mazeClears = (Number(mzClearsObj.easy) || 0) + (Number(mzClearsObj.normal) || 0)
        + (Number(mzClearsObj.hard) || 0) + (Number(mzClearsObj.daily) || 0);
    const mazeHardClears = Number(mzClearsObj.hard) || 0;

    const krWinsObj = gameState.karuta?.wins || {};
    const karutaWins = (Number(krWinsObj.easy) || 0) + (Number(krWinsObj.normal) || 0) + (Number(krWinsObj.hard) || 0);
    const krMasteryStr = typeof gameState.karuta?.mastery === 'string' ? gameState.karuta.mastery : '';
    let karutaMastered = 0;
    for (let i = 0; i < krMasteryStr.length; i++) {
        if (krMasteryStr[i] !== '0') karutaMastered++;
    }

    return {
        collectionCount,
        hasSSR,
        hasUR,
        hasLvMax,
        hasLv30,
        hasMastered,
        hasItemMax,
        heldItemCount,
        hasHeldItemUr,
        studyelGen,
        studyelMaxStage,
        studyelTotalCorrect,
        studyelFormsCount,
        hasStudyelFormAll,
        hasCalcS,
        farmSlots,
        unlockedSlots,
        avatarPartsCount,
        themeCount,
        paintWins,
        paintBestArea,
        defenseStage,
        tycoonPlots,
        tycoonRebirths,
        pocketWins,
        pocketRp,
        craftBestDay,
        mazeClears,
        mazeHardClears,
        karutaWins,
        karutaMastered
    };
}

/**
 * 個別称号の達成条件を満たしているか判定
 */
export function isTitleRequirementMet(t, ctx) {
    if (!t || !t.req) return false;
    const stats = gameState.stats || {};
    const req = String(t.req);

    // 既存37称号条件（100%後方互換）
    if (req.startsWith('collection')) return ctx.collectionCount >= t.val;
    if (req.startsWith('xp')) return (Number(gameState.xp) || 0) >= t.val;
    if (req === 'ssr') return ctx.hasSSR;
    if (req === 'ur') return ctx.hasUR;
    if (req === 'lvMax') return ctx.hasLvMax;
    if (req === 'lv30') return ctx.hasLv30;
    if (req === 'itemMax') return ctx.hasItemMax;
    if (req === 'perfect') return Boolean(stats.achieved_perfect);
    if (req === 'speed') return Boolean(stats.achieved_speed);
    if (req === 'randomClear') return Boolean(stats.achieved_random);
    if (req === 'oathClear') return Boolean(stats.achieved_oath);
    if (req === 'evolved') return Boolean(stats.achieved_evolve);
    if (req === 'mastered') return ctx.hasMastered;
    if (req === 'reborn') return Boolean(stats.achieved_reborn);
    if (req === 'calcA') return Boolean(stats.achieved_calcA) || ctx.hasCalcS;
    if (req === 'calcS') return ctx.hasCalcS;
    if (req === 'boss20k') return Boolean(stats.achieved_boss20k) || Boolean(stats.achieved_boss50k);
    if (req === 'boss50k') return Boolean(stats.achieved_boss50k);

    // スタディエル称号条件
    if (req.startsWith('studyelCorrect')) return ctx.studyelTotalCorrect >= t.val;
    if (req.startsWith('studyelStage')) return ctx.studyelMaxStage >= t.val;
    if (req.startsWith('studyelGen')) return ctx.studyelGen >= t.val;
    if (req === 'studyelFormAll') return ctx.hasStudyelFormAll;
    if (req.startsWith('studyelForms')) return ctx.studyelFormsCount >= t.val;

    // 育成・収集・カスタマイズ条件
    if (req.startsWith('heldItemCount')) return ctx.heldItemCount >= t.val;
    if (req === 'heldItemUr') return ctx.hasHeldItemUr;
    if (req.startsWith('farmSlots')) return ctx.farmSlots >= t.val;
    if (req.startsWith('unlockedSlots')) return ctx.unlockedSlots >= t.val;
    if (req.startsWith('avatarParts')) return ctx.avatarPartsCount >= t.val;
    if (req.startsWith('themeCount')) return ctx.themeCount >= t.val;

    // アドベンチャー7モード条件
    if (req.startsWith('paintWins')) return ctx.paintWins >= t.val;
    if (req.startsWith('paintBestArea')) return ctx.paintBestArea >= t.val;
    if (req.startsWith('defenseStage')) return ctx.defenseStage >= t.val;
    if (req.startsWith('tycoonPlots')) return ctx.tycoonPlots >= t.val;
    if (req.startsWith('tycoonRebirths')) return ctx.tycoonRebirths >= t.val;
    if (req.startsWith('pocketWins')) return ctx.pocketWins >= t.val;
    if (req.startsWith('pocketRp')) return ctx.pocketRp >= t.val;
    if (req.startsWith('craftBestDay')) return ctx.craftBestDay >= t.val;
    if (req.startsWith('mazeClears')) return ctx.mazeClears >= t.val;
    if (req.startsWith('mazeHardClears')) return ctx.mazeHardClears >= t.val;
    if (req.startsWith('karutaWins')) return ctx.karutaWins >= t.val;
    if (req.startsWith('karutaMastered')) return ctx.karutaMastered >= t.val;

    // 汎用 stats 数値比較（loginDays / totalKill / totalCorrect / maxCombo / totalPlay）
    const match = req.match(/^[a-zA-Z]+/);
    if (match) {
        const key = match[0];
        return (Number(stats[key]) || 0) >= t.val;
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

export function setTitleCategoryFilter(cat) {
    currentTitleCategory = cat || 'all';
    renderTitles();
}

export function renderTitles() {
    const list = document.getElementById('titles-list');
    if (!list) return;
    list.innerHTML = '';
    const ctx = buildTitleEvalContext();
    const unlockedIds = Array.isArray(gameState.unlockedTitles) ? gameState.unlockedTitles : [];

    const evaluated = TITLES.map(t => {
        const isClaimed = unlockedIds.includes(t.id);
        const isUnlocked = isClaimed || isTitleRequirementMet(t, ctx);
        const canClaim = isUnlocked && !isClaimed;
        return { t, isClaimed, isUnlocked, canClaim };
    });

    const totalUnlocked = evaluated.filter(e => e.isUnlocked).length;
    const totalUnclaimed = evaluated.filter(e => e.canClaim).length;

    // 達成サマリーバー＆カテゴリタブを描画
    const unclaimedBadgeHtml = totalUnclaimed > 0
        ? `<span class="titles-summary-unclaimed">未受取 ${totalUnclaimed}件</span>`
        : `<span style="color:#16a34a;">すべて受取済</span>`;

    let headerHtml = `
        <div class="titles-summary-bar">
            <span>🏅 達成数: ${totalUnlocked} / ${TITLES.length}</span>
            ${unclaimedBadgeHtml}
        </div>
        <div class="titles-filter-bar">
            ${TITLE_FILTER_TABS.map(tab => {
                const label = (tab.id === 'unclaimed' && totalUnclaimed > 0)
                    ? `${tab.label} (${totalUnclaimed})`
                    : tab.label;
                return `<button type="button" class="titles-filter-btn ${currentTitleCategory === tab.id ? 'active' : ''}" onclick="setTitleCategoryFilter('${tab.id}')">${label}</button>`;
            }).join('')}
        </div>
    `;

    let filtered = evaluated;
    if (currentTitleCategory === 'unclaimed') {
        filtered = evaluated.filter(e => e.canClaim);
    } else if (currentTitleCategory !== 'all') {
        filtered = evaluated.filter(e => (e.t.category || 'battle') === currentTitleCategory);
    }

    // 「すべて」表示時は受取可能な称号を先頭へ表示
    if (currentTitleCategory === 'all') {
        filtered = [...filtered].sort((a, b) => {
            if (a.canClaim !== b.canClaim) return a.canClaim ? -1 : 1;
            return 0;
        });
    }

    let itemsHtml = '';
    if (filtered.length === 0) {
        itemsHtml = `<div class="text-xs text-gray" style="padding:18px 8px;">このカテゴリに該当する称号はありません。</div>`;
    } else {
        filtered.forEach(({ t, isClaimed, isUnlocked, canClaim }) => {
            const statusClass = isClaimed ? 'claimed' : (isUnlocked ? 'unlocked' : '');
            const btnText = isClaimed ? '受取済' : (isUnlocked ? `受取: ${t.reward.toLocaleString()}XP` : '未達成');
            const btnAction = canClaim ? `onclick="claimTitle('${t.id}')"` : '';
            itemsHtml += `<div class="title-item ${statusClass}"><div class="title-header"><span class="title-name">${t.name}</span><button type="button" class="title-reward-btn" ${btnAction}>${btnText}</button></div><div class="title-req">${t.desc}</div></div>`;
        });
    }

    list.innerHTML = headerHtml + itemsHtml;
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
    const unlockedIds = Array.isArray(gameState.unlockedTitles) ? gameState.unlockedTitles : [];

    TITLES.forEach(t => {
        if (unlockedIds.includes(t.id)) return;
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
