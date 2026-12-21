import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router'

import { Sheet } from '../../../components/ui/Sheet'
import { isUnauthenticatedError } from '../../../lib/api/api-error'
import type { CheckInParticipant, CheckInResponse, ParticipantStatus } from '../../../lib/api/types'
import { cn } from '../../../utils/cn'
import { useCheckIn } from '../api/check-in'
import { useResendPaymentLink } from '../api/resend-payment-link'
import { playSound } from '../utils/feedback'
import { formatJstTime, formatYen } from '../utils/format'
import { OPERATION_MESSAGES, operationErrorMessage } from '../utils/operation-error-message'
import { PARTICIPANT_STATUS_BADGES } from '../utils/participant-status'
import { CheckInResultOverlay } from './CheckInResultOverlay'
import { PaymentLinkQr } from './PaymentLinkQr'

/**
 * 参加者詳細に画面遷移の state で渡すもの。GAS には参加者詳細を返す API が無いので、
 * 検索結果（from: 'search'）・未決済の受付結果（from: 'scan'）の参加者をそのまま渡す
 */
export type ParticipantDetailState = {
    from: 'scan' | 'search'
    participant: CheckInParticipant
    /** GAS からの補足（決済サービスへの問い合わせの失敗など） */
    message?: string
}

export type ParticipantDetailScreenProps = {
    initial: ParticipantDetailState
    /** 受付完了を表示した後（3 秒後）にスキャン画面へ戻る */
    onCheckInComplete: () => void
}

/** 画面の上に出すお知らせ（操作の結果）。retry があれば［再試行］を出す（通信エラー） */
type Notice = { tone: 'success' | 'error' | 'warning'; text: string; retry?: () => void }

const NOT_REFLECTED_MESSAGE = 'まだ決済が反映されていません。数秒後に再度お試しください'

/**
 * 参加者詳細。ステータスに応じて、参加受付（決済済み）・決済の案内（未決済）・受付済み・キャンセル済みを出す。
 * 受付（GAS の apiCheckin）の結果で、表示中の参加者を最新の状態に置き換える（受付は何度呼んでも 1 回しか受付しない）。
 */
export const ParticipantDetailScreen = ({ initial, onCheckInComplete }: ParticipantDetailScreenProps) => {
    const [participant, setParticipant] = useState(initial.participant)
    const [notice, setNotice] = useState<Notice | null>(
        initial.message ? { tone: 'warning', text: initial.message } : null,
    )
    const [completed, setCompleted] = useState<CheckInResponse | null>(null)
    const [isQrOpen, setIsQrOpen] = useState(false)
    const checkIn = useCheckIn()

    const showError = (error: unknown, retry: () => void) => {
        // パスコードの誤りはログイン画面へ戻す（共通のハンドラ）
        if (isUnauthenticatedError(error)) {
            return
        }
        const { message, canRetry } = operationErrorMessage(error)
        setNotice({ tone: 'error', text: message, retry: canRetry ? retry : undefined })
    }

    /**
     * 受付する（GAS の apiCheckin）。未決済なら GAS がその場で決済サービスに問い合わせ、決済済みなら受付する。
     * openQr: 決済リンクを取るために呼んだ（未決済なら決済リンクの QR を開く）
     */
    const handleCheckIn = (openQr = false) => {
        setNotice(null)
        const wasPending = participant.status === 'pending_payment'
        checkIn.mutate(participant.id, {
            onSuccess: (response) => {
                if (response.result === 'success') {
                    playSound('success')
                    setCompleted(response)
                    return
                }
                if (!response.participant) {
                    playSound('failure')
                    setNotice({ tone: 'error', text: OPERATION_MESSAGES.statusChanged })
                    return
                }
                setParticipant(response.participant)
                if (response.result === 'already_checked_in') {
                    playSound('failure')
                    const at = response.participant.checkedInAt
                    setNotice({
                        tone: 'error',
                        text: at ? `既に受付済みです（${formatJstTime(at)}）` : '既に受付済みです',
                    })
                } else if (response.result === 'unpaid') {
                    if (openQr) {
                        setIsQrOpen(true)
                    } else {
                        playSound('failure')
                    }
                    if (response.message) {
                        setNotice({ tone: 'error', text: response.message })
                    } else if (wasPending && !openQr) {
                        setNotice({ tone: 'warning', text: NOT_REFLECTED_MESSAGE })
                    }
                } else {
                    playSound('failure')
                }
            },
            onError: (error) => showError(error, () => handleCheckIn(openQr)),
        })
    }

    const backLink =
        initial.from === 'scan' ? (
            <BackLink to="/">‹ スキャンに戻る</BackLink>
        ) : (
            // 検索語は検索の画面が覚えている（URL に載せない）
            <BackLink to="/search">‹ 検索結果に戻る</BackLink>
        )

    return (
        <Layout>
            {backLink}
            {initial.from === 'scan' && participant.status === 'pending_payment' && (
                <div
                    role="status"
                    className="flex items-center gap-2.5 rounded-[18px] bg-card px-3.5 py-3 text-[13px] leading-relaxed text-fg-muted shadow-card"
                >
                    <QrIcon className="flex-none text-amber-700" />
                    QR を読み取りました。未決済のため参加者詳細を表示しています。
                </div>
            )}

            <div className="flex flex-col gap-2.5">
                <h1 className="text-[28px] font-bold tracking-tight">{participant.name} 様</h1>
                <div className="flex flex-wrap gap-2">
                    <StatusBadge status={participant.status} />
                    <PlanBadge planName={participant.planName} />
                </div>
            </div>

            <dl className="flex flex-col gap-3 rounded-3xl bg-card px-4.5 py-4.5 text-sm shadow-card">
                <div className="flex gap-3">
                    <dt className="w-18 flex-none text-fg-subtle">参加者 ID</dt>
                    <dd className="break-all">{participant.id}</dd>
                </div>
                <div className="flex gap-3">
                    <dt className="w-18 flex-none text-fg-subtle">プラン</dt>
                    <dd>
                        {participant.planName}
                        {participant.amount > 0 && `・${formatYen(participant.amount)}`}
                    </dd>
                </div>
            </dl>

            {notice && (
                <div
                    role={notice.tone === 'error' ? 'alert' : 'status'}
                    className={cn(
                        'rounded-[18px] border px-3.5 py-3 text-[13px] leading-relaxed',
                        notice.tone === 'success' && 'border-green-200 bg-green-100 text-green-900',
                        notice.tone === 'warning' && 'border-amber-300 bg-amber-100 text-amber-900',
                        notice.tone === 'error' && 'border-red-300 bg-danger-soft text-danger-ink',
                    )}
                >
                    {notice.text}
                    {notice.retry && (
                        <button
                            type="button"
                            onClick={notice.retry}
                            className="ml-3 rounded-full border border-current px-3 py-1 text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-current"
                        >
                            再試行
                        </button>
                    )}
                </div>
            )}

            {participant.status === 'paid' && (
                <PaidSection
                    isCheckingIn={checkIn.isPending || completed !== null}
                    onCheckIn={() => handleCheckIn()}
                />
            )}
            {participant.status === 'pending_payment' && (
                <UnpaidSection
                    participant={participant}
                    isQrOpen={isQrOpen}
                    onToggleQr={() => {
                        if (isQrOpen) {
                            setIsQrOpen(false)
                        } else if (participant.paymentLink) {
                            setIsQrOpen(true)
                        } else {
                            // 検索から来たときは決済リンクを持っていないので、受付を呼んで取る（決済済みなら受付される）
                            handleCheckIn(true)
                        }
                    }}
                    onCloseQr={() => setIsQrOpen(false)}
                    onNotice={setNotice}
                    onError={showError}
                    onCheckIn={() => handleCheckIn()}
                    isCheckingIn={checkIn.isPending || completed !== null}
                />
            )}
            {participant.status === 'checked_in' && (
                <>
                    <div
                        role="status"
                        className="rounded-3xl bg-card px-4 py-5 text-center text-base leading-relaxed shadow-card"
                    >
                        受付済みです
                        {participant.checkedInAt &&
                            `（${formatJstTime(participant.checkedInAt)} 受付）`}
                    </div>
                    <Link
                        to="/"
                        className="flex h-15 items-center justify-center rounded-full bg-pill text-[17px] font-bold text-white hover:bg-pill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
                    >
                        スキャンに戻る
                    </Link>
                </>
            )}
            {participant.status === 'cancelled' && (
                <div
                    role="status"
                    className="rounded-3xl bg-red-700 p-4.5 text-[15px] leading-relaxed text-white"
                >
                    キャンセル済みの申込です。
                    <br />
                    運営スタッフにお繋ぎください。
                </div>
            )}

            {completed && (
                <CheckInResultOverlay
                    outcome={{ result: 'success', participant: completed.participant }}
                    onClose={onCheckInComplete}
                />
            )}
        </Layout>
    )
}

const PaidSection = ({
    isCheckingIn,
    onCheckIn,
}: {
    isCheckingIn: boolean
    onCheckIn: () => void
}) => (
    <>
        <IdentityCheckNote />
        <button
            type="button"
            onClick={onCheckIn}
            // 誤操作防止のため 2 度押しできないようにする
            disabled={isCheckingIn}
            className="h-16 rounded-full bg-green-700 text-[19px] font-bold text-white shadow-[0_10px_24px_rgb(21_128_61/0.3)] enabled:hover:bg-green-800 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
        >
            {isCheckingIn ? '受付中…' : '参加受付'}
        </button>
    </>
)

const UnpaidSection = ({
    participant,
    isQrOpen,
    onToggleQr,
    onCloseQr,
    onNotice,
    onError,
    onCheckIn,
    isCheckingIn,
}: {
    participant: CheckInParticipant
    isQrOpen: boolean
    onToggleQr: () => void
    onCloseQr: () => void
    onNotice: (notice: Notice | null) => void
    onError: (error: unknown, retry: () => void) => void
    onCheckIn: () => void
    isCheckingIn: boolean
}) => {
    const resend = useResendPaymentLink(participant.id)
    const [isResendSheetOpen, setIsResendSheetOpen] = useState(false)

    const handleResend = () => {
        onNotice(null)
        resend.mutate(undefined, {
            onSuccess: () => {
                setIsResendSheetOpen(false)
                onNotice({ tone: 'success', text: '送信しました。メールのリンクからお支払いください' })
            },
            onError: (error) => {
                setIsResendSheetOpen(false)
                onError(error, handleResend)
            },
        })
    }

    return (
        <>
            <IdentityCheckNote />
            <div
                role="status"
                className="flex items-start gap-3 rounded-[22px] bg-amber-100 p-4 text-amber-900"
            >
                <svg
                    aria-hidden="true"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    className="mt-0.5 flex-none"
                >
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7.5v5.5" />
                    <path d="M12 16.5h.01" />
                </svg>
                <div className="flex flex-col gap-0.5">
                    <strong className="text-base">お支払いが未完了です</strong>
                    <span className="text-[13px] leading-relaxed">
                        {participant.amount > 0 && `参加費 ${formatYen(participant.amount)}。`}
                        決済後に受付できます。
                    </span>
                </div>
            </div>

            <div className="flex flex-col gap-2.5">
                <h2 className="mt-1 text-[15px] font-bold">お支払い方法を選んでください</h2>
                <SecondaryButton
                    onClick={onToggleQr}
                    disabled={isCheckingIn}
                    aria-expanded={isQrOpen}
                >
                    <QrIcon />
                    {isQrOpen ? '決済リンクの QR を閉じる' : '決済リンクの QR を表示'}
                </SecondaryButton>
                {isQrOpen && participant.paymentLink && (
                    <PaymentLinkQr url={participant.paymentLink} onExpire={onCloseQr} />
                )}
                <SecondaryButton
                    onClick={() => setIsResendSheetOpen(true)}
                    disabled={resend.isPending}
                >
                    <MailIcon />
                    決済リンクを再送（メール）
                </SecondaryButton>
            </div>

            <div className="flex flex-col gap-2.5 border-t border-card-line pt-4">
                <p className="text-[13px] text-fg-subtle">
                    決済が終わったら押してください。決済を確認して受付します
                </p>
                <button
                    type="button"
                    onClick={onCheckIn}
                    disabled={isCheckingIn}
                    className="h-16 rounded-full bg-pill text-[19px] font-bold text-white enabled:hover:bg-pill-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
                >
                    {isCheckingIn ? '確認中…' : '決済を確認して受付'}
                </button>
            </div>

            {isResendSheetOpen && (
                <Sheet
                    title="決済リンクをメールで再送しますか？"
                    onClose={() => setIsResendSheetOpen(false)}
                >
                    <p className="text-[13px] leading-relaxed text-ink-muted">
                        申込時のメールアドレスに送ります。同じ方には 1 分に 1 回まで送れます。
                    </p>
                    <SheetActions
                        confirmLabel={resend.isPending ? '送信中…' : '送信する'}
                        isPending={resend.isPending}
                        onCancel={() => setIsResendSheetOpen(false)}
                        onConfirm={handleResend}
                    />
                </Sheet>
            )}
        </>
    )
}

/** 本人確認の注意（決済済み・未決済のときに出す） */
const IdentityCheckNote = () => (
    <p className="text-[13px] leading-relaxed text-fg-muted">
        お名前を口頭で確認してから受付してください。
    </p>
)

const SheetActions = ({
    confirmLabel,
    isPending,
    onCancel,
    onConfirm,
}: {
    confirmLabel: string
    isPending: boolean
    onCancel: () => void
    onConfirm: () => void
}) => (
    <div className="flex gap-2.5">
        <button
            type="button"
            onClick={onCancel}
            className="h-12 flex-1 rounded-full border border-card-line bg-white text-[15px] text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
            戻る
        </button>
        <button
            type="button"
            onClick={onConfirm}
            // 二重送信を防ぐ
            disabled={isPending}
            className="h-12 flex-1 rounded-full bg-pill text-[15px] font-bold text-white enabled:hover:bg-pill-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
            {confirmLabel}
        </button>
    </div>
)

const Layout = ({ children }: { children: ReactNode }) => (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-3.5 px-4 pt-4 pb-7">
        {children}
    </main>
)

const BackLink = ({ to, children }: { to: string; children: ReactNode }) => (
    <Link
        to={to}
        className="flex min-h-10 items-center self-start rounded-full bg-raised pr-4 pl-3 text-sm font-medium text-fg shadow-[0_1px_2px_rgb(17_19_24/0.06)] hover:bg-raised-hover focus-visible:outline-2 focus-visible:outline-fg"
    >
        {children}
    </Link>
)

const SecondaryButton = ({
    children,
    className,
    ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button
        type="button"
        {...props}
        className={cn(
            'flex h-14 items-center justify-center gap-2 rounded-[20px] bg-raised text-[15px] font-medium text-fg shadow-[0_1px_2px_rgb(17_19_24/0.06)]',
            'enabled:hover:bg-raised-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-fg',
            className,
        )}
    >
        {children}
    </button>
)

const StatusBadge = ({ status }: { status: ParticipantStatus }) => {
    const badge = PARTICIPANT_STATUS_BADGES[status]
    return (
        <span className={cn('rounded-full px-3 py-1 text-[13px] font-bold', badge.className)}>
            {badge.label}
        </span>
    )
}

const PlanBadge = ({ planName }: { planName: string }) => (
    <span className="rounded-full bg-white px-3 py-1 text-[13px] font-bold text-ink ring-1 ring-card-line ring-inset">
        {planName}
    </span>
)

const QrIcon = ({ className }: { className?: string }) => (
    <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className={className}
    >
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <path d="M14 14h3v3M21 21h-3" />
    </svg>
)

const MailIcon = () => (
    <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
    >
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 7l9 6 9-6" />
    </svg>
)
