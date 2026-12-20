/**
 * 決済の共通処理。決済サービスごとの処理は PaymentStripe.gs・PaymentSquare.gs にある。
 *
 * 決済済みへの更新は、次の 3 つのどれからでも行う（どれも markPaid_ を通るので、何度呼ばれても結果は同じ）。
 * 1. Webhook（doPost）：届いたイベント ID で決済サービスの API にもう一度問い合わせ、本物か確かめてから更新する。
 *    GAS ではリクエストヘッダーが読めず、署名を検証できないため。
 * 2. 定期同期（syncPayments・時間主導トリガー）：Webhook が届かなかったときの取りこぼしを拾う。
 * 3. 受付時の確認（apiCheckin）：未決済の参加者を読み取ったとき、その場で API に問い合わせる。
 *
 * 決済済みになったら、決済完了メール（領収書が必要なら PDF を添付）を送る（Receipt.gs）。
 */

/** 新しい参加者の決済リンクを用意する。行に書く値を返す。 */
function createPaymentLink_(rec, plan) {
  switch (CONFIG.payment.provider) {
    case 'stripe':
      return stripeCreatePaymentLink_(rec, plan);
    case 'square':
      return squareCreatePaymentLink_(rec, plan);
    default:
      return {};
  }
}

/** 1 人の決済状況を API に問い合わせる。決済済みなら決済の情報を、そうでなければ null を返す。 */
function checkPaymentNow_(rec, plan) {
  switch (CONFIG.payment.provider) {
    case 'stripe':
      return stripeCheckNow_(rec, plan);
    case 'square':
      return squareCheckNow_(rec, plan);
    default:
      return null;
  }
}

/** 未決済の参加者をまとめて API と同期する（時間主導トリガー）。 */
function syncPayments() {
  if (!paymentEnabled_()) return 0;
  const ctx = getSheetContext_();
  const unpaid = readAllRecords_(ctx).filter((r) => r.paymentStatus === PAYMENT_STATUS.UNPAID);
  if (unpaid.length === 0) return 0;
  const n = CONFIG.payment.provider === 'stripe' ? stripeSync_(unpaid) : squareSync_(unpaid);
  if (n) console.log(`決済済みに更新：${n} 件`);
  return n;
}

function menuSyncPayments() {
  getSs_().toast(`決済状況を同期しました（決済済みに更新：${syncPayments()} 件）。`);
}

/**
 * 参加者を決済済みにする。金額と通貨がプランと一致しないときは更新せず、「エラー」列に書く。
 * @param {string} participantId
 * @param {{amount:number, currency:string, ref:string, paidAt:Date}} info
 * @return {boolean} 決済済みになっていれば true
 */
function markPaid_(participantId, info) {
  if (!participantId) return false;
  const paid = markPaidInSheet_(participantId, info);
  // ロックの外で送る（送信済みなら何もしない）
  if (paid) sendPaidMailFor_(participantId);
  return paid;
}

function markPaidInSheet_(participantId, info) {
  return withLock_(() => {
    const ctx = getSheetContext_();
    const row = findRow_(ctx, 'participantId', participantId);
    if (!row) {
      console.warn(`[決済] 参加者が見つかりません：${participantId}`);
      return false;
    }
    const rec = readRecord_(ctx, row);
    if (rec.paymentStatus === PAYMENT_STATUS.PAID) return true;
    // 申込時の金額と比べる（申込後にプランの金額を変えても、申込済みの人は申込時の金額で払う）
    const plan = planById_(rec.planId);
    const expected = rec.amount !== '' && rec.amount != null ? Number(rec.amount) : plan ? plan.price : NaN;
    if (Number(info.amount) !== Number(expected) || String(info.currency).toLowerCase() !== 'jpy') {
      const msg = `決済：金額が一致しません（決済 ${info.amount} ${info.currency}・プラン ${expected} JPY・決済ID ${info.ref}）`;
      const others = String(rec.error || '').split(' / ').filter((e) => e && e.indexOf('決済：金額') !== 0);
      updateRecord_(ctx, row, { error: others.concat(msg).join(' / ') });
      console.warn(`[決済] 金額の不一致：${participantId}`);
      return false;
    }
    const patch = { paymentStatus: PAYMENT_STATUS.PAID, paidAt: info.paidAt || new Date(), paymentRef: info.ref || '' };
    // 決済のエラー（金額の不一致など）だけを消す。ほかのエラー（QR など）は残す
    const errors = String(rec.error || '').split(' / ').filter((e) => e && e.indexOf('決済') !== 0);
    if (errors.join(' / ') !== String(rec.error || '')) patch.error = errors.join(' / ');
    updateRecord_(ctx, row, patch);
    return true;
  });
}

/** 未決済の参加者の中で一番古い登録日時（同期の起点）。 */
function oldestRegisteredAt_(records) {
  return records.reduce((min, r) => {
    const t = new Date(r.registeredAt).getTime();
    return isNaN(t) ? min : Math.min(min, t);
  }, Date.now());
}
