import type { ParticipantStatus } from '../../../lib/api/types'

/** ステータスの表示名とバッジの色 */
export const PARTICIPANT_STATUS_BADGES: Record<
    ParticipantStatus,
    { label: string; className: string }
> = {
    pending_payment: { label: '未決済', className: 'bg-amber-100 text-amber-800' },
    paid: { label: '決済済み', className: 'bg-green-100 text-green-800' },
    checked_in: { label: '参加済み', className: 'bg-blue-100 text-blue-800' },
    cancelled: { label: 'キャンセル', className: 'bg-gray-200 text-gray-700' },
}
