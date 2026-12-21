/** スプレッドシートのメニュー（インストール型の「開いたとき」トリガー）。 */
function onOpenSpreadsheet() {
  const menu = SpreadsheetApp.getUi()
    .createMenu('イベント受付')
    .addItem('QR コードを送信（未送信の人）', 'menuSendQrEmails')
    .addItem('QR コードを作成（未作成の人）', 'regenerateMissingQr');
  if (paymentEnabled_()) {
    menu.addItem('決済状況を同期', 'menuSyncPayments').addItem('決済完了メールを送信（未送信の人）', 'menuSendPendingPaidMails');
  }
  menu
    .addSeparator()
    .addItem('メール文面をテスト送信（自分宛て）', 'menuSendTestMails')
    .addItem('列と分類シートを更新', 'syncColumns')
    .addItem('読み取りアプリの URL とパスコード', 'showCheckinInfo')
    .addToUi();
}

/** 当日の読み取りアプリの URL と、スタッフのパスコード（アプリのログインで入れる）。 */
function showCheckinInfo() {
  const url = scannerUrl_() || '（未設定）';
  SpreadsheetApp.getUi().alert('読み取りアプリ', `URL：${url}\nスタッフのパスコード：${prop_('STAFF_PASSCODE')}`, SpreadsheetApp.getUi().ButtonSet.OK);
}

function scannerUrl_() {
  return (CONFIG.scanner && CONFIG.scanner.url) || '';
}
