/**
 * Web アプリ。1 つのデプロイで次を受ける。デプロイの設定：実行ユーザー「自分」・アクセス「全員」（appsscript.json の webapp）。
 *
 * - QR の案内（GET。参加者の QR に入る URL ?pid=…）：参加者が自分のスマホで QR を読んだときに、受付で提示するよう案内するだけ。
 *   受付はしない（当日の受付は、GAS の外に置く読み取りアプリで行う。GAS の画面は iframe の中で動き、カメラの映像を使えないため）。
 * - セットアップ画面（GET ?page=setup&token=KEYS.setup）：キーの登録とセットアップの実行。
 * - 状態確認（GET ?page=status&token=KEYS.setup）：JSON。個人情報は含まない。Claude が curl で読む。
 * - Webhook（POST ?provider=stripe|square&key=KEYS.webhook）：鍵が一致したときだけ処理する。
 * - 読み取りアプリの API（POST ?api=verify|checkin|search|stats|resend）：GAS の外に置く読み取りアプリ（assets/scanner。カメラの映像で QR を読む）から呼ぶ。パスコードが必要。
 */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.page === 'status') return statusResponse_(p.token);
  if (p.page === 'setup') {
    const t = HtmlService.createTemplateFromFile('SetupPage');
    t.eventName = CONFIG.event.name;
    t.tokenJson = JSON.stringify(String(p.token || '')).replace(/</g, '\\u003c');
    t.provider = CONFIG.payment.provider;
    return t.evaluate().setTitle(`${CONFIG.event.name} セットアップ`).addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return qrNoticePage_(normalizePid_(p.pid || ''));
}

/** 参加者が自分のスマホで QR を読んだときの案内。参加者 ID だけを出す（氏名などの個人情報は出さない）。 */
function qrNoticePage_(pid) {
  const html =
    '<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>' +
    'body{margin:0;font-family:system-ui,-apple-system,"Hiragino Sans",sans-serif;color:#1f2933;background:#f6f7f9}' +
    'main{max-width:480px;margin:0 auto;padding:32px 20px;text-align:center}' +
    '.card{background:#fff;border-radius:16px;padding:28px 20px;box-shadow:0 1px 3px rgba(0,0,0,.08)}' +
    'h1{font-size:1.15rem;margin:0 0 16px}p{line-height:1.7;margin:8px 0}.id{font-size:1.4rem;font-weight:700;letter-spacing:.05em}' +
    '</style></head><body><main><div class="card">' +
    `<h1>${escapeHtml_(CONFIG.event.name)}</h1>` +
    '<p>この QR コードは、当日の受付でスタッフにご提示ください。</p>' +
    (pid ? `<p>参加者 ID</p><p class="id">${escapeHtml_(pid)}</p>` : '') +
    '</div></main></body></html>';
  return HtmlService.createHtmlOutput(html)
    .setTitle(CONFIG.event.name)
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
  if (p.api) return staffApiResponse_(p.api, e);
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

/**
 * 読み取りアプリ（GAS の外に置く React のアプリ。assets/scanner）から呼ぶ受付の API。
 * GAS の画面は iframe の中で動き、その iframe ではカメラの映像を使えないため、カメラで読み取るアプリは GAS の外に置き、
 * ここに fetch で送ってもらう。POST ?api=verify|checkin|search|stats|resend、本文は JSON
 * （Content-Type: text/plain で送る。CORS の事前確認を GAS は受けられないため）。
 * 返す JSON：{ ok: true, data } か { ok: false, error, code? }。パスコードの誤りは error が 'PASSCODE_INVALID'。
 */
function staffApiResponse_(api, e) {
  let body;
  try {
    const req = JSON.parse((e.postData && e.postData.contents) || '{}');
    let data;
    if (api === 'verify') data = { ok: apiVerifyPasscode(req.passcode), eventName: CONFIG.event.name };
    else if (api === 'checkin') data = apiCheckin(req.passcode, req.pid);
    else if (api === 'search') data = apiSearch(req.passcode, req.query);
    else if (api === 'stats') data = apiStats(req.passcode);
    else if (api === 'resend') data = apiResendPaymentLink(req.passcode, req.pid);
    else throw new Error('不明な API です。');
    body = { ok: true, data };
  } catch (err) {
    body = { ok: false, error: err.message };
    if (err.code) body.code = err.code;
  }
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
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
      // 決済リンクの QR は、読み取りアプリが作って出す
      view.paymentLink = rec.paymentLink || '';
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
 * 氏名（または参加者 ID の一部）で参加者を探す。読み取りアプリの検索で使う。最大 20 件。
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

/**
 * 受付状況の件数（全体・プラン別。プランは CONFIG.plans の順）。読み取りアプリのヘッダとメニューで使う。
 * active はキャンセルを除いた申込、paid はそのうち決済が済んだ人（無料プランの「対象外」と参加済みを含む）、checkedIn は参加済み。
 */
function apiStats(passcode) {
  assertStaff_(passcode);
  const zero = () => ({ active: 0, paid: 0, checkedIn: 0 });
  const total = zero();
  const byPlan = {};
  CONFIG.plans.forEach((p) => (byPlan[p.id] = zero()));
  readAllRecords_(getSheetContext_()).forEach((r) => {
    if (!r.participantId || r.status === STATUS.CANCELLED) return;
    const counts = [total];
    if (byPlan[r.planId]) counts.push(byPlan[r.planId]);
    const paid = r.paymentStatus === PAYMENT_STATUS.PAID || r.paymentStatus === PAYMENT_STATUS.NOT_REQUIRED || !needsPayment_(planById_(r.planId));
    counts.forEach((c) => {
      c.active++;
      if (paid) c.paid++;
      if (r.status === STATUS.ATTENDED) c.checkedIn++;
    });
  });
  return {
    total,
    plans: CONFIG.plans.map((p) => Object.assign({ planId: p.id, planName: p.name }, byPlan[p.id])),
  };
}

/**
 * 決済リンクのメールを、未決済の参加者にもう一度送る（読み取りアプリの未決済の画面から）。
 * 同じ参加者には 1 分に 1 回まで。返す値：{ sentAt }（ISO 8601）。
 */
function apiResendPaymentLink(passcode, rawPid) {
  assertStaff_(passcode);
  const pid = normalizePid_(rawPid);
  const ctx = getSheetContext_();
  const row = pid ? findRow_(ctx, 'participantId', pid) : 0;
  if (!row) throw codedError_('参加者が見つかりません。', 'NOT_FOUND');
  let rec = readRecord_(ctx, row);
  const plan = planById_(rec.planId);
  if (rec.status === STATUS.CANCELLED || !needsPayment_(plan) || rec.paymentStatus === PAYMENT_STATUS.PAID) {
    throw codedError_('参加者の状態が変わりました。', 'INVALID_STATUS');
  }
  if (!rec.email) throw codedError_('メールアドレスがないため送れません。', 'NO_EMAIL');
  const cache = CacheService.getScriptCache();
  const key = `resend_${pid}`;
  if (cache.get(key)) throw codedError_('1 分以上空けてから再送してください。', 'TOO_FREQUENT');
  if (!rec.paymentLink) {
    updateRecord_(ctx, row, createPaymentLink_(rec, plan));
    rec = readRecord_(ctx, row);
  }
  if (MailApp.getRemainingDailyQuota() < 1) throw codedError_('今日のメールの送信上限に達しました。', 'MAIL_QUOTA');
  sendPaymentReminder_(rec, plan);
  cache.put(key, '1', 60);
  return { sentAt: new Date().toISOString() };
}

/** 読み取りアプリが種類で見分けるエラー（code は API の応答にそのまま入る）。 */
function codedError_(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function checkinView_(rec, result) {
  const plan = planById_(rec.planId);
  const amount = plan && plan.price > 0 ? Number(rec.amount === '' ? plan.price : rec.amount) : 0;
  return {
    result,
    participantId: rec.participantId,
    name: rec.name,
    planName: plan ? plan.name : rec.plan,
    amount,
    amountText: amount > 0 ? formatYen_(amount) : '',
    status: rec.status,
    paymentStatus: rec.paymentStatus || '',
    checkedInAt: formatDateTime_(rec.checkedInAt),
    checkedInAtIso: rec.checkedInAt ? new Date(rec.checkedInAt).toISOString() : '',
    receipt: CONFIG.receipt.enabled ? rec.receipt || '' : '',
    receiptName: CONFIG.receipt.enabled ? rec.receiptName || '' : '',
  };
}

