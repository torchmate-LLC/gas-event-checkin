import { useEffect } from 'react'

/**
 * 表示している間、画面がスリープしないようにする（Screen Wake Lock API。対応端末だけ）。
 * タブを離れると解除されるため、戻ってきたら取り直す。
 */
export const useWakeLock = (): void => {
    useEffect(() => {
        if (!('wakeLock' in navigator)) {
            return
        }
        let sentinel: WakeLockSentinel | null = null
        let isActive = true
        const request = async () => {
            if (document.visibilityState !== 'visible') {
                return
            }
            try {
                const next = await navigator.wakeLock.request('screen')
                if (isActive) {
                    sentinel = next
                } else {
                    void next.release()
                }
            } catch {
                // 省電力モードなどで取れなくても、受付は続けられる
            }
        }
        void request()
        document.addEventListener('visibilitychange', request)
        return () => {
            isActive = false
            document.removeEventListener('visibilitychange', request)
            void sentinel?.release()
        }
    }, [])
}
