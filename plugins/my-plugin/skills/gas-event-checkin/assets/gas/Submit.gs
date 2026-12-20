/**
 * フォーム送信時の処理（インストール型トリガー）。
 *
 * 1. 参加者 ID を発行し、参加者一覧に 1 行足す（ロックの中で行い、ID の重複と二重登録を防ぐ）
 * 2. 決済リンクを用意する（決済が必要なプランのとき）
 * 3. QR コードを作って Drive に保存する
 * 4. 自動返信メールを送る
 *
 * 2〜4 は失敗しても参加者の行は残し、「エラー」列に理由を書く（メニューからやり直せる）。
 * ログには参加者 ID だけを出し、氏名・メールアドレスは出さない。
 */
function onFormSubmit(e) {
  const response = e.response;
  const answers = readAnswers_(response);

  const created = withLock_(() => {
    const ctx = getSheetContext_();
    // 同じ回答で 2 回動いたとき（トリガーの再実行など）は何もしない
    if (findRow_(ctx, 'responseId', response.getId())) return null;

    const plan = resolvePlan_(answers.plan);
    let participantId;
    do {
      participantId = `${CONFIG.idPrefix}-${randomString_(8)}`;
    } while (findRow_(ctx, 'participantId', participantId));

    const rec = {
      participantId,
      registeredAt: response.getTimestamp() || new Date(),
      status: STATUS.NOT_ATTENDED,
      name: answers.name || '',
      email: answers.email || '',
      plan: plan ? plan.name : answers.plan || '',
      planId: plan ? plan.id : '',
      amount: plan ? plan.price : '',
      responseId: response.getId(),
    };
    if (paymentEnabled_()) rec.paymentStatus = needsPayment_(plan) ? PAYMENT_STATUS.UNPAID : PAYMENT_STATUS.NOT_REQUIRED;
    if (CONFIG.receipt.enabled) {
      rec.receipt = answers.receipt || RECEIPT.NOT_REQUIRED;
      rec.receiptName = rec.receipt === RECEIPT.REQUIRED ? answers.receiptName || '' : '';
    }
    (CONFIG.fields || []).forEach((f) => (rec[f.key] = answers[f.key] == null ? '' : answers[f.key]));
    if (!plan) rec.error = 'プランを判定できませんでした。フォームの選択肢と CONFIG.plans が一致しているか確認してください。';

    const row = appendRecord_(ctx, rec);
    return { row, plan };
  });
  if (!created) return;

  processNewParticipant_(created.row, created.plan);
}

/** 決済リンク・QR・自動返信。行番号を受け取り、各段階で最新の行を読み直す。 */
function processNewParticipant_(row, plan) {
  const ctx = getSheetContext_();
  let rec = readRecord_(ctx, row);
  const errors = [];

  if (needsPayment_(plan)) {
    try {
      updateRecord_(ctx, row, createPaymentLink_(rec, plan));
      rec = readRecord_(ctx, row);
    } catch (err) {
      errors.push(`決済リンク：${err.message}`);
      console.error(`[決済リンク] ${rec.participantId}: ${err.message}`);
    }
  }

  try {
    createQrForRecord_(ctx, row, rec);
    rec = readRecord_(ctx, row);
  } catch (err) {
    errors.push(`QR：${err.message}`);
    console.error(`[QR] ${rec.participantId}: ${err.message}`);
  }

  try {
    sendAutoReply_(rec, plan);
  } catch (err) {
    errors.push(`自動返信：${err.message}`);
    console.error(`[自動返信] ${rec.participantId}: ${err.message}`);
  }

  if (errors.length) updateRecord_(ctx, row, { error: [rec.error].concat(errors).filter(String).join(' / ') });
}
