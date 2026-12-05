# 要件定義書⑨：画像付き問題出題機能（敵エリアオーバーレイ表示・モード別出題制御）（Ver 12.2.0 確定版）

- **対象リポジトリ**: `Mr-P4754/study-quest-rpg`（先行実装・検証用。動作確認後に `Mr-P4754/study-quest` へ反映予定）
- **配置先**: `docs/specs/09_req_question_image_overlay.md`
- **リリースバージョン**: **Ver 12.2.0**
- **ステータス**: **全設計方針 確定済み（ユーザー合意完了）**
- **後方互換方針**: 既存の11列スプレッドシート・テキスト問題・セーブデータ・クラウド同期・QRコード・全13モードの動作を100%維持する。画像URLが未設定の問題は従来と完全に同一のUIで出題される。

---

## 1. 背景・目的と確定設計ポリシー（ユーザー合意済み）

### 1.1 背景・課題
都道府県・地図記号・図形（面積・角度・展開図）・グラフ・理科の実験器具・生物写真など、視覚情報を見て答える問題は現行仕様ではテキスト説明に頼らざるを得ない。本機能により、既存の技術スタック（Google ドライブ / スプレッドシート / GAS / IndexedDB SWR / Service Worker）を流用しつつ、画像を用いた問題出題を実現する。

### 1.2 確定ポリシー
1. **モード別出題制御（対応5モード／除外6モード／対象外2モード）**：
   - **対応（5モード）**：敵キャラ表示スペース（`#game-screen` の `.enemy-visual-box`）を共通利用する **通常クエスト・ランダム（未知の迷宮）・サバイバル・リベンジ・探索バトル** の全5モードで画像付き問題を出題する（表示UIも敵エリアオーバーレイ1方式に完全統一）。
   - **出題除外（6モード）**：アクション性の高い **スペシャルクエストのアドベンチャー5モードすべて（ペイント・ディフェンス・タイクーン・ポケット・クラフト）** および **チームバトル** では画像付き問題を自動除外し、テキスト問題のみで快適にプレイ可能とする。
2. **回答後の表示維持（正解・誤答とも次問題まで残す）**：
   - 正解時・誤答時（タイムアップ含む）のいずれも、**次の問題へ切り替わるまで問題画像オーバーレイを表示維持**し、「どの画像の問題だったか」を確実に確認・復習できるようにする。
3. **タップ拡大なし（閲覧専用・誤タップ防止設計）**：
   - 拡大モーダル（ズーム機能）は設けない。オーバーレイを閲覧専用（`pointer-events: none`）として誤タップ・UI干渉・タイマー不公平を構造上ゼロにし、**通常表示サイズそのものを最大限見やすく設計**する。
4. **GAS 問題画像URL一括取得ツールの同時実装**：
   - Google ドライブの問題画像フォルダ内のファイル名・サムネイル・貼付用URL・公開権限チェック結果を `SQ_Master` のスプレッドシートへ自動出力する運用補助スクリプト（`Question_Image_Helper.gs`）を合わせて作成する。

---

## 2. 全体アーキテクチャ・データフロー

```mermaid
flowchart LR
    GD["Google ドライブ\n問題画像フォルダ\n(閲覧公開)"] -->|"GAS URL一覧ツール\n自動抽出＋権限チェック"| LIST["SQ_Master\n『問題画像一覧』シート"]
    LIST -->|"URLコピー＆貼付"| SS["学年別スプレッドシート\nSQ_Questions_小1〜高3\n(L列: 画像URL)"]
    SS -->|"GAS buildGradeJson()\nURL自動正規化"| JSON["study_quest_q_学年.json\n(imageUrl: lh3.../d/ID)"]
    JSON -->|"SWR同期"| IDB["ブラウザ IndexedDB\n(SQ_QuestionDatabase)"]
    IDB -->|"モード別フィルタ\nallowImageQuestions"| QUIZ["出題エンジン\n・対応5モード: 画像込み出題\n・除外6モード: テキストのみ抽出"]
    QUIZ -->|"次1〜2問先読み\n& 出題〜回答後まで維持"| OVL["敵エリアオーバーレイ\nquiz-image-overlay.js\n(閲覧専用・拡大なし)"]
    OVL -->|"=s640-rw-lo-l85\nno-referrer"| SW["Service Worker\n(sq-img-v1 CORSキャッシュ)"]
    SW -->|"キャッシュ未ヒット時"| CDN["Google Drive CDN\nlh3.googleusercontent.com"]
```

---

## 3. 機能要件（FR）

### 3.1 データ層・Google ドライブ・GAS 改修

#### FR-01: Google ドライブ問題画像フォルダの運用仕様
- Google ドライブ上に問題画像専用フォルダ（推奨：`STUDY_QUEST_DATABASE/QuestionImages`、配下に教科・学年・単元サブフォルダ作成可）を用意する。
- 親フォルダの共有設定を **「リンクを知っている全員：閲覧者」** に設定する（配下の画像へ自動継承）。
- **推奨画像作成ガイドライン（拡大なし設計に最適化）**：
  - フォーマット：PNG / JPEG / WebP（透過PNGの黒線図形・白地図も白背景カードでくっきり表示）。
  - 余白を少なくトリミングし、図形・文字・記号を大きめに配置する（スマホ縦画面でも拡大不要で即判読できる視認性を確保）。
  - アスペクト比は `16:9` 〜 `4:3` 〜 `1:1` 推奨、容量は 1MB 以下目安。

#### FR-02: 学年別スプレッドシートの列拡張（11列 → 12列・100%後方互換）
- 全12学年スプレッドシート（`SQ_Questions_小1` 〜 `SQ_Questions_高3`）の通常教科シート末尾 **L列に `画像URL`（任意・空欄可）** を追加する。

| 列 | A | B | C | D | E | F | G | H | I | J | K | **L（新規）** |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **項目** | ID | 学年 | 単元 | 教科 | 問題文 | 正解 | 誤答1 | 誤答2 | 誤答3 | 解説 | 有効 | **画像URL** |
| **必須** | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | △ | ○ | **任意（空欄可）** |

- 受け入れURL形式は以下すべてを自動正規化する：
  - `https://drive.google.com/file/d/<ID>/view?usp=sharing` → `https://lh3.googleusercontent.com/d/<ID>`
  - `https://drive.google.com/open?id=<ID>` → `https://lh3.googleusercontent.com/d/<ID>`
  - `https://lh3.googleusercontent.com/d/<ID>` → そのまま維持
- 既存の11列シートでもエラーを起こさずテキスト問題として正常動作する。

#### FR-03: GAS ビルドスクリプト改修（`Code.gs` / `Question_Generator.gs`）
- **`Code.gs`（`SQ_Master`）**：
  - `buildGradeJson()` で L列（またはヘッダー名 `画像URL` / `imageUrl`）を読み込み、URLが存在する場合のみ `https://lh3.googleusercontent.com/d/<ID>` に正規化して `imageUrl` キーをJSONへ出力する。
  - 空欄時は `imageUrl` キー自体を出力しない（既存テキスト問題のJSONサイズ増加を0バイトに抑える）。
- **`Question_Generator.gs`（各学年シート）**：
  - `QUESTION_HEADERS` を12列（末尾 `'画像URL'`）へ拡張し、シート自動作成・ヘッダー修復・AI自動作問時にL列を破壊しないようにする。

#### FR-04: Google ドライブ問題画像URL一括取得 GAS ツール（新規・同時作成）
- **配置先**：`SQ_Master` の GAS プロジェクト（新規スクリプトファイル `Question_Image_Helper.gs` として作成し、`Code.gs` の `onOpen()` メニューへ登録）。
- **メニュー項目**：スプレッドシート上部「**⚔️ STUDY QUEST**」メニューに以下を追加：
  1. **`🖼️ 問題画像URL一覧を更新`**: 指定フォルダ配下を走査し、`問題画像一覧` シートへ自動出力。
  2. **`⚙️ 問題画像フォルダIDを設定`**: GoogleドライブのフォルダURLまたはフォルダIDをスクリプトプロパティ（`QUESTION_IMAGE_FOLDER_ID`）へ保存（初回未設定時は自動プロンプト）。
- **出力シート仕様（シート名：`問題画像一覧`、存在しなければ自動作成）**：

| 列 | ヘッダー | 出力内容 |
| :---: | :--- | :--- |
| A | フォルダパス | ルートからの相対パス（例: `社会/小4_都道府県`）— サブフォルダ再帰走査対応 |
| B | ファイル名 | 画像ファイル名（例: `01_hokkaido.png`） |
| C | プレビュー | `=IMAGE("https://lh3.googleusercontent.com/d/<ID>")`（行高さを自動調整して目視確認可能に） |
| D | 画像URL（貼付用） | 正規化済み `https://lh3.googleusercontent.com/d/<ID>`（そのまま問題シートL列へコピー＆貼付） |
| E | ファイルID | Google ドライブのファイルID |
| F | 公開状態 | `✅ 公開OK`（リンク閲覧可）／ `⚠️ 未公開（要共有設定）`（権限漏れによる表示エラーを事前検知） |
| G | 更新日時 | ファイルの最終更新日時（`yyyy/MM/dd HH:mm`） |

- **対象MIMEタイプ**：`image/png`, `image/jpeg`, `image/webp`, `image/gif`, `image/svg+xml`（ゴミ箱内ファイルは除外）。
- **完了通知**：取得件数と未公開ファイル件数（1件以上あれば警告メッセージ）をダイアログで通知する。

#### FR-05: フロントエンドデータ正規化（[`js/api.js`](../../js/api.js) / [`js/utils.js`](../../js/utils.js)）
- [`js/api.js`](../../js/api.js) 内の `convertDriveUrl()` を [`js/utils.js`](../../js/utils.js) へエクスポート昇格し、共通利用する。
- `parseAndMergeGradeData()` にて各問題オブジェクトに `imageUrl` を正規化格納する（未設定時は `''`）。
- IndexedDB（`SQ_QuestionDatabase`）は構造変更なしでそのまま SWR 自動同期・強制同期に対応する。

---

### 3.2 画像配信最適化・キャッシュ・タイマー公平性

#### FR-06: 問題画像専用URL最適化バリアント（[`js/utils.js`](../../js/utils.js)）
既存の `getOptimizedImgUrl(url, variant)` に **`'quiz'`** バリアントを追加する（拡大機能廃止のため `'quizZoom'` は不採用）。

| variant | 生成パラメータ（Google Drive CDN） | 用途・狙い |
| :--- | :--- | :--- |
| `'quiz'`（新規） | `=s640-rw-lo-l85` | **問題画像表示専用**。元画像が高解像度（数MB）でも長辺640px・高品質WebP（数十KB）へ自動圧縮し、地図・図形の細部を鮮明に保ちながら高速表示する。 |
| `'raw'`（既存） | パラメータなし元URL | 最適化URL読み込み失敗時の自動フォールバック再試行（既存 `applySafeImgSrc()` を流用）。 |

#### FR-07: 先読みプリロード・Service Worker 拡張・タイマー公平性
- **先読みプリロード**：出題時、次の **1〜2問（`qIndex + 1`, `qIndex + 2`）** に `imageUrl` があれば、`new Image()`（`referrerPolicy = 'no-referrer'`）で `'quiz'` URLをバックグラウンド先読みし、切替時のチラつきをゼロにする。
- **Service Worker（[`sw.js`](../../sw.js)）**：既存の Google Drive CDN 専用 CORS キャッシュ（`handleDriveImageRequest`）をそのまま流用し、`IMG_CACHE_MAX_ENTRIES` を **`300` → `600`** へ拡張する。
- **タイマー公平性セーフガード**：未キャッシュ画像のロード中（`!img.complete`）は、オーバーレイ内に軽量ローディング表示を出し、**`onload` / `onerror` 完了または最大 2.5 秒のタイムアウト到達までタイマー減算を一時待機**する（キャッシュ済みなら待ち時間 0ms）。

---

### 3.3 モード別出題制御・全13モード確定マトリクス

#### FR-08: 全13モードの確定対応・出題除外マトリクス

| 区分 | モード名 | **画像問題ポリシー** | 具体的な挙動・配置先／除外理由 |
| :--- | :--- | :---: | :--- |
| **A. クラシック通常バトル系（5モード）** | 通常クエスト<br>ランダム（未知の迷宮）<br>サバイバル<br>リベンジ<br>探索バトル | **◎ 対応（敵エリアオーバーレイ）** | `#game-screen` の `.enemy-visual-box` 領域いっぱいに白地カードでオーバーレイ表示。UI仕様を1方式に完全統一。 |
| **B. チームバトル（1モード）** | チームバトル | **✕ 出題除外**<br>（`allowImageQuestions: false`） | 控え交替操作などアクション性を最優先とし、出題プールおよび出発前セレクトの双方から画像付き問題を自動除外。 |
| **C. スペシャルクエスト：アドベンチャー全5モード（5モード）** | ① ペイント・テリトリー<br>② スタディ・ディフェンス<br>③ スタディ・タイクーン<br>④ スタディ・ポケット<br>⑤ クラフト＆ナイト・サバイバル（昼・夜とも） | **✕ 出題除外**<br>（`allowImageQuestions: false`） | アクション性の高いアドベンチャー5モードはすべて一括除外。共通基盤 [`js/quiz-adapter.js`](../../js/quiz-adapter.js) 側で出題プールおよび教科・単元セレクトから画像付き問題を自動除外し、テキスト問題のみで快適にプレイ可能とする。 |
| **D. 専用形式（2モード）** | 計算クエスト<br>タイピングクエスト | **— 対象外** | 元々通常問題を使用しない専用形式。 |

#### FR-09: モード別出題除外フィルタの仕組み
1. **一元ポリシーマップ（`QUIZ_IMAGE_MODE_POLICY`）**：
   - 全モードの対応方式（`'overlay'` / `'exclude'`）を定数マップで宣言的に管理する。
   - 将来の新モード追加や方針変更を設定1行で安全に切り替えられる。
2. **アドベンチャー5モード一括除外（[`js/quiz-adapter.js`](../../js/quiz-adapter.js)）**：
   - 共通判定ヘルパー `hasQuestionImage(q)`（`isValidImgUrl(q?.imageUrl)`）を追加。
   - `loadQuestionPool()` に `allowImageQuestions = false`（アドベンチャー5モードの標準仕様）オプションを追加し、`false` 指定時は `!hasQuestionImage(q)` の問題のみ抽出する。
   - フォールバック（同学年全体緩和 → 全読み込み済み問題 → 計算4択フォールバック）にも同一の除外条件を一貫適用する。
   - `populateSubjectSelect()` および `populateUnitSelect()` にも `allowImageQuestions = false` を適用し、アドベンチャー5モードの出発前モーダルでは **テキスト問題が1問以上存在する教科・単元のみ** をドロップダウンへ表示する（画像専用単元を選んで0問になる事故を未然防止）。
3. **チームバトル除外（[`js/special-quest-engine.js`](../../js/special-quest-engine.js)）**：
   - `filterTbSubjects()`・`filterTbUnits()`・`startTeamBattle()` のすべてで `!hasQuestionImage(q)` を適用し、出題プールおよび出発前セレクトの双方から画像付き問題を完全に除外する。

---

### 3.4 UI/UX・表示ライフサイクル仕様

#### FR-10: 共通問題画像オーバーレイモジュール（新規：`js/quiz-image-overlay.js` / `css/quiz-image.css`）
敵エリアオーバーレイ描画・退避・プリロード・エラー処理を一元管理する共通モジュールを新設する（拡大機能は非搭載）。

```text
提供API:
- QUIZ_IMAGE_MODE_POLICY : Record<string, 'overlay' | 'exclude'>
- hasQuestionImage(question) : boolean
- showQuizImage(targetContainer, imageUrl, options) : Promise<{ loaded: boolean }>
- hideQuizImage(targetContainer, immediate = false) : void
- hideAllQuizImages() : void
- preloadQuizImages(questions, startIndex, lookahead = 2) : void
```

#### FR-11: 表示ライフサイクル（出題〜回答後維持〜次問題切替まで）

```mermaid
sequenceDiagram
    participant Game as クエスト進行
    participant Enemy as 敵キャラ表示領域
    participant Ovl as 問題画像オーバーレイ

    Game->>Enemy: 戦闘開始 / READY...
    Note over Enemy,Ovl: 敵キャラのみ表示（オーバーレイ非表示）
    Game->>Ovl: 画像付き問題を出題 (nextQuestion)
    Ovl->>Enemy: 背後敵キャラ減光
    Ovl-->>Game: 敵スペースへ問題画像をフェードイン(150ms)
    Game->>Game: 回答確定（正解 / 誤答 / タイムアップ）
    Note over Ovl: 正解時も誤答時もオーバーレイを表示維持！<br/>（どの画像の問題だったか確認可能）
    alt 敵撃破・ゲーム終了時
        Game->>Ovl: 撃破演出／リザルト遷移のため即座に非表示
        Enemy->>Enemy: 敵撃破フェードアウト演出 → リザルト画面
    else 次の問題へ進む場合
        alt 次問題も画像付き
            Game->>Ovl: 次の問題画像へスムーズに差し替え
        else 次問題はテキストのみ
            Game->>Ovl: オーバーレイをフェードアウト
            Enemy->>Enemy: 敵キャラ通常表示へ復帰
        end
    end
```

#### FR-12: 視認性最大化＆安全設計（拡大なし前提の最適化）
1. **浮遊アニメーション分離（静止表示の保証）**：
   - 現行 [`css/quests.css`](../../css/quests.css) で `.enemy-visual-box` に掛かっている `animation: float 3s ease-in-out infinite;` を内側の `.enemy-visual`（敵キャラ本体）へ移設する。
   - 親 `.enemy-visual-box` を `position: relative;` の静止コンテナとすることで、**敵キャラは従来どおり浮遊しつつ、問題画像オーバーレイは完全に静止してピタッと表示**される。
2. **閲覧専用・誤タップ防止（`pointer-events: none`）**：
   - タップ拡大機能を設けないため、オーバーレイ層は原則 `pointer-events: none` とする（エラー時の「🔄 再読み込み」ボタン表示時のみ、そのボタンだけ `pointer-events: auto`）。
3. **白地カードフレーム＆最大面積確保**：
   - ダークテーマでも透過PNGの黒線（都道府県シルエット・図形・グラフ）が100%くっきり見えるよう、画像ラッパーには両テーマ共通で **白背景（`#ffffff`）・角丸・枠線・ドロップシャドウ** を適用する。
   - 内側余白は最小限（`4px〜6px`）に抑え、`max-width: 96%; max-height: 100%; object-fit: contain;` でエリア面積を最大限に活用して拡大不要の視認性を確保する。
   - `.enemy-visual-box` に画像表示中クラス（`.has-q-image`）を付与し、問題文や4択ボタンを押し出さない範囲で高さを最大化（`min-height: clamp(110px, 20vh, 180px)` / `max-height: 30vh` 目安）する。
4. **エラー時フォールバック**：
   - `'quiz'` URL でエラー → 自動で `'raw'`（元URL）へ再試行。
   - `'raw'` でも失敗した場合 → ゲームを止めず、白地カード内に **`🖼️ 画像を読み込めませんでした`** ＋ **`🔄 再読み込み`** ボタンを表示し、クイズ進行を継続可能とする。
5. **確実なクリーンアップ**：
   - カウントダウン開始（`READY...`）、敵撃破確定、リザルト遷移、タイトル復帰（`backToTitle` 等）の全終了パスで `hideAllQuizImages()` を実行し、画像の残留を完全に防止する。

---

## 4. 変更対象ファイル一覧

| 区分 | ファイル | 変更概要 |
| :--- | :--- | :--- |
| **GAS（Drive管理）** | `SQ_Master` の `Code.gs` | `buildGradeJson()` に L列 `画像URL` 読込・正規化・非空時のみ出力を追加、`onOpen()` へ画像一覧メニュー登録 |
| **GAS（Drive管理・新規）** | `SQ_Master` の `Question_Image_Helper.gs` | 問題画像フォルダ再帰走査・`問題画像一覧` シート自動出力・公開権限チェック・フォルダID設定UI |
| **GAS（Drive管理）** | 各学年の `Question_Generator.gs` | `QUESTION_HEADERS` を12列対応へ拡張（L列 `画像URL` 保護） |
| **新規モジュール** | `js/quiz-image-overlay.js` | 共通問題画像オーバーレイ・モード別ポリシーマップ・`hasQuestionImage`・プリロード・エラー再試行管理 |
| **新規スタイル** | `css/quiz-image.css` | 敵エリアオーバーレイ・両テーマ対応CSS |
| **共通基盤** | [`js/utils.js`](../../js/utils.js) | `convertDriveUrl()` エクスポート化、`getOptimizedImgUrl()` へ `'quiz'` 追加 |
| **共通基盤** | [`js/api.js`](../../js/api.js) | `parseAndMergeGradeData()` での `imageUrl` パース＆正規化 |
| **共通基盤（アドベンチャー5モード一括除外）** | [`js/quiz-adapter.js`](../../js/quiz-adapter.js) | `loadQuestionPool` / `populateSubjectSelect` / `populateUnitSelect` へ `allowImageQuestions = false` フィルタを追加し、アドベンチャー5モードすべてから画像問題を一括除外 |
| **クラシック系（対応5・除外1）** | [`index.html`](../../index.html), [`css/quests.css`](../../css/quests.css), [`js/quest-normal.js`](../../js/quest-normal.js), [`js/battle-core.js`](../../js/battle-core.js), [`js/special-quest-engine.js`](../../js/special-quest-engine.js) | ・通常/ランダム/サバイバル/リベンジ/探索：浮遊アニメ移設＆敵エリアオーバーレイ接続<br>・チームバトル：`filterTbSubjects` / `filterTbUnits` / `startTeamBattle` で画像問題除外 |
| **PWA / ドキュメント** | [`sw.js`](../../sw.js), [`docs/DATABASE_SETUP_GUIDE.md`](../DATABASE_SETUP_GUIDE.md), [`docs/AI_QUESTION_GENERATION_GUIDE.md`](../AI_QUESTION_GENERATION_GUIDE.md) | `PRECACHE_ASSETS` へ新規2ファイル追加、`CACHE_NAME`・`?v=12.2.0` 更新、`IMG_CACHE_MAX_ENTRIES = 600`、12列仕様・GAS画像一覧ツール手順を追記 |

---

## 5. 非機能要件（NFR）＆検証計画

### 5.1 非機能要件
- **レスポンシブ保証**：`320×568` / `360×640` / `414×896` / `768×1024` / `1280×800` の全解像度で、画像オーバーレイ表示中に問題文・4択ボタン・敵HPバーが画面外へ溢れたり重なったりしないこと。
- **テーマ両対応**：ダークテーマ・ライトテーマ（`body.theme-light`）双方で白地カード・枠線・エラー表示のコントラスト比（WCAG AA 4.5:1以上）を確保すること。
- **セキュリティ**：すべての画像 `<img>` に `referrerpolicy="no-referrer"` を付与し、`isValidImgUrl()` で不正URLスキームを遮断すること。
- **セーブデータ影響ゼロ**：クラウド同期ペイロード（`keepalive` 64KB上限）へのサイズ増加は **0バイト**。

### 5.2 検証計画
1. **静的検証**：全JS `node --check`、全CSS波括弧バランス、全 `?v=12.2.0` および `sw.js` 一貫性チェック。
2. **フィルタ＆データ検証**：
   - GoogleドライブURL 3形式がすべて `lh3.googleusercontent.com/d/<ID>` → `=s640-rw-lo-l85` に変換されること。
   - 除外6モード（チームバトル・ペイント・ディフェンス・タイクーン・ポケット・クラフト）で出題プールに画像問題が1問も含まれないこと、および画像専用単元が出発前セレクトから安全に除外／フォールバックされること。
3. **Playwright E2E 自動検証**（`360×640` / `1280×800`、ダーク＆ライト両テーマ）：
   - 対応5モード（通常・ランダム・サバイバル・リベンジ・探索バトル）で敵エリアオーバーレイが表示され、レイアウト崩れ・浮遊揺れが発生しないこと。
   - **正解時・誤答時とも回答直後に画像が消えず、次問題遷移まで維持されること**。
   - 敵撃破・リザルト・ポーズ・タイトル復帰時にオーバーレイが残留しないこと。
   - 画像タップで拡大モーダル等が開かず（誤タップ干渉ゼロ）、無効URL時は代替UIが出てゲームが停止しないこと。
