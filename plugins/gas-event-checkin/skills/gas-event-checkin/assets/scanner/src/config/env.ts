/**
 * 環境変数（VITE_*）の読み出し。公開情報だけを置く（パスコードは置かない。スタッフが入力する）。
 * scripts/build_scanner.cjs が Config.gs の値を渡してビルドする。
 */
export const env = {
    /** 受付の Web アプリ（GAS）の URL（https://script.google.com/macros/s/…/exec） */
    gasUrl: import.meta.env.VITE_GAS_URL,
    /** イベント名（画面の見出しに出す） */
    eventName: import.meta.env.VITE_EVENT_NAME || '受付',
} as const
