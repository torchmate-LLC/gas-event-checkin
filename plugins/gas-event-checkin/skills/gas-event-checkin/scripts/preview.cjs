#!/usr/bin/env node
/**
 * 生成した GAS プロジェクトを、Google に反映する前に手元で確かめる。
 *
 *   node preview.cjs <GAS のフォルダ> [--qr <出力する GIF のパス>] [--receipt <出力する HTML のパス>]
 *
 * - すべての .gs の構文を確かめる
 * - validateConfig_() で CONFIG の誤りを探す
 * - フォームの項目・参加者一覧の列・分類シートを一覧にする
 * - プランごと（決済前・決済後、領収書の要・不要）に、自動返信と QR メールの文面を出す
 * - 決済が有効なら、決済完了メールの文面も出す
 * - --qr を付けると、サンプルの QR 画像を書き出す（QR ライブラリが動くかの確認）
 * - --receipt を付けると、サンプルの領収書（PDF にする前の HTML）を書き出す
 *
 * GAS のサービス（SpreadsheetApp など）は呼ばない。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = process.argv[2];
if (!dir) {
  console.error('使い方：node preview.cjs <GAS のフォルダ> [--qr <出力する GIF のパス>] [--receipt <出力する HTML のパス>]');
  process.exit(2);
}
const qrIndex = process.argv.indexOf('--qr');
const qrOut = qrIndex > 0 ? process.argv[qrIndex + 1] : null;
const receiptIndex = process.argv.indexOf('--receipt');
const receiptOut = receiptIndex > 0 ? process.argv[receiptIndex + 1] : null;

const context = vm.createContext({ console });
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.gs')).sort();
let syntaxOk = true;
for (const f of files) {
  const code = fs.readFileSync(path.join(dir, f), 'utf8');
  try {
    new vm.Script(code, { filename: f }).runInContext(context);
  } catch (err) {
    syntaxOk = false;
    console.error(`✗ ${f}: ${err.message}`);
  }
}
for (const required of ['appsscript.json', 'Checkin.html']) {
  if (!fs.existsSync(path.join(dir, required))) {
    syntaxOk = false;
    console.error(`✗ ${required} がありません`);
  }
}
if (!syntaxOk) process.exit(1);
console.log(`✓ 構文：${files.length} ファイル`);

const run = (expr) => vm.runInContext(expr, context);

try {
  run('validateConfig_()');
  console.log('✓ CONFIG：誤りなし');
} catch (err) {
  console.error(`✗ ${err.message}`);
  process.exit(1);
}

const CONFIG = run('CONFIG');
const line = (s = '') => console.log(s);

line('\n== フォームの項目 ==');
line('- 氏名（必須・記述）');
line('- メールアドレス（必須・メール形式）');
if (CONFIG.plans.length > 1) line(`- プラン（必須・ラジオ）：${CONFIG.plans.map((p) => run(`planLabel_(${JSON.stringify(p)})`)).join(' / ')}`);
else line(`- （プランは 1 つのため項目なし：${CONFIG.plans[0].name}）`);
(CONFIG.fields || []).forEach((f) => {
  line(`- ${f.label}（${f.required ? '必須' : '任意'}・${f.type}）${f.options ? '：' + f.options.join(' / ') : ''}`);
});
if (CONFIG.receipt.enabled) {
  line('- 領収書（必須・ラジオ）：必要 → 次のページへ / 不要 → 送信');
  line('  [ページ 2] 領収書の宛名（必須・記述）');
}

line('\n== 参加者一覧の列 ==');
line(run('participantColumns_()').map((c) => c.header + (c.choices ? `［${c.choices.join('・')}］` : '')).join(' | '));

line('\n== 分類シート ==');
const views = run('viewSheetDefs_()');
if (views.length === 0) line('（なし）');
views.forEach((v) => line(`- ${v.name}：${v.key} ${v.mode === 'contains' ? 'に含む' : '='} 「${v.value}」`));

line('\n== QR の保存先 ==');
line(`${CONFIG.drive.qrRootFolderId ? 'フォルダ ID ' + CONFIG.drive.qrRootFolderId : '新しいフォルダ「' + CONFIG.drive.qrRootFolderName + '」'} / ${CONFIG.drive.pathTemplate || '（直下）'} / ${CONFIG.qr.fileNameTemplate}.gif`);

line('\n== 決済 ==');
line(`provider：${CONFIG.payment.provider}`);

// ---- メールの文面 ----
const samplePaymentLink = {
  stripe: 'https://buy.stripe.com/test_XXXX?client_reference_id=' + CONFIG.idPrefix + '-7KQ2M9XA&prefilled_email=taro%40example.com',
  square: 'https://square.link/u/XXXXXXXX',
  none: '',
}[CONFIG.payment.provider];

const cases = [];
CONFIG.plans.forEach((plan) => {
  const paidStates = run(`needsPayment_(${JSON.stringify(plan)})`) ? ['未決済', '決済済'] : [run('paymentEnabled_()') ? '対象外' : ''];
  paidStates.forEach((ps) => {
    cases.push({ plan, paymentStatus: ps, receipt: CONFIG.receipt.enabled ? '必要' : '' });
  });
});
if (CONFIG.receipt.enabled) cases.push({ plan: CONFIG.plans[0], paymentStatus: cases[0].paymentStatus, receipt: '不要' });

cases.forEach((c, i) => {
  const rec = {
    participantId: `${CONFIG.idPrefix}-7KQ2M9XA`,
    name: '山田 太郎',
    email: 'taro@example.com',
    plan: c.plan.name,
    planId: c.plan.id,
    amount: c.plan.price,
    paymentStatus: c.paymentStatus,
    paymentLink: c.paymentStatus ? samplePaymentLink : '',
    receipt: c.receipt,
    receiptName: c.receipt === '必要' ? '株式会社サンプル' : '',
  };
  context.__rec = rec;
  context.__plan = c.plan;
  const auto = run('({ s: renderTemplate_(CONFIG.mail.autoReply.subject, mailVars_(__rec, __plan)), b: renderTemplate_(CONFIG.mail.autoReply.body, mailVars_(__rec, __plan)).split(QR_MARKER).join("") })');
  const qr = run('buildQrMail_(__rec, __plan)');
  line(`\n== メールの例 ${i + 1}：${c.plan.name}${c.paymentStatus ? '・' + c.paymentStatus : ''}${c.receipt ? '・領収書' + c.receipt : ''} ==`);
  line(`--- 自動返信 ---\n件名：${auto.s}\n${auto.b}`);
  line(`--- QR メール（テキスト版）---\n件名：${qr.subject}\n${qr.body}`);
  if (c.paymentStatus === '決済済' && CONFIG.mail.paidMail) {
    const paid = run('(() => { const v = mailVars_(__rec, __plan, { paidAt: "2027/02/01 10:00", receiptNo: receiptNo_(__rec) }); return { s: renderTemplate_(CONFIG.mail.paidMail.subject, v), b: renderTemplate_(CONFIG.mail.paidMail.body, v).split(QR_MARKER).join("") }; })()');
    line(`--- 決済完了メール${c.receipt === '必要' ? '（領収書の PDF を添付）' : ''} ---\n件名：${paid.s}\n${paid.b}`);
  }
});

if (receiptOut) {
  const plan = CONFIG.plans.find((p) => p.price > 0) || CONFIG.plans[0];
  context.__rec = { participantId: `${CONFIG.idPrefix}-7KQ2M9XA`, name: '山田 太郎', plan: plan.name, planId: plan.id, amount: plan.price, receiptName: '株式会社サンプル' };
  context.__plan = plan;
  const html = run('buildReceiptHtml_(receiptDataFrom_(__rec, __plan, __plan.price, "2027年2月1日", "2027年2月1日"))');
  fs.writeFileSync(receiptOut, html);
  line(`\n✓ サンプルの領収書（HTML）を書き出しました：${receiptOut}`);
}

if (qrOut) {
  const qr = run(`(() => { const q = qrcode(0, 'M'); q.addData('https://script.google.com/macros/s/XXXX/exec?pid=${CONFIG.idPrefix}-7KQ2M9XA'); q.make(); return q.createDataURL(8, 4); })()`);
  fs.writeFileSync(qrOut, Buffer.from(qr.split(',')[1], 'base64'));
  line(`\n✓ サンプルの QR を書き出しました：${qrOut}`);
}
