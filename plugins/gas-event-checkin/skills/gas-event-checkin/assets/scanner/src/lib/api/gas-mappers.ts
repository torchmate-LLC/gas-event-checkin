import type {
    CheckInParticipant,
    CheckInResponse,
    CheckInResult,
    ParticipantStatus,
    ScannerParticipantsResponse,
} from './types'

/** GAS の参加者ステータス・決済ステータス（Util.gs の STATUS・PAYMENT_STATUS） */
const GAS_STATUS = { attended: '参加済', cancelled: 'キャンセル' } as const
const GAS_PAYMENT_STATUS = { unpaid: '未決済' } as const

/** GAS の受付の結果（WebApp.gs の apiCheckin） */
type GasCheckInResult = 'checked_in' | 'already' | 'unpaid' | 'cancelled' | 'not_found'

/** GAS の apiCheckin の応答（WebApp.gs の checkinView_） */
export type GasCheckInView = {
    result: GasCheckInResult
    participantId?: string
    name?: string
    planName?: string
    amount?: number
    status?: string
    paymentStatus?: string
    checkedInAtIso?: string
    paymentLink?: string
    message?: string
}

/** GAS の apiSearch の応答 */
export type GasSearchResponse = {
    results: {
        participantId: string
        name: string
        planName: string
        status: string
        paymentStatus: string
    }[]
    more: boolean
}

const RESULTS: Record<GasCheckInResult, CheckInResult> = {
    checked_in: 'success',
    already: 'already_checked_in',
    unpaid: 'unpaid',
    cancelled: 'cancelled',
    not_found: 'not_found',
}

/**
 * GAS の 2 つのステータスを、画面の 1 つの状態にする。
 * 決済ステータスが「未決済」でなければ（決済済・無料プランの対象外・空）、決済は済んでいるものとして扱う
 * （GAS も「未決済」のときだけ決済を求める）
 */
export const toParticipantStatus = (status: string, paymentStatus: string): ParticipantStatus => {
    if (status === GAS_STATUS.cancelled) return 'cancelled'
    if (status === GAS_STATUS.attended) return 'checked_in'
    if (paymentStatus === GAS_PAYMENT_STATUS.unpaid) return 'pending_payment'
    return 'paid'
}

export const toCheckInResponse = (view: GasCheckInView): CheckInResponse => {
    const participant: CheckInParticipant | null = view.participantId
        ? {
              id: view.participantId,
              name: view.name ?? '',
              planName: view.planName ?? '',
              amount: view.amount ?? 0,
              status: toParticipantStatus(view.status ?? '', view.paymentStatus ?? ''),
              checkedInAt: view.checkedInAtIso || null,
              paymentLink: view.paymentLink || null,
          }
        : null
    return { result: RESULTS[view.result], participant, message: view.message ?? '' }
}

export const toParticipantsResponse = (res: GasSearchResponse): ScannerParticipantsResponse => ({
    items: res.results.map((r) => ({
        id: r.participantId,
        name: r.name,
        planName: r.planName,
        amount: 0,
        status: toParticipantStatus(r.status, r.paymentStatus),
        checkedInAt: null,
        paymentLink: null,
    })),
    hasMore: res.more,
})

/** 参加者 ID の形（WebApp.gs の normalizePid_ と同じ） */
const PID_PATTERN = /^[A-Z0-9]{1,10}-[A-Z0-9]{8}$/

/**
 * 読み取った QR の値（受付画面の URL「…/exec?pid=…」か、参加者 ID）から参加者 ID を取り出す。
 * 受付用の QR でなければ空文字
 */
export const extractParticipantId = (scanned: string): string => {
    const match = /[?&]pid=([^&#\s]+)/.exec(scanned)
    let value = match?.[1] ?? scanned
    try {
        value = decodeURIComponent(value)
    } catch {
        // そのまま使う
    }
    value = value.trim().toUpperCase()
    return PID_PATTERN.test(value) ? value : ''
}
