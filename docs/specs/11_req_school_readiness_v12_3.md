# 要件定義書⑪：学校・教育現場対応＆品質基盤強化（Ver 12.3.0 確定版）

- **対象リポジトリ**: `Mr-P4754/study-quest-rpg`（先行実装・プッシュなし確認待ち）
- **配置先**: `docs/specs/11_req_school_readiness_v12_3.md`
- **ベースバージョン / リリースバージョン**: `Ver 12.2.1`（`34ca2df`） → **`Ver 12.3.0`**
- **ステータス**: **全設計方針 確定済み（ユーザー合意完了）**
- **確定方針**:
  1. **QR読取ライブラリ `jsQR`（REQ-QR03）**: **案A採用** — 生成エンコーダ（`js/lib/qr-encoder.js`）に加え、読取ライブラリ `js/lib/jsQR.min.js`（v1.4.0, Apache-2.0）もリポジトリ内へ同梱し、QR生成・読取を100%自己完結化。
  2. **デイリーコンプ緩和方式（REQ-DM01）**: **案A採用** — 全端末共通で「全9種中 7種達成でコンプリート（`MISSION_COMPLETE_REQUIRED = 7`）」。`typing` へ PC向け・スキップ可ラベルを併記し、進捗サマリーカード＆通知バッジ連動を追加。
  3. **CI自動テスト（REQ-CI01〜04）**: Node.js 22 標準ランナー（`node:test`）によるゼロ依存テスト群を `tests/` へ常設し、`ci.yml` および `deploy-pages.yml`（デプロイゲート＋公開物ステージング）へ統合。
  4. **MP3遅延キャッシュ（REQ-SW01〜04）**: `PRECACHE_ASSETS` からMP3を除外し、専用永続キャッシュ `sq-audio-v1`＋HTTP `Range`（`206 Partial Content` / `416`）完全対応ハンドラを実装。
  5. **反映フロー**: `study-quest-rpg` へ先行実装（`git push` は行わずローカル確認待ち）。

---

## 1. ① QRコード完全ローカル生成＆読取同梱（`REQ-QR01`〜`REQ-QR03`）

### REQ-QR01：ゼロ依存ローカルQRエンコーダ（`js/lib/qr-encoder.js`）
- ISO/IEC 18004（QR Code Model 2）Byteモード（UTF-8完全対応）・Version 1〜40 自動選定・ECC `L/M/Q/H`・最適マスク評価（N1〜N4）をゼロ依存ESMで実装。
- `encodeQrMatrix(text, options)` / `generateQrSvg(text, options)` / `generateQrSvgDataUri(text, options)` を提供。
- 既定は ECC `M`、420 bytes 超の長尺URLは自動で ECC `L` へ切替（カメラ読取性優先）。白背景 `#ffffff` ＋ 4モジュール余白を明示し、水平ランレングス結合でSVGを軽量化。

### REQ-QR02：全QR表示モーダルのローカル置換
- `js/qr-share-core.js`（アドベンチャー5種統一QR）および `js/special-quest-engine.js`（チームバトル対戦QR）から `api.qrserver.com` を完全撤去し、`generateQrSvgDataUri()` へ置換。

### REQ-QR03：QR読取ライブラリ `jsQR` のローカル同梱
- `js/lib/jsQR.min.js`（`jsqr@1.4.0`）を同梱し、`index.html` の `<script>` および `sw.js` の `PRECACHE_ASSETS` から外部 `cdn.jsdelivr.net` 依存を完全撤去。

---

## 2. ② タブレット・スマホ向けデイリーミッション緩和（`REQ-DM01`〜`REQ-DM04`）

### REQ-DM01：コンプリート必要数の定数化と共通判定
- `js/state.js` に `export const MISSION_COMPLETE_REQUIRED = 7;` を定義。
- `js/gacha-shop.js` に `export function getMissionCompletionSummary()` を追加し、達成数・必要数・達成可否・受取済状態を単一ロジックで算出。

### REQ-DM02：`claimAllClear()` の厳格検証
- `completedCount >= MISSION_COMPLETE_REQUIRED`（7以上）かつ未受取時のみ `MISSION_ALL_CLEAR`（60,000 XP）を付与し、保存＋クラウド同期を実行。6個以下および二重受取は拒否。

### REQ-DM03：進捗サマリーカード常時表示＆PC向けラベル
- `renderMissions()` 先頭にコンプリート進捗カード（進捗バー・残り個数・達成時受取ボタン・受取済表示）を常時表示（`css/components.css` にてスタイリング）。
- `typing` ミッション行へ `🖥️ PC向け・スキップ可` タグを併記。

### REQ-DM04：通知バッジのコンプ報酬連動
- `updateMissionBadge()` で `isCompleteReady && !isAllClearClaimed` を `+1` 計上し、コンプ報酬未受取時に `#mission-badge`／`#badge-achievement` を点灯させる。

---

## 3. ③ CI自動テスト組み込み（`REQ-CI01`〜`REQ-CI04`）

### REQ-CI01：静的品質＆バージョン同期テスト（`tests/static-integrity.test.mjs`）
- 全JS・`sw.js` の `node --check` 構文検証、全CSSの括弧整合、全ESM名前付き import/export 整合、`index.html`・`sw.js`・全JSの `?v=X.Y.Z`＆`CACHE_NAME`＆`PRECACHE_ASSETS` 実在整合、禁止パターン（`debugStudyel`, `api.qrserver.com`, 外部 `jsQR`, 旧 `isEvolved && customValue`, スタディエル `.split('_')`, `PRECACHE_ASSETS` 内 `.mp3`）ゼロ検証を自動化。

### REQ-CI02：コアロジック回帰テスト（`tests/regression-core.test.mjs`）
- `tests/helpers/dom-mock.mjs` 上で実ESモジュールをロードし、Ver 12.2.1 監査修正23要件＋Ver 12.3.0 新機能（ローカルQR＋同梱 `jsQR` 往復復号、デイリー 6/9拒否・7/9許可・バッジ連動、SW音声 `Range`/206/416/503・`activate` 永続保持）を全件自動検証。

### REQ-CI03：GitHub Actions ワークフロー（`.github/workflows/ci.yml` / `deploy-pages.yml`）
- `ci.yml`: `push` / `pull_request` で Node.js 22 にて `node --test tests/*.test.mjs` を実行。
- `deploy-pages.yml`: `test` ジョブ通過（`needs: test`）を本番Pagesデプロイの必須ゲートとし、本番配信アセットのみを `_site/` へステージングして公開（`tests/`・`docs/` を公開領域から除外）。

### REQ-CI04：ローカル実行コマンド
- `node --test tests/*.test.mjs`（外部 `npm install` 不要）。

---

## 4. ④ MP3遅延キャッシュ化（`REQ-SW01`〜`REQ-SW04`）

### REQ-SW01：`PRECACHE_ASSETS` 除外＆永続キャッシュ `sq-audio-v1` 分離
- `sw.js` の `PRECACHE_ASSETS` から `'./bgm/おさかなシャトル.mp3'` を除外し、`AUDIO_CACHE_NAME = 'sq-audio-v1'`（上限10件）を独立管理。`activate` 時は `sq-static-*` の旧版のみ破棄し、`sq-audio-v1` はアプリ更新を跨いで保持。

### REQ-SW02：オンデマンド遅延キャッシュ＆HTTP `Range`（206）完全対応
- 同一オリジンの `/bgm/` および `.mp3/.ogg/.m4a/.wav` に対し `handleAudioRequest(req, event)` で処理：
  - キャッシュヒット＋`Range` あり：`ArrayBuffer` を厳密スライスして `206 Partial Content`（不正範囲は `416`）を返却（iOS Safari / Chrome ループ再生完全対応）。
  - キャッシュヒット＋`Range` なし：`200 OK`（`Accept-Ranges: bytes`）返却。
  - キャッシュミス：通常 `fetch(req)` を即返却しつつ、`event.waitUntil` ＆インフライト排他で Range 無し完全GETを `sq-audio-v1` へバックグラウンド保存。
  - オフライン＆未キャッシュ：`503` を返却し、`playBGM()` の MML 電子音フォールバックへ委譲。

### REQ-SW03：ミュート時通信ゼロ＆停止後誤フォールバック防止
- `js/utils.js` の `playBGM()` で `audio.preload = 'auto'` を設定し、`triggerFallback` に `currentBgmAudio !== audio || runtimeState.isMuted` ガードを追加。

### REQ-SW04：バージョン同期
- `index.html`, `sw.js`, 全 `js/**/*.js` を `Ver 12.3.0`（`?v=12.3.0`, `sq-static-v12.3.0`）へ統一し、更新履歴を追記。
