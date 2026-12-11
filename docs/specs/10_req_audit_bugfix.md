# 要件定義書⑩：ソースコード監査検出バグ・エクスプロイト修正（Ver 12.2.1 確定版）

- **対象リポジトリ**: `Mr-P4754/study-quest-rpg`（先行実装・ローカル検証用。プッシュ抑止）
- **配置先**: `docs/specs/10_req_audit_bugfix.md`
- **ベースバージョン / リリースバージョン**: `Ver 12.2.0` → **`Ver 12.2.1`**
- **ステータス**: **全設計方針 確定済み（ユーザー合意完了）**
- **確定方針**:
  1. **修正スコープ**: Phase A（Critical 8件）＋ Phase B（High 8件）＋ Phase C（Medium クイックウィン 7件）を一括実装。
  2. **本番デバッグツール（REQ-C08）**: `window.debugStudyel` および `?qa=true` フローティングバーを本番ソースから完全削除。
  3. **対象リポジトリ・Git運用**: `Mr-P4754/study-quest-rpg` へ先行実装し、完了後も `git push` は行わない。
- **後方互換方針**: 既存の `localStorage` キー、クラウドセーブデータ、QRコード（`?sq_share=` / `?tb_pass=`）、タイトル6ボタン構成、全13モードの互換性を100%維持する。既存バグの影響を受けていたデータ（純UR転生キャラ、複合形態スタディエル等）はロード時に自動救済・修復する。

---

## 1. Phase A：Critical 要件（8件）

### REQ-C01：起動時のリベンジ（復習）リスト全消去バグの修正
- **対象**: `js/api.js`, `js/quest-normal.js`
- **修正仕様**:
  1. `fetchData()` 内の `?action=master` 完了直後に呼んでいた無条件 `cleanupMissingRevengeIds()` を廃止する。
  2. `cleanupMissingRevengeIds()` は全12学年が `rawData.loadedGrades` にロード済みかつ `rawData.questions.length > 0` の場合のみフィルタ実行する安全ガードを設ける。
  3. `js/api.js` に IndexedDB 内の全キャッシュ済み学年をメモリ展開する `hydrateAllCachedGrades()` を追加する。
  4. `startRevengeMode()` を `async` 化し、対象問題が不足している場合は `hydrateAllCachedGrades()` および `myGrade` / `lastGrade` の `ensureGradeLoaded()` を試行する。未ロード学年が残る状態で0件の場合はリストを消去せず案内メッセージのみ表示する。

### REQ-C02：リロードによるキャラ在庫無限増殖バグの修正
- **対象**: `js/state.js`, `js/api.js`
- **修正仕様**:
  - `loadSaveData()` および `downloadData()` の `charaInventory` 補正で `item.count < 1` を `1` へ上書きしていた処理を廃止し、`typeof item.count !== 'number' || !Number.isFinite(item.count) || item.count < 0` の場合のみ `0` とし、正の値は `Math.floor(item.count)` に正規化する。

### REQ-C03：未達成デイリーミッション即時受取バグの修正
- **対象**: `js/gacha-shop.js`
- **修正仕様**:
  1. `renderMissions()` で受取可能（`fin && !clm`）以外のボタンへ HTML `disabled` 属性を付与し、`onclick` も受取可能時のみ出力する。
  2. `claimMission(id)` 内で `MISSIONS.find(m => m.id === id)` を参照し、存在・未受取・`progress >= target` を厳格検証し、報酬額は必ずマスターの `mission.reward` を使用する。
  3. `claimAllClear()` 内で全ミッションの達成状態（`MISSIONS.every(...)`）を厳格検証する。
  4. 受取成功時に `cloudSync?.requestSync()` を呼び出す。

### REQ-C04：バトル中ヘルプ→「もっとくわしく見る」永久フリーズの修正
- **対象**: `js/ui-manager.js`, `js/adventure-tutorial.js`, `js/craft-survival-engine.js`, `js/pocket-engine.js`
- **修正仕様**:
  1. `GuideModule.open(topicId, options)` に `options.onClose` コールバック登録機能を追加し、`GuideModule.close()` 実行時（および再オープン置換時）に確実に1回だけ実行する。
  2. `adventure-tutorial.js` の `#adv-tut-textguide-btn` 押下時に `GuideModule.open(modeId, { onClose: options.onTextGuideClose || options.onClose })` を渡すことで、全アドベンチャーモード統一でテキストガイド閉鎖時にポーズ・タイマー・UIが自動復帰する設計とする。

### REQ-C05：チームバトル被ダメージ属性相性逆転バグの修正
- **対象**: `js/special-quest-engine.js`
- **修正仕様**:
  - `calcTbTickDamage()` および `applyTbPenalty()` の `getTbAffinityMultiplier(enemySkills, playerSkills, true)` の第3引数を防御側判定の `false` へ修正する。

### REQ-C06：複合形態スタディエル3種のID分割崩壊の修正
- **対象**: `js/studyel-engine.js`, `js/quest-explore.js`, `js/quiz-adapter.js`, `js/craft-survival-engine.js`
- **修正仕様**:
  1. `js/studyel-engine.js` に正規解析ヘルパー `extractStudyelFormKey(formId)` を新設し、`/studyel_(.+?)_gen\d+$/` および `ADULT_FORMS` キー照合で `sci_hum` / `sci_gen` / `hum_gen` を正確に抽出する。
  2. 全リポジトリの `split('_')[1]` 箇所を `extractStudyelFormKey()` へ統一置換する。
  3. `restoreCharacters()` にて、過去に `general` (`TIME`) へ誤復元されていた複合形態スタディエルのマスター／インベントリ属性・SVGを自動修復する。

### REQ-C07：純URキャラ転生時の倍率上昇(+1.0)無効化バグの修正
- **対象**: `js/utils.js`, `js/battle-core.js`, `js/gacha-shop.js`, `js/special-quest-engine.js`, `js/quiz-adapter.js`, `js/paint-engine.js`, `js/pocket-engine.js`
- **修正仕様**:
  1. `js/utils.js` に `getCharaBaseValue(charMaster, inv)` を新設し、`inv.isEvolved || (Number(inv.reincarnationCount) || 0) > 0` かつ `Number(inv.customValue) > 0` の場合に `inv.customValue` を採用する。
  2. 全ステータス計算箇所（チームバトルHP計算含む）を統一し、既存セーブの転生済み純URキャラも自動救済する。

### REQ-C08：本番環境へのチート／QA検証ツールの完全削除
- **対象**: `js/studyel-engine.js`
- **修正仕様**:
  - `window.debugStudyel` および `setupQaFloatingBar()`（`?qa=true` 検証バー）をソースから完全削除する。

---

## 2. Phase B：High 要件（8件）

### REQ-H01：探索バトル中リトライによるソフトロック修正
- **対象**: `js/battle-core.js`
- **修正仕様**: `retryGame()` 冒頭で `rogueData.active` を判定し、タイマー・ゲーム状態を破壊する前に `showAlert('探索モード中はリトライできません。')` を表示して即リターンする。

### REQ-H02：クラフト夜戦・昼採掘の二重起動防止 ＆ 離脱確認中の一時停止
- **対象**: `js/craft-survival-engine.js`, `js/pocket-engine.js`
- **修正仕様**:
  1. クラフトの `startNightPhase()` / `startMiningQuizSet()` にロード中排他フラグを導入し、`startNightLoop()` 開始前に既存 `rafId` を確実に停止する。
  2. クラフト夜戦の `handleHeaderExitClick()` およびカードクエストの `confirmExitPocketBattle()` で確認モーダル表示中は一時停止し、キャンセル時に安全再開する。

### REQ-H03：ルームクエスト（タイクーン）の非同期クイズキャンセル漏れ暴走防止
- **対象**: `js/tycoon-engine.js`
- **修正仕様**: 単調増加セッション番号 `_quizRunSeq` を導入し、モーダル閉鎖／基地離脱時にインクリメント＋タイマー停止。`loadQuestionPool` 解決後に一致と可視性を再検証する。

### REQ-H04：キャンセルした誓約・救済の残留漏洩修正
- **対象**: `js/ui-manager.js`, `js/quest-normal.js`
- **修正仕様**: `openUnitSelection`/`openRandomMenu`/`openTypingMenu` および `closeOathMenu`/`closeReliefMenu`、さらに通常出撃チェック関数で `runtimeState.tempOaths` / `runtimeState.tempReliefs` を確実にクリアする。

### REQ-H05：探索クエストのゴールマップ外生成・120Hz倍速化・ゼロ除算NaN修正
- **対象**: `js/quest-explore.js`
- **修正仕様**:
  1. ゴール配置距離をマップ安全半径（端から80px余白）でクランプし、`gx`/`gy` も `[60, MAP_SIZE - 60]` に収める。
  2. `updateRogueWorld(dt, now)` で 60fps 正規化係数 `dtScale = Math.min(Math.max(dt, 0), 50) / (1000 / 60)` を移動・敵AI・`wanderTimer` へ適用する。
  3. 敵追尾時に `distToPlayer > 0.001` ガードを追加しゼロ除算 `NaN` を防止する。

### REQ-H06：チームバトル Stage 3 XP二重加算 ＆ 正解後待機中スリップ被弾の修正
- **対象**: `js/special-quest-engine.js`
- **修正仕様**:
  1. `finishTeamBattle()` の途中ダメージXP条件を `!isWin && enemy && enemy.maxHp > 0 && enemy.hp > 0 && enemy.hp < enemy.maxHp` とし、Stage 3 勝利時の二重加算を防止する。
  2. 正解後の次問題切替500ms間は `tbState.isTransitioning = true` として `tbGameLoop()` のタイマー減算およびスリップ被弾を停止する。

### REQ-H07：アドベンチャー系報酬エクスプロイト4件の是正
- **対象**: `js/defense-engine.js`, `js/paint-engine.js`, `js/tycoon-engine.js`, `js/craft-survival-engine.js`, `js/state.js`
- **修正仕様**:
  1. **キャッスルエンドレス**: `snap.correctCount <= 0` の場合は `earnedXp = 0`・ページドロップ0・`endlessBestWave` 非更新とする。
  2. **ペイント放置敗北**: 敗北・引分時に `ptState.correctCount <= 0` の場合は `earnedXp = 0` とする。
  3. **ルーム（タイクーン）**:
     - `gameState.tycoon.dailyPeakPerQuiz = { date, value }` を記録し、交換価格は `Math.max(currentPerQuiz, dailyPeakPerQuiz)` で算出する。
     - フィーバー完了時の怪盗発生条件を「3問以上正解（勝利）」とし、怪盗戦の強化ページ報酬に1日上限5回（`dailyRaidPages: { date, count }`）を設ける（上限後もBCボーナス・スタンプ獲得可、完全ノーリスク維持）。
  4. **クラフト応援スタンプ**: `gameState.survivalCraft.cheeredStamps`（最大30件リングバッファ）および `pendingCheerBonus` を永続化＆クラウド同期し、リロードによる同一QR無限取得を防止する。

### REQ-H08：QRカメラタブ切替リーク解消 ＆ ESM暗黙グローバルimport漏れ修正
- **対象**: `js/qr-share-core.js`, `js/battle-core.js`, `js/ui-manager.js`
- **修正仕様**:
  1. `qr-share-core.js` に `_camSessionId` を導入し、`getUserMedia` 解決後にモーダル非表示・送信タブ切替済・セッション不一致なら即座にトラックを全停止。`tickQrShareScan()` にもスキャンタブ可視チェックと `window.jsQR` 未読込時案内を追加する。
  2. `battle-core.js` へ `EXP_REQ`、`ui-manager.js` へ `playData` を `state.js` から明示importする。

---

## 3. Phase C：Medium クイックウィン要件（7件）

- **REQ-M01 (`js/utils.js`)**: 未定義SE（`select` / `cancel` / `special`）のWeb Audio合成音実装および `audioCtx` nullガード追加。
- **REQ-M02 (`js/battle-core.js`, `css/base.css`)**: ポーズ画面キャラ名のインライン白文字をCSSクラス化し、ライトテーマ視認性を確保。
- **REQ-M03 (`js/onboarding.js`, `js/gacha-shop.js`)**: ファーム配置判定を `Boolean(s)` へ修正し、`executeBulkEnhance()` 完了時にも `nurture1` を通知。
- **REQ-M04 (`js/battle-core.js`)**: 通常・計算リザルト描画時に `resDrop.style.display = ''` を復元。
- **REQ-M05 (`js/studyel-engine.js`)**: スタディエル部屋の世代バッジに `st.generation` を反映し、`bonusTime`/`bonusDamage` の0値誤表示を `??` で修正。
- **REQ-M06 (`js/gacha-shop.js`, `js/quest-normal.js`, `js/quest-explore.js`)**: ガチャXP減算前にデータ存在チェックを実施、通常クエストのマスターボス参照をシャローコピー化、ランダム／探索バトル開始時の `applyBattleStartHeldItemBuffs()` ＆ `StudyelEngine.resetBattleFlags()` を統一呼出。
- **REQ-M07 (`js/paint-engine.js`, `js/pocket-engine.js`, `js/defense-engine.js`)**: ペイントピン解除時の盤面 `🎯` 再描画、カード先攻1ターン目の赤ページ無効化、キャッスルQRフレンド軍団への自インベントリスキル混入防止（`resolveCharaSkills(master, null)`）。

---

## 4. キャッシュ統一・検証計画
- 全JS/CSS/`index.html`/`sw.js` のクエリ・キャッシュバージョンを **`12.2.1`** へ統一。
- 静的検証（全JS `node --check`、CSS波括弧バランス、バージョン整合、`debugStudyel` 残存0）および自動回帰検証スクリプトで全23要件の解消を確認し、**ローカル反映完了状態で報告（`git push` 不実施）**。
