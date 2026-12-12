// ============================================================================
// js/shop/shop-system.js
// Ver 13.1.0: ショップ（学習アイテム・許可証・書物交換・アバター）モジュール
// ・REQ-ECO01: 購入5関数すべてでマスター定数から正規価格を再計算（引数偽装を完全遮断）
// ・REQ-ECO02: 高額許可証へ目標達成率プログレスバー＆残りXP表示を追加（価格は現行維持）
// ============================================================================

import {
    gameState,
    rawData,
    MAX_ITEM_LEVEL,
    FARM_DEFAULT_SLOTS,
    FARM_MAX_SLOTS,
    saveGame
} from '../state.js?v=13.2.0';

import { playSE } from '../utils.js?v=13.2.0';

import {
    showAlert,
    showConfirm,
    updateTitleInfo,
    returnToCurrentCategory,
    closeAllCategoryModals
} from '../ui-manager.js?v=13.2.0';

import {
    generateAvatarSvg,
    isAvatarPartUnlocked,
    AVATAR_PARTS_DEF
} from '../avatar-engine.js?v=13.2.0';

import {
    updateMissionProgress,
    checkTitles
} from './missions-titles.js?v=13.2.0';

import { updateAllXpDisplays } from './held-items.js?v=13.2.0';

// 正規価格マスター定義 (REQ-ECO01)
export const SLOT_PERMIT_COSTS = Object.freeze({
    1: 5000000,
    2: 10000000
});

export const FARM_SLOT_COST_UNIT = 500000;

export const BOOK_EXCHANGE_RATES = Object.freeze([
    { id: 'xpBookSmall', name: '小の書', cost: 20, gain: 200, icon: '📔' },
    { id: 'xpBookMedium', name: '中の書', cost: 35, gain: 500, icon: '📕' },
    { id: 'xpBookLarge', name: '大の書', cost: 50, gain: 1000, icon: '📘' }
]);

// アバターショップアイテム定義（全18種）
export const AVATAR_SHOP_ITEMS = [
    { key: 'base_2', category: 'base', index: 2, name: 'キリッと顎', price: 30000, desc: '顎のラインがシャープな輪郭' },
    { key: 'skinColor_3', category: 'skinColor', index: 3, name: '小麦肌', price: 20000, desc: '健康的で日焼けした小麦色の肌' },
    { key: 'skinColor_4', category: 'skinColor', index: 4, name: '蒼白肌', price: 20000, desc: 'クールでミステリアスな色白肌' },
    { key: 'hairColor_6', category: 'hairColor', index: 6, name: '翠（エメラルド）', price: 20000, desc: '鮮やかなエメラルドグリーンの髪色' },
    { key: 'hairColor_7', category: 'hairColor', index: 7, name: '紫（パープル）', price: 20000, desc: '高貴で妖艶なパープルの髪色' },
    { key: 'hairColor_8', category: 'hairColor', index: 8, name: '桃（ピンク）', price: 20000, desc: '華やかでポップなピンクの髪色' },
    { key: 'eyes_4', category: 'eyes', index: 4, name: '星目', price: 40000, desc: '星の輝きを瞳に宿したキラキラアイ' },
    { key: 'eyes_5', category: 'eyes', index: 5, name: 'ジト目', price: 40000, desc: 'クールで物憂げなアンニュイアイ' },
    { key: 'mouth_3', category: 'mouth', index: 3, name: '八重歯', price: 25000, desc: 'チラリと覗く可愛い八重歯' },
    { key: 'mouth_4', category: 'mouth', index: 4, name: 'ぽかん', price: 25000, desc: '口を丸く開けたおとぼけマウス' },
    { key: 'hair_6', category: 'hair', index: 6, name: 'ウルフカット', price: 50000, desc: '外ハネがワイルドでスタイリッシュな髪型' },
    { key: 'hair_7', category: 'hair', index: 7, name: 'アフロ', price: 50000, desc: '圧倒的なボリュームを誇るアフロヘア' },
    { key: 'hair_8', category: 'hair', index: 8, name: 'ロングストレート', price: 50000, desc: '美しく流れるサラサラの直毛ロング' },
    { key: 'outfit_4', category: 'outfit', index: 4, name: 'ナイトアーマー', price: 80000, desc: '誇り高き騎士の全身甲冑' },
    { key: 'outfit_5', category: 'outfit', index: 5, name: 'サイバーコート', price: 80000, desc: 'ネオンラインが輝く近未来ハイテクコート' },
    { key: 'accessory_5', category: 'accessory', index: 5, name: 'ヘッドセット', price: 60000, desc: 'ゲーミング＆オペレーター用マイク付きヘッドフォン' },
    { key: 'accessory_6', category: 'accessory', index: 6, name: '眼帯', price: 60000, desc: 'ミステリアスな海賊風アイパッチ' },
    { key: 'accessory_7', category: 'accessory', index: 7, name: '猫耳カチューシャ', price: 60000, desc: '愛らしい猫耳がついたカチューシャ' }
];

let currentShopTab = 'item';
let currentSubShopTab = 'buy';

/**
 * 高額許可証向けの目標到達プログレスバーHTMLを生成 (REQ-ECO02)
 */
export function renderShopGoalProgressHtml(currentXp, targetCost) {
    const safeCost = Math.max(1, Number(targetCost) || 1);
    const safeXp = Math.max(0, Number(currentXp) || 0);
    const pct = Math.min(100, Math.floor((safeXp / safeCost) * 100));
    const remain = Math.max(0, safeCost - safeXp);
    const readyClass = remain === 0 ? 'is-ready' : '';
    const metaText = remain === 0
        ? '✨ 購入可能！（達成率 100%）'
        : `達成率 ${pct}% ／ あと ${remain.toLocaleString()} XP`;
    return `
        <div class="shop-goal-progress">
            <div class="shop-goal-bar"><div class="shop-goal-fill ${readyClass}" style="width:${pct}%"></div></div>
            <div class="shop-goal-meta ${readyClass}">${metaText}</div>
        </div>
    `;
}

export function openShop() {
    closeAllCategoryModals();
    currentShopTab = currentShopTab || 'item';
    document.getElementById('shop-overlay')?.classList.remove('hidden');
    switchShopTab(currentShopTab);
    updateAllXpDisplays();
}

export function closeShop() {
    document.getElementById('shop-overlay')?.classList.add('hidden');
    returnToCurrentCategory();
    updateTitleInfo();
}

export function switchShopTab(tab) {
    if (tab === 'buy' || tab === 'exchange') {
        currentSubShopTab = tab;
        currentShopTab = 'item';
    } else {
        currentShopTab = tab;
    }

    const tabItem = document.getElementById('shop-tab-item');
    const tabAvatar = document.getElementById('shop-tab-avatar');
    const shopList = document.getElementById('shop-list');
    const avatarList = document.getElementById('avatar-shop-list');

    if (currentShopTab === 'avatar') {
        if (tabItem) tabItem.classList.remove('active');
        if (tabAvatar) tabAvatar.classList.add('active');
        if (shopList) shopList.classList.add('hidden');
        if (avatarList) avatarList.classList.remove('hidden');
        renderAvatarShop();
    } else {
        if (tabItem) tabItem.classList.add('active');
        if (tabAvatar) tabAvatar.classList.remove('active');
        if (shopList) shopList.classList.remove('hidden');
        if (avatarList) avatarList.classList.add('hidden');
        renderShop();
    }
    updateAllXpDisplays();
}

export function renderShop() {
    updateAllXpDisplays();
    const l = document.getElementById('shop-list');
    if (!l) return;

    l.innerHTML = `
        <div class="page-counter-container">
            <div class="page-item">📕 <span>${gameState.inventory.redPages || 0}</span></div>
            <div class="page-item">📘 <span>${gameState.inventory.bluePages || 0}</span></div>
        </div>
        <div class="item-tab-container">
            <div class="item-tab ${currentSubShopTab === 'buy' ? 'active' : ''}" onclick="switchShopTab('buy')">学習アイテム</div>
            <div class="item-tab ${currentSubShopTab === 'exchange' ? 'active' : ''}" onclick="switchShopTab('exchange')">アイテム交換</div>
        </div>
    `;

    if (currentSubShopTab === 'buy') {
        const slotItems = [
            {
                id: 'slot_permit_1',
                slotIndex: 1,
                name: 'サブスロット解放許可証Ⅰ',
                desc: 'キャラクター装備枠の「サブ1枠」を永続解放します（補正値20%適用）。',
                cost: SLOT_PERMIT_COSTS[1],
                icon: '📜',
                isUnlocked: (Number(gameState.unlockedSlots) || 1) >= 2,
                canBuy: (Number(gameState.unlockedSlots) || 1) < 2
            },
            {
                id: 'slot_permit_2',
                slotIndex: 2,
                name: 'サブスロット解放許可証Ⅱ',
                desc: 'キャラクター装備枠の「サブ2枠」を永続解放します（補正値20%適用）。※許可証Ⅰ所持が前提',
                cost: SLOT_PERMIT_COSTS[2],
                icon: '📜',
                isUnlocked: (Number(gameState.unlockedSlots) || 1) >= 3,
                canBuy: (Number(gameState.unlockedSlots) || 1) === 2
            }
        ];

        slotItems.forEach(item => {
            let btnHtml = '';
            if (item.isUnlocked) {
                btnHtml = `<button class="shop-buy-btn" disabled style="background:#27ae60; cursor:default;">所持済み</button>`;
            } else if (!item.canBuy) {
                btnHtml = `<button class="shop-buy-btn" disabled style="opacity:0.5; cursor:not-allowed;" title="許可証Ⅰの購入が必要です">🔒 要許可証Ⅰ</button>`;
            } else {
                const canAfford = gameState.xp >= item.cost;
                btnHtml = `<button class="shop-buy-btn" ${canAfford ? '' : 'disabled'} onclick="buySlotPermit(${item.slotIndex})">
                    ${item.cost.toLocaleString()} XP
                </button>`;
            }

            const progressHtml = item.isUnlocked ? '' : renderShopGoalProgressHtml(gameState.xp, item.cost);

            l.innerHTML += `
                <div class="shop-item special-slot-item">
                    <div class="shop-icon">${item.icon}</div>
                    <div class="shop-info">
                        <div class="shop-name font-bold text-orange">${item.name}</div>
                        <div class="shop-desc">${item.desc}</div>
                        ${progressHtml}
                    </div>
                    <div class="shop-right">
                        <div class="shop-level-tag">${item.isUnlocked ? '解放済み' : '未解放'}</div>
                        ${btnHtml}
                    </div>
                </div>
            `;
        });

        // ファーム拡張許可証（第4枠〜第10枠）
        const farmUnlocked = Number(gameState.farm?.unlockedSlots) || FARM_DEFAULT_SLOTS;
        const isFarmMax = farmUnlocked >= FARM_MAX_SLOTS;
        const nextFarmSlot = farmUnlocked + 1;
        const farmCost = nextFarmSlot * FARM_SLOT_COST_UNIT;

        let farmBtnHtml = '';
        if (isFarmMax) {
            farmBtnHtml = `<button class="shop-buy-btn" disabled style="background:#27ae60; cursor:default;">最大解放済み</button>`;
        } else {
            const canAffordFarm = gameState.xp >= farmCost;
            farmBtnHtml = `<button class="shop-buy-btn" ${canAffordFarm ? '' : 'disabled'} onclick="buyFarmSlotPermit(${nextFarmSlot})">
                ${farmCost.toLocaleString()} XP
            </button>`;
        }
        const farmProgressHtml = isFarmMax ? '' : renderShopGoalProgressHtml(gameState.xp, farmCost);

        l.innerHTML += `
            <div class="shop-item special-slot-item">
                <div class="shop-icon">🏡</div>
                <div class="shop-info">
                    <div class="shop-name font-bold text-orange">ファーム拡張許可証 (${isFarmMax ? 'MAX' : `第${nextFarmSlot}枠`})</div>
                    <div class="shop-desc">キャラクターファーム（牧場）の配置スロット枠を永続的に+1拡張します。（最大${FARM_MAX_SLOTS}枠）</div>
                    ${farmProgressHtml}
                </div>
                <div class="shop-right">
                    <div class="shop-level-tag">${farmUnlocked} / ${FARM_MAX_SLOTS} 枠</div>
                    ${farmBtnHtml}
                </div>
            </div>
        `;

        if (rawData.shopItems) {
            rawData.shopItems.forEach(i => {
                const lv = (gameState.itemLevels && gameState.itemLevels[i.id]) ? gameState.itemLevels[i.id] : 0;
                const p = i.price * (lv + 1);
                const isMax = lv >= MAX_ITEM_LEVEL;
                l.innerHTML += `
                    <div class="shop-item">
                        <div class="shop-icon">${i.icon}</div>
                        <div class="shop-info">
                            <div class="shop-name">${i.name}</div>
                            <div class="shop-desc">${i.desc}</div>
                        </div>
                        <div class="shop-right">
                            <div class="shop-level-tag">Lv.${lv} / ${MAX_ITEM_LEVEL}</div>
                            <button class="shop-buy-btn" ${isMax ? 'disabled' : ''} onclick="buyItem('${i.id}')">
                                ${isMax ? 'MAX' : '⬆ ' + p.toLocaleString() + 'XP'}
                            </button>
                        </div>
                    </div>
                `;
            });
        }
    } else {
        BOOK_EXCHANGE_RATES.forEach(ex => {
            const canEx = (gameState.inventory.redPages >= ex.cost && gameState.inventory.bluePages >= ex.cost);
            const currentCount = gameState.inventory[ex.id] || 0;
            l.innerHTML += `
                <div class="shop-item">
                    <div class="shop-icon">${ex.icon}</div>
                    <div class="shop-info">
                        <div class="shop-name">${ex.name}</div>
                        <div class="shop-desc">キャラXP +${ex.gain}</div>
                        <div style="font-size:0.8em; color:#7f8c8d;">所持: ${currentCount}冊</div>
                        <div style="font-size:0.8em; color:#e67e22; font-weight:bold;">必要: 📕${ex.cost} & 📘${ex.cost}</div>
                    </div>
                    <div class="shop-right">
                        <button class="shop-buy-btn" ${canEx ? '' : 'disabled'} onclick="exchangeBook('${ex.id}')">交換</button>
                    </div>
                </div>
            `;
        });
    }
}

/**
 * アバターアイテムショップの描画
 */
export function renderAvatarShop() {
    const listEl = document.getElementById('avatar-shop-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    updateAllXpDisplays();

    const def = AVATAR_PARTS_DEF;

    AVATAR_SHOP_ITEMS.forEach(item => {
        const isOwned = isAvatarPartUnlocked(item.category, item.index);
        const canAfford = gameState.xp >= item.price;

        const previewAvatar = {
            base: 0, skinColor: '#fcd34d', eyes: 0, mouth: 0, hair: 0, hairColor: '#1e293b', outfit: 0, accessory: 0
        };
        if (item.category === 'skinColor') {
            previewAvatar.skinColor = def.skinColors[item.index] || previewAvatar.skinColor;
        } else if (item.category === 'hairColor') {
            previewAvatar.hairColor = def.hairColors[item.index] || previewAvatar.hairColor;
            previewAvatar.hair = 1;
        } else {
            previewAvatar[item.category] = item.index;
        }
        const svgHtml = generateAvatarSvg(previewAvatar, 52);

        const card = document.createElement('div');
        card.className = `shop-item ${isOwned ? 'owned-item' : ''}`;
        card.innerHTML = `
            <div class="shop-avatar-preview">
                ${svgHtml}
            </div>
            <div class="shop-info">
                <div class="shop-name">${item.name} ${isOwned ? '<span class="owned-tag">所持済</span>' : ''}</div>
                <div class="shop-desc">${item.desc}</div>
                <div class="shop-price-text">必要XP: <span class="text-orange font-bold">${item.price.toLocaleString()} XP</span></div>
            </div>
            <div class="shop-right">
                <button class="shop-buy-btn ${isOwned ? 'btn-owned' : ''}" 
                    ${(isOwned || !canAfford) ? 'disabled' : ''} 
                    onclick="buyAvatarItem('${item.key}')">
                    ${isOwned ? '所持済' : (canAfford ? '購入' : 'XP不足')}
                </button>
            </div>
        `;
        listEl.appendChild(card);
    });
}

/**
 * アバターパーツのXP購入処理（マスター定義から正規価格を再検証: REQ-ECO01）
 */
export async function buyAvatarItem(partKey) {
    const itemDef = AVATAR_SHOP_ITEMS.find(x => x.key === String(partKey || ''));
    if (!itemDef || !Number.isFinite(itemDef.price) || itemDef.price <= 0) {
        return false;
    }
    const officialCost = itemDef.price;
    if (!Array.isArray(gameState.unlockedAvatars)) gameState.unlockedAvatars = [];
    if (gameState.unlockedAvatars.includes(itemDef.key)) {
        showAlert('既にこのパーツは所持しています。');
        return false;
    }
    if (gameState.xp < officialCost) {
        showAlert('所持XPが足りません！');
        return false;
    }

    if (!(await showConfirm(`${officialCost.toLocaleString()} XPを消費して「${itemDef.name}」を購入しますか？`))) return false;
    if (gameState.unlockedAvatars.includes(itemDef.key) || gameState.xp < officialCost) return false;

    gameState.xp -= officialCost;
    gameState.unlockedAvatars.push(itemDef.key);
    saveGame();
    playSE('win');
    showAlert(`🎉 「${itemDef.name}」を購入しました！\nアバター編集から自由に着用できます。`);
    updateAllXpDisplays();
    renderAvatarShop();
    return true;
}

/**
 * サブスロット解放許可証購入（マスター定義から正規価格を再検証: REQ-ECO01）
 */
export function buySlotPermit(slotIndex) {
    const idx = Number(slotIndex);
    const officialCost = SLOT_PERMIT_COSTS[idx];
    if (!officialCost || officialCost <= 0) return false;

    const currentSlots = Number(gameState.unlockedSlots) || 1;
    if (currentSlots >= idx + 1) {
        showAlert('既に解放済みです。');
        return false;
    }
    if (idx === 2 && currentSlots < 2) {
        showAlert('先に「サブスロット解放許可証Ⅰ」を購入してください。');
        return false;
    }
    if (gameState.xp < officialCost) {
        showAlert(`XPが不足しています（必要: ${officialCost.toLocaleString()} XP）。`);
        return false;
    }

    gameState.xp -= officialCost;
    gameState.unlockedSlots = Math.max(currentSlots, idx + 1);
    updateMissionProgress('shop', 1);
    saveGame();
    updateTitleInfo();
    updateAllXpDisplays();
    renderShop();
    playSE('win');
    showAlert(`🎉 「サブスロット解放許可証${idx === 1 ? 'Ⅰ' : 'Ⅱ'}」を購入しました！\n装備スロット${idx + 1}が解放されました。`);
    return true;
}

/**
 * ファーム拡張許可証購入（現在枠+1の正規価格を必ず再計算: REQ-ECO01）
 */
export function buyFarmSlotPermit(targetSlot) {
    if (!gameState.farm) {
        gameState.farm = {
            unlockedSlots: FARM_DEFAULT_SLOTS,
            slots: Array(FARM_MAX_SLOTS).fill(null),
            totalCareCount: 0
        };
    }
    const currentUnlocked = Number(gameState.farm.unlockedSlots) || FARM_DEFAULT_SLOTS;
    if (currentUnlocked >= FARM_MAX_SLOTS) {
        showAlert('ファームスロットは既に最大まで解放されています。');
        return false;
    }
    const nextSlot = currentUnlocked + 1;
    if (targetSlot !== undefined && Number(targetSlot) !== nextSlot) {
        if (currentUnlocked >= Number(targetSlot)) {
            showAlert('既に解放済みです。');
        }
        return false;
    }
    const officialCost = nextSlot * FARM_SLOT_COST_UNIT;
    if (gameState.xp < officialCost) {
        showAlert(`XPが不足しています（必要: ${officialCost.toLocaleString()} XP）。`);
        return false;
    }

    gameState.xp -= officialCost;
    gameState.farm.unlockedSlots = Math.min(FARM_MAX_SLOTS, nextSlot);
    updateMissionProgress('shop', 1);
    saveGame();
    updateTitleInfo();
    updateAllXpDisplays();
    renderShop();
    playSE('win');
    showAlert(`🎉 「ファーム拡張許可証（第${gameState.farm.unlockedSlots}枠）」を購入しました！\nファームに預けられるキャラクター枠が ${gameState.farm.unlockedSlots} 枠になりました。`);
    return true;
}

/**
 * 学習アイテム強化購入（マスター定義から正規価格を再計算: REQ-ECO01）
 */
export function buyItem(id) {
    const itemDef = (rawData.shopItems || []).find(i => String(i.id) === String(id));
    if (!itemDef) return false;
    const basePrice = Number(itemDef.price);
    if (!Number.isFinite(basePrice) || basePrice <= 0) return false;

    if (!gameState.itemLevels) gameState.itemLevels = {};
    const lv = Math.max(0, parseInt(gameState.itemLevels[itemDef.id], 10) || 0);
    if (lv >= MAX_ITEM_LEVEL) return false;

    const officialCost = basePrice * (lv + 1);
    if (gameState.xp < officialCost) {
        showAlert('XP不足');
        return false;
    }
    gameState.xp -= officialCost;
    gameState.itemLevels[itemDef.id] = lv + 1;
    updateMissionProgress('shop', 1);
    saveGame();
    openShop();
    updateAllXpDisplays();
    checkTitles();
    return true;
}

/**
 * 赤/青ページ→経験値の書交換（マスター定義から正規コストを再計算: REQ-ECO01）
 */
export function exchangeBook(bookId) {
    const rate = BOOK_EXCHANGE_RATES.find(r => r.id === String(bookId || ''));
    if (!rate) return false;
    const officialCost = rate.cost;
    if (!gameState.inventory) return false;
    if ((Number(gameState.inventory.redPages) || 0) < officialCost || (Number(gameState.inventory.bluePages) || 0) < officialCost) {
        return false;
    }
    gameState.inventory.redPages -= officialCost;
    gameState.inventory.bluePages -= officialCost;
    gameState.inventory[rate.id] = (Number(gameState.inventory[rate.id]) || 0) + 1;
    updateMissionProgress('shop', 1);
    saveGame();
    renderShop();
    updateAllXpDisplays();
    playSE('win');
    return true;
}
