import type {
    CheckInParticipant,
    CheckInStatsResponse,
    ScannerParticipantsResponse,
} from '../lib/api/types'

/** テスト用の参加者（未決済。未決済の受付結果なので決済リンクを持つ） */
export const unpaidParticipant: CheckInParticipant = {
    id: 'ABC-7KQ2M9XA',
    name: '山田 太郎',
    planName: '一般',
    amount: 3000,
    status: 'pending_payment',
    checkedInAt: null,
    paymentLink: 'https://buy.stripe.com/test_sample',
}

export const paidParticipant: CheckInParticipant = {
    ...unpaidParticipant,
    status: 'paid',
    paymentLink: null,
}

export const checkedInParticipant: CheckInParticipant = {
    ...paidParticipant,
    status: 'checked_in',
    checkedInAt: '2027-02-20T03:45:00.000Z',
}

export const searchResponse: ScannerParticipantsResponse = {
    items: [
        { ...unpaidParticipant, amount: 0, paymentLink: null },
        {
            id: 'ABC-3HX8P2QD',
            name: '山田 花子',
            planName: 'VIP',
            amount: 0,
            status: 'checked_in',
            checkedInAt: null,
            paymentLink: null,
        },
    ],
    hasMore: false,
}

export const statsResponse: CheckInStatsResponse = {
    total: { active: 78, paid: 70, checkedIn: 42 },
    plans: [
        { planId: 'general', planName: '一般', active: 60, paid: 54, checkedIn: 30 },
        { planId: 'vip', planName: 'VIP', active: 18, paid: 16, checkedIn: 12 },
    ],
}
