// ==========================================
// js/main.js (メインエントリーポイント・グローバル公開バインド)
// ==========================================

import {
    API_URL,
    SAVE_API_URL,
    STATIC_DATA_BASE_URL,
    GRADE_STATIC_FILE_MAP,
    RARITY_CAPS,
    EVO_COST_XP,
    EVO_STOCK_REQ,
    REBORN_COST_XP,
    RARITY_ORDER,
    SKILL_TYPES,
    LV_BONUS_RATE,
    EXP_REQ,
    MAT_EXP,
    SELL_PRICES,
    HELD_ITEM_PITY_MAX,
    HELD_ITEM_SELL_PRICES,
    LOGIN_BONUS_EXP,
    MAX_ITEM_LEVEL,
    MASTER_COUNT,
    TITLES,
    MISSIONS,
    MISSION_ALL_CLEAR,
    MISSION_COMPLETE_REQUIRED,
    ROGUE_TILES,
    GUIDE_DATA,
    rawData,
    playData,
    gameState,
    dailyMissions,
    rogueData,
    runtimeState,
    initUserId,
    getSaveRevision,
    setSaveRevision,
    loadSaveData,
    saveGame,
    scheduleSaveGame,
    flushScheduledSave
} from './state.js?v=13.4.0';

import * as StudyelEngine from './studyel-engine.js?v=13.4.0';
window.StudyelEngine = StudyelEngine;

import {
    getRarityIndex,
    getDisplayName,
    getCharaBaseValue,
    getGradeMultiplier,
    generateCalcQuestion,
    drawRadarChart,
    audioCtx,
    updateMuteButtonsUI,
    toggleMute,
    playSE,
    playBGM,
    stopBGM,
    playMmlBGM,
    BGM_MML,
    resolveBgmUrl
} from './utils.js?v=13.4.0';

import {
    uploadData,
    downloadData,
    fetchData,
    fetchStaticManifest,
    refreshMasterFromGas,
    repairInventoryRaritiesFromMaster,
    parseTransferQrPayload,
    buildConflictConfirmMessage,
    promptPendingSyncConflictIfReady,
    resolveSyncConflictNow,
    hydrateAllCachedGrades,
    clearQuestionCache,
    getQuestionCacheStatus,
    forceSyncGradeQuestions,
    forceSyncAllGrades,
    ensureGradeLoaded,
    cloudSync
} from './api.js?v=13.4.0';

import {
    showCutIn,
    updateUI,
    togglePause,
    resumeGame,
    retryGame,
    backToTitleFromPause,
    startCountdown,
    startTimer,
    getCharaStats,
    finishGame,
    handleResultClose,
    backToTitle,
    addSP,
    updateSpUI,
    getMainCharaSkillAttribute,
    triggerActiveSkill,
    showSkillCutIn,
    applyBattleStartHeldItemBuffs
} from './battle-core.js?v=13.4.0';

import {
    startNormalGameCheck,
    startGame,
    nextQuestion,
    judge,
    goToOathMenuCheck,
    goToReliefMenuCheck,
    goToOathMenuSurvivalCheck,
    goToReliefMenuSurvivalCheck,
    startSurvivalGame,
    startRandomGameCheck,
    goToOathMenuRandomCheck,
    goToReliefMenuRandomCheck,
    startRandomGame,
    startTypingGameCheck,
    goToOathMenuTypingCheck,
    goToReliefMenuTypingCheck,
    startTypingGame,
    nextTypingQuestion,
    renderTypingRomaji,
    handleTypingInput,
    startCalcGame,
    renderCalcInput,
    renderCalcProgress,
    handleCalcButton,
    submitCalcAnswer,
    nextCalcQuestion,
    startCalcTimer,
    startRevengeMode,
    toggleOath,
    toggleRelief,
    startOathGame,
    startReliefGame
} from './quest-normal.js?v=13.4.0';

import {
    addRogueLog,
    renderRogueLogs,
    startRogueMode,
    generateRogueFloor,
    drawRogueMap,
    moveRoguePlayer,
    triggerRogueRNGEvent,
    processRogueTile,
    triggerRogueShop,
    closeRogueShop,
    renderRogueShopContents,
    buyRogueHeal,
    buyRogueAtk,
    buyRogueSteps,
    getRogueEnemyChar,
    triggerRogueBattle,
    showRogueCutIn,
    updateRogueUI,
    escapeRogueConfirm,
    exitRogueSystem,
    onRogueBattleEnd,
    startRogueLoop,
    stopRogueLoop,
    resumeRogueLoop
} from './quest-explore.js?v=13.4.0';

import {
    openGacha,
    closeGacha,
    openGachaMenu,
    closeGachaMenu,
    openZukanMenu,
    closeZukanMenu,
    openMixerMenu,
    closeMixerMenu,
    updateAllXpDisplays,
    rollGacha,
    rollGuaranteedTenGacha,
    executeGacha,
    showGachaResult,
    closeGachaResult,
    renderZukan,
    changeZukanSort,
    switchMixerRarity,
    renderMixerSlots,
    renderMixerMaterialList,
    adjustMixerMaterial,
    clearMixerSelection,
    executeMixerSynthesis,
    openCharaDetail,
    closeCharaDetail,
    equipCurrentChara,
    handleSlotEquip,
    buySlotPermit,
    useExpItem,
    executeEvolution,
    executeReincarnation,
    openEnhanceMenu,
    closeEnhanceMenu,
    renderEnhanceList,
    toggleMaterial,
    getNeededExpForMax,
    getSelectedTotalExp,
    updateEnhancePreview,
    executeBulkEnhance,
    sellCharaStock,
    openShop,
    closeShop,
    renderShop,
    switchShopTab,
    setAvatarShopFilter,
    buyItem,
    exchangeBook,
    renderAvatarShop,
    buyAvatarItem,
    renderThemeShop,
    buyThemeItem,
    AVATAR_SHOP_ITEMS,
    openMissions,
    closeMissions,
    getMissionCompletionSummary,
    renderMissions,
    claimMission,
    claimAllClear,
    updateMissionProgress,
    updateMissionBadge,
    openTitles,
    closeTitles,
    renderTitles,
    setTitleCategoryFilter,
    claimTitle,
    checkTitles,
    checkLoginBonus,
    closeLoginBonus,
    checkMissionDate,
    rollHeldItemGacha,
    rollGuaranteedHeldItemTenGacha,
    updateHeldItemPityUI,
    getHeldItemSellPrice,
    getExcessHeldItemSummary,
    sellHeldItem,
    sellExcessHeldItems,
    openHeldItemSelectModal,
    closeHeldItemSelectModal,
    equipHeldItem,
    unequipHeldItem,
    switchZukanTab,
    renderHeldItemZukan,
    getHeldItemAssignedCount,
    getHeldItemAvailableCount,
    buyFarmSlotPermit,
    changeHeldItemZukanSort,
    changeHeldItemSelectSort
} from './gacha-shop.js?v=13.4.0';

import {
    initTitle,
    filterSubjects,
    filterUnits,
    updateTitleInfo,
    updateCategoryBadges,
    openCategory,
    closeCategory,
    closeAllCategoryModals,
    hideCurrentCategoryOverlay,
    returnToCurrentCategory,
    openUnitSelection,
    closeUnitSelection,
    openRandomMenu,
    closeRandomMenu,
    openTypingMenu,
    closeTypingMenu,
    openSurvivalMenu,
    closeSurvivalMenu,
    openCalcMenu,
    closeCalcMenu,
    openRogueMenu,
    closeRogueMenu,
    openOathMenu,
    closeOathMenu,
    openReliefMenu,
    closeReliefMenu,
    openSyncMenu,
    closeSyncMenu,
    openVersionHistory,
    closeVersionHistory,
    openGiftMenu,
    closeGiftMenu,
    renderGiftList,
    receiveAllGifts,
    checkAdminGifts,
    openGiftCodeMenu,
    closeGiftCodeMenu,
    handleGiftCodeInput,
    submitGiftCode,
    applyGiftCodeReward,
    openRecord,
    closeRecord,
    renderRecord,
    addCalcRecord,
    showAppModal,
    showAlert,
    showConfirm,
    manualReloadCache,
    syncMasterDataNow,
    syncAllGradesNow,
    clearAllCacheConfirm,
    renderQuestionCacheStatus,
    GuideModule,
    generateAndDownloadIdCard,
    updateCloudSyncIndicator,
    openTransferQrScanner,
    applyTheme,
    renderThemeSelectorGrid,
    updateThemeSelectionUI,
    selectTheme,
    openSettingsModal,
    closeSettingsModal,
    switchSpecialTab
} from './ui-manager.js?v=13.4.0';

import {
    openFarmMenu,
    closeFarmMenu,
    renderFarmUI,
    openFarmSelectModal,
    closeFarmSelectModal,
    assignFarmSlot,
    removeFarmSlot,
    openFarmHelp,
    closeFarmHelp,
    addFarmExp
} from './farm-engine.js?v=13.4.0';

import {
    openTeamBattleSetup,
    closeTeamBattleSetup,
    openPartyFormation,
    closePartyFormation,
    savePartyFormation,
    changePartySort,
    selectPartySlot,
    setPartyMember,
    removePartyMember,
    renderPartyFormation,
    updateTeamBattleSetupPreview,
    initTbGradeSelect,
    filterTbSubjects,
    filterTbUnits,
    tbState,
    TB_MAX_COST,
    TB_RARITY_COST,
    TB_STAGE_ENEMY_PROBS,
    getTbCharaCost,
    calcTbPartyTotalCost,
    updatePartyCostMeter,
    generateTbEnemyTeam,
    calcTbEnemyDynamicLevel,
    getTbCharaStats,
    calcTbMaxHp,
    calcTbEnemyAtk,
    getTbAffinityMultiplier,
    getTbAffinityInfo,
    calcTbTickDamage,
    showTbCountdownCutIn,
    startTeamBattle,
    tbGameLoop,
    nextTbQuestion,
    judgeTbAnswer,
    switchTbActiveChar,
    updateTbBattleUI,
    escapeTeamBattle,
    finishTeamBattle,
    toggleTbPause,
    resumeTbGame,
    escapeTeamBattleFromPause,
    generatePartyPassword,
    openQrScanner,
    closeQrScanner,
    startTbQrScanner,
    stopTbQrScanner,
    setScannedData,
    clearScannedData
} from './special-quest-engine.js?v=13.4.0';

import {
    openAvatarEditor,
    closeAvatarEditor,
    switchAvatarTab,
    selectAvatarPart,
    updateAvatarMsg,
    randomizeAvatar,
    saveAvatarSettings,
    generateAvatarSvg,
    isAvatarPartUnlocked
} from './avatar-engine.js?v=13.4.0';

import {
    openQrShareModal,
    closeQrShareModal,
    switchQrShareTab,
    copyQrShareUrl,
    copyQrShareCode,
    startQrShareCamera,
    stopQrShareCamera,
    submitManualShareCode,
    dispatchIncomingShareUrl
} from './qr-share-core.js?v=13.4.0';

import {
    openPaintSetup,
    closePaintSetup,
    initPaintEngine,
    PaintEngine
} from './paint-engine.js?v=13.4.0';

import {
    openDefenseSetup,
    closeDefenseSetup,
    initDefenseEngine,
    DefenseEngine
} from './defense-engine.js?v=13.4.0';

import {
    openTycoonBase,
    closeTycoonBase,
    addTycoonQuizBc,
    calcTycoonBasePerQuiz,
    initTycoonEngine,
    TycoonEngine
} from './tycoon-engine.js?v=13.4.0';

import {
    openPocketSetup,
    closePocketSetup,
    initPocketEngine,
    PocketEngine
} from './pocket-engine.js?v=13.4.0';

import {
    openCraftSurvivalSetup,
    closeCraftSurvivalSetup,
    initCraftSurvivalEngine,
    CraftSurvivalEngine
} from './craft-survival-engine.js?v=13.4.0';

import {
    openMazeSetup,
    closeMazeSetup,
    initMazeEngine,
    MazeEngine
} from './maze-engine.js?v=13.4.0';

import {
    openKarutaSetup,
    closeKarutaSetup,
    initKarutaEngine,
    KarutaEngine
} from './karuta-engine.js?v=13.4.0';

import {
    openAdventureTutorial,
    closeAdventureTutorial,
    startAdventureSpotlightTour,
    stopAdventureSpotlightTour,
    resetAdventureTutorials,
    AdventureTutorial
} from './adventure-tutorial.js?v=13.4.0';

import {
    OnboardingEngine,
    openMyGradeModal,
    closeMyGradeModal,
    quickStartRecommendedNormal,
    reopenOnboardingCard
} from './onboarding.js?v=13.4.0';

// ==========================================
// インライン onclick / 動的UI互換用 window 一括バインド
// ==========================================
const globalScope = typeof window !== 'undefined' ? window : globalThis;
Object.assign(globalScope, {
    // 状態・定数
    API_URL,
    SAVE_API_URL,
    STATIC_DATA_BASE_URL,
    GRADE_STATIC_FILE_MAP,
    RARITY_CAPS,
    EVO_COST_XP,
    EVO_STOCK_REQ,
    REBORN_COST_XP,
    RARITY_ORDER,
    SKILL_TYPES,
    LV_BONUS_RATE,
    EXP_REQ,
    MAT_EXP,
    SELL_PRICES,
    HELD_ITEM_PITY_MAX,
    HELD_ITEM_SELL_PRICES,
    LOGIN_BONUS_EXP,
    MAX_ITEM_LEVEL,
    MASTER_COUNT,
    TITLES,
    MISSIONS,
    MISSION_ALL_CLEAR,
    MISSION_COMPLETE_REQUIRED,
    ROGUE_TILES,
    GUIDE_DATA,
    rawData,
    playData,
    gameState,
    dailyMissions,
    rogueData,
    runtimeState,
    initUserId,
    getSaveRevision,
    setSaveRevision,
    loadSaveData,
    saveGame,
    scheduleSaveGame,
    flushScheduledSave,

    // ユーティリティ・音響
    getRarityIndex,
    getDisplayName,
    getCharaBaseValue,
    getGradeMultiplier,
    generateCalcQuestion,
    drawRadarChart,
    audioCtx,
    updateMuteButtonsUI,
    toggleMute,
    playSE,
    playBGM,
    stopBGM,
    playMmlBGM,
    BGM_MML,
    resolveBgmUrl,

    // 通信
    uploadData,
    downloadData,
    fetchData,
    fetchStaticManifest,
    refreshMasterFromGas,
    repairInventoryRaritiesFromMaster,
    parseTransferQrPayload,
    buildConflictConfirmMessage,
    promptPendingSyncConflictIfReady,
    resolveSyncConflictNow,
    hydrateAllCachedGrades,
    clearQuestionCache,
    getQuestionCacheStatus,
    forceSyncGradeQuestions,
    forceSyncAllGrades,
    ensureGradeLoaded,
    cloudSync,

    // バトルコア
    showCutIn,
    updateUI,
    togglePause,
    resumeGame,
    retryGame,
    backToTitleFromPause,
    startCountdown,
    startTimer,
    getCharaStats,
    finishGame,
    handleResultClose,
    backToTitle,
    addSP,
    updateSpUI,
    getMainCharaSkillAttribute,
    triggerActiveSkill,
    showSkillCutIn,
    applyBattleStartHeldItemBuffs,

    // 通常・サバイバル・計算・タイピング・誓約・救済
    startNormalGameCheck,
    startGame,
    nextQuestion,
    judge,
    goToOathMenuCheck,
    goToReliefMenuCheck,
    goToOathMenuSurvivalCheck,
    goToReliefMenuSurvivalCheck,
    startSurvivalGame,
    startRandomGameCheck,
    goToOathMenuRandomCheck,
    goToReliefMenuRandomCheck,
    startRandomGame,
    startTypingGameCheck,
    goToOathMenuTypingCheck,
    goToReliefMenuTypingCheck,
    startTypingGame,
    nextTypingQuestion,
    renderTypingRomaji,
    handleTypingInput,
    startCalcGame,
    renderCalcInput,
    renderCalcProgress,
    handleCalcButton,
    submitCalcAnswer,
    nextCalcQuestion,
    startCalcTimer,
    startRevengeMode,
    toggleOath,
    toggleRelief,
    startOathGame,
    startReliefGame,

    // 探索
    addRogueLog,
    renderRogueLogs,
    startRogueMode,
    generateRogueFloor,
    drawRogueMap,
    moveRoguePlayer,
    triggerRogueRNGEvent,
    processRogueTile,
    triggerRogueShop,
    closeRogueShop,
    renderRogueShopContents,
    buyRogueHeal,
    buyRogueAtk,
    buyRogueSteps,
    getRogueEnemyChar,
    triggerRogueBattle,
    showRogueCutIn,
    updateRogueUI,
    escapeRogueConfirm,
    exitRogueSystem,
    onRogueBattleEnd,
    startRogueLoop,
    stopRogueLoop,
    resumeRogueLoop,

    // ガチャ・図鑑・ミキサー・ショップ・実績
    openGacha,
    closeGacha,
    openGachaMenu,
    closeGachaMenu,
    openZukanMenu,
    closeZukanMenu,
    openMixerMenu,
    closeMixerMenu,
    updateAllXpDisplays,
    rollGacha,
    rollGuaranteedTenGacha,
    executeGacha,
    showGachaResult,
    closeGachaResult,
    renderZukan,
    changeZukanSort,
    switchMixerRarity,
    renderMixerSlots,
    renderMixerMaterialList,
    adjustMixerMaterial,
    clearMixerSelection,
    executeMixerSynthesis,
    openCharaDetail,
    closeCharaDetail,
    equipCurrentChara,
    handleSlotEquip,
    buySlotPermit,
    useExpItem,
    executeEvolution,
    executeReincarnation,
    openEnhanceMenu,
    closeEnhanceMenu,
    renderEnhanceList,
    toggleMaterial,
    getNeededExpForMax,
    getSelectedTotalExp,
    updateEnhancePreview,
    executeBulkEnhance,
    sellCharaStock,
    openShop,
    closeShop,
    renderShop,
    switchShopTab,
    setAvatarShopFilter,
    buyItem,
    buyShopItem: buyItem,
    exchangeBook,
    renderAvatarShop,
    buyAvatarItem,
    renderThemeShop,
    buyThemeItem,
    AVATAR_SHOP_ITEMS,
    openMissions,
    closeMissions,
    getMissionCompletionSummary,
    renderMissions,
    claimMission,
    claimAllClear,
    updateMissionProgress,
    updateMissionBadge,
    openTitles,
    closeTitles,
    renderTitles,
    setTitleCategoryFilter,
    claimTitle,
    checkTitles,
    checkLoginBonus,
    closeLoginBonus,
    checkMissionDate,
    rollHeldItemGacha,
    rollGuaranteedHeldItemTenGacha,
    updateHeldItemPityUI,
    getHeldItemSellPrice,
    getExcessHeldItemSummary,
    sellHeldItem,
    sellExcessHeldItems,
    openHeldItemSelectModal,
    closeHeldItemSelectModal,
    equipHeldItem,
    unequipHeldItem,
    switchZukanTab,
    renderHeldItemZukan,
    getHeldItemAssignedCount,
    getHeldItemAvailableCount,
    buyFarmSlotPermit,
    changeHeldItemZukanSort,
    changeHeldItemSelectSort,

    // UIマネージャー・モーダル・ガイド
    initTitle,
    filterSubjects,
    filterUnits,
    updateTitleInfo,
    updateCategoryBadges,
    openCategory,
    closeCategory,
    closeAllCategoryModals,
    hideCurrentCategoryOverlay,
    returnToCurrentCategory,
    openUnitSelection,
    closeUnitSelection,
    openRandomMenu,
    closeRandomMenu,
    openTypingMenu,
    closeTypingMenu,
    openSurvivalMenu,
    closeSurvivalMenu,
    openCalcMenu,
    closeCalcMenu,
    openRogueMenu,
    closeRogueMenu,
    openOathMenu,
    closeOathMenu,
    openReliefMenu,
    closeReliefMenu,
    openSyncMenu,
    closeSyncMenu,
    openVersionHistory,
    closeVersionHistory,
    openGiftMenu,
    closeGiftMenu,
    renderGiftList,
    receiveAllGifts,
    checkAdminGifts,
    openGiftCodeMenu,
    closeGiftCodeMenu,
    handleGiftCodeInput,
    submitGiftCode,
    applyGiftCodeReward,
    openRecord,
    closeRecord,
    renderRecord,
    addCalcRecord,
    showAppModal,
    showAlert,
    showConfirm,
    manualReloadCache,
    syncMasterDataNow,
    syncAllGradesNow,
    clearAllCacheConfirm,
    renderQuestionCacheStatus,
    GuideModule,
    generateAndDownloadIdCard,
    updateCloudSyncIndicator,
    openTransferQrScanner,
    applyTheme,
    renderThemeSelectorGrid,
    updateThemeSelectionUI,
    selectTheme,
    openSettingsModal,
    closeSettingsModal,
    
    // チームバトルクエスト関連
    openTeamBattleSetup,
    closeTeamBattleSetup,
    openPartyFormation,
    closePartyFormation,
    savePartyFormation,
    changePartySort,
    selectPartySlot,
    setPartyMember,
    removePartyMember,
    renderPartyFormation,
    updateTeamBattleSetupPreview,
    initTbGradeSelect,
    filterTbSubjects,
    filterTbUnits,
    tbState,
    TB_MAX_COST,
    TB_RARITY_COST,
    TB_STAGE_ENEMY_PROBS,
    getTbCharaCost,
    calcTbPartyTotalCost,
    updatePartyCostMeter,
    generateTbEnemyTeam,
    calcTbEnemyDynamicLevel,
    getTbCharaStats,
    calcTbMaxHp,
    calcTbEnemyAtk,
    getTbAffinityMultiplier,
    getTbAffinityInfo,
    calcTbTickDamage,
    showTbCountdownCutIn,
    startTeamBattle,
    tbGameLoop,
    nextTbQuestion,
    judgeTbAnswer,
    switchTbActiveChar,
    updateTbBattleUI,
    escapeTeamBattle,
    finishTeamBattle,
    toggleTbPause,
    resumeTbGame,
    escapeTeamBattleFromPause,
    generatePartyPassword,
    openQrScanner,
    closeQrScanner,
    startTbQrScanner,
    stopTbQrScanner,
    setScannedData,
    clearScannedData,

    // アバター編集
    openAvatarEditor,
    closeAvatarEditor,
    switchAvatarTab,
    selectAvatarPart,
    updateAvatarMsg,
    randomizeAvatar,
    saveAvatarSettings,
    generateAvatarSvg,
    isAvatarPartUnlocked,

    // スタディエル育成エンジン
    StudyelEngine,

    // キャラクターファーム（牧場）エンジン
    openFarmMenu,
    closeFarmMenu,
    renderFarmUI,
    openFarmSelectModal,
    closeFarmSelectModal,
    assignFarmSlot,
    removeFarmSlot,
    openFarmHelp,
    closeFarmHelp,
    addFarmExp,

    // スペシャルクエスト2タブ切替・統一QR共有基盤
    switchSpecialTab,
    openQrShareModal,
    closeQrShareModal,
    switchQrShareTab,
    copyQrShareUrl,
    copyQrShareCode,
    startQrShareCamera,
    stopQrShareCamera,
    submitManualShareCode,

    // 新規5アドベンチャーモード（Phase 1〜5）
    openPaintSetup,
    closePaintSetup,
    PaintEngine,
    openDefenseSetup,
    closeDefenseSetup,
    DefenseEngine,
    openTycoonBase,
    closeTycoonBase,
    addTycoonQuizBc,
    calcTycoonBasePerQuiz,
    initTycoonEngine,
    TycoonEngine,
    openPocketSetup,
    closePocketSetup,
    PocketEngine,
    openCraftSurvivalSetup,
    closeCraftSurvivalSetup,
    CraftSurvivalEngine,
    openMazeSetup,
    closeMazeSetup,
    MazeEngine,
    openKarutaSetup,
    closeKarutaSetup,
    KarutaEngine,

    // アドベンチャーモード 2層チュートリアル
    openAdventureTutorial,
    closeAdventureTutorial,
    startAdventureSpotlightTour,
    stopAdventureSpotlightTour,
    resetAdventureTutorials,
    AdventureTutorial,

    // Ver 12.0.0 オンボーディングエンジン
    OnboardingEngine,
    openMyGradeModal,
    closeMyGradeModal,
    quickStartRecommendedNormal,
    reopenOnboardingCard
});

// ==========================================
// 初期化エントリーポイント
// ==========================================
let isAppInitialized = false;
async function initApp() {
    if (isAppInitialized) return;
    isAppInitialized = true;
    initUserId();
    loadSaveData();
    applyTheme(gameState.theme || 'dark');
    checkMissionDate();
    await fetchData();
    initTitle();
    OnboardingEngine.init();
    checkLoginBonus();
    
    // 環境設定モーダルの背景クリックで閉じる
    const settingsModal = document.getElementById('settings-modal-overlay');
    if (settingsModal) {
        settingsModal.addEventListener('click', (e) => {
            if (e.target === settingsModal) closeSettingsModal();
        });
    }

    // スタディエル育成エンジンの初期化とイベントリスナーバインド
    StudyelEngine.init();
    const miniBtn = document.getElementById('studyel-mini-btn');
    if (miniBtn) miniBtn.addEventListener('click', StudyelEngine.openStudyelRoom);

    const closeBtn = document.getElementById('st-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', StudyelEngine.closeStudyelRoom);

    const helpBtn = document.getElementById('btn-studyel-help');
    if (helpBtn) helpBtn.addEventListener('click', StudyelEngine.openStudyelGuide);

    const questBtn = document.getElementById('st-btn-quest');
    if (questBtn) questBtn.addEventListener('click', StudyelEngine.closeStudyelRoom);

    const equipBtn = document.getElementById('st-btn-equip');
    if (equipBtn) equipBtn.addEventListener('click', StudyelEngine.equipStudyel);

    const retireBtn = document.getElementById('st-btn-retire');
    if (retireBtn) retireBtn.addEventListener('click', StudyelEngine.retireStudyel);

    const mascotWrap = document.getElementById('st-mascot-wrap');
    if (mascotWrap) mascotWrap.addEventListener('click', StudyelEngine.onStudyelTap);

    const modalOverlay = document.getElementById('studyel-modal-overlay');
    if (modalOverlay) {
        modalOverlay.addEventListener('click', (e) => {
            if (e.target === modalOverlay) StudyelEngine.closeStudyelRoom();
        });
    }

    // アドベンチャー7モード初期化＆統一QR共有ディスパッチ登録
    initPaintEngine();
    initDefenseEngine();
    initTycoonEngine();
    initPocketEngine();
    initCraftSurvivalEngine();
    initMazeEngine();
    initKarutaEngine();
    updateCategoryBadges();

    // 統一共有URL (?sq_share=<mode>:<ver>:<payload>) の自動展開
    const handledUnifiedShare = dispatchIncomingShareUrl();
    
    // 従来URLから対戦パスワードを読み取って自動展開する処理（後方互換維持）
    const urlParams = new URLSearchParams(window.location.search);
    const tbPass = !handledUnifiedShare ? urlParams.get('tb_pass') : null;
    if (tbPass) {
        if (typeof setScannedData === 'function') {
            setScannedData(tbPass);
        } else {
            const inputEl = document.getElementById('tb-password-input');
            if (inputEl) inputEl.value = tbPass;
        }
        
        setTimeout(() => {
            if (typeof openTeamBattleSetup === 'function') {
                openTeamBattleSetup();
            }
        }, 500);
        
        window.history.replaceState(null, '', window.location.pathname);
    }
}

if (typeof window !== 'undefined') {
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        initApp();
    } else {
        document.addEventListener('DOMContentLoaded', initApp);
        window.addEventListener('load', initApp, { once: true });
    }
}

