import { env } from '../../config/env'
import { ApiError } from './api-error'
import { getPasscode } from './passcode'

/**
 * API の呼び出しがタイムアウトで中断されたか。
 * 古いブラウザは本文の読み込み中の中断を AbortError で投げるため、AbortError もタイムアウトとして扱う
 * （このアプリは、タイムアウト以外で API の呼び出しを中断しない）
 */
export const isTimeoutError = (error: unknown): boolean =>
    error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')

/** API の応答を待つ上限（ミリ秒）。GAS は起動に数秒かかることがあるため長めにとる */
export const API_TIMEOUT_MS = 30_000

/** API_TIMEOUT_MS で中断する signal（AbortSignal.timeout が無い古いブラウザ（iOS 15 など）は AbortController で作る） */
const createTimeoutSignal = (): AbortSignal => {
    if (typeof AbortSignal.timeout === 'function') {
        return AbortSignal.timeout(API_TIMEOUT_MS)
    }
    const controller = new AbortController()
    setTimeout(
        () => controller.abort(new DOMException('API の応答がありません', 'TimeoutError')),
        API_TIMEOUT_MS,
    )
    return controller.signal
}

/** GAS の API の名前（WebApp.gs の staffApiResponse_） */
export type GasApiName = 'verify' | 'checkin' | 'search' | 'stats' | 'resend'

type GasResponse<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }

/**
 * 受付の Web アプリ（GAS）の API を呼ぶ。POST {gasUrl}?api={name}、本文は JSON でパスコードを含める。
 *
 * - Content-Type を text/plain にして、CORS の事前確認（OPTIONS。GAS は受けられない）を避ける
 * - GAS は 302 で script.googleusercontent.com に転送して応答を返す。fetch は転送を GET で追う（CORS は許可されている）
 * - Cookie は送らない（GAS の Web アプリはアクセス「全員」。スタッフかどうかはパスコードで確かめる）
 * - 応答が API_TIMEOUT_MS 返らなければ打ち切る（電波の弱い会場で、受付の画面が止まったままにならないように）
 * - 失敗（ok: false）は ApiError にする。パスコードの誤りは code: 'UNAUTHENTICATED'
 *
 * passcode を渡さなければ、この端末に覚えたパスコードを送る。
 */
export const callGas = async <T>(
    api: GasApiName,
    payload: Record<string, unknown> = {},
    passcode: string = getPasscode(),
): Promise<T> => {
    const timeout = createTimeoutSignal()
    let res: Response
    try {
        res = await fetch(`${env.gasUrl}?api=${encodeURIComponent(api)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ ...payload, passcode }),
            signal: timeout,
            credentials: 'omit',
        })
    } catch (error) {
        // 古いブラウザは中断の理由（TimeoutError）を使わず AbortError で失敗するため、タイムアウトの失敗は TimeoutError に揃える
        if (timeout.aborted && !(error instanceof DOMException && error.name === 'TimeoutError')) {
            throw new DOMException('API の応答がありません', 'TimeoutError')
        }
        throw error
    }
    let json: GasResponse<T>
    try {
        json = (await res.json()) as GasResponse<T>
    } catch {
        // GAS の権限が未承認・デプロイの誤りなどで、JSON ではない画面が返った
        throw new ApiError('UNKNOWN_ERROR', '受付システムから正しい応答がありませんでした')
    }
    if (!json.ok) {
        if (json.error === 'PASSCODE_INVALID') {
            throw new ApiError('UNAUTHENTICATED', 'パスコードが正しくありません')
        }
        throw new ApiError(json.code ?? 'GAS_ERROR', json.error)
    }
    return json.data
}
