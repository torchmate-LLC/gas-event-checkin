import { useSyncExternalStore } from 'react'

const subscribe = (callback: () => void) => {
    window.addEventListener('online', callback)
    window.addEventListener('offline', callback)
    return () => {
        window.removeEventListener('online', callback)
        window.removeEventListener('offline', callback)
    }
}

/** 端末がオンラインか（navigator.onLine） */
export const useOnline = (): boolean =>
    useSyncExternalStore(
        subscribe,
        () => navigator.onLine,
        () => true,
    )
