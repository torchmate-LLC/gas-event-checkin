/**
 * Square（Payment Links API）。
 *
 * - 参加者ごとに決済リンクを作る（注文の reference_id に参加者 ID を入れる）。
 * - 決済済みの判定は、注文に支払い（tender）があり、その Payment の status が COMPLETED であること。
 * - スクリプト プロパティ SQUARE_ACCESS_TOKEN に、アクセストークンを入れる。
 *   要る権限：ORDERS_READ・ORDERS_WRITE・PAYMENTS_READ・PAYMENTS_WRITE（決済リンクの作成に必要）。
 */

function squareBaseUrl_() {
  return CONFIG.payment.square.environment === 'sandbox' ? 'https://connect.squareupsandbox.com' : 'https://connect.squareup.com';
}

function squareRequest_(method, path, body) {
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${requireProp_('SQUARE_ACCESS_TOKEN')}`,
      'Square-Version': CONFIG.payment.square.apiVersion,
    },
    contentType: 'application/json',
    muteHttpExceptions: true,
  };
  if (body) opts.payload = JSON.stringify(body);
  const res = UrlFetchApp.fetch(squareBaseUrl_() + path, opts);
  const json = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() >= 300) {
    const detail = (json.errors || []).map((e) => `${e.code}: ${e.detail || ''}`).join(' / ');
    throw new Error(`Square API ${res.getResponseCode()}：${detail || '不明なエラー'}`);
  }
  return json;
}

function squareCreatePaymentLink_(rec, plan) {
  const body = {
    idempotency_key: `${rec.participantId}-${plan.id}-${plan.price}`,
    order: {
      location_id: CONFIG.payment.square.locationId,
      reference_id: rec.participantId,
      line_items: [
        {
          name: `${CONFIG.event.name}（${plan.name}）`,
          quantity: '1',
          base_price_money: { amount: plan.price, currency: 'JPY' },
        },
      ],
    },
    payment_note: rec.participantId,
  };
  if (rec.email) body.pre_populated_data = { buyer_email: rec.email };
  const res = squareRequest_('post', '/v2/online-checkout/payment-links', body);
  return { paymentLink: res.payment_link.url, paymentOrderId: res.payment_link.order_id };
}

/** 注文が支払い済みなら決済の情報を返す。 */
function squareOrderPaidInfo_(order) {
  const tenders = (order && order.tenders) || [];
  for (const t of tenders) {
    if (!t.payment_id) continue;
    const payment = squareRequest_('get', `/v2/payments/${encodeURIComponent(t.payment_id)}`).payment;
    if (payment && payment.status === 'COMPLETED') return squarePaymentInfo_(payment, order);
  }
  return null;
}

function squarePaymentInfo_(payment, order) {
  return {
    participantId: order.reference_id,
    paid: true,
    amount: payment.amount_money.amount,
    currency: payment.amount_money.currency,
    ref: payment.id,
    paidAt: new Date(payment.updated_at || payment.created_at),
  };
}

function squareCheckNow_(rec) {
  if (!rec.paymentOrderId) return null;
  const order = squareRequest_('get', `/v2/orders/${encodeURIComponent(rec.paymentOrderId)}`).order;
  if (!order || order.reference_id !== rec.participantId) return null;
  return squareOrderPaidInfo_(order);
}

function squareSync_(unpaid) {
  const withOrder = unpaid.filter((r) => r.paymentOrderId);
  let updated = 0;
  for (let i = 0; i < withOrder.length; i += 100) {
    const chunk = withOrder.slice(i, i + 100);
    const res = squareRequest_('post', '/v2/orders/batch-retrieve', {
      location_id: CONFIG.payment.square.locationId,
      order_ids: chunk.map((r) => r.paymentOrderId),
    });
    (res.orders || []).forEach((order) => {
      if (!order.tenders || order.tenders.length === 0) return;
      const rec = chunk.find((r) => r.paymentOrderId === order.id);
      if (!rec || order.reference_id !== rec.participantId) return;
      const info = squareOrderPaidInfo_(order);
      if (info && markPaid_(rec.participantId, info)) updated++;
    });
  }
  return updated;
}

/**
 * Webhook。本文の中身は信用せず、Payment ID で Square から取り直して使う。
 * 登録するイベント：payment.updated（payment.created も可）
 */
function squareHandleWebhook_(body) {
  if (!body || typeof body.type !== 'string' || body.type.indexOf('payment.') !== 0) return;
  const paymentId = body.data && body.data.id;
  if (!paymentId || !/^[A-Za-z0-9_-]+$/.test(paymentId)) return;
  const payment = squareRequest_('get', `/v2/payments/${paymentId}`).payment;
  if (!payment || payment.status !== 'COMPLETED' || !payment.order_id) return;
  const order = squareRequest_('get', `/v2/orders/${encodeURIComponent(payment.order_id)}`).order;
  if (!order || !order.reference_id) return;
  // 参加者の行の注文 ID と一致する場合だけ更新する（ほかの売上の Webhook を無視する）
  const ctx = getSheetContext_();
  const row = findRow_(ctx, 'paymentOrderId', order.id);
  if (!row || readRecord_(ctx, row).participantId !== order.reference_id) return;
  markPaid_(order.reference_id, squarePaymentInfo_(payment, order));
}

/** 登録されたトークンで、CONFIG のロケーションを読めるかを確かめる。 */
function squareVerifyToken_() {
  const res = squareRequest_('get', `/v2/locations/${encodeURIComponent(CONFIG.payment.square.locationId)}`);
  if (!res.location || res.location.currency !== 'JPY') {
    throw new Error('ロケーションの通貨が JPY ではありません。CONFIG.payment.square.locationId を確かめてください。');
  }
}
