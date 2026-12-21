import { Navigate, Outlet } from 'react-router'

import { isLoggedIn } from '../../features/auth/api/login'
import { useOnline } from '../../hooks/use-online'

/**
 * ログインが必要な画面（スキャン・参加者検索・参加者詳細）の共通レイアウト。
 * - パスコードを覚えていなければログイン画面へ。パスコードが正しくなくなったら、API の失敗でログイン画面へ戻す（provider.tsx）
 * - オフラインの間は、画面の上に赤帯を出す
 */
export const ProtectedLayout = () => {
    const isOnline = useOnline()

    if (!isLoggedIn()) {
        return <Navigate to="/login" replace />
    }

    return (
        <>
            {!isOnline && (
                <p
                    role="alert"
                    className="sticky top-0 z-30 bg-danger px-4 py-2.5 text-center text-sm font-bold text-white"
                >
                    オフラインです。受付できません
                </p>
            )}
            <Outlet />
        </>
    )
}
