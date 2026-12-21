import { isApiError } from '../../../lib/api/api-error'

/** 参加者詳細の操作のメッセージ */
export const OPERATION_MESSAGES = {
    statusChanged: '参加者の状態が変わりました。もう一度受付してください',
    tooFrequent: '1 分以上空けてから再送してください',
    noEmail: 'メールアドレスが登録されていないため送れません。「決済リンクの QR を表示」をお使いください',
    mailQuota:
        '今日のメールの送信上限に達しました。「決済リンクの QR を表示」をお使いください',
    network: '通信エラーが発生しました',
} as const

/**
 * 参加者詳細の操作（決済リンクの再送・参加受付）の失敗を、画面に出すメッセージと、再試行を出すか（通信エラー）にする。
 * パスコードの誤り（UNAUTHENTICATED）はログイン画面へ戻すため、ここでは扱わない。
 */
export const operationErrorMessage = (error: unknown): { message: string; canRetry: boolean } => {
    if (isApiError(error)) {
        switch (error.code) {
            case 'INVALID_STATUS':
            case 'NOT_FOUND':
                return { message: OPERATION_MESSAGES.statusChanged, canRetry: false }
            case 'TOO_FREQUENT':
                return { message: OPERATION_MESSAGES.tooFrequent, canRetry: false }
            case 'NO_EMAIL':
                return { message: OPERATION_MESSAGES.noEmail, canRetry: false }
            case 'MAIL_QUOTA':
                return { message: OPERATION_MESSAGES.mailQuota, canRetry: false }
            case 'GAS_ERROR':
                // GAS が返したメッセージ（パスコードの失敗が続いたときの停止など）をそのまま出す
                return { message: error.message, canRetry: true }
        }
    }
    return { message: OPERATION_MESSAGES.network, canRetry: true }
}
