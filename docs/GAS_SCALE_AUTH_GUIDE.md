# STUDY QUEST RPG — GAS 無停止・非破壊アップグレード＆16シャード保護ガイド (Ver 13.2.0 / GAS v4.1)

本ガイドは、**現在本番稼働中の Google Apps Script（`Code.gs`）と既存生徒セーブデータを一切止めず・一切消さずに**、以下3点を運用するための安全手順書です。

1. **ユーザーID単体によるシンプル引き継ぎ（Ver 13.2.0 / GAS v4.1）**：低学年でも迷わず使えるよう「あいことばPIN」および端末鍵ブロックを廃止し、ユーザーIDのみ（またはIDカードのかんたんID入力QR）でどの端末からでも読み込み・保存が可能。
2. **データ保護＆16シャード高速化**：`Users_0`〜`Users_f` 16シート分散によるロック競合軽減 ＋ `revision` 楽観ロック（他端末との競合時は「上書きして保存しますか？（はい／いいえ）」確認モーダル → 承認時 `forceOverwrite: true`）＋ 異常値サニティチェック ＋ 1世代前 `prev_data_json` 自動退避。
3. **既存 `Users` ＆ `Users_0`〜`Users_f` シートの完全非破壊保全**：既存シートの列構造（8列）は一切変更・削除せず、旧 `Users` シートも読み取り専用フォールバック先として永久保持します。

---

## 【最優先】本番無停止＆データ消失ゼロの4ステップ手順

### Step 0：作業前フルバックアップ（必須・所要30秒）
1. 本番 `SQ_Master` スプレッドシートを開く。
2. メニュー「**ファイル ＞ コピーを作成**」をクリックし、`SQ_Master_BACKUP_YYYYMMDD` として別名保存する。
3. これで万が一の操作ミスが起きても、100%元の状態へ復元できる安全網が完成します。

### Step 1：既存シートには一切触れない
- 既存 `Users` シートおよび `Users_0` 〜 `Users_f`（Ver 4.0 で作成済み）のシート名・列構成は **一切変更しません**。
- すでに `Users_0` 〜 `Users_f` に書き込まれている `auth_hashes` / `pin_salt` / `pin_hash` 列はそのまま残置（参照スキップ）するため、既存ユーザーも1文字もデータ消失せずそのままユーザーIDのみで読み書きできます。

### Step 2：ステージング用「新しいデプロイ」で事前テスト（本番影響 0%）
1. `SQ_Master` の「拡張機能 ＞ Apps Script」を開く。
2. 下記の Ver 4.1 コードへ更新・保存する（※この時点では既存の本番デプロイURLは旧バージョンで動き続けるため影響ゼロ）。
3. テスト用デプロイURLで以下を確認する：
   - ユーザーIDのみで保存 → `Users_x` へ書き込まれ `revision: 1` が返る
   - 別端末からユーザーIDのみでロード → PIN／秘密鍵なしで正常にデータが返る
   - 古い `baseRevision` での保存 → `REVISION_CONFLICT`（`serverRevision`, `serverXp`, `serverUpdatedAt` 付き）が返る
   - `forceOverwrite: true` での再保存 → 上書き成功し、直前データが `prev_data_json` へ自動退避される

### Step 3：本番デプロイを「ダウンタイム0秒」でバージョン切替（＆3秒ロールバック）
1. 検証が完了したら、Apps Script の「**デプロイ ＞ デプロイを管理**」を開く。
2. 現在稼働中の本番ウェブアプリを選び、右上の「✏️ 編集」→ **バージョンを「新しいバージョン」** に変更して「デプロイ」を押す。
   - **URLは一切変わらず**、1秒未満で無停止切替が完了します。
3. **緊急ロールバック手順（3秒）**：万一想定外が発生した場合、同じ「デプロイを管理 ＞ ✏️ 編集」で **バージョンを1つ前に戻すだけ** で即座に旧GASへ復帰できます。

---

## GAS (`Code.gs`) 差し替えモジュール（Ver 4.1 テンプレート）

> ※ 既存の `doGet` / `buildMasterJson` / `buildGradeJson` / `redeemGiftCode` はそのまま維持し、セーブ・ロード関連ハンドラを以下へ差し替えてください。
> ※ 旧シート名が `Users` 以外の場合は、先頭の `LEGACY_USER_SHEET_NAME` を実際のシート名に合わせてください。

```javascript
// ============================================================================
// STUDY QUEST RPG - GAS セーブ＆16シャード保護モジュール (Ver 4.1 / Ver 13.2.0対応)
// ・ユーザーID単体によるシンプル引き継ぎ（PIN・端末鍵ブロック廃止）
// ・楽観ロック(revision)競合検知 ＆ forceOverwrite 強制上書き対応
// ・異常値サニティチェック ＆ 1世代自動退避(prev_data_json)
// ============================================================================
const LEGACY_USER_SHEET_NAME = 'Users'; // 既存セーブシート名（読み取り専用フォールバック）
const SHARD_PREFIX = 'Users_';          // 16シャードシート接頭辞 (Users_0 〜 Users_f)
const MAX_SINGLE_SAVE_XP_DELTA = 15000000;
const MAX_ALLOWED_XP = 9999999999;      // 実測最大XP(約3億)に対し十分な余裕を持たせた異常値上限(約100億)
const MAX_PAYLOAD_CHARS = 49000;        // Googleスプレッドシート1セル上限(50,000文字)安全枠

function sqSha256Hex_(text) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text),
    Utilities.Charset.UTF_8
  );
  return bytes.map(function (b) {
    const v = b < 0 ? b + 256 : b;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function sqGetShardSheetName_(userId) {
  return SHARD_PREFIX + sqSha256Hex_(userId).charAt(0); // '0'..'f' (16分割)
}

function sqGetOrCreateShardSheet_(ss, userId) {
  const sheetName = sqGetShardSheetName_(userId);
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    // Ver 4.0 の既存8列構成をそのまま維持（100%非破壊互換）
    sheet.appendRow([
      'user_id', 'auth_hashes', 'pin_salt', 'pin_hash',
      'revision', 'data_json', 'prev_data_json', 'updated_at'
    ]);
  }
  return sheet;
}

function sqFindRowByUserId_(sheet, userId) {
  if (!sheet) return -1;
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === userId) return i + 2;
  }
  return -1;
}

function sqReadLegacyUserData_(ss, userId) {
  const legacy = ss.getSheetByName(LEGACY_USER_SHEET_NAME);
  if (!legacy) return null;
  const rowIdx = sqFindRowByUserId_(legacy, userId);
  if (rowIdx < 0) return null;
  const raw = legacy.getRange(rowIdx, 2).getValue();
  if (!raw) return null;
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (e) {
    return null;
  }
}

function sqValidateSanity_(nextData, prevData) {
  if (!nextData || typeof nextData !== 'object') return 'セーブデータ形式が不正です。';
  if (!nextData.charaInventory || Object.keys(nextData.charaInventory).length === 0) {
    return 'キャラクター所持データが空のため保存を拒否しました。';
  }
  const xp = Number(nextData.xp);
  if (!isFinite(xp) || xp < 0 || xp > MAX_ALLOWED_XP) return 'XP値が許容範囲外です。';
  if (prevData && typeof prevData === 'object') {
    const prevXp = Math.max(0, Number(prevData.xp) || 0);
    if (xp - prevXp > MAX_SINGLE_SAVE_XP_DELTA) {
      return '1回の保存でのXP増加量が上限を超過しています。';
    }
  }
  const invKeys = Object.keys(nextData.charaInventory);
  for (let i = 0; i < invKeys.length; i++) {
    const cid = invKeys[i];
    const item = nextData.charaInventory[cid];
    if (!item || typeof item !== 'object') return 'キャラデータ(' + cid + ')が破損しています。';
    const lv = Number(item.level);
    const cnt = Number(item.count);
    if (!isFinite(lv) || lv < 1 || lv > 50) return 'キャラ(' + cid + ')のレベル値が許容範囲外です。';
    if (!isFinite(cnt) || cnt < 0 || cnt > 99999) return 'キャラ(' + cid + ')の所持数が許容範囲外です。';
  }
  if (nextData.heldItemPityCount !== undefined) {
    const pity = Number(nextData.heldItemPityCount);
    if (!isFinite(pity) || pity < 0 || pity > 50) return '天井カウンター値が許容範囲外です。';
  }
  return null;
}

/**
 * doPost 内から呼び出すセーブハンドラ (action: 'save')
 * ・ユーザーIDのみで保存可能
 * ・通常保存で baseRevision < serverRevision の場合は REVISION_CONFLICT（serverXp / serverUpdatedAt 付）を返却
 * ・確認モーダル承認後の forceOverwrite: true で上書き保存（直前データは prev_data_json へ自動退避）
 */
function handleSaveV2_(body, ss) {
  const userId = String(body.userId || '').trim();
  const baseRevision = body.baseRevision !== undefined && body.baseRevision !== null ? Number(body.baseRevision) : null;
  const forceOverwrite = body.forceOverwrite === true;
  const data = body.data;

  if (!/^[A-Za-z0-9_-]{4,48}$/.test(userId)) {
    return { status: 'error', errorCode: 'INVALID_USER_ID', message: 'ユーザーIDの形式が不正です。' };
  }
  const serialized = JSON.stringify(data || {});
  if (serialized.length > MAX_PAYLOAD_CHARS) {
    return { status: 'error', errorCode: 'PAYLOAD_TOO_LARGE', message: 'セーブデータサイズが上限(49,000文字)を超えています。' };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { status: 'error', errorCode: 'LOCK_BUSY', message: 'サーバーが混雑しています。少し待って自動再試行します。' };
  }

  try {
    const sheet = sqGetOrCreateShardSheet_(ss, userId);
    const rowIdx = sqFindRowByUserId_(sheet, userId);
    const nowJst = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm:ss');

    let prevData = null;
    if (rowIdx > 0) {
      const existingRow = sheet.getRange(rowIdx, 1, 1, 8).getValues()[0];
      try { prevData = JSON.parse(existingRow[5]); } catch (e) {}
      const sanityErr = sqValidateSanity_(data, prevData);
      if (sanityErr) return { status: 'error', errorCode: 'SANITY_REJECTED', message: sanityErr };

      const serverRevision = Number(existingRow[4]) || 1;
      const serverXp = (prevData && isFinite(Number(prevData.xp))) ? Math.max(0, Math.floor(Number(prevData.xp))) : null;
      const serverUpdatedAt = existingRow[7] ? String(existingRow[7]) : '';

      if (!forceOverwrite && baseRevision !== null && isFinite(baseRevision) && baseRevision > 0 && baseRevision < serverRevision) {
        return {
          status: 'conflict',
          errorCode: 'REVISION_CONFLICT',
          serverRevision: serverRevision,
          serverUpdatedAt: serverUpdatedAt,
          serverXp: serverXp,
          message: '他端末での保存データがあります。上書きして保存しますか？'
        };
      }

      const nextRev = serverRevision + 1;
      sheet.getRange(rowIdx, 2, 1, 7).setValues([[
        existingRow[1],
        existingRow[2],
        existingRow[3],
        nextRev,
        serialized,
        existingRow[5], // prev_data_json へ1世代自動退避
        nowJst
      ]]);
      return { status: 'success', revision: nextRev, overwritten: forceOverwrite };
    }

    // 新規シャード登録（旧 Users シートに既存データがあれば整合チェック基準＆1世代退避へ参照・旧シートは非破壊）
    const legacyData = sqReadLegacyUserData_(ss, userId);
    const sanityErr = sqValidateSanity_(data, legacyData);
    if (sanityErr) return { status: 'error', errorCode: 'SANITY_REJECTED', message: sanityErr };

    sheet.appendRow([
      userId,
      '',
      '',
      '',
      1,
      serialized,
      legacyData ? JSON.stringify(legacyData) : '',
      nowJst
    ]);
    return { status: 'success', revision: 1, migrated: Boolean(legacyData), overwritten: false };
  } finally {
    lock.releaseLock();
  }
}

/**
 * doPost / doGet 内から呼び出すロードハンドラ (action: 'load')
 * ・ユーザーIDのみで読み込み可能（新シャード優先 → 旧 Users シート非破壊フォールバック）
 */
function handleLoadV2_(body, ss) {
  const userId = String(body.userId || '').trim();

  if (!/^[A-Za-z0-9_-]{4,48}$/.test(userId)) {
    return { status: 'error', errorCode: 'INVALID_USER_ID', message: 'ユーザーIDの形式が不正です。' };
  }

  // 存在しないID入力で空シャードを作らないよう参照のみ実施
  const sheet = ss.getSheetByName(sqGetShardSheetName_(userId));
  const rowIdx = sheet ? sqFindRowByUserId_(sheet, userId) : -1;

  // 新シャードに無い場合は既存 Users シートから非破壊フォールバック読込（完全後方互換）
  if (rowIdx < 0) {
    const legacyData = sqReadLegacyUserData_(ss, userId);
    if (!legacyData) {
      return { status: 'error', errorCode: 'NOT_FOUND', message: '指定されたIDのデータが見つかりませんでした。' };
    }
    return { status: 'success', data: legacyData, revision: 0, legacy: true };
  }

  const row = sheet.getRange(rowIdx, 1, 1, 8).getValues()[0];
  let parsed = null;
  try { parsed = JSON.parse(row[5]); } catch (e) {}
  return {
    status: 'success',
    data: parsed,
    revision: Number(row[4]) || 1,
    updatedAt: row[7] ? String(row[7]) : ''
  };
}
```

### `doPost(e)` への組み込み箇所（既存 `doPost` の `action` 分岐を以下へ差し替え）

> ※ 既存の `redeemGiftCode` / `build` 等の分岐はそのまま残し、`save` / `load` の2分岐を呼び出します。

```javascript
// 既存 doPost(e) 内の JSON パース後 (body = JSON.parse(e.postData.contents); ss = SpreadsheetApp.getActiveSpreadsheet();)
const action = String(body.action || '').trim();
if (action === 'save') {
  return ContentService.createTextOutput(JSON.stringify(handleSaveV2_(body, ss)))
    .setMimeType(ContentService.MimeType.JSON);
}
if (action === 'load') {
  return ContentService.createTextOutput(JSON.stringify(handleLoadV2_(body, ss)))
    .setMimeType(ContentService.MimeType.JSON);
}
```

---

## （任意）GAS「🚀 ゲームに即時反映」から GitHub Pages 静的JSONを30秒で即時更新する連携 (REQ-OPS01)

普段は毎日 04:00 JST に GitHub Actions が自動同期しますが、授業直前にスプレッドシートを編集して **約30秒で全生徒へ静的JSON配信したい場合** は、以下の3ステップで連携を有効化できます（GAS v4.0 / v4.1 の `Code.gs` には `triggerGitHubStaticSync_()` が既に組み込み済みのため、**コード編集不要**です）。

### 3ステップ設定手順（所要約2分）
1. **GitHub で最小権限トークン（Fine-grained PAT）を発行する**
   - GitHub 右上アイコン ＞ **Settings ＞ Developer settings ＞ Personal access tokens ＞ Fine-grained tokens ＞ Generate new token**。
   - **Token name**: `sq-gas-static-sync`（任意）
   - **Repository access**: **Only select repositories** を選び、`Mr-P4754/study-quest` と `Mr-P4754/study-quest-rpg` の **2リポジトリのみ** を指定。
   - **Repository permissions**: **Contents: Read and write**（※`repository_dispatch` API 実行に必要な最小権限。他権限はすべて No access のまま）。
   - 「Generate token」を押して発行されたトークン（`github_pat_...`）をコピー。
2. **GAS の「スクリプト プロパティ」へ登録する**
   - 本番 `SQ_Master` ＞「拡張機能 ＞ Apps Script」＞ 左メニューの歯車「**プロジェクトの設定**」を開く。
   - 下部「**スクリプト プロパティ** ＞ スクリプト プロパティを追加」をクリック。
   - プロパティ名：`GITHUB_DISPATCH_TOKEN` ／ 値：手順1でコピーしたトークン →「保存」。
3. **動作確認**
   - `SQ_Master` メニュー「⚔️ STUDY QUEST ＞ ⚡ 共通マスターのみ即時反映」を実行。
   - 約5秒後に GitHub の「Actions」タブで **`Deploy static content to Pages`（Triggered via repository_dispatch）** が自動起動し、約30〜40秒で全生徒向け静的JSONへ反映されます。

```javascript
function triggerGitHubStaticSync_() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_DISPATCH_TOKEN');
  if (!token) return;
  const repos = ['Mr-P4754/study-quest-rpg', 'Mr-P4754/study-quest'];
  repos.forEach(function (repo) {
    try {
      UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/dispatches', {
        method: 'post',
        contentType: 'application/json',
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json'
        },
        payload: JSON.stringify({ event_type: 'sync-gas-data' }),
        muteHttpExceptions: true
      });
    } catch (e) {
      console.warn('GitHub dispatch skipped:', repo, e);
    }
  });
}
```
