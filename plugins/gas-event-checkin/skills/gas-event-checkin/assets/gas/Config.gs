/**
 * イベントの設定。
 *
 * - スキルは聞き取った内容で、このファイルだけを書き換える（ほかの .gs は原則そのまま使う）。
 * - API キーなどの秘密情報はここに書かない。スクリプト プロパティ（STRIPE_SECRET_KEY・SQUARE_ACCESS_TOKEN）に入れる。
 * - 書き方の詳細は、スキルの references/config.md を参照。
 */
const CONFIG = {
  // Web アプリの URL（…/exec）とデプロイ ID。スキルが clasp deploy の後に書く（秘密情報ではない）。
  // 配った QR に URL が入るので、デプロイし直すときは同じデプロイ ID を更新する。
  webApp: {
    url: '',
    deploymentId: '',
  },

  // 当日の読み取りアプリ（Cloudflare に置く。https://<名前>.<サブドメイン>.workers.dev）の URL。
  // スキルが置いた後に書く。スプレッドシートのメニュー・セットアップの結果に、スタッフ向けに出す。
  scanner: {
    url: '',
  },

  event: {
    name: 'サンプル勉強会 2027',
    dateText: '2027年3月20日（土）13:00〜17:00（受付開始 12:30）',
    venue: 'サンプル会議室（東京都千代田区丸の内1-1-1）',
    organizer: 'サンプル勉強会 実行委員会',
    contactEmail: 'info@example.com',
  },

  // 参加者 ID の接頭辞（英大文字・数字）。ID は「接頭辞-ランダム 8 文字」になる（例：SMP-7KQ2M9XA）。
  idPrefix: 'SMP',

  // プラン。id は英小文字・数字・_ で一意にする。price は円単位の整数（0 は無料）。
  plans: [
    { id: 'general', name: '一般', price: 3000 },
    { id: 'student', name: '学生', price: 1000 },
  ],

  payment: {
    // 'none'（決済なし）| 'stripe' | 'square'
    provider: 'stripe',
    // 決済状況を API に問い合わせて同期する間隔（分）。1・5・10・15・30 のどれか。
    syncIntervalMinutes: 10,
    stripe: {
      // プラン ID → Payment Link。スキルが Stripe MCP で作って書く。
      // 形：{ general: { url: 'https://buy.stripe.com/...', id: 'plink_...' } }（URL の文字列だけでもよい）
      // 空のプランは、setup() で GAS が API から作る。
      paymentLinks: {},
      // 決済完了画面に出す文言
      completionMessage: 'お支払いが完了しました。当日は受付で QR コードをご提示ください。',
    },
    square: {
      environment: 'production', // 'production' | 'sandbox'
      locationId: '',
      apiVersion: '2025-01-23',
    },
  },

  receipt: {
    // true のとき、フォームに「領収書（必要／不要）」と「領収書の宛名」を足す。
    // 決済が有効なら、決済が完了したとき、領収書が「必要」の人に領収書の PDF を作って決済完了メールに添付する
    // （PDF は QR コードと同じ Drive のフォルダに保存する）。
    enabled: true,
    // 領収書の発行者。issuerName が空なら event.organizer
    issuerName: '',
    issuerAddress: '',
    issuerTel: '',
    // 適格請求書発行事業者の登録番号（T + 13 桁）。登録していなければ ''
    registrationNumber: '',
    // 但し書き。{{eventName}} {{planName}} を使える
    purpose: '{{eventName}} 参加費（{{planName}}）として',
    // 金額（税込）に含まれる消費税の税率（%）：10・8・0（0 なら内訳を書かない）
    taxRate: 10,
    // PDF のファイル名。{participantId}・{name}・{planName}・{eventName} を使える（.pdf は自動で付く）
    fileNameTemplate: '領収書_{participantId}',
  },

  // 固定項目（氏名・メールアドレス・プラン・領収書）以外のフォーム項目。
  // type: 'text' | 'paragraph' | 'choice' | 'dropdown' | 'checkbox' | 'date'
  // splitSheet: true にすると、選択肢ごとの参加者シートを作る（choice・dropdown・checkbox のみ）
  fields: [
    { key: 'affiliation', label: '所属', type: 'text', required: false },
    { key: 'party', label: '懇親会', type: 'choice', options: ['参加する', '参加しない'], required: true, splitSheet: true },
  ],

  // 分類シート
  splitSheets: {
    byPlan: true, // プラン別シート（プランが 1 つなら作らない）
    receipt: true, // 領収書が必要な参加者のシート（receipt.enabled のときだけ）
  },

  drive: {
    // QR コードを保存するフォルダの ID。空なら qrRootFolderName の名前でマイドライブ直下に作る。
    qrRootFolderId: '',
    qrRootFolderName: 'サンプル勉強会 2027 QRコード',
    // フォルダ内の構成。{participantId}・{name}・{planName}・{eventName} を使える。'' ならフォルダ直下。
    // 例：'{participantId}'（参加者 ID ごと）、'{name}'（参加者名ごと）、'{planName}'（プランごと）
    pathTemplate: '{participantId}',
    // フォームとスプレッドシートを置くフォルダの ID。空ならマイドライブ直下。
    appFolderId: '',
  },

  qr: {
    fileNameTemplate: '{participantId}', // 拡張子（.gif）は自動で付く
    cellSize: 8,
    margin: 4,
  },

  form: {
    description:
      'サンプル勉強会 2027 の参加申込フォームです。\n' +
      '日時：2027年3月20日（土）13:00〜17:00\n' +
      '会場：サンプル会議室（東京都千代田区丸の内1-1-1）',
    confirmationMessage: 'お申し込みありがとうございます。確認メールをお送りしましたのでご確認ください。',
  },

  // 下の autoReply・paidMail・qrMail の件名・本文は、セットアップ時に「メール文面」シートへ書き込む初期値。
  // セットアップの後は、スプレッドシートの「メール文面」シートで編集する（シートの値が優先。空なら、ここの値を使う）。
  mail: {
    senderName: 'サンプル勉強会 実行委員会',
    replyTo: 'info@example.com',
    // 当日前に QR コードを一斉送信する日時（ISO 8601・JST）。'' なら自動送信せず、メニューから送る。
    qrSendAt: '2027-03-17T10:00:00+09:00',

    // 差し込み：{{eventName}} {{eventDate}} {{venue}} {{organizer}} {{contactEmail}}
    //   {{name}} {{participantId}} {{planName}} {{price}} {{amount}} {{paymentLink}} {{receiptName}}
    //   決済完了メールだけ：{{paidAt}} {{receiptNo}}
    // 条件ブロック：{{#needsPayment}}…{{/needsPayment}}（未決済で決済が必要なとき）
    //   {{#paid}}…{{/paid}} {{#free}}…{{/free}} {{#receiptRequired}}…{{/receiptRequired}}
    //   {{^key}}…{{/key}} は key が偽のときだけ出す
    autoReply: {
      subject: '【サンプル勉強会 2027】お申し込みを受け付けました',
      body: [
        '{{name}} 様',
        '',
        '{{eventName}} にお申し込みいただき、ありがとうございます。',
        '以下の内容で受け付けました。',
        '',
        '参加者 ID：{{participantId}}',
        'プラン：{{planName}}（{{price}}）',
        '日時：{{eventDate}}',
        '会場：{{venue}}',
        '{{#receiptRequired}}領収書の宛名：{{receiptName}}',
        '{{/receiptRequired}}',
        '{{#needsPayment}}■ 参加費のお支払い',
        '下記のリンクからお支払いください。お支払いの完了をもって申込完了となります。',
        '{{paymentLink}}',
        '',
        '{{/needsPayment}}',
        '受付用の QR コードは、開催日の数日前にメールでお送りします。',
        '',
        'ご不明な点は {{contactEmail}} までお問い合わせください。',
        '',
        '{{organizer}}',
      ].join('\n'),
    },

    // 決済が完了したときに送る（決済が有効なときだけ使う）。領収書が必要な人には領収書の PDF を添付する。
    paidMail: {
      subject: '【サンプル勉強会 2027】お支払いが完了しました',
      body: [
        '{{name}} 様',
        '',
        '{{eventName}} の参加費のお支払いを確認しました。ありがとうございます。',
        '',
        '参加者 ID：{{participantId}}',
        'プラン：{{planName}}',
        'お支払い金額：{{amount}}',
        'お支払い日時：{{paidAt}}',
        '',
        '{{#receiptRequired}}領収書（No. {{receiptNo}}・宛名：{{receiptName}} 様）を PDF で添付しました。',
        '',
        '{{/receiptRequired}}',
        '受付用の QR コードは、開催日の数日前にメールでお送りします。',
        '',
        'ご不明な点は {{contactEmail}} までお問い合わせください。',
        '',
        '{{organizer}}',
      ].join('\n'),
    },

    // {{qrImage}} の位置に QR コードの画像が入る（テキストのメールでは添付ファイルの案内になる）
    qrMail: {
      subject: '【サンプル勉強会 2027】受付用 QR コードのご案内',
      body: [
        '{{name}} 様',
        '',
        '{{eventName}} の開催が近づいてまいりました。',
        '当日は、受付でこのメールの QR コードをご提示ください。',
        '',
        '{{qrImage}}',
        '',
        '参加者 ID：{{participantId}}',
        '日時：{{eventDate}}',
        '会場：{{venue}}',
        '',
        '{{#needsPayment}}■ 参加費が未払いです',
        '当日までに下記のリンクからお支払いください（当日、受付でお支払いいただくこともできます）。',
        '{{paymentLink}}',
        '',
        '{{/needsPayment}}',
        'ご不明な点は {{contactEmail}} までお問い合わせください。',
        '',
        '{{organizer}}',
      ].join('\n'),
    },
  },

  sheetNames: {
    raw: 'フォーム回答',
    participants: '参加者一覧',
    // メールの件名・本文を編集するシート。セットアップ時に下の mail.* の文面を初期値として書き込む
    mailTemplates: 'メール文面',
  },
};
