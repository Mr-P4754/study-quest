#!/usr/bin/env node
// ============================================================================
// scripts/sync-static-data.mjs
// Ver 13.0.0: GAS から共通マスター ＆ 全12学年JSONを1並列直列で安全取得し、
// GitHub Pages 静的配信用ディレクトリ（_site/data）へミラー生成するスクリプト
// （Gitコミット不要・本番GASへの負荷は1並列のみ・障害時は既存Pages配信分を自動保全）
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export const GRADE_FILE_MAP = Object.freeze({
    '小1': 'g01.json',
    '小2': 'g02.json',
    '小3': 'g03.json',
    '小4': 'g04.json',
    '小5': 'g05.json',
    '小6': 'g06.json',
    '中1': 'g07.json',
    '中2': 'g08.json',
    '中3': 'g09.json',
    '高1': 'g10.json',
    '高2': 'g11.json',
    '高3': 'g12.json'
});

const SENSITIVE_KEYS = new Set([
    'giftCodes',
    'GiftCodes',
    'gift_codes',
    'users',
    'Users',
    'authHash',
    'authSecret',
    'pinHash',
    'pinSalt'
]);

/**
 * 公開静的JSONに機密キーが誤混入しないようトップレベルをサニタイズ
 */
export function sanitizePublicPayload(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        if (SENSITIVE_KEYS.has(k)) continue;
        out[k] = v;
    }
    return out;
}

/**
 * js/state.js から現行 API_URL を抽出
 */
export function readDefaultApiUrl(rootDir = ROOT) {
    try {
        const stateSrc = fs.readFileSync(path.join(rootDir, 'js/state.js'), 'utf-8');
        const m = stateSrc.match(/export\s+const\s+API_URL\s*=\s*['"]([^'"]+)['"]/);
        return m ? m[1] : '';
    } catch {
        return '';
    }
}

async function fetchJsonWithTimeout(url, fetchImpl, timeoutMs = 25000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetchImpl(url, {
            method: 'GET',
            headers: { 'Accept': 'application/json' },
            signal: controller.signal
        });
        clearTimeout(timer);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } catch (err) {
        clearTimeout(timer);
        throw err;
    }
}

function sleep(ms) {
    return ms > 0 ? new Promise(r => setTimeout(r, ms)) : Promise.resolve();
}

/**
 * GAS → 静的JSONミラー一式を生成
 * @param {object} opts
 * @param {string} opts.apiUrl - GAS Web App URL
 * @param {string} opts.outDir - 出力先ディレクトリ（例: _site/data）
 * @param {string} [opts.fallbackBaseUrl] - GAS失敗時に前回公開分を引き継ぐベースURL
 * @param {number} [opts.delayMs=300] - 学年ごとの丁寧待機ミリ秒（GAS 30並列保護）
 * @param {number} [opts.timeoutMs=25000]
 * @param {typeof fetch} [opts.fetchImpl=globalThis.fetch]
 */
export async function buildStaticDataMirror({
    apiUrl,
    outDir,
    fallbackBaseUrl = '',
    delayMs = 300,
    timeoutMs = 25000,
    fetchImpl = globalThis.fetch
}) {
    if (!outDir) throw new Error('outDir is required');
    const gradesDir = path.join(outDir, 'grades');
    fs.mkdirSync(gradesDir, { recursive: true });

    const cleanFallbackBase = String(fallbackBaseUrl || '').replace(/\/+$/, '');
    const stats = {
        masterSource: 'none',
        gradesFromGas: 0,
        gradesFromFallback: 0,
        gradesFailed: 0
    };

    const manifest = {
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        masterFile: 'master.json',
        masterUpdatedAt: '',
        grades: {}
    };

    // 1. 共通マスター取得（GAS優先 → 失敗時は前回公開Pagesから保全）
    let masterData = null;
    if (apiUrl) {
        try {
            const rawMaster = await fetchJsonWithTimeout(`${apiUrl}?action=master&t=${Date.now()}`, fetchImpl, timeoutMs);
            if (rawMaster && typeof rawMaster === 'object' && !rawMaster.error && Array.isArray(rawMaster.characters)) {
                masterData = sanitizePublicPayload(rawMaster);
                stats.masterSource = 'gas';
            }
        } catch (err) {
            console.warn(`[SQ-StaticMirror] マスターのGAS取得失敗: ${err.message}`);
        }
    }
    if (!masterData && cleanFallbackBase) {
        try {
            const fbMaster = await fetchJsonWithTimeout(`${cleanFallbackBase}/master.json?t=${Date.now()}`, fetchImpl, 12000);
            if (fbMaster && typeof fbMaster === 'object' && Array.isArray(fbMaster.characters)) {
                masterData = sanitizePublicPayload(fbMaster);
                stats.masterSource = 'fallback';
            }
        } catch (err) {
            console.warn(`[SQ-StaticMirror] マスターのフォールバック取得スキップ: ${err.message}`);
        }
    }

    if (masterData) {
        manifest.masterUpdatedAt = String(masterData.updatedAt || masterData.version || manifest.generatedAt);
        fs.writeFileSync(path.join(outDir, 'master.json'), JSON.stringify(masterData), 'utf-8');
    }

    // 2. 全12学年を1並列直列で丁寧取得（GAS 30並列枠を圧迫しない）
    const entries = Object.entries(GRADE_FILE_MAP);
    for (let i = 0; i < entries.length; i++) {
        const [gradeName, fileName] = entries[i];
        if (i > 0 && delayMs > 0) await sleep(delayMs);

        let gradeData = null;
        let source = 'none';

        if (apiUrl) {
            try {
                const url = `${apiUrl}?grade=${encodeURIComponent(gradeName)}&t=${Date.now()}`;
                const rawGrade = await fetchJsonWithTimeout(url, fetchImpl, timeoutMs);
                if (rawGrade && typeof rawGrade === 'object' && !rawGrade.error && (Array.isArray(rawGrade.questions) || Array.isArray(rawGrade.typing))) {
                    gradeData = sanitizePublicPayload(rawGrade);
                    gradeData.grade = gradeName;
                    gradeData.gradeCode = gradeName;
                    source = 'gas';
                }
            } catch (err) {
                console.warn(`[SQ-StaticMirror] 学年【${gradeName}】のGAS取得失敗: ${err.message}`);
            }
        }

        if (!gradeData && cleanFallbackBase) {
            try {
                const fbGrade = await fetchJsonWithTimeout(`${cleanFallbackBase}/grades/${fileName}?t=${Date.now()}`, fetchImpl, 12000);
                if (fbGrade && typeof fbGrade === 'object' && (Array.isArray(fbGrade.questions) || Array.isArray(fbGrade.typing))) {
                    gradeData = sanitizePublicPayload(fbGrade);
                    source = 'fallback';
                }
            } catch (err) {
                console.warn(`[SQ-StaticMirror] 学年【${gradeName}】のフォールバック取得スキップ: ${err.message}`);
            }
        }

        if (gradeData) {
            fs.writeFileSync(path.join(gradesDir, fileName), JSON.stringify(gradeData), 'utf-8');
            const qCount = Array.isArray(gradeData.questions) ? gradeData.questions.length : 0;
            const tCount = Array.isArray(gradeData.typing) ? gradeData.typing.length : 0;
            manifest.grades[gradeName] = {
                file: `grades/${fileName}`,
                updatedAt: String(gradeData.updatedAt || gradeData.version || manifest.generatedAt),
                questionCount: qCount,
                typingCount: tCount
            };
            if (source === 'gas') stats.gradesFromGas++;
            else stats.gradesFromFallback++;
        } else {
            stats.gradesFailed++;
        }
    }

    // マスターまたは1学年以上取得できた場合のみ manifest.json を出力（全滅時は生成せずクライアントがGAS直結へ自動フォールバック）
    if (masterData || Object.keys(manifest.grades).length > 0) {
        fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');
    }

    return { manifest, stats };
}

function parseCliArgs(argv) {
    const args = {
        outDir: path.join(ROOT, '_site/data'),
        apiUrl: process.env.SQ_GAS_API_URL || readDefaultApiUrl(ROOT),
        fallbackBaseUrl: process.env.SQ_FALLBACK_DATA_URL || '',
        delayMs: 300
    };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--out' && argv[i + 1]) args.outDir = path.resolve(argv[++i]);
        else if (argv[i] === '--api-url' && argv[i + 1]) args.apiUrl = argv[++i];
        else if (argv[i] === '--fallback-base-url' && argv[i + 1]) args.fallbackBaseUrl = argv[++i];
        else if (argv[i] === '--delay-ms' && argv[i + 1]) args.delayMs = Math.max(0, Number(argv[++i]) || 0);
    }
    return args;
}

// CLI 直接実行時エントリーポイント
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const opts = parseCliArgs(process.argv.slice(2));
    console.log(`[SQ-StaticMirror] 静的JSONミラー生成開始 -> ${opts.outDir}`);
    buildStaticDataMirror(opts)
        .then(({ manifest, stats }) => {
            console.log(
                `[SQ-StaticMirror] 完了: master=${stats.masterSource}, ` +
                `grades(gas=${stats.gradesFromGas}, fallback=${stats.gradesFromFallback}, failed=${stats.gradesFailed}), ` +
                `indexed=${Object.keys(manifest.grades).length}/12`
            );
        })
        .catch((err) => {
            // GAS一時障害でもフロントエンドのデプロイ自体を止めない（クライアントが自動GASフォールバックするため安全）
            console.warn('[SQ-StaticMirror] ビルド時ミラー生成をスキップしました（クライアントはGASへ自動フォールバックします）:', err.message);
            process.exit(0);
        });
}
