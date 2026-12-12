# STUDY QUEST RPG — Cloudflare Workers + D1 無料枠バックエンド (`workers/save-api`)

規模B（同時100人超・累計3,000人〜）へ拡大し、GASの30並列上限に近づいたタイミングで **クレジットカード不要・完全無料（￥0）・休止なし** のままセーブAPIを差し替えるための公式サーバー実装一式です（Ver 13.2.0 対応）。

- **問題・キャラ・イベント管理（CMS）＆ギフトコードは引き続き Google スプレッドシート＋GAS のまま 100% 維持** できます。
- **低学年フレンドリーな「ユーザーID単体認証」＋裏側フル保護**:
  - あいことばPIN・端末秘密鍵ブロックを廃止し、ユーザーIDのみ（またはIDカードのかんたんID入力QR）でどの端末からでも引き継ぎ可能。
  - **楽観ロック（`revision`）＋競合確認モーダル**：他端末の新しい保存データがある場合は「上書きして保存しますか？（はい／いいえ）」確認を表示し、承認時のみ `forceOverwrite: true` で上書き。
  - **異常値サニティチェック**（空インベントリ拒否・XP/Lv/所持数/天井検証）と **1世代自動バックアップ（`prev_data_json`）** は常に適用。
- **無料枠の上限（2026年時点・クレカ不要）**:
  - Cloudflare Workers Free: **10万リクエスト / 日**（超過時は一時制限のみで自動課金なし）
  - Cloudflare D1 (SQLite): **読取 500万行 / 日・書込 10万行 / 日・500MB×10DB**
  - **非アクティブ自動停止なし**（夏休み・冬休みでも停止しない）
  - **7日間自動 Time Travel バックアップ**（無料枠標準付帯）

---

## 導入前の必須確認（学校ネットワーク向け）

- 一部の学校フィルタ環境では `*.workers.dev` ドメインが遮断される場合があります。本番切替前に、対象学校の端末から `https://<your-worker>.workers.dev/health` へアクセスし `{"status":"ok","backend":"cloudflare-d1","authMode":"user-id-only",...}` が返ることを必ず確認してください。

---

## デプロイ手順（所要約5分・￥0）

```bash
cd workers/save-api

# 1. Cloudflare 無料アカウントへログイン（クレカ登録不要）
npx wrangler login

# 2. D1 データベース作成（出力される database_id を wrangler.toml へ貼り付け）
npx wrangler d1 create study-quest-db

# 3. スキーマ適用
npx wrangler d1 execute study-quest-db --remote --file=./schema.sql

# 4. （任意）GAS既存ユーザーの移行SQLを流し込む場合
node scripts/export-gas-to-d1.mjs --in ./gas_users_backup.json --out ./migration.sql
npx wrangler d1 execute study-quest-db --remote --file=./migration.sql

# 5. Workers へデプロイ
npx wrangler deploy
```

デプロイ完了後に表示される URL（例：`https://study-quest-save-api.<account>.workers.dev`）を、フロントエンドの [`js/state.js`](../../js/state.js) の `SAVE_API_URL` に設定するだけで無停止切替が完了します。

```js
// js/state.js
export const SAVE_API_URL = 'https://study-quest-save-api.<account>.workers.dev';
```

---

## バックアップ＆緊急復旧コマンド

```bash
# 直近7日以内の任意時点へ復元（Time Travel）
npx wrangler d1 time-travel info study-quest-db
npx wrangler d1 time-travel restore study-quest-db --timestamp="2026-12-12T00:00:00Z"

# ローカルへSQLダンプを定期退避
npx wrangler d1 export study-quest-db --remote --output=backup_d1.sql
```
