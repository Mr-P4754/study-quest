// ==========================================
// js/quiz-adapter.js
// 新規5アドベンチャーモード共通：クイズ抽出・解答記録・キャラ/属性ヘルパー
// ==========================================

import {
    gameState,
    rawData,
    LV_BONUS_RATE,
    RARITY_ORDER,
    saveGame
} from './state.js?v=12.2.0';

import {
    ALL_GRADES,
    isGradeMatch,
    getGradeMultiplier,
    generateCalcQuestion,
    resolveCharaSkills,
    getDisplayName,
    isValidImgUrl,
    renderSafeImg,
    getOptimizedImgUrl,
    hasQuestionImage
} from './utils.js?v=12.2.0';

import { addFarmExp } from './farm-engine.js?v=12.2.0';
import { getStudyelSvgDataUri } from './studyel-engine.js?v=12.2.0';
import { updateMissionProgress, checkTitles } from './gacha-shop.js?v=12.2.0';

export const ADVENTURE_RARITY_COST = {
    N: 2,
    R: 3,
    SR: 4,
    SSR: 5,
    UR: 6
};

export const ADVENTURE_RARITY_MULT = {
    N: 1.0,
    R: 1.15,
    SR: 1.35,
    SSR: 1.60,
    UR: 1.90
};

/**
 * 解答速度を3段階に正規化
 * @param {number} timeLeft
 * @param {number} maxTime
 * @returns {{ rank: 'FAST'|'NORMAL'|'SLOW', factor: number, ratio: number }}
 */
export function calcSpeedRank(timeLeft, maxTime) {
    const safeMax = Math.max(0.1, Number(maxTime) || 10);
    const ratio = Math.max(0, Math.min(1, (Number(timeLeft) || 0) / safeMax));
    if (ratio >= 0.70) return { rank: 'FAST', factor: 1.5, ratio };
    if (ratio >= 0.35) return { rank: 'NORMAL', factor: 1.0, ratio };
    return { rank: 'SLOW', factor: 0.7, ratio };
}

/**
 * 計算問題から4択問題オブジェクトを生成（問題数不足時・計算フォールバック用）
 */
export function buildCalcFallbackQuestions(count = 20, grade = '小3') {
    const list = [];
    for (let i = 0; i < count; i++) {
        const c = generateCalcQuestion('random');
        const ans = Number(c.answer);
        const set = new Set([ans]);
        let guard = 0;
        while (set.size < 4 && guard < 40) {
            guard++;
            const delta = (Math.floor(Math.random() * 9) + 1) * (Math.random() < 0.5 ? 1 : -1);
            const candidate = Math.max(0, ans + delta);
            set.add(candidate);
        }
        while (set.size < 4) set.add(set.size + ans + 1);
        const choices = Array.from(set).map(String).sort(() => Math.random() - 0.5);
        list.push({
            id: `calc_fb_${i}_${Date.now()}`,
            grade: grade || '小3',
            subject: '算数',
            unit: '計算トレーニング',
            q: c.q,
            choices,
            a: String(ans)
        });
    }
    return list;
}

/**
 * 指定条件に一致する4択問題プールをロードしてシャッフル返却
 * ※アドベンチャー5モードはアクション性を優先し、既定で画像付き問題を除外（allowImageQuestions = false）
 */
export async function loadQuestionPool({ grade = '小3', subject = 'ALL', unit = 'ALL', includeCalc = true, allowImageQuestions = false } = {}) {
    const targetGrade = grade || '小3';
    if (typeof window !== 'undefined' && typeof window.ensureGradeLoaded === 'function') {
        try {
            await window.ensureGradeLoaded(targetGrade);
        } catch (e) {
            console.warn('[QuizAdapter] 学年データ読み込み警告:', e);
        }
    }

    const isAllowedQuestion = (q) => {
        if (!q || !Array.isArray(q.choices) || q.choices.length < 2) return false;
        if (q.subject === 'タイピング' || q.unit === 'タイピング') return false;
        if (!allowImageQuestions && hasQuestionImage(q)) return false;
        return true;
    };

    let list = (rawData.questions || []).filter(q => {
        if (!isAllowedQuestion(q)) return false;
        if (!isGradeMatch(q.grade, targetGrade)) return false;
        if (subject && subject !== 'ALL' && String(q.subject) !== String(subject)) return false;
        if (unit && unit !== 'ALL' && String(q.unit) !== String(unit)) return false;
        return true;
    });

    // 単元絞り込みで0件なら同学年全体へ緩和
    if (list.length === 0 && (subject !== 'ALL' || unit !== 'ALL')) {
        list = (rawData.questions || []).filter(q =>
            isAllowedQuestion(q) &&
            isGradeMatch(q.grade, targetGrade)
        );
    }

    // それでも0件なら全読み込み済み問題、または計算4択へフォールバック
    if (list.length === 0) {
        const anyLoaded = (rawData.questions || []).filter(isAllowedQuestion);
        if (anyLoaded.length > 0) {
            list = anyLoaded;
        } else if (includeCalc) {
            list = buildCalcFallbackQuestions(24, targetGrade);
        }
    }

    const shuffled = [...list].sort(() => Math.random() - 0.5);
    return {
        questions: shuffled,
        index: 0,
        grade: targetGrade,
        subject,
        unit
    };
}

/**
 * 重複出題を抑止しつつ次の問題を取り出す
 */
export function pickNextQuestion(poolState, notifyStudyel = true) {
    if (!poolState || !Array.isArray(poolState.questions) || poolState.questions.length === 0) {
        const fb = buildCalcFallbackQuestions(10, poolState?.grade || '小3');
        if (poolState) {
            poolState.questions = fb;
            poolState.index = 0;
        } else {
            return fb[0];
        }
    }
    if (poolState.index >= poolState.questions.length) {
        poolState.questions = [...poolState.questions].sort(() => Math.random() - 0.5);
        poolState.index = 0;
    }
    const q = poolState.questions[poolState.index++];
    if (notifyStudyel && typeof window !== 'undefined' && typeof window.StudyelEngine?.onQuestionStart === 'function') {
        window.StudyelEngine.onQuestionStart(q);
    }
    return q;
}

/**
 * クイズ解答結果を全既存システム（成績・リベンジ・スタディエル・ファーム・タイクーンBC・ミッション）へ一括記録
 */
export function recordAnswerResult({ question, isCorrect, timeLeft = 5, maxTime = 10, combo = 0, hooks = {} } = {}) {
    const h = Object.assign({
        revenge: true,
        studyel: true,
        farm: true,
        tycoonBc: true,
        missions: true
    }, hooks);

    const speed = calcSpeedRank(timeLeft, maxTime);

    // 1. 教科別正答率
    if (question && question.subject) {
        const subj = String(question.subject);
        if (!gameState.subjectStats) gameState.subjectStats = {};
        if (!gameState.subjectStats[subj]) gameState.subjectStats[subj] = { correct: 0, total: 0 };
        gameState.subjectStats[subj].total++;
        if (isCorrect) gameState.subjectStats[subj].correct++;
    }

    // 2. 誤答時リベンジリスト登録
    if (!isCorrect && h.revenge && question && question.id && !String(question.id).startsWith('calc_fb_')) {
        if (!Array.isArray(gameState.revengeList)) gameState.revengeList = [];
        if (!gameState.revengeList.includes(question.id)) {
            gameState.revengeList.push(question.id);
        }
    }

    // 3. スタディエル育成通知
    if (h.studyel && question && typeof window !== 'undefined' && typeof window.StudyelEngine?.onAnswer === 'function') {
        window.StudyelEngine.onAnswer(isCorrect, question);
    }

    let tycoonBcGained = 0;

    if (isCorrect) {
        // 4. キャラファームEXP分配
        if (h.farm && question) {
            addFarmExp(question);
        }

        // 5. タイクーンBC学習連動貯蔵（Phase 3以降有効）
        if (h.tycoonBc && typeof window !== 'undefined' && typeof window.addTycoonQuizBc === 'function') {
            tycoonBcGained = window.addTycoonQuizBc(question, speed) || 0;
        }

        // 6. 累計統計・デイリーミッション更新
        if (!gameState.stats) gameState.stats = {};
        gameState.stats.totalCorrect = (gameState.stats.totalCorrect || 0) + 1;
        const nextCombo = combo + 1;
        gameState.stats.maxCombo = Math.max(gameState.stats.maxCombo || 0, nextCombo);

        if (h.missions && typeof updateMissionProgress === 'function') {
            updateMissionProgress('correct', 1);
            updateMissionProgress('maxCombo', nextCombo);
        }
    }

    const gradeStr = question?.grade || '小3';
    const gradeMultiplier = getGradeMultiplier(gradeStr);
    const studyelXpMult = (typeof window !== 'undefined' && typeof window.StudyelEngine?.getXpMultiplier === 'function')
        ? window.StudyelEngine.getXpMultiplier(question?.subject || '')
        : 1.0;

    return {
        speed,
        gradeMultiplier,
        studyelXpMult,
        tycoonBcGained
    };
}

/**
 * プレイ完了時の共通統計・ミッション・称号・セーブ＆クラウド同期処理
 */
export function finalizeAdventurePlay({ earnedXp = 0, isWin = false, redPages = 0, bluePages = 0 } = {}) {
    const xpAdd = Math.max(0, Math.floor(Number(earnedXp) || 0));
    if (xpAdd > 0) gameState.xp = (Number(gameState.xp) || 0) + xpAdd;
    if (redPages > 0) gameState.inventory.redPages = (Number(gameState.inventory.redPages) || 0) + redPages;
    if (bluePages > 0) gameState.inventory.bluePages = (Number(gameState.inventory.bluePages) || 0) + bluePages;

    if (!gameState.stats) gameState.stats = {};
    gameState.stats.totalPlay = (gameState.stats.totalPlay || 0) + 1;
    if (isWin) gameState.stats.totalKill = (gameState.stats.totalKill || 0) + 1;

    if (typeof updateMissionProgress === 'function') {
        updateMissionProgress('play', 1);
        if (isWin) updateMissionProgress('kill', 1);
    }

    saveGame();
    if (typeof window !== 'undefined') {
        if (window.cloudSync && typeof window.cloudSync.requestSync === 'function') {
            window.cloudSync.requestSync();
        }
        if (typeof window.updateTitleInfo === 'function') window.updateTitleInfo();
        if (typeof window.updateAllXpDisplays === 'function') window.updateAllXpDisplays();
        if (typeof window.updateMissionBadge === 'function') window.updateMissionBadge();
        if (typeof window.updateCategoryBadges === 'function') window.updateCategoryBadges();
        if (window.OnboardingEngine && typeof window.OnboardingEngine.notifyAction === 'function') {
            window.OnboardingEngine.notifyAction('play1');
        }
    }
    if (typeof checkTitles === 'function') checkTitles();
}

/**
 * 学年セレクトボックスを初期化
 * - マイ学年（gameState.onboarding.myGrade）が登録済みなら自動初期選択
 * - 未登録時は Ver 11.5.1 方針どおり未選択「選択してください」を維持
 */
export function populateGradeSelect(selectEl, preferredGrade = '', placeholderText = '選択してください') {
    if (!selectEl) return '';
    const myGrade = (gameState.onboarding && typeof gameState.onboarding.myGrade === 'string')
        ? gameState.onboarding.myGrade.trim()
        : '';
    const target = preferredGrade ? String(preferredGrade).trim() : myGrade;
    selectEl.innerHTML = '';

    const placeholderOpt = document.createElement('option');
    placeholderOpt.value = '';
    placeholderOpt.textContent = placeholderText;
    if (!target) placeholderOpt.selected = true;
    selectEl.appendChild(placeholderOpt);

    let matched = false;
    ALL_GRADES.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g;
        opt.textContent = g;
        if (target && isGradeMatch(g, target)) {
            opt.selected = true;
            matched = true;
        }
        selectEl.appendChild(opt);
    });
    if (!matched) selectEl.value = '';
    return selectEl.value || '';
}

/**
 * 指定学年の教科セレクトボックスを初期化（オンデマンド読込込み・学年未選択時は案内表示）
 * ※アドベンチャー5モードは既定で画像問題を除外（allowImageQuestions = false）
 */
export async function populateSubjectSelect(grade, selectEl, includeAll = true, options = {}) {
    if (!selectEl) return;
    const allowImageQuestions = Boolean(options && options.allowImageQuestions);
    if (!grade) {
        selectEl.innerHTML = '';
        const waitOpt = document.createElement('option');
        waitOpt.value = 'ALL';
        waitOpt.textContent = 'さきに学年を選んでね';
        selectEl.appendChild(waitOpt);
        return;
    }
    if (typeof window !== 'undefined' && typeof window.ensureGradeLoaded === 'function') {
        await window.ensureGradeLoaded(grade);
    }
    const qs = (rawData.questions || []).filter(q =>
        q && isGradeMatch(q.grade, grade) && q.choices && q.choices.length >= 2 &&
        q.subject !== 'タイピング' && q.unit !== 'タイピング' &&
        (allowImageQuestions || !hasQuestionImage(q))
    );
    const subjects = Array.from(new Set(qs.map(q => q.subject).filter(Boolean)));
    selectEl.innerHTML = '';
    if (includeAll) {
        const allOpt = document.createElement('option');
        allOpt.value = 'ALL';
        allOpt.textContent = '全教科（おまかせ）';
        selectEl.appendChild(allOpt);
    }
    subjects.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s;
        opt.textContent = s;
        selectEl.appendChild(opt);
    });
    if (selectEl.options.length === 0) {
        const fb = document.createElement('option');
        fb.value = 'ALL';
        fb.textContent = '計算・おまかせ';
        selectEl.appendChild(fb);
    }
}

/**
 * 指定学年・教科の単元セレクトボックスを初期化（学年未選択時は案内表示）
 * ※アドベンチャー5モードは既定で画像問題を除外（allowImageQuestions = false）
 */
export function populateUnitSelect(grade, subject, selectEl, includeAll = true, options = {}) {
    if (!selectEl) return;
    const allowImageQuestions = Boolean(options && options.allowImageQuestions);
    if (!grade) {
        selectEl.innerHTML = '';
        const waitOpt = document.createElement('option');
        waitOpt.value = 'ALL';
        waitOpt.textContent = 'さきに学年を選んでね';
        selectEl.appendChild(waitOpt);
        return;
    }
    const qs = (rawData.questions || []).filter(q =>
        q && isGradeMatch(q.grade, grade) && q.choices && q.choices.length >= 2 &&
        q.subject !== 'タイピング' && q.unit !== 'タイピング' &&
        (allowImageQuestions || !hasQuestionImage(q)) &&
        (subject === 'ALL' || String(q.subject) === String(subject))
    );
    const units = Array.from(new Set(qs.map(q => q.unit).filter(Boolean)));
    selectEl.innerHTML = '';
    if (includeAll) {
        const allOpt = document.createElement('option');
        allOpt.value = 'ALL';
        allOpt.textContent = '全単元（ランダム）';
        selectEl.appendChild(allOpt);
    }
    units.forEach(u => {
        const opt = document.createElement('option');
        opt.value = u;
        opt.textContent = u;
        selectEl.appendChild(opt);
    });
}

// ==========================================
// キャラクター・属性・ショップ補正 共通ヘルパー
// ==========================================

export function getCharaMaster(charId) {
    if (!charId) return null;
    const idStr = String(charId);
    const found = (rawData.characters || []).find(c => String(c.id) === idStr);
    if (found) return found;
    if (idStr === '1') {
        return { id: '1', name: 'えんぴつ君', rarity: 'N', type: 'ATK', value: 1.05, imageUrl: '' };
    }
    return null;
}

export function getCharaInv(charId) {
    if (!charId || !gameState.charaInventory) return null;
    return gameState.charaInventory[String(charId)] || null;
}

export function getCharaRarity(charId, masterOverride = null) {
    const inv = getCharaInv(charId);
    const master = masterOverride || getCharaMaster(charId);
    return inv?.currentRarity || master?.rarity || 'N';
}

export function getCharaCost(charId) {
    return ADVENTURE_RARITY_COST[getCharaRarity(charId)] || 2;
}

export function getCharaSkillsList(charId, masterOverride = null) {
    const master = masterOverride || getCharaMaster(charId);
    const inv = getCharaInv(charId);
    if (!master) return ['ATK'];
    return resolveCharaSkills(master, inv);
}

/**
 * キャラの代表主属性を1つ返す（ALL > ATK > TIME > EXP）
 */
export function getCharaPrimaryAttr(charId, masterOverride = null) {
    const skills = getCharaSkillsList(charId, masterOverride);
    if (skills.includes('ALL') || skills.length >= 3) return 'ALL';
    if (skills.includes('ATK')) return 'ATK';
    if (skills.includes('TIME')) return 'TIME';
    if (skills.includes('EXP')) return 'EXP';
    return 'ATK';
}

export function getAttrEmoji(attr) {
    if (attr === 'ATK') return '🔥';
    if (attr === 'TIME') return '💧';
    if (attr === 'EXP') return '⚡';
    return '✨';
}

export function getAttrNameJa(attr) {
    if (attr === 'ATK') return '炎(ATK)';
    if (attr === 'TIME') return '水(TIME)';
    if (attr === 'EXP') return '雷(EXP)';
    return '万能(ALL)';
}

/**
 * キャラの総合パワー係数 P = (baseVal + lv * 0.01) * rarityMult
 */
export function getEffectiveCharaPower(charId) {
    const master = getCharaMaster(charId);
    const inv = getCharaInv(charId) || { level: 1, count: 1 };
    const lv = Math.max(1, Number(inv.level) || 1);
    const rarity = inv.currentRarity || master?.rarity || 'N';
    const baseVal = (inv.isEvolved && inv.customValue) ? Number(inv.customValue) : Number(master?.value || 1.05);
    const rarityMult = ADVENTURE_RARITY_MULT[rarity] || 1.0;
    return (baseVal + lv * LV_BONUS_RATE) * rarityMult;
}

export function getCharaHeldItemData(charId) {
    const inv = getCharaInv(charId);
    if (!inv || !inv.heldItem || !Array.isArray(rawData.heldItems)) return null;
    return rawData.heldItems.find(it => String(it.id) === String(inv.heldItem)) || null;
}

/**
 * 属性相性判定（炎(ATK) ＞ 水(TIME) ＞ 雷(EXP) ＞ 炎(ATK)、ALLは1.25保証）
 */
export function getAttrAffinity(atkSkillsInput, defSkillsInput) {
    const atkSkills = Array.isArray(atkSkillsInput) ? atkSkillsInput : [atkSkillsInput || 'ATK'];
    const defSkills = Array.isArray(defSkillsInput) ? defSkillsInput : [defSkillsInput || 'ATK'];
    const beats = { ATK: 'TIME', TIME: 'EXP', EXP: 'ATK' };

    if (atkSkills.includes('ALL')) {
        return { mult: 1.25, bonusFlat: 15, status: 'adv', label: '万能 ×1.25' };
    }
    if (defSkills.includes('ALL')) {
        return { mult: 1.0, bonusFlat: 0, status: 'neutral', label: '等倍' };
    }

    let hasAdv = false;
    let hasDis = false;
    for (const a of atkSkills) {
        for (const d of defSkills) {
            if (beats[a] === d) hasAdv = true;
            if (beats[d] === a) hasDis = true;
        }
    }
    if (hasAdv && !hasDis) return { mult: 1.5, bonusFlat: 30, status: 'adv', label: '弱点 ×1.5' };
    if (hasDis && !hasAdv) return { mult: 0.65, bonusFlat: 0, status: 'dis', label: '不利 ×0.65' };
    return { mult: 1.0, bonusFlat: 0, status: 'neutral', label: '等倍' };
}

/**
 * ショップ常時装備アイテムの合計ボーナスを取得
 */
export function getShopPermBonus() {
    const bonus = { atk: 0, time: 0, exp: 0 };
    if (gameState.itemLevels && Array.isArray(rawData.shopItems)) {
        Object.keys(gameState.itemLevels).forEach(itemId => {
            const item = rawData.shopItems.find(i => String(i.id) === String(itemId));
            const lv = Number(gameState.itemLevels[itemId]) || 0;
            if (item && lv > 0) {
                const v = Number(item.value) * lv;
                if (item.type === 'ATK') bonus.atk += v;
                if (item.type === 'TIME') bonus.time += v;
                if (item.type === 'EXP') bonus.exp += v;
            }
        });
    }
    return bonus;
}

/**
 * 所持キャラクターをレア度・レベル順で一覧取得
 */
export function getOwnedCharaEntries() {
    const invMap = gameState.charaInventory || {};
    const entries = [];
    Object.keys(invMap).forEach(id => {
        const inv = invMap[id];
        if (!inv || (Number(inv.level) || 0) < 1) return;
        const master = getCharaMaster(id);
        if (!master) return;
        const rarity = inv.currentRarity || master.rarity || 'N';
        entries.push({
            id: String(id),
            master,
            inv,
            rarity,
            rarityRank: RARITY_ORDER.indexOf(rarity),
            level: Math.max(1, Number(inv.level) || 1),
            cost: ADVENTURE_RARITY_COST[rarity] || 2,
            skills: resolveCharaSkills(master, inv),
            primaryAttr: getCharaPrimaryAttr(id, master),
            displayName: getDisplayName(master, inv, false),
            power: getEffectiveCharaPower(id)
        });
    });
    entries.sort((a, b) => {
        if (b.rarityRank !== a.rarityRank) return b.rarityRank - a.rarityRank;
        if (b.level !== a.level) return b.level - a.level;
        return Number(a.id) - Number(b.id);
    });
    return entries;
}

/**
 * キャラクターのサムネイルHTMLを安全に生成（スタディエルSVG・WebP最適化対応）
 */
export function renderCharaVisualHtml(charMaster, sizePx = 48, extraClass = '') {
    if (!charMaster) {
        return `<div class="${extraClass}" style="width:${sizePx}px;height:${sizePx}px;display:inline-flex;align-items:center;justify-content:center;font-size:${Math.floor(sizePx * 0.55)}px;">✏️</div>`;
    }
    if (charMaster.isStudyel || String(charMaster.id).startsWith('studyel_')) {
        const parts = String(charMaster.id).split('_');
        const formKey = parts[1] || 'general';
        const svgUri = getStudyelSvgDataUri(4, formKey, true);
        return `<img src="${svgUri}" alt="${charMaster.name || 'スタディエル'}" class="${extraClass}" style="width:${sizePx}px;height:${sizePx}px;object-fit:contain;border-radius:8px;">`;
    }
    const imgUrl = charMaster.imageUrl || charMaster.image || '';
    const emoji = getAttrEmoji(getCharaPrimaryAttr(charMaster.id, charMaster));
    if (isValidImgUrl(imgUrl)) {
        return renderSafeImg(
            imgUrl,
            emoji,
            extraClass,
            `width:${sizePx}px;height:${sizePx}px;object-fit:cover;border-radius:8px;`,
            { variant: 'thumb' }
        );
    }
    return `<div class="${extraClass}" style="width:${sizePx}px;height:${sizePx}px;display:inline-flex;align-items:center;justify-content:center;font-size:${Math.floor(sizePx * 0.55)}px;background:rgba(255,255,255,0.12);border-radius:8px;">${charMaster.icon || emoji}</div>`;
}

/**
 * Canvas描画用にキャラクターImageオブジェクトをキャッシュ読み込み
 */
const _canvasImgCache = new Map();
export function loadCharaCanvasImage(charMaster) {
    if (!charMaster) return Promise.resolve(null);
    const key = String(charMaster.id || charMaster.name || '');
    if (_canvasImgCache.has(key)) return Promise.resolve(_canvasImgCache.get(key));

    let srcUrl = '';
    if (charMaster.isStudyel || String(charMaster.id).startsWith('studyel_')) {
        const parts = String(charMaster.id).split('_');
        srcUrl = getStudyelSvgDataUri(4, parts[1] || 'general', true);
    } else if (isValidImgUrl(charMaster.imageUrl || charMaster.image || '')) {
        srcUrl = getOptimizedImgUrl(charMaster.imageUrl || charMaster.image, 'thumb');
    }
    if (!srcUrl) {
        _canvasImgCache.set(key, null);
        return Promise.resolve(null);
    }

    return new Promise((resolve) => {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        const timer = setTimeout(() => resolve(null), 3000);
        img.onload = () => {
            clearTimeout(timer);
            _canvasImgCache.set(key, img);
            resolve(img);
        };
        img.onerror = () => {
            clearTimeout(timer);
            _canvasImgCache.set(key, null);
            resolve(null);
        };
        img.src = srcUrl;
    });
}

/**
 * 小学生にも読みやすい数値フォーマット（12,500 / 15.2万 / 1.25億）
 */
export function formatJaNumber(n) {
    const val = Math.floor(Number(n) || 0);
    if (val >= 100000000) return `${(val / 100000000).toFixed(2)}億`;
    if (val >= 100000) return `${(val / 10000).toFixed(1)}万`;
    return val.toLocaleString('ja-JP');
}
