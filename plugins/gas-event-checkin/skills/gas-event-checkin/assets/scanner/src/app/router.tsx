import { createBrowserRouter, Navigate } from 'react-router'

import { LoginRoute } from './routes/login'
import { ParticipantDetailRoute } from './routes/participant-detail'
import { ProtectedLayout } from './routes/protected-layout'
import { ScanRoute } from './routes/scan'
import { SearchRoute } from './routes/search'

export const router = createBrowserRouter([
    // ログイン（スタッフのパスコード）
    { path: '/login', element: <LoginRoute /> },
    {
        element: <ProtectedLayout />,
        children: [
            // QR スキャン（受付結果はこの上のオーバーレイ）
            { path: '/', element: <ScanRoute /> },
            // 参加者検索
            { path: '/search', element: <SearchRoute /> },
            // 参加者詳細（検索結果・未決済の受付結果から。データは画面遷移の state で渡す）
            { path: '/participants/:id', element: <ParticipantDetailRoute /> },
        ],
    },
    { path: '*', element: <Navigate to="/" replace /> },
])
