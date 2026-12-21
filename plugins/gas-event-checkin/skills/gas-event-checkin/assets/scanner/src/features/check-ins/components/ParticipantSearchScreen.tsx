import { useEffect, useRef } from 'react'
import { Link } from 'react-router'

import type { ScannerParticipantsResponse } from '../../../lib/api/types'
import { cn } from '../../../utils/cn'
import { SEARCH_QUERY_MAX_LENGTH } from '../api/search-participants'
import { PARTICIPANT_STATUS_BADGES } from '../utils/participant-status'
import type { ParticipantDetailState } from './ParticipantDetailScreen'

export type ParticipantSearchScreenProps = {
    /** 入力中の検索語 */
    query: string
    onQueryChange: (query: string) => void
    /** 検索を送る長さか（前後の空白を除いて 1 文字以上） */
    isSearchable: boolean
    /** 検索結果。検索していない・最初の結果を待っている間は undefined */
    result: ScannerParticipantsResponse | undefined
    /** 検索中（最初の結果を待っている） */
    isLoading: boolean
    /** 検索に失敗した（通信エラーなど） */
    isError: boolean
    onRetry: () => void
}

/**
 * 参加者検索（氏名・参加者 ID）。未入力時は一覧を出さず、案内だけを出す。行全体がタップ領域で、参加者詳細へ移る。
 */
export const ParticipantSearchScreen = ({
    query,
    onQueryChange,
    isSearchable,
    result,
    isLoading,
    isError,
    onRetry,
}: ParticipantSearchScreenProps) => {
    const inputRef = useRef<HTMLInputElement>(null)

    // 画面表示時に検索欄にフォーカスする
    useEffect(() => {
        inputRef.current?.focus()
    }, [])

    return (
        <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
            <header className="flex flex-col gap-3.5 p-4">
                <Link
                    to="/"
                    className="flex min-h-10 items-center self-start rounded-full bg-raised pr-4 pl-3 text-sm font-medium text-fg shadow-[0_1px_2px_rgb(17_19_24/0.06)] hover:bg-raised-hover focus-visible:outline-2 focus-visible:outline-fg"
                >
                    ‹ スキャンに戻る
                </Link>
                <h1 className="text-[28px] font-bold tracking-tight">参加者検索</h1>
                <label className="flex h-13.5 items-center gap-2.5 rounded-full bg-raised px-4.5 shadow-card focus-within:outline-2 focus-within:outline-fg">
                    <SearchIcon className="text-fg-subtle" />
                    <input
                        ref={inputRef}
                        type="search"
                        value={query}
                        onChange={(event) => onQueryChange(event.target.value)}
                        maxLength={SEARCH_QUERY_MAX_LENGTH}
                        placeholder="氏名または参加者 ID"
                        aria-label="氏名または参加者 ID で検索"
                        enterKeyHint="search"
                        className="min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-fg-subtle"
                    />
                </label>
            </header>

            {!isSearchable ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 px-10 pb-30 text-center text-fg-subtle">
                    <span className="flex size-18 items-center justify-center rounded-full bg-raised">
                        <SearchIcon className="size-8 text-fg-subtle" strokeWidth={1.8} />
                    </span>
                    <p className="text-sm leading-relaxed">
                        氏名または参加者 ID を
                        <br />
                        入力して検索します
                    </p>
                </div>
            ) : (
                <SearchResult
                    result={result}
                    isLoading={isLoading}
                    isError={isError}
                    onRetry={onRetry}
                />
            )}
        </main>
    )
}

const SearchResult = ({
    result,
    isLoading,
    isError,
    onRetry,
}: Pick<ParticipantSearchScreenProps, 'result' | 'isLoading' | 'isError' | 'onRetry'>) => {
    if (isError) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 px-4 py-8 text-center">
                <p className="text-sm">通信エラーが発生しました</p>
                <button
                    type="button"
                    onClick={onRetry}
                    className="h-12 rounded-full border border-card-line bg-raised px-6 text-base focus-visible:outline-2 focus-visible:outline-fg"
                >
                    再試行
                </button>
            </div>
        )
    }
    if (isLoading || !result) {
        return (
            <p role="status" className="px-4 text-[13px] text-fg-subtle">
                検索しています…
            </p>
        )
    }
    return (
        <>
            <p role="status" className="px-4 pb-2 text-[13px] text-fg-subtle">
                {result.items.length > 0 ? `${result.items.length} 件` : '該当する参加者がいません'}
            </p>
            {result.items.length > 0 && (
                <ul className="flex flex-col gap-2.5 px-4 pb-6">
                    {result.items.map((item) => {
                        const badge = PARTICIPANT_STATUS_BADGES[item.status]
                        const state: ParticipantDetailState = { from: 'search', participant: item }
                        return (
                            <li key={item.id}>
                                <Link
                                    to={`/participants/${encodeURIComponent(item.id)}`}
                                    state={state}
                                    className="flex min-h-19 items-center gap-3 rounded-[22px] bg-card py-3.5 pr-3.5 pl-4 shadow-card hover:bg-raised-hover focus-visible:outline-2 focus-visible:outline-fg"
                                >
                                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                                        <span className="flex items-center gap-2">
                                            <span className="text-[17px] font-bold">
                                                {item.name}
                                            </span>
                                            <span
                                                className={cn(
                                                    'rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
                                                    badge.className,
                                                )}
                                            >
                                                {badge.label}
                                            </span>
                                        </span>
                                        <span className="text-[13px] break-all text-fg-muted">
                                            {item.id} ・ {item.planName}
                                        </span>
                                    </span>
                                    <span
                                        aria-hidden="true"
                                        className="flex size-9 flex-none items-center justify-center rounded-full bg-pill text-white"
                                    >
                                        <svg
                                            width="18"
                                            height="18"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2.2"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        >
                                            <path d="M9 6l6 6-6 6" />
                                        </svg>
                                    </span>
                                </Link>
                            </li>
                        )
                    })}
                </ul>
            )}
            {result.hasMore && (
                <p className="px-4 pb-6 text-[13px] text-fg-muted">さらに絞り込んでください</p>
            )}
        </>
    )
}

const SearchIcon = ({
    className,
    strokeWidth = 2,
}: {
    className?: string
    strokeWidth?: number
}) => (
    <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        className={cn('size-5 flex-none', className)}
    >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-4-4" />
    </svg>
)
