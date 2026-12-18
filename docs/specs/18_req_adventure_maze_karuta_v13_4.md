# Ver 13.4.0 アドベンチャークエスト新規2モード追加 確定仕様書
## ①『🗺️ めいろクエスト』 ／ ②『🎴 カルタクエスト』

- **対象リポジトリ**: `Mr-P4754/study-quest-rpg`（先行実装・検証）→ `Mr-P4754/study-quest`（承認後展開）
- **対象バージョン**: `Ver 13.4.0`（ベース: `Ver 13.3.0`）
- **プロトタイプ検証反映済**: 2026-12-17 試遊プロトタイプ確認後の5点の追加修正を全反映

---

## 1. 試遊プロトタイプからの確定修正点（必達要件）

1. **🗺️ めいろクエスト — 出題範囲指定 (`REQ-MZE01`)**:
   - 既存アドベンチャー共通API（`populateGradeSelect` / `populateSubjectSelect` / `populateUnitSelect` / `loadQuestionPool`）を用い、出撃モーダルから **学年・教科・単元** を任意指定可能とする（マイ学年自動選択対応）。
2. **🗺️ めいろクエスト — 学習問題量の大幅拡充 (`REQ-MZE02`)**:
   - カギ宝箱（**2問突破**）、ゴール封印試練（**2〜3問最終試練**）、巡回番人（中級・上級は**2問**、ATKオトモは1問撃退）、新設の**📘 学びの石碑**（通路クイズマス）、増加したクイズ扉・お宝チェスト、さらに常時利用可能な**「📝 クイズでアイテム補給」**ボタンにより、1迷宮あたり **10〜35問以上** の十分な学習量を確保する。
3. **🎴 カルタクエスト — 歴史的仮名遣い表記の徹底 (`REQ-KRT01`)**:
   - 読み札・取り札の表示表記（ひらがな表記・漢字かな交じり表記の双方）を **小倉百人一首の正確な歴史的仮名遣い** に完全統一する（例：`いほ`、`ほすてふ`、`こゑ`、`いふなり`、`あふさか`、`からくれなゐに`、`けふここのへに にほひぬるかな`、`しをるれば`、`をぐらやま` 等）。
   - Web Speech API 読み上げ音声および音声基準の決まり字判定には内部の現代発音読み（`kamiSpeech` / `shimoSpeech`）を用い、表示上の歴史的仮名遣いと自然な発声・競技かるた準拠の決まり字長を両立させる。
4. **🎴 カルタクエスト — 上の句と下の句の2秒間合い (`REQ-KRT02`)**:
   - 字幕タイプライター読み上げ・Web Speech API 音声読み上げの双方で、上の句終了後から下の句開始までの間に **正確に 2,000ms（2.0秒）** の間合いを空ける。
5. **🎴 カルタクエスト — 既存タイム残量バーの流用 (`REQ-KRT03`)**:
   - 独自ゲージを廃止し、既存アドベンチャー共通の **`.adv-timer-track` / `.adv-timer-fill`（`.danger` 切替）** を流用して残り時間（100% → 0% のカウントダウンバー）として表示する。

---

## 2. アーキテクチャ・ファイル構成

### 新規ファイル
- `js/adventure/maze-defs.js`: 迷路コース定数、Mulberry32 乱数、穴掘り法＋ループ生成、BFS到達保証・最短経路復元、デイリーシード生成
- `js/maze-engine.js`: `🗺️ めいろクエスト` 本体（遅延DOMマウント `#mz-*`、学年/教科/単元セレクト、Canvas 60fps 描画、Ver 13.3.0 2頭身アバター＆オトモ描画、タップ自動移動/スワイプ/十字パッド/WASD、マルチ問クイズモーダル、アイテム補給クイズ、QRゴースト共有 `?sq_share=maze:1:...`）
- `css/maze.css`: めいろクエスト専用スタイル（全12背景テーマ・`body.theme-light` 対応）
- `js/adventure/karuta-defs.js`: 小倉百人一首 全100首（歴史的仮名遣い `kami` / `kamiKana` / `shimo` / `shimoKana` ＋ 発音用 `kamiSpeech` / `shimoSpeech` ＋ 五色20首×5色カラー分類 ＋ 動的決まり字算出 `computeKimarijiMap`）
- `js/karuta-engine.js`: `🎴 カルタクエスト` 本体（遅延DOMマウント `#kr-*`、五色20首／一字決まり入門／全100首／にがて札、対戦かるた・早取りタイムアタック・全100首図鑑、2秒間合い字幕＆Web Speech API音声読み上げ、既存 `.adv-timer-track` 残量バー流用、SPスキル、スタディエル文系・ファーム・タイクーンBC・成績表・ミッション連動、QRゴースト共有 `?sq_share=karuta:1:...`）
- `css/karuta.css`: カルタクエスト専用スタイル（畳ボード・五色枠の和紙風縦書き/横書き取り札・全12背景テーマ対応）

### 更新ファイル
- `js/state.js`: `gameState.maze` / `gameState.karuta`（100文字圧縮マスタリー）、`tutorialSeen` に `maze` / `karuta` 追加、`GUIDE_DATA` に2モード追加、`TITLES` に4称号（`t75`〜`t78`、計78種）追加、`loadSaveData()` / `saveGame()` / バックアップ対応
- `js/api/cloud-sync-queue.js` / `js/api.js`: `maze` / `karuta` のクラウド保存・復元マイグレーション
- `js/shop/missions-titles.js`: `mazeClears` / `karutaWins` / `karutaMastered` の称号評価追加
- `js/adventure-tutorial.js`: `maze` / `karuta` の2層チュートリアル（各スライド4枚＋スポットライト4ステップ）追加
- `index.html`: `css/maze.css` / `css/karuta.css` 読込、`#special-pane-adventure` に2ボタン追加（全7種）、Ver 13.4.0 更新履歴
- `js/main.js`: `openMazeSetup` / `closeMazeSetup` / `MazeEngine` / `openKarutaSetup` / `closeKarutaSetup` / `KarutaEngine` 公開と初期化
- `sw.js`: `CACHE_NAME = 'sq-static-v13.4.0'`、新規全JS/CSSを `PRECACHE_ASSETS` へ登録、全JS `?v=13.4.0` 同期
- `tests/regression-core.test.mjs`: `Ver 13.4.0` 回帰テスト群（迷路BFS到達保証・問題量増量・百人一首100首歴史的仮名遣い＆五色20×5＆2秒間合い定数＆既存バー流用＆100文字圧縮セーブ往復・称号78種）追加
