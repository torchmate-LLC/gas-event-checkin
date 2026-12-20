#!/usr/bin/env node
/**
 * Config.gs の値を 1 つ書き換える（Stripe MCP で作った Payment Link や、デプロイ後の Web アプリの URL を書くため）。
 *
 *   node config_set.cjs <GAS のフォルダ> <キー> '<JSON>'
 *   例：node config_set.cjs ./gas webApp '{"url":"https://script.google.com/macros/s/XXX/exec","deploymentId":"AKfy..."}'
 *       node config_set.cjs ./gas paymentLinks '{"general":{"url":"https://buy.stripe.com/...","id":"plink_..."}}'
 *       node config_set.cjs ./gas locationId '"L123ABC"'
 *
 * キーは Config.gs の中で 1 回だけ出てくる名前にする（2 回以上なら止まる）。
 */
const fs = require('fs');
const path = require('path');

const [dir, key, json] = process.argv.slice(2);
if (!dir || !key || json == null) {
  console.error("使い方：node config_set.cjs <GAS のフォルダ> <キー> '<JSON>'");
  process.exit(2);
}
const value = JSON.parse(json);
const file = path.join(dir, 'Config.gs');
const src = fs.readFileSync(file, 'utf8');

const re = new RegExp(`(^|[\\s{,])${key}:\\s*`, 'g');
const hits = [...src.matchAll(re)];
if (hits.length !== 1) {
  console.error(`Config.gs に「${key}:」が ${hits.length} 回あります（1 回だけのキーを指定してください）。`);
  process.exit(1);
}
const start = hits[0].index + hits[0][0].length;

// 値の終わりを探す（括弧の対応と文字列を考える）
function valueEnd(s, i) {
  const open = s[i];
  if (open === "'" || open === '"' || open === '`') {
    for (let j = i + 1; j < s.length; j++) {
      if (s[j] === '\\') j++;
      else if (s[j] === open) return j + 1;
    }
    throw new Error('文字列が閉じていません');
  }
  if (open === '{' || open === '[') {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (c === "'" || c === '"' || c === '`') j = valueEnd(s, j) - 1;
      else if (c === '/' && s[j + 1] === '/') j = s.indexOf('\n', j);
      else if (c === '{' || c === '[') depth++;
      else if (c === '}' || c === ']') {
        depth--;
        if (depth === 0) return j + 1;
      }
    }
    throw new Error('括弧が閉じていません');
  }
  const m = /^[^,\n}]+/.exec(s.slice(i));
  return i + m[0].length;
}

const end = valueEnd(src, start);
const indent = (/\n([ \t]*)[^\n]*$/.exec(src.slice(0, start)) || ['', ''])[1];
const literal = JSON.stringify(value, null, 2)
  .replace(/"([A-Za-z_$][\w$]*)":/g, '$1:')
  .replace(/"((?:[^"\\]|\\.)*)"/g, (m, s) => `'${s.replace(/\\"/g, '"').replace(/'/g, "\\'")}'`)
  .split('\n')
  .map((l, i) => (i === 0 ? l : indent + l))
  .join('\n');
fs.writeFileSync(file, src.slice(0, start) + literal + src.slice(end));
console.log(`Config.gs の ${key} を書き換えました：${src.slice(start, end).replace(/\s+/g, ' ').slice(0, 60)} → ${literal.replace(/\s+/g, ' ')}`);
