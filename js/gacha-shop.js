// ==========================================
// js/gacha-shop.js (ガチャ・図鑑・ミキサー・ショップ・実績)
// ==========================================

import {
    gameState,
    rawData,
    RARITY_CAPS,
    EVO_COST_XP,
    EVO_STOCK_REQ,
    REBORN_COST_XP,
    RARITY_ORDER,
    LV_BONUS_RATE,
    CHARA_BASE_VALUE_CAP,
    EXP_REQ,
    MAT_EXP,
    SELL_PRICES,
    MASTER_COUNT,
    saveGame
} from './state.js?v=13.4.1';

import {
    getDisplayName,
    getCharaBaseValue,
    parseSkillTypes,
    resolveCharaSkills,
    formatCharaSkillsLabel,
    playSE,
    renderSafeImg,
    applySafeImgSrc
} from './utils.js?v=13.4.1';

import {
    showAlert,
    showConfirm,
    updateTitleInfo,
    returnToCurrentCategory,
    closeAllCategoryModals
} from './ui-manager.js?v=13.4.1';

import {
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
    checkMissionDate
} from './shop/missions-titles.js?v=13.4.1';

import {
    registerCharaDetailRefresher,
    getHeldItemZukanSortMode,
    updateHeldItemPityUI,
    updateAllXpDisplays,
    rollHeldItemGacha,
    rollGuaranteedHeldItemTenGacha,
    executeHeldItemGacha,
    showHeldItemGachaResult,
    getHeldItemAssignedCount,
    getHeldItemAvailableCount,
    changeHeldItemSelectSort,
    changeHeldItemZukanSort,
    openHeldItemSelectModal,
    closeHeldItemSelectModal,
    equipHeldItem,
    unequipHeldItem,
    getHeldItemSellPrice,
    getExcessHeldItemSummary,
    sellHeldItem,
    sellExcessHeldItems,
    renderHeldItemZukan
} from './shop/held-items.js?v=13.4.1';

import {
    SLOT_PERMIT_COSTS,
    FARM_SLOT_COST_UNIT,
    BOOK_EXCHANGE_RATES,
    AVATAR_SHOP_ITEMS,
    renderShopGoalProgressHtml,
    openShop,
    closeShop,
    switchShopTab,
    setAvatarShopFilter,
    renderShop,
    renderAvatarShop,
    buyAvatarItem,
    renderThemeShop,
    buyThemeItem,
    buySlotPermit,
    buyFarmSlotPermit,
    buyItem,
    exchangeBook
} from './shop/shop-system.js?v=13.4.1';

// Facade 後方互換 re-export (REQ-MOD01)
export {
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
    updateHeldItemPityUI,
    updateAllXpDisplays,
    rollHeldItemGacha,
    rollGuaranteedHeldItemTenGacha,
    executeHeldItemGacha,
    showHeldItemGachaResult,
    getHeldItemAssignedCount,
    getHeldItemAvailableCount,
    changeHeldItemSelectSort,
    changeHeldItemZukanSort,
    openHeldItemSelectModal,
    closeHeldItemSelectModal,
    equipHeldItem,
    unequipHeldItem,
    getHeldItemSellPrice,
    getExcessHeldItemSummary,
    sellHeldItem,
    sellExcessHeldItems,
    renderHeldItemZukan,
    SLOT_PERMIT_COSTS,
    FARM_SLOT_COST_UNIT,
    BOOK_EXCHANGE_RATES,
    AVATAR_SHOP_ITEMS,
    renderShopGoalProgressHtml,
    openShop,
    closeShop,
    switchShopTab,
    setAvatarShopFilter,
    renderShop,
    renderAvatarShop,
    buyAvatarItem,
    renderThemeShop,
    buyThemeItem,
    buySlotPermit,
    buyFarmSlotPermit,
    buyItem,
    exchangeBook
};

let selectedMaterials = {};
let viewingCharaId = null;
let zukanSortMode = 'default';

// ミキサー合成の状態管理
let currentMixerRarity = 'N';
let selectedMixerMaterials = {}; // { [charId]: number }

// ==========================================
// ガチャ・図鑑・ミキサー 画面制御
// ==========================================

/** ガチャ専用メニューを開く */
export function openGachaMenu() {
    closeAllCategoryModals();
    document.getElementById('gacha-menu-overlay')?.classList.remove('hidden');
    document.getElementById('zukan-overlay')?.classList.add('hidden');
    document.getElementById('mixer-overlay')?.classList.add('hidden');
    updateAllXpDisplays();
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.syncModalGuides === 'function') {
        window.OnboardingEngine.syncModalGuides();
    }
}

/** ガチャ専用メニューを閉じる */
export function closeGachaMenu() {
    document.getElementById('gacha-menu-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
    updateTitleInfo();
}

/** 図鑑専用メニューを開く */
export function openZukanMenu() {
    closeAllCategoryModals();
    document.getElementById('zukan-overlay')?.classList.remove('hidden');
    document.getElementById('gacha-menu-overlay')?.classList.add('hidden');
    document.getElementById('mixer-overlay')?.classList.add('hidden');
    switchZukanTab('chara');
    updateAllXpDisplays();
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.syncModalGuides === 'function') {
        window.OnboardingEngine.syncModalGuides();
    }
}

/** 図鑑専用メニューを閉じる */
export function closeZukanMenu() {
    document.getElementById('zukan-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
    updateTitleInfo();
}

/** ミキサー合成メニューを開く */
export function openMixerMenu() {
    closeAllCategoryModals();
    document.getElementById('mixer-overlay')?.classList.remove('hidden');
    document.getElementById('gacha-menu-overlay')?.classList.add('hidden');
    document.getElementById('zukan-overlay')?.classList.add('hidden');
    selectedMixerMaterials = {};
    switchMixerRarity(currentMixerRarity || 'N');
    updateAllXpDisplays();
}

/** ミキサー合成メニューを閉じる */
export function closeMixerMenu() {
    document.getElementById('mixer-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
    updateTitleInfo();
}

// 既存コードとの後方互換エイリアス
export function openGacha() {
    openGachaMenu();
}

export function closeGacha() {
    closeGachaMenu();
}

function hasAvailableGachaPool() {
    if (!Array.isArray(rawData.characters) || rawData.characters.length === 0) return false;
    return rawData.characters.some(c => {
        const rawNoGacha = c.noGacha !== undefined ? c.noGacha : c['ガチャ排出キャンセル'];
        const isNoGacha = rawNoGacha === true
            || String(rawNoGacha).trim().toUpperCase() === 'TRUE'
            || String(rawNoGacha).trim() === '1'
            || String(rawNoGacha).trim() === '○';
        if (isNoGacha || c.isBoss || c.isStudyel) return false;
        if (String(c.id).startsWith('boss_') || String(c.id).startsWith('studyel_')) return false;
        if (c.category === 'ボス') return false;
        return ['N', 'R', 'SR', 'SSR', 'UR'].includes(c.rarity);
    });
}

export async function rollGacha(times) {
    const cost = times === 10 ? 30000 : 3000;
    if (!hasAvailableGachaPool()) return showAlert("排出可能なキャラデータがありません");
    if (gameState.xp < cost) return showAlert("XPが足りません！");
    if (!(await showConfirm(`${cost} XPを消費してガチャを${times}回引きますか？`))) return;
    if (!hasAvailableGachaPool()) return showAlert("排出可能なキャラデータがありません");
    gameState.xp -= cost;
    executeGacha(times, null);
}

export async function rollGuaranteedTenGacha(targetRarity, cost) {
    if (!hasAvailableGachaPool()) return showAlert("排出可能なキャラデータがありません");
    if (gameState.xp < cost) return showAlert("XPが足りません！");
    if (!(await showConfirm(`${cost} XPを消費して【${targetRarity} 1体確定10連】を引きますか？`))) return;
    if (!hasAvailableGachaPool()) return showAlert("排出可能なキャラデータがありません");
    gameState.xp -= cost;
    executeGacha(10, targetRarity);
}

export function executeGacha(times, guaranteedRarity) {
    if (!rawData.characters || rawData.characters.length === 0) return showAlert("キャラデータがありません");
    const pool = { 'N': [], 'R': [], 'SR': [], 'SSR': [], 'UR': [] };
    rawData.characters.forEach(c => {
        const rawNoGacha = c.noGacha !== undefined ? c.noGacha : c['ガチャ排出キャンセル'];
        const isNoGacha = rawNoGacha === true
            || String(rawNoGacha).trim().toUpperCase() === 'TRUE'
            || String(rawNoGacha).trim() === '1'
            || String(rawNoGacha).trim() === '○';
        if (isNoGacha) return;
        if (c.isBoss || c.isStudyel) return;
        if (String(c.id).startsWith('boss_') || String(c.id).startsWith('studyel_')) return;
        if (c.category === 'ボス') return;
        if (pool[c.rarity]) pool[c.rarity].push(c);
    });
    const availableRarities = Object.keys(pool).filter(k => pool[k].length > 0);
    if (availableRarities.length === 0) return showAlert("排出可能なキャラデータがありません");
    
    const getRandChar = (targetRarity) => {
        let rPool = pool[targetRarity];
        if (!rPool || rPool.length === 0) {
            rPool = pool[availableRarities[availableRarities.length - 1]];
        }
        return rPool[Math.floor(Math.random() * rPool.length)];
    };

    const drawSingle = (isGuaranteed) => {
        if (isGuaranteed && guaranteedRarity) return getRandChar(guaranteedRarity);
        const rand = Math.random();
        // N: 55% / R: 30% / SR: 11% / SSR: 3.5% / UR: 0.5%
        if (rand < 0.005) return getRandChar('UR');
        if (rand < 0.040) return getRandChar('SSR');
        if (rand < 0.150) return getRandChar('SR');
        if (rand < 0.450) return getRandChar('R');
        return getRandChar('N');
    };

    const results = [];
    for (let i = 0; i < times; i++) {
        const isGuaranteed = (times === 10 && i === 9 && guaranteedRarity);
        const c = drawSingle(isGuaranteed);
        results.push(c);
        
        if (!gameState.charaInventory[c.id]) {
            gameState.charaInventory[c.id] = { level: 1, count: 1, exp: 0, currentRarity: c.rarity };
        } else {
            if (typeof gameState.charaInventory[c.id].level !== 'number' || gameState.charaInventory[c.id].level < 1) {
                gameState.charaInventory[c.id].level = 1;
            }
            gameState.charaInventory[c.id].count = (gameState.charaInventory[c.id].count || 0) + 1;
        }
    }
    
    playSE('win');
    if(typeof updateMissionProgress === 'function') updateMissionProgress('gacha', 1);
    saveGame();
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.notifyAction === 'function') {
        window.OnboardingEngine.notifyAction('gacha1', { deferModal: true });
    }
    updateTitleInfo();
    showGachaResult(results);
}

export function showGachaResult(charas) {
    const container = document.getElementById('gr-container');
    if (!container) return;
    if (charas.length === 1) {
        const c = charas[0];
        let imgTag = renderSafeImg(c.imageUrl, '📦', '', 'width:100px;height:100px;object-fit:contain;margin:10px auto;display:block;', { variant: 'full', eager: true });
        container.innerHTML = `
            <div class="gacha-result-card">
                <div class="rarity-${c.rarity}" style="font-size:1.5em; font-weight:bold;">${c.rarity}</div>
                ${imgTag}
                <div style="font-size:1.2em; font-weight:bold; color:#2c3e50;">${c.name}</div>
                <div style="font-size:0.85em; color:#7f8c8d; margin-top:5px;">${c.desc || ''}</div>
            </div>
        `;
    } else {
        let gridHtml = `<div class="gr-grid">`;
        charas.forEach((c, index) => {
            let imgTag = renderSafeImg(c.imageUrl, '📦', 'gr-mini-img', '', { variant: 'full', eager: true });
            const isLast = (index === 9);
            const extraStyle = isLast ? 'border: 2px solid #f1c40f; background: #fffbe6;' : '';
            gridHtml += `
                <div class="gr-mini-card" style="${extraStyle}">
                    <div class="rarity-${c.rarity}" style="font-size:0.8em; font-weight:bold;">${c.rarity}</div>
                    ${imgTag}
                    <div style="font-size:0.75em; font-weight:bold; color:#2c3e50; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%;">${c.name}</div>
                </div>
            `;
        });
        gridHtml += `</div>`;
        container.innerHTML = gridHtml;
    }
    document.getElementById('gacha-result-overlay')?.classList.remove('hidden');
    renderZukan();
    updateAllXpDisplays();
    checkTitles();
}

// 持ち物ガチャ関数群は js/shop/held-items.js よりインポート・再エクスポート済 (REQ-MOD01)

export function closeGachaResult() { 
    document.getElementById('gacha-result-overlay')?.classList.add('hidden'); 
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.flushPendingCelebration === 'function') {
        window.OnboardingEngine.flushPendingCelebration();
    }
}

export function renderZukan() { 
    const g = document.getElementById('zukan-grid'); 
    if(!g) return; 
    g.innerHTML = ''; 
    if(!rawData.characters) return;
    const list = [...rawData.characters];
    list.sort((a, b) => {
        const invA = gameState.charaInventory[a.id]; 
        const invB = gameState.charaInventory[b.id];
        if (zukanSortMode === 'rarity_desc' || zukanSortMode === 'rarity_asc') { 
            const rOrder = { 'UR':5, 'SSR':4, 'SR':3, 'R':2, 'N':1 }; 
            const rA = (invA && invA.currentRarity) ? invA.currentRarity : a.rarity;
            const rB = (invB && invB.currentRarity) ? invB.currentRarity : b.rarity;
            const valA = rOrder[rA] || 0; 
            const valB = rOrder[rB] || 0; 
            return zukanSortMode === 'rarity_desc' ? valB - valA : valA - valB; 
        }
        if (zukanSortMode === 'type') {
            const typeA = formatCharaSkillsLabel(a, invA);
            const typeB = formatCharaSkillsLabel(b, invB);
            return typeA.localeCompare(typeB);
        }
        if (zukanSortMode === 'level') { const lvA = invA ? invA.level : -1; const lvB = invB ? invB.level : -1; if (lvA !== lvB) return lvB - lvA; }
        if (zukanSortMode === 'stock') { const cntA = invA ? invA.count : -1; const cntB = invB ? invB.count : -1; if (cntA !== cntB) return cntB - cntA; }
        return 0;
    });
    list.forEach(c => { 
        const data = gameState.charaInventory[c.id]; 
        const isOwned = !!data; 
        const div = document.createElement('div');
        let masterClass = ''; 
        if (isOwned && data.count >= MASTER_COUNT) masterClass = 'mastered';
        div.className = `char-card ${isOwned ? 'owned' : ''} ${gameState.equipped == c.id ? 'active' : ''} ${masterClass}`;
        let visual, nameText, lvlBadge = '', stockBadge = ''; 
        let decoName = "???"; 
        if(isOwned) {
            if (typeof data.level !== 'number' || data.level < 1) data.level = 1;
            visual = renderSafeImg(c.imageUrl, '📦', 'char-img', '', { variant: 'thumb' });
            const currentRarity = data.currentRarity || c.rarity; 
            const typeLabel = formatCharaSkillsLabel(c, data, '・');
            decoName = getDisplayName(c, data); 
            nameText = `<span class="rarity-${currentRarity}">${currentRarity}</span> / ${typeLabel}`;
            lvlBadge = `<div class="char-lvl-badge">Lv.${data.level}</div>`; 
            if(data.count > 0) stockBadge = `<div class="char-stock-badge">+${data.count}</div>`;
            div.onclick = () => openCharaDetail(c.id);
        } else { 
            visual = `<div style="font-size:2em;line-height:50px;color:#bdc3c7;">?</div>`; 
            nameText = "???"; 
        }
        div.innerHTML = `${lvlBadge}${stockBadge}${visual}<div style="font-weight:bold;font-size:0.8em;">${nameText}</div><div style="font-size:0.7em; overflow:hidden; white-space:nowrap; text-overflow:ellipsis;">${decoName}</div>`;
        g.appendChild(div);
    });
}

export function changeZukanSort() {
    const sel = document.getElementById('zukan-sort-select');
    if (!sel) return;
    zukanSortMode = sel.value;
    renderZukan();
}

// ==========================================
// ミキサー合成ロジック
// ==========================================

/**
 * ミキサーの対象レアリティを切り替える
 * @param {'N'|'R'|'SR'|'SSR'} rarity - 対象レアリティ
 */
export function switchMixerRarity(rarity) {
    currentMixerRarity = rarity;
    selectedMixerMaterials = {};
    
    // タブの選択状態更新
    ['N', 'R', 'SR', 'SSR'].forEach(r => {
        const btn = document.getElementById(`mixer-tab-${r}`);
        if (btn) {
            if (r === rarity) btn.classList.add('active');
            else btn.classList.remove('active');
        }
    });

    renderMixerSlots();
    renderMixerMaterialList();
}

/**
 * ミキサー投入スロット（10枠）の描画
 */
export function renderMixerSlots() {
    const grid = document.getElementById('mixer-slots-grid');
    const countSpan = document.getElementById('mixer-selected-count');
    const execBtn = document.getElementById('btn-mixer-execute');
    if (!grid) return;

    // 選択中の素材をフラットな配列（最大10個）に展開
    const selectedList = [];
    for (const [charId, count] of Object.entries(selectedMixerMaterials)) {
        const c = rawData.characters ? rawData.characters.find(x => String(x.id) === String(charId)) : null;
        for (let i = 0; i < count; i++) {
            selectedList.push({ charId, chara: c });
        }
    }

    const totalCount = selectedList.length;
    if (countSpan) countSpan.innerText = totalCount;

    // 10枠のスロットサークルを描画
    let html = '';
    for (let i = 0; i < 10; i++) {
        if (i < totalCount) {
            const item = selectedList[i];
            const c = item.chara;
            const imgTag = c ? renderSafeImg(c.imageUrl, '📦', 'mixer-slot-img', '', { variant: 'thumb' }) : '<span>?</span>';
            html += `
                <div class="mixer-slot filled" title="${c ? c.name : ''}" onclick="adjustMixerMaterial('${item.charId}', -1)">
                    ${imgTag}
                    <div class="mixer-slot-remove">✕</div>
                </div>
            `;
        } else {
            html += `
                <div class="mixer-slot empty">
                    <span class="mixer-slot-num">${i + 1}</span>
                </div>
            `;
        }
    }
    grid.innerHTML = html;

    // 合成ボタンの活性状態
    if (execBtn) {
        if (totalCount === 10) {
            execBtn.disabled = false;
            execBtn.innerText = `🧪 合成を実行する（${currentMixerRarity} 10体 ➔ 上位レア1体）`;
        } else {
            execBtn.disabled = true;
            execBtn.innerText = `🧪 合成を実行する（残り ${10 - totalCount}体必要）`;
        }
    }
}

/**
 * ミキサー素材候補キャラ一覧の描画
 */
export function renderMixerMaterialList() {
    const listEl = document.getElementById('mixer-material-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    if (!rawData.characters) return;

    // 全体で現在選択中の総数
    const totalSelected = Object.values(selectedMixerMaterials).reduce((sum, n) => sum + n, 0);

    // 対象レアリティかつ除外条件を満たさないキャラを抽出
    const candidates = rawData.characters.filter(c => {
        // レアリティ判定
        const inv = gameState.charaInventory[c.id];
        const currentR = (inv && inv.currentRarity) ? inv.currentRarity : c.rarity;
        if (currentR !== currentMixerRarity) return false;

        // 特殊キャラ保護
        if (c.isStudyel || String(c.id).startsWith('studyel_')) return false;
        if (c.category === 'ボス' || c.isBoss || String(c.id).startsWith('boss_')) return false;
        if (c.noGacha) return false;

        // 出撃・編成中キャラ保護（メイン枠・サブ枠ともに除外）
        if (Array.isArray(gameState.equippedParty) && gameState.equippedParty.filter(Boolean).map(String).includes(String(c.id))) return false;
        if (String(gameState.equipped) === String(c.id)) return false;
        if (Array.isArray(gameState.teamParty) && gameState.teamParty.map(String).includes(String(c.id))) return false;

        // ファーム（牧場）配置中キャラ保護（除外）
        if (gameState.farm && Array.isArray(gameState.farm.slots) && gameState.farm.slots.filter(Boolean).map(String).includes(String(c.id))) return false;

        // 在庫数判定（手持ちに1体以上存在するか）
        const stockCount = inv ? inv.count : 0;
        return stockCount > 0;
    });

    if (candidates.length === 0) {
        listEl.innerHTML = `
            <div class="mixer-empty-hint">
                このレアリティ（${currentMixerRarity}）でミキサーに投入できる余剰キャラがいません。<br>
                <small class="text-gray">※装備中・編成中・ファーム配置中・特殊キャラは素材として使用できません。</small>
            </div>
        `;
        return;
    }

    candidates.forEach(c => {
        const inv = gameState.charaInventory[c.id];
        const maxStock = inv ? inv.count : 0;
        const selectedCount = selectedMixerMaterials[c.id] || 0;
        const remainingStock = maxStock - selectedCount;

        const canAdd = (totalSelected < 10) && (selectedCount < maxStock);
        const canRemove = selectedCount > 0;

        const card = document.createElement('div');
        card.className = `mixer-material-card ${selectedCount > 0 ? 'selected' : ''}`;
        
        const imgTag = renderSafeImg(c.imageUrl, '📦', 'mixer-mat-img', '', { variant: 'thumb' });

        card.innerHTML = `
            <div class="mixer-mat-visual">
                ${imgTag}
            </div>
            <div class="mixer-mat-info">
                <div class="mixer-mat-name">${c.name}</div>
                <div class="mixer-mat-stock">在庫: ${maxStock}体 (残: <span class="${remainingStock === 0 ? 'text-red font-bold' : ''}">${remainingStock}</span>)</div>
            </div>
            <div class="mixer-mat-actions">
                <button type="button" class="mixer-qty-btn btn-minus" ${canRemove ? '' : 'disabled'} onclick="adjustMixerMaterial('${c.id}', -1)">-</button>
                <span class="mixer-qty-num ${selectedCount > 0 ? 'text-orange font-bold' : ''}">${selectedCount}</span>
                <button type="button" class="mixer-qty-btn btn-plus" ${canAdd ? '' : 'disabled'} onclick="adjustMixerMaterial('${c.id}', 1)">+</button>
            </div>
        `;
        listEl.appendChild(card);
    });
}

/**
 * ミキサー素材の増減調整
 * @param {string} charId - キャラID
 * @param {number} delta - 変化量 (+1 または -1)
 */
export function adjustMixerMaterial(charId, delta) {
    const inv = gameState.charaInventory[charId];
    if (!inv || inv.count <= 0) return;

    const current = selectedMixerMaterials[charId] || 0;
    const totalSelected = Object.values(selectedMixerMaterials).reduce((sum, n) => sum + n, 0);

    if (delta > 0) {
        if (totalSelected >= 10) {
            showAlert("投入スロットは最大10体までです。");
            return;
        }
        if (current >= inv.count) {
            showAlert("これ以上投入できる在庫がありません。");
            return;
        }
    } else if (delta < 0) {
        if (current <= 0) return;
    }

    const next = current + delta;
    if (next > 0) {
        selectedMixerMaterials[charId] = next;
    } else {
        delete selectedMixerMaterials[charId];
    }

    playSE('hit');
    renderMixerSlots();
    renderMixerMaterialList();
}

/**
 * ミキサー投入選択の全解除
 */
export function clearMixerSelection() {
    selectedMixerMaterials = {};
    playSE('miss');
    renderMixerSlots();
    renderMixerMaterialList();
}

/**
 * ミキサー合成の実行
 */
export async function executeMixerSynthesis() {
    // 投入数再検証
    const totalSelected = Object.values(selectedMixerMaterials).reduce((sum, n) => sum + n, 0);
    if (totalSelected !== 10) {
        showAlert("素材キャラが10体選択されていません。");
        return;
    }

    // 在庫数再検証
    for (const [charId, count] of Object.entries(selectedMixerMaterials)) {
        const inv = gameState.charaInventory[charId];
        if (!inv || inv.count < count) {
            showAlert("素材キャラの在庫数が不足しています。画面を更新してください。");
            renderMixerMaterialList();
            return;
        }
    }

    // 次のレアリティ
    const nextRarityMap = { 'N': 'R', 'R': 'SR', 'SR': 'SSR', 'SSR': 'UR' };
    const nextRarity = nextRarityMap[currentMixerRarity];
    if (!nextRarity) {
        showAlert("これ以上上位のレアリティは合成できません。");
        return;
    }

    // 排出候補プール作成
    const pool = (rawData.characters || []).filter(c => {
        if (c.rarity !== nextRarity) return false;
        if (c.isBoss || c.isStudyel || c.noGacha) return false;
        if (String(c.id).startsWith('boss_') || String(c.id).startsWith('studyel_')) return false;
        if (c.category === 'ボス') return false;
        return true;
    });

    if (pool.length === 0) {
        showAlert(`合成先（${nextRarity}）の排出対象キャラクターが見つかりません。`);
        return;
    }

    const confirmMsg = `選択した ${currentMixerRarity} キャラ10体を消費して、\n【${nextRarity} キャラ 1体】をミキサー合成しますか？\n※消費した素材キャラは戻りません。`;
    if (!(await showConfirm(confirmMsg))) return;

    // 素材の安全な消費
    for (const [charId, count] of Object.entries(selectedMixerMaterials)) {
        const inv = gameState.charaInventory[charId];
        inv.count -= count;
        if (inv.count < 0) inv.count = 0;
    }

    // 抽選
    const resultChara = pool[Math.floor(Math.random() * pool.length)];

    // 排出キャラの付与
    if (!gameState.charaInventory[resultChara.id]) {
        gameState.charaInventory[resultChara.id] = {
            level: 1,
            count: 1,
            exp: 0,
            currentRarity: resultChara.rarity
        };
    } else {
        if (typeof gameState.charaInventory[resultChara.id].level !== 'number' || gameState.charaInventory[resultChara.id].level < 1) {
            gameState.charaInventory[resultChara.id].level = 1;
        }
        gameState.charaInventory[resultChara.id].count = (gameState.charaInventory[resultChara.id].count || 0) + 1;
    }

    // セーブと状態更新
    saveGame();
    selectedMixerMaterials = {};
    playSE('win');

    // 結果モーダルの表示
    showGachaResult([resultChara]);

    // ミキサー画面・図鑑の再描画
    renderMixerSlots();
    renderMixerMaterialList();
    renderZukan();
    updateAllXpDisplays();
}

// ==========================================
// キャラ詳細・強化合成・進化・転生
// ==========================================
export function openCharaDetail(id) { 
    viewingCharaId = id; 
    const c = rawData.characters ? rawData.characters.find(x => String(x.id) == String(id)) : null; 
    const o = gameState.charaInventory[id] || gameState.charaInventory[String(id)] || (c ? gameState.charaInventory[c.id] : null); 
    if(!c || !o) return; 
    if (typeof o.level !== 'number' || o.level < 1) o.level = 1;
    const currentR = o.currentRarity || c.rarity; 
    const currentSkills = resolveCharaSkills(c, o);
    // すでに全属性揃っているセーブデータは ['ALL'] に正規化
    if (currentSkills.includes('ALL') && Array.isArray(o.skills) && !(o.skills.length === 1 && o.skills[0] === 'ALL')) {
        o.skills = ['ALL'];
    }
    const baseVal = getCharaBaseValue(c, o, 1.0);
    
    const cdName = document.getElementById('cd-name'); 
    if(cdName) cdName.innerHTML = getDisplayName(c, o);
    const cdRarity = document.getElementById('cd-rarity'); 
    if(cdRarity) { cdRarity.innerText = currentR; cdRarity.className = "rarity-" + currentR; }
    const maxLv = RARITY_CAPS[currentR] || 10;
    const isMax = o.level >= maxLv;
    const cdLv = document.getElementById('cd-lv'); 
    if(cdLv) cdLv.innerText = 'Lv.' + o.level + ' / ' + maxLv;
    
    let skillHtml = ''; 
    currentSkills.forEach(s => { skillHtml += `<span class="skill-tag ${s}">${s}</span>`; });
    const cdType = document.getElementById('cd-type'); 
    if(cdType) cdType.innerHTML = `<div class="skill-tag-container">${skillHtml}</div>`;
    
    let val = baseVal + (o.level * LV_BONUS_RATE); 
    const cdVal = document.getElementById('cd-val'); 
    if(cdVal) cdVal.innerText = 'x' + val.toFixed(2) + (baseVal >= CHARA_BASE_VALUE_CAP ? ' (基礎MAX)' : ''); 
    const cdStock = document.getElementById('cd-stock'); 
    if(cdStock) cdStock.innerText = o.count + "個"; 
    const cdDesc = document.getElementById('cd-desc'); 
    if(cdDesc) cdDesc.innerText = c.desc || "";
    
    const detailBtnRow = document.querySelector('.detail-btn-row');
    if(detailBtnRow) {
        if (document.querySelector('.item-use-area')) document.querySelector('.item-use-area').remove();
        const canUse = !isMax;
        const smallCnt = gameState.inventory.xpBookSmall || 0;
        const medCnt = gameState.inventory.xpBookMedium || 0;
        const largeCnt = gameState.inventory.xpBookLarge || 0;
        const xlCnt = gameState.inventory.xpBookExtraLarge || 0;
        detailBtnRow.insertAdjacentHTML('beforebegin', `<div class="item-use-area"><div style="font-weight:bold; font-size:0.8em; color:#2c3e50; margin-bottom:5px;">育成アイテム</div><div class="item-use-grid-4"><button class="book-use-btn" onclick="useExpItem('xpBookSmall', 200)" ${canUse && smallCnt > 0 ? '' : 'disabled'}>小(${smallCnt})</button><button class="book-use-btn" onclick="useExpItem('xpBookMedium', 500)" ${canUse && medCnt > 0 ? '' : 'disabled'}>中(${medCnt})</button><button class="book-use-btn" onclick="useExpItem('xpBookLarge', 1000)" ${canUse && largeCnt > 0 ? '' : 'disabled'}>大(${largeCnt})</button><button class="book-use-btn book-xl" onclick="useExpItem('xpBookExtraLarge', 1500)" ${canUse && xlCnt > 0 ? '' : 'disabled'}>特大(${xlCnt})</button></div></div>`);
    }

    // 持ち物枠（HeldItems）のレンダリング
    const cardEl = document.getElementById('cd-helditem-card');
    const actWrap = document.getElementById('cd-helditem-action-wrap');
    if (cardEl) {
        const heldItemId = o.heldItem;
        const itemData = heldItemId && rawData.heldItems ? rawData.heldItems.find(it => String(it.id) === String(heldItemId)) : null;

        if (itemData) {
            cardEl.className = 'helditem-slot-card equipped';
            let iconHtml = itemData.imageUrl 
                ? renderSafeImg(itemData.imageUrl, '🧰', 'helditem-icon-img', '', { variant: 'thumb' }) 
                : '🧰';
            let valText = '';
            if (itemData.value && Number(itemData.value) !== 1.0) {
                const diff = Math.round((Number(itemData.value) - 1.0) * 100);
                valText = `${itemData.type || 'ATK'} ${diff >= 0 ? '+' : ''}${diff}%`;
            } else if (itemData.type) {
                valText = `${itemData.type}`;
            }

            let specText = '';
            if (itemData.special === 'INIT_SP_1') specText = '⚡ 開幕SP+1';
            else if (itemData.special === 'PINCH_SHIELD') specText = '🛡️ 瀕死シールド(1回)';
            else if (itemData.special) specText = `✨ ${itemData.special}`;

            cardEl.innerHTML = `
                <div class="helditem-icon-box">${iconHtml}</div>
                <div class="helditem-info-col">
                    <div class="helditem-name-row">
                        <span class="rarity-${itemData.rarity || 'N'}" style="font-size:0.75em; font-weight:bold;">${itemData.rarity || 'N'}</span>
                        <span class="helditem-name">${itemData.name || '持ち物'}</span>
                    </div>
                    ${valText ? `<div class="helditem-effect-desc">📈 効果: ${valText}</div>` : ''}
                    ${specText ? `<div class="helditem-special-desc">${specText}</div>` : ''}
                </div>
            `;

            if (actWrap) {
                actWrap.innerHTML = `
                    <button class="btn-helditem-action btn-helditem-equip" onclick="openHeldItemSelectModal('${id}')">変更</button>
                    <button class="btn-helditem-action btn-helditem-unequip" onclick="unequipHeldItem('${id}')">外す</button>
                `;
            }
        } else {
            cardEl.className = 'helditem-slot-card';
            cardEl.innerHTML = `
                <div class="helditem-icon-box">➕</div>
                <div class="helditem-empty-text" onclick="openHeldItemSelectModal('${id}')">未装備（タップして選択）</div>
            `;
            if (actWrap) {
                actWrap.innerHTML = `
                    <button class="btn-helditem-action btn-helditem-equip" onclick="openHeldItemSelectModal('${id}')">選択</button>
                `;
            }
        }
    }
    
    // 装備スロット（メイン / サブ1 / サブ2）ボタンの更新
    const party = Array.isArray(gameState.equippedParty) ? gameState.equippedParty : [(gameState.equipped || '1'), null, null];
    const unlocked = Number(gameState.unlockedSlots) || 1;

    for (let i = 0; i < 3; i++) {
        const btn = document.getElementById(`btn-equip-slot-${i}`);
        if (!btn) continue;
        const isSlotUnlocked = i < unlocked;
        const isEquippedHere = String(party[i]) === String(id);

        if (i === 0) {
            // メイン枠
            if (isEquippedHere) {
                btn.innerHTML = '✅ メイン中';
                btn.disabled = true;
                btn.className = 'slot-equip-btn slot-main active';
            } else {
                btn.innerHTML = '🛡️ メイン';
                btn.disabled = false;
                btn.className = 'slot-equip-btn slot-main';
            }
        } else {
            // サブ枠
            if (!isSlotUnlocked) {
                btn.innerHTML = `🔒 サブ${i}`;
                btn.disabled = true;
                btn.className = 'slot-equip-btn slot-sub locked';
            } else if (isEquippedHere) {
                btn.innerHTML = `❌ 外す(サブ${i})`;
                btn.disabled = false;
                btn.className = 'slot-equip-btn slot-sub unequip-active';
            } else {
                btn.innerHTML = `🗡️ サブ${i}`;
                btn.disabled = false;
                btn.className = 'slot-equip-btn slot-sub';
            }
        }
    }

    const btnEnhance = document.getElementById('btn-enhance');
    if (btnEnhance) {
        btnEnhance.disabled = isMax;
        btnEnhance.style.opacity = isMax ? "0.5" : "1.0";
        btnEnhance.style.cursor = isMax ? "not-allowed" : "pointer";
    }

    const isAssignedToFarm = gameState.farm && Array.isArray(gameState.farm.slots) && gameState.farm.slots.filter(Boolean).map(String).includes(String(id));
    const btnSell = document.getElementById('btn-sell');
    if (btnSell) {
        if (isAssignedToFarm) {
            btnSell.disabled = true;
            btnSell.style.opacity = "0.5";
            btnSell.style.cursor = "not-allowed";
            btnSell.title = "ファーム配置中のため売却不可";
        } else {
            btnSell.disabled = (o.count <= 0);
            btnSell.style.opacity = (o.count <= 0) ? "0.5" : "1.0";
            btnSell.style.cursor = (o.count <= 0) ? "not-allowed" : "pointer";
            btnSell.title = "";
        }
    }

    o.exp = Math.ceil(Number(o.exp) || 0);
    const cdExpText = document.getElementById('cd-exp-text'); 
    if(cdExpText) cdExpText.innerText = isMax ? 'MAX' : (o.exp + ' / ' + EXP_REQ); 
    const cdExpBar = document.getElementById('cd-exp-bar'); 
    if(cdExpBar) cdExpBar.style.width = isMax ? '100%' : (Math.min(100, (o.exp / EXP_REQ * 100)) + '%');
    const cdImg = document.getElementById('cd-img');
    if (cdImg) applySafeImgSrc(cdImg, c.imageUrl, 'full');
    document.getElementById('chara-detail-overlay')?.classList.remove('hidden'); 
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.syncModalGuides === 'function') {
        window.OnboardingEngine.syncModalGuides();
    }
    
    const evoContainer = document.getElementById('evo-container'); 
    if(evoContainer) {
        evoContainer.innerHTML = ''; 
        evoContainer.classList.add('hidden');
        if (o.level >= maxLv && o.count >= EVO_STOCK_REQ && currentR !== 'UR') {
            const cost = EVO_COST_XP[currentR]; 
            const btn = document.createElement('button'); 
            btn.className = 'detail-btn'; 
            btn.style.background = 'linear-gradient(to bottom, #f1c40f, #e67e22)'; 
            btn.style.borderBottom = '5px solid #d35400'; 
            btn.style.marginBottom = '10px'; 
            btn.style.height = 'auto'; 
            btn.style.minHeight = '60px'; 
            btn.style.flexDirection = 'column'; 
            btn.style.padding = '8px'; 
            btn.innerHTML = `<div style="font-weight:bold; font-size:1.1em; margin-bottom:4px;">🌟 限界突破・進化！</div><div style="font-size:0.75em; font-weight:normal;">消費: ${cost.toLocaleString()} XP ／ 素材 ${EVO_STOCK_REQ}個</div>`; 
            btn.onclick = executeEvolution; 
            evoContainer.appendChild(btn); 
            evoContainer.classList.remove('hidden');
        }
        if (currentR === 'UR' && o.level >= maxLv && o.count >= EVO_STOCK_REQ && !c.isStudyel) {
            const btn = document.createElement('button'); 
            btn.className = 'detail-btn'; 
            btn.style.background = 'linear-gradient(to right, #3498db, #8e44ad)'; 
            btn.style.borderBottom = '5px solid #5b2c6f'; 
            btn.style.marginBottom = '10px'; 
            btn.style.height = 'auto'; 
            btn.style.minHeight = '60px'; 
            btn.style.flexDirection = 'column'; 
            btn.style.padding = '8px';
            btn.innerHTML = `<div style="font-weight:bold; font-size:1.1em; margin-bottom:4px;">🪽 転生する</div><div style="font-size:0.75em; font-weight:normal;">消費: ${REBORN_COST_XP.toLocaleString()} XP ／ 素材 ${EVO_STOCK_REQ}個</div>`; 
            btn.onclick = executeReincarnation; 
            evoContainer.appendChild(btn); 
            evoContainer.classList.remove('hidden');
        }
    }
}

export function closeCharaDetail() {
    document.getElementById('chara-detail-overlay')?.classList.add('hidden');
    renderZukan();
}

/**
 * 指定装備スロット（0: メイン, 1: サブ1, 2: サブ2）への装備または解除処理
 */
export function handleSlotEquip(slotIndex) {
    if (!viewingCharaId) return;
    const unlocked = Number(gameState.unlockedSlots) || 1;
    if (slotIndex >= unlocked) {
        return showAlert("このスロットは未解放です。ショップで解放許可証を購入してください。");
    }

    if (!Array.isArray(gameState.equippedParty)) {
        gameState.equippedParty = [String(gameState.equipped || '1'), null, null];
    }

    const currentId = String(viewingCharaId);
    const isEquippedHere = String(gameState.equippedParty[slotIndex]) === currentId;

    if (isEquippedHere) {
        if (slotIndex === 0) {
            return showAlert("メイン装備枠のキャラクターは外せません。別のキャラクターをメインに装備してください。");
        } else {
            // サブ枠から外す
            gameState.equippedParty[slotIndex] = null;
            saveGame();
            updateTitleInfo();
            renderZukan();
            openCharaDetail(viewingCharaId);
            playSE('select');
            return;
        }
    }

    // 別スロットに既に装備されている場合は、重複防止のためそのスロットから自動で外す
    for (let i = 0; i < 3; i++) {
        if (String(gameState.equippedParty[i]) === currentId) {
            if (i === 0) {
                return showAlert("メイン装備中のキャラクターをサブ枠に移動することはできません。先に別のキャラをメインに装備してください。");
            }
            gameState.equippedParty[i] = null;
        }
    }

    // 指定スロットに装備
    gameState.equippedParty[slotIndex] = currentId;
    saveGame();
    updateTitleInfo();
    renderZukan();
    openCharaDetail(viewingCharaId);
    playSE('select');
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.notifyAction === 'function') {
        window.OnboardingEngine.notifyAction('nurture1');
    }
}

export function equipCurrentChara() {
    handleSlotEquip(0);
}

export async function useExpItem(itemId, _legacyGain) {
    const rate = BOOK_EXCHANGE_RATES.find(r => r.id === String(itemId || ''));
    if (!rate) return false;
    if ((gameState.inventory[rate.id] || 0) <= 0) return false;
    const officialGain = rate.gain;
    const itemName = rate.name;
    if (!(await showConfirm(`【確認】\n${itemName} を使用して、経験値を +${officialGain.toLocaleString()} しますか？`))) return false;

    const inv = gameState.charaInventory[viewingCharaId];
    const master = rawData.characters ? rawData.characters.find(c => c.id == viewingCharaId) : null;
    if (!inv) return false;
    if ((gameState.inventory[rate.id] || 0) <= 0) return false;

    const maxL = RARITY_CAPS[inv.currentRarity || (master ? master.rarity : 'N')] || 10;
    if (inv.level >= maxL) {
        showAlert("Lv.MAXです");
        return false;
    }

    gameState.inventory[rate.id]--;
    inv.exp = Math.ceil(Number(inv.exp) || 0) + Math.ceil(officialGain);

    let lvUp = 0;
    while (inv.exp >= EXP_REQ && inv.level < maxL) { inv.exp -= EXP_REQ; inv.level++; lvUp++; }
    if (inv.level >= maxL) inv.exp = 0;

    saveGame();
    playSE('start');
    checkTitles();
    if (lvUp > 0) showAlert(`レベルアップ！ Lv.${inv.level}`);
    openCharaDetail(viewingCharaId);
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.notifyAction === 'function') {
        window.OnboardingEngine.notifyAction('nurture1');
    }
    return true;
}

export async function executeEvolution() {
    const o = gameState.charaInventory[viewingCharaId];
    const c = rawData.characters ? rawData.characters.find(x => x.id == viewingCharaId) : null;
    if(!o || !c) return;
    const currentR = o.currentRarity || c.rarity;
    const maxLv = RARITY_CAPS[currentR] || 10;
    
    if (o.level < maxLv || o.count < EVO_STOCK_REQ || currentR === 'UR') return;
    
    const cost = EVO_COST_XP[currentR];
    if (gameState.xp < cost) return showAlert(`XPが足りません！\n必要: ${cost} XP`);

    const nextIdx = RARITY_ORDER.indexOf(currentR) + 1;
    const nextRarity = RARITY_ORDER[nextIdx];
    const beforeBase = getCharaBaseValue(c, o, 1.0);
    const afterBase = getCharaBaseValue(c, { ...o, currentRarity: nextRarity, isEvolved: true }, 1.0);
    const valNote = afterBase > beforeBase
        ? `\n基礎倍率: x${beforeBase.toFixed(2)} → x${afterBase.toFixed(2)}`
        : `\n基礎倍率: x${beforeBase.toFixed(2)}（上限到達済み）`;
    
    if (!(await showConfirm(`【進化確認】\n${cost} XP と素材${EVO_STOCK_REQ}個を消費して進化させますか？${valNote}`))) return;
    
    gameState.xp -= cost;
    o.count -= EVO_STOCK_REQ;
    
    o.currentRarity = nextRarity;
    o.level = 1;
    o.exp = 0;
    o.isEvolved = true;
    o.customValue = getCharaBaseValue(c, o, 1.0);
    
    gameState.stats.achieved_evolve = true;
    saveGame(); 
    playSE('win'); 
    showAlert("限界突破・進化しました！");
    openCharaDetail(viewingCharaId); 
    updateTitleInfo();
    checkTitles();
}

export async function executeReincarnation() {
    const o = gameState.charaInventory[viewingCharaId];
    const c = rawData.characters ? rawData.characters.find(x => x.id == viewingCharaId) : null;
    if(!o || !c) return;
    
    const currentR = o.currentRarity || c.rarity;
    const maxLv = RARITY_CAPS[currentR] || 30;
    if (currentR !== 'UR' || o.level < maxLv || o.count < EVO_STOCK_REQ) return;
    
    if (gameState.xp < REBORN_COST_XP) return showAlert(`XPが足りません！\n必要: ${REBORN_COST_XP} XP`);

    const nextReinc = (o.reincarnationCount || 0) + 1;
    const beforeBase = getCharaBaseValue(c, o, 1.0);
    const afterBase = getCharaBaseValue(c, { ...o, reincarnationCount: nextReinc }, 1.0);
    const valNote = afterBase > beforeBase
        ? `\n基礎倍率: x${beforeBase.toFixed(2)} → x${afterBase.toFixed(2)}（上限 x${CHARA_BASE_VALUE_CAP.toFixed(2)}）`
        : `\n※基礎倍率は上限(x${CHARA_BASE_VALUE_CAP.toFixed(2)})に達していますが、スキル習得や転生記録の更新は行えます`;
    
    if (!(await showConfirm(`【転生確認】\n${REBORN_COST_XP} XP と素材${EVO_STOCK_REQ}個を消費して転生させますか？\n(レベルは1に戻り、新たなスキルを習得します)${valNote}`))) return;
    
    gameState.xp -= REBORN_COST_XP;
    o.count -= EVO_STOCK_REQ;
    o.level = 1;
    o.exp = 0;
    o.reincarnationCount = nextReinc;
    o.customValue = getCharaBaseValue(c, o, 1.0);
    
    // 現在の所持属性を個別配列に分解（"TIME,ATK" などの複合表記も正確に分解）
    const existingSkills = parseSkillTypes(
        (Array.isArray(o.skills) && o.skills.length > 0) ? [o.skills, c.type] : c.type,
        false
    );

    if (existingSkills.includes('ALL')) {
        o.skills = ['ALL'];
    } else {
        const availableSkills = ['ATK', 'TIME', 'EXP'].filter(s => !existingSkills.includes(s));
        if (availableSkills.length > 0) {
            existingSkills.push(availableSkills[Math.floor(Math.random() * availableSkills.length)]);
        }
        // 全属性（ATK / TIME / EXP すべて）が揃った時点で ['ALL'] に統合
        o.skills = parseSkillTypes(existingSkills, true);
    }
    
    gameState.stats.achieved_reborn = true;
    saveGame(); 
    playSE('win'); 
    showAlert("転生に成功しました！新たな力を得ました。");
    openCharaDetail(viewingCharaId); 
    updateTitleInfo();
    checkTitles();
}

export function openEnhanceMenu() { 
    const t = gameState.charaInventory[viewingCharaId]; 
    const chara = rawData.characters ? rawData.characters.find(x => x.id === viewingCharaId) : null; 
    if (!t || !chara) return;
    const currentR = t.currentRarity || chara.rarity; 
    const maxLv = RARITY_CAPS[currentR] || 10;
    if (t.level >= maxLv) return showAlert("すでにLv.MAXです");
    selectedMaterials = {}; 
    document.getElementById('material-select-overlay')?.classList.remove('hidden'); 
    document.getElementById('chara-detail-overlay')?.classList.add('hidden'); 
    renderEnhanceList(); 
}

export function closeEnhanceMenu() {
    document.getElementById('material-select-overlay')?.classList.add('hidden');
    selectedMaterials = {};
    if (viewingCharaId) {
        openCharaDetail(viewingCharaId);
    } else {
        document.getElementById('chara-detail-overlay')?.classList.remove('hidden');
    }
}

export function renderEnhanceList() {
    const list = document.getElementById('material-list'); 
    if(!list) return; 
    list.innerHTML = ''; 
    let totalGain = 0;
    if(!rawData.characters) return;
    rawData.characters.forEach(c => {
        if (c.id === viewingCharaId) return; 
        // ファーム配置中キャラ保護（除外）
        if (gameState.farm && Array.isArray(gameState.farm.slots) && gameState.farm.slots.filter(Boolean).map(String).includes(String(c.id))) return;
        const inv = gameState.charaInventory[c.id]; 
        if (!inv || inv.count <= 0) return;
        const selectCount = selectedMaterials[c.id] || 0; 
        const expVal = MAT_EXP[c.rarity] || 25; 
        if(selectCount > 0) totalGain += (expVal * selectCount);
        let visual = renderSafeImg(c.imageUrl, '📦', '', 'width:40px;height:40px;', { variant: 'thumb' });
        let activeClass = selectCount > 0 ? 'selected' : ''; 
        let badge = selectCount > 0 ? `<div class="mat-select-badge">${selectCount}</div>` : '';
        list.innerHTML += `<div class="mat-card ${activeClass}" onclick="toggleMaterial('${c.id}', ${inv.count})">${badge}<div class="rarity-${c.rarity}">${c.rarity}</div>${visual}<div style="font-weight:bold; font-size:0.8em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${c.name}</div><div style="font-size:0.7em;">所持: ${inv.count}</div><div class="mat-exp-val">+${expVal}</div></div>`;
    });
    updateEnhancePreview(totalGain);
}

export function toggleMaterial(id, maxCount) { 
    const t = gameState.charaInventory[viewingCharaId];
    const chara = rawData.characters ? rawData.characters.find(x => x.id === viewingCharaId) : null;
    if (!t || !chara) return;
    const currentR = t.currentRarity || chara.rarity;
    const neededExp = getNeededExpForMax(t, currentR);

    if (!selectedMaterials[id]) selectedMaterials[id] = 0; 
    const currentGain = getSelectedTotalExp();

    if (selectedMaterials[id] >= maxCount || currentGain >= neededExp) {
        selectedMaterials[id] = 0;
    } else {
        selectedMaterials[id]++;
    }
    renderEnhanceList(); 
}

export function getNeededExpForMax(t, currentR) {
    const maxLv = RARITY_CAPS[currentR] || 10;
    if (t.level >= maxLv) return 0;
    return ((maxLv - t.level) * EXP_REQ) - Math.ceil(Number(t.exp) || 0);
}

export function getSelectedTotalExp() {
    let total = 0;
    if (!rawData.characters) return 0;
    Object.keys(selectedMaterials).forEach(id => {
        const cnt = selectedMaterials[id] || 0;
        if (cnt > 0) {
            const matChar = rawData.characters.find(c => c.id === id);
            const expVal = matChar ? (MAT_EXP[matChar.rarity] || 25) : 25;
            total += (expVal * cnt);
        }
    });
    return total;
}

export function updateEnhancePreview(gainExp) {
    const enhanceTotal = document.getElementById('enhance-total-exp'); 
    if(enhanceTotal) enhanceTotal.innerText = gainExp;
    const t = gameState.charaInventory[viewingCharaId]; 
    const chara = rawData.characters ? rawData.characters.find(x => x.id === viewingCharaId) : null; 
    if (!t || !chara) return;
    const currentR = t.currentRarity || chara.rarity; 
    const maxLv = RARITY_CAPS[currentR] || 10;
    let simExp = Math.ceil(Number(t.exp) || 0) + Math.ceil(Number(gainExp) || 0); 
    let simLv = t.level;
    while (simExp >= EXP_REQ && simLv < maxLv) { simExp -= EXP_REQ; simLv++; }
    if (simLv >= maxLv) simExp = 0;

    const preview = document.getElementById('enhance-lv-preview');
    if(!preview) return;
    if (simLv >= maxLv) { 
        preview.innerHTML = `Lv.${t.level} <span style="font-weight:bold; color:#e74c3c;">➞ Lv.${maxLv} (MAX)</span>`; 
    } else if (simLv > t.level) { 
        preview.innerHTML = `Lv.${t.level} <span style="font-weight:bold; color:#e67e22;">➞ Lv.${simLv}</span> (あと${EXP_REQ - simExp})`; 
    } else { 
        preview.innerText = `Lv.${t.level} (あと${EXP_REQ - simExp})`; 
        preview.style.color = '#7f8c8d'; 
    }
}

export async function executeBulkEnhance() {
    const totalSelected = Object.values(selectedMaterials).reduce((a, b) => a + b, 0); 
    if (totalSelected === 0) return showAlert("素材を選択してください");
    
    const t = gameState.charaInventory[viewingCharaId]; 
    const chara = rawData.characters ? rawData.characters.find(x => x.id === viewingCharaId) : null;
    if (!t || !chara) return;
    const currentR = t.currentRarity || (chara ? chara.rarity : 'N'); 
    const maxLv = RARITY_CAPS[currentR] || 10;
    if (t.level >= maxLv) return showAlert("すでにLv.MAXです");

    let totalGain = 0; 
    Object.keys(selectedMaterials).forEach(id => { 
        const count = selectedMaterials[id]; 
        if (count > 0 && rawData.characters) { 
            const matChar = rawData.characters.find(c => c.id === id); 
            if(matChar) { const expVal = MAT_EXP[matChar.rarity] || 25; totalGain += (expVal * count); } 
        } 
    });

    if (!(await showConfirm(`選択した素材（最大${totalSelected}体）を消費して強化しますか？\n獲得EXP: +${totalGain}`))) return;
    
    let usedCount = 0;
    let actualExpGained = 0;
    let lvUpCount = 0;

    for (const id of Object.keys(selectedMaterials)) {
        let count = selectedMaterials[id] || 0;
        const matChar = rawData.characters ? rawData.characters.find(c => c.id === id) : null;
        const expVal = matChar ? (MAT_EXP[matChar.rarity] || 25) : 25;

        while (count > 0 && t.level < maxLv) {
            if (gameState.charaInventory[id] && gameState.charaInventory[id].count > 0) {
                gameState.charaInventory[id].count--;
                count--;
                usedCount++;
                actualExpGained += expVal;
                t.exp = Math.ceil(Number(t.exp) || 0) + expVal;

                while (t.exp >= EXP_REQ && t.level < maxLv) {
                    t.exp -= EXP_REQ;
                    t.level++;
                    lvUpCount++;
                }
                if (t.level >= maxLv) {
                    t.exp = 0;
                    break;
                }
            } else {
                break;
            }
        }
    }

    updateMissionProgress('enhance', 1); 
    checkTitles(); 
    saveGame();
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.notifyAction === 'function') {
        window.OnboardingEngine.notifyAction('nurture1', { deferModal: true });
    }
    
    const isNowMax = t.level >= maxLv;
    let msg = `強化完了！\n経験値 +${actualExpGained} を獲得しました。`;
    if (lvUpCount > 0) msg += `\nレベルが Lv.${t.level} に上がりました！`;
    if (isNowMax) msg += `\n🎉 Lv.MAXに到達しました！`;
    if (usedCount < totalSelected) msg += `\n（Lv.MAXに到達したため、余剰の素材${totalSelected - usedCount}体は消費されずに残りました）`;
    
    showAlert(msg);
    selectedMaterials = {}; 
    renderEnhanceList(); 
    updateEnhancePreview(0);
    
    if(chara) {
        const cdLv = document.getElementById('cd-lv'); if(cdLv) cdLv.innerText = 'Lv.' + t.level + ' / ' + maxLv; 
        const cdExpText = document.getElementById('cd-exp-text'); if(cdExpText) cdExpText.innerText = isNowMax ? 'MAX' : (t.exp + ' / ' + EXP_REQ); 
        const cdExpBar = document.getElementById('cd-exp-bar'); if(cdExpBar) cdExpBar.style.width = isNowMax ? '100%' : (Math.min(100, (t.exp / EXP_REQ * 100)) + '%');
        const baseVal = getCharaBaseValue(chara, t, 1.0); 
        const cdVal = document.getElementById('cd-val'); if(cdVal) cdVal.innerText='x'+(baseVal+(t.level*LV_BONUS_RATE)).toFixed(2) + (baseVal >= CHARA_BASE_VALUE_CAP ? ' (基礎MAX)' : '');
        const btnEnhance = document.getElementById('btn-enhance');
        if (btnEnhance) {
            btnEnhance.disabled = isNowMax;
            btnEnhance.style.opacity = isNowMax ? "0.5" : "1.0";
            btnEnhance.style.cursor = isNowMax ? "not-allowed" : "pointer";
        }
    }
}

export async function sellCharaStock() { 
    const o = gameState.charaInventory[viewingCharaId]; 
    const c = rawData.characters ? rawData.characters.find(x => x.id == viewingCharaId) : null;
    if (!o || o.count <= 0) return;

    // ファーム配置中キャラ保護ガード
    if (gameState.farm && Array.isArray(gameState.farm.slots) && gameState.farm.slots.filter(Boolean).map(String).includes(String(viewingCharaId))) {
        return showAlert('このキャラクターはファーム（牧場）に配置されているため、素材売却できません。先にファームから外してください。');
    }

    const currentR = o.currentRarity || (c ? c.rarity : 'N');
    const price = (typeof SELL_PRICES !== 'undefined' && SELL_PRICES[currentR]) ? SELL_PRICES[currentR] : 250;
    if (!(await showConfirm(`素材を1体売却して ${price} XPを獲得しますか？`))) return; 
    o.count--; 
    gameState.xp += price; 
    saveGame(); 
    openCharaDetail(viewingCharaId); 
    updateAllXpDisplays();
}

// ==========================================
// 図鑑タブ切替 ＆ 持ち物詳細リフレッシュ登録 (Facade)
// ==========================================
let currentZukanTab = 'chara';

export function switchZukanTab(tab) {
    currentZukanTab = tab;
    const btnChara = document.getElementById('zukan-tab-chara');
    const btnHeld = document.getElementById('zukan-tab-helditem');
    const gridChara = document.getElementById('zukan-grid');
    const gridHeld = document.getElementById('helditem-zukan-grid');
    const titleEl = document.getElementById('zukan-modal-title');
    const charaSort = document.getElementById('zukan-sort-select');
    const heldSort = document.getElementById('helditem-zukan-sort-select');

    if (tab === 'chara') {
        btnChara?.classList.add('active');
        btnHeld?.classList.remove('active');
        gridChara?.classList.remove('hidden');
        gridHeld?.classList.add('hidden');
        if (titleEl) titleEl.innerText = '📖 文房具キャラ図鑑';
        if (charaSort) charaSort.classList.remove('hidden');
        if (heldSort) heldSort.classList.add('hidden');
        renderZukan();
    } else {
        btnChara?.classList.remove('active');
        btnHeld?.classList.add('active');
        gridChara?.classList.add('hidden');
        gridHeld?.classList.remove('hidden');
        if (titleEl) titleEl.innerText = '🧰 持ち物図鑑';
        if (charaSort) charaSort.classList.add('hidden');
        if (heldSort) {
            heldSort.classList.remove('hidden');
            heldSort.value = getHeldItemZukanSortMode();
        }
        renderHeldItemZukan();
    }
}

registerCharaDetailRefresher(openCharaDetail);
