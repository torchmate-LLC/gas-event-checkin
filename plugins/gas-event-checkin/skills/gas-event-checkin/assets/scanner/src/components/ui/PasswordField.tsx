import { useState } from 'react'

import { TextField, type TextFieldProps } from './TextField'

export type PasswordFieldProps = Omit<TextFieldProps, 'type' | 'trailing'>

/**
 * パスコードの入力欄。表示・非表示を切り替えるボタン付き。
 * ボタンのラベルは固定し、表示中かどうかは aria-pressed で伝える。当日の操作のためボタンは 44px 四方にする。
 */
export const PasswordField = (props: PasswordFieldProps) => {
    const [isVisible, setIsVisible] = useState(false)

    return (
        <TextField
            {...props}
            type={isVisible ? 'text' : 'password'}
            trailing={
                <button
                    type="button"
                    disabled={props.disabled}
                    onClick={() => setIsVisible((v) => !v)}
                    aria-label="パスコードを表示"
                    aria-pressed={isVisible}
                    className="flex size-11 items-center justify-center rounded-md text-ink-muted enabled:hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent"
                >
                    {isVisible ? <EyeOffIcon /> : <EyeIcon />}
                </button>
            }
        />
    )
}

const EyeIcon = () => (
    <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
    >
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
    </svg>
)

const EyeOffIcon = () => (
    <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
    >
        <path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.6 3.4M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6" />
        <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
        <path d="m3 3 18 18" />
    </svg>
)
