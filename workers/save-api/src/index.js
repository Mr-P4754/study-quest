// ============================================================================
// workers/save-api/src/index.js
// STUDY QUEST RPG - 規模B対応 セーブAPI (Cloudflare Workers + D1 完全無料枠 / Ver 13.2.0)
// ・依存ゼロ（標準 Web API のみで動作、Node 24 でも直接ユニットテスト可能）
// ・ユーザーID単体によるシンプル引き継ぎ（低学年UX配慮：あいことばPIN・端末鍵ブロック廃止）
// ・楽観ロック(revision)による他端末競合検知 ＆ ユーザー承認による forceOverwrite 強制上書き
// ・サーバー側異常値サニティチェック（空インベントリ拒否・XP/Lv/所持数/天井検証）
// ・1世代自動バックアップ（prev_data_json）＋ 7日間 D1 Time Travel 自動保全
// ============================================================================

const USER_ID_RE = /^[A-Za-z0-9_-]{4,48}$/;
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
    const baseRevision = body.baseRevision !== undefined && body.baseRevision !== null ? Number(body.baseRevision) : null;
    const forceOverwrite = body.forceOverwrite === true;
    const data = body.data;

    if (!USER_ID_RE.test(userId)) {
        return jsonResponse({ status: 'error', errorCode: 'INVALID_USER_ID', message: 'ユーザーIDの形式が不正です。' }, 400, request, env);
    }

    const nowIso = new Date().toISOString();
    const existing = await env.DB.prepare(
        'SELECT user_id, revision, data_json, updated_at FROM users WHERE user_id = ?'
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
        await env.DB.prepare(
            'INSERT INTO users (user_id, revision, data_json, prev_data_json, created_at, updated_at) VALUES (?, 1, ?, NULL, ?, ?)'
        ).bind(userId, serialized, nowIso, nowIso).run();

        return jsonResponse({
            status: 'success',
            revision: 1,
            overwritten: false
        }, 200, request, env);
    }

    const serverRevision = Number(existing.revision) || 1;
    const serverXp = (prevData && typeof prevData.xp === 'number' && Number.isFinite(prevData.xp))
        ? Math.max(0, Math.floor(prevData.xp))
        : (prevData && Number.isFinite(Number(prevData.xp)) ? Math.max(0, Math.floor(Number(prevData.xp))) : null);
    const serverUpdatedAt = String(existing.updated_at || '');

    if (!forceOverwrite && baseRevision !== null && Number.isFinite(baseRevision) && baseRevision > 0 && baseRevision < serverRevision) {
        return jsonResponse({
            status: 'conflict',
            errorCode: 'REVISION_CONFLICT',
            serverRevision,
            serverUpdatedAt,
            serverXp,
            message: '他端末での保存データがあります。上書きして保存しますか？'
        }, 409, request, env);
    }

    const nextRevision = serverRevision + 1;
    let updateRes;
    if (forceOverwrite) {
        // ユーザー承認による強制上書き時も直前データは必ず prev_data_json へ退避
        updateRes = await env.DB.prepare(
            'UPDATE users SET revision = ?, prev_data_json = data_json, data_json = ?, updated_at = ? WHERE user_id = ?'
        ).bind(nextRevision, serialized, nowIso, userId).run();
    } else {
        updateRes = await env.DB.prepare(
            'UPDATE users SET revision = ?, prev_data_json = data_json, data_json = ?, updated_at = ? WHERE user_id = ? AND revision = ?'
        ).bind(nextRevision, serialized, nowIso, userId, serverRevision).run();
    }

    const changes = Number(updateRes?.meta?.changes ?? 1);
    if (!forceOverwrite && changes === 0) {
        return jsonResponse({
            status: 'conflict',
            errorCode: 'REVISION_CONFLICT',
            serverRevision: serverRevision + 1,
            serverUpdatedAt,
            serverXp,
            message: '他端末での保存データがあります。上書きして保存しますか？'
        }, 409, request, env);
    }

    return jsonResponse({
        status: 'success',
        revision: nextRevision,
        overwritten: forceOverwrite
    }, 200, request, env);
}

async function handleLoad(body, request, env) {
    const userId = String(body.userId || '').trim();

    if (!USER_ID_RE.test(userId)) {
        return jsonResponse({ status: 'error', errorCode: 'INVALID_USER_ID', message: 'ユーザーIDの形式が不正です。' }, 400, request, env);
    }

    const existing = await env.DB.prepare(
        'SELECT user_id, revision, data_json, updated_at FROM users WHERE user_id = ?'
    ).bind(userId).first();

    if (!existing) {
        return jsonResponse({ status: 'error', errorCode: 'NOT_FOUND', message: '指定されたIDのデータが見つかりませんでした。' }, 404, request, env);
    }

    let parsedData = null;
    try { parsedData = JSON.parse(existing.data_json); } catch {}
    return jsonResponse({
        status: 'success',
        data: parsedData,
        revision: Number(existing.revision) || 1,
        updatedAt: String(existing.updated_at || '')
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
                authMode: 'user-id-only',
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
            return jsonResponse({ status: 'error', errorCode: 'INVALID_ACTION', message: `無効なアクションです: ${action}` }, 400, request, env);
        } catch (err) {
            console.error('[SQ-Worker] 内部エラー:', err);
            return jsonResponse({ status: 'error', errorCode: 'INTERNAL_ERROR', message: 'サーバー内部エラーが発生しました。' }, 500, request, env);
        }
    }
};
