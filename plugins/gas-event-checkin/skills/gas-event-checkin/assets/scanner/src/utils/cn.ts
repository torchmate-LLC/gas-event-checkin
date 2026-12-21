import { twMerge } from 'tailwind-merge'

/**
 * Tailwind のクラス名を結合する。競合するユーティリティ（w-full と w-auto など）は後ろの指定を優先する。
 * 共通部品で、呼び出し側の className で既定の見た目を上書きできるようにするために使う。
 */
export const cn = (...classes: (string | false | null | undefined)[]): string =>
    twMerge(classes.filter(Boolean).join(' '))
