import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { clearPasscode } from '../lib/api/passcode'
import { createQueryClient } from '../lib/react-query'
import { router } from './router'
import { createUnauthenticatedHandler } from './unauthenticated-handler'

const onUnauthenticated = createUnauthenticatedHandler({
    getPathname: () => router.state.location.pathname,
    navigate: (to) => void router.navigate(to, { replace: true }),
    clearCache: () => {
        // パスコードが変わった（スプレッドシートで書き換えた）など。覚えたパスコードを消して入力し直してもらう
        clearPasscode()
        queryClient.clear()
    },
})

const queryClient = createQueryClient(onUnauthenticated)

/** グローバルなプロバイダー（データ取得クライアント等）でラップする */
export const AppProvider = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
)
