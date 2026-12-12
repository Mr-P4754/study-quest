// ============================================================================
// js/adventure/craft-blueprint.js
// Ver 13.1.0: 『クラフト＆ナイト・サバイバル』疎配列セーブ変換 ＆ Base62 QR設計図コーデック
// （js/craft-survival-engine.js から純粋ロジックを分離: REQ-MOD03）
// ============================================================================

import {
    TOTAL_TILES,
    HQ_INDEX,
    MAX_AP,
    B62_CHARS,
    BUILDING_ORDER,
    BUILDING_DEFS,
    getBuildingMaxHp
} from './craft-defs.js?v=13.2.0';

const GUARD_ATTR_CODES = ['ATK', 'TIME', 'EXP', 'ALL'];

/**
 * タイル配置（Map または [[idx, typeId, lv], ...]）を Base62 圧縮文字列へ変換
 */
export function encodeTilesToB62(tilesSource) {
    let tileStr = '';
    if (!tilesSource) return tileStr;
    const entries = tilesSource instanceof Map ? Array.from(tilesSource.values()) : tilesSource;
    for (const entry of entries) {
        const idx = Array.isArray(entry) ? Number(entry[0]) : Number(entry?.idx);
        const typeId = Array.isArray(entry) ? String(entry[1]) : String(entry?.typeId || '');
        const lv = Array.isArray(entry) ? Number(entry[2] || 1) : Number(entry?.lv || 1);
        const typeIdx = BUILDING_ORDER.indexOf(typeId);
        if (typeIdx < 0 || !Number.isFinite(idx) || idx < 0 || idx >= TOTAL_TILES || idx === HQ_INDEX) continue;
        const kindLv = typeIdx * 3 + Math.min(2, Math.max(0, lv - 1));
        tileStr += B62_CHARS[idx] + B62_CHARS[kindLv];
    }
    return tileStr;
}

/**
 * Base62 文字列または配列形式のタイル設計図を Map へ復元
 */
export function decodeB62ToTiles(rawTiles) {
    const tiles = new Map();
    if (typeof rawTiles === 'string') {
        for (let i = 0; i + 1 < rawTiles.length; i += 2) {
            const idx = B62_CHARS.indexOf(rawTiles[i]);
            const kindLv = B62_CHARS.indexOf(rawTiles[i + 1]);
            if (idx < 0 || idx >= TOTAL_TILES || idx === HQ_INDEX || kindLv < 0) continue;
            const typeIdx = Math.floor(kindLv / 3);
            const lv = (kindLv % 3) + 1;
            const typeId = BUILDING_ORDER[typeIdx];
            if (!typeId || !BUILDING_DEFS[typeId]) continue;
            const maxHp = getBuildingMaxHp(typeId, lv);
            tiles.set(idx, { idx, typeId, lv, hp: maxHp, maxHp });
        }
    } else if (Array.isArray(rawTiles)) {
        rawTiles.forEach(entry => {
            if (!Array.isArray(entry) || entry.length < 2) return;
            const idx = parseInt(entry[0], 10);
            const typeId = typeof entry[1] === 'number' ? BUILDING_ORDER[entry[1]] : String(entry[1]);
            const lv = Math.min(3, Math.max(1, parseInt(entry[2], 10) || 1));
            if (isNaN(idx) || idx < 0 || idx >= TOTAL_TILES || idx === HQ_INDEX || !BUILDING_DEFS[typeId]) return;
            const maxHp = getBuildingMaxHp(typeId, lv);
            tiles.set(idx, { idx, typeId, lv, hp: maxHp, maxHp });
        });
    }
    return tiles;
}

/**
 * 保存済みランデータ（疎配列）からランタイム状態オブジェクトへ復元
 */
export function hydrateCraftRunFromSave(saved, { charaInventory = {}, fallbackGrade = '小3' } = {}) {
    const tiles = new Map();
    if (Array.isArray(saved?.tiles)) {
        saved.tiles.forEach(entry => {
            if (!Array.isArray(entry) || entry.length < 4) return;
            const idx = parseInt(entry[0], 10);
            const typeId = String(entry[1]);
            const lv = Math.min(3, Math.max(1, parseInt(entry[2], 10) || 1));
            if (isNaN(idx) || idx < 0 || idx >= TOTAL_TILES || idx === HQ_INDEX) return;
            if (!BUILDING_DEFS[typeId]) return;
            const maxHp = getBuildingMaxHp(typeId, lv);
            const hp = Math.min(maxHp, Math.max(1, Math.floor(Number(entry[3]) || maxHp)));
            tiles.set(idx, { idx, typeId, lv, hp, maxHp });
        });
    }

    const guards = {};
    const usedCharIds = new Set();
    if (saved?.guards && typeof saved.guards === 'object') {
        Object.keys(saved.guards).forEach(k => {
            const idx = parseInt(k, 10);
            const charId = String(saved.guards[k]);
            const tile = tiles.get(idx);
            if (!tile || tile.typeId !== 'G1') return;
            if (!charaInventory || !charaInventory[charId]) return;
            if (usedCharIds.has(charId)) return;
            usedCharIds.add(charId);
            guards[String(idx)] = charId;
        });
    }

    const baseMaxHp = Math.min(1500, Math.max(500, Math.floor(Number(saved?.baseMaxHp) || 500)));
    const baseHp = Math.min(baseMaxHp, Math.max(1, Math.floor(Number(saved?.baseHp) || baseMaxHp)));

    return {
        day: Math.max(1, parseInt(saved?.day, 10) || 1),
        phase: 'day',
        ap: Math.min(MAX_AP, Math.max(0, Number.isFinite(Number(saved?.ap)) ? parseInt(saved.ap, 10) : MAX_AP)),
        grade: String(saved?.grade || fallbackGrade),
        subject: String(saved?.subject || 'ALL'),
        unit: String(saved?.unit || 'ALL'),
        baseHp,
        baseMaxHp,
        res: {
            w: Math.max(0, parseInt(saved?.res?.w, 10) || 0),
            s: Math.max(0, parseInt(saved?.res?.s, 10) || 0),
            m: Math.max(0, parseInt(saved?.res?.m, 10) || 0)
        },
        tiles,
        guards,
        pendingXp: Math.max(0, Math.floor(Number(saved?.pendingXp) || 0)),
        dayMiningCombo: 0,
        isMockFriendRun: false,
        friendMeta: null
    };
}

/**
 * ランタイム状態オブジェクトを疎配列形式のセーブオブジェクトへシリアライズ
 */
export function serializeCraftRunForSave(stateObj, { charaInventory = {} } = {}) {
    const sparseTiles = [];
    stateObj.tiles.forEach(t => {
        if (t.hp > 0 && t.idx !== HQ_INDEX && BUILDING_DEFS[t.typeId]) {
            sparseTiles.push([t.idx, t.typeId, t.lv, Math.max(1, Math.floor(t.hp))]);
        }
    });
    const cleanGuards = {};
    Object.keys(stateObj.guards || {}).forEach(k => {
        const tile = stateObj.tiles.get(Number(k));
        const charId = String(stateObj.guards[k]);
        if (tile && tile.typeId === 'G1' && charaInventory && charaInventory[charId]) {
            cleanGuards[String(k)] = charId;
        }
    });

    return {
        day: stateObj.day,
        phase: 'day',
        ap: stateObj.ap,
        grade: stateObj.grade,
        subject: stateObj.subject,
        unit: stateObj.unit,
        baseHp: Math.max(1, Math.floor(stateObj.baseHp)),
        baseMaxHp: Math.max(500, Math.floor(stateObj.baseMaxHp)),
        res: {
            w: Math.max(0, Math.floor(stateObj.res.w)),
            s: Math.max(0, Math.floor(stateObj.res.s)),
            m: Math.max(0, Math.floor(stateObj.res.m))
        },
        tiles: sparseTiles,
        guards: cleanGuards,
        pendingXp: Math.max(0, Math.floor(stateObj.pendingXp || 0))
    };
}

/**
 * 受信したQR設計図ペイロードをフレンド見学/模擬防衛オブジェクトへデコード
 */
export function decodeCraftBlueprintPayload(decoded, { unpackAvatarCode } = {}) {
    const data = decoded?.data || {};
    const tiles = decodeB62ToTiles(data.t);

    const guards = {};
    const guardProfiles = {};
    if (Array.isArray(data.g)) {
        data.g.slice(0, 4).forEach(entry => {
            if (!Array.isArray(entry) || entry.length < 2) return;
            const idx = parseInt(entry[0], 10);
            const charId = String(entry[1]);
            const lv = Math.max(1, parseInt(entry[2], 10) || 1);
            const attr = GUARD_ATTR_CODES[Number(entry[3]) || 0] || 'ATK';
            const tile = tiles.get(idx);
            if (!tile || tile.typeId !== 'G1') return;
            guards[String(idx)] = charId;
            guardProfiles[String(idx)] = { charId, lv, attr };
        });
    }

    const { avatar, msg } = typeof unpackAvatarCode === 'function'
        ? unpackAvatarCode(data.a)
        : { avatar: null, msg: '' };
    const day = Math.max(1, parseInt(data.d, 10) || 1);
    const baseMaxHp = Math.min(1500, Math.max(500, parseInt(data.h, 10) || 500));
    const fingerprint = `${day}_${typeof data.t === 'string' ? data.t : JSON.stringify(data.t || [])}_${JSON.stringify(data.a || [])}`;

    return {
        day,
        baseMaxHp,
        avatar,
        msg,
        tiles,
        guards,
        guardProfiles,
        fingerprint
    };
}
