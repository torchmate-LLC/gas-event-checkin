import { env } from '../../../config/env'
import { LoginForm, type LoginFormProps } from './LoginForm'

export type LoginScreenProps = LoginFormProps

/**
 * ログインの画面。API の呼び出し・画面遷移は持たず、見た目だけを持つ（app/routes/login.tsx から使う）。
 */
export const LoginScreen = (formProps: LoginScreenProps) => (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-9 px-5 pt-18 pb-8">
        <div className="flex flex-col items-center gap-3.5 text-center">
            <div className="flex size-18 items-center justify-center rounded-[22px] bg-pill text-white shadow-[0_12px_28px_rgb(17_19_24/0.22)]">
                <svg
                    aria-hidden="true"
                    width="34"
                    height="34"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                >
                    <rect x="3" y="3" width="7" height="7" rx="1.5" />
                    <rect x="14" y="3" width="7" height="7" rx="1.5" />
                    <rect x="3" y="14" width="7" height="7" rx="1.5" />
                    <path d="M14 14h3v3M21 14v.01M14 21h3M21 18v3" />
                </svg>
            </div>
            <h1 className="text-[28px] font-bold tracking-tight">{env.eventName}</h1>
            <p className="text-sm text-fg-subtle">QR 受付</p>
        </div>
        <div className="rounded-[28px] bg-card px-5 py-6 shadow-card">
            <LoginForm {...formProps} />
        </div>
        <p className="text-center text-xs leading-relaxed text-fg-subtle">
            パスコードはスプレッドシートのメニュー
            <br />
            「イベント受付 → 受付画面の URL とパスコード」で確認できます。
        </p>
    </main>
)
