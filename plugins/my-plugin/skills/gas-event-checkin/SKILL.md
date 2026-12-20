---
name: gas-event-checkin
description: Google フォーム・スプレッドシート・Google Apps Script（GAS）で、イベントの参加申込から当日の QR コード受付までを実際に動く状態まで作る。フォームとスプレッドシート（参加者一覧・プラン別などの分類シート）の作成、参加者 ID・ステータスの管理、Drive への QR の保存、自動返信と QR の事前送信のメール、Stripe・Square の決済リンクと Webhook による決済ステータスの更新、当日の QR 受付の Web アプリ（未決済ならその場で決済の QR を出す）までを行う。clasp で GAS を反映し、Stripe MCP・Stripe CLI・Square MCP で決済サービスの準備をする。「Google フォームで申込を受けて QR で受付したい」「GAS でイベント受付」「スプレッドシートで参加者管理して当日 QR で受付」「Stripe の決済リンク付きの申込フォーム」などの依頼で使う。決済やプランの有無にかかわらず、Google Workspace でイベントの申込・受付を作る依頼なら使う。
---

# GAS でイベントの申込〜QR 受付を作る

Google フォームで申込を受け、スプレッドシートで参加者を管理し、当日は QR コードで受付する仕組みを、**申込を受け付けられる状態まで**作る。

このスキルのフォルダは `${CLAUDE_SKILL_DIR}`。references の中の `<スキル>` は、このパスに読み替える（スクリプト・テンプレート・参照資料はすべてこの下にある）。

## 出力の言語（必ず守る）

このスキルの作業中の出力は、すべて日本語で書く。ユーザーへの返答・質問（`AskUserQuestion` を含む）・途中経過・完了の報告・コードコメント・メールの文面が対象。識別子・コマンド・ファイル名・外部サービスの固有名詞は英語のままでよい。会話の要約の後も、ツールの結果が英語でも、日本語で書き続ける。

## 全体像

| 担当 | 内容 |
|---|---|
| GAS（本番の動作。同梱のテンプレート `assets/gas/`） | 申込時：参加者 ID の発行、参加者一覧への追加、決済リンクの用意、QR の作成と Drive への保存、自動返信メール。Webhook・定期同期・受付時：決済の確認と「決済済」への更新。当日：受付の Web アプリ。QR の一斉送信 |
| Claude（準備） | 聞き取り → `Config.gs` とメール文面の作成 → clasp でプロジェクトの作成・push・デプロイ → Stripe MCP で Payment Link・Stripe CLI で Webhook／Square MCP でロケーション・Webhook → 状態の確認 |
| ユーザー（1 回だけ） | `clasp login`、Apps Script API の有効化、セットアップ画面での権限の承認・決済のキーの登録・セットアップの実行、テストの申込と決済 |

MCP は Claude が会話で動いている間しか使えない。申込や決済を待ち受ける処理はすべて GAS が行う。

できあがるもの：

- **フォーム**：氏名・メールアドレス・プラン（2 つ以上のとき）・追加の項目・領収書（必要なら次のページで宛名）
- **スプレッドシート**：「フォーム回答」（フォームの回答そのまま）、「参加者一覧」（参加者 ID・参加者ステータス〔未参加／参加済／キャンセル〕・決済ステータス〔未決済／決済済／無料プランは対象外〕ほか）、分類シート（プラン別・領収書が必要な参加者・項目の選択肢別。FILTER 関数で参加者一覧を表示する）、メニュー「イベント受付」
- **Drive**：指定のフォルダ・構成で、参加者 ID から作った QR（GIF）
- **Web アプリ**：受付画面（スタッフのパスコードが必要）・セットアップ画面・状態確認（JSON）・Webhook の受け口

## 必ず守ること

- **秘密情報を扱わない**：Stripe・Square のキーは、ユーザーにセットアップ画面で登録してもらう。Claude はキーを受け取らない・入力しない・作らない。チャットに貼られたら使わず、作り直す（ロールする）よう勧める。`Keys.gs` の鍵や `whsec_…` などを報告に書かない。
- **外部に作る前に確認をとる**：Stripe・Square の商品・料金・Payment Link・Webhook、本番のアカウントでの操作、グローバルなインストール（`npm install -g @google/clasp`）は、作るもの・対象（テスト／本番）を示してユーザーの了承を得てから行う。まとめて 1 回の確認でよい。
- **承認は代わりに行わない**：Google・Stripe・Square の OAuth の同意画面や、権限の承認は、ユーザーに操作してもらう。
- **テストの申込・決済は、ユーザーに行ってもらう**（実際にメールが送られるため）。Claude がフォームを送信するのは、ユーザーが明示的に頼んだときだけ。
- **Web アプリの URL を変えない**：配った QR に URL が入る。コードを直した後は、同じデプロイ ID を更新する（`references/deploy.md` 6）。
- **個人情報をログ・報告に出さない**：状態の確認は `scripts/status.cjs`（件数と参加者 ID だけを返す）で行う。

## 手順

### 1. 聞き取り

ユーザーの依頼から分かることは聞き直さない。足りないことだけを聞く。選択肢で答えられるものは `AskUserQuestion`（1 回に 4 問まで）、自由記述のものは文章で聞く。

1. **イベントの情報**：イベント名・日時・会場・主催者名・問い合わせ先のメールアドレス
2. **プラン**：名前と金額（円）。1 つでもよい。無料のプランは決済の対象外になる
3. **決済**：なし／Stripe／Square。決済ありなら、まずテストで作るか、本番で作るか（テストを勧める）
4. **領収書**：要るか（要るなら、フォームに「領収書（必要／不要）」と宛名の項目が入る）
5. **追加の項目**：所属・懇親会の出欠など。それぞれ必須か、選択肢があるか。**選択肢で参加者を分けたいか**（分けるなら分類シートを作る）
6. **QR の保存先フォルダ**（必ず聞く）：既存の Drive のフォルダ（URL か ID）か、新しく作るフォルダの名前
7. **フォルダ内の構成**（必ず聞く）：`/参加者ID`（参加者ごとのフォルダ）・`/参加者名`・指定のパス（例：`/QR/プラン名`）・フォルダの直下 のどれか
8. **QR の一斉送信**：送る日時（決めていなければ、メニューから手で送る）
9. **メールの送信者名と返信先**（送信元のアドレスは、GAS を実行する Google アカウントになる）
10. **出力先のフォルダ**（手元）：既定は作業ディレクトリの `./<イベント名の英字のスラッグ>-gas/`

参加者 ID の接頭辞（`idPrefix`）は、イベント名から英大文字 2〜4 文字で作って、確認の時に示す。

### 2. プロジェクトを作る

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/init_project.sh <出力先>
```

テンプレートをコピーし、ランダムな鍵（`Keys.gs`）・`.gitignore`（`Keys.gs` を除く）・`.claspignore` を作る。続けて、`references/config.md` に従って `<出力先>/Config.gs` の `CONFIG` を書く。

- メールの文面（自動返信・QR メール）は、イベントの性格と主催者の立場に合わせて書く。決済が有効なら、自動返信に決済リンク（`{{#needsPayment}}…{{paymentLink}}…{{/needsPayment}}`）を必ず入れる。QR メールには `{{qrImage}}` を入れる。
- `webApp`・`paymentLinks`（MCP で作る場合）・Square の `locationId` は、後の手順で書くので空のままでよい。

### 3. 手元で確かめて、ユーザーに見せる

```bash
node ${CLAUDE_SKILL_DIR}/scripts/preview.cjs <出力先>
```

構文・CONFIG の誤り・フォームの項目・参加者一覧の列・分類シート・QR の保存先・メールの文面（プラン・決済の状態・領収書ごと）が出る。誤りがあれば直す。フォームの項目・シートの構成・メールの文面の例 1〜2 件をユーザーに見せ、直すところがないか確かめてから進む。

### 4. Google に反映する（clasp）

`references/deploy.md` の 1〜3 に従う。

1. clasp の有無・ログイン・Apps Script API を確かめる（足りなければユーザーに頼む）
2. `clasp create-script` → `clasp push --force` → `clasp create-deployment` で、Web アプリの URL とデプロイ ID を得る
3. 決済が有効なら、ここで 5. を行う（Payment Link とロケーションを Config.gs に書くため）
4. `config_set.cjs` で `webApp` を書き → `clasp push --force` → `clasp update-deployment <ID>`

### 5. 決済サービスの準備（決済が有効なとき）

`references/payments.md` に従う。作る前に、作るもの（商品・料金・Payment Link・Webhook の URL とイベント）とテスト／本番を示して確認をとる。

- **Stripe**：MCP と CLI が同じアカウントか確かめる → MCP で商品・料金・Payment Link を作る → `config_set.cjs` で `paymentLinks` を書く → CLI（`stripe post /webhook_endpoints`）で Webhook を登録する
- **Square**：公式 MCP が接続されているか確かめる（なければ手順を案内する）→ ロケーションを選んでもらい `locationId` を書く → MCP で Webhook のサブスクリプションを作る

Webhook の URL は `<webApp.url>?provider=<stripe|square>&key=<KEYS.webhook>`。鍵を含むので、報告では URL の鍵の部分を伏せる。

### 6. ユーザーにセットアップしてもらう

セットアップ画面の URL（`<webApp.url>?page=setup&token=<KEYS.setup>`）をユーザーに渡し、次を頼む（`references/deploy.md` 4）。

1. 開いて、Google の権限を承認する（承認画面が出ないときは、エディタで `authorize` を実行する）
2. 決済が有効なら、キーを登録する（GAS が API を呼んで確かめる。要る権限は画面に出る）
3. 「セットアップを実行」を押す

終わったと言われたら `node ${CLAUDE_SKILL_DIR}/scripts/status.cjs <出力先>` を実行し、`setupDone: true`・`secretsReady: true`・トリガー（`onFormSubmit`・`onOpenSpreadsheet`、決済ありなら `syncPayments`、送信日時ありなら `sendQrEmails`）がそろっているかを確かめる。

### 7. テストする

ユーザーに、フォームの回答用 URL（status の `formUrl`）からテストで申し込んでもらう。決済ありなら、自動返信の決済リンクからテストの決済をしてもらう（Stripe のテストカード `4242 4242 4242 4242`）。その後、status で次を確かめる。

- `counts.participants` が増え、`counts.withoutQr` が 0、`counts.withError` が 0
- 決済ありなら、`counts.paid` が増えている（Webhook で数秒。届かなくても同期の間隔のうちに）
- `errors` があれば、内容から原因を直す（`references/deploy.md` 7）

当日の受付は、ユーザーにスマホのカメラで QR を読んでもらい、パスコード → 「受付しました」、2 回目は「受付済み」になるか確かめてもらう。未決済の人の QR で決済の QR が出て、決済後に「決済を確認して受付」で受付済みになることも確かめてもらう。最後に、テストの行を参加者一覧とフォームの回答から消してもらう。

### 8. 報告する

次をまとめて伝える。

- フォームの回答用 URL・スプレッドシートの URL・QR の保存先（status から）。受付画面の URL とスタッフのパスコードは、スプレッドシートのメニュー「イベント受付 → 受付画面の URL とパスコード」で見られること
- 作ったもの（決済サービスに作ったもの・Webhook を含む）と、テスト／本番のどちらか
- ユーザーが残りでやること（本番への切り替え、QR の一斉送信の日時の確認など）
- 制約：GAS の Webhook は署名を検証できず 302 を返すので、決済サービス側で「失敗」と記録されることがある（定期同期で補っている）。1 日のメールの上限（無料の Gmail で約 100 通、Workspace で約 1,500 通）。Web アプリの URL は変えないこと
- 出力先が git の管理下なら、`Keys.gs` をコミットしないこと（`.gitignore` に入っている）

## 後からの変更

- **プランの追加・金額の変更**：Config.gs を直す →（Stripe なら MCP で Payment Link を作って `paymentLinks` を書く）→ push・デプロイの更新 → エディタで `updatePlans` を実行してもらう
- **フォームの項目の追加**：フォームを手で直すと ITEM_MAP の対応が切れるので、追加の項目は `fields` に足してから、フォームにも同じ項目を足し、ITEM_MAP を更新する必要がある。手間がかかるので、申込の受付前に項目を決めきるよう勧める
- **コードの修正**：push → 同じデプロイ ID を更新

## 参照

- `references/config.md`：CONFIG の書き方・メール文面の書き方・よくある誤り
- `references/deploy.md`：clasp での反映・デプロイ・セットアップ画面・状態確認・困ったとき
- `references/payments.md`：Stripe（MCP・CLI）・Square（MCP）の準備・Webhook の制約・本番への切り替え
- `scripts/init_project.sh`：テンプレートのコピーと鍵の作成
- `scripts/preview.cjs`：手元での検証とメール文面の確認
- `scripts/config_set.cjs`：Config.gs の値を 1 つ書き換える
- `scripts/status.cjs`：デプロイした Web アプリの状態（個人情報なし）
