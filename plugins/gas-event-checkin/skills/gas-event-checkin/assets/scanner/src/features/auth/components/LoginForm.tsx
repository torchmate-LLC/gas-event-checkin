import { useState, type FormEvent } from 'react'

import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { PasswordField } from '../../../components/ui/PasswordField'
import { LOGIN_MESSAGES } from '../utils/login-error-message'

export type LoginFormProps = {
    /** 入力したパスコード（前後の空白を除く） */
    onSubmit: (passcode: string) => void
    /** 送信中（ボタンを無効にする） */
    isSubmitting?: boolean
    /** API の失敗のメッセージ */
    errorMessage?: string
}

/**
 * ログインフォーム（スタッフのパスコード 1 つ）。パスコードはスプレッドシートのメニュー
 * 「イベント受付 → 受付画面の URL とパスコード」で見られる。
 */
export const LoginForm = ({ onSubmit, isSubmitting = false, errorMessage }: LoginFormProps) => {
    const [passcode, setPasscode] = useState('')
    const [inputError, setInputError] = useState<string>()

    const submit = (event: FormEvent) => {
        event.preventDefault()
        const value = passcode.trim()
        if (value === '') {
            setInputError(LOGIN_MESSAGES.empty)
            return
        }
        setInputError(undefined)
        onSubmit(value)
    }

    const message = inputError ?? errorMessage
    const isInputInvalid =
        inputError !== undefined || errorMessage === LOGIN_MESSAGES.invalidPasscode

    return (
        <form noValidate onSubmit={submit} className="flex flex-col gap-[18px]">
            <PasswordField
                label="スタッフのパスコード"
                autoComplete="current-password"
                required
                value={passcode}
                onChange={(event) => setPasscode(event.target.value)}
                aria-invalid={isInputInvalid ? true : undefined}
            />
            {message && <Alert>{message}</Alert>}
            <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? '確認中…' : 'ログイン'}
            </Button>
        </form>
    )
}
