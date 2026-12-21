import { useMutation } from '@tanstack/react-query'

import { callGas } from '../../../lib/api/fetcher'

/**
 * 決済リンクのメールを、未決済の参加者にもう一度送る（GAS の apiResendPaymentLink）。
 * 同じ参加者には 1 分に 1 回まで（TOO_FREQUENT）。文面はスプレッドシートの「メール文面」の「決済リンクの再送」
 */
export const useResendPaymentLink = (participantId: string) =>
    useMutation({
        mutationFn: () => callGas<{ sentAt: string }>('resend', { pid: participantId }),
    })
