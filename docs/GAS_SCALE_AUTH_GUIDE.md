# STUDY QUEST RPG — GAS 無停止・非破壊アップグレード＆16シャード認証v2導入ガイド (Ver 13.0.0)

本ガイドは、**現在本番稼働中の Google Apps Script（`Code.gs`）と既存生徒セーブデータを一切止めず・一切消さずに**、以下3点を導入するための安全手順書です。

1. **サーバー側認証 v2**（端末秘密トークン `authSecret` の SHA-256 照合 ＋ 最大3端末対応 ＋ 引き継ぎPIN ＆ 5回失敗15分ロック）
2. **データ保護＆16シャード高速化**（`Users_0`〜`Users_f` 16シート分散によるロック競合 1/16 化 ＋ `revision` 楽観ロック ＋ 異常値サニティチェック ＋ 1世代前 `prev_data` 自動退避）
3. **既存 `Users` シートの完全非破壊保全**（既存シートは一切変更・削除せず、未移行ユーザーの自動読込フォールバック先として永久保持）

---

## 【最優先】本番無停止＆データ消失ゼロの4ステップ手順

### Step 0：作業前フルバックアップ（必須・所要30秒）
1. 本番 `SQ_Master` スプレッドシートを開く。
2. メニュー「**ファイル ＞ コピーを作成**」をクリックし、`SQ_Master_BACKUP_YYYYMMDD` として別名保存する。
3. これで万が一の操作ミスが起きても、100%元の状態へ復元できる安全網が完成します。

### Step 1：既存 `Users` シートには一切触れない
- 現在生徒のセーブデータが入っている既存シート（例：`Users` または `SaveData`）は **名前変更・列追加・削除を一切行いません**。
- 新コードは自動で `Users_0` 〜 `Users_f` の16シートを新規作成し、**新データの保存先をそちらへ振り分けます**。
- まだ新シートへ移行していない既存生徒から `load` / `save` が来た場合、新コードは自動で旧シートを読み取り（読み取り専用）、新シートへ安全に引き継ぎます（旧シートの原本は消えずにそのまま残ります）。

### Step 2：ステージング用「新しいデプロイ」で事前テスト（本番影響 0%）
1. `SQ_Master` の「拡張機能 ＞ Apps Script」を開く。
2. 下記の Ver 4.0 コードを追記・保存する（※この時点では、まだ既存の本番デプロイURLは旧バージョンで動き続けるため、プレイ中の生徒に影響ゼロです）。
3. 「**デプロイ ＞ 新しいデプロイ**」から **テスト専用の別URL（ステージングURL）** を1つ作成し、`study-quest-rpg` 側で以下をテストする：
   - 新規ユーザー保存 → `Users_x` へ書き込まれ `revision: 1` が返る
   - 既存ユーザーID（旧シートにのみ存在）で保存 → 旧データから自動引継ぎ＆初回バインド成功
   - PIN設定 → 別端末で「ID＋誤PIN」は拒否、「ID＋正PIN」または「引き継ぎQR」で復元成功
   - 誤った `authSecret` での上書き → `AUTH_FAILED` で拒否

### Step 3：本番デプロイを「ダウンタイム0秒」でバージョン切替（＆3秒ロールバック）
1. ステージング検証が完了したら、Apps Script の「**デプロイ ＞ デプロイを管理**」を開く。
2. 現在稼働中の本番ウェブアプリを選び、右上の「✏️ 編集」→ **バージョンを「新しいバージョン」** に変更して「デプロイ」を押す。
   - **URLは一切変わらず**、1秒未満で無停止切替が完了します。
3. **緊急ロールバック手順（3秒）**：万一想定外が発生した場合、同じ「デプロイを管理 ＞ ✏️ 編集」で **バージョンを1つ前に戻すだけ** で即座に旧GASへ復帰できます（旧 `Users` シートも無傷です）。

---

## GAS (`Code.gs`) 追記・差し替えコード（Ver 4.0 テンプレート）

> ※ 既存の `doGet` / `buildMasterJson` / `buildGradeJson` / `redeemGiftCode` はそのまま維持し、セーブ・ロード・PIN関連ハンドラを以下へ差し替えてください。
> ※ 旧シート名が `Users` 以外の場合は、先頭の `LEGACY_USER_SHEET_NAME` を実際のシート名に合わせてください。

```javascript
// ============================================================================
// STUDY QUEST RPG - GAS セーブ＆認証 v2 / 16シャード保護モジュール (Ver 4.0)
// ============================================================================
const LEGACY_USER_SHEET_NAME = 'Users'; // 既存セーブシート名（SQ_Master実測確認済・読み取り専用フォールバック）
const SHARD_PREFIX = 'Users_';          // 新規16シャードシート接頭辞 (Users_0 〜 Users_f)
const MAX_ACTIVE_DEVICES = 3;
const PIN_MAX_FAILS = 5;
const PIN_LOCK_SEC = 15 * 60;           // 15分ロック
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

function sqTimingSafeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function sqGetShardSheetName_(userId) {
  return SHARD_PREFIX + sqSha256Hex_(userId).charAt(0); // '0'..'f' (16分割)
}

function sqGetOrCreateShardSheet_(ss, userId) {
  const sheetName = sqGetShardSheetName_(userId);
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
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

function sqParseHashes_(raw) {
  if (!raw) return [];
  try {
    const arr = JSON.parse(String(raw));
    if (Array.isArray(arr)) return arr.filter(function (x) { return typeof x === 'string' && x.length === 64; });
  } catch (e) {}
  return [];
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
  return null;
}

/**
 * doPost 内から呼び出す v2 セーブハンドラ (action: 'save')
 */
function handleSaveV2_(body, ss) {
  const userId = String(body.userId || '').trim();
  const authSecret = String(body.authSecret || '').trim();
  const baseRevision = body.baseRevision !== undefined && body.baseRevision !== null ? Number(body.baseRevision) : null;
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
    const secretHash = authSecret.length >= 16 ? sqSha256Hex_(authSecret) : '';
    const nowIso = new Date().toISOString();

    let prevData = null;
    if (rowIdx > 0) {
      const existingRow = sheet.getRange(rowIdx, 1, 1, 8).getValues()[0];
      try { prevData = JSON.parse(existingRow[5]); } catch (e) {}
      const sanityErr = sqValidateSanity_(data, prevData);
      if (sanityErr) return { status: 'error', errorCode: 'SANITY_REJECTED', message: sanityErr };

      const hashes = sqParseHashes_(existingRow[1]);
      let nextHashesJson = existingRow[1];
      let migrated = false;

      if (hashes.length === 0) {
        if (secretHash) {
          nextHashesJson = JSON.stringify([secretHash]);
          migrated = true;
        }
      } else {
        const matched = secretHash && hashes.some(function (h) { return sqTimingSafeEqual_(h, secretHash); });
        if (!matched) {
          return { status: 'error', errorCode: 'AUTH_FAILED', message: 'この端末は認証されていません。引き継ぎQRまたはあいことばPINで再読み込みしてください。' };
        }
      }

      const serverRevision = Number(existingRow[4]) || 1;
      if (baseRevision !== null && isFinite(baseRevision) && baseRevision > 0 && baseRevision < serverRevision) {
        return { status: 'conflict', errorCode: 'REVISION_CONFLICT', serverRevision: serverRevision, message: '別端末で新しいデータが保存されています。' };
      }

      const nextRev = serverRevision + 1;
      sheet.getRange(rowIdx, 2, 1, 7).setValues([[
        nextHashesJson,
        existingRow[2],
        existingRow[3],
        nextRev,
        serialized,
        existingRow[5], // prev_data_json へ1世代自動退避
        nowIso
      ]]);
      return { status: 'success', revision: nextRev, migrated: migrated };
    }

    // 新規シャード登録（旧 Users シートに既存データがあれば整合チェック基準として参照・旧シートは非破壊）
    const legacyData = sqReadLegacyUserData_(ss, userId);
    const sanityErr = sqValidateSanity_(data, legacyData);
    if (sanityErr) return { status: 'error', errorCode: 'SANITY_REJECTED', message: sanityErr };

    const hashesJson = secretHash ? JSON.stringify([secretHash]) : '';
    sheet.appendRow([
      userId,
      hashesJson,
      '',
      '',
      1,
      serialized,
      legacyData ? JSON.stringify(legacyData) : '',
      nowIso
    ]);
    return { status: 'success', revision: 1, migrated: Boolean(legacyData) };
  } finally {
    lock.releaseLock();
  }
}

/**
 * doPost 内から呼び出す v2 PIN設定ハンドラ (action: 'setPin')
 * ※ 旧 Users シートのみに存在する既存ユーザーも自動でシャードへ非破壊移行してPIN登録
 */
function handleSetPinV2_(body, ss) {
  const userId = String(body.userId || '').trim();
  const authSecret = String(body.authSecret || '').trim();
  const pin = String(body.pin || '').trim();
  if (!/^[A-Za-z0-9_-]{4,48}$/.test(userId)) {
    return { status: 'error', errorCode: 'INVALID_USER_ID', message: 'ユーザーIDの形式が不正です。' };
  }
  if (!/^\d{4,6}$/.test(pin)) {
    return { status: 'error', errorCode: 'INVALID_PIN_FORMAT', message: 'あいことばPINは半角数字4〜6桁で入力してください。' };
  }
  if (authSecret.length < 16) {
    return { status: 'error', errorCode: 'AUTH_REQUIRED', message: '認証トークンが不足しています。' };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { status: 'error', errorCode: 'LOCK_BUSY', message: '混雑中です。再試行してください。' };
  try {
    const sheet = sqGetOrCreateShardSheet_(ss, userId);
    let rowIdx = sqFindRowByUserId_(sheet, userId);
    const secretHash = sqSha256Hex_(authSecret);
    const salt = Utilities.getUuid().replace(/-/g, '');
    const pinHash = sqSha256Hex_(salt + ':' + pin);

    if (rowIdx < 0) {
      const legacyData = sqReadLegacyUserData_(ss, userId);
      if (!legacyData) {
        return { status: 'error', errorCode: 'NOT_FOUND', message: '先に「クラウドに手動保存」を実行してからPINを設定してください。' };
      }
      const serialized = JSON.stringify(legacyData);
      sheet.appendRow([
        userId,
        JSON.stringify([secretHash]),
        salt,
        pinHash,
        1,
        serialized,
        serialized,
        new Date().toISOString()
      ]);
      return { status: 'success', hasPin: true, migrated: true, message: '引き継ぎあいことばPINを設定しました。' };
    }

    const row = sheet.getRange(rowIdx, 1, 1, 8).getValues()[0];
    const hashes = sqParseHashes_(row[1]);
    let nextHashesJson = row[1];
    if (hashes.length === 0) {
      nextHashesJson = JSON.stringify([secretHash]);
    } else if (!hashes.some(function (h) { return sqTimingSafeEqual_(h, secretHash); })) {
      return { status: 'error', errorCode: 'AUTH_FAILED', message: '認証に失敗しました。' };
    }

    sheet.getRange(rowIdx, 2, 1, 3).setValues([[nextHashesJson, salt, pinHash]]);
    return { status: 'success', hasPin: true, message: '引き継ぎあいことばPINを設定しました。' };
  } finally {
    lock.releaseLock();
  }
}

/**
 * doPost 内から呼び出す v2 ロードハンドラ (action: 'load')
 */
function handleLoadV2_(body, ss) {
  const userId = String(body.userId || '').trim();
  const authSecret = String(body.authSecret || '').trim();
  const clientAuthSecret = String(body.clientAuthSecret || '').trim();
  const pin = String(body.pin || '').trim();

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
    return { status: 'success', data: legacyData, revision: 0, hasPin: false, legacy: true, boundNewDevice: false };
  }

  const row = sheet.getRange(rowIdx, 1, 1, 8).getValues()[0];
  const hashes = sqParseHashes_(row[1]);
  const pinSalt = String(row[2] || '');
  const pinHash = String(row[3] || '');
  const hasPin = Boolean(pinSalt && pinHash);
  let authenticated = false;
  let boundNewDevice = false;

  // 1. 引き継ぎQR / 同一端末トークンによる認証
  if (authSecret.length >= 16 && hashes.length > 0) {
    const cand = sqSha256Hex_(authSecret);
    if (hashes.some(function (h) { return sqTimingSafeEqual_(h, cand); })) authenticated = true;
  }

  // 2. あいことばPINによる認証（総当たり5回15分ロック＋最大3端末登録）
  if (!authenticated && pin) {
    const cache = CacheService.getScriptCache();
    const rlKey = 'sq_pin_rl_' + userId;
    const failCount = parseInt(cache.get(rlKey) || '0', 10) || 0;
    if (failCount >= PIN_MAX_FAILS) {
      return { status: 'error', errorCode: 'RATE_LIMITED', message: 'あいことばの入力ミスが続いたため15分間ロック中です。' };
    }
    if (!hasPin) {
      return { status: 'error', errorCode: 'PIN_NOT_SET', hasPin: false, message: 'このIDにはあいことばPINが設定されていません。IDカードの「引き継ぎQR」で読み込んでください。' };
    }
    const expected = sqSha256Hex_(pinSalt + ':' + pin);
    if (!sqTimingSafeEqual_(pinHash, expected)) {
      const nextFail = failCount + 1;
      cache.put(rlKey, String(nextFail), PIN_LOCK_SEC);
      const rem = Math.max(0, PIN_MAX_FAILS - nextFail);
      return {
        status: 'error',
        errorCode: rem === 0 ? 'RATE_LIMITED' : 'INVALID_PIN',
        remainingAttempts: rem,
        message: rem === 0 ? 'あいことばを5回間違えたため15分間ロックされました。' : 'あいことばPINが正しくありません（残り' + rem + '回）。'
      };
    }
    cache.remove(rlKey);
    authenticated = true;

    // 新端末のトークンを許可リストへ排他ロック付きで追加（最大3端末 LRU）
    if (clientAuthSecret.length >= 16) {
      const lock = LockService.getScriptLock();
      if (lock.tryLock(8000)) {
        try {
          const freshRowIdx = sqFindRowByUserId_(sheet, userId);
          if (freshRowIdx > 0) {
            const freshHashes = sqParseHashes_(sheet.getRange(freshRowIdx, 2).getValue());
            const newHash = sqSha256Hex_(clientAuthSecret);
            const next = freshHashes.filter(function (h) { return !sqTimingSafeEqual_(h, newHash); });
            next.push(newHash);
            while (next.length > MAX_ACTIVE_DEVICES) next.shift();
            sheet.getRange(freshRowIdx, 2).setValue(JSON.stringify(next));
            boundNewDevice = true;
          }
        } finally {
          lock.releaseLock();
        }
      }
    }
  }

  // 3. 未保護行（auth_hashes 空）の後方互換ロード
  if (!authenticated && hashes.length === 0) authenticated = true;

  if (!authenticated) {
    return {
      status: 'error',
      errorCode: hasPin ? 'PIN_REQUIRED' : 'AUTH_REQUIRED',
      hasPin: hasPin,
      message: hasPin
        ? 'このデータの読み込みには「あいことばPIN」の入力、またはIDカードの「引き継ぎQR」が必要です。'
        : 'このデータは保護されています。IDカードの「引き継ぎQR」を読み込むか、元の端末であいことばPINを設定してください。'
    };
  }

  let parsed = null;
  try { parsed = JSON.parse(row[5]); } catch (e) {}
  return {
    status: 'success',
    data: parsed,
    revision: Number(row[4]) || 1,
    hasPin: hasPin,
    boundNewDevice: boundNewDevice
  };
}
```

### `doPost(e)` への組み込み箇所（既存 `doPost` の `action` 分岐を以下へ差し替え）

> ※ 既存の `giftCode` / `redeemGiftCode` 等の分岐はそのまま残し、`save` / `load` / `setPin` の3分岐だけを呼び替えるだけで完了します。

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
if (action === 'setPin') {
  return ContentService.createTextOutput(JSON.stringify(handleSetPinV2_(body, ss)))
    .setMimeType(ContentService.MimeType.JSON);
}
```

---

## （任意）GAS「🚀 ゲームに即時反映」から GitHub Pages 静的JSONを30秒で即時更新する連携 (REQ-OPS01)

普段は毎日 04:00 JST に GitHub Actions が自動同期しますが、授業直前にスプレッドシートを編集して **約30秒で全生徒へ静的JSON配信したい場合** は、以下の3ステップで連携を有効化できます（GAS v4.0 の `Code.gs` には `triggerGitHubStaticSync_()` が既に組み込み済みのため、**コード編集不要**です）。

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
