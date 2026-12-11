# STUDY QUEST RPG — 現状再評価 ＆ 残課題改善 要件定義書（Ver 13.1.0）

- **対象リポジトリ**: `Mr-P4754/study-quest-rpg`（先行実装・確認後 `Mr-P4754/study-quest` へ展開）
- **基準コミット**: `b07b1fc`（Ver 13.0.0 ＋ 本番 GAS v4.0 稼働 ＋ Google Drive 最小権限化完了）
- **ステータス**: 確定・先行実装完了（`study-quest-rpg` ローカル検証済・プッシュ確認待ち）
- **確定方針**: Pillar 2＝**案A**（`gacha-shop` 4分割＋`api` 3分割＋`defense`/`craft` 定数＆設計図分離）、`REQ-ECO02`＝**案A**（現行価格維持＋高額許可証プログレスバー表示）

---

## 1. 権限引き締め完了時点の最新再評価

Googleドライブ権限の最小化（`SQ_Master`・`SQ_Questions_*`・JSON＝オーナー限定、`QuestionImages`＝`reader` のみ）完了により、**セキュリティ面の高優先度リスクはすべて解消**されました。

| 評価軸 | Ver 12.2.0 | Ver 13.0.0 (切替直後) | **現在（権限見直し後）** | 残る改善余地 |
|---|:---:|:---:|:---:|---|
| **企画・EdTechゲームデザイン** | 4.8 | 4.9 | **4.9 / 5.0** | 中盤〜終盤XP目標曲線の可視化／調整余地 |
| **小学生向けUX・教育現場配慮** | 4.3 | 4.8 | **4.8 / 5.0** | ショップ高額許可証の達成見通し表示 |
| **ゼロコスト運用・規模耐性** | 4.2 | 4.9 | **4.9 / 5.0** | 授業直前の即時反映（`GITHUB_DISPATCH_TOKEN` 任意連携） |
| **保守性・QA・セキュリティ** | 2.3 | 4.3 | **4.6 / 5.0** | ①巨大JSモジュール分割・重複ヘルパー掃除 ②ショップ購入5関数の価格改ざん防止 |
| **総合評価** | **A-** | **S** | **S（4.80 / 5.0）** | **Ver 13.1.0 完了で全軸 4.9〜5.0（S+）へ到達** |

### ソースコード実測で見つかった具体的な残課題（5点）
1. **重複ヘルパー＆冗長グローバル散在**:
   - `escapeHtml` / `escHtml` / `escapeGiftHtml` が **6ファイルに重複実装**、`getDefaultStudyelState` が [state.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/state.js) と [studyel-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/studyel-engine.js) に **2重定義**。
   - [main.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/main.js) の一括バインド（約385キー）とは別に、各モジュール末尾に `window.* =` の散在代入が **約70箇所** 残存。
2. **モノリシック巨大ファイルによる保守負荷**:
   - [defense-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/defense-engine.js)（3,726行）、[craft-survival-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js)（3,684行）、[gacha-shop.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/gacha-shop.js)（2,614行・**6ドメイン84エクスポート混在**）、[api.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/api.js)（1,832行・3責務混在）。
3. **ショップ購入5関数のクライアント側価格改ざん耐性不足（今回新規検出）**:
   - [gacha-shop.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/gacha-shop.js) の `buySlotPermit(slotIndex, cost)` / `buyFarmSlotPermit(targetSlot, cost)` / `buyItem(id, p)` / `buyAvatarItem(partKey, cost)` / `exchangeBook(type, cost)` が、呼び出し引数 `cost`/`p` をそのまま信頼して `gameState.xp -= cost` を実行しているため、コンソールから負数や `0` を渡すと無料購入・XP増殖が可能な状態。
4. **サブモジュール増設時のPWAオフライン漏れリスク**:
   - 新規JSファイルを追加した際、[sw.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/sw.js) の `PRECACHE_ASSETS` へ入れ忘れるとオフライン起動時にモジュール読込エラーになるが、現状CIで網羅検証していない。
5. **中盤〜終盤の目標ギャップ ＆ 即時反映運用のガイド補強**:
   - サブスロット許可証（500万／1,000万XP）・ファーム拡張（200万〜500万XP）に対して目標到達までの進捗が見えにくく、またGAS「🚀 ゲームに即時反映」から30秒でGitHub Pages静的JSONへ反映する `GITHUB_DISPATCH_TOKEN` の設定手順が簡略表記にとどまっている。

---

## 2. Ver 13.1.0 要件一覧（全4柱・12要件）

### Pillar 1：共通基盤ユーティリティ統合 ＆ 冗長グローバル整理
| ID | 要件 | 実装内容・受け入れ基準 |
|---|---|---|
| **REQ-REF01** | 共通ユーティリティ `js/core/dom-utils.js` の新設と重複統合 | `escapeHtml`・`toHalfWidth`・`toFullWidth`・`clamp`・`shuffleArray`・`formatJaNumber` を `js/core/dom-utils.js` に集約。`defense-engine.js` / `craft-survival-engine.js` / `paint-engine.js` / `pocket-engine.js` / `tycoon-engine.js` / `ui-manager.js` の重複エスケープ実装を共通インポートへ統一する。 |
| **REQ-REF02** | `getDefaultStudyelState` の単一ソース化 | `state.js` と `studyel-engine.js` の2重定義を解消し、単一モジュールから再エクスポートして定義ドリフトを防止する。 |
| **REQ-REF03** | モジュール内散在 `window.* =` の整理 | `main.js` の `Object.assign(globalScope, ...)` で既に公開済みの関数について、個別ファイル側の冗長な `window.xxx = xxx` 散在代入を安全に除去し、公開窓口を `main.js` へ一本化する（`index.html` の全 `onclick` 互換をCIで検証）。 |

### Pillar 2：大規模モジュールの段階分割（Facade パターン・破壊的変更ゼロ）
> [!IMPORTANT]
> **完全後方互換（Facade方針）**：既存の `js/gacha-shop.js`・`js/api.js`・`js/defense-engine.js`・`js/craft-survival-engine.js` の全 `export` シグネチャを 100% 維持し、`index.html` や他モジュール、既存テストからのインポートを一切壊さずに内部責務を分離します。

| ID | 対象ファイル | 分割構成（案A：推奨スコープ） | 効果 |
|---|---|---|---|
| **REQ-MOD01** | `js/gacha-shop.js`（2,614行・84 exports） | ・`js/shop/shop-system.js`（ショップ・許可証・アバター・書物交換）<br>・`js/shop/missions-titles.js`（デイリー・称号・ログインボーナス）<br>・`js/shop/held-items.js`（持ち物ガチャ・天井・着脱・売却・図鑑）<br>・`js/gacha-shop.js`（キャラガチャ・図鑑・ミキサー・強化進化転生＋Facade re-export） | 6ドメイン混在を解消し、本体を **約1,300行以下** へ半減 |
| **REQ-MOD02** | `js/api.js`（1,832行） | ・`js/api/question-cache-db.js`（IndexedDB スマートキャッシュ層）<br>・`js/api/cloud-sync-queue.js`（`CloudSyncQueue`・ペイロード生成＆保護ガード）<br>・`js/api.js`（認証v2・静的JSONミラー・マージ＋Facade re-export） | キャッシュ・送信キュー・API本体を3層分離（本体 **約1,150行**） |
| **REQ-MOD03** | `js/defense-engine.js`（3,726行）<br>`js/craft-survival-engine.js`（3,684行） | ・`js/adventure/defense-defs.js`（定数・ロール・キャノン・ステージ定義）<br>・`js/adventure/craft-defs.js`（施設・素材・敵マスター定義）<br>・`js/adventure/craft-blueprint.js`（疎配列シリアライズ・Base62 QR設計図） | 最大級2エンジンからデータ定義・純粋ロジックを分離し、見通し・単体テスト性を大幅向上 |
| **REQ-MOD04** | `sw.js` ＆ CI オフライン網羅ゲート | 全サブモジュールを `sw.js` `PRECACHE_ASSETS` へ登録（`?v=13.1.0` 統一）。`tests/static-integrity.test.mjs` に **`js/` 配下の全 `.js` ファイルが `PRECACHE_ASSETS` に含まれること** を強制チェックするテストを追加。 | 新規ファイル追加時のオフラインPWA漏れを恒久的に物理防止 |

### Pillar 3：ショップ経済整合性ハードニング ＆ 中〜終盤目標UX
| ID | 要件 | 実装内容・受け入れ基準 |
|---|---|---|
| **REQ-ECO01** | ショップ購入5関数の正規価格再計算（改ざん耐性強化） | `buySlotPermit`・`buyFarmSlotPermit`・`buyItem`・`buyAvatarItem`・`exchangeBook` の全5関数で、呼び出し引数 `cost`/`p` を無視し **必ずマスター定数から正規価格を算出**（不正ID・上限超過・XP不足時は確実に拒否）。コンソール経由の0円購入・負数XP増殖を完全封鎖。 |
| **REQ-ECO02** | 中盤〜終盤許可証の到達見通し改善（設計方針を確認後反映） | **案A（推奨・資産価値維持）**：現行価格（500万／1,000万XP・ファーム各枠）は維持しつつ、ショップ内の高額許可証カードに **「現在の達成率プログレスバー（例：あと 1,250,000 XP / 75%）」** を表示し、中盤の目標感・モチベーションを向上。<br>**案B（価格緩和併用）**：案Aの進捗バーに加え、サブスロット許可証Ⅰを `2,500,000 XP`・Ⅱを `6,000,000 XP`、ファーム第4〜10枠の係数を `300,000 × 枠番号` へ緩和。 |

### Pillar 4：即時反映運用ガイド整備 ＆ 回帰テスト拡充
| ID | 要件 | 実装内容・受け入れ基準 |
|---|---|---|
| **REQ-OPS01** | GAS → GitHub Pages 30秒即時反映の手順書完成 | [GAS_SCALE_AUTH_GUIDE.md](file:///home/antigravity/Mr-P4754/study-quest-rpg/docs/GAS_SCALE_AUTH_GUIDE.md) に Fine-grained PAT（最小権限：`Actions: Read and write` / `Contents: Read and write`）発行〜Apps Script「スクリプト プロパティ」登録〜動作確認までの具体的な手順を追記。 |
| **REQ-CI01** | `index.html` `onclick` ⇔ `main.js` 公開バインド網羅CI検証 | `index.html` 内の全 `onclick="fn(...)"` が `main.js` の `globalScope` バインドに実在することを自動テスト化し、分割リファクタ時のリンク切れを機械的に 0% 保証する。 |
| **REQ-CI02** | Ver 13.1.0 自動回帰テスト追加 | `dom-utils.js` 単体テスト、ショップ5関数の価格偽装拒否テスト、Facade全エクスポート互換テスト、`craft-blueprint.js` 往復圧縮テスト、`sw.js` 全JS網羅テストを `tests/` に追加し全テスト 100% PASS。 |

---

## 3. リスク管理 ＆ 反映フロー

- **ゼロダウンタイム＆完全互換**：セーブデータスキーマ（`localStorage`・GAS v4.0 16シャード）の変更は **一切なし**。既存プレイヤーのデータ・動作への破壊的影響ゼロ。
- **キャッシュ整合**：全HTML/CSS/JS/`sw.js` のクエリ文字列・キャッシュ名を `Ver 13.1.0`（`sq-static-v13.1.0`）へ一括同期。
- **反映フロー**：従来どおり `Mr-P4754/study-quest-rpg` へ先行実装（プッシュなしで確認待ち）→ 承認後にコミット＆プッシュ → `Mr-P4754/study-quest` へ展開。

---

## 4. 実装前の確認事項（2点）

1. **Pillar 2（モジュール分割）のスコープ**
   - **案A（推奨）**：上記 `REQ-MOD01〜03`（`gacha-shop.js` 4分割 ＋ `api.js` 3分割 ＋ `defense-engine.js` / `craft-survival-engine.js` の定数・設計図分離）を一括実施し、残る `pocket`/`tycoon`/`paint`/`ui-manager` は安定確認後に別イテレーション化。
   - **案B（最小）**：まず `dom-utils.js` 統合＋`gacha-shop.js` / `api.js` 分割＋ショップ価格改ざん防止のみ先行し、アドベンチャーエンジン群には今回触れない。
2. **`REQ-ECO02`（中盤〜終盤XP目標曲線）の方針**
   - **案A（推奨）**：既存プレイヤーの達成感・資産価値を守るため **価格は現行維持** とし、高額許可証に **達成率プログレスバー＆残りXP表示** を追加して目標感だけ改善する。
   - **案B**：進捗バー追加に加えて、サブスロット許可証Ⅰ/Ⅱおよびファーム拡張の必要XPも引き下げる。
