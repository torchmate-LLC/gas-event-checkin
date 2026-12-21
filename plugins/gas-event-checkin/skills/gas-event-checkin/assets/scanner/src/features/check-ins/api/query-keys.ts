/** 受付・参加者のクエリキー（ログアウトでまとめて消す） */
export const checkInQueryKeys = {
    all: ['scanner'] as const,
    stats: () => ['scanner', 'stats'] as const,
    search: (q: string) => ['scanner', 'participants', 'search', q] as const,
    /** 最後に検索した語（参加者詳細から戻ったときに出し直す。search-input.ts） */
    searchInput: () => ['scanner', 'participants', 'search-input'] as const,
}
