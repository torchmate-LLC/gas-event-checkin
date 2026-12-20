#!/usr/bin/env bash
# GAS のテンプレートを出力先にコピーし、ランダムな鍵（Keys.gs）・.gitignore・.claspignore を作る。
#   bash init_project.sh <出力先フォルダ>
# 出力先にすでにファイルがあるときは止まる（上書きしない）。
set -euo pipefail
out="${1:?使い方：bash init_project.sh <出力先フォルダ>}"
here="$(cd "$(dirname "$0")" && pwd)"
assets="$here/../assets/gas"

if [ -e "$out" ] && [ -n "$(ls -A "$out" 2>/dev/null)" ]; then
  echo "出力先が空ではありません：$out" >&2
  exit 1
fi
mkdir -p "$out"
cp "$assets"/*.gs "$assets"/*.html "$assets"/appsscript.json "$out"/

rand() { openssl rand -hex 24; }
cat > "$out/Keys.gs" <<KEYS
/**
 * ランダムな鍵。git にコミットしない（.gitignore に入れている）。
 *
 * - webhook：決済サービスの Webhook の URL に付ける（?key=…）。一致しないリクエストは無視する。
 * - setup：セットアップ画面・状態確認の URL に付ける（?token=…）。知っている人はキーを登録し直せるので、共有しない。
 */
const KEYS = {
  webhook: '$(rand)',
  setup: '$(rand)',
};
KEYS

cat > "$out/.gitignore" <<'IGN'
# ランダムな鍵（Webhook・セットアップ画面）
Keys.gs
IGN

cat > "$out/.claspignore" <<'IGN'
**/**
!*.gs
!*.html
!appsscript.json
IGN

echo "作成しました：$out"
ls "$out"
