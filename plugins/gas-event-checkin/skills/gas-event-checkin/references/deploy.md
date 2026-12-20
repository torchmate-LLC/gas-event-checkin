# Google への反映とセットアップ（clasp）

## 目次

1. 前提の確認
2. プロジェクトの作成と push
3. Web アプリのデプロイと URL の書き込み
4. 権限の承認・キーの登録・セットアップ（ユーザーが行う）
5. 状態の確認
6. コードを直したときの更新（URL を変えない）
7. 困ったとき

## 1. 前提の確認

```bash
command -v clasp && clasp --version
clasp login --status
```

- clasp がない：`npm install -g @google/clasp` でインストールしてよいかをユーザーに聞き、許可があれば実行する。
- 未ログイン：ユーザーに `! clasp login` を実行してもらう（ブラウザで Google アカウントの承認が要る。Claude は代わりに承認しない）。
- Apps Script API：https://script.google.com/home/usersettings で「Google Apps Script API」をオンにしてもらう。オフだと `clasp create-script`・`push` が `User has not enabled the Apps Script API` で失敗する。
- clasp のバージョンでコマンドが違う。v3 以降は `create-script`・`open-script`・`create-deployment` / `update-deployment`、v2 は `create`・`open`・`deploy`。`clasp --help` で確かめてから使う。以下は v3 の書き方で、v2 の書き方を括弧に書く。

## 2. プロジェクトの作成と push

```bash
cd <出力先フォルダ>
clasp create-script --type standalone --title "<イベント名> 受付"   # （v2：clasp create …）
clasp push --force                                                  # appsscript.json の上書きを確認されるため --force
```

- `.clasp.json`（scriptId）ができる。`.claspignore` で、`.gs`・`.html`・`appsscript.json` だけを push する。
- push の結果に全ファイル（`Keys.gs`・`Setup.html`・`Checkin.html` を含む）が出ているか確かめる。

## 3. Web アプリのデプロイと URL の書き込み

```bash
clasp create-deployment --description "v1"     # （v2：clasp deploy --description "v1"）
clasp list-deployments                         # （v2：clasp deployments）
```

- 出力のデプロイ ID（`AKfy…`）を控える。Web アプリの URL は `https://script.google.com/macros/s/<デプロイ ID>/exec`。
- `@HEAD` のデプロイ（`/dev` 用）は使わない。
- URL とデプロイ ID を Config.gs に書き、push して同じデプロイを更新する（QR に入る URL を CONFIG から読むため）。

```bash
node <スキル>/scripts/config_set.cjs . webApp '{"url":"https://script.google.com/macros/s/<ID>/exec","deploymentId":"<ID>"}'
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
- **受付画面で「パスコードが正しくありません」**：メニュー「受付画面の URL とパスコード」で確かめる。変えるならスクリプト プロパティ `STAFF_PASSCODE` を書き換える。
- **セットアップをやり直したい**：スクリプト プロパティ `SPREADSHEET_ID`・`FORM_ID`・`ITEM_MAP` を消してからセットアップ画面で再実行する（前のフォームとシートは残るので、ユーザーに消してもらう）。
