import { useId, useRef, type ReactNode } from 'react'

import { useModalDialog } from '../../hooks/use-modal-dialog'

export type SheetProps = {
    title: string
    children: ReactNode
    onClose: () => void
}

/**
 * 画面の下から出すシート（メニュー・確認。表示している間だけ描画する）。
 * 開いたら先頭のボタン（✕）にフォーカスを移し、閉じたら開く前の要素に戻す。Esc・背景のタップで閉じる。
 * 中身は白地に濃い文字。
 */
export const Sheet = ({ title, children, onClose }: SheetProps) => {
    const titleId = useId()
    const closeRef = useRef<HTMLButtonElement>(null)
    const { dialogRef, onKeyDown } = useModalDialog({
        initialFocusRef: closeRef,
        onEscape: onClose,
    })

    return (
        <div
            className="fixed inset-0 z-40 flex items-end justify-center bg-black/60"
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    onClose()
                }
            }}
        >
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                onKeyDown={onKeyDown}
                className="flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-[28px] bg-white px-5 pt-4 pb-6 text-ink"
            >
                <div className="flex items-start gap-3">
                    <h2
                        id={titleId}
                        className="min-w-0 flex-1 pt-2 text-base leading-normal font-bold"
                    >
                        {title}
                    </h2>
                    <button
                        ref={closeRef}
                        type="button"
                        aria-label="閉じる"
                        onClick={onClose}
                        className="flex size-11 flex-none items-center justify-center rounded-full text-ink-muted hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-accent"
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
                            <path d="M6 6l12 12M18 6L6 18" />
                        </svg>
                    </button>
                </div>
                {children}
            </div>
        </div>
    )
}
