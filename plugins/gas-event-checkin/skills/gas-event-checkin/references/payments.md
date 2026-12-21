# 決済（Stripe・Square）

## 目次

1. 役割の分担と、GAS の制約
2. Stripe：MCP で Payment Link、CLI で Webhook
3. Square：公式 MCP でロケーションと Webhook
4. テストと本番の切り替え
5. 当日の未決済の受付
6. 対応していないこと

## 1. 役割の分担と、GAS の制約

| 誰が | いつ | 何を |
|---|---|---|
| Claude（MCP・CLI） | 準備のとき 1 回 | Stripe の商品・料金・Payment Link の作成、Webhook の登録。Square のロケーションの確認、Webhook の登録 |
| GAS | 申込のたび | 決済リンクの用意（Stripe：Payment Link + `client_reference_id`、Square：参加者ごとに API で作成） |
| GAS | Webhook・定期同期・受付時 | 決済を API で確かめ、参加者一覧を「決済済」にする |
| ユーザー | 準備のとき 1 回 | GAS が使うキーを、セットアップ画面で登録する |

MCP は Claude が会話で動いている間しか使えないので、申込や決済を待つ処理は GAS が行う。

GAS で Webhook を受けるときの制約（ユーザーにも伝える）：

- **署名を検証できない**：`doPost` はリクエストヘッダーを読めない。→ 本文は信用せず、イベント ID・Payment ID で API に問い合わせ直してから更新する。URL の `key`（`KEYS.webhook`）が違うリクエストは無視する。
- **応答が 302 になる**：GAS の Web アプリは処理の後にリダイレクトを返す。決済サービスは 2xx 以外を「失敗」と記録し、再送する。失敗が続くとエンドポイントを無効にしたり、警告のメールを送ったりすることがある。→ 処理は 1 回目で終わっている（再送されても結果は同じ）。さらに定期同期（`syncPayments`）と受付時の確認でも API に問い合わせるので、Webhook が止まっても決済ステータスは更新される。

決済済みにするときは、申込時の金額（参加者一覧の「金額」）と通貨（JPY）が一致するかを確かめる。一致しないときは更新せず、「エラー」列に書く。

## 2. Stripe：MCP で Payment Link、CLI で Webhook

### 2.1 接続の確認

- Stripe MCP（`mcp__plugin_stripe_stripe__*` など）：未認証なら、認証のツール（`…__authenticate`）を呼び、ユーザーにブラウザで承認してもらう。
- Stripe CLI：`stripe --version`。Webhook の登録に使う。未ログインならユーザーに `! stripe login` を実行してもらう。
- **MCP と CLI が同じアカウントか確かめる**：MCP のアカウント情報のツールと `stripe get /account` の `id`（`acct_…`）を比べる。違えば止めて、ユーザーに確かめる。
- テストで作るか本番で作るかをユーザーに確かめる（4. を参照）。まずはテストを勧める。

### 2.2 商品・料金・Payment Link（MCP）

金額のあるプランごとに、MCP のツールで作る（ツール名と引数は、接続後のツール一覧で確かめる）。

1. 商品：名前 `<イベント名>（<プラン名>）`
2. 料金：`unit_amount` = プランの金額、`currency` = `jpy`、上の商品
3. Payment Link：上の料金、数量 1（数量の変更は許可しない）

- 作る前に、作るもの（プラン・金額・テスト／本番）をユーザーに示して確認をとる。本番のアカウントに作るときは必ず確認する。
- 返ってきた Payment Link の `url` と `id`（`plink_…`）を Config.gs に書く。

```bash
node <スキル>/scripts/config_set.cjs <出力先> paymentLinks '{"general":{"url":"https://buy.stripe.com/…","id":"plink_…"}}'
```

- MCP に Payment Link のツールがないとき：CLI で作る（`stripe post /products`・`stripe post /prices`・`stripe post /payment_links`）。CLI も使えなければ、`paymentLinks` を空のままにし、GAS の setup にキー（書き込みの権限つき）で作らせる。
- 決済完了画面の文言（`after_completion`）は、MCP で指定できなければ既定のままでよい。

### 2.3 Webhook（CLI）

Stripe MCP には Webhook を登録するツールがないので、CLI で登録する。登録の前に、URL とイベントをユーザーに示して確認をとる。

```bash
stripe post /webhook_endpoints \
  -d "url=<Web アプリの URL>?provider=stripe&key=<KEYS.webhook>" \
  -d "enabled_events[]=checkout.session.completed" \
  -d "enabled_events[]=checkout.session.async_payment_succeeded" \
  -d "description=<イベント名> 受付（GAS）"
# 本番は --live を付ける（CLI の本番のキーに権限がなければ、ダッシュボードで登録する手順を案内する）
```

- 出力の `secret`（`whsec_…`）は使わない（GAS では署名を検証できないため）。表示もしない。
- 同じ URL のエンドポイントがすでにあれば作らない（`stripe get /webhook_endpoints -d limit=100` で確かめる）。

### 2.4 GAS が使うキー（ユーザー）

セットアップ画面で、ユーザーに制限付きキー（`rk_test_…` / `rk_live_…`）を登録してもらう。要る権限：

- 読み取り：Checkout Sessions・Events・Payment Links
- 書き込み：Payment Link を GAS に作らせるときだけ、Products・Prices・Payment Links

Claude はキーを作らない・受け取らない。制限付きキーはダッシュボード（開発者 → API キー → 制限付きキーを作成）で作ってもらう。

## 3. Square：公式 MCP でロケーションと Webhook

### 3.1 接続の確認

- Square の公式 MCP サーバーのツールがあるか確かめる。なければ、接続の手順を案内する（例：`claude mcp add --transport sse square https://mcp.squareup.com/sse`。最新の URL・方法は Square の開発者向けドキュメントで確かめる）。接続後、Claude Code の再起動が要ることがある。
- 公式のリモート MCP は本番のアカウントにつながる。sandbox で試すときは、Square のローカルの MCP サーバーを sandbox の設定で動かす方法をユーザーに案内するか、sandbox の準備はダッシュボードで行ってもらう。
- ツールの名前・引数は、接続後のツール一覧で確かめる（汎用の API 呼び出しのツールで、サービス名とメソッドを指定する形のことが多い）。

### 3.2 ロケーション

- Locations API の一覧（ListLocations）で、通貨が JPY のロケーションを取り、ユーザーにどれを使うか確かめる。
- `node <スキル>/scripts/config_set.cjs <出力先> locationId '"L…"'` で Config.gs に書く。`environment` も合わせる。

### 3.3 Webhook

登録の前に、URL とイベントをユーザーに示して確認をとる。Webhook Subscriptions API の作成（CreateWebhookSubscription）を呼ぶ。

- `notification_url`：`<Web アプリの URL>?provider=square&key=<KEYS.webhook>`
- `event_types`：`["payment.updated"]`
- `api_version`：Config.gs の `payment.square.apiVersion`
- `name`：`<イベント名> 受付（GAS）`
- 応答の署名キーは使わない・表示しない。
- 同じ URL のサブスクリプションがすでにあれば作らない（一覧で確かめる）。

### 3.4 GAS が使うトークン（ユーザー）

セットアップ画面で、ユーザーにアクセストークンを登録してもらう。要る権限：ORDERS_READ・ORDERS_WRITE・PAYMENTS_READ・PAYMENTS_WRITE。sandbox と本番でトークンが違う。

`apiVersion` は、作るときに Square のドキュメントで最新のバージョンを確かめて書く。

## 4. テストと本番の切り替え

- **テスト**：Stripe のテストモード（MCP・CLI・キーをすべてテスト）／Square の sandbox で準備し、申込から受付までを通して確かめる。
- **本番に切り替える**：
  1. 本番で Payment Link を作り直し、Config.gs の `paymentLinks` を書き換える（Square は `environment: 'production'` と本番のロケーション）
  2. push してデプロイを更新する
  3. 本番で Webhook を登録する
  4. ユーザーに、セットアップ画面で本番のキーを登録し直してもらう
  5. スクリプト プロパティの `STRIPE_LINK_IDS_*`・`STRIPE_LINK_URL_*`・`STRIPE_LINK_PRICE_*`・`STRIPE_LINK_FOR_URL_*` をユーザーに消してもらう（テストの Payment Link を同期の対象から外すため）
  6. テストの申込の行を、参加者一覧とフォームの回答から消してもらう
- テストの Webhook は無効にするか消す（決済サービスのダッシュボード、または CLI・MCP。消す前に確認をとる）。

## 5. 当日の未決済の受付

1. スタッフが読み取りアプリで参加者の QR を読むと、GAS に受付を送る。
2. 未決済なら、GAS はまず決済サービスの API に問い合わせる（Webhook が届いていないだけのことがあるため）。
3. それでも未決済なら、アプリが参加者詳細を開く。スタッフは決済リンクの QR を出す（参加者が自分のスマホで読んで決済する）か、決済リンクのメールを再送する。
4. 決済が終わったら、スタッフは「決済を確認して受付」を押す。API で決済を確かめられた時点で、決済済み → 受付済みにする。

決済済みになると（Webhook・定期同期・受付時の確認のどれでも）、決済完了メールを送る。領収書が「必要」の人には、領収書の PDF を作って QR と同じ Drive のフォルダに保存し、メールに添付する。送信は 1 人 1 回（「決済完了メール送信日時」の列で管理）。送れなかったときは「エラー」列に理由が入り、メニューから送り直せる。

## 6. 対応していないこと

ユーザーが求めたら、別に作る必要があると伝える。

- 返金・キャンセル時の自動返金（ダッシュボードで返金し、参加者一覧のステータスを手で「キャンセル」にする）
- 定員の管理
- 申込後のプランの変更（金額・プランを手で直し、決済リンクを作り直す必要がある）
- 現金など、決済サービスを通さない支払いの自動の記録（参加者一覧で手で「決済済」にし、メニュー「決済完了メールを送信（未送信の人）」で決済完了メールと領収書を送る）
