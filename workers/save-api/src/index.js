// ============================================================================
// workers/save-api/src/index.js
// STUDY QUEST RPG - 規模B対応 セーブ＆認証API (Cloudflare Workers + D1 完全無料枠)
// ・依存ゼロ（標準 Web Crypto API のみで動作、Node 24 でも直接ユニットテスト可能）
// ・GAS改良版と100%同一の v2 認証・楽観ロック・異常値検証プロトコル
// ・最大3端末（学校タブレット＋自宅PC＋スマホ）同時利用対応（auth_hashes LRU）
// ・1世代自動バックアップ（prev_data_json）＋ 7日間 D1 Time Travel 自動保全
// ============================================================================

const USER_ID_RE = /^[A-Za-z0-9_-]{4,48}$/;
const PIN_RE = /^\d{4,6}$/;
const MAX_ACTIVE_DEVICES = 3;
const PIN_MAX_FAILS = 5;
const PIN_LOCK_MS = 15 * 60 * 1000;
const DEFAULT_MAX_PAYLOAD_BYTES = 262144;
const DEFAULT_MAX_XP_DELTA = 15000000;
const MAX_ALLOWED_XP = 9999999999;

function buildCorsHeaders(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowedRaw = String(env?.ALLOWED_ORIGINS || '*').trim();
    let allowOrigin = '*';
    if (allowedRaw !== '*') {
        const list = allowedRaw.split(',').map(s => s.trim()).filter(Boolean);
        if (origin && list.includes(origin)) {
            allowOrigin = origin;
        } else if (list.length > 0) {
            allowOrigin = list[0];
        }
    }
    return {
        'Access-Control-Allow-Origin': allowOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Vary': 'Origin'
    };
}

function jsonResponse(body, status, request, env) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ...buildCorsHeaders(request, env)
        }
    });
}

export async function sha256Hex(text) {
    const bytes = new TextEncoder().encode(String(text));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
}

export function timingSafeEqualHex(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) {
        return false;
    }
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}

function generateSaltHex(byteLen = 16) {
    const buf = new Uint8Array(byteLen);
    crypto.getRandomValues(buf);
    return Array.from(buf).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function parseAuthHashes(raw) {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return parsed.filter(x => typeof x === 'string' && x.length === 64);
        }
    } catch {}
    if (typeof raw === 'string' && raw.length === 64) return [raw];
    return [];
}

function hasMatchingHash(hashes, candidate) {
    return hashes.some(h => timingSafeEqualHex(h, candidate));
}

function appendDeviceHash(hashes, newHash) {
    const filtered = hashes.filter(h => !timingSafeEqualHex(h, newHash));
    filtered.push(newHash);
    while (filtered.length > MAX_ACTIVE_DEVICES) filtered.shift();
    return filtered;
}

/**
 * サーバー側セーブデータ異常値サニティチェック
 * @returns {{ ok: boolean, reason?: string }}
 */
export function validateSaveSanity(nextData, prevData, env = {}) {
    if (!nextData || typeof nextData !== 'object' || Array.isArray(nextData)) {
        return { ok: false, reason: 'セーブデータ形式が不正です。' };
    }
    if (!nextData.charaInventory || typeof nextData.charaInventory !== 'object' || Object.keys(nextData.charaInventory).length === 0) {
        return { ok: false, reason: 'キャラクター所持データが空のため保存を拒否しました。' };
    }

    const xp = Number(nextData.xp);
    if (!Number.isFinite(xp) || xp < 0 || xp > MAX_ALLOWED_XP) {
        return { ok: false, reason: 'XP値が許容範囲外です。' };
    }

    const maxDelta = Math.max(100000, Number(env?.MAX_SINGLE_SAVE_XP_DELTA) || DEFAULT_MAX_XP_DELTA);
    if (prevData && typeof prevData === 'object') {
        const prevXp = Math.max(0, Number(prevData.xp) || 0);
        if (xp - prevXp > maxDelta) {
            return { ok: false, reason: `1回の保存でのXP増加量が上限(${maxDelta.toLocaleString()})を超過しています。` };
        }
    }

    // キャラ所持インベントリの異常値検査
    for (const [cid, item] of Object.entries(nextData.charaInventory)) {
        if (!item || typeof item !== 'object') {
            return { ok: false, reason: `キャラデータ(${cid})が破損しています。` };
        }
        const lv = Number(item.level);
        const cnt = Number(item.count);
        if (!Number.isFinite(lv) || lv < 1 || lv > 50) {
            return { ok: false, reason: `キャラ(${cid})のレベル値が許容範囲外です。` };
        }
        if (!Number.isFinite(cnt) || cnt < 0 || cnt > 99999) {
            return { ok: false, reason: `キャラ(${cid})の所持数が許容範囲外です。` };
        }
    }

    if (nextData.heldItemPityCount !== undefined) {
        const pity = Number(nextData.heldItemPityCount);
        if (!Number.isFinite(pity) || pity < 0 || pity > 50) {
            return { ok: false, reason: '天井カウンター値が許容範囲外です。' };
        }
    }

    return { ok: true };
}

async function handleSave(body, rawBytes, request, env) {
    const maxBytes = Math.max(32768, Number(env?.MAX_PAYLOAD_BYTES) || DEFAULT_MAX_PAYLOAD_BYTES);
    if (rawBytes > maxBytes) {
        return jsonResponse({ status: 'error', errorCode: 'PAYLOAD_TOO_LARGE', message: 'セーブデータサイズが上限を超えています。' }, 413, request, env);
    }

    const userId = String(body.userId || '').trim();
    const authSecret = String(body.authSecret || '').trim();
    const baseRevision = body.baseRevision !== undefined && body.baseRevision !== null ? Number(body.baseRevision) : null;
    const data = body.data;

    if (!USER_ID_RE.test(userId)) {
        return jsonResponse({ status: 'error', errorCode: 'INVALID_USER_ID', message: 'ユーザーIDの形式が不正です。' }, 400, request, env);
    }
    if (authSecret.length < 16) {
        return jsonResponse({ status: 'error', errorCode: 'AUTH_REQUIRED', message: '認証トークンが不足しています。' }, 401, request, env);
    }

    const secretHash = await sha256Hex(authSecret);
    const nowIso = new Date().toISOString();
    const existing = await env.DB.prepare(
        'SELECT user_id, auth_hashes, revision, data_json FROM users WHERE user_id = ?'
    ).bind(userId).first();

    let prevData = null;
    if (existing && existing.data_json) {
        try { prevData = JSON.parse(existing.data_json); } catch {}
    }

    const sanity = validateSaveSanity(data, prevData, env);
    if (!sanity.ok) {
        return jsonResponse({ status: 'error', errorCode: 'SANITY_REJECTED', message: sanity.reason }, 400, request, env);
    }

    const serialized = JSON.stringify(data);

    // 新規ユーザー登録
    if (!existing) {
        const hashesJson = JSON.stringify([secretHash]);
        await env.DB.prepare(
            'INSERT INTO users (user_id, auth_hashes, revision, data_json, prev_data_json, created_at, updated_at) VALUES (?, ?, 1, ?, NULL, ?, ?)'
        ).bind(userId, hashesJson, serialized, nowIso, nowIso).run();

        return jsonResponse({
            status: 'success',
            revision: 1,
            migrated: false
        }, 200, request, env);
    }

    const hashes = parseAuthHashes(existing.auth_hashes);
    let migrated = false;
    let nextHashesJson = existing.auth_hashes;

    if (hashes.length === 0) {
        // 旧GASデータ移行直後のグレースフル・バインド（初回保存で端末秘密鍵を紐づけ）
        nextHashesJson = JSON.stringify([secretHash]);
        migrated = true;
    } else if (!hasMatchingHash(hashes, secretHash)) {
        return jsonResponse({
            status: 'error',
            errorCode: 'AUTH_FAILED',
            message: 'この端末は認証されていません。IDカードの引き継ぎQRまたはあいことばPINでデータを再読み込みしてください。'
        }, 403, request, env);
    }

    const serverRevision = Number(existing.revision) || 1;
    if (baseRevision !== null && Number.isFinite(baseRevision) && baseRevision > 0 && baseRevision < serverRevision) {
        return jsonResponse({
            status: 'conflict',
            errorCode: 'REVISION_CONFLICT',
            serverRevision,
            message: '別の端末で新しいデータが保存されています。最新データを読み込んでください。'
        }, 409, request, env);
    }

    const nextRevision = serverRevision + 1;
    const updateRes = await env.DB.prepare(
        'UPDATE users SET auth_hashes = ?, revision = ?, prev_data_json = data_json, data_json = ?, updated_at = ? WHERE user_id = ? AND revision = ?'
    ).bind(nextHashesJson, nextRevision, serialized, nowIso, userId, serverRevision).run();

    const changes = Number(updateRes?.meta?.changes ?? 1);
    if (changes === 0) {
        return jsonResponse({
            status: 'conflict',
            errorCode: 'REVISION_CONFLICT',
            serverRevision: serverRevision + 1,
            message: '同時更新が競合しました。少し待ってから再試行してください。'
        }, 409, request, env);
    }

    return jsonResponse({
        status: 'success',
        revision: nextRevision,
        migrated
    }, 200, request, env);
}

async function handleSetPin(body, request, env) {
    const userId = String(body.userId || '').trim();
    const authSecret = String(body.authSecret || '').trim();
    const pin = String(body.pin || '').trim();

    if (!USER_ID_RE.test(userId)) {
        return jsonResponse({ status: 'error', errorCode: 'INVALID_USER_ID', message: 'ユーザーIDが不正です。' }, 400, request, env);
    }
    if (authSecret.length < 16) {
        return jsonResponse({ status: 'error', errorCode: 'AUTH_REQUIRED', message: '認証トークンが不足しています。' }, 401, request, env);
    }
    if (!PIN_RE.test(pin)) {
        return jsonResponse({ status: 'error', errorCode: 'INVALID_PIN_FORMAT', message: 'あいことばPINは半角数字4〜6桁で入力してください。' }, 400, request, env);
    }

    const existing = await env.DB.prepare(
        'SELECT user_id, auth_hashes FROM users WHERE user_id = ?'
    ).bind(userId).first();
    if (!existing) {
        return jsonResponse({ status: 'error', errorCode: 'NOT_FOUND', message: '先に「クラウドに手動保存」を実行してからPINを設定してください。' }, 404, request, env);
    }

    const secretHash = await sha256Hex(authSecret);
    const hashes = parseAuthHashes(existing.auth_hashes);
    let nextHashesJson = existing.auth_hashes;
    if (hashes.length === 0) {
        nextHashesJson = JSON.stringify([secretHash]);
    } else if (!hasMatchingHash(hashes, secretHash)) {
        return jsonResponse({ status: 'error', errorCode: 'AUTH_FAILED', message: '認証に失敗しました。' }, 403, request, env);
    }

    const salt = generateSaltHex(16);
    const pinHash = await sha256Hex(`${salt}:${pin}`);
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
        'UPDATE users SET auth_hashes = ?, pin_salt = ?, pin_hash = ?, updated_at = ? WHERE user_id = ?'
    ).bind(nextHashesJson, salt, pinHash, nowIso, userId).run();

    return jsonResponse({
        status: 'success',
        hasPin: true,
        message: '引き継ぎあいことばPINを設定しました。'
    }, 200, request, env);
}

async function handleLoad(body, request, env) {
    const userId = String(body.userId || '').trim();
    const authSecret = String(body.authSecret || '').trim();
    const clientAuthSecret = String(body.clientAuthSecret || '').trim();
    const pin = String(body.pin || '').trim();

    if (!USER_ID_RE.test(userId)) {
        return jsonResponse({ status: 'error', errorCode: 'INVALID_USER_ID', message: 'ユーザーIDの形式が不正です。' }, 400, request, env);
    }

    const existing = await env.DB.prepare(
        'SELECT user_id, auth_hashes, pin_salt, pin_hash, revision, data_json FROM users WHERE user_id = ?'
    ).bind(userId).first();

    if (!existing) {
        return jsonResponse({ status: 'error', errorCode: 'NOT_FOUND', message: '指定されたIDのデータが見つかりませんでした。' }, 404, request, env);
    }

    const hashes = parseAuthHashes(existing.auth_hashes);
    const hasPin = Boolean(existing.pin_hash && existing.pin_salt);
    let authenticated = false;
    let boundNewDevice = false;

    // 1. 引き継ぎQR / 同一端末トークンによる認証
    if (authSecret.length >= 16 && hashes.length > 0) {
        const candidateHash = await sha256Hex(authSecret);
        if (hasMatchingHash(hashes, candidateHash)) {
            authenticated = true;
        }
    }

    // 2. あいことばPINによる認証（総当たりロック付）
    if (!authenticated && pin) {
        const nowMs = Date.now();
        const rl = await env.DB.prepare(
            'SELECT fail_count, locked_until FROM pin_rate_limits WHERE user_id = ?'
        ).bind(userId).first();

        if (rl && Number(rl.locked_until) > nowMs) {
            const retryAfterSec = Math.ceil((Number(rl.locked_until) - nowMs) / 1000);
            return jsonResponse({
                status: 'error',
                errorCode: 'RATE_LIMITED',
                retryAfterSec,
                message: `あいことばの入力ミスが続いたためロック中です。約${Math.ceil(retryAfterSec / 60)}分後にやり直してください。`
            }, 429, request, env);
        }

        if (!hasPin) {
            return jsonResponse({
                status: 'error',
                errorCode: 'PIN_NOT_SET',
                hasPin: false,
                message: 'このIDにはあいことばPINが設定されていません。IDカードの「引き継ぎQR」から読み込んでください。'
            }, 403, request, env);
        }

        const expectedHash = await sha256Hex(`${existing.pin_salt}:${pin}`);
        if (!timingSafeEqualHex(existing.pin_hash, expectedHash)) {
            const nextFail = (Number(rl?.fail_count) || 0) + 1;
            const lockedUntil = nextFail >= PIN_MAX_FAILS ? (nowMs + PIN_LOCK_MS) : 0;
            await env.DB.prepare(
                'INSERT INTO pin_rate_limits (user_id, fail_count, locked_until, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET fail_count = excluded.fail_count, locked_until = excluded.locked_until, updated_at = excluded.updated_at'
            ).bind(userId, nextFail, lockedUntil, nowMs).run();

            const remaining = Math.max(0, PIN_MAX_FAILS - nextFail);
            return jsonResponse({
                status: 'error',
                errorCode: remaining === 0 ? 'RATE_LIMITED' : 'INVALID_PIN',
                remainingAttempts: remaining,
                message: remaining === 0
                    ? 'あいことばを5回間違えたため15分間ロックされました。'
                    : `あいことばPINが正しくありません（残り${remaining}回）。`
            }, remaining === 0 ? 429 : 403, request, env);
        }

        // PIN一致：ロック解除＆新端末トークンを許可リストへ追加（最大3端末）
        await env.DB.prepare('DELETE FROM pin_rate_limits WHERE user_id = ?').bind(userId).run();
        authenticated = true;
        if (clientAuthSecret.length >= 16) {
            const newDeviceHash = await sha256Hex(clientAuthSecret);
            const updatedHashes = appendDeviceHash(hashes, newDeviceHash);
            await env.DB.prepare('UPDATE users SET auth_hashes = ?, updated_at = ? WHERE user_id = ?')
                .bind(JSON.stringify(updatedHashes), new Date().toISOString(), userId).run();
            boundNewDevice = true;
        }
    }

    // 3. 旧GAS移行直後の未保護ユーザー（auth_hashes 空）の後方互換ロード
    if (!authenticated && hashes.length === 0) {
        authenticated = true;
        const bindTarget = clientAuthSecret.length >= 16 ? clientAuthSecret : authSecret;
        if (bindTarget.length >= 16) {
            const newHash = await sha256Hex(bindTarget);
            await env.DB.prepare('UPDATE users SET auth_hashes = ?, updated_at = ? WHERE user_id = ?')
                .bind(JSON.stringify([newHash]), new Date().toISOString(), userId).run();
            boundNewDevice = true;
        }
    }

    if (!authenticated) {
        return jsonResponse({
            status: 'error',
            errorCode: hasPin ? 'PIN_REQUIRED' : 'AUTH_REQUIRED',
            hasPin,
            message: hasPin
                ? 'このデータの読み込みには「あいことばPIN」の入力、またはIDカードの「引き継ぎQR」が必要です。'
                : 'このデータは保護されています。IDカードの「引き継ぎQR」を読み込むか、元の端末であいことばPINを設定してください。'
        }, 403, request, env);
    }

    let parsedData = null;
    try { parsedData = JSON.parse(existing.data_json); } catch {}
    return jsonResponse({
        status: 'success',
        data: parsedData,
        revision: Number(existing.revision) || 1,
        hasPin,
        boundNewDevice
    }, 200, request, env);
}

export default {
    async fetch(request, env) {
        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
        }

        const url = new URL(request.url);
        if (request.method === 'GET' && (url.pathname === '/health' || url.searchParams.get('action') === 'health')) {
            return jsonResponse({
                status: 'ok',
                backend: 'cloudflare-d1',
                protocolVersion: 2,
                timestamp: new Date().toISOString()
            }, 200, request, env);
        }

        if (request.method !== 'POST') {
            return jsonResponse({ status: 'error', errorCode: 'METHOD_NOT_ALLOWED', message: 'POST リクエストを使用してください。' }, 405, request, env);
        }

        let rawText = '';
        try {
            rawText = await request.text();
        } catch {
            return jsonResponse({ status: 'error', errorCode: 'BAD_REQUEST', message: 'リクエスト本文を読み込めませんでした。' }, 400, request, env);
        }

        const rawBytes = new TextEncoder().encode(rawText).byteLength;
        let body;
        try {
            body = JSON.parse(rawText);
        } catch {
            return jsonResponse({ status: 'error', errorCode: 'INVALID_JSON', message: 'JSON形式が不正です。' }, 400, request, env);
        }

        const action = String(body?.action || '').trim();
        try {
            if (action === 'save') return await handleSave(body, rawBytes, request, env);
            if (action === 'load') return await handleLoad(body, request, env);
            if (action === 'setPin') return await handleSetPin(body, request, env);
            return jsonResponse({ status: 'error', errorCode: 'INVALID_ACTION', message: `無効なアクションです: ${action}` }, 400, request, env);
        } catch (err) {
            console.error('[SQ-Worker] 内部エラー:', err);
            return jsonResponse({ status: 'error', errorCode: 'INTERNAL_ERROR', message: 'サーバー内部エラーが発生しました。' }, 500, request, env);
        }
    }
};
