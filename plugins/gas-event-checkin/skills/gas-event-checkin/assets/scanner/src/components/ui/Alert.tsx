import type { ReactNode } from 'react'

import { cn } from '../../utils/cn'

type Variant = 'error' | 'info'

const variantClasses: Record<Variant, string> = {
    error: 'bg-danger-soft text-danger-ink',
    info: 'bg-info-soft text-info-ink',
}

export type AlertProps = {
    variant?: Variant
    className?: string
    children: ReactNode
}

/**
 * メッセージの表示領域。error は role="alert"（表示した時点で読み上げる）、info は role="status"。
 * role="status" は内容が入った状態で追加しても読み上げられないことがあるため、
 * info を読み上げたいときは Alert を常に描画しておき、children だけを差し替える。
 */
export const Alert = ({ variant = 'error', className, children }: AlertProps) => (
    <div
        role={variant === 'error' ? 'alert' : 'status'}
        className={cn(
            'rounded-lg px-3 py-2.5 text-[13px] leading-relaxed',
            variantClasses[variant],
            className,
        )}
    >
        {children}
    </div>
)
