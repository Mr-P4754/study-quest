# 要件定義書⑬：規模B対応「￥0 限界突破」基盤・サーバー側認証＆データ保護（Ver 13.0.0 確定版）

- **対象リポジトリ**: `Mr-P4754/study-quest-rpg`（先行実装・プッシュなし確認待ち）→ 確認後 `Mr-P4754/study-quest` へ展開
- **配置先**: `docs/specs/13_req_zero_cost_scale_auth_v13.md`
- **ベースバージョン / リリースバージョン**: `Ver 12.4.0`（`ebc3c1c`） → **`Ver 13.0.0`**
- **ステータス**: **全設計方針 確定済み（ユーザー合意完了・全推奨案採用）**
- **確定方針**:
  1. **実装スコープ**: **案A採用** — Pillar 1（GitHub Pages 静的JSON配信＆GAS読込95%削減）＋ Pillar 2（クライアント認証v2・引き継ぎQR/PIN・楽観ロック・送信平準化）＋ Pillar 3（GAS 16シャード改良ガイド＆Cloudflare Workers+D1 無料サーバー一式）を一括実装。
  2. **引き継ぎ認証方式**: **案A採用** — IDカード内のローカル生成「引き継ぎQR（1タップ）」＋カメラ無しPC向け「任意4〜6桁あいことばPIN」のハイブリッド方式。
  3. **保守性リファクタタイミング**: **案A採用** — Ver 13.0.0（規模B基盤＆認証）を `study-quest-rpg` で実機確認・安定させてから、Ver 13.1.0 以降で `js/core/dom-utils.js` ＆ 大規模モジュール段階分割に着手。

---

## 0. 本番無停止・既存データ完全保全の4大安全保証

現在稼働中の本番 GAS および生徒セーブデータに対する懸念を完全に排除するため、以下4点をコード・手順書の両面で厳守する：

1. **フロントエンド先行リリースでの完全後方互換（ダウンタイム0秒）**:
   - クライアント送信の追加フィールド（`authSecret`, `baseRevision`, `pin`, `protocolVersion`）は旧 GAS では単純無視されるため、**現行GASを一切変更せずに Ver 13.0.0 フロントエンドを先行稼働可能**。
   - 静的JSON（`./data/manifest.json`）が存在しない環境では自動的に現行GASへフォールバック。`setPin` 等の新アクションも旧GAS応答（`無効なアクション`）を検知して安全に案内。
2. **既存 `Users` シートの非破壊設計（データ消失リスクゼロ）**:
   - GAS改良版は既存のセーブデータシートを **一切削除・列変更しない（読み取り専用アーカイブとして永続保持）**。
   - 新規の16シャードシート（`Users_0`〜`Users_f`）へ書き込み、未移行ユーザーの `load` 時のみ旧シートから自動フォールバック読込を行う。
3. **GAS ステージングURL先行検証 ＆ 3秒ロールバック**:
   - GASの「新しいデプロイ」で本番URLとは別のステージングURLを発行し、`study-quest-rpg` で事前検証完了後、本番デプロイのバージョン切替のみでダウンタイム0秒移行（問題時は旧バージョンへ3秒で即戻し可能）。
4. **ビルド時 GAS 取得の1並列直列スロットリング**:
   - `scripts/sync-static-data.mjs` は全12学年を **1並列・300ms間隔** で丁寧取得し、本番GASの30並列枠を圧迫しない。失敗時は現在公開中の GitHub Pages 静的JSONから自動保全。

---

## 1. Pillar 1：問題・マスターの静的JSON配信化（`REQ-CDN01`〜`03`）

- **`scripts/sync-static-data.mjs`**:
  - GASから `?action=master` および全12学年（`小1`〜`高3`）を直列取得し、`_site/data/manifest.json`・`_site/data/master.json`・`_site/data/grades/g01.json`〜`g12.json` を生成（Gitコミット非対象でリポジトリ肥大化ゼロ）。
  - 万一の秘匿キー混入防止（`giftCodes`/`users`/`authHash` 除去）と、GAS一時障害時の公開済みGitHub Pagesからのフォールバック保全を内蔵。
- **`.github/workflows/deploy-pages.yml`**:
  - `push` / `workflow_dispatch` に加え、`schedule`（毎日 04:00 JST = UTC 19:00）および `repository_dispatch`（`sync-gas-data`）を追加し、`build` ジョブ内で `_site/data/` を自動生成（`workers/`・`scripts/` は `_site` へ絶対に含めない）。
- **`js/api.js` / `sw.js`**:
  - `fetchData()` / `fetchGradeFromServer()` / `startIdleGradePrefetch()` を `./data/manifest.json` 優先の差分取得へ刷新（通常起動時の GAS 負荷 **25回 → 0回**）。
  - GASフォールバック時も全角/半角2重fetchを廃止し半角1回へ一本化。手動同期ボタン（`forceSyncGradeQuestions`）のみGAS直結を維持。
  - `sw.js` に `/data/*.json` 専用の `Network-First`（`sq-data-v1` オフラインフォールバック付）ハンドラを追加。

---

## 2. Pillar 2：サーバー側認証・データ保護プロトコル v2（`REQ-AUTH01`〜`05`）

- **`js/state.js`**:
  - `SAVE_API_URL = API_URL`（Cloudflare切替時はこの1行のみ変更）、`STATIC_DATA_BASE_URL = './data'`、`GRADE_STATIC_FILE_MAP` を定義。
  - 256bit 乱数トークン `sq_auth_secret`（`generateAuthSecret()` / `getAuthSecret()` / `setAuthSecret()`）と楽観ロック連番 `sq_save_revision`（`getSaveRevision()` / `setSaveRevision()`）を管理。
- **`js/api.js`**:
  - `createSavePayload()` に `authSecret`, `baseRevision`, `protocolVersion: 2` を添付。
  - `CloudSyncQueue`: `SAVE_API_URL` へ送信。自動同期に最小間隔（45秒）＋ジッター（0〜8秒）を導入し一斉送信スパイクを平準化（手動保存＆離脱時 `keepalive` は即時維持）。`revision` 更新および `REVISION_CONFLICT` / `AUTH_FAILED` ハンドリングを実装。
  - `setTransferPinApi(pin)`（4〜6桁数字PIN設定）および `downloadData(overrideParams)`（QRトークン復元／ID+PIN復元／旧GAS互換）を実装。
- **`js/ui-manager.js` / `js/special-quest-engine.js` / `index.html`**:
  - `#sync-overlay` に「🔐 引き継ぎあいことば（4〜6桁PIN）設定」「あいことばPIN入力欄」「📷 引き継ぎQRを読み取る」を追加。
  - `generateAndDownloadIdCard()` にローカル生成の引き継ぎQR（`sq_xfer:1:<userId>:<authSecret>`）をCanvas直接描画し、秘密カギ保護注記を明記。

---

## 3. Pillar 3：デュアル・バックエンド整備（`REQ-BE01`〜`03`）

- **`docs/GAS_SCALE_AUTH_GUIDE.md`**:
  - Step 0（スプレッドシート丸ごとバックアップ）から、既存シート非破壊の16シャード（`Users_0`〜`Users_f`）保存・SHA-256認証・PIN総当たりロック（5回失敗で15分停止）・`revision`楽観ロック・異常値サニティチェック・1世代`prev_data`退避・GitHub静的JSON即時トリガー・ステージング検証＆3秒ロールバック手順までを完全収録。
- **`workers/save-api/`**（Cloudflare Workers + D1 完全無料サーバー実装一式）:
  - `wrangler.toml`, `schema.sql`, `src/index.js`, `scripts/export-gas-to-d1.mjs`, `README.md`
  - 依存ゼロ・Web Crypto API・SQLiteトランザクションで同一の v2 プロトコル（`save`, `load`, `setPin`, `health`）を実装。Node 24 インメモリD1モックによる自動テストで全動作をCI検証。
