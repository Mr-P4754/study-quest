// ============================================================================
// tests/regression-core.test.mjs
// ローカル実行: node --test tests/*.test.mjs
// Ver 12.2.1 監査修正23要件 ＋ Ver 12.3.0 新機能（ローカルQR・デイリー7/9・SW遅延キャッシュ）回帰テスト
// ============================================================================

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { installDomMock, makeEl, resetDomMock } from './helpers/dom-mock.mjs';
import { buildStaticDataMirror } from '../scripts/sync-static-data.mjs';
import workerSaveApi from '../workers/save-api/src/index.js';
import { buildD1MigrationSql } from '../workers/save-api/scripts/export-gas-to-d1.mjs';

installDomMock();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// index.html の現在バージョンを動的取得して全モジュールと同一キャッシュキーでロード
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
const CURRENT_VER = indexHtml.match(/class="version-text"[^>]*>Ver\s+(\d+\.\d+\.\d+)<\/div>/)?.[1] || '12.3.0';
const modUrl = (rel) => `file://${path.join(ROOT, rel)}?v=${CURRENT_VER}`;

const stateMod = await import(modUrl('js/state.js'));
const utilsMod = await import(modUrl('js/utils.js'));
const apiMod = await import(modUrl('js/api.js'));
const uiMod = await import(modUrl('js/ui-manager.js'));
const studyelMod = await import(modUrl('js/studyel-engine.js'));
const gachaMod = await import(modUrl('js/gacha-shop.js'));
const battleMod = await import(modUrl('js/battle-core.js'));
const specialMod = await import(modUrl('js/special-quest-engine.js'));
const qrMod = await import(modUrl('js/qr-share-core.js'));
const tycoonMod = await import(modUrl('js/tycoon-engine.js'));
const farmMod = await import(modUrl('js/farm-engine.js'));
const questNormalMod = await import(modUrl('js/quest-normal.js'));
const questExploreMod = await import(modUrl('js/quest-explore.js'));
const avatarMod = await import(modUrl('js/avatar-engine.js'));
const themeCatalogMod = await import(modUrl('js/theme-catalog.js'));
const missionsTitlesMod = await import(modUrl('js/shop/missions-titles.js'));
const qrEncoderMod = await import(modUrl('js/lib/qr-encoder.js'));
const mazeDefsMod = await import(modUrl('js/adventure/maze-defs.js'));
const karutaDefsMod = await import(modUrl('js/adventure/karuta-defs.js'));
const mazeEngineMod = await import(modUrl('js/maze-engine.js'));
const karutaEngineMod = await import(modUrl('js/karuta-engine.js'));

// 同梱 jsQR.min.js を実ロードしてQRエンコード⇔デコード往復検証に利用
function loadBundledJsQR() {
    const sandbox = {};
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/lib/jsQR.min.js'), 'utf-8'), sandbox);
    return sandbox.jsQR;
}
const bundledJsQR = loadBundledJsQR();

function decodeMatrixWithJsQR(qr, scale = 4, margin = 4) {
    const side = (qr.size + margin * 2) * scale;
    const rgba = new Uint8ClampedArray(side * side * 4);
    rgba.fill(255);
    for (let y = 0; y < qr.size; y++) {
        for (let x = 0; x < qr.size; x++) {
            if (qr.modules[y][x] === 1) {
                for (let dy = 0; dy < scale; dy++) {
                    for (let dx = 0; dx < scale; dx++) {
                        const px = (x + margin) * scale + dx;
                        const py = (y + margin) * scale + dy;
                        const idx = (py * side + px) * 4;
                        rgba[idx] = 0;
                        rgba[idx + 1] = 0;
                        rgba[idx + 2] = 0;
                        rgba[idx + 3] = 255;
                    }
                }
            }
        }
    }
    return bundledJsQR(rgba, side, side);
}

beforeEach(() => {
    resetDomMock();
});

// ============================================================================
// Ver 12.3.0 新機能テスト（QRローカル生成 / デイリー7/9緩和 / SW音声Range遅延キャッシュ）
// ============================================================================

describe('Ver 12.3.0 Pillar 1: ローカルQR生成・読取同梱 (REQ-QR01..03)', () => {
    it('同梱 jsQR.min.js が正常ロードされ、ローカル生成QRを短文〜長尺URL・日本語まで完全復号できること', () => {
        assert.equal(typeof bundledJsQR, 'function');

        const cases = [
            { label: 'tb_pass', text: 'https://mr-p4754.github.io/study-quest-rpg/?tb_pass=eyJwYXJ0eSI6W1siMSIsIk4iLCJBVEsiLDFdXX0', opts: {} },
            { label: 'sq_share medium', text: 'https://mr-p4754.github.io/study-quest-rpg/?sq_share=' + encodeURIComponent('paint:1:' + 'A'.repeat(160)), opts: {} },
            { label: 'craft long (560 chars, auto ECC L)', text: 'https://mr-p4754.github.io/study-quest-rpg/?sq_share=' + encodeURIComponent('craft:1:' + 'B'.repeat(490)), opts: {} },
            { label: 'UTF-8 Japanese', text: 'スタディクエストRPG・オフラインQR検証2026', opts: { ecc: 'M' } },
            { label: 'ECC H', text: 'STUDY-QUEST-ECC-H-TEST-12345', opts: { ecc: 'H' } }
        ];

        for (const c of cases) {
            const qr = qrEncoderMod.encodeQrMatrix(c.text, c.opts);
            assert.ok(qr, `encode failed: ${c.label}`);
            if (c.label.includes('auto ECC L')) {
                assert.equal(qr.ecc, 'L', '420byte超URLは自動ECC Lとなること');
            }
            const decoded = decodeMatrixWithJsQR(qr);
            assert.ok(decoded, `jsQR decode returned null: ${c.label}`);
            assert.equal(decoded.data, c.text, `decoded mismatch: ${c.label}`);

            const uri = qrEncoderMod.generateQrSvgDataUri(c.text, c.opts);
            assert.ok(uri && uri.startsWith('data:image/svg+xml;charset=utf-8,'));
            assert.ok(decodeURIComponent(uri).includes('fill="#ffffff"'));
        }

        assert.equal(qrEncoderMod.generateQrSvgDataUri(''), null);
    });

    it('openQrShareModal が外部APIではなく data:image/svg+xml をセットすること', () => {
        makeEl('sq-share-modal-overlay');
        makeEl('sq-share-title');
        makeEl('sq-share-subtitle');
        const qrImg = makeEl('sq-share-qr-img', 'img');
        makeEl('sq-share-manual-input', 'input');
        makeEl('sq-share-tab-send');
        makeEl('sq-share-tab-scan');
        makeEl('sq-share-pane-send');
        makeEl('sq-share-pane-scan');

        qrMod.openQrShareModal({
            mode: 'paint',
            payloadData: { v: 1, p: [['1', 'N', 'ATK', 1.0]], a: [0, 0, 0, 0, 0, 0, 0, 0, 0] }
        });

        assert.ok(qrImg.src.startsWith('data:image/svg+xml;charset=utf-8,'));
        assert.equal(qrImg.src.includes('qrserver'), false);
    });
});

describe('Ver 12.3.0 Pillar 2: タブレット向けデイリーミッション緩和 (REQ-DM01..04)', () => {
    it('全9種中7種達成（typing未達成含む）でコンプリート報酬受取可、6種以下は拒否、バッジ連動すること', () => {
        assert.equal(stateMod.MISSION_COMPLETE_REQUIRED, 7);

        const badge = makeEl('mission-badge');
        badge.classList.add('hidden');
        const listEl = makeEl('mission-list');

        stateMod.gameState.xp = 0;
        stateMod.dailyMissions.date = '2026-12-10';
        stateMod.dailyMissions.progress = {
            play: 1, kill: 1, correct: 10, maxCombo: 5, enhance: 1, calc: 1,
            typing: 0, gacha: 0, shop: 0
        };
        stateMod.dailyMissions.claimed = {
            play: true, kill: true, correct: true, maxCombo: true, enhance: true, calc: true,
            typing: false, gacha: false, shop: false, allClear: false
        };

        // 6/9 達成（不足） -> コンプ不可・バッジ非表示
        let summary = gachaMod.getMissionCompletionSummary();
        assert.equal(summary.completedCount, 6);
        assert.equal(summary.isCompleteReady, false);
        gachaMod.claimAllClear();
        assert.equal(stateMod.gameState.xp, 0);
        assert.equal(stateMod.dailyMissions.claimed.allClear, false);
        gachaMod.updateMissionBadge();
        assert.equal(badge.classList.contains('hidden'), true);

        // 7個目（gacha）達成＆個別受取済（typingは未達成のまま） -> コンプ可能＆バッジ点灯！
        stateMod.dailyMissions.progress.gacha = 1;
        stateMod.dailyMissions.claimed.gacha = true;
        summary = gachaMod.getMissionCompletionSummary();
        assert.equal(summary.completedCount, 7);
        assert.equal(summary.isCompleteReady, true);

        gachaMod.updateMissionBadge();
        assert.equal(badge.classList.contains('hidden'), false, 'コンプ報酬未受取でmission-badgeが点灯すること');

        gachaMod.renderMissions();
        assert.ok(listEl.innerHTML.includes('7 / 7 達成'));
        assert.ok(listEl.innerHTML.includes('PC向け・スキップ可'));

        // コンプ報酬受取 -> +60,000 XP ＆ 二重受取拒否 ＆ バッジ消灯
        gachaMod.claimAllClear();
        assert.equal(stateMod.gameState.xp, stateMod.MISSION_ALL_CLEAR);
        assert.equal(stateMod.dailyMissions.claimed.allClear, true);
        gachaMod.claimAllClear();
        assert.equal(stateMod.gameState.xp, stateMod.MISSION_ALL_CLEAR);
        gachaMod.updateMissionBadge();
        assert.equal(badge.classList.contains('hidden'), true);

        // コンプ後も残りミッション（shop）は個別に達成・受取できること
        stateMod.dailyMissions.progress.shop = 1;
        gachaMod.claimMission('shop');
        assert.equal(stateMod.gameState.xp, stateMod.MISSION_ALL_CLEAR + 5000);
    });
});

describe('Ver 12.3.0 Pillar 4: Service Worker MP3遅延キャッシュ ＆ Range(206)合成 (REQ-SW01..04)', () => {
    function createSwSandbox({ fetchImpl, initialCaches = {} } = {}) {
        const listeners = {};
        const cacheStores = new Map();
        for (const [name, entries] of Object.entries(initialCaches)) {
            cacheStores.set(name, new Map(Object.entries(entries)));
        }

        const cachesApi = {
            open: async (name) => {
                if (!cacheStores.has(name)) cacheStores.set(name, new Map());
                const store = cacheStores.get(name);
                return {
                    match: async (k) => {
                        const key = typeof k === 'string' ? k : k.url;
                        const val = store.get(key);
                        return val ? val.clone() : undefined;
                    },
                    put: async (k, res) => {
                        const key = typeof k === 'string' ? k : k.url;
                        store.set(key, res.clone());
                    },
                    keys: async () => Array.from(store.keys()).map(u => ({ url: u })),
                    delete: async (k) => store.delete(typeof k === 'string' ? k : k.url)
                };
            },
            keys: async () => Array.from(cacheStores.keys()),
            delete: async (name) => cacheStores.delete(name),
            match: async () => undefined
        };

        const sandbox = {
            URL,
            Headers,
            Response,
            Request,
            console,
            caches: cachesApi,
            fetch: fetchImpl || (async () => new Response('ok', { status: 200 })),
            self: {
                location: { origin: 'https://mr-p4754.github.io' },
                addEventListener: (type, fn) => { listeners[type] = fn; },
                skipWaiting: async () => {},
                clients: { claim: async () => {} }
            }
        };
        vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf-8'), sandbox);
        return { sandbox, listeners, cacheStores };
    }

    it('parseAudioRangeHeader が Safariプローブ・Chrome末尾省略・suffix・範囲外を正確に処理すること', () => {
        const { sandbox } = createSwSandbox();
        const parse = (h, len) => {
            const r = sandbox.parseAudioRangeHeader(h, len);
            return r ? { start: r.start, end: r.end } : null;
        };
        assert.deepEqual(parse('bytes=0-1', 1000), { start: 0, end: 1 });
        assert.deepEqual(parse('bytes=0-', 1000), { start: 0, end: 999 });
        assert.deepEqual(parse('bytes=100-199', 1000), { start: 100, end: 199 });
        assert.deepEqual(parse('bytes=-50', 1000), { start: 950, end: 999 });
        assert.deepEqual(parse('bytes=900-5000', 1000), { start: 900, end: 999 });
        assert.equal(parse('bytes=1000-', 1000), null);
        assert.equal(parse('bytes=200-100', 1000), null);
        assert.equal(parse('bytes=-0', 1000), null);
        assert.equal(parse('invalid', 1000), null);
    });

    it('handleAudioRequest がキャッシュミス時にバックグラウンド永続保存し、2回目以降のRange要求へ206を返すこと', async () => {
        const fakeMp3 = new Uint8Array(100);
        for (let i = 0; i < 100; i++) fakeMp3[i] = i;

        const audioUrl = 'https://mr-p4754.github.io/study-quest-rpg/bgm/%E3%81%8A%E3%81%95%E3%81%8B%E3%81%AA%E3%82%B7%E3%83%A3%E3%83%88%E3%83%AB.mp3';
        let networkHits = 0;
        const { sandbox, cacheStores } = createSwSandbox({
            fetchImpl: async () => {
                networkHits++;
                return new Response(fakeMp3, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
            }
        });

        // 1回目（キャッシュミス）：ネットワーク返却＋裏キャッシュ投入
        const bgTasks = [];
        const req1 = new Request(audioUrl, { headers: { Range: 'bytes=0-9' } });
        const res1 = await sandbox.handleAudioRequest(req1, { waitUntil: (p) => bgTasks.push(p) });
        assert.equal(res1.status, 200);
        await Promise.all(bgTasks);
        assert.ok(cacheStores.get('sq-audio-v1')?.has(audioUrl), 'sq-audio-v1 に完全音声が保存されること');

        // 2回目（キャッシュヒット＋Range要求）：ネットワーク0回で 206 Partial Content 返却
        const hitsBefore = networkHits;
        const req2 = new Request(audioUrl, { headers: { Range: 'bytes=10-19' } });
        const res2 = await sandbox.handleAudioRequest(req2, { waitUntil: () => {} });
        assert.equal(networkHits, hitsBefore, 'キャッシュヒット時はネットワークアクセスしないこと');
        assert.equal(res2.status, 206);
        assert.equal(res2.headers.get('Content-Range'), 'bytes 10-19/100');
        assert.equal(res2.headers.get('Content-Length'), '10');
        assert.equal(res2.headers.get('Accept-Ranges'), 'bytes');
        const chunk = new Uint8Array(await res2.arrayBuffer());
        assert.deepEqual(Array.from(chunk), [10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);

        // 範囲外 Range -> 416
        const reqInvalid = new Request(audioUrl, { headers: { Range: 'bytes=500-600' } });
        const res416 = await sandbox.handleAudioRequest(reqInvalid, { waitUntil: () => {} });
        assert.equal(res416.status, 416);

        // 非Range -> 200 OK
        const reqFull = new Request(audioUrl);
        const res200 = await sandbox.handleAudioRequest(reqFull, { waitUntil: () => {} });
        assert.equal(res200.status, 200);
        assert.equal((await res200.arrayBuffer()).byteLength, 100);
    });

    it('オフライン＆未キャッシュ時は503を返し、activateイベントでsq-audio-v1を保持したまま旧静的キャッシュのみ破棄すること', async () => {
        const audioUrl = 'https://mr-p4754.github.io/study-quest-rpg/bgm/test.mp3';
        const { sandbox, listeners, cacheStores } = createSwSandbox({
            fetchImpl: async () => { throw new Error('offline'); },
            initialCaches: {
                'sq-static-v12.2.1': { 'https://mr-p4754.github.io/old': new Response('old') },
                'sq-img-v1': { 'https://lh3.googleusercontent.com/x': new Response('img') },
                'sq-audio-v1': { 'https://mr-p4754.github.io/bgm/old.mp3': new Response('mp3') }
            }
        });

        const resOffline = await sandbox.handleAudioRequest(new Request(audioUrl), { waitUntil: () => {} });
        assert.equal(resOffline.status, 503);

        // activate 実行
        const waitPromises = [];
        listeners.activate({ waitUntil: (p) => waitPromises.push(p) });
        await Promise.all(waitPromises);
        assert.equal(cacheStores.has('sq-static-v12.2.1'), false, '旧 sq-static-* は破棄されること');
        assert.equal(cacheStores.has('sq-img-v1'), true, 'sq-img-v1 は保持されること');
        assert.equal(cacheStores.has('sq-audio-v1'), true, 'sq-audio-v1 はアプリ更新を跨いで保持されること');
    });
});

// ============================================================================
// Ver 12.2.1 監査修正コア回帰テスト（REQ-C01..C08, REQ-H01..H08, REQ-M01..M07）
// ============================================================================

describe('Ver 12.2.1 監査バグ修正コア回帰テスト', () => {
    it('[REQ-C01] 全12学年未ロード時に cleanupMissingRevengeIds が revengeList を消去しないこと', () => {
        stateMod.gameState.revengeList = ['Q_G1_1', 'Q_G6_1'];
        stateMod.rawData.questions = [{ id: 'Q_G1_1', grade: '小1', q: '1+1', a: '2', choices: ['1', '2'] }];
        assert.equal(apiMod.areAllGradesLoaded(), false);
        apiMod.cleanupMissingRevengeIds();
        assert.deepEqual(stateMod.gameState.revengeList, ['Q_G1_1', 'Q_G6_1']);
        assert.equal(typeof apiMod.hydrateAllCachedGrades, 'function');
    });

    it('[REQ-C02] loadSaveData が在庫 count: 0 を 1 に戻さないこと', () => {
        localStorage.setItem('sq_xp', '500');
        localStorage.setItem('sq_inventory', JSON.stringify({
            '1': { level: 5, exp: 0, count: 0 },
            '2': { level: 3, exp: 0, count: -3 },
            '3': { level: 2, exp: 0, count: 2.9 }
        }));
        stateMod.loadSaveData();
        assert.equal(stateMod.gameState.charaInventory['1'].count, 0);
        assert.equal(stateMod.gameState.charaInventory['2'].count, 0);
        assert.equal(stateMod.gameState.charaInventory['3'].count, 2);
    });

    it('[REQ-C03] claimMission が未達成・偽装報酬・重複受取を拒否すること', () => {
        stateMod.gameState.xp = 0;
        stateMod.dailyMissions.progress = { play: 0, kill: 0, correct: 2, maxCombo: 0, enhance: 0, typing: 0, calc: 0, gacha: 0, shop: 0 };
        stateMod.dailyMissions.claimed = {};
        gachaMod.claimMission('correct', 999999);
        assert.equal(stateMod.gameState.xp, 0);
        stateMod.dailyMissions.progress.correct = 10;
        gachaMod.claimMission('correct', 999999);
        assert.equal(stateMod.gameState.xp, 10000);
        gachaMod.claimMission('correct', 10000);
        assert.equal(stateMod.gameState.xp, 10000);
    });

    it('[REQ-C04] GuideModule.open(id, { onClose }) が close() 時に1回だけ復帰コールバックを呼ぶこと', () => {
        let count = 0;
        uiMod.GuideModule.open('craft_survival', { onClose: () => { count++; } });
        uiMod.GuideModule.close();
        uiMod.GuideModule.close();
        assert.equal(count, 1);
    });

    it('[REQ-C05/H06] チームバトル防御相性（ALL耐性）・遷移凍結・Stage3勝利XP二重加算防止', () => {
        assert.equal(specialMod.getTbAffinityMultiplier(['ATK'], ['ALL'], false), 0.5);
        assert.equal(specialMod.getTbAffinityMultiplier(['ATK'], ['TIME'], false), 1.5);
        const enemy = { value: 1.0, level: 1, skills: ['ATK'], isFriend: false };
        assert.ok(specialMod.calcTbTickDamage(enemy, { skills: ['ALL'] }) < specialMod.calcTbTickDamage(enemy, { skills: ['TIME'] }));

        stateMod.gameState.xp = 0;
        specialMod.tbState.isActive = true;
        specialMod.tbState.isPaused = false;
        specialMod.tbState.isTransitioning = true;
        specialMod.tbState.stage = 3;
        specialMod.tbState.score = 500;
        specialMod.tbState.earnedXp = 9000;
        specialMod.tbState.party = [{ master: { value: 1.0, type: 'ATK' }, inv: { level: 1 } }];
        specialMod.tbState.activeSlot = 0;
        specialMod.tbState.enemy = { maxHp: 1000, hp: 0, skills: ['ATK'] };
        specialMod.tbState.timeLeft = 8.0;

        specialMod.tbGameLoop();
        assert.equal(specialMod.tbState.timeLeft, 8.0);
        specialMod.finishTeamBattle(true, false);
        assert.equal(stateMod.gameState.xp, 11000);
    });

    it('[REQ-C06] 複合進化スタディエルのフォーム抽出・XP倍率・旧誤復元データ修復が動作すること', () => {
        assert.equal(studyelMod.extractStudyelFormKey('studyel_sci_hum_gen1'), 'sci_hum');
        assert.equal(studyelMod.extractStudyelFormKey('studyel_sci_gen_gen2'), 'sci_gen');
        assert.equal(studyelMod.extractStudyelFormKey('studyel_hum_gen_gen3'), 'hum_gen');

        stateMod.gameState.studyel = {
            stage: 4,
            generation: 1,
            finalStats: { formId: 'studyel_sci_hum_gen1', bonusTime: 1.0 },
            unlockedForms: ['studyel_sci_hum_gen1']
        };
        assert.equal(studyelMod.getXpMultiplier('理科'), 1.06);
        assert.equal(studyelMod.getXpMultiplier('国語'), 1.06);
        assert.equal(studyelMod.getXpMultiplier('音楽'), 1.0);

        stateMod.rawData.characters = [{ id: 'studyel_sci_hum_gen1', name: '理文', rarity: 'UR', type: 'TIME', value: 1.5, isStudyel: true }];
        stateMod.gameState.charaInventory = { 'studyel_sci_hum_gen1': { level: 5, count: 1, exp: 0, currentRarity: 'UR', skills: ['TIME'], isStudyel: true } };
        studyelMod.restoreCharacters();
        assert.deepEqual(stateMod.gameState.charaInventory['studyel_sci_hum_gen1'].skills, ['ATK', 'EXP']);
        assert.equal(stateMod.rawData.characters[0].type, 'ATK,EXP');
    });

    it('[REQ-C07 / Ver 13.2.1] getCharaBaseValue / getCharaStats / calcTbMaxHp が転生逓減カーブと基礎上限(x3.00)を反映すること', () => {
        const master = { id: '10', value: 1.5, rarity: 'UR', type: 'ATK' };
        // 純UR(1.5) 転生1回: 1.5 + 0.15 = 1.65（旧インフレ customValue=2.5 に引きずられない）
        assert.equal(utilsMod.getCharaBaseValue(master, { isEvolved: false, reincarnationCount: 1, customValue: 2.5 }), 1.65);
        assert.equal(specialMod.calcTbMaxHp({ value: 1.5, rarity: 'UR', level: 1, isEvolved: false, reincarnationCount: 1, customValue: 2.5 }, false), 1650);

        stateMod.rawData.characters = [master];
        stateMod.gameState.charaInventory = { '10': { level: 1, count: 1, isEvolved: false, reincarnationCount: 1, customValue: 2.5 } };
        stateMod.gameState.equippedParty = ['10', null, null];
        stateMod.gameState.unlockedSlots = 1;
        stateMod.gameState.itemLevels = {};
        const stats = battleMod.getCharaStats();
        assert.ok(Math.abs(stats.atk - (1.65 + stateMod.LV_BONUS_RATE)) < 1e-9);
    });

    it('[Ver 13.2.1] 進化(+0.25/段階)・転生逓減・基礎上限x3.00・Studyel上限(+0.40)で理論最大通常ダメージが800未満に収まること', () => {
        // 1. N(1.05) -> R -> SR -> SSR -> UR 進化 (+0.25/段階)
        const nMaster = { id: '1', value: 1.05, rarity: 'N', type: 'ATK' };
        assert.equal(utilsMod.getCharaBaseValue(nMaster, { currentRarity: 'R', isEvolved: true }), 1.30);
        assert.equal(utilsMod.getCharaBaseValue(nMaster, { currentRarity: 'SR', isEvolved: true }), 1.55);
        assert.equal(utilsMod.getCharaBaseValue(nMaster, { currentRarity: 'SSR', isEvolved: true }), 1.80);
        assert.equal(utilsMod.getCharaBaseValue(nMaster, { currentRarity: 'UR', isEvolved: true }), 2.05);

        // 2. 純UR(2.15) の転生逓減カーブ (1-3:+0.15, 4-8:+0.05, 9+:+0.02) & 上限 x3.00
        const urMaster = { id: '180', value: 2.15, rarity: 'UR', type: 'ATK' };
        assert.equal(utilsMod.getCharaBaseValue(urMaster, { reincarnationCount: 1, customValue: 3.15 }), 2.30);
        assert.equal(utilsMod.getCharaBaseValue(urMaster, { reincarnationCount: 3, customValue: 5.15 }), 2.60);
        assert.equal(utilsMod.getCharaBaseValue(urMaster, { reincarnationCount: 8, customValue: 10.15 }), 2.85);
        assert.equal(utilsMod.getCharaBaseValue(urMaster, { reincarnationCount: 10, customValue: 12.15 }), 2.89);
        // 旧インフレセーブ(転生41回・customValue 44.2)も基礎上限 x3.00 に収束
        assert.equal(utilsMod.getCharaBaseValue(nMaster, { currentRarity: 'UR', isEvolved: true, reincarnationCount: 41, customValue: 44.2 }), stateMod.CHARA_BASE_VALUE_CAP);
        assert.equal(
            specialMod.calcTbMaxHp({ masterValue: 1.2, baseRarity: 'N', currentRarity: 'UR', isEvolved: true, reincarnationCount: 41, customValue: 44.2, level: 30 }, false),
            Math.floor(1000 * stateMod.CHARA_BASE_VALUE_CAP) + 29 * 50
        );

        // 3. スタディエル Ex のコンボダメージ加算上限 (+0.40)
        stateMod.gameState.studyel = { stage: 5, finalStats: { formId: 'studyel_science_gen1', bonusDamage: 0.15 } };
        assert.equal(studyelMod.getComboDamageBonus(100), stateMod.STUDYEL_COMBO_DAMAGE_CAP);

        // 4. 理論最強パーティ (3枠UR Lv.30 ALL 上限x3.00 + UR持ち物ALL x1.20×3 + ショップLv.10 + 40コンボ + スタディエルEx + 0秒即答) で 800 未満
        stateMod.rawData.characters = [
            { id: 'c1', value: 2.5, rarity: 'UR', type: 'ALL' },
            { id: 'c2', value: 2.5, rarity: 'UR', type: 'ALL' },
            { id: 'c3', value: 2.5, rarity: 'UR', type: 'ALL' }
        ];
        stateMod.rawData.heldItems = [{ id: 'item_014', type: 'ALL', value: 1.2 }];
        stateMod.rawData.shopItems = [
            { id: 'item01', type: 'ATK', value: 0.01 },
            { id: 'item03', type: 'TIME', value: 0.02 }
        ];
        stateMod.gameState.charaInventory = {
            c1: { level: 30, count: 1, currentRarity: 'UR', reincarnationCount: 50, customValue: 52.5, skills: ['ALL'], heldItem: 'item_014' },
            c2: { level: 30, count: 1, currentRarity: 'UR', reincarnationCount: 50, customValue: 52.5, skills: ['ALL'], heldItem: 'item_014' },
            c3: { level: 30, count: 1, currentRarity: 'UR', reincarnationCount: 50, customValue: 52.5, skills: ['ALL'], heldItem: 'item_014' }
        };
        stateMod.gameState.equippedParty = ['c1', 'c2', 'c3'];
        stateMod.gameState.unlockedSlots = 3;
        stateMod.gameState.itemLevels = { item01: 10, item03: 10 };
        stateMod.playData.activeOaths = [];
        stateMod.playData.activeReliefs = [];
        stateMod.rogueData.active = false;

        const maxStats = battleMod.getCharaStats();
        const statFactor = maxStats.atk + ((maxStats.time - 1) * 0.5);
        const comboAdd = 1.0 + studyelMod.getComboDamageBonus(100);
        const theoreticalMaxDamage = Math.floor(100 * 1.0 * (statFactor + comboAdd));
        assert.ok(theoreticalMaxDamage < 800, `理論最大ダメージが800未満であること (実測: ${theoreticalMaxDamage})`);
        assert.ok(theoreticalMaxDamage >= 700, `やり込み火力の爽快感が残ること (実測: ${theoreticalMaxDamage})`);
    });

    it('[REQ-H01/H04/H07/H08/M01] 探索リトライ保護・誓約クリア・タイクーンピーク・QRカメラ停止・SE安全実行', async () => {
        // H01
        stateMod.rogueData.active = true;
        stateMod.playData.score = 321;
        battleMod.retryGame();
        assert.equal(stateMod.playData.score, 321);
        stateMod.rogueData.active = false;

        // H04
        stateMod.runtimeState.tempOaths = ['weak'];
        stateMod.runtimeState.tempReliefs = ['shield'];
        uiMod.openUnitSelection();
        assert.deepEqual(stateMod.runtimeState.tempOaths, []);
        assert.deepEqual(stateMod.runtimeState.tempReliefs, []);

        // H07
        stateMod.rawData.characters = [{ id: '10', value: 1.5, rarity: 'UR', type: 'ATK' }];
        stateMod.gameState.charaInventory = { '10': { level: 10, count: 1, currentRarity: 'UR' } };
        stateMod.gameState.tycoon = stateMod.getDefaultTycoonState();
        stateMod.gameState.tycoon.plots[0] = { c: '10', lv: 5, t: 'OSHI' };
        const high = tycoonMod.calcTycoonBasePerQuiz();
        stateMod.gameState.tycoon.plots[0].c = null;
        const low = tycoonMod.calcTycoonBasePerQuiz();
        assert.equal(low.perQuiz, 10);
        assert.equal(stateMod.gameState.tycoon.dailyPeakPerQuiz.value, high.perQuiz);

        // H08: QR camera stops immediately if closed while awaiting getUserMedia
        let stopped = false;
        globalThis.window.jsQR = bundledJsQR;
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: {
                mediaDevices: {
                    getUserMedia: async () => {
                        qrMod.closeQrShareModal();
                        return { getTracks: () => [{ stop: () => { stopped = true; } }] };
                    }
                }
            }
        });
        makeEl('sq-share-modal-overlay').classList.remove('hidden');
        makeEl('sq-share-pane-scan').classList.remove('hidden');
        makeEl('sq-share-video', 'video');
        makeEl('sq-share-cam-status');
        await qrMod.startQrShareCamera();
        assert.equal(stopped, true);

        // M01: playSE does not throw when audioCtx is null
        assert.doesNotThrow(() => utilsMod.playSE('select'));
        assert.doesNotThrow(() => utilsMod.playSE('cancel'));
        assert.doesNotThrow(() => utilsMod.playSE('special'));
    });
});

// ============================================================================
// Ver 12.4.0 新機能テスト（デバウンス保存・FIFOモーダルキュー・持ち物ガチャ救済＆余剰売却）
// ============================================================================

describe('Ver 12.4.0: 体感UXポリッシュ・持ち物ガチャ救済＆カスタムモーダル統一', () => {
    it('[REQ-PERF01..03] scheduleSaveGame が連続保存を1回に統合し、flushScheduledSave で即時フラッシュ＆二重保存防止すること', async () => {
        stateMod.gameState.charaInventory = { '1': { level: 1, count: 1, exp: 0 } };
        stateMod.gameState.xp = 12345;
        stateMod.saveGame(); // 初期状態クリーン化

        let xpWriteCount = 0;
        const origSetItem = globalThis.localStorage.setItem;
        globalThis.localStorage.setItem = (k, v) => {
            if (k === 'sq_xp') xpWriteCount++;
            return origSetItem(k, v);
        };
        try {
            // 5回連続呼び出し -> 即時書き込み0回、30ms後に1回だけ統合書き込み
            for (let i = 0; i < 5; i++) {
                stateMod.gameState.xp = 20000 + i;
                stateMod.scheduleSaveGame(30);
            }
            assert.equal(xpWriteCount, 0, 'デバウンス待機中は同期書込しないこと');
            await new Promise(r => setTimeout(r, 70));
            assert.equal(xpWriteCount, 1, '連続呼び出しが1回の書き込みに集約されること');
            assert.equal(localStorage.getItem('sq_xp'), '20004');

            // flushScheduledSave で即時書き込み＆タイマーキャンセル（二重保存なし）
            stateMod.gameState.xp = 30000;
            stateMod.scheduleSaveGame(50);
            stateMod.flushScheduledSave();
            assert.equal(xpWriteCount, 2, 'flushScheduledSave が即時1回書き込むこと');
            assert.equal(localStorage.getItem('sq_xp'), '30000');
            await new Promise(r => setTimeout(r, 80));
            assert.equal(xpWriteCount, 2, 'フラッシュ後にタイマー二重保存が起きないこと');

            // 全4ホットパス（ミッション・タイクーン・ファーム・スタディエル）が同期書込をブロックしないこと
            stateMod.playData.isSurvival = false;
            stateMod.playData.isCalculation = false;
            stateMod.rogueData.active = false;
            stateMod.gameState.farm = { unlockedSlots: 3, slots: ['1', null, null], totalCareCount: 0 };
            stateMod.gameState.studyel = studyelMod.getDefaultStudyelState(1, []);
            const beforeHotPath = xpWriteCount;
            gachaMod.updateMissionProgress('correct', 1);
            tycoonMod.addTycoonQuizBc({ grade: '小4' });
            farmMod.addFarmExp({ grade: '小4' });
            studyelMod.onAnswer(true, { subject: '算数', grade: '小4' });
            assert.equal(xpWriteCount, beforeHotPath, 'クイズ解答ホットパス4箇所が同期書込をブロックしないこと');
            assert.equal(stateMod.gameState.studyel.totalCorrect, 1, 'スタディエル正解カウントがメモリ上に反映されていること');

            // visibilitychange(hidden) 離脱フックで自動フラッシュされること
            document.visibilityState = 'hidden';
            document.dispatchEvent({ type: 'visibilitychange' });
            document.visibilityState = 'visible';
            assert.equal(xpWriteCount, beforeHotPath + 1, 'タブ離脱フックで待機中の保存が即座に1回フラッシュされること');
        } finally {
            globalThis.localStorage.setItem = origSetItem;
        }
    });

    it('[REQ-DLG01] showAlert / showConfirm がFIFOキューで順次表示され、Enter/Escapeキー操作に応答すること', async () => {
        const overlay = makeEl('app-modal-overlay');
        overlay.classList.add('hidden');
        const msgBox = makeEl('app-modal-message');
        const okBtn = makeEl('app-modal-ok', 'button');
        const cancelBtn = makeEl('app-modal-cancel', 'button');

        const order = [];
        const p1 = uiMod.showAlert('メッセージA').then(v => { order.push(['A', v]); return v; });
        const p2 = uiMod.showConfirm('確認B').then(v => { order.push(['B', v]); return v; });
        const p3 = uiMod.showAlert('メッセージC').then(v => { order.push(['C', v]); return v; });

        // 最初はAが表示されている
        assert.equal(overlay.classList.contains('hidden'), false);
        assert.equal(msgBox.innerText, 'メッセージA');

        // EnterキーでAを確定 -> Bへ遷移
        document.dispatchEvent({ type: 'keydown', key: 'Enter', preventDefault() {} });
        assert.equal(await p1, true);
        assert.equal(msgBox.innerText, '確認B');
        assert.equal(overlay.classList.contains('hidden'), false);

        // EscapeキーでB(confirm)をキャンセル(false) -> Cへ遷移
        document.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault() {} });
        assert.equal(await p2, false);
        assert.equal(msgBox.innerText, 'メッセージC');

        // OKボタンクリックでCを完了 -> オーバーレイ非表示
        okBtn.onclick();
        assert.equal(await p3, true);
        assert.equal(overlay.classList.contains('hidden'), true);
        assert.deepEqual(order, [['A', true], ['B', false], ['C', true]]);
    });

    it('[REQ-HI01/02/04] 持ち物ガチャ: 通常10連10枠目SR+確定・SSR+確定10連・50連UR天井(未所持優先)＆永続化', () => {
        stateMod.gameState.charaInventory = { '1': { level: 1, count: 1, exp: 0 } };
        stateMod.gameState.heldItemInventory = {};
        stateMod.gameState.heldItemPityCount = 0;
        stateMod.rawData.heldItems = [
            { id: 'hi_n1', name: 'ふつう鉛筆', rarity: 'N', type: 'ATK', value: 1.05 },
            { id: 'hi_r1', name: '銀定規', rarity: 'R', type: 'ATK', value: 1.1 },
            { id: 'hi_sr1', name: '金コンパス', rarity: 'SR', type: 'TIME', value: 1.15 },
            { id: 'hi_ssr1', name: '虹万年筆', rarity: 'SSR', type: 'EXP', value: 1.25 },
            { id: 'hi_ur1', name: '伝説の消しゴム', rarity: 'UR', type: 'ATK', value: 1.4 },
            { id: 'hi_ur2', name: '星屑のしおり', rarity: 'UR', type: 'TIME', value: 1.4 }
        ];

        // 1. 通常10連: 10枠目(index 9)は常に SR / SSR / UR
        for (let trial = 0; trial < 30; trial++) {
            stateMod.gameState.heldItemPityCount = 0;
            const res = gachaMod.executeHeldItemGacha(10);
            assert.equal(res.length, 10);
            assert.ok(['SR', 'SSR', 'UR'].includes(res[9].rarity), `通常10連10枠目がSR未満: ${res[9].rarity}`);
        }

        // 2. SSR以上確定10連 (REQ-HI04): 10枠目は常に SSR / UR
        for (let trial = 0; trial < 30; trial++) {
            stateMod.gameState.heldItemPityCount = 0;
            const res = gachaMod.executeHeldItemGacha(10, { guaranteedRarity: 'SSR' });
            assert.equal(res.length, 10);
            assert.ok(['SSR', 'UR'].includes(res[9].rarity), `SSR確定10連10枠目がSSR未満: ${res[9].rarity}`);
        }

        // 3. 50連 UR確定天井 (REQ-HI02): hi_ur1 所持済・hi_ur2 未所持 -> 50回目で未所持 hi_ur2 を確定排出し天井0リセット
        stateMod.gameState.heldItemInventory = { 'hi_ur1': { count: 1 } };
        stateMod.gameState.heldItemPityCount = stateMod.HELD_ITEM_PITY_MAX - 1;
        const pityBar = makeEl('helditem-pity-info');
        gachaMod.updateHeldItemPityUI();
        assert.ok(pityBar.textContent.includes('あと 1 回'));

        const pityRes = gachaMod.executeHeldItemGacha(1);
        assert.equal(pityRes.length, 1);
        assert.equal(pityRes[0].id, 'hi_ur2', '天井URでは未所持URが優先排出されること');
        assert.equal(pityRes[0].rarity, 'UR');
        assert.equal(pityRes[0]._isPityUr, true);
        assert.equal(stateMod.gameState.heldItemPityCount, 0, '天井到達後にカウンターが0リセットされること');

        // 4. セーブ・ロード＆クラウドペイロード永続化
        stateMod.gameState.heldItemPityCount = 27;
        stateMod.saveGame();
        const payload = apiMod.createSavePayload();
        assert.equal(payload.data.heldItemPityCount, 27);
        stateMod.gameState.heldItemPityCount = 0;
        stateMod.loadSaveData();
        assert.equal(stateMod.gameState.heldItemPityCount, 27);
    });

    it('[REQ-HI03] 持ち物売却: 装備中売却ブロック・個別売却・余剰一括売却(各1個＋装備中保護)＆XP還元', async () => {
        stateMod.rawData.heldItems = [
            { id: 'hi_n1', name: 'ふつう鉛筆', rarity: 'N', type: 'ATK', value: 1.05 },
            { id: 'hi_sr1', name: '金コンパス', rarity: 'SR', type: 'TIME', value: 1.15 },
            { id: 'hi_ur1', name: '伝説の消しゴム', rarity: 'UR', type: 'ATK', value: 1.4 }
        ];
        stateMod.gameState.xp = 1000;
        stateMod.gameState.charaInventory = {
            '1': { level: 1, count: 1, exp: 0, heldItem: 'hi_ur1' },
            '2': { level: 1, count: 1, exp: 0, heldItem: 'hi_sr1' },
            '3': { level: 1, count: 1, exp: 0, heldItem: 'hi_sr1' }
        };
        stateMod.gameState.heldItemInventory = {
            'hi_n1': { count: 4 },  // 装備0 -> 余剰3 (3 * 500 = 1500 XP)
            'hi_sr1': { count: 4 }, // 装備2 -> 余剰2 (2 * 2500 = 5000 XP)
            'hi_ur1': { count: 1 }  // 装備1 -> 未装備0（売却不可）
        };

        // 装備中(avail=0)の個別売却はブロックされること
        const blocked = await gachaMod.sellHeldItem('hi_ur1');
        assert.equal(blocked, false);
        assert.equal(stateMod.gameState.heldItemInventory['hi_ur1'].count, 1);
        assert.equal(stateMod.gameState.xp, 1000);

        // 余剰サマリー検証
        const summary = gachaMod.getExcessHeldItemSummary();
        assert.equal(summary.totalCount, 5);
        assert.equal(summary.totalXp, 6500);

        // 余剰まとめて売却実行（dom-mock の confirm=true フォールバックを使用）
        const bulkOk = await gachaMod.sellExcessHeldItems();
        assert.equal(bulkOk, true);
        assert.equal(stateMod.gameState.heldItemInventory['hi_n1'].count, 1, '未装備アイテムは最低1個残ること');
        assert.equal(stateMod.gameState.heldItemInventory['hi_sr1'].count, 2, '装備中2個は全数保護されること');
        assert.equal(stateMod.gameState.heldItemInventory['hi_ur1'].count, 1, '装備中1個は保護されること');
        assert.equal(stateMod.gameState.xp, 7500);

        // 最後の1個(hi_n1, 未装備)の個別売却 -> 売却成功・キー削除・+500 XP
        const singleOk = await gachaMod.sellHeldItem('hi_n1');
        assert.equal(singleOk, true);
        assert.equal(stateMod.gameState.heldItemInventory['hi_n1'], undefined);
        assert.equal(stateMod.gameState.xp, 8000);
    });
});

// ============================================================================
// Ver 13.0.0 新機能テスト（規模B「￥0限界突破」静的JSONミラー・認証v2・Cloudflare D1サーバー）
// ============================================================================

describe('Ver 13.0.0: 規模B「￥0限界突破」静的JSONミラー・認証v2・Cloudflare D1サーバー', () => {
    it('[REQ-CDN01..03] 静的JSONミラー生成(機密除外・障害時フォールバック保全)＆クライアント優先取得・SWオフラインキャッシュ', async () => {
        // 1. buildStaticDataMirror の単体検証（1並列取得・機密除外・1学年障害時の既存Pages保全）
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sq-v13-mirror-'));
        try {
            const seenUrls = [];
            const mockFetch = async (url) => {
                const u = String(url);
                seenUrls.push(u);
                if (u.startsWith('https://gas.example/exec?action=master')) {
                    return new Response(JSON.stringify({
                        characters: [{ id: '1', name: 'テストキャラ' }],
                        giftCodes: [{ code: 'SECRET_SHOULD_STRIP' }],
                        updatedAt: '2026-12-10T10:00:00Z'
                    }), { status: 200 });
                }
                if (u.startsWith('https://gas.example/exec?grade=')) {
                    const grade = decodeURIComponent(new URL(u).searchParams.get('grade') || '');
                    if (grade === '小4') {
                        throw new Error('GAS simulated timeout');
                    }
                    return new Response(JSON.stringify({
                        grade,
                        questions: [{ id: `q_${grade}_1`, question: '1+1?', answer: '2' }],
                        typing: [{ id: `t_${grade}_1`, japanese: 'あ', romaji: 'a' }],
                        updatedAt: '2026-12-10T10:00:00Z',
                        users: [{ userId: 'SHOULD_STRIP' }]
                    }), { status: 200 });
                }
                if (u.startsWith('https://pages.example/data/grades/g04.json')) {
                    return new Response(JSON.stringify({
                        grade: '小4',
                        questions: [{ id: 'q_fb_1', question: '2+2?', answer: '4' }],
                        typing: [],
                        updatedAt: '2026-12-09T09:00:00Z'
                    }), { status: 200 });
                }
                return new Response('', { status: 404 });
            };

            const { manifest, stats } = await buildStaticDataMirror({
                apiUrl: 'https://gas.example/exec',
                outDir: tmpDir,
                fallbackBaseUrl: 'https://pages.example/data',
                delayMs: 0,
                fetchImpl: mockFetch
            });

            assert.equal(stats.masterSource, 'gas');
            assert.equal(stats.gradesFromGas, 11);
            assert.equal(stats.gradesFromFallback, 1);
            assert.equal(stats.gradesFailed, 0);
            assert.equal(Object.keys(manifest.grades).length, 12);

            const masterOut = JSON.parse(fs.readFileSync(path.join(tmpDir, 'master.json'), 'utf-8'));
            assert.equal(masterOut.giftCodes, undefined, 'giftCodes 等の機密キーは公開JSONから除外されること');
            assert.equal(masterOut.characters.length, 1);

            const g01Out = JSON.parse(fs.readFileSync(path.join(tmpDir, 'grades/g01.json'), 'utf-8'));
            assert.equal(g01Out.users, undefined, 'users 等の機密キーは学年JSONからも除外されること');
            assert.equal(g01Out.questions.length, 1);

            const g04Out = JSON.parse(fs.readFileSync(path.join(tmpDir, 'grades/g04.json'), 'utf-8'));
            assert.equal(g04Out.questions[0].id, 'q_fb_1', 'GAS失敗学年は既存Pages配信分から自動保全されること');
            assert.ok(fs.existsSync(path.join(tmpDir, 'manifest.json')));
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }

        // 2. クライアント fetchStaticManifest / fetchGradeFromServer の優先順＆強制GAS直結検証
        const origFetch = globalThis.fetch;
        apiMod.resetStaticManifestCache();
        try {
            const fetched = [];
            globalThis.fetch = async (url) => {
                const u = String(url);
                fetched.push(u);
                if (u.includes('/data/manifest.json')) {
                    return new Response(JSON.stringify({
                        schemaVersion: 1,
                        masterFile: 'master.json',
                        grades: {
                            '小4': { file: 'grades/g04.json', updatedAt: '2026-12-10T10:00:00Z', questionCount: 1, typingCount: 0 }
                        }
                    }), { status: 200 });
                }
                if (u.includes('/data/grades/g04.json')) {
                    return new Response(JSON.stringify({
                        grade: '小4',
                        questions: [{ id: 'static_q1', question: '静的', answer: 'OK' }],
                        typing: []
                    }), { status: 200 });
                }
                if (u.startsWith(stateMod.API_URL)) {
                    return new Response(JSON.stringify({
                        grade: '小4',
                        questions: [{ id: 'gas_q1', question: 'GAS直接', answer: 'OK' }],
                        typing: []
                    }), { status: 200 });
                }
                return new Response('', { status: 404 });
            };

            const mf = await apiMod.fetchStaticManifest();
            assert.ok(mf && mf.grades['小4']);

            const staticRes = await apiMod.fetchGradeFromServer('小４'); // 全角でも半角正規化で静的ヒット
            assert.equal(staticRes.questions[0].id, 'static_q1');
            assert.equal(fetched.filter(u => u.startsWith(stateMod.API_URL)).length, 0, '通常取得時はGAS通信0回であること');

            const gasRes = await apiMod.fetchGradeFromServer('小４', { forceGas: true });
            assert.equal(gasRes.questions[0].id, 'gas_q1');
            assert.equal(fetched.filter(u => u.startsWith(stateMod.API_URL)).length, 1, 'forceGas時は半角単発1回のみGASへアクセスすること');
        } finally {
            globalThis.fetch = origFetch;
            apiMod.resetStaticManifestCache();
        }

        // 3. Service Worker handleStaticDataRequest (sq-data-v1 Network-First + オフライン復元)
        const cacheStores = new Map();
        const cachesApi = {
            open: async (name) => {
                if (!cacheStores.has(name)) cacheStores.set(name, new Map());
                const store = cacheStores.get(name);
                return {
                    match: async (k) => {
                        const key = typeof k === 'string' ? k : k.url;
                        const val = store.get(key);
                        return val ? val.clone() : undefined;
                    },
                    put: async (k, res) => {
                        const key = typeof k === 'string' ? k : k.url;
                        store.set(key, res.clone());
                    },
                    keys: async () => Array.from(store.keys()).map(u => ({ url: u })),
                    delete: async (k) => store.delete(typeof k === 'string' ? k : k.url)
                };
            },
            keys: async () => Array.from(cacheStores.keys()),
            delete: async (name) => cacheStores.delete(name),
            match: async () => undefined
        };
        let swOnline = true;
        const swSandbox = {
            URL, Headers, Response, Request, console,
            caches: cachesApi,
            fetch: async () => {
                if (!swOnline) throw new Error('offline');
                return new Response(JSON.stringify({ ok: true, grade: '小4' }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' }
                });
            },
            self: {
                location: { origin: 'https://mr-p4754.github.io' },
                addEventListener: () => {},
                skipWaiting: async () => {},
                clients: { claim: async () => {} }
            }
        };
        vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf-8'), swSandbox);

        const dataUrl = 'https://mr-p4754.github.io/study-quest-rpg/data/grades/g04.json?v=1';
        const onlineRes = await swSandbox.handleStaticDataRequest(new Request(dataUrl));
        assert.equal(onlineRes.status, 200);
        assert.ok(cacheStores.get('sq-data-v1')?.has('https://mr-p4754.github.io/study-quest-rpg/data/grades/g04.json'));

        swOnline = false;
        const offlineHit = await swSandbox.handleStaticDataRequest(new Request('https://mr-p4754.github.io/study-quest-rpg/data/grades/g04.json?v=2'));
        assert.equal(offlineHit.status, 200, 'オフライン時はクエリ無視で sq-data-v1 キャッシュから復元されること');
        const offlineMiss = await swSandbox.handleStaticDataRequest(new Request('https://mr-p4754.github.io/study-quest-rpg/data/grades/g99.json'));
        assert.equal(offlineMiss.status, 503, '未キャッシュのオフライン要求は503を返すこと');
    });

    it('[REQ-SID01..08] ユーザーID単体認証・かんたんID QR・CloudSyncQueue競合確認モーダル＆強制上書き', async () => {
        // 1. initUserId と createSavePayload がユーザーID単体・baseRevision・任意forceOverwriteに対応し authSecret を含まないこと
        stateMod.initUserId();
        stateMod.setSaveRevision(7);
        stateMod.gameState.charaInventory = { '1': { level: 1, count: 1, exp: 0 } };
        const payload = apiMod.createSavePayload();
        assert.equal(payload.protocolVersion, 2);
        assert.equal(payload.userId, stateMod.runtimeState.currentUserId);
        assert.equal(payload.baseRevision, 7);
        assert.equal('authSecret' in payload, false, 'authSecret は送信ペイロードから廃止されていること');
        assert.equal(payload.forceOverwrite, undefined);

        const forcePayload = apiMod.createSavePayload({ forceOverwrite: true });
        assert.equal(forcePayload.forceOverwrite, true, 'forceOverwrite オプションがペイロードへ反映されること');

        // 2. かんたんID入力QR (sq_id:<userId>) ＆ 旧形式後方互換 (sq_xfer:1:<userId>:<secret>) パース検証
        assert.deepEqual(apiMod.parseTransferQrPayload('sq_id:u123456'), { userId: 'u123456' });
        assert.deepEqual(
            apiMod.parseTransferQrPayload('sq_xfer:1:u123456:legacy_secret_0123456789abcdef'),
            { userId: 'u123456' },
            '既存の旧IDカードQRからも後方互換で userId を抽出できること'
        );
        assert.equal(apiMod.parseTransferQrPayload('https://example.com/?tb_pass=abc'), null);
        assert.equal(apiMod.parseTransferQrPayload('sq_id:ab'), null);
        assert.equal(apiMod.parseTransferQrPayload(''), null);

        // 3. かんたんID入力QRをローカルQR生成 -> jsQR復号の往復検証
        const idQrStr = `sq_id:${stateMod.runtimeState.currentUserId}`;
        const qrMatrix = qrEncoderMod.encodeQrMatrix(idQrStr, { ecc: 'M' });
        const decoded = decodeMatrixWithJsQR(qrMatrix);
        assert.ok(decoded && decoded.data === idQrStr, 'IDカード用かんたんQRが同梱jsQRで完全復号できること');

        // 4. 競合確認モーダル文面検証
        const msg = apiMod.buildConflictConfirmMessage({
            serverRevision: 12,
            serverXp: 54321,
            serverUpdatedAt: '2026/12/12 09:00:00'
        });
        assert.ok(msg.includes('他端末での保存データがあります。'), '必須メッセージが含まれること');
        assert.ok(msg.includes('上書きして保存しますか？'), '確認質問が含まれること');
        assert.ok(msg.includes('54,321 XP'), '他端末XPが併記されること');
        assert.ok(msg.includes('2026/12/12 09:00:00'), '他端末更新日時が併記されること');

        // 5. CloudSyncQueue クールダウン抑制・409競合検知・プレイ中割り込み抑止・確認モーダル「はい／いいえ」＆強制上書き検証
        const origFetch = globalThis.fetch;
        const origShowConfirm = globalThis.window.showConfirm;
        const origShowAlert = globalThis.window.showAlert;
        const origIsGameActive = stateMod.runtimeState.isGameActive;
        const origPending = apiMod.cloudSync.pendingConflict;
        const origPrompted = apiMod.cloudSync.promptedConflictRevision;
        try {
            const queue = new apiMod.CloudSyncQueue();
            queue.minSyncIntervalMs = 60000;
            queue.maxJitterMs = 0;

            let postCount = 0;
            globalThis.fetch = async () => {
                postCount++;
                return new Response(JSON.stringify({ status: 'success', revision: 8 }), { status: 200 });
            };

            queue.requestSync({ immediate: true });
            await new Promise(r => setTimeout(r, 20));
            assert.equal(postCount, 1);
            assert.equal(queue.status, 'synced');
            assert.equal(stateMod.getSaveRevision(), 8);

            // 直後の通常同期要求はクールダウン待機となり即座にPOSTを連発しないこと
            queue.requestSync();
            assert.equal(postCount, 1, '45秒クールダウン中は即座に再送信しないこと');
            assert.ok(queue.cooldownTimer !== null, 'クールダウンタイマーが予約されること');
            clearTimeout(queue.cooldownTimer);
            queue.cooldownTimer = null;

            // 409 REVISION_CONFLICT 時は pendingConflict に詳細を保存しリトライを予約しないこと
            globalThis.fetch = async () => new Response(JSON.stringify({
                status: 'conflict',
                errorCode: 'REVISION_CONFLICT',
                serverRevision: 12,
                serverXp: 88888,
                serverUpdatedAt: '2026/12/12 10:00:00',
                message: '他端末での保存データがあります。上書きして保存しますか？'
            }), { status: 409 });
            queue.requestSync({ immediate: true });
            await new Promise(r => setTimeout(r, 20));
            assert.equal(queue.status, 'conflict');
            assert.equal(queue.retryTimer, null);
            assert.equal(queue.pendingConflict?.serverRevision, 12);
            assert.equal(queue.pendingConflict?.serverXp, 88888);

            // 6. promptPendingSyncConflictIfReady: プレイ中は割り込まず、待機時に「いいえ」→再表示抑止、明示タップ「はい」で強制上書き
            const confirmLogs = [];
            const alertLogs = [];
            let nextConfirmAnswer = false;
            globalThis.window.showConfirm = async (m) => { confirmLogs.push(m); return nextConfirmAnswer; };
            globalThis.window.showAlert = async (m) => { alertLogs.push(m); return true; };

            apiMod.cloudSync.pendingConflict = {
                serverRevision: 12,
                serverXp: 88888,
                serverUpdatedAt: '2026/12/12 10:00:00',
                message: '他端末での保存データがあります。'
            };
            apiMod.cloudSync.promptedConflictRevision = null;

            // プレイ中 (isGameActive=true) は確認モーダルを出さないこと
            stateMod.runtimeState.isGameActive = true;
            const duringGame = await apiMod.promptPendingSyncConflictIfReady();
            assert.equal(duringGame, false);
            assert.equal(confirmLogs.length, 0, 'プレイ中は確認モーダルで邪魔しないこと');

            // 待機中 (isGameActive=false) に「いいえ」を選択 -> 1回だけ表示され、2回目は同一revisionのため抑止
            stateMod.runtimeState.isGameActive = false;
            nextConfirmAnswer = false;
            const declined = await apiMod.promptPendingSyncConflictIfReady();
            assert.equal(declined, false);
            assert.equal(confirmLogs.length, 1);
            assert.ok(confirmLogs[0].includes('他端末での保存データがあります。'));

            const secondPrompt = await apiMod.promptPendingSyncConflictIfReady();
            assert.equal(secondPrompt, false);
            assert.equal(confirmLogs.length, 1, '同一serverRevisionに対して繰り返し表示しないこと');

            // タップ明示操作 (resolveSyncConflictNow) で「はい」選択 -> forceOverwrite: true が送信され同期復帰
            let sentForceBody = null;
            globalThis.fetch = async (_url, opts) => {
                sentForceBody = JSON.parse(opts.body);
                return new Response(JSON.stringify({ status: 'success', revision: 13, overwritten: true }), { status: 200 });
            };
            nextConfirmAnswer = true;
            const overwritten = await apiMod.resolveSyncConflictNow();
            assert.equal(overwritten, true);
            assert.equal(sentForceBody?.forceOverwrite, true, '「はい」選択時に forceOverwrite: true が送信されること');
            assert.equal(stateMod.getSaveRevision(), 13);
            assert.equal(apiMod.cloudSync.pendingConflict, null);
            assert.equal(apiMod.cloudSync.status, 'synced');

            // 7. 手動保存 uploadData() で 409 REVISION_CONFLICT -> 確認モーダル「はい」で forceOverwrite: true 再送信成功
            const uploadBodies = [];
            let uploadCall = 0;
            globalThis.fetch = async (_url, opts) => {
                const body = JSON.parse(opts.body);
                uploadBodies.push(body);
                uploadCall++;
                if (uploadCall === 1) {
                    return new Response(JSON.stringify({
                        status: 'conflict',
                        errorCode: 'REVISION_CONFLICT',
                        serverRevision: 20,
                        serverXp: 99999,
                        serverUpdatedAt: '2026/12/12 11:00:00'
                    }), { status: 409 });
                }
                return new Response(JSON.stringify({ status: 'success', revision: 21, overwritten: true }), { status: 200 });
            };
            const uploadConfirms = [];
            globalThis.window.showConfirm = async (m) => { uploadConfirms.push(m); return true; };
            await apiMod.uploadData();
            assert.equal(uploadBodies.length, 2, '競合後の確認承認で再送信されること');
            assert.equal(uploadBodies[0].forceOverwrite, undefined);
            assert.equal(uploadBodies[1].forceOverwrite, true);
            assert.ok(uploadConfirms.some(m => m.includes('他端末での保存データがあります。') && m.includes('上書きして保存しますか？')));
            assert.equal(stateMod.getSaveRevision(), 21);
        } finally {
            globalThis.fetch = origFetch;
            globalThis.window.showConfirm = origShowConfirm;
            globalThis.window.showAlert = origShowAlert;
            stateMod.runtimeState.isGameActive = origIsGameActive;
            apiMod.cloudSync.pendingConflict = origPending;
            apiMod.cloudSync.promptedConflictRevision = origPrompted;
        }
    });

    it('[REQ-BE03 / REQ-SID05..08] Cloudflare Workers + D1 API (ユーザーID単体認証・楽観ロック競合・forceOverwrite上書き・異常値拒否・移行SQL)', async () => {
        // インメモリ D1 モック（Ver 13.2.0 schema.sql 準拠の全SQL文をサポート）
        const usersTable = new Map();
        const mockDb = {
            prepare(sql) {
                const q = sql.replace(/\s+/g, ' ').trim();
                return {
                    bind(...args) {
                        return {
                            async first() {
                                if (q.startsWith('SELECT') && q.includes('FROM users WHERE user_id = ?')) {
                                    return usersTable.get(args[0]) || null;
                                }
                                return null;
                            },
                            async run() {
                                if (q.startsWith('INSERT INTO users')) {
                                    const [user_id, data_json, created_at, updated_at] = args;
                                    usersTable.set(user_id, {
                                        user_id,
                                        revision: 1,
                                        data_json,
                                        prev_data_json: null,
                                        created_at,
                                        updated_at
                                    });
                                    return { meta: { changes: 1 } };
                                }
                                if (q.includes('SET revision = ?, prev_data_json = data_json, data_json = ?, updated_at = ? WHERE user_id = ? AND revision = ?')) {
                                    const [revision, data_json, updated_at, user_id, expectedRev] = args;
                                    const row = usersTable.get(user_id);
                                    if (!row || row.revision !== expectedRev) return { meta: { changes: 0 } };
                                    row.prev_data_json = row.data_json;
                                    row.revision = revision;
                                    row.data_json = data_json;
                                    row.updated_at = updated_at;
                                    return { meta: { changes: 1 } };
                                }
                                if (q.includes('SET revision = ?, prev_data_json = data_json, data_json = ?, updated_at = ? WHERE user_id = ?')) {
                                    const [revision, data_json, updated_at, user_id] = args;
                                    const row = usersTable.get(user_id);
                                    if (!row) return { meta: { changes: 0 } };
                                    row.prev_data_json = row.data_json;
                                    row.revision = revision;
                                    row.data_json = data_json;
                                    row.updated_at = updated_at;
                                    return { meta: { changes: 1 } };
                                }
                                return { meta: { changes: 0 } };
                            }
                        };
                    }
                };
            }
        };
        const env = { DB: mockDb, ALLOWED_ORIGINS: '*' };
        const post = async (body) => {
            const res = await workerSaveApi.fetch(new Request('https://sq-save.workers.dev/', {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify(body)
            }), env);
            return { status: res.status, json: await res.json() };
        };

        // 1. ヘルスチェック（authMode: user-id-only）
        const healthRes = await workerSaveApi.fetch(new Request('https://sq-save.workers.dev/health'), env);
        assert.equal(healthRes.status, 200);
        const healthJson = await healthRes.json();
        assert.equal(healthJson.backend, 'cloudflare-d1');
        assert.equal(healthJson.authMode, 'user-id-only');

        const makeSaveData = (xp) => ({
            xp,
            charaInventory: { '1': { level: 3, count: 2, exp: 100 } },
            heldItemPityCount: 5
        });

        // 2. ユーザーID単体での新規保存 -> revision 1
        const r1 = await post({ action: 'save', userId: 'u_test01', baseRevision: 0, data: makeSaveData(1000) });
        assert.equal(r1.status, 200);
        assert.equal(r1.json.revision, 1);

        // 3. 廃止された setPin アクションは 400 INVALID_ACTION
        const rPin = await post({ action: 'setPin', userId: 'u_test01', pin: '1234' });
        assert.equal(rPin.status, 400);
        assert.equal(rPin.json.errorCode, 'INVALID_ACTION');

        // 4. 異常XP増加 (+50,000,000) -> 通常保存でも forceOverwrite でも 400 SANITY_REJECTED
        const rCheat = await post({ action: 'save', userId: 'u_test01', baseRevision: 1, data: makeSaveData(50001000) });
        assert.equal(rCheat.status, 400);
        assert.equal(rCheat.json.errorCode, 'SANITY_REJECTED');

        const rCheatForce = await post({ action: 'save', userId: 'u_test01', baseRevision: 1, forceOverwrite: true, data: makeSaveData(50001000) });
        assert.equal(rCheatForce.status, 400);
        assert.equal(rCheatForce.json.errorCode, 'SANITY_REJECTED');

        // 5. 正常更新 -> revision 2 & prev_data_json に前世代保全
        const r2 = await post({ action: 'save', userId: 'u_test01', baseRevision: 1, data: makeSaveData(3500) });
        assert.equal(r2.status, 200);
        assert.equal(r2.json.revision, 2);
        assert.equal(JSON.parse(usersTable.get('u_test01').prev_data_json).xp, 1000);

        // 6. 別端末からユーザーIDのみでロード可能（PIN・authSecret不要）
        const rLoad = await post({ action: 'load', userId: 'u_test01' });
        assert.equal(rLoad.status, 200);
        assert.equal(rLoad.json.data.xp, 3500);
        assert.equal(rLoad.json.revision, 2);

        // 7. 古い baseRevision=1 での通常保存 -> 409 REVISION_CONFLICT（他端末XP・更新日時付き）
        const rConflict = await post({ action: 'save', userId: 'u_test01', baseRevision: 1, data: makeSaveData(1200) });
        assert.equal(rConflict.status, 409);
        assert.equal(rConflict.json.errorCode, 'REVISION_CONFLICT');
        assert.equal(rConflict.json.serverRevision, 2);
        assert.equal(rConflict.json.serverXp, 3500);
        assert.ok(Boolean(rConflict.json.serverUpdatedAt));

        // 8. 確認モーダル「はい」による forceOverwrite: true -> 200 成功、revision=3、直前の3500XPはprev_data_jsonへ退避
        const rForce = await post({ action: 'save', userId: 'u_test01', baseRevision: 1, forceOverwrite: true, data: makeSaveData(1200) });
        assert.equal(rForce.status, 200);
        assert.equal(rForce.json.revision, 3);
        assert.equal(rForce.json.overwritten, true);
        assert.equal(JSON.parse(usersTable.get('u_test01').data_json).xp, 1200);
        assert.equal(JSON.parse(usersTable.get('u_test01').prev_data_json).xp, 3500, '強制上書き前のデータがprev_data_jsonへ自動退避されること');

        // 9. D1移行SQL生成スクリプトの新スキーマ対応＆シングルクォートエスケープ検証
        const sql = buildD1MigrationSql([
            { userId: 'u_mig1', data: { xp: 100, note: "O'Brien" }, revision: 3 }
        ]);
        assert.ok(sql.includes('INSERT INTO users (user_id, revision, data_json, prev_data_json, created_at, updated_at)'));
        assert.ok(sql.includes('ON CONFLICT(user_id) DO NOTHING;'));
        assert.ok(sql.includes("O''Brien"));
    });
});

// ============================================================================
// Ver 13.1.0 新機能テスト（共通基盤dom-utils・ショップ改ざん防止・Facade分割・設計図コーデック）
// ============================================================================

describe('Ver 13.1.0: 保守性モジュール分割・共通基盤統合・ショップ改ざん防止＆目標進捗バー', () => {
    it('[REQ-REF01..02] js/core/dom-utils.js 単体検証 ＆ getDefaultStudyelState 単一ソース確認', async () => {
        const domUtils = await import(modUrl('js/core/dom-utils.js'));

        // escapeHtml: XSS5文字すべてエスケープ＆null安全
        assert.equal(
            domUtils.escapeHtml(`<img src="x" onerror='alert(1)&'>`),
            '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&amp;&#39;&gt;'
        );
        assert.equal(domUtils.escapeHtml(null), '');
        assert.equal(domUtils.escapeHtml(undefined), '');
        assert.equal(domUtils.escapeHtml(42), '42');

        // toHalfWidth / toFullWidth / clamp / formatJaNumber
        assert.equal(domUtils.toHalfWidth('４８２９Ａｂ！'), '4829Ab!');
        assert.equal(domUtils.toFullWidth('123A'), '１２３Ａ');
        assert.equal(domUtils.clamp(150, 0, 100), 100);
        assert.equal(domUtils.clamp(-5, 0, 100), 0);
        assert.equal(domUtils.clamp(Number.NaN, 5, 10), 5);
        assert.equal(domUtils.formatJaNumber(12500), '12,500');
        assert.equal(domUtils.formatJaNumber(152000), '15.2万');
        assert.equal(domUtils.formatJaNumber(125000000), '1.25億');

        // shuffleArray: 非破壊で同要素集合を返す
        const orig = [1, 2, 3, 4, 5, 6];
        const shuf = domUtils.shuffleArray(orig);
        assert.deepEqual(orig, [1, 2, 3, 4, 5, 6], '元配列を変更しないこと');
        assert.deepEqual([...shuf].sort((a, b) => a - b), orig);

        // REQ-REF02: getDefaultStudyelState は state.js と studyel-engine.js で同一参照
        assert.strictEqual(studyelMod.getDefaultStudyelState, stateMod.getDefaultStudyelState);
    });

    it('[REQ-ECO01..02] ショップ5関数＆称号受取の価格偽装遮断 ＆ 高額許可証プログレスバー表示', async () => {
        stateMod.gameState.charaInventory = { '1': { level: 1, count: 1, exp: 0 } };
        stateMod.gameState.xp = 100;
        stateMod.gameState.unlockedSlots = 1;
        stateMod.gameState.farm = { unlockedSlots: 3, slots: Array(10).fill(null), totalCareCount: 0 };
        stateMod.gameState.itemLevels = {};
        stateMod.gameState.unlockedAvatars = [];
        stateMod.gameState.unlockedTitles = [];
        stateMod.gameState.inventory = { redPages: 10, bluePages: 10, xpBookSmall: 0, xpBookMedium: 0, xpBookLarge: 0 };
        stateMod.rawData.shopItems = [{ id: 'atk_up', name: '攻撃の書', desc: 'ATK強化', icon: '⚔️', price: 5000 }];

        // 1. buySlotPermit: 負数・0円を渡しても正規価格500万XPで判定されXP増殖しない
        assert.equal(gachaMod.buySlotPermit(1, -9999999), false);
        assert.equal(gachaMod.buySlotPermit(1, 0), false);
        assert.equal(stateMod.gameState.xp, 100);
        assert.equal(stateMod.gameState.unlockedSlots, 1);

        // 2. buyFarmSlotPermit: 負数・0円を渡しても正規価格200万XPで判定
        assert.equal(gachaMod.buyFarmSlotPermit(4, -500000), false);
        assert.equal(stateMod.gameState.xp, 100);
        assert.equal(stateMod.gameState.farm.unlockedSlots, 3);

        // 3. buyItem: 負数価格を渡しても正規価格5000XPで判定
        assert.equal(gachaMod.buyItem('atk_up', -9999), false);
        assert.equal(stateMod.gameState.xp, 100);
        assert.equal(stateMod.gameState.itemLevels.atk_up, undefined);

        // 4. buyAvatarItem: 0円を渡しても正規価格50,000XPで判定
        assert.equal(await gachaMod.buyAvatarItem('hair_6', 0), false);
        assert.equal(stateMod.gameState.xp, 100);
        assert.equal(stateMod.gameState.unlockedAvatars.includes('hair_6'), false);

        // 5. exchangeBook: 負数コストを渡しても正規ページ数(50)で判定
        assert.equal(gachaMod.exchangeBook('xpBookLarge', -100), false);
        assert.equal(stateMod.gameState.inventory.redPages, 10);
        assert.equal(stateMod.gameState.inventory.xpBookLarge, 0);

        // 6. claimTitle: 未達成の称号は高額偽装報酬でも拒否されること
        const firstTitle = stateMod.TITLES.find(t => t.req === 'perfect');
        stateMod.gameState.stats = {};
        assert.equal(gachaMod.claimTitle(firstTitle.id, 999999999), false);
        assert.equal(stateMod.gameState.xp, 100);

        // 達成後は偽装報酬ではなくマスター正規報酬のみ付与されること
        stateMod.gameState.stats.achieved_perfect = true;
        assert.equal(gachaMod.claimTitle(firstTitle.id, 999999999), true);
        assert.equal(stateMod.gameState.xp, 100 + Number(firstTitle.reward));

        // 7. 十分なXP・ページがある状態で偽装0円を渡しても「正規価格」が正しく消費されること
        stateMod.gameState.xp = 5000000 + 2000000 + 5000 + 50000;
        assert.equal(gachaMod.buySlotPermit(1, 0), true);
        assert.equal(stateMod.gameState.unlockedSlots, 2);
        assert.equal(gachaMod.buyFarmSlotPermit(4, 0), true);
        assert.equal(stateMod.gameState.farm.unlockedSlots, 4);
        assert.equal(gachaMod.buyItem('atk_up', 0), true);
        assert.equal(stateMod.gameState.itemLevels.atk_up, 1);
        assert.equal(await gachaMod.buyAvatarItem('hair_6', 0), true);
        assert.equal(stateMod.gameState.xp, 0, '4種購入後に正規価格合計が正確に消費されていること');

        stateMod.gameState.inventory.redPages = 50;
        stateMod.gameState.inventory.bluePages = 50;
        assert.equal(gachaMod.exchangeBook('xpBookLarge', 0), true);
        assert.equal(stateMod.gameState.inventory.redPages, 0);
        assert.equal(stateMod.gameState.inventory.xpBookLarge, 1);

        // 8. REQ-ECO02: 高額許可証に達成率プログレスバー＆残りXPが描画されること
        const shopList = makeEl('shop-list');
        stateMod.gameState.xp = 2500000;
        stateMod.gameState.unlockedSlots = 1;
        gachaMod.renderShop();
        assert.ok(shopList.innerHTML.includes('shop-goal-progress'));
        assert.ok(shopList.innerHTML.includes('達成率 50%'));
        assert.ok(shopList.innerHTML.includes('あと 2,500,000 XP'));

        const readyHtml = gachaMod.renderShopGoalProgressHtml(6000000, 5000000);
        assert.ok(readyHtml.includes('✨ 購入可能！'));
    });

    it('[REQ-MOD01..03] Facade再エクスポート互換 ＆ defense-defs / craft-defs / craft-blueprint 往復検証', async () => {
        // Facade 互換性確認
        assert.equal(typeof gachaMod.buySlotPermit, 'function');
        assert.equal(typeof gachaMod.claimMission, 'function');
        assert.equal(typeof gachaMod.executeHeldItemGacha, 'function');
        assert.equal(typeof apiMod.CloudSyncQueue, 'function');
        assert.equal(typeof apiMod.clearQuestionCache, 'function');

        // 分離された純粋定義＆設計図コーデックの単体検証
        const defDefs = await import(modUrl('js/adventure/defense-defs.js'));
        const craftDefs = await import(modUrl('js/adventure/craft-defs.js'));
        const craftBp = await import(modUrl('js/adventure/craft-blueprint.js'));

        assert.equal(defDefs.STAGES.length, 10);
        assert.equal(craftDefs.BUILDING_ORDER.length, 7);
        assert.equal(craftDefs.getBuildingMaxHp('W2', 2), craftDefs.BUILDING_DEFS.W2.hp[1]);

        // Base62 設計図のエンコード⇔デコード往復検証
        const sampleTiles = [
            [17, 'W2', 2],
            [16, 'G1', 3],
            [24, 'W2', 1], // HQ座標(24)は無視されること
            [30, 'F1', 1]
        ];
        const b62 = craftBp.encodeTilesToB62(sampleTiles);
        assert.equal(b62.length, 6, '有効3タイル×2文字=6文字に圧縮されること');
        const restoredMap = craftBp.decodeB62ToTiles(b62);
        assert.equal(restoredMap.size, 3);
        assert.equal(restoredMap.has(24), false);
        assert.equal(restoredMap.get(17).typeId, 'W2');
        assert.equal(restoredMap.get(17).lv, 2);
        assert.equal(restoredMap.get(16).typeId, 'G1');
        assert.equal(restoredMap.get(16).lv, 3);

        // 疎配列セーブの往復検証（未所持見張りキャラは自動除外されること）
        const fakeInv = { '10': { level: 5, count: 1 } };
        const hydrated = craftBp.hydrateCraftRunFromSave({
            day: 7,
            ap: 3,
            baseHp: 420,
            baseMaxHp: 700,
            res: { w: 5, s: 4, m: 2 },
            tiles: [[16, 'G1', 2, 150], [17, 'W2', 1, 180]],
            guards: { '16': '10', '17': '999' }
        }, { charaInventory: fakeInv, fallbackGrade: '小4' });
        assert.equal(hydrated.day, 7);
        assert.equal(hydrated.tiles.size, 2);
        assert.deepEqual(hydrated.guards, { '16': '10' });

        const serialized = craftBp.serializeCraftRunForSave(hydrated, { charaInventory: fakeInv });
        assert.equal(serialized.tiles.length, 2);
        assert.deepEqual(serialized.guards, { '16': '10' });

        // decodeCraftBlueprintPayload 検証
        const decodedBp = craftBp.decodeCraftBlueprintPayload({
            data: { d: 12, h: 900, t: b62, g: [[16, '10', 8, 2]], a: [] }
        }, { unpackAvatarCode: () => ({ avatar: { base: 0 }, msg: 'よろしく' }) });
        assert.equal(decodedBp.day, 12);
        assert.equal(decodedBp.baseMaxHp, 900);
        assert.equal(decodedBp.guardProfiles['16'].attr, 'EXP');
        assert.equal(decodedBp.msg, 'よろしく');
    });
});

describe('Ver 13.2.2: 戦闘カットイン表示衝突・はみ出し修正 ＆ ダメージ算出安全ガード (REQ-CUT01..03)', () => {
    beforeEach(() => {
        resetDomMock();
        document.body.children = [];
        stateMod.rawData.characters = [{ id: '1', value: 1.5, rarity: 'SR', type: 'ATK' }];
        stateMod.rawData.heldItems = [];
        stateMod.rawData.shopItems = [];
        stateMod.gameState.charaInventory = { '1': { level: 10, count: 1, currentRarity: 'SR' } };
        stateMod.gameState.equippedParty = ['1', null, null];
        stateMod.gameState.unlockedSlots = 1;
        stateMod.gameState.itemLevels = {};
        stateMod.gameState.combo = 0;
        stateMod.gameState.maxTime = 10;
        stateMod.gameState.timeLeft = 10;
        stateMod.playData.activeOaths = [];
        stateMod.playData.activeReliefs = [];
        stateMod.rogueData.active = false;
    });

    it('[REQ-CUT01] showCutIn がダメージ/カウントダウン/ミス/回復とテキスト通知を完全分離し、同時発火でも縦スタックされること', () => {
        // 500問節目ボーナス(2件)とダメージ(-420)の同時発火を再現
        battleMod.showCutIn('📔 小の書 & 10,000XP 獲得！');
        battleMod.showCutIn('💖 成長の絆！大の書&ページ獲得！');
        battleMod.showCutIn('-420');
        battleMod.showCutIn('3');
        battleMod.showCutIn('GO!');
        battleMod.showCutIn('✕');
        battleMod.showCutIn('+5.0s');
        battleMod.showCutIn('🛡️ ピンチシールド発動！', '#3b82f6');

        // 1. テキスト通知3件はすべて上部 #cutin-notice-stack に格納され、.cutin-damage に混入しないこと
        const stack = document.getElementById('cutin-notice-stack');
        assert.ok(stack, '#cutin-notice-stack が生成されること');
        assert.equal(stack.className, 'cutin-notice-stack');
        assert.equal(stack.children.length, 3, 'テキスト通知3件が重ならず縦スタックされること');
        assert.equal(stack.children[0].className, 'cutin-notice');
        assert.equal(stack.children[0].innerText, '📔 小の書 & 10,000XP 獲得！');
        assert.equal(stack.children[1].innerText, '💖 成長の絆！大の書&ページ獲得！');
        assert.equal(stack.children[2].innerText, '🛡️ ピンチシールド発動！');
        assert.equal(stack.children[2].style.borderColor, '#3b82f6', '第2引数 accentColor が適用されること');

        // 2. 中央 .cutin にはダメージ・カウントダウン・ミス・回復のみが出ること
        const centerCutins = document.body.children.filter(el => el.className === 'cutin');
        assert.equal(centerCutins.length, 5);
        const byText = new Map(centerCutins.map(el => [el.innerText, el]));
        assert.equal(byText.get('-420').classList.contains('cutin-damage'), true);
        assert.equal(byText.get('3').classList.contains('cutin-countdown'), true, 'カウントダウン数字が cutin-countdown になること');
        assert.equal(byText.get('GO!').classList.contains('cutin-countdown'), true);
        assert.equal(byText.get('✕').classList.contains('cutin-miss'), true);
        assert.equal(byText.get('+5.0s').classList.contains('cutin-heal'), true);
    });

    it('[REQ-CUT03] calcSafeNormalDamage が異常な timeLeft / maxTime でも常に有限の正整数ダメージを返し NaN/Infinity を出さないこと', () => {
        // 正常値 (満タン即答)
        const normalDmg = questNormalMod.calcSafeNormalDamage();
        assert.ok(Number.isInteger(normalDmg) && normalDmg >= 100 && normalDmg < 800);

        // maxTime = 0 (ゼロ除算ケース)
        stateMod.gameState.maxTime = 0;
        stateMod.gameState.timeLeft = 5;
        const dmgZeroMax = questNormalMod.calcSafeNormalDamage();
        assert.ok(Number.isFinite(dmgZeroMax) && dmgZeroMax > 0);

        // timeLeft = NaN / maxTime = NaN
        stateMod.gameState.maxTime = NaN;
        stateMod.gameState.timeLeft = NaN;
        const dmgNaN = questNormalMod.calcSafeNormalDamage();
        assert.ok(Number.isFinite(dmgNaN) && dmgNaN > 0);

        // timeLeft が maxTime を超過 (前試合救済モード20秒の残留等) しても rawRatio <= 1 にクランプされること
        stateMod.gameState.maxTime = 10;
        stateMod.gameState.timeLeft = 50;
        const dmgOver = questNormalMod.calcSafeNormalDamage();
        assert.equal(dmgOver, normalDmg, '超過 timeLeft でも満タン時ダメージを超えないこと');

        // 負の timeLeft でも下限 0.2 倍率で有限正整数になること
        stateMod.gameState.timeLeft = -5;
        const dmgNeg = questNormalMod.calcSafeNormalDamage();
        assert.ok(Number.isFinite(dmgNeg) && dmgNeg > 0 && dmgNeg < normalDmg);
    });
});

describe('Ver 13.3.0: 称号74種・ボスHP2万/5万・2頭身全身アバター＆くつ・背景テーマ＆限定/コード配布・計算増量・特大の書・探索修正', () => {
    beforeEach(() => {
        resetDomMock();
        localStorage.clear();
        document.body.children = [];
        document.body.className = '';
        stateMod.rawData.characters = [
            { id: '1', name: '基本キャラ', value: 1.2, rarity: 'N', type: 'ATK' },
            { id: '99', name: 'URキャラ', value: 2.0, rarity: 'UR', type: 'ALL' }
        ];
        stateMod.rawData.heldItems = [
            { id: 'h1', name: 'テスト持ち物', rarity: 'UR', type: 'ATK', value: 1.2 }
        ];
        stateMod.rawData.limitedShop = [];
        stateMod.gameState.charaInventory = {
            '1': { level: 1, count: 1, exp: 0, currentRarity: 'N' }
        };
        stateMod.gameState.heldItemInventory = {};
        stateMod.gameState.xp = 0;
        stateMod.gameState.unlockedSlots = 1;
        stateMod.gameState.unlockedTitles = [];
        stateMod.gameState.unlockedAvatars = [];
        stateMod.gameState.unlockedThemes = [];
        stateMod.gameState.theme = 'dark';
        stateMod.gameState.avatar = {
            base: 0, skinColor: '#fcd34d', eyes: 0, mouth: 0, hair: 0, hairColor: '#1e293b', outfit: 0, accessory: 0, shoes: 0, msgId: 0
        };
        stateMod.gameState.inventory = {
            redPages: 0, bluePages: 0, xpBookSmall: 0, xpBookMedium: 0, xpBookLarge: 0, xpBookExtraLarge: 0
        };
        stateMod.gameState.stats = {
            totalPlay: 0, totalKill: 0, totalCorrect: 0, maxCombo: 0, loginDays: 0,
            achieved_perfect: false, achieved_speed: false, achieved_random: false,
            achieved_oath: false, achieved_evolve: false, achieved_reborn: false,
            achieved_calcA: false, achieved_calcS: false, achieved_boss20k: false, achieved_boss50k: false
        };
        stateMod.gameState.calcRecords = {};
        stateMod.gameState.farm = { unlockedSlots: 3, slots: Array(10).fill(null), totalCareCount: 0 };
        stateMod.gameState.studyel = stateMod.getDefaultStudyelState();
        stateMod.gameState.paint = stateMod.getDefaultPaintState();
        stateMod.gameState.defense = stateMod.getDefaultDefenseState();
        stateMod.gameState.tycoon = stateMod.getDefaultTycoonState();
        stateMod.gameState.pocket = stateMod.getDefaultPocketState();
        stateMod.gameState.survivalCraft = stateMod.getDefaultSurvivalCraftState();
    });

    it('[REQ-TTL] 称号が74種へ倍増され、スタディエル遡及評価・アドベンチャー・高HP・カスタマイズ称号＆カテゴリUIが機能すること', () => {
        // 1. 総数74種以上（Ver 13.4.0で78種へ拡張）＆全ID一意性
        assert.ok(stateMod.TITLES.length >= 74, '称号総数が74種以上であること');
        const idSet = new Set(stateMod.TITLES.map(t => t.id));
        assert.equal(idSet.size, stateMod.TITLES.length, '全称号IDが一意であること');
        assert.equal(stateMod.TITLES.filter(t => t.category === 'studyel').length, 10, 'スタディエル称号が10種存在すること');

        // 2. スタディエル世代交代後（第2世代・historyに複合＆ALL形態あり）でもステージ4・累計正解数・複数形態・ALL形態が遡及達成すること
        stateMod.gameState.studyel = Object.assign(stateMod.getDefaultStudyelState(2, ['studyel_sci_hum_gen1']), {
            stage: 2,
            totalCorrect: 350,
            finalStats: { formId: 'studyel_all_gen2', name: '万象のスタディエル', baseValue: 2.2, bonusTime: 1, bonusDamage: 0.2, level: 5 }
        });
        stateMod.gameState.stats.achieved_boss50k = true;
        stateMod.gameState.calcRecords = { random: [{ rank: 'S', correct: 100, total: 100, time: 95 }] };
        stateMod.gameState.charaInventory['99'] = { level: 30, count: 1, exp: 0, currentRarity: 'UR' };
        stateMod.gameState.heldItemInventory = { h1: { count: 1 } };
        stateMod.gameState.unlockedAvatars = ['base_7', 'outfit_6', 'shoes_1'];
        stateMod.gameState.unlockedThemes = ['sakura'];
        stateMod.gameState.paint.wins.normal = 3;
        stateMod.gameState.paint.bestAreaPct = 74;
        stateMod.gameState.defense.maxClearedStage = 10;
        stateMod.gameState.tycoon.unlockedPlots = 8;
        stateMod.gameState.tycoon.rebirths = 1;
        stateMod.gameState.pocket.wins = 5;
        stateMod.gameState.pocket.rankPoints = 260;
        stateMod.gameState.survivalCraft.bestDay = 14;

        const ctx = missionsTitlesMod.buildTitleEvalContext();
        assert.equal(ctx.studyelMaxStage, 4, '第2世代で過去ステージ4が遡及評価されること');
        assert.equal(ctx.studyelTotalCorrect, 2350);
        assert.equal(ctx.studyelFormsCount, 2);
        assert.equal(ctx.hasStudyelFormAll, true);
        assert.equal(ctx.hasCalcS, true);

        const mustUnlockIds = ['t38', 't39', 't40', 't41', 't43', 't45', 't46', 't51', 't52', 't53', 't58', 't60', 't63', 't64', 't65', 't66', 't67', 't68', 't69', 't70', 't71', 't72', 't73', 't74'];
        mustUnlockIds.forEach(tid => {
            const def = stateMod.TITLES.find(t => t.id === tid);
            assert.equal(missionsTitlesMod.isTitleRequirementMet(def, ctx), true, `称号 ${tid}(${def.name}) が達成判定になること`);
        });
        const t42 = stateMod.TITLES.find(t => t.id === 't42'); // Stage5未達
        assert.equal(missionsTitlesMod.isTitleRequirementMet(t42, ctx), false);

        // 3. 受取とUIサマリー＆カテゴリ絞り込み検証
        assert.equal(gachaMod.claimTitle('t45'), true);
        assert.equal(stateMod.gameState.xp, 500000);
        assert.equal(gachaMod.claimTitle('t45'), false, '重複受取を拒否すること');

        const titlesList = makeEl('titles-list');
        gachaMod.setTitleCategoryFilter('studyel');
        assert.ok(titlesList.innerHTML.includes('🏅 達成数:'));
        assert.ok(titlesList.innerHTML.includes('万象の導き手'));
        assert.ok(!titlesList.innerHTML.includes('インクの塗り手'), 'スタディエルフィルタ時に他カテゴリが除外されること');
        gachaMod.setTitleCategoryFilter('all');
    });

    it('[REQ-BHP] 通常・ランダム・タイピングの3モードすべてにボスHP 20,000 / 50,000 選択肢が存在すること', () => {
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
        for (const selectId of ['boss-hp-select', 'random-boss-hp-select', 'typing-boss-hp-select']) {
            const re = new RegExp(`<select[^>]*id="${selectId}"[\\s\\S]*?<\\/select>`);
            const m = html.match(re);
            assert.ok(m, `#${selectId} が index.html に存在すること`);
            assert.ok(m[0].includes('value="20000"'), `#${selectId} に 20000 が含まれること`);
            assert.ok(m[0].includes('value="50000"'), `#${selectId} に 50000 が含まれること`);
        }
    });

    it('[REQ-AVT / REQ-LIM] 2頭身全身アバター全105種・既存パーツ非破壊・旧9要素QR互換・限定販売＆複数コード配布が動作すること', async () => {
        const def = avatarMod.AVATAR_PARTS_DEF;
        const totalParts = def.bases.length + def.skinColors.length + def.hairColors.length + def.eyes.length
            + def.mouths.length + def.hairs.length + def.outfits.length + def.accessories.length + def.shoes.length;
        assert.equal(totalParts, 105, 'アバター全パーツ総数が105種であること');

        // 既存51パーツの後方互換インデックスと解放ルール確認
        assert.equal(def.bases[2], 'キリッと顎');
        assert.equal(def.outfits[4], 'ナイトアーマー');
        assert.equal(def.accessories[7], '猫耳カチューシャ');
        assert.equal(avatarMod.isAvatarPartUnlocked('hair', 9), true, 'アニマル用「髪なし(hair_9)」は初期無料解放');
        assert.equal(avatarMod.isAvatarPartUnlocked('hair', 6), false, '既存ショップ品(hair_6)は未購入時ロック維持');
        assert.equal(avatarMod.isAvatarPartUnlocked('shoes', 0), true, '標準スニーカー(shoes_0)は初期無料解放');
        assert.equal(avatarMod.isAvatarPartUnlocked('shoes', 1), false, 'ブーツ(shoes_1)は未購入時ロック');

        // 2頭身全身SVG（サッカー26・はねみみ・ギャラクシー髪色・ながぐつ）の生成確認
        const svg1 = avatarMod.generateAvatarSvg({
            base: 11, skinColor: '#f8fafc', eyes: 6, mouth: 5, hair: 12, hairColor: 'galaxy', outfit: 6, accessory: 8, shoes: 1
        }, 120);
        const svg2 = avatarMod.generateAvatarSvg({ hairColor: 'galaxy', base: 7, outfit: 7, shoes: 3 }, 120);
        assert.ok(svg1.includes('viewBox="0 0 120 120"'));
        assert.ok(svg1.includes('>26<'), 'サッカーユニフォーム背番号26が描画されること');
        assert.ok(svg1.includes('linearGradient'), 'ギャラクシー髪色のSVGグラデーションが描画されること');
        const id1 = svg1.match(/id="(av-gal-\d+)"/)?.[1];
        const id2 = svg2.match(/id="(av-gal-\d+)"/)?.[1];
        assert.ok(id1 && id2 && id1 !== id2, '複数描画時にグラデーションIDが衝突しないこと');

        // QR 10要素往復 ＆ 旧9要素QR後方互換
        const packed = qrMod.packAvatarCode({
            base: 10, skinColor: '#f8fafc', eyes: 8, mouth: 5, hair: 9, hairColor: 'galaxy', outfit: 6, accessory: 9, shoes: 3, msgId: 2
        });
        assert.equal(packed.length, 10);
        const unpacked = qrMod.unpackAvatarCode(packed);
        assert.equal(unpacked.avatar.base, 10);
        assert.equal(unpacked.avatar.skinColor, '#f8fafc');
        assert.equal(unpacked.avatar.hairColor, 'galaxy');
        assert.equal(unpacked.avatar.shoes, 3);
        const legacyUnpacked = qrMod.unpackAvatarCode([2, 1, 4, 3, 6, 7, 4, 7, 1]);
        assert.equal(legacyUnpacked.avatar.shoes, 0, '旧9要素QRはshoes=0へ安全補完されること');

        // 限定パーツ・コード限定パーツは期間外に購入不可、LimitedShop期間内は特別価格で購入可
        stateMod.gameState.xp = 500000;
        assert.equal(await gachaMod.buyAvatarItem('base_11'), false, '期間外の限定パーツ購入を遮断すること');
        assert.equal(await gachaMod.buyAvatarItem('outfit_12'), false, 'コード限定パーツ購入を遮断すること');

        stateMod.rawData.limitedShop = [
            { type: 'AVATAR', id: 'base_11', price: 65000, startAt: '2020-01-01 00:00', endAt: '2099-12-31 23:59', badge: 'テスト限定', enabled: true }
        ];
        assert.equal(await gachaMod.buyAvatarItem('base_11'), true, 'LimitedShop有効期間内は購入成功すること');
        assert.equal(stateMod.gameState.xp, 500000 - 65000, 'LimitedShop指定価格が正規適用されること');
        assert.equal(stateMod.gameState.unlockedAvatars.includes('base_11'), true);

        // ギフトコード AVATAR 複数パーツ一括解放＆SVGプレビュー
        const avGiftHtml = uiMod.applyGiftCodeReward({
            rewardType: 'AVATAR',
            rewardId: 'outfit_12,accessory_15',
            title: '限定セット'
        });
        assert.equal(stateMod.gameState.unlockedAvatars.includes('outfit_12'), true);
        assert.equal(stateMod.gameState.unlockedAvatars.includes('accessory_15'), true);
        assert.ok(avGiftHtml.includes('<svg'), 'アバターコード獲得時にSVGプレビューが表示されること');
    });

    it('[REQ-THM / REQ-LIM] 背景テーマ12種・2層クラス切替・ショップ購入・限定販売・THEMEコード配布・セーブ復元が動作すること', async () => {
        assert.equal(themeCatalogMod.THEME_CATALOG.length, 12);

        // 未解放テーマは選択拒否
        assert.equal(uiMod.selectTheme('sakura'), false);
        assert.equal(stateMod.gameState.theme, 'dark');

        // 常設テーマ購入 → 2層クラス適用（sakura = theme-light + theme-bg-sakura）
        stateMod.gameState.xp = 200000;
        assert.equal(await gachaMod.buyThemeItem('sakura'), true);
        assert.equal(stateMod.gameState.unlockedThemes.includes('sakura'), true);
        assert.equal(stateMod.gameState.xp, 150000);
        assert.equal(document.body.classList.contains('theme-light'), true);
        assert.equal(document.body.classList.contains('theme-bg-sakura'), true);

        // 限定テーマ galaxy は期間外拒否・期間内購入可 → 暗色系のため theme-light が外れること
        assert.equal(await gachaMod.buyThemeItem('galaxy'), false);
        stateMod.rawData.limitedShop = [
            { type: 'THEME', id: 'galaxy', price: 90000, startAt: '2020-01-01 00:00', endAt: '2099-12-31 23:59', badge: '星祭限定', enabled: true }
        ];
        assert.equal(await gachaMod.buyThemeItem('galaxy'), true);
        assert.equal(stateMod.gameState.xp, 60000);
        assert.equal(document.body.classList.contains('theme-light'), false);
        assert.equal(document.body.classList.contains('theme-bg-galaxy'), true);

        // コード限定テーマ aurora は購入拒否・ギフトコード THEME で解放
        assert.equal(await gachaMod.buyThemeItem('aurora'), false);
        const themeGiftHtml = uiMod.applyGiftCodeReward({
            rewardType: 'THEME',
            rewardId: 'aurora',
            title: 'オーロラ背景'
        });
        assert.equal(stateMod.gameState.unlockedThemes.includes('aurora'), true);
        assert.ok(themeGiftHtml.includes('極光のオーロラ'));
        assert.equal(uiMod.selectTheme('aurora'), true);
        assert.equal(document.body.classList.contains('theme-bg-aurora'), true);

        // ローカル保存＆復元、クラウドペイロードへ unlockedThemes が含まれること
        stateMod.saveGame();
        const payload = apiMod.createSavePayload();
        assert.deepEqual(payload.data.unlockedThemes, ['sakura', 'galaxy', 'aurora']);
        assert.equal(payload.data.theme, 'aurora');

        stateMod.gameState.unlockedThemes = [];
        stateMod.gameState.theme = 'dark';
        stateMod.loadSaveData();
        assert.deepEqual(stateMod.gameState.unlockedThemes, ['sakura', 'galaxy', 'aurora']);
        assert.equal(stateMod.gameState.theme, 'aurora');
    });

    it('[REQ-CLC] 計算クエストの赤/青ページ獲得数が改定式どおり増量され、0問放置は0枚になること', () => {
        assert.deepEqual(battleMod.calcCalcPageRewards(100, 'S'), { redPages: 28, bluePages: 28 });
        assert.deepEqual(battleMod.calcCalcPageRewards(80, 'A'), { redPages: 21, bluePages: 21 });
        assert.deepEqual(battleMod.calcCalcPageRewards(60, 'B'), { redPages: 15, bluePages: 15 });
        assert.deepEqual(battleMod.calcCalcPageRewards(40, 'C'), { redPages: 9, bluePages: 9 });
        assert.deepEqual(battleMod.calcCalcPageRewards(20, 'D'), { redPages: 4, bluePages: 4 });
        assert.deepEqual(battleMod.calcCalcPageRewards(10, 'E'), { redPages: 1, bluePages: 1 });
        assert.deepEqual(battleMod.calcCalcPageRewards(0, 'F'), { redPages: 0, bluePages: 0 });
    });

    it('[REQ-BOK] 特大の書(xpBookExtraLarge: +1,500 XP)が赤65＆青65で交換でき、使用時の改ざん引数を遮断すること', async () => {
        // 赤64＆青64では交換不可
        stateMod.gameState.inventory.redPages = 64;
        stateMod.gameState.inventory.bluePages = 64;
        assert.equal(gachaMod.exchangeBook('xpBookExtraLarge'), false);

        // 赤65＆青65で交換成功
        stateMod.gameState.inventory.redPages = 65;
        stateMod.gameState.inventory.bluePages = 65;
        assert.equal(gachaMod.exchangeBook('xpBookExtraLarge'), true);
        assert.equal(stateMod.gameState.inventory.redPages, 0);
        assert.equal(stateMod.gameState.inventory.bluePages, 0);
        assert.equal(stateMod.gameState.inventory.xpBookExtraLarge, 1);

        // キャラ詳細表示で4冊ボタン生成 → 偽装gain(999999)を渡しても正規+1,500 XP（Lv.1→Lv.16、UR上限30未満）のみ付与
        stateMod.gameState.charaInventory['99'] = { level: 1, count: 1, exp: 0, currentRarity: 'UR' };
        gachaMod.openCharaDetail('99');
        assert.equal(await gachaMod.useExpItem('xpBookExtraLarge', 999999), true);
        assert.equal(stateMod.gameState.inventory.xpBookExtraLarge, 0);
        assert.equal(stateMod.gameState.charaInventory['99'].level, 16, '+1,500 XPでちょうど15レベル上昇すること');
        assert.equal(stateMod.gameState.charaInventory['99'].exp, 0);

        // ギフトコード ITEM 配布とローカル保存往復
        uiMod.applyGiftCodeReward({ rewardType: 'ITEM', rewardId: 'xpBookExtraLarge', amount: 2 });
        assert.equal(stateMod.gameState.inventory.xpBookExtraLarge, 2);
        stateMod.saveGame();
        stateMod.gameState.inventory.xpBookExtraLarge = 0;
        stateMod.loadSaveData();
        assert.equal(stateMod.gameState.inventory.xpBookExtraLarge, 2);
    });

    it('[REQ-FIX] 探索モード calcRogueDtScale が秒単位dtを60fps基準(1.0)へ正確に正規化すること', () => {
        assert.ok(Math.abs(questExploreMod.calcRogueDtScale(1 / 60) - 1.0) < 1e-6, '60fpsでdtScale=1.0');
        assert.ok(Math.abs(questExploreMod.calcRogueDtScale(1 / 120) - 0.5) < 1e-6, '120fpsでdtScale=0.5');
        assert.equal(questExploreMod.calcRogueDtScale(0.1), 3.0, 'タブ復帰0.1sは0.05s上限で3.0にクランプ');
        assert.equal(questExploreMod.calcRogueDtScale(0), 1.0, '異常値0は1.0へ安全フォールバック');
        assert.equal(questExploreMod.calcRogueDtScale(NaN), 1.0, 'NaNは1.0へ安全フォールバック');
    });
});

describe('Ver 13.3.1: 新キャラ追加直後のギフト受取・図鑑反映・レアリティ自動修復＆強制マスター同期 (Fix A〜D)', () => {
    let origFetch;
    let origShowConfirm;
    let origShowAlert;
    let origGetCacheStatus;
    let origRenderZukan;

    beforeEach(() => {
        origFetch = globalThis.fetch;
        origShowConfirm = window.showConfirm;
        origShowAlert = window.showAlert;
        origGetCacheStatus = window.getQuestionCacheStatus;
        origRenderZukan = window.renderZukan;

        resetDomMock();
        localStorage.clear();
        apiMod.resetStaticManifestCache();
        apiMod.resetMasterRefreshState();

        stateMod.rawData.characters = [
            { id: '1', ID: '1', name: '基本キャラ', '名前': '基本キャラ', rarity: 'N', 'レア': 'N', type: 'ATK', value: 1.2, imageUrl: 'https://lh3.googleusercontent.com/d/BASE_IMG_1' }
        ];
        stateMod.rawData.characterMap = { '1': stateMod.rawData.characters[0], '001': stateMod.rawData.characters[0] };
        stateMod.rawData.heldItems = [];
        stateMod.rawData.bosses = [];
        stateMod.rawData.randomBosses = [];
        stateMod.rawData.shopItems = [];
        stateMod.rawData.gifts = [];
        stateMod.rawData.limitedShop = [];
        stateMod.rawData.masterUpdatedAt = '2026/12/12 08:06:32';
        stateMod.rawData.masterSource = 'static';

        stateMod.gameState.charaInventory = {
            '1': { level: 1, count: 1, exp: 0, currentRarity: 'N', heldItem: null }
        };
        stateMod.gameState.heldItemInventory = {};
        stateMod.gameState.claimedGiftCodes = [];
        stateMod.gameState.xp = 0;
        window.renderZukan = gachaMod.renderZukan;
    });

    afterEach(() => {
        globalThis.fetch = origFetch;
        window.showConfirm = origShowConfirm;
        window.showAlert = origShowAlert;
        window.getQuestionCacheStatus = origGetCacheStatus;
        window.renderZukan = origRenderZukan;
        apiMod.resetStaticManifestCache();
        apiMod.resetMasterRefreshState();
    });

    it('[Fix A] 未同期キャラをギフト獲得してもRで汚染されず、マスター適用時に既存のR誤保存URキャラが自動修復されること', () => {
        // 1. マスター未掲載の217を直接適用しても currentRarity:'R' を書き込まず [NEW] 表示に留める
        const fallbackHtml = uiMod.applyGiftCodeReward({
            rewardType: 'CHARA',
            rewardId: '217',
            amount: 1,
            title: '新キャラテスト'
        });
        assert.equal(stateMod.gameState.charaInventory['217'].count, 1);
        assert.equal(stateMod.gameState.charaInventory['217'].currentRarity, undefined, '未同期時に仮Rを保存しないこと');
        assert.ok(fallbackHtml.includes('[NEW]'));

        // 2. 既に旧バージョンで誤って 'R' 保存されてしまった217と、N→UR進化済みの1を用意
        stateMod.gameState.charaInventory['217'].currentRarity = 'R';
        stateMod.gameState.charaInventory['1'].currentRarity = 'UR';

        const repaired = apiMod.applyMasterPayload({
            updatedAt: '2026/12/18 17:05:05',
            characters: [
                { ID: '1', '名前': '基本キャラ', 'レア': 'N', 'タイプ': 'ATK', '補正値': 1.2, '画像URL': 'https://drive.google.com/file/d/BASE_IMG_1/view?usp=drive_link' },
                { ID: '217', '名前': '魔法少女T', 'レア': 'UR', 'タイプ': 'ATK', '補正値': 2.25, '画像URL': 'https://drive.google.com/file/d/1Ch5MnjhyBp2ECQKdAV8yIl_aOw576oYm/view?usp=drive_link' }
            ]
        }, { source: 'gas' });

        assert.deepEqual(repaired, ['217'], '誤保存された217のみが自動修復されること');
        assert.equal(stateMod.gameState.charaInventory['217'].currentRarity, 'UR', '本来URのキャラがURへ自動修復されること');
        assert.equal(stateMod.gameState.charaInventory['1'].currentRarity, 'UR', '進化済みキャラは降格されないこと');

        // 3. 図鑑に実画像＋UR＋キャラ名で正常描画されること
        const grid = makeEl('zukan-grid');
        gachaMod.renderZukan();
        const html = grid.children.map(el => el.innerHTML).join('\n');
        assert.ok(html.includes('魔法少女T'));
        assert.ok(html.includes('rarity-UR'));
        assert.ok(html.includes('https://lh3.googleusercontent.com/d/1Ch5MnjhyBp2ECQKdAV8yIl_aOw576oYm=s160-k-rw-lo-l80'));
    });

    it('[Fix B] submitGiftCode が未知キャラID受取時に自動でGAS最新マスターを再取得し、足跡にならず実画像・UR・図鑑へ即時反映すること', async () => {
        const inputEl = makeEl('gift-code-input');
        const submitBtn = makeEl('btn-submit-gift-code');
        const resultCard = makeEl('gift-code-result-card');
        const zukanGrid = makeEl('zukan-grid');
        makeEl('gift-code-feedback');
        makeEl('gift-code-char-count');

        let gasMasterCalls = 0;
        globalThis.fetch = async (url, init) => {
            const u = String(url);
            if (init && init.method === 'POST') {
                const body = JSON.parse(init.body);
                if (body.code === 'SAMPLE07') {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            status: 'success',
                            reward: { title: '新キャラ配布', rewardType: 'CHARA', rewardId: '217', amount: 1, bonusExp: 0 }
                        })
                    };
                }
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        status: 'success',
                        reward: { title: '既存キャラ配布', rewardType: 'CHARA', rewardId: '1', amount: 1, bonusExp: 0 }
                    })
                };
            }
            if (u.includes('action=master')) {
                gasMasterCalls++;
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        updatedAt: '2026/12/18 17:05:05',
                        characters: [
                            { ID: '1', '名前': '基本キャラ', 'レア': 'N', 'タイプ': 'ATK', '補正値': 1.2, '画像URL': 'https://drive.google.com/file/d/BASE_IMG_1/view?usp=drive_link' },
                            { ID: '217', '名前': '魔法少女T', 'レア': 'UR', 'タイプ': 'ATK', '補正値': 2.25, '画像URL': 'https://drive.google.com/file/d/1Ch5MnjhyBp2ECQKdAV8yIl_aOw576oYm/view?usp=drive_link' }
                        ]
                    })
                };
            }
            throw new Error('Unexpected fetch: ' + u);
        };

        // 1. 既知ID(1) の場合は GAS マスター再取得を走らせない（不要通信0）
        inputEl.value = 'KNOWN001';
        await uiMod.submitGiftCode();
        assert.equal(gasMasterCalls, 0, '既知キャラID受取時はGASマスター再取得しないこと');

        // 2. 未知ID(217) の場合は GAS マスターを自動再取得し、実画像・UR・図鑑へ即時反映
        inputEl.value = 'SAMPLE07';
        await uiMod.submitGiftCode();
        assert.equal(gasMasterCalls, 1, '未知キャラID受取時にGAS最新マスターを1回自動再取得すること');
        assert.ok(resultCard.innerHTML.includes('https://lh3.googleusercontent.com/d/1Ch5MnjhyBp2ECQKdAV8yIl_aOw576oYm=s0-rw-lo-l75'), 'ギフト結果に実画像が表示されること');
        assert.ok(resultCard.innerHTML.includes('[UR] 魔法少女T ×1'), 'ギフト結果に正規レアリティとキャラ名が表示されること');
        assert.equal(resultCard.innerHTML.includes('gift-code-reward-icon">🐾'), false, '足跡アイコンフォールバックにならないこと');
        assert.equal(stateMod.gameState.charaInventory['217'].currentRarity, 'UR');
        assert.equal(submitBtn.disabled, false);

        const zukanHtml = zukanGrid.children.map(el => el.innerHTML).join('\n');
        assert.ok(zukanHtml.includes('魔法少女T'), '受取直後に図鑑へ新キャラが即時反映されていること');
    });

    it('[Fix C] fetchData は通常起動時はGAS負荷0を維持し、静的ミラー未掲載の所持ID検知時のみ1回自動GAS補完すること', async () => {
        let gasMasterCalls = 0;
        globalThis.fetch = async (url) => {
            const u = String(url);
            if (u.includes('manifest.json')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        schemaVersion: 1,
                        masterFile: 'master.json',
                        masterUpdatedAt: '2026/12/12 08:06:32',
                        grades: {}
                    })
                };
            }
            if (u.includes('master.json')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        updatedAt: '2026/12/12 08:06:32',
                        characters: [
                            { ID: '1', '名前': '基本キャラ', 'レア': 'N', 'タイプ': 'ATK', '補正値': 1.2, '画像URL': 'https://drive.google.com/file/d/BASE_IMG_1/view?usp=drive_link' }
                        ]
                    })
                };
            }
            if (u.includes('action=master')) {
                gasMasterCalls++;
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        updatedAt: '2026/12/18 17:05:05',
                        characters: [
                            { ID: '1', '名前': '基本キャラ', 'レア': 'N', 'タイプ': 'ATK', '補正値': 1.2, '画像URL': 'https://drive.google.com/file/d/BASE_IMG_1/view?usp=drive_link' },
                            { ID: '217', '名前': '魔法少女T', 'レア': 'UR', 'タイプ': 'ATK', '補正値': 2.25, '画像URL': 'https://drive.google.com/file/d/1Ch5MnjhyBp2ECQKdAV8yIl_aOw576oYm/view?usp=drive_link' }
                        ]
                    })
                };
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };

        // 1. 通常ユーザー（所持ID=1のみ、すべて静的ミラー内）→ GAS負荷 0
        await apiMod.fetchData();
        assert.equal(gasMasterCalls, 0, '未掲載所持IDが無い場合はGASへ通信しないこと');
        assert.equal(stateMod.rawData.masterSource, 'static');

        // 2. 新キャラ217（誤ってR保存済）を所持しているユーザー → 自動でGASへ1回だけ補完＆UR修復
        apiMod.resetStaticManifestCache();
        apiMod.resetMasterRefreshState();
        stateMod.gameState.charaInventory['217'] = { level: 1, count: 1, exp: 0, currentRarity: 'R', heldItem: null };
        await apiMod.fetchData();
        assert.equal(gasMasterCalls, 1, '未掲載所持ID検知時にGAS最新マスターへ1回自動補完すること');
        assert.equal(stateMod.rawData.masterSource, 'gas');
        assert.ok(stateMod.rawData.characterMap['217'], '補完後に217がマスター辞書へ登録されること');
        assert.equal(stateMod.gameState.charaInventory['217'].currentRarity, 'UR', '起動時補完と同時にURへ自動修復されること');
    });

    it('[Fix D] syncMasterDataNow により手動で最新マスターをGAS強制同期し、キャッシュ状態表示が更新されること', async () => {
        const container = makeEl('cache-status-container');
        makeEl('btn-sync-master');
        window.showConfirm = async () => true;
        window.showAlert = async () => true;
        window.getQuestionCacheStatus = async () => [];

        globalThis.fetch = async (url) => {
            if (String(url).includes('action=master')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        updatedAt: '2026/12/18 17:05:05',
                        characters: [
                            { ID: '1', '名前': '基本キャラ', 'レア': 'N', 'タイプ': 'ATK', '補正値': 1.2 },
                            { ID: '217', '名前': '魔法少女T', 'レア': 'UR', 'タイプ': 'ATK', '補正値': 2.25 }
                        ],
                        heldItems: [{ ID: 'h1', 'アイテム名': 'テスト道具', 'レア': 'SR', 'タイプ': 'ATK', '効果値': 1.1 }]
                    })
                };
            }
            throw new Error('Unexpected fetch');
        };

        await uiMod.syncMasterDataNow();
        assert.ok(stateMod.rawData.characterMap['217']);
        assert.equal(stateMod.rawData.masterUpdatedAt, '2026/12/18 17:05:05');
        assert.ok(container.innerHTML.includes('GAS最新'));
        assert.ok(container.innerHTML.includes('2026/12/18 17:05:05'));
        assert.ok(container.innerHTML.includes('<b>2</b>体'));
    });
});

describe('Ver 13.4.0: アドベンチャー新2モード（🗺️めいろクエスト・🎴カルタクエスト）＆称号78種 (REQ-MZE / REQ-KRT)', () => {
    beforeEach(() => {
        resetDomMock();
        localStorage.clear();
        stateMod.gameState.charaInventory = { '1': { level: 5, count: 1, exp: 0, currentRarity: 'N' } };
        stateMod.gameState.maze = stateMod.getDefaultMazeState();
        stateMod.gameState.karuta = stateMod.getDefaultKarutaState();
    });

    it('[REQ-MZE01..02] めいろクエストのBFS到達保証・学習問題量拡充・学年/教科/単元UI・セーブ往復が正常であること', () => {
        assert.equal(typeof mazeEngineMod.openMazeSetup, 'function');
        assert.equal(typeof karutaEngineMod.openKarutaSetup, 'function');
        assert.equal(karutaEngineMod.KarutaEngine.gapMs, 2000);
        // 1. 全4コース × 10シード（計40迷宮）でクイズ扉未開錠でもスタート→全カギ→ゴールへ到達可能なこと
        for (const [courseId, cfg] of Object.entries(mazeDefsMod.MAZE_COURSES)) {
            for (let i = 0; i < 10; i++) {
                const w = mazeDefsMod.generateMazeWorld(courseId, 200000 + i * 3571);
                const gateBlocked = new Set(w.gates.map(g => `${g.x},${g.y}`));
                const { dist } = mazeDefsMod.bfsMazeDistances(w.grid, w.start.x, w.start.y, gateBlocked);
                assert.ok(dist[w.goal.y][w.goal.x] > 0, `${courseId} seed=${w.seed}: ゴール到達可能であること`);
                assert.equal(w.keys.length, cfg.keys, `${courseId}: カギ個数一致`);
                for (const k of w.keys) {
                    assert.ok(dist[k.y][k.x] > 0, `${courseId}: カギ(${k.x},${k.y})到達可能であること`);
                    assert.equal(k.requiredCount, 2, 'カギ宝箱は2問突破仕様であること');
                }
                assert.ok(w.goal.requiredCount >= 2, 'ゴール最終試練が2問以上であること');
                assert.ok(w.monuments.length >= 3, '学びの石碑が3個以上配置されること');
            }
        }

        // 2. 問題量拡充チェック（easy>=15問 / normal>=28問 / hard>=38問 の潜在問題数）
        const wEasy = mazeDefsMod.generateMazeWorld('easy', 314159);
        const wNorm = mazeDefsMod.generateMazeWorld('normal', 314159);
        const wHard = mazeDefsMod.generateMazeWorld('hard', 314159);
        assert.ok(wEasy.totalPotentialQuizzes >= 15, `easy問題量=${wEasy.totalPotentialQuizzes}`);
        assert.ok(wNorm.totalPotentialQuizzes >= 28, `normal問題量=${wNorm.totalPotentialQuizzes}`);
        assert.ok(wHard.totalPotentialQuizzes >= 38, `hard問題量=${wHard.totalPotentialQuizzes}`);

        // 3. maze-engine.js に学年/教科/単元セレクト・補給クイズ・既存タイマーバーが含まれること
        const mazeSrc = fs.readFileSync(path.join(ROOT, 'js/maze-engine.js'), 'utf-8');
        assert.ok(mazeSrc.includes('mz-grade-select') && mazeSrc.includes('mz-subject-select') && mazeSrc.includes('mz-unit-select'));
        assert.ok(mazeSrc.includes('populateGradeSelect') && mazeSrc.includes('populateSubjectSelect') && mazeSrc.includes('populateUnitSelect'));
        assert.ok(mazeSrc.includes('mz-charge-btn'), '常設の補給クイズボタンが存在すること');
        assert.ok(mazeSrc.includes('adv-timer-track') && mazeSrc.includes('adv-timer-fill'), '既存タイマーバーを流用していること');

        // 4. セーブ＆クラウドペイロード往復
        stateMod.gameState.charaInventory = { '1': { level: 5, count: 1, exp: 0, currentRarity: 'N' } };
        stateMod.gameState.maze = stateMod.normalizeMazeState({
            clears: { easy: 2, normal: 1, hard: 1, daily: 1 },
            bestTime: { easy: 62.4, normal: 145.8, hard: 250.2 },
            totalChests: 12,
            totalQuizzesSolved: 64,
            wallsBroken: 5,
            dailyClearedDate: '2026-12-18',
            dailyBestSec: 132.5
        });
        stateMod.saveGame();
        const payload = apiMod.createSavePayload();
        assert.equal(payload.data.maze.clears.hard, 1);
        assert.equal(payload.data.maze.totalQuizzesSolved, 64);

        stateMod.gameState.maze = stateMod.getDefaultMazeState();
        stateMod.loadSaveData();
        assert.equal(stateMod.gameState.maze.clears.easy, 2);
        assert.equal(stateMod.gameState.maze.clears.hard, 1);
        assert.equal(stateMod.gameState.maze.totalQuizzesSolved, 64);
    });

    it('[REQ-KRT01..03] カルタクエスト全100首・公式五色20×5・歴史的仮名遣い・2秒間合い・既存タイマーバー流用・圧縮セーブ往復が正常であること', () => {
        const poems = karutaDefsMod.KARUTA_POEMS;
        assert.equal(poems.length, 100, '小倉百人一首がちょうど100首収録されていること');

        // 1. ID 1..100 一意 ＆ 公式五色各20首
        const seen = new Set();
        const colorCounts = { blue: 0, pink: 0, yellow: 0, green: 0, orange: 0 };
        for (const p of poems) {
            assert.equal(seen.has(p.id), false, `重複IDなし: ${p.id}`);
            seen.add(p.id);
            assert.ok(colorCounts[p.color] !== undefined, `有効な五色カラー: ${p.color}`);
            colorCounts[p.color]++;
            assert.ok(p.kami && p.kamiKana && p.kamiSpeech && p.shimo && p.shimoKana && p.shimoSpeech && p.poet && p.meaning);
        }
        assert.deepEqual(colorCounts, { blue: 20, pink: 20, yellow: 20, green: 20, orange: 20 });

        // 2. 読み札・取り札の代表的な歴史的仮名遣いチェック
        const byId = (id) => poems[id - 1];
        assert.ok(byId(1).kamiKana.includes('かりほのいほの'), '1番: かりほのいほの');
        assert.ok(byId(2).shimoKana.includes('ころもほすてふ'), '2番: ころもほすてふ');
        assert.ok(byId(5).shimoKana.includes('こゑきくときぞ'), '5番: こゑきくときぞ');
        assert.ok(byId(8).shimoKana.includes('よをうぢやまと ひとはいふなり'), '8番: よをうぢやまと ひとはいふなり');
        assert.ok(byId(17).shimoKana.includes('からくれなゐに'), '17番: からくれなゐに');
        assert.ok(byId(22).kamiKana.includes('しをるれば'), '22番: しをるれば');
        assert.ok(byId(26).kamiKana.startsWith('をぐらやま'), '26番: をぐらやま');
        assert.ok(byId(44).kamiKana.startsWith('あふことの'), '44番: あふことの');
        assert.ok(byId(49).kamiKana.includes('ゑじのたくひの'), '49番: ゑじのたくひの');
        assert.ok(byId(61).shimoKana.includes('けふここのへに にほひぬるかな'), '61番: けふここのへに にほひぬるかな');
        assert.ok(byId(64).shimoKana.includes('せぜのあぢろぎ'), '64番: せぜのあぢろぎ');
        assert.ok(byId(76).shimoKana.includes('くもゐにまがふ'), '76番: くもゐにまがふ');

        // 3. 決まり字検証（100首: 1字7首・6字6首、五色内1字: 青11/桃9/黄10/緑9/橙4）
        const oneChar100 = [...karutaDefsMod.KARUTA_KIMARIJI_100.values()].filter(v => v.len === 1);
        const sixChar100 = [...karutaDefsMod.KARUTA_KIMARIJI_100.values()].filter(v => v.len === 6);
        assert.equal(oneChar100.length, 7, '100首1字決まりが7首であること');
        assert.equal(sixChar100.length, 6, '100首6字決まり(大山札)が6首であること');
        assert.equal([...karutaDefsMod.KARUTA_KIMARIJI_BY_COLOR.blue.values()].filter(v => v.len === 1).length, 11);
        assert.equal([...karutaDefsMod.KARUTA_KIMARIJI_BY_COLOR.pink.values()].filter(v => v.len === 1).length, 9);
        assert.equal([...karutaDefsMod.KARUTA_KIMARIJI_BY_COLOR.yellow.values()].filter(v => v.len === 1).length, 10);
        assert.equal([...karutaDefsMod.KARUTA_KIMARIJI_BY_COLOR.green.values()].filter(v => v.len === 1).length, 9);
        assert.equal([...karutaDefsMod.KARUTA_KIMARIJI_BY_COLOR.orange.values()].filter(v => v.len === 1).length, 4);

        // 4. 上の句→下の句の2秒間合い定数 ＆ 既存 .adv-timer-track / .adv-timer-fill 流用チェック
        assert.equal(karutaDefsMod.KARUTA_KAMI_SHIMO_GAP_MS, 2000, '上の句と下の句の間合いが2,000ms(2秒)であること');
        const krSrc = fs.readFileSync(path.join(ROOT, 'js/karuta-engine.js'), 'utf-8');
        assert.ok(krSrc.includes('KARUTA_KAMI_SHIMO_GAP_MS'), 'karuta-engine.js が2秒間合い定数を使用していること');
        assert.ok(krSrc.includes('adv-timer-track') && krSrc.includes('adv-timer-fill'), '既存タイム残量バー(.adv-timer-track/.adv-timer-fill)を流用していること');

        // 5. 100文字圧縮マスタリー更新＆セーブ往復
        let m = '0'.repeat(100);
        m = karutaDefsMod.bumpPoemMastery(m, 17, false).mastery;
        assert.equal(karutaDefsMod.getPoemMasteryLevel(m, 17), 1);
        m = karutaDefsMod.bumpPoemMastery(m, 17, true).mastery;
        assert.equal(karutaDefsMod.getPoemMasteryLevel(m, 17), 3, '速取りでマスター(3)昇格');
        assert.equal(m.length, 100);

        stateMod.gameState.charaInventory = { '1': { level: 5, count: 1, exp: 0, currentRarity: 'N' } };
        stateMod.gameState.karuta = stateMod.normalizeKarutaState({
            mastery: m,
            wins: { easy: 2, normal: 1, hard: 0 },
            totalTaken: 25,
            bestAvgMs: 1620,
            bestStreak: 7
        });
        stateMod.saveGame();
        const payload = apiMod.createSavePayload();
        assert.equal(payload.data.karuta.mastery.length, 100);
        assert.equal(karutaDefsMod.getPoemMasteryLevel(payload.data.karuta.mastery, 17), 3);

        stateMod.gameState.karuta = stateMod.getDefaultKarutaState();
        stateMod.loadSaveData();
        assert.equal(karutaDefsMod.getPoemMasteryLevel(stateMod.gameState.karuta.mastery, 17), 3);
        assert.equal(stateMod.gameState.karuta.bestAvgMs, 1620);
    });

    it('[REQ-ADV7] 称号78種（t75〜t78達成判定）・プレイガイド・チュートリアル・HTML導線がすべて統合されていること', () => {
        assert.equal(stateMod.TITLES.length, 78, '称号総数が78種であること');
        assert.ok(stateMod.GUIDE_DATA.topics.maze && stateMod.GUIDE_DATA.topics.karuta, 'プレイガイドに2モードが登録されていること');

        const tutDef = stateMod.getDefaultTutorialSeenState();
        assert.ok(tutDef.maze && tutDef.karuta, 'tutorialSeenにmaze/karutaが定義されていること');

        stateMod.gameState.maze = stateMod.normalizeMazeState({ clears: { easy: 1, normal: 1, hard: 1, daily: 0 } });
        stateMod.gameState.karuta = stateMod.normalizeKarutaState({
            mastery: '1'.repeat(42) + '0'.repeat(58),
            wins: { easy: 2, normal: 1, hard: 0 }
        });
        const ctx = missionsTitlesMod.buildTitleEvalContext();
        assert.equal(ctx.mazeClears, 3);
        assert.equal(ctx.mazeHardClears, 1);
        assert.equal(ctx.karutaWins, 3);
        assert.equal(ctx.karutaMastered, 42);

        for (const tid of ['t75', 't76', 't77', 't78']) {
            const def = stateMod.TITLES.find(t => t.id === tid);
            assert.ok(def, `称号 ${tid} が存在すること`);
            assert.equal(missionsTitlesMod.isTitleRequirementMet(def, ctx), true, `称号 ${tid} が達成判定になること`);
        }

        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
        assert.ok(html.includes('openMazeSetup()') && html.includes('openKarutaSetup()'), 'index.htmlに2モード起動ボタンが存在すること');
    });
});

describe('Ver 13.4.1: めいろ＆カルタ UXスッキリ化・番人キャラ戦闘・2秒間合いタイマー停止・BGM完全遮断・色オーバーレイ (REQ-1341-01..06)', () => {
    afterEach(() => {
        if (stateMod.runtimeState.countdownTimer) {
            clearInterval(stateMod.runtimeState.countdownTimer);
            stateMod.runtimeState.countdownTimer = null;
        }
        if (stateMod.gameState.timer) {
            clearInterval(stateMod.gameState.timer);
            stateMod.gameState.timer = null;
        }
        stateMod.playData.mazeBattle = null;
        stateMod.rogueData.active = false;
        stateMod.runtimeState.bgmSuppressed = false;
        stateMod.runtimeState.isMuted = true;
        stateMod.runtimeState.isGameActive = false;
        stateMod.runtimeState.isPaused = false;
        try {
            karutaEngineMod.KarutaEngine.exitPlay(false);
        } catch (e) {}
    });

    it('[REQ-1341-01] 両モード開始前設定モーダルがスッキリ化され、不要枠撤去・セレクト化・折りたたみになっていること', () => {
        const mazeSrc = fs.readFileSync(path.join(ROOT, 'js/maze-engine.js'), 'utf-8');
        assert.equal(mazeSrc.includes('mz-stat-clears'), false, 'めいろ設定から3連統計バーが撤去されていること');
        assert.equal(mazeSrc.includes('mz-otomo-strip'), false, 'めいろ設定から大型オトモ枠が撤去されていること');
        assert.ok(mazeSrc.includes('mz-close-row'), 'めいろ設定の閉じるボタン行があること');
        assert.ok(mazeSrc.includes('mz-grade-select') && mazeSrc.includes('mz-subject-select') && mazeSrc.includes('mz-unit-select'));

        const krSrc = fs.readFileSync(path.join(ROOT, 'js/karuta-engine.js'), 'utf-8');
        assert.equal(krSrc.includes('kr-stat-mastered'), false, 'カルタ設定から3連統計バーが撤去されていること');
        assert.equal(krSrc.includes('id="kr-set-chips"'), false, 'カルタ設定から多段札セットチップが撤去されていること');
        assert.ok(krSrc.includes('id="kr-set-select"'), 'カルタ札セットが1行ドロップダウンになっていること');
        assert.ok(krSrc.includes('id="kr-advanced-details"'), '詳細設定が折りたたみdetailsになっていること');
        assert.ok(krSrc.includes('id="kr-open-zukan-btn"'), '図鑑ボタンがヘッダーへ独立配置されていること');
        assert.ok(krSrc.includes('kr-close-row'), 'カルタ設定の閉じるボタン行があること');
    });

    it('[REQ-1341-02] めいろ番人戦が探索クエスト同一ロジック（HP算出・先制-15%・勝利時仲間加入・敗北時安全押し戻し・rogueData非干渉）で動作すること', () => {
        // 必要な戦闘DOM要素を用意
        const mzScreen = makeEl('mz-screen');
        const gameScreen = makeEl('game-screen');
        gameScreen.classList.add('hidden');
        const resultOverlay = makeEl('result-overlay');
        resultOverlay.classList.add('hidden');
        makeEl('ui-question');
        makeEl('ui-choices');
        makeEl('ui-enemy-name');
        makeEl('ui-enemy-icon');
        makeEl('ui-timer');
        makeEl('ui-timer-text');
        makeEl('ui-hp');
        makeEl('ui-hp-text');
        makeEl('ui-life');
        makeEl('ui-score');
        makeEl('ui-combo');
        makeEl('res-title');
        makeEl('res-icon');
        makeEl('res-score');
        makeEl('res-xp');
        makeEl('res-xp-label');
        makeEl('res-drop');
        makeEl('res-details');

        // ATKリーダー＋番人キャラを準備
        stateMod.rawData.characters = [
            { id: '1', name: 'リーダー剣士', rarity: 'N', type: 'ATK', value: 1.2 },
            { id: '99', name: '迷宮ガーディアン', rarity: 'SR', type: 'ATK', value: 1.5, imageUrl: '' }
        ];
        stateMod.gameState.charaInventory = { '1': { level: 5, count: 1, exp: 0, currentRarity: 'N' } };
        stateMod.gameState.equippedParty = ['1', null, null];
        stateMod.rogueData.active = false;

        const mzState = mazeEngineMod.MazeEngine.getState();
        mzState.active = true;
        mzState.paused = false;
        mzState.inBattle = false;
        mzState.cleared = false;
        mzState.xp = 0;
        mzState.quizTotal = 0;
        mzState.quizCorrect = 0;
        mzState.world = { courseId: 'normal', keys: [], goal: { x: 5, y: 5 }, enemies: [] };
        mzState.pool = {
            questions: [{ id: 'mq1', grade: '小4', subject: '算数', unit: 'わり算', q: '6÷2=?', choices: ['2', '3', '4', '5'], a: '3' }]
        };
        mzState.player = { x: 3, y: 3, rx: 3, ry: 3, dir: 'right', invincibleUntil: 0 };

        // 1. 番人戦起動 → 探索同一のHP算出(1500)＆ATK先制(-15% -> 1275)＆rogueData非干渉
        const enemy1 = { x: 3, y: 3, defeated: false, charData: stateMod.rawData.characters[1] };
        const started = mazeEngineMod.MazeEngine.triggerGuardianBattle(enemy1, 2, 3);
        assert.equal(started, true);
        assert.equal(stateMod.rogueData.active, false, '探索クエストのrogueDataを汚染しないこと');
        assert.equal(stateMod.playData.mazeBattle?.active, true);
        assert.equal(stateMod.gameState.maxHP, 1500, 'HP算出が探索同一(1000 * value)であること');
        assert.equal(stateMod.gameState.enemyHP, 1275, 'ATKオトモ先制攻撃(-15%)が適用されること');
        assert.equal(stateMod.playData.questions[0].id, 'mq1', 'めいろ設定の出題範囲プールが使われること');
        assert.equal(gameScreen.classList.contains('hidden'), false);
        assert.equal(mzScreen.classList.contains('hidden'), true);

        // カウントダウンタイマーをテスト用に即停止し、回答記録後に勝利終了
        if (stateMod.runtimeState.countdownTimer) {
            clearInterval(stateMod.runtimeState.countdownTimer);
            stateMod.runtimeState.countdownTimer = null;
        }
        stateMod.playData.mazeBattle.answeredCount = 3;
        stateMod.playData.mazeBattle.correctCount = 3;
        battleMod.finishGame(true);

        // 勝利で仲間加入（推進案）＆リザルト表示
        assert.ok(stateMod.gameState.charaInventory['99'], '番人撃破で敵キャラが仲間インベントリへ加入すること');
        assert.equal(stateMod.gameState.charaInventory['99'].currentRarity, 'SR');
        assert.equal(stateMod.gameState.charaInventory['99'].count, 1);
        assert.equal(resultOverlay.classList.contains('hidden'), false);

        // リザルト閉じる → めいろ画面へ安全復帰
        battleMod.handleResultClose();
        assert.equal(stateMod.playData.mazeBattle, null);
        assert.equal(enemy1.defeated, true);
        assert.ok(mzState.xp > 0, '撃破XPがmzState.xpへ加算されること');
        assert.equal(mzState.quizCorrect, 3);
        assert.equal(mzState.inBattle, false);
        assert.equal(mzScreen.classList.contains('hidden'), false);

        // 2. 2体目の番人戦で敗北 → 迷宮強制終了にならず直前マスへ安全押し戻し＋無敵付与
        const enemy2 = { x: 4, y: 3, defeated: false, charData: stateMod.rawData.characters[1] };
        mzState.player.x = 4;
        mzState.player.y = 3;
        mazeEngineMod.MazeEngine.triggerGuardianBattle(enemy2, 3, 3);
        if (stateMod.runtimeState.countdownTimer) {
            clearInterval(stateMod.runtimeState.countdownTimer);
            stateMod.runtimeState.countdownTimer = null;
        }
        battleMod.finishGame(false);
        assert.equal(mzState.active, true, '敗北しても迷路探索が強制終了しないこと');
        assert.equal(enemy2.defeated, false, '敗北した番人は残ること');
        assert.equal(mzState.player.x, 3, '直前の安全マスXへ押し戻されること');
        assert.equal(mzState.player.y, 3, '直前の安全マスYへ押し戻されること');
        assert.ok(mzState.player.invincibleUntil > performance.now(), '押し戻し後に無敵時間が付与されること');
        assert.equal(mzScreen.classList.contains('hidden'), false);
        mzState.active = false;
    });

    it('[REQ-1341-03..06] カルタ2秒間合い中のタイマー停止・BGM完全遮断＆音声独立(初期ON)・シンプル画面・半透明オレンジ/ブルー取得オーバーレイが正常動作すること', async () => {
        // 1. 読み上げ音声の初期値がONであること（明示OFF保存は尊重）
        assert.equal(stateMod.getDefaultKarutaState().prefs.voice, true, 'カルタ音声の初期値がONであること');
        assert.equal(stateMod.normalizeKarutaState({}).prefs.voice, true);
        assert.equal(stateMod.normalizeKarutaState({ prefs: { voice: false } }).prefs.voice, false);

        // 2. BGM抑止 & Web Speech API独立再生のモック検証
        const origAudio = globalThis.Audio;
        const origSpeech = globalThis.window.speechSynthesis;
        const origUtt = globalThis.SpeechSynthesisUtterance;
        let audioCreated = 0;
        const spokenTexts = [];
        globalThis.Audio = class MockAudio {
            constructor() { audioCreated++; }
            play() { return Promise.resolve(); }
            pause() {}
            load() {}
        };
        globalThis.SpeechSynthesisUtterance = class MockUtt {
            constructor(text) { this.text = text; }
        };
        globalThis.window.speechSynthesis = {
            cancel() {},
            speak(u) { spokenTexts.push(u.text); }
        };

        try {
            // チュートリアル既読扱い＆モックDOM要素を登録して実DOM更新を検証
            const krSetup = makeEl('kr-setup-overlay');
            krSetup.classList.add('hidden');
            const krScreen = makeEl('kr-screen');
            krScreen.classList.add('hidden');
            const krZukan = makeEl('kr-zukan-overlay');
            krZukan.classList.add('hidden');
            const krGrid = makeEl('kr-cards-grid');
            const krTimerFill = makeEl('kr-timer-fill');
            const krTimerSec = makeEl('kr-timer-sec');
            const krHdrP = makeEl('kr-hdr-player');
            const krHdrC = makeEl('kr-hdr-cpu');
            const krHdrProg = makeEl('kr-hdr-prog');

            stateMod.gameState.tutorialSeen = stateMod.normalizeTutorialSeenState({
                karuta: { slides: true, tour: true }
            });
            stateMod.gameState.karuta = stateMod.getDefaultKarutaState();
            stateMod.runtimeState.isMuted = true;

            await karutaEngineMod.openKarutaSetup();
            assert.equal(stateMod.runtimeState.bgmSuppressed, true, 'カルタ設定表示中はBGMが抑止されること');

            // 全体ミュート解除(toggleMute)や直接playBGMを呼んでも戦闘BGMが絶対に鳴らないこと
            utilsMod.toggleMute();
            utilsMod.playBGM('battle');
            assert.equal(audioCreated, 0, 'カルタ中はtoggleMute/playBGMでもBGMが一切再生されないこと');

            // 全体ミュートON(isMuted=true)に戻した状態で試合開始しても、読み上げ音声(prefs.voice=true)は独立して再生されること
            stateMod.runtimeState.isMuted = true;
            await karutaEngineMod.KarutaEngine.startMatch();
            assert.ok(spokenTexts.length >= 1, '全体BGMがミュートでもカルタ読み上げ音声が独立再生されること');
            assert.equal(audioCreated, 0, '試合開始後も戦闘BGMが鳴らないこと');

            // 3. シンプル画面チェック（不要要素なし＆必要5要素あり）
            const krSrc = fs.readFileSync(path.join(ROOT, 'js/karuta-engine.js'), 'utf-8');
            assert.equal(krSrc.includes('id="kr-sp-btn"'), false, 'SPボタンが廃止されていること');
            assert.equal(krSrc.includes('id="kr-meaning-banner"'), false, '意味バナーが廃止されていること');
            assert.equal(krSrc.includes('id="kr-hdr-combo"'), false, 'コンボ表示がプレイ画面から撤去されていること');
            assert.equal(krSrc.includes('id="kr-btn-mute"'), false, 'SEミュートボタンが撤去され音声ボタンへ一本化されていること');
            assert.ok(krSrc.includes('id="kr-timer-wrap"') && krSrc.includes('id="kr-hdr-prog"') && krSrc.includes('id="kr-yomi-box"') && krSrc.includes('id="kr-cards-grid"') && krSrc.includes('id="kr-hdr-player"') && krSrc.includes('id="kr-hdr-cpu"'));

            // 4. 2秒間合い(inGapPause=true)中は remainMs が一切減少しないこと＆タイマー一時停止クラスが付くこと
            const krState = karutaEngineMod.KarutaEngine.getState();
            krState.inGapPause = true;
            const remainBeforeGap = krState.remainMs;
            await new Promise(r => setTimeout(r, 140));
            assert.equal(krState.remainMs, remainBeforeGap, '2秒間合い中はタイム残量(remainMs)が減算されないこと');
            assert.ok(krState.gapAccumMs > 0, '間合い待機時間が累積記録されること');
            assert.equal(krTimerFill.classList.contains('kr-timer-fill-paused'), true, '2秒間合い中はタイマーバーが一時停止スタイルになること');
            assert.ok(krTimerSec.textContent.includes('⏸'), '2秒間合い中は秒数表示に一時停止アイコンが付くこと');

            // 5. 2秒間合い中でも早取りタップ可能 ＆ 自分取得で半透明オレンジクラス(.is-taken-player)＋バッジ「自分」が付くこと
            const correctIdx = krState.boardCards.findIndex(c => c.poem.id === krState.currentPoem.id);
            assert.ok(correctIdx >= 0);
            krGrid.children = [];
            karutaEngineMod.KarutaEngine.handleCardTap(correctIdx, null);
            assert.equal(krState.playerScore, 1, '2秒間合い中の早取りタップで得点できること');
            assert.equal(krState.boardCards[correctIdx].status, 'player');
            const playerCardEl = krGrid.children[correctIdx];
            assert.ok(playerCardEl?.className.includes('is-taken-player'), '自分が取った札に is-taken-player が付くこと');
            assert.ok(playerCardEl?.innerHTML.includes('kr-taken-badge is-player'), '自分が取った札にオレンジバッジが付くこと');
            assert.equal(krHdrP.textContent, '🟠 自分 1');
            assert.equal(krHdrProg.textContent, '1 / 10');

            // 6. CPU取得（タイムアウト）で半透明ブルークラス(.is-taken-cpu)＋バッジ「CPU」が付くこと
            if (krState.nextRoundTimer) {
                clearTimeout(krState.nextRoundTimer);
                krState.nextRoundTimer = null;
            }
            krState.roundResolved = false;
            krState.boardCards[correctIdx].status = 'active';
            krGrid.children = [];
            karutaEngineMod.KarutaEngine.handleRoundTimeout();
            assert.equal(krState.cpuScore, 1);
            const cpuCardEl = krGrid.children[correctIdx];
            assert.ok(cpuCardEl?.className.includes('is-taken-cpu'), 'CPUが取った札に is-taken-cpu が付くこと');
            assert.ok(cpuCardEl?.innerHTML.includes('kr-taken-badge is-cpu'), 'CPUが取った札にブルーバッジが付くこと');
            assert.equal(krHdrC.textContent, '🔵 CPU 1');

            // 7. CSS色定義＆チュートリアルスポットライト整合性チェック
            const krCss = fs.readFileSync(path.join(ROOT, 'css/karuta.css'), 'utf-8');
            assert.ok(krCss.includes('rgba(249, 115, 22, 0.5)'), '自分取得の半透明オレンジ定義があること');
            assert.ok(krCss.includes('rgba(59, 130, 246, 0.5)'), 'CPU取得の半透明ブルー定義があること');
            const tutSrc = fs.readFileSync(path.join(ROOT, 'js/adventure-tutorial.js'), 'utf-8');
            assert.equal(tutSrc.includes('#kr-sp-btn'), false, 'チュートリアルが廃止済み#kr-sp-btnを参照していないこと');

            // 8. カルタ終了後にBGM抑止が解除されること
            karutaEngineMod.KarutaEngine.exitPlay(false);
            assert.equal(stateMod.runtimeState.bgmSuppressed, false, 'カルタ終了後にBGM抑止フラグが解除されること');
        } finally {
            globalThis.Audio = origAudio;
            globalThis.window.speechSynthesis = origSpeech;
            globalThis.SpeechSynthesisUtterance = origUtt;
        }
    });

    it('[REQ-1342-01] カルタ音声読み上げと下の句表示が単一2秒間合い＆u2.onstartで完全同期し、下の句表示が音声より先走らないこと', async () => {
        const origSpeech = globalThis.window.speechSynthesis;
        const origUtt = globalThis.SpeechSynthesisUtterance;
        const spokenUtterances = [];

        globalThis.SpeechSynthesisUtterance = class SyncMockUtt {
            constructor(text) {
                this.text = text;
                this.onstart = null;
                this.onend = null;
                this.onerror = null;
            }
        };
        globalThis.window.speechSynthesis = {
            cancel() {},
            speak(u) { spokenUtterances.push(u); }
        };

        try {
            makeEl('kr-setup-overlay').classList.add('hidden');
            makeEl('kr-screen').classList.add('hidden');
            makeEl('kr-zukan-overlay').classList.add('hidden');
            makeEl('kr-cards-grid');
            makeEl('kr-timer-fill');
            makeEl('kr-timer-sec');
            makeEl('kr-yomi-kami');
            const shimoEl = makeEl('kr-yomi-shimo');

            stateMod.gameState.tutorialSeen = stateMod.normalizeTutorialSeenState({
                karuta: { slides: true, tour: true }
            });
            stateMod.gameState.karuta = stateMod.getDefaultKarutaState();
            stateMod.gameState.karuta.prefs.voice = true;
            stateMod.gameState.karuta.prefs.speed = 'fast';

            await karutaEngineMod.KarutaEngine.startMatch();
            const krState = karutaEngineMod.KarutaEngine.getState();

            // 1. u1 (上の句音声) が登録・発話開始
            assert.equal(spokenUtterances.length, 1);
            const u1 = spokenUtterances[0];
            assert.equal(krState.activeUtterance, u1, 'GC防止のためactiveUtteranceに保持されること');
            u1.onstart?.();

            // u1.onend より前には2秒間合い・下の句表示へ先走らないこと
            assert.equal(krState.inGapPause, false);
            assert.equal(krState.lastRevealedShimo, '');

            // 2. u1.onend 発火 → 上の句全文確定＆単一2秒間合い突入
            u1.onend?.();
            assert.equal(krState.inGapPause, true, 'u1.onend直後に2秒間合いへ入ること');
            assert.equal(krState.lastRevealedShimo, '', '2秒間合い中は下の句が表示されないこと');
            assert.equal(shimoEl.textContent, '……');
            assert.equal(spokenUtterances.length, 1, '2秒間合い中はまだu2を呼ばないこと');

            // 3. 2,000ms間合い経過 → u2 (下の句音声) がspeakされるが、u2.onstartまでは字幕も待機
            await new Promise(r => setTimeout(r, karutaDefsMod.KARUTA_KAMI_SHIMO_GAP_MS + 80));
            assert.equal(spokenUtterances.length, 2, '2秒間合い後にu2(下の句)が発話呼び出しされること');
            const u2 = spokenUtterances[1];
            assert.equal(krState.lastRevealedShimo, '', 'u2.onstart前(TTS立ち上がり中)は下の句字幕が先走らないこと');
            assert.equal(krState.inGapPause, true, 'u2.onstart前まではタイマーも一時停止を維持すること');

            // 4. u2.onstart 発火 → 音声開始と同時刻に下の句字幕1文字目が表示＆タイマー再開！
            u2.onstart?.();
            assert.equal(krState.inGapPause, false, 'u2.onstartと同時にタイマーが再開すること');
            assert.ok(krState.lastRevealedShimo.length >= 1, 'u2.onstartと同時に下の句表示が始まること');
            assert.equal(shimoEl.textContent, krState.lastRevealedShimo);
        } finally {
            karutaEngineMod.KarutaEngine.exitPlay(false);
            globalThis.window.speechSynthesis = origSpeech;
            globalThis.SpeechSynthesisUtterance = origUtt;
        }
    });

    it('[REQ-1343-01] めいろ＆カルタクエストからQR対戦UI・ハンドラ・チュートリアル記述が撤去され、他モードのQR共有は維持されること', () => {
        const mazeSrc = fs.readFileSync(path.join(ROOT, 'js/maze-engine.js'), 'utf-8');
        const krSrc = fs.readFileSync(path.join(ROOT, 'js/karuta-engine.js'), 'utf-8');
        const tutSrc = fs.readFileSync(path.join(ROOT, 'js/adventure-tutorial.js'), 'utf-8');
        const stateSrc = fs.readFileSync(path.join(ROOT, 'js/state.js'), 'utf-8');
        const paintSrc = fs.readFileSync(path.join(ROOT, 'js/paint-engine.js'), 'utf-8');

        for (const token of ['openQrShareModal', 'registerShareHandler', 'qr-share-core', 'friendGhost', 'mz-qr-btn', 'mz-res-share-btn', 'mz-friend-banner', 'mz-ghost-pill']) {
            assert.equal(mazeSrc.includes(token), false, `js/maze-engine.js に ${token} が残っていないこと`);
        }
        for (const token of ['openQrShareModal', 'registerShareHandler', 'qr-share-core', 'friendGhost', 'kr-qr-btn', 'kr-res-share-btn', 'kr-friend-banner', 'kr-res-ghost']) {
            assert.equal(krSrc.includes(token), false, `js/karuta-engine.js に ${token} が残っていないこと`);
        }

        // チュートリアル＆プレイガイドのめいろ・カルタ節にQR対戦言及が残っていないこと
        const mazeTutBlock = tutSrc.slice(tutSrc.indexOf('    maze: {'), tutSrc.indexOf('    karuta: {'));
        const karutaTutBlock = tutSrc.slice(tutSrc.indexOf('    karuta: {'), tutSrc.indexOf('    karuta: {') + 3500);
        assert.equal(mazeTutBlock.includes('QR'), false, 'めいろチュートリアルにQR記載がないこと');
        assert.equal(karutaTutBlock.includes('QR'), false, 'カルタチュートリアルにQR記載がないこと');

        const mazeGuideBlock = stateSrc.slice(stateSrc.indexOf("'maze': {"), stateSrc.indexOf("'karuta': {"));
        const karutaGuideBlock = stateSrc.slice(stateSrc.indexOf("'karuta': {"), stateSrc.indexOf('// Reactive Game State Variables'));
        assert.equal(mazeGuideBlock.includes('QR'), false, 'めいろガイドにQR記載がないこと');
        assert.equal(karutaGuideBlock.includes('QR'), false, 'カルタガイドにQR記載がないこと');

        // 他モード（例：ペイント）のQR共有はそのまま維持されていること
        assert.ok(paintSrc.includes('openQrShareModal') && paintSrc.includes('registerShareHandler'), '他モードのQR共有機能は影響を受けていないこと');
    });

    it('[REQ-1343-02] カルタ全難易度で画面表示枚数が9枚統一され、残時間で難易度調整（みならいは下の句読み終わりまで＋余裕を保証）されること', async () => {
        const origSpeech = globalThis.window.speechSynthesis;
        const origUtt = globalThis.SpeechSynthesisUtterance;
        globalThis.SpeechSynthesisUtterance = class TimingMockUtt {
            constructor(text) { this.text = text; }
        };
        globalThis.window.speechSynthesis = {
            cancel() {},
            speak() {}
        };

        try {
            // 1. 定義上も全3難易度(みならい・だんい・めいじん)がすべて9枚に統一されていること
            assert.equal(karutaDefsMod.KARUTA_BOARD_SIZE, 9);
            assert.equal(karutaDefsMod.KARUTA_CPU_LEVELS.easy.boardSize, 9);
            assert.equal(karutaDefsMod.KARUTA_CPU_LEVELS.normal.boardSize, 9);
            assert.equal(karutaDefsMod.KARUTA_CPU_LEVELS.hard.boardSize, 9);
            assert.ok(karutaDefsMod.KARUTA_CPU_LEVELS.easy.minAfterShimoMs >= 2000, 'みならいに下の句読み終わり保証下限が設定されていること');

            makeEl('kr-setup-overlay').classList.add('hidden');
            makeEl('kr-screen').classList.add('hidden');
            makeEl('kr-zukan-overlay').classList.add('hidden');
            makeEl('kr-cards-grid');
            makeEl('kr-timer-fill');
            makeEl('kr-timer-sec');
            makeEl('kr-yomi-kami');
            makeEl('kr-yomi-shimo');

            stateMod.gameState.tutorialSeen = stateMod.normalizeTutorialSeenState({
                karuta: { slides: true, tour: true }
            });
            stateMod.gameState.karuta = stateMod.getDefaultKarutaState();
            stateMod.gameState.karuta.prefs.voice = true;
            stateMod.gameState.karuta.prefs.speed = 'normal';

            const krState = karutaEngineMod.KarutaEngine.getState();
            const limits = {};
            for (const lv of ['easy', 'normal', 'hard']) {
                krState.mode = 'versus';
                krState.cpuLevel = lv;
                await karutaEngineMod.KarutaEngine.startMatch();
                assert.equal(krState.boardCards.length, 9, `${lv} モードでも画面表示枚数が9枚統一であること`);
                limits[lv] = krState.totalLimitMs;
                karutaEngineMod.KarutaEngine.exitPlay(false);
            }

            // 2. 残時間が みならい > だんい > めいじん の順に難易度調整され、みならいは下の句後まで十分な長さを確保すること
            assert.ok(limits.easy >= 10500, `みならい(easy)の制限時間が十分長いこと (${limits.easy}ms)`);
            assert.ok(limits.easy > limits.normal + 1500, `みならい(${limits.easy}ms) > だんい(${limits.normal}ms) であること`);
            assert.ok(limits.normal > limits.hard + 1500, `だんい(${limits.normal}ms) > めいじん(${limits.hard}ms) であること`);

            // 3. みならい(easy)では下の句読み上げ完了(shimoReadingDone=false)前に残時間が底をついても下限で保持され、タイムアウトしないこと
            krState.mode = 'versus';
            krState.cpuLevel = 'easy';
            await karutaEngineMod.KarutaEngine.startMatch();
            krState.shimoReadingDone = false;
            krState.remainMs = 2600;
            await new Promise(r => setTimeout(r, 220));
            assert.equal(krState.roundResolved, false, 'みならいでは下の句読み終わり前にタイムアウトしないこと');
            assert.ok(krState.remainMs >= karutaDefsMod.KARUTA_CPU_LEVELS.easy.minAfterShimoMs, '下の句完了前は保護下限を下回らないこと');

            // 下の句完了フラグが立ったあとは通常通りカウントダウンが進むこと
            krState.shimoReadingDone = true;
            const beforeAfterDone = krState.remainMs;
            await new Promise(r => setTimeout(r, 140));
            assert.ok(krState.remainMs < beforeAfterDone, '下の句読み終わり後は残時間が減少すること');
        } finally {
            karutaEngineMod.KarutaEngine.exitPlay(false);
            globalThis.window.speechSynthesis = origSpeech;
            globalThis.SpeechSynthesisUtterance = origUtt;
        }
    });

    it('[REQ-1344-01] カルタ取り札が全100首で歴史的仮名遣い3列配列(5・5・4 / 5・5・5 / No.21は5・5・6)＆五色和紙描画＆図鑑3列プレビューになること', async () => {
        // 1. splitTorifudaColumns の全100首完全検証
        assert.equal(typeof karutaDefsMod.splitTorifudaColumns, 'function');
        const expectedSamples = [
            [2,  ['ころもほす', 'てふあまの', 'かぐやま']],
            [3,  ['ながながし', 'よをひとり', 'かもねむ']],
            [8,  ['よをうぢや', 'まとひとは', 'いふなり']],
            [20, ['みをつくし', 'てもあはむ', 'とぞおもふ']],
            [21, ['ありあけの', 'つきをまち', 'いでつるかな']],
            [52, ['なほうらめ', 'しきあさぼ', 'らけかな']],
            [86, ['かこちがほ', 'なるわがな', 'みだかな']]
        ];
        for (const [id, expected] of expectedSamples) {
            const p = karutaDefsMod.KARUTA_POEMS.find(x => x.id === id);
            assert.deepEqual(karutaDefsMod.splitTorifudaColumns(p.shimoKana), expected, `No.${id} が所定3列配列であること`);
        }
        for (const p of karutaDefsMod.KARUTA_POEMS) {
            const clean = p.shimoKana.replace(/\s+/g, '');
            const cols = karutaDefsMod.splitTorifudaColumns(p.shimoKana);
            assert.equal(cols.length, 3, `No.${p.id} が3列配列であること`);
            assert.equal(cols.join(''), clean, `No.${p.id} で文字欠落がないこと`);
            assert.equal(Array.from(cols[0]).length, 5, `No.${p.id} 右列が5文字であること`);
            assert.equal(Array.from(cols[1]).length, 5, `No.${p.id} 中列が5文字であること`);
            assert.ok(Array.from(cols[2]).length >= 4 && Array.from(cols[2]).length <= 6, `No.${p.id} 左列が4〜6文字であること`);
        }

        // 2. 方針A・案1チェック（縦書き/横書きボタン撤去・左上A〜E記号撤去・5色和紙グラデーション定義・重なり順＆セレクト幅修正）
        const krSrc = fs.readFileSync(path.join(ROOT, 'js/karuta-engine.js'), 'utf-8');
        const krCss = fs.readFileSync(path.join(ROOT, 'css/karuta.css'), 'utf-8');
        const advCommonCss = fs.readFileSync(path.join(ROOT, 'css/adventure-common.css'), 'utf-8');
        assert.equal(krSrc.includes('id="kr-pref-vertical"'), false, '縦書き/横書き切替ボタンが廃止されていること');
        assert.equal(krSrc.includes('kr-fuda-corner'), false, '左上A〜E記号(.kr-fuda-corner)が撤去されていること');
        assert.ok(krSrc.includes('id="kr-pd-torifuda-preview"'), '図鑑詳細モーダルに3列取り札プレビュー枠があること');
        assert.ok(krSrc.includes('overlay overlay-z280 hidden'), '歌詳細モーダルが図鑑(z260)より手前のoverlay-z280で表示されること');
        assert.ok(advCommonCss.includes('box-sizing: border-box;'), '.adv-select に box-sizing: border-box が指定されていること');
        assert.ok(krCss.includes('.kr-fuda-cols') && krCss.includes('flex-direction: row-reverse'), '3列右→左配列CSSが存在すること');
        assert.ok(krCss.includes('grid-template-rows: repeat(5, minmax(0, 1fr))') && krCss.includes('.kr-fuda-cols.is-6row'), '5段/6段天揃えグリッドCSSが存在すること');
        assert.ok(krCss.includes('.kr-pd-hero') && krCss.includes('.kr-fuda-card.is-preview'), '図鑑3列プレビューCSSが存在すること');

        // 3. プレイ中取り札DOM描画（漢字設定 prefs.kana=false でも取り札は歴史的仮名遣いひらがな3列固定）
        const origSpeech = globalThis.window.speechSynthesis;
        const origUtt = globalThis.SpeechSynthesisUtterance;
        globalThis.SpeechSynthesisUtterance = class MockU { constructor(t) { this.text = t; } };
        globalThis.window.speechSynthesis = { cancel() {}, speak() {} };
        try {
            makeEl('kr-setup-overlay').classList.add('hidden');
            makeEl('kr-screen').classList.add('hidden');
            makeEl('kr-zukan-overlay').classList.add('hidden');
            const krGrid = makeEl('kr-cards-grid');
            krGrid.children = [];
            makeEl('kr-timer-fill');
            makeEl('kr-timer-sec');
            makeEl('kr-yomi-kami');
            makeEl('kr-yomi-shimo');

            stateMod.gameState.tutorialSeen = stateMod.normalizeTutorialSeenState({ karuta: { slides: true, tour: true } });
            stateMod.gameState.karuta = stateMod.getDefaultKarutaState();
            stateMod.gameState.karuta.prefs.kana = false; // 読み札のみ漢字設定

            await karutaEngineMod.KarutaEngine.startMatch();
            assert.equal(krGrid.children.length, 9);
            const firstCardHtml = krGrid.children[0].innerHTML;
            assert.ok(firstCardHtml.includes('kr-fuda-cols'), '取り札が3列コンテナで描画されていること');
            assert.ok(firstCardHtml.includes('data-col="0"') && firstCardHtml.includes('data-col="1"') && firstCardHtml.includes('data-col="2"'), '3列(右・中・左)のカラム要素が出力されていること');
            assert.equal(firstCardHtml.includes('kr-fuda-corner'), false, '左上記号が出力されていないこと');
            // 取り札内の全文字がひらがなであること（漢字まじり設定でも取り札はひらがな固定）
            const extractedChars = [...firstCardHtml.matchAll(/<span class="kr-fuda-char">([^<]+)<\/span>/g)].map(m => m[1]).join('');
            assert.ok(/^[ぁ-ん]+$/.test(extractedChars) && extractedChars.length >= 14, `取り札が歴史的仮名遣いひらがなのみで構成されていること (${extractedChars})`);

            // 4. 図鑑詳細モーダル（案2）に3列プレビュー（No.21の6段クラス含む）が描画されること
            const pdOverlay = makeEl('kr-poem-detail-overlay');
            pdOverlay.classList.add('hidden');
            const pdPreview = makeEl('kr-pd-torifuda-preview');
            const poem21 = karutaDefsMod.KARUTA_POEMS.find(x => x.id === 21);
            karutaEngineMod.KarutaEngine.openPoemDetail(poem21);
            assert.equal(pdOverlay.classList.contains('hidden'), false);
            assert.ok(pdPreview.className.includes('kr-fuda-orange') && pdPreview.className.includes('is-preview'));
            assert.ok(pdPreview.innerHTML.includes('kr-fuda-cols is-6row'), 'No.21(16文字)の図鑑プレビューに6段クラス(is-6row)が付与されること');
            assert.ok(pdPreview.innerHTML.includes('data-col="2"'));
        } finally {
            karutaEngineMod.KarutaEngine.exitPlay(false);
            globalThis.window.speechSynthesis = origSpeech;
            globalThis.SpeechSynthesisUtterance = origUtt;
        }
    });
});







