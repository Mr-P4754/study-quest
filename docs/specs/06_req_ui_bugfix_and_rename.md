# 要件定義書⑥：新規5モード UI不具合修正・夜明け残像修正・モード名改名（Ver 11.6.0 予定）

> [!IMPORTANT]
> 本要件定義書は **実装前の合意形成用** です。対象リポジトリは `/home/antigravity/Mr-P4754/study-quest-rpg` のみとし、既存のタイトル画面（6ボタン構成）・クラシック5モード・既存セーブデータおよびQRコード互換性は100%維持します。

---

## 1. 改修の背景と対象範囲

新規追加した5つのアドベンチャーモード（ペイント／ディフェンス／タイクーン／ポケット／クラフト＆ナイト）の実機確認において、以下の4点の課題が判明しました。本改修ではこれらを一括で根本解決します。

| # | 課題概要 | 主な影響範囲 | 優先度 |
|---|---|---|---|
| **①** | リザルト・セットアップ等のモーダルで「戻る／閉じる」ボタンがモーダル外へはみ出す → **縦並びに統一** | 全5モードのモーダル、共通QR共有モーダル | 高（操作不能リスク） |
| **②** | 一部ボタンで文字がボタン枠をはみ出している → **ボタンサイズに応じた文字サイズ調整＆安全折り返し** | 全5モードのモーダル／バトル画面／昼操作／ドック／チュートリアル | 高（視認性低下） |
| **③** | クラフト＆ナイトで朝になったとき、夜の最後の攻撃描写が盤面に残ったままになる | `js/craft-survival-engine.js`（夜間Canvas描画＆朝遷移） | 高（描画バグ） |
| **④** | 新規5モードの名前が難しく、小学4年生に遊び方が伝わりにくい → **分かりやすい名称へ改名** | `index.html`、`js/state.js`、`js/adventure-tutorial.js`、全5エンジン、仕様書 | 中（UX向上） |

---

## 2. 要件①：モーダル内ボタンのはみ出し修正＆縦並び統一

### 2.1 実コード調査による根本原因
- [layout.css](file:///home/antigravity/Mr-P4754/study-quest-rpg/css/layout.css#L8) の `.modal .menu-btn`（詳細度 `0,2,0`）が `width: 100%; flex: none; display: block;` を定義している。
- 一方、[adventure-common.css](file:///home/antigravity/Mr-P4754/study-quest-rpg/css/adventure-common.css#L287-L320) の `.adv-btn-row` および `.sq-share-btn-row` は `display: flex;`（横並び）のまま、子セレクタ `.adv-btn-row > button`（詳細度 `0,1,1`）で `flex: 1;` を指定していた。
- 詳細度で `.modal .menu-btn` が勝利するため、**横並びFlexコンテナ内に `width: 100%; flex: none;` のボタンが2個並ぶ**状態となり、2個目のボタン（「🏠 もどる」「🏠 タイトルへ」「閉じる」「🔑 コードをコピー」等）がモーダル右外へ完全にはみ出していた。

### 2.2 修正対象モーダル・ボタン行一覧（全13箇所）

| 対象モジュール | モーダルID | 現行クラス | 含まれるボタン例 |
|---|---|---|---|
| [paint-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/paint-engine.js#L603) | `#pt-setup-overlay` | `.adv-btn-row` | `📷 フレンドQR` / `閉じる` |
| [paint-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/paint-engine.js#L750) | `#pt-result-overlay` | `.adv-btn-row` | `⚙️ 設定へ` / `🏠 もどる` |
| [defense-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/defense-engine.js#L741) | `#td-setup-overlay` | `.adv-btn-row` | `📷 QR対戦 / 共有` / `閉じる` |
| [defense-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/defense-engine.js#L776) | `#td-deck-overlay` | `.adv-btn-row` | `💾 保存して戻る` / `もどる` |
| [defense-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/defense-engine.js#L912-L916) | `#td-result-overlay` | `.adv-btn-row` ×2 | `➡️ 次のステージ` / `🔄 もう一度` / `🏰 ステージ選択` / `🏠 タイトルへ` |
| [tycoon-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/tycoon-engine.js#L2639) | `#ty-friend-modal` | `.ty-qr-btn-row` | `📤 自分の基地QR` / `📷 友達のQRを読む` |
| [pocket-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/pocket-engine.js#L686) | `#pk-setup-overlay` | `.pk-btn-row` | `🃏 デッキ編成` / `📷 QR対戦・共有` |
| [pocket-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/pocket-engine.js#L742) | `#pk-deck-overlay` | `.pk-btn-row` | `💾 デッキを保存` / `もどる` |
| [pocket-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/pocket-engine.js#L907) | `#pk-switch-overlay` | `#pk-switch-footer.pk-btn-row` | 選択キャンセル／自動選択ボタン |
| [pocket-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/pocket-engine.js#L925) | `#pk-result-overlay` | `.pk-btn-row` | `🔄 もういちど` / `🃏 デッキ調整`（＋下に `🏠 もどる`） |
| [craft-survival-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L817) | `#cs-guard-modal` | `.adv-btn-row` | `配置を外す` / `閉じる` |
| [qr-share-core.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/qr-share-core.js#L229-L243) | `#sq-share-overlay` | `.sq-share-btn-row` ×2 | `📋 リンクをコピー` / `🔑 コードをコピー` / `📸 カメラを起動` |

### 2.3 改修仕様
1. **縦並びレイアウト統一**:
   - `.adv-btn-row`, `.pk-btn-row`, `.sq-share-btn-row`, `.ty-qr-btn-row` をすべて **`display: flex; flex-direction: column; gap: 8px; width: 100%; box-sizing: border-box;`** へ統一する。
2. **詳細度競合の完全解消**:
   - `.modal .adv-btn-row > .menu-btn`, `.modal .pk-btn-row > .menu-btn`, `.modal .sq-share-btn-row > .menu-btn`, `.modal .ty-qr-btn-row > .menu-btn` に対し、`width: 100%; max-width: 100%; flex: none; margin: 0; box-sizing: border-box;` を明示し、`.modal .menu-btn` との競合を根絶する。
   - [craft-survival.css](file:///home/antigravity/Mr-P4754/study-quest-rpg/css/craft-survival.css#L786-L794) および [pocket.css](file:///home/antigravity/Mr-P4754/study-quest-rpg/css/pocket.css#L56-L70) の旧横並び用ルールも縦並び仕様に統合整理する。
3. **縦長モーダルのスクロール保証**:
   - 新規5モードの全モーダル（`.modal` 内）に `max-height: 88dvh; overflow-y: auto; overflow-x: hidden; box-sizing: border-box;` を保証し、ボタン縦並び後も画面最下部が切れずスムーズにスクロール・タップできる状態を維持する。

### 2.4 受入基準
- 画面幅 `320px`・`360px`・`414px`（縦長モバイル）において、全13箇所のモーダル内すべてのボタンが **親 `.modal` の境界（left/right）内に100%収まり、縦方向に綺麗に整列している** こと。
- 既存クラシックモードのモーダル（`.modal-btn-grid` 等）には一切影響を与えないこと。

---

## 3. 要件②：ボタン文字のはみ出し解消＆サイズ連動フォント調整

### 3.1 実コード調査による根本原因
1. [base.css](file:///home/antigravity/Mr-P4754/study-quest-rpg/css/base.css#L270) の `.menu-btn` が **`white-space: nowrap;`** を持ち、[layout.css](file:///home/antigravity/Mr-P4754/study-quest-rpg/css/layout.css#L8) の `.modal .menu-btn` が **`font-size: 1.1em; padding: 12px;`** を強制適用しているため、360px端末（モーダル内幅 約279px）で15文字以上のラベル（例：`📷 設計図QR共有 / 友達の拠点を見る`、`⚔️ この拠点レイアウトで1夜模擬防衛！`、`🔓 区画 #5 を解放（🪙 2,500 BC）`、`⛏️ 採掘クイズ (3問) [-1AP]` 等）がボタン幅を超えて横へ突き抜ける。
2. 画面下部の多列アクションボタン（クラフト昼2列ボタン、タイクーン4列ドック、ディフェンス7列スロット、ポケットのコマンド＆グッズバー、難易度3列ピル等）に `white-space: nowrap` または固定の大きめ `font-size` が残っており、狭い端末幅で文字が溢れる／切れる。

### 3.2 対象カテゴリ別 改修仕様

| ボタン分類 | 主な対象セレクタ | 改修ルール |
|---|---|---|
| **A. アドベンチャー系モーダル内 `.menu-btn`** | `#adventure-modes-root .modal .menu-btn`, `#adventure-modes-root .pause-menu-box .menu-btn` | `font-size: clamp(0.76rem, 3.4vw, 0.96rem);`、`padding: 10px 10px;`、`min-height: 44px; height: auto;`、`white-space: normal; word-break: break-word; overflow-wrap: anywhere; line-height: 1.3;`、`display: inline-flex; align-items: center; justify-content: center; text-align: center; box-sizing: border-box;` |
| **B. クラフト＆ナイト 昼操作ボタン** | `.cs-day-primary-row > button`, `.cs-day-secondary-row > button` | `min-width: 0; width: 100%; height: auto; min-height: 44px;`、`font-size: clamp(0.68rem, 3.0vw, 0.86rem);`、`padding: 6px 6px;`、`white-space: normal; line-height: 1.25;`（`⛏️ 採掘クイズ (3問) [-1AP]` が2行に美しく収まるようにする） |
| **C. タイクーン 4列ドック＆バナーボタン** | `.ty-dock-btn`, `.ty-dock-lbl`, `.ty-mini-btn`, `.ty-harvest-btn` | `.ty-dock-btn` は `min-width: 0; padding: 4px 2px;`、`.ty-dock-lbl` は `font-size: clamp(0.56rem, 2.5vw, 0.72rem); white-space: normal; line-height: 1.15; text-align: center;`（4列でも全ラベルが完全に収容） |
| **D. ディフェンス 7列デプロイバー＆ミニボタン** | `.td-slot-btn`, `.td-cannon-btn`, `.td-mini-btn`, `.td-special-stage-btn` | `min-width: 0; overflow: hidden; box-sizing: border-box;`、キャラ名・コスト・キャノンラベルに `font-size: clamp(0.54rem, 2.2vw, 0.72rem);`、セットアップの `.td-special-stage-btn` 等は `white-space: normal; line-height: 1.2;` |
| **E. ペイント 3体切替・SP・難易度ピル** | `.pt-member-btn`, `.pt-sp-btn`, `.pt-diff-pill`, `.pt-start-cta` | `min-width: 0; box-sizing: border-box;`、`font-size: clamp(...)`、SPボタン・ピルボタンは `white-space: normal; line-height: 1.2;` |
| **F. ポケット リーグピル・コマンド＆グッズボタン** | `.adv-pill-btn`, `.pk-atk-btn`, `.pk-util-btn`, `.pk-quick-attach-btn` | `min-width: 0; box-sizing: border-box;`、`.adv-pill-btn` は `font-size: clamp(0.7rem, 2.9vw, 0.84rem); white-space: normal; line-height: 1.2;`、ワザボタン・グッズボタンも `clamp(...)` で360px幅に完全フィット |
| **G. 2層チュートリアル＆ヒント関連ボタン** | `.adv-tut-nav-btn`, `.adv-tut-link-btn`, `.adv-spot-btn`, `.adv-tut-trigger-pill` | `font-size: clamp(0.7rem, 3.0vw, 0.88rem);`、`white-space: normal; line-height: 1.25; min-width: 0;`、長めラベルでもはみ出しゼロ |

> [!TIP]
> 共通の安全対策は `#adventure-modes-root` および `.adv-screen` 配下にスコープして定義するため、既存のタイトル画面・通常バトル画面のボタンレイアウトに影響を与えません。

### 3.3 受入基準
- `320×568`・`360×640`・`414×896` の3サイズで自動計測した際、新規5モード＋チュートリアル＋QR共有モーダル上の **全可視ボタンで `el.scrollWidth <= el.clientWidth + 2`（横はみ出しゼロ）** かつ **タップ領域 `min-height >= 40px`（主要ボタン `>= 44px`）** を満たすこと。

---

## 4. 要件③：クラフト＆ナイト 夜明け時の攻撃描写残存バグ修正

### 4.1 根本原因の特定（コードトレース）
[craft-survival-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L2305-L2320) および [L2548-L2553](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L2548-L2553) の実行順序に明確なバグが存在します。

```mermaid
sequenceDiagram
    participant Loop as nightGameLoop()
    participant Sim as updateNightSimulation()
    participant Win as completeNightVictory()
    participant Cvs as #cs-fx-canvas

    Loop->>Sim: 1. updateNightSimulation(dt) 実行
    Sim->>Win: 2. 全敵撃破を検知し completeNightVictory() を同期呼出
    Win->>Win: 3. nightState.ended = true / stopNightLoop()
    Win->>Cvs: 4. clearFxCanvas() でCanvasを一度消去
    Win-->>Sim: 5. 制御が戻る（nightState.projectiles等は残存）
    Sim-->>Loop: 6. updateNightSimulation 完了
    Loop->>Cvs: 7. ★直後の drawNightCanvas() が ended 未確認で再描画！
    Note over Cvs: 最後のレーザー・弾丸・パーティクル・暗闇が焼き付く
    Loop->>Loop: 8. if (!nightState.ended) が false となりループ停止
    Note over Cvs: 朝へ進むボタン(#cs-res-next-day)押下時も<br/>clearFxCanvas()未呼出のため朝盤面に残像が残る！
```

あわせて、`judgeNightAnswer()`（[L2832](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L2832)・[L2840](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L2840)・[L2855](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L2855)）の `setTimeout` がID管理・キャンセルされておらず、夜終了直後に遅延タイマーが発火するリスクも潜在しています。

### 4.2 3重防御の修正仕様
1. **描画ループ＆Canvas描画関数の即時停止ガード**:
   - [`nightGameLoop`](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L2305-L2320): `updateNightSimulation(dt)` の直後に `if (!nightState || nightState.ended) return;` を追加し、終了済みフレームで絶対に `drawNightCanvas()` を呼ばない。
   - [`drawNightCanvas`](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L2923-L2940): 先頭ガードを `if (!canvas || !nightState || nightState.ended || runState?.phase !== 'night') return;` に強化。
2. **夜終了時（勝利／敗北／中断）の完全クリーンアップ**:
   - `nightState` 内の全タイマー（`victoryTimerId`, `nextQTimerId`）を保持し、[`stopNightLoop`](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L2196-L2203) で `cancelAnimationFrame` と `clearTimeout` をすべて一括解除する。
   - [`completeNightVictory`](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L3093-L3100) および [`handleNightDefeat`](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L3188-L3195) にて、`nightState.projectiles = []`, `particles = []`, `popups = []`, `flareWaves = []`, `enemies = []` を空にしたうえで `stopNightLoop()` と `clearFxCanvas()` を実行する。
3. **昼フェーズ移行時の強制Canvas消去＆非表示化**:
   - [`clearFxCanvas`](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L2916-L2921) で `ctx.setTransform(1, 0, 0, 1, 0, 0)` のうえ `ctx.clearRect(0, 0, canvas.width, canvas.height)` を実行し、変換行列ズレによる消し残しを防止する。
   - `applyPhaseTheme('day', ...)`、`openMainScreen('day')`、および `#cs-res-next-day` クリック時に必ず `clearFxCanvas()` を呼び、さらに昼フェーズ中（`.cs-phase-day .cs-fx-canvas`）は `visibility: hidden;`（または `display: none;`）で物理的にも残像が表示されない状態にする。

### 4.3 受入基準
- 以下の5パターンすべてで朝フェーズ／リザルト移行後に `#cs-fx-canvas` の全ピクセルが不透明度 `0`（完全透明）であり、弾丸・レーザー・爆発・ダメージ数値・暗闇幕が一切残らないこと：
  1. 最後の敵を攻撃で倒して夜明け（`updateNightSimulation` 経路）
  2. 規定問題数正解で夜明け（`judgeNightAnswer` 500ms遅延経路）
  3. ボス夜の朝日ダメージ撃破で夜明け
  4. 本部HP 0 による敗北（`handleNightDefeat` 経路）
  5. フレンド拠点 1夜模擬防衛の終了

---

## 5. 要件④：小学4年生に分かりやすい新規5モード名の改名（「○○クエスト」カタカナ統一）

### 5.1 命名ルール（ご要望反映）
- 全5モードとも **「○○クエスト」（○○は小学4年生に分かりやすいカタカナ）** に統一する。
- 既存クラシックモード名（`チームバトル`／`探索`／`サバイバル`／`計算クエスト`／`タイピング`）と名前が重複しないようにする（特にクラフト＆ナイトはクラシックの「サバイバル」と被らない名称にする）。
- 360pxスマホ画面のメニューボタンやヘッダーに **1行でスッキリ収まる文字数（7〜9文字）** に整える。

### 5.2 新モード名 候補比較表（3パターン）

| # | 現行モード名 | **案1（おすすめ）：小4に直感で伝わる王道案** | **案2：ゲーム感・バトル感重視案** | **案3：身近なことば重視案** |
|---|---|---|---|---|
| 1 | 🎨 ペイント・テリトリー | **🎨 ペイントクエスト**（8文字） | 🎨 インククエスト（7文字） | 🎨 ペイントクエスト（8文字） |
| 2 | 🏰 スタディ・ディフェンス | **🏰 キャッスルクエスト**（9文字） | 🏰 タワークエスト（7文字） | 🏰 ガードクエスト（7文字） |
| 3 | 🏠 スタディ・タイクーン | **🏠 ルームクエスト**（7文字） | 🏠 コインクエスト（7文字） | 🏠 ハウスクエスト（7文字） |
| 4 | 🃏 スタディ・ポケット | **🃏 カードクエスト**（7文字） | 🃏 デュエルクエスト（8文字） | 🃏 カードクエスト（7文字） |
| 5 | 🏕️ クラフト＆ナイト・サバイバル | **🏕️ クラフトクエスト**（8文字） | 🏕️ ナイトクエスト（7文字） | 🏕️ キャンプクエスト（8文字） |

> [!NOTE]
> 個別の差し替え候補（例：ディフェンス＝`ラッシュクエスト`／タイクーン＝`ベースクエスト`・`マイホームクエスト` 等）でのミックス指定も可能です。

#### 確定モード名（案1 採用）
1. **🎨 ペイントクエスト**（旧：ペイント・テリトリー／内部ID: `paint`）
2. **🏰 キャッスルクエスト**（旧：スタディ・ディフェンス／内部ID: `defense`）
3. **🏠 ルームクエスト**（旧：スタディ・タイクーン／内部ID: `tycoon`）
4. **🃏 カードクエスト**（旧：スタディ・ポケット／内部ID: `pocket`）
5. **🏕️ クラフトクエスト**（旧：クラフト＆ナイト・サバイバル／内部ID: `craft_survival`）

### 5.3 後方互換ポリシー（重要）
- **変更するのはUI上の表示名のみ**とし、以下は一切変更しません：
  - 内部モードID（`paint`, `defense`, `tycoon`, `pocket`, `craft_survival`）
  - セーブデータキー（`sq_paint`, `sq_defense`, `sq_tycoon`, `sq_pocket`, `sq_survival_craft`, `sq_tutorial_seen`, `gameState.*`）
  - クラウド同期JSONキーおよび統一QR共有URLパラメータ（`?sq_share=paint:...` / `td:` / `tycoon:` / `pocket:` / `craft:`）

### 5.4 名称反映対象ファイル一覧
- [index.html](file:///home/antigravity/Mr-P4754/study-quest-rpg/index.html#L180-L199): スペシャルクエスト「アドベンチャー」タブの5ボタンタイトル・説明文、更新履歴（Ver 11.6.0）
- [state.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/state.js#L386-L481): `GUIDE_DATA.topics` の5モードタイトル＆解説文
- [adventure-tutorial.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/adventure-tutorial.js#L17-L495): チュートリアル上部モードバッジ5種
- [paint-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/paint-engine.js#L536) / [defense-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/defense-engine.js#L683) / [tycoon-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/tycoon-engine.js#L625) / [pocket-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/pocket-engine.js#L643-L759) / [craft-survival-engine.js](file:///home/antigravity/Mr-P4754/study-quest-rpg/js/craft-survival-engine.js#L668): 各セットアップモーダル見出し・ヘッダータイトル・QR共有タイトル
- `docs/specs/06_req_ui_bugfix_and_rename.md`: 確定モード名を反映した本仕様書をリポジトリへ配置

---

## 6. バージョン管理・検証計画（Ver 11.6.0 実装時）

1. **キャッシュ一貫性**: `index.html`、`sw.js`（`sq-static-v11.6.0`）、全 `js/*.js` のクエリ文字列を `?v=11.6.0` に一括統一。
2. **静的検証**: 全JS `node --check`、全CSS波括弧バランス、全 `?v=11.6.0` 一貫性チェック。
3. **Playwright E2E 自動検証（320×568 / 360×640 / 414×896・ダーク＆ライト両テーマ）**:
   - **要件①検証**: 全5モード＋QR共有のモーダルを開き、全ボタンが縦並び（`btn[i+1].y >= btn[i].y + btn[i].height`）かつ親 `.modal` 内に完全収容されていることを数値検証。
   - **要件②検証**: 全モーダル・バトル画面・ドック・昼操作・チュートリアルの全可視ボタンで `scrollWidth <= clientWidth + 2` を全数チェック。
   - **要件③検証**: クラフト＆ナイトで夜戦を実行し、敵撃破による夜明け・規定問正解による夜明けの両方で朝画面へ移行した後、`#cs-fx-canvas` の `getImageData` の全ピクセル alpha 値が `0` であることをピクセル単位で検証。
   - **要件④検証**: 決定した新モード名がメニュー・各セットアップ・ヘッダー・プレイガイド・チュートリアルのすべてで統一表示され、旧データのロード・QR共有が正常動作することを検証。
