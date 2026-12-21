import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { callGas } from '../../../lib/api/fetcher'
import { toParticipantsResponse, type GasSearchResponse } from '../../../lib/api/gas-mappers'
import type { ScannerParticipantsResponse } from '../../../lib/api/types'
import { checkInQueryKeys } from './query-keys'

/** 検索語の文字数（前後の空白を除く）。1 文字の姓（林・森など）でも探せるように 1 文字から */
export const SEARCH_QUERY_MIN_LENGTH = 1
export const SEARCH_QUERY_MAX_LENGTH = 100

/** 検索できる長さの検索語か */
export const isSearchableQuery = (q: string): boolean => q.trim().length >= SEARCH_QUERY_MIN_LENGTH

/**
 * 参加者検索（氏名・参加者 ID の部分一致。GAS の apiSearch。最大 20 件）。検索語が空のときは呼ばない
 */
export const useParticipantSearch = (q: string) => {
    const keyword = q.trim()
    return useQuery({
        queryKey: checkInQueryKeys.search(keyword),
        queryFn: async (): Promise<ScannerParticipantsResponse> =>
            toParticipantsResponse(await callGas<GasSearchResponse>('search', { query: keyword })),
        enabled: isSearchableQuery(keyword),
        // 入力中に一覧が消えてちらつかないよう、次の結果が届くまで前の結果を出す
        placeholderData: keepPreviousData,
    })
}
