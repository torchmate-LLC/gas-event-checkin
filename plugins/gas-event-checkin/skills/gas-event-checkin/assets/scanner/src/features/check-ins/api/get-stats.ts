import { useQuery } from '@tanstack/react-query'

import { callGas } from '../../../lib/api/fetcher'
import type { CheckInStatsResponse } from '../../../lib/api/types'
import { checkInQueryKeys } from './query-keys'

/** 受付状況を取り直す間隔 */
const STATS_REFETCH_INTERVAL_MS = 60 * 1000

/** 受付状況（全体・プラン別の件数。GAS の apiStats）。60 秒ごとに取り直す */
export const useCheckInStats = () =>
    useQuery({
        queryKey: checkInQueryKeys.stats(),
        queryFn: () => callGas<CheckInStatsResponse>('stats'),
        refetchInterval: STATS_REFETCH_INTERVAL_MS,
    })
