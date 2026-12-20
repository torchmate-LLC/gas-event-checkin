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
    // true のとき、フォームに「領収書（必要／不要）」と「領収書の宛名」を足す
    enabled: true,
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

  mail: {
    senderName: 'サンプル勉強会 実行委員会',
    replyTo: 'info@example.com',
    // 当日前に QR コードを一斉送信する日時（ISO 8601・JST）。'' なら自動送信せず、メニューから送る。
    qrSendAt: '2027-03-17T10:00:00+09:00',

    // 差し込み：{{eventName}} {{eventDate}} {{venue}} {{organizer}} {{contactEmail}}
    //   {{name}} {{participantId}} {{planName}} {{price}} {{paymentLink}} {{receiptName}}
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
  },
};
