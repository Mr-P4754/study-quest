// ============================================================================
// tests/static-integrity.test.mjs
// ローカル実行: node --test tests/*.test.mjs
// 静的品質チェック（JS構文・CSS括弧・ESM import/export・?v=同期・禁止パターン検出）
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir, ext) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...walkFiles(full, ext));
        } else if (entry.name.endsWith(ext)) {
            out.push(full);
        }
    }
    return out.sort();
}

const JS_FILES = walkFiles(path.join(ROOT, 'js'), '.js');
const CSS_FILES = walkFiles(path.join(ROOT, 'css'), '.css');
const SW_PATH = path.join(ROOT, 'sw.js');
const INDEX_PATH = path.join(ROOT, 'index.html');

function stripComments(src) {
    return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

describe('静的品質・整合性チェック (REQ-CI01)', () => {
    it('全JSファイルおよびsw.jsが node --check に合格すること', () => {
        for (const file of [...JS_FILES, SW_PATH]) {
            assert.doesNotThrow(
                () => execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }),
                `Syntax error in ${path.relative(ROOT, file)}`
            );
        }
    });

    it('全CSSファイルの波括弧 { / } が一致していること', () => {
        for (const file of CSS_FILES) {
            const raw = fs.readFileSync(file, 'utf-8');
            const clean = raw.replace(/\/\*[\s\S]*?\*\//g, '');
            const opens = (clean.match(/\{/g) || []).length;
            const closes = (clean.match(/\}/g) || []).length;
            assert.equal(opens, closes, `${path.relative(ROOT, file)}: {=${opens} vs }=${closes}`);
        }
    });

    it('全ESモジュールの相対名前付き import が対象モジュールの export に存在すること', () => {
        const exportsByFile = new Map();
        for (const file of JS_FILES) {
            if (path.basename(file) === 'jsQR.min.js') continue;
            const clean = stripComments(fs.readFileSync(file, 'utf-8'));
            const exported = new Set();
            for (const m of clean.matchAll(/\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) {
                exported.add(m[1]);
            }
            for (const m of clean.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
                for (const item of m[1].split(',')) {
                    const trimmed = item.trim();
                    if (!trimmed) continue;
                    const parts = trimmed.split(/\s+as\s+/);
                    exported.add(parts[parts.length - 1].trim());
                }
            }
            exportsByFile.set(path.resolve(file), exported);
        }

        const errors = [];
        for (const file of JS_FILES) {
            if (path.basename(file) === 'jsQR.min.js') continue;
            const clean = stripComments(fs.readFileSync(file, 'utf-8'));
            const re = /import\s*\{([^}]+)\}\s*from\s*['"](\.[^?'"\n]+)(?:\?[^'"\n]*)?['"]/g;
            for (const m of clean.matchAll(re)) {
                const targetAbs = path.resolve(path.dirname(file), m[2]);
                const targetExports = exportsByFile.get(targetAbs);
                if (!targetExports) {
                    errors.push(`${path.relative(ROOT, file)}: missing module ${m[2]}`);
                    continue;
                }
                for (const item of m[1].split(',')) {
                    const trimmed = item.trim();
                    if (!trimmed) continue;
                    const orig = trimmed.split(/\s+as\s+/)[0].trim();
                    if (!targetExports.has(orig)) {
                        errors.push(`${path.relative(ROOT, file)} imports '${orig}' from ${m[2]}, which is NOT exported`);
                    }
                }
            }
        }
        assert.deepEqual(errors, [], `ESM import errors:\n${errors.join('\n')}`);
    });

    it('index.html・sw.js・全JSファイルのバージョンおよび ?v= クエリが完全同期していること', () => {
        const indexHtml = fs.readFileSync(INDEX_PATH, 'utf-8');
        const verMatch = indexHtml.match(/class="version-text"[^>]*>Ver\s+(\d+\.\d+\.\d+)<\/div>/);
        assert.ok(verMatch, 'index.html に Ver X.Y.Z 表記が見つかりません');
        const expectedVer = verMatch[1];

        // index.html 内の全 ?v= クエリ
        for (const m of indexHtml.matchAll(/\?v=(\d+\.\d+\.\d+)/g)) {
            assert.equal(m[1], expectedVer, `index.html にバージョン不一致の ?v=${m[1]} が残存 (期待: ${expectedVer})`);
        }

        // sw.js の CACHE_NAME および PRECACHE_ASSETS
        const swSrc = fs.readFileSync(SW_PATH, 'utf-8');
        const cacheMatch = swSrc.match(/const\s+CACHE_NAME\s*=\s*'sq-static-v(\d+\.\d+\.\d+)'/);
        assert.ok(cacheMatch, 'sw.js に CACHE_NAME が見つかりません');
        assert.equal(cacheMatch[1], expectedVer, `sw.js CACHE_NAME(${cacheMatch[1]}) !== ${expectedVer}`);

        for (const m of swSrc.matchAll(/\?v=(\d+\.\d+\.\d+)/g)) {
            assert.equal(m[1], expectedVer, `sw.js にバージョン不一致の ?v=${m[1]} が残存 (期待: ${expectedVer})`);
        }

        // PRECACHE_ASSETS 内のローカルファイル実在チェック ＆ 大型MP3混入禁止チェック
        const precacheMatch = swSrc.match(/const\s+PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
        assert.ok(precacheMatch, 'sw.js に PRECACHE_ASSETS が見つかりません');
        const precacheItems = Array.from(precacheMatch[1].matchAll(/'([^']+)'/g)).map(m => m[1]);
        assert.ok(precacheItems.length > 10, 'PRECACHE_ASSETS が空です');

        for (const asset of precacheItems) {
            assert.equal(/\.(mp3|wav|ogg|m4a)(\?|$)/i.test(asset), false, `大型音声アセットがPRECACHE_ASSETSに含まれています: ${asset}`);
            if (asset.startsWith('http://') || asset.startsWith('https://')) continue;
            const rel = asset.split('?')[0].replace(/^\.\//, '');
            if (!rel) continue; // './'
            assert.ok(fs.existsSync(path.join(ROOT, rel)), `PRECACHE_ASSETS のパスが存在しません: ${asset}`);
        }

        // 全JSファイルの相対インポート ?v= クエリ同期チェック
        for (const file of JS_FILES) {
            if (path.basename(file) === 'jsQR.min.js') continue;
            const src = fs.readFileSync(file, 'utf-8');
            for (const m of src.matchAll(/\?v=(\d+\.\d+\.\d+)/g)) {
                assert.equal(m[1], expectedVer, `${path.relative(ROOT, file)} にバージョン不一致の ?v=${m[1]} (期待: ${expectedVer})`);
            }
        }
    });

    it('禁止パターン（本番デバッグ口・外部QR API・旧バグコード）が再混入していないこと', () => {
        const targets = [INDEX_PATH, SW_PATH, ...JS_FILES.filter(f => path.basename(f) !== 'jsQR.min.js')];
        for (const file of targets) {
            const src = fs.readFileSync(file, 'utf-8');
            const rel = path.relative(ROOT, file);

            assert.equal(/debugStudyel|setupQaFloatingBar|qa=true/.test(src), false, `${rel}: 本番デバッグツール残存`);
            assert.equal(/api\.qrserver\.com/.test(src), false, `${rel}: 外部QR API (api.qrserver.com) 残存`);
            assert.equal(/cdn\.jsdelivr\.net\/npm\/jsqr/i.test(src), false, `${rel}: 外部CDN版 jsQR 残存`);
            assert.equal(/isEvolved\s*&&[^\n]*customValue/.test(src), false, `${rel}: 旧 isEvolved && customValue パターン残存`);

            // スタディエルIDの .split('_')[1] 禁止（ui-manager.js の計算記録キーは許容）
            if (rel !== 'js/ui-manager.js') {
                assert.equal(/\.split\('_'\)/.test(src), false, `${rel}: 禁止された .split('_') が検出されました`);
            }
        }
    });

    it('全JSファイルでネイティブ alert()/confirm() が残存していないこと・#app-modal-overlay が最前面(z950)であること (REQ-DLG01..03)', () => {
        const indexHtml = fs.readFileSync(INDEX_PATH, 'utf-8');
        assert.ok(
            /id="app-modal-overlay"[^>]*overlay-z950/.test(indexHtml),
            'index.html の #app-modal-overlay に overlay-z950 が設定されていません'
        );

        const violations = [];
        for (const file of JS_FILES) {
            if (path.basename(file) === 'jsQR.min.js') continue;
            const rel = path.relative(ROOT, file);
            const raw = fs.readFileSync(file, 'utf-8');
            const lines = raw.split('\n');
            let inShowNextAppModal = false;
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                if (rel === 'js/ui-manager.js') {
                    if (/^function\s+showNextAppModal\s*\(/.test(line)) inShowNextAppModal = true;
                    else if (inShowNextAppModal && /^export\s+function\s+showAppModal/.test(line)) inShowNextAppModal = false;
                }
                // 単一行コメントを除去してネイティブ呼び出しを検査
                const codePart = line.replace(/\/\/.*$/, '');
                if (/(?:^|[^\w.$])(?:window\.)?(?:alert|confirm)\s*\(/.test(codePart)) {
                    if (rel === 'js/ui-manager.js' && inShowNextAppModal) continue;
                    violations.push(`${rel}:${i + 1}: ${line.trim()}`);
                }
            }
        }
        assert.deepEqual(
            violations,
            [],
            `ネイティブ alert()/confirm() の残存を検出しました:\n${violations.join('\n')}`
        );
    });

    it('Ver 13.0.0 静的JSONミラー・Cloudflare Worker 構文・Pages公開隔離・SWデータキャッシュ設定が正常であること (REQ-CDN01..03 / REQ-BE03)', () => {
        const extraScripts = [
            path.join(ROOT, 'scripts/sync-static-data.mjs'),
            path.join(ROOT, 'workers/save-api/src/index.js'),
            path.join(ROOT, 'workers/save-api/scripts/export-gas-to-d1.mjs')
        ];
        for (const file of extraScripts) {
            assert.ok(fs.existsSync(file), `必須ファイルが見つかりません: ${path.relative(ROOT, file)}`);
            assert.doesNotThrow(
                () => execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }),
                `Syntax error in ${path.relative(ROOT, file)}`
            );
        }

        // deploy-pages.yml が workers/ や scripts/ を _site へコピーしていないこと
        const deployYml = fs.readFileSync(path.join(ROOT, '.github/workflows/deploy-pages.yml'), 'utf-8');
        assert.ok(deployYml.includes('scripts/sync-static-data.mjs'), 'deploy-pages.yml に静的JSONミラー生成ステップがありません');
        assert.equal(/cp\s+-r[^\n]*\bworkers\b/.test(deployYml), false, 'workers/ が _site 公開対象に含まれています');
        assert.equal(/cp\s+-r[^\n]*\bscripts\b/.test(deployYml), false, 'scripts/ が _site 公開対象に含まれています');

        // sw.js が sq-data-v1 と /data/*.json の Network-First を実装していること
        const swSrc = fs.readFileSync(SW_PATH, 'utf-8');
        assert.ok(swSrc.includes("const DATA_CACHE_NAME = 'sq-data-v1'"), 'sw.js に DATA_CACHE_NAME が見つかりません');
        assert.ok(swSrc.includes('handleStaticDataRequest'), 'sw.js に静的JSONミラー用ハンドラが見つかりません');
    });

    it('Ver 13.1.0: js/ 配下の全JSファイルが sw.js PRECACHE_ASSETS に網羅登録されていること (REQ-MOD04)', () => {
        const swSrc = fs.readFileSync(SW_PATH, 'utf-8');
        const precacheMatch = swSrc.match(/const\s+PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
        assert.ok(precacheMatch, 'sw.js に PRECACHE_ASSETS が見つかりません');
        const precachedRelSet = new Set(
            [...precacheMatch[1].matchAll(/['"]\.\/([^?'"\n]+)(?:\?[^'"\n]*)?['"]/g)].map(m => m[1])
        );
        const missing = [];
        for (const file of JS_FILES) {
            const rel = path.relative(ROOT, file).replace(/\\/g, '/');
            if (!precachedRelSet.has(rel)) {
                missing.push(rel);
            }
        }
        assert.deepEqual(
            missing,
            [],
            `sw.js PRECACHE_ASSETS に未登録のJSファイルがあります（オフラインPWA漏れ）:\n${missing.join('\n')}`
        );
    });

    it('Ver 13.1.0: index.html の全 onclick ハンドラが js/main.js でグローバル公開されていること (REQ-CI01)', () => {
        const indexHtml = fs.readFileSync(INDEX_PATH, 'utf-8');
        const mainSrc = stripComments(fs.readFileSync(path.join(ROOT, 'js/main.js'), 'utf-8'));

        const exposed = new Set();
        const globalBlock = mainSrc.match(/Object\.assign\(globalScope,\s*\{([\s\S]*?)\}\);/)?.[1] || '';
        for (const rawLine of globalBlock.split('\n')) {
            const line = rawLine.trim();
            if (!line) continue;
            const m = line.match(/^([A-Za-z0-9_$]+)(?:\s*:|,|$)/);
            if (m) exposed.add(m[1]);
        }
        for (const m of mainSrc.matchAll(/\bwindow\.([A-Za-z0-9_$]+)\s*=/g)) {
            exposed.add(m[1]);
        }
        // 標準ブラウザグローバルは除外
        ['event', 'window', 'document', 'location', 'history', 'this'].forEach(g => exposed.add(g));

        const missingHandlers = new Set();
        for (const m of indexHtml.matchAll(/\bonclick="([^"]+)"/g)) {
            const expr = m[1].trim();
            // 例: "foo()", "GuideModule.open('x')", "event.stopPropagation(); closeModal()"
            for (const stmt of expr.split(';')) {
                const s = stmt.trim();
                if (!s) continue;
                const callMatch = s.match(/^([A-Za-z_$][A-Za-z0-9_$]*)(?:\.[A-Za-z0-9_$]+)?\s*\(/);
                if (callMatch) {
                    const rootIdent = callMatch[1];
                    if (!exposed.has(rootIdent)) {
                        missingHandlers.add(`${rootIdent} (in "${expr}")`);
                    }
                }
            }
        }
        assert.deepEqual(
            [...missingHandlers],
            [],
            `index.html の onclick に js/main.js 未公開のシンボルがあります:\n${[...missingHandlers].join('\n')}`
        );
    });

    it('Ver 13.2.0: あいことばPIN UI・PINテーブル残骸が完全に撤去されていること (REQ-SID01/06)', () => {
        const indexHtml = fs.readFileSync(INDEX_PATH, 'utf-8');
        assert.equal(/input-set-pin|input-sync-pin|registerTransferPin|sync-pin-box/.test(indexHtml), false, 'index.html に廃止済みPIN UIが残存しています');

        const schemaSql = fs.readFileSync(path.join(ROOT, 'workers/save-api/schema.sql'), 'utf-8');
        assert.equal(/pin_rate_limits|pin_hash|pin_salt|auth_hashes/.test(schemaSql), false, 'schema.sql に廃止済みPIN/auth列が残存しています');
    });
});


