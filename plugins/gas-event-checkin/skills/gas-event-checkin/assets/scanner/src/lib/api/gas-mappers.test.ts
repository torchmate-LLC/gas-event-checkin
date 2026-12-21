import { describe, expect, it } from 'vitest'

import {
    extractParticipantId,
    toCheckInResponse,
    toParticipantStatus,
    toParticipantsResponse,
} from './gas-mappers'

describe('extractParticipantId', () => {
    it.each([
        ['https://script.google.com/macros/s/AKfy/exec?pid=ABC-7KQ2M9XA', 'ABC-7KQ2M9XA'],
        ['https://script.google.com/a/macros/example.jp/s/AKfy/exec?x=1&pid=abc-7kq2m9xa#top', 'ABC-7KQ2M9XA'],
        [' ABC-7KQ2M9XA ', 'ABC-7KQ2M9XA'],
        ['https://example.com/', ''],
        ['ABC-123', ''],
        ['', ''],
    ])('%s → %s', (scanned, expected) => {
        expect(extractParticipantId(scanned)).toBe(expected)
    })
})

describe('toParticipantStatus', () => {
    it.each([
        ['キャンセル', '決済済', 'cancelled'],
        ['参加済', '決済済', 'checked_in'],
        ['未参加', '未決済', 'pending_payment'],
        ['未参加', '決済済', 'paid'],
        ['未参加', '対象外', 'paid'],
        ['未参加', '', 'paid'],
    ] as const)('%s・%s → %s', (status, payment, expected) => {
        expect(toParticipantStatus(status, payment)).toBe(expected)
    })
})

describe('toCheckInResponse', () => {
    it('未決済の結果は決済リンク・金額を持つ参加者にする', () => {
        expect(
            toCheckInResponse({
                result: 'unpaid',
                participantId: 'ABC-7KQ2M9XA',
                name: '山田 太郎',
                planName: '一般',
                amount: 3000,
                status: '未参加',
                paymentStatus: '未決済',
                checkedInAtIso: '',
                paymentLink: 'https://buy.stripe.com/x',
                message: '',
            }),
        ).toEqual({
            result: 'unpaid',
            participant: {
                id: 'ABC-7KQ2M9XA',
                name: '山田 太郎',
                planName: '一般',
                amount: 3000,
                status: 'pending_payment',
                checkedInAt: null,
                paymentLink: 'https://buy.stripe.com/x',
            },
            message: '',
        })
    })

    it('GAS の結果の名前を画面の結果にする', () => {
        expect(toCheckInResponse({ result: 'checked_in', participantId: 'A-1' }).result).toBe('success')
        expect(toCheckInResponse({ result: 'already', participantId: 'A-1' }).result).toBe(
            'already_checked_in',
        )
        expect(toCheckInResponse({ result: 'not_found' })).toEqual({
            result: 'not_found',
            participant: null,
            message: '',
        })
    })
})

describe('toParticipantsResponse', () => {
    it('検索結果を一覧の形にする', () => {
        const res = toParticipantsResponse({
            results: [
                {
                    participantId: 'ABC-7KQ2M9XA',
                    name: '山田 太郎',
                    planName: '一般',
                    status: '未参加',
                    paymentStatus: '未決済',
                },
            ],
            more: true,
        })
        expect(res.hasMore).toBe(true)
        expect(res.items[0]).toMatchObject({ id: 'ABC-7KQ2M9XA', status: 'pending_payment' })
    })
})
