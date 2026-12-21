import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { callGas } from '../../lib/api/fetcher'
import type { GasSearchResponse } from '../../lib/api/gas-mappers'
import { SearchRoute } from './search'

vi.mock('../../lib/api/fetcher', () => ({ callGas: vi.fn(), isTimeoutError: () => false }))

/** GAS の apiSearch の応答（2 件） */
const gasSearch: GasSearchResponse = {
    results: [
        { participantId: 'ABC-7KQ2M9XA', name: '山田 太郎', planName: '一般', status: '未参加', paymentStatus: '未決済' },
        { participantId: 'ABC-3HX8P2QD', name: '山田 花子', planName: 'VIP', status: '参加済', paymentStatus: '決済済' },
    ],
    more: false,
}
const getScannerParticipants = vi.mocked(callGas)
const ok = <T,>(data: T) => data as never

const setup = (initialEntry = '/search') => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const router = createMemoryRouter(
        [
            { path: '/search', element: <SearchRoute /> },
            { path: '/other', element: <p>other</p> },
        ],
        { initialEntries: [initialEntry] },
    )
    render(
        <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
        </QueryClientProvider>,
    )
    return { router, queryClient, user: userEvent.setup() }
}

describe('SearchRoute', () => {
    beforeEach(() => {
        vi.resetAllMocks()
    })

    it('入力が止まってから検索し、検索語は URL に書かない', async () => {
        getScannerParticipants.mockResolvedValue(ok(gasSearch))
        const { router, user } = setup()

        await user.type(screen.getByRole('searchbox'), '山田')

        expect(await screen.findByText('2 件')).toBeInTheDocument()
        expect(getScannerParticipants).toHaveBeenCalledTimes(1)
        expect(getScannerParticipants).toHaveBeenCalledWith('search', { query: '山田' })
        expect(router.state.location.search).toBe('')
    })

    it('参加者詳細から戻ったら検索語と結果を出し直し、キャッシュを消したら（ログアウト）出さない', async () => {
        getScannerParticipants.mockResolvedValue(ok(gasSearch))
        const { router, queryClient, user } = setup()

        await user.type(screen.getByRole('searchbox'), '山田')
        expect(await screen.findByText('2 件')).toBeInTheDocument()

        await router.navigate('/other')
        expect(await screen.findByText('other')).toBeInTheDocument()
        await router.navigate('/search')
        expect(await screen.findByRole('searchbox')).toHaveValue('山田')
        expect(await screen.findByText('2 件')).toBeInTheDocument()

        await router.navigate('/other')
        expect(await screen.findByText('other')).toBeInTheDocument()
        queryClient.clear()
        await router.navigate('/search')
        expect(await screen.findByRole('searchbox')).toHaveValue('')
    })

    it('検索語を変えたら、新しい結果が届くまで前の結果を出さない', async () => {
        let resolveSecond: (value: never) => void = () => {}
        getScannerParticipants
            .mockResolvedValueOnce(ok(gasSearch))
            .mockReturnValueOnce(new Promise((resolve) => (resolveSecond = resolve)))
        const { user } = setup()
        const input = screen.getByRole('searchbox')

        await user.type(input, '山田')
        expect(await screen.findByText('2 件')).toBeInTheDocument()

        await user.clear(input)
        await user.type(input, '山本')
        expect(await screen.findByText('検索しています…')).toBeInTheDocument()
        await vi.waitFor(() => expect(getScannerParticipants).toHaveBeenCalledTimes(2))
        expect(screen.queryByText('2 件')).not.toBeInTheDocument()
        expect(screen.queryByRole('link', { name: /山田 太郎/ })).not.toBeInTheDocument()

        resolveSecond(ok({ results: [], more: false }))
        expect(await screen.findByText('該当する参加者がいません')).toBeInTheDocument()
    })
})
