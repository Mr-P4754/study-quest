# 要件定義書⑫：体感UXポリッシュ＆持ち物ガチャ救済・CI最新化（Ver 12.4.0 確定版）

- **対象リポジトリ**: `Mr-P4754/study-quest-rpg`（先行実装・プッシュなし確認待ち）
- **配置先**: `docs/specs/12_req_ux_polish_v12_4.md`
- **ベースバージョン / リリースバージョン**: `Ver 12.3.0`（`064bfdd`） → **`Ver 12.4.0`**
- **ステータス**: **全設計方針 確定済み（ユーザー合意完了）**
- **確定方針**:
  1. **持ち物ガチャ救済（REQ-HI01〜04）**: **案A採用** — 「10連10枠目 SR以上確定（20,000 XP）」「50連 UR確定天井（未所持優先）」「余剰持ち物の個別売却＆安全一括売却」に加え、**「👑 60,000 XP：持ち物 SSR以上確定 10連」** を併設。
  2. **デバウンス保存の適用範囲（REQ-PERF01〜03）**: **案A採用** — クイズ解答ホットパス4箇所すべて（タイクーンBC・ファームEXP・スタディエル記録・ミッション進捗）を `scheduleSaveGame(1500)`＋離脱時自動フラッシュへ統一し、`addTycoonQuizBc()` の裏画面DOM走査もスキップ。
  3. **カスタムモーダル完全統一（REQ-DLG01〜03）**: `showAppModal()` のFIFOキュー化・Enter/Escキー対応・`overlay-z950` 最前面化を実装し、全9ファイル 105箇所のネイティブ `alert()` / `confirm()` を `showAlert()` / `showConfirm()` へ完全移行＋CI再混入禁止チェック追加。
  4. **GitHub Actions 最新化（REQ-ACT01）**: Node 24 ネイティブ対応の公式最新メジャー（`checkout@v7`, `setup-node@v7`, `configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`）へ更新。
  5. **反映フロー**: `study-quest-rpg` へ先行実装（`git push` は行わずローカル確認待ち）。

---

## 1. ① クイズ中 `saveGame()` デバウンス化（`REQ-PERF01`〜`03`）

- **`js/state.js`**: `scheduleSaveGame(delayMs = 1500)` / `flushScheduledSave()` を追加。`saveGame()` 実行時に待機タイマーを自動クリア。ブラウザ環境では `pagehide`・`beforeunload`・`visibilitychange(hidden)` 時に `flushScheduledSave()` を自動実行しデータ損失ゼロを保証。
- **ホットパス4箇所移行**:
  - `js/tycoon-engine.js` `addTycoonQuizBc()`（＋非表示中 `updateCategoryBadges()` スキップ）
  - `js/farm-engine.js` `addFarmExp()`
  - `js/studyel-engine.js` `onAnswer()`
  - `js/gacha-shop.js` `updateMissionProgress()`
- バトル終了・消費・進化・転生・ミッション受取・クラウド同期時は従来どおり即時 `saveGame()` を維持。

---

## 2. ② ネイティブ `alert()` / `confirm()` のカスタムモーダル完全統一（`REQ-DLG01`〜`03`）

- **`js/ui-manager.js` `showAppModal()`**: FIFOキュー（`_appModalQueue`）で連続呼び出しの Promise 消失・メッセージ上書きを防止。`Enter`（OK）／`Escape`（キャンセル／alert時はOK）キー対応を追加。`#app-modal-overlay` を `.overlay-z950`（`z-index: 950`）へ昇格。
- **全9ファイル 105箇所の完全移行**: `quest-normal.js`, `gacha-shop.js`, `api.js`, `ui-manager.js`, `studyel-engine.js`, `special-quest-engine.js`, `quest-explore.js`, `onboarding.js`, `battle-core.js` の全ネイティブ呼び出しを `showAlert()` / `showConfirm()` へ統一（リロード・巣立ち・データ読込前・チームバトル通知等は適切に `await`）。
- **CIガード**: `tests/static-integrity.test.mjs` で `showAppModal` 内フォールバック以外の生 `alert(` / `confirm(` を 0 件検証。

---

## 3. ③ 持ち物ガチャ救済（SR+確定・UR天井・余剰売却・SSR確定10連）（`REQ-HI01`〜`04`）

- **`js/state.js` / `js/api.js`**: `HELD_ITEM_PITY_MAX = 50`, `HELD_ITEM_SELL_PRICES = { N: 500, R: 1000, SR: 2500, SSR: 6000, UR: 15000 }`, `gameState.heldItemPityCount`（`sq_held_item_pity`＋バックアップ＋クラウド同期対応、後方互換デフォルト0）を追加。
- **抽選仕様（`js/gacha-shop.js`）**:
  - 通常1回（2,000 XP） / 通常10連（20,000 XP：10枠目 SR以上確定 [SR 75% / SSR 20% / UR 5%]）。
  - **SSR以上確定 10連（60,000 XP）**: `rollGuaranteedHeldItemTenGacha()` — 10枠目が SSR 80% / UR 20% 確定。
  - **50連 UR確定天井**: 1枠ごとに `heldItemPityCount++`、50到達で UR 持ち物確定（未所持UR優先）＆0リセット。UR排出時も即0リセット。パネルに `#helditem-pity-info` を常時表示。
- **余剰売却（持ち物図鑑）**:
  - 装備中在庫（`getHeldItemAssignedCount`）は売却不可。
  - 個別売却 `sellHeldItem(itemId)`（未装備在庫1以上、最後の1個は明示警告）＋ 余剰一括売却 `sellExcessHeldItems()`（各1個＋装備分を手元に残し余剰分のみ一括XP還元）。

---

## 4. ④ GitHub Actions Node 24 対応（`REQ-ACT01`）

- `.github/workflows/ci.yml` および `.github/workflows/deploy-pages.yml` を `actions/checkout@v7`, `actions/setup-node@v7`（Node 24）, `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, `actions/deploy-pages@v5` へ更新。
