import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react'

import { cn } from '../../utils/cn'

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
    label: string
    /** 補足（入力例など）。エラーがあるときはエラーを優先して表示する */
    hint?: string
    error?: string
    /** 入力欄の右端に重ねて置く要素（パスワードの表示切り替えボタンなど） */
    trailing?: ReactNode
    ref?: Ref<HTMLInputElement>
}

/**
 * ラベル付きの 1 行入力欄。
 *
 * - className は外側の要素（ラベル・入力欄・補足をまとめた div）に付ける。それ以外の属性は input に付ける。
 * - required は input の required 属性になる。form・admin と違って、ラベルに「必須」の表示は出さない
 *   。
 *   画面仕様のメッセージで検証するときは、ブラウザ標準の検証が先に動かないよう form に noValidate を付ける。
 * - 補足・エラーは aria-describedby・aria-invalid で入力欄に結び付ける。エラーの領域だけを
 *   aria-live="polite" で常に描画しておき、フォーカスが別の項目に移った後に出たエラーも読み上げる。
 */
export const TextField = ({
    label,
    hint,
    error,
    required,
    className,
    trailing,
    ref,
    'aria-describedby': ariaDescribedBy,
    'aria-invalid': ariaInvalid,
    ...props
}: TextFieldProps) => {
    const id = useId()
    const hintId = `${id}-hint`
    const errorId = `${id}-error`
    const describedBy =
        [error ? errorId : hint ? hintId : undefined, ariaDescribedBy].filter(Boolean).join(' ') ||
        undefined

    return (
        <div className={cn('flex flex-col gap-2', className)}>
            <label htmlFor={id} className="text-sm font-medium text-fg-muted">
                {label}
            </label>
            <div className="relative">
                <input
                    {...props}
                    id={id}
                    ref={ref}
                    required={required}
                    aria-invalid={error ? true : ariaInvalid}
                    aria-describedby={describedBy}
                    className={cn(
                        'h-13.5 w-full rounded-2xl border px-4 text-base text-ink',
                        'focus:outline-2 focus:outline-offset-1 focus:outline-fg placeholder:text-ink-muted',
                        'disabled:cursor-not-allowed disabled:opacity-50',
                        error ? 'border-danger bg-danger-soft' : 'border-card-line bg-white',
                        trailing ? 'pr-14' : undefined,
                    )}
                />
                {trailing && (
                    <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>
                )}
            </div>
            {hint && !error && (
                <p id={hintId} className="text-xs text-fg-subtle">
                    {hint}
                </p>
            )}
            <p
                id={errorId}
                aria-live="polite"
                className={error ? 'text-xs text-danger' : 'sr-only'}
            >
                {error}
            </p>
        </div>
    )
}
