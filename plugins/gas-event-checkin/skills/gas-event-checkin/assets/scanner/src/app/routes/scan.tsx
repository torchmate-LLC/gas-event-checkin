import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { env } from '../../config/env'
import { useLogout } from '../../features/auth/api/login'
import { useCheckIn } from '../../features/check-ins/api/check-in'
import { useCheckInStats } from '../../features/check-ins/api/get-stats'
import {
    CheckInResultOverlay,
    type CheckInOutcome,
} from '../../features/check-ins/components/CheckInResultOverlay'
import type { ParticipantDetailState } from '../../features/check-ins/components/ParticipantDetailScreen'
import { QrCameraView } from '../../features/check-ins/components/QrCameraView'
import { ScanHeader } from '../../features/check-ins/components/ScanHeader'
import { ScanMenu } from '../../features/check-ins/components/ScanMenu'
import { playSound, vibrate } from '../../features/check-ins/utils/feedback'
import { createRecentValueFilter } from '../../features/check-ins/utils/recent-value-filter'
import { useWakeLock } from '../../hooks/use-wake-lock'
import { isUnauthenticatedError } from '../../lib/api/api-error'
import { isTimeoutError } from '../../lib/api/fetcher'

/** 読み取った値の最大文字数（受付用の QR は Web アプリの URL＋参加者 ID なので、十分短い） */
const SCANNED_VALUE_MAX_LENGTH = 300

/**
 * 直近に送った QR の値。参加者詳細から戻ったとき（画面を作り直したとき）も、直前の値を弾けるように画面の外に持つ
 */
const recentValues = createRecentValueFilter()

/** 送信が終わらなかった結果（読み直しを求める） */
const FAILED_TO_SEND: ReadonlySet<CheckInOutcome['result']> = new Set(['network_error', 'timeout'])

/**
 * QR スキャン・受付結果。
 *
 * QR を検出したら、振動 → スキャンを止める → GAS の受付（apiCheckin）。結果が未決済なら参加者詳細へ移り、
 * それ以外は受付結果をオーバーレイで出す。直近 3 秒以内に送った値は無視する（二重送信の防止）。
 */
export const ScanRoute = () => {
    const navigate = useNavigate()
    const stats = useCheckInStats()
    const checkIn = useCheckIn()
    const logout = useLogout()
    const [outcome, setOutcome] = useState<CheckInOutcome | null>(null)
    const [isMenuOpen, setIsMenuOpen] = useState(false)
    // 送信中に次の検出が届いても送らない（state の更新を待たずに弾く）
    const isSubmittingRef = useRef(false)
    useWakeLock()

    // 参加者詳細などから戻ってスキャンを始めたときも、直前の値をすぐには送らない
    useEffect(() => {
        recentValues.restart()
    }, [])

    const showOutcome = (next: CheckInOutcome) => {
        playSound(next.result === 'success' ? 'success' : 'failure')
        setOutcome(next)
    }

    const closeOutcome = () => {
        // 受付の結果が出たときだけ、直前の値を再開から 3 秒弾く（かざし続けによる二重読み取りの防止）。
        // 送信に失敗したとき（通信エラーなど）は、すぐ読み直せるように弾かない
        if (outcome && !FAILED_TO_SEND.has(outcome.result)) {
            recentValues.restart()
        } else {
            recentValues.forget()
        }
        setOutcome(null)
    }

    const handleDecode = (value: string) => {
        if (isSubmittingRef.current || !recentValues.accept(value)) {
            return
        }
        vibrate()
        if (value.length === 0 || value.length > SCANNED_VALUE_MAX_LENGTH) {
            showOutcome({ result: 'invalid_format', participant: null })
            return
        }
        isSubmittingRef.current = true
        checkIn.mutate(value, {
            onSuccess: (response) => {
                if (response.result === 'unpaid' && response.participant) {
                    playSound('failure')
                    const state: ParticipantDetailState = {
                        from: 'scan',
                        participant: response.participant,
                        message: response.message,
                    }
                    void navigate(`/participants/${encodeURIComponent(response.participant.id)}`, {
                        state,
                    })
                    return
                }
                if (response.result === 'unpaid') {
                    // 未決済なのに参加者が返らないことは無い想定。読み取りを捨てて黙ると同じ値を送り続けるため、該当なしとして出す
                    showOutcome({ result: 'not_found', participant: null })
                    return
                }
                showOutcome({ result: response.result, participant: response.participant })
            },
            onError: (error) => {
                // パスコードの誤りはログイン画面へ戻す（共通のハンドラ）
                if (isUnauthenticatedError(error)) {
                    return
                }
                showOutcome({
                    result: isTimeoutError(error) ? 'timeout' : 'network_error',
                    participant: null,
                })
            },
            onSettled: () => {
                isSubmittingRef.current = false
            },
        })
    }

    return (
        <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
            <ScanHeader
                stats={stats.data}
                eventName={env.eventName}
                onOpenMenu={() => setIsMenuOpen(true)}
            />
            <QrCameraView
                onDecode={handleDecode}
                paused={outcome !== null || checkIn.isPending || isMenuOpen}
                isSubmitting={checkIn.isPending}
            />
            <div className="mt-auto px-4 pb-6">
                <Link
                    to="/search"
                    className="flex h-15 items-center justify-center gap-2.5 rounded-full bg-pill text-base font-bold text-white shadow-pill hover:bg-pill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
                >
                    <svg
                        aria-hidden="true"
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                    >
                        <circle cx="11" cy="11" r="7" />
                        <path d="M20 20l-4-4" />
                    </svg>
                    QR を紛失した方（参加者検索）
                </Link>
            </div>
            {outcome && <CheckInResultOverlay outcome={outcome} onClose={closeOutcome} />}
            {isMenuOpen && (
                <ScanMenu
                    eventName={env.eventName}
                    stats={stats.data}
                    onLogout={() => {
                        logout()
                        void navigate('/login', { replace: true })
                    }}
                    onClose={() => setIsMenuOpen(false)}
                />
            )}
        </main>
    )
}
