# 新規5ゲームモード 共通アーキテクチャ・基盤要件定義書

- **対象リポジトリ**: `Mr-P4754/study-quest-rpg`（ベースバージョン: Ver 10.6.0）
- **配置先**: `docs/specs/`
- **対象ユーザー**: 小学2〜6年生（および全12学年対応）
- **位置づけ**: 採用された新規5ゲームモード（①スタディ・ディフェンス、②クラフト＆ナイト・サバイバル、③スタディ・タイクーン、④ペイント・テリトリー、⑤スタディ・ポケット）を、既存コアゲームシステムと破綻なく統合・保守・拡張するための共通基盤要件を定義する。

---

## 1. 全体構成・確定開発ロードマップ

5モードを同時に一括実装すると既存コード（[`js/main.js`](../../js/main.js), [`js/state.js`](../../js/state.js), [`index.html`](../../index.html)）への影響範囲が過大になるため、**Phase 0 で共通アダプタ層を切り出し、確定した推奨順序で段階的に実装・リリース**する。

```mermaid
flowchart LR
    P0["Phase 0: 共通基盤\nquiz-adapter / qr-share-core / UI2タブ化"]
    P1["Phase 1: 案④\nペイント・テリトリー\n(最速リリース・チームバトル資産流用)"]
    P2["Phase 2: 案①\nスタディ・ディフェンス\n(目玉・控えキャラ総動員)"]
    P3["Phase 3: 案③\nスタディ・タイクーン\n(完全学習連動・推し活基地)"]
    P4["Phase 4: 案⑤\nスタディ・ポケット\n(ターン制戦略カード)"]
    P5["Phase 5: 案②\nクラフト＆ナイト・サバイバル\n(集大成・昼夜拠点防衛)"]

    P0 --> P1 --> P2 --> P3 --> P4 --> P5
```

| Phase | 対象 | 想定バージョン | 主な狙い |
| :--- | :--- | :--- | :--- |
| **Phase 0** | 共通基盤（クイズアダプタ・統一QR・メニュー2タブ化・セーブ枠確保） | Ver 11.0.0-alpha | 5モード間の重複コード根絶・既存モード無影響保証 |
| **Phase 1** | 案④『ペイント・テリトリー』 | Ver 11.0.0 | 短期間で高爽快感の新モードを投入し共通基盤を実戦検証 |
| **Phase 2** | 案①『スタディ・ディフェンス』 | Ver 11.1.0 | ガチャ所持キャラ全員が活躍する看板モードを確立 |
| **Phase 3** | 案③『スタディ・タイクーン』 | Ver 11.2.0 | 完全学習連動の基地育成＆推し活・コレクション価値を底上げ |
| **Phase 4** | 案⑤『スタディ・ポケット』 | Ver 11.3.0 | 焦らず解けるターン制・高難度単元対応モードを追加 |
| **Phase 5** | 案②『クラフト＆ナイト・サバイバル』 | Ver 11.4.0 | 昼夜サイクル×教科別クラフトの大型継続コンテンツを完成 |

---

## 2. 共通アーキテクチャ要件（Phase 0）

### 2.1 共通クイズアダプタ（新規: `js/quiz-adapter.js`）
既存では [`js/quest-normal.js`](../../js/quest-normal.js) と [`js/special-quest-engine.js`](../../js/special-quest-engine.js) に問題抽出・シャッフル・正誤記録・スタディエル/ファーム通知が分散している。新規5モードでは以下を統一APIとして提供する。

| API関数 | 仕様 |
| :--- | :--- |
| `loadQuestionPool({ grade, subject, unit, includeCalc })` | `window.ensureGradeLoaded(grade)` 実行後、[`rawData.questions`](../../js/state.js) から条件一致する4択問題（`choices.length >= 2` かつタイピング除外）を抽出してシャッフル返却。`includeCalc` 指定時または問題数不足時は [`generateCalcQuestion`](../../js/utils.js) によるフォールバック生成に対応。 |
| `pickNextQuestion(poolState)` | 重複出題を抑止しながら次問題を取得。一周した場合は再シャッフルし、`StudyelEngine.onQuestionStart(q)` を自動通知（対象モードのみ）。 |
| `recordAnswerResult({ question, isCorrect, timeLeft, maxTime, combo, hooks })` | 以下を一括処理して結果オブジェクト（`speedRatio`, `speedRank`, `gradeMultiplier`, `studyelXpMult`, `tycoonBcGained` 等）を返す。<br>1. `gameState.subjectStats` の正答率更新<br>2. 誤答時の `gameState.revengeList` 登録（`hooks.revenge === true` 時）<br>3. `StudyelEngine.onAnswer(isCorrect, question)`（`hooks.studyel === true` 時）<br>4. [`addFarmExp`](../../js/farm-engine.js) 呼び出し（`hooks.farm === true` 時）<br>5. `addTycoonQuizBc(question, speedRank)` 呼び出し（`hooks.tycoonBc === true` 時・Phase 3以降、基地へBC貯蔵）<br>6. `gameState.stats.totalCorrect` / `maxCombo` / `updateMissionProgress('correct', 1)` 更新 |
| `calcSpeedRank(timeLeft, maxTime)` | 解答速度を3段階に正規化：<br>・**FAST（速答）**: 残り時間 70%以上（係数 `1.5`）<br>・**NORMAL（通常）**: 残り時間 35%〜69%（係数 `1.0`）<br>・**SLOW（慎重）**: 残り時間 35%未満（係数 `0.7`） |

#### 全5モードの既存育成フック連携ポリシー

| モード | 成績表 (`subjectStats`) | リベンジ登録 (`revengeList`) | スタディエル育成 | キャラファームEXP | タイクーンBC貯蔵 | デイリーミッション |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| ① スタディ・ディフェンス | ○ | ○ | ○ | ○ | ○ | ○ |
| ② クラフト＆ナイト・サバイバル | ○ | ○ | ○ | ○ | ○ | ○ |
| ③ スタディ・タイクーン（フィーバー／怪盗戦） | ○ | ○ | ○ | ○ | 基地へ直接加算 | ○ |
| ④ ペイント・テリトリー | ○ | ○ | ○ | ○ | ○ | ○ |
| ⑤ スタディ・ポケット | ○ | ○ | ○ | ○ | ○ | ○ |

> [!NOTE]
> Phase 3 実装時に既存の通常クエスト・ランダム・タイピング・チームバトル（[`js/quest-normal.js`](../../js/quest-normal.js), [`js/special-quest-engine.js`](../../js/special-quest-engine.js)）の正解フックからも `addTycoonQuizBc(q)` を呼び出すことで、**どのモードで勉強してもタイクーン基地にBCが貯まる完全学習連動**を実現する（既存 [`addFarmExp`](../../js/farm-engine.js) と同一の設計思想）。

---

### 2.2 統一QRコード・URLシェア基盤（新規: `js/qr-share-core.js`）
既存の [`generatePartyPassword`](../../js/special-quest-engine.js) と `jsQR` スキャナーを汎用化し、サーバーレス（GitHub Pages静的配信のまま）で全モードのフレンド共有を実現する。

* **URLクエリ仕様**：
  * 新統一パラメータ: `?sq_share=<mode>:<version>:<base64url>`
    * `mode`: `td`（ディフェンス） / `craft`（サバイバル） / `tycoon`（タイクーン） / `paint`（ペイント） / `pocket`（ポケット）
    * `version`: スキーマ番号（初期 `1`）
  * **後方互換**: 既存の `?tb_pass=<base64>`（チームバトル）は [`js/main.js`](../../js/main.js) でそのまま維持する。
* **ペイロード制約**：
  * 小学生のスマホ/タブレットカメラで確実に読み取れるQR密度を担保するため、**エンコード後のURL全体は最大 400文字以内（JSON生データ約220バイト以内）** に収める。
  * キャラ名や説明文は含めず、配列形式のID・レア度・レベル・属性・アバター数値コード（`avCode` 9要素）のみを格納する。
* **共有機能UI**：
  * 「QR表示」「招待リンクをコピー」「カメラでQR読み取り」「コード貼り付け」の4手段を共通モーダルで提供し、カメラ非搭載PCでも確実に共有可能とする。

---

### 2.3 メニュー導線・UI統合要件（確定）
既存の `#title-screen` の **6ボタン構成を完全に維持**（[`index.html`](../../index.html)）し、小型スマホ（375×667px）での画面溢れを防ぐため、以下の導線を採用する。

* **変更対象**: [`index.html`](../../index.html) の `#cat-special-overlay`（「✨ スペシャルクエスト」）内を **2タブ切替構成** に拡張する。
  * **タブ1「⚔️ クラシック」**: チームバトル / 探索 / サバイバル / 計算クエスト / リベンジ（既存5種を完全維持）
  * **タブ2「🎮 アドベンチャー」**:
    1. 🎨 ペイント・テリトリー（Phase 1）
    2. 🏰 スタディ・ディフェンス（Phase 2）
    3. 🏠 スタディ・タイクーン（Phase 3）
    4. 🃏 スタディ・ポケット（Phase 4）
    5. 🏕️ クラフト＆ナイト・サバイバル（Phase 5）
  * ※未実装Phaseのモードは実装完了するまでボタン非表示（またはリリース順に追加）とし、動作しない仮ボタンを本番に残さない。
* **バッジ通知統合**: [`js/ui-manager.js`](../../js/ui-manager.js) の `updateCategoryBadges` に「タイクーンの未回収BC貯蔵あり／怪盗ボーナスチャンス発生中」「サバイバルの中断データあり」等の通知バッジ連携を追加可能とする。
* **プレイガイド統合**: 各モード実装時に [`js/state.js`](../../js/state.js) の `GUIDE_DATA`（`special` カテゴリ）へ遊び方トピックを追加し、各モード画面右上の `❓` ボタンから `GuideModule.open('<topicId>')` を直接開けるようにする。

---

## 3. データ永続化・クラウド同期要件（64KB制約対策）

[`js/api.js`](../../js/api.js) の `CloudSyncQueue` はページ離脱時に `fetch(..., { keepalive: true })` を使用する。ブラウザ仕様上 **`keepalive` リクエストのボディ上限は 64KB** であるため、新規5モードの永続データ合計が肥大化しないよう厳格にサイズを管理する。

### 3.1 `gameState` 拡張キーとサイズ予算

| 追加キー (`gameState.*`) | `localStorage` キー | 想定サイズ上限 | 保存内容の概要 |
| :--- | :--- | :---: | :--- |
| `gameState.paint` | `sq_paint` | 約 0.4 KB | 最高塗り面積率、難易度別勝利数、連勝記録、カラーテーマ |
| `gameState.defense` | `sq_defense` | 約 0.6 KB | デッキ最大6枠ID、最高到達ステージ、ステージ別★評価、エンドレス最高WAVE |
| `gameState.tycoon` | `sq_tycoon` | 約 1.4 KB | 所持BC、学習連動の未回収貯蔵BC、転生回数、解放区画数、配置配列（最大16枠）、解放テーマ、怪盗チャンスフラグ、訪問スタンプ帳（最大30件） |
| `gameState.pocket` | `sq_pocket` | 約 0.5 KB | カードデッキ6枚ID、勝利数、ランクポイント、連勝記録 |
| `gameState.survivalCraft` | `sq_survival_craft` | 約 1.8 KB | 進行中ラン（経過日数、拠点HP、資源3種、7×7グリッド疎配列、見張りキャラID）、最高生存日数、累計生存夜数 |
| **新規5モード合計** | — | **約 4.7 KB** | 既存セーブデータと合算しても 64KB 上限に対し十分な余裕を維持 |

### 3.2 セーフガード・マイグレーション必須項目
1. [`js/state.js`](../../js/state.js) の `loadSaveData()` にて、未定義キーや破損JSONであっても必ず安全なデフォルトオブジェクトへフォールバックすること。
2. [`js/state.js`](../../js/state.js) の `saveGame()` の二重バックアップ `sq_save_backup` に全5キーを含めること。
3. [`js/api.js`](../../js/api.js) の `createSavePayload()` と `downloadData()` に全5キーを双方向追加し、既存ユーザー（新キーを持たないクラウドデータ）の復元でもエラーを起こさないこと。
4. 既存の安全ガード（`charaInventory` が空なら保存中断）を全モードから遵守すること。

---

## 4. 非機能要件（NFR）

| 区分 | 要件詳細 |
| :--- | :--- |
| **対象端末・レスポンシブ** | スマートフォン縦画面（最小幅 360px / 高さ 640px）、iPad/Chromebook タブレット、PCブラウザのすべてでスクロール崩れ・ボタン重なりが発生しないこと。タップ対象は最小 **44×44px** を確保。 |
| **テーマ両対応** | [`css/base.css`](../../css/base.css) のダークテーマおよび `body.theme-light`（ライトテーマ）の両方で、WCAG AA相当（コントラスト比4.5:1以上）の視認性を確保すること。 |
| **小学生向けUX・教育的安心設計** | ・フォントは既存の `BIZ UDPGothic` を継承。<br>・小2でも直感的に分かる絵文字アイコン＋短い日本語ラベル（難読漢字にはひらがな／カタカナ併用）を使用。<br>・**完全安心設計**: どのモードでも敗北や怪盗襲来によって所持キャラ・所持XP・持ち物・貯めたBCを失わないこと。<br>・**完全学習連動**: オフライン放置稼ぎを排除し、すべての成長・生産が「クイズを解く学習行動」に直結すること。 |
| **パフォーマンス** | Canvas描画モード（①ディフェンス、②サバイバル）は `requestAnimationFrame`＋デルタタイム制御（最大 `dt = 50ms` クランプ）を採用し、タブ非アクティブ復帰時の瞬間ワープやフリーズを防止すること。画像は [`getOptimizedImgUrl`](../../js/utils.js)（`thumb`）で事前キャッシュすること。 |
| **PWA / キャッシュ管理** | 各Phaseリリース時に [`sw.js`](../../sw.js) の `CACHE_NAME` と全JS/CSSクエリバージョン（`?v=11.x.0`）を更新し、新規ファイルを `PRECACHE_ASSETS` へ登録すること。 |
| **オーディオ制御** | 全モードで [`playSE`](../../js/utils.js) / [`playBGM`](../../js/utils.js) / [`stopBGM`](../../js/utils.js) とミュート状態（`runtimeState.isMuted`）を完全遵守し、タイトル復帰時に必ずBGM・タイマー・`requestAnimationFrame` を解放すること。 |
| **経済バランス整合** | 本編XPインフレを防ぐため、タイクーンBCからの本編XP直接交換は廃止し、各バトルモードの1プレイ期待XPは既存基準（1〜3分で 1,500〜8,000 XP 目安）の範囲内に収めること。 |

---

## 5. 各モード要件定義書インデックス

1. [案④『ペイント・テリトリー』要件定義書（Phase 1）](./04_req_paint_territory.md)
2. [案①『スタディ・ディフェンス』要件定義書（Phase 2）](./01_req_study_defense.md)
3. [案③『スタディ・タイクーン』要件定義書（Phase 3）](./03_req_study_tycoon.md)
4. [案⑤『スタディ・ポケット』要件定義書（Phase 4）](./05_req_study_pocket.md)
5. [案②『クラフト＆ナイト・サバイバル』要件定義書（Phase 5）](./02_req_craft_night_survival.md)
