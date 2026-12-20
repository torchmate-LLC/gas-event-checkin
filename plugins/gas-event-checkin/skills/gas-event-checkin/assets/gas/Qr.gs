/**
 * QR コードの作成と Drive への保存。
 *
 * QR の中身は「受付 Web アプリの URL?pid=参加者ID」。受付画面のカメラか、スマホの標準カメラで読む。
 * 受付にはスタッフのパスコードが要るので、参加者が自分で読んでも受付済みにはならない。
 * Web アプリの URL が変わると配った QR が使えなくなるので、再デプロイは「デプロイを管理 → 編集 → 新しいバージョン」で行う。
 */

function qrContent_(participantId) {
  const base = requireWebAppUrl_();
  return `${base}${base.indexOf('?') >= 0 ? '&' : '?'}pid=${encodeURIComponent(participantId)}`;
}

/** 文字列から QR の GIF 画像（Blob）を作る。 */
function createQrBlob_(text, fileName) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const dataUrl = qr.createDataURL(CONFIG.qr.cellSize || 8, CONFIG.qr.margin == null ? 4 : CONFIG.qr.margin);
  const bytes = Utilities.base64Decode(dataUrl.split(',')[1]);
  return Utilities.newBlob(bytes, 'image/gif', `${fileName}.gif`);
}

/** 受付画面に出す決済リンクの QR（data URL）。 */
function qrDataUrl_(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createDataURL(6, 4);
}

function qrRootFolder_() {
  const id = CONFIG.drive.qrRootFolderId || prop_('QR_ROOT_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  const folder = DriveApp.createFolder(safeName_(CONFIG.drive.qrRootFolderName || `${CONFIG.event.name} QRコード`));
  setProp_('QR_ROOT_FOLDER_ID', folder.getId());
  return folder;
}

function getOrCreateFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function pathVars_(rec) {
  return {
    participantId: rec.participantId,
    name: rec.name,
    planName: rec.plan,
    eventName: CONFIG.event.name,
  };
}

/** pathTemplate に従ってフォルダをたどり（なければ作り）、保存先のフォルダを返す。領収書の PDF も同じフォルダに保存する。 */
function qrFolderFor_(rec) {
  let folder = qrRootFolder_();
  fillPath_(CONFIG.drive.pathTemplate, pathVars_(rec))
    .split('/')
    .map((s) => s.trim())
    .filter(String)
    .forEach((seg) => (folder = getOrCreateFolder_(folder, safeName_(seg, 100))));
  return folder;
}

/** 参加者の QR を作り、行に Drive の URL を書く。前の QR があればゴミ箱に移す。 */
function createQrForRecord_(ctx, row, rec) {
  const fileName = safeName_(fillPath_(CONFIG.qr.fileNameTemplate || '{participantId}', pathVars_(rec)), 100);
  const blob = createQrBlob_(qrContent_(rec.participantId), fileName);
  const file = qrFolderFor_(rec).createFile(blob);
  const oldId = driveFileIdFromUrl_(rec.qrUrl);
  if (oldId) {
    try {
      DriveApp.getFileById(oldId).setTrashed(true);
    } catch (err) {
      console.warn(`[QR] ${rec.participantId}: 前の QR を削除できませんでした（${err.message}）`);
    }
  }
  updateRecord_(ctx, row, { qrUrl: file.getUrl() });
  return file;
}

/** QR がまだない参加者の QR を作る（Web アプリの URL を後から設定したときなど）。メニューから呼ぶ。 */
function regenerateMissingQr() {
  const ctx = getSheetContext_();
  const started = Date.now();
  let done = 0;
  let left = 0;
  readAllRecords_(ctx).forEach((rec) => {
    if (driveFileIdFromUrl_(rec.qrUrl) || rec.status === STATUS.CANCELLED) return;
    if (Date.now() - started > 4.5 * 60 * 1000) {
      left++;
      return;
    }
    try {
      createQrForRecord_(ctx, rec._row, rec);
      done++;
    } catch (err) {
      updateRecord_(ctx, rec._row, { error: `QR：${err.message}` });
      console.error(`[QR] ${rec.participantId}: ${err.message}`);
    }
  });
  ctx.ss.toast(`QR コードを ${done} 件作成しました。${left ? `残り ${left} 件はもう一度実行してください。` : ''}`);
}
