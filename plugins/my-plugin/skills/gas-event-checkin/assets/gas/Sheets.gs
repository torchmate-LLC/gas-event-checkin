/**
 * 参加者一覧シートと分類シート。
 *
 * 列は見出しの文字列で探すので、管理者が列を足したり並べ替えたりしても動く（見出しは変えないこと）。
 * 分類シートは FILTER 関数で参加者一覧を表示するだけなので、編集は参加者一覧で行う。
 */

/** 参加者一覧の列。CONFIG によって増減する。 */
function participantColumns_() {
  const cols = [
    { key: 'participantId', header: '参加者ID' },
    { key: 'registeredAt', header: '登録日時', format: 'yyyy/mm/dd hh:mm' },
    { key: 'status', header: '参加者ステータス', choices: [STATUS.NOT_ATTENDED, STATUS.ATTENDED, STATUS.CANCELLED] },
  ];
  if (paymentEnabled_()) {
    cols.push(
      { key: 'paymentStatus', header: '決済ステータス', choices: [PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.PAID, PAYMENT_STATUS.NOT_REQUIRED] },
      { key: 'paidAt', header: '決済日時', format: 'yyyy/mm/dd hh:mm' },
      { key: 'paymentRef', header: '決済ID' },
      { key: 'paymentLink', header: '決済リンク' }
    );
    if (CONFIG.payment.provider === 'square') cols.push({ key: 'paymentOrderId', header: 'Square注文ID' });
  }
  cols.push(
    { key: 'name', header: '氏名' },
    { key: 'email', header: 'メールアドレス' },
    { key: 'plan', header: 'プラン' },
    { key: 'planId', header: 'プランID' },
    { key: 'amount', header: '金額', format: '#,##0' }
  );
  if (CONFIG.receipt.enabled) {
    cols.push({ key: 'receipt', header: '領収書' }, { key: 'receiptName', header: '領収書の宛名' });
  }
  (CONFIG.fields || []).forEach((f) => cols.push({ key: f.key, header: f.label }));
  cols.push(
    { key: 'qrUrl', header: 'QRコード' },
    { key: 'qrFileId', header: 'QRファイルID' },
    { key: 'qrSentAt', header: 'QR送信日時', format: 'yyyy/mm/dd hh:mm' },
    { key: 'checkedInAt', header: '受付日時', format: 'yyyy/mm/dd hh:mm' },
    { key: 'responseId', header: 'フォーム回答ID' },
    { key: 'error', header: 'エラー' },
    { key: 'note', header: '備考' }
  );
  return cols;
}

/** 分類シートの定義（名前と、どの列がどの値の行を出すか）。 */
function viewSheetDefs_() {
  const defs = [];
  if (CONFIG.splitSheets.byPlan && CONFIG.plans.length > 1) {
    CONFIG.plans.forEach((p) => defs.push({ name: `プラン_${p.name}`, key: 'planId', value: p.id, mode: 'eq' }));
  }
  if (CONFIG.receipt.enabled && CONFIG.splitSheets.receipt) {
    defs.push({ name: '領収書が必要な参加者', key: 'receipt', value: RECEIPT.REQUIRED, mode: 'eq' });
  }
  (CONFIG.fields || []).forEach((f) => {
    if (!f.splitSheet) return;
    f.options.forEach((o) => {
      defs.push({ name: `${f.label}_${o}`, key: f.key, value: o, mode: f.type === 'checkbox' ? 'contains' : 'eq' });
    });
  });
  defs.forEach((d) => (d.name = safeName_(d.name, 90)));
  return defs;
}

function getSs_() {
  return SpreadsheetApp.openById(requireProp_('SPREADSHEET_ID'));
}

/** 参加者一覧のシートと、列のキー → 列番号（1 始まり）。 */
function getSheetContext_() {
  const ss = getSs_();
  const sheet = ss.getSheetByName(CONFIG.sheetNames.participants);
  if (!sheet) throw new Error(`シート「${CONFIG.sheetNames.participants}」が見つかりません。`);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const index = {};
  participantColumns_().forEach((c) => {
    const i = headers.indexOf(c.header);
    if (i >= 0) index[c.key] = i + 1;
  });
  ['participantId', 'status'].forEach((k) => {
    if (!index[k]) throw new Error(`参加者一覧に必須の列（${k}）がありません。見出しを変えていないか確認してください。`);
  });
  return { ss, sheet, index };
}

function findRow_(ctx, key, value) {
  if (!value || !ctx.index[key]) return 0;
  const last = ctx.sheet.getLastRow();
  if (last < 2) return 0;
  const cell = ctx.sheet
    .getRange(2, ctx.index[key], last - 1, 1)
    .createTextFinder(String(value))
    .matchEntireCell(true)
    .matchCase(true)
    .findNext();
  return cell ? cell.getRow() : 0;
}

function readRecord_(ctx, row) {
  const values = ctx.sheet.getRange(row, 1, 1, ctx.sheet.getLastColumn()).getValues()[0];
  const rec = { _row: row };
  Object.keys(ctx.index).forEach((k) => (rec[k] = values[ctx.index[k] - 1]));
  return rec;
}

function readAllRecords_(ctx) {
  const last = ctx.sheet.getLastRow();
  if (last < 2) return [];
  const values = ctx.sheet.getRange(2, 1, last - 1, ctx.sheet.getLastColumn()).getValues();
  return values
    .map((v, i) => {
      const rec = { _row: i + 2 };
      Object.keys(ctx.index).forEach((k) => (rec[k] = v[ctx.index[k] - 1]));
      return rec;
    })
    .filter((r) => r.participantId);
}

function updateRecord_(ctx, row, patch) {
  Object.keys(patch).forEach((k) => {
    const c = ctx.index[k];
    if (c) ctx.sheet.getRange(row, c).setValue(sanitizeCell_(patch[k]));
  });
}

function appendRecord_(ctx, rec) {
  const width = ctx.sheet.getLastColumn();
  const row = new Array(width).fill('');
  Object.keys(rec).forEach((k) => {
    const c = ctx.index[k];
    if (c) row[c - 1] = sanitizeCell_(rec[k]);
  });
  ctx.sheet.appendRow(row);
  return ctx.sheet.getLastRow();
}

// ---- 作成 ----

/**
 * 参加者一覧を作る。すでにあれば、足りない列だけを右端に足す（項目を追加したときに使える）。
 */
function buildParticipantSheet_(ss) {
  const cols = participantColumns_();
  let sheet = ss.getSheetByName(CONFIG.sheetNames.participants);
  if (!sheet) sheet = ss.insertSheet(CONFIG.sheetNames.participants, 0);
  const lastCol = sheet.getLastColumn();
  const existing = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].filter(String) : [];
  const missing = cols.filter((c) => existing.indexOf(c.header) < 0);
  const headers = existing.concat(missing.map((c) => c.header));
  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#eef2f7');
  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(1);
  const rows = sheet.getMaxRows() - 1;
  cols.forEach((c) => {
    const range = sheet.getRange(2, headers.indexOf(c.header) + 1, rows, 1);
    if (c.choices) {
      range.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(c.choices, true).setAllowInvalid(false).build());
    }
    if (c.format) range.setNumberFormat(c.format);
  });
  sheet.autoResizeColumns(1, headers.length);
  return sheet;
}

/** 列を足したとき（CONFIG.fields に項目を足したときなど）に実行する。 */
function syncColumns() {
  const ss = getSs_();
  buildParticipantSheet_(ss);
  buildViewSheets_(ss);
  ss.toast('参加者一覧の列と分類シートを更新しました。');
}

function colLetter_(n) {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** 分類シートを作り直す（前に作ったものは消す）。メニューからも呼ぶ。 */
function rebuildViewSheets() {
  const ss = getSs_();
  buildViewSheets_(ss);
  ss.toast('分類シートを作り直しました。');
}

function buildViewSheets_(ss) {
  const old = JSON.parse(prop_('VIEW_SHEETS') || '[]');
  old.forEach((name) => {
    const s = ss.getSheetByName(name);
    if (s) ss.deleteSheet(s);
  });
  const ctx = getSheetContext_();
  const headers = ctx.sheet.getRange(1, 1, 1, ctx.sheet.getLastColumn()).getValues()[0];
  const src = "'" + CONFIG.sheetNames.participants.replace(/'/g, "''") + "'";
  const lastCol = colLetter_(headers.length);
  const created = [];
  viewSheetDefs_().forEach((d) => {
    const keyIndex = ctx.index[d.key];
    if (!keyIndex) return;
    const keyCol = colLetter_(keyIndex);
    const value = String(d.value).replace(/"/g, '""');
    const cond =
      d.mode === 'contains'
        ? `ISNUMBER(SEARCH("${value}", ${src}!${keyCol}2:${keyCol}))`
        : `${src}!${keyCol}2:${keyCol}="${value}"`;
    const sheet = ss.getSheetByName(d.name) || ss.insertSheet(d.name);
    sheet.clear();
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#f5f5f5');
    sheet.getRange('A2').setFormula(`=IFERROR(FILTER(${src}!A2:${lastCol}, ${cond}), "")`);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1).setNote('このシートは参加者一覧から自動で表示しています。編集は参加者一覧で行ってください。');
    created.push(d.name);
  });
  setProp_('VIEW_SHEETS', JSON.stringify(created));
}
