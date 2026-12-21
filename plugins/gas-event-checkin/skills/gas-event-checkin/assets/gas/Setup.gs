/**
 * セットアップ。
 *
 * ふつうは、Web アプリのセットアップ画面（…/exec?page=setup&token=KEYS.setup）から行う。
 *   1. 決済が有効なら、シークレットキーを登録する（画面から。Claude には渡さない）
 *   2. 「セットアップを実行」で setupCore_ を実行する
 * エディタで setup() を実行してもよい（キーはスクリプト プロパティに手で入れる）。
 *
 * setupCore_ が行うこと：
 *   - スプレッドシートとフォームを作り、フォームの回答の送信先をスプレッドシートにする（「フォーム回答」シート）
 *   - 参加者一覧と分類シート、メールの文面を編集する「メール文面」シートを作る
 *   - QR の保存先フォルダを確かめる（なければ作る）
 *   - スタッフのパスコードを作る
 *   - トリガーを作る（フォーム送信・スプレッドシートを開いたとき・決済の同期・QR の一斉送信）
 *   - Stripe で、CONFIG に Payment Link がないプランがあれば作る
 */

/** エディタで 1 回実行して、権限を承認する（セットアップ画面が開けないとき）。 */
function authorize() {
  ScriptApp.getOAuthToken();
  console.log('承認されました。セットアップ画面を開き直してください。');
}

function setup() {
  const info = setupCore_();
  console.log(['セットアップが完了しました。'].concat(Object.keys(info).map((k) => `${k}：${info[k]}`)).join('\n'));
}

function setupCore_() {
  validateConfig_();
  if (CONFIG.payment.provider === 'stripe' && !prop_('STRIPE_SECRET_KEY')) {
    throw new Error('先に Stripe のシークレットキーを登録してください。');
  }
  if (CONFIG.payment.provider === 'square' && !prop_('SQUARE_ACCESS_TOKEN')) {
    throw new Error('先に Square のアクセストークンを登録してください。');
  }
  requireWebAppUrl_();

  return withLock_(() => {
    if (prop_('SPREADSHEET_ID')) {
      throw new Error('セットアップ済みです。作り直すときは、スクリプト プロパティ SPREADSHEET_ID・FORM_ID を消してから実行してください（前のフォームとシートは残ります）。');
    }
    const ss = SpreadsheetApp.create(`${CONFIG.event.name} 参加者管理`);
    ss.setSpreadsheetTimeZone(TZ);
    setProp_('SPREADSHEET_ID', ss.getId());

    const form = FormApp.create(`${CONFIG.event.name} 参加申込`);
    setProp_('FORM_ID', form.getId());
    setProp_('ITEM_MAP', JSON.stringify(buildForm_(form)));
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
    SpreadsheetApp.flush();
    renameResponseSheet_(ss, form);

    buildParticipantSheet_(ss);
    buildViewSheets_(ss);
    buildMailTemplateSheet_(ss);
    const first = ss.getSheetByName('シート1') || ss.getSheetByName('Sheet1');
    if (first && ss.getSheets().length > 1) ss.deleteSheet(first);

    if (CONFIG.drive.appFolderId) {
      const folder = DriveApp.getFolderById(CONFIG.drive.appFolderId);
      DriveApp.getFileById(ss.getId()).moveTo(folder);
      DriveApp.getFileById(form.getId()).moveTo(folder);
    }
    qrRootFolder_();
    if (!prop_('STAFF_PASSCODE')) setProp_('STAFF_PASSCODE', randomString_(8));

    installTriggers_(form, ss);
    if (CONFIG.payment.provider === 'stripe') setupStripePaymentLinks();
    return setupInfo_();
  });
}

function setupInfo_() {
  const form = FormApp.openById(requireProp_('FORM_ID'));
  return {
    'フォーム（回答用）': form.getPublishedUrl(),
    'フォーム（編集用）': form.getEditUrl(),
    'スプレッドシート': getSs_().getUrl(),
    'QR の保存先': qrRootFolder_().getUrl(),
    '読み取りアプリ（当日の受付）': scannerUrl_() || '（未設定）',
    'スタッフのパスコード': prop_('STAFF_PASSCODE'),
  };
}

/** フォームの回答の送信先シートを「フォーム回答」に改名する。 */
function renameResponseSheet_(ss, form) {
  const formId = form.getId();
  for (let i = 0; i < 10; i++) {
    const sheet = ss.getSheets().find((s) => {
      const url = s.getFormUrl();
      return url && url.indexOf(formId) >= 0;
    });
    if (sheet) {
      sheet.setName(CONFIG.sheetNames.raw);
      return;
    }
    Utilities.sleep(1000);
    SpreadsheetApp.flush();
  }
  console.warn('フォームの回答のシートが見つからなかったため、名前を変えていません。');
}

/** このプロジェクトのトリガーを全部消して作り直す。 */
function installTriggers_(form, ss) {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onFormSubmit').forForm(form).onFormSubmit().create();
  ScriptApp.newTrigger('onOpenSpreadsheet').forSpreadsheet(ss).onOpen().create();
  if (paymentEnabled_()) {
    ScriptApp.newTrigger('syncPayments').timeBased().everyMinutes(CONFIG.payment.syncIntervalMinutes).create();
  }
  if (CONFIG.mail.qrSendAt) {
    const at = new Date(CONFIG.mail.qrSendAt);
    if (at.getTime() > Date.now()) ScriptApp.newTrigger('sendQrEmails').timeBased().at(at).create();
    else console.warn('mail.qrSendAt が過去の日時のため、QR の自動送信を予約しませんでした。');
  }
}

/** トリガーだけを作り直す（CONFIG の qrSendAt や同期の間隔を変えたとき）。 */
function reinstallTriggers() {
  installTriggers_(FormApp.openById(requireProp_('FORM_ID')), getSs_());
  console.log('トリガーを作り直しました。');
}

/**
 * 状態（個人情報を含まない）。状態確認の URL（?page=status&token=…）とセットアップ画面で使う。
 * Claude はこれを curl で読み、セットアップの完了や、申込・決済・エラーの件数を確かめる。
 */
function setupStatus_() {
  const st = { configOk: true, configError: '', webAppUrl: webAppUrl_(), provider: CONFIG.payment.provider };
  try {
    validateConfig_();
  } catch (err) {
    st.configOk = false;
    st.configError = err.message;
  }
  st.secrets = {
    stripe: !!prop_('STRIPE_SECRET_KEY'),
    square: !!prop_('SQUARE_ACCESS_TOKEN'),
  };
  st.secretsReady =
    CONFIG.payment.provider === 'stripe' ? st.secrets.stripe : CONFIG.payment.provider === 'square' ? st.secrets.square : true;
  st.setupDone = !!prop_('SPREADSHEET_ID');
  st.triggers = ScriptApp.getProjectTriggers().map((t) => t.getHandlerFunction());
  st.mailQuota = MailApp.getRemainingDailyQuota();
  if (st.setupDone) {
    const form = FormApp.openById(requireProp_('FORM_ID'));
    st.formUrl = form.getPublishedUrl();
    st.formAcceptingResponses = form.isAcceptingResponses();
    st.spreadsheetUrl = getSs_().getUrl();
    const records = readAllRecords_(getSheetContext_());
    st.counts = {
      participants: records.length,
      unpaid: records.filter((r) => r.paymentStatus === PAYMENT_STATUS.UNPAID).length,
      paid: records.filter((r) => r.paymentStatus === PAYMENT_STATUS.PAID).length,
      attended: records.filter((r) => r.status === STATUS.ATTENDED).length,
      cancelled: records.filter((r) => r.status === STATUS.CANCELLED).length,
      withoutQr: records.filter((r) => !driveFileIdFromUrl_(r.qrUrl) && r.status !== STATUS.CANCELLED).length,
      qrSent: records.filter((r) => r.qrSentAt).length,
      paidMailPending: records.filter((r) => r.paymentStatus === PAYMENT_STATUS.PAID && !r.paidMailSentAt && r.status !== STATUS.CANCELLED).length,
      receiptsIssued: records.filter((r) => driveFileIdFromUrl_(r.receiptUrl)).length,
      withError: records.filter((r) => r.error).length,
    };
    // エラーは参加者 ID と内容だけ（氏名・メールアドレスは返さない）
    st.errors = records.filter((r) => r.error).slice(-10).map((r) => ({ participantId: r.participantId, error: String(r.error) }));
  }
  return st;
}

// ---- セットアップ画面の API（KEYS.setup が必要） ----

function assertSetupToken_(token) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('setup_token_fails') || 0);
  if (fails >= 10) throw new Error('鍵の照合に続けて失敗したため、10 分ほど止めています。');
  if (typeof KEYS === 'undefined' || !safeEqual_(token, KEYS.setup)) {
    cache.put('setup_token_fails', String(fails + 1), 600);
    throw new Error('セットアップの鍵が正しくありません。');
  }
}

function apiSetupStatus(token) {
  assertSetupToken_(token);
  return setupStatus_();
}

/**
 * シークレットキーを登録し、実際に API を呼んで使えるかを確かめる。使えなければ元に戻す。
 * @param {{stripe?: string, square?: string}} secrets
 */
function apiSaveSecrets(token, secrets) {
  assertSetupToken_(token);
  const s = secrets || {};
  if (CONFIG.payment.provider === 'stripe') {
    const v = String(s.stripe || '').trim();
    if (!/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/.test(v)) throw new Error('Stripe のキーの形式が正しくありません（sk_… か rk_…）。');
    saveAndVerify_('STRIPE_SECRET_KEY', v, stripeVerifyKey_);
    return { ok: true, mode: v.indexOf('_live_') > 0 ? '本番' : 'テスト' };
  }
  if (CONFIG.payment.provider === 'square') {
    const v = String(s.square || '').trim();
    if (!/^[A-Za-z0-9_\-]{20,}$/.test(v)) throw new Error('Square のアクセストークンの形式が正しくありません。');
    saveAndVerify_('SQUARE_ACCESS_TOKEN', v, squareVerifyToken_);
    return { ok: true, mode: CONFIG.payment.square.environment === 'sandbox' ? 'テスト（sandbox）' : '本番' };
  }
  throw new Error('決済が無効なので、キーは要りません。');
}

function saveAndVerify_(key, value, verify) {
  const props = PropertiesService.getScriptProperties();
  const before = props.getProperty(key);
  props.setProperty(key, value);
  try {
    verify();
  } catch (err) {
    if (before) props.setProperty(key, before);
    else props.deleteProperty(key);
    throw new Error(`キーを確かめられませんでした：${err.message}`);
  }
}

function apiRunSetup(token) {
  assertSetupToken_(token);
  return setupCore_();
}

/** エディタ用：状態をログに出す。 */
function checkSetup() {
  console.log(JSON.stringify(setupStatus_(), null, 2));
}
