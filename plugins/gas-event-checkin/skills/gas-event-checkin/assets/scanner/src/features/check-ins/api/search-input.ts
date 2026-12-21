import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { checkInQueryKeys } from './query-keys'

const SEARCH_INPUT_KEY = checkInQueryKeys.searchInput()

/**
 * 最後に検索した語を覚えておく（参加者詳細から検索に戻ったときに、検索語と結果を出し直す。）。
 *
 * 検索語には氏名・メールアドレスが入るため、URL・ブラウザの履歴には残さず、TanStack Query のキャッシュに持つ。
 * ログアウト・セッション切れでキャッシュをまとめて消す（queryClient.clear）ときに、一緒に消える。
 */
export const useSearchInputMemory = () => {
    const queryClient = useQueryClient()

    const read = useCallback(
        () => queryClient.getQueryData<string>(SEARCH_INPUT_KEY) ?? '',
        [queryClient],
    )
    const remember = useCallback(
        (q: string) => {
            // 使う画面が無い間も、ログアウトまで残す
            queryClient.setQueryDefaults(SEARCH_INPUT_KEY, { gcTime: Infinity })
            queryClient.setQueryData(SEARCH_INPUT_KEY, q)
        },
        [queryClient],
    )
    return { read, remember }
}
