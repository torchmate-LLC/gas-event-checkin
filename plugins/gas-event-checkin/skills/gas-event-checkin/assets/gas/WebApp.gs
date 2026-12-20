/**
 * Web アプリ。1 つのデプロイで次を受ける。デプロイの設定：実行ユーザー「自分」・アクセス「全員」（appsscript.json の webapp）。
 *
 * - 受付画面（GET ?pid=…）：スタッフのパスコードがないと何もできない。カメラでの QR の読み取り・氏名の検索ができる。
 * - セットアップ画面（GET ?page=setup&token=KEYS.setup）：キーの登録とセットアップの実行。
 * - 状態確認（GET ?page=status&token=KEYS.setup）：JSON。個人情報は含まない。Claude が curl で読む。
 * - Webhook（POST ?provider=stripe|square&key=KEYS.webhook）：鍵が一致したときだけ処理する。
 */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.page === 'status') return statusResponse_(p.token);
  if (p.page === 'setup') {
    const t = HtmlService.createTemplateFromFile('Setup');
    t.eventName = CONFIG.event.name;
    t.tokenJson = JSON.stringify(String(p.token || '')).replace(/</g, '\\u003c');
    t.provider = CONFIG.payment.provider;
    return t.evaluate().setTitle(`${CONFIG.event.name} セットアップ`).addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  const pid = normalizePid_(p.pid || '');
  const t = HtmlService.createTemplateFromFile('Checkin');
  t.eventName = CONFIG.event.name;
  // <script> の中に安全に埋め込むため、< をエスケープした JSON にする
  t.pidJson = JSON.stringify(pid).replace(/</g, '\\u003c');
  t.storageKeyJson = JSON.stringify(`checkin_passcode_${CONFIG.idPrefix}`);
  return t
    .evaluate()
    .setTitle(`${CONFIG.event.name} 受付`)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function statusResponse_(token) {
  let body;
  try {
    assertSetupToken_(token);
    body = { ok: true, status: setupStatus_() };
  } catch (err) {
    body = { ok: false, error: err.message };
  }
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const p = (e && e.parameter) || {};
  if (typeof KEYS === 'undefined' || !safeEqual_(p.key, KEYS.webhook)) return ContentService.createTextOutput('forbidden');
  try {
    const body = JSON.parse((e.postData && e.postData.contents) || '{}');
    if (p.provider === 'stripe' && CONFIG.payment.provider === 'stripe') stripeHandleWebhook_(body);
    else if (p.provider === 'square' && CONFIG.payment.provider === 'square') squareHandleWebhook_(body);
  } catch (err) {
    // 失敗しても定期同期で拾えるので、ログだけ残す
    console.error(`[Webhook] ${err.message}`);
  }
  return ContentService.createTextOutput('ok');
}

function normalizePid_(s) {
  const v = String(s || '').trim().toUpperCase();
  return /^[A-Z0-9]{1,10}-[A-Z0-9]{8}$/.test(v) ? v : '';
}

// ---- スタッフの確認 ----

/** パスコードを確かめる。10 分間に 20 回まちがえたら、しばらく受け付けない。 */
function assertStaff_(passcode) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('passcode_fails') || 0);
  if (fails >= 20) throw new Error('パスコードの入力に続けて失敗したため、10 分ほど受付を止めています。');
  if (!passcode || String(passcode) !== requireProp_('STAFF_PASSCODE')) {
    cache.put('passcode_fails', String(fails + 1), 600);
    throw new Error('PASSCODE_INVALID');
  }
}

function apiVerifyPasscode(passcode) {
  assertStaff_(passcode);
  return true;
}

// ---- 受付 ----

/**
 * 参加者を受付する。結果の種類（result）：
 * - checked_in：受付した
 * - already：すでに受付済み
 * - unpaid：未決済（決済リンクの QR を返す。決済後にもう一度呼ぶと、API で確かめて受付する）
 * - cancelled：キャンセル済み
 * - not_found：参加者がいない
 */
function apiCheckin(passcode, rawPid) {
  assertStaff_(passcode);
  const pid = normalizePid_(rawPid);
  if (!pid) return { result: 'not_found' };

  let ctx = getSheetContext_();
  let row = findRow_(ctx, 'participantId', pid);
  if (!row) return { result: 'not_found' };
  let rec = readRecord_(ctx, row);
  const plan = planById_(rec.planId);

  if (rec.status === STATUS.CANCELLED) return checkinView_(rec, 'cancelled');
  if (rec.status === STATUS.ATTENDED) return checkinView_(rec, 'already');

  if (needsPayment_(plan) && rec.paymentStatus !== PAYMENT_STATUS.PAID) {
    // Webhook が届いていないだけかもしれないので、その場で API に問い合わせる
    let checkError = '';
    try {
      const info = checkPaymentNow_(rec, plan);
      if (info && info.paid) markPaid_(pid, info);
    } catch (err) {
      checkError = '決済サービスへの問い合わせに失敗しました。少し待ってからもう一度確認してください。';
      console.error(`[受付・決済確認] ${pid}: ${err.message}`);
    }
    rec = readRecord_(ctx, row);
    if (rec.paymentStatus !== PAYMENT_STATUS.PAID) {
      if (!rec.paymentLink) {
        try {
          updateRecord_(ctx, row, createPaymentLink_(rec, plan));
          rec = readRecord_(ctx, row);
        } catch (err) {
          console.error(`[受付・決済リンク] ${pid}: ${err.message}`);
        }
      }
      const view = checkinView_(rec, 'unpaid');
      view.paymentLink = rec.paymentLink || '';
      view.payQr = rec.paymentLink ? qrDataUrl_(rec.paymentLink) : '';
      view.message = checkError || (rec.paymentLink ? '' : '決済リンクを用意できませんでした。管理者に連絡してください。');
      return view;
    }
  }

  // 同時に読み取られても 1 回だけ受付する
  const result = withLock_(() => {
    ctx = getSheetContext_();
    row = findRow_(ctx, 'participantId', pid);
    const latest = readRecord_(ctx, row);
    if (latest.status === STATUS.ATTENDED) return checkinView_(latest, 'already');
    if (latest.status === STATUS.CANCELLED) return checkinView_(latest, 'cancelled');
    const now = new Date();
    updateRecord_(ctx, row, { status: STATUS.ATTENDED, checkedInAt: now });
    latest.status = STATUS.ATTENDED;
    latest.checkedInAt = now;
    return checkinView_(latest, 'checked_in');
  });
  return result;
}

/**
 * 氏名（または参加者 ID の一部）で参加者を探す。受付画面の検索で使う。最大 20 件。
 * 返すのは受付に要る項目だけ（メールアドレスなどは返さない）。
 */
function apiSearch(passcode, query) {
  assertStaff_(passcode);
  const q = normalizeForSearch_(query);
  if (!q) return { results: [], more: false };
  const ctx = getSheetContext_();
  const hits = readAllRecords_(ctx).filter(
    (r) => normalizeForSearch_(r.name).indexOf(q) >= 0 || normalizeForSearch_(r.participantId).indexOf(q) >= 0
  );
  return {
    results: hits.slice(0, 20).map((r) => {
      const plan = planById_(r.planId);
      return {
        participantId: r.participantId,
        name: r.name,
        planName: plan ? plan.name : r.plan,
        status: r.status,
        paymentStatus: r.paymentStatus || '',
      };
    }),
    more: hits.length > 20,
  };
}

function checkinView_(rec, result) {
  const plan = planById_(rec.planId);
  return {
    result,
    participantId: rec.participantId,
    name: rec.name,
    planName: plan ? plan.name : rec.plan,
    amountText: plan && plan.price > 0 ? formatYen_(rec.amount === '' ? plan.price : rec.amount) : '',
    status: rec.status,
    paymentStatus: rec.paymentStatus || '',
    checkedInAt: formatDateTime_(rec.checkedInAt),
    receipt: CONFIG.receipt.enabled ? rec.receipt || '' : '',
    receiptName: CONFIG.receipt.enabled ? rec.receiptName || '' : '',
  };
}

