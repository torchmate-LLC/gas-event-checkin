#!/usr/bin/env node
/**
 * デプロイした Web アプリの状態確認（?page=status）を読む。個人情報は含まない。
 *
 *   node status.cjs <GAS のフォルダ>
 *
 * Config.gs の webApp.url と Keys.gs の KEYS.setup を使う。結果の JSON を出す。
 * 鍵は URL に入るので、出力の URL は表示しない。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = process.argv[2];
if (!dir) {
  console.error('使い方：node status.cjs <GAS のフォルダ>');
  process.exit(2);
}
const ctx = vm.createContext({});
for (const f of ['Config.gs', 'Keys.gs']) {
  vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
}
const url = vm.runInContext('CONFIG.webApp.url', ctx);
const token = vm.runInContext('KEYS.setup', ctx);
if (!url) {
  console.error('Config.gs の webApp.url が空です。');
  process.exit(1);
}
(async () => {
  const res = await fetch(`${url}?page=status&token=${encodeURIComponent(token)}`, { redirect: 'follow' });
  const text = await res.text();
  try {
    console.log(JSON.stringify(JSON.parse(text), null, 2));
  } catch {
    console.error(`JSON ではない応答（HTTP ${res.status}）。権限の承認がまだか、デプロイに失敗している可能性があります。先頭：`);
    console.error(text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300));
    process.exit(1);
  }
})();
