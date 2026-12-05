# 画像付き問題出題機能（Ver 12.2.0）GAS導入・運用ガイド

本ガイドでは、画像付き問題出題機能（[要件定義書⑨](./specs/09_req_question_image_overlay.md)）に対応するための **Google ドライブ運用設定・GASスクリプト改修・問題画像URL一括取得ツールの導入手順** をまとめます。

---

## 1. Google ドライブ問題画像フォルダの準備

1. Google ドライブの `STUDY_QUEST_DATABASE` フォルダ内（または任意の場所）に、問題画像専用フォルダ（例: `QuestionImages`）を作成します。
   - 配下に `社会/小4_都道府県`・`算数/図形` などのサブフォルダを自由に作成できます（後述のツールが再帰走査します）。
2. `QuestionImages` フォルダを右クリック ＞「**共有**」＞「一般的なアクセス」を **「リンクを知っている全員（閲覧者）」** に設定します。
   - 親フォルダに設定しておけば、今後配下へアップロードするすべての画像に自動で閲覧権限が継承されます。
3. フォルダのURL（`https://drive.google.com/drive/folders/<フォルダID>`）を控えます。

> [!TIP]
> **画像作成のおすすめ設定（拡大なし・一目で判読できる設計）**
> - 形式：PNG / JPEG / WebP（透過PNGの黒線・白地図・図形もゲーム側で白地カード上に描画されるため鮮明に見えます）
> - 余白を少なくトリミングし、文字や図形を大きめに配置するとスマホ縦画面でもストレスなく読めます。

---

## 2. `SQ_Master` の GAS 改修（`Code.gs` + `Question_Image_Helper.gs`）

`SQ_Master` スプレッドシートを開き、「**拡張機能**」＞「**Apps Script**」から以下2つを適用します。

### 2-1. 新規スクリプト `Question_Image_Helper.gs` の追加（URL一覧自動取得ツール）
左メニュー「**＋**」＞「**スクリプト**」でファイル名 `Question_Image_Helper` を作成し、以下を貼り付けて保存します。

```javascript
// ============================================================================
// STUDY QUEST RPG - SQ_Master: Question_Image_Helper.gs (Ver 12.2.0)
// Google ドライブ問題画像フォルダ内の画像URL・サムネイル・公開状態を一覧自動出力
// ============================================================================

const QUESTION_IMAGE_FOLDER_PROP_KEY = 'QUESTION_IMAGE_FOLDER_ID';
const QUESTION_IMAGE_SHEET_NAME = '問題画像一覧';

const SUPPORTED_QUESTION_IMAGE_MIMES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/svg+xml'
];

function extractDriveFolderId(rawInput) {
  if (!rawInput) return '';
  const trimmed = String(rawInput).trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch) return idParamMatch[1];
  return trimmed;
}

function setQuestionImageFolderId() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  const currentId = props.getProperty(QUESTION_IMAGE_FOLDER_PROP_KEY) || '';

  const res = ui.prompt(
    '⚙️ 問題画像フォルダの設定',
    `Google ドライブの「問題画像フォルダ」のURLまたはフォルダIDを入力してください。\n（現在設定: ${currentId || '未設定'}）`,
    ui.ButtonSet.OK_CANCEL
  );

  if (res.getSelectedButton() !== ui.Button.OK) return null;

  const folderId = extractDriveFolderId(res.getResponseText());
  if (!folderId) {
    ui.alert('入力エラー', 'フォルダURLまたはフォルダIDが空です。', ui.ButtonSet.OK);
    return null;
  }

  try {
    const folder = DriveApp.getFolderById(folderId);
    props.setProperty(QUESTION_IMAGE_FOLDER_PROP_KEY, folderId);
    ui.alert(
      '設定完了',
      `問題画像フォルダを設定しました。\nフォルダ名: ${folder.getName()}\nフォルダID: ${folderId}`,
      ui.ButtonSet.OK
    );
    return folderId;
  } catch (err) {
    ui.alert(
      'フォルダ取得エラー',
      `指定されたフォルダにアクセスできませんでした。\nIDや権限を確認してください。\n詳細: ${err.message}`,
      ui.ButtonSet.OK
    );
    return null;
  }
}

function collectQuestionImagesRecursive(folder, currentPath, outList) {
  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    if (file.isTrashed()) continue;

    const mime = String(file.getMimeType() || '').toLowerCase();
    if (SUPPORTED_QUESTION_IMAGE_MIMES.indexOf(mime) === -1) continue;

    const fileId = file.getId();
    const normalizedUrl = `https://lh3.googleusercontent.com/d/${fileId}`;

    let isPublic = false;
    try {
      const access = file.getSharingAccess();
      isPublic = (
        access === DriveApp.Access.ANYONE ||
        access === DriveApp.Access.ANYONE_WITH_LINK
      );
    } catch (permErr) {
      isPublic = false;
    }

    outList.push({
      folderPath: currentPath || '（ルート）',
      fileName: file.getName(),
      fileId: fileId,
      normalizedUrl: normalizedUrl,
      isPublic: isPublic,
      updatedAt: Utilities.formatDate(file.getLastUpdated(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm')
    });
  }

  const subFolders = folder.getFolders();
  while (subFolders.hasNext()) {
    const sub = subFolders.next();
    if (sub.isTrashed()) continue;
    const nextPath = currentPath ? `${currentPath}/${sub.getName()}` : sub.getName();
    collectQuestionImagesRecursive(sub, nextPath, outList);
  }
}

function syncQuestionImageListSheet() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  let folderId = props.getProperty(QUESTION_IMAGE_FOLDER_PROP_KEY) || '';

  if (!folderId) {
    folderId = setQuestionImageFolderId();
    if (!folderId) return;
  }

  let rootFolder;
  try {
    rootFolder = DriveApp.getFolderById(folderId);
  } catch (err) {
    ui.alert(
      'フォルダ取得失敗',
      `設定済みのフォルダID（${folderId}）を開けませんでした。\n「⚙️ 問題画像フォルダIDを設定」から再設定してください。\n詳細: ${err.message}`,
      ui.ButtonSet.OK
    );
    return;
  }

  const collected = [];
  collectQuestionImagesRecursive(rootFolder, '', collected);

  collected.sort((a, b) => {
    const pCmp = a.folderPath.localeCompare(b.folderPath, 'ja', { numeric: true });
    if (pCmp !== 0) return pCmp;
    return a.fileName.localeCompare(b.fileName, 'ja', { numeric: true });
  });

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(QUESTION_IMAGE_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(QUESTION_IMAGE_SHEET_NAME);
  } else {
    sheet.clear();
  }

  const headers = [
    'フォルダパス',
    'ファイル名',
    'プレビュー',
    '画像URL（貼付用）',
    'ファイルID',
    '公開状態',
    '更新日時'
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length)
    .setBackground('#1e293b')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setHorizontalAlignment('center');
  sheet.setFrozenRows(1);

  let privateCount = 0;
  if (collected.length > 0) {
    const rows = collected.map(item => {
      if (!item.isPublic) privateCount++;
      return [
        item.folderPath,
        item.fileName,
        `=IMAGE("${item.normalizedUrl}")`,
        item.normalizedUrl,
        item.fileId,
        item.isPublic ? '✅ 公開OK' : '⚠️ 未公開（要共有設定）',
        item.updatedAt
      ];
    });

    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
    sheet.getRange(2, 1, rows.length, headers.length).setVerticalAlignment('middle');
    sheet.getRange(2, 3, rows.length, 1).setHorizontalAlignment('center');
    sheet.getRange(2, 6, rows.length, 1).setHorizontalAlignment('center');
    sheet.setRowHeights(2, rows.length, 56);
  }

  sheet.setColumnWidth(1, 180);
  sheet.setColumnWidth(2, 200);
  sheet.setColumnWidth(3, 96);
  sheet.setColumnWidth(4, 380);
  sheet.setColumnWidth(5, 250);
  sheet.setColumnWidth(6, 170);
  sheet.setColumnWidth(7, 130);

  ss.setActiveSheet(sheet);

  let summary = `フォルダ「${rootFolder.getName()}」から ${collected.length} 件の画像を取得し、「${QUESTION_IMAGE_SHEET_NAME}」シートを更新しました。\n\nD列「画像URL（貼付用）」を各学年スプレッドシートのL列「画像URL」へ貼り付けてご使用ください。`;
  if (privateCount > 0) {
    summary += `\n\n⚠️ 注意: ${privateCount} 件の画像が「未公開」になっています。\nゲーム内で表示するには、親フォルダの共有設定を「リンクを知っている全員：閲覧者」にしてください。`;
  }

  ui.alert('🖼️ 問題画像URL一覧 更新完了', summary, ui.ButtonSet.OK);
}
```

### 2-2. 既存 `Code.gs` への追加・変更（3箇所・既存機能無影響）

既存のギフトコード機能等を壊さないよう、以下の3箇所だけを追記・差し替えします。

#### ① Google ドライブURL正規化ヘルパーの追加
`Code.gs` の上部（`getGradeJsonName` の下など）に以下を追加します：

```javascript
/**
 * Google ドライブ共有URL等を lh3.googleusercontent.com/d/<ID> 形式へ正規化
 */
function normalizeDriveImageUrl(rawUrl) {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  if (!trimmed.startsWith('http')) return trimmed;
  if (trimmed.indexOf('lh3.googleusercontent.com') !== -1) return trimmed;
  if (trimmed.indexOf('drive.google.com') !== -1) {
    const m1 = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const m2 = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    const id = m1 ? m1[1] : (m2 ? m2[1] : '');
    if (id) return `https://lh3.googleusercontent.com/d/${id}`;
  }
  return trimmed;
}
```

#### ② `onOpen()` メニューへ2項目を追加
既存の `onOpen()` 内の `.addToUi();` の直前に以下を追加します：

```javascript
    .addSeparator()
    .addItem('🖼️ 問題画像URL一覧を更新', 'syncQuestionImageListSheet')
    .addItem('⚙️ 問題画像フォルダIDを設定', 'setQuestionImageFolderId')
```

#### ③ `buildGradeJson()` 内の行読み取りループ（12列目 `画像URL` 対応・空欄時は省略）
`buildGradeJson()` の通常教科シート走査ループを以下のように更新します（既存の11列シートでも100%後方互換で動作します）：

```javascript
    const headerRow = rows[0] || [];
    let imgColIdx = 11; // 既定は L列（0始まりで11）
    for (let c = 0; c < headerRow.length; c++) {
      const h = String(headerRow[c] || '').trim();
      if (h === '画像URL' || h === '問題画像URL' || h === 'imageUrl') {
        imgColIdx = c;
        break;
      }
    }

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const [id, grade, unit, subject, question, ans, w1, w2, w3, explain, rowActive] = row;
      if (!question || ans === undefined || ans === null || String(ans).trim() === '') continue;
      if (rowActive === false || rowActive === 'FALSE') continue;

      const safeChoices = [ans, w1, w2, w3]
        .filter(v => v !== undefined && v !== null && String(v).trim() !== '')
        .map(String);

      const qObj = {
        id: id ? id.toString() : `q_${gradeCode}_${r}`,
        grade: grade ? grade.toString() : gradeCode,
        unit: unit ? unit.toString() : '',
        subject: subject ? subject.toString() : subjectName,
        question: question.toString(),
        answer: ans.toString(),
        wrong1: (w1 !== undefined && w1 !== null) ? w1.toString() : '',
        wrong2: (w2 !== undefined && w2 !== null) ? w2.toString() : '',
        wrong3: (w3 !== undefined && w3 !== null) ? w3.toString() : '',
        choices: safeChoices,
        explain: (explain !== undefined && explain !== null) ? explain.toString() : ''
      };

      // L列「画像URL」が入力されている場合のみ imageUrl を正規化出力（未入力行のJSON肥大化を防止）
      const rawImg = row.length > imgColIdx ? row[imgColIdx] : '';
      const normalizedImg = normalizeDriveImageUrl(rawImg);
      if (normalizedImg) {
        qObj.imageUrl = normalizedImg;
      }

      allQuestions.push(qObj);
      qCount++;
    }
```

保存後、`SQ_Master` の Apps Script で「デプロイを管理」から **新バージョンで再デプロイ** してください（既存のウェブアプリURLはそのまま維持されます）。

---

## 3. 各学年スプレッドシート（`Question_Generator.gs`）の12列対応

各学年スプレッドシートの `Question_Generator.gs` について、以下の4箇所を12列対応へ更新すると、シート自動作成・ヘッダー修復・AI自動作問時も L列 `画像URL` が安全に保持されます。

1. `QUESTION_HEADERS` 配列の末尾に `'画像URL'` を追加：
   ```javascript
   const QUESTION_HEADERS = [
     'ID', '学年', '単元', '教科', '問題文', '正解', '誤答1', '誤答2', '誤答3', '解説', '有効', '画像URL'
   ];
   ```
2. シート作成時の列幅設定（`sheet.setColumnWidth(11, 60);` の直後）に L列を追加：
   ```javascript
   sheet.setColumnWidth(12, 260); // 画像URL
   ```
3. AI作問書き込み配列（`'TRUE'` の直後）に空文字 `''` を追加し、列数を `11` → `QUESTION_HEADERS.length`（12）へ変更：
   ```javascript
       item.explain,
       'TRUE',
       ''
     ];
   });
   const targetRow = sheet.getLastRow() + 1;
   sheet.getRange(targetRow, 1, rowsToInsert.length, QUESTION_HEADERS.length).setValues(rowsToInsert);
   ```
4. `ensureValidHeaders()` の縦並びヘッダー判定：`if ((lastRow === 11 || lastRow === 12) && lastCol === 1)` に変更。

---

## 4. 日常の運用フロー（画像問題を追加する手順）

1. Google ドライブの `QuestionImages` フォルダへ問題画像をアップロード。
2. `SQ_Master` を開き、上部メニュー「**⚔️ STUDY QUEST**」＞「**🖼️ 問題画像URL一覧を更新**」を実行。
3. 自動生成された `問題画像一覧` シートでプレビューと `✅ 公開OK` を確認し、**D列「画像URL（貼付用）」** をコピー。
4. 対象学年スプレッドシートの教科シートを開き、対象問題行の **L列「画像URL」** へ貼り付け。
5. `SQ_Master` の「**⚔️ STUDY QUEST**」メニューから **特定学年のみ即時反映（または全学年集約ビルド）** を実行すると、生徒端末へ自動同期（SWR）で即座に配信されます。
