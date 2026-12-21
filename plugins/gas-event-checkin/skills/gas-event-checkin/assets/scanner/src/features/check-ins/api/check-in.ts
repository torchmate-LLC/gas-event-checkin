import { useMutation, useQueryClient } from '@tanstack/react-query'

import { callGas } from '../../../lib/api/fetcher'
import {
    extractParticipantId,
    toCheckInResponse,
    type GasCheckInView,
} from '../../../lib/api/gas-mappers'
import type { CheckInResponse } from '../../../lib/api/types'
import { checkInQueryKeys } from './query-keys'

/** GAS の apiCheckin を呼ぶ。未決済なら、GAS がその場で決済サービスに問い合わせ、決済リンクを返す */
export const checkInParticipant = async (participantId: string): Promise<CheckInResponse> =>
    toCheckInResponse(await callGas<GasCheckInView>('checkin', { pid: participantId }))

/**
 * 受付（QR・手動）。業務の結果（受付済み・未決済など）は result で返る。受付できたら受付状況を取り直す。
 * 引数は読み取った QR の値か参加者 ID。受付用の QR でなければ、GAS を呼ばずに invalid_format を返す
 */
export const useCheckIn = () => {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (scannedValue: string): Promise<CheckInResponse> => {
            const participantId = extractParticipantId(scannedValue)
            if (!participantId) {
                return { result: 'invalid_format', participant: null, message: '' }
            }
            return checkInParticipant(participantId)
        },
        onSuccess: (data) => {
            if (data.result === 'success') {
                void queryClient.invalidateQueries({ queryKey: checkInQueryKeys.stats() })
            }
        },
    })
}
