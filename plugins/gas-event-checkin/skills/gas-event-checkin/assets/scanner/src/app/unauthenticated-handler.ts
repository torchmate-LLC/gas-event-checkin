import { isUnauthenticatedError } from '../lib/api/api-error'

/**
 * どの API でもパスコードの誤り（UNAUTHENTICATED）になったら、パスコードとキャッシュを消してログイン画面へ戻すハンドラを作る。
 * ログイン画面にいるときは何もしない（ログイン画面が自分でメッセージを出す）。
 */
export const createUnauthenticatedHandler =
    (deps: { getPathname: () => string; navigate: (to: string) => void; clearCache: () => void }) =>
    (error: unknown): void => {
        if (!isUnauthenticatedError(error) || deps.getPathname() === '/login') {
            return
        }
        deps.clearCache()
        deps.navigate('/login')
    }
