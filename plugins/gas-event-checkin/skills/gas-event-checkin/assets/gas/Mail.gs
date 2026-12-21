/**
 * メールの送信（自動返信・QR の一斉送信）。決済完了メールは Receipt.gs。
 * 件名・本文は「メール文面」シート（なければ CONFIG.mail）から読む（MailTemplates.gs）。
 *
 * 1 日に送れる数に上限がある（無料の Gmail で約 100 通、Google Workspace で約 1,500 通）。
 * QR の一斉送信は、上限か実行時間（約 5 分）に達したら止め、続きを自動で予約する。
 */

const QR_MARKER = '[[QR_IMAGE]]';

/** メールの差し込みの値。GAS のサービスを使わない（scripts/preview.cjs でも使う）。extra で値を足せる。 */
function mailVars_(rec, plan, extra) {
  const paid = rec.paymentStatus === PAYMENT_STATUS.PAID;
  const amount = rec.amount !== '' && rec.amount != null ? Number(rec.amount) : plan ? plan.price : 0;
  return Object.assign({
    eventName: CONFIG.event.name,
    eventDate: CONFIG.event.dateText,
    venue: CONFIG.event.venue,
    organizer: CONFIG.event.organizer,
    contactEmail: CONFIG.event.contactEmail,
    name: rec.name,
    participantId: rec.participantId,
    planName: plan ? plan.name : rec.plan,
    price: plan ? priceText_(plan) : '',
    free: !!plan && plan.price === 0,
    needsPayment: needsPayment_(plan) && !paid && !!rec.paymentLink,
    paid,
    paymentLink: rec.paymentLink || '',
    receiptRequired: CONFIG.receipt.enabled && rec.receipt === RECEIPT.REQUIRED,
    receiptName: rec.receiptName || '',
    amount: formatYen_(amount),
    paidAt: '',
    receiptNo: '',
    qrImage: QR_MARKER,
  }, extra || {});
}

function mailOptions_() {
  const o = {};
  if (CONFIG.mail.senderName) o.name = CONFIG.mail.senderName;
  if (CONFIG.mail.replyTo) o.replyTo = CONFIG.mail.replyTo;
  return o;
}

/** 自動返信の件名と本文。 */
function buildAutoReplyMail_(rec, plan) {
  const t = mailTemplate_('autoReply');
  const vars = mailVars_(rec, plan);
  return {
    subject: renderTemplate_(t.subject, vars),
    body: renderTemplate_(t.body, vars).split(QR_MARKER).join(''),
  };
}

function sendAutoReply_(rec, plan) {
  if (!rec.email) throw new Error('メールアドレスがありません。');
  const mail = buildAutoReplyMail_(rec, plan);
  MailApp.sendEmail(Object.assign({ to: rec.email, subject: mail.subject, body: mail.body }, mailOptions_()));
}

/** 決済リンクの再送メールの件名と本文（読み取りアプリの「決済リンクを再送」から）。 */
function buildPaymentReminderMail_(rec, plan) {
  const t = mailTemplate_('paymentReminder');
  const vars = mailVars_(rec, plan);
  return {
    subject: renderTemplate_(t.subject, vars),
    body: renderTemplate_(t.body, vars).split(QR_MARKER).join(''),
  };
}

function sendPaymentReminder_(rec, plan) {
  if (!rec.email) throw new Error('メールアドレスがありません。');
  const mail = buildPaymentReminderMail_(rec, plan);
  MailApp.sendEmail(Object.assign({ to: rec.email, subject: mail.subject, body: mail.body }, mailOptions_()));
}

/** QR メールの本文（テキスト版と HTML 版）。 */
function buildQrMail_(rec, plan) {
  const t = mailTemplate_('qrMail');
  const vars = mailVars_(rec, plan);
  const text = renderTemplate_(t.body, vars);
  const html =
    '<div style="font-family:sans-serif;line-height:1.7">' +
    escapeHtml_(text)
      .split(escapeHtml_(QR_MARKER))
      .join('<img src="cid:qr" alt="受付用 QR コード" width="240" height="240" style="display:block;margin:8px 0">')
      .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
      .replace(/\n/g, '<br>') +
    '</div>';
  return {
    subject: renderTemplate_(t.subject, vars),
    body: text.split(QR_MARKER).join('（QR コードは添付の画像をご覧ください）'),
    htmlBody: html,
  };
}

function sendQrMail_(rec) {
  const plan = planById_(rec.planId);
  const blob = DriveApp.getFileById(driveFileIdFromUrl_(rec.qrUrl)).getBlob();
  const mail = buildQrMail_(rec, plan);
  MailApp.sendEmail(
    Object.assign(
      {
        to: rec.email,
        subject: mail.subject,
        body: mail.body,
        htmlBody: mail.htmlBody,
        inlineImages: { qr: blob },
        attachments: [blob.copyBlob().setName(`${rec.participantId}.gif`)],
      },
      mailOptions_()
    )
  );
}

/**
 * QR を未送信の参加者（キャンセル以外）に QR メールを送る。
 * mail.qrSendAt の時間主導トリガーと、メニューから呼ぶ。
 */
function sendQrEmails() {
  const ctx = getSheetContext_();
  const started = Date.now();
  let sent = 0;
  let failed = 0;
  let pending = 0;
  let reason = '';
  readAllRecords_(ctx).forEach((rec) => {
    if (rec.qrSentAt || rec.status === STATUS.CANCELLED || !rec.email) return;
    if (!driveFileIdFromUrl_(rec.qrUrl)) {
      failed++;
      updateRecord_(ctx, rec._row, { error: 'QR：QR コードがないため送信できませんでした。「QR コードを作成」を実行してください。' });
      return;
    }
    if (reason || Date.now() - started > 5 * 60 * 1000) {
      reason = reason || 'time';
      pending++;
      return;
    }
    if (MailApp.getRemainingDailyQuota() <= 0) {
      reason = 'quota';
      pending++;
      return;
    }
    try {
      sendQrMail_(rec);
      updateRecord_(ctx, rec._row, { qrSentAt: new Date() });
      sent++;
    } catch (err) {
      failed++;
      updateRecord_(ctx, rec._row, { error: `QR メール：${err.message}` });
      console.error(`[QR メール] ${rec.participantId}: ${err.message}`);
    }
  });

  if (pending) {
    // 時間切れなら 1 分後、送信数の上限なら 24 時間後に続きを送る
    scheduleOnce_('sendQrEmails', reason === 'quota' ? 24 * 60 * 60 * 1000 : 60 * 1000);
  }
  const msg = `QR メールを ${sent} 件送信しました。` +
    (failed ? `失敗 ${failed} 件（「エラー」列を確認してください）。` : '') +
    (pending ? `残り ${pending} 件は${reason === 'quota' ? '送信数の上限のため 24 時間後' : '1 分後'}に自動で送ります。` : '');
  console.log(msg);
  return msg;
}

function menuSendQrEmails() {
  const ui = SpreadsheetApp.getUi();
  const ok = ui.alert('QR コードの送信', 'QR コードを未送信の参加者（キャンセルを除く）に送信します。よろしいですか？', ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;
  getSs_().toast(sendQrEmails());
}

/** 同じ関数の時間主導トリガー（1 回限り）を作り直す。 */
function scheduleOnce_(handler, afterMs) {
  ScriptApp.getProjectTriggers().forEach((t) => {
    if (t.getHandlerFunction() === handler && t.getEventType() === ScriptApp.EventType.CLOCK) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger(handler).timeBased().after(afterMs).create();
}
