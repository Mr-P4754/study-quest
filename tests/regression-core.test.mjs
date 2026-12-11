// ============================================================================
// tests/regression-core.test.mjs
// ローカル実行: node --test tests/*.test.mjs
// Ver 12.2.1 監査修正23要件 ＋ Ver 12.3.0 新機能（ローカルQR・デイリー7/9・SW遅延キャッシュ）回帰テスト
// ============================================================================

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { installDomMock, makeEl, resetDomMock } from './helpers/dom-mock.mjs';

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
