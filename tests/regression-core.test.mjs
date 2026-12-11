// ============================================================================
// tests/regression-core.test.mjs
// ローカル実行: node --test tests/*.test.mjs
// Ver 12.2.1 監査修正23要件 ＋ Ver 12.3.0 新機能（ローカルQR・デイリー7/9・SW遅延キャッシュ）回帰テスト
// ============================================================================

import { describe, it, beforeEach } from 'node:test';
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
const qrEncoderMod = await import(modUrl('js/lib/qr-encoder.js'));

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

    it('[REQ-C07] getCharaBaseValue / getCharaStats / calcTbMaxHp が転生キャラの customValue を反映すること', () => {
        const master = { id: '10', value: 1.5, rarity: 'UR', type: 'ATK' };
        assert.equal(utilsMod.getCharaBaseValue(master, { isEvolved: false, reincarnationCount: 1, customValue: 2.5 }), 2.5);
        assert.equal(specialMod.calcTbMaxHp({ value: 1.5, level: 1, isEvolved: false, reincarnationCount: 1, customValue: 2.5 }, false), 2500);

        stateMod.rawData.characters = [master];
        stateMod.gameState.charaInventory = { '10': { level: 1, count: 1, isEvolved: false, reincarnationCount: 1, customValue: 2.5 } };
        stateMod.gameState.equippedParty = ['10', null, null];
        stateMod.gameState.unlockedSlots = 1;
        stateMod.gameState.itemLevels = {};
        const stats = battleMod.getCharaStats();
        assert.ok(Math.abs(stats.atk - (2.5 + stateMod.LV_BONUS_RATE)) < 1e-9);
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

    it('[REQ-AUTH01..05] 認証v2・引き継ぎQRパース・旧GAS後方互換PIN・CloudSyncQueueクールダウン＆競合検知', async () => {
        // 1. initUserId が 32文字以上の authSecret を自動発行し、createSavePayload に v2 項目が含まれること
        stateMod.initUserId();
        const secret = stateMod.getAuthSecret();
        assert.ok(typeof secret === 'string' && secret.length >= 32, 'authSecret が自動生成されること');
        stateMod.setSaveRevision(7);
        stateMod.gameState.charaInventory = { '1': { level: 1, count: 1, exp: 0 } };
        const payload = apiMod.createSavePayload();
        assert.equal(payload.protocolVersion, 2);
        assert.equal(payload.authSecret, secret);
        assert.equal(payload.baseRevision, 7);

        // 2. 引き継ぎQRフォーマット (sq_xfer:1:<userId>:<authSecret>) 検証
        const parsed = apiMod.parseTransferQrPayload(`sq_xfer:1:u123456:${secret}`);
        assert.deepEqual(parsed, { userId: 'u123456', authSecret: secret });
        assert.equal(apiMod.parseTransferQrPayload('https://example.com/?tb_pass=abc'), null);
        assert.equal(apiMod.parseTransferQrPayload('sq_xfer:1:u123:short'), null);
        assert.equal(apiMod.parseTransferQrPayload(''), null);

        // 3. 引き継ぎQRをローカルQR生成 -> jsQR復号の往復検証
        const xferStr = `sq_xfer:1:${stateMod.runtimeState.currentUserId}:${secret}`;
        const qrMatrix = qrEncoderMod.encodeQrMatrix(xferStr, { ecc: 'M' });
        const decoded = decodeMatrixWithJsQR(qrMatrix);
        assert.ok(decoded && decoded.data === xferStr, 'IDカード用引き継ぎQRが同梱jsQRで完全復号できること');

        // 4. 旧GAS環境で setTransferPinApi を呼んだ際、エラークラッシュせず UNSUPPORTED_BACKEND を返すこと
        const origFetch = globalThis.fetch;
        try {
            globalThis.fetch = async () => new Response(JSON.stringify({ status: 'error', message: '無効なアクション' }), { status: 200 });
            const legacyPinRes = await apiMod.setTransferPinApi('１２３４');
            assert.equal(legacyPinRes.status, 'error');
            assert.equal(legacyPinRes.errorCode, 'UNSUPPORTED_BACKEND');

            const badFmt = await apiMod.setTransferPinApi('12');
            assert.equal(badFmt.errorCode, 'INVALID_PIN_FORMAT');

            // 5. CloudSyncQueue クールダウン抑制 ＆ 409 REVISION_CONFLICT 検知（リトライ停止）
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

            // 409 REVISION_CONFLICT 時は status='conflict' に遷移しリトライを予約しないこと
            globalThis.fetch = async () => new Response(JSON.stringify({
                status: 'conflict',
                errorCode: 'REVISION_CONFLICT',
                serverRevision: 12,
                message: 'conflict'
            }), { status: 409 });
            queue.requestSync({ immediate: true });
            await new Promise(r => setTimeout(r, 20));
            assert.equal(queue.status, 'conflict');
            assert.equal(queue.retryTimer, null);
        } finally {
            globalThis.fetch = origFetch;
        }
    });

    it('[REQ-BE03] Cloudflare Workers + D1 API (認証・楽観ロック・PIN総当たりロック・3端末LRU・移行SQL)', async () => {
        // インメモリ D1 モック（workers/save-api/src/index.js の全SQL文をサポート）
        const usersTable = new Map();
        const rateLimitsTable = new Map();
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
                                if (q.startsWith('SELECT fail_count, locked_until FROM pin_rate_limits WHERE user_id = ?')) {
                                    return rateLimitsTable.get(args[0]) || null;
                                }
                                return null;
                            },
                            async run() {
                                if (q.startsWith('INSERT INTO users')) {
                                    const [user_id, auth_hashes, data_json, created_at, updated_at] = args;
                                    usersTable.set(user_id, {
                                        user_id,
                                        auth_hashes,
                                        pin_salt: null,
                                        pin_hash: null,
                                        revision: 1,
                                        data_json,
                                        prev_data_json: null,
                                        created_at,
                                        updated_at
                                    });
                                    return { meta: { changes: 1 } };
                                }
                                if (q.includes('SET auth_hashes = ?, revision = ?, prev_data_json = data_json, data_json = ?, updated_at = ? WHERE user_id = ? AND revision = ?')) {
                                    const [auth_hashes, revision, data_json, updated_at, user_id, expectedRev] = args;
                                    const row = usersTable.get(user_id);
                                    if (!row || row.revision !== expectedRev) return { meta: { changes: 0 } };
                                    row.prev_data_json = row.data_json;
                                    row.auth_hashes = auth_hashes;
                                    row.revision = revision;
                                    row.data_json = data_json;
                                    row.updated_at = updated_at;
                                    return { meta: { changes: 1 } };
                                }
                                if (q.includes('SET auth_hashes = ?, pin_salt = ?, pin_hash = ?, updated_at = ? WHERE user_id = ?')) {
                                    const [auth_hashes, pin_salt, pin_hash, updated_at, user_id] = args;
                                    const row = usersTable.get(user_id);
                                    if (!row) return { meta: { changes: 0 } };
                                    row.auth_hashes = auth_hashes;
                                    row.pin_salt = pin_salt;
                                    row.pin_hash = pin_hash;
                                    row.updated_at = updated_at;
                                    return { meta: { changes: 1 } };
                                }
                                if (q.includes('SET auth_hashes = ?, updated_at = ? WHERE user_id = ?')) {
                                    const [auth_hashes, updated_at, user_id] = args;
                                    const row = usersTable.get(user_id);
                                    if (!row) return { meta: { changes: 0 } };
                                    row.auth_hashes = auth_hashes;
                                    row.updated_at = updated_at;
                                    return { meta: { changes: 1 } };
                                }
                                if (q.startsWith('INSERT INTO pin_rate_limits')) {
                                    const [user_id, fail_count, locked_until, updated_at] = args;
                                    rateLimitsTable.set(user_id, { user_id, fail_count, locked_until, updated_at });
                                    return { meta: { changes: 1 } };
                                }
                                if (q.startsWith('DELETE FROM pin_rate_limits')) {
                                    rateLimitsTable.delete(args[0]);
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

        // 1. ヘルスチェック
        const healthRes = await workerSaveApi.fetch(new Request('https://sq-save.workers.dev/health'), env);
        assert.equal(healthRes.status, 200);
        const healthJson = await healthRes.json();
        assert.equal(healthJson.backend, 'cloudflare-d1');

        const dev1Secret = 'device1_secret_token_0123456789abcdef';
        const dev2Secret = 'device2_secret_token_fedcba9876543210';
        const attackerSecret = 'attacker_secret_token_9999999999999999';
        const makeSaveData = (xp) => ({
            xp,
            charaInventory: { '1': { level: 3, count: 2, exp: 100 } },
            heldItemPityCount: 5
        });

        // 2. 新規保存 -> revision 1
        const r1 = await post({ action: 'save', userId: 'u_test01', authSecret: dev1Secret, baseRevision: 0, data: makeSaveData(1000) });
        assert.equal(r1.status, 200);
        assert.equal(r1.json.revision, 1);

        // 3. 別人トークンによる上書き -> 403 AUTH_FAILED
        const rAtk = await post({ action: 'save', userId: 'u_test01', authSecret: attackerSecret, baseRevision: 1, data: makeSaveData(2000) });
        assert.equal(rAtk.status, 403);
        assert.equal(rAtk.json.errorCode, 'AUTH_FAILED');

        // 4. 異常XP増加 (+50,000,000) -> 400 SANITY_REJECTED
        const rCheat = await post({ action: 'save', userId: 'u_test01', authSecret: dev1Secret, baseRevision: 1, data: makeSaveData(50001000) });
        assert.equal(rCheat.status, 400);
        assert.equal(rCheat.json.errorCode, 'SANITY_REJECTED');

        // 5. 正常更新 -> revision 2 & prev_data_json に前世代保全
        const r2 = await post({ action: 'save', userId: 'u_test01', authSecret: dev1Secret, baseRevision: 1, data: makeSaveData(3500) });
        assert.equal(r2.status, 200);
        assert.equal(r2.json.revision, 2);
        assert.equal(JSON.parse(usersTable.get('u_test01').prev_data_json).xp, 1000);

        // 6. 古い baseRevision=1 での上書き -> 409 REVISION_CONFLICT
        const rConflict = await post({ action: 'save', userId: 'u_test01', authSecret: dev1Secret, baseRevision: 1, data: makeSaveData(1200) });
        assert.equal(rConflict.status, 409);
        assert.equal(rConflict.json.errorCode, 'REVISION_CONFLICT');
        assert.equal(rConflict.json.serverRevision, 2);

        // 7. あいことばPIN設定 -> PIN未指定ロード拒否 -> 5回誤入力で429ロック -> ロック解除後PIN成功で端末2紐づけ
        const rPinSet = await post({ action: 'setPin', userId: 'u_test01', authSecret: dev1Secret, pin: '4829' });
        assert.equal(rPinSet.status, 200);
        assert.equal(rPinSet.json.hasPin, true);

        const rNoPin = await post({ action: 'load', userId: 'u_test01' });
        assert.equal(rNoPin.status, 403);
        assert.equal(rNoPin.json.errorCode, 'PIN_REQUIRED');

        for (let i = 1; i <= 4; i++) {
            const bad = await post({ action: 'load', userId: 'u_test01', pin: '0000' });
            assert.equal(bad.status, 403);
            assert.equal(bad.json.errorCode, 'INVALID_PIN');
        }
        const fifth = await post({ action: 'load', userId: 'u_test01', pin: '0000' });
        assert.equal(fifth.status, 429);
        assert.equal(fifth.json.errorCode, 'RATE_LIMITED');

        // ロック中(locked_until > now)は正しいPINでも429拒否されること
        const lockedRightPin = await post({ action: 'load', userId: 'u_test01', pin: '4829', clientAuthSecret: dev2Secret });
        assert.equal(lockedRightPin.status, 429);

        // ロック解除後、正しいPINで端末2が紐づき、端末2からも保存可能になること
        rateLimitsTable.delete('u_test01');
        const rPinOk = await post({ action: 'load', userId: 'u_test01', pin: '4829', clientAuthSecret: dev2Secret });
        assert.equal(rPinOk.status, 200);
        assert.equal(rPinOk.json.boundNewDevice, true);
        assert.equal(rPinOk.json.data.xp, 3500);

        const rDev2Save = await post({ action: 'save', userId: 'u_test01', authSecret: dev2Secret, baseRevision: 2, data: makeSaveData(4000) });
        assert.equal(rDev2Save.status, 200);
        assert.equal(rDev2Save.json.revision, 3);

        // 8. 旧GAS移行ユーザー（auth_hashes=null）の初回グレースフル・バインド検証
        usersTable.set('u_legacy01', {
            user_id: 'u_legacy01',
            auth_hashes: null,
            pin_salt: null,
            pin_hash: null,
            revision: 1,
            data_json: JSON.stringify(makeSaveData(500)),
            prev_data_json: null,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z'
        });
        const rLegacySave = await post({ action: 'save', userId: 'u_legacy01', authSecret: dev1Secret, baseRevision: 0, data: makeSaveData(900) });
        assert.equal(rLegacySave.status, 200);
        assert.equal(rLegacySave.json.migrated, true);
        assert.equal(rLegacySave.json.revision, 2);

        // 9. D1移行SQL生成スクリプトのべき等性＆シングルクォートエスケープ検証
        const sql = buildD1MigrationSql([
            { userId: 'u_mig1', data: { xp: 100, note: "O'Brien" }, revision: 3 }
        ]);
        assert.ok(sql.includes('INSERT INTO users'));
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


