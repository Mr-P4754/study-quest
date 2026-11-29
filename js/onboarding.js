// ============================================================================
// js/onboarding.js (Ver 12.0.0)
// 初見プレイヤー向けオンボーディング統合エンジン
// - 初回1タップ「マイ学年（myGrade）」登録（Ver 11.5.1 学年未選択方針と両立）
// - 「はじめての3ステップ」ガイド＆報酬（Step1: +2万 / Step2: +3万+📕×2 / Step3: +4万 → 合計+9万XP）
// - Step3全達成後に初回ログインボーナス（+30,000 EXP）解禁
// - 案A（ソフト誘導）バッジ＆ステップ連動ハイライト
// - リザルト画面（#result-overlay）の「次の一手」動的アクション生成
// - 通常クエスト「⚡ おまかせ単元ですぐ出発！」機能
// ============================================================================

import {
    rawData,
    gameState,
    playData,
    saveGame,
    getDefaultOnboardingState,
    normalizeOnboardingState
} from './state.js?v=12.0.1';

import { playSE, isGradeMatch } from './utils.js?v=12.0.1';

const ELEMENTARY_GRADES = ['小1', '小2', '小3', '小4', '小5', '小6'];
const UPPER_GRADES = ['中1', '中2', '中3', '高1', '高2', '高3'];
const ALL_VALID_GRADES = [...ELEMENTARY_GRADES, ...UPPER_GRADES];

export const ONBOARDING_STEP_REWARDS = {
    play1: {
        stepNum: 1,
        title: 'Step 1 たっせい！',
        subtitle: 'はじめてのクエストにチャレンジしたよ！',
        xp: 20000,
        redPages: 0,
        badgeText: '+20,000 XP',
        nextLabel: '💎 つぎへ：ガチャでなかまをゲット！',
        nextAction: 'gacha'
    },
    gacha1: {
        stepNum: 2,
        title: 'Step 2 たっせい！',
        subtitle: 'あたらしいなかま（もちもの）をゲットしたよ！',
        xp: 30000,
        redPages: 2,
        badgeText: '+30,000 XP ＋ 📕×2',
        nextLabel: '🏡 つぎへ：図鑑でそうび or ファームにあずける！',
        nextAction: 'nurture'
    },
    nurture1: {
        stepNum: 3,
        title: 'Step 3 たっせい！',
        subtitle: 'キャラをそうび・いくせいしたよ！',
        xp: 40000,
        redPages: 0,
        badgeText: '+40,000 XP',
        nextLabel: '✨ タイトル画面へ',
        nextAction: 'title'
    }
};

let _domMounted = false;
let _pendingCelebrationKey = null;

function ensureOnboardingState() {
    const normalized = normalizeOnboardingState(gameState.onboarding);
    if (!gameState.onboarding || typeof gameState.onboarding !== 'object') {
        gameState.onboarding = normalized;
    } else {
        Object.assign(gameState.onboarding, normalized);
    }
    return gameState.onboarding;
}

export function isOnboardingActive() {
    const ob = ensureOnboardingState();
    return !ob.completed;
}

/**
 * 1日目初回（オンボーディング未完了）の間はログインボーナスを保留し、
 * Step 1〜3（合計+90,000 XP）達成後にログインボーナス(+30,000 EXP)を解禁する
 */
export function shouldDeferLoginBonus() {
    return isOnboardingActive();
}

export function getMyGrade() {
    const ob = ensureOnboardingState();
    return ob.myGrade || '';
}

export function setMyGrade(grade) {
    const ob = ensureOnboardingState();
    const cleaned = ALL_VALID_GRADES.includes(grade) ? grade : '';
    ob.myGrade = cleaned;
    ob.gradePrompted = true;
    saveGame();

    if (cleaned && typeof window !== 'undefined' && typeof window.ensureGradeLoaded === 'function') {
        window.ensureGradeLoaded(cleaned).catch(() => {});
    }
    if (typeof window !== 'undefined' && window.cloudSync && typeof window.cloudSync.requestSync === 'function') {
        window.cloudSync.requestSync();
    }
    updateOnboardingUI();
}

function getCompletedCount(ob) {
    return (ob.steps.play1 ? 1 : 0) + (ob.steps.gacha1 ? 1 : 0) + (ob.steps.nurture1 ? 1 : 0);
}

function getCurrentFocusStep(ob) {
    if (!ob.steps.play1) return 'play1';
    if (!ob.steps.gacha1) return 'gacha1';
    if (!ob.steps.nurture1) return 'nurture1';
    return null;
}

function mountOnboardingDom() {
    if (_domMounted) return;
    _domMounted = true;

    // 1. タイトル画面の「はじめての3ステップ」カード＆一時閉鎖時の極小再表示チップ（6ボタン構成の上部に配置）
    const titleScreen = document.getElementById('title-screen');
    const menuContainer = titleScreen?.querySelector('.title-menu-container');
    if (titleScreen && menuContainer) {
        if (!document.getElementById('onboarding-title-card')) {
            const card = document.createElement('div');
            card.id = 'onboarding-title-card';
            card.className = 'ob-title-card hidden';
            titleScreen.insertBefore(card, menuContainer);
        }
        if (!document.getElementById('onboarding-reopen-chip')) {
            const chip = document.createElement('button');
            chip.id = 'onboarding-reopen-chip';
            chip.type = 'button';
            chip.className = 'ob-reopen-chip hidden';
            chip.addEventListener('click', () => {
                playSE('select');
                reopenOnboardingCard();
            });
            titleScreen.insertBefore(chip, menuContainer);
        }
    }

    // 2. 初回＆いつでも変更できる「マイ学年」選択モーダル (#ob-grade-overlay)
    if (!document.getElementById('ob-grade-overlay')) {
        const gradeEl = document.createElement('div');
        gradeEl.id = 'ob-grade-overlay';
        gradeEl.className = 'overlay overlay-z360 hidden';
        gradeEl.innerHTML = `
            <div class="modal modal-w420 ob-modal-card">
                <div class="ob-welcome-hero">🎒</div>
                <h2 id="ob-grade-title" class="m-0 text-blue">ようこそ！STUDY QUEST へ！</h2>
                <p id="ob-grade-sub" class="ob-welcome-sub">まず <b>きみの学年</b> を1タップでえらぼう！<br>どのモードでも すぐ問題をはじめられるよ。</p>
                <div class="ob-grade-grid" id="ob-elem-grade-grid">
                    ${ELEMENTARY_GRADES.map(g => `<button type="button" class="ob-grade-btn" data-grade="${g}">${g}</button>`).join('')}
                </div>
                <details class="ob-grade-sub-details">
                    <summary>🏫 中学生・高校生はこちら（中1〜高3）</summary>
                    <div class="ob-grade-grid" id="ob-upper-grade-grid">
                        ${UPPER_GRADES.map(g => `<button type="button" class="ob-grade-btn" data-grade="${g}">${g}</button>`).join('')}
                    </div>
                </details>
                <div class="ob-btn-stack">
                    <button type="button" id="ob-grade-skip-btn" class="menu-btn btn-gray">あとでえらぶ（未設定にする）</button>
                </div>
            </div>
        `;
        document.body.appendChild(gradeEl);

        gradeEl.querySelectorAll('.ob-grade-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const chosen = btn.getAttribute('data-grade') || '';
                playSE('start');
                setMyGrade(chosen);
                closeMyGradeModal(true);
            });
        });
        document.getElementById('ob-grade-skip-btn')?.addEventListener('click', () => {
            playSE('select');
            const ob = ensureOnboardingState();
            ob.gradePrompted = true;
            if (gradeEl.dataset.mode === 'edit') {
                ob.myGrade = '';
            }
            saveGame();
            closeMyGradeModal(true);
            updateOnboardingUI();
        });
    }

    // 3. ステップ達成お祝い＆報酬モーダル (#ob-reward-overlay)
    if (!document.getElementById('ob-reward-overlay')) {
        const rewEl = document.createElement('div');
        rewEl.id = 'ob-reward-overlay';
        rewEl.className = 'overlay overlay-z850 hidden';
        rewEl.innerHTML = `
            <div class="modal modal-w420 ob-modal-card">
                <div id="ob-rew-hero" class="ob-welcome-hero">🎉</div>
                <h2 id="ob-rew-title" class="m-0 text-orange">Step たっせい！</h2>
                <p id="ob-rew-sub" class="ob-welcome-sub"></p>
                <div class="ob-reward-box">
                    <div style="font-size:0.78rem;font-weight:800;">🎁 たっせいボーナス</div>
                    <div id="ob-rew-amount" class="ob-reward-amount">+20,000 XP</div>
                    <div id="ob-rew-extra" class="ob-reward-sub"></div>
                </div>
                <div id="ob-rew-actions" class="ob-btn-stack"></div>
            </div>
        `;
        document.body.appendChild(rewEl);
    }
}

export function triggerCardEntrance() {
    const ob = ensureOnboardingState();
    if (ob.completed || ob.dismissed) return;
    const card = document.getElementById('onboarding-title-card');
    if (!card || card.classList.contains('hidden')) return;
    card.classList.remove('ob-card-entrance');
    // リフローさせて毎回自然にスライドイン
    void card.offsetWidth;
    card.classList.add('ob-card-entrance');
    const titleScreen = document.getElementById('title-screen');
    if (titleScreen && !titleScreen.classList.contains('hidden')) {
        try {
            titleScreen.scrollTop = 0;
        } catch (e) {}
    }
}

export function onLoginBonusClosed() {
    const ob = ensureOnboardingState();
    if (!ob.completed) {
        updateOnboardingUI();
        triggerCardEntrance();
    }
}

export function openMyGradeModal(isFirstBoot = false) {
    mountOnboardingDom();
    const ob = ensureOnboardingState();
    const overlay = document.getElementById('ob-grade-overlay');
    if (!overlay) return;

    // 初回起動時、万一ログインボーナスや他モーダルが先に開いている場合は重ねない
    if (isFirstBoot) {
        const loginVisible = !document.getElementById('login-bonus-overlay')?.classList.contains('hidden');
        if (loginVisible) return;
    }

    overlay.dataset.mode = isFirstBoot ? 'first' : 'edit';
    const title = document.getElementById('ob-grade-title');
    const sub = document.getElementById('ob-grade-sub');
    const skipBtn = document.getElementById('ob-grade-skip-btn');

    if (isFirstBoot) {
        if (title) title.textContent = 'ようこそ！STUDY QUEST へ！';
        if (sub) sub.innerHTML = 'まず <b>きみの学年</b> を1タップでえらぼう！<br>どのモードでも すぐ問題をはじめられるよ。';
        if (skipBtn) skipBtn.textContent = 'あとでえらぶ';
    } else {
        if (title) title.textContent = '🎒 マイ学年をえらぶ';
        if (sub) sub.innerHTML = 'ここでえらんだ学年が、すべてのクエストの初期値になるよ。<br>（出撃前にいつでも別の学年へ変更できます）';
        if (skipBtn) skipBtn.textContent = ob.myGrade ? '未設定にもどす（毎回えらぶ）' : '閉じる';
    }

    overlay.querySelectorAll('.ob-grade-btn').forEach(btn => {
        btn.classList.toggle('is-selected', btn.getAttribute('data-grade') === ob.myGrade);
    });

    if (typeof window !== 'undefined' && typeof window.closeAllCategoryModals === 'function' && !isFirstBoot) {
        window.closeAllCategoryModals();
    }
    overlay.classList.remove('hidden');
}

export function closeMyGradeModal(markPrompted = true) {
    const overlay = document.getElementById('ob-grade-overlay');
    const wasFirst = overlay?.dataset.mode === 'first';
    if (overlay) overlay.classList.add('hidden');
    if (markPrompted) {
        const ob = ensureOnboardingState();
        if (!ob.gradePrompted) {
            ob.gradePrompted = true;
            saveGame();
        }
    }
    if (wasFirst) {
        updateOnboardingUI();
        triggerCardEntrance();
    }
}

function updateTypingDeviceHint() {
    const isTouch = typeof window !== 'undefined' && (
        window.matchMedia?.('(pointer: coarse)')?.matches ||
        ('ontouchstart' in window && navigator.maxTouchPoints > 0 && window.innerWidth <= 900)
    );
    const pcTag = document.getElementById('ob-typing-pc-tag');
    const pcDesc = document.getElementById('ob-typing-pc-desc');
    if (pcTag) {
        pcTag.textContent = isTouch ? '🖥️ PC専用（スマホ不可）' : '🖥️ PC専用';
    }
    if (pcDesc && isTouch) {
        pcDesc.textContent = '物理キーボード必須のためスマホでは遊べません';
    }
}

export function updateOnboardingUI() {
    mountOnboardingDom();
    const ob = ensureOnboardingState();
    const doneCount = getCompletedCount(ob);
    const focusStep = getCurrentFocusStep(ob);

    // 1. タイトル画面 3ステップカード
    const card = document.getElementById('onboarding-title-card');
    if (card) {
        if (ob.completed || ob.dismissed) {
            card.classList.add('hidden');
        } else {
            card.classList.remove('hidden');
            const gradeLabel = ob.myGrade ? `🎒 ${ob.myGrade}` : '🎒 学年を設定';
            let ctaText = '▶ Step 1：まずは1回クエストで遊ぶ！（+2万XP）';
            if (focusStep === 'gacha1') {
                ctaText = '💎 Step 2：ガチャでなかまを引こう！（+3万XP）';
            } else if (focusStep === 'nurture1') {
                ctaText = '🏡 Step 3：図鑑でそうび / ファームに預ける！（+4万XP）';
            }

            card.innerHTML = `
                <div class="ob-card-head">
                    <div class="ob-card-title-wrap">
                        <span class="ob-card-title">🚀 はじめての3ステップ</span>
                        <span class="ob-progress-pill">${doneCount} / 3</span>
                    </div>
                    <div class="ob-card-head-actions">
                        <button type="button" id="ob-card-grade-btn" class="ob-grade-chip-btn">${gradeLabel}</button>
                        <button type="button" id="ob-card-dismiss-btn" class="ob-dismiss-btn" title="一時的に閉じる">✕</button>
                    </div>
                </div>
                <div class="ob-steps-strip">
                    <button type="button" class="ob-step-pill ${ob.steps.play1 ? 'is-done' : (focusStep === 'play1' ? 'is-active' : '')}" data-ob-jump="play1">
                        <span class="ob-step-num">${ob.steps.play1 ? '✅' : '①'} クエスト</span>
                        <span class="ob-step-reward">${ob.steps.play1 ? 'クリア!' : '+2万XP'}</span>
                    </button>
                    <button type="button" class="ob-step-pill ${ob.steps.gacha1 ? 'is-done' : (focusStep === 'gacha1' ? 'is-active' : '')}" data-ob-jump="gacha1">
                        <span class="ob-step-num">${ob.steps.gacha1 ? '✅' : '②'} ガチャ</span>
                        <span class="ob-step-reward">${ob.steps.gacha1 ? 'クリア!' : '+3万XP'}</span>
                    </button>
                    <button type="button" class="ob-step-pill ${ob.steps.nurture1 ? 'is-done' : (focusStep === 'nurture1' ? 'is-active' : '')}" data-ob-jump="nurture1">
                        <span class="ob-step-num">${ob.steps.nurture1 ? '✅' : '③'} そうび/育成</span>
                        <span class="ob-step-reward">${ob.steps.nurture1 ? 'クリア!' : '+4万XP'}</span>
                    </button>
                </div>
                <button type="button" id="ob-card-cta-btn" class="ob-cta-btn">${ctaText}</button>
                <div class="ob-card-footer">🎁 3ステップ合計 +90,000 XP ＆ 達成でログインボーナス(+30,000 EXP)解禁！</div>
            `;

            document.getElementById('ob-card-grade-btn')?.addEventListener('click', () => {
                playSE('select');
                openMyGradeModal(false);
            });
            document.getElementById('ob-card-dismiss-btn')?.addEventListener('click', () => {
                playSE('select');
                const cur = ensureOnboardingState();
                cur.dismissed = true;
                saveGame();
                updateOnboardingUI();
            });
            document.getElementById('ob-card-cta-btn')?.addEventListener('click', () => {
                playSE('select');
                jumpToOnboardingStep(focusStep || 'play1');
            });
            card.querySelectorAll('[data-ob-jump]').forEach(el => {
                el.addEventListener('click', () => {
                    playSE('select');
                    jumpToOnboardingStep(el.getAttribute('data-ob-jump'));
                });
            });
        }
    }

    // 1b. 一時閉鎖時の極小再表示チップ
    const reopenChip = document.getElementById('onboarding-reopen-chip');
    if (reopenChip) {
        if (!ob.completed && ob.dismissed) {
            reopenChip.textContent = `🚀 はじめての3ステップを再表示（のこり ${3 - doneCount} ステップ）`;
            reopenChip.classList.remove('hidden');
        } else {
            reopenChip.classList.add('hidden');
        }
    }

    // 2. タイトル画面6ボタンのステップ連動ソフト誘導（案A・具体的な次の小アクション表記）
    const mainBtn = document.getElementById('title-btn-main');
    const gachaBtn = document.getElementById('title-btn-gacha');
    const mainBadge = document.getElementById('ob-title-main-badge');
    const gachaBadge = document.getElementById('ob-title-gacha-badge');
    const currentXp = Number(gameState.xp) || 0;

    if (mainBtn) mainBtn.classList.toggle('ob-target-glow', !ob.completed && focusStep === 'play1');
    if (gachaBtn) gachaBtn.classList.toggle('ob-target-glow', !ob.completed && (focusStep === 'gacha1' || focusStep === 'nurture1'));

    if (mainBadge) {
        if (!ob.completed && focusStep === 'play1') {
            mainBadge.textContent = '🌟 まずはここから';
            mainBadge.className = 'ob-tag ob-tag-start';
        } else {
            mainBadge.className = 'ob-tag ob-tag-start hidden';
        }
    }
    if (gachaBadge) {
        if (!ob.completed && focusStep === 'gacha1') {
            gachaBadge.textContent = currentXp >= 3000 ? '💎 ガチャを引こう！' : '🌟 つぎはここ！';
            gachaBadge.className = 'ob-tag ob-tag-start';
        } else if (!ob.completed && focusStep === 'nurture1') {
            gachaBadge.textContent = '🏡 預ける／装備しよう！';
            gachaBadge.className = 'ob-tag ob-tag-start';
        } else if (!ob.completed && focusStep === 'play1' && currentXp >= 3000) {
            gachaBadge.textContent = '💎 ガチャOK';
            gachaBadge.className = 'ob-tag ob-tag-info';
        } else {
            gachaBadge.className = 'ob-tag ob-tag-start hidden';
        }
    }

    // 3. 下層モーダル（カテゴリー・ガチャ・ファーム・図鑑・詳細）の具体誘導を同期
    syncModalGuides();

    // 4. データ管理モーダルのマイ学年表示
    const syncGradeDesc = document.getElementById('sync-mygrade-desc');
    if (syncGradeDesc) {
        syncGradeDesc.textContent = ob.myGrade
            ? `現在の設定：【${ob.myGrade}】（全モードに自動反映・いつでも変更OK）`
            : '現在の設定：未設定（設定すると全クエストの学年が自動入力されます）';
    }

    // 5. プレイガイド内の「3ステップガイドを再表示」ボタン
    const reopenWrap = document.getElementById('guide-ob-reopen-btn');
    if (reopenWrap) {
        reopenWrap.classList.toggle('hidden', ob.completed);
    }

    updateTypingDeviceHint();
}

/**
 * ホームの先の各モーダル（カテゴリー・ガチャ・ファーム・図鑑・キャラ詳細）でも
 * 「今押すべき次の小さなアクション」がひと目で目に入るように同期する
 */
export function syncModalGuides() {
    const ob = ensureOnboardingState();
    const focusStep = getCurrentFocusStep(ob);
    const currentXp = Number(gameState.xp) || 0;
    const isStep1 = !ob.completed && focusStep === 'play1';
    const isStep2 = !ob.completed && focusStep === 'gacha1';
    const isStep3 = !ob.completed && focusStep === 'nurture1';

    // A. メインクエストカテゴリー (#cat-main-overlay)
    const catNormalBtn = document.getElementById('cat-btn-normal');
    const catNormalStartTag = document.getElementById('ob-cat-normal-start-tag');
    if (catNormalBtn) catNormalBtn.classList.toggle('ob-target-glow', isStep1);
    if (catNormalStartTag) catNormalStartTag.classList.toggle('hidden', !isStep1);

    // B. ガチャ・合成・図鑑カテゴリー (#cat-gacha-overlay)
    const catGachaGuide = document.getElementById('ob-cat-gacha-guide');
    const catGachaBtn = document.getElementById('cat-btn-gacha');
    const catZukanBtn = document.getElementById('cat-btn-zukan');
    const catFarmBtn = document.getElementById('cat-btn-farm');
    const catGachaTag = document.getElementById('ob-cat-gacha-tag');
    const catZukanTag = document.getElementById('ob-cat-zukan-tag');
    const catFarmTag = document.getElementById('ob-cat-farm-tag');

    if (catGachaGuide) {
        if (isStep2) {
            catGachaGuide.innerHTML = currentXp >= 3000
                ? '✨ <b>Step 2</b>：下の光っている<b>「💎 ガチャ」</b>でなかまを1体ゲットしよう！（達成で <b>+30,000 XP ＆ 📕×2</b>）'
                : `💡 <b>Step 2</b>：あと <b>${(3000 - currentXp).toLocaleString()} XP</b> でガチャが引けるよ！まずはクエストを1回遊ぼう！`;
            catGachaGuide.classList.remove('hidden');
        } else if (isStep3) {
            catGachaGuide.innerHTML = '✨ <b>Step 3</b>：<b>「🏡 キャラファーム」</b>に預けるか、<b>「📖 キャラ図鑑」</b>で装備しよう！（達成で <b>+40,000 XP</b>）';
            catGachaGuide.classList.remove('hidden');
        } else {
            catGachaGuide.classList.add('hidden');
        }
    }

    if (catGachaBtn) catGachaBtn.classList.toggle('ob-target-glow', isStep2 && currentXp >= 3000);
    if (catZukanBtn) catZukanBtn.classList.toggle('ob-target-glow', isStep3);
    if (catFarmBtn) catFarmBtn.classList.toggle('ob-target-glow', isStep3);

    if (catGachaTag) {
        if (isStep2) {
            catGachaTag.textContent = currentXp >= 3000 ? '🌟 Step 2! ガチャを引く' : '🌟 Step 2!';
            catGachaTag.className = 'ob-tag ob-tag-start';
        } else {
            catGachaTag.textContent = '🌱 初心者向け';
            catGachaTag.className = 'ob-tag ob-tag-easy';
        }
    }
    if (catZukanTag) {
        if (isStep3) {
            catZukanTag.textContent = '🌟 Step 3! 装備・強化';
            catZukanTag.className = 'ob-tag ob-tag-start';
        } else {
            catZukanTag.textContent = '🌱 初心者向け';
            catZukanTag.className = 'ob-tag ob-tag-easy';
        }
    }
    if (catFarmTag) {
        if (isStep3) {
            catFarmTag.textContent = '🌟 Step 3! 預けて育てる';
            catFarmTag.className = 'ob-tag ob-tag-start';
        } else {
            catFarmTag.textContent = '🌱 初心者向け';
            catFarmTag.className = 'ob-tag ob-tag-easy';
        }
    }

    // C. ガチャモーダル (#gacha-menu-overlay)
    const gachaGuide = document.getElementById('ob-gacha-guide');
    const singleBtn = document.querySelector('#gacha-menu-overlay .gacha-btn-single');
    const tenBtn = document.querySelector('#gacha-menu-overlay .gacha-btn-ten');
    const needGachaStep = !ob.completed && !ob.steps.gacha1;
    if (gachaGuide) {
        if (needGachaStep) {
            if (currentXp >= 30000) {
                gachaGuide.innerHTML = '✨ <b>Step 2</b>：下の光っている<b>「通常 1回」</b>または<b>「通常 10連」</b>を引こう！（達成で <b>+30,000 XP ＆ 📕×2</b>）';
            } else if (currentXp >= 3000) {
                gachaGuide.innerHTML = '✨ <b>Step 2</b>：下の光っている<b>「💎 3,000 XP 通常 1回」</b>を引いてなかまをゲットしよう！（達成で <b>+30,000 XP ＆ 📕×2</b>）';
            } else {
                gachaGuide.innerHTML = `💡 あと <b>${(3000 - currentXp).toLocaleString()} XP</b> でガチャが引けます！クエストを1回遊んでXPを貯めよう！`;
            }
            gachaGuide.classList.remove('hidden');
        } else {
            gachaGuide.classList.add('hidden');
        }
    }
    if (singleBtn) singleBtn.classList.toggle('ob-target-glow', needGachaStep && currentXp >= 3000);
    if (tenBtn) tenBtn.classList.toggle('ob-target-glow', needGachaStep && currentXp >= 30000);

    // D. キャラファームモーダル (#farm-overlay)
    const farmGuide = document.getElementById('ob-farm-guide');
    const needNurtureStep = !ob.completed && !ob.steps.nurture1;
    const farmSlots = Array.isArray(gameState.farm?.slots) ? gameState.farm.slots : [];
    const hasAnyFarmed = farmSlots.some(s => s && s.charId);
    const ownedCount = Object.keys(gameState.charaInventory || {}).length;
    if (farmGuide) {
        if (needNurtureStep) {
            farmGuide.innerHTML = '✨ <b>Step 3</b>：下の光っている<b>「➕ キャラを預ける」</b>から1体預けると <b>+40,000 XP</b> ＆ ログインボーナス解禁！';
            farmGuide.classList.remove('hidden');
        } else if (!hasAnyFarmed && ownedCount >= 2) {
            farmGuide.innerHTML = '💡 <b>おすすめ</b>：キャラを預けておくと、クイズ1問正解ごとに自動でEXPが入ります！';
            farmGuide.classList.remove('hidden');
        } else {
            farmGuide.classList.add('hidden');
        }
    }
    const assignBtns = document.querySelectorAll('#farm-slots-grid .farm-assign-btn');
    assignBtns.forEach((btn, idx) => {
        btn.classList.toggle('ob-target-glow', needNurtureStep && idx === 0);
    });

    // E. 図鑑モーダル (#zukan-overlay) ＆ キャラ詳細 (#chara-detail-overlay)
    const zukanGuide = document.getElementById('ob-zukan-guide');
    if (zukanGuide) {
        if (needNurtureStep) {
            zukanGuide.innerHTML = '✨ <b>Step 3</b>：下のキャラをタップして<b>「🛡️ メイン / 🗡️ サブ」</b>に装備してみよう！（達成で <b>+40,000 XP</b>）';
            zukanGuide.classList.remove('hidden');
        } else {
            zukanGuide.classList.add('hidden');
        }
    }
    const equipSlotBtns = document.querySelector('#chara-detail-overlay .equip-slot-buttons');
    if (equipSlotBtns) {
        equipSlotBtns.classList.toggle('ob-target-glow', needNurtureStep);
    }
}

function closeActiveSubModalsForJump() {
    const ids = [
        'gacha-menu-overlay',
        'gacha-result-overlay',
        'zukan-overlay',
        'chara-detail-overlay',
        'helditem-select-overlay',
        'material-select-overlay',
        'farm-overlay',
        'farm-select-overlay',
        'farm-help-modal',
        'mixer-overlay',
        'unit-select-overlay',
        'survival-overlay',
        'random-overlay',
        'typing-menu-overlay',
        'calc-overlay',
        'oath-overlay',
        'relief-overlay',
        'shop-overlay',
        'mission-overlay',
        'titles-overlay',
        'sync-overlay',
        'guide-overlay'
    ];
    ids.forEach(id => document.getElementById(id)?.classList.add('hidden'));
    if (typeof window !== 'undefined' && typeof window.closeAllCategoryModals === 'function') {
        window.closeAllCategoryModals();
    }
}

export function jumpToOnboardingStep(stepKey) {
    if (typeof window === 'undefined') return;
    closeActiveSubModalsForJump();
    if (stepKey === 'play1') {
        if (typeof window.openUnitSelection === 'function') window.openUnitSelection();
    } else if (stepKey === 'gacha1') {
        if (typeof window.openGachaMenu === 'function') window.openGachaMenu();
    } else if (stepKey === 'nurture1') {
        if (typeof window.openCategory === 'function') window.openCategory('gacha');
    }
}

export function reopenOnboardingCard() {
    const ob = ensureOnboardingState();
    ob.dismissed = false;
    saveGame();
    if (typeof window !== 'undefined' && typeof window.closeCategory === 'function') {
        window.closeCategory('guide');
    }
    updateOnboardingUI();
    triggerCardEntrance();
}

/**
 * ステップ達成通知（順序不問・冪等）
 * @param {'play1'|'gacha1'|'nurture1'} stepKey
 * @param {{ inlineInResult?: boolean, deferModal?: boolean }} opts
 */
export function notifyOnboardingAction(stepKey, opts = {}) {
    const ob = ensureOnboardingState();
    const reward = ONBOARDING_STEP_REWARDS[stepKey];
    if (!reward) return null;
    if (ob.completed || ob.claimed[stepKey]) return null;

    ob.steps[stepKey] = true;
    ob.claimed[stepKey] = true;

    // 報酬付与（Step1: +20,000 / Step2: +30,000+📕×2 / Step3: +40,000 → 合計 +90,000 XP）
    gameState.xp = (Number(gameState.xp) || 0) + reward.xp;
    if (reward.redPages > 0) {
        if (!gameState.inventory) gameState.inventory = {};
        gameState.inventory.redPages = (Number(gameState.inventory.redPages) || 0) + reward.redPages;
    }

    const justCompletedAll = Boolean(ob.steps.play1 && ob.steps.gacha1 && ob.steps.nurture1);
    if (justCompletedAll) {
        ob.completed = true;
        ob.dismissed = false;
    }

    saveGame();
    if (typeof window !== 'undefined') {
        if (window.cloudSync && typeof window.cloudSync.requestSync === 'function') {
            window.cloudSync.requestSync();
        }
        if (typeof window.updateTitleInfo === 'function') window.updateTitleInfo();
        if (typeof window.updateAllXpDisplays === 'function') window.updateAllXpDisplays();
    }
    updateOnboardingUI();

    const resultPayload = {
        stepKey,
        reward,
        justCompletedAll
    };

    if (opts.inlineInResult) {
        // 最後の1ステップだった場合は、リザルト閉じた直後にもお祝い＆ログインボーナス解禁を出せるよう予約
        if (justCompletedAll) {
            _pendingCelebrationKey = stepKey;
        }
        return resultPayload;
    }

    if (opts.deferModal) {
        _pendingCelebrationKey = stepKey;
        return resultPayload;
    }

    showStepCelebrationModal(stepKey, justCompletedAll);
    return resultPayload;
}

export function flushPendingCelebration() {
    if (!_pendingCelebrationKey) return false;
    const key = _pendingCelebrationKey;
    _pendingCelebrationKey = null;
    const ob = ensureOnboardingState();
    showStepCelebrationModal(key, ob.completed);
    return true;
}

export function showStepCelebrationModal(stepKey, isAllComplete = false) {
    mountOnboardingDom();
    const reward = ONBOARDING_STEP_REWARDS[stepKey];
    const overlay = document.getElementById('ob-reward-overlay');
    if (!reward || !overlay) return;

    const heroEl = document.getElementById('ob-rew-hero');
    const titleEl = document.getElementById('ob-rew-title');
    const subEl = document.getElementById('ob-rew-sub');
    const amtEl = document.getElementById('ob-rew-amount');
    const extraEl = document.getElementById('ob-rew-extra');
    const actionsEl = document.getElementById('ob-rew-actions');

    if (isAllComplete) {
        if (heroEl) heroEl.textContent = '🏆';
        if (titleEl) titleEl.textContent = '🎉 3ステップ ぜんぶたっせい！';
        if (subEl) subEl.innerHTML = `${reward.subtitle}<br><b>きほんの遊びかたをマスターしたよ！</b>`;
        if (amtEl) amtEl.textContent = reward.badgeText;
        if (extraEl) extraEl.innerHTML = '合計 <b>+90,000 XP</b> ゲット！<br>さらに <b>🎁 ログインボーナス（+30,000 EXP）</b> が解禁されたよ！';
        if (actionsEl) {
            actionsEl.innerHTML = `
                <button type="button" id="ob-rew-claim-login-btn" class="menu-btn btn-orange">🎁 ログインボーナス（+30,000 EXP）を受け取る！</button>
            `;
            document.getElementById('ob-rew-claim-login-btn')?.addEventListener('click', () => {
                overlay.classList.add('hidden');
                closeActiveSubModalsForJump();
                playSE('win');
                if (typeof window !== 'undefined' && typeof window.checkLoginBonus === 'function') {
                    window.checkLoginBonus();
                }
            });
        }
    } else {
        const ob = ensureOnboardingState();
        const nextFocus = getCurrentFocusStep(ob);
        if (heroEl) heroEl.textContent = '🎉';
        if (titleEl) titleEl.textContent = reward.title;
        if (subEl) subEl.textContent = reward.subtitle;
        if (amtEl) amtEl.textContent = reward.badgeText;
        if (extraEl) extraEl.textContent = `のこり ${3 - getCompletedCount(ob)} ステップでログインボーナス(+30,000 EXP)解禁！`;

        let nextBtnLabel = '✨ つぎのステップへ！';
        if (nextFocus === 'play1') nextBtnLabel = '▶ つぎへ：クエストを1回あそぶ！';
        else if (nextFocus === 'gacha1') nextBtnLabel = '💎 つぎへ：ガチャでなかまを引く！';
        else if (nextFocus === 'nurture1') nextBtnLabel = '🏡 つぎへ：図鑑でそうび / ファームに預ける！';

        if (actionsEl) {
            actionsEl.innerHTML = `
                <button type="button" id="ob-rew-next-btn" class="menu-btn btn-green">${nextBtnLabel}</button>
                <button type="button" id="ob-rew-close-btn" class="menu-btn btn-gray">あとでやる（閉じる）</button>
            `;
            document.getElementById('ob-rew-next-btn')?.addEventListener('click', () => {
                overlay.classList.add('hidden');
                playSE('select');
                if (nextFocus) jumpToOnboardingStep(nextFocus);
            });
            document.getElementById('ob-rew-close-btn')?.addEventListener('click', () => {
                overlay.classList.add('hidden');
                playSE('select');
            });
        }
    }

    playSE('win');
    overlay.classList.remove('hidden');
}

/**
 * リザルト画面（#result-overlay）の「次の一手」動的アクションを描画
 */
export function renderResultNextActions({
    isClear = true,
    mode = 'normal',
    isRogueMidBattle = false,
    stepReward = null
} = {}) {
    const bannerEl = document.getElementById('res-onboarding-banner');
    const actionsEl = document.getElementById('res-next-actions');
    if (!actionsEl) return;

    if (bannerEl) {
        if (stepReward && stepReward.reward) {
            bannerEl.classList.remove('hidden');
            bannerEl.innerHTML = stepReward.justCompletedAll
                ? `🏆 <b>3ステップ全達成！</b> ${stepReward.reward.badgeText} 獲得！<br>🎁 ログインボーナス（+30,000 EXP）が解禁されました！`
                : `🎉 <b>${stepReward.reward.title}</b> ${stepReward.reward.badgeText} 獲得！<br>つぎは <b>ガチャ</b> でなかまを引いてみよう！`;
        } else {
            bannerEl.classList.add('hidden');
            bannerEl.innerHTML = '';
        }
    }

    // 探索ダンジョン途中のバトルリザルトは探索続行ボタンのみ
    if (isRogueMidBattle) {
        actionsEl.innerHTML = `
            <button type="button" class="menu-btn btn-green" onclick="handleResultClose()">▶ 探索をつづける</button>
        `;
        return;
    }

    const ob = ensureOnboardingState();
    const btns = [];
    const pushBtn = (id, cls, label, handler) => {
        if (btns.length >= 2) return;
        btns.push({ id, cls, label, handler });
    };

    // 1. 全ステップ達成直後はログインボーナス受取を最優先提示
    if (stepReward && stepReward.justCompletedAll) {
        pushBtn('res-act-login', 'btn-orange', '🎁 ログインボーナス（+30,000 EXP）を受け取る！', () => {
            _pendingCelebrationKey = null;
            if (typeof window.handleResultClose === 'function') window.handleResultClose();
            if (typeof window.checkLoginBonus === 'function') window.checkLoginBonus();
        });
    }

    // 2. Step 2 未達（または初回ガチャ未経験）＆ ガチャ1回分以上のXPあり
    if (!ob.steps.gacha1 && (Number(gameState.xp) || 0) >= 3000) {
        pushBtn('res-act-gacha', 'btn-purple', '💎 次の一手：ガチャでなかまをGET！', () => {
            if (typeof window.handleResultClose === 'function') window.handleResultClose();
            if (typeof window.openGachaMenu === 'function') window.openGachaMenu();
        });
    }

    // 3. 敗北時＆救済モード対応＆まだ救済を使っていない
    const usedRelief = Array.isArray(playData.activeReliefs) && playData.activeReliefs.length > 0;
    if (!isClear && !usedRelief && (mode === 'normal' || mode === 'random' || mode === 'survival')) {
        pushBtn('res-act-relief', 'btn-blue', '🕊️ やさしく（救済：HP5＆時間2倍）で再挑戦！', () => {
            if (typeof window.handleResultClose === 'function') window.handleResultClose();
            if (mode === 'normal' && typeof window.openUnitSelection === 'function') window.openUnitSelection();
            else if (mode === 'random' && typeof window.openRandomMenu === 'function') window.openRandomMenu();
            else if (mode === 'survival' && typeof window.openSurvivalMenu === 'function') window.openSurvivalMenu();
        });
    }

    // 4. リベンジ問題がある場合（リベンジ直後以外）
    const revCount = Array.isArray(gameState.revengeList) ? gameState.revengeList.length : 0;
    if (revCount > 0 && mode !== 'revenge') {
        pushBtn('res-act-revenge', 'btn-red', `💀 まちがえた問題にリベンジ（${revCount}問）`, () => {
            if (typeof window.handleResultClose === 'function') window.handleResultClose();
            if (typeof window.startRevengeMode === 'function') window.startRevengeMode();
        });
    }

    // 5. Step 3 未達（ガチャ済み＆育成未完了）
    if (ob.steps.gacha1 && !ob.steps.nurture1) {
        pushBtn('res-act-nurture', 'btn-green', '🏡 次の一手：図鑑でそうび / ファームで育てる！', () => {
            if (typeof window.handleResultClose === 'function') window.handleResultClose();
            if (typeof window.openCategory === 'function') window.openCategory('gacha');
        });
    }

    // 6. ガチャが引けるXPがある（未追加の場合）
    if ((Number(gameState.xp) || 0) >= 3000 && !btns.some(b => b.id === 'res-act-gacha')) {
        pushBtn('res-act-gacha2', 'btn-purple', `💎 ガチャを引く（所持 ${Math.floor(gameState.xp).toLocaleString()} XP）`, () => {
            if (typeof window.handleResultClose === 'function') window.handleResultClose();
            if (typeof window.openGachaMenu === 'function') window.openGachaMenu();
        });
    }

    // 7. もう1回遊ぶ / 別の単元へ
    if (btns.length < 2) {
        const replayLabel = mode === 'calc' ? '🔄 もう1回 計算クエストへ' : '🔄 もう1回 クエストをえらぶ';
        pushBtn('res-act-replay', 'btn-green', replayLabel, () => {
            if (typeof window.handleResultClose === 'function') window.handleResultClose();
            if (mode === 'calc' && typeof window.openCalcMenu === 'function') window.openCalcMenu();
            else if (mode === 'random' && typeof window.openRandomMenu === 'function') window.openRandomMenu();
            else if (mode === 'survival' && typeof window.openSurvivalMenu === 'function') window.openSurvivalMenu();
            else if (mode === 'typing' && typeof window.openTypingMenu === 'function') window.openTypingMenu();
            else if (mode === 'explore' && typeof window.openRogueMenu === 'function') window.openRogueMenu();
            else if (typeof window.openUnitSelection === 'function') window.openUnitSelection();
        });
    }

    actionsEl.innerHTML = btns.map(b =>
        `<button type="button" id="${b.id}" class="menu-btn ${b.cls}">${b.label}</button>`
    ).join('') + `
        <button type="button" id="res-act-home" class="menu-btn btn-gray">🏠 タイトルへもどる</button>
    `;

    btns.forEach(b => {
        document.getElementById(b.id)?.addEventListener('click', () => {
            playSE('select');
            b.handler();
        });
    });
    document.getElementById('res-act-home')?.addEventListener('click', () => {
        playSE('select');
        if (typeof window.handleResultClose === 'function') window.handleResultClose();
        flushPendingCelebration();
    });
}

/**
 * 通常クエスト出発モーダル「⚡ おまかせ単元ですぐ出発！」
 * マイ学年（または選択中）から未クリア優先で1単元を自動セット＆ボスHP 1000で即開始
 */
export async function quickStartRecommendedNormal() {
    const gSelect = document.getElementById('grade-select');
    const sSelect = document.getElementById('subject-select');
    const uSelect = document.getElementById('unit-select');
    const hpSelect = document.getElementById('boss-hp-select');

    let grade = gSelect?.value || getMyGrade();
    if (!grade) {
        if (typeof window.showAlert === 'function') {
            await window.showAlert('まず学年を選んでね！\n（初回設定で「マイ学年」を登録すると次から自動入力されるよ）');
        } else {
            alert('まず学年を選んでください');
        }
        return;
    }

    if (gSelect && gSelect.value !== grade) {
        gSelect.value = grade;
    }
    if (typeof window.filterSubjects === 'function') {
        await window.filterSubjects();
    }

    // 選択中学年の有効問題から、未クリア単元を優先して選出
    const candidates = (rawData.questions || []).filter(q =>
        q && isGradeMatch(q.grade, grade) && q.subject && q.unit &&
        q.subject !== 'タイピング' && q.unit !== 'タイピング' &&
        Array.isArray(q.choices) && q.choices.length >= 2
    );
    if (candidates.length === 0) {
        if (typeof window.showAlert === 'function') {
            await window.showAlert(`「${grade}」の問題データを準備中です。別の学年を選んでください。`);
        } else {
            alert('問題がありません');
        }
        return;
    }

    // 単元ごとのユニーク組を抽出し、未クリアを先頭に優先
    const pairMap = new Map();
    candidates.forEach(q => {
        const key = `${q.subject}__${q.unit}`;
        if (!pairMap.has(key)) pairMap.set(key, { subject: q.subject, unit: q.unit });
    });
    const pairs = Array.from(pairMap.values());
    const progress = gameState.unitProgress || {};
    const unplayed = pairs.find(p => !progress[`${grade}_${p.subject}_${p.unit}`]);
    const picked = unplayed || pairs[0];

    if (sSelect) {
        sSelect.value = picked.subject;
        if (typeof window.filterUnits === 'function') window.filterUnits();
    }
    if (uSelect) {
        uSelect.value = picked.unit;
    }
    if (hpSelect && !hpSelect.value) {
        hpSelect.value = '1000';
    }

    if (typeof window.startNormalGameCheck === 'function') {
        window.startNormalGameCheck();
    }
}

export function initOnboarding() {
    mountOnboardingDom();
    ensureOnboardingState();
    updateOnboardingUI();

    // QR共有リンクでの直接遷移時はウェルカムモーダルを重ねない
    const hasShareParam = typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).has('sq_share');

    const ob = ensureOnboardingState();
    if (!ob.completed && !ob.gradePrompted && !hasShareParam) {
        openMyGradeModal(true);
    } else if (!ob.completed && !ob.dismissed && !hasShareParam) {
        triggerCardEntrance();
    }
}

export const OnboardingEngine = {
    init: initOnboarding,
    isActive: isOnboardingActive,
    shouldDeferLoginBonus,
    getMyGrade,
    setMyGrade,
    openMyGradeModal,
    closeMyGradeModal,
    updateUI: updateOnboardingUI,
    syncModalGuides,
    onLoginBonusClosed,
    triggerCardEntrance,
    notifyAction: notifyOnboardingAction,
    flushPendingCelebration,
    renderResultNextActions,
    quickStartRecommendedNormal,
    reopenCard: reopenOnboardingCard,
    jumpToStep: jumpToOnboardingStep
};
