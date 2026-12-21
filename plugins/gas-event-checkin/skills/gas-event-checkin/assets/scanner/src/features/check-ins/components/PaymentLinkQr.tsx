import { useEffect, useMemo, useRef, useState } from 'react'
import { encode } from 'uqr'

/** 決済リンクの QR を表示しておく秒数 */
export const PAYMENT_LINK_QR_SECONDS = 60

export type PaymentLinkQrProps = {
    url: string
    /** 60 秒たった（閉じる） */
    onExpire: () => void
}

/**
 * 決済リンクの QR。
 * QR はクライアントで作り、SVG の要素で描く（HTML の文字列を差し込まない）。スタッフの端末に出すため 60 秒で閉じる。
 */
export const PaymentLinkQr = ({ url, onExpire }: PaymentLinkQrProps) => {
    const [secondsLeft, setSecondsLeft] = useState(PAYMENT_LINK_QR_SECONDS)
    const onExpireRef = useRef(onExpire)
    const qr = useMemo(() => encode(url, { ecc: 'M', border: 2 }), [url])

    useEffect(() => {
        onExpireRef.current = onExpire
    })

    useEffect(() => {
        const timer = setInterval(() => setSecondsLeft((s) => s - 1), 1000)
        return () => clearInterval(timer)
    }, [])

    useEffect(() => {
        if (secondsLeft <= 0) {
            onExpireRef.current()
        }
    }, [secondsLeft])

    const path = qr.data
        .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
        .join('')

    return (
        <div className="flex flex-col items-center gap-2 rounded-3xl bg-white p-4.5 text-ink shadow-card">
            <p className="text-center text-[13px] leading-relaxed">
                参加者ご自身のスマホでこの QR を読み取り、お支払いください
            </p>
            <svg
                role="img"
                aria-label="決済リンクの QR コード"
                viewBox={`0 0 ${qr.size} ${qr.size}`}
                shapeRendering="crispEdges"
                className="size-52"
            >
                <rect width={qr.size} height={qr.size} fill="#fff" />
                <path d={path} fill="#1a1d23" />
            </svg>
            <p className="text-xs text-ink-muted">
                あと {Math.max(secondsLeft, 0)} 秒で非表示になります
            </p>
        </div>
    )
}
