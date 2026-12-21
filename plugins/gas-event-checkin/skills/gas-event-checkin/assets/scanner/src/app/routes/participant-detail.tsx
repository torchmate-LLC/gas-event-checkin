import { Navigate, useLocation, useNavigate, useParams } from 'react-router'

import {
    ParticipantDetailScreen,
    type ParticipantDetailState,
} from '../../features/check-ins/components/ParticipantDetailScreen'

const isDetailState = (value: unknown): value is ParticipantDetailState =>
    typeof value === 'object' &&
    value !== null &&
    'participant' in value &&
    ((value as { from?: unknown }).from === 'scan' ||
        (value as { from?: unknown }).from === 'search')

/**
 * 参加者詳細。GAS には参加者詳細を返す API が無いので、検索結果・受付の結果を画面遷移の state で受け取って出す。
 * state が無いとき（URL を直接開いた・再読み込みした）は検索に戻す
 */
export const ParticipantDetailRoute = () => {
    const { id } = useParams()
    const location = useLocation()
    const navigate = useNavigate()
    const state: unknown = location.state
    if (!id || !isDetailState(state) || state.participant.id !== id) {
        return <Navigate to="/search" replace />
    }
    return (
        <ParticipantDetailScreen
            // 参加者が変わったら、画面の状態（お知らせ・QR の表示）を作り直す
            key={id}
            initial={state}
            onCheckInComplete={() => void navigate('/', { replace: true })}
        />
    )
}
