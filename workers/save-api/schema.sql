-- ============================================================================
-- STUDY QUEST RPG - Cloudflare D1 (SQLite) スキーマ定義
-- 実行例: npx wrangler d1 execute study-quest-db --remote --file=./schema.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    user_id TEXT PRIMARY KEY,
    -- 最大3端末の SHA-256(authSecret) を保持する JSON 配列（例: ["hex1","hex2"]）
    -- 旧GAS移行直後の未バインドユーザーは NULL とし、初回保存時に自動バインド
    auth_hashes TEXT,
    pin_salt TEXT,
    pin_hash TEXT,
    revision INTEGER NOT NULL DEFAULT 1,
    data_json TEXT NOT NULL,
    prev_data_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_updated_at ON users (updated_at);

CREATE TABLE IF NOT EXISTS pin_rate_limits (
    user_id TEXT PRIMARY KEY,
    fail_count INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
);
