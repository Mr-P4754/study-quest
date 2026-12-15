# STUDY QUEST RPG 要件定義書 — Ver 13.2.2：戦闘カットイン表示衝突・はみ出し修正 ＆ ダメージ算出安全ガード補強

- **対象バージョン**: `Ver 13.2.2`（先行実装リポジトリ: `study-quest-rpg` ／ 検証後 `study-quest` へ反映）
- **作成日**: 2026-12-15
- **関連文書**: [10_req_audit_bugfix.md](./10_req_audit_bugfix.md)

---

## 1. 背景と問題定義

実運用フェーズにおいて、「クエストで敵を攻撃・撃破した際、通常ダメージ数値が表示されるはずの場所に **謎の数字や記号が並んで表示されることがある（発生条件不明・不定発）**」との不具合報告を受けた。

ソースコードおよび実稼働 D1 データの調査により、以下の 4 件（主原因 1 件＋同型・関連不具合 3 件）を特定した。

| ID | 区分 | 発生箇所 | 原因と症状 |
| :--- | :---: | :--- | :--- |
| **BUG-01** | **主原因** | `js/battle-core.js` (`showCutIn`)<br>`js/studyel-engine.js` (`checkMilestonesAndEvolution`)<br>`css/base.css` (`.cutin`) | スタディエルの累計正解数 100 問ごと（`100, 200, 300...`）に `showCutIn("📔 小の書 & 10,000XP 獲得！")` 等が発火し、**0ms 後に通常攻撃の `showCutIn("-" + damage)` が同一座標（`top: 40%, left: 50%`）へ描画**される。長文通知がダメージ専用の超巨大フォント（`clamp(4.5rem, 16vmin, 9rem)`・`white-space: nowrap`）で描画されるため、左右の日本語が画面外へ切れて中央の **`& 10,000XP`** 等と **`-420`** が重なり、謎の記号・数字の羅列に見える（500問ごとは 3 つ同時衝突）。 |
| **BUG-02** | 副次（同型） | `js/battle-core.js` (`showCutIn` L53–58, L338)<br>`js/studyel-engine.js` (L601) | ①ピンチシールド（`showCutIn('🛡️ ピンチシールド発動！', '#3b82f6')`）および超越の加護（`showCutIn("🛡️ 超越の加護！")`）も同じ超巨大 `cutin-damage` で画面外にはみ出す（第2引数 `accentColor` も未処理）。<br>②カウントダウン数字 `"1"`〜`"3"` が `/^\d+$/` 判定に先に吸収され `cutin-countdown` ではなく `cutin-damage` 扱いになっていた。 |
| **BUG-03** | 副次（同型） | `js/battle-core.js` (L648)<br>`css/base.css` (`.cutin-skill-value`, `.cutin-skill-all`) | ALL 属性必殺技「ミラクルバースト」の `-${damage} HP / +${healTime}s / +${gainedBonus}XP` が `white-space: nowrap` のため、スマホ・タブレット幅では `/` や `+` `-` と数値が横に溢れて切れやすい。 |
| **BUG-04** | 予防保全 | `js/quest-normal.js` (`startGame`, `startRandomGame`, `startTypingGame`, `judge`, `handleTypingInput`) | ①開始時に `gameState.timeLeft` が初期化されていないため、1 問目が画像付き問題でロード完了前に即答すると前回試合の残り時間や `0` を参照しうる。<br>②`rawRatio` の `[0, 1]` クランプおよび `damage` の有限数・下限ガードが未実装。 |

---

## 2. 機能要件（Functional Requirements）

### REQ-CUT01：`showCutIn` の役割分離と通知バナー化（BUG-01 / BUG-02 解消）
1. `js/battle-core.js` の `showCutIn(t, accentColor)` において、表示種別を以下の優先順で厳密判定する。
   - **カウントダウン**（`.cutin-countdown`）：`str === 'GO!' || /^[1-3]$/.test(str)`
   - **ミス**（`.cutin-miss`）：`str === '✕'`（または2文字以内で `✕` を含む）
   - **ダメージ数値**（`.cutin-damage`）：`/^-?\d+(?:\.\d+)?$/`（例：`-420`, `-334`）
   - **回復・良好**（`.cutin-heal`）：`str === 'GOOD!' || /^\+\d+(?:\.\d+)?s?$/i.test(str)`（例：`+5.0s`, `GOOD!`）
   - **テキスト通知バナー**（`.cutin-notice`）：上記以外のすべての通知文言（スタディエル 100 問／500 問ボーナス、孵化・進化・覚醒、超越の加護、ピンチシールド発動 等）
2. **テキスト通知バナーの表示位置・レイアウト**：
   - ダメージ表示（`top: 40%`）と物理的に一切干渉しない **画面上部ヘッダー直下（`top: 66px; left: 50%; transform: translateX(-50%)`）** の専用スタックコンテナ `#cutin-notice-stack` へ追加する。
   - 同時に複数通知が発生した場合（例：500 問目で 100 問ボーナス＋500 問ボーナス、1000 問目で進化通知まで 3 件同時発生）も、`flex-direction: column; gap: 8px` により縦に整列して重ならないこと。
   - `width: min(92vw, 520px)`・`font-size: clamp(0.95rem, 3.2vmin, 1.35rem)`・`white-space: normal; word-break: break-word` により、375px 幅のスマートフォンから PC まで左右切れゼロで全文判読できること。
   - 第2引数 `accentColor` が指定された場合は `borderColor` に反映する（例：ピンチシールド発動時の `'#3b82f6'`）。
   - 表示時間は視認性を確保するため `2200ms` とし、終了時に DOM を自動削除する。

### REQ-CUT02：ALL 必殺技カットインの折り返し・レスポンシブ最適化（BUG-03 解消）
1. `css/base.css` の `.cutin-skill-banner` および `.cutin-skill-value`（特に `.cutin-skill-all`）について、`white-space: normal`・`overflow-wrap: anywhere`・`max-width: 92vw` を許可する。
2. `.cutin-skill-value.cutin-skill-all` の文字サイズを `clamp(1.15rem, 3.8vmin, 2.2rem)` へ調整し、`-${damage} HP / +${healTime}s / +${gainedBonus}XP` が狭小画面でも画面内に収まるようにする。

### REQ-CUT03：ダメージ算出の安全ガード補強（BUG-04 解消）
1. `js/quest-normal.js` の `startGame`・`startRandomGame`・`startTypingGame` において、`gameState.maxTime` 設定直後に `gameState.timeLeft = gameState.maxTime` を確実に初期化する。
2. 通常クイズ（`judge`）およびタイピング（`handleTypingInput`）のダメージ算出で以下を保証する：
   - `safeMaxTime` が有限かつ正値でない場合は `10` にフォールバック。
   - `rawRatio` を `0.0 〜 1.0` にクランプ。
   - `stats.atk` / `stats.time` / `comboAdd` に有限数ガードを適用し、最終 `damage` は必ず `1` 以上の有限整数（`NaN`・`Infinity`・`<= 0` を絶対に出さない）とする。
3. リベンジモード（`playData.isRevenge`）の `Math.ceil(gameState.maxHP / Math.max(1, playData.questions.length))` にもゼロ除算・有限数ガードを適用する。

---

## 3. 非機能・運用要件

- **データ非破壊**：既存の `localStorage`・Cloudflare D1 セーブデータ・スタディエル進行度には一切変更を加えない。
- **キャッシュ刷新**：バージョンを `Ver 13.2.2` へ統一し、`index.html`・`sw.js`（`sq-static-v13.2.2`）・全 JS モジュールの `?v=13.2.2` を完全同期する。
- **自動回帰テスト（CI ゲート）**：`tests/regression-core.test.mjs` に以下を追加し、全テスト PASS を必須とする。
  1. `showCutIn` がダメージ（`-420`）・ミス（`✕`）・回復（`+5.0s` / `GOOD!`）・カウントダウン（`3`, `GO!`）を中央 `.cutin`、テキスト通知（`📔 小の書 & 10,000XP 獲得！` やピンチシールド）を上部 `#cutin-notice-stack` の `.cutin-notice` へ分離し、同時発火（500問節目＋ダメージ）でも衝突せず縦スタックされること。
  2. `showCutIn('🛡️ ピンチシールド発動！', '#3b82f6')` のアクセントカラーが適用されること。
  3. 異常な `timeLeft` / `maxTime`（`0`, `NaN`, 超過値）や未初期化状態でも `judge()` のダメージが必ず有限の正整数になり、`"-NaN"` や `"-Infinity"` が出ないこと。

---

## 4. 受け入れ基準（Acceptance Criteria）

- [ ] スタディエル 100 問／500 問節目と通常ダメージが同時発生した際、画面中央にはダメージ（例：`-420`）のみが表示され、画面上部に通知バナー（`📔 小の書 & 10,000XP 獲得！` 等）が重なりなく全文表示されること。
- [ ] カウントダウン `3, 2, 1, GO!` が正しく `.cutin-countdown` スタイルで表示されること。
- [ ] ALL 必殺技およびピンチシールド／超越の加護のカットインがスマホ・タブレット幅でも左右に切れないこと。
- [ ] `node --test tests/*.test.mjs` が全件 PASS すること。
- [ ] 先行反映先 `study-quest-rpg` での検証完了後、承認を得てから本番 `study-quest` へ反映すること。
