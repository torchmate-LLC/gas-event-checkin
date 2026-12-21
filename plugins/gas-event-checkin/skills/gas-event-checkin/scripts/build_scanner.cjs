#!/usr/bin/env node
/**
 * 当日の読み取りアプリ（React。カメラの映像で QR を読む）を、イベント用にビルドする。
 *
 *   node build_scanner.cjs <GAS のフォルダ> [出力フォルダ（既定：<GAS のフォルダ>/../<GAS のフォルダ名>-scanner）]
 *
 * GAS の画面は iframe の中で動き、その iframe ではカメラの映像を使えない（許可の表示も出ずに拒否される）。
 * そこで assets/scanner（React のアプリ）を出力フォルダに複製し、Config.gs の webApp.url とイベント名を
 * 環境変数（VITE_GAS_URL・VITE_EVENT_NAME）で渡してビルドする。できたもの（出力フォルダ/dist）を Cloudflare に置く。
 * アプリは GAS の doPost（?api=…）を呼ぶ。パスコードはアプリに含めない（スタッフが入力する）。
 *
 * 出力フォルダを GAS のフォルダの中にしないこと（clasp push で GAS に上がってしまう）。
 * 出力フォルダの src などは、ビルドのたびにテンプレートで上書きする（node_modules は残して使い回す）。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const dir = process.argv[2];
if (!dir) {
  console.error('使い方：node build_scanner.cjs <GAS のフォルダ> [出力フォルダ]');
  process.exit(2);
}
const gasDir = path.resolve(dir);
const outDir = path.resolve(process.argv[3] || path.join(path.dirname(gasDir), `${path.basename(gasDir)}-scanner`));
if (outDir === gasDir || outDir.startsWith(gasDir + path.sep)) {
  console.error('出力フォルダを GAS のフォルダの中にはできません（clasp push で GAS に上がってしまうため）。');
  process.exit(1);
}

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(gasDir, 'Config.gs'), 'utf8'), ctx, { filename: 'Config.gs' });
const url = vm.runInContext('CONFIG.webApp.url', ctx);
const name = vm.runInContext('CONFIG.event.name', ctx);
if (!/^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(url || '')) {
  console.error('Config.gs の webApp.url が Web アプリの URL（https://script.google.com/macros/s/…/exec）になっていません。');
  process.exit(1);
}

// テンプレートを複製する（node_modules・dist・ローカルの .env は持ち込まない）
const tplDir = path.join(__dirname, '..', 'assets', 'scanner');
const SKIP = new Set(['node_modules', 'dist', '.env', '.env.local']);
fs.mkdirSync(outDir, { recursive: true });
for (const entry of ['src', 'public']) fs.rmSync(path.join(outDir, entry), { recursive: true, force: true });
fs.cpSync(tplDir, outDir, {
  recursive: true,
  filter: (src) => !SKIP.has(path.basename(src)) || path.dirname(src) !== tplDir,
});

const run = (cmd, args, env) =>
  execFileSync(cmd, args, { cwd: outDir, stdio: ['ignore', 'inherit', 'inherit'], env: Object.assign({}, process.env, env) });

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const hasLock = fs.existsSync(path.join(outDir, 'package-lock.json'));
run(npm, [hasLock ? 'ci' : 'install', '--no-audit', '--no-fund']);
run(npm, ['run', 'build'], { VITE_GAS_URL: url, VITE_EVENT_NAME: name });

console.log(path.join(outDir, 'dist'));
