import { useRef } from 'react'

import { useQrScanner } from '../hooks/use-qr-scanner'

export type QrCameraViewProps = {
    /** QR コードを読み取った（paused の間は呼ばない） */
    onDecode: (value: string) => void
    /** 読み取りを止める（結果の表示中・送信中） */
    paused: boolean
    /** 読み取った値を送信中（「送信中…」を出す） */
    isSubmitting?: boolean
}

const controlButtonClass =
    'flex h-12 items-center gap-2 rounded-full bg-raised px-5 text-sm font-medium text-fg shadow-[0_1px_2px_rgb(17_19_24/0.06)] enabled:hover:bg-raised-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-fg'

/**
 * カメラの映像と枠ガイド・ライト・カメラ切替。
 * カメラの権限が拒否された・カメラを起動できないときは、手順・再試行を出す。カメラの枠は映像が見やすいよう暗くする。
 */
export const QrCameraView = ({ onDecode, paused, isSubmitting = false }: QrCameraViewProps) => {
    // video 要素は useQrScanner が作ってこの要素に入れる
    const containerRef = useRef<HTMLDivElement>(null)
    const camera = useQrScanner({ containerRef, onDecode, paused })

    return (
        <section aria-label="QR コードの読み取り" className="flex flex-col">
            <div
                ref={containerRef}
                className="relative mx-4 mt-3.5 flex h-[min(420px,54dvh)] items-center justify-center overflow-hidden rounded-[28px] bg-camera text-white"
            >
                {camera.status === 'denied' && (
                    <div
                        role="alert"
                        className="relative flex flex-col gap-3 px-6 text-sm leading-relaxed"
                    >
                        <p className="text-base font-bold">カメラへのアクセスを許可してください</p>
                        {/* ホーム画面から開いた（standalone の）PWA にはアドレスバーが無いため、端末の設定アプリからの手順も書く */}
                        <ul className="list-disc pl-5 text-white/80">
                            <li>iPhone（Safari）：設定アプリ → Safari → カメラ →「許可」</li>
                            <li>
                                Android（Chrome）：アドレスバーの鍵のアイコン → 権限 → カメラ
                                →「許可」。ホーム画面から開いている場合は、設定アプリ → アプリ →
                                Chrome → 権限 → カメラ →「許可」
                            </li>
                        </ul>
                        <p className="text-white/80">
                            許可したら［再試行］を押してください。映らなければ［読み込み直す］を押してください。
                        </p>
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={camera.retry}
                                className="h-12 flex-1 rounded-full bg-white text-base font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                            >
                                再試行
                            </button>
                            <button
                                type="button"
                                onClick={() => window.location.reload()}
                                className="h-12 flex-1 rounded-full border border-white/40 text-base focus-visible:outline-2 focus-visible:outline-white"
                            >
                                読み込み直す
                            </button>
                        </div>
                    </div>
                )}
                {camera.status === 'unavailable' && (
                    <div
                        role="alert"
                        className="relative flex flex-col items-center gap-4 px-6 text-center"
                    >
                        <p className="text-base font-bold">カメラを起動できません</p>
                        <p className="text-sm text-white/80">
                            カメラへのアクセスが許可されているか、ほかのアプリがカメラを使っていないかを確かめてください。
                        </p>
                        <button
                            type="button"
                            onClick={camera.retry}
                            className="h-12 rounded-full bg-white px-6 text-base font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                        >
                            再試行
                        </button>
                    </div>
                )}
                {camera.status === 'starting' && (
                    <p role="status" className="relative text-sm text-white/80">
                        カメラを起動しています…
                    </p>
                )}
                {camera.status === 'scanning' && (
                    <>
                        <span
                            aria-hidden="true"
                            className="relative size-58 rounded-3xl shadow-[0_0_0_2000px_rgba(0,0,0,0.35)]"
                        >
                            <span className="absolute top-0 left-0 size-11 rounded-tl-3xl border-t-[5px] border-l-[5px] border-white" />
                            <span className="absolute top-0 right-0 size-11 rounded-tr-3xl border-t-[5px] border-r-[5px] border-white" />
                            <span className="absolute bottom-0 left-0 size-11 rounded-bl-3xl border-b-[5px] border-l-[5px] border-white" />
                            <span className="absolute right-0 bottom-0 size-11 rounded-br-3xl border-r-[5px] border-b-[5px] border-white" />
                            <span className="absolute top-1/2 right-4 left-4 h-0.5 rounded-full bg-[#8d98ff]" />
                        </span>
                        <p
                            role="status"
                            className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-white/15 px-4 py-2 text-sm whitespace-nowrap"
                        >
                            {isSubmitting ? '送信中…' : 'QR コードを枠内にかざしてください'}
                        </p>
                    </>
                )}
            </div>
            <div className="flex justify-center gap-3 px-4 py-3.5">
                {camera.hasFlash && camera.status === 'scanning' && (
                    <button
                        type="button"
                        onClick={() => void camera.toggleFlash()}
                        disabled={camera.isBusy}
                        aria-pressed={camera.isFlashOn}
                        className={controlButtonClass}
                    >
                        <svg
                            aria-hidden="true"
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <path d="M9 2h6l-1 7h-4L9 2zM10 9v13h4V9" />
                        </svg>
                        ライト
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => void camera.switchCamera()}
                    // 起動中・失敗中・カメラの操作の途中は切り替えない（読み取り中だけ）
                    disabled={camera.status !== 'scanning' || camera.isBusy}
                    className={controlButtonClass}
                >
                    <svg
                        aria-hidden="true"
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >
                        <path d="M3 7h4l2-3h6l2 3h4v13H3z" />
                        <path d="M9 14a3 3 0 1 0 6 0" />
                    </svg>
                    カメラ切替
                </button>
            </div>
        </section>
    )
}
