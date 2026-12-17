# STUDY QUEST RPG データベース構築・運用ガイド (Ver 3.2)

本ガイドでは、Google ドライブ上に `STUDY_QUEST_DATABASE` 親フォルダおよび全13スプレッドシート（マスター ＋ 小1〜高3学年ファイル）を構築・運用する手順を説明します。

---

## データベースの構成

* **親フォルダ**: `STUDY_QUEST_DATABASE`
  * **マスター管理ファイル**: `SQ_Master`
    * `Characters`: キャラクター一覧（N/R/SR/SSR/UR）
    * `HeldItems`: キャラクター装備用の持ち物一覧
    * `Shop`: アイテム・スキル書・素材
    * `Config`: イベント強化設定・BGM URL・告知バナー
    * `Bosses`: 各単元のボス設定
    * `RandomBoss`: 未知の迷宮用ボス設定
    * `Gift`: 全体配布プレゼント（EXP）
    * `GiftCodes`: 8文字ギフトコード管理（EXP / キャラ / 持ち物 / アイテム / アバター報酬・有効期限・回数上限）
    * `ファイル設定`: 全12学年スプレッドシートのIDリンク
    * `問題画像一覧`: Google ドライブ問題画像フォルダのファイル名・サムネイル・貼付用URL・公開状態一覧（Ver 12.2.0 追加・[`GAS_QUESTION_IMAGE_SETUP.md`](./GAS_QUESTION_IMAGE_SETUP.md) 参照）
  * **学年別問題ファイル**: `SQ_Questions_小1` 〜 `SQ_Questions_高3` (計12ファイル)
    * `通常問題`: 各学年の4択問題（12列構成・L列 `画像URL` 任意対応）
    * `タイピング`: タイピング問題
  * **問題画像フォルダ（任意）**: `QuestionImages`（共有設定「リンクを知っている全員：閲覧者」）

---

## GASによるデータベース再構築手順

データベースを初期構築、またはバックアップから再生成する場合は、以下の手順を実行します。

### 1. 新規スクリプトの作成
1. [Google ドライブ](https://drive.google.com/) を開きます。
2. 「新規」 ＞ 「その他」 ＞ 「Google Apps Script」をクリックします。
3. プロジェクト名を `SQ_Database_Setup` に設定します。

### 2. コードの貼り付け & 実行
1. [`gas/Setup_Migration.gs`](../gas/Setup_Migration.gs) の全コードを貼り付けます。
2. ツールバーで実行関数として **`setupAllDatabase`** を選択し、「**実行**」ボタンを押します。
   * 初回実行時、Google アカウントのアクセス承認ダイアログが表示されるので許可してください。
3. フォルダと全13スプレッドシートが自動生成され、`SQ_Master` のファイル設定に学年別IDが自動登録されます。

### 3. `SQ_Master` に本番スクリプトを配置 & Web API公開
1. 生成された `SQ_Master` スプレッドシートを開き、「拡張機能」 ＞ 「Apps Script」を開きます。
2. [`gas/Code.gs`](../gas/Code.gs) の内容を貼り付けます。
3. 画面右上の「**デプロイ**」 ＞ 「**新しいデプロイ**」をクリックします。
   * 種類の選択: **ウェブアプリ**
   * 説明: `STUDY QUEST Web API Ver 3.2`
   * 次のユーザーとして実行: **自分**
   * アクセスできるユーザー: **全員**
4. 発行された **ウェブアプリURL** をコピーし、フロントエンドの [`js/state.js`](../js/state.js) の `API_URL` に設定します。

### 4. キャッシュの即時ビルド（問題追加・更新時の必須手順）
1. `SQ_Master` スプレッドシートをリロードすると、メニューバーに「**⚔️ STUDY QUEST**」メニューが表示されます。
2. 状況に応じて以下のメニューを実行します：
   * **🚀 ゲームに即時反映 (全学年集約ビルド)**:
     スプレッドシートに問題を追加・修正した際（特に大量に問題を追加した際）は、**このメニューを実行してください**。
     全学年の問題ファイル（`study_quest_q_小1.json` 〜 `study_quest_q_高3.json`）、共通マスターファイル（`study_quest_master.json`）、および旧互換統合ファイル（`study_quest_data.json`）が一括生成・更新されます。
     事前にこの集約ビルドを行うことで、生徒がゲーム側で学年を選択した際のリアルタイムオンデマンド生成（1〜2分の待機時間）が完全にゼロになり、即座に配信されます。
   * **🎯 特定学年のみ即時反映 (buildGradeJson)**:
     特定学年（例: 小4のみ、中1のみ）の問題を追加・修正した場合は、このメニューを選択して学年コードを入力するだけで、該当学年のみを約2〜3秒で超高速に即時更新できます。
   * **⚡ 共通マスターのみ即時反映 (buildMasterJson)**:
     キャラクター・ボス・ショップ等のマスターデータのみを高速（1〜2秒）で更新します（問題データは更新しません）。
3. これにより Google ドライブ上に最適化された各 JSON ファイルが配置され、ゲーム起動時および学年選択時の超高速オンデマンド配信が有効化されます。

---

## クライアント側の IndexedDB スマートキャッシュ＆SWR自動同期仕様
生徒のブラウザには、安全で高速な **SWR（Stale-While-Revalidate）型 IndexedDB スマートキャッシュ** が搭載されています。
* **0秒即時展開**: すでにキャッシュが存在する学年は、ユーザーの操作を待たせることなくローカルキャッシュから **0ミリ秒で即座に展開** されます。
* **SWR（バックグラウンド最新自動同期）**:
  キャッシュを展開すると同時に、裏（バックグラウンド）で静かにサーバーの最新データと照合します。
  スプレッドシート側で問題数や更新日時の変化（問題の追加・修正）が検知された場合、**ローカルキャッシュおよびメモリ上の問題データを自動的に最新版へ上書き更新** します。
  そのため、生徒やユーザーが手動でキャッシュクリアボタンを押さなくても、タイトル画面で待機している間、または学年選択時に最新の問題が自動で読み込まれます。
  * **手動即時強制同期（Ver 10.1.2 強化機能）**:
  タイトル画面のバージョン表記（**Ver 10.1.2**）をクリックすると、**IndexedDBに保存されている各学年の問題数・タイピング数・同期日時** が一覧表示されます。
  「🔄 問題キャッシュを再取得（強制同期）」ボタンを押すと、ページのリロードを挟まずにサーバーから最新JSONを直結取得し、IndexedDBキャッシュおよびタイトル画面の教科・単元一覧をその場で即座に最新化します（所持キャラやXPなどのセーブデータには一切影響しません）。

---

## Ver 13.3.0 追加運用：アバターパーツ・背景テーマの「限定販売」＆「ギフトコード配布」

### 1. 期間限定販売（`LimitedShop` シート・任意）
`SQ_Master` にシート名 **`LimitedShop`** を追加すると、フロントエンドのコード修正なしでアバターパーツ・背景テーマの期間限定販売や特別セールを制御できます（シート未作成でもエラーにならず通常動作します）。

| 列 | ヘッダー名 | 入力例 | 説明 |
| :-: | :--- | :--- | :--- |
| A | `種別` | `AVATAR` または `THEME` | 販売対象（アバターパーツ／背景テーマ） |
| B | `アイテムID` | `base_11` / `outfit_11` / `galaxy` | パーツキー（例：`base_11`, `shoes_4`, `hairColor_12`）またはテーマID（例：`galaxy`, `cream_cafe`, `royal_gold`, `aurora`） |
| C | `価格XP` | `80000`（空欄可） | 販売価格XP。空欄または `0` の場合はアプリ側の標準価格を適用 |
| D | `開始日時` | `2026-12-20 00:00` | 販売開始日時（空欄なら即時開始） |
| E | `終了日時` | `2027-01-10 23:59` | 販売終了日時（空欄なら無期限） |
| F | `バッジ` | `冬休み限定！` | ショップカード上に表示する限定ラベル |
| G | `有効` | `TRUE` / `FALSE` | `TRUE` の行のみ販売対象として配信 |

**`SQ_Master` の GAS `buildMasterJson()` への追記スニペット（任意・約15行）**:
```javascript
// buildMasterJson() 内で masterData オブジェクトを構築する箇所へ追記
var limitedSheet = ss.getSheetByName('LimitedShop');
var limitedShop = [];
if (limitedSheet && limitedSheet.getLastRow() >= 2) {
  var rows = limitedSheet.getRange(2, 1, limitedSheet.getLastRow() - 1, 7).getValues();
  rows.forEach(function (r) {
    var kind = String(r[0] || '').trim().toUpperCase();
    var itemId = String(r[1] || '').trim();
    if (!kind || !itemId) return;
    limitedShop.push({
      type: kind,
      id: itemId,
      price: Number(r[2]) || 0,
      startAt: r[3] instanceof Date ? r[3].toISOString() : String(r[3] || '').trim(),
      endAt: r[4] instanceof Date ? r[4].toISOString() : String(r[4] || '').trim(),
      badge: String(r[5] || '').trim(),
      enabled: r[6] === true || String(r[6]).trim().toUpperCase() === 'TRUE' || String(r[6]).trim() === '1'
    });
  });
}
masterData.limitedShop = limitedShop;
```
追記後、`⚔️ STUDY QUEST` ＞ **`⚡ 共通マスターのみ即時反映 (buildMasterJson)`** を実行すると約 30〜40 秒で全端末へ反映されます。

### 2. 8文字ギフトコード配布（`GiftCodes` シート拡張）
既存の `GiftCodes` シートにて、以下の `rewardType` / `rewardId` を指定することで限定アバター・限定背景・特大の書を配布できます。

| 配布したいもの | `rewardType` | `rewardId` 指定例 | 備考 |
| :--- | :--- | :--- | :--- |
| アバターパーツ（単体） | `AVATAR` | `outfit_12` | ドラゴンアーマー等。実物2頭身SVGプレビュー表示 |
| アバターパーツ（セット） | `AVATAR` | `base_11,outfit_11,shoes_4` | **カンマ区切りで複数同時解放**に対応 |
| 背景テーマ（単体／複数） | `THEME`（`BG` も可） | `aurora` または `galaxy,aurora` | 背景ミニプレビュー＆即時着せ替え案内を表示 |
| 特大の書（+1,500 XP） | `ITEM` | `xpBookExtraLarge` | `amount` に配布冊数を指定 |

> ※ GAS 側の `redeemGiftCode` に `rewardType` のホワイトリスト検証がある場合は、許可リストへ `'THEME'`（および必要に応じて `'BG'`）を 1 行追加してください。



