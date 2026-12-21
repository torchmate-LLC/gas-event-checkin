import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { checkedInParticipant } from '../../../testing/check-in-fixtures'
import { CheckInResultOverlay } from './CheckInResultOverlay'

const participant = { ...checkedInParticipant, planName: 'VIP' }

describe('CheckInResultOverlay', () => {
    afterEach(() => {
        vi.useRealTimers()
    })

    it('受付完了は氏名・プランを出し、3 秒で自動的に閉じる', () => {
        vi.useFakeTimers()
        const onClose = vi.fn()
        render(
            <CheckInResultOverlay outcome={{ result: 'success', participant }} onClose={onClose} />,
        )

        expect(screen.getByRole('heading', { name: '受付完了' })).toBeInTheDocument()
        expect(screen.getByText('山田 太郎 様')).toBeInTheDocument()
        expect(screen.getByText('VIP')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: '次の受付へ（3）' })).toHaveFocus()

        act(() => vi.advanceTimersByTime(2000))
        expect(onClose).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: '次の受付へ（1）' })).toBeInTheDocument()
        act(() => vi.advanceTimersByTime(1000))
        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('受付済みは受付時刻（JST）を出し、自動では閉じない', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        const onClose = vi.fn()
        render(
            <CheckInResultOverlay
                outcome={{ result: 'already_checked_in', participant }}
                onClose={onClose}
            />,
        )

        expect(screen.getByRole('heading', { name: '受付済みです' })).toBeInTheDocument()
        expect(screen.getByText('12:45 に受付済み')).toBeInTheDocument()
        act(() => vi.advanceTimersByTime(10_000))
        expect(onClose).not.toHaveBeenCalled()

        await userEvent
            .setup({ advanceTimers: vi.advanceTimersByTime })
            .click(screen.getByRole('button', { name: '閉じる' }))
        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it.each([
        ['cancelled', 'キャンセル済みの申込です', '運営スタッフにお繋ぎください'],
        ['not_found', '該当する参加者がいません', 'QR コードをご確認ください'],
        [
            'invalid_format',
            '受付用の QR コードではありません',
            '受付用 QR コードをご提示いただいてください',
        ],
        ['network_error', '通信エラー', 'もう一度読み取ってください'],
        [
            'timeout',
            '応答がありません',
            '受付が済んでいる場合があります。もう一度読み取って結果を確かめてください',
        ],
    ] as const)('%s の表示', (result, title, note) => {
        render(<CheckInResultOverlay outcome={{ result, participant: null }} onClose={vi.fn()} />)
        expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
        expect(screen.getByText(note)).toBeInTheDocument()
    })
})
