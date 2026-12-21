/**
 * メールの文面（件名・本文）を、スプレッドシートの「メール文面」シートで編集できるようにする。
 *
 * - シートは setup と、メニュー「列と分類シートを更新」で作る。すでにあれば中身は変えず、足りないメールの行だけ足す。
 * - 行の初期値は CONFIG.mail.*（autoReply・paidMail・qrMail・paymentReminder）。CONFIG にない paymentReminder は DEFAULT_MAIL の文面を使う。
 * - 送るときはシートの件名・本文を使う。シートがない・行がない・セルが空なら、CONFIG の値を使う。
 * - 行は「キー」列（隠し列）で探すので、行を並べ替えてもよい。キーは変えないこと。
 * - メニュー「メール文面をテスト送信（自分宛て）」で、編集した文面をサンプルの値で確かめられる。
 */

function mailTemplateSheetName_() {
  return (CONFIG.sheetNames && CONFIG.sheetNames.mailTemplates) || 'メール文面';
}

const MAIL_TEMPLATE_HEADERS = ['メール', '件名', '本文', '送るとき・注意', 'キー（変更しない）'];

const MAIL_VARS_HELP = [
  '差し込み：{{eventName}} {{eventDate}} {{venue}} {{organizer}} {{contactEmail}}',
  '  {{name}} {{participantId}} {{planName}} {{price}} {{amount}} {{paymentLink}} {{receiptName}}',
  '  決済完了メールだけ：{{paidAt}} {{receiptNo}}',
  '  QR メールだけ：{{qrImage}}（QR コードの画像が入る位置。必ず入れる）',
  '条件ブロック：{{#needsPayment}}…{{/needsPayment}}（未決済で決済が必要なとき）',
  '  {{#paid}}…{{/paid}} {{#free}}…{{/free}} {{#receiptRequired}}…{{/receiptRequired}}',
  '  {{^key}}…{{/key}} は key が偽のときだけ出す',
].join('\n');

/** CONFIG.mail にないときの初期の文面（決済リンクの再送は後から足したため、既存の Config.gs にはない）。 */
const DEFAULT_MAIL = {
  paymentReminder: {
    subject: '【{{eventName}}】お支払いのご案内',
    body: [
      '{{name}} 様',
      '',
      '{{eventName}} のお支払いがまだ確認できていません。',
      '次のリンクからお支払いください。',
      '',
      'プラン：{{planName}}（{{amount}}）',
      'お支払い：{{paymentLink}}',
      '',
      '参加者 ID：{{participantId}}',
      '',
      'お問い合わせ：{{organizer}}（{{contactEmail}}）',
    ].join('\n'),
  },
};

/** 初期の文面（CONFIG.mail、なければ DEFAULT_MAIL）。 */
function defaultMailTemplate_(key) {
  return (CONFIG.mail && CONFIG.mail[key]) || DEFAULT_MAIL[key] || {};
}

/** シートに並べるメール。決済が無効なら決済完了メール・決済リンクの再送は出さない。 */
function mailTemplateDefs_() {
  const defs = [
    { key: 'autoReply', label: '自動返信', when: 'フォームの送信時に送る。決済が必要なら {{#needsPayment}}…{{paymentLink}}…{{/needsPayment}} で決済リンクを入れる。' },
  ];
  if (paymentEnabled_()) {
    defs.push({ key: 'paidMail', label: '決済完了メール', when: '決済が完了したときに 1 人 1 回送る。領収書が必要な人には PDF を添付する（{{#receiptRequired}}…{{/receiptRequired}} で案内を書く）。' });
    defs.push({ key: 'paymentReminder', label: '決済リンクの再送', when: '当日、読み取りアプリで未決済の人に「決済リンクを再送」を押したときに送る。{{paymentLink}} を必ず入れる。' });
  }
  defs.push({ key: 'qrMail', label: 'QR メール', when: '当日前の一斉送信で送る。{{qrImage}} の位置に QR コードの画像が入る（必ず入れる）。' });
  return defs;
}

// ---- 読み取り ----

let mailTemplateCache_ = null;

/**
 * メールの件名と本文。シートの値を優先し、空なら CONFIG.mail[key] の値を使う。
 * GAS のサービスがない環境（scripts/preview.cjs）では CONFIG の値だけを使う。
 * @param {string} key autoReply | paidMail | qrMail | paymentReminder
 * @return {{subject:string, body:string, source:string}}
 */
function mailTemplate_(key) {
  const fallback = defaultMailTemplate_(key);
  const sheet = readMailTemplateSheet_()[key] || {};
  const t = {
    subject: sheet.subject || fallback.subject || '',
    body: sheet.body || fallback.body || '',
    source: sheet.subject || sheet.body ? 'sheet' : 'config',
  };
  // QR メールで {{qrImage}} を消してしまったときは、末尾に QR を入れる
  if (key === 'qrMail' && t.body.indexOf('{{qrImage}}') < 0) t.body += '\n\n{{qrImage}}';
  return t;
}

/** シートの全行を { key: { subject, body } } で返す（1 回の実行で 1 回だけ読む）。 */
function readMailTemplateSheet_() {
  if (mailTemplateCache_) return mailTemplateCache_;
  mailTemplateCache_ = {};
  if (typeof SpreadsheetApp === 'undefined' || typeof PropertiesService === 'undefined' || !prop_('SPREADSHEET_ID')) {
    return mailTemplateCache_;
  }
  try {
    const sheet = getSs_().getSheetByName(mailTemplateSheetName_());
    if (!sheet || sheet.getLastRow() < 2) return mailTemplateCache_;
    const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
    const h = values[0].map(String);
    const col = {
      key: h.indexOf(MAIL_TEMPLATE_HEADERS[4]),
      subject: h.indexOf(MAIL_TEMPLATE_HEADERS[1]),
      body: h.indexOf(MAIL_TEMPLATE_HEADERS[2]),
    };
    if (col.key < 0 || col.subject < 0 || col.body < 0) {
      console.warn(`[メール文面] シート「${mailTemplateSheetName_()}」の見出しが変わっているため、CONFIG の文面を使います。`);
      return mailTemplateCache_;
    }
    values.slice(1).forEach((v) => {
      const key = String(v[col.key] || '').trim();
      if (!key) return;
      mailTemplateCache_[key] = {
        subject: String(v[col.subject] == null ? '' : v[col.subject]).trim(),
        body: String(v[col.body] == null ? '' : v[col.body]).replace(/\r\n?/g, '\n'),
      };
    });
  } catch (err) {
    console.warn(`[メール文面] シートを読めないため、CONFIG の文面を使います：${err.message}`);
  }
  return mailTemplateCache_;
}

// ---- 作成 ----

/** 「メール文面」シートを作る。あれば、足りないメールの行だけを足す（書いてある文面は変えない）。 */
function buildMailTemplateSheet_(ss) {
  const name = mailTemplateSheetName_();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, MAIL_TEMPLATE_HEADERS.length).setValues([MAIL_TEMPLATE_HEADERS]).setFontWeight('bold').setBackground('#eef2f7');
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(1);
    sheet.setColumnWidth(1, 130);
    sheet.setColumnWidth(2, 320);
    sheet.setColumnWidth(3, 560);
    sheet.setColumnWidth(4, 260);
    sheet.setColumnWidth(5, 120);
    sheet.hideColumns(5);
    sheet.getRange(1, 3).setNote(MAIL_VARS_HELP);
    sheet.getRange(1, 1).setNote(
      'ここで件名・本文を編集すると、次に送るメールから反映されます。\n' +
        '件名・本文を空にすると、初期の文面（Config.gs）を使います。\n' +
        'セル内で改行するときは Ctrl（Mac は ⌘）+ Enter。\n' +
        'メニュー「イベント受付 → メール文面をテスト送信（自分宛て）」で確かめられます。'
    );
  }
  alignHeaderRow_(sheet);
  const lastRow = sheet.getLastRow();
  const keyCol = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String).indexOf(MAIL_TEMPLATE_HEADERS[4]) + 1;
  if (!keyCol) throw new Error(`シート「${name}」に「${MAIL_TEMPLATE_HEADERS[4]}」の列がありません。シートの名前を変えるか消してから、もう一度実行してください。`);
  const existing = lastRow > 1 ? sheet.getRange(2, keyCol, lastRow - 1, 1).getValues().map((r) => String(r[0])) : [];
  const rows = mailTemplateDefs_()
    .filter((d) => existing.indexOf(d.key) < 0)
    .map((d) => {
      const c = defaultMailTemplate_(d.key);
      return [d.label, sanitizeCell_(c.subject || ''), sanitizeCell_(c.body || ''), d.when, d.key];
    });
  if (rows.length) {
    const start = sheet.getLastRow() + 1;
    sheet.getRange(start, 1, rows.length, MAIL_TEMPLATE_HEADERS.length).setValues(rows);
    sheet.getRange(start, 1, rows.length, MAIL_TEMPLATE_HEADERS.length).setVerticalAlignment('top').setWrap(true);
    sheet.getRange(start, 4, rows.length, 1).setFontColor('#5f6368');
  }
  mailTemplateCache_ = null;
  return sheet;
}

// ---- テスト送信 ----

/** 編集した文面を、サンプルの値で自分宛てに送る（メニューから呼ぶ）。 */
function menuSendTestMails() {
  const ui = SpreadsheetApp.getUi();
  const to = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail();
  if (!to) {
    ui.alert('送信先のメールアドレスを取得できませんでした。');
    return;
  }
  const ok = ui.alert(
    'メール文面のテスト送信',
    `「${mailTemplateSheetName_()}」シートの文面を、サンプルの値で ${to} に送ります（${mailTemplateDefs_().length} 通）。よろしいですか？`,
    ui.ButtonSet.OK_CANCEL
  );
  if (ok !== ui.Button.OK) return;
  getSs_().toast(sendTestMails_(to));
}

function sendTestMails_(to) {
  mailTemplateCache_ = null;
  const plan = CONFIG.plans.find((p) => needsPayment_(p)) || CONFIG.plans[0];
  const base = {
    participantId: `${CONFIG.idPrefix}-TEST0000`,
    name: 'テスト 太郎',
    email: to,
    plan: plan.name,
    planId: plan.id,
    amount: plan.price,
    receipt: CONFIG.receipt.enabled ? RECEIPT.REQUIRED : '',
    receiptName: CONFIG.receipt.enabled ? '株式会社サンプル' : '',
  };
  const unpaid = Object.assign({}, base, {
    paymentStatus: needsPayment_(plan) ? PAYMENT_STATUS.UNPAID : '',
    paymentLink: needsPayment_(plan) ? 'https://example.com/payment-link-sample' : '',
  });
  const paid = Object.assign({}, base, { paymentStatus: PAYMENT_STATUS.PAID, paidAt: new Date() });
  const tag = (s) => `[テスト] ${s}`;
  const sent = [];

  const a = buildAutoReplyMail_(unpaid, plan);
  MailApp.sendEmail(Object.assign({ to, subject: tag(a.subject), body: a.body }, mailOptions_()));
  sent.push('自動返信');

  if (paymentEnabled_()) {
    const p = buildPaidMail_(paid, plan);
    const mail = Object.assign({ to, subject: tag(p.subject), body: p.body }, mailOptions_());
    if (receiptRequired_(paid)) {
      // 見本の領収書（Drive には保存しない）
      const html = buildReceiptHtml_(receiptData_(paid, plan, new Date()));
      mail.attachments = [Utilities.newBlob(html, 'text/html', '領収書_テスト.html').getAs('application/pdf').setName('領収書_テスト.pdf')];
    }
    MailApp.sendEmail(mail);
    sent.push(receiptRequired_(paid) ? '決済完了メール（領収書の見本を添付）' : '決済完了メール');

    const r = buildPaymentReminderMail_(unpaid, plan);
    MailApp.sendEmail(Object.assign({ to, subject: tag(r.subject), body: r.body }, mailOptions_()));
    sent.push('決済リンクの再送');
  }

  const q = buildQrMail_(unpaid, plan);
  const qr = createQrBlob_(`${webAppUrl_() || 'https://example.com/'}?pid=${base.participantId}`, base.participantId);
  MailApp.sendEmail(
    Object.assign({ to, subject: tag(q.subject), body: q.body, htmlBody: q.htmlBody, inlineImages: { qr } }, mailOptions_())
  );
  sent.push('QR メール');
  return `テストメールを送りました（${sent.join('・')}）：${to}`;
}
