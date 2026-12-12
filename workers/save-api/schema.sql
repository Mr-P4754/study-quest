-- ============================================================================
-- STUDY QUEST RPG - Cloudflare D1 (SQLite) スキーマ定義 (Ver 13.2.0)
-- ユーザーID単体認証 + 楽観ロック(revision) + 1世代自動バックアップ(prev_data_json)
-- 実行例: npx wrangler d1 execute study-quest-db --remote --file=./schema.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    user_id TEXT PRIMARY KEY,
    revision INTEGER NOT NULL DEFAULT 1,
    data_json TEXT NOT NULL,
    prev_data_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_updated_at ON users (updated_at);
