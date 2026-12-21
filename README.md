# gas-event-checkin

Google フォーム・スプレッドシート・Google Apps Script（GAS）で、イベントの参加申込から当日の QR コード受付までを作る Claude Code プラグインです。

## できること

- Google フォームとスプレッドシートを作り、申込を受け付けられる状態にする
  - 「フォーム回答」シートと、参加者 ID・参加者ステータス（未参加／参加済／キャンセル）・決済ステータス（未決済／決済済）を持つ「参加者一覧」
  - プラン別・領収書が必要な参加者・項目の選択肢別の分類シート
- 申込時に参加者 ID から QR コードを作り、Google Drive の指定のフォルダ・構成に保存する
- フォーム送信時の自動返信メール（決済が有効なら、プランに応じた決済リンク入り）と、当日前の QR コードの一斉送信
- 各メール（自動返信・決済完了メール・QR メール）の件名と本文は、スプレッドシートの「メール文面」シートで編集できる。メニューから自分宛てにテスト送信して確かめられる
- Stripe・Square の決済リンクと Webhook で、決済ステータスを自動で更新する
- 決済が済んだら決済完了メールを自動で送る（1 人 1 回）。領収書が必要な参加者には領収書の PDF を作って添付する。現金など決済サービスを通さない支払いは、参加者一覧で「決済済」にしてからメニューで送る
- 当日の QR 受付の読み取りアプリ（React。Cloudflare に置き、スマホのブラウザでカメラの映像から QR を読む）。受付状況の件数・参加者の検索ができ、未決済の参加者には決済の QR を出すか決済リンクを再送し、決済を確かめられ次第、受付済みにする

本番の動作（申込・決済・受付）は GAS で動きます。読み取りアプリは Cloudflare に置いた静的なページで、GAS の API を呼ぶだけです（データは持ちません）。Claude は準備のときだけ、clasp・Wrangler・Stripe MCP・Stripe CLI・Square MCP を使います。

## インストール

```text
/plugin marketplace add torchmate-LLC/gas-event-checkin
/plugin install gas-event-checkin@gas-event-checkin
```

インストールすると、スキル `gas-event-checkin` が使えるようになります。「Google フォームで申込を受けて、当日は QR で受付したい」のように頼むと使われます。

## 必要なもの

| もの | 用途 |
|---|---|
| Google アカウント | フォーム・スプレッドシート・Drive・GAS |
| [clasp](https://github.com/google/clasp)（`npm install -g @google/clasp`） | GAS のプロジェクトの作成・反映・デプロイ |
| Apps Script API の有効化（https://script.google.com/home/usersettings） | clasp が使う |
| Node.js 20.19 以上 | 同梱のスクリプト（検証・状態の確認）・読み取りアプリのビルド |
| Cloudflare のアカウント（無料のプランで可）と `npx wrangler login` | 読み取りアプリを置く（Wrangler はインストール不要。npx で使う） |
| Stripe MCP と Stripe CLI（Stripe を使うとき） | 商品・料金・Payment Link の作成、Webhook の登録 |
| Square の公式 MCP（Square を使うとき） | ロケーションの確認、Webhook の登録 |

決済サービスのキーは、デプロイした Web アプリのセットアップ画面に利用者が自分で登録します。Claude はキーを扱いません。

## 制約

- GAS の Web アプリでは Webhook の署名を検証できず、応答が 302 になります。このプラグインでは、Webhook の内容を決済サービスの API に問い合わせ直して確かめます。さらに、定期的な同期と受付時の確認でも決済を確かめます。そのため、決済サービスの管理画面に Webhook の「失敗」が記録されることがあります。
- 1 日に送れるメールの数に上限があります（無料の Gmail で約 100 通、Google Workspace で約 1,500 通）。
- QR コードには Web アプリの URL が入ります。コードを直した後は、同じデプロイを更新してください（新しいデプロイを作ると URL が変わります）。

## 同梱のライブラリ

- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4（MIT License, Copyright (c) 2009 Kazuhiko Arase）：`plugins/gas-event-checkin/skills/gas-event-checkin/assets/gas/QrLib.gs`
