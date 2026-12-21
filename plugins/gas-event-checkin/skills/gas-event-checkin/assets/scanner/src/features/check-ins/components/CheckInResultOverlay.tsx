import { useEffect, useRef, useState } from 'react'

import type { CheckInParticipant, CheckInResult } from '../../../lib/api/types'
import { cn } from '../../../utils/cn'
import { formatJstTime } from '../utils/format'

/** 受付完了を自動で閉じるまでの秒数 */
export const SUCCESS_AUTO_CLOSE_SECONDS = 3

/**
 * オーバーレイに出す結果。unpaid はオーバーレイを出さず参加者詳細へ移るため含めない。
 * network_error は通信エラー（受付は未完了）、timeout は応答が無かった（受付が済んでいる場合がある）
 */
export type CheckInOutcome =
    | { result: Exclude<CheckInResult, 'unpaid'>; participant: CheckInParticipant | null }
    | { result: 'network_error' | 'timeout'; participant: null }

type Tone = 'ok' | 'warn' | 'ng' | 'neutral'

type Display = { tone: Tone; title: string; note?: (p: CheckInParticipant | null) => string }

/** 結果ごとの背景・見出し・表示内容 */
const DISPLAYS: Record<CheckInOutcome['result'], Display> = {
    success: { tone: 'ok', title: '受付完了' },
    already_checked_in: {
        tone: 'warn',
        title: '受付済みです',
        note: (p) => (p?.checkedInAt ? `${formatJstTime(p.checkedInAt)} に受付済み` : ''),
    },
    cancelled: {
        tone: 'ng',
        title: 'キャンセル済みの申込です',
        note: () => '運営スタッフにお繋ぎください',
    },
    not_found: {
        tone: 'ng',
        title: '該当する参加者がいません',
        note: () => 'QR コードをご確認ください',
    },
    invalid_format: {
        tone: 'neutral',
        title: '受付用の QR コードではありません',
        note: () => '受付用 QR コードをご提示いただいてください',
    },
    network_error: {
        tone: 'neutral',
        title: '通信エラー',
        note: () => 'もう一度読み取ってください',
    },
    // 送信は届いて受付が済んでいる場合がある。読み直すと結果（受付済みなら受付時刻）が分かる
    timeout: {
        tone: 'neutral',
        title: '応答がありません',
        note: () => '受付が済んでいる場合があります。もう一度読み取って結果を確かめてください',
    },
}

const TONE_CLASSES: Record<Tone, string> = {
    ok: 'bg-green-700',
    warn: 'bg-orange-600',
    ng: 'bg-red-700',
    neutral: 'bg-gray-600',
}

export type CheckInResultOverlayProps = {
    outcome: CheckInOutcome
    /** 閉じる（スキャンを再開する）。受付完了は 3 秒で自動的に呼ぶ */
    onClose: () => void
}

/**
 *  受付結果。 の上の全画面オーバーレイ。
 * 色だけに頼らず、アイコン（✓ / ! / ✕）と見出しで判別できるようにする。
 * 受付完了は 3 秒で自動的に閉じ、それ以外は「閉じる」を押すまで閉じない。
 */
export const CheckInResultOverlay = ({ outcome, onClose }: CheckInResultOverlayProps) => {
    const display = DISPLAYS[outcome.result]
    const isSuccess = outcome.result === 'success'
    const [secondsLeft, setSecondsLeft] = useState(SUCCESS_AUTO_CLOSE_SECONDS)
    const closeRef = useRef<HTMLButtonElement>(null)
    const onCloseRef = useRef(onClose)

    useEffect(() => {
        onCloseRef.current = onClose
    })

    useEffect(() => {
        closeRef.current?.focus()
    }, [])

    useEffect(() => {
        if (!isSuccess) {
            return
        }
        const timer = setInterval(() => setSecondsLeft((s) => s - 1), 1000)
        return () => clearInterval(timer)
    }, [isSuccess])

    useEffect(() => {
        if (isSuccess && secondsLeft <= 0) {
            onCloseRef.current()
        }
    }, [isSuccess, secondsLeft])

    const participant = outcome.participant
    const note = display.note?.(participant)

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="check-in-result-title"
            className={cn(
                'fixed inset-0 z-50 flex flex-col items-center gap-4.5 overflow-y-auto px-5 pt-16 pb-6 text-center text-white',
                TONE_CLASSES[display.tone],
            )}
        >
            <div className="flex size-28 items-center justify-center rounded-full bg-white/20 shadow-[0_0_0_14px_rgb(255_255_255/0.08)]">
                <ToneIcon tone={display.tone} />
            </div>
            {/* 結果をすぐ読み上げる（見出しの役割を残すため、読み上げの領域は外側に付ける） */}
            <div role="alert">
                <h1 id="check-in-result-title" className="mt-3 text-3xl font-bold tracking-tight">
                    {display.title}
                </h1>
            </div>
            {participant && (
                <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl bg-white/15 p-5">
                    <p className="text-2xl font-bold">{participant.name} 様</p>
                    <span className="rounded-full bg-white px-4.5 py-1.5 text-base font-bold text-ink">
                        {participant.planName}
                    </span>
                </div>
            )}
            {note && <p className="text-base leading-relaxed">{note}</p>}
            <div className="mt-auto w-full max-w-md">
                <button
                    ref={closeRef}
                    type="button"
                    onClick={onClose}
                    className="flex h-15 w-full items-center justify-center rounded-full bg-white text-[17px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                    {isSuccess ? `次の受付へ（${Math.max(secondsLeft, 0)}）` : '閉じる'}
                </button>
            </div>
        </div>
    )
}

const ToneIcon = ({ tone }: { tone: Tone }) => {
    if (tone === 'ok') {
        return (
            <svg
                aria-hidden="true"
                width="56"
                height="56"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
        )
    }
    if (tone === 'warn') {
        return (
            <svg
                aria-hidden="true"
                width="56"
                height="56"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
            >
                <path d="M12 6v8" />
                <path d="M12 18h.01" />
            </svg>
        )
    }
    return (
        <svg
            aria-hidden="true"
            width="52"
            height="52"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
        >
            <path d="M7 7l10 10M17 7L7 17" />
        </svg>
    )
}
