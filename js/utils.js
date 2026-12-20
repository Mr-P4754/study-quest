// ==========================================
// js/utils.js (計算ロジック・チャート描画・音響制御)
// ==========================================

import {
    RARITY_ORDER,
    CHARA_BASE_VALUE_CAP,
    EVO_VALUE_BONUS_PER_STEP,
    REINC_BONUS_TIERS,
    runtimeState,
    rogueData,
    rawData,
    playData
} from './state.js?v=13.4.2';

export const getRarityIndex = (r) => RARITY_ORDER.indexOf(r);

/**
 * キャラクターの表示名を取得する（進化・転生装飾対応）
 * @param {Object} char キャラクターマスターデータ
 * @param {Object} inv ユーザーのキャラクター所持データ
 * @param {boolean} isHtml HTMLタグ付きで装飾を付与するかどうか（falseの場合はプレーンテキスト）
 * @returns {string} キャラクター表示名
 */
export function getDisplayName(char, inv, isHtml = true) {
    if (!char) return "";
    if (!inv) return char.name || "";
    let name = char.name || "";
    const currentR = inv.currentRarity || char.rarity;
    if (typeof getRarityIndex === 'function' && getRarityIndex(currentR) > getRarityIndex(char.rarity)) {
        name += isHtml ? '<span class="name-deco-evo">✨️</span>' : '✨️';
    }
    if (inv.reincarnationCount && inv.reincarnationCount > 0) {
        name += isHtml ? '<span class="name-deco-reborn">🪽</span>' : '🪽';
    }
    return name;
}

/**
 * 転生回数に応じた逓減ボーナス量を算出する
 * （1〜3回目: +0.15/回、4〜8回目: +0.05/回、9回目〜: +0.02/回）
 * @param {number} reincCount 転生回数
 * @returns {number}
 */
export function calcReincarnationBonus(reincCount) {
    const count = Math.max(0, Math.floor(Number(reincCount) || 0));
    let bonus = 0;
    for (let i = 1; i <= count; i++) {
        const tier = REINC_BONUS_TIERS.find(t => i <= t.maxCount);
        bonus += tier ? tier.step : 0.02;
    }
    return Math.round(bonus * 10000) / 10000;
}

/**
 * キャラクターの基礎補正値を取得する
 * Ver 13.2.2: 進化(+0.25/段階)・転生(逓減カーブ)を既存セーブデータ非破壊で算出し、上限 CHARA_BASE_VALUE_CAP (x3.00) を適用
 * @param {Object|null} charMaster キャラクターマスターデータ
 * @param {Object|null} inv ユーザーのキャラクター所持データ
 * @param {number} [fallback=1.0] マスター未設定時のデフォルト値
 * @returns {number}
 */
export function getCharaBaseValue(charMaster, inv, fallback = 1.0) {
    const rawMasterVal = Number(charMaster?.value);
    const masterVal = Number.isFinite(rawMasterVal) && rawMasterVal > 0 ? rawMasterVal : fallback;

    if (!inv) {
        return Math.min(CHARA_BASE_VALUE_CAP, Math.round(masterVal * 10000) / 10000);
    }

    // スタディエル等の特殊育成キャラは専用の customValue を上限付きで採用
    const isStudyel = Boolean(
        charMaster?.isStudyel ||
        inv.isStudyel ||
        String(charMaster?.id || '').startsWith('studyel_')
    );
    if (isStudyel) {
        const stVal = Number(inv.customValue);
        const eff = Number.isFinite(stVal) && stVal > 0 ? stVal : masterVal;
        return Math.min(CHARA_BASE_VALUE_CAP, Math.round(eff * 10000) / 10000);
    }

    const baseRarityIdx = Math.max(0, getRarityIndex(charMaster?.rarity || 'N'));
    const curRarityIdx = Math.max(baseRarityIdx, getRarityIndex(inv.currentRarity || charMaster?.rarity || 'N'));
    const rawEvoSteps = Math.max(0, curRarityIdx - baseRarityIdx);
    const evoSteps = (rawEvoSteps === 0 && inv.isEvolved) ? 1 : rawEvoSteps;
    const reincCount = Math.max(0, Math.floor(Number(inv.reincarnationCount) || 0));

    if (evoSteps === 0 && reincCount === 0) {
        return Math.min(CHARA_BASE_VALUE_CAP, Math.round(masterVal * 10000) / 10000);
    }

    const rawVal = masterVal + (evoSteps * EVO_VALUE_BONUS_PER_STEP) + calcReincarnationBonus(reincCount);
    return Math.min(CHARA_BASE_VALUE_CAP, Math.round(rawVal * 10000) / 10000);
}

/**
 * 属性スキル文字列・配列を個別の標準属性配列に分解・正規化する
 * 例: "TIME,ATK" -> ["TIME", "ATK"]
 * 例: ["TIME,EXP", "ATK"] -> ["ALL"] (ATK/TIME/EXP 3種すべて揃った場合は ALL に統合)
 * @param {string|string[]} rawInput
 * @param {boolean} [collapseAll=true] 3属性すべて揃っている場合に ['ALL'] に統合するか
 * @returns {string[]}
 */
export function parseSkillTypes(rawInput, collapseAll = true) {
    const tokens = [];
    const pushTokens = (val) => {
        if (!val) return;
        if (Array.isArray(val)) {
            val.forEach(pushTokens);
            return;
        }
        String(val)
            .split(/[,、・/\s]+/)
            .map(s => s.trim())
            .filter(Boolean)
            .forEach(part => {
                const upper = part.toUpperCase();
                let norm = 'ATK';
                if (upper.includes('ALL')) norm = 'ALL';
                else if (upper.includes('TIME') || upper.includes('水')) norm = 'TIME';
                else if (upper.includes('EXP') || upper.includes('雷')) norm = 'EXP';
                else if (upper.includes('ATK') || upper.includes('FIRE') || upper.includes('炎')) norm = 'ATK';
                else norm = upper;
                if (!tokens.includes(norm)) tokens.push(norm);
            });
    };

    pushTokens(rawInput);
    if (tokens.length === 0) tokens.push('ATK');

    if (collapseAll) {
        if (tokens.includes('ALL') || (tokens.includes('ATK') && tokens.includes('TIME') && tokens.includes('EXP'))) {
            return ['ALL'];
        }
    }
    return tokens;
}

/**
 * キャラクターの現在有効な属性スキル配列を取得する
 * （所持データ inv.skills とマスター char.type の両方を統合し、全属性習得時は ['ALL'] を返す）
 * @param {Object} char キャラクターマスターデータ
 * @param {Object} [inv] ユーザーのキャラクター所持データ
 * @returns {string[]}
 */
export function resolveCharaSkills(char, inv = null) {
    const masterType = char ? (char.type || char['タイプ'] || 'ATK') : 'ATK';
    const hasInvSkills = inv && Array.isArray(inv.skills) && inv.skills.length > 0;
    return parseSkillTypes(hasInvSkills ? [inv.skills, masterType] : masterType, true);
}

/**
 * キャラクターの属性表示用テキストを取得する（例: "TIME・ATK" / "ALL"）
 * @param {Object} char キャラクターマスターデータ
 * @param {Object} [inv] ユーザーのキャラクター所持データ
 * @param {string} [separator='・'] 複数属性の区切り文字
 * @returns {string}
 */
export function formatCharaSkillsLabel(char, inv = null, separator = '・') {
    return resolveCharaSkills(char, inv).join(separator);
}

export const ALL_GRADES = [
    '小1', '小2', '小3', '小4', '小5', '小6',
    '中1', '中2', '中3',
    '高1', '高2', '高3'
];

/**
 * 2つの学年表記が一致するかを判定（全角・半角・「○年」表記ゆれを吸収）
 * 例: '中1' と '中１' -> true, '小4' と '4年' -> true
 */
export function isGradeMatch(g1, g2) {
    if (!g1 || !g2) return false;
    const norm = (s) => String(s).trim()
        .replace('小学校', '小').replace('中学校', '中').replace('高等学校', '高').replace('高校', '高')
        .replace(/[０-９]/g, (m) => String.fromCharCode(m.charCodeAt(0) - 0xFEE0))
        .replace(/^(\d+)年$/, '小$1');
    return norm(g1) === norm(g2);
}

export function getGradeMultiplier(gradeStr) {
    const g = String(gradeStr || '');
    if (isGradeMatch(g, '高3')) return 2.20;
    if (isGradeMatch(g, '高2')) return 2.10;
    if (isGradeMatch(g, '高1')) return 2.00;
    if (isGradeMatch(g, '中3')) return 1.90;
    if (isGradeMatch(g, '中2')) return 1.80;
    if (isGradeMatch(g, '中1')) return 1.70;
    if (isGradeMatch(g, '小6')) return 1.60;
    if (isGradeMatch(g, '小5')) return 1.50;
    if (isGradeMatch(g, '小4')) return 1.40;
    if (isGradeMatch(g, '小3')) return 1.30;
    if (isGradeMatch(g, '小2')) return 1.10;
    return 1.00; // 小1 or 学年不明
}

export function generateCalcQuestion(type) {
    const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    let a, b, q = '', answer = 0;
    const actualType = type === 'random' ? ['addition','subtraction','multiplication','division','division_remainder'][Math.floor(Math.random() * 5)] : type;
    if (actualType === 'addition') {
        a = rand(0, 9); b = rand(0, 9); answer = a + b; q = `${a} + ${b} = ?`;
    } else if (actualType === 'subtraction') {
        a = rand(10, 19); b = rand(0, 9); answer = a - b; q = `${a} - ${b} = ?`;
    } else if (actualType === 'multiplication') {
        a = rand(1, 9); b = rand(1, 9); answer = a * b; q = `${a} × ${b} = ?`;
    } else if (actualType === 'division') {
        b = rand(1, 9); answer = rand(1, 9); a = b * answer; q = `${a} ÷ ${b} = ?`;
    } else if (actualType === 'division_remainder') {
        b = rand(1, 9); const quotient = rand(0, 9); const remainder = rand(0, b - 1); a = b * quotient + remainder; answer = quotient; q = `${a} ÷ ${b} = ?  (余り${remainder})`;
    }
    return { q, answer, type: actualType };
}

export function drawRadarChart(labels, data) {
    const canvas = document.getElementById('radar-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    // 高DPIディスプレイ対応
    const dpr = window.devicePixelRatio || 1;
    const displayWidth = 260;
    const displayHeight = 260;
    if (canvas.width !== displayWidth * dpr || canvas.height !== displayHeight * dpr) {
        canvas.width = displayWidth * dpr;
        canvas.height = displayHeight * dpr;
        canvas.style.width = displayWidth + 'px';
        canvas.style.height = displayHeight + 'px';
    }
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, displayWidth, displayHeight);
    
    const cx = displayWidth / 2;
    const cy = displayHeight / 2;
    const radius = 72; // 外側ラベルの文字切れを防ぐための適正半径
    
    const count = labels ? labels.length : 0;
    const sides = Math.max(3, count);
    
    // 背景グリッド描画（5段階: 20%, 40%, 60%, 80%, 100%）
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 5; i++) {
        const r = radius * (i / 5);
        ctx.beginPath();
        for (let j = 0; j < sides; j++) {
            const angle = (Math.PI * 2 * j) / sides - Math.PI / 2;
            const x = cx + Math.cos(angle) * r;
            const y = cy + Math.sin(angle) * r;
            if (j === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
    }
    
    // 軸線およびラベル描画
    ctx.font = 'bold 11px "BIZ UDPGothic", sans-serif';
    for (let j = 0; j < sides; j++) {
        const angle = (Math.PI * 2 * j) / sides - Math.PI / 2;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(x, y);
        ctx.strokeStyle = '#cbd5e1';
        ctx.stroke();
        
        if (j < count) {
            const labelDist = radius + 18;
            const lx = cx + Math.cos(angle) * labelDist;
            const ly = cy + Math.sin(angle) * labelDist;
            
            const cos = Math.cos(angle);
            if (Math.abs(cos) < 0.25) {
                ctx.textAlign = 'center';
            } else if (cos > 0) {
                ctx.textAlign = 'left';
            } else {
                ctx.textAlign = 'right';
            }
            
            const sin = Math.sin(angle);
            if (Math.abs(sin) < 0.25) {
                ctx.textBaseline = 'middle';
            } else if (sin > 0) {
                ctx.textBaseline = 'top';
            } else {
                ctx.textBaseline = 'bottom';
            }
            
            ctx.fillStyle = '#2c3e50';
            ctx.fillText(labels[j], lx, ly);
        }
    }
    
    // データポリゴンの描画
    if (count >= 3 && data && data.length >= 3) {
        ctx.beginPath();
        for (let j = 0; j < count; j++) {
            const val = Math.min(100, Math.max(0, Number(data[j]) || 0));
            const r = radius * (val / 100);
            const angle = (Math.PI * 2 * j) / count - Math.PI / 2;
            const x = cx + Math.cos(angle) * r;
            const y = cy + Math.sin(angle) * r;
            if (j === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(142, 68, 173, 0.35)';
        ctx.fill();
        ctx.strokeStyle = '#8e44ad';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        
        // 頂点ドット描画
        for (let j = 0; j < count; j++) {
            const val = Math.min(100, Math.max(0, Number(data[j]) || 0));
            const r = radius * (val / 100);
            const angle = (Math.PI * 2 * j) / count - Math.PI / 2;
            const x = cx + Math.cos(angle) * r;
            const y = cy + Math.sin(angle) * r;
            
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#8e44ad';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }
    } else if (count > 0) {
        ctx.fillStyle = '#7f8c8d';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '12px "BIZ UDPGothic", sans-serif';
        ctx.fillText('※3教科以上プレイで', cx, cy - 8);
        ctx.fillText('チャートが描画されます', cx, cy + 10);
    } else {
        ctx.fillStyle = '#95a5a6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '12px "BIZ UDPGothic", sans-serif';
        ctx.fillText('データなし', cx, cy);
    }
    
    ctx.restore();
}

// ==========================================
// 音響管理 (Web Audio API & HTML5 Audio ハイブリッド)
// ==========================================
export const audioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext) ? new (window.AudioContext || window.webkitAudioContext)() : null;
let bgmOscillators = []; 
let bgmTimeout = null;
let currentBgmAudio = null;

export const BGM_MML = "T150 L8 O3 G G > C C D C E F G G A G F E D C < B > C4 R4";

// デフォルト音源マップ（Config未指定時またはオフライン時の標準音源）
const DEFAULT_BGM_MAP = {
    battleBgm: './bgm/おさかなシャトル.mp3',
    bossBgm: './bgm/おさかなシャトル.mp3',
    exploreBgm: './bgm/おさかなシャトル.mp3',
    teamBattleBgm: './bgm/おさかなシャトル.mp3'
};

/**
 * モードまたはカスタムURLから適切なBGM音源URLを解決する
 * （要件定義書 2.2 優先順位に準拠）
 * 1. 引数のカスタムURL/パス
 * 2. ボス個別の設定パス（playData.currentBoss.bgmUrl）
 * 3. 各ゲームモードに対応する rawData.config 内のパス
 * @param {string} [modeOrCustomUrl] 
 * @returns {string|null}
 */
export function resolveBgmUrl(modeOrCustomUrl) {
    const rawCfg = (rawData && rawData.config) ? rawData.config : {};

    // 1. 引数に直接渡されたカスタムURL / パス
    if (typeof modeOrCustomUrl === 'string' && modeOrCustomUrl.trim()) {
        const trimmed = modeOrCustomUrl.trim();
        // モード識別子（'explore', 'teamBattle', 'boss', 'battle'）以外のURL/パス文字列であれば最優先
        if (!['explore', 'teambattle', 'boss', 'battle'].includes(trimmed.toLowerCase())) {
            return trimmed;
        }
    }

    const mode = typeof modeOrCustomUrl === 'string' ? modeOrCustomUrl.trim().toLowerCase() : '';

    // 2. ボス個別の設定パス（playData.currentBoss.bgmUrl）
    // （引数が明示的な別モード指定でない場合に適用）
    if (!['explore', 'teambattle'].includes(mode) && playData && playData.currentBoss && playData.currentBoss.bgmUrl) {
        const bossBgm = String(playData.currentBoss.bgmUrl).trim();
        if (bossBgm) return bossBgm;
    }

    // 3. 各ゲームモードに対応する rawData.config 内のパス
    // 3-a. 探索クエスト
    if (mode === 'explore' || (typeof rogueData !== 'undefined' && rogueData && rogueData.active)) {
        return rawCfg.exploreBgm || DEFAULT_BGM_MAP.exploreBgm;
    }

    // 3-b. チームバトルクエスト
    const isTbActive = (typeof tbState !== 'undefined' && tbState && tbState.isActive) ||
                       (typeof window !== 'undefined' && window.tbState && window.tbState.isActive);
    if (mode === 'teambattle' || isTbActive) {
        return rawCfg.teamBattleBgm || DEFAULT_BGM_MAP.teamBattleBgm;
    }

    // 3-c. ボス戦（未設定時は通常曲へ自動フォールバック）
    if (mode === 'boss' || (playData && playData.currentBoss)) {
        return rawCfg.bossBgm || rawCfg.battleBgm || DEFAULT_BGM_MAP.bossBgm || DEFAULT_BGM_MAP.battleBgm;
    }

    // 3-d. 通常クエスト、サバイバルモード、計算クエスト時
    return rawCfg.battleBgm || DEFAULT_BGM_MAP.battleBgm;
}

/**
 * 音量ボタン（通常・チームバトル両対応）のUIを最新状態に更新
 */
export function updateMuteButtonsUI() {
    const btns = [document.getElementById('btn-mute'), document.getElementById('tb-btn-mute')];
    btns.forEach(btn => {
        if (!btn) return;
        if (runtimeState.isMuted) {
            btn.innerText = "🔇 音量: OFF";
            btn.style.background = "#95a5a6";
            btn.style.borderColor = "#7f8c8d";
        } else {
            btn.innerText = "🔊 音量: ON";
            btn.style.background = "#34495e";
            btn.style.borderColor = "#2c3e50";
        }
    });
}

export function toggleMute() { 
    runtimeState.isMuted = !runtimeState.isMuted;
    updateMuteButtonsUI();
    if(runtimeState.isMuted) { 
        stopBGM(); 
    } else { 
        playSE('hit');
        if (!runtimeState.bgmSuppressed) {
            playBGM();
        }
    } 
}

export function playSE(type) {
    if (runtimeState.isMuted || !audioCtx) return;
    if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(e => console.warn('AudioContext resume was blocked', e));
    }
    try {
        const now = audioCtx.currentTime;
        if (type === 'win') {
            [523.25, 659.25, 783.99, 1046.50].forEach((freq, i) => {
                const t = now + i * 0.1; const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); o.type = 'square'; o.frequency.value = freq; o.connect(g); g.connect(audioCtx.destination); g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.01, t + 0.1); o.start(t); o.stop(t + 0.1);
            });
            return;
        }
        if (type === 'special') {
            [587.33, 880.00, 1174.66].forEach((freq, i) => {
                const t = now + i * 0.06;
                const o = audioCtx.createOscillator();
                const g = audioCtx.createGain();
                o.type = 'triangle';
                o.frequency.setValueAtTime(freq, t);
                o.frequency.exponentialRampToValueAtTime(freq * 1.25, t + 0.14);
                o.connect(g);
                g.connect(audioCtx.destination);
                g.gain.setValueAtTime(0.18, t);
                g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
                o.start(t);
                o.stop(t + 0.16);
            });
            return;
        }
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        if (type === 'select') {
            osc.type = 'sine'; osc.frequency.setValueAtTime(740, now); osc.frequency.exponentialRampToValueAtTime(988, now + 0.06); gainNode.gain.setValueAtTime(0.12, now); gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.07); osc.start(now); osc.stop(now + 0.07);
        } else if (type === 'cancel') {
            osc.type = 'sine'; osc.frequency.setValueAtTime(440, now); osc.frequency.exponentialRampToValueAtTime(260, now + 0.09); gainNode.gain.setValueAtTime(0.12, now); gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.1); osc.start(now); osc.stop(now + 0.1);
        } else if (type === 'type_hit') {
            osc.type = 'triangle'; osc.frequency.setValueAtTime(1500, now); gainNode.gain.setValueAtTime(0.15, now); gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.08); osc.start(now); osc.stop(now + 0.08);
        } else if (type === 'type_miss') {
            osc.type = 'sawtooth'; osc.frequency.setValueAtTime(100, now); osc.frequency.linearRampToValueAtTime(50, now + 0.15); gainNode.gain.setValueAtTime(0.2, now); gainNode.gain.linearRampToValueAtTime(0.001, now + 0.15); osc.start(now); osc.stop(now + 0.15);
        } else if (type === 'hit') {
            osc.type = 'sine'; osc.frequency.setValueAtTime(880, now); osc.frequency.exponentialRampToValueAtTime(100, now + 0.1); gainNode.gain.setValueAtTime(0.3, now); gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1); osc.start(now); osc.stop(now + 0.1);
        } else if (type === 'miss') {
            osc.type = 'sawtooth'; osc.frequency.setValueAtTime(150, now); osc.frequency.linearRampToValueAtTime(100, now + 0.3); gainNode.gain.setValueAtTime(0.3, now); gainNode.gain.linearRampToValueAtTime(0.01, now + 0.3); osc.start(now); osc.stop(now + 0.3);
        } else if (type === 'lose') {
            osc.type = 'triangle'; osc.frequency.setValueAtTime(150, now); osc.frequency.linearRampToValueAtTime(50, now + 1.0); gainNode.gain.setValueAtTime(0.3, now); gainNode.gain.linearRampToValueAtTime(0.01, now + 1.0); osc.start(now); osc.stop(now + 1.0);
        } else if (type === 'count') {
            osc.type = 'triangle'; osc.frequency.setValueAtTime(440, now); gainNode.gain.setValueAtTime(0.1, now); gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1); osc.start(now); osc.stop(now + 0.1);
        } else if (type === 'start') {
            osc.type = 'square'; osc.frequency.setValueAtTime(880, now); osc.frequency.exponentialRampToValueAtTime(1760, now + 0.3); gainNode.gain.setValueAtTime(0.1, now); gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3); osc.start(now); osc.stop(now + 0.3);
        }
    } catch(e) {}
}

/**
 * ハイブリッドBGM再生（HTML5 Audio優先、失敗時または未設定時はWeb Audio MMLへフォールバック）
 * @param {string} [modeOrCustomUrl] モード名（'battle'|'boss'|'explore'|'teamBattle'）またはカスタムURL
 */
export function playBGM(modeOrCustomUrl) {
    if (runtimeState.isMuted || runtimeState.bgmSuppressed) {
        stopBGM();
        return;
    }

    // 直前のBGM（Audio / MML）を完全停止
    stopBGM();

    const targetUrl = resolveBgmUrl(modeOrCustomUrl);

    // 実音源URLが存在する場合、HTML5 Audioでの再生を試行
    if (targetUrl && typeof Audio !== 'undefined') {
        try {
            const audio = new Audio(targetUrl);
            audio.preload = 'auto';
            audio.loop = true;
            audio.volume = 0.35;
            currentBgmAudio = audio;

            let fallbackTriggered = false;
            const triggerFallback = (err) => {
                if (fallbackTriggered || currentBgmAudio !== audio || runtimeState.isMuted) return;
                fallbackTriggered = true;
                console.warn('[BGM] 実音源の再生に失敗したためMML電子音にフォールバックします:', targetUrl, err);
                try { audio.pause(); } catch(e) {}
                currentBgmAudio = null;
                playMmlFallback();
            };

            audio.onerror = (e) => triggerFallback(e);

            const playPromise = audio.play();
            if (playPromise !== undefined) {
                playPromise.catch((err) => {
                    triggerFallback(err);
                });
            }
            return;
        } catch (e) {
            console.warn('[BGM] Audio作成エラー、MMLフォールバック:', e);
            currentBgmAudio = null;
        }
    }

    // パス未設定またはAudio非対応時はMML電子音へ
    playMmlFallback();
}

/**
 * Web Audio API MMLフォールバック再生ヘルパー
 */
function playMmlFallback() {
    if (runtimeState.isMuted) return;
    if (audioCtx && audioCtx.state === 'suspended') { 
        audioCtx.resume().catch(e => console.warn('BGM resume blocked', e)); 
    }
    playMmlBGM();
}

/**
 * BGM停止（実音源AudioおよびMMLオシレーターを完全停止）
 */
export function stopBGM() { 
    // 1. HTML5 Audioの停止
    if (currentBgmAudio) {
        try {
            currentBgmAudio.pause();
            currentBgmAudio.currentTime = 0;
            currentBgmAudio.src = '';
            currentBgmAudio.load();
        } catch(e) {}
        currentBgmAudio = null;
    }

    // 2. MMLタイマーおよびオシレーターの停止
    if (bgmTimeout) {
        clearTimeout(bgmTimeout);
        bgmTimeout = null;
    }
    bgmOscillators.forEach(osc => { 
        try { osc.stop(); } catch(e){} 
    }); 
    bgmOscillators = []; 
}

export function playMmlBGM() {
    const mml = BGM_MML.replace(/\s+/g, '').toUpperCase();
    let index = 0;
    let nextTime = audioCtx.currentTime + 0.1;
    let octave = 4;
    let defaultLen = 4;
    let tempo = 120;

    const scheduleNote = () => {
        const isTbActive = (typeof tbState !== 'undefined' && tbState.isActive) ||
                           (typeof window !== 'undefined' && window.tbState && window.tbState.isActive);
        const canPlay = runtimeState.isGameActive || (typeof rogueData !== 'undefined' && rogueData.active) || isTbActive;
        if (!canPlay) return;
        try {
            while (nextTime < audioCtx.currentTime + 2.0 && index < mml.length) {
                let char = mml[index++];
                if (char === 'T') {
                    let num = parseInt(mml.slice(index)); if (!isNaN(num)) { tempo = num; index += String(num).length; }
                } else if (char === 'L') {
                    let num = parseInt(mml.slice(index)); if (!isNaN(num)) { defaultLen = num; index += String(num).length; }
                } else if (char === 'O') {
                    let num = parseInt(mml.slice(index)); if (!isNaN(num)) { octave = num; index += String(num).length; }
                } else if (char === '>') {
                    octave++;
                } else if (char === '<') {
                    octave--;
                } else if (char === 'R') {
                    let len = defaultLen; let num = parseInt(mml.slice(index)); if (!isNaN(num)) { len = num; index += String(num).length; }
                    nextTime += (60 / tempo) * (4 / len);
                } else if ("CDEFGAB".includes(char)) {
                    let note = char;
                    if (mml[index] === '#' || mml[index] === '+') { note += '#'; index++; }
                    else if (mml[index] === '-') { note += '-'; index++; }
                    let len = defaultLen;
                    let num = parseInt(mml.slice(index));
                    if (!isNaN(num)) { len = num; index += String(num).length; }
                    
                    const notes = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
                    let keyIndex = notes.indexOf(note.replace('-', ''));
                    if (keyIndex === -1) keyIndex = 0;
                    
                    const freq = 440 * Math.pow(2, (octave - 4) + (keyIndex - 9) / 12);
                    const osc = audioCtx.createOscillator();
                    const gain = audioCtx.createGain();
                    osc.type = 'square';
                    osc.frequency.value = freq;
                    osc.connect(gain);
                    gain.connect(audioCtx.destination);
                    
                    const duration = (60 / tempo) * (4 / len);
                    osc.start(nextTime);
                    osc.stop(nextTime + duration - 0.05);
                    gain.gain.setValueAtTime(0.05, nextTime);
                    gain.gain.linearRampToValueAtTime(0.02, nextTime + duration - 0.05);
                    gain.gain.setValueAtTime(0, nextTime + duration);
                    bgmOscillators.push(osc);
                    nextTime += duration;
                }
            }
        } catch(e) {}
        if (index >= mml.length) index = 0; 
        if (canPlay && !runtimeState.isMuted) bgmTimeout = setTimeout(scheduleNote, 500);
    };
    scheduleNote();
}

/**
 * 画像URLとして有効な形式（HTTP(S) / data:image / 相対パス）かを判定する
 * @param {string} url
 * @returns {boolean}
 */
export function isValidImgUrl(url) {
    if (!url || typeof url !== 'string') return false;
    const trimmed = url.trim();
    return trimmed.startsWith('http://')
        || trimmed.startsWith('https://')
        || trimmed.startsWith('data:image')
        || trimmed.startsWith('./')
        || trimmed.startsWith('../')
        || trimmed.startsWith('/');
}

/**
 * Google Drive の共有URL・閲覧URLを直接表示可能な lh3.googleusercontent.com/d/<ID> 形式へ正規化する
 * Google Drive 以外のURLや相対パス・data:image 等はそのまま返す。
 * @param {string} url
 * @returns {string}
 */
export function convertDriveUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed) return '';
    if (!trimmed.startsWith('http')) return trimmed;
    if (trimmed.includes('lh3.googleusercontent.com')) return trimmed;
    if (trimmed.includes('drive.google.com')) {
        let id = '';
        const match1 = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
        if (match1) {
            id = match1[1];
        } else {
            const match2 = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
            if (match2) id = match2[1];
        }
        if (id) return `https://lh3.googleusercontent.com/d/${id}`;
    }
    return trimmed;
}

/**
 * 問題オブジェクトが有効な問題画像URLを保持しているかを判定する
 * @param {Object|null|undefined} question
 * @returns {boolean}
 */
export function hasQuestionImage(question) {
    if (!question || typeof question !== 'object') return false;
    const raw = question.imageUrl || question.image || question['画像URL'] || '';
    return isValidImgUrl(raw);
}

/**
 * Google Drive (lh3.googleusercontent.com/d/<ID>) の画像URLを用途別に最適化する
 * - 'full': アニメーション維持＋WebP軽量化 (=s0-rw-lo-l75)
 * - 'quiz': 問題画像オーバーレイ表示用・長辺640px高品質WebP (=s640-rw-lo-l85)
 * - 'thumb': 160px縮小＋1フレーム目静止画WebP (=s160-k-rw-lo-l80)
 * - 'raw': パラメータなしの元URL（フォールバック用）
 * Google Drive 以外のURL（data:image や外部CDN・相対パス等）はそのまま返す。
 *
 * @param {string} url 画像URL
 * @param {'full'|'quiz'|'thumb'|'raw'} [variant='full'] 出力バリアント
 * @returns {string}
 */
export function getOptimizedImgUrl(url, variant = 'full') {
    if (!isValidImgUrl(url)) return '';
    const trimmed = url.trim();
    const driveMatch = trimmed.match(/^(https:\/\/lh3\.googleusercontent\.com\/d\/[a-zA-Z0-9_-]+)(?:=[^?#]*)?$/);
    if (!driveMatch) return trimmed;
    const base = driveMatch[1];
    if (variant === 'raw') return base;
    if (variant === 'quiz') return `${base}=s640-rw-lo-l85`;
    if (variant === 'thumb') return `${base}=s160-k-rw-lo-l80`;
    return `${base}=s0-rw-lo-l75`;
}

/**
 * 既存の <img> DOM 要素に対して最適化URL・referrerPolicy・元URLフォールバックを安全に適用する
 *
 * @param {HTMLImageElement|null} imgEl 対象 <img> 要素
 * @param {string} url 画像URL
 * @param {'full'|'thumb'|'raw'} [variant='full'] 出力バリアント
 * @returns {boolean} 有効なURLを設定できた場合は true
 */
export function applySafeImgSrc(imgEl, url, variant = 'full') {
    if (!imgEl) return false;
    imgEl.referrerPolicy = 'no-referrer';
    imgEl.decoding = 'async';
    delete imgEl.dataset.rawRetried;

    if (!isValidImgUrl(url)) {
        imgEl.onerror = null;
        imgEl.removeAttribute('src');
        return false;
    }

    const primaryUrl = getOptimizedImgUrl(url, variant);
    const rawUrl = getOptimizedImgUrl(url, 'raw');

    imgEl.onerror = () => {
        if (primaryUrl !== rawUrl && !imgEl.dataset.rawRetried) {
            imgEl.dataset.rawRetried = '1';
            imgEl.src = rawUrl;
            return;
        }
        imgEl.onerror = null;
    };
    imgEl.src = primaryUrl;
    return true;
}

/**
 * 安全な <img> HTML タグを生成（referrerpolicy="no-referrer"・最適化URL・元URL再試行・onerror絵文字フォールバック完備）
 * Google Drive等のCDNがRefererヘッダーによるアクセス過多（HTTP 429/403）でブロックするのを物理遮断し、
 * アニメーションGIFのWebP軽量化（full）および一覧用静止画サムネイル化（thumb）を用途別に自動適用する。
 *
 * @param {string} url 画像URL
 * @param {string} [altEmoji='👾'] 読み込み失敗時またはURL未指定時の代替絵文字
 * @param {string} [className=''] class属性
 * @param {string} [style=''] style属性
 * @param {{ variant?: 'full'|'thumb'|'raw', eager?: boolean }} [options={}] 描画オプション
 * @returns {string} HTML文字列
 */
export function renderSafeImg(url, altEmoji = '👾', className = '', style = '', options = {}) {
    if (!isValidImgUrl(url)) {
        const spanStyle = style ? `${style}; display:inline-flex; align-items:center; justify-content:center;` : 'display:inline-flex; align-items:center; justify-content:center;';
        return `<span class="${className}" style="${spanStyle}">${altEmoji}</span>`;
    }
    const variant = options.variant || 'full';
    const primaryUrl = getOptimizedImgUrl(url, variant);
    const rawUrl = getOptimizedImgUrl(url, 'raw');
    const safePrimaryAttr = primaryUrl.replace(/"/g, '&quot;');
    const classAttr = className ? ` class="${className}"` : '';
    const styleAttr = style ? ` style="${style}"` : '';
    const loadingAttr = options.eager ? ' loading="eager"' : ' loading="lazy"';
    const safeAlt = (altEmoji || '👾').replace(/'/g, "\\'");
    const safeClass = className.replace(/'/g, "\\'");
    const safeStyle = (style ? `${style}; display:inline-flex; align-items:center; justify-content:center;` : 'display:inline-flex; align-items:center; justify-content:center;').replace(/'/g, "\\'");
    const retryJs = (primaryUrl !== rawUrl)
        ? `if(!this.dataset.rawRetried){this.dataset.rawRetried='1';this.src='${rawUrl.replace(/'/g, "\\'")}';return;} `
        : '';
    const fallbackJs = `${retryJs}this.onerror=null; const s=document.createElement('span'); s.textContent='${safeAlt}'; ${safeClass ? `s.className='${safeClass}';` : ''} s.style.cssText='${safeStyle}'; this.replaceWith(s);`;
    return `<img src="${safePrimaryAttr}" referrerpolicy="no-referrer"${loadingAttr} decoding="async"${classAttr}${styleAttr} onerror="${fallbackJs}">`;
}


