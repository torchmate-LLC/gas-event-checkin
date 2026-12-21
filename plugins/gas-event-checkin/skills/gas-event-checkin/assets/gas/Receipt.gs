/**
 * 決済完了メールと領収書。
 *
 * - 決済済みになったとき（markPaid_ の後）に、決済完了メールを送る。
 * - 領収書が「必要」の参加者には、領収書の PDF を作って QR と同じ Drive のフォルダに保存し、メールに添付する。
 * - 二重送信を防ぐため、送る前にロックの中で「決済完了メール送信日時」を書いてから送る（失敗したら消す）。
 *   Webhook・定期同期・受付時の確認のどれから呼ばれても、1 人に 1 回だけ送る。
 * - 送れなかった人には、メニュー「決済完了メールを送信（未送信の人）」で送り直せる。
 *   現金などで手で「決済済」にした人に送るときも、このメニューを使う。
 */

/** 領収書の番号。参加者 ID から決まる（同じ人に作り直しても同じ番号）。 */
function receiptNo_(rec) {
  return `R-${rec.participantId}`;
}

function receiptRequired_(rec) {
  return !!CONFIG.receipt.enabled && rec.receipt === RECEIPT.REQUIRED;
}

/**
 * 決済済みの参加者 1 人に、決済完了メール（必要なら領収書を添付）を送る。
 * 決済済みでない・送信済み・キャンセル・メールアドレスがないときは何もしない。
 * @return {boolean} 送ったら true
 */
function sendPaidMailFor_(participantId) {
  if (!paymentEnabled_() || !participantId) return false;
  const row = withLock_(() => {
    const ctx = getSheetContext_();
    if (!ctx.index.paidMailSentAt) return 0; // 列がない（syncColumns を実行していない）
    const r = findRow_(ctx, 'participantId', participantId);
    if (!r) return 0;
    const rec = readRecord_(ctx, r);
    if (rec.paymentStatus !== PAYMENT_STATUS.PAID || rec.paidMailSentAt || rec.status === STATUS.CANCELLED || !rec.email) return 0;
    updateRecord_(ctx, r, { paidMailSentAt: new Date() }); // 先に印を付けて、ほかの実行が送らないようにする
    return r;
  });
  if (!row) return false;

  const ctx = getSheetContext_();
  const rec = readRecord_(ctx, row);
  const plan = planById_(rec.planId);
  try {
    const pdf = receiptRequired_(rec) ? ensureReceiptPdf_(ctx, row, rec, plan) : null;
    sendPaidMail_(rec, plan, pdf);
    setError_(ctx, row, '決済完了メール', '');
    return true;
  } catch (err) {
    updateRecord_(ctx, row, { paidMailSentAt: '' });
    setError_(ctx, row, '決済完了メール', err.message);
    console.error(`[決済完了メール] ${participantId}: ${err.message}`);
    return false;
  }
}

/** 決済完了メールの件名と本文。paidAtText を渡すと、決済日時の書式化（GAS のサービス）を使わない（preview.cjs 用）。 */
function buildPaidMail_(rec, plan, paidAtText) {
  const t = mailTemplate_('paidMail');
  const vars = mailVars_(rec, plan, {
    paidAt: paidAtText != null ? paidAtText : formatDateTime_(rec.paidAt),
    receiptNo: receiptNo_(rec),
  });
  return {
    subject: renderTemplate_(t.subject, vars),
    body: renderTemplate_(t.body, vars).split(QR_MARKER).join(''),
  };
}

function sendPaidMail_(rec, plan, pdf) {
  const mail = Object.assign({ to: rec.email }, buildPaidMail_(rec, plan));
  if (pdf) mail.attachments = [pdf];
  MailApp.sendEmail(Object.assign(mail, mailOptions_()));
}

/** 決済済みで、決済完了メールが未送信の参加者に送る。メニューから呼ぶ。 */
function sendPendingPaidMails() {
  const ctx = getSheetContext_();
  if (!ctx.index.paidMailSentAt) throw new Error('参加者一覧に「決済完了メール送信日時」の列がありません。メニュー「列と分類シートを更新」を実行してください。');
  const started = Date.now();
  let sent = 0;
  let left = 0;
  readAllRecords_(ctx).forEach((rec) => {
    if (rec.paymentStatus !== PAYMENT_STATUS.PAID || rec.paidMailSentAt || rec.status === STATUS.CANCELLED || !rec.email) return;
    if (Date.now() - started > 4.5 * 60 * 1000 || MailApp.getRemainingDailyQuota() <= 0) {
      left++;
      return;
    }
    if (sendPaidMailFor_(rec.participantId)) sent++;
  });
  return `決済完了メールを ${sent} 件送信しました。` + (left ? `残り ${left} 件は、時間か送信数の上限のため送れませんでした。後でもう一度実行してください。` : '');
}

function menuSendPendingPaidMails() {
  const ui = SpreadsheetApp.getUi();
  const ok = ui.alert(
    '決済完了メールの送信',
    '決済済みで、決済完了メールが未送信の参加者（キャンセルを除く）に送信します。領収書が必要な人には領収書を添付します。よろしいですか？',
    ui.ButtonSet.OK_CANCEL
  );
  if (ok !== ui.Button.OK) return;
  getSs_().toast(sendPendingPaidMails());
}

// ---- 領収書の PDF ----

/** 領収書の PDF（Blob）を返す。保存済みならそれを使い、なければ作って QR と同じフォルダに保存する。 */
function ensureReceiptPdf_(ctx, row, rec, plan) {
  const id = driveFileIdFromUrl_(rec.receiptUrl);
  if (id) {
    try {
      const file = DriveApp.getFileById(id);
      if (!file.isTrashed()) return file.getBlob();
    } catch (err) {
      console.warn(`[領収書] ${rec.participantId}: 保存済みの PDF を開けないため作り直します（${err.message}）`);
    }
  }
  const html = buildReceiptHtml_(receiptData_(rec, plan, new Date()));
  const fileName = safeName_(fillPath_(CONFIG.receipt.fileNameTemplate || '領収書_{participantId}', pathVars_(rec)), 100);
  const pdf = Utilities.newBlob(html, 'text/html', `${fileName}.html`).getAs('application/pdf').setName(`${fileName}.pdf`);
  const file = qrFolderFor_(rec).createFile(pdf);
  updateRecord_(ctx, row, { receiptUrl: file.getUrl() });
  return file.getBlob();
}

/** 領収書に書く値（文字列にそろえる）。 */
function receiptData_(rec, plan, issuedAt) {
  const amount = rec.amount !== '' && rec.amount != null ? Number(rec.amount) : plan ? plan.price : 0;
  const fmt = (d) => (d ? Utilities.formatDate(new Date(d), TZ, 'yyyy年M月d日') : '');
  return receiptDataFrom_(rec, plan, amount, fmt(issuedAt), fmt(rec.paidAt || issuedAt));
}

/** GAS のサービスを使わない部分（scripts/preview.cjs でも使う）。 */
function receiptDataFrom_(rec, plan, amount, issuedText, paidText) {
  const r = CONFIG.receipt;
  const rate = Number(r.taxRate) || 0;
  const vars = { eventName: CONFIG.event.name, planName: plan ? plan.name : rec.plan, participantId: rec.participantId };
  return {
    no: receiptNo_(rec),
    issuedText,
    paidText,
    addressee: rec.receiptName || rec.name || '',
    amountText: formatYen_(amount),
    purpose: renderTemplate_(r.purpose || '{{eventName}} 参加費として', vars),
    taxRate: rate,
    taxText: rate > 0 ? formatYen_(Math.floor((amount * rate) / (100 + rate))) : '',
    method: { stripe: 'オンライン決済（Stripe）', square: 'オンライン決済（Square）' }[CONFIG.payment.provider] || '',
    issuerName: r.issuerName || CONFIG.event.organizer,
    issuerAddress: r.issuerAddress || '',
    issuerTel: r.issuerTel || '',
    issuerEmail: CONFIG.event.contactEmail || '',
    registrationNumber: r.registrationNumber || '',
  };
}

/** 一般的な領収書のレイアウト（A4 縦）。HTML から PDF に変換するので、表と基本の CSS だけを使う。 */
function buildReceiptHtml_(d) {
  const e = escapeHtml_;
  const issuer = [
    `<div style="font-size:15px;font-weight:bold">${e(d.issuerName)}</div>`,
    d.issuerAddress ? `<div>${e(d.issuerAddress)}</div>` : '',
    d.issuerTel ? `<div>TEL：${e(d.issuerTel)}</div>` : '',
    d.issuerEmail ? `<div>${e(d.issuerEmail)}</div>` : '',
    d.registrationNumber ? `<div>登録番号：${e(d.registrationNumber)}</div>` : '',
  ].join('');
  const breakdown = d.taxRate > 0
    ? `<tr><th>内訳</th><td>${d.taxRate}%対象 ${e(d.amountText)}（うち消費税 ${e(d.taxText)}）</td></tr>`
    : '';
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 20mm; }
  body { font-family: "Noto Sans JP", "Hiragino Sans", sans-serif; color: #000; font-size: 13px; }
  h1 { text-align: center; font-size: 30px; letter-spacing: 20px; margin: 0 0 24px; }
  table { border-collapse: collapse; }
  .meta { width: 100%; }
  .meta td { text-align: right; padding: 2px 0; }
  .to { font-size: 20px; border-bottom: 1px solid #000; padding: 4px 8px; margin: 20px 0 28px; width: 70%; }
  .amount { width: 70%; margin: 0 auto; border: 2px solid #000; }
  .amount th { background: #eee; padding: 14px; font-size: 16px; width: 25%; border-right: 1px solid #000; }
  .amount td { padding: 14px; font-size: 26px; font-weight: bold; text-align: center; }
  .purpose { margin: 20px 0 4px; font-size: 14px; }
  .detail { margin-top: 24px; width: 100%; }
  .detail th, .detail td { border: 1px solid #999; padding: 6px 10px; text-align: left; }
  .detail th { background: #f4f4f4; width: 22%; font-weight: normal; }
  .issuer { margin-top: 36px; width: 100%; }
  .issuer td { vertical-align: top; }
</style></head><body>
  <h1>領収書</h1>
  <table class="meta"><tr><td>No. ${e(d.no)}</td></tr><tr><td>発行日：${e(d.issuedText)}</td></tr></table>
  <div class="to">${e(d.addressee)} 様</div>
  <table class="amount"><tr><th>金額</th><td>${e(d.amountText)}-<span style="font-size:14px;font-weight:normal">（税込）</span></td></tr></table>
  <div class="purpose">但し　${e(d.purpose)}</div>
  <div>上記の金額を正に領収いたしました。</div>
  <table class="detail">
    ${breakdown}
    <tr><th>お支払日</th><td>${e(d.paidText)}</td></tr>
    ${d.method ? `<tr><th>お支払方法</th><td>${e(d.method)}</td></tr>` : ''}
  </table>
  <table class="issuer"><tr><td style="width:50%"></td><td>${issuer}</td></tr></table>
</body></html>`;
}
