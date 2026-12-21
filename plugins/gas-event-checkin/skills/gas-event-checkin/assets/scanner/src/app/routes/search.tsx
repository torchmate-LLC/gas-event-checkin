import { useEffect, useState } from 'react'

import { useSearchInputMemory } from '../../features/check-ins/api/search-input'
import {
    isSearchableQuery,
    useParticipantSearch,
} from '../../features/check-ins/api/search-participants'
import { ParticipantSearchScreen } from '../../features/check-ins/components/ParticipantSearchScreen'
import { useDebouncedValue } from '../../hooks/use-debounced-value'

/** 入力が止まってから検索するまでの時間 */
const SEARCH_DEBOUNCE_MS = 400

/**
 * 参加者検索。
 *
 * 入力中の値はこの画面の state に持つ。デバウンス後の検索語を覚えておき（useSearchInputMemory。URL には書かない）、
 * 参加者詳細から戻ったときに検索語と結果を出し直す。
 */
export const SearchRoute = () => {
    const memory = useSearchInputMemory()
    const [query, setQuery] = useState(memory.read)
    const debounced = useDebouncedValue(query, SEARCH_DEBOUNCE_MS)
    const search = useParticipantSearch(debounced)
    const isSearchable = isSearchableQuery(query)
    // 入力中（デバウンス前）・前の検索語の結果を待っている間は、結果を出さずに「検索しています…」を出す
    // （別の検索語の結果を今の結果と取り違えないため）
    const isSettled =
        debounced === query && isSearchableQuery(debounced) && !search.isPlaceholderData

    const { remember } = memory
    useEffect(() => {
        remember(debounced)
    }, [debounced, remember])

    return (
        <ParticipantSearchScreen
            query={query}
            onQueryChange={setQuery}
            isSearchable={isSearchable}
            result={isSettled ? search.data : undefined}
            isLoading={!isSettled || search.isPending}
            isError={isSettled && search.isError}
            onRetry={() => void search.refetch()}
        />
    )
}
