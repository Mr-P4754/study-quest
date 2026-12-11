// ============================================================================
// js/shop/held-items.js
// Ver 13.1.0: 持ち物ガチャ・天井・着脱・個別/余剰売却・持ち物図鑑モジュール
// （js/gacha-shop.js から責務分離・Facade経由で100%後方互換）
// ============================================================================

import {
    gameState,
    rawData,
    HELD_ITEM_PITY_MAX,
    HELD_ITEM_SELL_PRICES,
    saveGame
} from '../state.js?v=13.1.0';

import {
    playSE,
    renderSafeImg
} from '../utils.js?v=13.1.0';

import { cloudSync } from '../api.js?v=13.1.0';

import {
    showAlert,
    showConfirm,
    updateTitleInfo
} from '../ui-manager.js?v=13.1.0';

import {
    updateMissionProgress,
    checkTitles
} from './missions-titles.js?v=13.1.0';

let selectingCharaIdForHeldItem = null;
let heldItemSelectSortMode = 'rarity_desc';
let heldItemZukanSortMode = 'rarity_desc';
let charaDetailRefreshHandler = null;

export function registerCharaDetailRefresher(fn) {
    if (typeof fn === 'function') charaDetailRefreshHandler = fn;
}

export function getHeldItemZukanSortMode() {
    return heldItemZukanSortMode;
}

function refreshCharaDetailModal(charaId) {
    if (typeof charaDetailRefreshHandler === 'function') {
        charaDetailRefreshHandler(charaId);
    } else if (typeof window !== 'undefined' && typeof window.openCharaDetail === 'function') {
        window.openCharaDetail(charaId);
    }
}

/**
 * 持ち物ガチャのUR確定天井カウンター表示を同期
 */
export function updateHeldItemPityUI() {
    const el = document.getElementById('helditem-pity-info');
    if (!el) return;
    const pity = Math.max(0, Math.min(HELD_ITEM_PITY_MAX, parseInt(gameState.heldItemPityCount, 10) || 0));
    const remain = Math.max(1, HELD_ITEM_PITY_MAX - pity);
    el.textContent = `✨ UR確定天井まで あと ${remain} 回（現在 ${pity} / ${HELD_ITEM_PITY_MAX}）`;
}

/**
 * 全画面のXP表示を一括同期するヘルパー関数
 */
export function updateAllXpDisplays() {
    const xpStr = Number(gameState.xp).toLocaleString();
    const ids = ['gacha-xp', 'gacha-menu-xp', 'zukan-xp', 'mixer-xp', 'shop-xp', 'title-xp'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerText = xpStr;
    });
    updateHeldItemPityUI();
    updateTitleInfo();
}

/**
 * 持ち物ガチャ（1回 2,000 XP / 10連 20,000 XP：10枠目SR以上確定）
 */
export async function rollHeldItemGacha(times) {
    const count = times === 10 ? 10 : 1;
    const cost = count === 10 ? 20000 : 2000;
    if (!rawData.heldItems || rawData.heldItems.length === 0) return showAlert('持ち物データがありません');
    if (gameState.xp < cost) return showAlert('XPが足りません！');
    const label = count === 10 ? '持ち物ガチャ10連（10枠目SR以上確定）' : '持ち物ガチャを1回';
    if (!(await showConfirm(`${cost.toLocaleString()} XPを消費して${label}を引きますか？`))) return;
    if (!rawData.heldItems || rawData.heldItems.length === 0) return showAlert('持ち物データがありません');
    if (gameState.xp < cost) return showAlert('XPが足りません！');
    gameState.xp -= cost;
    executeHeldItemGacha(count);
}

/**
 * 持ち物 SSR以上確定 10連ガチャ（固定 60,000 XP：10枠目 SSR 80% / UR 20%）
 */
export async function rollGuaranteedHeldItemTenGacha() {
    const finalCost = 60000;
    if (!rawData.heldItems || rawData.heldItems.length === 0) return showAlert('持ち物データがありません');
    if (gameState.xp < finalCost) return showAlert('XPが足りません！');
    if (!(await showConfirm(`${finalCost.toLocaleString()} XPを消費して【持ち物 SSR以上 1個確定10連】を引きますか？`))) return;
    if (!rawData.heldItems || rawData.heldItems.length === 0) return showAlert('持ち物データがありません');
    if (gameState.xp < finalCost) return showAlert('XPが足りません！');
    gameState.xp -= finalCost;
    executeHeldItemGacha(10, { guaranteedRarity: 'SSR' });
}

/**
 * 持ち物ガチャの抽選実行ロジック
 * - 通常10連: 10枠目が SR以上確定（SR 75% / SSR 20% / UR 5%）
 * - SSR以上確定10連: 10枠目が SSR以上確定（SSR 80% / UR 20%）
 * - 50連 UR確定天井（未所持UR優先、UR排出時は天井リセット）
 */
export function executeHeldItemGacha(times, options = {}) {
    if (!rawData.heldItems || rawData.heldItems.length === 0) {
        showAlert('持ち物データがありません');
        return [];
    }
    const pool = { 'N': [], 'R': [], 'SR': [], 'SSR': [], 'UR': [] };
    rawData.heldItems.forEach(item => {
        const r = item.rarity || 'N';
        if (pool[r]) pool[r].push(item);
        else pool['N'].push(item);
    });

    const getRandItem = (targetRarity, { preferUnowned = false } = {}) => {
        let rPool = pool[targetRarity];
        if (!rPool || rPool.length === 0) {
            const available = ['N', 'R', 'SR', 'SSR', 'UR'].filter(k => pool[k].length > 0);
            if (available.length === 0) return rawData.heldItems[0];
            rPool = pool[available[available.length - 1]];
        }
        if (preferUnowned) {
            const unowned = rPool.filter(item => {
                const inv = gameState.heldItemInventory && gameState.heldItemInventory[String(item.id)];
                return !inv || (Number(inv.count) || 0) <= 0;
            });
            if (unowned.length > 0) {
                return unowned[Math.floor(Math.random() * unowned.length)];
            }
        }
        return rPool[Math.floor(Math.random() * rPool.length)];
    };

    const drawNormalSingle = () => {
        const rand = Math.random();
        if (rand < 0.01) return getRandItem('UR');
        if (rand < 0.06) return getRandItem('SSR');
        if (rand < 0.20) return getRandItem('SR');
        if (rand < 0.50) return getRandItem('R');
        return getRandItem('N');
    };

    const drawSrPlusSingle = () => {
        const rand = Math.random();
        if (rand < 0.05) return getRandItem('UR');
        if (rand < 0.25) return getRandItem('SSR');
        return getRandItem('SR');
    };

    const drawSsrPlusSingle = () => {
        const rand = Math.random();
        if (rand < 0.20) return getRandItem('UR');
        return getRandItem('SSR');
    };

    if (!gameState.heldItemInventory) gameState.heldItemInventory = {};
    let pityCount = Math.max(0, Math.min(HELD_ITEM_PITY_MAX, parseInt(gameState.heldItemPityCount, 10) || 0));
    const guaranteedRarity = options && options.guaranteedRarity ? options.guaranteedRarity : null;

    const results = [];
    for (let i = 0; i < times; i++) {
        pityCount += 1;
        const isPityUr = pityCount >= HELD_ITEM_PITY_MAX;
        let item;

        if (isPityUr) {
            item = getRandItem('UR', { preferUnowned: true });
            pityCount = 0;
        } else {
            const isTenthSlot = (times === 10 && i === 9);
            if (isTenthSlot && guaranteedRarity === 'SSR') {
                item = drawSsrPlusSingle();
            } else if (isTenthSlot) {
                item = drawSrPlusSingle();
            } else {
                item = drawNormalSingle();
            }
            if ((item.rarity || 'N') === 'UR') {
                pityCount = 0;
            }
        }

        const resultItem = isPityUr ? { ...item, _isPityUr: true } : { ...item };
        results.push(resultItem);

        const itemId = String(item.id);
        if (!gameState.heldItemInventory[itemId]) {
            gameState.heldItemInventory[itemId] = { count: 1 };
        } else {
            gameState.heldItemInventory[itemId].count = (gameState.heldItemInventory[itemId].count || 0) + 1;
        }
    }

    gameState.heldItemPityCount = pityCount;

    playSE('win');
    if (typeof updateMissionProgress === 'function') updateMissionProgress('gacha', 1);
    saveGame();
    if (cloudSync) cloudSync.requestSync();
    if (typeof window !== 'undefined' && window.OnboardingEngine && typeof window.OnboardingEngine.notifyAction === 'function') {
        window.OnboardingEngine.notifyAction('gacha1', { deferModal: true });
    }
    updateAllXpDisplays();
    showHeldItemGachaResult(results);
    return results;
}

/**
 * 持ち物ガチャの結果モーダル表示
 */
export function showHeldItemGachaResult(items) {
    const container = document.getElementById('gr-container');
    if (!container) return;
    if (items.length === 1) {
        const item = items[0];
        const imgTag = renderSafeImg(item.imageUrl, '🧰', '', 'width:100px;height:100px;object-fit:contain;margin:10px auto;display:block;', { variant: 'full', eager: true });
        let valText = '';
        if (item.value && Number(item.value) !== 1.0) {
            const diff = Math.round((Number(item.value) - 1.0) * 100);
            valText = `${item.type || 'ATK'} ${diff >= 0 ? '+' : ''}${diff}%`;
        }
        container.innerHTML = `
            <div class="gacha-result-card">
                ${item._isPityUr ? '<div class="helditem-pity-badge">🌟 天井UR確定！</div>' : ''}
                <div class="rarity-${item.rarity || 'N'}" style="font-size:1.5em; font-weight:bold;">${item.rarity || 'N'}</div>
                ${imgTag}
                <div style="font-size:1.2em; font-weight:bold; color:#2c3e50;">${item.name}</div>
                ${valText ? `<div style="font-size:0.9em; font-weight:bold; color:#2563eb; margin-top:4px;">${valText}</div>` : ''}
                ${item.special ? `<div style="font-size:0.85em; font-weight:bold; color:#d97706; margin-top:2px;">✨ ${item.special}</div>` : ''}
                <div style="font-size:0.85em; color:#7f8c8d; margin-top:5px;">${item.desc || ''}</div>
                <div style="font-size:0.8em; color:#16a34a; font-weight:bold; margin-top:8px;">所持数: ${gameState.heldItemInventory[item.id]?.count || 1}個</div>
            </div>
        `;
    } else {
        let gridHtml = `<div class="gr-grid">`;
        items.forEach((item, index) => {
            const imgTag = renderSafeImg(item.imageUrl, '🧰', 'gr-mini-img', '', { variant: 'full', eager: true });
            const isLast = (index === 9);
            const extraStyle = item._isPityUr
                ? 'border: 2px solid #f59e0b; background: #fffbeb;'
                : (isLast ? 'border: 2px solid #f1c40f; background: #fffbe6;' : '');
            gridHtml += `
                <div class="gr-mini-card" style="${extraStyle}">
                    ${item._isPityUr ? '<div class="helditem-pity-badge">🌟 天井UR確定！</div>' : ''}
                    <div class="rarity-${item.rarity || 'N'}" style="font-size:0.8em; font-weight:bold;">${item.rarity || 'N'}</div>
                    ${imgTag}
                    <div style="font-size:0.75em; font-weight:bold; color:#2c3e50; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%;">${item.name}</div>
                    <div style="font-size:0.7em; color:#64748b;">所持: ${gameState.heldItemInventory[item.id]?.count || 1}個</div>
                </div>
            `;
        });
        gridHtml += `</div>`;
        container.innerHTML = gridHtml;
    }
    document.getElementById('gacha-result-overlay')?.classList.remove('hidden');
    renderHeldItemZukan();
    updateAllXpDisplays();
    checkTitles();
}

/**
 * 特定持ち物の全キャラ合計装備数を算出
 */
export function getHeldItemAssignedCount(itemId) {
    if (!gameState.charaInventory) return 0;
    return Object.values(gameState.charaInventory).filter(c => c && String(c.heldItem) === String(itemId)).length;
}

/**
 * 特定持ち物の未装備在庫数を算出
 */
export function getHeldItemAvailableCount(itemId) {
    const total = gameState.heldItemInventory && gameState.heldItemInventory[itemId] ? (Number(gameState.heldItemInventory[itemId].count) || 0) : 0;
    const assigned = getHeldItemAssignedCount(itemId);
    return Math.max(0, total - assigned);
}

/**
 * 持ち物選択モーダルの並び順変更
 */
export function changeHeldItemSelectSort() {
    const sel = document.getElementById('helditem-select-sort');
    if (!sel) return;
    heldItemSelectSortMode = sel.value;
    if (selectingCharaIdForHeldItem) {
        openHeldItemSelectModal(selectingCharaIdForHeldItem);
    }
}

/**
 * 持ち物図鑑の並び順変更
 */
export function changeHeldItemZukanSort() {
    const sel = document.getElementById('helditem-zukan-sort-select');
    if (!sel) return;
    heldItemZukanSortMode = sel.value;
    renderHeldItemZukan();
}

/**
 * 持ち物選択モーダルを開く
 */
export function openHeldItemSelectModal(charaId) {
    selectingCharaIdForHeldItem = charaId;
    const listEl = document.getElementById('helditem-select-list');
    if (!listEl) return;

    const sortSel = document.getElementById('helditem-select-sort');
    if (sortSel) sortSel.value = heldItemSelectSortMode;

    listEl.innerHTML = '';
    const userChara = gameState.charaInventory ? gameState.charaInventory[charaId] : null;
    const currentEquippedId = userChara ? userChara.heldItem : null;

    const allHeld = rawData.heldItems || [];
    const availableItems = allHeld.filter(item => {
        const avail = getHeldItemAvailableCount(item.id);
        const isCurrentlyEquippedByThis = String(currentEquippedId) === String(item.id);
        return avail > 0 || isCurrentlyEquippedByThis;
    });

    const rOrder = { 'UR': 5, 'SSR': 4, 'SR': 3, 'R': 2, 'N': 1 };
    availableItems.sort((a, b) => {
        const availA = getHeldItemAvailableCount(a.id);
        const availB = getHeldItemAvailableCount(b.id);
        if (heldItemSelectSortMode === 'rarity_desc' || heldItemSelectSortMode === 'rarity_asc') {
            const valA = rOrder[a.rarity] || 0;
            const valB = rOrder[b.rarity] || 0;
            if (valA !== valB) {
                return heldItemSelectSortMode === 'rarity_desc' ? valB - valA : valA - valB;
            }
        }
        if (heldItemSelectSortMode === 'stock') {
            if (availA !== availB) return availB - availA;
        }
        return 0;
    });

    if (availableItems.length === 0) {
        listEl.innerHTML = `
            <div style="text-align:center; padding:30px 10px; color:#64748b;">
                <div style="font-size:2em; margin-bottom:8px;">🧰</div>
                <div style="font-weight:bold; font-size:0.9em;">装備可能な持ち物がありません</div>
                <div style="font-size:0.75em; margin-top:5px; color:#94a3b8;">ガチャで持ち物を手に入れよう！</div>
            </div>
        `;
    } else {
        availableItems.forEach(item => {
            const avail = getHeldItemAvailableCount(item.id);
            const isEquippedHere = String(currentEquippedId) === String(item.id);
            const iconHtml = item.imageUrl ? renderSafeImg(item.imageUrl, '🧰', 'helditem-icon-img', '', { variant: 'thumb' }) : '🧰';

            let valText = '';
            if (item.value && Number(item.value) !== 1.0) {
                const diff = Math.round((Number(item.value) - 1.0) * 100);
                valText = `${item.type || 'ATK'} ${diff >= 0 ? '+' : ''}${diff}%`;
            } else if (item.type) {
                valText = `${item.type}`;
            }

            let specText = '';
            if (item.special === 'INIT_SP_1') specText = '⚡ 開幕SP+1';
            else if (item.special === 'PINCH_SHIELD') specText = '🛡️ 瀕死シールド(1回)';
            else if (item.special) specText = `✨ ${item.special}`;

            const card = document.createElement('div');
            card.className = 'helditem-select-card';
            card.innerHTML = `
                <div class="helditem-visual-col">
                    <div class="helditem-icon-box">${iconHtml}</div>
                    <span class="helditem-stock-tag ${avail > 0 ? 'available' : ''}">未装備: ${avail}個</span>
                    ${isEquippedHere ? '<span class="helditem-equipped-badge">装備中</span>' : ''}
                </div>
                <div class="helditem-info-col">
                    <div class="helditem-name-row">
                        <span class="rarity-${item.rarity || 'N'}" style="font-size:0.75em; font-weight:bold;">${item.rarity || 'N'}</span>
                        <span class="helditem-name">${item.name}</span>
                    </div>
                    ${valText ? `<div class="helditem-effect-desc">📈 効果: ${valText}</div>` : ''}
                    ${specText ? `<div class="helditem-special-desc">${specText}</div>` : ''}
                    <div class="helditem-flavor-desc">${item.desc || ''}</div>
                </div>
            `;
            card.onclick = () => equipHeldItem(charaId, item.id);
            listEl.appendChild(card);
        });
    }

    document.getElementById('helditem-select-overlay')?.classList.remove('hidden');
}

/**
 * 持ち物選択モーダルを閉じる
 */
export function closeHeldItemSelectModal() {
    document.getElementById('helditem-select-overlay')?.classList.add('hidden');
    selectingCharaIdForHeldItem = null;
}

/**
 * キャラクターに持ち物を装備
 */
export function equipHeldItem(charaId, itemId) {
    if (!gameState.charaInventory || !gameState.charaInventory[charaId]) return;

    const currentItem = gameState.charaInventory[charaId].heldItem;
    if (String(currentItem) === String(itemId)) {
        closeHeldItemSelectModal();
        return;
    }

    const avail = getHeldItemAvailableCount(itemId);
    if (avail <= 0) {
        showAlert('そのアイテムは他のキャラクターがすべて装備中です。');
        return;
    }

    gameState.charaInventory[charaId].heldItem = String(itemId);
    playSE('select');
    saveGame();
    closeHeldItemSelectModal();
    refreshCharaDetailModal(charaId);
}

/**
 * キャラクターから持ち物を解除
 */
export function unequipHeldItem(charaId) {
    if (!gameState.charaInventory || !gameState.charaInventory[charaId]) return;
    gameState.charaInventory[charaId].heldItem = null;
    playSE('select');
    saveGame();
    refreshCharaDetailModal(charaId);
}

/**
 * 持ち物レアリティごとの売却XP単価を返す
 */
export function getHeldItemSellPrice(rarity) {
    return HELD_ITEM_SELL_PRICES[rarity] || HELD_ITEM_SELL_PRICES.N || 500;
}

/**
 * 余剰持ち物（各アイテムにつき最低1個＋装備中個数を保護した残り）の集計
 */
export function getExcessHeldItemSummary() {
    const inv = gameState.heldItemInventory || {};
    const masterList = rawData.heldItems || [];
    let totalCount = 0;
    let totalXp = 0;
    const items = [];

    Object.keys(inv).forEach(rawId => {
        const itemId = String(rawId);
        const count = Math.max(0, Math.floor(Number(inv[itemId]?.count) || 0));
        if (count <= 1) return;
        const assigned = getHeldItemAssignedCount(itemId);
        const keep = Math.max(1, assigned);
        const excess = Math.max(0, count - keep);
        if (excess <= 0) return;

        const master = masterList.find(x => String(x.id) === itemId);
        const rarity = master?.rarity || 'N';
        const unitPrice = getHeldItemSellPrice(rarity);
        const xp = excess * unitPrice;
        totalCount += excess;
        totalXp += xp;
        items.push({
            itemId,
            name: master?.name || itemId,
            rarity,
            excess,
            xp
        });
    });

    return { totalCount, totalXp, items };
}

/**
 * 持ち物を1個個別売却してXPに還元（装備中在庫は売却不可、最後の1個は明示警告）
 */
export async function sellHeldItem(itemId) {
    const id = String(itemId);
    if (!gameState.heldItemInventory || !gameState.heldItemInventory[id]) return false;
    const count = Math.max(0, Math.floor(Number(gameState.heldItemInventory[id].count) || 0));
    if (count <= 0) return false;

    const avail = getHeldItemAvailableCount(id);
    if (avail <= 0) {
        await showAlert('装備中の持ち物は売却できません。\n先にキャラクターから外してください。');
        return false;
    }

    const master = (rawData.heldItems || []).find(x => String(x.id) === id);
    const rarity = master?.rarity || 'N';
    const name = master?.name || id;
    const price = getHeldItemSellPrice(rarity);

    const confirmMsg = count === 1
        ? `⚠️ これは最後の1個です！売却すると未所持に戻ります。\n\n「${name}（${rarity}）」を1個売却して +${price.toLocaleString()} XP を獲得しますか？`
        : `「${name}（${rarity}）」を1個売却して +${price.toLocaleString()} XP を獲得しますか？\n（売却後の残り所持数: ${count - 1}個）`;

    if (!(await showConfirm(confirmMsg))) return false;

    const freshCount = Math.max(0, Math.floor(Number(gameState.heldItemInventory[id]?.count) || 0));
    if (freshCount <= 0 || getHeldItemAvailableCount(id) <= 0) return false;

    const nextCount = freshCount - 1;
    if (nextCount <= 0) {
        delete gameState.heldItemInventory[id];
    } else {
        gameState.heldItemInventory[id].count = nextCount;
    }
    gameState.xp = (Number(gameState.xp) || 0) + price;

    saveGame();
    if (cloudSync) cloudSync.requestSync();
    playSE('win');
    updateAllXpDisplays();
    renderHeldItemZukan();
    await showAlert(`「${name}」を1個売却し、+${price.toLocaleString()} XP を獲得しました！`);
    return true;
}

/**
 * 余剰持ち物（各アイテム1個＋装備中分を残した余り）をまとめて安全売却
 */
export async function sellExcessHeldItems() {
    const summary = getExcessHeldItemSummary();
    if (summary.totalCount <= 0) {
        await showAlert('売却できる余剰持ち物がありません。\n（各持ち物1個＋装備中の分は自動で保護されます）');
        return false;
    }

    const confirmMsg = `余剰持ち物 ${summary.totalCount.toLocaleString()} 個をまとめて売却し、合計 +${summary.totalXp.toLocaleString()} XP を獲得しますか？\n（※各持ち物1個と、キャラ装備中の分は手元に残ります）`;
    if (!(await showConfirm(confirmMsg))) return false;

    const fresh = getExcessHeldItemSummary();
    if (fresh.totalCount <= 0) return false;

    fresh.items.forEach(entry => {
        const invEntry = gameState.heldItemInventory[entry.itemId];
        if (!invEntry) return;
        const cur = Math.max(0, Math.floor(Number(invEntry.count) || 0));
        invEntry.count = Math.max(1, cur - entry.excess);
    });
    gameState.xp = (Number(gameState.xp) || 0) + fresh.totalXp;

    saveGame();
    if (cloudSync) cloudSync.requestSync();
    playSE('win');
    updateAllXpDisplays();
    renderHeldItemZukan();
    await showAlert(`余剰持ち物 ${fresh.totalCount.toLocaleString()} 個を売却し、合計 +${fresh.totalXp.toLocaleString()} XP を獲得しました！`);
    return true;
}

/**
 * 持ち物図鑑の描画
 */
export function renderHeldItemZukan() {
    const grid = document.getElementById('helditem-zukan-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const allHeld = [...(rawData.heldItems || [])];
    if (allHeld.length === 0) {
        grid.innerHTML = '<div style="text-align:center; padding:30px; color:#64748b;">持ち物マスターデータを読み込み中または未登録です</div>';
        return;
    }

    const excessSummary = getExcessHeldItemSummary();
    const toolbar = document.createElement('div');
    toolbar.className = 'helditem-zukan-toolbar';
    toolbar.innerHTML = `
        <div style="font-size:0.75em; color:#78350f; font-weight:bold; text-align:left; line-height:1.35;">
            余剰持ち物: ${excessSummary.totalCount.toLocaleString()}個<br>
            <span style="font-weight:normal; font-size:0.9em; color:#92400e;">※各1個＋装備中は保護</span>
        </div>
        <button type="button" class="helditem-bulk-sell-btn" ${excessSummary.totalCount <= 0 ? 'disabled' : ''}>
            ${excessSummary.totalCount > 0 ? `💰 余剰まとめて売却 (+${excessSummary.totalXp.toLocaleString()} XP)` : '💰 余剰持ち物なし'}
        </button>
    `;
    const bulkBtn = toolbar.querySelector('.helditem-bulk-sell-btn');
    if (bulkBtn) bulkBtn.addEventListener('click', () => sellExcessHeldItems());
    grid.appendChild(toolbar);

    const rOrder = { 'UR': 5, 'SSR': 4, 'SR': 3, 'R': 2, 'N': 1 };
    allHeld.sort((a, b) => {
        const countA = gameState.heldItemInventory && gameState.heldItemInventory[a.id] ? (Number(gameState.heldItemInventory[a.id].count) || 0) : 0;
        const countB = gameState.heldItemInventory && gameState.heldItemInventory[b.id] ? (Number(gameState.heldItemInventory[b.id].count) || 0) : 0;
        if (heldItemZukanSortMode === 'rarity_desc' || heldItemZukanSortMode === 'rarity_asc') {
            const valA = rOrder[a.rarity] || 0;
            const valB = rOrder[b.rarity] || 0;
            if (valA !== valB) {
                return heldItemZukanSortMode === 'rarity_desc' ? valB - valA : valA - valB;
            }
        }
        if (heldItemZukanSortMode === 'stock') {
            if (countA !== countB) return countB - countA;
        }
        return 0;
    });

    const container = document.createElement('div');
    container.style.cssText = 'display:grid; grid-template-columns:repeat(2, 1fr); gap:10px; padding:5px;';

    allHeld.forEach(item => {
        const count = gameState.heldItemInventory && gameState.heldItemInventory[item.id] ? (Number(gameState.heldItemInventory[item.id].count) || 0) : 0;
        const isOwned = count > 0;
        const assigned = getHeldItemAssignedCount(item.id);
        const avail = Math.max(0, count - assigned);
        const sellPrice = getHeldItemSellPrice(item.rarity);

        const iconHtml = item.imageUrl
            ? renderSafeImg(item.imageUrl, '🧰', 'gr-mini-img', isOwned ? '' : 'filter:grayscale(100%) opacity(40%);', { variant: 'thumb' })
            : (isOwned ? '🧰' : '❓');

        let valText = '';
        if (item.value && Number(item.value) !== 1.0) {
            const diff = Math.round((Number(item.value) - 1.0) * 100);
            valText = `${item.type || 'ATK'} ${diff >= 0 ? '+' : ''}${diff}%`;
        } else if (item.type) {
            valText = `${item.type}`;
        }

        let specText = '';
        if (item.special === 'INIT_SP_1') specText = '⚡ 開幕SP+1';
        else if (item.special === 'PINCH_SHIELD') specText = '🛡️ 瀕死シールド(1回)';
        else if (item.special) specText = `✨ ${item.special}`;

        const card = document.createElement('div');
        card.className = 'gr-mini-card';
        card.style.cssText = isOwned
            ? 'background:#fff; border:2px solid #cbd5e1; border-radius:10px; padding:8px; text-align:center;'
            : 'background:#f8fafc; border:2px dashed #cbd5e1; border-radius:10px; padding:8px; text-align:center; opacity:0.6;';

        card.innerHTML = `
            <div class="rarity-${item.rarity || 'N'}" style="font-size:0.8em; font-weight:bold;">${item.rarity || 'N'}</div>
            ${iconHtml}
            <div style="font-size:0.8em; font-weight:bold; color:${isOwned ? '#1e293b' : '#94a3b8'}; margin-top:2px;">
                ${isOwned ? item.name : '？？？'}
            </div>
            ${isOwned && valText ? `<div style="font-size:0.72em; font-weight:bold; color:#2563eb;">${valText}</div>` : ''}
            ${isOwned && specText ? `<div style="font-size:0.7em; font-weight:bold; color:#d97706;">${specText}</div>` : ''}
            <div style="font-size:0.72em; color:${isOwned ? '#16a34a' : '#94a3b8'}; font-weight:bold; margin-top:4px;">
                ${isOwned ? `所持: ${count}個 (装備中: ${assigned})` : '未所持'}
            </div>
            ${isOwned && avail > 0
                ? `<button type="button" class="helditem-sell-btn">💰 1個売る (+${sellPrice.toLocaleString()} XP)</button>`
                : (isOwned ? `<div style="font-size:0.68em; color:#64748b; margin-top:4px;">🔒 全数装備中</div>` : '')}
        `;
        const sellBtn = card.querySelector('.helditem-sell-btn');
        if (sellBtn) sellBtn.addEventListener('click', () => sellHeldItem(item.id));
        container.appendChild(card);
    });

    grid.appendChild(container);
}
