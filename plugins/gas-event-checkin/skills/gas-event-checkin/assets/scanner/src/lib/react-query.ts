import { QueryCache, QueryClient, MutationCache } from '@tanstack/react-query'

import { isApiError } from './api/api-error'
import { isTimeoutError } from './api/fetcher'

/**
 * TanStack Query のクライアントを作る。
 * onError には、すべてのクエリ・ミューテーションのエラーを渡す（パスコードの誤りでログイン画面へ戻すなど）。
 */
export const createQueryClient = (onError: (error: unknown) => void) =>
    new QueryClient({
        queryCache: new QueryCache({ onError: (error) => onError(error) }),
        mutationCache: new MutationCache({ onError: (error) => onError(error) }),
        defaultOptions: {
            queries: {
                // GAS が返した失敗（パスコードの誤りなど）とタイムアウトは、再試行しても結果が変わらないので再試行しない。
                // それ以外の失敗（通信断）は 1 回だけ再試行する
                retry: (failureCount, error) =>
                    !isApiError(error) && !isTimeoutError(error) && failureCount < 1,
                refetchOnWindowFocus: false,
                // オフラインでも一時停止せずに送り、失敗を通信エラーとして出す（会場の電波が弱い前提。
                // 一時停止すると、操作が終わらないまま止まり、回線が戻ったときに古い操作が送られる）
                networkMode: 'always',
            },
            mutations: { networkMode: 'always' },
        },
    })
