import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react'

// Tab で移れる要素。tabindex="-1"（選ばれていないタブなど）は Tab で移れないので除き、
// iframe は Tab で中に入れるので含める（循環の端を正しく判定するため）
const FOCUSABLE = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'textarea:not([disabled])',
    'select:not([disabled])',
    'iframe',
    '[tabindex]',
]
    .map((selector) => `${selector}:not([tabindex="-1"])`)
    .join(', ')

// 背景のスクロールの固定は、重ねて開いたモーダルで数える。
// 同時に閉じたときに、閉じる順番によって固定が残ったり先に外れたりしないよう、最後の 1 つが閉じたときに戻す
let scrollLockCount = 0
let overflowBeforeLock = ''

const lockScroll = () => {
    if (scrollLockCount === 0) {
        overflowBeforeLock = document.body.style.overflow
        document.body.style.overflow = 'hidden'
    }
    scrollLockCount += 1
}

const unlockScroll = () => {
    scrollLockCount -= 1
    if (scrollLockCount === 0) {
        document.body.style.overflow = overflowBeforeLock
    }
}

/**
 * モーダル（メニュー・確認シート）の共通の振る舞い。表示している間だけ使う。
 *
 * - 開いたら initialFocusRef の要素にフォーカスを移し、閉じたら開く前の要素に戻す（DOM から消えていれば戻さない）
 * - 表示中は背景をスクロールさせない
 * - 返す onKeyDown をダイアログの要素に付けると、Esc で onEscape を呼び、Tab のフォーカスをダイアログの中で循環させる
 */
export const useModalDialog = ({
    initialFocusRef,
    onEscape,
}: {
    /** 開いたときにフォーカスを移す要素（開いたときの値だけを使う） */
    initialFocusRef: RefObject<HTMLElement | null>
    onEscape: () => void
}) => {
    const dialogRef = useRef<HTMLDivElement>(null)
    const initialFocus = useRef(initialFocusRef)

    useEffect(() => {
        const previous =
            document.activeElement instanceof HTMLElement ? document.activeElement : null
        initialFocus.current.current?.focus()
        lockScroll()
        return () => {
            unlockScroll()
            if (previous?.isConnected) {
                previous.focus()
            }
        }
    }, [])

    const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === 'Escape') {
            event.preventDefault()
            onEscape()
            return
        }
        if (event.key !== 'Tab' || !dialogRef.current) {
            return
        }
        const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (!first || !last) {
            event.preventDefault()
            return
        }
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
        }
    }

    return { dialogRef, onKeyDown }
}
