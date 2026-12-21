/**
 * GAS の API の失敗（{ ok: false, error, code? }）を表す例外。
 * パスコードの誤り（PASSCODE_INVALID）は code: 'UNAUTHENTICATED' にする（ログイン画面へ戻す）。
 */
export class ApiError extends Error {
    readonly code: string

    constructor(code: string, message: string) {
        super(message)
        this.name = 'ApiError'
        this.code = code
    }
}

export const isApiError = (error: unknown): error is ApiError => error instanceof ApiError

/** パスコードが正しくない・消えた（ログイン画面へ戻す対象） */
export const isUnauthenticatedError = (error: unknown): boolean =>
    isApiError(error) && error.code === 'UNAUTHENTICATED'
