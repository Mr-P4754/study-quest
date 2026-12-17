// ============================================================================
// js/theme-catalog.js
// Ver 13.3.0: 背景テーママスター定義 ＆ 期間限定販売（LimitedShop）共通判定基盤
// ・既存 dark / light 2系統の視認性（body.theme-light）を100%継承する2層テーマ方式
// ・アバターパーツ / 背景テーマ共通の期間限定販売（rawData.limitedShop）正規評価
// ============================================================================

export const DEFAULT_FREE_THEMES = Object.freeze(['dark', 'light']);

/**
 * 背景テーマカタログ（無料2種 ＋ 常設6種 ＋ 限定/コード配布4種 ＝ 計12種）
 * baseMode: 'dark' | 'light'（全15 CSSファイルの既存コントラストを継承）
 * saleType: 'free' | 'normal' | 'limited' | 'code'
 */
export const THEME_CATALOG = Object.freeze([
    {
        id: 'dark',
        name: '🌙 ダーク（標準）',
        desc: '目に優しい深海ネイビー背景',
        baseMode: 'dark',
        saleType: 'free',
        price: 0,
        themeColor: '#2c3e50',
        previewBg: '#2c3e50',
        previewHeader: '#34495e',
        previewText: '#ecf0f1',
        previewBtn: '#e67e22'
    },
    {
        id: 'light',
        name: '☀️ ライト（明るい）',
        desc: '日光下でも見やすい白基調',
        baseMode: 'light',
        saleType: 'free',
        price: 0,
        themeColor: '#f1f5f9',
        previewBg: '#f8fafc',
        previewHeader: '#ffffff',
        previewText: '#1e293b',
        previewBtn: '#3b82f6'
    },
    {
        id: 'ocean',
        name: '🌊 ディープオーシャン',
        desc: '深海の青緑グラデーション＆爽やかシアン',
        baseMode: 'dark',
        saleType: 'normal',
        price: 40000,
        themeColor: '#0c3b52',
        previewBg: 'linear-gradient(135deg, #082f49 0%, #0e7490 100%)',
        previewHeader: '#0c4a6e',
        previewText: '#e0f2fe',
        previewBtn: '#06b6d4'
    },
    {
        id: 'forest',
        name: '🌲 エメラルドフォレスト',
        desc: '落ち着いた深い森のモスグリーン背景',
        baseMode: 'dark',
        saleType: 'normal',
        price: 40000,
        themeColor: '#143b2c',
        previewBg: 'linear-gradient(135deg, #064e3b 0%, #166534 100%)',
        previewHeader: '#14532d',
        previewText: '#ecfdf5',
        previewBtn: '#10b981'
    },
    {
        id: 'sakura',
        name: '🌸 さくらパステル',
        desc: '春色のやさしい淡ピンク＆花びらアクセント',
        baseMode: 'light',
        saleType: 'normal',
        price: 50000,
        themeColor: '#fce7f3',
        previewBg: 'linear-gradient(135deg, #fff1f2 0%, #fce7f3 100%)',
        previewHeader: '#ffffff',
        previewText: '#831843',
        previewBtn: '#ec4899'
    },
    {
        id: 'sky',
        name: '☁️ スカイブルー',
        desc: '晴天の青空グラデーション＆爽快ホワイト',
        baseMode: 'light',
        saleType: 'normal',
        price: 50000,
        themeColor: '#e0f2fe',
        previewBg: 'linear-gradient(135deg, #f0f9ff 0%, #bae6fd 100%)',
        previewHeader: '#ffffff',
        previewText: '#0c4a6e',
        previewBtn: '#0284c7'
    },
    {
        id: 'sunset',
        name: '🌅 サンセットグロウ',
        desc: '夕焼けのオレンジ〜茜紫グラデーション',
        baseMode: 'dark',
        saleType: 'normal',
        price: 60000,
        themeColor: '#4a1d3a',
        previewBg: 'linear-gradient(135deg, #431407 0%, #7c2d12 52%, #581c87 100%)',
        previewHeader: '#5c1d3d',
        previewText: '#ffedd5',
        previewBtn: '#f97316'
    },
    {
        id: 'cyber',
        name: '⚡ サイバーネオン',
        desc: '漆黒＋シアン／マゼンタの近未来グリッド',
        baseMode: 'dark',
        saleType: 'normal',
        price: 80000,
        themeColor: '#090d1f',
        previewBg: 'linear-gradient(135deg, #090d1f 0%, #1e1b4b 60%, #3b0764 100%)',
        previewHeader: '#111827',
        previewText: '#67e8f9',
        previewBtn: '#d946ef'
    },
    {
        id: 'galaxy',
        name: '🌌 スターライト銀河',
        desc: '満天の星空＆紫青の宇宙空間（限定テーマ）',
        baseMode: 'dark',
        saleType: 'limited',
        price: 100000,
        themeColor: '#17153b',
        previewBg: 'radial-gradient(circle at 25% 25%, #312e81 0%, #1e1b4b 45%, #09071a 100%)',
        previewHeader: '#1e1b4b',
        previewText: '#e0e7ff',
        previewBtn: '#8b5cf6'
    },
    {
        id: 'cream_cafe',
        name: '☕ はちみつカフェ',
        desc: '温かみのあるクリーム＆ラテ色（限定テーマ）',
        baseMode: 'light',
        saleType: 'limited',
        price: 80000,
        themeColor: '#fef3c7',
        previewBg: 'linear-gradient(135deg, #fffbeb 0%, #fde68a 100%)',
        previewHeader: '#ffffff',
        previewText: '#78350f',
        previewBtn: '#d97706'
    },
    {
        id: 'royal_gold',
        name: '👑 ロイヤルゴールド',
        desc: '深紅ベルベット＆黄金装飾の王宮テーマ（限定）',
        baseMode: 'dark',
        saleType: 'limited',
        price: 120000,
        themeColor: '#3f0e1c',
        previewBg: 'linear-gradient(135deg, #450a0a 0%, #7f1d1d 55%, #451a03 100%)',
        previewHeader: '#3b0a14',
        previewText: '#fef08a',
        previewBtn: '#f59e0b'
    },
    {
        id: 'aurora',
        name: '✨ 極光のオーロラ',
        desc: 'エメラルドと紫が輝くギフトコード限定背景',
        baseMode: 'dark',
        saleType: 'code',
        price: 0,
        themeColor: '#0c2734',
        previewBg: 'linear-gradient(135deg, #042f2e 0%, #0f766e 38%, #4c1d95 78%, #1e1b4b 100%)',
        previewHeader: '#0b2239',
        previewText: '#a7f3d0',
        previewBtn: '#2dd4bf'
    }
]);

export const THEME_CLASS_LIST = Object.freeze(
    THEME_CATALOG
        .filter(t => t.id !== 'dark' && t.id !== 'light')
        .map(t => `theme-bg-${t.id}`)
);

/**
 * テーマ定義を取得
 */
export function getThemeDef(themeId) {
    const key = String(themeId || '').trim();
    return THEME_CATALOG.find(t => t.id === key) || null;
}

/**
 * 指定テーマが解放（所持）済みか判定
 */
export function isThemeUnlocked(themeId, unlockedThemes = []) {
    const def = getThemeDef(themeId);
    if (!def) return false;
    if (def.saleType === 'free' || DEFAULT_FREE_THEMES.includes(def.id)) return true;
    const list = Array.isArray(unlockedThemes) ? unlockedThemes : [];
    return list.includes(def.id);
}

/**
 * 有効かつ解放済みのテーマIDを解決（未解放・不明IDは 'dark' へフォールバック）
 */
export function resolveValidThemeId(themeId, unlockedThemes = []) {
    const def = getThemeDef(themeId);
    if (!def) return 'dark';
    return isThemeUnlocked(def.id, unlockedThemes) ? def.id : 'dark';
}

/**
 * 日時文字列（YYYY-MM-DD HH:mm / ISO8601 等）を安全にエポックミリ秒へ変換
 * タイムゾーン未指定の文字列は JST (+09:00) として解釈
 */
export function parseLimitedTimestamp(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    const str = String(raw).trim();
    if (!str) return null;
    const normalized = str.replace(/\//g, '-').replace(' ', 'T');
    const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
    const isoCandidate = hasTz
        ? normalized
        : (/^\d{4}-\d{2}-\d{2}$/.test(normalized)
            ? `${normalized}T00:00:00+09:00`
            : `${normalized}${normalized.length === 16 ? ':00' : ''}+09:00`);
    const ts = Date.parse(isoCandidate);
    if (Number.isFinite(ts)) return ts;
    const fallback = Date.parse(str);
    return Number.isFinite(fallback) ? fallback : null;
}

/**
 * LimitedShop の1行が現在販売期間中かつ有効か判定
 */
export function isLimitedSaleActive(entry, nowMs = Date.now()) {
    if (!entry || typeof entry !== 'object') return false;
    if (entry.enabled === false) return false;
    const startMs = parseLimitedTimestamp(entry.startAt);
    const endMs = parseLimitedTimestamp(entry.endAt);
    if (startMs !== null && nowMs < startMs) return false;
    if (endMs !== null && nowMs > endMs) return false;
    return true;
}

/**
 * rawData.limitedShop から指定種別('AVATAR' | 'THEME')・ID の有効な限定販売エントリを検索
 */
export function getActiveLimitedEntry(limitedShopList, kind, itemId, nowMs = Date.now()) {
    if (!Array.isArray(limitedShopList) || limitedShopList.length === 0) return null;
    const targetKind = String(kind || '').trim().toUpperCase();
    const targetId = String(itemId || '').trim();
    if (!targetKind || !targetId) return null;
    for (const entry of limitedShopList) {
        if (!entry || typeof entry !== 'object') continue;
        const entryKind = String(entry.type || '').trim().toUpperCase();
        const entryId = String(entry.id || '').trim();
        if (entryKind !== targetKind || entryId !== targetId) continue;
        if (isLimitedSaleActive(entry, nowMs)) {
            return entry;
        }
    }
    return null;
}

/**
 * 常設定義＋限定販売設定から「現在購入可能か・正規価格・限定バッジ」を解決（REQ-ECO01 準拠）
 * @returns {{ purchasable: boolean, price: number, isLimitedActive: boolean, badge: string, endAt: string }}
 */
export function resolveShopOffer(itemDef, limitedShopList, kind, nowMs = Date.now()) {
    if (!itemDef || typeof itemDef !== 'object') {
        return { purchasable: false, price: 0, isLimitedActive: false, badge: '', endAt: '' };
    }
    const itemId = itemDef.key || itemDef.id || '';
    const saleType = itemDef.saleType || 'normal';
    const basePrice = Math.max(0, Math.floor(Number(itemDef.price) || 0));
    const limitedEntry = getActiveLimitedEntry(limitedShopList, kind, itemId, nowMs);

    if (limitedEntry) {
        const overridePrice = Math.floor(Number(limitedEntry.price) || 0);
        const finalPrice = overridePrice > 0 ? overridePrice : basePrice;
        if (finalPrice <= 0) {
            return { purchasable: false, price: 0, isLimitedActive: false, badge: '', endAt: '' };
        }
        return {
            purchasable: true,
            price: finalPrice,
            isLimitedActive: true,
            badge: limitedEntry.badge || '✨ 期間限定',
            endAt: limitedEntry.endAt || ''
        };
    }

    if (saleType === 'normal' && basePrice > 0) {
        return {
            purchasable: true,
            price: basePrice,
            isLimitedActive: false,
            badge: '',
            endAt: ''
        };
    }

    return { purchasable: false, price: basePrice, isLimitedActive: false, badge: '', endAt: '' };
}

/**
 * テーマのミニプレビューHTMLを生成（環境設定・ショップ・ギフトコード受取で共通利用）
 */
export function buildThemePreviewHtml(themeDef) {
    const t = themeDef || THEME_CATALOG[0];
    return `
        <div class="theme-preview-box" style="background:${t.previewBg};">
            <div class="theme-mini-header" style="background:${t.previewHeader}; border-bottom:1px solid rgba(148,163,184,0.35);"></div>
            <div class="theme-mini-content">
                <span class="theme-mini-text" style="color:${t.previewText};">Aa</span>
                <div class="theme-mini-btn" style="background:${t.previewBtn};"></div>
            </div>
        </div>
    `;
}
