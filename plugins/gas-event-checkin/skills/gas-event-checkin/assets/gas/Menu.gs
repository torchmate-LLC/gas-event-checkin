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
    .addItem('受付画面の URL とパスコード', 'showCheckinInfo')
    .addToUi();
}

function showCheckinInfo() {
  const url = webAppUrl_() || '（未設定）';
  SpreadsheetApp.getUi().alert('受付画面', `URL：${url}\nスタッフのパスコード：${prop_('STAFF_PASSCODE')}`, SpreadsheetApp.getUi().ButtonSet.OK);
}
