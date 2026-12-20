/** 共通の定数・小さな関数。GAS のサービスに依存しない関数は scripts/preview.js からも使う。 */

const STATUS = Object.freeze({ NOT_ATTENDED: '未参加', ATTENDED: '参加済', CANCELLED: 'キャンセル' });
const PAYMENT_STATUS = Object.freeze({ UNPAID: '未決済', PAID: '決済済', NOT_REQUIRED: '対象外' });
const RECEIPT = Object.freeze({ REQUIRED: '必要', NOT_REQUIRED: '不要' });
const TZ = 'Asia/Tokyo';
const FIELD_TYPES = ['text', 'paragraph', 'choice', 'dropdown', 'checkbox', 'date'];
const RESERVED_KEYS = [
  'participantId', 'registeredAt', 'status', 'paymentStatus', 'paidAt', 'paymentRef', 'paymentLink',
  'paymentOrderId', 'name', 'email', 'plan', 'planId', 'amount', 'receipt', 'receiptName', 'receiptNo',
  'receiptUrl', 'paidMailSentAt', 'qrUrl', 'qrSentAt', 'checkedInAt', 'error', 'note',
];

// ---- スクリプト プロパティ ----

function prop_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function requireProp_(key) {
  const v = prop_(key);
  if (!v) throw new Error(`スクリプト プロパティ ${key} が設定されていません。`);
  return v;
}

function setProp_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, String(value));
}

// ---- 排他制御 ----

/** スクリプト全体のロックを取って fn を実行する。入れ子にしないこと。 */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// ---- 書式 ----

function formatYen_(n) {
  return '¥' + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function priceText_(plan) {
  return plan.price > 0 ? formatYen_(plan.price) : '無料';
}

/** フォームのプランの選択肢に出す文字列。回答からプランを探すときにも使う。 */
function planLabel_(plan) {
  return `${plan.name}（${priceText_(plan)}）`;
}

function formatDateTime_(d) {
  if (!d) return '';
  return Utilities.formatDate(new Date(d), TZ, 'yyyy/MM/dd HH:mm');
}

/** 紛らわしい文字（0・O・1・I）を除いたランダムな英大文字・数字。 */
function randomString_(len) {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    Utilities.getUuid() + ':' + Date.now() + ':' + Math.random()
  );
  let s = '';
  for (let i = 0; i < len; i++) s += alphabet[(bytes[i] + 256) % 32];
  return s;
}

/** シートの式として解釈されないよう、= + - @ で始まる文字列の先頭に ' を付ける。 */
function sanitizeCell_(v) {
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

/** Drive のファイルの URL（…/file/d/<ID>/…）からファイル ID を取り出す。 */
function driveFileIdFromUrl_(url) {
  const m = String(url || '').match(/\/d\/([A-Za-z0-9_-]{10,})/) || String(url || '').match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  return m ? m[1] : '';
}

/** 氏名の検索用に、全角・半角、大文字・小文字、空白の違いをそろえる。 */
function normalizeForSearch_(s) {
  return String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)); // カタカナ → ひらがな
}

/** {placeholder} を差し込む（フォルダ名・ファイル名用）。 */
function fillPath_(template, vars) {
  return String(template || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? '' : String(vars[k])));
}

/** Drive のフォルダ名・シート名に使えない文字を取り除く。 */
function safeName_(s, max) {
  const v = String(s || '').replace(/[\\/:*?"<>|\[\]]/g, '_').trim();
  return (v || '_').slice(0, max || 90);
}

// ---- メールの文章 ----

/**
 * {{key}} の差し込みと、{{#key}}…{{/key}}（真のとき）・{{^key}}…{{/key}}（偽のとき）の条件ブロック。
 */
function renderTemplate_(tpl, vars) {
  let out = String(tpl).replace(/\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g, (m, type, key, inner) => {
    const on = !!vars[key];
    return (type === '#' ? on : !on) ? inner : '';
  });
  out = out.replace(/\{\{(\w+)\}\}/g, (m, key) => (vars[key] == null ? '' : String(vars[key])));
  return out.replace(/\n{3,}/g, '\n\n');
}

function escapeHtml_(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---- 設定 ----

/** Web アプリの URL。CONFIG を優先し、なければスクリプト プロパティ WEBAPP_URL。 */
function webAppUrl_() {
  return (CONFIG.webApp && CONFIG.webApp.url) || prop_('WEBAPP_URL') || '';
}

function requireWebAppUrl_() {
  const url = webAppUrl_();
  if (!url) throw new Error('Web アプリの URL が未設定です（CONFIG.webApp.url）。');
  return url;
}

/** 決まった時間で文字列を比べる（鍵の照合用）。 */
function safeEqual_(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Payment Link の設定（文字列か { url, id }）を { url, id } にそろえる。 */
function stripeLinkConfig_(planId) {
  const v = ((CONFIG.payment.stripe && CONFIG.payment.stripe.paymentLinks) || {})[planId];
  if (!v) return null;
  return typeof v === 'string' ? { url: v, id: '' } : { url: v.url || '', id: v.id || '' };
}

function paymentEnabled_() {
  return CONFIG.payment.provider === 'stripe' || CONFIG.payment.provider === 'square';
}

function needsPayment_(plan) {
  return paymentEnabled_() && !!plan && plan.price > 0;
}

function planById_(id) {
  return CONFIG.plans.find((p) => p.id === id) || null;
}

/** CONFIG の誤りを 1 つずつ探し、見つかったら全部まとめて例外にする。 */
function validateConfig_() {
  const errors = [];
  const c = CONFIG;
  if (!c.event || !c.event.name) errors.push('event.name が空です。');
  if (!/^[A-Z0-9]{1,10}$/.test(c.idPrefix || '')) errors.push('idPrefix は英大文字・数字の 1〜10 文字にしてください。');
  if (!Array.isArray(c.plans) || c.plans.length === 0) errors.push('plans を 1 つ以上書いてください。');
  const planIds = new Set();
  (c.plans || []).forEach((p, i) => {
    if (!/^[a-z0-9_]{1,40}$/.test(p.id || '')) errors.push(`plans[${i}].id は英小文字・数字・_ にしてください。`);
    if (planIds.has(p.id)) errors.push(`plans の id「${p.id}」が重複しています。`);
    planIds.add(p.id);
    if (!p.name) errors.push(`plans[${i}].name が空です。`);
    if (!Number.isInteger(p.price) || p.price < 0) errors.push(`plans[${i}].price は 0 以上の整数（円）にしてください。`);
  });
  if (['none', 'stripe', 'square'].indexOf(c.payment.provider) < 0) {
    errors.push("payment.provider は 'none'・'stripe'・'square' のどれかにしてください。");
  }
  if ([1, 5, 10, 15, 30].indexOf(c.payment.syncIntervalMinutes) < 0) {
    errors.push('payment.syncIntervalMinutes は 1・5・10・15・30 のどれかにしてください。');
  }
  if (c.payment.provider === 'square') {
    if (!c.payment.square.locationId) errors.push('payment.square.locationId が空です。');
    if (['production', 'sandbox'].indexOf(c.payment.square.environment) < 0) {
      errors.push("payment.square.environment は 'production' か 'sandbox' にしてください。");
    }
  }
  if (c.payment.provider === 'stripe') {
    Object.keys(c.payment.stripe.paymentLinks || {}).forEach((id) => {
      if (!planIds.has(id)) errors.push(`payment.stripe.paymentLinks のキー「${id}」に該当するプランがありません。`);
      const l = stripeLinkConfig_(id);
      if (!/^https:\/\//.test(l.url)) errors.push(`payment.stripe.paymentLinks.${id} の URL が正しくありません。`);
      if (l.id && !/^plink_[A-Za-z0-9]+$/.test(l.id)) errors.push(`payment.stripe.paymentLinks.${id}.id は plink_ で始まる ID にしてください。`);
    });
  }
  if (c.webApp && c.webApp.url && !/^https:\/\/script\.google\.com\/.+\/exec$/.test(c.webApp.url)) {
    errors.push('webApp.url は https://script.google.com/…/exec の形にしてください（/dev ではなく）。');
  }
  if (typeof KEYS === 'undefined' || String(KEYS.webhook || '').length < 24 || String(KEYS.setup || '').length < 24) {
    errors.push('Keys.gs の KEYS.webhook・KEYS.setup に、24 文字以上のランダムな文字列を入れてください。');
  }
  const keys = new Set();
  const labels = new Set(['参加者ID', '氏名', 'メールアドレス', 'プラン', '領収書', '領収書の宛名']);
  (c.fields || []).forEach((f, i) => {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(f.key || '')) errors.push(`fields[${i}].key は英字で始まる英数字・_ にしてください。`);
    if (RESERVED_KEYS.indexOf(f.key) >= 0) errors.push(`fields[${i}].key「${f.key}」は予約されています。別の名前にしてください。`);
    if (keys.has(f.key)) errors.push(`fields の key「${f.key}」が重複しています。`);
    keys.add(f.key);
    if (!f.label) errors.push(`fields[${i}].label が空です。`);
    if (labels.has(f.label)) errors.push(`fields[${i}].label「${f.label}」がほかの項目と重複しています。`);
    labels.add(f.label);
    if (FIELD_TYPES.indexOf(f.type) < 0) errors.push(`fields[${i}].type は ${FIELD_TYPES.join('・')} のどれかにしてください。`);
    const hasOptions = ['choice', 'dropdown', 'checkbox'].indexOf(f.type) >= 0;
    if (hasOptions && (!Array.isArray(f.options) || f.options.length === 0)) errors.push(`fields[${i}].options を書いてください。`);
    if (f.splitSheet && !hasOptions) errors.push(`fields[${i}].splitSheet は choice・dropdown・checkbox だけで使えます。`);
  });
  if (c.mail.qrSendAt && isNaN(new Date(c.mail.qrSendAt).getTime())) errors.push('mail.qrSendAt の日時の形式が正しくありません。');
  ['autoReply', 'qrMail'].forEach((k) => {
    if (!c.mail[k] || !c.mail[k].subject || !c.mail[k].body) errors.push(`mail.${k} の subject・body を書いてください。`);
  });
  if (paymentEnabled_() && (!c.mail.paidMail || !c.mail.paidMail.subject || !c.mail.paidMail.body)) {
    errors.push('決済が有効なときは、mail.paidMail の subject・body を書いてください。');
  }
  if (c.receipt.enabled) {
    if (c.receipt.registrationNumber && !/^T\d{13}$/.test(c.receipt.registrationNumber)) {
      errors.push('receipt.registrationNumber は T + 13 桁の数字にしてください（ない場合は空）。');
    }
    if (c.receipt.taxRate != null && [0, 8, 10].indexOf(c.receipt.taxRate) < 0) errors.push('receipt.taxRate は 10・8・0 のどれかにしてください。');
  }
  if (c.mail.qrMail && c.mail.qrMail.body && c.mail.qrMail.body.indexOf('{{qrImage}}') < 0) {
    errors.push('mail.qrMail.body に {{qrImage}} を入れてください。');
  }
  if (errors.length) throw new Error('CONFIG に誤りがあります：\n- ' + errors.join('\n- '));
}
