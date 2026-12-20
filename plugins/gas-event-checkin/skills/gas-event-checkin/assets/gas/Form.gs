/**
 * Google フォームの作成と、回答の読み取り。
 *
 * 項目 ID → キーの対応をスクリプト プロパティ ITEM_MAP に保存し、回答はこの対応で読む
 * （フォームの項目名を後から変えても動く。項目を消したり作り直したりした場合は対応が切れる）。
 */

function buildForm_(form) {
  const map = {};
  form
    .setTitle(`${CONFIG.event.name} 参加申込`)
    .setDescription(CONFIG.form.description || '')
    .setConfirmationMessage(CONFIG.form.confirmationMessage || '')
    .setAllowResponseEdits(false)
    .setShowLinkToRespondAgain(false)
    .setProgressBar(false);

  const name = form.addTextItem().setTitle('氏名').setRequired(true);
  map[name.getId()] = 'name';

  const email = form
    .addTextItem()
    .setTitle('メールアドレス')
    .setHelpText('受付の確認メールと、当日の受付用 QR コードをお送りします。')
    .setRequired(true)
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().setHelpText('メールアドレスの形式で入力してください。').build());
  map[email.getId()] = 'email';

  if (CONFIG.plans.length > 1) {
    const plan = form.addMultipleChoiceItem().setTitle('プラン').setRequired(true);
    plan.setChoiceValues(CONFIG.plans.map(planLabel_));
    map[plan.getId()] = 'plan';
  }

  (CONFIG.fields || []).forEach((f) => {
    const item = addFieldItem_(form, f);
    map[item.getId()] = f.key;
  });

  if (CONFIG.receipt.enabled) {
    // 「必要」を選んだ人だけ、次のページで宛名を入力する
    const receipt = form.addMultipleChoiceItem().setTitle('領収書').setRequired(true);
    const page = form.addPageBreakItem().setTitle('領収書の宛名');
    const receiptName = form
      .addTextItem()
      .setTitle('領収書の宛名')
      .setHelpText('会社名・団体名など、領収書に記載する宛名を入力してください。')
      .setRequired(true);
    receipt.setChoices([
      receipt.createChoice(RECEIPT.REQUIRED, page),
      receipt.createChoice(RECEIPT.NOT_REQUIRED, FormApp.PageNavigationType.SUBMIT),
    ]);
    map[receipt.getId()] = 'receipt';
    map[receiptName.getId()] = 'receiptName';
  }
  return map;
}

function addFieldItem_(form, f) {
  let item;
  switch (f.type) {
    case 'text':
      item = form.addTextItem();
      break;
    case 'paragraph':
      item = form.addParagraphTextItem();
      break;
    case 'choice':
      item = form.addMultipleChoiceItem().setChoiceValues(f.options);
      break;
    case 'dropdown':
      item = form.addListItem().setChoiceValues(f.options);
      break;
    case 'checkbox':
      item = form.addCheckboxItem().setChoiceValues(f.options);
      break;
    case 'date':
      item = form.addDateItem();
      break;
    default:
      throw new Error(`未対応の項目の種類です：${f.type}`);
  }
  item.setTitle(f.label).setRequired(!!f.required);
  if (f.helpText) item.setHelpText(f.helpText);
  return item;
}

/** 回答をキー → 値の形にする。チェックボックスは「, 」でつなぐ。 */
function readAnswers_(response) {
  const map = JSON.parse(requireProp_('ITEM_MAP'));
  const out = {};
  response.getItemResponses().forEach((ir) => {
    const key = map[String(ir.getItem().getId())];
    if (!key) return;
    let v = ir.getResponse();
    if (Array.isArray(v)) v = v.join(', ');
    out[key] = typeof v === 'string' ? v.trim() : v;
  });
  return out;
}

/** 回答のプランの選択肢からプランを探す。プランが 1 つならそれを返す。 */
function resolvePlan_(label) {
  if (CONFIG.plans.length === 1) return CONFIG.plans[0];
  return CONFIG.plans.find((p) => planLabel_(p) === label) || null;
}

/**
 * CONFIG.plans を変えた（追加・名前・金額の変更）後に実行する。
 * フォームの選択肢・分類シート・（Stripe なら）Payment Link を更新する。
 * 申込済みの参加者の金額・決済リンクは変えない。
 */
function updatePlans() {
  validateConfig_();
  const form = FormApp.openById(requireProp_('FORM_ID'));
  const map = JSON.parse(requireProp_('ITEM_MAP'));
  const planItemId = Object.keys(map).find((id) => map[id] === 'plan');
  if (CONFIG.plans.length > 1) {
    if (!planItemId) throw new Error('フォームにプランの項目がありません。プランが 1 つの状態で作ったフォームには、手でプランの項目を足せません。setup をやり直してください。');
    form.getItemById(Number(planItemId)).asMultipleChoiceItem().setChoiceValues(CONFIG.plans.map(planLabel_));
  }
  if (CONFIG.payment.provider === 'stripe') setupStripePaymentLinks();
  buildViewSheets_(getSs_());
  console.log('プランを更新しました。');
}
