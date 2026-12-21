/**
 * 参加者一覧シートと分類シート。
 *
 * 列は見出しの文字列で探すので、管理者が列を足したり並べ替えたりしても動く（見出しは変えないこと）。
 * 分類シートは FILTER 関数で参加者一覧を表示するだけなので、編集は参加者一覧で行う。
 */

/**
 * プルダウンの値ごとの色（背景・文字）。条件付き書式で付ける。読み取りアプリのバッジの色とそろえる。
 * ファイルの読み込み順に左右されないよう、定数ではなく関数にしている。
 */
function choiceColors_() {
  const gray = { bg: '#e8eaed', fg: '#3c4043' };
  const green = { bg: '#d4edda', fg: '#0d652d' };
  return {
    [STATUS.NOT_ATTENDED]: gray,
    [STATUS.ATTENDED]: green,
    [STATUS.CANCELLED]: { bg: '#fad2cf', fg: '#a50e0e' },
    [PAYMENT_STATUS.UNPAID]: { bg: '#fde2c4', fg: '#8a4b00' },
    [PAYMENT_STATUS.PAID]: green,
    [PAYMENT_STATUS.NOT_REQUIRED]: gray,
  };
}

/** 参加者一覧・分類シートのデータの行の高さ（px）。データの行は上下を中央にそろえる。見出しの行もこの高さにする。 */
const DATA_ROW_HEIGHT = 30;

/** 見出し（1 行目）の高さを固定し、上下左右の中央にそろえる（参加者一覧・分類シート・メール文面シート）。 */
function alignHeaderRow_(sheet) {
  sheet.setRowHeightsForced(1, 1, DATA_ROW_HEIGHT);
  sheet.getRange(1, 1, 1, sheet.getMaxColumns()).setHorizontalAlignment('center').setVerticalAlignment('middle');
}

/**
 * 参加者一覧の列。CONFIG によって増減する。
 * width は最低の幅（px）。見出しが全部見える幅より狭ければ、見出しに合わせる。
 */
function participantColumns_() {
  const DATE = 'yyyy/mm/dd hh:mm';
  const cols = [
    { key: 'participantId', header: '参加者ID', width: 120 },
    { key: 'name', header: '氏名', width: 120 },
    { key: 'status', header: '参加者ステータス', choices: [STATUS.NOT_ATTENDED, STATUS.ATTENDED, STATUS.CANCELLED] },
  ];
  if (paymentEnabled_()) {
    cols.push(
      { key: 'paymentStatus', header: '決済ステータス', choices: [PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.PAID, PAYMENT_STATUS.NOT_REQUIRED] },
      { key: 'paidAt', header: '決済日時', format: DATE, width: 130 },
      { key: 'paymentRef', header: '決済ID', width: 160 },
      { key: 'paymentLink', header: '決済リンク', width: 200 }
    );
    if (CONFIG.payment.provider === 'square') cols.push({ key: 'paymentOrderId', header: 'Square注文ID', width: 160 });
  }
  cols.push(
    { key: 'email', header: 'メールアドレス', width: 200 },
    { key: 'plan', header: 'プラン', width: 100 },
    { key: 'planId', header: 'プランID' },
    { key: 'amount', header: '金額', format: '#,##0' }
  );
  if (CONFIG.receipt.enabled) {
    cols.push({ key: 'receipt', header: '領収書' }, { key: 'receiptName', header: '領収書の宛名', width: 160 });
    if (paymentEnabled_()) cols.push({ key: 'receiptUrl', header: '領収書PDF', width: 200 });
  }
  (CONFIG.fields || []).forEach((f) => cols.push({ key: f.key, header: f.label, width: 100 }));
  cols.push({ key: 'qrUrl', header: 'QRコード', width: 200 }, { key: 'qrSentAt', header: 'QR送信日時', format: DATE, width: 130 });
  if (paymentEnabled_()) cols.push({ key: 'paidMailSentAt', header: '決済完了メール送信日時', format: DATE, width: 130 });
  cols.push(
    { key: 'checkedInAt', header: '受付日時', format: DATE, width: 130 },
    { key: 'error', header: 'エラー', width: 200 },
    { key: 'note', header: '備考', width: 160 },
    { key: 'registeredAt', header: '登録日時', format: DATE, width: 130 }
  );
  const colors = choiceColors_();
  cols.forEach((c) => {
    if (c.choices) c.colors = c.choices.filter((v) => colors[v]).map((v) => Object.assign({ value: v }, colors[v]));
  });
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
  const added = ctx.sheet.getLastRow();
  // シートの行が足りずに増えた行は既定の高さ・配置になるので、データの行にそろえる
  ctx.sheet.setRowHeightsForced(added, 1, DATA_ROW_HEIGHT);
  ctx.sheet.getRange(added, 1, 1, width).setVerticalAlignment('middle');
  return added;
}

/** 「エラー」列の、prefix で始まるエラーを msg に置き換える（msg が空なら消す）。ほかのエラーは残す。 */
function setError_(ctx, row, prefix, msg) {
  if (!ctx.index.error) return;
  const current = String(ctx.sheet.getRange(row, ctx.index.error).getValue() || '');
  const others = current.split(' / ').filter((e) => e && e.indexOf(`${prefix}：`) !== 0);
  const next = (msg ? others.concat(`${prefix}：${msg}`) : others).join(' / ');
  if (next !== current) updateRecord_(ctx, row, { error: next });
}

// ---- 作成 ----

/**
 * 参加者一覧を作る。すでにあれば、足りない列だけを右端に足す（項目を追加したときに使える）。
 * 既存のシートで「氏名」が「参加者ID」の隣にないときは、隣へ動かす（データ・入力規則・書式も一緒に動く）。
 */
function buildParticipantSheet_(ss) {
  const cols = participantColumns_();
  let sheet = ss.getSheetByName(CONFIG.sheetNames.participants);
  if (!sheet) sheet = ss.insertSheet(CONFIG.sheetNames.participants, 0);
  const lastCol = sheet.getLastColumn();
  const existing = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].filter(String) : [];
  const missing = cols.filter((c) => existing.indexOf(c.header) < 0);
  let headers = existing.concat(missing.map((c) => c.header));
  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  headers = moveNameNextToId_(sheet, headers);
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
  applyColumnStyles_(sheet, headers);
  return sheet;
}

/** 「氏名」の列を「参加者ID」の右隣へ動かす（後から並び順を変えたため、既存のシートにも合わせる）。並び替えた後の見出しを返す。 */
function moveNameNextToId_(sheet, headers) {
  const idCol = headers.indexOf('参加者ID') + 1;
  const nameCol = headers.indexOf('氏名') + 1;
  if (!idCol || !nameCol || nameCol === idCol + 1) return headers;
  // moveColumns は「動かす前の列番号で数えた destinationIndex の列の前」に入れる。氏名が左右どちらにあっても、参加者ID の次の列の前
  sheet.moveColumns(sheet.getRange(1, nameCol), idCol + 1);
  return sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(String);
}

/** 列を足したとき（CONFIG.fields に項目を足したときなど）や、列の並びを直したいときに実行する。 */
function syncColumns() {
  const ss = getSs_();
  buildParticipantSheet_(ss);
  buildViewSheets_(ss);
  buildMailTemplateSheet_(ss);
  ss.toast('参加者一覧の列・分類シート・メール文面シートを更新しました。');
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
    sheet.setFrozenColumns(1);
    // FILTER の結果には参加者一覧の書式が付かないので、日時などの表示形式をこのシートにも付ける
    applyColumnStyles_(sheet, headers);
    sheet.getRange(1, 1).setNote('このシートは参加者一覧から自動で表示しています。編集は参加者一覧で行ってください。');
    created.push(d.name);
  });
  setProp_('VIEW_SHEETS', JSON.stringify(created));
}

// ---- 列の幅・表示形式・色 ----

/** 見出しの文字が全部見える幅（px）。全角は 1 文字 15px、半角は 8px、余白とプルダウンの矢印の分を足す。 */
function headerWidth_(text, hasDropdown) {
  let w = 0;
  for (const ch of String(text || '')) w += /[\x20-\x7e\uff61-\uff9f]/.test(ch) ? 8 : 15;
  return w + 28 + (hasDropdown ? 24 : 0);
}

/**
 * 列の幅・表示形式（日時・金額）・プルダウンの色を付ける。参加者一覧と分類シートの両方で使う。
 * 列は見出しの文字で探す（管理者が足した列は、見出しに合わせた幅だけ付ける）。
 */
function applyColumnStyles_(sheet, headers) {
  const byHeader = {};
  participantColumns_().forEach((c) => (byHeader[c.header] = c));
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  // 見出し（1 行目）は高さを固定し、上下左右の中央にそろえる
  alignHeaderRow_(sheet);
  // データの行（2 行目から）は高さを固定し、上下を中央にそろえる。折り返しや長い文字があっても広げない
  sheet.setRowHeightsForced(2, rows, DATA_ROW_HEIGHT);
  sheet.getRange(2, 1, rows, sheet.getMaxColumns()).setVerticalAlignment('middle');
  headers.forEach((h, i) => {
    if (!h) return;
    const c = byHeader[h] || {};
    sheet.setColumnWidth(i + 1, Math.max(headerWidth_(h, !!c.choices), c.width || 0));
    if (c.format) sheet.getRange(2, i + 1, rows, 1).setNumberFormat(c.format);
  });
  applyChoiceColors_(sheet, headers);
}

/** 参加者ステータス・決済ステータスの値ごとに、条件付き書式で色を付ける（前に付けた同じ列の書式は置き換える）。 */
function applyChoiceColors_(sheet, headers) {
  const targets = participantColumns_()
    .filter((c) => c.colors && c.colors.length)
    .map((c) => ({ col: headers.indexOf(c.header) + 1, colors: c.colors }))
    .filter((t) => t.col > 0);
  const targetCols = targets.map((t) => t.col);
  const kept = sheet
    .getConditionalFormatRules()
    .filter((r) => !r.getRanges().some((rg) => rg.getNumColumns() === 1 && targetCols.indexOf(rg.getColumn()) >= 0));
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  const added = [];
  targets.forEach((t) => {
    const range = sheet.getRange(2, t.col, rows, 1);
    t.colors.forEach((c) => {
      added.push(
        SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(c.value).setBackground(c.bg).setFontColor(c.fg).setRanges([range]).build()
      );
    });
  });
  sheet.setConditionalFormatRules(kept.concat(added));
}
