// ============================================================================
// js/shop/shop-system.js
// Ver 13.3.0: ショップ（学習アイテム・許可証・書物交換・アバター・背景テーマ・限定販売）
// ・REQ-ECO01: 購入全関数でマスター定数＋LimitedShopから正規価格＆販売可否を再計算
// ・REQ-ECO02: 高額許可証へ目標達成率プログレスバー＆残りXP表示
// ・REQ-BOK: 経験値の書「特大の書（+1,500 XP / 赤65＆青65）」追加
// ・REQ-AVT / REQ-THM / REQ-LIM: 3タブ化、アバターカテゴリフィルタ、背景テーマ販売＆期間限定販売
// ============================================================================

import {
    gameState,
    rawData,
    MAX_ITEM_LEVEL,
    FARM_DEFAULT_SLOTS,
    FARM_MAX_SLOTS,
    saveGame
} from '../state.js?v=13.4.4';

import { playSE } from '../utils.js?v=13.4.4';
import { cloudSync } from '../api.js?v=13.4.4';

import {
    showAlert,
    showConfirm,
    updateTitleInfo,
    returnToCurrentCategory,
    closeAllCategoryModals,
    selectTheme
} from '../ui-manager.js?v=13.4.4';

import {
    generateAvatarSvg,
    isAvatarPartUnlocked,
    AVATAR_PARTS_DEF,
    AVATAR_PARTS_CATALOG
} from '../avatar-engine.js?v=13.4.4';

import {
    THEME_CATALOG,
    isThemeUnlocked,
    resolveShopOffer,
    buildThemePreviewHtml
} from '../theme-catalog.js?v=13.4.4';

import {
    updateMissionProgress,
    checkTitles
} from './missions-titles.js?v=13.4.4';

import { updateAllXpDisplays } from './held-items.js?v=13.4.4';

// 正規価格マスター定義 (REQ-ECO01)
export const SLOT_PERMIT_COSTS = Object.freeze({
    1: 5000000,
    2: 10000000
});

export const FARM_SLOT_COST_UNIT = 500000;

export const BOOK_EXCHANGE_RATES = Object.freeze([
    { id: 'xpBookSmall', name: '小の書', cost: 20, gain: 200, icon: '📔' },
    { id: 'xpBookMedium', name: '中の書', cost: 35, gain: 500, icon: '📕' },
    { id: 'xpBookLarge', name: '大の書', cost: 50, gain: 1000, icon: '📘' },
    { id: 'xpBookExtraLarge', name: '特大の書', cost: 65, gain: 1500, icon: '📚' }
]);

// アバターショップアイテム定義（avatar-engine.js の統一カタログを再エクスポート・完全後方互換）
export const AVATAR_SHOP_ITEMS = AVATAR_PARTS_CATALOG;

let currentShopTab = 'item';
let currentSubShopTab = 'buy';
let currentAvatarShopFilter = 'all';

const AVATAR_SHOP_FILTERS = [
    { id: 'all', label: 'すべて' },
    { id: 'limited', label: '✨ 期間限定' },
    { id: 'face', label: '輪郭・肌' },
    { id: 'eyes', label: '目・口' },
    { id: 'hair', label: '髪型・色' },
    { id: 'outfit', label: '服' },
    { id: 'accessory', label: '装飾' },
    { id: 'shoes', label: 'くつ' }
];

function matchAvatarFilter(item, offer, filterId) {
    if (filterId === 'all') return true;
    if (filterId === 'limited') return Boolean(offer && offer.isLimitedActive);
    if (filterId === 'face') return item.category === 'base' || item.category === 'skinColor';
    if (filterId === 'eyes') return item.category === 'eyes' || item.category === 'mouth';
    if (filterId === 'hair') return item.category === 'hair' || item.category === 'hairColor';
    return item.category === filterId;
}

/**
 * ショップ用アバタープレビューモデルを構築（アニマル顔や髪色・くつが見やすく映えるように最適化）
 */
function buildAvatarShopPreviewData(item) {
    const def = AVATAR_PARTS_DEF;
    const previewAvatar = {
        base: 0, skinColor: '#fcd34d', eyes: 0, mouth: 0, hair: 0, hairColor: '#1e293b', outfit: 0, accessory: 0, shoes: 0
    };
    if (item.category === 'skinColor') {
        previewAvatar.skinColor = def.skinColors[item.index] || previewAvatar.skinColor;
    } else if (item.category === 'hairColor') {
        previewAvatar.hairColor = def.hairColors[item.index] || previewAvatar.hairColor;
        previewAvatar.hair = 1;
    } else if (item.category === 'base') {
        previewAvatar.base = item.index;
        // アニマル輪郭（7..11）は髪なし＋似合う肌色で特徴がはっきり見えるように表示
        if (item.index >= 7) {
            previewAvatar.hair = 9;
            if (item.index === 7 || item.index === 10) previewAvatar.skinColor = '#f8fafc';
            else if (item.index === 9) previewAvatar.skinColor = '#c68642';
        }
    } else {
        previewAvatar[item.category] = item.index;
    }
    return previewAvatar;
}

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
    } else if (tab === 'avatar' || tab === 'theme' || tab === 'item') {
        currentShopTab = tab;
    } else {
        currentShopTab = 'item';
    }

    const tabItem = document.getElementById('shop-tab-item');
    const tabAvatar = document.getElementById('shop-tab-avatar');
    const tabTheme = document.getElementById('shop-tab-theme');
    const shopList = document.getElementById('shop-list');
    const avatarList = document.getElementById('avatar-shop-list');
    const themeList = document.getElementById('theme-shop-list');

    if (tabItem) tabItem.classList.toggle('active', currentShopTab === 'item');
    if (tabAvatar) tabAvatar.classList.toggle('active', currentShopTab === 'avatar');
    if (tabTheme) tabTheme.classList.toggle('active', currentShopTab === 'theme');

    if (shopList) shopList.classList.toggle('hidden', currentShopTab !== 'item');
    if (avatarList) avatarList.classList.toggle('hidden', currentShopTab !== 'avatar');
    if (themeList) themeList.classList.toggle('hidden', currentShopTab !== 'theme');

    if (currentShopTab === 'avatar') {
        renderAvatarShop();
    } else if (currentShopTab === 'theme') {
        renderThemeShop();
    } else {
        renderShop();
    }
    updateAllXpDisplays();
}

export function setAvatarShopFilter(filterId) {
    currentAvatarShopFilter = filterId || 'all';
    renderAvatarShop();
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
                        <div class="shop-desc">キャラXP +${ex.gain.toLocaleString()}</div>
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
 * アバターアイテムショップの描画（カテゴリフィルタ＋期間限定ピックアップ対応）
 */
export function renderAvatarShop() {
    const listEl = document.getElementById('avatar-shop-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    updateAllXpDisplays();

    const nowMs = Date.now();
    const limitedList = Array.isArray(rawData.limitedShop) ? rawData.limitedShop : [];

    // 全候補から現在表示すべきもの（販売中 or 既に所持済みの限定品）を抽出
    const resolvedItems = [];
    let activeLimitedCount = 0;

    AVATAR_SHOP_ITEMS.forEach(item => {
        const offer = resolveShopOffer(item, limitedList, 'AVATAR', nowMs);
        const isOwned = isAvatarPartUnlocked(item.category, item.index);
        if (offer.isLimitedActive) activeLimitedCount++;
        if (!offer.purchasable && !isOwned) return;
        resolvedItems.push({ item, offer, isOwned });
    });

    // フィルタバー生成
    const filterBar = document.createElement('div');
    filterBar.className = 'shop-filter-bar';
    AVATAR_SHOP_FILTERS.forEach(f => {
        if (f.id === 'limited' && activeLimitedCount === 0) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `shop-filter-chip ${currentAvatarShopFilter === f.id ? 'active' : ''}`;
        btn.innerText = f.id === 'limited' ? `${f.label} (${activeLimitedCount})` : f.label;
        btn.onclick = () => setAvatarShopFilter(f.id);
        filterBar.appendChild(btn);
    });
    listEl.appendChild(filterBar);

    if (activeLimitedCount > 0 && (currentAvatarShopFilter === 'all' || currentAvatarShopFilter === 'limited')) {
        const banner = document.createElement('div');
        banner.className = 'shop-limited-section-banner';
        banner.innerText = `✨ 期間限定アバターパーツ販売中！（${activeLimitedCount}種）`;
        listEl.appendChild(banner);
    }

    // 限定販売中アイテムを先頭に配置
    const filtered = resolvedItems
        .filter(({ item, offer }) => matchAvatarFilter(item, offer, currentAvatarShopFilter))
        .sort((a, b) => {
            if (a.offer.isLimitedActive !== b.offer.isLimitedActive) {
                return a.offer.isLimitedActive ? -1 : 1;
            }
            return 0;
        });

    if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'text-xs text-gray';
        empty.style.padding = '20px 8px';
        empty.innerText = '該当するアバターパーツはありません。';
        listEl.appendChild(empty);
        return;
    }

    filtered.forEach(({ item, offer, isOwned }) => {
        const price = offer.price > 0 ? offer.price : (Number(item.price) || 0);
        const canAfford = gameState.xp >= price;
        const previewAvatar = buildAvatarShopPreviewData(item);
        const svgHtml = generateAvatarSvg(previewAvatar, 54);
        const limitedBadgeHtml = offer.isLimitedActive
            ? `<span class="shop-limited-badge">${offer.badge || '期間限定'}</span>`
            : '';
        const endTextHtml = (offer.isLimitedActive && offer.endAt)
            ? `<div style="font-size:0.72em; color:#b45309;">販売終了: ${offer.endAt}</div>`
            : '';

        const card = document.createElement('div');
        card.className = `shop-item ${isOwned ? 'owned-item' : ''} ${offer.isLimitedActive ? 'is-limited-offer' : ''}`;
        card.innerHTML = `
            <div class="shop-avatar-preview">
                ${svgHtml}
            </div>
            <div class="shop-info">
                <div class="shop-name">${item.name}${limitedBadgeHtml} ${isOwned ? '<span class="owned-tag">所持済</span>' : ''}</div>
                <div class="shop-desc">${item.desc}</div>
                ${endTextHtml}
                ${isOwned ? '' : `<div class="shop-price-text">必要XP: <span class="text-orange font-bold">${price.toLocaleString()} XP</span></div>`}
            </div>
            <div class="shop-right">
                <button class="shop-buy-btn ${isOwned ? 'btn-owned' : ''}" 
                    ${(isOwned || !offer.purchasable || !canAfford) ? 'disabled' : ''} 
                    onclick="buyAvatarItem('${item.key}')">
                    ${isOwned ? '所持済' : (canAfford ? '購入' : 'XP不足')}
                </button>
            </div>
        `;
        listEl.appendChild(card);
    });
}

/**
 * アバターパーツのXP購入処理（マスター定義＋LimitedShopから販売可否＆正規価格を再検証: REQ-ECO01）
 */
export async function buyAvatarItem(partKey) {
    const itemDef = AVATAR_SHOP_ITEMS.find(x => x.key === String(partKey || ''));
    if (!itemDef) return false;

    const offer = resolveShopOffer(itemDef, rawData.limitedShop, 'AVATAR', Date.now());
    if (!offer.purchasable || !Number.isFinite(offer.price) || offer.price <= 0) {
        showAlert('現在このパーツはショップ販売対象外です。');
        return false;
    }

    const officialCost = offer.price;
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
    // 確認後の二重購入・期間切れ防止再検証
    const recheck = resolveShopOffer(itemDef, rawData.limitedShop, 'AVATAR', Date.now());
    if (!recheck.purchasable || gameState.unlockedAvatars.includes(itemDef.key) || gameState.xp < recheck.price) return false;

    gameState.xp -= recheck.price;
    gameState.unlockedAvatars.push(itemDef.key);
    updateMissionProgress('shop', 1);
    saveGame();
    if (cloudSync) cloudSync.requestSync();
    playSE('win');
    checkTitles();
    showAlert(`🎉 「${itemDef.name}」を購入しました！\nアバター編集から自由に着用できます。`);
    updateAllXpDisplays();
    renderAvatarShop();
    return true;
}

/**
 * 背景テーマショップの描画（常設＋期間限定ピックアップ対応）
 */
export function renderThemeShop() {
    const listEl = document.getElementById('theme-shop-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    updateAllXpDisplays();

    const nowMs = Date.now();
    const limitedList = Array.isArray(rawData.limitedShop) ? rawData.limitedShop : [];
    const resolvedThemes = [];
    let activeLimitedCount = 0;

    THEME_CATALOG.forEach(themeDef => {
        if (themeDef.saleType === 'free') return;
        const offer = resolveShopOffer(themeDef, limitedList, 'THEME', nowMs);
        const isOwned = isThemeUnlocked(themeDef.id, gameState.unlockedThemes);
        if (offer.isLimitedActive) activeLimitedCount++;
        if (!offer.purchasable && !isOwned) return;
        resolvedThemes.push({ themeDef, offer, isOwned });
    });

    if (activeLimitedCount > 0) {
        const banner = document.createElement('div');
        banner.className = 'shop-limited-section-banner';
        banner.innerText = `✨ 期間限定の背景テーマ販売中！（${activeLimitedCount}種）`;
        listEl.appendChild(banner);
    }

    resolvedThemes.sort((a, b) => {
        if (a.offer.isLimitedActive !== b.offer.isLimitedActive) {
            return a.offer.isLimitedActive ? -1 : 1;
        }
        return 0;
    });

    resolvedThemes.forEach(({ themeDef, offer, isOwned }) => {
        const price = offer.price > 0 ? offer.price : (Number(themeDef.price) || 0);
        const canAfford = gameState.xp >= price;
        const isCurrent = gameState.theme === themeDef.id;
        const modeTag = themeDef.baseMode === 'light' ? '☀️ 明るい系' : '🌙 ダーク系';
        const limitedBadgeHtml = offer.isLimitedActive
            ? `<span class="shop-limited-badge">${offer.badge || '期間限定'}</span>`
            : '';
        const endTextHtml = (offer.isLimitedActive && offer.endAt)
            ? `<div style="font-size:0.72em; color:#b45309;">販売終了: ${offer.endAt}</div>`
            : '';

        let actionBtnHtml = '';
        if (isOwned) {
            if (isCurrent) {
                actionBtnHtml = `<button class="shop-buy-btn btn-owned" disabled>適用中</button>`;
            } else {
                actionBtnHtml = `<button class="shop-buy-btn" style="background:#2563eb;" onclick="selectTheme('${themeDef.id}'); renderThemeShop();">適用する</button>`;
            }
        } else {
            actionBtnHtml = `<button class="shop-buy-btn" ${(!offer.purchasable || !canAfford) ? 'disabled' : ''} onclick="buyThemeItem('${themeDef.id}')">${canAfford ? '購入' : 'XP不足'}</button>`;
        }

        const card = document.createElement('div');
        card.className = `shop-item ${isOwned ? 'owned-item' : ''} ${offer.isLimitedActive ? 'is-limited-offer' : ''}`;
        card.innerHTML = `
            <div class="shop-theme-preview-wrap">
                ${buildThemePreviewHtml(themeDef)}
            </div>
            <div class="shop-info">
                <div class="shop-name">${themeDef.name}${limitedBadgeHtml} ${isOwned ? '<span class="owned-tag">所持済</span>' : ''}</div>
                <div class="shop-desc">${themeDef.desc}（${modeTag}）</div>
                ${endTextHtml}
                ${isOwned ? '' : `<div class="shop-price-text">必要XP: <span class="text-orange font-bold">${price.toLocaleString()} XP</span></div>`}
            </div>
            <div class="shop-right">
                ${actionBtnHtml}
            </div>
        `;
        listEl.appendChild(card);
    });
}

/**
 * 背景テーマのXP購入処理（マスター定義＋LimitedShopから販売可否＆正規価格を再検証: REQ-ECO01）
 */
export async function buyThemeItem(themeId) {
    const id = String(themeId || '').trim();
    const themeDef = THEME_CATALOG.find(t => t.id === id);
    if (!themeDef || themeDef.saleType === 'free') return false;

    const offer = resolveShopOffer(themeDef, rawData.limitedShop, 'THEME', Date.now());
    if (!offer.purchasable || !Number.isFinite(offer.price) || offer.price <= 0) {
        showAlert('現在この背景テーマはショップ販売対象外です。');
        return false;
    }

    if (!Array.isArray(gameState.unlockedThemes)) gameState.unlockedThemes = [];
    if (isThemeUnlocked(themeDef.id, gameState.unlockedThemes)) {
        showAlert('既にこの背景テーマは所持しています。');
        return false;
    }

    const officialCost = offer.price;
    if (gameState.xp < officialCost) {
        showAlert('所持XPが足りません！');
        return false;
    }

    if (!(await showConfirm(`${officialCost.toLocaleString()} XPを消費して背景テーマ「${themeDef.name}」を購入しますか？`))) return false;
    const recheck = resolveShopOffer(themeDef, rawData.limitedShop, 'THEME', Date.now());
    if (!recheck.purchasable || isThemeUnlocked(themeDef.id, gameState.unlockedThemes) || gameState.xp < recheck.price) return false;

    gameState.xp -= recheck.price;
    gameState.unlockedThemes.push(themeDef.id);
    updateMissionProgress('shop', 1);
    saveGame();
    if (cloudSync) cloudSync.requestSync();
    playSE('win');
    checkTitles();
    updateAllXpDisplays();
    renderThemeShop();

    if (await showConfirm(`🎉 背景テーマ「${themeDef.name}」を購入しました！\n今すぐこの背景に着せ替えますか？`)) {
        selectTheme(themeDef.id);
        renderThemeShop();
    }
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
    checkTitles();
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
    checkTitles();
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
