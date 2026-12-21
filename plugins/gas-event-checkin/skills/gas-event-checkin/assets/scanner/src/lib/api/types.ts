/**
 * 画面で使う受付のデータの型。GAS の API（WebApp.gs の staffApiResponse_）の応答を、lib/api/gas-mappers.ts でこの形にする。
 */

/** 参加者の状態（GAS の参加者ステータス・決済ステータスから決める。lib/api/gas-mappers.ts） */
export type ParticipantStatus = 'pending_payment' | 'paid' | 'checked_in' | 'cancelled'

/** 受付の結果 */
export type CheckInResult =
    | 'success'
    | 'already_checked_in'
    | 'unpaid'
    | 'cancelled'
    | 'not_found'
    | 'invalid_format'

/** 受付の結果・検索から参加者詳細に渡す参加者 */
export type CheckInParticipant = {
    /** 参加者 ID（例：ABC-7KQ2M9XA） */
    id: string
    name: string
    planName: string
    /** 申込時の金額（円）。無料・分からないときは 0 */
    amount: number
    status: ParticipantStatus
    /** 受付日時（ISO 8601）。受付していなければ null */
    checkedInAt: string | null
    /** 決済リンク（未決済の受付の結果にだけ入る） */
    paymentLink: string | null
}

export type CheckInResponse = {
    result: CheckInResult
    /** not_found・invalid_format のとき null */
    participant: CheckInParticipant | null
    /** GAS からの補足（決済サービスへの問い合わせの失敗など） */
    message: string
}

export type ScannerParticipantsResponse = {
    items: CheckInParticipant[]
    /** 21 件以上一致した */
    hasMore: boolean
}

export type CheckInCounts = { active: number; paid: number; checkedIn: number }

export type CheckInStatsResponse = {
    total: CheckInCounts
    plans: (CheckInCounts & { planId: string; planName: string })[]
}
