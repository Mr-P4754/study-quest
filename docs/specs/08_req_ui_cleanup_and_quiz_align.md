# 要件定義書⑧：UIスッキリ化（ボタン簡潔化＆ガイド集約）および問題・選択肢の左揃え化（Ver 12.1.0）

- **対象リポジトリ**: `Mr-P4754/study-quest-rpg`（先行実装・検証用。動作確認後に `Mr-P4754/study-quest` へ反映予定）
- **リリースバージョン**: **Ver 12.1.0**
- **後方互換方針**: タイトル6ボタン構成・既存セーブデータ・クラウド同期・QRコード・全13モードの互換性および新規プレイヤー離脱防止機能（初回マイ学年・3ステップ報酬・2層チュートリアル等）は100%維持する。

---

## 1. 改修の背景と確定方針（ユーザー合意済み）

1. **要件①（ボタンUIスッキリ化＆ガイド集約）**:
   - ボタン内の常時2軸タグピル（`🌱 初心者向け` / `🔥 中級者向け` / `⏱ ◯分` / `おすすめ` 等）およびタイトル・カテゴリーボタン内の動的ステップバッジ・重複 `（おすすめ）`・2行長文説明を撤去／簡潔化する。
   - 撤去した「難易度・所要時間・おすすめ度」情報は **`📖 プレイガイド` の新設「🧭 どれから遊ぶ？モード早見表」** および各トピックのメタ表示＆3行ビジュアル要約（アドベンチャー5種含む全トピック完備）へ集約する。
   - **タイトル画面「はじめての3ステップ」カード（案A採用）**: 現行4段構成を3段の **スリムバー化**（高さ約3割減）し、機能・報酬（合計 `+90,000 XP` ＆ログインボーナス解禁）を100%維持しながらタイトル6ボタンとのバランスを改善する。
   - **出発前モーダル1行ルール帯（`.ob-rule-strip`）（案A採用）**: オンボーディング **未完了の新規プレイヤーのみ表示** し、完了後は非表示とする（`❓` ボタンからいつでもガイド参照可能）。
   - **未完了新規ユーザーへの誘導**: ボタン内タグを増やさず、**控えめな枠ハイライト（`.ob-target-glow`）＋モーダル上部1行ガイド（`.ob-inline-guide`）** で分かりやすく誘導する。
2. **要件②（計算・タイピング以外の全クエスト問題・選択肢の左揃え化）**:
   - 計算クエスト（数式表示）およびタイピングクエスト（専用入力画面）を除く **全11クエスト（クラシック6種＋アドベンチャー5種［全6クイズUI］）** の問題文と選択肢を **左揃え** に統一する。
   - **待機表示（`READY...` 等）（案A採用）**: カウントダウン中や読み込み中のステータス文字列のみ `.is-status-center` で中央揃えとし、実問題表示時に自動で左揃えへ切り替える。
   - 計算クエストは `#game-screen.mode-calc` により中央揃えを確実に保護する。

---

## 2. 機能要件詳細

### 2.1 要件①：UIスッキリ化＆プレイガイド情報集約
- **タイトル画面 (`#title-screen`)**:
  - 6ボタン内の `#ob-title-main-badge` / `#ob-title-gacha-badge` を撤去し、`.rich-btn-desc` を1行簡潔化。
  - `#onboarding-title-card` を3段スリム構成（ヘッダー・3ステップコンパクトピル・1行スリムCTA）へ刷新。
- **カテゴリーモーダル (`#cat-main-overlay`, `#cat-special-overlay`, `#cat-gacha-overlay`, `#cat-sync-overlay`, `#cat-guide-overlay`)**:
  - 全ボタンから2軸タグピル（`.ob-tag-group`, `.ob-tag`）を撤去。
  - 必要な状態通知バッジ（`!`, リベンジ残数, `収穫!`, `Day X`）およびタイピングの `【PC専用】` 注意のみ最小限維持。
  - `#cat-special-overlay` ヘッダーに `❓` ボタンを設置し、`GuideModule.open('mode_catalog')` へ直結。
  - `#cat-guide-overlay` に `🧭 どれから遊ぶ？モード早見表` ショートカットを追加。
- **出発前モーダル & リザルト画面**:
  - ボタンラベルの重複 `（おすすめ）` を整理。
  - 難易度折りたたみ（`.ob-difficulty-drawer`）内のボタンを1行ラベルにスッキリ化し、効果の簡潔な補足は `.ob-diff-note` へ分離。
  - `body.ob-completed .ob-rule-strip { display: none !important; }` でベテラン画面をスッキリ化。
  - リザルト画面「次の一手」ボタンラベルを1行の簡潔なアクション名へ整理。
- **プレイガイド (`GUIDE_DATA` / `GuideModule`)**:
  - 最上段カテゴリー `🧭 どれから遊ぶ？おすすめ早見表` とトピック `mode_catalog` を新設（おすすめルート＋全13モード＆育成5機能のレベル・時間めやす一覧、タップで詳細遷移）。
  - 全トピックに統一メタ情報（`meta.level`, `meta.time`）を追加し、一覧カードおよび詳細ヘッダー直下に整理表示。
  - アドベンチャー5モード（`paint`, `defense`, `tycoon`, `pocket`, `craft_survival`）に3行ビジュアル要約（`quickCards`）を追加し、全モード完備。

### 2.2 要件②：問題文・選択肢の左揃え化
- **クラシック系 (`css/quests.css`, `css/special-quest.css`)**:
  - `.question-box`: `display: flex; flex-direction: column; justify-content: safe center; align-items: stretch; text-align: left; padding: 10px 14px;`
  - `.choice-btn`: `display: flex; align-items: center; justify-content: flex-start; text-align: left; padding: 10px 12px; white-space: normal; overflow-wrap: break-word; word-break: normal;`
  - `#tb-ui-question`: 個別の `text-align: center;` を削除し `.question-box` の左揃えを継承。
  - 例外保護：`#game-screen.mode-calc .question-box` および `.question-box.is-status-center` は `align-items: center; justify-content: center; text-align: center;` を維持。
- **アドベンチャー5モード共通 (`css/adventure-common.css` ほか)**:
  - `.adv-q-box`: `display: flex; flex-direction: column; justify-content: safe center; align-items: stretch; text-align: left; padding: 8px 12px;`（`.is-status-center` 時は中央揃え）
  - `.adv-choice-btn`: `display: flex; align-items: center; justify-content: flex-start; text-align: left; padding: 6px 10px; white-space: normal; overflow-wrap: break-word; word-break: normal;`
  - 対象6クイズUI：ペイント (`#pt-q-box`)、キャッスル (`#td-question-text`)、ルーム (`.ty-q-box`)、カード (`#pk-quiz-question`)、クラフト昼 (`#cs-mining-q-box`)、クラフト夜 (`#cs-night-q-box`)。

---

## 3. 検証計画（Ver 12.1.0）
1. **静的検証**: 全JS `node --check`、全CSS波括弧バランス、全 `?v=12.1.0` および `sw.js` 一貫性チェック。
2. **Playwright E2E 自動検証（`320×568` / `360×640` / `414×896` / `1280×800`・ダーク＆ライト両テーマ）**:
   - 新規（未完了）・既存（完了済）両状態でボタン内常時タグピル0個・タイトル1行収容・スリム3ステップカード・ガイド早見表＆全トピック3行要約を確認。
   - 全13モードで複数行問題・選択肢の `text-align` および左端座標一致（対象11モード左揃え／計算・タイピング中央揃え維持／待機テキスト中央揃え）を数値検証。
