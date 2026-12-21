import { isApiError, isUnauthenticatedError } from '../../../lib/api/api-error'

export const LOGIN_MESSAGES = {
    empty: 'パスコードを入力してください',
    invalidPasscode: 'パスコードが正しくありません',
    network: '通信エラーが発生しました',
} as const

/**
 * ログインの失敗を、画面に出すメッセージにする。
 * - パスコードの誤り
 * - GAS が返したメッセージ（続けて失敗したときの停止「…しばらく受付を止めています」など）はそのまま出す
 * - それ以外（通信断・GAS の権限が未承認など）は通信エラー
 */
export const loginErrorMessage = (error: unknown): string => {
    if (isUnauthenticatedError(error)) {
        return LOGIN_MESSAGES.invalidPasscode
    }
    if (isApiError(error) && error.code === 'GAS_ERROR') {
        return error.message
    }
    return LOGIN_MESSAGES.network
}
