# Config.gs の書き方

スキルが書き換えるのは `Config.gs` の `CONFIG` だけ（`Keys.gs` は `scripts/init_project.sh` が作る）。ほかの `.gs` は、ユーザーが明示的に頼んだときだけ変える。

後から 1 つの値だけを書き換えるときは `scripts/config_set.cjs` を使う（`webApp`・`scanner`・`paymentLinks`・`locationId` など、Config.gs で 1 回だけ出てくるキー）。

## 目次

1. 聞き取りの結果と CONFIG の対応
2. 項目ごとの注意
3. メールの文章の書き方
4. よくある誤り

## 1. 聞き取りの結果と CONFIG の対応

| 聞き取ったこと | CONFIG | 備考 |
|---|---|---|
| イベント名・日時・会場・主催者・問い合わせ先 | `event.*` | `dateText` は人が読む形の文字列（例：`2027年3月20日（土）13:00〜17:00`） |
| 参加者 ID の接頭辞 | `idPrefix` | 英大文字・数字の 1〜10 文字。イベント名から 2〜4 文字で作り、ユーザーに確認する |
| プラン | `plans` | `id` は英小文字・数字・`_`（例：`general`・`student`・`early_bird`）。`price` は円の整数。0 は無料 |
| 決済 | `payment.provider` | `none`・`stripe`・`square` |
| Stripe の Payment Link | `payment.stripe.paymentLinks` | Stripe MCP で作ったものを `{ general: { url: 'https://buy.stripe.com/...', id: 'plink_...' } }` の形で書く。既存の URL だけでもよい。空のプランは setup で GAS が作る |
| Web アプリの URL | `webApp.url`・`webApp.deploymentId` | clasp でデプロイした後に書く（references/deploy.md）。聞き取りでは聞かない |
| 読み取りアプリの URL | `scanner.url` | Cloudflare に置いた後に書く（references/deploy.md 8）。聞き取りでは聞かない |
| Square のロケーション | `payment.square.locationId` | Square MCP で一覧を取り、ユーザーに選んでもらう（references/payments.md）。テストなら `environment: 'sandbox'` |
| 領収書 | `receipt.enabled` | true なら、フォームに「領収書（必要／不要）」と「領収書の宛名」が入る。決済が有効なら、決済の完了時に「必要」の人へ領収書の PDF を作って決済完了メールに添付する（QR と同じフォルダに保存） |
| 領収書の発行者・但し書き・税率 | `receipt.issuerName`・`issuerAddress`・`issuerTel`・`registrationNumber`・`purpose`・`taxRate` | 発行者名が空なら `event.organizer`。登録番号（インボイス）は T + 13 桁。ないなら空。税率は 10・8・0（0 なら内訳なし） |
| 追加の項目 | `fields` | 下の「fields」を参照 |
| 項目による参加者の振り分け | `fields[].splitSheet` | 選択肢ごとの分類シートを作る |
| プラン別・領収書のシート | `splitSheets.byPlan`・`splitSheets.receipt` | 基本は両方 true |
| QR の保存先フォルダ | `drive.qrRootFolderId` か `drive.qrRootFolderName` | URL を渡されたら `folders/` の後ろの ID を取り出す |
| フォルダ内の構成 | `drive.pathTemplate` | 参加者 ID ごと `'{participantId}'`・参加者名ごと `'{name}'`・指定のパス（例：`'QR/{planName}'`）・直下 `''` |
| QR の一斉送信の日時 | `mail.qrSendAt` | `2027-03-17T10:00:00+09:00` の形。決めていなければ `''`（メニューから手で送る） |
| 送信者名・返信先 | `mail.senderName`・`mail.replyTo` | 送信元のアドレスは、GAS を実行する Google アカウントになる |

## 2. 項目ごとの注意

### fields

```js
fields: [
  { key: 'affiliation', label: '所属', type: 'text', required: false },
  { key: 'party', label: '懇親会', type: 'choice', options: ['参加する', '参加しない'], required: true, splitSheet: true },
  { key: 'sessions', label: '参加するセッション', type: 'checkbox', options: ['午前', '午後'], required: true, splitSheet: true },
  { key: 'note', label: 'ご質問・ご要望', type: 'paragraph', required: false, helpText: '任意でご記入ください。' },
],
```

- `type`：`text`（1 行）・`paragraph`（複数行）・`choice`（ラジオ）・`dropdown`・`checkbox`（複数選択）・`date`。
- 氏名・メールアドレス・プラン・領収書は固定の項目なので、`fields` に書かない。
- `key` は英字で始まる英数字・`_` にする。`name`・`email`・`plan` などの予約語は使えない（`validateConfig_` が教えてくれる）。
- `label` は参加者一覧の列の見出しにもなる。ほかの項目と重ならないようにする。
- `splitSheet` は `choice`・`dropdown`・`checkbox` だけで使える。`checkbox` は「その選択肢を含む人」のシートになる。
- 電話番号・住所など個人情報の項目を足すときは、本当に要るかをユーザーに確かめる（集めた個人情報は管理の責任が増えるため）。

### plans

- プランが 1 つなら、フォームにプランの項目は出さず、全員がそのプランになる。
- 無料のプラン（`price: 0`）は決済の対象外になる（決済ステータスは「対象外」）。
- 申込の受付後にプランを足したり金額を変えたりするときは、CONFIG を直してから `updatePlans()` を実行する。申込済みの人は、申込時の金額のまま。

### 決済ステータスの値

- `未決済`・`決済済` に加えて、無料のプランの人は `対象外` にしている。ユーザーが 2 値だけを望むなら、無料のプランを作らないよう伝える。

## 3. メールの文章の書き方

`mail.autoReply`（フォーム送信時の自動返信）・`mail.paidMail`（決済の完了時。決済が有効なときだけ）・`mail.qrMail`（当日前の QR の送信）の件名・本文を、イベントに合わせて書く。

- イベントの性格（勉強会・カンファレンス・セミナー・懇親会・社内イベント・ファンミーティングなど）と、主催者がどんな立場か（企業・学生団体・個人）に合わせて、敬語の硬さを決める。迷ったら丁寧語にする。
- 件名には `【イベント名】` を付け、何のメールかが件名だけで分かるようにする。
- 差し込みに使える値：`{{eventName}}` `{{eventDate}}` `{{venue}}` `{{organizer}}` `{{contactEmail}}` `{{name}}` `{{participantId}}` `{{planName}}` `{{price}}` `{{amount}}` `{{paymentLink}}` `{{receiptName}}`。決済完了メールだけ `{{paidAt}}`（決済日時）・`{{receiptNo}}`（領収書の番号）
- 条件ブロック：
  - `{{#needsPayment}}…{{/needsPayment}}`：決済が必要で未決済のときだけ出す。**決済が有効なら、決済リンク `{{paymentLink}}` をこのブロックの中に入れる**
  - `{{#paid}}…{{/paid}}`：決済済みのとき
  - `{{#free}}…{{/free}}`：無料のプランのとき
  - `{{#receiptRequired}}…{{/receiptRequired}}`：領収書が必要なとき
  - `{{^key}}…{{/key}}`：`key` が偽のとき
- QR メールの本文には、QR の画像を入れる位置に `{{qrImage}}` を必ず書く。
- 決済完了メールには、`{{#receiptRequired}}…{{/receiptRequired}}` で「領収書を添付した」旨を書く（領収書が必要な人にだけ PDF が添付される）。
- 決済が `none` なら、決済に関する文言とブロックを本文から消す。
- 本文は配列を `join('\n')` でつなぐ形にすると、差分が読みやすい。
- 書いたら `node scripts/preview.cjs <フォルダ>` でプランごとの文面を出し、ユーザーに見せる。

### スプレッドシートでの編集（「メール文面」シート）

- `mail.autoReply`・`mail.paidMail`・`mail.qrMail` は初期値。セットアップ時に、スプレッドシートの「メール文面」シート（名前は `sheetNames.mailTemplates`）へ書き込む。
- 送るときはシートの件名・本文を使う。セルが空なら Config.gs の値を使う。シートの値は Config.gs より優先されるので、セットアップ後に Config.gs の文面を直しても反映されない（シートを直すか、セルを空にする）。
- 行は隠し列「キー（変更しない）」（`autoReply`・`paidMail`・`qrMail`）で探す。行の並べ替えはよいが、キーと見出しは変えない。
- QR メールの本文から `{{qrImage}}` を消したときは、本文の末尾に QR の画像を入れる。
- メニュー「イベント受付 → メール文面をテスト送信（自分宛て）」で、サンプルの値の文面を実行している人に送れる（件名に `[テスト]` が付く。領収書が有効なら、決済完了メールに見本の領収書の PDF を添付する。見本は Drive に保存しない）。
- シートがないとき（セットアップ済みの古いプロジェクトなど）は、メニュー「列と分類シートを更新」で作る。あれば書いてある文面は変えず、足りない行だけ足す。

## 4. よくある誤り

- `qrSendAt` にタイムゾーンを付け忘れる（`+09:00` を付ける）。
- Stripe の `paymentLinks` のキーを、プランの `id` ではなく名前にしてしまう。
- `fields[].options` と、すでに作ったフォームの選択肢がずれる（setup の後にフォームを手で直したとき）。分類シートは CONFIG の選択肢で作るので、両方を直す。
- 秘密情報（`sk_live_...`・Square のアクセストークン）を CONFIG に書く。ユーザーがセットアップ画面で登録する（スクリプト プロパティに入る）。
- `webApp.url` に `/dev` の URL を書く。`/exec` の URL を書く。
