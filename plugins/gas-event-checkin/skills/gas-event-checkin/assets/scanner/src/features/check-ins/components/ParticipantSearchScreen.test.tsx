import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { searchResponse } from '../../../testing/check-in-fixtures'
import {
    ParticipantSearchScreen,
    type ParticipantSearchScreenProps,
} from './ParticipantSearchScreen'

const setup = (props: Partial<ParticipantSearchScreenProps> = {}) => {
    const handlers = { onQueryChange: vi.fn(), onRetry: vi.fn() }
    render(
        <MemoryRouter>
            <ParticipantSearchScreen
                query=""
                isSearchable={false}
                result={undefined}
                isLoading={false}
                isError={false}
                {...handlers}
                {...props}
            />
        </MemoryRouter>,
    )
    return { ...handlers, user: userEvent.setup() }
}

describe('ParticipantSearchScreen', () => {
    it('表示時に検索欄にフォーカスし、未入力では案内だけを出す', async () => {
        const { onQueryChange, user } = setup()
        const input = screen.getByRole('searchbox', { name: '氏名または参加者 ID で検索' })

        expect(input).toHaveFocus()
        expect(screen.getByText(/入力して検索します/)).toBeInTheDocument()
        await user.type(input, 'y')
        expect(onQueryChange).toHaveBeenCalledWith('y')
    })

    it('結果の件数・ステータス・参加者 ID を出し、行から参加者詳細へ移る', () => {
        setup({ query: '山田', isSearchable: true, result: searchResponse })

        expect(screen.getByText('2 件')).toBeInTheDocument()
        const link = screen.getByRole('link', { name: /山田 太郎/ })
        expect(link).toHaveAttribute('href', `/participants/${searchResponse.items[0]?.id}`)
        expect(link).toHaveTextContent('未決済')
        expect(link).toHaveTextContent('ABC-7KQ2M9XA ・ 一般')
        expect(screen.getByRole('link', { name: /山田 花子/ })).toHaveTextContent('参加済み')
    })

    it('0 件の表示', () => {
        setup({ query: 'zz', isSearchable: true, result: { items: [], hasMore: false } })
        expect(screen.getByText('該当する参加者がいません')).toBeInTheDocument()
    })

    it('21 件以上あれば絞り込みを促す', () => {
        setup({ query: '山田', isSearchable: true, result: { ...searchResponse, hasMore: true } })
        expect(screen.getByText('さらに絞り込んでください')).toBeInTheDocument()
    })

    it('通信エラーでは再試行できる', async () => {
        const { onRetry, user } = setup({ query: '山田', isSearchable: true, isError: true })

        expect(screen.getByRole('alert')).toHaveTextContent('通信エラーが発生しました')
        await user.click(screen.getByRole('button', { name: '再試行' }))
        expect(onRetry).toHaveBeenCalled()
    })
})
