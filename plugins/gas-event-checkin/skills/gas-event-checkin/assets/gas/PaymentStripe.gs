/**
 * Stripe（Payment Links）。
 *
 * - プランごとに Payment Link を 1 つ使い、URL に ?client_reference_id=参加者ID を付けて参加者を見分ける。
 * - 決済済みの判定は、Checkout Session の payment_status が paid であること。
 * - スクリプト プロパティ STRIPE_SECRET_KEY に、シークレットキー（できれば制限付きキー）を入れる。
 *   制限付きキーに要る権限：Checkout Sessions・Events・Payment Links の読み取り
 *   （setup で Payment Link を作るなら、Products・Prices・Payment Links の書き込みも）。
 */

function stripeRequest_(method, path, params, idempotencyKey) {
  const key = requireProp_('STRIPE_SECRET_KEY');
  const opts = { method, headers: { Authorization: `Bearer ${key}` }, muteHttpExceptions: true };
  if (idempotencyKey) opts.headers['Idempotency-Key'] = idempotencyKey;
  let url = `https://api.stripe.com${path}`;
  const qs = params ? stripeEncode_(params) : '';
  if (method === 'get') {
    if (qs) url += `?${qs}`;
  } else {
    opts.contentType = 'application/x-www-form-urlencoded';
    opts.payload = qs;
  }
  const res = UrlFetchApp.fetch(url, opts);
  const body = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() >= 300) {
    throw new Error(`Stripe API ${res.getResponseCode()}：${(body.error && body.error.message) || '不明なエラー'}`);
  }
  return body;
}

/** { a: { b: 1 }, c: [ { d: 2 } ] } → a[b]=1&c[0][d]=2 */
function stripeEncode_(obj, prefix) {
  return Object.keys(obj)
    .map((k) => {
      const v = obj[k];
      if (v === undefined || v === null) return '';
      const key = prefix ? `${prefix}[${k}]` : k;
      if (typeof v === 'object') return stripeEncode_(v, key);
      return `${encodeURIComponent(key)}=${encodeURIComponent(v)}`;
    })
    .filter(String)
    .join('&');
}

/** 一覧 API をページ送りしながら、fn(item) が true を返すまで（または最後まで）たどる。 */
function stripeEach_(path, params, fn, maxPages) {
  let startingAfter = null;
  for (let page = 0; page < (maxPages || 20); page++) {
    const p = Object.assign({ limit: 100 }, params);
    if (startingAfter) p.starting_after = startingAfter;
    const res = stripeRequest_('get', path, p);
    for (const item of res.data) {
      if (fn(item) === true) return true;
    }
    if (!res.has_more || res.data.length === 0) return false;
    startingAfter = res.data[res.data.length - 1].id;
  }
  return false;
}

// ---- Payment Link ----

/**
 * 金額のあるプランのうち、CONFIG に URL がなく、まだ作っていない（または金額が変わった）プランの Payment Link を作る。
 * setup と updatePlans から呼ぶ。前に作った Payment Link は、申込済みの参加者が使うので無効にしない。
 */
function setupStripePaymentLinks() {
  if (!prop_('STRIPE_SECRET_KEY')) {
    console.warn('STRIPE_SECRET_KEY が未設定のため、Payment Link を作りませんでした。設定してから setupStripePaymentLinks を実行してください。');
    return;
  }
  CONFIG.plans.forEach((plan) => {
    if (plan.price <= 0 || stripeLinkConfig_(plan.id)) return;
    if (prop_(`STRIPE_LINK_URL_${plan.id}`) && Number(prop_(`STRIPE_LINK_PRICE_${plan.id}`)) === plan.price) return;
    const idem = `${requireProp_('SPREADSHEET_ID')}-${plan.id}-${plan.price}`;
    const product = stripeRequest_('post', '/v1/products', {
      name: `${CONFIG.event.name}（${plan.name}）`,
      metadata: { plan_id: plan.id },
    }, `${idem}-product`);
    const price = stripeRequest_('post', '/v1/prices', {
      product: product.id,
      unit_amount: plan.price,
      currency: 'jpy',
    }, `${idem}-price`);
    const link = stripeRequest_('post', '/v1/payment_links', {
      line_items: [{ price: price.id, quantity: 1 }],
      metadata: { plan_id: plan.id },
      after_completion: {
        type: 'hosted_confirmation',
        hosted_confirmation: { custom_message: CONFIG.payment.stripe.completionMessage || 'お支払いが完了しました。' },
      },
    }, `${idem}-link`);
    setProp_(`STRIPE_LINK_URL_${plan.id}`, link.url);
    setProp_(`STRIPE_LINK_PRICE_${plan.id}`, plan.price);
    stripeRememberLinkId_(plan, link.id);
    console.log(`Payment Link を作成しました：${plan.name} ${link.url}`);
  });
}

function stripeRememberLinkId_(plan, id) {
  const ids = JSON.parse(prop_(`STRIPE_LINK_IDS_${plan.id}`) || '[]');
  if (ids.indexOf(id) >= 0) return;
  ids.push(id);
  setProp_(`STRIPE_LINK_IDS_${plan.id}`, JSON.stringify(ids));
}

function stripePlanLinkUrl_(plan) {
  const configured = stripeLinkConfig_(plan.id);
  const url = (configured && configured.url) || prop_(`STRIPE_LINK_URL_${plan.id}`);
  if (!url) throw new Error(`プラン「${plan.name}」の Payment Link がありません。setupStripePaymentLinks を実行するか、CONFIG に URL を書いてください。`);
  return url;
}

/** プランの Payment Link の ID（過去のものも含む）。CONFIG の URL は、一覧 API で ID を探して覚える。 */
function stripeLinkIds_(plan) {
  const configured = stripeLinkConfig_(plan.id);
  if (configured && configured.id) stripeRememberLinkId_(plan, configured.id);
  else if (configured && prop_(`STRIPE_LINK_FOR_URL_${plan.id}`) !== configured.url) {
    let found = null;
    stripeEach_('/v1/payment_links', {}, (l) => {
      if (l.url === configured.url) {
        found = l.id;
        return true;
      }
      return false;
    });
    if (!found) throw new Error(`Payment Link「${configured.url}」が Stripe に見つかりません（キーのアカウント・テスト／本番が合っているか確かめてください）。`);
    stripeRememberLinkId_(plan, found);
    setProp_(`STRIPE_LINK_FOR_URL_${plan.id}`, configured.url);
  }
  return JSON.parse(prop_(`STRIPE_LINK_IDS_${plan.id}`) || '[]');
}

/** 登録されたキーで Stripe に問い合わせられるか、Payment Link がそのアカウントにあるかを確かめる。 */
function stripeVerifyKey_() {
  stripeRequest_('get', '/v1/checkout/sessions', { limit: 1 });
  CONFIG.plans.forEach((plan) => {
    const c = stripeLinkConfig_(plan.id);
    if (plan.price <= 0 || !c) return;
    if (c.id) stripeRequest_('get', `/v1/payment_links/${c.id}`);
    else stripeLinkIds_(plan);
  });
}

function stripeCreatePaymentLink_(rec, plan) {
  const base = stripePlanLinkUrl_(plan);
  let q = `client_reference_id=${encodeURIComponent(rec.participantId)}`;
  if (rec.email) q += `&prefilled_email=${encodeURIComponent(rec.email)}`;
  return { paymentLink: `${base}${base.indexOf('?') >= 0 ? '&' : '?'}${q}` };
}

// ---- 決済の確認 ----

function stripeSessionInfo_(s) {
  return {
    participantId: s.client_reference_id,
    paid: s.payment_status === 'paid',
    amount: s.amount_total,
    currency: s.currency,
    ref: s.payment_intent || s.id,
    paidAt: new Date(s.created * 1000),
  };
}

function stripeCheckNow_(rec, plan) {
  if (!plan) return null;
  const since = Math.floor(new Date(rec.registeredAt).getTime() / 1000) - 86400;
  let info = null;
  stripeLinkIds_(plan).some((linkId) =>
    stripeEach_('/v1/checkout/sessions', { payment_link: linkId, status: 'complete', created: { gte: since } }, (s) => {
      if (s.client_reference_id === rec.participantId && s.payment_status === 'paid') {
        info = stripeSessionInfo_(s);
        return true;
      }
      return false;
    })
  );
  return info;
}

function stripeSync_(unpaid) {
  const targets = new Set(unpaid.map((r) => r.participantId));
  const since = Math.floor(oldestRegisteredAt_(unpaid) / 1000) - 86400;
  let updated = 0;
  CONFIG.plans.forEach((plan) => {
    if (plan.price <= 0) return;
    stripeLinkIds_(plan).forEach((linkId) => {
      stripeEach_('/v1/checkout/sessions', { payment_link: linkId, status: 'complete', created: { gte: since } }, (s) => {
        if (s.payment_status === 'paid' && targets.has(s.client_reference_id)) {
          if (markPaid_(s.client_reference_id, stripeSessionInfo_(s))) updated++;
          targets.delete(s.client_reference_id);
        }
        return targets.size === 0;
      });
    });
  });
  return updated;
}

/**
 * Webhook。本文の中身は信用せず、イベント ID で Stripe からイベントを取り直して使う。
 * 登録するイベント：checkout.session.completed・checkout.session.async_payment_succeeded
 */
function stripeHandleWebhook_(body) {
  if (!body || body.object !== 'event' || !/^evt_[A-Za-z0-9]+$/.test(body.id || '')) return;
  const event = stripeRequest_('get', `/v1/events/${body.id}`);
  if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].indexOf(event.type) < 0) return;
  const s = event.data.object;
  if (s.object !== 'checkout.session' || s.payment_status !== 'paid' || !s.client_reference_id) return;
  markPaid_(s.client_reference_id, stripeSessionInfo_(s));
}
