// ============================================================================
// js/core/dom-utils.js
// Ver 13.1.0: 全モジュール共通 DOM安全化・数値フォーマット・配列/文字列ユーティリティ
// ・6ファイルに重複していた escapeHtml / escHtml / escapeGiftHtml を一本化
// ============================================================================

/**
 * HTML特殊文字をエスケープしてXSSを防止
 * @param {unknown} str
 * @returns {string}
 */
export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * 全角英数記号を半角へ正規化
 * @param {unknown} str
 * @returns {string}
 */
export function toHalfWidth(str) {
    if (str === null || str === undefined || str === '') return '';
    return String(str).replace(/[！-～]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
}

/**
 * 半角英数記号を全角へ変換
 * @param {unknown} str
 * @returns {string}
 */
export function toFullWidth(str) {
    if (str === null || str === undefined || str === '') return '';
    return String(str).replace(/[!-~]/g, (s) => String.fromCharCode(s.charCodeAt(0) + 0xFEE0));
}

/**
 * 数値を [min, max] の範囲へクランプ
 * @param {number} val
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(val, min, max) {
    const num = Number(val);
    if (!Number.isFinite(num)) return min;
    return Math.min(max, Math.max(min, num));
}

/**
 * 元の配列を変更せず Fisher-Yates 法でシャッフルした新配列を返す
 * @template T
 * @param {T[]} arr
 * @returns {T[]}
 */
export function shuffleArray(arr) {
    const out = Array.isArray(arr) ? arr.slice() : [];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = out[i];
        out[i] = out[j];
        out[j] = tmp;
    }
    return out;
}

/**
 * 日本語コンパクト数値表記（10万以上は「万」、1億以上は「億」）
 * @param {number|string} n
 * @returns {string}
 */
export function formatJaNumber(n) {
    const val = Math.floor(Number(n) || 0);
    if (val >= 100000000) return `${(val / 100000000).toFixed(2)}億`;
    if (val >= 100000) return `${(val / 10000).toFixed(1)}万`;
    return val.toLocaleString('ja-JP');
}
