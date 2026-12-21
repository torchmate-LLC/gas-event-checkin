# Google への反映とセットアップ（clasp）

## 目次

1. 前提の確認
2. プロジェクトの作成と push
3. Web アプリのデプロイと URL の書き込み
4. 権限の承認・キーの登録・セットアップ（ユーザーが行う）
5. 状態の確認
6. コードを直したときの更新（URL を変えない）
7. 困ったとき
8. 当日の読み取りアプリ（Cloudflare）

## 1. 前提の確認

```bash
command -v clasp && clasp --version
clasp login --status
```

- clasp がない：`npm install -g @google/clasp` でインストールしてよいかをユーザーに聞き、許可があれば実行する。
- 未ログイン：ユーザーに `! clasp login` を実行してもらう（ブラウザで Google アカウントの承認が要る。Claude は代わりに承認しない）。
- Apps Script API：https://script.google.com/home/usersettings で「Google Apps Script API」をオンにしてもらう。オフだと `clasp create-script`・`push` が `User has not enabled the Apps Script API` で失敗する。
- Cloudflare（読み取りアプリを置く）：`npx wrangler@latest whoami` でログインを確かめる。未ログインなら、ユーザーに `! npx wrangler@latest login` を実行してもらう（ブラウザで Cloudflare の承認が要る。アカウントがなければ無料で作ってもらう）。Wrangler はインストールしなくてよい（npx がその場で使う）。
- clasp のバージョンでコマンドが違う。v3 以降は `create-script`・`open-script`・`create-deployment` / `update-deployment`、v2 は `create`・`open`・`deploy`。`clasp --help` で確かめてから使う。以下は v3 の書き方で、v2 の書き方を括弧に書く。

## 2. プロジェクトの作成と push

```bash
cd <出力先フォルダ>
clasp create-script --type standalone --title "<イベント名> 受付"   # （v2：clasp create …）
clasp push --force                                                  # appsscript.json の上書きを確認されるため --force
```

- `.clasp.json`（scriptId）ができる。`.claspignore` で、`.gs`・`.html`・`appsscript.json` だけを push する。
- push の結果に全ファイル（`Keys.gs`・`SetupPage.html` を含む）が出ているか確かめる。

## 3. Web アプリのデプロイと URL の書き込み

```bash
clasp create-deployment --description "v1"     # （v2：clasp deploy --description "v1"）
clasp list-deployments                         # （v2：clasp deployments）
```

- 出力のデプロイ ID（`AKfy…`）を控える。Web アプリの URL は `https://script.google.com/macros/s/<デプロイ ID>/exec`。
- `@HEAD` のデプロイ（`/dev` 用）は使わない。
- URL とデプロイ ID を Config.gs に書く（QR に入る URL を CONFIG から読むため）。続けて 8 の手順で読み取りアプリを置き、その URL も書いてから、push して同じデプロイを更新する。

```bash
node <スキル>/scripts/config_set.cjs . webApp '{"url":"https://script.google.com/macros/s/<ID>/exec","deploymentId":"<ID>"}'
# ここで 8 の手順（読み取りアプリのビルドと配置）を行う
node <スキル>/scripts/config_set.cjs . scanner '{"url":"https://<名前>.<サブドメイン>.workers.dev"}'
clasp push --force
clasp update-deployment <ID> --description "v1: URL を設定"   # （v2：clasp deploy --deploymentId <ID> --description …）
```

## 4. 権限の承認・キーの登録・セットアップ（ユーザーが行う）

セットアップ画面の URL をユーザーに渡す：`<Web アプリの URL>?page=setup&token=<Keys.gs の KEYS.setup>`

- この URL は鍵を含むので、チャットに貼る以外には共有しないよう伝える。
- ユーザーが行うこと：
  1. URL を開く。権限の承認を求められたら承認する（「このアプリは Google で確認されていません」は「詳細 → （プロジェクト名）に移動」。自分で作ったスクリプトのため）。
     - 承認画面が出ずにエラーになるときは、`clasp open-script`（v2：`clasp open`）でエディタを開き、関数 `authorize` を選んで実行して承認してから、URL を開き直してもらう。
  2. 決済が有効なら、キーを入力して「登録して確かめる」。GAS が実際に API を呼び、使えないキーは登録しない。
  3. 「セットアップを実行」。フォーム・スプレッドシート・各シート・トリガーができ、URL とスタッフのパスコードが出る。
- Claude はキーを受け取らない・入力しない。ユーザーがキーをチャットに貼ってしまったら、そのキーは使わず、ダッシュボードで作り直す（ロールする）よう勧める。

## 5. 状態の確認

```bash
node <スキル>/scripts/status.cjs <出力先フォルダ>
```

- `setupDone`・`secretsReady`・`triggers`・`formUrl`・`spreadsheetUrl`・`counts`・`errors` を確かめる。
- 応答が JSON でないときは、承認がまだか、デプロイが失敗している。
- `errors` には参加者 ID とエラーの内容だけが入る（個人情報は返さない）。

## 6. コードを直したときの更新（URL を変えない）

配った QR に Web アプリの URL が入っている。新しいデプロイは作らず、**同じデプロイ ID を更新**する。

```bash
clasp push --force
clasp update-deployment <CONFIG.webApp.deploymentId> --description "<変更内容>"   # （v2：clasp deploy --deploymentId <ID> …）
```

フォーム・シートの構成を変えたら、メニュー「イベント受付 → 列と分類シートを更新」か、プランなら `updatePlans`（エディタで実行）。

## 7. 困ったとき

- **QR が作られない**：Web アプリの URL が CONFIG に入る前に申込があった。URL を書いて push・デプロイの更新をしてから、メニュー「QR コードを作成（未作成の人）」。
- **メニューが出ない**：スプレッドシートを開き直す。出なければエディタで `reinstallTriggers` を実行。
- **メールが届かない**：status の `mailQuota`（今日送れる残り）を確かめる。迷惑メールのフォルダも見てもらう。
- **読み取りアプリで「パスコードが正しくありません」**：メニュー「読み取りアプリの URL とパスコード」で確かめる。変えるならスクリプト プロパティ `STAFF_PASSCODE` を書き換える（ログイン中の端末は、次の操作でログイン画面に戻る）。
- **読み取りアプリで「受付システムから正しい応答がありませんでした」**：GAS の権限が未承認か、Web アプリのアクセスが「全員」になっていない。`status.cjs` で応答を確かめる。
- **セットアップをやり直したい**：スクリプト プロパティ `SPREADSHEET_ID`・`FORM_ID`・`ITEM_MAP` を消してからセットアップ画面で再実行する（前のフォームとシートは残るので、ユーザーに消してもらう）。

## 8. 当日の読み取りアプリ（Cloudflare）

当日の受付は、React の読み取りアプリ（`assets/scanner/`）で行う。GAS には受付の画面を置かない。GAS の画面は Google の iframe（`sandboxFrame`）の中で動き、その iframe の `allow` に `camera` がないため、`getUserMedia` が許可の表示も出ずに拒否され、カメラの映像で読み取れない（GAS 側では変えられない）。そこでアプリを GAS の外（Cloudflare）に置く。

QR の中身は今までどおり `<webApp.url>?pid=<参加者 ID>`。アプリはここから参加者 ID を取り出す。参加者が自分のスマホで QR を読むと、GAS が「受付でご提示ください」と案内するページを出す（受付はしない）。アプリは `doPost`（`?api=verify|checkin|search|stats|resend`）を呼ぶ。パスコードはアプリに入れない（スタッフが入力し、端末に覚える）。

画面：ログイン（パスコード）→ QR スキャン（受付状況の件数・受付結果のオーバーレイ）／参加者検索（氏名・参加者 ID）→ 参加者詳細（参加受付、未決済なら決済リンクの QR・決済リンクの再送メール・「決済を確認して受付」）。

```bash
# assets/scanner を <出力先>-scanner/ に複製し、Config.gs の webApp.url とイベント名を渡してビルドする（GAS のフォルダの外）
node <スキル>/scripts/build_scanner.cjs <出力先>

# Cloudflare に静的なページ（Workers の静的アセット）として置く。初回は npx wrangler login。名前は英小文字・数字・ハイフン
# 設定は <出力先>-scanner/wrangler.jsonc（dist を配り、/search などの再読み込みでも index.html を返す）
cd <出力先>-scanner && npx wrangler@latest deploy --name <名前>
```

- Pages は Workers に統合され、`wrangler pages project create` は失敗する。Workers の静的アセットとして置く。
- URL は出力の `https://<名前>.<アカウントのサブドメイン>.workers.dev`。`config_set.cjs` で `scanner.url` に書く（メニュー・セットアップの結果に出る）。
- Web アプリの URL やイベント名を変えたら、もう一度ビルドして同じコマンドで置き直す（URL は変わらない）。
- GAS のコード（`WebApp.gs` など）を直したときは、6 の手順でデプロイを更新する（アプリは API を呼ぶだけなので、作り直しは要らない）。
- 動作の確認：パスコードを間違えると「パスコードが正しくありません」、正しいとスキャン画面になり、上に受付状況の件数が出る。
- 決済リンクの再送メールの文面は「メール文面」シートの「決済リンクの再送」（行がなければセットアップかメニュー「列と分類シートを更新」で足される。なくても初期の文面で送る）。
- アプリを直すとき：`assets/scanner` で `npm install` → `npm test`・`npm run typecheck`。ローカルで動かすなら `.env.local` に `VITE_GAS_URL`・`VITE_EVENT_NAME` を書いて `npm run dev`。
