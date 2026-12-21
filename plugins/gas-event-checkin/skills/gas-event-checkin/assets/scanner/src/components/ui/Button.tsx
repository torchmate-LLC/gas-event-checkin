import type { ButtonHTMLAttributes } from 'react'

import { cn } from '../../utils/cn'

type Variant = 'primary' | 'secondary'

const variantClasses: Record<Variant, string> = {
    // 主なボタンは黒いピル型
    primary: 'bg-pill text-white enabled:hover:bg-pill-hover',
    secondary: 'border border-card-line bg-raised text-fg enabled:hover:bg-raised-hover',
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: Variant
}

/**
 * ボタン。当日の操作のため高さ 56px で押しやすくする
 * type の既定値は "button"。フォームの送信ボタンには type="submit" を明示する。
 */
export const Button = ({
    variant = 'primary',
    type = 'button',
    className,
    ...props
}: ButtonProps) => (
    <button
        type={type}
        className={cn(
            'flex h-14 w-full items-center justify-center rounded-full px-4 text-[17px] font-bold',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg',
            'disabled:cursor-not-allowed disabled:opacity-50',
            variantClasses[variant],
            className,
        )}
        {...props}
    />
)
